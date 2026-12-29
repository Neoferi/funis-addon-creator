import test from 'node:test';
import assert from 'node:assert/strict';
import { clipsOf, addHold, splitSlot, shiftPose, mirrorPose, fixedOf } from '../src/shared/holdpose.js';

const att = (anims = {}, animate = []) => ({ format_version: '1.10.0', 'minecraft:attachable': { description: { identifier: 'demo:hacha', animations: anims, scripts: { animate } } } });
const both = () => att({ f: 'animation.h.first', t: 'animation.h.third' }, [{ f: 'context.is_first_person == 1.0' }, { t: 'context.is_first_person == 0.0' }]);

test('sabe qué postura se ve en cada vista y en cada mano', () => {
  const on = (a, o) => clipsOf(a, o).filter((x) => x.on).map((x) => x.key);
  assert.deepEqual(on(both(), { first: true, slot: 'main_hand' }), ['f']); assert.deepEqual(on(both(), { first: false, slot: 'off_hand' }), ['t']);
  const s = att({ a: 'x' }, [{ a: "context.item_slot == 'off_hand'" }]); assert.deepEqual(on(s, { first: false, slot: 'off_hand' }), ['a']); assert.deepEqual(on(s, { first: false, slot: 'main_hand' }), []);
  assert.deepEqual(on(att({ a: 'x' }, [{ a: 'esto no (es molang' }]), { first: true, slot: 'main_hand' }), []);
  assert.throws(() => clipsOf({}, { first: true, slot: 'head' }), /attachable/);
});
test('crear la postura de una vista no afecta a la otra', () => {
  const a = att(), j = { format_version: '1.10.0', animations: {} }, id = addHold(a, j, { first: false, slot: 'main_hand', bone: 'item' });
  assert.equal(clipsOf(a, { first: false, slot: 'main_hand' }).find((x) => x.on)?.id, id); assert.equal(clipsOf(a, { first: true, slot: 'main_hand' }).some((x) => x.on), false);
  const again = addHold(a, j, { first: false, slot: 'main_hand', bone: 'item' }); assert.notEqual(again, id); assert.equal(Object.keys(j.animations).length, 2);
});
test('separar la mano secundaria deja igual la principal', () => {
  const a = both(), j = { animations: { 'animation.h.third': { loop: true, bones: { item: { rotation: [80, 10, '5 * q.anim_time'], position: [1, 2, 3] } } } } }, before = JSON.stringify(j.animations['animation.h.third']);
  const id = splitSlot(a, j, { key: 't', first: false, slot: 'off_hand' }), on = (slot, first = false) => clipsOf(a, { first, slot }).filter((x) => x.on).map((x) => x.id);
  assert.deepEqual(on('main_hand'), ['animation.h.third']); assert.deepEqual(on('off_hand'), [id]); assert.deepEqual(on('off_hand', true), ['animation.h.first']);
  assert.equal(JSON.stringify(j.animations['animation.h.third']), before); assert.deepEqual(j.animations[id].bones.item, { rotation: [80, -10, '-(5 * q.anim_time)'], position: [-1, 2, 3] });
  assert.deepEqual(mirrorPose(mirrorPose({ bones: { a: { rotation: { '0.0': [1, 2, 3], 1: { pre: [1, 1, 1], post: [2, 2, 2], lerp_mode: 'catmullrom' } } } } })), { bones: { a: { rotation: { '0.0': [1, 2, 3], 1: { pre: [1, 1, 1], post: [2, 2, 2], lerp_mode: 'catmullrom' } } } } });
});
test('mover suma al valor y conserva fotogramas y expresiones', () => {
  const j = { animations: { a: { bones: { Item: { rotation: [10, 'q.x', 0], position: { '0.0': [0, 0, 0], 0.5: { post: [1, 1, 1], lerp_mode: 'catmullrom' } }, scale: 2 } } } } };
  shiftPose(j, 'a', 'item', { rotation: [5, -3, 0], position: [1, 0, -1], scale: [1.5, 1, 1] });
  assert.deepEqual(j.animations.a.bones, { Item: { rotation: [15, '(q.x) - 3', 0], position: { '0.0': [1, 0, -1], 0.5: { post: [2, 1, 0], lerp_mode: 'catmullrom' } }, scale: [3, 2, 2] } });
  assert.equal(fixedOf(j, 'a', 'item', 'position'), null); assert.deepEqual(fixedOf(j, 'a', 'item', 'scale'), [3, 2, 2]); assert.deepEqual(fixedOf(j, 'a', 'otro', 'scale'), [1, 1, 1]);
  const same = JSON.stringify(j); shiftPose(j, 'a', 'item', { rotation: [0, 0, 0], scale: [1, 1, 1] }); assert.equal(JSON.stringify(j), same);
  assert.throws(() => shiftPose(j, 'z', 'item', {}), /No existe/);
});
