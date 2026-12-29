/** Ayuda y guía del primer addon. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { STEPS, begin, restore, advance } from '../src/shared/firstaddon.js';
import { topics, findTopics, topicFor } from '../src/shared/help.js';
import { SHORTCUTS } from '../src/shared/shortcuts.js';

test('la guía avanza solo cuando el paso se ha hecho de verdad', () => {
  let s = begin(['entities/viejo.json', 'manifest.json']); assert.equal(advance(s, { files: ['entities/viejo.json', 'items/a.json'] }), s); assert.equal(advance(s, { saved: 'textures/a.png' }), s);
  s = advance(s, { files: ['entities/viejo.json', 'entities/mi_bicho.json'] }); assert.deepEqual([STEPS[s.step].id, s.entity], ['paint', 'entities/mi_bicho.json']);
  assert.equal(advance(s, { saved: 'entities/mi_bicho.json' }), s); s = advance(s, { saved: 'textures/entity/mi_bicho.png' }); assert.equal(advance(s, { saved: 'entities/viejo.json' }), s, 'tiene que ser su criatura'); s = advance(s, { saved: 'entities/mi_bicho.json' });
  assert.equal(advance(s, { checked: 2 }), s, 'con errores no pasa'); s = advance(s, { checked: 0 }); assert.equal(STEPS[s.step].id, 'play'); s = advance(s, { skip: true }); assert.equal(s.done, true); assert.equal(advance(s, { skip: true }), s);
});
test('un avance guardado roto empieza de cero', () => { for (const v of [null, 5, {}, { step: 9, before: [] }, { step: 1 }]) assert.equal(restore(v), null); const s = begin([]); assert.deepEqual(restore(JSON.parse(JSON.stringify(s))), s); });
test('la ayuda nombra atajos que existen, se busca sin tildes y se abre donde toca', () => {
  const asked = [], l = topics((id) => { asked.push(id); return 'X'; }); assert.ok(asked.length > 15); for (const id of asked) assert.ok(SHORTCUTS.some((s) => s.id === id), id);
  assert.equal(new Set(l.map((t) => t.id)).size, l.length); assert.equal(findTopics(l, 'particulas')[0].id, 'particles'); assert.equal(findTopics(l, 'zzz').length, 0); assert.equal(findTopics(l, '').length, l.length); assert.deepEqual(['home', 'edit', 'paint', 'nada'].map((w) => topicFor(l, w)), ['start', 'model', 'paint', 'start']); for (const t of l) assert.ok(!t.go || t.act, t.id);
});
