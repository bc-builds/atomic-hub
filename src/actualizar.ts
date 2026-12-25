import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bajar, suma, type Traer } from './bajar';

const INTENTOS = 2; // si una versión no se deja instalar sola, se queda el botón
interface Nueva { version: string; url: string; sha256: string }

/** Las versiones nuevas del propio Hub: las baja por detrás y las pone al cerrar la ventana o al pedirlo */
export class Actualizador {
  lista = '';   // versión ya bajada, a falta de reiniciar
  private exe = ''; private nueva: Nueva | null = null; private bajando: Promise<void> | null = null; private lanzada = false;
  constructor(private carpeta: string, private traer: Traer, private cambia: () => void) {
    try { if (statSync(join(carpeta, 'registro.txt')).size > 300_000) rmSync(join(carpeta, 'registro.txt')); } catch { /* aún no hay */ }
  }
  apuntar(x: unknown) { try { mkdirSync(this.carpeta, { recursive: true }); appendFileSync(join(this.carpeta, 'registro.txt'), `${new Date().toISOString()} ${x instanceof Error ? x.stack : x}\n`); } catch { /* sin registro se vive */ } }

  preparar(n: Nueva) {
    if (this.lista === n.version) return Promise.resolve();
    return this.bajando ??= (async () => {
      const exe = join(this.carpeta, 'hub', `Atomic-Hub-Instalador-${n.version}.exe`);
      await bajar(this.traer, n.url, n.sha256, exe);
      this.exe = exe; this.nueva = n; this.lista = n.version;
      this.apuntar(`Hub ${n.version} lista`);
      this.cambia();
    })().finally(() => { this.bajando = null; });
  }
  private intentos() { try { const [v, n] = readFileSync(join(this.carpeta, 'intentos.txt'), 'utf8').split(' '); return v === this.lista ? Number(n) : 0; } catch { return 0; } }

  /** Lanza el instalador sin ventanas; él cierra la app. A mano no hay tope de intentos */
  async instalar(aMano: boolean): Promise<boolean> {
    if (!this.nueva || this.lanzada || (!aMano && this.intentos() >= INTENTOS)) return false;
    this.lanzada = true;
    try {
      // por si alguien lo ha tocado desde que se bajó
      if (await suma(this.exe) !== this.nueva.sha256) throw Error('El instalador ha cambiado en el disco');
      writeFileSync(join(this.carpeta, 'intentos.txt'), `${this.lista} ${this.intentos() + 1}`);
      const p = spawn(this.exe, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/ACTUALIZAR=1', `/REABRIR=${aMano ? 1 : 0}`], { detached: true, stdio: 'ignore' });
      await new Promise((si, no) => { p.once('spawn', si); p.once('error', no); });
      p.unref();
      this.apuntar(`Instalando el Hub ${this.lista}`);
      return true;
    } catch (e) { this.apuntar(e); this.lanzada = false; this.lista = ''; this.nueva = null; return false; }
  }
}
