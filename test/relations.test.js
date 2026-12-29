/** Relaciones: de qué piezas está hecha una criatura, quién la nombra y qué se pierde sin ella. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { selfOf, usedBy, lossOf, renamable, renameProblem } from '../src/shared/relations.js';
const defs = [
  { id: 'BP', rel: 'entities/trol.json', entries: [['entity', 'a:trol'], ['family', 'trol'], ['event', 'a:enfadar']] }, { id: 'RP', rel: 'entity/trol.json', entries: [['clientEntity', 'a:trol']] }, { id: 'BP', rel: 'entities/orco.json', entries: [['entity', 'a:orco'], ['family', 'trol']] },
  { id: 'RP', rel: 'models/entity/trol.geo.json', entries: [['geometry', 'geometry.trol']] }, { id: 'BP', rel: 'loot_tables/trol.json', entries: [['lootTable', 'loot_tables/trol.json']] }, { id: 'RP', rel: 'textures/item_texture.json', entries: [['itemTexture', 'pan'], ['itemTexture', 'ajo']] },
];
test('una criatura es su comportamiento y su aspecto, pero no otra que comparte familia', () => {
  for (const q of [{ name: 'a:trol' }, { id: 'BP', rel: 'entities/trol.json' }, { id: 'RP', rel: 'entity/trol.json' }]) assert.deepEqual(selfOf(defs, q).map((x) => x.rel).sort(), ['entities/trol.json', 'entity/trol.json']);
  assert.deepEqual(selfOf(defs, { name: 'pan' })[0].names, [['itemTexture', 'pan']]); assert.deepEqual(selfOf(defs, { name: 'nada' }), []);
});
test('lo que usa sale de sus textos, sin contarse a sí misma', () => {
  const own = new Set(['BP/entities/trol.json', 'RP/entity/trol.json']), texts = [{ rel: 'entities/trol.json', text: '{"minecraft:loot":{"table":"loot_tables/trol.json"},"id":"a:trol"}' }, { rel: 'entity/trol.json', text: '{"geometry":{"default":"geometry.trol"}}' }];
  assert.deepEqual(usedBy(texts, defs, own).map((x) => x.rel), ['loot_tables/trol.json', 'models/entity/trol.geo.json']);
});
test('qué se pierde y qué nombres se aceptan', () => {
  assert.deepEqual(lossOf(['entity', 'family', 'entity']), ['No aparecerá ni se podrá invocar.']); assert.equal(renamable('a:trol'), 'ns'); assert.equal(renamable('geometry.trol'), 'dots'); assert.equal(renamable('pan'), null);
  assert.equal(renameProblem('a:trol', 'a:ogro'), null); assert.match(renameProblem('a:trol', 'geometry.ogro'), /misma forma/); assert.match(renameProblem('a:trol', 'minecraft:ogro'), /es del juego/); assert.match(renameProblem('a:trol', ''), /Escribe/);
});
