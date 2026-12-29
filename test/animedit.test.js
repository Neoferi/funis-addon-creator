import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../src/shared/anim.js';
import * as G from '../src/shared/geo.js';
import { fullPose, mirrorBones, tipAt } from '../src/shared/animedit.js';
import { curvedOps, curveAt, handKeys, liveSegments, readSegments } from '../src/shared/beziers.js';
import { matchBones, retarget, retargetPose } from '../src/shared/retarget.js';

const id = 'animation.t.a', R = 'rotation';
const make = (...keys) => { const j = A.newAnimations(); A.animOps(j, [{ op: 'create', id, length: 2 }, { op: 'keys', id, bone: 'a', channel: R, keys }]); return j; };
const ks = (j, b = 'a', c = R) => A.keysOf(j.animations[id].bones[b]?.[c]), at = (j, t, b = 'a', c = R) => A.sample(ks(j, b, c), t);
const near = (a, b, e, m) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) <= e, `${m ?? ''} ${a} ≠ ${b}`));
const sel = (...t) => t.map((time) => ({ bone: 'a', channel: R, time }));

test('escalar, invertir y ajustar solo las claves elegidas', () => {
  let j = make([0, [0, 0, 0]], [0.5, [10, 0, 0]], [1, [20, 0, 0]], [2, [0, 0, 0]]);
  A.animOps(j, [{ op: 'scale_keys', id, keys: sel(0, 0.5, 1), factor: 0.5 }]);
  assert.deepEqual(ks(j).map((k) => k.t), [0, 0.25, 0.5, 2]); near(at(j, 0.25), [10, 0, 0], 1e-6);
  A.animOps(j, [{ op: 'scale_keys', id, keys: sel(0.25, 0.5), factor: 2, pivot: 0.5 }]); assert.deepEqual(ks(j).map((k) => k.t), [0, 0.5, 2], 'la clave que cae sobre otra la sustituye');
  j = make([0, [0, 0, 0]], [0.5, [10, 5, 0], 'step'], [1, [20, 0, 0]], [1.5, [-4, 0, 9], 'smooth'], [2, [1, 1, 1], 'smooth']);
  const was = structuredClone(j); A.animOps(j, [{ op: 'reverse_keys', id }]);
  for (const t of [0.05, 0.2, 0.45, 0.55, 0.8, 0.95, 1.2, 1.4, 1.8]) near(at(j, 2 - t), at(was, t), 1e-3, `invertida en ${t}`);
  A.animOps(j, [{ op: 'reverse_keys', id }]); for (const t of [0.1, 0.7, 1.3]) near(at(j, t), at(was, t), 1e-3, 'dos veces es como al principio');
  j = make([0.013, [1, 0, 0]], [0.52, [2, 0, 0]], [0.524, [3, 0, 0]], [0.99, [4, 0, 0]]);
  assert.match(A.animOps(j, [{ op: 'snap_keys', id, fps: 20 }]).join(), /1 claves se juntaron/); assert.deepEqual(ks(j).map((k) => k.t), [0, 0.5, 1]);
  assert.throws(() => A.animOps(j, [{ op: 'scale_keys', id, keys: sel(0.5), factor: 0 }]), /Factor/);
});

test('posturas: copiar, pegar y espejo', () => {
  const j = make([0, [0, 0, 0]], [1, [30, 10, -5]]); A.animOps(j, [{ op: 'keys', id, bone: 'left_arm', channel: 'position', keys: [[0, [0, 0, 0]], [1, [2, 3, 4]]] }, { op: 'keys', id, bone: 'b', channel: 'scale', keys: [[0, [1, 1, 1]], [1, [2, 2, 2]]] }]);
  const p = fullPose(j.animations[id], ['a', 'left_arm', 'b', 'nada'], 0.5); assert.deepEqual(p, { a: { rotation: [15, 5, -2.5] }, left_arm: { position: [1, 1.5, 2] }, b: { scale: [1.5, 1.5, 1.5] }, nada: {} });
  assert.deepEqual(mirrorBones(p).right_arm, { position: [-1, 1.5, 2] }); assert.deepEqual(mirrorBones(mirrorBones(p)), p);
  A.animOps(j, [{ op: 'pose', id, time: 2, pose: { a: { rotation: [7, 0, 0] } }, full: true }]); near(at(j, 2), [7, 0, 0], 1e-6); near(at(j, 2, 'b', 'scale'), [1, 1, 1], 1e-6, 'lo que la postura no mueve vuelve al reposo');
  A.animOps(j, [{ op: 'constant', id, bone: 'm', channel: R, value: ['q.x * 2', 0, 0] }]); assert.match(A.animOps(j, [{ op: 'pose', id, time: 1, pose: { m: { rotation: [1, 0, 0] } }, full: true }]).join(), /se quedan igual: m/); assert.deepEqual(j.animations[id].bones.m.rotation, ['q.x * 2', 0, 0]);
});

test('Bézier: no cambia la curva al convertir, respeta el error y se puede deshacer', () => {
  const j = make([0, [0, 0, 0], 'smooth'], [0.5, [40, -10, 3], 'smooth'], [1.2, [-20, 5, 8], 'smooth'], [2, [0, 0, 0], 'smooth']), was = structuredClone(j);
  let r = curvedOps(j, id, [{ op: 'bezier', id, bone: 'a', channel: R, time: 0.5 }], []);
  assert.equal(r.list.length, 3, 'los tramos suaves pegados se convierten con él');
  for (let t = 0; t <= 2; t += 0.037) near(at(j, t), at(was, t), 0.27, `t=${t}`);
  const segs = liveSegments(j.animations[id], r.list); assert.equal(segs.length, 3); assert.ok(segs.every((s) => s.error <= 0.25 && s.count > 2)); assert.deepEqual(handKeys(ks(j), segs, 'A', R).map((k) => k.t), [0, 0.5, 1.2, 2]);
  // Mover un tirador cambia la curva y solo ese tramo
  const mid = structuredClone(j), s1 = segs.find((s) => s.from === 0.5), out = s1.out.map((h, i) => (i ? h : [0.3, 60]));
  r = curvedOps(j, id, [{ op: 'handles', id, bone: 'a', channel: R, from: 0.5, out }], r.list); near(at(j, 0.2), at(mid, 0.2), 1e-9); near(at(j, 1.6), at(mid, 1.6), 1e-9); assert.ok(at(j, 0.8)[0] > at(mid, 0.8)[0] + 10);
  const now = liveSegments(j.animations[id], r.list).find((s) => s.from === 0.5), l = ks(j), p = l.find((k) => k.t === 0.5), q = l.find((k) => k.t === 1.2); for (let t = 0.5; t <= 1.2; t += 0.01) near(at(j, t), curveAt(now, p, q, t), now.error + 0.01, 'error declarado');
  assert.deepEqual(liveSegments(mid.animations[id], r.list).find((s) => s.from === 0.5).out, s1.out, 'al deshacer vuelven sus tiradores');
  // Mover la clave se lleva la curva; borrarla une los dos tramos
  r = curvedOps(j, id, [{ op: 'move_keys', id, by: 0.2, keys: [{ bone: 'a', channel: R, time: 0.5 }] }], r.list); assert.deepEqual(liveSegments(j.animations[id], r.list).map((s) => [s.from, s.to]).sort((a, b) => a[0] - b[0]), [[0, 0.7], [0.7, 1.2], [1.2, 2]]);
  r = curvedOps(j, id, [{ op: 'remove_key', id, bone: 'a', channel: R, time: 0.7 }], r.list); assert.deepEqual(handKeys(ks(j), liveSegments(j.animations[id], r.list), 'a', R).map((k) => k.t), [0, 1.2, 2]);
  // Una clave nueva dentro parte la curva sin moverla
  const a0 = structuredClone(j), v = at(j, 0.6); r = curvedOps(j, id, [{ op: 'keys', id, bone: 'a', channel: R, keys: [[0.6, v, 'smooth']] }], r.list); assert.equal(liveSegments(j.animations[id], r.list).length, 3); for (let t = 0; t <= 2; t += 0.05) near(at(j, t), at(a0, t), 0.6, `partida en ${t}`);
  r = curvedOps(j, id, [{ op: 'keys', id, bone: 'a', channel: R, keys: [[0, [0, 0, 0], 'step']] }], r.list); assert.ok(!liveSegments(j.animations[id], r.list).some((s) => s.from === 0)); near(at(j, 0.5), [0, 0, 0], 1e-9, 'salto');
  assert.equal(readSegments([{ bone: 'a' }, null, ...r.list]).length, r.list.length);
  // Si alguien retoca las claves a mano, los tiradores dejan de valer
  const s = liveSegments(j.animations[id], r.list)[0], k = ks(j).find((x) => x.t > s.from && x.t < s.to); A.animOps(j, [{ op: 'keys', id, bone: 'a', channel: R, keys: [[k.t, [99, 0, 0]]] }]); assert.ok(!liveSegments(j.animations[id], r.list).includes(s));
  assert.throws(() => curvedOps(make([0, ['math.sin(1)', 0, 0]], [1, [0, 0, 0]]), id, [{ op: 'bezier', id, bone: 'a', channel: R, time: 0 }], []), /expresión/);
  const z = make([0, [0, 0, 0]], [1, [10, 0, 0]]); assert.match(A.animOps(z, [{ op: 'bezier', id, bone: 'a', channel: R, time: 0, out: [[0.9, 0], [0.3, 0], [0.3, 0]] }]).join(), /error máximo/); assert.ok(at(z, 0.4)[0] < 4);
});

const cube = (o, s) => ({ origin: o, size: s, uv: [0, 0] });
const legs = (k = 1, names = ['body', 'left_leg', 'left_foot']) => { const g = G.pickGeo(G.newGeo('geometry.t')); g.bones = [{ name: names[0], pivot: [0, 12 * k, 0], cubes: [cube([-4 * k, 12 * k, -2 * k], [8 * k, 12 * k, 4 * k])] }, { name: names[1], parent: names[0], pivot: [2 * k, 12 * k, 0], cubes: [cube([0, 6 * k, -2 * k], [4 * k, 6 * k, 4 * k])] }, { name: names[2], parent: names[1], pivot: [2 * k, 6 * k, 0], cubes: [cube([0, 0, -2 * k], [4 * k, 6 * k, 4 * k])] }]; return g; };
test('sujetar un pie mientras el cuerpo baja y no hundirlo en el suelo', () => {
  const g = legs(), j = A.newAnimations(), foot = g.bones[2], tip = (t) => tipAt(g, foot, (n) => A.poseOf(j.animations[id], n, t));
  A.animOps(j, [{ op: 'create', id, length: 1 }, { op: 'keys', id, bone: 'body', channel: 'position', keys: [[0, [0, 0, 0], 'smooth'], [0.5, [0, -4, 2], 'smooth'], [1, [0, 0, 0], 'smooth']] }]);
  assert.ok(tip(0.5)[1] < -3); const twin = structuredClone(j);
  A.animOps(j, [{ op: 'pin', id, bone: 'left_foot', geo: g }]); for (let t = 0; t <= 1; t += 0.05) near(tip(t), [2, 0, 0], 0.35, `pie en ${t}`);
  const u = structuredClone(twin); A.animOps(u, [{ op: 'ground', id, bones: ['left_foot'], geo: g }]); for (let t = 0; t <= 1; t += 0.05) assert.ok(tipAt(g, foot, (n) => A.poseOf(u.animations[id], n, t))[1] > -0.35);
  assert.match(A.animOps(u, [{ op: 'ground', id, bones: ['left_foot'], geo: g, height: -5 }]).join(), /Ningún pie/);
});
test('la guía orienta la rodilla', () => {
  const g = legs(), j = A.newAnimations(); A.animOps(j, [{ op: 'create', id, length: 1 }]);
  for (const pole of [[20, 6, 0], [-20, 6, 0], [2, 6, 20], [2, 6, -20]]) {
    A.animOps(j, [{ op: 'ik', id, bone: 'left_foot', target: [2, 4, 0], time: 0, geo: g, pole }]); const p = (n) => A.poseOf(j.animations[id], n, 0), knee = tipAt(g, { ...g.bones[1], cubes: [cube([2, 6, 0], [0, 6, 0])] }, p);
    near(tipAt(g, g.bones[2], p), [2, 4, 0], 0.05, 'llega al sitio'); const d = [knee[0] - 2, knee[2]], e = [pole[0] - 2, pole[2]]; assert.ok((d[0] * e[0] + d[1] * e[1]) / (Math.hypot(...d) * Math.hypot(...e)) > 0.99, `rodilla ${knee} hacia ${pole}`);
  }
});
test('llevar una animación a otro esqueleto', () => {
  const a = legs(), b = legs(2, ['Torso', 'pierna_izq', 'pie_izq']); b.bones[1].rotation = [0, 0, 20];
  assert.deepEqual(matchBones(a, b), { body: 'Torso', left_leg: 'pierna_izq', left_foot: 'pie_izq' }); assert.deepEqual(matchBones({ bones: [{ name: 'LeftArm' }, { name: 'raro' }] }, { bones: [{ name: 'arm_left' }, { name: 'cosa' }] }), { LeftArm: 'arm_left' });
  const src = { loop: true, animation_length: 1, anim_time_update: 'q.anim_time', bones: { body: { position: { '0.0': [0, 1, 0], '1.0': [0, 'math.sin(1)', 0] } }, left_leg: { rotation: { '0.0': [0, 0, 0], '1.0': [40, 0, 0] } }, sobra: { rotation: [1, 0, 0] } } };
  const r = retarget(src, matchBones(a, b), a, b); assert.deepEqual(r.lost, ['sobra']); assert.equal(r.scale, 2); assert.equal(r.anim.anim_time_update, 'q.anim_time'); assert.deepEqual(r.anim.bones.Torso.position['0.0'], [0, 2, 0]); assert.equal(r.anim.bones.Torso.position['1.0'][1], '(math.sin(1)) * 2');
  // El giro respecto al reposo es el mismo en el espacio del padre
  const end = A.keysOf(r.anim.bones.pierna_izq.rotation).at(-1).post, m = G.mulM(G.rotM(G.vec([0, 0, 20]).map((x, i) => x + end[i])), G.rotM([0, 0, -20])), want = G.rotM([40, 0, 0]); m.forEach((x, i) => assert.ok(Math.abs(x - want[i]) < 1e-3));
  assert.deepEqual(retargetPose({ left_leg: { position: [1, 0, 0] }, nada: { scale: [2, 2, 2] } }, a.bones, legs(2)), { pose: { left_leg: { position: [2, 0, 0] } }, lost: ['nada'] });
  const j = A.newAnimations(); j.animations['animation.o'] = src; assert.match(A.animOps(j, [{ op: 'retarget', id, from: 'animation.o', geo: b, source: a }]).join(), /Huesos traídos: 2; sin pareja: sobra/);
});
test('limpiar claves sin cambiar el movimiento, también en curvas suaves', () => {
  const l = Array.from({ length: 41 }, (_, i) => [i / 20, [Math.sin(i / 6) * 30, i, 0], 'smooth']), j = make(...l), was = structuredClone(j); A.animOps(j, [{ op: 'keys', id, bone: 'q', channel: R, keys: [[0, [0, 0, 0]], [1, [0, 0, 0]]] }, { op: 'keys', id, bone: 'f', channel: 'position', keys: [[0, [1, 2, 3]], [1, [1, 2, 3]]] }]);
  const text = A.animOps(j, [{ op: 'optimize', id, tolerance: 0.6 }]).join(); assert.match(text, /claves menos; diferencia máxima 0\.\d/); assert.ok(ks(j).length < 25, String(ks(j).length)); for (let t = 0; t <= 2; t += 0.013) near(at(j, t), at(was, t), 0.6, `t=${t}`); assert.equal(j.animations[id].bones.q, undefined); assert.equal(ks(j, 'f', 'position').length, 1);
  const z = make(...Array.from({ length: 41 }, (_, i) => [i / 20, [i < 20 ? i : 40 - i, 0, 0]])), y = structuredClone(z); A.animOps(z, [{ op: 'optimize', id }]); assert.deepEqual(ks(z).map((k) => k.t), [0, 1, 2]); for (let t = 0; t <= 2; t += 0.013) near(at(z, t), at(y, t), 1e-3);
});
test('sonidos y partículas: varios en el mismo momento, mover y conservar lo suyo', () => {
  const j = make([0, [0, 0, 0]]), a = j.animations[id]; a.particle_effects = { '0.50': { effect: 'chispa', locator: 'p', pre_effect_script: 'v.x=1;', bind_to_actor: false } };
  A.animOps(j, [{ op: 'effect', id, kind: 'particle', time: 0.5, value: 'fuego', locator: 'q', index: 0 }]); assert.deepEqual(j.animations[id].particle_effects['0.50'], { effect: 'fuego', locator: 'q', pre_effect_script: 'v.x=1;', bind_to_actor: false });
  A.animOps(j, [{ op: 'effect', id, kind: 'particle', time: 0.5, value: 'humo', add: true }, { op: 'effect', id, kind: 'sound', time: 0.2, value: 'paso' }, { op: 'move_effect', id, kind: 'sound', time: 0.2, to: 1 }]); assert.equal(j.animations[id].particle_effects['0.50'].length, 2); assert.deepEqual(Object.keys(j.animations[id].sound_effects), ['1.0']);
  A.animOps(j, [{ op: 'effect', id, kind: 'particle', time: 0.5, value: null, index: 0 }]); assert.deepEqual(j.animations[id].particle_effects['0.50'], { effect: 'humo' }); A.animOps(j, [{ op: 'effect', id, kind: 'particle', time: 0.5, value: null }]); assert.equal(j.animations[id].particle_effects, undefined);
});
