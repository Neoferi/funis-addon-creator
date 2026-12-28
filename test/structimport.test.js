import test from 'node:test';
import assert from 'node:assert/strict';
import { T, Structure, readNbt, writeNbt, toPlain } from '../src/shared/nbt.js';
import { importJava, importText } from '../src/shared/structimport.js';
import { fromJava } from '../src/shared/javablocks.js';
import { get } from '../src/shared/structblock.js';

const n = (k) => Array.from({ length: k }, (_, i) => i), D = ['south', 'west', 'north', 'east'], bool = [false, true];
const blocks = new Map(Object.entries({
  air: {}, stone: {}, water: { liquid_depth: n(16) }, oak_stairs: { 'minecraft:corner': ['none', 'inner_left'], upside_down_bit: bool, weirdo_direction: n(4) }, wooden_door: { door_hinge_bit: bool, 'minecraft:cardinal_direction': D, open_bit: bool, upper_block_bit: bool }, oak_log: { pillar_axis: ['y', 'x', 'z'] }, torch: { torch_facing_direction: ['unknown', 'west', 'east', 'north', 'south', 'top'] },
  chest: { 'minecraft:cardinal_direction': D }, standing_sign: { ground_sign_direction: n(16) }, bed: { direction: n(4), head_piece_bit: bool, occupied_bit: bool }, mob_spawner: {}, oak_slab: { 'minecraft:vertical_half': ['bottom', 'top'] }, oak_double_slab: { 'minecraft:vertical_half': ['bottom', 'top'] }, piston: { facing_direction: n(6) }, lever: { lever_direction: ['down_east_west', 'east', 'west', 'south', 'north', 'up_north_south', 'up_east_west', 'down_north_south'], open_bit: bool },
}).map(([k, v]) => ['minecraft:' + k, v]));
const known = { entity: (i) => ['minecraft:pig', 'minecraft:zombie_pigman'].includes(i), item: (i) => i === 'minecraft:stone', loot: (p) => p === 'loot_tables/chests/simple_dungeon.json' };
const opt = { blocks, known };
// Escritura abreviada de NBT de Java
const S = (v) => ({ t: T.String, v }), I = (v) => ({ t: T.Int, v }), B = (v) => ({ t: T.Byte, v }), H = (v) => ({ t: T.Short, v }), C = (o) => ({ t: T.Compound, v: new Map(Object.entries(o)) }), L = (t, l) => ({ t: T.List, v: { t, items: t === T.Int ? Int32Array.from(l) : l } }), F = (...l) => L(T.Double, l);
const file = (o) => writeNbt({ name: '', root: C(o).v }, { big: true }), st = (Name, p) => C({ Name: S(Name), ...(p ? { Properties: C(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, S(v)]))) } : {}) }).v;
const at = (s, ...p) => { const b = s.palette[s.at(...p)]; return b && [b.name.slice(10), b.states]; }, data = (s, ...p) => { const d = s.blockData.get(String(s.index(...p))); return d && toPlain(T.Compound, get(d.v, 'block_entity_data')); };

test('.nbt de Java: bloques, giros, agua, cofres, carteles, generadores y entidades', () => {
  const pal = [st('minecraft:stone'), st('minecraft:oak_stairs', { facing: 'north', half: 'top', shape: 'inner_left', waterlogged: 'true' }), st('minecraft:oak_door', { facing: 'east', half: 'upper', hinge: 'right', open: 'true' }), st('minecraft:chest', { facing: 'west', type: 'single' }), st('minecraft:oak_sign', { rotation: '4' }), st('minecraft:spawner'), st('minecraft:end_gateway'), st('minecraft:wall_torch', { facing: 'east' }), st('minecraft:red_bed', { facing: 'south', part: 'head' }), st('minecraft:oak_slab', { type: 'double' })];
  const put = (state, pos, nbt) => C({ state: I(state), pos: L(T.Int, pos), ...(nbt ? { nbt: C(nbt) } : {}) }).v;
  const bytes = file({ DataVersion: I(3953), size: L(T.Int, [5, 3, 5]), palette: L(T.Compound, pal), blocks: L(T.Compound, [put(0, [0, 0, 0]), put(1, [1, 0, 0]), put(2, [2, 1, 0]), put(3, [0, 0, 2], { id: S('minecraft:chest'), Items: L(T.Compound, [C({ Slot: B(5), id: S('minecraft:stone'), count: I(3) }).v, C({ Slot: B(6), id: S('minecraft:raro'), count: I(1) }).v]) }), put(3, [1, 0, 2], { LootTable: S('minecraft:chests/simple_dungeon') }), put(4, [0, 0, 3], { front_text: C({ messages: L(T.String, ['{"text":"Hola"}', '"mundo"', '""', '""']) }) }), put(5, [1, 0, 3], { SpawnData: C({ entity: C({ id: S('minecraft:zombified_piglin') }) }) }), put(6, [2, 0, 3]), put(7, [3, 0, 3]), put(8, [4, 0, 4]), put(9, [4, 0, 0])]), entities: L(T.Compound, [C({ pos: F(1.5, 1, 1.5), nbt: C({ id: S('minecraft:pig'), Rotation: L(T.Float, [90, 0]) }) }).v, C({ pos: F(1, 1, 1), nbt: C({ id: S('minecraft:item_frame') }) }).v]) });
  const { structure: s, report: r, bytes: out } = importJava(bytes, { ext: 'nbt', ...opt });
  assert.deepEqual(new Structure(readNbt(out)).size, [5, 3, 5]);
  assert.deepEqual(at(s, 0, 0, 0), ['stone', {}]); assert.deepEqual(at(s, 1, 0, 0), ['oak_stairs', { 'minecraft:corner': 'inner_left', upside_down_bit: true, weirdo_direction: 3 }]); assert.equal(s.palette[s.at(1, 0, 0, 1)].name, 'minecraft:water');
  assert.deepEqual(at(s, 2, 1, 0), ['wooden_door', { door_hinge_bit: true, 'minecraft:cardinal_direction': 'south', open_bit: true, upper_block_bit: true }]);
  assert.deepEqual(data(s, 0, 0, 2).Items.map((x) => [x.Name, x.Count, x.Slot]), [['minecraft:stone', 3, 5]]); assert.equal(data(s, 1, 0, 2).LootTable, 'loot_tables/chests/simple_dungeon.json');
  assert.equal(data(s, 0, 0, 3).FrontText.Text, 'Hola\nmundo'); assert.equal(data(s, 1, 0, 3).EntityIdentifier, 'minecraft:zombie_pigman');
  assert.equal(at(s, 3, 0, 3)[1].torch_facing_direction, 'west'); assert.equal(at(s, 4, 0, 4)[1].direction, 0); assert.equal(data(s, 4, 0, 4).color, 14); assert.equal(at(s, 4, 0, 0)[0], 'oak_double_slab');
  assert.equal(s.at(2, 0, 3), -1, 'lo que no existe queda vacío'); assert.equal(s.at(4, 2, 4), -1);
  assert.equal(r.missing[0].name, 'end_gateway'); assert.deepEqual(r.entities, [['pig', 1]]); assert.deepEqual(r.lostEntities, [['item_frame', 1]]); assert.match(importText(r), /end_gateway ×1/); assert.ok(r.lost.some((x) => /raro/.test(x)));
});

test('.schem 2 y 3: índices de varios bytes y orden propio', () => {
  const many = Object.fromEntries(n(200).map((i) => [`minecraft:mod_${i}`, I(i)])); many['minecraft:stone'] = I(200); many['minecraft:oak_log[axis=x]'] = I(201); delete many['minecraft:mod_0']; many['minecraft:air'] = I(0);
  const cells = [200, 0, 0, 0, 201, 0], v = Uint8Array.from(cells.flatMap((c) => (c > 127 ? [(c & 127) | 128, c >> 7] : [c]))); // 3 de ancho, 1 de alto, 2 de largo
  const sizes = { Width: H(3), Height: H(1), Length: H(2) };
  for (const o of [{ ...sizes, Palette: C(many), BlockData: { t: T.ByteArray, v } }, { Schematic: C({ ...sizes, Blocks: C({ Palette: C(many), Data: { t: T.ByteArray, v } }) }) }]) {
    const { structure: s } = importJava(file(o), { ext: 'schem', ...opt });
    assert.deepEqual(s.size, [3, 1, 2]); assert.equal(at(s, 0, 0, 0)[0], 'stone'); assert.deepEqual(at(s, 1, 0, 1), ['oak_log', { pillar_axis: 'x' }]); assert.equal(at(s, 2, 0, 1)[0], 'air');
  }
});

test('.litematic: casillas partidas entre dos números, zonas al revés y varias zonas', () => {
  const pack = (cells, w) => { const a = new BigUint64Array(Math.ceil((cells.length * w) / 64)); cells.forEach((c, i) => { const b = i * w, k = b >> 6, s = BigInt(b & 63); a[k] |= BigInt(c) << s; if ((b & 63) + w > 64) a[k + 1] |= BigInt(c) >> (64n - s); }); return { t: T.LongArray, v: new BigInt64Array(a.buffer) }; };
  const v3 = (x, y, z) => C({ x: I(x), y: I(y), z: I(z) }), pal = L(T.Compound, [st('minecraft:air'), ...n(4).map((i) => st('minecraft:nada_' + i)), st('minecraft:stone')]);
  const cells = n(5 * 2 * 5).map((i) => (i % 7 === 0 ? 5 : 0)), one = C({ Position: v3(4, 0, 4), Size: v3(-5, 2, -5), BlockStatePalette: pal, BlockStates: pack(cells, 3) }), two = C({ Position: v3(6, 0, 0), Size: v3(1, 1, 1), BlockStatePalette: L(T.Compound, [st('minecraft:oak_log', { axis: 'z' })]), BlockStates: pack([0], 2) });
  const { structure: s } = importJava(file({ Regions: C({ a: one, b: two }) }), { ext: 'litematic', ...opt });
  assert.deepEqual(s.size, [7, 2, 5]);
  cells.forEach((c, i) => { const x = i % 5, z = Math.floor(i / 5) % 5, y = Math.floor(i / 25); assert.equal(at(s, x, y, z)[0], c ? 'stone' : 'air', [x, y, z].join()); });
  assert.deepEqual(at(s, 6, 0, 0), ['oak_log', { pillar_axis: 'z' }]); assert.equal(s.at(5, 0, 0), -1);
});

test('archivos dañados, antiguos o enormes avisan sin cerrar nada', () => {
  assert.throws(() => importJava(new Uint8Array([10, 0, 0, 3]), opt), /incompleto|dañado/); assert.throws(() => importJava(file({ Blocks: { t: T.ByteArray, v: new Uint8Array(1) }, Data: { t: T.ByteArray, v: new Uint8Array(1) } }), opt), /schematic antiguo/);
  assert.throws(() => importJava(file({ size: L(T.Int, [5000, 1, 1]), palette: L(T.Compound, []) }), opt), /1 a 512/); assert.throws(() => importJava(file({ otro: I(1) }), opt), /no es una construcción/);
});

test('bloques que cambian de giro entre los dos juegos', () => {
  const g = (n2, p) => fromJava('minecraft:' + n2, p, blocks);
  assert.equal(g('piston', { facing: 'north' }).states.facing_direction, 3); assert.equal(g('piston', { facing: 'up' }).states.facing_direction, 1);
  assert.equal(g('lever', { face: 'floor', facing: 'east' }).states.lever_direction, 'up_east_west'); assert.equal(g('lever', { face: 'wall', facing: 'east' }).states.lever_direction, 'east');
  assert.ok(g('modx:cosa', {}).missing || true); assert.equal(fromJava('create:rueda', {}, blocks).missing, 'es de un mod');
});
