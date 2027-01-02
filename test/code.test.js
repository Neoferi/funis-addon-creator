/** Programación: revisión de scripts, mapas de líneas, depurador, registro del juego, historial y reemplazo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as C from '../src/shared/scripts.js';
import { frame, Splitter, fromGame, toGame } from '../src/shared/debugproto.js';
import { createDebugger } from '../src/main/debugger.js';
import { parseLog, refIndex, refsIn } from '../src/shared/gamelog.js';
import { createGameLog } from '../src/main/gamelog.js';
import { SNIPPETS } from '../src/shared/snippets.js';
import * as P from '../src/main/packs.js';

const wait = async (f, ms = 4000) => { const t = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t > ms) throw new Error('tiempo agotado'); await new Promise((r) => setTimeout(r, 15)); } };

test('importaciones: se leen las de verdad y no las de comentarios o textos', () => {
  const s = `import { world } from '@minecraft/server';\nimport * as ui from "@minecraft/server-ui"\n// import x from './no.js'\n/* import y from './no2.js' */\nimport './lado.js';\nexport { a } from './otro';\nimport {\n  b,\n  c,\n} from './varias.js';\nconst t = \`import z from './no3.js'\`;\nconst u = await import('./tarde.js');\nimport type { T } from './tipos';\n`;
  const l = C.imports(s);
  assert.deepEqual(l.map((x) => x.from), ['@minecraft/server', '@minecraft/server-ui', './lado.js', './otro', './varias.js', './tarde.js', './tipos']);
  for (const x of l) assert.equal(s.slice(x.at, x.at + x.from.length), x.from);
  assert.equal(l.at(-1).type, true);
  assert.equal(C.blank(s).length, s.length);
});

test('scripts: módulos sin declarar, archivos que faltan y scripts sueltos', () => {
  const man = { modules: [{ type: 'data' }, { type: 'script', entry: 'scripts/main.js' }], dependencies: [{ module_name: '@minecraft/server', version: '2.0.0' }] };
  const src = new Map([['scripts/main.js', "import { world } from '@minecraft/server';\nimport { ActionFormData } from '@minecraft/server-ui';\nimport './a.js';\nimport './b';\nimport './falta.js';\nimport fs from 'fs';\nimport '../../fuera.js';\nimport './c.ts';"], ['scripts/a.js', ''], ['scripts/b/index.js', "import '../lib.js'"], ['scripts/lib.ts', ''], ['scripts/c.ts', ''], ['scripts/solo.js', ''], ['scripts/gen.js', 'x\n' + C.MARK + 'gen.ts\n'], ['scripts/x.d.ts', '']]);
  const l = C.checkAll(src, man, (r) => src.has(r));
  assert.deepEqual(l.filter((x) => x.severity === 'error').map((x) => x.line), [2, 5, 6, 7, 8]);
  assert.deepEqual(l.filter((x) => x.severity === 'info').map((x) => x.rel).sort(), ['scripts/solo.js']);
  const cmd = (n) => `registry.registerCommand({ name: '${n}' }, () => {});\n`, both = new Map([['scripts/main.js', `import './a.js';\nimport './funis_ui.js';\nimport './suelto.js';`], ['scripts/a.js', "// comando({ nombre: 'x:no' })\ncomando({ nombre: 'x:misiones', hacer() {} });"], ['scripts/funis_ui.js', 'const NS = "x";\nfor (const id of ["tienda","misiones"]) {\n    try {\n      customCommandRegistry.registerCommand({ name: NS + ":" + id }, () => {});\n} catch (e) {} }'], ['scripts/suelto.js', cmd('x:otro')]]);
  const twice = C.checkAll(both, { modules: [{ type: 'script', entry: 'scripts/main.js' }] }, (r) => both.has(r)).filter((x) => /ya se registra/.test(x.message)); assert.equal(twice.length, 1); assert.match(twice[0].message, /«\/x:misiones»/); assert.deepEqual(C.commandsOf(both.get('scripts/a.js')).map((x) => x.name), ['x:misiones']);
  assert.match(C.checkAll(new Map([['scripts/m.js', '']]), { modules: [] }, () => true)[0].message, /no tiene un módulo/);
  assert.match(C.checkAll(new Map(), man, () => false)[0].message, /no existe/);
  assert.deepEqual(C.checkAll(src, null, (r) => src.has(r)).filter((x) => /manifest/.test(x.message)), []);
});

test('importar solo: añade el nombre donde toca', () => {
  const ap = (s, m, n) => { const e = C.importEdit(s, m, n); return e ? s.slice(0, e.at) + e.text + s.slice(e.at) : s; };
  assert.equal(ap("import { world } from '@minecraft/server';\n", '@minecraft/server', ['world', 'system']), "import { world, system } from '@minecraft/server';\n");
  assert.equal(ap("import {\n  world,\n} from '@minecraft/server';\n", '@minecraft/server', ['system']), "import {\n  world, system\n} from '@minecraft/server';\n");
  assert.equal(ap('let a;\r\n', './x.js', ['b']), "import { b } from './x.js';\r\nlet a;\r\n");
  assert.equal(C.importEdit("import { world as w } from '@minecraft/server';", '@minecraft/server', ['world']), null);
  assert.equal(C.importEdit("import * as mc from '@minecraft/server';", '@minecraft/server', ['world']), null);
  assert.match(ap("import type { Player } from '@minecraft/server';\n", '@minecraft/server', ['world']), /^import \{ world \}/);
  assert.deepEqual(C.exportsOf('export declare class World {\n}\nexport interface A {}\nexport const x = 1;\ninterface No {}').map((x) => x.name), ['World', 'A', 'x']);
  for (const s of SNIPPETS) { assert.match(s.id, /^mc-/); assert.ok(s.body.includes('$')); }
});

test('mapa de líneas entre .ts y .js', () => {
  // AAAA: línea 1 -> 1; ;AAGA: línea 3 -> 4; AACA: siguiente
  const m = C.lineMap('AAAA;;AAGA;AACA,CAAC');
  assert.deepEqual(m, [[1, 1], [3, 4], [4, 5]]);
  assert.equal(C.toJs(m, 4), 3); assert.equal(C.toJs(m, 2), 3); assert.equal(C.toTs(m, 4), 5); assert.equal(C.toTs(m, 2), 1);
});

test('buscar: mayúsculas, palabra completa y signos especiales', () => {
  const n = (q, t, o) => t.match(C.finder(q, o))?.length ?? 0;
  assert.equal(n('Pan', 'pan PAN Pan pánico empanada'), 4);
  assert.equal(n('Pan', 'pan PAN Pan', { exact: true }), 1);
  assert.equal(n('pan', 'pan empanada pan_a (pan)', { word: true }), 2);
  assert.equal(n('a.b(c)', 'a.b(c) axb(c)'), 1);
  assert.equal('x$1'.replace(C.finder('x$1'), () => '$&'), '$&');
});

test('depurador: trama partida, unida y basura', () => {
  const a = frame({ type: 'a', t: 'ñandú' }), b = frame({ type: 'b' }), all = new Uint8Array([...a, ...b]);
  assert.match(new TextDecoder().decode(a), /^[0-9a-f]{8}\n\{.*\}\n$/s);
  const one = new Splitter(), out = [];
  for (const x of all) out.push(...one.push(new Uint8Array([x])));
  assert.deepEqual(out.map((x) => x.type), ['a', 'b']);
  assert.equal(out[0].t, 'ñandú');
  assert.equal(new Splitter().push(all).length, 2);
  assert.throws(() => new Splitter().push(new TextEncoder().encode('GET / HTTP/1.1\r\n')));
  assert.throws(() => new Splitter().push(new TextEncoder().encode('ffffffff\n{}')));
  assert.equal(fromGame('sub\\x.js'), 'scripts/sub/x.js'); assert.equal(fromGame('scripts/x.js'), 'scripts/x.js'); assert.equal(toGame('scripts/a/b.js'), 'a/b.js');
});

/** Juego simulado con el protocolo publicado por Mojang. */
function fakeGame(sock, version = 8) {
  const split = new Splitter(), seen = [];
  sock.on('data', (d) => {
    for (const m of split.push(d)) {
      seen.push(m);
      if (m.type !== 'request') continue;
      const { command, args, request_seq } = m.request;
      const body = { setBreakpoints: () => ({ breakpoints: args.breakpoints.map((l) => ({ verified: l < 50 })) }), stackTrace: () => [{ id: 0, name: 'saludar', filename: 'main.js', line: 5, column: 1 }], scopes: () => [{ name: 'Local', reference: 1, expensive: false }], variables: () => [{ name: 'vida', value: '20', type: 'number', variablesReference: 0 }], continue: () => null }[command];
      sock.write(frame(body ? { type: 'response', request_seq, body: body() } : { type: 'response', request_seq, error: 'no se puede' }));
    }
  });
  sock.on('error', () => {});
  sock.write(frame({ type: 'event', event: { type: 'ProtocolEvent', version, plugins: [{ name: 'Mi addon', module_uuid: 'u-1' }], require_passcode: false } }));
  return seen;
}
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

for (const version of [8, 4]) test(`depurador: sesión completa con un juego simulado (protocolo ${version})`, async (t) => {
  const ev = [], d = createDebugger({ emit: (e) => ev.push(e) }), port = await freePort(), st = (s) => ev.find((e) => e.state === s);
  t.after(() => d.stop());
  await d.start('listen', port);
  assert.ok(st('waiting'));
  const sock = net.connect(port, '127.0.0.1'), seen = fakeGame(sock, version);
  await wait(() => st('choose'));
  assert.deepEqual(st('choose').plugins, [{ name: 'Mi addon', uuid: 'u-1' }]);
  await d.breakpoints([{ path: 'main.js', lines: [5, 80] }], true);
  await d.begin('u-1', null);
  await wait(() => seen.some((m) => m.type === 'resume'));
  const kinds = seen.map((m) => m.request?.command ?? m.type);
  assert.deepEqual(kinds, ['protocol', version === 8 ? 'setBreakpoints' : 'breakpoints', 'stopOnException', 'resume']);
  assert.deepEqual(seen[0], { type: 'protocol', version, target_module_uuid: 'u-1' });
  sock.write(frame({ type: 'event', event: { type: 'StoppedEvent', reason: 'breakpoint', thread: 1 } }));
  await wait(() => st('paused'));
  assert.equal((await d.command('stackTrace', { threadId: 1 }))[0].line, 5);
  assert.equal((await d.command('variables', { variablesReference: 1 }))[0].value, '20');
  await assert.rejects(d.command('evaluate', { expression: 'x' }), /no se puede/);
  await assert.rejects(d.command('exec', {}), /no válidos/);
  if (version === 8) assert.deepEqual((await d.breakpoints([{ path: 'main.js', lines: [5, 80] }], true))[0].ok, [true, false]);
  const had = seen.length;
  await d.breakpoints([], true);
  await wait(() => seen.length > had);
  const last = seen.filter((m) => (m.request?.command ?? m.type).match(/reakpoints/)).at(-1);
  assert.deepEqual(version === 8 ? last.request.args : [last.path, last.breakpoints], version === 8 ? { path: 'main.js', breakpoints: [] } : ['main.js', undefined]);
  await d.command('continue', {});
  assert.equal(d.state.state, 'running');
  // Un segundo juego no entra
  const two = net.connect(port, '127.0.0.1');
  await new Promise((r) => { two.on('close', r); two.on('error', () => {}); });
  sock.write('esto no es una trama\n');
  await new Promise((r) => { sock.on('close', r); });
  await wait(() => ev.at(-1).state === 'waiting');
  assert.ok(ev.some((e) => e.type === 'print' && e.level === 3));
  await assert.rejects(d.command('pause', {}), /no está conectado/);
  await d.stop();
  assert.equal(d.state.state, 'off');
  await d.start('listen', port); await d.stop(); // el puerto queda libre
});

test('depurador: servidor dedicado, puerto ocupado y puerto no válido', async () => {
  const ev = [], d = createDebugger({ emit: (e) => ev.push(e) }), port = await freePort();
  await assert.rejects(d.start('connect', port), /No hay ningún servidor/);
  const s = net.createServer((k) => fakeGame(k)).listen(port, '127.0.0.1');
  await new Promise((r) => { s.once('listening', r); });
  await assert.rejects(d.start('listen', port), /ya lo usa otro/);
  await d.start('connect', port);
  await wait(() => ev.some((e) => e.state === 'choose'));
  await d.stop(); s.close();
  await assert.rejects(d.start('listen', 80), /entre 1024/);
});

test('registro del juego: entradas, archivos nombrados y otros addons', () => {
  const l = parseLog(['basura', '14:13:36[Scripting][error]-Unhandled promise rejection: TypeError: x is not a function', '    at saludar (sub/main.js:12)', '    at <anonymous> (main.js:3:5)', '', '14:13:37[Json][error]-Oso | %APPDATA%/Minecraft Bedrock/Users/Shared/games/com.mojang/development_behavior_packs/Mi Addon BP/entities/oso.json | minecraft:entity | falta algo', '14:13:38[Item][warning]-Item x:y no existe']);
  assert.equal(l.length, 3); assert.equal(l[0].level, 'error'); assert.match(l[0].text, /main\.js:3:5/);
  const ix = refIndex([{ id: 'b', kind: 'BP', folder: 'Mi Addon BP', files: ['scripts/sub/main.js', 'scripts/main.js', 'entities/oso.json', 'manifest.json'] }, { id: 'r', kind: 'RP', folder: 'Mi Addon RP', files: ['entities/oso.json', 'manifest.json'] }]);
  assert.deepEqual(refsIn(l[0].text, ix), [{ id: 'b', rel: 'scripts/sub/main.js', line: 12 }, { id: 'b', rel: 'scripts/main.js', line: 3 }]);
  assert.deepEqual(refsIn(l[1].text, ix).map((x) => x.id + x.rel), ['bentities/oso.json']);
  assert.deepEqual(refsIn('a | x/development_behavior_packs/Otro BP/entities/oso.json | b', ix), []);
  assert.deepEqual(refsIn('a | x/minecraftWorlds/zz=/behavior_packs/Mi Addon/entities/oso.json | b', ix).map((x) => x.id), ['b']);
});

test('registro del juego: sigue el archivo más reciente y agrupa lo repetido', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fac-log-')), ev = [], g = createGameLog({ dirs: () => [dir, path.join(dir, 'nada')], emit: (e) => ev.push(e) }), line = (t, m) => `${t}[Json][error]-${m}\r\n`;
  try {
    fs.writeFileSync(path.join(dir, 'otro.txt'), 'x');
    g.start();
    await wait(() => ev.some((e) => e.name === null));
    const a = path.join(dir, 'ContentLog2026-01-01_1.txt');
    fs.writeFileSync(a, (line('10:00:00', 'viejo ' + 'x'.repeat(100)).repeat(15000)) + line('10:00:01', 'b').repeat(3) + '10:00:02[Json][err');
    const first = await wait(() => ev.find((e) => e.name));
    assert.equal(first.reset, true); assert.deepEqual(first.entries.map((e) => [e.text[0], e.count > 1]), [['v', true], ['b', true]]);
    assert.equal(first.entries[1].count, 3);
    fs.appendFileSync(a, 'or]-c\r\n   sigue\r\n');
    const next = await wait(() => ev.find((e) => e.entries.some((x) => x.text.startsWith('c'))));
    assert.equal(next.reset, false); assert.equal(next.entries.length, 1);
    g.stop();
    const n = ev.length;
    fs.appendFileSync(a, line('10:00:03', 'd'));
    await new Promise((r) => setTimeout(r, 1300));
    assert.equal(ev.length, n);
  } finally { g.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('historial: guarda versiones, las lista y no sale de su carpeta', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fac-hist-')), bp = path.join(dir, 'Users/U/games/com.mojang/development_behavior_packs/Uno BP');
  try {
    fs.mkdirSync(path.join(bp, 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(bp, 'manifest.json'), '{}'); fs.writeFileSync(path.join(bp, 'scripts/a.js'), 'uno');
    P.configurePacks({ usersDir: path.join(dir, 'Users'), backupDir: path.join(dir, 'copias') });
    const id = (await P.scanPacks()).projects[0].bp.id, enc = (s) => new TextEncoder().encode(s), dec = (d) => new TextDecoder().decode(d);
    assert.deepEqual(await P.history(id, 'scripts/a.js'), []);
    let { mtime } = await P.readFile(id, 'scripts/a.js');
    ({ mtime } = await P.writeFile(id, 'scripts/a.js', enc('dos'), mtime));
    ({ mtime } = await P.writeFile(id, 'scripts/a.js', enc('tres'), mtime)); // demasiado seguido: no guarda otra
    assert.equal((await P.history(id, 'scripts/a.js')).length, 1);
    await P.writeFile(id, 'scripts/a.js', enc('cuatro'), mtime, true);
    fs.writeFileSync(path.join(bp, 'scripts/a.js.js'), 'x'); await P.writeFile(id, 'scripts/a.js.js', enc('y'), (await P.readFile(id, 'scripts/a.js.js')).mtime);
    const l = await P.history(id, 'scripts/a.js');
    assert.equal(l.length, 2);
    assert.deepEqual([dec(await P.historyRead(id, 'scripts/a.js', l[0].time)), dec(await P.historyRead(id, 'scripts/a.js', l[1].time))], ['tres', 'uno']);
    await assert.rejects(P.historyRead(id, '../a.js', l[0].time)); await assert.rejects(P.history(id, '../../x')); await assert.rejects(P.historyRead(id, 'scripts/a.js', 1.5)); await assert.rejects(P.historyRead(id, 'scripts/a.js', 5), /ya no está/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---------- Scripts en un addon que no los tenía, y variables de las features ----------
test('manifest: se añade solo el módulo de scripts, con la versión del addon', async () => {
  const { addScriptModule } = await import('../src/shared/ui.js');
  const base = '{\n\t// mío\n\t"format_version": 2,\n\t"header": { "name": "a", "uuid": "u", "version": [1,0,0], "min_engine_version": [1,21,60] },\n\t"modules": [{ "type": "data", "uuid": "d", "version": [1,0,0] }]\n}\n';
  const t = addScriptModule(base, 'scripts/uno.ts', 'nuevo'), { parseJsonc } = await import('../src/shared/jsonc.js'), m = parseJsonc(t);
  assert.ok(t.includes('// mío')); assert.deepEqual(m.modules[1], { type: 'script', language: 'javascript', uuid: 'nuevo', version: [1, 0, 0], entry: 'scripts/uno.js' });
  assert.deepEqual(m.dependencies, [{ module_name: '@minecraft/server', version: '1.17.0' }]); assert.equal(addScriptModule(t, 'scripts/dos.js', 'x'), null);
  const own = parseJsonc(addScriptModule(base.replace('"modules"', '"dependencies": [{ "module_name": "@minecraft/server", "version": "1.9.0" }], "modules"'), 'scripts/main.js', 'x')); assert.equal(own.dependencies.length, 1); assert.equal(own.dependencies[0].version, '1.9.0');
});
test('features: variables que el juego no da', async () => {
  const { featureVars } = await import('../src/shared/molang.js'), n = (s, o) => featureVars(s, o).length;
  assert.equal(n('query.heightmap(v.worldx, variable.worldz)', { scatter: true }), 0); assert.equal(n('variable.worldy + 1', { scatter: true }), 1); assert.equal(n('variable.worldy + 1'), 0);
  assert.match(featureVars('variable.wordlx')[0].message, /variable\.worldx/); assert.equal(n('variable.mi_altura'), 0); assert.equal(n('variable.originz2 = variable.worldx; return variable.originz2;'), 0); assert.equal(n('variable.worldx +'), 0);
});

test('una función que empieza vacía y luego se reemplaza se reconoce; las demás no', () => {
  const at = (src, call) => C.replacedLater(src, src.lastIndexOf(call) + call.indexOf('1')), use = '\nhits(1, 2);';
  assert.deepEqual(at('let hits = () => {};\nfoo(() => { hits = (a, b) => a; });' + use, 'hits(1'), { name: 'hits', line: 2 });
  assert.deepEqual(at('let n = 0, hits = function () {};\n\nhits = other;\nrun(() => hits?.(fn(2)[0], 1));', 'hits?.(fn(2)[0], 1'), { name: 'hits', line: 3 });
  for (const src of ['let hits = () => {};', 'const hits = () => {};', 'let hits = (a) => {};\nhits = b;', 'let hits = () => {};\nif (hits == b) {}', 'let hits = () => {};\nx.hits = b;', 'function hits() {}']) assert.equal(at(src + use, 'hits(1'), null, src);
  assert.equal(at('let hits = () => {};\nhits = b;\nx.hits(1, 2);', 'hits(1'), null, 'la de otro objeto no cuenta');
});
