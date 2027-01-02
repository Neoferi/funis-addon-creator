/** Cierre de golpe con cambios sin guardar, y un addon hecho fuera de Funis que se edita sin perder nada suyo. */
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { start, sandbox, S } from './lib.mjs';
const box = sandbox('recupera'); let bad = 0; const ok = (c, m) => { console.log((c ? 'ok    ' : 'FALLO ') + m); if (!c) bad++; };
const put = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); }, get = (f) => fs.readFileSync(f, 'utf8');
// Campos que este programa no conoce, comentarios, CRLF y una sangría propia
const geo = '{\r\n   // modelo de otro programa\r\n   "format_version": "1.12.0",\r\n   "x_editor": { "version": 7 },\r\n   "minecraft:geometry": [\r\n      {\r\n         "description": { "identifier": "geometry.ajeno", "texture_width": 16, "texture_height": 16, "x_autor": "ana" },\r\n         "bones": [\r\n            { "name": "raiz", "pivot": [0, 0, 0], "x_color": 3, "cubes": [ { "origin": [-2, 0, -2], "size": [4, 4, 4], "uv": [0, 0], "x_nota": "mía" } ] }\r\n         ]\r\n      }\r\n   ]\r\n}\r\n';
const item = '{\r\n  /* objeto ajeno */\r\n  "format_version": "1.21.40",\r\n  "minecraft:item": { "description": { "identifier": "demo:llave" }, "components": { "minecraft:icon": "llave", "demo:raro": { "a": 1.0 } } }\r\n}\r\n';
put(box.rp + 'models/entity/ajeno.geo.json', geo); put(box.bp + 'items/llave.json', item); put(box.bp + 'items/llave.json.0a1b2c3d.tmp', 'a medias'); const old = new Date(Date.now() - 3600e3); fs.utimesSync(box.bp + 'items/llave.json.0a1b2c3d.tmp', old, old);
const png = fs.readFileSync(new URL('../../assets/icon.png', import.meta.url)); put(box.rp + 'textures/items/llave.png', png);
const boot = (keep) => start('recupera', { users: box.users, format: false, keep }), go = async (w, q) => { await w.keyboard.press('Control+p'); await w.fill('dialog input', q); await w.waitForTimeout(200); await w.locator('dialog .pick button').first().click(); await w.waitForTimeout(700); };
let t = await boot(false), w = t.w;
await t.open('Demo'); await w.waitForTimeout(500);
ok(!fs.existsSync(box.bp + 'items/llave.json.0a1b2c3d.tmp'), 'el resto de un guardado cortado sale del addon'); const find = (d) => fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).map(String) : [];
ok(find(S + 'data-recupera/backups').some((f) => /llave\.json\.\d+\.bak$/.test(f)), 'y queda en el historial'); ok(get(box.rp + 'models/entity/ajeno.geo.json') === geo && get(box.bp + 'items/llave.json') === item, 'abrir no cambia ningún archivo');
// Un cambio desde el taller 3D conserva lo que no entiende
await go(w, 'ajeno.geo'); await w.waitForSelector('canvas.view3d'); await w.waitForTimeout(900); await w.locator('.outliner .obj', { hasText: 'raiz' }).first().click(); await w.waitForTimeout(300); if (!(await w.locator('.outliner .obj', { hasText: 'Cubo 1' }).count())) await w.keyboard.press('ArrowRight'); await w.locator('.outliner .obj', { hasText: 'Cubo 1' }).first().click(); await w.waitForTimeout(300);
const size = w.locator('.modelright .side input').nth(3); await size.fill('6'); await size.press('Enter'); await w.waitForTimeout(300); await w.keyboard.press('Control+s'); await w.waitForTimeout(900);
const g = get(box.rp + 'models/entity/ajeno.geo.json'); ok(/"size": ?\[6, 4, 4\]/.test(g), 'el cambio se guarda'); ok(['// modelo de otro programa', '"x_editor"', '"x_autor": "ana"', '"x_color": 3', '"x_nota": "mía"'].every((x) => g.includes(x)) && !/[^\r]\n/.test(g), 'y se conservan los campos ajenos, los comentarios y los finales de línea');
// Texto y textura sin guardar, y se corta la corriente
await go(w, 'items llave.json'); await w.locator('.actions button', { hasText: 'Código' }).count(); await w.locator('.monaco-editor').first().click(); await w.keyboard.press('Control+End'); await w.keyboard.type('// ultima idea'); await go(w, 'llave.png'); await w.waitForTimeout(500);
await w.keyboard.press('b'); const c = await w.locator('canvas.pixels').boundingBox(); await w.mouse.click(c.x + c.width / 2, c.y + c.height / 2); await w.waitForTimeout(4500);
ok(get(box.bp + 'items/llave.json') === item, 'el borrador no toca el archivo'); ok(find(S + 'data-recupera/borradores').filter((f) => f.endsWith('.borrador')).length === 2, 'hay dos borradores');
execFileSync('taskkill', ['/PID', String(t.app.process().pid), '/T', '/F'], { stdio: 'ignore' }); await new Promise((r) => setTimeout(r, 1200));
t = await boot(true); w = t.w; await t.open('Demo'); await w.waitForSelector('dialog .drafts'); ok(await w.locator('dialog .drafts li').count() === 2, 'al volver ofrece los dos archivos'); await t.shot('recuperar');
await w.locator('dialog button', { hasText: 'Recuperar' }).click(); await w.waitForTimeout(1500);
ok(await w.locator('.tab .mod').count() === 1, 'el texto se abre sin guardar'); ok(!fs.readFileSync(box.rp + 'textures/items/llave.png').equals(png), 'la textura se recupera'); ok(find(S + 'data-recupera/backups').some((f) => /llave\.png\.\d+\.bak$/.test(f)), 'y la anterior queda en el historial');
await go(w, 'items llave.json'); await w.keyboard.press('Control+s'); await w.waitForTimeout(900); ok(get(box.bp + 'items/llave.json') === item + '// ultima idea', 'al guardar queda lo último escrito'); await w.waitForTimeout(400); ok(!find(S + 'data-recupera/borradores').some((f) => f.endsWith('.borrador')), 'y ya no quedan borradores');
ok(!t.errors.length, 'sin errores internos ' + t.errors.slice(0, 3).join(' | ')); const e = await t.toasts(); ok(!e.length, 'sin avisos de error ' + e.join(' | '));
console.log(bad ? bad + ' fallos' : 'Todo bien'); await t.app.evaluate(({ app: x }) => x.exit(0)).catch(() => {}); fs.rmSync(box.users, { recursive: true, force: true, maxRetries: 5 }); process.exit(bad ? 1 : 0);
