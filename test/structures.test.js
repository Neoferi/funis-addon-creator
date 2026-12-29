import test from 'node:test';
import assert from 'node:assert/strict';
import { Structure, readNbt, writeNbt, toPlain, T } from '../src/shared/nbt.js';
import { editStructure, OPS } from '../src/shared/structops.js';
import { makeTurn, turnStates, get } from '../src/shared/structblock.js';
import { structureInfo, readStructure, checkStructure, mobSpace } from '../src/shared/structview.js';

const D = ['north', 'south', 'west', 'east'], bool = [false, true], n = (k) => Array.from({ length: k }, (_, i) => i);
const blocks = new Map(Object.entries({ air: {}, stone: {}, dirt: {}, cobblestone: {}, sand: {}, glass: {}, water: { liquid_depth: n(16) }, vault: { ominous: bool }, trial_spawner: { ominous: bool }, chest: { 'minecraft:cardinal_direction': D }, oak_log: { pillar_axis: ['y', 'x', 'z'] }, oak_stairs: { 'minecraft:corner': ['none', 'inner_left'], upside_down_bit: bool, weirdo_direction: n(4) }, birch_stairs: { 'minecraft:corner': ['none', 'inner_left'], upside_down_bit: bool, weirdo_direction: n(4) }, wooden_door: { 'minecraft:cardinal_direction': D, upper_block_bit: bool, open_bit: bool, door_hinge_bit: bool }, torch: { torch_facing_direction: ['unknown', 'west', 'east', 'north', 'south', 'top'] }, poppy: {}, oak_sign: { ground_sign_direction: n(16) }, hanging_roots: {} }).map(([k, v]) => ['minecraft:' + k, v]));
const known = { entity: (i) => ['minecraft:pig', 'x:troll'].includes(i), loot: (p) => p === 'loot_tables/a.json', item: (i) => i !== 'minecraft:nada' };
const opt = { blocks, known }, edit = (b, ops, o) => editStructure(b, ops, { ...opt, ...o });
const make = (size, ops) => edit(null, ops, { size }), name = (s, ...p) => s.at(...p) < 0 ? 'void' : s.palette[s.at(...p)].name.slice(10), st = (s, ...p) => s.palette[s.at(...p)].states;

test('abrir y guardar sin cambios conserva todo, también lo desconocido', () => {
  const { bytes } = make([4, 4, 4], [{ op: 'set', at: [1, 1, 1], block: 'chest' }, { op: 'set_block_data', at: [1, 1, 1], loot_table: 'loot_tables/a.json' }, { op: 'add_entity', id: 'pig', at: [2, 1, 2] }]);
  const r = readNbt(bytes); r.root.set('dato_raro', { t: T.Int, v: 7 }); const b = writeNbt(r);
  assert.deepEqual(edit(b, []).bytes, b);
});

test('editar una zona no toca nada de fuera', () => {
  const a = make([8, 6, 8], [{ op: 'fill', from: [0, 0, 0], to: [7, 0, 7], block: 'stone' }, { op: 'set', at: [0, 1, 0], block: 'chest' }, { op: 'set_block_data', at: [0, 1, 0], items: ['stone'] }, { op: 'add_entity', id: 'pig', at: [1, 1, 1] }]);
  const b = edit(a.bytes, [{ op: 'fill', from: [4, 1, 4], to: [6, 3, 6], block: 'glass', hollow: true }]).structure;
  for (let x = 0; x < 8; x++) for (let y = 0; y < 6; y++) for (let z = 0; z < 8; z++) if (!(x >= 4 && x <= 6 && y >= 1 && y <= 3 && z >= 4 && z <= 6)) assert.equal(name(b, x, y, z), name(a.structure, x, y, z));
  assert.equal(name(b, 5, 2, 5), 'air'); assert.equal(b.entities.length, 1); assert.deepEqual(toPlain(T.Compound, [...b.blockData.values()][0].v), toPlain(T.Compound, [...a.structure.blockData.values()][0].v));
});

test('un error en cualquier operación lo cancela todo y dice cuál', () => {
  assert.throws(() => make([4, 4, 4], [{ op: 'set', at: [0, 0, 0], block: 'stone' }, { op: 'set', at: [0, 0, 0], block: 'ston' }]), /Operación 2 \(set\): No existe el bloque/);
  assert.throws(() => make([4, 4, 4], [{ op: 'set', at: [0, 0, 0], block: 'oak_stairs[weirdo_direction=9]' }]), /Valores: 0, 1, 2, 3/);
  assert.throws(() => make([4, 4, 4], [{ op: 'nada' }]), /Hay: set/);
  assert.throws(() => make([4, 4, 4], [{ op: 'set', at: [9, 0, 0], block: 'stone' }]), /fuera de la estructura/);
});

test('las máscaras protegen y limitan', () => {
  const s = make([5, 1, 1], [{ op: 'set', cells: [[0, 0, 0], [1, 0, 0]], block: 'stone' }, { op: 'set', at: [2, 0, 0], block: 'dirt' }, { op: 'fill', from: [0, 0, 0], to: [4, 0, 0], block: 'glass', mask: { protect: ['stone'] } }, { op: 'fill', from: [0, 0, 0], to: [4, 0, 0], block: 'sand', mask: { only: 'dirt' } }]).structure;
  assert.deepEqual([0, 1, 2, 3].map((x) => name(s, x, 0, 0)), ['stone', 'stone', 'glass', 'glass']);
});

test('cuatro giros y dos reflejos devuelven la misma estructura', () => {
  const a = make([5, 4, 7], [{ op: 'fill', from: [0, 0, 0], to: [4, 0, 6], block: 'stone' }, { op: 'set', at: [1, 1, 1], block: 'oak_stairs[weirdo_direction=2,corner=inner_left]' }, { op: 'set', at: [2, 1, 1], block: 'torch[torch_facing_direction=west]' }, { op: 'set', at: [3, 1, 5], block: 'chest' }, { op: 'set_block_data', at: [3, 1, 5], loot_table: 'loot_tables/a.json' }, { op: 'set', at: [0, 1, 6], block: 'oak_log[pillar_axis=x]' }, { op: 'add_entity', id: 'pig', at: [1.25, 1, 2.5], yaw: 30 }]);
  const all = (s) => ({ size: s.size, cells: Array.from(s.layers[0], (p) => (p < 0 ? null : [s.palette[p].name, s.palette[p].states])), data: [...s.blockData].map(([k, v]) => [k, toPlain(v.t, v.v)]), ent: s.entities.map((e) => [get(e, 'Pos').items, get(e, 'Rotation').items]) });
  const once = edit(a.bytes, [{ op: 'rotate', degrees: 90 }]).structure;
  assert.deepEqual(once.size, [7, 4, 5]); assert.equal(name(once, 5, 1, 1), 'oak_stairs'); assert.equal(st(once, 5, 1, 1).weirdo_direction, 1); assert.equal(st(once, 5, 1, 2).torch_facing_direction, 'north'); assert.equal(st(once, 0, 1, 0).pillar_axis, 'z');
  const four = edit(a.bytes, [90, 90, 90, 90].map((degrees) => ({ op: 'rotate', degrees }))).structure;
  assert.deepEqual(all(four), all(a.structure));
  assert.deepEqual(all(edit(a.bytes, [{ op: 'mirror', axis: 'x' }, { op: 'mirror', axis: 'x' }]).structure), all(a.structure));
  const be = get([...once.blockData.values()][0].v, 'block_entity_data'); assert.deepEqual([get(be, 'x'), get(be, 'y'), get(be, 'z')], [1, 1, 3]); assert.equal(name(once, 1, 1, 3), 'chest');
});

test('cuatro giros conservan lo que el juego guarda a su manera', () => {
  const a = make([5, 4, 3], [{ op: 'fill', from: [0, 0, 0], to: [4, 0, 2], block: 'stone' }, { op: 'set', at: [3, 1, 1], block: 'chest' }, { op: 'set_block_data', at: [3, 1, 1], items: ['stone'] }, { op: 'add_entity', id: 'pig', at: [1, 1, 1] }, { op: 'add_entity', id: 'pig', at: [2, 1, 1] }]);
  // Dos versiones del mismo bloque, un cofre con la posición del mundo, una criatura sin identificador y otra algo fuera del borde
  const r = readNbt(a.bytes), s = new Structure(r), pal = get(s.paletteNbt, 'block_palette').items, stone = pal.findIndex((b) => get(b, 'name') === 'minecraft:stone'), old = new Map(pal[stone]); old.set('version', { t: T.Int, v: 17694723 }); pal.push(old); s.layers[0][s.index(0, 0, 0)] = pal.length - 1;
  const be = get([...s.blockData.values()][0].v, 'block_entity_data'); be.get('x').v += 100; be.get('y').v -= 60; s.entities[0].delete('UniqueID'); get(s.entities[1], 'Pos').items[0] = -0.25;
  const b = writeNbt(r), full = (q) => { const l = get(q.paletteNbt, 'block_palette').items; return { cells: Array.from(q.layers[0], (p) => (p < 0 ? null : toPlain(T.Compound, l[p]))), data: [...q.blockData].map(([k, v]) => [k, toPlain(v.t, v.v)]), ent: q.entities.map((e) => toPlain(T.Compound, e)) }; };
  assert.deepEqual(full(edit(b, [90, 90, 90, 90].map((degrees) => ({ op: 'rotate', degrees }))).structure), full(new Structure(readNbt(b))));
});

test('los estados giran como en el juego', () => {
  const t = makeTurn(90), m = makeTurn(0, 'x'), f = (b, s, q = t) => turnStates('minecraft:' + b, s, q);
  assert.deepEqual([0, 2, 1, 3].map((v) => f('oak_stairs', { weirdo_direction: v }).weirdo_direction), [2, 1, 3, 0]);
  assert.deepEqual([2, 5, 3, 4, 0, 1].map((v) => f('ladder', { facing_direction: v }).facing_direction), [5, 3, 4, 2, 0, 1]);
  assert.deepEqual([1, 2, 4, 8].map((v) => f('vine', { vine_direction_bits: v }).vine_direction_bits), [2, 4, 8, 1]);
  assert.deepEqual([0, 1, 2, 5, 3, 4, 6, 9].map((v) => f('rail', { rail_direction: v }).rail_direction), [1, 0, 5, 3, 4, 2, 7, 6]);
  assert.equal(f('oak_sign', { ground_sign_direction: 14 }).ground_sign_direction, 2);
  assert.deepEqual(f('wooden_door', { door_hinge_bit: false, 'minecraft:cardinal_direction': 'east' }, m), { door_hinge_bit: true, 'minecraft:cardinal_direction': 'west' });
  assert.equal(f('cobblestone_wall', { wall_connection_type_north: 'tall', wall_connection_type_east: 'none', wall_connection_type_south: 'none', wall_connection_type_west: 'none' }).wall_connection_type_east, 'tall');
});

test('formas, relleno con pesos y repetición con la misma semilla', () => {
  const ops = [{ op: 'sphere', center: [10, 10, 10], radius: 6, block: [{ block: 'stone', weight: 3 }, 'dirt'], hollow: true, seed: 4 }, { op: 'cylinder', base: [3, 0, 3], radius: 2, height: 5, block: 'glass' }, { op: 'cone', base: [16, 0, 4], radius: 3, height: 5, block: 'sand' }, { op: 'dome', center: [4, 0, 15], radius: 4, block: 'cobblestone' }, { op: 'stairs', from: [12, 0, 18], to: [18, 6, 18], width: 2, block: 'oak_stairs' }];
  const a = make([21, 21, 21], ops), b = make([21, 21, 21], ops);
  assert.deepEqual(a.bytes, b.bytes); const s = a.structure;
  assert.equal(name(s, 10, 10, 10), 'air'); assert.match(name(s, 10, 16, 10), /stone|dirt/); assert.equal(name(s, 3, 4, 3), 'glass'); assert.equal(name(s, 16, 4, 4), 'sand'); assert.equal(st(s, 14, 2, 18).weirdo_direction, 0); assert.match(structureInfo(s), /Tamaño 21 × 21 × 21/);
});

test('copiar, pegar girado, unir, redimensionar y recortar', () => {
  const a = make([6, 4, 6], [{ op: 'set', at: [0, 0, 0], block: 'chest' }, { op: 'set_block_data', at: [0, 0, 0], items: [{ item: 'stone', count: 3 }] }, { op: 'copy', from: [0, 0, 0], to: [1, 0, 0], name: 'c' }, { op: 'paste', name: 'c', at: [3, 0, 3], degrees: 90 }]);
  assert.equal(name(a.structure, 3, 0, 3), 'chest'); assert.equal(st(a.structure, 3, 0, 3)['minecraft:cardinal_direction'], 'east'); assert.equal(a.structure.blockData.size, 2);
  const j = edit(a.bytes, [{ op: 'join', path: 'b', at: [6, 0, 0] }], { files: new Map([['b', new Structure(readNbt(a.bytes))]]) }).structure;
  assert.deepEqual(j.size, [12, 4, 6]); assert.equal(name(j, 9, 0, 3), 'chest'); assert.equal(j.blockData.size, 4);
  assert.throws(() => edit(a.bytes, [{ op: 'resize', size: [2, 2, 2] }]), /Se perderían 1/);
  assert.deepEqual(edit(a.bytes, [{ op: 'crop' }]).structure.size, [4, 1, 4]);
});

test('cambiar un estilo conserva estados y datos', () => {
  const s = make([4, 2, 4], [{ op: 'set', at: [1, 0, 1], block: 'oak_stairs[weirdo_direction=3]' }, { op: 'replace_palette', map: { oak_stairs: 'birch_stairs', stone: 'dirt' } }]);
  assert.equal(name(s.structure, 1, 0, 1), 'birch_stairs'); assert.equal(st(s.structure, 1, 0, 1).weirdo_direction, 3); assert.match(s.notes.join(), /No había stone/);
});

test('datos de vaults, generadores, carteles y entidades', () => {
  const s = make([4, 3, 4], [{ op: 'set', at: [0, 0, 0], block: 'vault' }, { op: 'set', at: [1, 0, 0], block: 'trial_spawner' }, { op: 'set', at: [2, 0, 0], block: 'oak_sign' }, { op: 'set_block_data', at: [0, 0, 0], loot_table: 'loot_tables/a.json', key_item: 'stone' }, { op: 'set_block_data', at: [1, 0, 0], spawner: { entity: 'x:troll', spawn_range: 3, total_mobs: 2 } }, { op: 'set_block_data', at: [2, 0, 0], text: 'Hola\nMundo' }, { op: 'add_entity', id: 'pig', at: [2, 1, 2] }, { op: 'add_entity', id: 'pig', at: [1, 1, 1] }, { op: 'move_entity', index: 1, to: [3.5, 1, 3.5] }, { op: 'remove_entity', index: 0 }]).structure, t = structureInfo(s);
  assert.match(t, /Vault en 0, 0, 0: botín loot_tables\/a\.json; llave stone/); assert.match(t, /genera x:troll, 2 en total/); assert.match(t, /«Hola \/ Mundo»/); assert.match(t, /0: minecraft:pig en 3\.5, 1, 3\.5/); assert.equal(s.entities.length, 1);
  assert.throws(() => make([2, 2, 2], [{ op: 'set', at: [0, 0, 0], block: 'chest' }, { op: 'set_block_data', at: [0, 0, 0], loot_table: 'loot_tables/no.json' }]), /No existe la tabla/);
  assert.throws(() => make([2, 2, 2], [{ op: 'add_entity', id: 'x:nadie', at: [0, 0, 0] }]), /No existe la entidad/);
});

test('leer distingue aire, vacío y agua', () => {
  const t = readStructure(make([3, 1, 1], [{ op: 'set', at: [0, 0, 0], block: 'oak_stairs', waterlogged: true }, { op: 'set', at: [1, 0, 0], block: 'void' }]).structure);
  assert.match(t, /0 a_\./); assert.match(t, /a oak_stairs\[.*\] \+ agua/); assert.match(t, /_ vacío/);
});

test('la revisión encuentra lo que está roto', () => {
  const s = make([8, 6, 8], [{ op: 'set', at: [0, 0, 0], block: 'wooden_door' }, { op: 'set', at: [2, 2, 2], block: 'poppy' }, { op: 'set', at: [4, 3, 4], block: 'sand' }]).structure, l = checkStructure(s, opt).map((x) => x.message).join('\n');
  assert.match(l, /Puerta a medias/); assert.match(l, /poppy.*nada debajo/); assert.match(l, /sand.*en el aire/);
  const c = make([7, 7, 7], [{ op: 'fill', from: [0, 0, 0], to: [6, 6, 6], block: 'stone', hollow: true, inside: 'air' }]).structure;
  assert.match(checkStructure(c, opt).map((x) => x.message).join(), /sin salida, de 125/);
});

/** Cueva baja y cerrada en roca dentro de vacío, con vaults y generadores, y un pasillo de salida. */
const cave = () => make([40, 20, 40], [{ op: 'fill', from: [0, 0, 0], to: [39, 19, 39], block: 'void' }, { op: 'fill', from: [12, 3, 12], to: [28, 9, 28], block: ['stone', 'cobblestone'], seed: 3 }, { op: 'fill', from: [15, 5, 15], to: [25, 7, 25], block: 'air' }, { op: 'tunnel', points: [[25, 5, 20], [39, 5, 20]], width: 3, height: 4, wall: 'stone' }, { op: 'set', cells: [[18, 5, 20], [22, 5, 20]], block: 'trial_spawner' }, { op: 'set_block_data', at: [18, 5, 20], spawner: { entity: 'x:troll', spawn_range: 4 } }, { op: 'set_block_data', at: [22, 5, 20], spawner: { entity: 'x:troll', spawn_range: 4 } }, { op: 'set', cells: [[15, 5, 15], [25, 5, 15]], block: 'vault' }, { op: 'set_block_data', at: [15, 5, 15], loot_table: 'loot_tables/a.json' }, { op: 'set', at: [17, 7, 17], block: 'hanging_roots' }, { op: 'set', at: [30, 5, 20], block: 'poppy' }]);

test('agrandar una sala: medidas, pared, salida y todo lo de fuera intacto', () => {
  const a = cave(), big = { width: 1.8, height: 3.2 };
  assert.equal(mobSpace(a.structure, big).spawners.find((q) => q.at[0] === 18).spots, 0);
  const r = edit(a.bytes, [{ op: 'expand_room', at: [20, 5, 20], size: [15, 7, 15], thickness: 2 }]), s = r.structure, { from, to } = r.rooms[0];
  assert.deepEqual([from, to], [[13, 5, 13], [27, 11, 27]]); assert.match(r.log[0], /con salida/);
  for (let x = 13; x <= 27; x++) for (let y = 5; y <= 11; y++) for (let z = 13; z <= 27; z++) assert.match(name(s, x, y, z), /^(air|vault|trial_spawner|hanging_roots)$/);
  for (let x = 13; x <= 27; x++) for (let z = 13; z <= 27; z++) for (const y of [3, 4, 12, 13]) assert.match(name(s, x, y, z), /stone/);
  assert.equal(name(s, 17, 11, 17), 'hanging_roots'); assert.equal(name(s, 30, 5, 20), 'poppy'); assert.equal(s.blockData.size, a.structure.blockData.size);
  for (let x = 0; x < 40; x++) for (let y = 0; y < 20; y++) for (let z = 0; z < 40; z++) if (x < 11 || x > 29 || y < 3 || y > 13 || z < 11 || z > 29) assert.equal(name(s, x, y, z), name(a.structure, x, y, z));
  const m = mobSpace(s, big); assert.equal(m.spawners.length, 2); for (const q of m.spawners) { assert.ok(q.spots > 20); assert.ok(q.exit); }
  assert.throws(() => edit(a.bytes, [{ op: 'expand_room', at: [20, 5, 20], size: [39, 7, 15] }]), /no cabe/);
});

test('una cueva excavada tiene suelo firme y queda unida', () => {
  const s = make([40, 20, 40], [{ op: 'fill', from: [0, 0, 0], to: [39, 19, 39], block: 'stone' }, { op: 'carve', from: [5, 4, 5], to: [34, 14, 34], seed: 9 }, { op: 'scatter', on: 'floor', blocks: ['poppy'], density: 0.1, seed: 2 }]).structure;
  assert.equal(checkStructure(s, opt).filter((x) => /sin salida/.test(x.message)).length, 1); assert.ok(mobSpace(s, { width: 1, height: 2 }).cells > 200); assert.equal(checkStructure(s, opt).filter((x) => /poppy/.test(x.message)).length, 0);
});

test('64 × 64 × 64 se edita, revisa y mide en poco tiempo', () => {
  const t = performance.now(), s = make([64, 64, 64], [{ op: 'fill', from: [0, 0, 0], to: [63, 63, 63], block: ['stone', 'dirt'] }, { op: 'carve', from: [4, 4, 4], to: [59, 40, 59] }, { op: 'rotate', degrees: 90 }]).structure;
  checkStructure(s, opt); mobSpace(s, { width: 2, height: 4 }); assert.ok(performance.now() - t < 8000, `${performance.now() - t} ms`); assert.ok(Object.keys(OPS).length > 25);
});

test('la guía de estructuras nombra todas las operaciones', async () => {
  const { GUIDES } = await import('../src/shared/guides.js');
  for (const k of Object.keys(OPS)) assert.ok(new RegExp(`\\b${k}\\b`).test(GUIDES.estructura.text), k);
});

test('el límite de 64 bloques cuenta el ancho y el fondo, nunca el alto', async () => {
  const { assemble } = await import('../src/shared/jigsaw.js'), { checkWorld } = await import('../src/shared/worldcheck.js'), { GUIDES } = await import('../src/shared/guides.js');
  const el = { element: { element_type: 'minecraft:single_pool_element', location: 'x/grande', projection: 'rigid' }, weight: 1 }, json = (rel, j) => ({ rel, text: JSON.stringify(j), json: j });
  const docs = [json('worldgen/template_pools/a.json', { format_version: '1.21.20', 'minecraft:template_pool': { description: { identifier: 'x:inicio' }, elements: [el] } }), json('features/a.json', { format_version: '1.13.0', 'minecraft:structure_template_feature': { description: { identifier: 'x:a' }, structure_name: 'x:grande' } })];
  const known = (size) => ({ pieces: new Map([['x/grande', { rel: 'structures/x/grande.mcstructure', size, jigsaws: [] }]]), tags: new Set(), biomes: new Set(), features: new Set(), blocks: new Set() });
  for (const [size, wide] of [[[64, 70, 64], false], [[41, 79, 41], false], [[64, 64, 64], false], [[65, 40, 64], true], [[64, 40, 65], true], [[68, 45, 67], true]]) {
    const s = make(size, [{ op: 'set', at: [0, 0, 0], block: 'stone' }]).structure, big = /64 de ancho o de fondo/, t = size.join('×');
    assert.equal(big.test(structureInfo(s)), wide, 'structure_info ' + t);
    assert.equal(checkStructure(s).some((x) => big.test(x.message)), wide, 'check_structure ' + t);
    assert.equal(big.test(assemble({ start: 'x:inicio', seed: 1, pools: new Map([['x:inicio', { elements: [el] }]]), piece: () => s }).problems.join()), wide, 'jigsaw ' + t);
    const found = checkWorld(docs, known(size)).filter((x) => big.test(x.message)); assert.equal(found.length, wide ? 2 : 0, 'check_worldgen ' + t);
    if (!wide) assert.doesNotMatch(structureInfo(s) + checkStructure(s).map((x) => x.message).join(), /más de 64/, 'sin aviso ' + t);
  }
  assert.doesNotMatch(JSON.stringify(GUIDES), /64 × 64 × 64 como máximo|64 bloques por lado/, 'las guías dicen lo mismo');
});
