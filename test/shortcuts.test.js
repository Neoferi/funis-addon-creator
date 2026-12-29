/** Atajos configurables: traducir, detectar choques y no estorbar al escribir. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { SHORTCUTS, SCOPES, comboOf, eventOf, translate, refuse, cleanKeys, cleanLook, retitle, showCombo, validCombo } from '../src/shared/shortcuts.js';

const ev = (key, o = {}) => ({ key, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...o });
test('los atajos originales no chocan entre sí y se pueden escribir y leer', () => {
  assert.equal(new Set(SHORTCUTS.map((s) => s.id)).size, SHORTCUTS.length);
  for (const s of SHORTCUTS) { assert.ok(s.in.every((x) => SCOPES[x]), s.id); assert.ok(validCombo(s.def), s.def); assert.equal(refuse(s.id, s.def, {}), null, s.id); assert.equal(comboOf(eventOf(s.def)), s.def); }
  assert.equal(comboOf(ev('s', { ctrlKey: true, shiftKey: true })), 'Ctrl+Shift+S'); assert.equal(comboOf(ev('+', { ctrlKey: true, shiftKey: true })), 'Ctrl++'); assert.equal(comboOf(ev('Control', { ctrlKey: true })), ''); assert.equal(comboOf(ev(' ')), 'Space');
});
test('un atajo cambiado se traduce al original, y el original deja de valer', () => {
  const keys = { save: 'Ctrl+G', t_move: 'W', knife: '' }, base = ['global', 'debug'], edit = [...base, 'visual', 'view', 'edit'];
  assert.deepEqual(['Ctrl+G', 'Ctrl+S', 'Ctrl+P', ''].map((c) => translate(c, base, keys)), ['Ctrl+S', '', null, null]);
  assert.deepEqual(['W', 'V', 'K', 'S'].map((c) => translate(c, edit, keys)), ['V', '', '', null]);
  assert.equal(translate('W', base, keys), null, 'al escribir, una tecla suelta no es un atajo'); assert.equal(translate('W', [...base, 'visual', 'image'], keys), null, 'en otro editor sigue siendo suya');
  // Dos que se intercambian
  const swap = { t_move: 'R', t_rotate: 'V' }; assert.deepEqual(['R', 'V'].map((c) => translate(c, edit, swap)), ['V', 'R']); assert.deepEqual(cleanKeys(swap), swap);
});
test('avisa de los choques y de lo que no dejaría usar el programa', () => {
  assert.match(refuse('save', 'Ctrl+P', {}), /Ir a archivo/); assert.match(refuse('t_move', 'R', {}), /Girar/); assert.equal(refuse('t_move', 'B', {}), null, 'el pincel vive en otro modo'); assert.equal(refuse('save', 'Ctrl+P', { open_file: 'Ctrl+J' }), null);
  assert.match(refuse('save', 'G', {}), /no dejaría escribir/); assert.match(refuse('t_move', 'Tab', {}), /moverse/); assert.ok(refuse('save', 'Ctrl+Loquesea', {})); assert.ok(refuse('no', 'A', {}));
});
test('unos ajustes rotos o de otra versión se limpian', () => {
  assert.deepEqual(cleanKeys({ save: 'Ctrl+S', nada: 'Q', t_move: 5, t_rotate: 'V', undo: '<b>', redo: 'Ctrl+U' }), { redo: 'Ctrl+U' }); assert.deepEqual([cleanKeys(null), cleanKeys([])], [{}, {}]); assert.deepEqual(cleanLook({ zoom: 900, contrast: 1 }), { zoom: 100, contrast: 'auto' });
});
test('las ayudas enseñan el atajo de verdad', () => {
  assert.equal(retitle('Deshacer (Ctrl+Z)', { undo: 'Ctrl+U' }), 'Deshacer (Ctrl+U)'); assert.equal(retitle('Eliminar (Supr)', { remove: '' }), 'Eliminar'); assert.equal(retitle('Mover (V)', { t_move: 'W' }), 'Mover (W)'); assert.equal(retitle('Deshacer (Ctrl+Z)', {}), 'Deshacer (Ctrl+Z)'); assert.equal(retitle('Algo (V)', { t_move: 'W' }), 'Algo (V)'); assert.equal(showCombo('Ctrl+Delete'), 'Ctrl+Supr');
});
