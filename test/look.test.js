import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateLoot, lootItems } from '../src/shared/loot.js';
import { checkWorld, pieceKey, WORLDGEN } from '../src/shared/worldcheck.js';
import { checkEntity, printEntity } from '../src/shared/entitycheck.js';
import { editParticle, newParticle, PARTICLE_OPS } from '../src/shared/particleops.js';
import { parseJsonc } from '../src/shared/jsonc.js';

/** Azar repetible. */
const seeded = (s = 7) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const item = (name, o = {}) => ({ type: 'item', name, ...o });
test('el botín respeta pesos, cantidades, botín, jugador y tablas anidadas', () => {
  const T = new Map(Object.entries({
    'loot_tables/a.json': { pools: [{ rolls: 1, entries: [item('x:raro', { weight: 1 }), item('x:comun', { weight: 3, functions: [{ function: 'set_count', count: { min: 2, max: 4 } }] })] }, { rolls: 1, conditions: [{ condition: 'killed_by_player' }], entries: [{ type: 'loot_table', name: 'loot_tables/b.json' }] }] },
    'loot_tables/b.json': { pools: [{ rolls: 2, entries: [item('x:doble')] }] },
    'loot_tables/c.json': { pools: [{ rolls: 1, conditions: [{ condition: 'random_chance_with_looting', chance: 0.1, looting_multiplier: 0.2 }], entries: [item('x:cola')] }] },
    'loot_tables/d.json': { pools: [{ rolls: 1, entries: [{ type: 'loot_table', name: 'loot_tables/d.json' }] }] },
  }));
  const run = (k, o) => simulateLoot(k, T, { rolls: 20000, random: seeded(), ...o }), by = (r, n) => r.items.find((x) => x.name === n), near = (a, b, d = 0.02) => assert.ok(Math.abs(a - b) < d, `${a} ≈ ${b}`);
  const a = run('loot_tables/A');
  near(by(a, 'x:raro').chance, 0.25); near(by(a, 'x:comun').chance, 0.75); near(by(a, 'x:comun').average, 2.25, 0.05);
  assert.deepEqual([by(a, 'x:comun').min, by(a, 'x:comun').max, by(a, 'x:doble').average, a.empty], [2, 4, 2, 0]);
  assert.equal(by(run('loot_tables/a.json', { player: false }), 'x:doble'), undefined);
  near(by(run('loot_tables/c.json'), 'x:cola').chance, 0.1); near(by(run('loot_tables/c.json', { looting: 3 }), 'x:cola').chance, 0.7); near(run('loot_tables/c.json').empty, 0.9);
  assert.match(run('loot_tables/d.json', { rolls: 5 }).notes.join(), /en círculo/);
  assert.match(run('loot_tables/no.json', { rolls: 5 }).notes.join(), /No existe la tabla/);
  assert.deepEqual(lootItems(T.get('loot_tables/a.json')), ['x:raro', 'x:comun']);
});

const doc = (rel, json) => ({ rel, json, text: JSON.stringify(json, null, 1) });
const feature = (id, o) => doc(`features/${id.split(':')[1]}.json`, { format_version: '1.21.40', 'minecraft:structure_template_feature': { description: { identifier: id }, ...o } });
const pool = (id, l, o = {}) => doc(`worldgen/template_pools/${id.split(':')[1]}.json`, { 'minecraft:template_pool': { description: { identifier: id }, elements: l.map((location) => ({ element: { element_type: 'minecraft:single_pool_element', location }, weight: 1 })), ...o } });
const jig = (id, o) => doc(`worldgen/structures/${id.split(':')[1]}.json`, { 'minecraft:jigsaw': { description: { identifier: id }, biome_filters: [{ test: 'has_biome_tag', value: 'plains' }], ...o } });
const set = (id, structure, o = {}) => doc(`worldgen/structure_sets/${id.split(':')[1]}.json`, { 'minecraft:structure_set': { description: { identifier: id }, structures: [{ structure, weight: 1 }], placement: { type: 'minecraft:random_spread', salt: 1, spacing: 10, separation: 4, ...o } } });
const world = (docs, pieces = {}) => checkWorld(docs, { pieces: new Map(Object.entries(pieces).map(([k, [size, jigsaws = []]]) => [pieceKey(k), { rel: `structures/${k}.mcstructure`, size, jigsaws }])), tags: new Set(['plains', 'forest']), biomes: new Set(['minecraft:plains']), features: new Set(), blocks: new Set(['minecraft:stone']) });
const J = (name, target, p) => ({ at: [0, 0, 0], name, target, pool: p, final: 'minecraft:stone' });
test('la generación de mundo: un caso bueno no da errores ni advertencias', () => {
  const l = world([pool('x:ini', ['x/a']), pool('x:sala', ['x/b']), jig('x:casa', { start_pool: 'x:ini', max_distance_from_center: 80 }), set('x:casas', 'x:casa'), feature('x:arbol', { structure_name: 'x:arbol' }),
    doc('feature_rules/r.json', { 'minecraft:feature_rules': { description: { identifier: 'x:r', places_feature: 'x:arbol' }, conditions: { 'minecraft:biome_filter': [{ test: 'has_biome_tag', operator: '==', value: 'plains' }] } } })],
  { 'x/a': [[64, 64, 64], [J('x:p', 'x:q', 'x:sala')]], 'x/b': [[10, 10, 10], [J('x:q', 'x:p', 'minecraft:empty')]], 'x/arbol': [[5, 9, 5]] });
  assert.deepEqual(l.filter((x) => x.severity !== 'info'), []);
});
test('la generación de mundo: encuentra lo roto', () => {
  const l = world([pool('x:ini', ['x/a', 'x/no']), pool('x:sala', ['x/b'], { fallback: 'x:nada' }), jig('x:casa', { start_pool: 'x:inii', max_distance_from_center: 300, max_depth: 40 }), set('x:s1', 'x:casa', { separation: 10 }), set('x:s2', 'x:csa', { separation: 10 }),
    jig('x:sola', { start_pool: 'x:ini', biome_filters: [{ test: 'has_biome_tag', value: 'plain' }] }),
    doc('features/f1.json', { a: { description: { identifier: 'x:f1' }, features: ['x:f2'] } }), doc('features/otro.json', { a: { description: { identifier: 'x:f3' } } }), feature('x:grande', { structure_name: 'x:g' })],
  { 'x/a': [[65, 10, 10], [J('x:p', 'x:noexiste', 'x:sala'), J('x:p', 'x:q', 'x:falta')]], 'x/b': [[3, 3, 3], [J('x:q', '', '')]], 'x/g': [[10, 90, 10]] });
  const has = (re, severity) => assert.ok(l.some((x) => re.test(x.message) && x.severity === severity), `${severity} ${re}\n${l.map((x) => x.severity + ' ' + x.message).join('\n')}`);
  has(/x\/no\.mcstructure/, 'error'); has(/mide 65 × 10 × 10/, 'error'); has(/reserva «x:nada»/, 'error'); has(/pool «x:inii».*¿Querías decir «x:ini»/, 'error'); has(/es 128/, 'error'); has(/de 0 a 20/, 'error');
  has(/«separation» \(10\)/, 'error'); has(/mismo «salt»/, 'warning'); has(/«x:csa».*«x:casa»/, 'error'); has(/etiqueta «plain».*«plains»/, 'warning'); has(/Ningún conjunto usa «x:sola»/, 'warning');
  has(/ninguna de sus piezas tiene un jigsaw/, 'error'); has(/«x:falta», que no existe/, 'error'); has(/debe llamarse «f3\.json»/, 'error'); has(/64 de ancho o de fondo/, 'warning');
  assert.ok(l.find((x) => /x\/no/.test(x.message)).line > 1, 'da la línea');
  assert.ok(WORLDGEN.test('biomes/a.json') && !WORLDGEN.test('entities/a.json'));
});

const has = (list, n) => ({ lootTable: ['loot_tables/t.json'], geometry: ['geometry.t'], texture: ['textures/t'], material: ['entity'], renderController: ['controller.render.t'], animation: ['animation.t.andar'], sound: ['mob.t'] })[list]?.includes(n) ?? false;
const mob = (components, more = {}) => ({ format_version: '1.21.40', 'minecraft:entity': { description: { identifier: 'x:t', is_spawnable: true }, components: { 'minecraft:health': 10, 'minecraft:physics': {}, 'minecraft:collision_box': {}, 'minecraft:type_family': {}, ...components }, ...more } });
const look = (o) => ({ format_version: '1.10.0', 'minecraft:client_entity': { description: { identifier: 'x:t', geometry: { default: 'geometry.t' }, textures: { default: 'textures/t' }, materials: { default: 'entity' }, render_controllers: ['controller.render.t'], animations: { andar: 'animation.t.andar' }, scripts: { animate: ['andar'] }, spawn_egg: { base_color: '#fff', overlay_color: '#000' }, ...o } } });
const kit = (o) => ({ has, spawn: [], sounds: { entity_sounds: { entities: { 'x:t': { events: { hurt: 'mob.t', death: 'mob.t' } } } } }, langs: [{ rel: 'texts/en_US.lang', keys: new Set(['entity.x:t.name', 'item.spawn_egg.entity.x:t.name']) }], json: async (l) => (l === 'geometry' ? { bones: [{ name: 'Pata' }], tw: 64, th: 32 } : { bones: { pata: {} } }), image: async () => ({ width: 128, height: 64 }), ...o });
test('una criatura completa no da errores ni advertencias', async () => {
  const l = await checkEntity('x:t', kit({ server: mob({ 'minecraft:loot': { table: 'loot_tables/t.json' } }), client: look() }));
  assert.deepEqual(l.filter((x) => x.severity === 'error' || x.severity === 'warning'), []);
  assert.match(printEntity('x:t', l), /^«x:t»: 0 errores, 0 advertencias/);
});
test('una criatura rota dice qué falla en cada parte', async () => {
  const l = await checkEntity('x:t', kit({ server: mob({ 'minecraft:behavior.melee_attack': {}, 'minecraft:loot': { table: 'loot_tables/no.json' } }, { component_groups: { 'x:a': {} }, events: { 'x:e': { add: { component_groups: ['x:b'] } } } }), client: look({ textures: { default: 'textures/no' }, animations: { andar: 'animation.no' }, scripts: { animate: ['correr'] } }), langs: [{ rel: 'texts/en_US.lang', keys: new Set() }], sounds: null }));
  for (const re of [/navigation/, /minecraft:attack/, /no elige objetivo/, /«x:b», que no existe/, /no\.json/, /textures\/no/, /animation\.no/, /«correr»/, /entity\.x:t\.name/]) assert.ok(l.some((x) => re.test(x.message) && x.severity !== 'ok'), String(re));
  const own = await checkEntity('x:t', kit({ server: mob({}), client: look({ animations: { andar: 'animation.t.andar', cama: 'animation.villager.get_in_bed_baby' } }), game: (x) => x === 'animation.villager.get_in_bed_baby' })); assert.ok(own.some((x) => x.severity === 'info' && /también la nombran/.test(x.message)) && !own.some((x) => x.severity === 'error'), 'lo que ya le falta a Minecraft no es un error');
  assert.match((await checkEntity('x:t', kit({ server: mob({}), client: null }))).map((x) => x.message).join(), /será invisible/);
});

test('edit_particle cambia solo lo pedido y conserva lo demás', () => {
  const src = newParticle('x:chispa').replace('"format_version"', '// mía\n  "format_version"').replace('"components": {', '"components": {\n      "minecraft:raro": { "a": 1 },'), c = (t) => parseJsonc(t).particle_effect.components;
  const r = editParticle(src, [{ op: 'rate', type: 'instant', num_particles: 20 }, { op: 'shape', type: 'disc', radius: 2, normal: 'y' }, { op: 'color', gradient: { 0: '#FFFFFFFF', 1: '#00FF0000' } }, { op: 'size', value: 0.3 }, { op: 'collision', bounce: 0.5 }, { op: 'frames', uv_size: [8, 8], step: [8, 0], count: 4 }, { op: 'curve', name: 'variable.t', nodes: [0, 1] }, { op: 'identifier', value: 'x:otra' }]), k = c(r.text), all = parseJsonc(r.text).particle_effect;
  assert.match(r.text, /\/\/ mía/); assert.deepEqual(k['minecraft:raro'], { a: 1 }); assert.equal(k['minecraft:emitter_rate_steady'], undefined); assert.equal(k['minecraft:emitter_rate_instant'].num_particles, 20);
  assert.equal(k['minecraft:emitter_shape_sphere'], undefined); assert.equal(k['minecraft:emitter_shape_disc'].direction, 'outwards'); assert.deepEqual(k['minecraft:particle_appearance_billboard'].size, [0.3, 0.3]); assert.equal(k['minecraft:particle_appearance_billboard'].uv.flipbook.max_frame, 4); assert.equal(k['minecraft:particle_motion_collision'].coefficient_of_restitution, 0.5);
  assert.equal(all.description.identifier, 'x:otra'); assert.ok(all.curves['variable.t']);
  assert.throws(() => editParticle(src, [{ op: 'nada' }]), /Operación 1.*no existe/); assert.throws(() => editParticle(src, [{ op: 'size', value: 1 }, { op: 'shape', type: 'cubo' }]), /Operación 2 \(shape\)/); assert.throws(() => editParticle(src, [{ op: 'curve', name: 'mal' }]), /variable/);
});
test('operaciones nuevas de partícula y el ejemplo de la guía', async () => {
  const c = (t) => parseJsonc(t).particle_effect, src = newParticle('x:a'), one = (o) => c(editParticle(src, [o]).text);
  assert.deepEqual(one({ op: 'blocks', in: ['water'], out: ['x:gas'] }).components['minecraft:particle_expire_if_in_blocks'], ['minecraft:water']);
  assert.deepEqual(one({ op: 'facing', mode: 'direction_z', direction: [0, 1, 0] }).components['minecraft:particle_appearance_billboard'].direction, { mode: 'custom_direction', custom_direction: [0, 1, 0] });
  const b = one({ op: 'curve', name: 'variable.t', type: 'bezier_chain', nodes: { '0.0': { value: 0, slope: 1 }, '1.0': { value: 1, slope: 0 } } }).curves['variable.t']; assert.ok(!('horizontal_range' in b) && b.nodes['1.0'].value === 1);
  assert.throws(() => one({ op: 'kill_plane', plane: [1, 2] }), /cuatro números/); assert.throws(() => one({ op: 'curve', name: 'v.t', type: 'bezier_chain' }), /nodes/); assert.throws(() => one({ op: 'curve', name: 'v.t', type: 'raro' }), /raro/);
  assert.match(editParticle(src, [{ op: 'when', on: 'emitter', timeline: { 0.5: 'nadie' } }]).log.join(), /no existen: nadie/);
  const { GUIDES } = await import('../src/shared/guides.js'), raw = /edit_particle \{path:"particles\/tajo\.json", ops:(\[.*\])\}/.exec(GUIDES.particula.text)[1], ops = JSON.parse(raw.replace(/([{,])(\w+):/g, '$1"$2":')), r = editParticle(src, ops), e = c(r.text);
  assert.equal(e.events.estallido.sequence.length, 2); assert.equal(e.components['minecraft:emitter_lifetime_events'].creation_event, 'estallido'); assert.ok(!r.log.some((x) => /Ojo/.test(x)), r.log.join());
});
test('ninguna operación de partícula se queda sin probar', () => {
  const args = { rate: { spawn_rate: 5 }, emitter_life: { type: 'once', active_time: 2 }, life: { seconds: 2 }, shape: { type: 'box', half: [1, 1, 1] }, motion: { speed: 2, acceleration: [0, -9, 0], spin: 10 }, path: { position: ['1', '0', '0'] }, collision: { off: true }, size: { value: [1, 2] }, facing: { mode: 'rotate_y' }, color: { value: '#FF0000' }, texture: { path: 'textures/particle/x.png', material: 'particles_add', size: [32, 32], uv: [0, 0], uv_size: [16, 16] }, frames: { count: 2 }, curve: { name: 'variable.a' }, event: { name: 'e', value: {} }, when: { on: 'particle', creation: 'e' }, light: {}, blocks: { in: ['water'] }, kill_plane: { plane: [0, 1, 0, 1] }, local: { position: true }, expressions: { emitter_creation: 'v.a = 1;', particle_render: 'v.b = 2;' }, identifier: { value: 'x:y' }, component: { name: 'emitter_local_space', value: { position: true } }, set: { path: 'particle_effect/description/identifier', value: 'x:z' } };
  assert.deepEqual(Object.keys(args).sort(), Object.keys(PARTICLE_OPS).sort());
  for (const [op, a] of Object.entries(args)) assert.doesNotThrow(() => parseJsonc(editParticle(newParticle('x:a'), [{ op, ...a }]).text), op);
});
