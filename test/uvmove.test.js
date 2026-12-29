/** UV de muchas piezas a la vez: distancias, giros, avisos y dibujo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/shared/geo.js';
import * as U from '../src/shared/uvmove.js';
import { carry, trampled } from '../src/shared/texedit.js';
import { regions } from '../src/shared/paint.js';

const face = (uv, uv_size, r) => ({ uv, uv_size, ...(r ? { uv_rotation: r } : {}) });
const make = (w = 32, h = 32) => ({ description: { identifier: 'geometry.u', texture_width: w, texture_height: h }, bones: [
  { name: 'a', pivot: [0, 0, 0], cubes: [{ origin: [0, 0, 0], size: [4, 3, 2], uv: { north: face([2, 2], [4, 3]), up: face([8, 6], [-4, -2]), east: face([10, 1], [2, 3]) } }] },
  { name: 'b', pivot: [0, 0, 0], cubes: [{ origin: [4, 0, 0], size: [2, 2, 2], uv: [2, 10] }, { origin: [8, 0, 0], size: [5, 2, 2], uv: { south: face([20, 4], [5, 2], 90) } }] }] });
const noise = (w = 32, h = 32) => { const data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) data.set([(i * 37) & 255, (i * 91) & 255, (i * 13 + (i >> 5)) & 255, 255], i * 4); return { width: w, height: h, data }; };
/** Lo que se ve en cada cara: el color de cada uno de sus puntos. */
const look = (g, img) => regions(g, img).map((z) => { const out = [z.bone.name, z.index, z.face]; for (let y = 0; y < z.h; y++) for (let x = 0; x < z.w; x++) { const [u, v] = z.at(x, y), i = (v * img.width + u) * 4; out.push(u < 0 || v < 0 || u >= img.width || v >= img.height ? 'fuera' : [...img.data.slice(i, i + 4)].join()); } return out.join('|'); });
const all = (g) => U.resolve(g, U.uvItems(g));

test('todas las caras giradas se leen como las dibuja la vista 3D', () => {
  const g = make(); for (const rot of [0, 90, 180, 270]) { g.bones[0].cubes = [{ origin: [0, 0, 0], size: [4, 6, 2], uv: { north: face([8, 4], [4, 6], rot) } }]; g.bones.length = 1; const [z] = regions(g, noise()); let uv = [[8, 4], [11, 4], [8, 9], [11, 9]]; for (let k = 0; k < rot / 90; k++) uv = [uv[2], uv[0], uv[3], uv[1]]; assert.deepEqual([z.at(0, 0), z.at(z.w - 1, 0), z.at(0, z.h - 1), z.at(z.w - 1, z.h - 1)], uv, String(rot)); }
});
for (const [name, t, only] of [['mover', { by: [3, 5] }], ['reflejar en X', { flip: 'x' }, true], ['reflejar en Y', { flip: 'y' }, true], ['girar 90°', { turn: 90 }, true]]) test(`${name}: el dibujo del modelo no cambia y se conserva la distancia`, () => {
  const g0 = make(); if (t.turn) g0.bones[1].cubes[0].uv = [10, 27]; const g = structuredClone(g0), img = noise(), l = all(g).filter((x) => !only || x.face), f0 = U.frameOf(l), n = l.map(U.rectOf); U.change(l, t); const out = carry(g0, img, g);
  assert.deepEqual(look(g, out), look(g0, img)); const f = U.frameOf(l), r = l.map(U.rectOf), size = (q) => [q[2] - q[0], q[3] - q[1]];
  if (t.by) { assert.deepEqual(f, f0.map((v, i) => v + t.by[i % 2])); r.forEach((q, i) => assert.deepEqual(q.map((v, j) => v - f[j % 2]), n[i].map((v, j) => v - f0[j % 2]))); } else { assert.deepEqual(size(f), t.turn ? size(f0).reverse() : size(f0)); assert.deepEqual(f.slice(0, 2), f0.slice(0, 2)); }
});
test('cuatro giros y dos reflejos dejan todo como estaba', () => { const g = make(), a = JSON.stringify(g), l = () => all(g).filter((x) => x.face); for (let i = 0; i < 4; i++) U.change(l(), { turn: 90 }); assert.equal(JSON.stringify(g), a); for (const flip of ['x', 'x', 'y', 'y']) U.change(l(), { flip }); assert.equal(JSON.stringify(g), a); });
test('escalar desde cualquier esquina y ajustar a píxeles; la caja no se escala', () => {
  const g = make(), l = all(g), f = U.frameOf(l.filter((x) => x.face)), w = f[2] - f[0], h = f[3] - f[1]; U.change(l, { frame: [f[2] - w * 2, f[3] - h * 2, f[2], f[3]], snap: 1 });
  const n = U.frameOf(all(g).filter((x) => x.face)); assert.deepEqual(n, [f[2] - w * 2, f[3] - h * 2, f[2], f[3]]); assert.deepEqual(g.bones[0].cubes[0].uv.north.uv_size, [8, 6]); assert.deepEqual(g.bones[0].cubes[0].uv.up.uv_size, [-8, -4]); assert.deepEqual(g.bones[1].cubes[0].uv, [2, 10]);
  g.bones[0].cubes[0].uv.north = face([1.3, 1.6], [3.9, 0.2]); g.bones[1].cubes[0].uv = [2.4, 9.8]; U.change(all(g), { whole: true, snap: 1 }); assert.deepEqual(g.bones[0].cubes[0].uv.north, face([1, 2], [4, 1])); assert.deepEqual(g.bones[1].cubes[0].uv, [2, 10]);
});
test('un dibujo compartido se lleva una vez y se avisa antes de pisar otro', () => {
  const g0 = make(); g0.bones[0].cubes.push({ origin: [0, 9, 0], size: [4, 3, 2], uv: { north: face([2, 2], [4, 3]) } }); const g = structuredClone(g0), img = noise(), l = U.resolve(g, U.uvItems(g, { bone: 'a', faces: ['north'] })); assert.equal(l.length, 2);
  U.change(l, { by: [0, 20] }); let out = carry(g0, img, g); assert.deepEqual(look(g, out), look(g0, img)); assert.deepEqual(trampled(g0, img, out, g), []); assert.equal(out.data[(2 * 32 + 3) * 4 + 3], 0, 'lo viejo se borra');
  U.change(l, { by: [18, -18] }); out = carry(g0, img, g); assert.deepEqual(trampled(g0, img, out, g), [{ bone: 'b', index: 1 }]);
});
test('avisos: fuera de la textura y encima de otra pieza', () => {
  const g = make(); let q = U.uvIssues(g, 32, 32); assert.equal(q.outside.size + q.over.size, 0); g.bones[0].cubes[0].uv.north.uv = [30, 2]; g.bones[1].cubes[0].uv = [8, 0]; q = U.uvIssues(g, 32, 32);
  assert.deepEqual([...q.outside], ['a|0|north']); assert.equal(q.over.get('a|0|east'), 'b|0'); assert.ok([...q.over.values()].includes('a|0'));
});
test('3000 caras: mover y revisar cabe en un fotograma largo', () => {
  const g = make(512, 512); g.bones = Array.from({ length: 50 }, (_, b) => ({ name: 'h' + b, pivot: [0, 0, 0], cubes: Array.from({ length: 10 }, (_, i) => { const c = { origin: [0, 0, 0], size: [4, 4, 4], uv: [((b * 10 + i) % 30) * 16, Math.floor((b * 10 + i) / 30) * 8] }; G.toFaceUv(c, {}); return c; }) }));
  const l = all(g); assert.equal(l.length, 3000); const base = all(structuredClone(g)), t = performance.now(); for (let i = 1; i <= 20; i++) { U.change(l, { by: [i, 0] }, base); U.uvIssues(g, 512, 512); } const ms = (performance.now() - t) / 20; console.log(`  ${ms.toFixed(1)} ms por movimiento`); assert.ok(ms < 40, ms + ' ms');
});

test('move_uv mueve varias piezas a la vez y rechaza lo que no se entiende', () => {
  const g = make(); assert.deepEqual(G.applyOps(g, [{ op: 'move_uv', bones: ['a', 'b'], by: [1, 2] }]), ['UV de 3 piezas movido 1, 2']); assert.deepEqual(g.bones[0].cubes[0].uv.north.uv, [3, 4]); assert.deepEqual(g.bones[1].cubes[0].uv, [3, 12]); assert.deepEqual(g.bones[1].cubes[1].uv.south.uv, [21, 6]);
  G.applyOps(g, [{ op: 'move_uv', items: [{ bone: 'a', index: 0, faces: ['north'] }, { bone: 'b', index: 1 }], by: [-1, 0] }]); assert.deepEqual(g.bones[0].cubes[0].uv.north.uv, [2, 4]); assert.deepEqual(g.bones[0].cubes[0].uv.up.uv, [9, 8]); assert.deepEqual(g.bones[1].cubes[1].uv.south.uv, [20, 6]);
  const was = JSON.stringify(g), no = (o, re) => { assert.throws(() => G.applyOps(g, [{ op: 'move_uv', ...o }]), re); assert.equal(JSON.stringify(g), was); };
  no({ bone: 'z', by: [1, 1] }, /No existe el hueso «z»/); no({ bone: 'a', index: 4, by: [1, 1] }, /no tiene el cubo 4/); no({ bone: 'a' }, /Falta by/); no({ bone: 'a', by: [1] }, /Falta by/); no({ bone: 'a', by: ['1', 2] }, /Falta by/); no({ bone: 'a', by: [1, 1], carry: 'no' }, /true o false/); no({ bone: 'b', faces: ['north'], by: [1, 1] }, /UV de caja/);
});
test('reparto UV: nombres, caras fuera y encimadas, y solo los huesos pedidos', () => {
  const g = make(); g.bones[0].cubes[0].uv.north.uv = [30, 2]; g.bones[1].cubes[0].uv = [8, 0]; let m = U.uvMap(g);
  assert.deepEqual(m.pieces.map((p) => p.name), ['a[0]', 'b[0]', 'b[1]']); assert.deepEqual(m.outside, [{ piece: 'a[0]', faces: ['north'] }]); assert.ok(m.over.some((x) => x.piece === 'a[0]' && x.other === 'b[0]' && !x.same)); assert.equal(m.pieces[0].faces.find((f) => f.face === 'north').bad, 'out');
  m = U.uvMap(g, { bones: ['b'] }); assert.deepEqual(m.pieces.map((p) => p.name), ['b[0]', 'b[1]']); assert.deepEqual(m.outside, []); assert.equal(m.over[0].other, 'a[0]');
  const twin = make(); delete twin.bones[0].cubes[0].uv.up; twin.bones[1].cubes[1].uv = { north: face([2, 2], [4, 3]) }; m = U.uvMap(twin); assert.ok(m.over.every((x) => x.same), 'el mismo sitio exacto se dice aparte');
});
