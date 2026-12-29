/** JSON UI: contenedores y animaciones del diseñador, y lectura y cambios de archivos que ya existen. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as U from '../src/shared/ui.js';
import * as J from '../src/shared/jsonui.js';
import { tryJsonc } from '../src/shared/jsonc.js';

const btn = (id, o) => ({ type: 'button', id, w: 60, h: 20, text: id, ...o }), make = (elements, o) => U.normalize({ ns: 'demo', id: 'm', kind: 'menu', size: [240, 200], elements, ...o });
async function gen(d) { const r = await U.buildUi([d], { read: async (p, f) => (f === 'manifest.json' ? '{"format_version":2,"header":{},"modules":[]}' : null), exists: () => false }); return r.writes.filter((w) => /^ui\/fui_demo\/.*\.json$/.test(w.path)).map((w) => ({ rel: w.path, text: w.data })); }
/** Cajas de cada pieza tal como las coloca el JSON UI generado. */
async function boxes(d, W = 480, H = 270) { const ui = J.readUi(await gen(d)), t = J.place(J.treeOf(ui, 'ui/fui_demo/m.json', 'main'), W, H); return new Map([...J.walk(t)].filter((n) => /^e_/.test(n.name)).map((n) => [n.name.slice(2), n.rect])); }

test('contenedores: el juego coloca cada pieza donde la enseña el diseñador', async () => {
  for (const layout of ['stack', 'row', 'grid', 'scroll']) for (const align of ['left', 'center', 'right']) {
    const d = make([{ type: 'box', id: 'b', x: 10, y: 12, w: 200, h: 90, layout, align, gap: 5, columns: 2 }, btn('a', { in: 'b' }), btn('c', { in: 'b', w: 40, h: 14 }), { type: 'box', id: 'n', in: 'b', layout: 'row', w: 80, h: 16, gap: 2 }, btn('x', { in: 'n', w: 30, h: 16 }), btn('y', { in: 'n', w: 30, h: 16 }), { type: 'bar', id: 'v', in: 'b', w: 50, h: 8 }, { type: 'panel', id: 'suelto', x: 3, y: 4, w: 9, h: 9 }]), at = await boxes(d), win = [120, 35];
    for (const e of d.elements) if (at.has(e.id)) { const r = U.rectOf(d, e); assert.deepEqual(at.get(e.id).map((v) => Math.round(v * 100) / 100), [r[0] + win[0], r[1] + win[1], r[2], r[3]].map((v) => Math.round(v * 100) / 100), `${layout} ${align} ${e.id}`); }
    assert.ok(at.size >= (layout === 'scroll' ? 3 : 8), layout + ' ' + at.size);
  }
  const hud = make([{ type: 'box', id: 'b', x: -8, y: 6, w: 100, h: 60, anchor: 'top_right', align: 'right' }, { type: 'text', id: 't', text: 'Hola', w: 50, in: 'b' }], { kind: 'hud' }), at = await boxes(hud, 427, 197); assert.deepEqual(at.get('t'), U.rectOf(hud, hud.elements[1], 427, 197));
});

test('contenedores: los datos y los botones conservan su orden y su colección', async () => {
  const d = make([{ type: 'box', id: 'b', layout: 'scroll' }, btn('uno', { in: 'b', action: { type: 'event', name: 'x' } }), { type: 'text', id: 'vida', text: '{health}', in: 'b' }, btn('dos', { action: { type: 'event', name: 'y' } })]), j = tryJsonc((await gen(d)).find((f) => /m\.json$/.test(f.rel)).text), { at } = U.slots(d), found = new Map();
  (function go(v) { if (Array.isArray(v)) v.forEach(go); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (/^e_/.test(k) && x.collection_index !== undefined) found.set(k.split('@')[0].slice(2), x.collection_index); go(x); } })(j);
  assert.deepEqual([...found].sort(), [...at].sort()); assert.equal(j.s_b.collection_name, 'form_buttons'); const roll = j.main.controls.at(-1).content.controls[0]['e_b@common.scrolling_panel']; assert.equal(roll.$scrolling_content, 'demo__m.s_b');
});

test('contenedores: operaciones, revisión y nada queda dentro de sí mismo', () => {
  let d = make([{ type: 'box', id: 'b', w: 70, h: 50 }, btn('a'), btn('c'), btn('e')]);
  d = U.uiOps(d, [{ op: 'into', ids: ['a', 'c', 'e'], box: 'b' }]); assert.deepEqual(U.childrenOf(d, 'b').map((e) => e.id), ['a', 'c', 'e']); assert.match(U.checkDesign(d).map((p) => p.message).join(), /no cabe\. Agrándalo/);
  d = U.uiOps(d, [{ op: 'into', id: 'e', box: 'b', at: 0 }]); assert.deepEqual(U.childrenOf(d, 'b').map((e) => e.id), ['e', 'a', 'c']);
  const r = U.rectOf(d, d.elements.find((e) => e.id === 'c')); d = U.uiOps(d, [{ op: 'into', id: 'c' }]); assert.deepEqual(U.rectOf(d, d.elements.find((e) => e.id === 'c')), r, 'al sacarla no se mueve');
  const two = U.uiOps(d, [{ op: 'duplicate', id: 'b' }]); assert.equal(two.elements.filter((e) => e.type === 'box').length, 2); assert.equal(U.childrenOf(two, two.elements.filter((e) => e.type === 'box')[1].id).length, 2);
  assert.equal(U.uiOps(d, [{ op: 'remove', id: 'b' }]).elements.length, 1); assert.equal(U.childrenOf(U.uiOps(d, [{ op: 'set', id: 'b', rename: 'caja' }]), 'caja').length, 2);
  assert.throws(() => U.uiOps(d, [{ op: 'into', id: 'b', box: 'b' }]), /dentro de sí mismo/); assert.throws(() => U.uiOps(d, [{ op: 'into', id: 'a', box: 'c' }]), /no es un contenedor/);
  const loop = make([{ type: 'box', id: 'p', in: 'q' }, { type: 'box', id: 'q', in: 'p' }, btn('z', { in: 'nada' })]); assert.ok(loop.elements.every((e) => U.rectOf(loop, e).every(Number.isFinite)));
  assert.deepEqual(U.normalize(d), U.normalize(U.normalize(d)));
});

test('animaciones: acaban donde el diseño dice, con espera y en bucle', async () => {
  const d = make([{ type: 'panel', id: 'p', x: 20, y: 30, w: 50, h: 40, anim: { type: 'left', time: 0.5, delay: 0.2 } }, { type: 'text', id: 't', text: 'Hola', alpha: 0.8, anim: { type: 'fade' } }, { type: 'image', id: 'i', texture: 'textures/items/apple', slice: 3, anim: { type: 'pulse', time: 2 } }]), files = await gen(d), j = tryJsonc(files.find((f) => /m\.json$/.test(f.rel)).text), c = Object.assign({}, ...j.main.controls.at(-1).content.controls);
  assert.equal(c.e_p.offset, '@demo__m.a_p_w'); assert.deepEqual([j.a_p_w.next, j.a_p_w.duration, j.a_p_w.to, j.a_p.from, j.a_p.to], ['@demo__m.a_p', 0.2, [-20, 30], [-20, 30], [20, 30]]);
  assert.deepEqual([j.a_t.from, j.a_t.to, c.e_t.alpha], [0, 0.8, '@demo__m.a_t']); assert.equal(j[j.a_i.next.split('.')[1]].next, '@demo__m.a_i'); assert.equal(c.e_i.nineslice_size, 3);
  assert.deepEqual((await boxes(d)).get('p'), [140, 65, 50, 40]); assert.equal(make([{ type: 'panel', anim: { type: 'nada' } }]).elements[0].anim, undefined);
});

test('textos: los que empiezan por % salen de los archivos de idioma, y los largos se notan', async () => {
  const d = make([{ type: 'text', id: 't', text: '%menu.titulo', w: 60, h: 10 }]), j = tryJsonc((await gen(d)).find((f) => /m\.json$/.test(f.rel)).text).main.controls.at(-1).content.controls[0].e_t; assert.deepEqual([j.text, j.localize], ['menu.titulo', true]);
  const lang = U.readLang('\uFEFF## nota\r\nmenu.titulo=Tienda del pueblo\t\t# comentario\r\nroto\r\n'), say = U.sayer({ lang }); assert.equal(say('%menu.titulo'), 'Tienda del pueblo'); assert.equal(say('%no.esta'), '%no.esta'); assert.equal(say('100% vida {health}'), '100% vida 14');
  const long = U.sayer({ lang, long: true }); assert.match(long('%menu.titulo'), /^Tienda del pueblo \S+/); assert.equal(long('{score:a}'), '2147483647'); assert.match(U.checkDesign(d, { say: long }).map((p) => p.message).join(), /no cabe en su caja/);
});

test('barra de jefe: usa la criatura elegida y no sale al entrar', async () => {
  const d = U.fromTemplate('boss', { ns: 'demo', id: 'jefe' }); assert.deepEqual([d.boss, d.auto], [{ type: 'minecraft:wither', radius: 48 }, false]); assert.deepEqual(U.checkDesign(d), []);
  const r = await U.buildUi([d], { read: async (p, f) => (f === 'manifest.json' ? '{"format_version":2,"header":{},"modules":[]}' : null), exists: () => false }); assert.match(r.writes.find((w) => w.path === U.SCRIPT).data, /"boss": \{\s*"type": "minecraft:wither"/);
});

const FILE = `// Mi HUD
{
\t"namespace": "mio",
\t"base": { "type": "panel", "size": ["50%", 20], "$color|default": [1, 0, 0], "controls": [ { "fondo": { "type": "image", "texture": "$tex", "color": "$color" } } ] },
\t"main": {
\t\t"type": "panel", // el de fuera
\t\t"rara": { "x": [1, 2] },
\t\t"controls": [
\t\t\t{ "a@mio.base": { "$tex": "textures/ui/White", "anchor_from": "top_left", "anchor_to": "top_left", "offset": ["10%", 4] } },
\t\t\t{ "pila": { "type": "stack_panel", "size": [100, "100%c"], "controls": [ { "x": { "type": "panel", "size": ["100%", 10] } }, { "y": { "type": "panel", "size": ["fill", 6] } } ] } },
\t\t\t{ "fila": { "type": "stack_panel", "orientation": "horizontal", "size": [100, 10], "anchor_from": "bottom_right", "anchor_to": "bottom_right", "controls": [ { "f1": { "size": [30, "100%"] } }, { "f2": { "size": ["fill", "100%"] } } ] } },
\t\t\t{ "g": { "type": "grid", "grid_dimensions": [3, 2], "size": [30, 20], "controls": [ { "g1": { "grid_position": [1, 2] } } ] } },
\t\t\t{ "del_juego@common.dark_button": { "size": [50, 20] } }
\t\t]
\t},
\t"entra": { "anim_type": "alpha", "from": 0, "to": 1, "duration": 1 },
\t"root_panel": { "modifications": [ { "array_name": "controls", "operation": "insert_back", "value": [ { "mio@mio.main": {} } ] } ] }
}
`;
test('lee un JSON UI ajeno: herencia, variables, medidas, pilas y cuadrícula', () => {
  const ui = J.readUi([{ rel: 'ui/hud_screen.json', text: FILE }]), t = J.place(J.treeOf(ui, 'ui/hud_screen.json', 'main'), 400, 200), of = (n) => [...J.walk(t)].find((x) => x.name === n);
  assert.deepEqual(of('a').rect, [40, 4, 200, 20]); assert.deepEqual([of('fondo').props.texture, of('fondo').props.color], ['textures/ui/White', [1, 0, 0]]);
  assert.deepEqual(of('pila').rect, [150, 92, 100, 16]); assert.deepEqual(of('y').rect, [150, 102, 100, 6]); assert.deepEqual(of('fila').rect, [300, 190, 100, 10]); assert.deepEqual(of('f2').rect, [330, 190, 70, 10]); assert.deepEqual(of('g1').rect, [205, 100, 10, 10]); assert.equal(of('del_juego').lost, 'common.dark_button');
  assert.equal(J.treeOf(ui, 'ui/hud_screen.json', 'root_panel').kids[0].kids.length, 5, 'enseña lo que inserta en una pantalla del juego');
  assert.deepEqual(J.checkUi(ui, 'ui/hud_screen.json'), []); assert.match(J.checkUi(J.readUi([{ rel: 'ui/a.json', text: '{"namespace":"q","m@q.no":{}}' }]), 'ui/a.json').join(), /«q\.no», que no existe/);
  assert.deepEqual(J.readUi([{ rel: 'ui/a.json', text: '{ roto' }]).broken, ['ui/a.json']);
  const self = J.readUi([{ rel: 'ui/a.json', text: '{"namespace":"q","m@q.m":{"controls":[{"z@q.m":{}}]}}' }]); assert.ok(J.place(J.treeOf(self, 'ui/a.json', 'm@q.m'), 100, 100), 'una herencia en círculo no cuelga');
});

test('cambia un JSON UI ajeno tocando solo su sitio', () => {
  const path = ['main', 'controls', 0, 'a@mio.base'], out = J.jsonUiOps(FILE, [{ op: 'set', path, props: { offset: [12, 4], layer: 3 } }]); assert.match(out, /^\/\/ Mi HUD/); assert.match(out, /\/\/ el de fuera/); assert.equal(out, FILE.replace('"offset": ["10%", 4] }', '"offset": [12, 4], "layer": 3 }'), 'lo de una línea sigue en una línea');
  assert.equal(J.jsonUiOps(FILE, [{ op: 'set', path: ['main'], props: { size: [10, '50%'] } }]).split('\n').length, FILE.split('\n').length + 1);
  const now = tryJsonc(out), was = tryJsonc(FILE); assert.deepEqual(now.main.controls[0]['a@mio.base'], { ...was.main.controls[0]['a@mio.base'], offset: [12, 4], layer: 3 }); now.main.controls[0] = was.main.controls[0]; assert.deepEqual(now, was);
  let t = J.jsonUiOps(FILE, [{ op: 'duplicate', path }, { op: 'add', path: ['main'], name: 'nuevo', value: { type: 'label', text: 'x' } }, { op: 'order', path: ['main', 'controls', 6, 'nuevo'], to: 0 }]); assert.deepEqual(tryJsonc(t).main.controls.map((c) => Object.keys(c)[0].split('@')[0]), ['nuevo', 'a', 'a_2', 'pila', 'fila', 'g', 'del_juego']);
  t = J.jsonUiOps(t, [{ op: 'remove', path: ['main', 'controls', 0, 'nuevo'] }, { op: 'add', path: ['root_panel'], name: 'otro' }]); assert.equal(tryJsonc(t).main.controls.length, 6); assert.equal(tryJsonc(t).root_panel.modifications[0].value.length, 2);
  assert.throws(() => J.jsonUiOps(FILE, [{ op: 'set', path, props: { layer: 1 } }, { op: 'remove', path: ['no'] }]), /Operación 2/); assert.throws(() => J.jsonUiOps('{ roto', []), /errores de JSON/); assert.throws(() => J.jsonUiOps(FILE, [{ op: 'add', path: ['main'], name: 'mal nombre' }]), /nombre/);
  assert.equal(J.jsonUiOps('\uFEFF' + FILE, [])[0], '\uFEFF'); assert.ok(!/[^\r]\n/.test(J.jsonUiOps(FILE.replaceAll('\n', '\r\n'), [{ op: 'duplicate', path }])), 'respeta los finales de línea');
  assert.deepEqual([J.shift(3, 2), J.shift('10px', -4), J.shift('50% - 3px', 5), J.shift('100% - 50%y + 2px', -2), J.shift('$x', 1), J.shift(undefined, 7)], [5, 6, '50% + 2px', '100% - 50%y', null, 7]);
});
