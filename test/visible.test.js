/** Ocultar piezas: nunca cambia el modelo y lo oculto sigue a su pieza. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../src/shared/visible.js';
import * as G from '../src/shared/geo.js';
import { toBbmodel, fromBbmodel } from '../src/shared/bbmodel.js';
import { emptyWork, readWork, printWork, renameWork, isEmpty } from '../src/shared/workfile.js';

const c = (x, y = 0) => ({ origin: [x, y, 0], size: [2, 2, 2], uv: [0, 0] });
const make = () => { const j = G.newGeo('geometry.p', 32, 32), g = G.pickGeo(j); g.bones = [{ name: 'root', pivot: [0, 0, 0] }, { name: 'body', parent: 'root', pivot: [0, 0, 0], cubes: [c(0), c(4), c(8)] }, { name: 'head', parent: 'body', pivot: [0, 4, 0], cubes: [c(0, 6)] }, { name: 'vacio', parent: 'root', pivot: [0, 0, 0] }]; return { j, g }; };
const kept = (g, hidden, ops, only = new Set()) => V.keeping(g, { hidden, only }, () => G.applyOps(g, ops));

test('un hueso oculta también lo de dentro y se sabe si está a medias', () => {
  const { g } = make(), h = V.keysOf(g, [{ bone: 'body', index: null }]);
  assert.deepEqual([...h].sort(), ['body', 'body\n0', 'body\n1', 'body\n2', 'head', 'head\n0'].sort());
  const st = V.statesOf(g, h); assert.equal(st.get('body'), 'off'); assert.equal(st.get('head'), 'off'); assert.equal(st.get('root'), 'off'); assert.equal(st.get('vacio'), 'on'); assert.equal(V.countHidden(g, h), 4);
  const one = V.statesOf(g, new Set(['body\n1'])); assert.equal(one.get('body'), 'mixed'); assert.equal(one.get('root'), 'mixed'); assert.equal(one.get('head'), 'on');
});
test('lo que queda fuera de la selección no incluye huesos vacíos', () => { const { g } = make(); assert.deepEqual(V.othersOf(g, [{ bone: 'head', index: null }]).sort(), ['body', 'body\n0', 'body\n1', 'body\n2']); });
test('lo oculto sigue a su cubo al borrar, mover y dar la vuelta, y no deja nada en el modelo', () => {
  const { j, g } = make(); let r = kept(g, new Set(['body\n2']), [{ op: 'remove_cube', bone: 'body', index: 0 }], new Set(['body\n2']));
  assert.deepEqual([...r.hidden], ['body\n1']); assert.deepEqual([...r.only], ['body\n1']);
  r = kept(g, r.hidden, [{ op: 'move_cube', bone: 'body', index: 1, to: 'head' }]); assert.deepEqual([...r.hidden], ['head\n1']);
  assert.ok(!JSON.stringify(j).includes('__oculto'));
  assert.throws(() => kept(g, r.hidden, [{ op: 'remove_cube', bone: 'nadie', index: 0 }])); assert.ok(!JSON.stringify(j).includes('__oculto'), 'tampoco cuando algo falla');
});
test('se guarda en el archivo de trabajo y encuentra la pieza aunque cambie de número', () => {
  const { g } = make(), w = emptyWork(); w.hidden = V.toItems(g, new Set(['body\n2', 'head']), new Set(['body\n2'])); assert.ok(!isEmpty(w));
  const back = readWork(JSON.parse(printWork(w))); g.bones[1].cubes.shift(); const r = V.fromItems(g, back.hidden);
  assert.deepEqual([...r.hidden].sort(), ['body\n1', 'head']); assert.deepEqual([...r.only], ['body\n1']);
  renameWork(back, { body: 'tronco' }); assert.equal(back.hidden.find((x) => x.index != null).bone, 'tronco');
});
test('.bbmodel: visibility va y vuelve', () => {
  const { j, g } = make(), h = new Set(['body\n1', ...V.keysOf(g, [{ bone: 'head', index: null }])]), b = toBbmodel(g, null, 'p', { hidden: h }), bb = typeof b === 'string' ? JSON.parse(b) : b;
  assert.deepEqual(bb.elements.map((e) => e.visibility), [true, false, true, false]);
  const r = fromBbmodel(bb, 'geometry.p'), g2 = G.pickGeo(r.geo), k = new Set(r.hidden.map((x) => V.keyOf(x.bone, x.index))); assert.ok(k.has('body\n1') && k.has('head\n0') && !k.has('body\n0') && !k.has('body\n2'));
  assert.equal(g2.bones.reduce((n, x) => n + G.cubesOf(x).length, 0), 4, 'vienen todas las piezas');
  assert.ok(!JSON.stringify(r.geo).includes('visibility')); assert.ok(j);
});

test('ocultar por nombre para una foto: huesos con lo suyo, piezas sueltas y errores con el más parecido', () => {
  const g = { bones: [{ name: 'body', cubes: [{ size: [1, 1, 1] }, { size: [1, 1, 1] }] }, { name: 'head', parent: 'body', cubes: [{ size: [1, 1, 1] }] }, { name: 'jaw', parent: 'head', cubes: [{ size: [1, 1, 1] }] }] };
  const off = (o) => [...V.hider(o).keys(g)].filter((k) => k.includes('\n')).map((k) => k.replace('\n', '')).sort();
  assert.equal(V.hider({}), null); assert.equal(V.hider({ hide: [], only: [] }), null);
  assert.deepEqual(off({ hide: ['HEAD'] }), ['head0', 'jaw0']); assert.deepEqual(off({ hide: ['body[1]'] }), ['body1']); assert.deepEqual(off({ only: ['head'] }), ['body0', 'body1']); assert.deepEqual(off({ only: ['head'], hide: ['jaw'] }), ['body0', 'body1', 'jaw0']);
  assert.throws(() => V.hider({ hide: ['haed'] }).check([g]), /No existe el hueso «haed». ¿Querías decir «head»\?/); assert.throws(() => V.hider({ only: ['body[2]'] }).check([g]), /«body» tiene 2, de body\[0\] a body\[1\]/); assert.throws(() => V.hider({ only: ['jaw[3]'] }).check([g]), /tiene una: jaw\[0\]/);
  V.hider({ hide: ['head', 'jaw[0]'] }).check([{ bones: [{ name: 'otra', cubes: [] }] }, g]);
});
