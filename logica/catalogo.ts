import { CONOCIDAS } from './conocidas';
import type { Bajable, Plataforma, Respuesta } from './tipos';

export const DUENO = 'bc-builds';
const HORA = 3_600_000, DIA = 24 * HORA;

export interface Archivo extends Bajable { nombre: string; id: string; version: string; para: Plataforma; abi: string; portatil: boolean }
export interface Ficha { texto: string; logo: string }
interface Repo { cambio: string; leido: number; archivos: Archivo[]; ficha?: Ficha }
export interface Catalogo { cuando: number; repos: Record<string, Repo> }
export interface App { id: string; nombre: string; texto: string; logo: string; pc?: Archivo; movil: Archivo[] }
export type Leer = (x: { de: 'api' | 'crudo'; ruta: string }) => Promise<Respuesta>;

interface GRepo { name: string; pushed_at: string; default_branch: string; private?: boolean; archived?: boolean; fork?: boolean }
interface GVersion { tag_name: string; draft?: boolean; prerelease?: boolean; assets?: { name: string; size: number; digest?: string | null; browser_download_url: string }[] }

export const vacio = (): Catalogo => ({ cuando: 0, repos: {} });

export function mayor(a: string, b: string) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}
/** «Atomic French» → «french». Sale igual del nombre del archivo, del registro de Windows y del paquete de Android */
export const idDe = (nombre: string) => nombre.toLowerCase().replace(/^atomic/, '').replace(/[^a-z0-9]/g, '');

/** El nombre sale del archivo y no del repo: el de Atomic French se llama atomic-french-descargas */
export function leerArchivo(nombre: string): Pick<Archivo, 'id' | 'nombre' | 'para' | 'abi' | 'portatil'> | null {
  const m = /^(atomic(?:-[a-z][a-z0-9]*)+?)(-instalador)?-v?\d+(?:\.\d+)*(?:-(arm64-v8a|armeabi-v7a|x86_64|x86|universal))?\.(exe|apk)$/i.exec(nombre);
  if (!m) return null;
  const id = idDe(m[1]);
  return { id, nombre: CONOCIDAS[id]?.nombre ?? m[1].split('-').map(p => p[0].toUpperCase() + p.slice(1)).join(' '),
    para: m[4].toLowerCase() === 'exe' ? 'pc' : 'android', abi: m[3] === 'universal' ? '' : m[3] ?? '', portatil: !m[2] };
}
/** De cada app y aparato, los archivos de su versión más nueva. Atomic Download publica Windows y Android por separado */
export function elegir(versiones: GVersion[]): Archivo[] {
  const mejores = new Map<string, Archivo[]>();
  for (const v of versiones) {
    const version = /^(?:[a-z]+-)?v?(\d+(?:\.\d+)*)$/i.exec(v.tag_name)?.[1];
    if (!version || v.draft || v.prerelease) continue;
    const suyos = new Map<string, Archivo[]>();
    for (const a of v.assets ?? []) {
      const que = leerArchivo(a.name);
      if (!que || !a.digest?.startsWith('sha256:')) continue;   // sin su suma no se puede comprobar
      const clave = `${que.id} ${que.para}`;
      suyos.set(clave, [...suyos.get(clave) ?? [], { ...que, version, url: a.browser_download_url, sha256: a.digest.slice(7), bytes: a.size }]);
    }
    for (const [clave, l] of suyos) { const m = mejores.get(clave); if (!m || mayor(version, m[0].version)) mejores.set(clave, l); }
  }
  return [...mejores.values()].flat();
}

/** No se ha podido mirar todo. `parcial`: lo que sí, para no volver a preguntarlo */
export class SinRed extends Error { parcial?: Catalogo }
async function pedir(leer: Leer, de: 'api' | 'crudo', ruta: string): Promise<string> {
  let r: Respuesta;
  try { r = await leer({ de, ruta }); } catch { throw new SinRed('No he podido mirar en GitHub. Revisa tu conexión y prueba otra vez.'); }
  if (r.codigo === 200) return r.texto;
  if (r.codigo === 403 || r.codigo === 429) {
    const hora = r.hasta ? ` hasta las ${new Date(r.hasta * 1000).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}` : ' en un rato';
    throw new SinRed(`GitHub no me deja mirar más${hora}. Lo que ves es lo último que vi.`);
  }
  throw new SinRed(`GitHub contesta ${r.codigo}. Prueba dentro de un rato.`);
}

/** Para las apps que el Hub aún no conoce: su texto y su logo salen del README */
export function leerReadme(md: string): { texto: string; logo: string } {
  const logo = /<img[^>]+src="([^":]+\.svg)"/i.exec(md)?.[1] ?? '';
  const parrafo = md.split(/\r?\n\s*\r?\n/).map(p => p.trim()).find(p => p && !/^[<#|!>*`-]|^\*\*/.test(p)) ?? '';
  const limpio = parrafo.replace(/\s+/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*`]/g, '');
  const frase = /^.+?[.:!?](?=\s|$)/.exec(limpio)?.[0] ?? limpio;
  return { texto: (frase.length > 160 ? frase.slice(0, 157).trimEnd() + '…' : frase).replace(/:$/, '.'), logo: logo.replace(/^\.?\//, '') };
}
async function ficha(leer: Leer, r: GRepo): Promise<Ficha> {
  const base = `${DUENO}/${r.name}/${r.default_branch}/`;
  const { texto, logo } = leerReadme(await pedir(leer, 'crudo', base + 'README.md').catch(() => ''));
  const svg = logo ? await pedir(leer, 'crudo', base + logo).catch(() => '') : '';
  // como imagen, un SVG no puede ejecutar nada
  return { texto, logo: svg.includes('<svg') && svg.length < 50_000 ? 'data:image/svg+xml,' + encodeURIComponent(svg) : '' };
}

/** Mira qué hay publicado. Los repos que no han cambiado no se vuelven a leer: GitHub solo deja 60 preguntas por hora */
export async function mirar(leer: Leer, antes: Catalogo, ahora = Date.now()): Promise<Catalogo> {
  const lista = (JSON.parse(await pedir(leer, 'api', `users/${DUENO}/repos?per_page=100&sort=pushed`)) as GRepo[])
    .filter(r => /^atomic-/i.test(r.name) && !r.private && !r.archived && !r.fork);
  const repos: Catalogo['repos'] = {};
  let fallo: unknown;
  await Promise.all(lista.map(async r => {
    const v = antes.repos[r.name];
    // el APK se cuelga a veces un rato después que el .exe, y eso GitHub no lo cuenta como cambio
    if (v && v.cambio === r.pushed_at && v.leido - Date.parse(r.pushed_at) > 2 * HORA && ahora - v.leido < DIA) { repos[r.name] = v; return; }
    try {
      const archivos = elegir(JSON.parse(await pedir(leer, 'api', `repos/${DUENO}/${r.name}/releases?per_page=50`)));
      const nueva = archivos.some(a => !CONOCIDAS[a.id]);
      repos[r.name] = { cambio: r.pushed_at, leido: ahora, archivos, ...(nueva ? { ficha: await ficha(leer, r) } : {}) };
    } catch (e) { fallo = e; if (v) repos[r.name] = v; }
  }));
  // a medias no vale: diría «todo al día» sin haberlo mirado todo
  if (fallo) {
    const e = fallo instanceof SinRed ? fallo : new SinRed('GitHub ha contestado algo raro. Prueba dentro de un rato.');
    e.parcial = { cuando: antes.cuando, repos };
    throw e;
  }
  return { cuando: ahora, repos };
}

/** Las apps por orden alfabético. El Hub va aparte */
export function apps(c: Catalogo): { apps: App[]; hub?: App } {
  const m = new Map<string, App>();
  for (const r of Object.values(c.repos)) for (const a of r.archivos) {
    const k = CONOCIDAS[a.id];
    const x = m.get(a.id) ?? { id: a.id, nombre: a.nombre, texto: k?.texto ?? r.ficha?.texto ?? '', logo: k ? `logos/${a.id}.svg` : r.ficha?.logo ?? '', movil: [] };
    if (a.para === 'pc') { if (!x.pc || mayor(a.version, x.pc.version)) x.pc = a; }
    else if (!x.movil.length || a.version === x.movil[0].version) x.movil.push(a);
    else if (mayor(a.version, x.movil[0].version)) x.movil = [a];
    m.set(a.id, x);
  }
  const hub = m.get('hub');
  m.delete('hub');
  return { apps: [...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')), hub };
}
/** El archivo que le toca a este aparato, o nada si la app no es para él */
export function paraMi(a: App, plataforma: Plataforma, abis: string[]): Archivo | undefined {
  if (plataforma === 'pc') return a.pc;
  for (const abi of abis) { const x = a.movil.find(m => m.abi === abi); if (x) return x; }
  return a.movil.find(m => !m.abi);
}
