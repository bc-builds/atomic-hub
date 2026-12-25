// Un GitHub de mentira para las pruebas: sirve los instaladores de una carpeta como si estuvieran publicados
// node windows/github-falso.mjs <carpeta> <puerto>      El nombre del archivo dice la app y la versión; un archivo «sale» en cuanto está en la carpeta
import { createHash } from 'node:crypto';
import { createReadStream, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

const [carpeta, puerto] = process.argv.slice(2), sumas = new Map();
const archivos = () => readdirSync(carpeta).map(n => ({ n, m: /^(atomic-[a-z]+)-.*?(\d+(?:\.\d+)+)/i.exec(n) })).filter(x => x.m).map(({ n, m }) => {
  const f = join(carpeta, n), s = statSync(f), clave = n + s.mtimeMs;
  if (!sumas.has(clave)) sumas.set(clave, createHash('sha256').update(readFileSync(f)).digest('hex'));
  return { repo: m[1].toLowerCase(), version: m[2], cuando: s.mtime.toISOString(), adjunto: { name: n, size: s.size, digest: 'sha256:' + sumas.get(clave), browser_download_url: `http://127.0.0.1:${puerto}/bajar/${n}` } };
});
createServer((q, r) => {
  const ruta = q.url.split('?')[0], json = x => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(x)); };
  if (ruta === '/api/users/bc-builds/repos') return json([...new Map(archivos().map(a => [a.repo, { name: a.repo, pushed_at: a.cuando, default_branch: 'main' }])).values()]);
  const repo = /^\/api\/repos\/bc-builds\/([\w-]+)\/releases$/.exec(ruta)?.[1];
  if (repo) return json(archivos().filter(a => a.repo === repo).map(a => ({ tag_name: 'v' + a.version, assets: [a.adjunto] })));
  const a = ruta.startsWith('/bajar/') && archivos().find(x => x.adjunto.name === ruta.slice(7));
  if (a) { r.setHeader('content-length', a.adjunto.size); createReadStream(join(carpeta, a.adjunto.name)).pipe(r); return; }
  if (ruta === '/crudo/bc-builds/atomic-nueva/main/README.md') return r.end('<img src="ui/logo.svg">\n\n# Atomic Nueva\n\nUna app que el Hub no conocía.');
  r.statusCode = 404; r.end();
}).listen(Number(puerto), '127.0.0.1');
