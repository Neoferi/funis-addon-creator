import { test } from 'node:test';
import { createJsonService } from '../src/shared/jsonservice.js';
import { PRESETS, plan, addLang, formatVersion, checkModel } from '../src/shared/presets.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import * as P from '../src/main/packs.js';
import { safeEntryName } from '../src/main/archive.js';
import { createCommands } from '../src/shared/commands.js';
import { compileMolang, validate, MolangContext } from '../src/shared/molang.js';
import { Structure, readNbt } from '../src/shared/nbt.js';
import { encodePng, decodePng, encodeTga, decodeTga } from '../src/shared/image.js';
import { jsonType } from '../src/shared/filetypes.js';
import { parseJsonc } from '../src/shared/jsonc.js';
import { ParticleSystem, compileEffect, compileCurve, compileColor, billboardAxes } from '../src/shared/particles.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fac-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('los archivos solo se tocan dentro del pack', async () => {
  const bp = path.join(tmp, 'Users', 'u', 'games', 'com.mojang', 'development_behavior_packs', 'X BP');
  fs.mkdirSync(bp, { recursive: true });
  fs.writeFileSync(path.join(bp, 'a.json'), '{}');
  fs.writeFileSync(path.join(tmp, 'secreto.json'), 'no');
  P.configurePacks({ usersDir: path.join(tmp, 'Users'), backupDir: path.join(tmp, 'b') });
  const id = (await P.scanPacks()).projects[0].bp.id;
  assert.equal(Buffer.from((await P.readFile(id, 'a.json')).data).toString(), '{}');
  for (const r of ['../a.json', '..', '.', 'x/../../a', 'C:/a', '/a', 'a\\b', 'a:b', 'nul', 'con.json', 'a.', 'a ', '', 'x//y', 'a\0b']) await assert.rejects(P.readFile(id, r), undefined, r);
  // Un enlace que sale del pack tampoco vale
  fs.symlinkSync(tmp, path.join(bp, 'fuera'), 'junction');
  await assert.rejects(P.readFile(id, 'fuera/secreto.json'));
  await assert.rejects(P.writeFile(id, 'fuera/nuevo.json', 'x', null));
  // Copiar y mover: sin sobrescribir, sin salir del pack y sin meter una carpeta en sí misma
  await P.copyPath(id, 'a.json', id, 'd/b.json');
  assert.equal(fs.readFileSync(path.join(bp, 'd', 'b.json'), 'utf8'), '{}');
  await assert.rejects(P.copyPath(id, 'a.json', id, 'd/b.json'));
  await assert.rejects(P.copyPath(id, 'a.json', id, '../x.json'));
  await assert.rejects(P.copyPath(id, 'd', id, 'd/e'));
  await assert.rejects(P.renamePath(id, 'd', 'd/e'));
  await assert.rejects(P.renamePath(id, 'a.json', 'd/b.json'));
  await P.copyPath(id, 'd', id, 'f');
  await P.renamePath(id, 'f/b.json', 'g/h.json');
  assert.ok(fs.existsSync(path.join(bp, 'g', 'h.json')) && !fs.existsSync(path.join(bp, 'f', 'b.json')));
  // Guardado con control de cambios
  const { mtime } = await P.readFile(id, 'a.json');
  assert.ok((await P.writeFile(id, 'a.json', '{"b":1}', mtime)).mtime);
  assert.ok((await P.writeFile(id, 'a.json', '{}', mtime - 5000)).conflict);
  assert.ok((await P.writeFile(id, 'a.json', '{}', null)).exists);
  assert.equal(await fsp.readFile(path.join(bp, 'a.json'), 'utf8'), '{"b":1}');
  assert.deepEqual((await fsp.readdir(bp)).filter((f) => f.endsWith('.tmp')), []);
});

test('los ZIP con rutas peligrosas se rechazan', () => {
  for (const n of ['../x', 'a/../../x', '/x', 'C:/x', 'a\\..\\x', '']) assert.ok(!safeEntryName(n), n);
  assert.ok(safeEntryName('a/b.json'));
});

test('comandos', () => {
  const c = createCommands(JSON.parse(fs.readFileSync('libs/vanilla/metadata/command_modules/mojang-commands.json', 'utf8')));
  const idx = (l) => ({ item: ['minecraft:diamond'], block: ['minecraft:stone'], entity: ['minecraft:zombie'] })[l] ?? [];
  const labels = (s) => c.complete(s, idx).map((x) => x.label);
  assert.ok(labels('gi').includes('give'));
  assert.ok(labels('give @s ').some((x) => /diamond/.test(x)));
  assert.ok(labels('execute as @a run say').includes('say'));
  assert.ok(labels('execute ').includes('as'));
  assert.ok(labels('summon ').some((x) => /zombie/.test(x)));
});

test('molang', () => {
  const ev = (s, q = {}) => compileMolang(s)(new MolangContext(q));
  assert.equal(ev('1 + 2 * 3'), 7);
  assert.equal(ev('query.a > 1 ? 5 : 6', { a: 2 }), 5);
  assert.equal(ev("v.x = 3; return v.x * 2;"), 6);
  assert.ok(Math.abs(ev('math.sin(90)') - 1) < 1e-9);
  assert.ok(validate('math.sin(', new Map()));
  assert.equal(ev('constructor.constructor("return process")()') || 0, 0);
});

test('estructuras', () => {
  const s = Structure.create([2, 3, 4]);
  const i = s.paletteIndex('minecraft:stone', {});
  s.layers[0][s.index(1, 2, 3)] = i;
  const r = new Structure(readNbt(s.toBytes()));
  assert.deepEqual([...r.size], [2, 3, 4]);
  assert.equal(r.palette[r.at(1, 2, 3)].name, 'minecraft:stone');
  const before = r.snapshot();
  r.resize([4, 4, 4]);
  assert.equal(r.palette[r.at(1, 2, 3)].name, 'minecraft:stone');
  r.restore(before);
  assert.deepEqual(r.toBytes(), s.toBytes());
  assert.throws(() => readNbt(new Uint8Array([10, 0, 0, 9, 1, 0, 65, 3, 255, 255, 255, 127])));
});

test('imágenes sin pérdida', async () => {
  const img = { width: 5, height: 3, data: Uint8ClampedArray.from({ length: 60 }, (_, i) => (i * 37) & 255) };
  assert.deepEqual([...(await decodePng(await encodePng(img))).data], [...img.data]);
  assert.deepEqual([...decodeTga(encodeTga(img)).data], [...img.data]);
});

test('cada carpeta usa su esquema', () => {
  assert.equal(jsonType('BP', 'entities/a.json').id, 'bp_entity');
  assert.equal(jsonType('RP', 'entity/a.json').id, 'rp_entity');
  assert.equal(jsonType('RP', 'subpacks/x/animations/a.json').id, 'rp_animation');
  assert.equal(jsonType('BP', 'cosas/a.json'), null);
});

const fxOf = (components, extra = {}) => compileEffect({ particle_effect: { description: { identifier: 'a:b', basic_render_parameters: { material: 'particles_alpha', texture: 't' } }, components: Object.fromEntries(Object.entries(components).map(([k, v]) => ['minecraft:' + k, v])), ...extra } });
const near = (a, b, e = 1e-3) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);

test('partículas: ritmo, duración y movimiento', () => {
  const s = new ParticleSystem();
  s.repeat = false;
  s.setEffect(fxOf({ emitter_rate_instant: { num_particles: 7 }, emitter_lifetime_once: { active_time: 1 }, emitter_shape_point: { offset: [0, 5, 0], direction: [0, 3, 0] }, particle_initial_speed: 2, particle_lifetime_expression: { max_lifetime: 1.5 }, particle_motion_dynamic: { linear_acceleration: [0, -1, 0] }, particle_appearance_billboard: { size: ['v.particle_age', 0.2], uv: { texture_width: 32, texture_height: 32, flipbook: { base_UV: [0, 8], size_UV: [8, 8], step_UV: [8, 0], frames_per_second: 4, max_frame: 3, loop: true } } } }));
  assert.equal(s.count, 7);
  s.advance(1); s.prepare();
  const p = s.emitters[0].particles[0];
  near(p.pos[1], 6.5, 0.02); near(p.vel[1], 1); near(p.size[0], 1); assert.equal(p.size[1], 0.2);
  assert.deepEqual(p.uv.map((x) => x * 32), [8, 8, 16, 16]); // fotograma 4 de 3, en bucle
  s.advance(0.6);
  assert.equal(s.count, 0); assert.equal(s.emitters.length, 0);
  // Sin componente de vida mueren al instante; un error en un campo usa su valor por defecto
  s.setEffect(null); s.setEffect(fxOf({ emitter_rate_steady: { spawn_rate: 100, max_particles: 'mal (' }, emitter_lifetime_looping: { active_time: 1 }, particle_lifetime_expression: {} }));
  s.advance(1.5); assert.equal(s.count, 50);
  s.setEffect(null); s.setEffect(fxOf({ emitter_rate_instant: { num_particles: 5 }, emitter_lifetime_once: {} }));
  s.advance(0.1); assert.equal(s.count, 0);
});

test('partículas: choque, curvas, color y eventos', () => {
  const s = new ParticleSystem((id) => (id === 'a:hijo' ? child : id === 'a:b' ? self : null));
  const child = fxOf({ emitter_rate_instant: { num_particles: 3 }, emitter_lifetime_once: { active_time: 0.1 }, particle_lifetime_expression: { max_lifetime: 9 } });
  const self = fxOf({ emitter_rate_instant: { num_particles: 1 }, emitter_lifetime_once: {}, particle_lifetime_expression: { max_lifetime: 9 }, particle_lifetime_events: { creation_event: 'x' } }, { events: { x: { particle_effect: { effect: 'a:b', type: 'emitter' } } } });
  s.repeat = false; s.origin = [0, 2, 0];
  s.setEffect(fxOf({ emitter_rate_instant: { num_particles: 1 }, emitter_lifetime_once: {}, particle_lifetime_expression: { max_lifetime: 9 }, particle_motion_dynamic: { linear_acceleration: [0, -10, 0] }, particle_motion_collision: { collision_radius: 0.1, coefficient_of_restitution: 0.5, events: { event: 'golpe', min_speed: 3 } } }, { events: { golpe: { sequence: [{ particle_effect: { effect: 'a:hijo', type: 'emitter' } }, { randomize: [{ weight: 0, expression: 'v.r = 1;' }, { weight: 1, expression: 'v.r = 2;' }] }] } } }));
  s.advance(0.7);
  const m = s.main;
  assert.equal(s.count, 4); assert.equal(m.ctx.vars.get('variable.r'), 2); assert.ok(m.particles[0].vel[1] > 1.5 && m.particles[0].pos[1] >= 0.1);
  s.setEffect(null); s.setEffect(self); assert.ok(s.emitters.length <= 80); // efecto que se lanza a sí mismo
  const ctx = new MolangContext(); ctx.set('variable.x', 0.25);
  const cv = (type, nodes, more) => compileCurve({ type, nodes, input: 'v.x', horizontal_range: 1, ...more })(ctx);
  near(cv('linear', [0, 1, 0]), 0.5); near(cv('bezier', [0, 0, 1, 1]), 0.15625); near(cv('catmull_rom', [0, 0, 1, 1]), 0.203125); near(cv('bezier_chain', { 0: { value: 0, slope: 1 }, 1: { value: 1, slope: 1 } }), 0.25);
  assert.deepEqual(compileColor('#80FF0000')(ctx).map((x) => +x.toFixed(2)), [1, 0, 0, 0.5]);
  assert.deepEqual(compileColor({ interpolant: 'v.x', gradient: { 0: '#000000', 0.5: '#FFFFFF' } })(ctx), [0.5, 0.5, 0.5, 1]);
  const [x, y] = billboardAxes('lookat_xyz', [0, 0, 0], [0, 1, 0], 90, { pos: [0, 0, 5] });
  near(x[1], 1); near(y[0], -1);
});

test('todas las partículas vanilla se simulan sin valores rotos', () => {
  const dir = 'libs/vanilla/resource_pack/particles', all = new Map();
  for (const f of fs.readdirSync(dir)) { const j = parseJsonc(fs.readFileSync(path.join(dir, f), 'utf8')), fx = compileEffect(j); assert.ok(fx, f); all.set(fx.id, fx); }
  assert.ok(all.size > 100);
  for (const fx of all.values()) {
    const s = new ParticleSystem((id) => all.get(id));
    s.setEffect(fx);
    for (let i = 0; i < 20; i++) { s.step(0.05); s.prepare(); for (const e of s.emitters) for (const p of e.particles) assert.ok([...p.pos, ...p.vel, ...p.size, ...p.color, ...p.uv, ...p.dir, p.rot].every(Number.isFinite), fx.id); }
  }
});

test('crear proyecto', async () => {
  const users = path.join(tmp, 'U2'), root = path.join(users, 'u', 'games', 'com.mojang');
  fs.mkdirSync(root, { recursive: true });
  P.configurePacks({ usersDir: users, backupDir: path.join(tmp, 'b2') });
  const o = { user: 'u', name: 'Mi addon', description: 'x', namespace: 'mia', author: '', target: '1.26.0', packs: ['RP', 'BP', 'SP', 'WT'], experiments: ['deferred'], files: ['main', 'player', 'blocks'], world: null, direct: false, rpInBp: true, bpInRp: false, bds: false };
  const env = { icon: new Uint8Array([1]), version: '1.1.0', api: { server: '2.5.0', ui: '2.0.0', serverBeta: '2.6.0-beta', uiBeta: '2.1.0-beta' }, lib: async (r) => (r.includes('player') ? '{}' : null) };
  const id = await P.createProject(o, env);
  const p = (await P.scanPacks()).projects;
  assert.equal(p.length, 1); assert.equal(p[0].bp.id, id); assert.equal(p[0].bp.name, 'Mi addon BP'); assert.ok(p[0].rp && p[0].sp && p[0].wt);
  assert.deepEqual([p[0].bp.deps, p[0].rp.deps], [[p[0].rp.uuid], []]);
  await assert.rejects(P.createProject(o, env), /Ya existe/);
  // Si falta algo no queda nada a medias
  await assert.rejects(P.createProject({ ...o, name: 'Otro' }, { ...env, lib: async () => null }), /Falta/);
  assert.ok(!fs.existsSync(path.join(root, 'development_behavior_packs', 'Otro BP')));
  for (const bad of [{ name: '../x' }, { name: 'a/b' }, { name: 'con' }, { name: '' }, { namespace: 'Mi' }, { namespace: 'minecraft' }, { packs: [] }, { packs: ['X'] }, { files: ['../x'] }, { target: '1' }, { user: '..' }, { user: 'a/b' }]) await assert.rejects(P.createProject({ ...o, name: 'Z', ...bad }, env), undefined, JSON.stringify(bad));
});

const presetOf = async (p, over = {}) => {
  const json = Object.fromEntries(Object.entries(p.lib ?? {}).map(([k, f]) => [k, parseJsonc(fs.readFileSync(new URL('../libs/' + f, import.meta.url), 'utf8'))]));
  const opt = Object.fromEntries(p.fields.filter((f) => 'value' in f).map((f) => [f.key, f.value]));
  return plan(await p.build({ ns: 'jrico', id: 'meow', name: 'Meow', sub: '', fv: '1.20.80', has: () => true, files: {}, opt, json, ...over }));
};
test('archivos nuevos: las plantillas en blanco tienen la estructura acordada', async () => {
  const main = async (id) => JSON.parse((await presetOf(PRESETS.find((p) => p.id === id))).write[0].data);
  assert.deepEqual(await main('e_blank'), { format_version: '1.20.80', 'minecraft:entity': { description: { identifier: 'jrico:meow', is_spawnable: true, is_summonable: true, is_experimental: false }, component_groups: {}, components: {}, events: {} } });
  assert.deepEqual(await main('i_blank'), { format_version: '1.20.80', 'minecraft:item': { description: { identifier: 'jrico:meow', menu_category: { category: 'nature' } }, components: { 'minecraft:icon': 'jrico_meow' } } });
  assert.deepEqual(await main('b_blank'), { format_version: '1.20.80', 'minecraft:block': { description: { identifier: 'jrico:meow' }, components: {} } });
});
test('archivos nuevos: todos los preajustes pasan los esquemas', async () => {
  const base = new URL('../libs/schemas/', import.meta.url), s = createJsonService({ base: 'app://funis/libs/schemas/', load: async (p) => fs.readFileSync(new URL(p, base), 'utf8') });
  s.setKnown(JSON.parse(fs.readFileSync(new URL('known.json', base), 'utf8')));
  let n = 0;
  for (const p of PRESETS) for (const w of (await presetOf(p, { sub: 'a/' })).write) {
    assert.ok(!w.path.includes('{') && !/^\/|\.\./.test(w.path), w.path);
    if (!/\.(json|material)$/.test(w.path)) continue;
    assert.ok(!/\{(id|ns|fv|name)\}/.test(w.data), p.id);
    const type = jsonType(w.pack, w.path);
    assert.ok(type, 'sin tipo: ' + w.path);
    assert.deepEqual((await s.validate({ uri: 'p' + ++n, version: 1, type: type.id, text: w.data })).items.map((x) => x.message), [], p.id + ' ' + w.path);
  }
});
test('archivos nuevos: sin resource pack no se escribe nada en él', async () => {
  for (const p of PRESETS.filter((x) => x.group !== 'file')) { const o = await presetOf(p, { has: (k) => k === 'BP' }); assert.ok([...o.write, ...o.merge].every((x) => x.pack === 'BP'), p.id); }
});
test('archivos nuevos: textos, versiones y modelos', () => {
  assert.equal(addLang('a=1\r\nb=2', { b: 'x', c: '3' }), 'a=1\r\nb=2\r\nc=3\r\n');
  assert.equal(addLang('a=1\n', { a: '2' }), 'a=1\n');
  assert.deepEqual([[1, 16, 0], '1.21.124', [1, 26, 70], undefined].map(formatVersion), ['1.20.80', '1.21.120', '1.26.70', '1.21.40']);
  assert.ok(checkModel({ meta: { format_version: '4.5' }, elements: [] }) && checkModel({}) && checkModel(null));
  assert.equal(checkModel({ 'minecraft:geometry': [{ description: { identifier: 'geometry.a' } }] }), null);
});

const jsonFile = (p, o) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof o === 'string' ? o : JSON.stringify(o)); };
const manifestOf = (name, uuid) => ({ format_version: 2, header: { name, uuid, version: [1, 0, 0] }, modules: [] });

test('packs: emparejar por nombre, guardar con archivo ocupado y listas tolerantes', async () => {
  const root = path.join(tmp, 'Users2'), com = path.join(root, 'u', 'games', 'com.mojang');
  let n = 0;
  const pairs = [['mi_addon_bp', 'mi_addon_rp'], ['OtroBP', 'OtroRP'], ['日本 BP', '日本 RP'], ['中文 BP', '中文 RP']];
  for (const [b, r] of pairs) {
    jsonFile(path.join(com, 'development_behavior_packs', b, 'manifest.json'), manifestOf(b, `0000000${++n}-0000-4000-8000-000000000000`));
    jsonFile(path.join(com, 'development_resource_packs', r, 'manifest.json'), manifestOf(r, `0000000${++n}-0000-4000-8000-000000000000`));
  }
  P.configurePacks({ usersDir: root, backupDir: path.join(tmp, 'b2') });
  // Dos búsquedas a la vez no dejan la lista vacía ni a medias
  const [{ projects }] = await Promise.all([P.scanPacks(), P.scanPacks()]);
  assert.deepEqual(projects.map((p) => [p.bp?.folder, p.rp?.folder]).sort(), pairs.sort());
  const { id, folder } = projects.find((p) => p.bp.folder === 'OtroBP').bp, dir = path.join(com, 'development_behavior_packs', folder);
  const again = P.scanPacks();
  assert.equal(P.packById(id).id, id); // mientras se busca, el proyecto abierto sigue disponible
  await again;

  const f = path.join(dir, 'manifest.json'), { mtime } = await P.readFile(id, 'manifest.json');
  await assert.rejects(P.writeFile(id, 'manifest.json', '{}', undefined)); // sin fecha conocida no se sobrescribe
  fs.chmodSync(f, 0o444);
  await assert.rejects(P.writeFile(id, 'manifest.json', '{}', mtime), /solo lectura/);
  fs.chmodSync(f, 0o666);
  fs.writeFileSync(path.join(dir, 'x.json.0a1b2c3d.tmp'), '');
  assert.deepEqual((await P.listFiles(id)).files, ['manifest.json']);
  assert.equal(P.friendly(await fsp.readFile(path.join(dir, 'nada')).catch((e) => e)).message, 'Ese archivo o carpeta ya no está en el disco');
  fs.rmSync(dir, { recursive: true });
  await assert.rejects(P.readFile(id, 'manifest.json'), /ya no está en el disco/);
});

test('índice: cambios durante la lectura, archivos borrados y cambio de proyecto', async () => {
  const { Worker } = await import('node:worker_threads');
  const w = new Worker(new URL('../src/main/worker.js', import.meta.url)), wait = new Map();
  let seq = 0;
  w.on('message', (m) => { wait.get(m.seq)(m); wait.delete(m.seq); });
  const call = (op, args) => new Promise((y, n) => { wait.set(++seq, (m) => (m.error ? n(new Error(m.error)) : y(m.result))); w.postMessage({ seq, op, args }); });
  try {
    const root = path.join(tmp, 'idx'), files = Array.from({ length: 200 }, (_, i) => `entities/e${i}.json`);
    files.forEach((f, i) => jsonFile(path.join(root, f), { format_version: '1.21.0', 'minecraft:entity': { description: { identifier: 'a:e' + i } } }));
    const pack = { id: 'x', root, kind: 'BP', files }, ents = (r) => r.entity ?? [];
    const first = call('open', { packs: [pack] });
    const mid = await call('change', { id: 'x', rels: ['entities/e0.json'], files });
    assert.equal(mid, null); // nada nuevo: el índice completo ya llega con la primera lectura
    assert.equal(ents(await first).length, 200);
    assert.equal(ents(await call('change', { id: 'x', rels: ['entities/e0.json'], files: files.slice(1) })).length, 199);
    // Al guardar: nada si los nombres siguen igual, y solo la lista afectada (completa) si cambia uno
    jsonFile(path.join(root, files[1]), { format_version: '1.21.0', 'minecraft:entity': { description: { identifier: 'a:e1' }, components: { 'minecraft:type_family': { family: ['mob'] } } } });
    assert.deepEqual(await call('change', { id: 'x', rels: [files[1]], files: files.slice(1) }), { family: [['mob', ['x', files[1]]]] });
    assert.equal(await call('change', { id: 'x', rels: [files[1]], files: files.slice(1) }), null);
    jsonFile(path.join(root, files[1]), { format_version: '1.21.0', 'minecraft:entity': { description: { identifier: 'a:otro' } } });
    const last = await call('change', { id: 'x', rels: [files[1]], files: files.slice(1) });
    assert.deepEqual([last.family, ents(last).length, ents(last).some(([n]) => n === 'a:otro')], [[], 199, true]);
    // Otro proyecto a mitad de la lectura no mezcla ni pierde datos
    call('open', { packs: [pack] });
    const other = await call('open', { packs: [{ id: 'y', root, kind: 'BP', files: files.slice(0, 5) }] });
    assert.equal(ents(other).length, 5);
    assert.equal(await call('change', { id: 'x', rels: [], files }), null);
  } finally { await w.terminate(); }
});

test('archivos dañados: errores claros, sin cuelgues', async () => {
  const png = await encodePng({ width: 8, height: 8, data: new Uint8ClampedArray(256).fill(90) });
  const bad = png.slice();
  for (let i = 43; i < png.length - 16; i++) bad[i] = 255;
  await assert.rejects(decodePng(bad), /PNG/);
  await assert.rejects(decodePng(png.slice(0, 40)), /PNG/);
  const tga = (type, bpp, bytes) => { const b = new Uint8Array(18 + bytes.length); b[2] = type; b[12] = b[14] = 1; b[16] = bpp; b.set(bytes, 18); return [...decodeTga(b).data]; };
  assert.deepEqual(tga(3, 16, [100, 50]), [100, 100, 100, 50]); // gris con alfa
  assert.deepEqual(tga(2, 15, [0, 0x7c]), [255, 0, 0, 255]);
  const long = Array(20000).fill('1').join('+');
  assert.match(validate(long)[0].message, /demasiado larga/);
  assert.equal(compileMolang(long)(new MolangContext()), 0);
  assert.equal(validate(Array(3000).fill('v.a = 1 + 2').join(';')).length, 0); // muchas instrucciones cortas sí valen
});

test('librerías: se recupera de una actualización interrumpida', async () => {
  const { createLibs, FORMAT } = await import('../src/main/libs.js');
  const dir = path.join(tmp, 'data', 'libs');
  jsonFile(path.join(dir + '.old', 'meta.json'), { format: FORMAT, date: '2026-01-01' });
  jsonFile(path.join(dir + '.new-0a1b2c3d', 'a.json'), {});
  jsonFile(path.join(tmp, 'data', 'libs.new-mio', 'a.json'), {});
  const libs = createLibs({ fetch: async () => { throw new TypeError('fetch failed'); }, dir });
  await libs.recover();
  assert.deepEqual(fs.readdirSync(path.join(tmp, 'data')).sort(), ['libs', 'libs.new-mio']);
  assert.equal((await libs.activeDir()).meta.date, '2026-01-01');
  await assert.rejects(libs.check(), /No hay conexión/);
});

test('librerías: si Windows tiene ocupada la carpeta nueva, se reintenta; otros fallos salen a la primera', async () => {
  const { renameHeld } = await import('../src/main/libs.js'), held = (code, times) => { let n = 0; return { rename: async () => { if (n++ < times) throw Object.assign(new Error(code), { code }); return n; }, wait: 1, tries: 4 }; };
  assert.equal(await renameHeld('a', 'b', held('EPERM', 2)), 3);
  await assert.rejects(renameHeld('a', 'b', held('EBUSY', 9)), { code: 'EBUSY' });
  const o = held('ENOENT', 1); await assert.rejects(renameHeld('a', 'b', o), { code: 'ENOENT' }); assert.equal(await o.rename(), 2);
});
