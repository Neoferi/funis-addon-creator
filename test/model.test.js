import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/shared/geo.js';
import * as P from '../src/shared/paint.js';
import * as A from '../src/shared/anim.js';

const near = (a, b, e = 0.01) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) <= e, `${a} ≠ ${b}`));
const geo = () => G.pickGeo(G.newGeo('geometry.t'));

test('rotaciones: la matriz y los ángulos son inversos', () => {
  for (let i = 0; i < 500; i++) { const r = [0, 1, 2].map((k) => Math.sin(i * 7.3 + k * 2.1) * (k === 1 ? 89 : 179)); near(G.rotM(G.eulerOf(G.rotM(r))), G.rotM(r), 1e-4); }
  // En el juego, una rotación X positiva baja la cabeza que mira a -Z
  assert.ok(G.applyM(G.rotM([30, 0, 0]), [0, 0, -1])[1] < 0);
});
test('operaciones: todo o nada, y nombres con lado', () => {
  const g = geo();
  G.applyOps(g, [{ op: 'add_bone', name: 'body', pivot: [0, 6, 0], cubes: [{ origin: [-4, 6, -2], size: [8, 10, 4] }] }, { op: 'add_bone', name: 'right_arm', parent: 'body', pivot: [-5, 15, 0] }, { op: 'add_cube', bone: 'right_arm', origin: [-7, 6, -1], size: [3, 10, 2], rotation: [10, 20, 30] }, { op: 'mirror_bone', bone: 'right_arm' }]);
  const l = G.boneOf(g, 'left_arm');
  near(l.pivot, [5, 15, 0]); near(l.cubes[0].origin, [4, 6, -1]); near(l.cubes[0].rotation, [10, -20, -30]);
  const b = G.bounds(g); assert.ok(Math.abs(b.min[0] + b.max[0]) < 0.01, 'simétrico');
  const before = JSON.stringify(g);
  assert.throws(() => G.applyOps(g, [{ op: 'move', by: [1, 0, 0] }, { op: 'remove_bone', bone: 'nada' }]), /Operación 2/);
  assert.equal(JSON.stringify(g), before);
  assert.throws(() => G.applyOps(g, [{ op: 'set_bone', bone: 'body', parent: 'left_arm' }]), /sí mismo/);
  assert.throws(() => G.applyOps(g, [{ op: 'constructor' }]), /desconocida/);
  assert.equal(G.otherSide('leftArm'), 'rightArm'); assert.equal(G.otherSide('wing_l'), 'wing_r'); assert.equal(G.otherSide('tail'), 'tail');
});
test('formas: todas dan cubos válidos y con las medidas pedidas', () => {
  for (const type of G.SHAPES) for (const axis of ['x', 'y', 'z']) {
    const g = geo(), o = { op: 'shape', bone: 'a', type, axis, center: [0, 8, 0], size: [8, 8, 8], radius: 4, length: 8, points: [[0, 0, 0], [0, 4, 2], [3, 8, 4]] };
    G.applyOps(g, [o]);
    for (const c of g.bones[0].cubes) { assert.ok([...c.origin, ...c.size, ...(c.rotation ?? [])].every(Number.isFinite), type); assert.ok(c.size.every((x) => x >= 0), type); }
    const s = G.bounds(g).size;
    if (['cylinder', 'sphere', 'box', 'pyramid', 'rounded_box', 'wedge'].includes(type)) for (const x of s) assert.ok(x > 6.4 && x < 9.4, `${type} ${axis}: ${s}`);
    if (type === 'cylinder') { const k = 'xyz'.indexOf(axis); assert.ok(Math.abs(s[k] - 8) < 0.01, 'largo ' + s); }
  }
  assert.throws(() => G.shape({ type: 'nada' }), /desconocida/);
});
test('UV automático: ninguna cara se pisa ni sale de la textura', () => {
  for (const mode of ['auto', 'face', 'box']) for (const density of [1, 2]) {
    const g = geo();
    G.applyOps(g, [{ op: 'shape', bone: 'a', type: 'sphere', size: [10, 10, 10] }, { op: 'add_cube', bone: 'a', origin: [0, 0, 0], size: [3, 5, 7] }, { op: 'add_cube', bone: 'a', origin: [0, 0, 0], size: [2.5, 0, 4] }, { op: 'auto_uv', mode, density }]);
    const d = g.description, img = { width: d.texture_width, height: d.texture_height }, used = new Map();
    for (const z of P.regions(g, img)) for (let y = 0; y < z.h; y++) for (let x = 0; x < z.w; x++) { const [u, v] = z.at(x, y); assert.ok(u >= 0 && v >= 0 && u < img.width && v < img.height); const k = v * img.width + u, me = z.index + (mode === 'box' ? '' : z.face); if (mode !== 'box') assert.ok(!used.has(k) || used.get(k) === me, 'pisado ' + mode); used.set(k, me); }
  }
});
test('convertir a UV por cara conserva los píxeles', () => {
  const g = geo();
  G.applyOps(g, [{ op: 'add_bone', name: 'a', cubes: [{ origin: [0, 0, 0], size: [4, 6, 2], uv: [3, 5] }, { origin: [0, 0, 0], size: [4, 6, 2], uv: [20, 5], mirror: true }] }]);
  const old = G.cubesOf(g.bones[0]).map((c) => G.faceUv(c, c.size, c.mirror));
  G.applyOps(g, [{ op: 'face_uv' }]);
  G.cubesOf(g.bones[0]).forEach((c, i) => { const n = G.faceUv(c, c.size, false); for (const f of G.FACES) near(n[f].r, old[i][f].r); });
});
test('pintura: materiales, dibujo y zonas', () => {
  const g = geo();
  G.applyOps(g, [{ op: 'add_bone', name: 'head', cubes: [{ origin: [-4, 0, -4], size: [8, 8, 8] }] }, { op: 'auto_uv' }]);
  const img = P.newImage(g.description.texture_width, g.description.texture_height);
  for (const m of Object.keys(P.MATERIALS)) P.paintOps(img, g, [{ op: 'fill', material: m, color: '#8a5a33', edges: 1, gradient: 0.3 }]);
  P.paintOps(img, g, [{ op: 'fill', color: '#ffffff' }, { op: 'pixels', bone: 'head', faces: 'north', x: 1, y: 2, palette: { a: '#ff0000' }, rows: ['a.a'] }, { op: 'edges', faces: 'up' }, { op: 'shade' }, { op: 'noise' }, { op: 'spots', color: '#00ff00' }, { op: 'gradient', faces: 'down', from: '#000000', to: '#ffffff' }, { op: 'line', faces: 'up', from: [0, 0], to: [7, 7], color: '#123456' }]);
  assert.throws(() => P.paintOps(img, g, [{ op: 'fill', material: 'oro' }]), /desconocido/);
  assert.throws(() => P.paintOps(img, g, [{ op: 'pixels', faces: 'north', palette: {}, rows: ['x'] }]), /paleta/);
  const z = P.regions(g, img, { faces: 'north' })[0]; assert.deepEqual([z.w, z.h], [8, 8]);
  for (const c of ['#336699', '#ffffff', '#000000', '#80ff10']) near(P.fromHsl(P.toHsl(P.parseColor(c))), P.parseColor(c), 1.01);
  assert.throws(() => P.parseColor('rojo'), /no válido/);
});
test('referencias: colores, silueta y parecido', () => {
  const mk = (w, h, f) => { const i = P.newImage(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) i.data.set(f(x, y), (y * w + x) * 4); return i; };
  const a = mk(60, 60, (x, y) => (x >= 20 && x < 40 && y >= 10 && y < 50 ? [200, 30, 30, 255] : [240, 240, 240, 255])), b = mk(120, 120, (x, y) => (x >= 40 && x < 80 && y >= 20 && y < 100 ? [0, 0, 200, 255] : [0, 0, 0, 0])), c = mk(60, 60, (x, y) => (x >= 5 && x < 55 && y >= 25 && y < 35 ? [0, 0, 0, 255] : [255, 255, 255, 255]));
  assert.ok(P.overlap(a, b) > 0.97); assert.ok(P.overlap(a, c) < 0.4);
  assert.equal(P.silhouette(a).width_to_height, 0.5);
  assert.equal(P.palette(a, 4)[1].color, '#c81e1e');
});
test('animación: claves, saltos y movimientos preparados', () => {
  const j = A.newAnimations();
  A.animOps(j, [{ op: 'create', id: 'animation.t.a', length: 1 }, { op: 'keys', id: 'animation.t.a', bone: 'x', channel: 'rotation', keys: [[0, [0, 0, 0], 'step'], [0.5, [10, 0, 0], 'smooth'], [1, ['query.life_time', 0, 0]]] }]);
  const ch = j.animations['animation.t.a'].bones.x.rotation, k = A.keysOf(ch);
  assert.deepEqual(k.map((x) => x.ease), ['step', 'smooth', 'linear']); assert.deepEqual(A.fromKeys(k), ch);
  assert.deepEqual(ch['0.5'].pre, [0, 0, 0]);
  A.animOps(j, [{ op: 'keys', id: 'animation.t.a', bone: 'x', channel: 'rotation', time: 0, value: [1, 2, 3] }]);
  assert.equal(A.keysOf(j.animations['animation.t.a'].bones.x.rotation)[0].ease, 'linear');
  const rig = [['body', null, [0, 12, 0]], ['head', 'body', [0, 20, 0]], ['jaw', 'head', [0, 20, -4]], ['left_arm', 'body', [5, 20, 0]], ['right_arm', 'body', [-5, 20, 0]], ['left_leg', null, [2, 10, 0]], ['right_leg', null, [-2, 10, 0]], ['tail', 'body', [0, 12, 4]], ['tail2', 'tail', [0, 12, 8]], ['left_wing', 'body', [3, 20, 2]], ['right_wing', 'body', [-3, 20, 2]]].map(([name, parent, pivot]) => ({ name, parent, pivot }));
  for (const type of Object.keys(A.PRESETS)) {
    A.animOps(j, [{ op: 'preset', id: 'animation.t.' + type, type, rig }]);
    const a = j.animations['animation.t.' + type];
    assert.ok(a.animation_length > 0);
    for (const b of Object.values(a.bones)) for (const c of A.CHANNELS) { const l = A.keysOf(b[c]); for (const q of l) assert.ok([...q.pre, ...q.post].every(Number.isFinite), type); if (a.loop === true && l.length > 1 && type !== 'spin') near(l[0].post, l.at(-1).pre); }
  }
  assert.throws(() => A.animOps(j, [{ op: 'keys', id: 'animation.no', bone: 'x', channel: 'rotation', time: 0, value: 0 }]), /No existe/);
});

test('texturas: píxeles que usa el modelo y formas', async () => {
  const { usedMask, shapePixels } = await import('../src/shared/paint.js');
  const g = { description: { texture_width: 16, texture_height: 16 }, bones: [{ name: 'a', pivot: [0, 0, 0], cubes: [{ origin: [0, 0, 0], size: [2, 3, 1], uv: [0, 0] }] }] };
  const m = usedMask(g, 16, 16), n = m.filter(Boolean).length;
  assert.equal(n, 2 * (2 * 3 + 2 * 1 + 3 * 1)); assert.equal(m[0], 0); assert.equal(m[1], 1); assert.equal(m[16], 1);
  assert.equal(usedMask(g, 32, 32).filter(Boolean).length, n * 4, 'con el doble de resolución, cuatro veces más');
  assert.equal(shapePixels('rect', 0, 0, 3, 3).length, 16); assert.equal(shapePixels('rect', 0, 0, 3, 3, true).length, 12);
  assert.equal(shapePixels('ellipse', 2, 2, 2, 2).length, 1); const e = shapePixels('ellipse', 0, 0, 8, 8); assert.ok(e.length < 81 && !e.some(([x, y]) => !x && !y));
});
