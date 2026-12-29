// Editor de estructuras: selección, copiar y pegar, pincel, formularios, jigsaw y construcciones de Java.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { start, sandbox, mcp, S } from './lib.mjs';
import { editStructure, localPos } from '../../src/shared/structops.js';
import { Structure, readNbt, writeNbt, T } from '../../src/shared/nbt.js';
import { get } from '../../src/shared/structblock.js';

const box = sandbox('estructuras'), put = (r, f, d) => { const p = r + f; fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, d); }, js = (o) => JSON.stringify(o);
let bad = 0, p = null; const failed = [], ok = (c, m, x = '') => { console.log(c ? '  ✓' : '  ✖', m, x); if (!c) { bad++; failed.push(p?.keepFail(`${m} ${x}`, [box.bp + E])); } };
const E = 'structures/demo/sala.mcstructure', st = () => new Structure(readNbt(fs.readFileSync(box.bp + E))), name = (s, ...p) => s.palette[s.at(...p)]?.name.replace('minecraft:', '') ?? 'nada';
put(box.bp, E, editStructure(null, [{ op: 'fill', from: [0, 0, 0], to: [15, 0, 15], block: 'stone' }, { op: 'set', at: [2, 1, 2], block: { name: 'chest', states: { 'minecraft:cardinal_direction': 'north' } } }, { op: 'set', at: [4, 1, 2], block: 'oak_planks' }, { op: 'set', at: [5, 1, 2], block: { name: 'oak_stairs', states: { weirdo_direction: 1 } } }, { op: 'set', at: [6, 1, 2], block: 'mob_spawner' }, { op: 'set', at: [8, 1, 2], block: 'standing_sign' }, { op: 'set', at: [10, 1, 2], block: 'trial_spawner' }, { op: 'set', at: [12, 1, 2], block: 'vault' }, { op: 'add_entity', id: 'zombie', at: [1, 1, 1] }], { size: [16, 8, 16] }).bytes);
// Un pasillo jigsaw que se repite
const jig = (o) => ({ name: 'jigsaw', states: { facing_direction: o } }), J = (n, t) => ({ data: { id: 'JigsawBlock', name: n, target: t, target_pool: 'demo:pasillo', final_state: 'minecraft:stone', joint: 'rollable' } });
put(box.bp, 'structures/demo/tramo.mcstructure', editStructure(null, [{ op: 'fill', from: [0, 0, 0], to: [4, 0, 6], block: 'stone_bricks' }, { op: 'set', at: [2, 0, 0], block: jig(2) }, { op: 'set', at: [2, 0, 6], block: jig(3) }, { op: 'set_block_data', at: [2, 0, 0], ...J('demo:a', 'demo:b') }, { op: 'set_block_data', at: [2, 0, 6], ...J('demo:b', 'demo:a') }], { size: [5, 4, 7] }).bytes);
put(box.bp, 'worldgen/template_pools/pasillo.json', js({ format_version: '1.21.20', 'minecraft:template_pool': { description: { identifier: 'demo:pasillo' }, elements: [{ element: { element_type: 'minecraft:single_pool_element', location: 'demo/tramo' }, weight: 1 }] } }));
put(box.bp, 'worldgen/structures/mazmorra.json', js({ format_version: '1.21.20', 'minecraft:jigsaw': { description: { identifier: 'demo:mazmorra' }, start_pool: 'demo:pasillo', max_depth: 3 } }));
// Construcción de Java
const c = (o) => ({ t: T.Compound, v: new Map(Object.entries(o)) }), str = (v) => ({ t: T.String, v }), int = (v) => ({ t: T.Int, v }), list = (type, items) => ({ t: T.List, v: { t: type, items: type === T.Int ? Int32Array.from(items) : items } });
const casa = new Uint8Array(zlib.gzipSync(writeNbt({ name: '', root: new Map(Object.entries({ size: list(T.Int, [3, 2, 3]), palette: list(T.Compound, [c({ Name: str('minecraft:oak_stairs'), Properties: c({ facing: str('east'), half: str('bottom') }) }).v, c({ Name: str('otromod:cosa') }).v]), blocks: list(T.Compound, [c({ pos: list(T.Int, [0, 0, 0]), state: int(0) }).v, c({ pos: list(T.Int, [2, 1, 2]), state: int(1) }).v]), entities: list(T.Compound, []) })) }, { big: true })));
const refs = S + 'U-estructuras/refs'; put(refs, '/casa.nbt', casa);

const port = Number(process.env.FUNIS_PUERTO || 47391), call = mcp(port); p = await start('estructuras', { users: box.users, claude: port }); const { w } = p;
w.setDefaultTimeout(6000); process.on('uncaughtException', async (e) => { console.log('  ✖', e.message.split('\n').slice(0, 4).join(' | ')); console.log(p.errors.slice(0, 4).join('\n'), await p.toasts().catch(() => '')); await p.keepFail(e.stack ?? String(e), [box.bp + E]).catch(() => {}); await p.app.close().catch(() => {}); process.exit(1); });
const cfg = S + 'data-estructuras/settings.json';
await p.open('Demo');
const go = async (rel) => { await w.keyboard.press('Control+p'); await w.locator('dialog[open] input').fill(rel); await w.waitForTimeout(250); await w.keyboard.press('Enter'); await w.locator('.zonepanel:visible').waitFor(); await w.waitForTimeout(700); };
/** Espera a que el archivo exista: se escribe entero y luego aparece, así que si está, está completo. */
const made = async (rel) => { for (let t = Date.now(); !fs.existsSync(box.bp + rel) && Date.now() - t < 6000;) await w.waitForTimeout(50); };
const save = p.save, dlg = w.locator('dialog[open]'), side = w.locator('.side:visible'), btn = (n, r = side) => r.getByRole('button', { name: n, exact: true });
const canvas = w.locator('.stage canvas:visible').first(), blur = () => w.evaluate(() => document.activeElement?.blur());
const zone = async (lo, hi) => { await blur(); if (!await side.getByLabel('Desde X').count()) await w.keyboard.press('Control+a'); for (const [k, v] of [['Hasta', hi], ['Desde', lo]]) for (let i = 0; i < 3; i++) { const f = side.getByLabel(`${k} ${'XYZ'[i]}`); await f.fill(String(v[i])); await f.press('Tab'); } await blur(); };
const pick = async (n) => { await dlg.locator('input').fill(n); await w.waitForTimeout(150); await w.keyboard.press('Enter'); await w.waitForTimeout(200); };
await go('sala.mcstructure'); ok(true, 'abre el editor');

// ---- Operaciones sobre una zona
await zone([8, 1, 8], [12, 4, 12]);
await btn('Elegir bloque…').click(); await pick('glass'); await side.locator('summary', { hasText: 'Operaciones' }).click();
await side.getByLabel('Operación').selectOption('shape'); await btn('Vista previa').click(); await side.locator('.trial').waitFor(); await save(); let s = st();
ok(/glass/.test(name(s, 10, 1, 10) + name(s, 10, 2, 10)) && name(s, 8, 1, 8) !== 'glass', 'forma en la zona', name(s, 10, 2, 10));
await blur(); await w.keyboard.press('Control+z'); await w.waitForTimeout(300); await save(); ok(name(st(), 10, 2, 10) !== 'glass', 'deshacer la quita');
await side.getByLabel('Operación').selectOption('style'); await zone([0, 0, 0], [15, 7, 15]); await btn('Aplicar').click(); await w.waitForTimeout(400); await save(); s = st();
ok(name(s, 4, 1, 2) === 'spruce_planks' && name(s, 5, 1, 2) === 'spruce_stairs' && s.palette[s.at(5, 1, 2)].states.weirdo_direction === 1, 'cambia de material y conserva la orientación', name(s, 5, 1, 2));

// ---- Copiar, girar y pegar fuera: la estructura crece
await zone([4, 1, 2], [5, 1, 2]); await w.keyboard.press('Control+c'); await w.waitForTimeout(200); await w.keyboard.press('Control+v'); await side.locator('.ghostcard').waitFor();
await w.keyboard.press('r'); for (let i = 0; i < 12; i++) await w.keyboard.press('ArrowRight'); await p.shot('estructuras-pegar'); await w.keyboard.press('Enter'); await w.waitForTimeout(700); await save(); s = st();
ok(s.size.join() === '17,8,16' && name(s, 16, 1, 2) === 'spruce_planks' && name(s, 16, 1, 3) === 'spruce_stairs' && s.palette[s.at(16, 1, 3)].states.weirdo_direction === 3, 'pega girado fuera y amplía', s.size.join('×') + ' ' + name(s, 16, 1, 3));
await blur(); await w.keyboard.press('Control+z'); await w.waitForTimeout(500); await save(); ok(st().size.join() === '16,8,16', 'deshacer devuelve el tamaño');

// ---- Tirador de la caja: arrastrar una cara
await zone([4, 1, 4], [8, 4, 8]); await w.waitForTimeout(200);
const grab = await w.evaluate(() => { const c = [...document.querySelectorAll('.stage canvas')].find((x) => x.offsetParent), r = c.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
let found = null; for (let y = 0.2; y < 0.85 && !found; y += 0.02) for (let x = 0.2; x < 0.85 && !found; x += 0.014) { await w.mouse.move(grab[0] + grab[2] * x, grab[1] + grab[3] * y); if (await canvas.evaluate((e) => e.style.cursor) === 'grab') found = [grab[0] + grab[2] * x, grab[1] + grab[3] * y]; }
ok(!!found, 'los tiradores se notan al pasar por encima');
if (found) { const read = () => side.locator('.vec input').evaluateAll((l) => l.map((i) => i.value).join()); const a = await read(); await w.mouse.down(); await w.mouse.move(found[0] + 10, found[1] - 120, { steps: 6 }); await w.mouse.move(found[0] + 90, found[1] - 160, { steps: 6 }); await w.mouse.up(); const b = await read(); ok(a !== b, 'arrastrar cambia la caja', `${a} → ${b}`); }

// ---- Pincel: un trazo es un solo paso
await blur(); await w.keyboard.press('Escape'); await w.keyboard.press('8'); await side.getByText('Pincel', { exact: true }).waitFor();
const before = st(), n0 = [...before.layers[0]].filter((i) => before.palette[i]?.name === 'minecraft:glass').length, mid = [grab[0] + grab[2] / 2, grab[1] + grab[3] * 0.56];
await w.mouse.move(...mid); await w.mouse.down(); await w.mouse.move(mid[0] + 130, mid[1] + 20, { steps: 10 }); await w.mouse.up(); await w.waitForTimeout(900); await p.shot('estructuras-pincel'); await save();
s = st(); const n1 = [...s.layers[0]].filter((i) => s.palette[i]?.name === 'minecraft:glass').length; ok(n1 > n0 + 5, 'el pincel pinta', `${n0} → ${n1}`);
await blur(); await w.keyboard.press('Control+z'); await w.waitForTimeout(500); await save(); s = st(); ok([...s.layers[0]].filter((i) => s.palette[i]?.name === 'minecraft:glass').length === n0, 'un trazo se deshace de una vez');

// ---- Formularios: se abren tocando el bloque en el programa; aquí se busca la casilla barriendo la vista
await w.keyboard.press('1');
const block = async (n) => { for (let y = 0.25; y < 0.8; y += 0.022) for (let x = 0.2; x < 0.85; x += 0.02) { const q = [grab[0] + grab[2] * x, grab[1] + grab[3] * y]; await w.mouse.move(...q); if ((await w.locator('.overlay:visible').first().textContent()).includes(n)) { await w.mouse.click(...q); await dlg.waitFor(); return true; } } return false; };
const send = async () => { await dlg.locator('form button[type=submit]').click(); await dlg.waitFor({ state: 'detached' }); await w.waitForTimeout(200); };
const be = (s, ...q) => get(s.blockData.get(String(s.index(...q))).v, 'block_entity_data');
if (ok(await block('chest'), 'toca el cofre') ?? true) { await dlg.getByLabel('Contenido').selectOption('items'); await btn('Añadir ítem', dlg).click(); await dlg.getByPlaceholder('Ítem').fill('diamond'); await dlg.getByLabel('Cantidad').fill('5'); await p.shot('estructuras-cofre'); await send(); }
if (ok(await block('mob_spawner'), 'toca el generador') ?? true) { await dlg.getByLabel('Criatura').fill('skeleton'); await dlg.getByLabel('Cuántas cada vez').fill('3'); await send(); }
if (ok(await block('standing_sign'), 'toca el cartel') ?? true) { await dlg.getByLabel('Texto de delante').fill('Hola\nmundo'); await send(); }
if (ok(await block('trial_spawner'), 'toca el generador de pruebas') ?? true) { await btn('Añadir criatura', dlg).first().click(); await dlg.getByPlaceholder('Criatura').first().fill('husk'); await send(); }
if (ok(await block('vault'), 'toca la bóveda') ?? true) { await dlg.getByLabel('Tabla de botín').fill('loot_tables/chests/simple_dungeon.json'); await dlg.getByLabel('Llaves que pide').fill('2'); await send(); }
await save(); s = st();
const it = get(be(s, 2, 1, 2), 'Items')?.items[0]; ok(get(it, 'Name') === 'minecraft:diamond' && get(it, 'Count') === 5, 'cofre con ítems');
ok(get(be(s, 6, 1, 2), 'EntityIdentifier') === 'minecraft:skeleton' && get(be(s, 6, 1, 2), 'SpawnCount') === 3, 'generador con su criatura');
ok(get(get(be(s, 8, 1, 2), 'FrontText'), 'Text') === 'Hola\nmundo', 'cartel con texto'); ok(js([...get(get(be(s, 10, 1, 2), 'normal_config'), 'spawn_potentials').items].map((m) => get(get(get(m, 'data'), 'entity'), 'id'))) === '["minecraft:husk"]', 'generador de pruebas');
ok(get(get(get(be(s, 12, 1, 2), 'config'), 'key_item'), 'Count') === 2, 'bóveda con su llave');
await btn('Ver').first().click(); await dlg.locator('summary').first().click(); await dlg.getByLabel('Giro').fill('90'); await dlg.getByLabel('X', { exact: true }).fill('3.5'); await btn('Guardar', dlg).click(); await w.waitForTimeout(300); await p.shot('estructuras-entidades'); await dlg.getByPlaceholder('Ejemplo: zombie').fill('cow'); await btn('Añadir', dlg).click(); await w.waitForTimeout(300); await w.keyboard.press('Escape'); await save(); s = st();
ok(s.entities.length === 2 && localPos(s, s.entities[0])[0] === 3.5 && get(s.entities[0], 'Rotation').items[0] === 90, 'entidades: mover, girar y añadir', js(s.entities.map((e) => [get(e, 'identifier'), localPos(s, e), [...(get(e, 'Rotation')?.items ?? [])]])));
await btn('Revisar').click(); await dlg.waitFor(); await p.shot('estructuras-revisar'); await w.keyboard.press('Escape');
await btn('¿Cabe una criatura?').click(); await dlg.locator('input').fill('zombie'); await w.keyboard.press('Enter'); await dlg.getByText(/Cabe en/).first().waitFor(); await btn('Ver dónde cabe', dlg).first().click(); await w.waitForTimeout(200); await p.shot('estructuras-cabe'); await blur(); await w.keyboard.press('Escape');

// ---- Jigsaw
await btn('Armar edificio jigsaw').click(); await dlg.getByText(/^\d+ piezas/).waitFor(); await w.waitForTimeout(500); await p.shot('estructuras-jigsaw'); const jt = await dlg.locator('.jiginfo').textContent(); ok(/^7 piezas/.test(jt), 'arma el edificio', jt.slice(0, 60)); await btn('Guardar como estructura', dlg).click(); await made('structures/demo/mazmorra_completa.mcstructure'); await w.keyboard.press('Escape');
ok(fs.existsSync(box.bp + 'structures/demo/mazmorra_completa.mcstructure'), 'lo guarda unido');

// ---- Java, en la ventana
await blur(); await w.keyboard.press('Control+n'); await dlg.getByPlaceholder('Buscar').fill('java'); await dlg.locator('.presetrow').first().click(); const [fc] = await Promise.all([w.waitForEvent('filechooser'), dlg.locator('button[type=submit]').click()]); await fc.setFiles(refs + '/casa.nbt');
await dlg.getByText(/otromod:cosa/).waitFor(); await p.shot('estructuras-java'); await btn('Importar', dlg).click(); await made('structures/demo/casa.mcstructure'); const casaRel = box.bp + 'structures/demo/casa.mcstructure', q = new Structure(readNbt(fs.readFileSync(casaRel))); ok(name(q, 0, 0, 0) === 'oak_stairs', 'importa la construcción de Java');

// ---- Lo mismo, como lo hace Claude
let r = await call('import_structure', {}); ok(r.error && /carpeta de referencias/.test(r.text), 'sin carpeta elegida no lee nada'); r = await call('assemble_jigsaw', {}); ok(/demo:mazmorra/.test(r.text), 'lista lo que se puede armar'); r = await call('assemble_jigsaw', { id: 'demo:mazmorra', seed: 4 }); ok(!r.error && /7 piezas/.test(r.text) && r.images.length === 1, 'assemble_jigsaw lo dibuja', r.ms + ' ms'); if (r.images[0]) fs.writeFileSync(S + 'shots/estructuras-claude.png', r.images[0]);
ok(!p.errors.length, 'sin errores en la consola', p.errors.slice(0, 3).join(' | ')); const te = await p.toasts(); ok(!te.length, 'sin avisos de error', te.join(' | ')); await Promise.all(failed);
await p.app.close();
// Con la carpeta de referencias elegida
fs.writeFileSync(cfg, js({ ...JSON.parse(fs.readFileSync(cfg, 'utf8')), refDir: refs })); const p2 = await start('estructuras', { users: box.users, claude: port, keep: true }); await p2.open('Demo');
r = await call('import_structure', {}); ok(/casa\.nbt/.test(r.text), 'import_structure lista la carpeta'); r = await call('import_structure', { file: 'casa.nbt', dry_run: true }); ok(!r.error && /otromod:cosa/.test(r.text), 'en prueba da el informe'); r = await call('import_structure', { file: '../casa.nbt', path: 'structures/demo/x.mcstructure' }); ok(r.error, 'no sale de la carpeta'); r = await call('import_structure', { file: 'casa.nbt', path: 'structures/demo/casa2.mcstructure' }); ok(!r.error && fs.existsSync(box.bp + 'structures/demo/casa2.mcstructure'), 'la guarda', r.error ? r.text : '');
await p2.app.close(); console.log(bad ? `${bad} fallos` : 'todo bien'); process.exit(bad ? 1 : 0);
