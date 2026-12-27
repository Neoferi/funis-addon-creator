/** Materiales, patrones de huesos y controladores de animación. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/shared/materials.js';
import * as C from '../src/shared/controllers.js';
import { MolangContext } from '../src/shared/molang.js';

test('materiales: se deducen del nombre y del archivo .material', () => {
  assert.equal(M.classify('entity_alphatest').mode, 'cut'); assert.equal(M.classify('entity').mode, 'opaque'); assert.equal(M.classify('entity_alphablend').mode, 'blend');
  assert.equal(M.classify('entity_emissive_alpha').emissive, 'alpha'); assert.equal(M.classify('spider').emissive, 'color'); assert.ok(M.classify('charged_creeper').add);
  const own = M.readMaterials([{ materials: { version: '1.0.0', 'brillo:entity_alphatest': { '+states': ['Blending'], blendDst: 'One' }, 'hijo:brillo': { '-states': ['Blending'], blendDst: 'Zero' }, 'a:b': {}, 'b:a': {} } }, null]);
  assert.deepEqual([M.materialOf('brillo', own).mode, M.materialOf('brillo', own).add], ['blend', true]);
  assert.deepEqual([M.materialOf('hijo', own).mode, M.materialOf('hijo', own).add], ['cut', false]);
  assert.ok(M.materialOf('a', own).mode, 'una herencia en círculo no bloquea');
});
test('patrones de huesos: comodines y ningún bloqueo', () => {
  for (const [p, n, r] of [['*', 'x', true], ['*', '', true], ['leg*', 'Leg0', true], ['leg*', 'arm', false], ['*arm', 'left_arm', true], ['*a*b', 'xaxb', true], ['*a*b', 'xaxbx', false], ['a.b', 'axb', false], ['body', 'body2', false]]) assert.equal(M.matches(p, n), r, p + ' ' + n);
  const t = performance.now();
  assert.equal(M.matches('*a'.repeat(200) + 'b', 'a'.repeat(5000)), false);
  assert.ok(performance.now() - t < 500);
});
test('controladores: cambios, revisión y simulación', () => {
  let d = { initial_state: 'reposo', states: { reposo: { transitions: [{ andar: 'q.modified_move_speed > 0.1' }] }, andar: { on_entry: ['v.x = 1;'], transitions: [{ reposo: 'q.modified_move_speed <= 0.1' }] }, solo: {} } };
  assert.equal(C.checkController(d).length, 1);
  assert.equal(new C.StateRun(d).name, 'reposo');
  const ctx = new MolangContext(), run = new C.StateRun({ states: { default: { transitions: [{ b: '1' }, { c: '1' }] }, b: { on_entry: ['x'], transitions: [{ falta: '1' }] }, c: {} } });
  assert.equal(run.name, 'default'); assert.equal(run.step(0.05, ctx), true); assert.equal(run.name, 'b');
  assert.deepEqual(run.log[0].entry, ['x']); assert.equal(run.step(0.05, ctx), false);
  const e = C.editController(d, 'rename', { name: 'andar', to: 'caminar' });
  assert.deepEqual(Object.keys(e.states), ['reposo', 'caminar', 'solo']); assert.ok('caminar' in e.states.reposo.transitions[0]); assert.ok('andar' in d.states, 'no toca el original');
  d = C.editController(e, 'remove', { name: 'reposo' });
  assert.equal(d.initial_state, 'caminar'); assert.equal(d.states.caminar.transitions, undefined);
  assert.throws(() => C.editController(e, 'add', { name: 'solo' })); assert.throws(() => C.editController(e, 'add', { name: 'con espacio' }));
});
