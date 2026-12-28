import test from 'node:test';
import assert from 'node:assert/strict';
import { nameFinder, renameText, renameNbt, editJson, matchPaths, diffText } from '../src/shared/bulk.js';
import { editStructure } from '../src/shared/structops.js';
import { Structure, readNbt } from '../src/shared/nbt.js';

const has = (n, t) => nameFinder(n).test(t);
test('un nombre se reconoce entero, no dentro de otro', () => {
  for (const t of ['"x:trol"', '@e[type=x:trol]', '+x:trol', 'entity.x:trol.name=Trol', 'item.spawn_egg.entity.x:trol.name', '"x:trol_spawn_egg"', "'x:trol'"]) assert.ok(has('x:trol', t), t);
  for (const t of ['"x:trol2"', '"x:trol_rey"', '"ax:trol"', '"x:trol-a"']) assert.ok(!has('x:trol', t), t);
  for (const t of ['"textures/a/b"', 'textures/a/b.png']) assert.ok(has('textures/a/b', t), t);
  for (const t of ['textures/a/b2', 'textures/a/b/c', 'x/textures/a/b', 'textures/a/b.old']) assert.ok(!has('textures/a/b', t), t);
  assert.ok(has('animation.trol.walk', '"animation.trol.walk"')); assert.ok(!has('animation.trol.walk', '"animation.trol.walk.fast"')); assert.ok(!has('trol', 'x:trol'));
});
test('renombrar en textos y estructuras', () => {
  assert.deepEqual(renameText('summon x:trol; x:trol2; entity.x:trol.name', 'x:trol', 'y:ogro'), { text: 'summon y:ogro; x:trol2; entity.y:ogro.name', n: 2 });
  const { bytes } = editStructure(null, [{ op: 'add_entity', id: 'x:trol', at: [1, 1, 1] }], { size: [3, 3, 3] }), r = renameNbt(bytes, 'x:trol', 'y:ogro');
  assert.equal(r.n, 2); const e = new Structure(readNbt(r.bytes)).entities[0]; assert.equal(e.get('identifier').v, 'y:ogro'); assert.equal(e.get('definitions').v.items[0], '+y:ogro');
  assert.equal(renameNbt(bytes, 'z:nada', 'q:q').bytes, bytes);
});
test('editar JSON por ruta conserva comentarios y formato', () => {
  const t = '{\n\t// vida\n\t"a": { "vida": 20, "l": [1, 2] },\n\t"b": { "vida": 10 }\n}\n';
  assert.equal(editJson(t, [{ set: 'a/vida', value: 30 }]).text, t.replace('20', '30')); assert.equal(editJson(t, [{ multiply: '*/vida', by: 2 }]).text, t.replace('20', '40').replace('10', '20'));
  assert.equal(editJson(t, [{ set: 'c/d', value: 1 }]).n, 0); assert.match(editJson(t, [{ set: 'b/c/d', value: 1, create: true }]).text, /"c": \{\s*"d": 1/); assert.equal(editJson(t, [{ delete: 'a/l' }]).text.includes('"l"'), false);
  assert.match(editJson(t, [{ rename_key: '*/vida', to: 'hp' }]).text, /"hp": 20[\s\S]*"hp": 10/); assert.equal(editJson(t, [{ set: 'a/vida', value: 1 }], { path: 'b/vida', equals: 11 }).n, 0); assert.equal(matchPaths({ a: [{ b: 1 }, { b: 2 }] }, 'a/*/b').length, 2);
  assert.throws(() => editJson(t, [{ rename_key: 'a/vida', to: 'l' }]), /Ya existe/);
});
test('las diferencias dicen qué líneas cambian', () => {
  const r = diffText('a\nb\nc\nd\ne', 'a\nB\nc\nd\ne\nf'); assert.deepEqual([r.added, r.removed], [2, 1]); assert.match(r.text, /- b\n\+ B/); assert.match(r.text, /\+ f/); assert.equal(diffText('x', 'x').text, '');
});
