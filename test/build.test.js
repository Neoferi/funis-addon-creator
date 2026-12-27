/** Fase 3: rendimiento, relaciones entre archivos, versiones, exportación, mundos y GameTest. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { typescript as ts } from '../node_modules/monaco-editor/esm/vs/languages/features/typescript/lib/typescriptServices.js';
import { perfCheck } from '../src/shared/perf.js';
import { checkChains, chained, cycles } from '../src/shared/chains.js';
import { left, squeeze, checkManifests, activate } from '../src/shared/build.js';
import { checkVersions, setVersions, current, componentsOf, tooNew } from '../src/shared/apiversion.js';
import { testScript, testManifest, arena } from '../src/shared/gametest.js';
import { targets } from '../src/shared/project.js';
import { readNbt, Structure } from '../src/shared/nbt.js';
import { createExporter } from '../src/main/export.js';
import { bufferSource, extractZip } from '../src/main/archive.js';

const T = targets(null, null), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'funis-build-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const exe = path.resolve('node_modules/@esbuild/win32-x64/esbuild.exe');
const exporter = (n) => createExporter({ exe, sha: null, temp: path.join(tmp, 'temp'), copies: path.join(tmp, 'copias-' + n) });

test('rendimiento: los ejemplos malos avisan y los buenos no', () => {
  const bad = {
    'system.runInterval(() => { for (const e of d.getEntities()) e.kill(); }, 1);': /todas las entidades/,
    'system.runInterval(() => { d.getEntities({ excludeTypes: ["a"] }); });': /todas las entidades/,
    'system.runInterval(() => world.getAllPlayers().forEach((p) => { p.runCommand("say a"); }), 2);': /comando en cada tick/,
    'function loop() { world.setDynamicProperty("a", 1); }\nsystem.runInterval(loop, 1);': /Guarda datos/,
    'system.runInterval(() => { console.warn("x"); });': /registro/,
    'while (true) { x++; }': /no termina nunca/,
    'for (;;) { switch (a) { case 1: break; } }': /no termina nunca/,
    'system.runInterval(() => { world.afterEvents.itemUse.subscribe(() => {}); }, 100);': /Se suscribe otra vez/,
    'world.afterEvents.playerSpawn.subscribe(() => { world.afterEvents.itemUse.subscribe(() => {}); });': /Se suscribe otra vez/,
    'system.runInterval(() => { system.runInterval(() => {}, 20); }, 20);': /otro intervalo/,
    'for (let x=0;x<9;x++) for (let y=0;y<9;y++) for (let z=0;z<9;z++) d.getBlock({x,y,z}).setType("a:b");': /tres bucles/,
  };
  for (const [code, re] of Object.entries(bad)) { const r = perfCheck(code); assert.ok(r.some((p) => re.test(p.message)), code + ' -> ' + JSON.stringify(r)); }
  const good = [
    'system.runInterval(() => { for (const e of d.getEntities()) e.kill(); }, 20);',
    'system.runInterval(() => { d.getEntities({ location: p.location, maxDistance: 8 }); }, 1);',
    'let t = 0; system.runInterval(() => { if (++t % 20) return; world.setDynamicProperty("a", 1); }, 1);',
    'system.runInterval(() => { if (changed) world.setDynamicProperty("a", 1); }, 1);',
    'system.runInterval(() => { for (const p of world.getAllPlayers()) p.onScreenDisplay.setActionBar("hola"); }, 1);',
    'while (true) { if (a()) break; }', 'function* g() { while (true) { yield; } }', 'async function f() { while (true) { await system.waitTicks(20); } }',
    'function* fill() { for (let x=0;x<9;x++) for (let y=0;y<9;y++) for (let z=0;z<9;z++) { d.getBlock({x,y,z})?.setType("a"); yield; } } system.runJob(fill());',
    'world.afterEvents.playerSpawn.subscribe(({ player }) => { const h = system.runInterval(() => { if (!player.isValid) system.clearRun(h); }, 5); });',
    'world.afterEvents.itemUse.subscribe(({ source }) => { source.runCommand("say a"); console.log("x"); });', 'esto no es código {{{',
  ];
  for (const g of good) assert.deepEqual(perfCheck(g), [], g);
});

const js = (o) => JSON.stringify(o, null, 2), F = (kind, rel, o) => ({ id: kind, kind, rel, text: js(o) });
test('relaciones: círculos, nombres que faltan y controladores', () => {
  const loot = (...n) => ({ pools: [{ rolls: 1, entries: n.map((name) => ({ type: 'loot_table', name })) }] });
  const r = checkChains([
    F('BP', 'loot_tables/a.json', loot('loot_tables/b.json')), F('BP', 'loot_tables/b.json', loot('loot_tables/a.json', 'loot_tables/no.json')), F('BP', 'loot_tables/c.json', loot('loot_tables/c.json')), F('BP', 'loot_tables/ok.json', loot('loot_tables/b.json')),
    F('BP', 'features/uno.json', { 'minecraft:sequence_feature': { description: { identifier: 'a:uno' }, features: ['a:dos'] } }), F('BP', 'features/dos.json', { 'minecraft:weighted_random_feature': { description: { identifier: 'a:dos' }, features: [['a:uno', 1], ['a:nada', 2]] } }),
    F('BP', 'feature_rules/mal.json', { 'minecraft:feature_rules': { description: { identifier: 'a:bien', places_feature: 'a:uno' } } }),
    F('RP', 'entity/x.json', { 'minecraft:client_entity': { description: { identifier: 'a:x', geometry: { default: 'geometry.x' }, textures: { default: 't' }, materials: { default: 'm' }, animations: { andar: 'animation.x', ctrl: 'controller.animation.x' }, render_controllers: ['controller.render.x', { 'controller.render.vanilla': '1' }] } } }),
    F('RP', 'render_controllers/x.json', { render_controllers: { 'controller.render.x': { geometry: 'Geometry.default', textures: ['q.a ? Texture.default : Texture.enfadado'], materials: [{ '*': 'Material.default' }] } } }),
    F('RP', 'animation_controllers/x.json', { animation_controllers: { 'controller.animation.x': { states: { default: { animations: ['andar', { correr: 'q.x' }] } } } } }),
  ]);
  const has = (re, sev) => assert.ok(r.problems.some((p) => re.test(p.message) && p.severity === sev), re + ' en ' + js(r.problems));
  has(/círculo: loot_tables\/a\.json → loot_tables\/b\.json/, 'error'); has(/círculo: loot_tables\/c\.json → loot_tables\/c\.json/, 'error'); has(/features se colocan en círculo/, 'error');
  has(/«a:nada», que no existe/, 'warning'); has(/«bien\.json»/, 'warning'); has(/texture\.enfadado/, 'warning'); has(/«correr»/, 'info');
  assert.equal(r.problems.length, 7); assert.deepEqual(r.missing.map((m) => m.name), ['loot_tables/no.json']);
  const long = new Map(Array.from({ length: 50000 }, (_, i) => ['n' + i, ['n' + (i + 1)]])); assert.deepEqual(cycles(long), []);
});

test('relaciones: los archivos del propio Minecraft no dan avisos', { skip: !fs.existsSync('libs/vanilla/index.json') }, () => {
  const files = JSON.parse(fs.readFileSync('libs/vanilla/index.json', 'utf8')).map((f) => ({ kind: f.startsWith('behavior') ? 'BP' : 'RP', rel: f.slice(14), f })).filter((x) => chained(x.kind, x.rel)).map((x) => ({ ...x, id: x.kind, text: fs.readFileSync('libs/vanilla/' + x.f, 'utf8') }));
  assert.ok(files.length > 500);
  const r = checkChains(files), l = r.problems.filter((p) => p.severity !== 'info').map((p) => p.rel + ': ' + p.message);
  assert.deepEqual(l.slice(0, 12), [], l.length + ' avisos'); assert.deepEqual(r.missing.slice(0, 5), []);
});

test('versiones: parejas, juego mínimo y cambio sin perder comentarios', () => {
  const m = (s, u, g = [1, 26, 70]) => ({ header: { min_engine_version: g }, dependencies: [{ module_name: '@minecraft/server', version: s }, { module_name: '@minecraft/server-ui', version: u }] });
  for (const t of T) for (const [s, u] of [[t.server, t.ui], [t.serverBeta, t.uiBeta]]) assert.deepEqual(checkVersions(m(s, u, t.v.split('.').map(Number)), T), [], t.v + ' ' + s + ' ' + u);
  assert.match(checkVersions(m('2.1.0', '1.3.0'), T)[0].message, /serie/); assert.match(checkVersions(m('2.12.0', '2.5.0-beta'), T)[0].message, /beta/);
  assert.match(checkVersions(m('2.12.0', '2.4.0', [1, 21, 0]), T)[0].message, /1\.26\.70/);
  const text = '{\r\n  // mío\r\n  "header": { "min_engine_version": [1, 26, 70] },\r\n  "dependencies": [\r\n    { "uuid": "x", "version": [1, 0, 0] },\r\n    { "module_name": "@minecraft/server", "version": "2.12.0" }, /* aquí */\r\n    { "module_name": "@minecraft/server-ui", "version": "2.4.0" }\r\n  ],\r\n  "raro": 1.0\r\n}\r\n';
  const old = T.find((t) => t.v === '1.21.90'), out = setVersions(text, old, { engine: true });
  assert.match(out, /\/\/ mío/); assert.match(out, /\/\* aquí \*\//); assert.match(out, /"raro": 1\.0/); assert.match(out, /server", "version": "2\.0\.0"/); assert.ok(!/[^\r]\n/.test(out));
  assert.equal(setVersions(out, old, { engine: true }), out); assert.deepEqual(current(JSON.parse(out.replace(/\/\/.*|\/\*.*?\*\//g, '')), T), { v: '1.21.90', beta: false });
  const now = componentsOf([['bp/items/i.json', { properties: { 'minecraft:icon': {}, 'minecraft:nuevo': {} } }]]), then = componentsOf([['bp/items/i.json', { a: [{ properties: { 'minecraft:icon': {} } }] }]]), item = { 'minecraft:item': { components: { 'minecraft:icon': 'a', 'minecraft:nuevo': {}, 'minecraft:inventado': {} } } };
  assert.deepEqual(tooNew('items/a.json', item, then, now), ['minecraft:nuevo']); assert.deepEqual(tooNew('items/a.json', item, now, now), []);
});

test('exportar: qué se queda fuera, JSON compacto y manifests', () => {
  for (const f of ['.git/config', 'funis_ui/a.json', 'scripts/a.ts', 'scripts/a.js.map', 'scripts/tsconfig.json', 'package-lock.json', 'textures/x.psd', 'Thumbs.db', 'models/a.bbmodel']) assert.ok(left(f, 'desarrollo'), f);
  for (const f of ['manifest.json', 'textures/a.png', 'texts/en_US.lang', 'items/map.json', 'scripts/main.js', 'loot_tables/old.json', 'LICENSE.txt', 'items/package_box.json', 'textures/temp/a.png']) assert.ok(!left(f, 'produccion'), f);
  assert.equal(squeeze('\uFEFF{ // hola\n "a b": 1.0, /* x */ "u": "http://x // y", "l": [1, 2,], }'), '{"a b":1.0,"u":"http://x // y","l":[1,2]}'); assert.throws(() => squeeze('{"a": }'));
  const u = (n) => `${n}1111111-1111-4111-8111-111111111111`, m = (a, b) => ({ format_version: 2, header: { name: 'x', uuid: a, version: [1, 0, 0], min_engine_version: [1, 21, 0] }, modules: [{ type: 'data', uuid: b, version: [1, 0, 0] }] }), has = () => true;
  assert.deepEqual(checkManifests([{ name: 'A', manifest: m(u('a'), u('b')), has }, { name: 'B', manifest: m(u('c'), u('d')), has }]), []);
  assert.match(js(checkManifests([{ name: 'A', manifest: m(u('a'), u('b')), has }, { name: 'B', manifest: m(u('c'), u('a')), has }])), /repetido/); assert.match(js(checkManifests([{ name: 'A', manifest: m('x', u('b')), has }])), /no es válido/);
  assert.deepEqual(activate([{ pack_id: 'Z', version: [1, 0, 0] }, { pack_id: 'AB', version: [1, 0, 0], subpack: 'x' }], 'ab', [2, 0, 0]), [{ pack_id: 'Z', version: [1, 0, 0] }, { pack_id: 'AB', version: [2, 0, 0], subpack: 'x' }]);
});

/** Addon de prueba con TypeScript, comentarios y restos de trabajo. */
function project(name) {
  const root = path.join(tmp, name), out = [];
  const pack = (kind, files) => { const dir = path.join(root, 'Mi añadido ' + kind); for (const [f, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), d); } out.push({ name: path.basename(dir), kind, path: dir, files: Object.keys(files) }); };
  const m = (a, b, extra = {}) => js({ format_version: 2, header: { name: 'x', uuid: a + '1111111-1111-4111-8111-111111111111', version: [1, 2, 3], min_engine_version: [1, 21, 90] }, modules: [{ type: 'data', uuid: b + '1111111-1111-4111-8111-111111111111', version: [1, 0, 0] }], ...extra });
  const M = JSON.parse(m('a', 'b')); M.modules.push({ type: 'script', language: 'javascript', uuid: 'c1111111-1111-4111-8111-111111111111', version: [1, 0, 0], entry: 'scripts/main.js' }); M.dependencies = [{ module_name: '@minecraft/server', version: '2.0.0' }];
  pack('BP', { 'manifest.json': js(M), 'pack_icon.png': 'x', 'scripts/main.js': 'import { world } from "@minecraft/server";\nimport { suma } from "./lib/suma.js";\nimport "./viejo.js";\n// comentario secreto\nworld.sendMessage("Año " + suma(1, 2));\n', 'scripts/lib/suma.ts': 'export const suma = (a: number, b: number): number => a + b;\nexport const nadie = "código sin usar";\n', 'scripts/viejo.ts': 'export {};\nglobalThis.x = 1 as number;\n', 'scripts/viejo.js': 'globalThis.x = "ATRASADO";\n// Generado por Funis Addon Creator a partir de viejo.ts\n', 'scripts/tsconfig.json': '{}', 'funis_ui/a.json': '{}', 'items/ñu.json': '{ // nota\n  "peso": 1.0,\n}', 'README.md': 'hola' });
  pack('RP', { 'manifest.json': m('d', 'e'), 'pack_icon.png': 'x', 'textures/a.png': Buffer.from([1, 2, 3]), 'textures/a.psd': 'x' });
  return out;
}
const unzip = async (f) => { const m = new Map(); await extractZip(bufferSource(fs.readFileSync(f)), () => true, async (n, d) => { m.set(n, d); }); return m; };

test('exportar: .mcaddon y .mcpack en los dos perfiles', { skip: !fs.existsSync(exe) }, async () => {
  const x = exporter('zip'), packs = project('zip'), before = fs.readFileSync(path.join(packs[0].path, 'items/ñu.json'), 'utf8');
  const p = await x.build(packs, 'produccion'); assert.equal(p.bad, false, js(p.problems));
  await x.addon(p, path.join(tmp, 'p.mcaddon'));
  const z = await unzip(path.join(tmp, 'p.mcaddon')), main = z.get('Mi añadido BP/scripts/main.js').toString();
  assert.deepEqual([...z.keys()].sort(), ['Mi añadido BP/items/ñu.json', 'Mi añadido BP/manifest.json', 'Mi añadido BP/pack_icon.png', 'Mi añadido BP/scripts/main.js', 'Mi añadido RP/manifest.json', 'Mi añadido RP/pack_icon.png', 'Mi añadido RP/textures/a.png']);
  assert.match(main, /from"@minecraft\/server"/); assert.match(main, /Año/); assert.ok(!/secreto|sin usar|ATRASADO|sourceMapping/.test(main), main);
  assert.equal(z.get('Mi añadido BP/items/ñu.json').toString(), '{"peso":1.0}');
  const d = await x.build(packs, 'desarrollo'); assert.equal(d.bad, false, js(d.problems));
  const [bp, rp] = await x.mcpacks(d, tmp), zd = await unzip(bp.path);
  assert.ok(zd.has('manifest.json') && zd.has('README.md') && zd.has('scripts/lib/suma.js') && !zd.has('scripts/lib/suma.ts')); assert.match(zd.get('scripts/main.js').toString(), /secreto/); assert.ok(!/ATRASADO/.test(zd.get('scripts/viejo.js').toString()));
  assert.equal(zd.get('items/ñu.json').toString(), before); assert.ok((await unzip(rp.path)).has('textures/a.png'));
  assert.equal(fs.readFileSync(path.join(packs[0].path, 'items/ñu.json'), 'utf8'), before); assert.deepEqual(fs.readdirSync(path.join(tmp, 'temp')), []); assert.ok(!fs.readdirSync(tmp).some((f) => f.endsWith('.tmp')));
});

test('exportar: un script o un JSON roto se explica y no crea nada', { skip: !fs.existsSync(exe) }, async () => {
  const x = exporter('mal'), packs = project('mal');
  fs.writeFileSync(path.join(packs[0].path, 'scripts/lib/suma.ts'), 'export const = 1;'); let r = await x.build(packs, 'produccion'); assert.ok(r.bad); assert.match(js(r.problems), /suma\.ts, línea 1/);
  fs.writeFileSync(path.join(packs[0].path, 'scripts/lib/suma.ts'), 'import "otra-cosa"; export const suma = 1;'); r = await x.build(packs, 'produccion'); assert.match(js(r.problems), /otra-cosa/);
  fs.writeFileSync(path.join(packs[0].path, 'items/ñu.json'), '{'); r = await x.build(packs, 'desarrollo'); assert.match(js(r.problems), /ñu\.json/);
});

test('mundos: copia previa, sustituye la versión anterior y respeta lo demás', { skip: !fs.existsSync(exe) }, async () => {
  const x = exporter('mundo'), packs = project('mundo'), w = path.join(tmp, 'mundo1');
  fs.mkdirSync(path.join(w, 'db'), { recursive: true }); fs.writeFileSync(path.join(w, 'level.dat'), 'nivel'); fs.writeFileSync(path.join(w, 'db/LOCK'), '');
  fs.writeFileSync(path.join(w, 'world_behavior_packs.json'), js([{ pack_id: 'otro', version: [1, 0, 0] }])); fs.mkdirSync(path.join(w, 'behavior_packs/Ajeno'), { recursive: true }); fs.writeFileSync(path.join(w, 'behavior_packs/Ajeno/manifest.json'), js({ header: { uuid: 'otro' } }));
  const b = await x.build(packs, 'produccion'), r = await x.install(b, w, 'Mi mundo');
  assert.equal(fs.readFileSync(path.join(r.copy, 'world_behavior_packs.json'), 'utf8').includes('a1111111'), false); assert.equal(fs.readFileSync(path.join(r.copy, 'level.dat'), 'utf8'), 'nivel');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(w, 'world_behavior_packs.json'))).map((p) => p.pack_id), ['a1111111-1111-4111-8111-111111111111', 'otro']); assert.deepEqual(fs.readdirSync(path.join(w, 'behavior_packs')).sort(), ['Ajeno', 'Mi añadido BP']);
  fs.writeFileSync(path.join(w, 'behavior_packs/Mi añadido BP/sobra.json'), '{}'); await new Promise((o) => setTimeout(o, 1100)); await x.install(b, w, 'Mi mundo');
  assert.deepEqual(fs.readdirSync(path.join(w, 'behavior_packs')).sort(), ['Ajeno', 'Mi añadido BP']); assert.ok(!fs.existsSync(path.join(w, 'behavior_packs/Mi añadido BP/sobra.json')));
  // Si no se puede copiar, no se toca
  const no = createExporter({ exe, sha: null, temp: path.join(tmp, 'temp'), copies: path.join(w, 'level.dat', 'x') }), was = fs.readFileSync(path.join(w, 'world_behavior_packs.json'), 'utf8'); await assert.rejects(no.install(b, w), /no se ha tocado/); assert.equal(fs.readFileSync(path.join(w, 'world_behavior_packs.json'), 'utf8'), was);
  const s = path.join(tmp, 'bds'); await assert.rejects(x.serverWorld(s), /server\.properties/); fs.mkdirSync(s); fs.writeFileSync(path.join(s, 'server.properties'), 'gamemode=survival\r\nlevel-name=Mi nivel\r\n'); assert.equal(await x.serverWorld(s), path.join(s, 'worlds', 'Mi nivel')); fs.writeFileSync(path.join(s, 'server.properties'), 'level-name=../../x'); await assert.rejects(x.serverWorld(s), /no es válido/);
});

test('exportar: se niega a usar un esbuild cambiado', async () => { const x = createExporter({ exe, sha: 'x', temp: path.join(tmp, 'temp'), copies: tmp }); const r = await x.build(project('huella'), 'produccion'); assert.match(js(r.problems), /no es el original/); });

test('GameTest: compila contra los tipos oficiales y la plataforma se puede leer', { skip: !fs.existsSync('libs/types/index.json') }, () => {
  const info = JSON.parse(fs.readFileSync('libs/types/index.json', 'utf8')), v = (m) => info.tags[m].beta ?? info.tags[m].latest, files = new Map([['/p/main.js', testScript({ ns: 'demo', name: 'Demo */ x', entities: ['demo:a'], items: ['demo:b'], blocks: ['demo:c'] })]]);
  for (const m of ['server', 'server-gametest', 'common', 'server-admin', 'server-net']) for (const f of info.files[m][v(m)] ?? []) files.set(`/p/node_modules/@minecraft/${m}/${f}`, fs.readFileSync(`libs/types/${m}/${v(m)}/${f}`, 'utf8'));
  const opts = { target: 9, module: 99, moduleResolution: 100, allowJs: true, checkJs: true, strict: true, noEmit: true, skipLibCheck: true, noLib: true, types: [] };
  const lib = 'interface Array<T>{[n:number]:T;length:number;[Symbol.iterator]():any} interface Boolean{} interface Function{} interface CallableFunction{} interface NewableFunction{} interface IArguments{} interface Number{} interface Object{} interface RegExp{} interface String{replace(a:any,b:string):string} interface SymbolConstructor{readonly iterator:unique symbol} declare var Symbol:SymbolConstructor; interface Promise<T>{} interface Record1{} type Record<K extends keyof any,T>={[P in K]:T}; type Partial<T>={[P in keyof T]?:T[P]}; type Exclude<T,U>=T extends U?never:T; type Pick<T,K extends keyof T>={[P in K]:T[P]}; type Omit<T,K extends keyof any>=Pick<T,Exclude<keyof T,K>>; type Required<T>={[P in keyof T]-?:T[P]}; type Readonly<T>={readonly [P in keyof T]:T[P]}; interface Error{} interface Date{} interface Uint8Array{} interface Iterable<T>{[Symbol.iterator]():any} interface Generator<T=any,R=any,N=any>{[Symbol.iterator]():any} interface Iterator<T>{} interface IteratorResult<T>{} interface IterableIterator<T>{} interface Map<K,V>{} interface Set<T>{} interface ReadonlyArray<T>{} type InstanceType<T>=any; type NonNullable<T>=T&{}; type ReturnType<T>=any; type Parameters<T>=any; type Extract<T,U>=T extends U?T:never;';
  files.set('/p/lib.d.ts', lib);
  const host = { getSourceFile: (f, l) => (files.has(f) ? ts.createSourceFile(f, files.get(f), l) : undefined), getDefaultLibFileName: () => 'lib.d.ts', writeFile() {}, getCurrentDirectory: () => '/p', getCanonicalFileName: (f) => f, useCaseSensitiveFileNames: () => true, getNewLine: () => '\n', fileExists: (f) => files.has(f), readFile: (f) => files.get(f), directoryExists: () => true, getDirectories: () => [] };
  const prog = ts.createProgram(['/p/main.js', '/p/lib.d.ts'], opts, host), src = prog.getSourceFile('/p/main.js'), l = [...prog.getSyntacticDiagnostics(src), ...prog.getSemanticDiagnostics(src)].map((d) => ts.flattenDiagnosticMessageText(d.messageText, ' '));
  assert.deepEqual(l, []);
  const s = new Structure(readNbt(arena())); assert.deepEqual(s.size, [5, 6, 5]); assert.equal(s.palette[s.at(2, 0, 2)].name, 'minecraft:stone'); assert.equal(s.palette[s.at(2, 1, 2)].name, 'minecraft:air');
  const m = JSON.parse(testManifest({ name: 'x', uuids: ['a', 'b', 'c'], engine: [1, 26, 70], server: '2.13.0-beta' })); assert.equal(m.dependencies[1].module_name, '@minecraft/server-gametest');
});
