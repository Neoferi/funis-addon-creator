/** Lo nuevo llevado al límite: capas al azar y deshacer todo, capas en el taller 3D, y objetos y criaturas oficiales con mano y llamas. */
import fs from 'node:fs'; import path from 'node:path'; import { start, sandbox, R } from './lib.mjs';
const name = 'limites' + (process.argv[2] ?? ''), box = sandbox(name); let bad = 0; const ok = (c, m) => { console.log((c ? 'ok    ' : 'FALLO ') + m); if (!c) bad++; };
const put = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof d === 'string' || d instanceof Uint8Array ? d : JSON.stringify(d, null, '\t')); };
const { encodePng, decodePng } = await import('../../src/shared/image.js'), W = 16, H = 16, data = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) data.set([(i * 13) % 256, (i * 7) % 256, i, i % 5 ? 255 : (i * 3) % 256], i * 4);
const TEX = box.rp + 'textures/entity/azar.png', px = async () => Buffer.from((await decodePng(fs.readFileSync(TEX))).data); put(TEX, await encodePng({ width: W, height: H, data }));
put(box.rp + 'models/entity/azar.geo.json', { format_version: '1.12.0', 'minecraft:geometry': [{ description: { identifier: 'geometry.azar', texture_width: W, texture_height: H }, bones: [{ name: 'azar', pivot: [0, 0, 0], cubes: [{ origin: [-4, 0, -4], size: [8, 8, 8], uv: { north: { uv: [0, 0], uv_size: [16, 16] }, up: { uv: [0, 0], uv_size: [16, 16] } } }] }] }] });
put(box.rp + 'entity/azar.entity.json', { format_version: '1.10.0', 'minecraft:client_entity': { description: { identifier: 'demo:azar', materials: { default: 'entity_alphatest' }, textures: { default: 'textures/entity/azar' }, geometry: { default: 'geometry.azar' }, render_controllers: ['controller.render.default'] } } });
const vanilla = R + 'libs/vanilla/resource_pack/', worn = ['bow.json', 'crossbow.entity.json', 'shield.entity.json', 'trident.entity.json', 'iron_chestplate.json'], mobs = ['zombie', 'ghast', 'slime', 'ender_dragon', 'bee', 'creeper', 'armor_stand'].map((n) => fs.readdirSync(vanilla + 'entity').find((f) => f.startsWith(n + '.'))).filter(Boolean);
for (const f of worn) put(box.rp + 'attachables/' + f, fs.readFileSync(vanilla + 'attachables/' + f)); for (const f of mobs) put(box.rp + 'entity/' + f, fs.readFileSync(vanilla + 'entity/' + f));
const t = await start(name, { users: box.users, size: [1600, 960] }), { app, w } = t, wait = (n) => w.waitForTimeout(n);
const go = async (n) => { await w.keyboard.press('Control+p'); await wait(250); await w.keyboard.type(n); await wait(350); await w.keyboard.press('Enter'); await wait(900); }, save = async () => { await w.keyboard.press('Control+s'); await wait(600); await w.waitForFunction(() => !document.querySelector('.tab[aria-selected=true] .mod')); };
await t.open('Demo');

// ---------- Capas al azar ----------
const names2 = () => w.locator('.layers li').evaluateAll((l) => l.map((x) => x.innerText + x.classList.contains('off')).join('|')); let seed = +(process.argv[2] ?? 7); const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
await go('textures/entity/azar.png'); await w.waitForSelector('canvas.pixels'); const first = await px(), undo = w.locator('.tools button[title^="Deshacer"]'), redo = w.locator('.tools button[title^="Rehacer"]');
const cv = await w.locator('canvas.pixels').boundingBox(), done = [], names = ['Añadir capa', 'Duplicar capa', 'Subir capa', 'Bajar capa', 'Eliminar capa'];
await w.locator('.layers button:has-text("Añadir capa")').click();
for (let i = 0; i < 70; i++) {
  const k = rnd(10);
  if (k < 4) { await w.locator('.tools [data-tool=' + ['pencil', 'bucket', 'eraser', 'rect', 'line'][rnd(5)] + ']').click(); const p = [cv.x + cv.width / 2 + rnd(300) - 150, cv.y + cv.height / 2 + rnd(300) - 150]; await w.mouse.move(...p); await w.mouse.down(); await w.mouse.move(p[0] + rnd(160) - 80, p[1] + rnd(160) - 80, { steps: 3 }); await w.mouse.up(); done.push('pintar'); continue; }
  if (k === 4) { const s = w.locator('.layers input[type=range]'); if (await s.count()) { await s.fill(String(rnd(101))); done.push('opacidad'); } continue; }
  if (k === 5) { const l = w.locator('.layers li button.ghost'); if (await l.count()) { await l.nth(rnd(await l.count())).click(); done.push('ver'); } continue; }
  if (k === 6) { const l = w.locator('.layername'); if (await l.count()) { await l.nth(rnd(await l.count())).click(); done.push('elegir'); } continue; }
  if (k === 7 && i % 3 === 0) { const b = w.locator('.layers button:has-text("Unir con la de abajo")'); if (await b.count() && await b.isEnabled()) { await b.click(); done.push('unir'); } continue; }
  const b = w.locator(`.layers button[title="${names[rnd(5)]}"]`); if (await b.count() && await b.isEnabled()) { await b.click(); done.push('orden'); } else if (!await w.locator('.layers li').count()) await w.locator('.layers button:has-text("Añadir capa")').click();
}
await save(); const last = await px(), layers = await names2(); await t.shot('limites-capas');
await w.locator('canvas.pixels').focus(); let n = 0; while (await undo.isEnabled() && n < 300) { await w.keyboard.press('Control+z'); n++; if (n % 10 === 0) await wait(30); } await save();
ok(n > 20 && (await px()).equals(first), `deshacer ${n} pasos al azar deja la textura original`);
while (await redo.isEnabled() && n > -300) { await w.keyboard.press('Control+y'); n--; } await save(); ok((await px()).equals(last) && await names2() === layers, 'y rehacerlos devuelve el mismo dibujo y las mismas capas');
await w.keyboard.press('Control+w'); await wait(400); await go('textures/entity/azar.png'); ok(await names2() === layers, 'al reabrir están las mismas capas'); await w.keyboard.press('Control+w'); await wait(400);

// ---------- Capas en el taller 3D ----------
put(TEX, await encodePng({ width: W, height: H, data })); await wait(800); await go('azar.geo'); await w.waitForSelector('canvas.view3d'); await w.click('.modes .tool:has-text("Pintar")'); await wait(900);
const lay = (s) => w.locator('.modeler .layers, .modelright .layers').locator(s); await lay('button:has-text("Añadir capa")').first().click(); await wait(500); ok(await lay('li').count() === 2, 'el taller 3D también tiene capas');
const uv = await w.locator('canvas.uvview').boundingBox(); await w.locator('.uvtools button:has-text("Encajar")').click(); await wait(200); await w.keyboard.press('b'); await w.mouse.click(uv.x + uv.width / 2, uv.y + Math.min(uv.height, uv.width) / 2); await wait(400); await t.shot('limites-3d'); await save(); const p3 = await px(); ok(!p3.equals(first), 'pintar en la capa cambia la textura');
await lay("li").first().locator('button').first().click(); await wait(300); await save(); ok((await px()).equals(first), 'ocultarla la deja como estaba'); await w.keyboard.press('Control+z'); await wait(300); await save(); ok((await px()).equals(p3), 'Ctrl+Z la vuelve a enseñar');
await lay('button:has-text("Unir todas")').click(); await wait(400); await save(); ok(await lay("li").count() === 0 && (await px()).equals(p3), 'unir todas no cambia el dibujo');

// ---------- Mano y llamas con archivos oficiales ----------
const fold = async () => { if (!await w.locator('details.card[open] >> text=Jugador para comparar').count()) await w.click('details.card > summary:has-text("Escena")'); }, tick = async (label, on) => { const c = w.locator(`label.check:has-text("${label}") input:visible`).first(); if (await c.isChecked() !== on) await c.click(); await wait(500); };
for (const f of worn) { await go('attachables/' + f); await wait(500); await fold(); await tick('Jugador para comparar', true); const s = w.locator('label.field:has-text("Mano") select:visible'); if (await s.count()) { await s.selectOption('off_hand'); await wait(400); await s.selectOption('main_hand'); await wait(500); } else if (/shield|trident/.test(f)) ok(false, f + ' no deja elegir la mano'); await t.shot('mano-' + f.split('.')[0]); }
await tick('Jugador para comparar', false);
for (const f of mobs) { await go('entity/' + f); await wait(600); await fold(); await tick('En llamas', true); await t.shot('fuego-' + f.split('.')[0]); await tick('En llamas', false); }
ok(!t.errors.length, 'sin errores internos ' + t.errors.slice(0, 3).join(' | ')); const e = await t.toasts(); ok(!e.length, 'sin avisos de error ' + e.join(' | '));
console.log(bad ? bad + ' fallos' : 'Todo bien'); await app.evaluate(({ app: x }) => x.exit(0)).catch(() => {}); fs.rmSync(box.users, { recursive: true, force: true, maxRetries: 5 }); process.exit(bad ? 1 : 0);
