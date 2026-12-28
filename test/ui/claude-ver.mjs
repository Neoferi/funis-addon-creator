// Claude por MCP: ver y revisar. Fotos como en el juego, criatura completa, scripts, mundo, botín, registro y referencias.
import { start, sandbox, mcp, S } from './lib.mjs';
import fs from 'node:fs'; import path from 'node:path';
import { encodePng, decodeImage } from '../../src/shared/image.js';
import { editStructure } from '../../src/shared/structops.js';
const box = sandbox('claudever'), PORT = 47936, bad = [], ok = (c, m, x = '') => { console.log(c ? '✔' : '✖', m, x); if (!c) bad.push(m); };
const put = (root, f, o) => { fs.mkdirSync(path.dirname(root + f), { recursive: true }); fs.writeFileSync(root + f, typeof o === 'string' || o instanceof Uint8Array ? o : JSON.stringify(o, null, 2)); };
const flat = async (w, h, rgb) => Buffer.from(await encodePng({ width: w, height: h, data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 ? 255 : rgb[i % 4])) }));
const man = JSON.parse(fs.readFileSync(box.bp + 'manifest.json')); man.modules.push({ type: 'script', language: 'javascript', entry: 'scripts/main.js', uuid: 'a3333333-1111-4111-8111-111111111111', version: [1, 0, 0] }); man.dependencies = [{ module_name: '@minecraft/server', version: '2.0.0' }]; put(box.bp, 'manifest.json', man);
put(box.bp, 'scripts/main.js', "import { world } from '@minecraft/server';\nimport { x } from './falta.js';\nworld.noExiste();\n");
put(box.bp, 'entities/trol.json', { format_version: '1.21.40', 'minecraft:entity': { description: { identifier: 'demo:trol', is_spawnable: true, is_summonable: true }, components: { 'minecraft:health': { value: 20 }, 'minecraft:physics': {}, 'minecraft:collision_box': { width: 1, height: 1 }, 'minecraft:type_family': { family: ['mob'] }, 'minecraft:loot': { table: 'loot_tables/trol.json' } } } });
put(box.bp, 'loot_tables/trol.json', { pools: [{ rolls: 1, entries: [{ type: 'item', name: 'demo:llave', weight: 1 }, { type: 'empty', weight: 1 }] }] });
put(box.bp, 'structures/demo/grande.mcstructure', editStructure(null, [{ op: 'fill', from: [0, 0, 0], to: [64, 0, 0], block: 'minecraft:stone' }], { size: [65, 2, 2] }).bytes);
put(box.bp, 'worldgen/template_pools/ini.json', { format_version: '1.21.20', 'minecraft:template_pool': { description: { identifier: 'demo:ini' }, elements: [{ element: { element_type: 'minecraft:single_pool_element', location: 'demo/grande' }, weight: 1 }, { element: { element_type: 'minecraft:single_pool_element', location: 'demo/nada' }, weight: 1 }] } });
put(box.rp, 'entity/trol.json', { format_version: '1.10.0', 'minecraft:client_entity': { description: { identifier: 'demo:trol', materials: { default: 'entity' }, textures: { default: 'textures/entity/trol' }, geometry: { default: 'geometry.trol' }, render_controllers: ['controller.render.trol'], spawn_egg: { base_color: '#ff0000', overlay_color: '#00ff00' } } } });
put(box.rp, 'render_controllers/trol.json', { format_version: '1.8.0', render_controllers: { 'controller.render.trol': { geometry: 'Geometry.default', materials: [{ '*': 'Material.default' }], textures: ['Texture.default'] } } });
put(box.rp, 'models/entity/trol.geo.json', { format_version: '1.12.0', 'minecraft:geometry': [{ description: { identifier: 'geometry.trol', texture_width: 64, texture_height: 64, visible_bounds_width: 2, visible_bounds_height: 2 }, bones: [{ name: 'body', pivot: [0, 0, 0], cubes: [{ origin: [-8, 0, -8], size: [16, 16, 16], uv: [0, 0] }] }] }] });
put(box.rp, 'textures/entity/trol.png', await flat(64, 64, [220, 30, 30])); put(box.rp, 'textures/items/llave.png', await flat(16, 16, [30, 60, 230])); put(box.rp, 'textures/item_texture.json', { resource_pack_name: 'x', texture_name: 'atlas.items', texture_data: { llave: { textures: 'textures/items/llave' } } }); put(box.rp, 'texts/es_ES.lang', 'entity.demo:trol.name=Trol\n');
const refs = S + 'refs-claudever/'; fs.rmSync(refs, { recursive: true, force: true }); fs.mkdirSync(refs, { recursive: true }); fs.writeFileSync(refs + 'frente.png', await flat(40, 40, [0, 200, 0])); fs.writeFileSync(refs + 'nota.txt', 'x'); fs.writeFileSync(S + 'secreta.png', await flat(4, 4, [1, 2, 3]));
fs.mkdirSync(path.dirname(box.users) + '/logs', { recursive: true });
const t = await start('claudever', { users: box.users, claude: PORT }), { w } = t, call = mcp(PORT);
const good = async (n, a, re, m) => { const r = await call(n, a); ok(!r.error && re.test(r.text), m ?? n, r.ms + ' ms'); if (r.error || !re.test(r.text)) console.log(r.text.slice(0, 900)); return r; }, no = async (n, a, re, m) => { const r = await call(n, a); ok(r.error && re.test(r.text), m); if (!r.error || !re.test(r.text)) console.log(r.text.slice(0, 600)); };
/** Parte de la foto que se parece a un color. */
const share = async (png, test) => { const i = await decodeImage(png, 'a.png'); let n = 0; for (let k = 0; k < i.data.length; k += 4) if (test(i.data[k], i.data[k + 1], i.data[k + 2])) n++; return n / (i.data.length / 4); };
const red = (r, g, b) => r > 90 && r > g * 2.2 && r > b * 2.2, blue = (r, g, b) => b > 100 && b > r * 2.2 && b > g * 1.8;
try {
  await t.open('Demo');
  const e = await good('render_entity', { id: 'demo:trol', views: ['front', 'three_quarter'], size: 200 }, /controller\.render\.trol[\s\S]*textures\/entity\/trol/, 'render_entity dice qué capa se ve'); ok(e.images.length === 1 && await share(e.images[0], red) > 0.05, 'y se ve la criatura roja');
  await no('render_entity', { id: 'demo:nadie' }, /demo:nadie/, 'render_entity con una que no existe');
  const i = await good('render_item', { id: 'demo:llave', size: 200 }, /Sin attachable/, 'render_item'); ok(await share(i.images[0], blue) > 0.03, 'y se ve el objeto azul');
  await no('render_item', { id: 'demo:nada' }, /demo:nada/, 'render_item con uno que no existe');
  await good('edit_particle', { path: 'particles/chispa.json', id: 'demo:chispa', ops: [{ op: 'color', value: '#FF0000FF' }], dry_run: true }, /no se ha guardado/i, 'edit_particle en prueba'); ok(!fs.existsSync(box.rp + 'particles/chispa.json'), 'la prueba no crea nada');
  await good('edit_particle', { path: 'particles/chispa.json', id: 'demo:chispa', ops: [{ op: 'rate', type: 'instant', num_particles: 30 }, { op: 'size', value: 0.2 }] }, /Creada[\s\S]*Sin problemas/, 'edit_particle crea'); await no('edit_particle', { path: 'particles/chispa.json', ops: [{ op: 'size', value: 1 }, { op: 'mal' }] }, /Operación 2/, 'si una operación falla'); ok(/0\.2/.test(fs.readFileSync(box.rp + 'particles/chispa.json', 'utf8')), 'no se guarda nada');
  const p = await good('render_particle', { path: 'particles/chispa.json', times: [0.1, 0.5], size: 160 }, /30 partículas a los 0\.1 s/, 'render_particle'); ok(p.images.length === 1, 'con su foto');
  await good('check_entity', { id: 'demo:trol' }, /0 errores[\s\S]*Falta «item\.spawn_egg/, 'check_entity'); await no('check_entity', { id: 'demo:otro' }, /demo:trol/, 'check_entity dice cuáles hay');
  await good('check_scripts', {}, /falta\.js[\s\S]*noExiste|noExiste[\s\S]*falta\.js/, 'check_scripts: importación y tipos');
  await good('check_worldgen', {}, /demo\/nada[\s\S]*65 × 2 × 2|65 × 2 × 2[\s\S]*demo\/nada/, 'check_worldgen: pieza que falta y pieza grande');
  await good('simulate_loot', { entity: 'demo:trol', rolls: 5000 }, /demo:llave: (4[6-9]|5[0-4])\.\d %/, 'simulate_loot'); await no('simulate_loot', {}, /path o entity/, 'simulate_loot sin datos');
  await good('read_game_log', {}, /activar/, 'read_game_log sin registro');
  const logs = path.dirname(box.users) + '/logs/', log = logs + 'ContentLog__prueba.txt'; fs.writeFileSync(log, '12:00:00[Json][error]-Demo BP | entities/trol.json | algo falla\n12:00:01[Json][error]-Demo BP | entities/trol.json | algo falla\n12:00:02[Texture][warning]-otra cosa\n');
  await good('read_game_log', {}, /BP\/entities\/trol\.json[\s\S]*×2[\s\S]*Sin archivo reconocido/, 'read_game_log agrupa por archivo'); fs.rmSync(log);
  await no('add_reference', {}, /no ha elegido una carpeta/, 'add_reference necesita permiso');
  await t.app.evaluate(({ dialog }, d) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [d] }); }, refs); await w.locator('button[aria-label="Claude"], button:has-text("Claude")').first().click(); await w.locator('button:has-text("Elegir carpeta")').last().click(); await w.locator('button:has-text("Quitar permiso")').waitFor();
  const l = await good('add_reference', {}, /frente\.png/, 'add_reference lista las imágenes'); ok(!/nota|secreta/.test(l.text), 'y solo las imágenes'); await good('add_reference', { file: 'frente.png', label: 'Frente' }, /Referencia 1/, 'add_reference carga'); await good('analyze_reference', { index: 1 }, /./, 'analyze_reference la usa');
  await no('add_reference', { file: '../secreta.png' }, /solo el nombre/, 'no sale de la carpeta'); await w.locator('button:has-text("Quitar permiso")').click(); await w.locator('button:has-text("Quitar permiso")').waitFor({ state: 'detached' }); await no('add_reference', { file: 'frente.png' }, /no ha elegido/, 'sin permiso deja de funcionar');
} catch (e) { ok(false, 'sin cortes', e.stack.slice(0, 600)); }
ok(!t.errors.length, 'sin errores en la ventana', t.errors.slice(0, 4).join('\n')); await t.app.evaluate(({ app }) => app.exit(0)).catch(() => {});
console.log(bad.length ? `FALLAN ${bad.length}` : 'Todo bien'); process.exit(bad.length ? 1 : 0);
