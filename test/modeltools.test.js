import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as G from '../src/shared/geo.js';
import { extrude, inspect, renamesOf, bindingError } from '../src/shared/geotools.js';
import { calc } from '../src/shared/calc.js';
import { toBbAnimations, fromBbAnimations } from '../src/shared/bbanim.js';
import { bezierAt, fitLinear } from '../src/shared/curves.js';
import { keysOf, renameBones } from '../src/shared/anim.js';
import { readWork, itemsOf, piecesOf, renameWork, workPath, emptyWork, isEmpty } from '../src/shared/workfile.js';
import { left } from '../src/shared/build.js';
import { tryJsonc } from '../src/shared/jsonc.js';

const model = (...bones) => { const g = G.pickGeo(G.newGeo('geometry.t')); g.bones = bones; return g; };
test('medidas con operaciones', () => {
  for (const [t, v] of [['16/3', 16 / 3], ['(4+2)*1,5', 9], ['-3 + 2', -1], ['2*-3', -6], ['*2', 20], ['/4', 2.5], ['+=1', 11], ['-=1,5', 8.5], ['4x3', 12], ['-(2+1)', -3], ['+5', 5], ['.5', 0.5], ['8-2-1', 5], ['8/2/2', 2], ['2+3*4', 14]]) assert.equal(calc(t, 10), v, t);
  for (const t of ['', 'a', '1/0', '2 3', '(1', '1)', '*', '1+', '()', '1..2', 'alert(1)']) assert.equal(calc(t, 10), null, t);
});
/** Punto del dibujo que se ve en un punto de una cara (h, v de 0 a 1), calculado aparte. */
const seen = (c, f, p) => {
  const o = G.vec(c.origin), s = G.vec(c.size), k = p.map((x, i) => (x - o[i]) / s[i]), q = G.faceUv(c, s, false)[f];
  let [h, v] = { north: [k[0], 1 - k[1]], south: [1 - k[0], 1 - k[1]], east: [1 - k[2], 1 - k[1]], west: [k[2], 1 - k[1]], up: [1 - k[0], k[2]], down: [1 - k[0], 1 - k[2]] }[f];
  const m = [[q.r[0], q.r[1]], [q.r[2], q.r[1]], [q.r[0], q.r[3]], [q.r[2], q.r[3]]]; let uv = m;
  for (let i = 0; i < ((q.rot / 90) & 3); i++) uv = [uv[2], uv[0], uv[3], uv[1]];
  return [0, 1].map((i) => uv[0][i] * (1 - h) * (1 - v) + uv[1][i] * h * (1 - v) + uv[2][i] * (1 - h) * v + uv[3][i] * h * v);
};
test('cortar un cubo deja cada trozo con su dibujo en el mismo sitio', () => {
  const ax = { north: 2, south: 2, east: 0, west: 0, up: 1, down: 1 }; let n = 0;
  for (const rot of [0, 90, 180, 270]) for (const axis of ['x', 'y', 'z']) for (const uv of ['caja', 'cara']) {
    const c = { origin: [-3, 2, 5], size: [6, 9, 4], uv: uv === 'caja' ? [3, 7] : Object.fromEntries(G.FACES.map((f, i) => [f, { uv: [i * 7, 3], uv_size: i % 2 ? [5, 8] : [-6, 4], ...(rot ? { uv_rotation: rot } : {}) }])) }, g = model({ name: 'a', cubes: [structuredClone(c)] }), a = 'xyz'.indexOf(axis);
    const before = structuredClone(c); G.toFaceUv(before, {});
    G.applyOps(g, [{ op: 'cut', bone: 'a', index: 0, axis, at: c.origin[a] + c.size[a] * 0.3 }]);
    assert.equal(g.bones[0].cubes.length, 2);
    for (const q of g.bones[0].cubes) for (const f of G.FACES) {
      if (ax[f] === a) continue;
      for (const t of [0.1, 0.77]) { const p = q.origin.map((x, i) => x + q.size[i] * (i === 1 ? 1 - t : t)); p[ax[f]] = c.origin[ax[f]]; seen(q, f, p).forEach((x, i) => assert.ok(Math.abs(x - seen(before, f, p)[i]) < 1e-3, `${rot} ${axis} ${uv} ${f}`)); n++; }
    }
  }
  assert.ok(n > 300);
  const g = model({ name: 'a', cubes: [{ origin: [0, 0, 0], size: [8, 4, 4], inflate: 0.5, rotation: [0, 30, 0], uv: [0, 0] }] }), box = G.bounds(g);
  G.applyOps(g, [{ op: 'cut', bone: 'a', index: 0, axis: 'x', parts: 4 }]);
  assert.equal(g.bones[0].cubes.length, 4); assert.deepEqual(G.bounds(g), box, 'girado e inflado ocupa lo mismo');
  assert.throws(() => G.applyOps(g, [{ op: 'cut', bone: 'a', index: 0, axis: 'y', at: 99 }]), /dentro del cubo/);
});
test('nombres en lote: huesos, padres, localizadores y animaciones', () => {
  const g = model({ name: 'pata_izq' }, { name: 'pie_izq', parent: 'Pata_izq', locators: { humo_izq: [0, 0, 0] } }, { name: 'otro' });
  assert.deepEqual(renamesOf(g, { find: '_izq', to: '_left' }), { bones: { pata_izq: 'pata_left', pie_izq: 'pie_left' }, locators: [['pie_izq', 'humo_izq', 'humo_left']] });
  G.applyOps(g, [{ op: 'rename_all', find: '_izq', to: '_left' }]);
  assert.deepEqual(g.bones, [{ name: 'pata_left' }, { name: 'pie_left', parent: 'pata_left', locators: { humo_left: [0, 0, 0] } }, { name: 'otro' }]);
  assert.throws(() => renamesOf(g, { find: 'pata_left', to: 'otro' }), /dos huesos/); assert.throws(() => renamesOf(g, {}), /Escribe/);
  const j = { animations: { x: { bones: { Pata_izq: { rotation: [1, 2, 3] }, otro: {} } } } }; assert.equal(renameBones(j, { pata_izq: 'pata_left' }), 1); assert.deepEqual(Object.keys(j.animations.x.bones), ['pata_left', 'otro']);
});
test('imagen a modelo: cubre justo los píxeles visibles y cada cara mira a su dibujo', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 12; k++) {
    const w = 3 + k, h = 4 + (k % 5), data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) data[i * 4 + 3] = rnd() > 0.4 ? 255 : 0; data[3] = 255;
    const l = extrude({ width: w, height: h, data }, { depth: 2, scale: 0.5, at: [1, 3, 0] }), hit = new Uint8Array(w * h);
    for (const c of l) {
      const x0 = (c.origin[0] - 1) / 0.5 + w / 2, y1 = h - (c.origin[1] - 3) / 0.5, a = c.size[0] / 0.5, b = c.size[1] / 0.5;
      for (let y = y1 - b; y < y1; y++) for (let x = x0; x < x0 + a; x++) { assert.equal(data[(y * w + x) * 4 + 3], 255); assert.equal(hit[y * w + x]++, 0); const p = [1 + (x + 0.5 - w / 2) * 0.5, 3 + (h - y - 0.5) * 0.5, 0]; for (const f of ['north', 'south']) assert.deepEqual(seen(c, f, p).map((v) => Math.floor(v)), [x, y], f); }
      if (c.uv.up) assert.ok(Math.abs(seen(c, 'up', [c.origin[0] + 0.25, 0, 0])[0] - (x0 + 0.5)) < 1e-6);
    }
    assert.equal(hit.reduce((x, y) => x + y, 0), data.filter((v, i) => i % 4 === 3 && v).length);
  }
  assert.throws(() => extrude({ width: 2, height: 2, data: new Uint8ClampedArray(16) }), /visibles/);
});
test('revisión en vivo: parpadeo, UV vacío, unión, piezas sueltas y límites', () => {
  const kinds = (g, o) => inspect(g, o).map((x) => x.kind).sort(), cube = (origin, size, more) => ({ origin, size, uv: [0, 0], ...more });
  assert.deepEqual(kinds(model({ name: 'a', cubes: [cube([0, 0, 0], [4, 4, 4]), cube([4, 0, 0], [4, 5, 4])] })), [], 'dos piezas pegadas no se pisan');
  assert.deepEqual(kinds(model({ name: 'a', cubes: [cube([0, 0, 0], [4, 4, 4]), cube([2, 1, 0], [4, 2, 4])] })), ['flicker'], 'comparten el frente');
  assert.deepEqual(kinds(model({ name: 'a', cubes: [cube([0, 0, 0], [4, 4, 4]), cube([2, 1, -0.05], [4, 2, 4.1])] })), []);
  assert.deepEqual(kinds(model({ name: 'a', rotation: [0, 33, 10], cubes: [cube([0, 0, 0], [4, 4, 4])] }, { name: 'b', parent: 'a', cubes: [cube([1, 1, 0], [1, 1, 1])] })), ['flicker'], 'también con huesos girados');
  assert.deepEqual(kinds(model({ name: 'a', cubes: [cube([0, 0, 0], [4, 4, 4]), cube([2, 1, 0], [4, 2, 4]), cube([-1, -1, -1], [8, 8, 8])] })), [], 'tapadas por una pieza mayor no se ven');
  assert.deepEqual(kinds(model({ name: 'a', cubes: [cube([0, 0, 0], [4, 4, 4]), cube([2, 1, 0], [4, 2, 4]), cube([-1, -1, -1], [4, 8, 8])] })), ['flicker'], 'tapadas solo en parte sí');
  assert.deepEqual(kinds(model({ name: 'a', cubes: [cube([0, 0, 0], [8, 8, 0])] })), [], 'una lámina no parpadea consigo misma');
  assert.deepEqual(kinds(model({ name: 'a', cubes: [cube([0, 0, 0], [4, 4, 4]), cube([0, 0, 0], [4, 4, 4], { inflate: 0.25 })] })), []);
  const u = inspect(model({ name: 'a', cubes: [cube([0, 0, 0], [4, 0.5, 4])] })); assert.deepEqual([u[0].kind, u[0].items], ['uv', [{ bone: 'a', index: 0 }]]);
  assert.deepEqual(kinds(model({ name: 'a', cubes: [cube([0, 0, 0], [4, 4, 4])] }, { name: 'b', cubes: [cube([0, 9, 0], [4, 4, 4])] })), ['loose']);
  assert.deepEqual(kinds(model({ name: 'a', cubes: [cube([0, 0, 0], [40, 4, 4])] }), { block: true }), ['size']);
  const f = (s) => Object.fromEntries(G.FACES.map((k) => [k, { uv: [0, 0], uv_size: s }])); assert.deepEqual(kinds(model({ name: 'a', cubes: [cube([0, 0, 0], [4, 4, 4], { uv: f([4, 4]) }), cube([4, 0, 0], [4, 4, 4], { uv: f([4, 4]) }), cube([8, 0, 0], [4, 4, 4], { uv: f([32, 32]) })] })), ['density']);
  assert.deepEqual(kinds(model({ name: 'a', binding: "'nada'", cubes: [cube([0, 0, 0], [4, 4, 4])] })), ['bind']);
  const big = model({ name: 'a', cubes: Array.from({ length: 4000 }, (_, i) => cube([(i % 40) * 2, Math.floor(i / 1600) * 2, (Math.floor(i / 40) % 40) * 2], [2, 2, 2])) }), t = performance.now(); inspect(big); assert.ok(performance.now() - t < 1500, 'rápido con 4.000 cubos');
});
test('unión a la mano', () => {
  for (const t of ['q.item_slot_to_bone_name(c.item_slot)', "'rightItem'", "c.item_slot == 'main_hand' ? 'rightitem' : 'leftitem'"]) assert.equal(bindingError(t), null, t);
  assert.match(bindingError("'manoderecha'"), /no es un hueso/); assert.match(bindingError('q.item_slot_to_bone_name(c.item_slot'), /sin cerrar/); assert.match(bindingError('0'), /ningún/);
});
test('curvas: la Bézier convertida no se aparta más de lo que dice', () => {
  const f = (t) => [bezierAt(0, 0, [0.4, 0], [-0.4, 0], 1, 90, t)], r = fitLinear(f, 0, 1, { error: 0.25 });
  assert.ok(r.error <= 0.25 && r.keys.length < 24, `${r.error} ${r.keys.length}`);
  for (let i = 0; i <= 500; i++) { const t = i / 500, k = r.keys.findIndex(([x]) => x >= t), [t1, v1] = r.keys[Math.max(1, k)], [t0, v0] = r.keys[Math.max(1, k) - 1]; assert.ok(Math.abs(v0[0] + ((v1[0] - v0[0]) * (t - t0)) / (t1 - t0) - f(t)[0]) < 0.27); }
  assert.equal(Math.round(f(0.5)[0]), 45);
});
test('animaciones en .bbmodel: ida y vuelta de las de Minecraft', () => {
  const dir = 'libs/vanilla/resource_pack/animations/'; let files = []; try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')); } catch { return; }
  let n = 0, seq = 0; const uuid = () => 'u' + seq++;
  const norm = (a) => JSON.stringify(Object.entries(a.bones ?? {}).map(([b, d]) => [b, ...['rotation', 'position', 'scale'].map((c) => { const l = keysOf(d?.[c]); return l.map((k, i) => [G.round(k.t), l[i - 1]?.ease === 'step' ? 0 : k.pre, k.post, k.ease === 'step' && i === l.length - 1 ? 'linear' : k.ease]); })]).filter((x) => x.slice(1).some((l) => l.length)));
  for (const f of files) {
    const j = tryJsonc(fs.readFileSync(dir + f, 'utf8')); if (!j?.animations) continue;
    const { animations } = toBbAnimations(j, new Map(), uuid), back = fromBbAnimations(JSON.parse(JSON.stringify(animations))).json;
    for (const [id, a] of Object.entries(j.animations)) { const b = back.animations[id]; assert.ok(b, id); assert.equal(norm(b), norm(a), `${f} ${id}`); assert.equal(b.loop ?? false, a.loop ?? false, id); for (const k of ['anim_time_update', 'blend_weight', 'start_delay', 'loop_delay']) assert.equal(String(b[k] ?? ''), String(a[k] ?? ''), id + k); for (const k of ['timeline', 'sound_effects', 'particle_effects']) assert.equal(Object.keys(b[k] ?? {}).length, Object.keys(a[k] ?? {}).length, id + k); n++; }
  }
  assert.ok(n > 500, String(n));
  const bz = fromBbAnimations([{ name: 'x', length: 1, loop: 'once', animators: { a: { name: 'b', type: 'bone', keyframes: [{ channel: 'rotation', time: 0, interpolation: 'bezier', data_points: [{ x: 0, y: 0, z: 0 }], bezier_right_time: [0.3, 0.3, 0.3], bezier_right_value: [0, 0, 0] }, { channel: 'rotation', time: 1, interpolation: 'bezier', data_points: [{ x: 90, y: 0, z: 0 }], bezier_left_time: [-0.3, -0.3, -0.3], bezier_left_value: [0, 0, 0] }] } } }]);
  assert.match(bz.notes[0], /Bézier.*error máximo 0\.\d/); assert.ok(Object.keys(bz.json.animations['animation.x'].bones.b.rotation).length > 4);
});
test('archivo de trabajo: portátil, a prueba de basura y sin exportarse', () => {
  assert.equal(workPath('geometry.Mi Cosa'), 'funis_work/mi_cosa.json'); assert.ok(left('funis_work/mi_cosa.json', 'desarrollo')); assert.ok(isEmpty(emptyWork()) && isEmpty(readWork({ groups: 3, colors: { a: 'rojo' }, refs: [{ file: '../../x.png' }], curves: [] })));
  const g = model({ name: 'a', cubes: [{ origin: [0, 0, 0], size: [1, 1, 1] }, { origin: [5, 0, 0], size: [2, 2, 2] }] }), w = readWork(JSON.parse(JSON.stringify({ ...emptyWork(), groups: [{ name: 'g', items: itemsOf(g, [{ bone: 'a', index: 1 }, { bone: 'a', index: null }]) }], locked: ['a'], colors: { a: '#ff0000' } })));
  g.bones[0].cubes.shift(); assert.deepEqual(piecesOf(g, w.groups[0]), [{ bone: 'a', index: 0 }, { bone: 'a', index: null }], 'el cubo se reconoce aunque cambie de número');
  renameWork(w, { a: 'z' }); assert.deepEqual([w.locked, w.colors, w.groups[0].items[0].bone], [['z'], { z: '#ff0000' }, 'z']);
});
test('un dibujo con grosor va en el espacio de la entidad, no en el del hueso', () => {
  for (const pivot of [undefined, [0, 0, 0], [4, 12, -3]]) assert.deepEqual(G.flatAt({ position: [1, 2, 3] }, pivot).map((x, i) => x + (pivot?.[i] ?? 0)), [1, 2, 3]);
  assert.deepEqual(G.flatAt({}, [1, 2, 3]), [-1, -2, -3]);
});
