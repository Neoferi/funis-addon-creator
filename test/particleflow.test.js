import test from 'node:test';
import assert from 'node:assert/strict';
import { steps, flow, renameVar, sample, seeded, notes, uses } from '../src/shared/particleflow.js';
import { quick, readQuick, MOVES, TIMES, PHYSICS, SPRITES } from '../src/shared/particlequick.js';
import { ParticleSystem, compileEffect } from '../src/shared/particles.js';
import { drawTexture } from '../src/shared/particletex.js';
const fx = (c, more = {}) => ({ format_version: '1.10.0', particle_effect: { description: { identifier: 'a:b', basic_render_parameters: { material: 'particles_alpha', texture: 'textures/x' } }, components: Object.fromEntries(Object.entries({ emitter_rate_steady: { spawn_rate: 20, max_particles: 50 }, emitter_lifetime_looping: { active_time: 1 }, emitter_shape_point: {}, particle_lifetime_expression: { max_lifetime: 'math.random(1, 2)' }, particle_appearance_billboard: { size: [0.1, 0.1] }, ...c }).map(([k, v]) => ['minecraft:' + k, v])), ...more } });
const apply = (j, l) => { const o = structuredClone(j); for (const [p, v] of l) { let a = o; for (const k of p.slice(0, -1)) a = a[k] ??= {}; if (v === undefined) delete a[p.at(-1)]; else a[p.at(-1)] = v; } return o; };

test('orden de cálculo y variables', () => {
  const j = fx({ emitter_initialization: { creation_expression: 'v.a = 1; v.b = v.a * 2;' }, particle_initialization: { per_render_expression: 'v.t = v.particle_age;' }, particle_appearance_billboard: { size: ['v.b', 'v.t + v.fuera'] } }), l = steps(j);
  assert.equal(l[0].path.at(-1), 'creation_expression'); assert.deepEqual(l.map((x) => x.phase).filter((x, i, a) => x !== a[i - 1]), ['setup', 'emitter', 'spawn', 'render']);
  const f = Object.fromEntries(flow(j).map((x) => [x.name, x])); assert.equal(f['variable.b'].set.length, 1); assert.equal(f['variable.b'].read.length, 1); assert.ok(f['variable.fuera'].given); assert.ok(!f['variable.t'].late);
  assert.deepEqual([...uses('v.a == 1 ? v.b : 2').set], []); assert.ok(flow(fx({ emitter_rate_steady: { spawn_rate: 'v.z', max_particles: 9 }, particle_initialization: { per_update_expression: 'v.z = 3;' } }))[0].late);
});
test('cambiar el nombre de una variable llega a todas partes', () => {
  const j = fx({ particle_initial_speed: 'v.tam * 2 + v.tamano' }, { curves: { 'variable.tam': { type: 'linear', input: 'v.particle_age', nodes: [0, 1] } }, events: { e: { expression: 'variable.tam = 2;' } } }), k = apply(j, renameVar(j, 'variable.tam', 'v.grande'));
  assert.equal(k.particle_effect.components['minecraft:particle_initial_speed'], 'v.grande * 2 + v.tamano'); assert.ok(k.particle_effect.curves['variable.grande']); assert.equal(k.particle_effect.events.e.expression, 'variable.grande = 2;'); assert.throws(() => renameVar(j, 'v.tam', '1x'));
});
test('la gráfica sale de la simulación y es repetible', () => {
  const j = fx({}), a = sample(j, 'v.particle_age / v.particle_lifetime'), b = sample(j, 'v.particle_age / v.particle_lifetime'); assert.ok(a.length >= 5); assert.deepEqual(a, b); assert.ok(a.every((l) => l.every(([, v], i) => v >= 0 && v <= 1.01 && (!i || v > l[i - 1][1]))));
  assert.equal(sample(j, 'v.emitter_age', { emitter: true }).length, 1);
});
test('volver a un segundo da exactamente lo mismo', () => {
  const run = (t) => { const s = new ParticleSystem(); s.setEffect(compileEffect(fx({ particle_initial_speed: 'math.random(1, 3)', emitter_shape_sphere: { radius: 1 } }))); s.seek(t, seeded(42)); return JSON.stringify(s.emitters.map((e) => e.particles.map((p) => [p.pos, p.life]))); };
  assert.equal(run(1.5), run(1.5)); assert.notEqual(run(1.5), run(0.5));
});
test('configuración rápida: cada botón da un efecto que funciona y queda marcado', () => {
  for (const [what, list] of [['move', MOVES], ['time', TIMES], ['physics', PHYSICS]]) for (const [id] of list) { const k = apply(fx({}), quick(fx({}), what, id)); assert.equal(readQuick(k)[what], id, what + ' ' + id); const s = new ParticleSystem(); s.setEffect(compileEffect(k)); s.advance(0.5); assert.ok(s.count > 0, id); }
  for (const [what, v] of [['amount', 40], ['life', 3], ['speed', 5], ['size', 0.4]]) assert.equal(readQuick(apply(fx({}), quick(fx({}), what, v)))[what], v); const more = apply(fx({}), quick(fx({}), 'amount', 100)); assert.ok(more.particle_effect.components['minecraft:emitter_rate_steady'].max_particles >= 100, 'sube el máximo si hace falta');
  assert.equal(readQuick(apply(fx({}), quick(fx({}), 'spin', true))).spin, true); assert.equal(readQuick(apply(fx({}), quick(fx({}), 'glow', false))).glow, false);
});
test('los dibujos rápidos se pueden pintar y no salen vacíos', () => { for (const [id, , o] of SPRITES) { const r = drawTexture(o), d = (r.data ? r : r.img).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 20; assert.ok(n > 8, id); } });
test('avisos propios', () => { assert.ok(notes(fx({ particle_lifetime_expression: undefined })).some((x) => x.level === 'warn' && /vida/.test(x.message))); assert.ok(notes(fx({ emitter_local_space: { rotation: true } })).some((x) => /rotación/.test(x.message))); assert.ok(notes(fx({})).every((x) => x.level === 'note')); });
