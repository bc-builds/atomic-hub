import { execFile, spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { idDe } from '../logica/catalogo';
import type { Encargo } from '../logica/tipos';
import { Aviso } from './bajar';

const SISTEMA = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');
const RAMAS = ['HKCU', 'HKLM'].map(r => `${r}\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall`);
const MINUTO = 60_000;

const salida = (prog: string, args: string[]) => new Promise<string>(si => {
  execFile(join(SISTEMA, prog), args, { windowsHide: true, maxBuffer: 64e6, encoding: 'latin1' }, (_e, t) => si(t ?? ''));
});
/** Lo que contesta «reg query /s»: las Atomic instaladas y su versión */
export function leerRegistro(t: string): Record<string, string> {
  const r: Record<string, string> = {};
  for (const clave of t.split(/\r?\n(?=HKEY_)/)) {
    const v = (n: string) => new RegExp(`^\\s+${n}\\s+REG_SZ\\s+(.*?)\\s*$`, 'm').exec(clave)?.[1] ?? '';
    // unas se apuntan como «Atomic Elo 0.1.55» y otras como «Atomic Download versión 1.9.46»
    const nombre = /^(Atomic(?: [A-Za-z][A-Za-z0-9]*)+?)(?: versi\S+)?(?: v?\d[\d.]*)?$/.exec(v('DisplayName'))?.[1], version = v('DisplayVersion');
    if (nombre && /^\d+(\.\d+)*$/.test(version)) r[idDe(nombre)] = version;
  }
  return r;
}
/** Con qué está hecho el instalador: cada uno tiene su manera de instalar sin ventanas */
export function tipoDe(exe: string): 'inno' | 'nsis' | 'otro' {
  const b = Buffer.alloc(4 << 20), f = openSync(exe, 'r');
  let n: number;
  try { n = readSync(f, b, 0, b.length, 0); } finally { closeSync(f); }
  const t = b.subarray(0, n);
  return t.includes('JR.Inno.Setup') ? 'inno' : t.includes('Nullsoft.NSIS') ? 'nsis' : 'otro';
}
export const argumentos = (tipo: ReturnType<typeof tipoDe>, actualiza: boolean) =>
  tipo === 'inno' ? ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', ...(actualiza ? ['/ACTUALIZAR=1', '/REABRIR=0'] : [])]
    : tipo === 'nsis' ? ['/S', ...(actualiza ? ['--updated'] : [])] : [];

/** Las sueltas (Atomic Send es un .exe sin instalador) las guarda el Hub y les pone su acceso en el menú Inicio */
interface Suelta { version: string; exe: string }
export class Windows {
  constructor(private carpeta: string, private menu: string, private acceso: (lnk: string, exe: string) => boolean) {}
  private get apunte() { return join(this.carpeta, 'sueltas.json'); }
  private sueltas(): Record<string, Suelta> {
    try { return Object.fromEntries(Object.entries(JSON.parse(readFileSync(this.apunte, 'utf8')) as Record<string, Suelta>).filter(([, s]) => existsSync(s.exe))); } catch { return {}; }
  }
  async instaladas(): Promise<Record<string, string>> {
    const [mias, todas] = await Promise.all(RAMAS.map(r => salida('reg.exe', ['query', r, '/s'])));
    const r = { ...leerRegistro(todas), ...leerRegistro(mias) };
    for (const [id, s] of Object.entries(this.sueltas())) r[id] ??= s.version;
    delete r.hub;
    return r;
  }
  private async abierta(nombre: string) { return (await salida('tasklist.exe', ['/FI', `IMAGENAME eq ${nombre}.exe`, '/NH', '/FO', 'CSV'])).toLowerCase().includes(`"${nombre.toLowerCase()}.exe"`); }

  /** Antes de bajar nada: si está abierta, el instalador la cerraría a medias de lo que estés haciendo */
  async comprobar(x: Encargo) {
    if (await this.abierta(x.nombre)) throw new Aviso(`${x.nombre} está abierta. Ciérrala del todo, también si está junto al reloj, y prueba otra vez.`);
  }
  async instalar(x: Encargo, exe: string) {
    await this.comprobar(x);
    if (x.portatil) return this.guardar(x, exe);
    const actualiza = !!(await this.instaladas())[x.id];
    await new Promise<void>((si, no) => {
      const p = spawn(exe, argumentos(tipoDe(exe), actualiza), { stdio: 'ignore' });
      const tope = setTimeout(() => no(new Aviso('El instalador tarda demasiado. Mira si ha abierto alguna ventana.')), 10 * MINUTO);
      p.once('error', e => { clearTimeout(tope); no(e); });
      p.once('exit', c => { clearTimeout(tope); if (c === 0) si(); else no(new Aviso(`El instalador de ${x.nombre} no ha podido terminar (código ${c}).`)); });
    });
    // algunos instaladores siguen un momento por detrás
    for (let i = 0; i < 20; i++) {
      if ((await this.instaladas())[x.id] === x.version) return;
      await new Promise(si => setTimeout(si, 1000));
    }
    throw new Aviso(`El instalador ha terminado, pero Windows no tiene apuntada la ${x.version} de ${x.nombre}.`);
  }
  private guardar(x: Encargo, bajado: string) {
    // fuera de la carpeta del Hub: si se desinstala el Hub, la app se queda
    const exe = join(dirname(this.carpeta), 'Programs', x.nombre, `${x.nombre}.exe`);
    mkdirSync(dirname(exe), { recursive: true });
    try { rmSync(exe, { force: true }); renameSync(bajado, exe); } catch { throw new Aviso(`No puedo cambiar ${x.nombre} por la nueva. Si está abierta, ciérrala y prueba otra vez.`); }
    writeFileSync(this.apunte, JSON.stringify({ ...this.sueltas(), [x.id]: { version: x.version, exe } }));
    if (!this.acceso(join(this.menu, `${x.nombre}.lnk`), exe)) throw new Aviso(`${x.nombre} está bajada, pero no he podido ponerla en el menú Inicio.`);
  }
  /** Lo que hay que abrir: su acceso del menú Inicio, que cada instalador deja con su nombre */
  acceder(id: string, nombre: string): string {
    const suelta = this.sueltas()[id]?.exe;
    const sitios = [suelta, join(this.menu, `${nombre}.lnk`), process.env.ProgramData && join(process.env.ProgramData, 'Microsoft\\Windows\\Start Menu\\Programs', `${nombre}.lnk`)];
    const f = sitios.find(s => s && existsSync(s));
    if (!f) throw new Aviso(`No encuentro ${nombre} en el menú Inicio. Ábrela tú o instálala otra vez.`);
    return f;
  }
}
