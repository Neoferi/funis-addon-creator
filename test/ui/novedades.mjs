/** Varias caras y tamaño del UV, capas, bloques animados, módulo de scripts y vista previa con mano y llamas. */
import fs from 'node:fs'; import path from 'node:path'; import { start, sandbox } from './lib.mjs';
const box = sandbox('novedades'); let bad = 0; const ok = (c, m) => { console.log((c ? 'ok    ' : 'FALLO ') + m); if (!c) bad++; };
const put = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof d === 'string' || d instanceof Uint8Array ? d : JSON.stringify(d, null, '\t')); }, read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const { encodePng, decodePng } = await import('../../src/shared/image.js');
const img = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) d.set(f(i % w, Math.floor(i / w)), i * 4); return encodePng({ width: w, height: h, data: d }); };
const face = (x, y) => ({ uv: [x, y], uv_size: [8, 8] }), GEO = box.rp + 'models/entity/caja.geo.json', TEX = box.rp + 'textures/entity/caja.png';
put(GEO, { format_version: '1.12.0', 'minecraft:geometry': [{ description: { identifier: 'geometry.caja', texture_width: 32, texture_height: 32 }, bones: [{ name: 'caja', pivot: [0, 0, 0], cubes: [{ origin: [-4, 0, -4], size: [8, 8, 8], uv: { north: face(0, 0), south: face(8, 0), east: face(0, 8), west: face(8, 8), up: face(16, 0), down: face(16, 8) } }] }] }] });
put(TEX, await img(32, 32, (x, y) => [x * 7, y * 7, 90, 255]));
const client = (key, id, extra) => ({ format_version: '1.10.0', [key]: { description: { identifier: id, materials: { default: 'entity_alphatest' }, textures: { default: 'textures/entity/caja' }, geometry: { default: 'geometry.caja' }, render_controllers: ['controller.render.default'], ...extra } } });
put(box.rp + 'entity/caja.entity.json', client('minecraft:client_entity', 'demo:caja'));
const PALO = box.rp + 'models/entity/palo.geo.json'; put(PALO, { format_version: '1.16.0', 'minecraft:geometry': [{ description: { identifier: 'geometry.palo', texture_width: 32, texture_height: 32 }, bones: [{ name: 'item', pivot: [0, 24, 0], binding: 'q.item_slot_to_bone_name(c.item_slot)', cubes: [{ origin: [-1, 20, -1], size: [2, 20, 2], uv: [0, 0] }] }] }] });
put(box.rp + 'attachables/palo.json', client('minecraft:attachable', 'demo:palo', { geometry: { default: 'geometry.palo' } }));
put(box.rp + 'textures/blocks/brasa.png', await img(16, 16, (x, y) => [200, x * 9, y * 9, 255]));
const t = await start('novedades', { users: box.users, size: [1600, 960] }), { app, w } = t, wait = (n) => w.waitForTimeout(n);
const go = async (n) => { await w.keyboard.press('Control+p'); await wait(300); await w.keyboard.type(n); await wait(400); await w.keyboard.press('Enter'); await wait(1200); }, save = async () => { await w.keyboard.press('Control+s'); await wait(800); await w.waitForFunction(() => !document.querySelector('.tab[aria-selected=true] .mod')); };
await t.open('Demo');

// ---------- UV ----------
await go('caja.geo'); await w.waitForSelector('canvas.view3d'); await w.click('.modes .tool:has-text("Modelar")'); await wait(400);
const uv = await w.locator('canvas.uvview').boundingBox(); await w.click('.uvtools button:has-text("Encajar")');
const z = Math.min((uv.width - 12) / 32, (uv.height - 12) / 32), at = (x, y) => [uv.x + (uv.width - 32 * z) / 2 + x * z, uv.y + Math.min(8, (uv.height - 32 * z) / 2) + y * z], cube = () => read(GEO)['minecraft:geometry'][0].bones[0].cubes[0];
await w.mouse.click(...at(4, 4)); await wait(400); await w.mouse.click(...at(4, 4)); await wait(200);
await w.keyboard.down('Shift'); await w.mouse.click(...at(12, 4)); await w.keyboard.up('Shift'); await wait(300);
ok((await w.locator('.uvtools').innerText()).includes('2 caras elegidas'), 'Mayús + clic elige otra cara'); await t.shot('uv-varias');
const drag = async (a, b) => { await w.mouse.move(...at(...a)); await w.mouse.down(); await w.mouse.move(...at(...b), { steps: 8 }); await w.mouse.up(); await wait(400); };
await drag([4, 4], [4, 24]); await save(); let c = cube(); ok(c.uv.north.uv.join() === '0,20' && c.uv.south.uv.join() === '8,20' && c.uv.east.uv.join() === '0,8', 'las dos caras se mueven juntas y las demás no: ' + c.uv.north.uv + ' / ' + c.uv.south.uv);
await drag([16, 28], [24, 32]); await save(); c = cube(); ok(c.uv.north.uv_size.join() === '12,12' && c.uv.south.uv.join() === '12,20', 'y cambian de tamaño juntas: ' + c.uv.north.uv_size + ' en ' + c.uv.south.uv);
await w.keyboard.press('Control+z'); await wait(400); await save(); ok(cube().uv.north.uv_size.join() === '8,8', 'Ctrl+Z las devuelve a la vez');
await drag([30.5, 1], [6, 17]); ok(/2 caras elegidas/.test(await w.locator('.uvtools').innerText()), 'un recuadro desde lo vacío elige las caras que quedan dentro');
await w.click('.uvtools button:has-text("Tamaño del UV")'); await wait(300); await w.click('dialog button:has-text("× 2")'); await t.shot('uv-tamano'); await w.click('dialog button:has-text("Aplicar")'); await wait(500); await save();
const g = read(GEO)['minecraft:geometry'][0]; ok(g.description.texture_width === 64 && g.bones[0].cubes[0].uv.east.uv.join() === '0,16' && g.bones[0].cubes[0].uv.east.uv_size.join() === '16,16' && g.bones[0].cubes[0].size.join() === '8,8,8', 'compensar UV dobla las coordenadas y no la pieza');

// ---------- Capas ----------
await go('textures/entity/caja.png'); await w.waitForSelector('canvas.pixels'); const px = async () => { const p = await decodePng(fs.readFileSync(TEX)); return p.data; }, before = await px();
await w.locator('.layers button:has-text("Añadir capa")').click(); await wait(300); ok(await w.locator('.layers li').count() === 2, 'la primera capa nueva deja la imagen como fondo');
const cv = await w.locator('canvas.pixels').boundingBox(), mid = [cv.x + cv.width / 2 + 3, cv.y + cv.height / 2 + 3]; await w.keyboard.press('b'); await w.mouse.click(...mid); await wait(300); await save(); const one = await px(); let diff = 0; for (let i = 0; i < one.length; i += 4) if ([0, 1, 2].some((k) => one[i + k] !== before[i + k])) diff++;
ok(diff === 1, 'se pinta en la capa y el PNG sale mezclado (' + diff + ' píxel)'); await t.shot('capas');
await w.locator('.layers li').first().locator('button').first().click(); await wait(300); await save(); ok(Buffer.compare(Buffer.from(await px()), Buffer.from(before)) === 0, 'al ocultar la capa, el PNG vuelve a ser el de antes');
await w.keyboard.press('Control+w'); await wait(500); await go('textures/entity/caja.png'); await wait(500); ok(await w.locator('.layers li').count() === 2 && await w.locator('.layers li.off').count() === 1, 'al volver a abrir la textura siguen las capas');
await w.locator('.layers li').first().locator('button').first().click(); await wait(200); await w.click('.layers button:has-text("Unir todas")'); await wait(300); ok(await w.locator('.layers li').count() === 0, 'unir todas deja una sola imagen'); await save(); ok(Buffer.compare(Buffer.from(await px()), Buffer.from(one)) === 0, 'y con los mismos píxeles');
await w.keyboard.press('Control+w'); await wait(500); await go('textures/entity/caja.png'); await wait(500); ok(await w.locator('.layers li').count() === 0, 'y al volver a abrirla no reaparecen las capas');
// Con un disco lento, cerrar justo al guardar no puede dejar a medias el quitar las capas
await w.click('.layers button:has-text("Añadir capa")'); await wait(300); await save(); await w.click('.layers button:has-text("Unir todas")'); await wait(300);
await app.evaluate(({ ipcMain }) => { const h = ipcMain._invokeHandlers.get('trash'); ipcMain._invokeHandlers.set('trash', async (...a) => { await new Promise((r) => setTimeout(r, 4000)); ipcMain._invokeHandlers.set('trash', h); return h(...a); }); });
await save(); await w.keyboard.press('Control+w'); await wait(100); await go('textures/entity/caja.png'); await wait(300); ok(await w.locator('.layers li').count() === 0, 'ni cerrando mientras se guarda en un disco lento'); await wait(4000); await w.keyboard.press('Control+w'); await wait(400);

// ---------- Bloque animado ----------
await go('blocks/brasa.png'); await wait(500); await w.click('.flipbook button:has-text("Crear fotogramas")'); await wait(500); await w.fill('.flipbook input[type=number]', '5'); await w.click('.flipbook button:has-text("Animar en el juego")'); await wait(1200); await t.shot('flipbook');
const flip = box.rp + 'textures/flipbook_textures.json', terrain = box.rp + 'textures/terrain_texture.json'; ok(fs.existsSync(flip) && read(flip)[0]?.flipbook_texture === 'textures/blocks/brasa' && read(flip)[0].ticks_per_frame === 5 && read(terrain).texture_data[read(flip)[0].atlas_tile]?.textures === 'textures/blocks/brasa', 'la textura queda animada y con su nombre de bloque');
await save(); const s = await decodePng(fs.readFileSync(box.rp + 'textures/blocks/brasa.png')); ok(s.width === 16 && s.height === 64, 'la imagen tiene cuatro fotogramas');
await w.click('.flipbook button:has-text("Quitar animación")'); await wait(1000); ok(read(flip).length === 0, 'y se puede quitar');

// ---------- Primer script ----------
await w.keyboard.press('Control+n'); await w.waitForSelector('.presetlist'); await w.fill('.presetside input', 'behavior'); await wait(200); await w.locator('.presetrow:has-text("Archivo vacío")').first().click(); await w.fill('.presetform [data-k=id]', 'scripts/inicio.js'); await wait(400); await w.click('.presetform button[type=submit]'); await wait(1500);
const m = read(box.bp + 'manifest.json'); ok(m.modules.find((x) => x.type === 'script')?.entry === 'scripts/inicio.js' && m.dependencies?.some((d) => d.module_name === '@minecraft/server'), 'el primer script añade su módulo al manifest');

// ---------- Vista previa ----------
const fold = async () => { if (!await w.locator('details.card[open] >> text=Jugador para comparar').count()) await w.click('details.card > summary:has-text("Escena")'); };
await go('caja.entity'); await wait(1500); if (!await w.locator('.preview canvas').count()) { await w.locator('button:has-text("Vista previa")').first().click(); await wait(1500); } await fold(); await w.click('label.check:has-text("En llamas")'); await wait(1200); await t.shot('llamas');
await go('attachables/palo.json'); await wait(1500); await fold(); await w.click('label.check:has-text("Jugador para comparar")'); await wait(1200); ok(await w.locator('label.field:has-text("Mano")').count() > 0, 'el objeto en la mano deja elegir cuál'); await t.shot('mano');
await w.selectOption('label.field:has-text("Mano") select', 'off_hand'); await wait(1200); await t.shot('mano-izquierda'); await w.click('label.check:has-text("Jugador para comparar")'); await wait(700);
put(PALO, { ...read(PALO), format_version: '1.12.0' }); await wait(2500); ok((await w.locator('.preview').innerText()).includes('su «format_version» debe ser 1.16.0') && !await w.locator('label.field:has-text("Mano")').count(), 'con formato 1.12 avisa de que el juego no lo une a la mano');
await go('palo.geo'); await w.waitForSelector('canvas.view3d'); await w.click('.modes .tool:has-text("Modelar")'); await wait(500); await w.locator('.modeler canvas.uvview').click({ position: { x: 20, y: 20 } }); await wait(300);
{ const row = w.locator('.modeler [title*="une el hueso"]').first(); if (!await row.count()) await w.locator('.modeler :text-is("item")').first().click(); await wait(500); const f = w.locator('.modeler label:has([title*="une el hueso"]) input'); await f.fill('q.item_slot_to_bone_name(c.item_slot) '); await f.press('Enter'); await wait(500); await save(); ok(read(PALO).format_version === '1.16.0', 'al tocar el modelo, sube el formato a 1.16.0: ' + read(PALO).format_version); }
ok(!t.errors.length, 'sin errores internos ' + t.errors.slice(0, 3).join(' | ')); const e = await t.toasts(); ok(!e.length, 'sin avisos de error ' + e.join(' | '));
console.log(bad ? bad + ' fallos' : 'Todo bien'); await app.evaluate(({ app: x }) => x.exit(0)).catch(() => {}); fs.rmSync(box.users, { recursive: true, force: true, maxRetries: 5 }); process.exit(bad ? 1 : 0);
