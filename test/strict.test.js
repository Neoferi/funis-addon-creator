// Nunca otra cosa sin avisar: un dato que no existe se rechaza antes de hacer nada, y con dry_run no cambia ningún archivo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import * as P from '../src/main/packs.js';
import { TOOLS, checkInput, createTools } from '../src/main/tools.js';
import { decodePng, encodePng } from '../src/shared/image.js';
import { newImage } from '../src/shared/paint.js';
import { OP_KEYS, checkOps, nearest } from '../src/shared/opkeys.js';
import * as G from '../src/shared/geo.js';
import * as A from '../src/shared/anim.js';
import '../src/shared/animedit.js';
import '../src/shared/beziers.js';
import { OPS as STRUCT } from '../src/shared/structops.js';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'funis-estricto-')), com = path.join(root, 'Users/Shared/games/com.mojang'), BP = path.join(com, 'development_behavior_packs/E BP'), RP = path.join(com, 'development_resource_packs/E RP');
const put = (dir, rel, d) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), typeof d === 'string' || Buffer.isBuffer(d) || d instanceof Uint8Array ? d : JSON.stringify(d, null, 2)); };
const mf = (n, type, more) => ({ format_version: 2, header: { name: 'E', uuid: `a${n}111111-1111-4111-8111-111111111111`, version: [1, 0, 0], min_engine_version: [1, 26, 0] }, modules: [{ type, uuid: `b${n}111111-1111-4111-8111-111111111111`, version: [1, 0, 0] }], ...more });
put(BP, 'manifest.json', mf(1, 'data', { dependencies: [{ uuid: 'a2111111-1111-4111-8111-111111111111', version: [1, 0, 0] }] })); put(RP, 'manifest.json', mf(2, 'resources'));
const geo = () => { const j = G.newGeo('geometry.palo', 64, 64), g = G.pickGeo(j); G.applyOps(g, [{ op: 'add_bone', name: 'item', pivot: [0, 24, 0], cubes: [{ origin: [-1, 0, -1], size: [2, 40, 2], uv: [0, 0] }] }]); return j; };
const fresh = async () => {
  put(RP, 'models/entity/palo.geo.json', geo()); const img = newImage(64, 64); for (let i = 0; i < img.data.length; i += 4) img.data.set([i % 251, 90, 40, 255], i); put(RP, 'textures/entity/palo.png', Buffer.from(await encodePng(img)));
  put(RP, 'animations/palo.animation.json', { format_version: '1.8.0', animations: { 'animation.palo.mano': { loop: true, bones: { item: { rotation: [0, 0, 0] } } } } });
  put(RP, 'attachables/palo.json', { format_version: '1.10.0', 'minecraft:attachable': { description: { identifier: 'demo:palo', materials: { default: 'entity_alphatest' }, textures: { default: 'textures/entity/palo' }, geometry: { default: 'geometry.palo' }, animations: { mano: 'animation.palo.mano' }, scripts: { animate: [{ mano: '!c.is_first_person' }] }, render_controllers: ['controller.render.item_default'] } } });
  put(RP, 'entity/bicho.entity.json', { format_version: '1.10.0', 'minecraft:client_entity': { description: { identifier: 'demo:bicho', materials: { default: 'entity_alphatest' }, textures: { default: 'textures/entity/palo' }, geometry: { default: 'geometry.palo' }, render_controllers: ['controller.render.bicho'] } } });
  put(RP, 'render_controllers/bicho.render_controllers.json', { format_version: '1.10.0', render_controllers: { 'controller.render.bicho': { geometry: 'Geometry.default', materials: [{ '*': 'Material.default' }], textures: ['Texture.default'] } } });
  put(BP, 'entities/bicho.json', { format_version: '1.21.0', 'minecraft:entity': { description: { identifier: 'demo:bicho', is_summonable: true }, components: { 'minecraft:health': { value: 5 } } } }); put(BP, 'scripts/main.js', "import { world } from '@minecraft/server';\nworld.sendMessage('hola');\n");
};
await fresh();
P.configurePacks({ usersDir: path.join(root, 'Users'), backupDir: path.join(root, 'copias') });
const pr = (await P.scanPacks()).projects[0], bp = pr.bp.id ?? pr.bp, rp = pr.rp.id ?? pr.rp, lists = new Map();
for (const id of [bp, rp]) lists.set(id, (await P.listFiles(id)).files);
const asked = [], tools = createTools({
  project: () => ({ bp, rp, ids: [bp, rp] }), files: (id) => lists.get(id), libs: async () => ({ dir: 'libs', versions: {} }), search: async () => ({ list: [], total: 0 }),
  askUi: async (type, a) => { asked.push([type, a]); return type === 'names' ? { animation: [['animation.palo.mano', rp, 'animations/palo.animation.json']], renderController: [['controller.render.bicho', rp, 'render_controllers/bicho.render_controllers.json']] } : type === 'validate' ? { problems: [] } : type === 'dirtyList' ? [] : type === 'isDirty' ? false : type === 'active' ? { namespace: 'demo' } : type === 'create' ? { written: [{ id: bp, rel: 'items/x.json', isNew: true }] } : null; },
  host: { defs: async () => [], usages: async () => [], find: async () => [], replace: async (t, l) => { let n = 0; for (const x of l) { n += t.split(x.find).length - 1; t = t.replaceAll(x.find, x.replace); } return { text: t, n }; }, whereDefined: async () => [], targets: async () => [{ v: '1.26.70', server: '2.8.0', ui: '2.1.0' }], refDir: () => null, past: async () => [], projects: async () => [], users: async () => ['Shared'] },
});
test.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
const all = () => { const h = createHash('sha256'); for (const f of fs.readdirSync(com, { recursive: true }).map(String).sort()) { const p = path.join(com, f), s = fs.statSync(p); if (s.isFile()) h.update(f + '|' + s.mtimeMs + '|').update(fs.readFileSync(p)); } return h.digest('hex'); };
const TEX = 'textures/entity/palo.png', MODEL = 'models/entity/palo.geo.json', sizeOf = async () => { const i = await decodePng(fs.readFileSync(path.join(RP, TEX))); return [i.width, i.height]; };

test('todas las herramientas rechazan un dato inventado, dicen cuál es y no escriben nada', async () => {
  const was = all(), bad = [];
  for (const t of TOOLS) {
    if (t.input.additionalProperties !== false) bad.push(`${t.name}: no declara additionalProperties:false`);
    const r = await tools.call(t.name, { dato_inventado: true }).then(() => 'ha funcionado', (e) => e.message);
    if (!/«dato_inventado» no existe/.test(r)) bad.push(`${t.name}: ${r.slice(0, 80)}`);
  }
  assert.deepEqual(bad, []); assert.equal(all(), was);
});
test('el aviso propone el nombre más parecido, también dentro de los objetos', () => {
  const of = (n) => TOOLS.find((t) => t.name === n).input;
  assert.match(checkInput(of('render_item'), { id: 'demo:palo', view: ['third'] }), /«view» no existe.*«views»/);
  assert.match(checkInput(of('edit_animation'), { path: 'a.json', ops: [], link: { entity: 'a', id: 'b', wen: '1' } }), /«wen» no existe en link.*«when»/);
  assert.equal(nearest('colour', ['color', 'size']), 'color'); assert.equal(nearest('zzzzzz', ['color', 'size']), null);
});
test('dentro de cada operación también', async () => {
  const was = all(), no = (name, a, re) => assert.rejects(tools.call(name, a), re);
  await no('edit_texture', { path: TEX, ops: [{ op: 'image', color: '#ff0000' }, { op: 'image', colour: '#ff0000' }] }, /«colour» no existe en la operación 2 \(image\).*«color»/);
  await no('edit_model', { path: MODEL, ops: [{ op: 'add_cube', bone: 'item', origin: [0, 0, 0], size: [1, 1, 1], rotacion: [0, 0, 0] }] }, /«rotacion».*«rotation»/);
  await no('edit_model', { path: MODEL, ops: [{ op: 'add_bone', name: 'b', cubes: [{ origin: [0, 0, 0], sise: [1, 1, 1] }] }] }, /«sise».*cubo 1.*«size»/);
  await no('edit_animation', { path: 'animations/palo.animation.json', ops: [{ op: 'keys', id: 'animation.palo.mano', bone: 'item', chanel: 'rotation', keys: [] }] }, /«chanel».*«channel»/);
  await no('edit_structure', { path: 'structures/a.mcstructure', size: [3, 3, 3], ops: [{ op: 'fill', from: [0, 0, 0], to: [1, 1, 1], blok: 'stone' }] }, /«blok».*«block»/);
  await no('edit_ui', { id: 'menu', template: 'official_menu', ops: [{ op: 'add', type: 'button', txt: 'x' }] }, /«txt».*«text»/);
  await no('edit_particle', { path: 'particles/a.json', ops: [{ op: 'rate', type: 'steady', spwan_rate: 3 }] }, /«spwan_rate».*«spawn_rate»/);
  assert.equal(all(), was);
});
test('la lista de datos por operación conoce todo lo que el código lee', () => {
  const bad = [], check = (family, ops, own = []) => { for (const [k, f] of Object.entries(ops)) for (const [, p] of f.toString().matchAll(/\bo\.([a-z_]+)\b/g)) if (!OP_KEYS[family][k]?.has(p) && !own.includes(p)) bad.push(`${family}.${k}: ${p}`); for (const k of Object.keys(ops)) if (!OP_KEYS[family][k]) bad.push(`${family}: falta ${k}`); };
  check('modelo', G.OPS); check('animacion', A.ANIM_OPS, ['rig', 'geo', 'segs', 'op']); check('estructura', STRUCT, ['mask']);
  assert.deepEqual(bad, []); assert.equal(checkOps('modelo', [{ op: 'inventada', x: 1 }]), null, 'una operación inventada la explica quien la ejecuta');
});

const WRITERS = {
  edit_texture: { path: TEX, ops: [{ op: 'image', color: '#ff0000' }] }, edit_model: { path: MODEL, texture: TEX, ops: [{ op: 'add_cube', bone: 'item', origin: [4, 4, 4], size: [2, 2, 2] }, { op: 'auto_uv' }] },
  edit_animation: { path: 'animations/palo.animation.json', model: MODEL, ops: [{ op: 'keys', id: 'animation.palo.mano', bone: 'item', channel: 'rotation', keys: [[0, [0, 0, 0]], [1, [9, 0, 0]]], replace: true }] },
  edit_ui: { id: 'menu', template: 'official_menu' }, edit_file: { pack: 'BP', path: 'scripts/main.js', edits: [{ old: 'hola', new: 'adiós' }] }, write_file: { pack: 'BP', path: 'scripts/nuevo.js', content: 'const a = 1;\n' },
  copy_file: { pack: 'RP', path: TEX, to: 'textures/entity/otro.png' }, pose_item: { attachable: 'attachables/palo.json', first: false, bone: 'item', rotation: [10, 0, 0] }, add_variant: { entity: 'entity/bicho.entity.json', name: 'rojo' }, make_pbr: { texture: TEX, surface: 'iron' },
  image_to_model: { texture: TEX, path: 'models/entity/icono.geo.json' }, upgrade_addon: { apply: true }, edit_files: { pack: 'BP', folder: 'scripts', text: [{ find: 'hola', replace: 'adiós' }] }, create_from_preset: { preset: 'i_blank', id: 'x' },
};
test('todo lo que escribe admite dry_run', () => assert.deepEqual(TOOLS.filter((t) => t.write && !['server_test'].includes(t.name) && !t.input.properties.dry_run).map((t) => t.name), []));
for (const [name, a] of Object.entries(WRITERS)) test(`dry_run en ${name}: dice qué cambiaría y no toca nada`, async () => {
  const was = all(), files = JSON.stringify([...lists]), written = [];
  const r = await tools.call(name, { ...a, dry_run: true }, { vision: true, onWrite: (w) => written.push(w) });
  assert.match(r.text, /^(Prueba|Informe)/); assert.equal(all(), was); assert.deepEqual(written, []); assert.equal(JSON.stringify([...lists]), files);
  if (name === 'create_from_preset') assert.equal(asked.findLast((x) => x[0] === 'create')[1].dry_run, true);
  if (name === 'edit_texture') { assert.equal(r.images.length, 1, 'enseña cómo quedaría'); assert.deepEqual([...(await decodePng(r.images[0])).data.slice(0, 3)], [255, 0, 0]); }
  if (name === 'edit_file') assert.match(r.text, /adiós/);
});

test('tamaño de textura: pedir otro distinto del que tiene es un error, y resize lo cambia', async () => {
  await fresh(); const was = all();
  await assert.rejects(tools.call('edit_texture', { path: TEX, width: 16, height: 16, ops: [{ op: 'image', color: '#00ff00' }] }), /64 × 64.*16 × 16.*resize/s); assert.equal(all(), was);
  const px = async (x, y) => { const i = await decodePng(fs.readFileSync(path.join(RP, TEX))); return [...i.data.slice((y * i.width + x) * 4, (y * i.width + x) * 4 + 4)]; }, corner = await px(0, 0), far = await px(32, 0);
  await assert.rejects(tools.call('edit_texture', { path: TEX, ops: [{ op: 'resize', width: 32, height: 32 }] }), /mode/);
  await assert.rejects(tools.call('edit_texture', { path: TEX, ops: [{ op: 'resize', width: 128, height: 32, mode: 'crop' }] }), /recortar/);
  await tools.call('edit_texture', { path: TEX, ops: [{ op: 'resize', width: 96, height: 80, mode: 'canvas' }] }); assert.deepEqual(await sizeOf(), [96, 80]); assert.deepEqual(await px(0, 0), corner); assert.equal((await px(90, 70))[3], 0);
  await tools.call('edit_texture', { path: TEX, ops: [{ op: 'resize', width: 32, height: 32, mode: 'crop', anchor: [32, 0] }] }); assert.deepEqual(await sizeOf(), [32, 32]); assert.deepEqual(await px(0, 0), far);
  await tools.call('edit_texture', { path: TEX, width: 16, height: 16, ops: [{ op: 'resize', width: 16, height: 16, mode: 'scale' }] }); assert.deepEqual(await sizeOf(), [16, 16]);
  await tools.call('edit_texture', { path: TEX, width: 16, height: 16, ops: [{ op: 'image', color: '#00ff00' }] }); assert.deepEqual(await px(3, 3), [0, 255, 0, 255], 'si coincide, se pinta');
});
test('después de auto_uv avisa si la textura guardada ya no corresponde al modelo', async () => {
  await fresh();
  const r = await tools.call('edit_model', { path: MODEL, ops: [{ op: 'add_cube', bone: 'item', origin: [4, 4, 4], size: [20, 20, 20] }, { op: 'auto_uv', density: 2 }] });
  assert.match(r.text, /textures\/entity\/palo\.png.*ya no corresponde/s);
});
test('límites visibles: lo pedido a mano manda, y avisa si se queda corto', () => {
  const g = G.pickGeo(geo()), box = () => { const d = g.description; return [d.visible_bounds_width, d.visible_bounds_height, d.visible_bounds_offset]; };
  G.applyOps(g, [{ op: 'visible_bounds', width: 6, height: 7, offset: [0, 2, 0] }]); assert.deepEqual(box(), [6, 7, [0, 2, 0]]);
  G.applyOps(g, [{ op: 'visible_bounds' }]); const auto = box(); G.applyOps(g, [{ op: 'visible_bounds', width: 9 }]); assert.deepEqual(box(), [9, auto[1], auto[2]]);
  assert.match(G.applyOps(g, [{ op: 'visible_bounds', width: 1, height: 1, offset: [0, 0, 0] }]).join(' '), /pequeñ/);
  assert.throws(() => G.applyOps(g, [{ op: 'visible_bounds', width: -2 }]), /width/); assert.throws(() => G.applyOps(g, [{ op: 'visible_bounds', offset: [0, 1] }]), /offset/);
});

test('move_uv por edit_model: el dibujo va con las piezas, o se queda, y la prueba no guarda', async () => {
  const j = G.newGeo('geometry.palo', 64, 64), g = G.pickGeo(j); G.applyOps(g, [{ op: 'add_bone', name: 'a', cubes: [{ origin: [0, 0, 0], size: [2, 2, 2], uv: [0, 0] }] }, { op: 'add_bone', name: 'b', cubes: [{ origin: [4, 0, 0], size: [2, 2, 2], uv: [20, 0] }] }]);
  const img = newImage(64, 64), ink = (x0, c) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) img.data.set(c, (y * 64 + x0 + x) * 4); }; ink(0, [255, 0, 0, 255]); ink(20, [0, 0, 255, 255]); img.data.set([1, 2, 3, 255], (60 * 64 + 60) * 4);
  const reset = async () => { put(RP, MODEL, j); put(RP, TEX, Buffer.from(await encodePng(img))); }, px = async (x, y) => { const i = await decodePng(fs.readFileSync(path.join(RP, TEX))); return [...i.data.slice((y * i.width + x) * 4, (y * i.width + x) * 4 + 4)]; }, uv = () => G.pickGeo(JSON.parse(fs.readFileSync(path.join(RP, MODEL)))).bones.map((x) => x.cubes[0].uv);
  const run = (ops, more) => tools.call('edit_model', { path: MODEL, ops, ...more });
  await reset(); let was = all(), r = await run([{ op: 'move_uv', bones: ['a', 'b'], by: [0, 10] }], { texture: TEX, dry_run: true }); assert.match(r.text, /no se ha guardado/i); assert.match(r.text, /palo\.png/); assert.equal(all(), was, 'la prueba no escribe');
  r = await run([{ op: 'move_uv', bones: ['a', 'b'], by: [0, 10] }], { texture: TEX }); assert.match(r.text, /2 piezas movido 0, 10[\s\S]*dibujo se ha movido/); assert.deepEqual(uv(), [[0, 10], [20, 10]]); assert.deepEqual(await px(3, 11), [255, 0, 0, 255]); assert.deepEqual(await px(23, 11), [0, 0, 255, 255]); assert.equal((await px(3, 1))[3], 0); assert.deepEqual(await px(60, 60), [1, 2, 3, 255], 'lo que nadie usa no se borra');
  // Dos piezas se cambian el sitio en el mismo envío
  await reset(); r = await run([{ op: 'move_uv', bone: 'a', by: [20, 0] }, { op: 'move_uv', bone: 'b', by: [-20, 0] }], { texture: TEX }); assert.deepEqual(uv(), [[20, 0], [0, 0]]); assert.deepEqual(await px(3, 1), [0, 0, 255, 255]); assert.deepEqual(await px(23, 1), [255, 0, 0, 255]); assert.doesNotMatch(r.text, /tapa/);
  await reset(); r = await run([{ op: 'move_uv', bone: 'a', by: [20, 0] }], { texture: TEX }); assert.match(r.text, /tapa el de b\[0\]/);
  await reset(); r = await run([{ op: 'move_uv', bone: 'a', by: [20, 0], carry: false }], { texture: TEX }); assert.match(r.text, /el dibujo no se ha movido/); assert.deepEqual(uv(), [[20, 0], [20, 0]]); assert.deepEqual(await px(3, 1), [255, 0, 0, 255]);
  await reset(); was = all(); await assert.rejects(run([{ op: 'move_uv', bone: 'a', by: [1, 0], carry: true }]), /necesita texture/); await assert.rejects(run([{ op: 'move_uv', bone: 'a', by: [1, 0] }, { op: 'move_uv', bone: 'c', by: [1, 0], carry: false }], { texture: TEX }), /Operación 2 \(move_uv\): No existe el hueso «c»/); await assert.rejects(run([{ op: 'move_uv', bone: 'a', by: [1, 0], cary: false }]), /«cary».*«carry»/); assert.equal(all(), was);
  r = await run([{ op: 'move_uv', bone: 'a', by: [9, 9] }]); assert.match(r.text, /ya no corresponde/); await fresh();
});
test('fotos con hide y only: los nombres se comprueban y solo van a la foto', async () => {
  const was = all(), last = () => asked.findLast((x) => x[0] === 'snapshot')[1];
  await assert.rejects(tools.call('render_model', { model: MODEL, hide: ['itme'] }), /No existe el hueso «itme»\. ¿Querías decir «item»/); await assert.rejects(tools.call('render_model', { model: MODEL, only: ['item[4]'] }), /tiene una: item\[0\]/);
  await tools.call('render_model', { model: MODEL, hide: ['item[0]'] }, { vision: true }).catch(() => {}); assert.deepEqual(last().skip, ['item\n0']); await tools.call('render_model', { model: MODEL }, { vision: true }).catch(() => {}); assert.equal(last().skip, undefined);
  const r = await tools.call('model_info', { path: MODEL, uv: true }); assert.match(r.text, /Reparto UV de 1 piezas en 64 × 64\. Textura: textures\/entity\/palo\.png/); assert.match(r.text, /fuera de la textura:\n- Ninguna/);
  await assert.rejects(tools.call('model_info', { path: MODEL, uv: true, bones: ['itm'] }), /«item»/); await assert.rejects(tools.call('model_info', { path: MODEL, bones: ['item'] }), /uv: true/); assert.equal(all(), was);
});
