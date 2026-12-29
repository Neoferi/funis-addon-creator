import test from 'node:test';
import assert from 'node:assert/strict';
import { Structure, readNbt } from '../src/shared/nbt.js';
import { editStructure } from '../src/shared/structops.js';
import { transact, applyChange } from '../src/shared/structedit.js';
import { shapeTest, SHAPES } from '../src/shared/structshape.js';

const make = (size, ops) => editStructure(null, ops, { size }), open = (r) => new Structure(readNbt(r.bytes));
const name = (s, ...p) => (s.at(...p) < 0 ? 'void' : s.palette[s.at(...p)].name.slice(10));
const rich = () => open(make([9, 8, 9], [{ op: 'fill', from: [0, 0, 0], to: [8, 3, 8], block: 'stone' }, { op: 'set', at: [2, 4, 2], block: 'chest' }, { op: 'set_block_data', at: [2, 4, 2], items: ['stone'] }, { op: 'set', at: [5, 4, 5], block: 'oak_sign' }, { op: 'set_block_data', at: [5, 4, 5], text: 'hola' }, { op: 'add_entity', id: 'pig', at: [3, 4, 3] }]));

test('cada operación se deshace hasta el último byte y se rehace igual', () => {
  const s = rich(), first = s.toBytes(), z = { from: [3, 1, 3], to: [8, 6, 8] };
  const list = [
    [{ op: 'shape', kind: 'ellipsoid', ...z, block: 'glass', hollow: true }], [{ op: 'shell', from: [0, 0, 0], to: [8, 3, 8] }], [{ op: 'smooth', times: 2 }], [{ op: 'water', from: [0, 4, 0], to: [8, 4, 8] }],
    [{ op: 'brush', points: [[4, 3, 4], [5, 3, 4]], radius: 2, block: ['dirt', 'sand'], seed: 4 }], [{ op: 'copy', from: [0, 0, 0], to: [4, 5, 4], name: 'a' }, { op: 'paste', name: 'a', at: [4, 2, 4], degrees: 90 }],
    [{ op: 'set_block_data', at: [2, 4, 2], items: ['dirt', 'dirt'] }], [{ op: 'move_entity', index: 0, to: [6, 4, 6] }], [{ op: 'remove_entity', index: 0 }], [{ op: 'rotate', degrees: 90 }], [{ op: 'resize', size: [12, 8, 9] }], [{ op: 'crop', from: [0, 0, 0], to: [5, 5, 5] }], [{ op: 'move', from: [2, 4, 2], to: [2, 4, 2], offset: [0, 1, 0] }],
  ];
  const changes = [], states = [first];
  for (const ops of list) { const r = transact(s, ops); assert.ok(r.change, ops[0].op); changes.push(r.change); states.push(s.toBytes()); }
  for (let i = changes.length - 1; i >= 0; i--) { applyChange(s, changes[i], -1); assert.deepEqual(s.toBytes(), states[i], 'deshacer ' + list[i][0].op); }
  for (let i = 0; i < changes.length; i++) { applyChange(s, changes[i], 1); assert.deepEqual(s.toBytes(), states[i + 1], 'rehacer ' + list[i][0].op); }
});

test('una operación que falla no deja nada a medias', () => {
  const s = rich(), a = s.toBytes();
  assert.throws(() => transact(s, [{ op: 'resize', size: [20, 8, 9] }, { op: 'remove_entity', index: 0 }, { op: 'set_block_data', at: [2, 4, 2], items: ['dirt'] }, { op: 'nada' }]), /Operación 4/);
  assert.deepEqual(s.toBytes(), a);
  assert.equal(transact(s, [{ op: 'fill', from: [0, 0, 0], to: [1, 1, 1], block: 'stone' }]).change, null); assert.deepEqual(s.toBytes(), a);
});

test('las formas llenan su caja, son simétricas y no se salen', () => {
  for (const kind of SHAPES) for (const [lo, hi] of [[[0, 0, 0], [6, 6, 6]], [[0, 0, 0], [7, 5, 9]], [[2, 1, 2], [2, 1, 2]]]) {
    const t = shapeTest(kind, lo, hi), touch = [new Set(), new Set(), new Set()]; let n = 0;
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const v = t([x, y, z]); if (kind !== 'wedge') assert.equal(v, t([lo[0] + hi[0] - x, y, z]), kind); assert.equal(v, t([x, y, lo[2] + hi[2] - z]), kind); if (v) { n++; [x, y, z].forEach((q, i) => touch[i].add(q)); } }
    assert.ok(n, kind); assert.equal(touch[0].size, hi[0] - lo[0] + 1, `${kind} ancho`); assert.equal(touch[1].size, hi[1] - lo[1] + 1, `${kind} alto`);
    let holes = 0; for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) if (t([x, y, z], 1) && !t([x, y, z])) holes++;
    assert.equal(holes, 0, kind + ' encoge hacia dentro');
  }
});

test('vaciar, agua, suavizar y pincel hacen lo que dicen', () => {
  const s = open(make([7, 7, 7], [{ op: 'fill', from: [0, 0, 0], to: [6, 6, 6], block: 'stone' }]));
  transact(s, [{ op: 'shell', thickness: 2 }]); assert.equal(name(s, 1, 3, 3), 'stone'); assert.equal(name(s, 2, 3, 3), 'air'); assert.equal(name(s, 3, 3, 3), 'air');
  transact(s, [{ op: 'water', from: [2, 2, 2], to: [4, 3, 4] }]); assert.equal(name(s, 3, 2, 3), 'water'); assert.equal(name(s, 3, 4, 3), 'air');
  transact(s, [{ op: 'set', at: [3, 4, 3], block: 'oak_stairs' }, { op: 'water', from: [3, 4, 3], to: [3, 4, 3] }]); assert.equal(name(s, 3, 4, 3), 'oak_stairs'); assert.equal(s.palette[s.at(3, 4, 3, 1)].name, 'minecraft:water');
  transact(s, [{ op: 'water', mode: 'drain' }]); assert.equal(name(s, 3, 2, 3), 'air'); assert.equal(s.at(3, 4, 3, 1), -1); assert.equal(name(s, 3, 4, 3), 'oak_stairs');
  const g = open(make([9, 7, 9], [{ op: 'fill', from: [0, 0, 0], to: [8, 2, 8], block: 'dirt' }, { op: 'set', at: [4, 3, 4], block: 'stone' }, { op: 'set', at: [2, 2, 2], block: 'air' }]));
  transact(g, [{ op: 'smooth' }]); assert.equal(name(g, 4, 3, 4), 'air', 'quita el pico'); assert.equal(name(g, 2, 2, 2), 'dirt', 'tapa el hoyo'); assert.equal(name(g, 6, 2, 6), 'dirt');
  transact(g, [{ op: 'brush', at: [4, 2, 4], radius: 1, block: 'sand', surface: true }]); assert.equal(name(g, 4, 2, 4), 'sand'); assert.equal(name(g, 4, 1, 4), 'dirt', 'solo la superficie'); assert.equal(name(g, 4, 3, 4), 'air', 'no llena el aire');
  transact(g, [{ op: 'brush', at: [4, 3, 4], radius: 0, mode: 'place', block: 'glass' }]); assert.equal(name(g, 4, 3, 4), 'glass');
});

test('SNBT conserva todos los tipos y avisa de la línea con el fallo', async () => {
  const { toSnbt, fromSnbt } = await import('../src/shared/snbt.js'), { T, writeNbt } = await import('../src/shared/nbt.js');
  const v = new Map(Object.entries({ b: { t: T.Byte, v: -5 }, s: { t: T.Short, v: 300 }, i: { t: T.Int, v: -7 }, l: { t: T.Long, v: -4294967295n }, f: { t: T.Float, v: Math.fround(0.1) }, d: { t: T.Double, v: 3 }, 'con espacio': { t: T.String, v: 'línea\n"dos"' }, ba: { t: T.ByteArray, v: Uint8Array.from([1, 255]) }, ia: { t: T.IntArray, v: Int32Array.from([1, -2]) }, la: { t: T.LongArray, v: BigInt64Array.from([5n]) }, li: { t: T.List, v: { t: T.Int, items: Int32Array.from([1, 2]) } }, lv: { t: T.List, v: { t: T.Compound, items: [] } }, lc: { t: T.List, v: { t: T.Compound, items: [new Map([['a', { t: T.Float, v: 1 }]])] } }, malo: { t: T.String, v: Uint8Array.from([255, 254]) }, num: { t: T.String, v: '12' } }));
  const old = { t: T.Compound, v }, back = fromSnbt(toSnbt(T.Compound, v), old);
  assert.deepEqual(writeNbt({ name: '', root: back.v }), writeNbt({ name: '', root: v }));
  assert.throws(() => fromSnbt('{\n a: 1b,\n b: 999b }'), /Línea 3.*-128 a 127/); assert.throws(() => fromSnbt('{a:1'), /se acaba/); assert.throws(() => fromSnbt('[1b, 2s]'), /mismo tipo/); assert.throws(() => fromSnbt('{a:1} x'), /sobra/);
  assert.equal(fromSnbt("{a:'hola',}").v.get('a').v, 'hola');
});

test('copiar varias cajas a la vez y pegarlas giradas', () => {
  const s = open(make([10, 3, 10], [{ op: 'fill', from: [0, 0, 0], to: [9, 0, 9], block: 'stone' }, { op: 'set', at: [0, 1, 0], block: 'glass' }, { op: 'set', at: [2, 1, 0], block: 'dirt' }, { op: 'set', at: [1, 1, 0], block: 'sand' }]));
  transact(s, [{ op: 'copy', name: 'z', boxes: [{ from: [0, 1, 0], to: [0, 1, 0] }, { from: [2, 1, 0], to: [2, 1, 0] }] }, { op: 'paste', name: 'z', at: [5, 1, 5], degrees: 90 }]);
  assert.equal(name(s, 5, 1, 5), 'glass'); assert.equal(name(s, 5, 1, 7), 'dirt'); assert.equal(name(s, 5, 1, 6), 'air', 'lo que no estaba en ninguna caja no se copia');
});

test('un edificio jigsaw se arma, casa sus piezas y no se pisa', async () => {
  const { assemble, pieceClip } = await import('../src/shared/jigsaw.js');
  const jig = (at, facing, nm, target, pool, final = 'minecraft:air') => [{ op: 'set', at, block: { name: 'jigsaw', states: { facing_direction: facing, rotation: 0 } } }, { op: 'set_block_data', at, data: { name: nm, target, target_pool: pool, final_state: final, joint: 'rollable' } }];
  const room = open(make([5, 4, 5], [{ op: 'fill', from: [0, 0, 0], to: [4, 0, 4], block: 'stone' }, ...jig([4, 1, 2], 5, 'x:sale', 'x:entra', 'x:pasillos'), ...jig([0, 1, 2], 4, 'x:sale', 'x:entra', 'x:pasillos', 'minecraft:glass')]));
  const hall = open(make([6, 4, 3], [{ op: 'fill', from: [0, 0, 0], to: [5, 0, 2], block: 'dirt' }, ...jig([0, 1, 1], 4, 'x:entra', 'x:sale', 'minecraft:empty'), ...jig([5, 1, 1], 5, 'x:entra', 'x:sale', 'x:salas')]));
  const end = open(make([1, 4, 3], [{ op: 'fill', from: [0, 0, 0], to: [0, 3, 2], block: 'sand' }, ...jig([0, 1, 1], 4, 'x:entra', 'x:sale', 'minecraft:empty'), ...jig([0, 2, 1], 4, 'x:sale', 'x:entra', 'minecraft:empty')]));
  const files = { sala: room, pasillo: hall, tapa: end }, el = (l) => ({ element: { element_type: 'minecraft:single_pool_element', location: l, projection: 'rigid' }, weight: 1 });
  const pools = new Map([['x:inicio', { elements: [el('sala')] }], ['x:salas', { elements: [el('sala')], fallback: 'x:tapas' }], ['x:pasillos', { elements: [el('pasillo')], fallback: 'x:tapas' }], ['x:tapas', { elements: [el('tapa')] }]]);
  const run = (seed, depth = 4) => assemble({ start: 'x:inicio', depth, distance: 60, seed, pools, piece: (k) => files[k] ?? null });
  let most = 0;
  for (let seed = 1; seed < 12; seed++) {
    const r = run(seed), boxes = r.placed.map((p) => { const c = pieceClip(files[p.key], p.turn); return [p.at, p.at.map((v, i) => v + c.size[i] - 1)]; });
    assert.ok(r.placed.length > 2); most = Math.max(most, r.placed.length); assert.equal(r.problems.length, 0);
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => assert.ok(a[0].some((v, k) => v > b[1][k] || a[1][k] < b[0][k]), 'dos piezas se pisan')));
    assert.ok(Math.max(...r.placed.map((p) => p.depth)) <= 5);
  }
  assert.ok(most > 7, 'crece'); const plain = run(1); assert.ok(Array.isArray(plain.loose)); const half = assemble({ start: 'x:pasillos', depth: 1, seed: 2, pools: new Map([['x:pasillos', { elements: [el('pasillo')] }], ['x:salas', { elements: [el('sala')] }]]), piece: (k) => files[k] ?? null }); assert.ok(half.loose.length >= 1, 'dice qué conectores se quedan sin pieza y sin pool');
  assert.deepEqual(run(3), run(3), 'misma semilla, mismo edificio');
  assert.equal(pieceClip(room, 0).blocks[pieceClip(room, 0).layers[0][(0 * 4 + 1) * 5 + 2]].name, 'minecraft:glass', 'el jigsaw se cambia por su bloque final');
  const bad = assemble({ start: 'x:inicio', seed: 1, pools: new Map([['x:inicio', { elements: [el('sala')] }]]), piece: (k) => files[k] ?? null }); assert.match(bad.problems.join(), /No existe el pool «x:pasillos»/); assert.equal(bad.open.length, 2);
  assert.match(assemble({ start: 'x:nada', pools, piece: () => null }).problems.join(), /x:nada/);
});
test('las estructuras de Minecraft 26.50 y 26.60 se abren, se editan y conservan su formato', async () => {
  const { writeNbt: W, readNbt: R, Structure: S, T } = await import('../src/shared/nbt.js'); const { deflateSync, inflateSync } = await import('node:zlib');
  const base = R(make([4, 3, 2], [{ op: 'fill', from: [0, 0, 0], to: [3, 0, 1], block: 'stone' }]).bytes), n = 24;
  const second = (full) => { const a = new Int32Array(n).fill(-1); if (full) a[5] = 0; return a; };
  // Se arma a mano, sin usar el escritor que se prueba
  const file = ({ wet = false, two = wet, zip = false, version = 2 } = {}) => {
    const st = new Map(base.root.get('structure').v), first = st.get('block_indices').v.items[0].items; st.set('block_indices', { t: T.List, v: { t: T.IntArray, items: [first, ...(two ? [second(wet)] : [])] } });
    const root = new Map(base.root); root.set('format_version', { t: T.Int, v: version === 2 ? 1 : version }); root.set('structure', zip ? { t: T.ByteArray, v: new Uint8Array(deflateSync(W({ name: '', root: st }))) } : { t: T.Compound, v: st }); if (zip) root.set('compression', { t: T.Int, v: 1 });
    const out = W({ name: '', root }); if (version === 2) { const at = Buffer.from(out).indexOf('format_version') + 14; out[at] = 2; } return out;
  };
  for (const o of [{}, { two: true }, { wet: true }, { zip: true }, { zip: true, wet: true }]) {
    const s = new S(R(file(o))); assert.deepEqual(s.size, [4, 3, 2]); assert.equal(s.layers.length, 2); assert.equal(name(s, 1, 0, 1), 'stone'); assert.equal(s.layers[1][5], o.wet ? 0 : -1);
    const { bytes } = editStructure(file(o), [{ op: 'set', at: [2, 2, 1], block: 'dirt' }]), again = new S(R(bytes)); assert.equal(name(again, 2, 2, 1), 'dirt'); assert.equal(name(again, 1, 0, 1), 'stone'); assert.equal(again.layers[1][5], o.wet ? 0 : -1);
    // Lo escrito sigue siendo versión 2, con su compresión y sin segunda capa vacía
    const flat = Buffer.from(bytes); assert.equal(flat[flat.indexOf('format_version') + 14], 2); assert.equal(flat.includes('block_palette'), !o.zip);
    const body = o.zip ? inflateSync(flat.subarray(flat.indexOf(Buffer.from([0x78, 0x9c])))) : flat, at = body.indexOf('block_indices') + 13; assert.equal(body[at], T.IntArray); assert.equal(body.readInt32LE(at + 1), o.wet ? 2 : 1);
    assert.deepEqual(W(R(bytes)), bytes, 'leer y escribir no cambia nada');
  }
  assert.throws(() => new S(R(file({ version: 3 }))), /más nueva/); const broken = file({ zip: true }); broken.fill(9, broken.length - 60, broken.length - 40); assert.throws(() => new S(R(broken)));
});
