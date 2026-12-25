import { apps, mayor, mirar, paraMi, SinRed, vacio, type App, type Archivo, type Catalogo } from '../logica/catalogo';
import type { Avance, Estado } from '../logica/tipos';
import { puente } from './puente';

const MINUTO = 60_000, CADA = 30 * MINUTO, SEMANA = 7 * 24 * 60 * MINUTO;
const p = puente(), demo = location.hash.startsWith('#demo');
/** Lo de la última vez: se enseña al momento y vale si no hay red */
const guardar = (k: string, x: unknown) => { if (!demo) try { localStorage.setItem(k, JSON.stringify(x)); } catch { /* sin sitio se vive */ } };
const leer = <T>(k: string, si: T): T => { if (demo) return si; try { return JSON.parse(localStorage.getItem(k) ?? '') as T; } catch { return si; } };

let e: Estado, catalogo: Catalogo = leer('catalogo-1', vacio());
/** Cuándo salió cada app por primera vez. Las que ya estaban el primer día, 0 */
let vistas = leer<Record<string, number>>('vistas', {});
let mirando: Promise<boolean> | null = null, ultimoIntento = 0, ultimoFallo = '';
let aviso: { texto: string; mal?: boolean; boton?: string } | null = null;
let cola: string[] = [], ahora: { id: string; avance?: Avance } | null = null;
const fallos = new Map<string, string>();

const $ = (id: string) => document.getElementById(id)!;
const esc = (x: unknown) => String(x).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const mb = (b: number) => `${Math.max(1, Math.round(b / 1e6)).toLocaleString('es-ES')} MB`;
const varios = (l: string[]) => new Intl.ListFormat('es').format(l);
const plural = (n: number, uno: string, muchos: string) => `${n} ${n === 1 ? uno : muchos}`;
const hace = (t: number) => { const m = Math.floor((Date.now() - t) / MINUTO); return m < 1 ? 'ahora mismo' : m < 60 ? `hace ${plural(m, 'minuto', 'minutos')}` : m < 1440 ? `hace ${plural(Math.floor(m / 60), 'hora', 'horas')}` : `hace ${plural(Math.floor(m / 1440), 'día', 'días')}`; };
const boton = (a: string, id: string, t: string, clase = '', extra = '') => `<button type="button" class="${clase}" data-a="${a}" data-id="${esc(id)}" ${extra}>${t}</button>`;

const mio = (a: App) => paraMi(a, e.plataforma, e.abis);
const tengo = (a: App) => e.instaladas[a.id] as string | undefined;
const vieja = (a: App) => { const x = mio(a), t = tengo(a); return !!x && !!t && mayor(x.version, t); };
const ocupada = (id: string) => ahora?.id === id || cola.includes(id);

// ---- vistas ----
const progreso = (a: Avance | undefined) => {
  if (a && a.fase !== 'bajar') return `<p>${a.fase === 'confirmar' ? 'Dale a «Instalar» en la pregunta de Android.' : 'Instalando…'}</p>`;
  const pc = a ? Math.min(100, Math.round(100 * a.hecho / a.total)) : 0;
  return `<div class="avance" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pc}"><i style="--p:${pc}%"></i></div>
    <div class="linea"><span>${a ? `${mb(a.hecho)} de ${mb(a.total)}` : 'Empezando…'}</span>${boton('cancelar', '', 'Cancelar', 'suelto')}</div>`;
};
function acciones(a: App, x: Archivo | undefined) {
  if (ahora?.id === a.id) return `<div class="hacer bajando">${progreso(ahora.avance)}</div>`;
  if (cola.includes(a.id)) return `<div class="hacer"><p>En cola</p>${boton('quitar', a.id, 'Quitar')}</div>`;
  if (!x) return `<div class="hacer"><p>Solo para ${e.plataforma === 'pc' ? 'Android' : 'Windows'}</p></div>`;
  const fallo = fallos.get(a.id);
  const poner = !tengo(a) ? boton('instalar', a.id, fallo ? 'Probar otra vez' : `Instalar <small>${mb(x.bytes)}</small>`, 'inversa')
    : vieja(a) ? boton('instalar', a.id, fallo ? 'Probar otra vez' : 'Actualizar', 'inversa') : '';
  return `<div class="hacer">${fallo ? `<p class="fallo" role="alert">${esc(fallo)}</p>` : ''}<div class="grupo">${poner}${tengo(a) ? boton('abrir', a.id, 'Abrir') : ''}</div></div>`;
}
function ficha(a: App) {
  const x = mio(a), t = tengo(a), nueva = !t && Date.now() - (vistas[a.id] ?? 0) < SEMANA;
  const version = !x ? '' : vieja(a) ? `${t} → ${x.version}` : t ? `${t}, instalada` : x.version;
  return `<li class="casilla ${x ? '' : 'ajena'}" data-app="${esc(a.id)}">
    <div class="cabeza">${a.logo ? `<img src="${esc(a.logo)}" alt="" width="64" height="64">` : '<span class="sinlogo" aria-hidden="true"></span>'}
      <div><h2>${esc(a.nombre)}</h2><p class="version">${esc(version)}${nueva && x ? ' <span class="inv">Nueva</span>' : ''}</p></div></div>
    <p>${esc(a.texto)}</p>
    ${acciones(a, x)}</li>`;
}
function pintar() {
  if (!e) return;
  document.documentElement.className = e.plataforma === 'pc' ? 'pc' : 'movil';
  const { apps: l, hub } = apps(catalogo), para = l.filter(mio), otras = l.filter(a => !mio(a)), viejas = para.filter(vieja);
  const puestas = para.filter(tengo).length, porPoner = viejas.filter(a => !ocupada(a.id));
  const foco = document.activeElement as HTMLElement | null, clave = foco?.dataset.a && [foco.dataset.a, foco.dataset.id];
  const resumen = !l.length ? (mirando ? 'Mirando qué hay en GitHub…' : 'Aún no he podido ver la lista.')
    : `${plural(para.length, 'app', 'apps')} para ${e.plataforma === 'pc' ? 'este ordenador' : 'este móvil'}. ${puestas ? `Tienes ${puestas}${viejas.length ? `, ${viejas.length} por actualizar` : ', todas al día'}.` : 'Elige las que quieras.'}`;
  $('vista').innerHTML = `<h1><span class="banda">Tus apps</span><span class="cursor" aria-hidden="true"></span></h1>
    <p class="sub"><span class="banda">${resumen}</span></p>
    <div class="mandos">
      ${porPoner.length > 1 ? boton('todas', '', `Actualizar las ${porPoner.length}`, 'lleno') : ''}
      ${boton('buscar', '', mirando ? 'Buscando…' : 'Buscar actualización', porPoner.length > 1 ? 'alto' : 'lleno', mirando ? 'disabled' : '')}
      ${catalogo.cuando ? `<span class="banda pequeno" id="cuando">Mirado ${hace(catalogo.cuando)}</span>` : ''}
    </div>
    ${para.length ? `<ul class="casillas">${para.map(ficha).join('')}</ul>` : ''}
    ${otras.length ? `<h2 class="titulo"><span class="banda">Para ${e.plataforma === 'pc' ? 'Android' : 'Windows'}</span></h2><ul class="casillas">${otras.map(ficha).join('')}</ul>` : ''}`;
  $('version').innerHTML = `<span class="banda pequeno">Hub ${esc(e.version)}</span>`;
  // el propio Hub: en el ordenador se baja solo por detrás; en el móvil hay que tocar
  const deHub = hub && mio(hub), hayHub = e.lista || (e.plataforma === 'android' && deHub && mayor(deHub.version, e.version) ? deHub.version : '');
  const hubAhora = ahora?.id === 'hub';
  $('aviso').innerHTML = (hayHub ? `<div><div class="texto"><p>Hay un Atomic Hub nuevo: el ${esc(hayHub)}.${e.lista ? ' Se pone solo al cerrar.' : ''}${fallos.has('hub') ? ` ${esc(fallos.get('hub'))}` : ''}</p>${hubAhora ? progreso(ahora!.avance) : ''}</div>${hubAhora ? '' : `<div class="botones">${boton('hub', '', 'Actualizar ahora')}</div>`}</div>` : '')
    + (aviso ? `<div class="${aviso.mal ? 'mal' : ''}"><div class="texto"><p>${esc(aviso.texto)}</p></div><div class="botones">${boton('cerrar', '', 'Vale')}</div></div>` : '');
  if (clave) ([...document.querySelectorAll<HTMLElement>('[data-a]')].find(b => b.dataset.a === clave[0] && b.dataset.id === clave[1]))?.focus({ preventScroll: true });
}

// ---- mirar qué hay ----
async function refrescar() { try { e = await p.pedir('estado'); } catch { /* se queda lo que había */ } pintar(); }

/** `aMano`: con el botón se cuenta siempre el resultado; sola, solo si hay algo nuevo */
function buscar(aMano: boolean): Promise<boolean> {
  if (aMano) { aviso = null; fallos.clear(); }
  return mirando ??= (async () => {
    ultimoIntento = Date.now();
    const antes = apps(catalogo).apps, primera = !Object.keys(vistas).length;
    try {
      catalogo = await mirar(x => p.pedir('leer', x), catalogo);
      ultimoFallo = '';
    } catch (x) {
      if (x instanceof SinRed && x.parcial) { catalogo = x.parcial; guardar('catalogo-1', catalogo); }
      ultimoFallo = x instanceof SinRed ? x.message : 'No he podido mirar en GitHub. Prueba dentro de un rato.';
      return false;
    }
    guardar('catalogo-1', catalogo);
    e = await p.pedir('estado').catch(() => e);
    const { apps: l, hub } = apps(catalogo);
    for (const a of l) vistas[a.id] ??= primera ? 0 : Date.now();
    guardar('vistas', vistas);
    const nuevas = primera ? [] : l.filter(a => mio(a) && !antes.some(b => b.id === a.id && mio(b)) && !tengo(a));
    const cambian = l.filter(a => vieja(a) && mio(antes.find(b => b.id === a.id) ?? a)?.version !== mio(a)!.version);
    if (nuevas.length || cambian.length) aviso = { texto: [nuevas.length ? `${nuevas.length > 1 ? 'Han salido' : 'Ha salido'} ${varios(nuevas.map(a => a.nombre))}.` : '', cambian.length ? `Hay versión nueva de ${varios(cambian.map(a => a.nombre))}.` : ''].join(' ').trim() };
    const x = hub?.pc;
    if (e.plataforma === 'pc' && x && mayor(x.version, e.version) && e.lista !== x.version) void p.pedir('preparar', { version: x.version, url: x.url, sha256: x.sha256, bytes: x.bytes }).catch(() => {});
    return true;
  })().finally(() => { mirando = null; pintar(); });
}
async function buscarAMano() {
  const v = buscar(true);
  pintar();
  if (!await v) aviso = { texto: ultimoFallo, mal: true };
  else if (!aviso) {
    const n = apps(catalogo).apps.filter(vieja).map(a => a.nombre);
    aviso = { texto: n.length ? `Hay versión nueva de ${varios(n)}.` : Object.keys(e.instaladas).length ? 'Todo al día: no hay nada nuevo.' : 'No hay nada nuevo.' };
  }
  pintar();
}
/** Sola: al abrir, cada media hora y al volver a la ventana. Si ha fallado, a los 10 minutos */
function quizas(margen: number) { if (!mirando && Date.now() - ultimoIntento > (ultimoFallo ? 10 * MINUTO : margen)) void buscar(false); }

// ---- instalar, de una en una ----
function encolar(ids: string[]) { for (const id of ids) if (!ocupada(id)) { cola.push(id); fallos.delete(id); } void trabajar(); pintar(); }
async function trabajar() {
  if (ahora) return;
  while (cola.length) {
    const id = cola.shift()!, { apps: l, hub } = apps(catalogo), a = id === 'hub' ? hub : l.find(x => x.id === id), x = a && mio(a);
    if (!a || !x) continue;
    ahora = { id };
    pintar();
    try { await p.pedir('instalar', { id, nombre: a.nombre, version: x.version, portatil: x.portatil, url: x.url, sha256: x.sha256, bytes: x.bytes }); }
    catch (f) { const m = (f as Error).message; if (m !== 'Cancelada.') fallos.set(id, m); }
    ahora = null;
    await refrescar();
  }
}

document.addEventListener('click', ev => {
  const b = (ev.target as Element).closest<HTMLElement>('[data-a]');
  if (!b) return;
  const id = b.dataset.id!;
  switch (b.dataset.a) {
    case 'buscar': void buscarAMano(); break;
    case 'instalar': encolar([id]); break;
    case 'todas': encolar(apps(catalogo).apps.filter(vieja).map(a => a.id)); break;
    case 'quitar': cola = cola.filter(x => x !== id); pintar(); break;
    case 'cancelar': void p.pedir('cancelar'); break;
    case 'cerrar': aviso = null; pintar(); break;
    case 'abrir': void p.pedir('abrir', { id, nombre: apps(catalogo).apps.find(a => a.id === id)!.nombre }).catch(x => { fallos.set(id, x.message); pintar(); }); break;
    case 'hub':
      if (e.plataforma === 'android') encolar(['hub']);
      else void p.pedir('actualizar').catch(x => { aviso = { texto: x.message, mal: true }; void refrescar(); });
  }
});
// mientras baja solo se toca su barra: si se repintara todo, el clic en «Cancelar» se perdería a medias
p.alAvanzar(a => {
  if (ahora?.id !== a.id) return;
  const antes = ahora.avance;
  ahora.avance = a;
  const barra = document.querySelector<HTMLElement>('.avance'), i = barra?.querySelector('i'), linea = document.querySelector('.linea span');
  if (antes?.fase !== a.fase || !barra || !i || !linea) { pintar(); return; }
  const pc = Math.min(100, Math.round(100 * a.hecho / a.total));
  i.style.setProperty('--p', pc + '%'); barra.setAttribute('aria-valuenow', String(pc));
  linea.textContent = `${mb(a.hecho)} de ${mb(a.total)}`;
});
p.alCambiar(() => { void refrescar(); });
const volver = () => { if (document.visibilityState === 'visible' && e) { void refrescar(); quizas(5 * MINUTO); } };
document.addEventListener('visibilitychange', volver);
addEventListener('focus', volver);
setInterval(() => { quizas(CADA); const c = document.getElementById('cuando'); if (c && catalogo.cuando) c.textContent = `Mirado ${hace(catalogo.cuando)}`; }, MINUTO);

void refrescar().then(() => { const v = buscar(false); pintar(); return v; }).then(bien => { if (!bien) { aviso = { texto: ultimoFallo, mal: true }; pintar(); } });
