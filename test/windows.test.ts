import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { bajar } from '../src/bajar';
import { argumentos, leerRegistro, tipoDe } from '../src/windows';

const REG = `\r
HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{6E0B5C1D}_is1\r
    DisplayName    REG_SZ    Atomic Download\r
    DisplayVersion    REG_SZ    1.9.46\r
\r
HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\abc\r
    DisplayName    REG_SZ    Atomic Elo 0.1.55\r
    UninstallString    REG_SZ    "C:\\x\\Uninstall Atomic Elo.exe" /currentuser\r
    DisplayVersion    REG_SZ    0.1.55\r
\r
HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\def\r
    DisplayName    REG_SZ    Atomic Dos Palabras versi\xf3n 2.0\r
    DisplayVersion    REG_SZ    2.0\r
\r
HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ghi\r
    DisplayName    REG_SZ    Atomicity Pro 3.0\r
    DisplayVersion    REG_SZ    3.0\r
`;
test('lo instalado, del registro de Windows', () => {
  assert.deepEqual(leerRegistro(REG), { download: '1.9.46', elo: '0.1.55', dospalabras: '2.0' });
  assert.deepEqual(leerRegistro(''), {});
});
test('cada instalador, con sus argumentos', () => {
  const d = mkdtempSync(join(tmpdir(), 'hub-')), f = join(d, 'x.exe');
  const tipo = (t: string) => { writeFileSync(f, Buffer.concat([Buffer.alloc(900_000), Buffer.from(t)])); return tipoDe(f); };
  assert.equal(tipo('name="JR.Inno.Setup"'), 'inno'); assert.equal(tipo('Nullsoft.NSIS.exehead'), 'nsis'); assert.equal(tipo('nada'), 'otro');
  assert.ok(argumentos('inno', true).includes('/ACTUALIZAR=1')); assert.ok(!argumentos('inno', false).includes('/ACTUALIZAR=1'));
  assert.deepEqual(argumentos('nsis', false), ['/S']); assert.deepEqual(argumentos('otro', true), []);
});
test('solo se queda lo que es byte a byte lo publicado', async () => {
  const d = mkdtempSync(join(tmpdir(), 'hub-')), f = join(d, 'sub', 'a.exe'), datos = Buffer.from('hola'), buena = createHash('sha256').update(datos).digest('hex');
  let veces = 0;
  const traer = async () => { veces++; return new Response(datos); };
  await assert.rejects(bajar(traer, 'u', '0'.repeat(64), f), /no es lo publicado/);
  assert.deepEqual(readdirSync(join(d, 'sub')), []);
  await bajar(traer, 'u', buena, f);
  assert.equal(readFileSync(f, 'utf8'), 'hola');
  await bajar(traer, 'u', buena, f);
  assert.equal(veces, 2, 'lo ya bajado no se baja otra vez');
  const corte = new AbortController(); corte.abort();
  await assert.rejects(bajar(traer, 'u', buena, f + '2', () => {}, corte.signal));
  assert.ok(!existsSync(f + '2'));
  await assert.rejects(bajar(async () => new Response('', { status: 404 }), 'u', buena, f + '3'), /404/);
});
