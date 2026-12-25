// Maneja la ventana del Hub (abierta con --remote-debugging-port=9222): node windows/probar.mjs <qué> [app] [app]
const [que, a, b] = process.argv.slice(2), pausa = ms => new Promise(si => setTimeout(si, ms));
async function paginas() { try { return await (await fetch('http://127.0.0.1:9222/json')).json(); } catch { return []; } }
let pag;
for (let i = 0; i < 60 && !(pag = (await paginas()).find(x => x.type === 'page')); i++) await pausa(500);
if (!pag) throw Error('El Hub no se ha abierto');
const ws = new WebSocket(pag.webSocketDebuggerUrl);
await new Promise((si, no) => { ws.onopen = si; ws.onerror = no; });
let n = 0;
const espera = new Map();
ws.onmessage = m => { const x = JSON.parse(m.data); espera.get(x.id)?.(x); };
ws.onclose = () => { for (const f of espera.values()) f({ cerrada: true }); };
const js = codigo => new Promise((si, no) => {
  espera.set(++n, x => x.cerrada ? si(undefined) : x.result?.exceptionDetails ? no(Error(x.result.exceptionDetails.exception?.description)) : si(x.result?.result?.value));
  ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression: codigo, returnByValue: true, awaitPromise: true } }));
});
const texto = s => js(`document.querySelector(${JSON.stringify(s)})?.textContent ?? ''`);
async function hasta(quiero, seg, f) {
  for (let i = 0; i < seg * 2; i++) { if (await f()) { console.log('ok:', quiero); return; } await pausa(500); }
  console.error('pantalla:', await js('document.body.innerText')); throw Error('No ha pasado: ' + quiero);
}
const pulsar = s => js(`document.querySelector(${JSON.stringify(s)}).click()`), app = id => `[data-app=${id}]`;
const lista = () => hasta('sale la lista', 60, async () => (await texto('#cuando')).includes('Mirado'));

if (que === 'instalar') { // a: apps separadas por comas, todas a la cola
  await lista();
  const ids = a.split(',');
  for (const id of ids) await pulsar(`${app(id)} [data-a=instalar]`);
  for (const id of ids) await hasta(`${id} instalada`, 240, async () => {
    const f = await texto(`${app(id)} .fallo`);
    if (f) throw Error(`${id}: ${f}`);
    return (await texto(`${app(id)} .version`)).includes('instalada') && await js(`!!document.querySelector('${app(id)} [data-a=abrir]')`);
  });
} else if (que === 'abrir') { await lista(); await pulsar(`${app(a)} [data-a=abrir]`); await pausa(1500); const f = await texto(`${app(a)} .fallo`); if (f) throw Error(f);
} else if (que === 'abierta') { // con la app abierta no se actualiza: no se pierde nada a medias
  await lista(); await pulsar(`${app(a)} [data-a=instalar]`); await hasta('avisa de que está abierta', 60, async () => (await texto(`${app(a)} .fallo`)).includes('está abierta'));
} else if (que === 'buscar') { // a: app con versión nueva; b: app recién salida
  await lista(); await pulsar('[data-a=buscar]');
  await hasta('el botón encuentra lo nuevo', 60, async () => { const t = await texto('#aviso'); return t.includes(a) && t.includes(b); });
} else if (que === 'hub') { await hasta('el Hub nuevo está bajado', 180, async () => (await texto('#aviso')).includes('Se pone solo al cerrar')); if (a === 'ya') await pulsar('[data-a=hub]'); await pausa(500);
} else throw Error('¿Qué pruebo?');
process.exit(0);
