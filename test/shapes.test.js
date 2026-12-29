// Formas que siguen una curva, piezas sobre una esfera, iconos y las correcciones pequeñas de la 1.8.0.
import test from 'node:test'; import assert from 'node:assert/strict';
import * as G from '../src/shared/geo.js'; import { makeIcon, styleOf } from '../src/shared/iconmaker.js'; import { editStructure } from '../src/shared/structops.js'; import { Structure } from '../src/shared/nbt.js'; import { mobSpace } from '../src/shared/structview.js'; import { passable } from '../src/shared/structblock.js';
const make = (...ops) => { const g = G.pickGeo(G.newGeo('geometry.x', 64, 64)); return [g, G.applyOps(g, ops)]; }, far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
/** ¿Está el punto dentro de algún cubo? Se comprueba en los ejes de cada cubo. */
const inside = (list, p) => list.some((c) => { const m = c.rotation ? G.rotM(c.rotation) : [1, 0, 0, 0, 1, 0, 0, 0, 1], q = c.pivot ?? G.center(c), d = p.map((v, i) => v - q[i]), l = [0, 1, 2].map((k) => m[k] * d[0] + m[3 + k] * d[1] + m[6 + k] * d[2] + q[k]); return l.every((v, k) => v >= c.origin[k] - 1e-3 && v <= c.origin[k] + c.size[k] + 1e-3); });
const L = [[0, 0, 0], [0, 10, 0], [8, 14, 0]];
test('curve redonda: ocho lados, cuatro cajas por tramo', () => {
  const sq = G.shape({ type: 'curve', points: [[0, 0, 0], [0, 10, 0]], width: 4 }), oct = G.shape({ type: 'curve', points: [[0, 0, 0], [0, 10, 0]], width: 4, round: true }); assert.deepEqual([sq.length, oct.length], [1, 4]);
  for (let i = 0; i < 360; i += 5) { const a = (i * Math.PI) / 180, at = (r) => [Math.cos(a) * r, 5, Math.sin(a) * r]; assert.ok(inside(oct, at(1.98)), 'lleno a ' + i); assert.ok(!inside(oct, at(2.2)), 'hueco fuera a ' + i); }
});
test('los tramos que se pisan no comparten caras', async () => {
  const { inspect } = await import('../src/shared/geotools.js'); for (const o of [{ type: 'curve', points: [[0, 4, 0], [0.4, 16, 0], [-0.3, 28, 0], [0, 42, 0]], widths: [1.6, 2, 2.2, 2.6], steps: 3, overlap: 0.4 }, { type: 'curve', points: [[0, 0, 0], [0, 10, 0], [4, 20, 0]], width: 2 }, { type: 'ring', radius: 6, thickness: 1.4, sides: 12, axis: 'z' }]) { const [g] = make({ op: 'shape', bone: 'a', round: true, ...o }, { op: 'auto_uv' }); assert.deepEqual(inspect(g, {}).filter((x) => /mismo sitio/.test(x.text)), [], o.type); }
});
test('grosor por punto: el del punto que se pidió, y uno por punto', () => {
  const l = G.shape({ type: 'curve', points: [[0, 0, 0], [0, 10, 0], [0, 20, 0]], widths: [2, 8, 2], smooth: false }); assert.deepEqual(l.map((c) => c.size[0]), [5, 5]); const s = G.shape({ type: 'curve', points: [[0, 0, 0], [0, 10, 0], [0, 20, 0]], widths: [2, 8, 2], steps: 6 }); assert.ok(Math.max(...s.map((c) => c.size[0])) > 7);
  assert.throws(() => G.shape({ type: 'curve', points: L, widths: [1, 2] }), /3 puntos y 2 grosores/); assert.throws(() => G.shape({ type: 'sphere', round: true }), /son para curve/);
});
test('overlap alarga los tramos por dentro, no las puntas', () => {
  const a = G.shape({ type: 'curve', points: [[0, 0, 0], [0, 10, 0], [0, 20, 0]], width: 2, smooth: false }), b = G.shape({ type: 'curve', points: [[0, 0, 0], [0, 10, 0], [0, 20, 0]], width: 2, smooth: false, overlap: 1 }); assert.equal(a[0].size[2], 10); assert.equal(b[0].size[2], 10.5); const ys = b.flatMap(G.cubeCorners).map((v) => v[1]); assert.ok(Math.abs(Math.min(...ys)) < 0.01 && Math.abs(Math.max(...ys) - 20) < 0.01);
});
test('anillo redondo en los tres ejes: cerrado y del radio pedido', () => {
  for (const [axis, k] of [['x', 0], ['y', 1], ['z', 2]]) { const l = G.shape({ type: 'ring', axis, radius: 10, thickness: 2, sides: 12, round: true, center: [1, 2, 3] }); assert.equal(l.length, 48); for (let i = 0; i < 48; i++) { const a = (i / 48) * 2 * Math.PI, p = [1, 2, 3]; p[(k + 1) % 3] += Math.cos(a) * 8.9; p[(k + 2) % 3] += Math.sin(a) * 8.9; assert.ok(inside(l, p), axis + ' ' + i); } }
});
test('groups reparte tramos alternos en huesos hijos', () => {
  const [g] = make({ op: 'shape', bone: 'cable', type: 'curve', points: L, steps: 4, round: true, groups: ['claro', 'oscuro'], every: 2 }), n = (x) => G.boneOf(g, 'cable_' + x).cubes.length; assert.deepEqual([n('claro'), n('oscuro')], [16, 16]); assert.equal(G.boneOf(g, 'cable_claro').parent, 'cable');
  assert.throws(() => make({ op: 'shape', bone: 'a', type: 'box', groups: ['a', 'b'] }), /groups/);
});
test('92 hexágonos sobre una esfera: repartidos, hacia fuera y mirando a su vecino', () => {
  const [g] = make({ op: 'shape', bone: 'escudo', type: 'cylinder', sides: 6, radius: 3, length: 1 }, { op: 'on_sphere', bone: 'escudo', radius: 16, count: 92 }), l = G.boneOf(g, 'escudo').cubes; assert.equal(l.length, 92 * 3);
  const p = G.spherePoints(92); assert.equal(p.length, 92); const near = p.map((a) => Math.min(...p.filter((b) => b !== a).map((b) => far(a, b)))); assert.ok(Math.min(...near) > 0.34 && Math.max(...near) < 0.42, `${Math.min(...near)} ${Math.max(...near)}`);
  l.forEach((c, i) => { const m = G.rotM(c.rotation ?? [0, 0, 0]), at = G.center(c); assert.ok(Math.abs(Math.hypot(...at) - 16) < 0.05); if (i % 3 === 0) assert.ok([m[1], m[4], m[7]].every((v, k) => Math.abs(v - at[k] / 16) < 0.01), 'su +Y mira hacia fuera'); });
  for (const n of [12, 42, 162]) assert.equal(new Set(G.spherePoints(n).map(String)).size, n); assert.equal(G.spherePoints(50).length, 50); assert.throws(() => make({ op: 'add_bone', name: 'a' }, { op: 'on_sphere', bone: 'a', radius: 3, count: 12 }), /Modela antes/);
});
test('icono: en diagonal, pocos tonos y borde oscuro', () => {
  const w = 200, img = { width: w, height: w, data: new Uint8ClampedArray(w * w * 4) }; for (let y = 10; y < 190; y++) for (let x = 90; x < 110; x++) img.data.set(y < 60 ? [220, 60, 60, 255] : [150, 110 + (y % 30), 60, 255], (y * w + x) * 4);
  const o = makeIcon(img, { size: 16, colors: 6 }), at = (x, y) => [...o.data.subarray((y * 16 + x) * 4, (y * 16 + x) * 4 + 4)], on = (x, y) => at(x, y)[3] > 0; assert.ok(on(2, 13) && on(13, 2) && !on(2, 2) && !on(13, 13), 'de abajo a la izquierda a arriba a la derecha'); assert.ok(at(12, 3)[0] > 150 && at(12, 3)[1] < 90, 'la punta roja queda arriba');
  const inner = new Set(); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (on(x, y)) inner.add(at(x, y).join()); assert.ok(inner.size <= 10, inner.size + ' tonos con el borde'); const s = styleOf([o]); assert.ok(s.outline && s.dark < 0.6); assert.equal(styleOf([]).from, 0);
});
test('floor_y es la altura en carve y expand_room; floor sigue valiendo si es un número', () => {
  const s = Structure.create([12, 10, 12]); s.layers[0].fill(s.paletteIndex('minecraft:stone', {})); const b = s.toBytes(), run = (o) => Buffer.from(editStructure(b, [{ op: 'carve', from: [1, 1, 1], to: [10, 8, 10], ...o }]).bytes).toString('base64');
  assert.equal(run({ floor_y: 3 }), run({ floor: 3 })); assert.notEqual(run({ floor_y: 3 }), run({})); assert.throws(() => run({ floor: 'dirt' }), /floor_y es un número/); assert.throws(() => run({ floor: 2, floor_y: 3 }), /son lo mismo/);
});
test('bloques macizos con nombre de planta no son huecos', () => { for (const n of ['dirt_with_roots', 'muddy_mangrove_roots', 'mangrove_roots', 'chorus_flower', 'end_portal_frame']) assert.equal(passable({ name: 'minecraft:' + n, states: {} }), false, n); for (const n of ['crimson_roots', 'hanging_roots', 'poppy']) assert.equal(passable({ name: 'minecraft:' + n, states: {} }), true, n); });
test('«no hay paso» no es lo mismo que «depende del terreno»', () => {
  // Pasillo: la salida pedida queda al otro lado de unas casillas de structure_void
  const room = (gap) => { const s = Structure.create([9, 4, 3]), st = s.paletteIndex('minecraft:stone', {}), air = s.paletteIndex('minecraft:air', {}), g = gap && s.paletteIndex(gap, {}); s.layers[0].fill(st); for (let x = 1; x < 9; x++) for (const y of [1, 2]) s.layers[0][s.index(x, y, 1)] = x === 4 && g !== null ? g : air; return s; }, go = (s) => mobSpace(s, { width: 0.6, height: 1.8, exit: [8, 1, 1], from: [1, 1, 1] }).point;
  assert.equal(go(room(null)).exit, true); const wall = go(room('minecraft:stone')); assert.deepEqual([wall.exit, !!wall.maybe], [false, false]); const s = room(null); for (const x of [4, 5]) for (const y of [0, 1, 2]) s.layers[0][s.index(x, y, 1)] = -1; const v = go(s); assert.deepEqual([v.exit, v.maybe], [false, true]);
  // Puente a cinco de altura cuyo suelo de en medio lo pone el mundo
  const f = Structure.create([9, 9, 3]), st = f.paletteIndex('minecraft:stone', {}), air = f.paletteIndex('minecraft:air', {}), sv = f.paletteIndex('minecraft:structure_void', {}); f.layers[0].fill(st); for (let x = 1; x < 9; x++) for (const y of [6, 7]) f.layers[0][f.index(x, y, 1)] = air; for (const x of [4, 5]) for (let y = 0; y <= 5; y++) f.layers[0][f.index(x, y, 1)] = sv;
  const w = mobSpace(f, { width: 0.6, height: 1.8, exit: [8, 6, 1], from: [1, 6, 1] }).point; assert.deepEqual([w.exit, w.maybe], [false, true]);
});
