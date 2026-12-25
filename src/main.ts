import { app, BrowserWindow, ipcMain, Menu, net, shell } from 'electron';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Avance, Bajable, Encargo, Estado, Respuesta } from '../logica/tipos';
import { Actualizador } from './actualizar';
import { Aviso, bajar } from './bajar';
import { Windows } from './windows';

const win = process.platform === 'win32', datos = join(process.env.LOCALAPPDATA ?? app.getPath('userData'), 'Atomic Hub');
// windows/probar.ps1 y test/ ponen aquí un GitHub de mentira
const falso = process.env.ATOMIC_HUB_GITHUB;
const API = falso ? falso + '/api/' : 'https://api.github.com/', CRUDO = falso ? falso + '/crudo/' : 'https://raw.githubusercontent.com/';
const BAJADAS = falso ? falso + '/' : 'https://github.com/bc-builds/atomic-';
const RUTAS = { api: /^(users\/bc-builds\/repos|repos\/bc-builds\/atomic-[\w.-]+\/releases)\?[\w=&]+$/i, crudo: /^bc-builds\/atomic-[\w.-]+(\/[\w.-]+)+$/i };
let ventana: BrowserWindow | null = null;

app.setAppUserModelId('app.atomichub');
if (!app.requestSingleInstanceLock()) app.quit();
app.on('window-all-closed', () => {}); // de salir se encarga el cierre de la ventana
app.on('second-instance', () => { ventana?.restore(); ventana?.focus(); });

const traer = (u: string, o: { signal?: AbortSignal } = {}) => net.fetch(u, { cache: 'no-store', ...o });
const actualizador = new Actualizador(datos, traer, () => ventana?.webContents.send('cambia'));
const windows = new Windows(datos, join(app.getPath('appData'), 'Microsoft/Windows/Start Menu/Programs'), (lnk, exe) => shell.writeShortcutLink(lnk, { target: exe, cwd: join(exe, '..') }));
const seActualiza = win && app.isPackaged;
let bajando: AbortController | null = null, instalando = false;

const valida = (b: Bajable) => { if (!b.url.startsWith(BAJADAS) || b.url.includes('..') || !/^[0-9a-f]{64}$/.test(b.sha256)) throw Error(`Descarga rara: ${b.url}`); };

const hacer: Record<string, (x: any) => Promise<unknown>> = {
  async estado(): Promise<Estado> {
    return { plataforma: 'pc', version: app.getVersion(), abis: [], instaladas: win ? await windows.instaladas() : {}, lista: actualizador.lista };
  },
  async leer({ de, ruta }: { de: 'api' | 'crudo'; ruta: string }): Promise<Respuesta> {
    if (!RUTAS[de]?.test(ruta) || ruta.includes('..')) throw Error(`Dirección rara: ${ruta}`);
    const r = await traer((de === 'api' ? API : CRUDO) + ruta, { signal: AbortSignal.timeout(20_000) });
    return { codigo: r.status, texto: await r.text(), hasta: Number(r.headers.get('x-ratelimit-reset')) || undefined };
  },
  async instalar(x: Encargo) {
    if (!win) throw new Aviso('Aquí solo se puede mirar: las apps son para Windows y Android.');
    if (bajando || instalando) throw new Aviso('Ya hay otra instalándose.');
    valida(x);
    if (!/^Atomic( [A-Za-z][A-Za-z0-9]*)+$/.test(x.nombre) || !/^\d+(\.\d+)*$/.test(x.version)) throw Error(`Nombre raro: ${x.nombre} ${x.version}`);
    const di = (fase: Avance['fase'], hecho: number) => ventana?.webContents.send('avance', { id: x.id, fase, hecho, total: x.bytes } satisfies Avance);
    const corte = bajando = new AbortController(), exe = join(datos, 'bajada', `${x.nombre.replaceAll(' ', '-')}-${x.version}.exe`);
    try {
      await windows.comprobar(x);
      await bajar(traer, x.url, x.sha256, exe, n => di('bajar', n), corte.signal);
      if (corte.signal.aborted) throw new Aviso('Cancelada.');
      bajando = null; instalando = true;
      di('instalar', x.bytes);
      await windows.instalar(x, exe);
      rmSync(join(datos, 'bajada'), { recursive: true, force: true });
      actualizador.apuntar(`${x.nombre} ${x.version} instalada`);
    } catch (e) { if (corte.signal.aborted) throw new Aviso('Cancelada.'); throw e; } finally { bajando = null; instalando = false; }
    return null;
  },
  async cancelar() { bajando?.abort(); return null; },
  async abrir({ id, nombre }: { id: string; nombre: string }) {
    if (await shell.openPath(windows.acceder(String(id), String(nombre).replace(/[^A-Za-z0-9 ]/g, '')))) throw new Aviso(`No he podido abrir ${nombre}.`);
    return null;
  },
  async preparar(x: { version: string } & Bajable) { valida(x); if (seActualiza && /^\d+(\.\d+)*$/.test(x.version)) await actualizador.preparar(x); return null; },
  async actualizar() {
    if (bajando || instalando) throw new Aviso('Espera a que acabe lo que se está instalando.');
    if (!await actualizador.instalar(true)) throw new Aviso('No se ha podido actualizar. Prueba a buscar la actualización otra vez.');
    app.quit();
    return null;
  },
};

void app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  ipcMain.handle('pedir', async (ev, que: string, x: unknown) => {
    if (ev.sender !== ventana?.webContents || !Object.hasOwn(hacer, que)) return { error: 'No sé hacer eso.' };
    try { return { valor: await hacer[que](x) }; } catch (e) {
      if (!(e instanceof Aviso)) actualizador.apuntar(e);
      const lleno = (e as NodeJS.ErrnoException)?.code === 'ENOSPC';
      return { error: e instanceof Aviso ? e.message : lleno ? 'No queda sitio en el disco.' : que === 'instalar' ? 'No se ha podido instalar. Revisa tu conexión y prueba otra vez.' : 'Algo ha fallado. Prueba otra vez.' };
    }
  });
  ventana = new BrowserWindow({ width: 1240, height: 860, minWidth: 480, minHeight: 560, backgroundColor: '#000000', title: 'Atomic Hub',
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#000000', symbolColor: '#ededed', height: 32 }, icon: join(__dirname, 'ui/icono.png'),
    webPreferences: { preload: join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } });
  ventana.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  ventana.webContents.on('will-navigate', e => e.preventDefault());
  void ventana.loadFile(join(__dirname, 'ui/index.html'), process.argv.includes('--demo') ? { hash: 'demo' } : {});
  ventana.on('close', e => { if (instalando) { e.preventDefault(); ventana?.minimize(); } }); // a media instalación no se corta
  ventana.on('closed', () => { ventana = null; bajando?.abort(); void actualizador.instalar(false).finally(() => app.quit()); }); // si hay Hub nuevo bajado, se pone al cerrar
});
