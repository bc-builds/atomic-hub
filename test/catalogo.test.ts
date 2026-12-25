import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apps, elegir, idDe, leerArchivo, leerReadme, mayor, mirar, paraMi, SinRed, vacio } from '../logica/catalogo';
import type { Respuesta } from '../logica/tipos';

const adj = (name: string, digest: string | null = 'sha256:' + 'a'.repeat(64)) => ({ name, size: 5e6, digest, browser_download_url: `https://github.com/bc-builds/atomic-x/releases/download/v/${name}` });

test('versiones', () => {
  assert.ok(mayor('0.1.10', '0.1.9')); assert.ok(!mayor('1.0', '1.0.0')); assert.ok(mayor('0.2', '0.1.99')); assert.ok(!mayor('0.1.5', '0.1.5'));
});
test('los nombres de archivo que publican las apps de verdad', () => {
  const l = (n: string) => { const x = leerArchivo(n); return x && [x.id, x.nombre, x.para, x.abi, x.portatil]; };
  assert.deepEqual(l('Atomic-Download-Instalador-1.9.46.exe'), ['download', 'Atomic Download', 'pc', '', false]);
  assert.deepEqual(l('atomic-download-1.9.17-arm64-v8a.apk'), ['download', 'Atomic Download', 'android', 'arm64-v8a', true]);
  assert.deepEqual(l('Atomic-French-0.1.44.apk'), ['french', 'Atomic French', 'android', '', true]);
  assert.deepEqual(l('Atomic-Send-0.2.8.exe'), ['send', 'Atomic Send', 'pc', '', true]);
  assert.deepEqual(l('atomic-space-0.1.12.apk'), ['space', 'Atomic Space', 'android', '', true]);
  assert.deepEqual(l('Atomic-Dos-Palabras-Instalador-1.0.exe'), ['dospalabras', 'Atomic Dos Palabras', 'pc', '', false]);
  for (const n of ['latest.yml', 'Atomic-Elo-Instalador-0.1.55.exe.blockmap', 'Atomic-Sub-0.2.27.zip', 'otra-cosa-1.0.exe', 'curso.voz']) assert.equal(leerArchivo(n), null, n);
  assert.equal(idDe('Atomic Dos Palabras'), 'dospalabras');
});
test('elige la más nueva de cada aparato, aunque salgan por separado', () => {
  const l = elegir([
    { tag_name: 'v1.9.17', assets: [adj('atomic-download-1.9.17-arm64-v8a.apk'), adj('atomic-download-1.9.17-armeabi-v7a.apk')] },
    { tag_name: 'pc-v1.9.46', assets: [adj('Atomic-Download-Instalador-1.9.46.exe')] },
    { tag_name: 'v1.9.9', assets: [adj('atomic-download-1.9.9-arm64-v8a.apk')] },
    { tag_name: 'pc-v1.9.50', draft: true, assets: [adj('Atomic-Download-Instalador-1.9.50.exe')] },
    { tag_name: 'pc-v1.9.49', assets: [adj('Atomic-Download-Instalador-1.9.49.exe', null)] },
    { tag_name: 'voces', assets: [adj('Atomic-Download-Instalador-9.9.9.exe')] },
  ]);
  assert.deepEqual(l.map(x => `${x.para} ${x.version} ${x.abi}`).sort(), ['android 1.9.17 arm64-v8a', 'android 1.9.17 armeabi-v7a', 'pc 1.9.46 ']);
});
test('una versión sin APK no esconde el APK anterior', () => {
  const l = elegir([{ tag_name: 'v0.1.13', assets: [adj('Atomic-Space-Instalador-0.1.13.exe')] }, { tag_name: 'v0.1.12', assets: [adj('Atomic-Space-Instalador-0.1.12.exe'), adj('atomic-space-0.1.12.apk')] }]);
  assert.deepEqual(l.map(x => x.para + x.version).sort(), ['android0.1.12', 'pc0.1.13']);
});
test('README de una app desconocida', () => {
  assert.deepEqual(leerReadme('<img src="ui/logo.svg" width="120" alt="x">\n\n# Atomic X\n\nHace **cosas** con [esto](http://a.b), sin líos. Y más.\n'), { texto: 'Hace cosas con esto, sin líos.', logo: 'ui/logo.svg' });
  assert.equal(leerReadme('<img src="https://malo.com/x.svg">').logo, '');
  assert.deepEqual(leerReadme(''), { texto: '', logo: '' });
});

function github() {
  const g = { pedidas: [] as string[], limite: false, cae: '', repos: [] as { name: string; pushed_at: string; default_branch: string; private?: boolean }[], versiones: {} as Record<string, unknown>, crudo: {} as Record<string, string> };
  const leer = async ({ de, ruta }: { de: string; ruta: string }): Promise<Respuesta> => {
    g.pedidas.push(ruta);
    if (g.limite) return { codigo: 403, texto: '', hasta: 1_800_000_000 };
    if (g.cae && ruta.includes(g.cae)) return { codigo: 502, texto: '' };
    if (de === 'crudo') return ruta in g.crudo ? { codigo: 200, texto: g.crudo[ruta] } : { codigo: 404, texto: '' };
    return { codigo: 200, texto: JSON.stringify(ruta.startsWith('users/') ? g.repos : g.versiones[ruta.split('/')[2]] ?? []) };
  };
  return { g, leer };
}
const AHORA = Date.parse('2026-12-25T12:00:00Z'), ayer = '2026-12-24T01:00:00Z';

test('salen solas las apps nuevas y las versiones nuevas, sin preguntar de más', async () => {
  const { g, leer } = github();
  g.repos = [{ name: 'atomic-elo', pushed_at: ayer, default_branch: 'main' }, { name: 'CAGEinfo', pushed_at: ayer, default_branch: 'main' }, { name: 'atomic-hub', pushed_at: ayer, default_branch: 'main' }];
  g.versiones = { 'atomic-elo': [{ tag_name: 'v0.1.55', assets: [adj('Atomic-Elo-Instalador-0.1.55.exe')] }], 'atomic-hub': [{ tag_name: 'v0.1.2', assets: [adj('Atomic-Hub-Instalador-0.1.2.exe')] }] };
  const uno = await mirar(leer, vacio(), AHORA);
  assert.deepEqual(apps(uno).apps.map(a => a.id), ['elo']);
  assert.equal(apps(uno).hub?.pc?.version, '0.1.2');
  assert.equal(g.pedidas.length, 3);

  g.pedidas = [];
  await mirar(leer, uno, AHORA + 60_000);
  assert.equal(g.pedidas.length, 1, 'si no ha cambiado nada, una sola pregunta');

  g.repos[0].pushed_at = '2026-12-25T12:05:00Z';
  g.versiones['atomic-elo'] = [{ tag_name: 'v0.1.56', assets: [adj('Atomic-Elo-Instalador-0.1.56.exe')] }];
  g.repos.push({ name: 'atomic-mando', pushed_at: '2026-12-25T12:05:00Z', default_branch: 'main' });
  g.versiones['atomic-mando'] = [{ tag_name: 'v0.1.1', assets: [adj('Atomic-Mando-Instalador-0.1.1.exe')] }];
  g.crudo = { 'bc-builds/atomic-mando/main/README.md': '<img src="ui/logo.svg">\n\n# Atomic Mando\n\nManeja el PC desde el móvil.', 'bc-builds/atomic-mando/main/ui/logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>' };
  const dos = await mirar(leer, uno, AHORA + 10 * 60_000), l = apps(dos).apps;
  assert.deepEqual(l.map(a => [a.id, a.pc?.version]), [['elo', '0.1.56'], ['mando', '0.1.1']]);
  assert.equal(l[1].texto, 'Maneja el PC desde el móvil.');
  assert.match(l[1].logo, /^data:image\/svg\+xml,/);

  // recién publicada se vuelve a leer: el APK puede llegar después
  g.versiones['atomic-mando'] = [{ tag_name: 'v0.1.1', assets: [adj('Atomic-Mando-Instalador-0.1.1.exe'), adj('Atomic-Mando-0.1.1.apk')] }];
  assert.equal(apps(await mirar(leer, dos, AHORA + 40 * 60_000)).apps[1].movil.length, 1);
  // y un repo que se borra o se hace privado deja de salir
  g.repos.pop();
  assert.deepEqual(apps(await mirar(leer, dos, AHORA + 40 * 60_000)).apps.map(a => a.id), ['elo']);
});
test('si GitHub corta o algo falla, lo dice y no pierde lo que había', async () => {
  const { g, leer } = github();
  g.repos = [{ name: 'atomic-elo', pushed_at: ayer, default_branch: 'main' }, { name: 'atomic-log', pushed_at: ayer, default_branch: 'main' }];
  g.versiones = { 'atomic-elo': [{ tag_name: 'v0.1.55', assets: [adj('Atomic-Elo-Instalador-0.1.55.exe')] }] };
  g.cae = 'atomic-log';
  const e = await mirar(leer, vacio(), AHORA).then(() => null, x => x);
  assert.ok(e instanceof SinRed); assert.deepEqual(Object.keys(e.parcial!.repos), ['atomic-elo']);
  g.limite = true;
  await assert.rejects(mirar(leer, vacio(), AHORA), /no me deja mirar más hasta las \d/);
  await assert.rejects(mirar(async () => { throw Error('x'); }, vacio(), AHORA), /Revisa tu conexión/);
});
test('dos repos de la misma app salen una vez, y cada aparato coge su archivo', async () => {
  const { g, leer } = github();
  g.repos = ['atomic-frances', 'atomic-french-descargas', 'atomic-sub'].map(name => ({ name, pushed_at: ayer, default_branch: 'main' }));
  g.versiones = { 'atomic-frances': [{ tag_name: 'v0.1.44', assets: [adj('Atomic-French-Instalador-0.1.44.exe')] }],
    'atomic-french-descargas': [{ tag_name: 'v0.1.45', assets: [adj('Atomic-French-Instalador-0.1.45.exe'), adj('Atomic-French-0.1.45-arm64-v8a.apk'), adj('Atomic-French-0.1.45-armeabi-v7a.apk')] }],
    'atomic-sub': [{ tag_name: 'v0.2.27', assets: [adj('Atomic-Sub-Instalador-0.2.27.exe'), adj('Atomic-Sub-0.2.27.zip')] }] };
  const l = apps(await mirar(leer, vacio(), AHORA)).apps;
  assert.deepEqual(l.map(a => a.id), ['french', 'sub']);
  assert.equal(l[0].pc?.version, '0.1.45');
  assert.equal(paraMi(l[0], 'android', ['arm64-v8a', 'armeabi-v7a'])?.abi, 'arm64-v8a');
  assert.equal(paraMi(l[0], 'android', ['armeabi-v7a', 'armeabi'])?.abi, 'armeabi-v7a');
  assert.equal(paraMi(l[0], 'android', ['x86_64']), undefined);
  assert.equal(paraMi(l[1], 'android', ['arm64-v8a']), undefined);
});
