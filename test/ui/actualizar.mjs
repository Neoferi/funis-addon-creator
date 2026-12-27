/** Versión nueva del programa de principio a fin: aviso, descarga, copia, cambio y reinicio. GitHub y el programa son de mentira. */
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import crypto from 'node:crypto'; import { start, sandbox, S } from './lib.mjs';
import { compile, hasCsc } from '../../scripts/csc.js'; import { writeZip } from '../../src/main/archive.js';
if (!hasCsc()) { console.log('ok    sin compilador de Windows: no se prueba'); process.exit(0); }
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok    ' : 'FALLO ') + m); if (!c) bad++; };
const box = sandbox('actualizar'), T = S + 'actualizar/', dir = T + 'Programa/', next = T + 'nueva/', EXE = 'Funis Addon Creator.exe', data = S + 'data-actualizar';
fs.rmSync(T, { recursive: true, force: true }); for (const d of [dir, next]) fs.mkdirSync(d, { recursive: true });
// Programa de mentira: apunta que se abrió y confirma, como hace el de verdad
fs.writeFileSync(T + 'p.cs', `using System.IO; static class P { static void Main(string[] a) { File.AppendAllText(@"${path.resolve(T, 'abierto.txt')}", string.Join(" ", a)); File.Delete(@"${path.resolve(data, 'actualizando')}"); } }`);
for (const [d, v] of [[dir, '1.5.0'], [next, '9.0.0']]) { compile(d + EXE, { source: T + 'p.cs', icon: null, version: v }); compile(d + 'Mantenimiento.exe', { icon: null, version: v }); fs.writeFileSync(d + 'version.txt', v); fs.writeFileSync(d + 'archivos.txt', [EXE, 'Mantenimiento.exe', 'version.txt', 'archivos.txt'].join('\n')); }
await writeZip(T + 'z.zip', fs.readdirSync(next).map((f) => ({ name: 'Funis Addon Creator/' + f, data: fs.readFileSync(next + f) })));
const zip = fs.readFileSync(T + 'z.zip'), asked = [], srv = http.createServer((q, r) => { asked.push(q.url); r.end(q.url === '/zip' ? zip : JSON.stringify({ tag_name: 'v9.0.0', body: 'Novedades de prueba', assets: [{ name: 'Funis-Addon-Creator-9.0.0-windows.zip', size: zip.length, digest: 'sha256:' + crypto.createHash('sha256').update(zip).digest('hex'), browser_download_url: 'https://github.com/prueba.zip' }] })); });
await new Promise((r) => srv.listen(0, '127.0.0.1', r)); process.env.FAC_APP_DIR = path.resolve(dir);
const t = await start('actualizar', { users: box.users }), { app, w } = t;
await app.evaluate(({ net }, port) => { net.fetch = (u) => fetch(`http://127.0.0.1:${port}/${u.includes('api.github.com') ? 'api' : 'zip'}`).then((r) => { Object.defineProperty(r, 'url', { value: '' }); return r; }); }, srv.address().port);
await w.waitForTimeout(500); ok(asked.length === 0, 'no consulta nada si no se pide');
await t.open('Demo'); await w.click('.appversion'); ok(/Tienes la versión/.test(await w.locator('dialog').innerText()) && !await w.locator('dialog input[type=checkbox]').isChecked(), 'enseña la versión, con el aviso automático apagado');
await w.click('dialog >> text=Buscar ahora'); await w.waitForSelector('dialog >> text=Novedades de prueba'); await t.shot('app-nueva');
await w.click('dialog >> text=/^Descargar$/'); await w.waitForSelector('dialog >> text=Instalar y reiniciar'); ok(/No lleva firma digital/.test(await w.locator('dialog').innerText()), 'dice que no lleva firma'); ok(fs.readFileSync(dir + 'version.txt', 'utf8') === '1.5.0', 'todavía no cambia nada'); await t.shot('app-lista');
ok(!t.errors.length, 'sin errores internos ' + t.errors.slice(0, 3).join(' | '));
const closed = new Promise((r) => app.on('close', r)); await w.click('dialog >> text=Instalar y reiniciar'); await Promise.race([closed, new Promise((r) => setTimeout(r, 15000))]);
for (let i = 0; i < 100 && !(fs.existsSync(T + 'abierto.txt') && !fs.existsSync(dir + '.anterior')); i++) await new Promise((r) => setTimeout(r, 200));
ok(fs.readFileSync(dir + 'version.txt', 'utf8') === '9.0.0' && !fs.existsSync(dir + '.nuevo'), 'cambia de versión al cerrarse'); ok(fs.existsSync(T + 'abierto.txt') && fs.readFileSync(T + 'abierto.txt', 'utf8') === '--actualizado', 'abre la versión nueva');
const saved = data + '/antes-de-actualizar', c = fs.existsSync(saved) ? fs.readdirSync(saved) : []; ok(c.length === 1 && fs.existsSync(`${saved}/${c[0]}/settings.json`) && fs.existsSync(`${saved}/${c[0]}/Demo BP/manifest.json`) && fs.existsSync(`${saved}/${c[0]}/Demo RP/manifest.json`), 'guarda ajustes y los dos packs');
srv.close(); console.log(bad ? bad + ' fallos' : 'Todo bien'); await app.evaluate(({ app: x }) => x.exit(0)).catch(() => {}); for (const d of [box.users, T]) fs.rmSync(d, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); process.exit(bad ? 1 : 0);
