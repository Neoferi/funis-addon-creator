/** Interfaces con formularios oficiales: código generado, tipos, compra segura, validación y conversión. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { typescript as ts } from '../node_modules/monaco-editor/esm/vs/languages/features/typescript/lib/typescriptServices.js';
import * as U from '../src/shared/ui.js';
import * as F from '../src/shared/uiforms.js';
import { tryJsonc } from '../src/shared/jsonc.js';

const manifest = (ui, server) => JSON.stringify({ format_version: 2, header: { name: 'x', uuid: 'a', version: [1, 0, 0], min_engine_version: [1, 26, 70] }, modules: [{ type: 'data', uuid: 'b', version: [1, 0, 0] }], ...(ui && { dependencies: [{ module_name: '@minecraft/server', version: server }, { module_name: '@minecraft/server-ui', version: ui }] }) });
function disk(ui, server) {
  const m = new Map([['BP/manifest.json', manifest(ui, server)]]);
  const io = { read: async (p, r) => { const v = m.get(p + '/' + r); return v === undefined ? null : typeof v === 'string' ? v : ''; }, exists: (p, r) => m.has(p + '/' + r), uuid: () => '00000000-0000-4000-8000-000000000000' };
  return { m, build: async (list) => { const r = await U.buildUi(list, io); for (const w of r.writes) m.set(w.pack + '/' + w.path, w.data); return r; }, get script() { return m.get('BP/scripts/funis_ui.js'); } };
}
const make = (k, id = k) => U.fromTemplate(k, { ns: 'demo', id }), official = (live = false) => Object.keys(F.FORM_TEMPLATES).flatMap((k) => U.templateSet(k, { ns: 'demo', id: k, live }));

const find = (mod, v) => { const d = new URL('../libs/types/' + mod + '/', import.meta.url); if (!fs.existsSync(d)) return null; const n = v ?? fs.readdirSync(d).filter((x) => !/beta/.test(x)).at(-1); return fs.readFileSync(new URL(n + '/index.d.ts', d), 'utf8'); };
const noTypes = find('server-ui') ? false : 'Faltan las librerías (npm run libs)';
/** Fallos de TypeScript, con todas las reglas estrictas. */
function typecheck(code) {
  const files = { '/s.js': code, '/console.d.ts': 'declare const console: { log(...a: any[]): void; warn(...a: any[]): void; error(...a: any[]): void };' };
  for (const m of ['server', 'server-ui', 'common']) files['/node_modules/@minecraft/' + m + '/index.d.ts'] = find(m);
  const lib = libs(), opts = { allowJs: true, checkJs: true, strict: true, noEmit: true, target: 9, module: 99, moduleResolution: 100, lib: ['lib.es2022.d.ts'], skipLibCheck: true, types: [] };
  const read = (f) => files[f] ?? lib[f.split('/').pop()], host = { fileExists: (f) => read(f) !== undefined, readFile: read, getSourceFile: (f, v) => { const t = read(f); return t === undefined ? undefined : ts.createSourceFile(f, t, v); }, getDefaultLibFileName: () => '/lib.es2022.d.ts', getDefaultLibLocation: () => '/', writeFile() {}, getCurrentDirectory: () => '/', getCanonicalFileName: (f) => f, useCaseSensitiveFileNames: () => true, getNewLine: () => '\n', directoryExists: () => true, getDirectories: () => [] };
  const p = ts.createProgram(['/s.js', '/console.d.ts'], opts, host);
  return ts.getPreEmitDiagnostics(p).map((d) => { const at = d.file && d.start !== undefined ? d.file.getLineAndCharacterOfPosition(d.start).line : 0; return (d.file?.fileName ?? '') + ':' + (at + 1) + ' ' + ts.flattenDiagnosticMessageText(d.messageText, ' ') + '  | ' + (d.file?.text.split('\n')[at] ?? '').trim().slice(0, 140); });
}
let cache;
function libs() { if (!cache) { const src = fs.readFileSync(new URL('../node_modules/monaco-editor/esm/vs/languages/features/typescript/lib/lib.js', import.meta.url), 'utf8'); cache = new Function(src.replace(/export\s*\{[^}]*\};?/g, '').replace(/^export /gm, '') + '\nreturn libFileMap;')(); } return cache; }

/** Ejecuta el script con un juego simulado. answers: lo que contesta cada formulario, en orden. */
async function play(text, { answers = [], scores = {}, items = [] } = {}) {
  const log = [], forms = [], events = {}, ticks = [], commands = [];
  const ev = (n) => ({ subscribe: (f) => { (events[n] ??= []).push(f); } }), inv = [...items];
  const box = { size: 9, getItem: (i) => (inv[i] ? { ...inv[i] } : undefined), setItem: (i, v) => { inv[i] = v; }, addItem: (v) => { inv.push(v); } };
  const player = { id: 'p1', typeId: 'minecraft:player', name: 'Ana', isValid: true, level: 3, location: { x: 1, y: 64, z: 2 }, dimension: { spawnItem() {} }, getComponent: (n) => (n === 'minecraft:health' ? { currentValue: 10, effectiveMax: 20 } : { container: box }), sendMessage: (t) => log.push(t), runCommand: (c) => log.push('/' + c), onScreenDisplay: { setTitle() {} } };
  const world = { getAllPlayers: () => [player], getTimeOfDay: () => 0, scoreboard: { getObjective: (n) => (n in scores ? { getScore: () => scores[n], setScore: (_p, v) => { scores[n] = v; } } : undefined), addObjective: (n) => { scores[n] = 0; return world.scoreboard.getObjective(n); } }, afterEvents: { playerSpawn: ev('spawn'), playerLeave: ev('leave'), itemUse: ev('use') }, beforeEvents: { playerInteractWithEntity: ev('entity'), playerInteractWithBlock: ev('block') } };
  const system = { runTimeout: (f) => setImmediate(f), runInterval: (f) => ticks.push(f), clearRun: (i) => { ticks[i - 1] = null; }, run: (f) => f(), beforeEvents: { startup: { subscribe: (f) => f({ customCommandRegistry: { registerCommand: (c, run) => commands.push([c, run]) } }) } }, afterEvents: { scriptEventReceive: ev('script') } };
  class Form { constructor(kind) { this.kind = kind; this.calls = []; forms.push(this); return new Proxy(this, { get: (o, k, me) => (k in o || typeof k === 'symbol' || k === 'then' ? o[k] : (...a) => { o.calls.push([k, ...a]); return me; }) }); } async show() { const a = answers.shift(); return typeof a === 'function' ? a(this) : a ?? { canceled: true }; } of(k) { return this.calls.filter((c) => c[0] === k); } }
  class Obs { constructor(v, o) { this.v = v; this.o = o; } getData() { return this.v; } setData(v) { this.v = v; } }
  /** Panel: cada respuesta es una función que lo maneja; al terminar se cierra. */
  class Panel { constructor(_p, title) { this.title = title; this.calls = []; this.open = false; forms.push(this); for (const k of ['closeButton', 'label', 'header', 'divider', 'spacer', 'image', 'button', 'textField', 'toggle', 'slider', 'dropdown']) this[k] = (...a) => { this.calls.push([k, ...a]); return this; }; } isShowing() { return this.open; } close() { this.open = false; } async show() { const a = answers.shift(); if (a === 'busy') return 'UserBusy'; this.open = true; a?.(this); this.open = false; return 'ClientClosed'; } of(k) { return this.calls.filter((c) => c[0] === k); } press(label) { this.of('button').find((b) => b[1].startsWith(label))[2](); } }
  class ItemStack { constructor(typeId, amount) { if (!/:/.test(typeId)) throw new Error('no'); Object.assign(this, { typeId, amount, maxAmount: 64 }); } }
  let now = 0; Object.defineProperty(system, 'currentTick', { get: () => (now += 10) });
  Object.assign(player, { getDynamicProperty: () => undefined, setDynamicProperty() {}, hasTag: () => false });
  const kind = (k) => class { constructor() { return new Form(k); } };
  const body = text.replace(/^import .*$/gm, '').replace('export const ui', 'const ui');
  const env = { world, system, ItemStack, ActionFormData: kind('action'), ModalFormData: kind('modal'), MessageFormData: kind('message'), CustomForm: Panel, ObservableUIRawMessage: Obs, ObservableString: Obs, ObservableNumber: Obs, ObservableBoolean: Obs, DataDrivenScreenClosedReason: { UserBusy: 'UserBusy' }, CommandPermissionLevel: { Any: 0 }, console: { warn: (t) => log.push('! ' + t), error: (t) => log.push('! ' + t) } };
  const ui = new Function(...Object.keys(env), body + '\nreturn ui;')(...Object.values(env));
  return { ui, player, log, forms, events, ticks, commands, scores, inv };
}
const tick = () => new Promise((r) => setTimeout(r, 5));

test('oficiales: plantillas válidas, sin avisos y estables', () => {
  const l = official(), screens = l.map((d) => ({ id: d.id, kind: d.kind }));
  for (const d of l) { assert.deepEqual(U.parseDesign(U.printDesign(d)), d, d.id); assert.deepEqual(U.checkDesign(d, { screens, ui: '2.4.0', server: '2.12.0' }).filter((x) => !/falta el comando/.test(x.message)), [], d.id); }
  assert.throws(() => U.normalize({ target: 'otro', ns: 'a', id: 'a', kind: 'menu' }), /no conoce/);
  assert.throws(() => U.normalize({ target: 'forms', ns: 'a', id: 'a', kind: 'menu', items: [{ type: 'text' }] }), /no se puede usar/);
});

test('oficiales: el código cumple TypeScript estricto con los tipos de Microsoft', { skip: noTypes }, async () => {
  const d = disk(), odd = U.normalize({ target: 'custom-form', ns: 'demo', id: '1raro', title: 'x */ "y" ${z}', open: { command: true }, items: [{ type: 'text', id: 'class', label: 'a', required: true, pattern: 'number', min: 1, max: 5 }, { type: 'slider', id: '2num' }, { type: 'dropdown', id: 'form' }, { type: 'toggle', id: 'data' }, { type: 'image', id: 'next', texture: 'textures/items/apple' }, { type: 'spacer' }, { type: 'button', id: 'player', text: 'a', confirm: '¿?', action: { type: 'event', name: 'x' } }] });
  const form = U.normalize({ ...odd, target: 'forms', kind: 'form', id: '2raro', items: odd.items.filter(F.isField) });
  const lists = U.normalize({ ...odd, id: 'listas', items: [{ type: 'list', source: 'players', action: { type: 'back' }, need: [{ type: 'tag', tag: 'a', not: true }] }, { type: 'list', source: 'missions' }, { type: 'list', source: 'script' }, ...odd.items.map((e) => ({ ...e, id: 'c_' + e.id, help: 'x', need: [{ type: 'level', min: 3 }], fail: 'hide' }))] });
  await d.build([...official(), ...official(true).map((x) => ({ ...x, id: x.id + '_v', items: x.items })), lists, odd, form, ...Object.keys(U.TEMPLATES).map((k) => make(k))]);
  assert.deepEqual(typecheck(d.script), []);
  // La prueba sirve: un uso equivocado se detecta
  assert.ok(typecheck(d.script.replace('.submitButton(', '.boton(')).length);
});

test('oficiales: no crean nada en el resource pack ni cambian los menús JSON UI', async () => {
  const a = disk(), b = disk(), old = make('shop', 'tienda');
  const r = await a.build(official());
  assert.ok(r.writes.every((w) => w.pack === 'BP'), r.writes.map((w) => w.path).join());
  assert.deepEqual((await a.build(official())).writes, []);
  await b.build([old]); const before = new Map(b.m);
  await b.build([old, ...official()]);
  for (const [k, v] of before) if (k.startsWith('RP/')) assert.deepEqual(b.m.get(k), v, k);
  await b.build([old]); for (const [k, v] of before) assert.deepEqual(b.m.get(k), v, k);
});

test('oficiales: comprar sin dinero no cobra; lo caro se pregunta; vender quita lo justo', async () => {
  const d = disk(); await d.build([make('official_shop', 't')]);
  const pick = (i) => ({ canceled: false, selection: i });
  let g = await play(d.script, { answers: [pick(0)], scores: { monedas: 4 } }); await g.ui.open(g.player, 't');
  assert.deepEqual([g.scores.monedas, g.inv.length, g.log, g.forms.length], [4, 0, ['No tienes suficiente'], 2]);
  assert.deepEqual(g.forms[0].of('label')[0][1], 'Tienes §e4§r monedas');
  g = await play(d.script, { answers: [pick(2), pick(1), pick(2), pick(0)], scores: { monedas: 150 } }); await g.ui.open(g.player, 't');
  assert.deepEqual(g.forms.map((f) => f.kind), ['action', 'message', 'action', 'message', 'action']);
  assert.deepEqual([g.scores.monedas, g.inv.map((x) => x.typeId)], [50, ['minecraft:diamond']]);
  g = await play(d.script, { answers: [pick(3)], items: [{ typeId: 'minecraft:wheat', amount: 20 }] }); await g.ui.open(g.player, 't');
  assert.deepEqual([g.scores.monedas, g.inv[0].amount], [8, 4]);
});

test('oficiales: el formulario se repite con los datos puestos hasta que son válidos', async () => {
  const d = disk(); await d.build([make('official_form', 'f')]);
  const v = (...a) => ({ canceled: false, formValues: a });
  let g = await play(d.script, { answers: [v('', 5, 1, true), v('a!', 5, 1, false), v(' Ana ', 7, 2, true)] }); await g.ui.open(g.player, 'f');
  assert.equal(g.forms.length, 3);
  assert.match(g.forms[1].of('textField')[0][1], /§cRellena este campo/); assert.match(g.forms[2].of('textField')[0][1], /§cEste dato/);
  assert.equal(g.forms[2].of('textField')[0][3].defaultValue, 'a!'); assert.equal(g.forms[1].of('slider')[0][4].defaultValue, 5); assert.equal(g.forms[1].of('dropdown')[0][3].defaultValueIndex, 1);
  assert.deepEqual(g.log, ['/tellraw s {"rawtext":[{"text":"Ana: 7 de Diamante"}]}'.replace('tellraw s', 'tellraw @s')]);
  g = await play(d.script); await g.ui.open(g.player, 'f'); assert.equal(g.forms.length, 1);
  // El juego puede contar los textos sueltos entre las respuestas, o no
  const e = U.uiOps(make('official_form', 'f'), [{ op: 'add', type: 'label', at: 0, text: 'x' }, { op: 'add', type: 'divider', at: 2 }]), d2 = disk(); await d2.build([e]);
  for (const a of [v('Ana', 7, 0, true), v(undefined, 'Ana', undefined, 7, 0, true)]) { g = await play(d2.script, { answers: [a] }); await g.ui.open(g.player, 'f'); assert.match(g.log[0], /Ana: 7 de Pan/); }
});

test('oficiales: panel en vivo', async () => {
  const d = disk(); await d.build([make('official_panel', 'p')]);
  let live;
  const g = await play(d.script, { answers: ['busy', (f) => {
    const data = f.of('label')[0][1], field = f.of('textField')[0][2], problem = f.of('label').at(-1);
    assert.equal(data.getData(), 'Vida: 10 de 20\nMonedas: 5'); g.scores.monedas = 9; g.ticks[0](); assert.match(data.getData(), /Monedas: 9/);
    f.press('Enviar'); assert.equal(problem[1].getData(), '§cRellena este campo'); assert.equal(problem[2].visible.getData(), true); assert.deepEqual(g.log, []);
    field.setData('hola "a"'); f.press('Enviar'); assert.equal(problem[2].visible.getData(), false); assert.deepEqual(g.log, ['/say hola a']); assert.equal(f.isShowing(), true);
    live = true;
  }], scores: { monedas: 5 } });
  await g.ui.open(g.player, 'p');
  assert.ok(live, g.log.join()); assert.equal(g.ticks[0], null, 'el reloj se para al cerrar');
});

test('oficiales: versiones de los módulos', async () => {
  // Sin paneles en vivo, un campo y un botón pasan a ser un formulario clásico; con más botones no hay equivalente
  const back = disk('2.0.0', '2.1.0'); await back.build([make('official_panel', 'p')]); assert.match(back.script, /ModalFormData\(\)\n +\.title/); assert.doesNotMatch(back.script, /CustomForm/);
  const two = U.uiOps(make('official_panel', 'p'), [{ op: 'add', type: 'button', id: 'otro', action: { type: 'command', command: 'say 2' } }]);
  await assert.rejects(disk('2.0.0', '2.1.0').build([two]), /2\.1\.0/); await assert.rejects(disk('2.1.0-beta', '2.8.0-beta').build([two]), /2\.1\.0/);
  // Cada versión usa solo lo que tiene
  for (const [v, has, not] of [['2.1.0', /CustomForm/, /imageDetails|multiButtonRow|form\.image/], ['2.3.0', /imageDetails[\s\S]*|form\.image/, /multiButtonRow/], ['2.4.0', /multiButtonRow/, /nada de nada/]]) { const x = disk(v, '2.8.0'); await x.build(official(true)); assert.match(x.script, has, v); assert.doesNotMatch(x.script, not, v); }
  const cmd = (d) => U.uiOps(d, [{ op: 'screen', open: { command: true, items: ['minecraft:compass'] } }]);
  const now = disk(); await now.build([cmd(make('official_menu', 'm'))]);
  const g = await play(now.script); assert.equal(g.commands[0][0].name, 'demo:m'); g.commands[0][1]({ sourceEntity: g.player }); await tick(); assert.equal(g.forms.length, 1);
  g.events.use[0]({ source: g.player, itemStack: { typeId: 'minecraft:compass' } }); await tick(); assert.equal(g.forms.length, 2);
  const old = disk('1.3.0', '1.15.0'); await old.build([cmd(make('official_menu', 'm')), make('official_form', 'f')]);
  assert.doesNotMatch(old.script, /registerCommand|submitButton|\.divider/); const o = await play(old.script); await o.ui.open(o.player, 'f'); assert.equal(o.forms[0].of('textField')[0][3], '');
  assert.ok(U.checkDesign(cmd(make('official_menu', 'm')), { ui: '1.3.0', server: '1.15.0' }).length >= 2);
  assert.deepEqual([['2.4.0', '2.4.0'], ['2.10.0', '2.4.0'], ['2.4.0-beta', '2.4.0'], ['beta', '2.0.0']].map((x) => F.atLeast(...x)), [true, true, false, false]);
});

test('conversión: conserva textos, orden y acciones, dice lo que se pierde y no toca el original', () => {
  const shop = make('shop', 'tienda'), copy = structuredClone(shop), c = F.convert(shop, 'tienda_2'), d = U.normalize(c.design);
  assert.deepEqual(shop, copy);
  assert.deepEqual(d.items.filter((e) => e.type === 'button').map((e) => [e.action.item, e.action.price, e.icon, e.keep]), shop.elements.filter((e) => e.action?.type === 'buy').map((e) => [e.action.item, e.action.price, e.icon, e.keep]));
  assert.ok(d.items.some((e) => e.text === '{score:monedas}')); assert.ok(c.lost.length >= 3 && c.kept.length >= 2);
  const f = U.normalize(F.convert(make('form', 'f'), 'f2').design); assert.deepEqual(f.items.filter(F.isField).map((e) => e.id), ['quien', 'cantidad', 'avisar']); assert.equal(f.submit.type, 'command');
  assert.throws(() => F.convert(make('hud', 'h'), 'h2'), /HUD/);
  for (const k of ['menu', 'dialog', 'confirm', 'info', 'profile', 'blank']) U.normalize(F.convert(make(k), 'x').design);
});

test('Problemas: un aviso por cada menú con JSON UI y ninguno en los oficiales', async () => {
  const n = (rel, t) => F.legacyNotice(rel, t, tryJsonc);
  for (const k of Object.keys(U.TEMPLATES)) assert.equal(n('funis_ui/x.json', U.printDesign(make(k)))?.severity, U.TEMPLATES[k].kind === 'hud' ? 'info' : 'warning', k);
  for (const d of official()) assert.equal(n('funis_ui/x.json', U.printDesign(d)), null);
  const d = disk(); await d.build([make('shop')]);
  assert.equal(n('ui/server_form.json', d.m.get('RP/ui/server_form.json')), null, 'lo que genera el programa ya se avisa en su diseño');
  assert.equal(n('ui/server_form.json', '{"namespace":"server_form","long_form":{"size":[1,2]}}').severity, 'warning');
  assert.equal(n('ui/otro.json', '{}'), null);
});
