/** Interfaces: diseño, plantillas, operaciones y archivos que se generan para el juego. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as U from '../src/shared/ui.js';
import { tryJsonc } from '../src/shared/jsonc.js';
import { SCRIPT_MARK } from '../src/shared/uiscript.js';

const MANIFEST = JSON.stringify({ format_version: 2, header: { name: 'x', uuid: 'a', version: [1, 0, 0], min_engine_version: [1, 21, 100] }, modules: [{ type: 'data', uuid: 'b', version: [1, 0, 0] }] }, null, 2) + '\n';
/** Pack en memoria. */
function disk(files = {}) {
  const m = new Map(Object.entries({ 'BP/manifest.json': MANIFEST, ...files }));
  const io = { read: async (p, r) => { const v = m.get(p + '/' + r); return v === undefined ? null : typeof v === 'string' ? v : ''; }, exists: (p, r) => m.has(p + '/' + r), uuid: () => '00000000-0000-4000-8000-000000000000' };
  return { m, build: async (list, o) => { const r = await U.buildUi(list, { ...io, ...o }); for (const w of r.writes) m.set(w.pack + '/' + w.path, w.data); return r; }, json: (k) => tryJsonc(m.get(k)) };
}
const all = () => Object.keys(U.TEMPLATES).map((k) => U.fromTemplate(k, { ns: 'demo', id: k }));

/** Ejecuta el script generado con un juego simulado. */
async function play(text, { answers = [], scores = {}, items = [] } = {}) {
  const log = [], titles = [], forms = [], events = {}, ticks = [], timers = [];
  const ev = (n) => ({ subscribe: (f) => { (events[n] ??= []).push(f); } });
  const inv = [...items];
  const box = { get size() { return Math.max(9, inv.length); }, getItem: (i) => (inv[i] ? { ...inv[i] } : undefined), setItem: (i, v) => { inv[i] = v; }, addItem: (v) => { const i = inv.findIndex((x) => !x); inv[i < 0 ? inv.length : i] = v; } };
  const player = { id: 'p1', typeId: 'minecraft:player', name: 'Ana "x"', level: 3, location: { x: 1.5, y: 64, z: -2.5 }, dimension: { spawnItem() {} }, getComponent: (n) => (n === 'minecraft:health' ? { currentValue: 10, effectiveMax: 20 } : { container: box }), sendMessage: (t) => log.push(t), runCommand: (c) => log.push('/' + c), onScreenDisplay: { setTitle: (t) => titles.push(t) } };
  const world = { getAllPlayers: () => [player], getTimeOfDay: () => 6000, scoreboard: { getObjective: (n) => (n in scores ? { getScore: () => scores[n], setScore: (_p, v) => { scores[n] = v; } } : undefined), addObjective: (n) => { scores[n] = 0; return world.scoreboard.getObjective(n); } }, afterEvents: { playerSpawn: ev('spawn'), playerLeave: ev('leave'), itemUse: ev('use') }, beforeEvents: { playerInteractWithEntity: ev('entity'), playerInteractWithBlock: ev('block') } };
  const system = { runTimeout: (f) => timers.push(f), runInterval: (f) => ticks.push(f), run: (f) => f(), afterEvents: { scriptEventReceive: ev('script') } };
  class Form { constructor() { this.buttons = []; this.fields = []; forms.push(this); } title(t) { this.t = t; return this; } body() { return this; } button(t) { this.buttons.push(t); return this; } textField(...a) { this.fields.push(a); } toggle(...a) { this.fields.push(a); } slider(...a) { this.fields.push(a); } dropdown(...a) { this.fields.push(a); } async show() { return answers.shift() ?? { canceled: true }; } }
  class ItemStack { constructor(typeId, amount) { if (!/:/.test(typeId)) throw new Error('no'); Object.assign(this, { typeId, amount, maxAmount: 64 }); } }
  const body = text.replace(/^import .*$/gm, '').replace('export const ui', 'const ui');
  const ui = new Function('world', 'system', 'ItemStack', 'ActionFormData', 'ModalFormData', 'console', body + '\nreturn ui;')(world, system, ItemStack, Form, Form, { warn: (t) => log.push('! ' + t), error: (t) => log.push('! ' + t) });
  return { ui, player, log, titles, forms, events, ticks, timers, scores, inv };
}

test('plantillas: todas son válidas, sin avisos graves y no cambian al normalizarlas', () => {
  const list = all(), screens = list.map((d) => ({ id: d.id, kind: d.kind }));
  for (const d of list) {
    assert.deepEqual(U.normalize(d), d, d.id);
    assert.deepEqual(U.parseDesign(U.printDesign(d)), d, d.id);
    const bad = U.checkDesign(d, { screens }).filter((x) => !/falta el comando|vacía/i.test(x.message));
    assert.deepEqual(bad, [], d.id);
  }
});

test('se generan todos los archivos, y volver a generarlos no cambia nada', async () => {
  const d = disk(), first = await d.build(all());
  assert.ok(first.writes.length > 10);
  for (const [k, v] of d.m) if (k.endsWith('.json')) assert.ok(tryJsonc(v), k);
  assert.deepEqual((await d.build(all())).writes, []);
  const defs = d.json('RP/ui/_ui_defs.json').ui_defs;
  assert.equal(new Set(defs).size, defs.length);
  for (const f of defs) assert.ok(d.m.has('RP/' + f), f);
  // Cada textura propia que se usa existe
  for (const f of defs) for (const [, t] of d.m.get('RP/' + f).matchAll(/"(textures\/ui\/fui_[^"]+)"/g)) assert.ok(d.m.has('RP/' + t + '.png'), t);
  const m = d.json('BP/manifest.json');
  assert.deepEqual(m.dependencies.map((x) => x.module_name), ['@minecraft/server', '@minecraft/server-ui']);
  assert.equal(m.modules[1].entry, 'scripts/main.js');
  assert.match(d.m.get('BP/scripts/main.js'), /^import "\.\/funis_ui\.js";/);
});

test('se respeta lo que ya había y al quitar las interfaces vuelve a quedar igual', async () => {
  const own = '{\n  // mío\n  "namespace": "server_form",\n  "long_form": {\n    "size": [300, 200]\n  }\n}\n', defs = '{\n  "ui_defs": [\n    "ui/mio.json"\n  ]\n}\n', main = '// mi script\nimport "./otro.js";\n';
  const d = disk({ 'RP/ui/server_form.json': own, 'RP/ui/_ui_defs.json': defs, 'BP/scripts/main.js': main });
  await d.build(all());
  assert.match(d.m.get('RP/ui/server_form.json'), /\/\/ mío/);
  assert.deepEqual(d.json('RP/ui/server_form.json').long_form.size, [300, 200]);
  assert.equal(d.json('RP/ui/_ui_defs.json').ui_defs[0], 'ui/mio.json');
  assert.ok(d.m.get('BP/scripts/main.js').endsWith(main));
  await d.build([]);
  assert.deepEqual(d.json('RP/ui/server_form.json'), tryJsonc(own));
  assert.deepEqual(d.json('RP/ui/_ui_defs.json'), tryJsonc(defs));
  assert.match(d.m.get('BP/scripts/funis_ui.js'), /SCREENS = \{\}/);
});

test('no se pisa un script ajeno ni se mezclan prefijos o identificadores repetidos', async () => {
  await assert.rejects(disk({ 'BP/scripts/funis_ui.js': 'mío' }).build(all()), /no lo creó/);
  const [a, b] = all();
  await assert.rejects(disk().build([a, { ...b, id: a.id }]), /identificador/);
  await assert.rejects(disk().build([a, { ...b, ns: 'otro' }]), /prefijo/);
  await assert.rejects(disk({ 'RP/ui/server_form.json': '{ roto' }).build(all()), /errores/);
});

test('los botones y los datos llevan el mismo orden en el JSON UI y en el script', async () => {
  const d = disk(), shop = U.fromTemplate('shop', { ns: 'demo', id: 'tienda' });
  await d.build([shop]);
  const ui = d.json('RP/ui/fui_demo/tienda.json'), text = JSON.stringify(ui), at = U.slots(shop).at;
  const controls = ui.main.controls.at(-1).content.controls;
  for (const [id, i] of at) { const [k, c] = Object.entries(controls.find((x) => Object.keys(x)[0].split('@')[0] === 'e_' + id))[0]; assert.equal(c.collection_index, i, k); }
  assert.ok(text.includes('fui:demo.tienda;'));
  const g = await play(d.m.get('BP/scripts/funis_ui.js'), { answers: [{ canceled: false, selection: 4 }], scores: { monedas: 150 } });
  await g.ui.open(g.player, 'tienda');
  assert.equal(g.forms[0].t, 'fui:demo.tienda;');
  assert.equal(g.forms[0].buttons.length, at.size);
  assert.equal(g.forms[0].buttons[at.get('saldo')], '150');
  assert.equal(g.scores.monedas, 50);
  assert.equal(g.inv.find(Boolean).typeId, 'minecraft:diamond');
  assert.equal(g.forms.length, 2, 'la tienda sigue abierta tras comprar');
  assert.equal(g.forms[1].buttons[at.get('saldo')], '50');
});

test('comprar sin dinero o con un objeto mal escrito no cobra; vender quita solo lo justo', async () => {
  const mk = (action) => U.uiOps(U.fromTemplate('blank', { ns: 'demo', id: 'a' }), [{ op: 'add', type: 'button', text: 'x', action }]);
  const go = async (action, o) => { const d = disk(); await d.build([mk(action)]); const g = await play(d.m.get('BP/scripts/funis_ui.js'), { answers: [{ canceled: false, selection: 0 }], ...o }); await g.ui.open(g.player, 'a'); return g; };
  const buy = { type: 'buy', item: 'minecraft:apple', amount: 100, price: 10, objective: 'm' };
  let g = await go(buy, { scores: { m: 9 } });
  assert.equal(g.scores.m, 9); assert.equal(g.inv.length, 0); assert.equal(g.log.length, 1);
  g = await go(buy, { scores: { m: 10 } });
  assert.deepEqual(g.inv.filter(Boolean).map((x) => x.amount), [64, 36]); assert.equal(g.scores.m, 0);
  g = await go({ ...buy, item: 'mal' }, { scores: { m: 10 } });
  assert.equal(g.scores.m, 10);
  const sell = { type: 'sell', item: 'minecraft:apple', amount: 5, price: 3, objective: 'm' }, apple = (amount) => ({ typeId: 'minecraft:apple', amount });
  g = await go(sell, { items: [apple(4)] });
  assert.equal(g.inv[0].amount, 4); assert.equal(g.scores.m, undefined);
  g = await go(sell, { items: [apple(4), apple(4)] });
  assert.equal(g.inv[0], undefined); assert.equal(g.inv[1].amount, 3); assert.equal(g.scores.m, 3);
});

test('formulario: las respuestas llegan al comando y no pueden cambiarlo', async () => {
  const d = disk(); await d.build([U.fromTemplate('form', { ns: 'demo', id: 'f' })]);
  const g = await play(d.m.get('BP/scripts/funis_ui.js'), { answers: [{ canceled: false, formValues: ['Pepe"\nop @a', 7, true] }] });
  await g.ui.open(g.player, 'f');
  assert.deepEqual(g.log, ['/say Pepeop a: 7']);
  assert.equal(g.forms[0].fields.length, 3);
});

test('HUD: manda un dato cada vez, con su clave, y solo cuando cambia', async () => {
  const d = disk(); await d.build([U.fromTemplate('hud', { ns: 'demo', id: 'h' })]);
  const g = await play(d.m.get('BP/scripts/funis_ui.js'), { scores: { monedas: 5 } });
  g.timers.forEach((f) => f());
  for (let i = 0; i < 10; i++) g.ticks[0]();
  assert.deepEqual(g.titles, ['fui:demo.h;ON', 'fui:demo.h.quien;Ana "x"', 'fui:demo.h.vida;ABCDEFGHIJ', 'fui:demo.h.saldo;5']);
  g.scores.monedas = 6; g.ticks[0](); g.ticks[0]();
  assert.equal(g.titles.at(-1), 'fui:demo.h.saldo;6'); assert.equal(g.titles.length, 5);
  g.ui.hide(g.player, 'h'); g.ticks[0]();
  assert.equal(g.titles.at(-1), 'fui:demo.h;OFF');
});

test('operaciones: todo o nada, y cada una hace lo suyo', () => {
  const d = U.fromTemplate('blank', { ns: 'demo', id: 'a' });
  assert.throws(() => U.uiOps(d, [{ op: 'add', type: 'text', id: 't' }, { op: 'remove', id: 'nada' }]), /Operación 2 \(remove\)/);
  assert.throws(() => U.uiOps(d, [{ op: 'constructor' }]), /desconocida/);
  assert.equal(d.elements.length, 2);
  let r = U.uiOps(d, [{ op: 'add', type: 'button', id: 'b', x: 10, y: 10, w: 40, h: 20 }, { op: 'duplicate', id: 'b', count: 3 }]);
  const ids = r.elements.slice(2).map((e) => e.id);
  assert.equal(ids.length, 4);
  r = U.uiOps(r, [{ op: 'grid', ids, columns: 2, gap: 5 }]);
  assert.deepEqual(r.elements.slice(2).map((e) => [e.x, e.y]), [[10, 10], [55, 10], [10, 35], [55, 35]]);
  r = U.uiOps(r, [{ op: 'align', id: 'b', to: 'right' }, { op: 'order', id: 'b', to: 'back' }, { op: 'set', id: 'b', rename: 'c', action: { type: 'command', command: 'say hola' } }]);
  assert.equal(r.elements[0].id, 'c'); assert.equal(r.elements[0].x, 200); assert.equal(r.elements[0].action.command, 'say hola');
  assert.equal(U.uiOps(r, [{ op: 'template', name: 'shop' }]).id, 'a');
});

test('HUD: al mover un elemento se engancha a la zona más cercana sin cambiar de sitio', () => {
  const d = U.normalize({ ns: 'a', id: 'a', kind: 'hud', elements: [{ type: 'panel', w: 50, h: 20 }] }), e = d.elements[0];
  for (const [x, y, a] of [[2, 3, 'top_left'], [215, 120, 'center'], [428, 248, 'bottom_right'], [430, 100, 'right_middle']]) { U.placeAt(d, e, x, y, 480, 270); assert.equal(e.anchor, a); assert.deepEqual(U.rectOf(d, e).slice(0, 2), [x, y]); }
});

test('el diseño se limpia: valores absurdos, tipos desconocidos e identificadores repetidos', () => {
  const d = U.normalize({ ns: 'a', id: 'a', kind: 'menu', size: [1e9, 'x'], elements: [{ type: 'text', id: 't', color: 'url(x)', scale: 99 }, { type: 'text', id: 't' }] });
  assert.deepEqual(d.size, [1000, 180]); assert.equal(d.elements[0].color, '#ffffff'); assert.equal(d.elements[0].scale, 6); assert.notEqual(d.elements[1].id, 't');
  assert.throws(() => U.normalize({ ns: 'a', id: 'a', kind: 'menu', elements: [{ type: 'constructor' }] }), /desconocido/);
  assert.throws(() => U.normalize({ ns: 'a', id: '../x', kind: 'menu' }), /identificador/);
  assert.ok(SCRIPT_MARK);
});
