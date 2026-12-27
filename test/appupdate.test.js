/** Versiones nuevas del programa, con un GitHub de mentira y en la carpeta temporal. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createAppUpdate, distrust, inspect } from '../src/main/appupdate.js';
import { writeZip } from '../src/main/archive.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'funis act ñ-')), EXE = 'Funis Addon Creator.exe';
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));
let n = 0;
async function setup({ inside = {}, tag = 'v2.0.0', digest, look, list = [EXE, 'Mantenimiento.exe', 'resources', 'archivos.txt'], url = 'https://github.com/x/y.zip' } = {}) {
  const box = path.join(tmp, String(++n)), appDir = path.join(box, 'app'), dataDir = path.join(appDir, 'data'), zip = path.join(box, 'z.zip');
  fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(path.join(dataDir, 'settings.json'), 'mío'); for (const f of [EXE, 'Mantenimiento.exe', 'archivos.txt']) fs.writeFileSync(path.join(appDir, f), 'viejo');
  const all = { [EXE]: 'nuevo', 'Mantenimiento.exe': 'nuevo', 'resources/app.asar': 'asar', 'archivos.txt': list.join('\n'), ...inside };
  await writeZip(zip, Object.entries(all).map(([k, v]) => ({ name: 'Funis Addon Creator/' + k, data: Buffer.from(v) })));
  const buf = fs.readFileSync(zip), asked = [], rel = { tag_name: tag, body: 'notas', assets: [{ name: 'Funis-Addon-Creator-2.0.0-windows.zip', size: buf.length, digest: digest ?? 'sha256:' + crypto.createHash('sha256').update(buf).digest('hex'), browser_download_url: url }] };
  const up = createAppUpdate({ fs, version: '1.5.0', appDir, dataDir, look: look ?? (async () => ({ status: 'NotSigned', subject: '', version: '2.0.0' })), fetch: async (u) => { asked.push(u); return u.includes('api.github.com') ? new Response(JSON.stringify(rel)) : new Response(buf); } });
  return { up, appDir, dataDir, asked, stage: path.join(appDir, '.nuevo') };
}

test('avisa solo de versiones más nuevas y publicadas', async () => {
  assert.equal((await (await setup({ tag: 'v1.5.0' })).up.check()).version, null); assert.equal((await (await setup({ tag: 'v1.4.9' })).up.check()).version, null); assert.equal((await (await setup({ tag: 'nightly' })).up.check()).version, null);
  const r = await (await setup()).up.check(); assert.equal(r.version, '2.0.0'); assert.equal(r.auto, true); assert.equal(r.notes, 'notas');
  assert.equal((await (await setup({ digest: '' })).up.check()).auto, false, 'sin huella no se ofrece instalar');
});
test('descarga, comprueba, copia y prepara el cambio sin tocar lo instalado', async () => {
  const t = await setup({ inside: { 'data/settings.json': 'intruso' } }); await assert.rejects(t.up.download()); await t.up.check(); await assert.rejects(t.up.apply([]));
  assert.deepEqual(await t.up.download(), { version: '2.0.0', signed: false }); assert.equal(fs.readFileSync(path.join(t.stage, 'resources/app.asar'), 'utf8'), 'asar'); assert.ok(!fs.existsSync(path.join(t.stage, 'data'))); assert.equal(fs.readFileSync(path.join(t.appDir, EXE), 'utf8'), 'viejo');
  const pack = path.join(tmp, 'Mi BP'); fs.mkdirSync(pack, { recursive: true }); fs.writeFileSync(path.join(pack, 'a.json'), '{}');
  const r = await t.up.apply([['Mi BP', pack]]); assert.equal(fs.readFileSync(path.join(r.copy, 'settings.json'), 'utf8'), 'mío'); assert.ok(fs.existsSync(path.join(r.copy, 'Mi BP/a.json'))); assert.ok(r.args.includes('/D=' + t.appDir)); assert.equal(fs.readFileSync(r.tool, 'utf8'), 'viejo', 'cambia el programa el de la versión instalada');
  await assert.rejects(t.up.apply([['No está', path.join(tmp, 'nada')]]), /copia de seguridad/);
});
test('lo dañado, incompleto o de otro autor no se queda', async () => {
  const no = async (o, re) => { const t = await setup(o); await t.up.check(); await assert.rejects(t.up.download(), re); assert.ok(!fs.existsSync(t.stage)); assert.equal(fs.readFileSync(path.join(t.appDir, EXE), 'utf8'), 'viejo'); };
  await no({ digest: 'sha256:' + '0'.repeat(64) }, /dañada/); await no({ list: [EXE, 'archivos.txt'] }, /incompleta/); await no({ list: [EXE, 'Mantenimiento.exe', 'archivos.txt', 'falta.dll'] }, /incompleta/); await no({ url: 'https://ejemplo.com/x.zip' }, /no permitida/); await no({ url: 'http://github.com/x.zip' }, /no permitida/);
  await no({ look: async (f) => ({ status: 'Valid', subject: f.includes('.nuevo') ? 'Otro' : 'Funis', version: '2.0.0' }) }, /mismo autor/);
});
test('reglas de confianza', () => {
  const v = (status, subject = '', version = '2.0.0') => ({ status, subject, version });
  assert.equal(distrust(v('NotSigned'), v('NotSigned'), '2.0.0'), ''); assert.equal(distrust(v('NotSigned'), v('Valid', 'F'), '2.0.0'), ''); assert.equal(distrust(v('Valid', 'F'), v('Valid', 'F', '2.0.0.0'), '2.0.0'), '');
  for (const [a, b] of [[v('Valid', 'F'), v('NotSigned')], [v('NotSigned'), v('HashMismatch', 'F')], [v('NotSigned'), v('NotTrusted', 'F')], [v('NotSigned'), v('NotSigned', '', '1.9.0')], [v('NotSigned'), v('NotSigned', '', '')]]) assert.notEqual(distrust(a, b, '2.0.0'), '');
});
test('arranque: confirma o avisa', async () => {
  const t = await setup(), ok = path.join(t.dataDir, 'actualizando'); assert.equal(await t.up.started(['x']), null);
  fs.writeFileSync(ok, ''); assert.equal(await t.up.started(['x', '--actualizado']), 'ok'); assert.ok(!fs.existsSync(ok)); assert.equal(await t.up.started(['--actualizacion-fallida']), 'failed');
});
test('Windows dice la firma y la versión de un programa real', { skip: process.platform !== 'win32' }, async () => {
  const r = await inspect(path.join(process.env.SystemRoot, 'System32\\notepad.exe')); assert.equal(r.status, 'Valid'); assert.match(r.version, /^\d+\./);
});
