import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** Un fallo que se le puede contar tal cual a quien usa la app */
export class Aviso extends Error {}
export type Traer = (url: string, o?: { signal?: AbortSignal }) => Promise<Response>;

export async function suma(f: string) {
  const h = createHash('sha256');
  for await (const t of createReadStream(f)) h.update(t as Buffer);
  return h.digest('hex');
}
/** Baja un archivo y solo lo deja en su sitio si es, byte a byte, el que publica GitHub */
export async function bajar(traer: Traer, url: string, sha256: string, destino: string, alAvanzar: (hecho: number) => void = () => {}, signal?: AbortSignal) {
  if (existsSync(destino) && await suma(destino) === sha256) return;
  mkdirSync(dirname(destino), { recursive: true });
  const medio = destino + '.medio', h = createHash('sha256');
  try {
    const r = await traer(url, { signal });
    if (!r.ok || !r.body) throw new Aviso(`GitHub contesta ${r.status} al bajarla. Prueba dentro de un rato.`);
    let hecho = 0, dicho = 0;
    const contar = new Transform({ transform(t: Buffer, _c, sigue) {
      h.update(t); hecho += t.length;
      if (Date.now() - dicho > 150) { dicho = Date.now(); alAvanzar(hecho); }
      sigue(null, t);
    } });
    await pipeline(Readable.fromWeb(r.body as never), contar, createWriteStream(medio), { signal });
    if (h.digest('hex') !== sha256) throw new Aviso('Lo que ha llegado no es lo publicado, así que no lo instalo. Prueba otra vez.');
    rmSync(destino, { force: true });
    renameSync(medio, destino);
  } catch (e) { rmSync(medio, { force: true }); throw e; }
}
