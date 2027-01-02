import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as services from '../node_modules/monaco-editor/esm/vs/languages/features/typescript/lib/typescriptServices.js';
import { readBlocks, walk } from '../src/shared/blockast.js';
import * as E from '../src/shared/blockedit.js';
import { typesOf } from '../src/shared/blocktypes.js';
import { SNIPPETS } from '../src/shared/snippets.js';
const ts = services.typescript, parse = (code, name = 'a.ts') => ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true), tree = (code, name) => { const sf = parse(code, name); assert.equal(sf.parseDiagnostics.length, 0, 'no se entiende: ' + code + '\n' + sf.parseDiagnostics[0]?.messageText); return { ...readBlocks(ts, sf), top: true }; }, all = (b) => b.items.flatMap((x) => [...walk(x)]);
const bodies = (b, out = [b]) => { for (const n of all(b)) for (const x of n.b) out.push(x); return out; }, bare = (s) => s.replace(/\s+/g, '');
const sample = `import { world } from '@minecraft/server';
// saluda
world.afterEvents.playerSpawn.subscribe((ev) => {
	const p = ev.player;
	if (ev.initialSpawn) p.sendMessage('Hola');
	else if (p.level > 3) { p.kill(); } // fin
	// suelta
});

export function f(a, b) { return a + b; }
`;
const files = []; for (const d of ['src/shared', 'src/renderer', 'src/main', 'test']) for (const f of fs.readdirSync(d)) if (/\.(js|mjs)$/.test(f)) files.push(path.join(d, f));

test('código real: cada bloque apunta a su trozo y nada se queda fuera', () => {
  let n = 0, raw = 0; for (const f of files) { const code = fs.readFileSync(f, 'utf8'), t = tree(code, f.replace(/mjs$/, 'js')); for (const x of all(t)) { n++; if (x.k === 'code') raw++; assert.ok(x.s >= 0 && x.e >= x.s && x.e <= code.length); } for (const b of bodies(t)) { let last = b.s; for (const x of b.items) { assert.ok(E.startOf(x) >= last && x.e <= b.e, `${f}: ${code.slice(x.s, x.s + 60)}`); last = x.e; } } }
  assert.ok(n > 100000 && raw / n < 0.01, `${raw} de ${n} sin bloque propio`);
});
test('TypeScript y todo el lenguaje', () => {
  const t = tree(`interface A<T> extends B { x?: number; m(): void }\ntype C = A<string> | null;\nenum D { Uno = 1, Dos }\nabstract class E<T> extends F implements G { private static readonly n: number = 1; #p?: string; constructor(public a: number) { super(); } get v() { return 1 } set v(x) {} static { } async *g() { yield* h(); } }\nnamespace N { export const z = 1 }\nlet q = <const T,>(a: T, ...r: number[]): a is T => true;\na: for (const [k, v] of m) { if (k) continue a; else break a; }\nfor await (const x of y) z!.w?.[0]?.();\ndo { i++ } while (i < 3)\ntry { throw new Error('x') } catch { } finally { debugger }\nexport default q satisfies any;\nexport * from './x.js';\nconst { a = 1, ...rest } = { ...b, c, 'd-e': 2, f() {}, get h() { return 1 } } as any;\nx ??= y ? z : void 0; delete x.y; typeof x === 'string' && /a/g.test(x);\nawait f(\`a\${b}c\${d}\`);`);
  const k = new Set(all(t).map((x) => x.k)); for (const x of ['iface', 'type', 'enum', 'class', 'field', 'ctor', 'getter', 'setter', 'static', 'method', 'label', 'forof', 'dowhile', 'try', 'exportdef', 'export', 'pair', 'short', 'spread', 'as', 'sure', 'cond', 'regex', 'tmpl', 'yield', 'delete', 'typeof', 'set', 'option', 'sig']) assert.ok(k.has(x), x);
});
test('insertar en cualquier sitio deja código válido y no pierde nada', () => {
  const codes = [sample, sample.replaceAll('\n', '\r\n'), 'if (a) b();\nelse c();\n', 'switch (a) {\n\tcase 1:\n\tcase 2: b(); break;\n\tdefault:\n}', '', '// solo\n', 'while (a);', 'class A {\n\tx = 1;\n}', 'f(function () {});\nfor (;;) { a(); b(); }', 'const a = 1 // fin'];
  for (const code of codes) { const list = bodies(tree(code)); for (let j = 0; j < list.length; j++) for (let i = 0; i <= list[j].items.length; i++) { if (list[j].kind === 'cases') continue; const add = list[j].kind === 'members' ? 'nuevo() {\n\treturn 1;\n}' : 'nuevo(() => {\n\totro();\n});', r = E.insert(code, list[j], i, add), t = tree(r.text); assert.ok(all(t).some((x) => x.f.name?.v === 'nuevo'), r.text); assert.ok(bare(r.text).replace(bare(add), '').replace(/[{}]/g, '') === bare(code).replace(/[{}]/g, '') || /while/.test(code), r.text); assert.equal(r.text.slice(r.at, r.at + 5), 'nuevo', JSON.stringify(r)); } }
});
test('quitar, duplicar, apagar y encender', () => {
  const body = () => tree(sample).items[1].l.args.items[0].b[0]; let b = body(); assert.ok(!E.remove(sample, b, b.items[0]).includes('const p')); assert.equal(bare(E.remove(sample, tree(sample), tree(sample).items[1])).includes('saluda'), false, 'su comentario se va con él');
  const iff = b.items[1], dup = E.duplicate(sample, b, iff).text; assert.equal(dup.split('ev.initialSpawn').length, 3); tree(dup); const offT = E.disable(sample, iff), t = tree(offT), note = all(t).find((x) => x.k === 'note' && x.text.includes('initialSpawn')) ?? null; assert.ok(note, offT); const on = E.enable(offT, note); assert.ok(bare(on).includes(bare("if (ev.initialSpawn) p.sendMessage('Hola');")));
  const two = 'function a() {\n\tuno();\n\tdos();\n}', fb = tree(two).items[0].b[0], o2 = tree(E.disable(two, fb.items[0])).items[0].b[0].items; assert.ok(o2.length === 2 && o2[0].off && o2[1].c === undefined, 'lo apagado no se pega al bloque de debajo'); assert.ok(!tree('// hola;\na();').items[0].off);
  const one = tree('if (a) b();'); assert.equal(bare(E.remove('if (a) b();', one.items[0].b[0], one.items[0].b[0].items[0])), 'if(a){}');
});
test('mover conserva el código y no se mete dentro de sí mismo', () => {
  const t = tree(sample), fn = t.items[1].l.args.items[0].b[0]; for (const [from, n, to, i] of [[t, t.items[2], fn, 1], [fn, fn.items[0], t, 3], [fn, fn.items[1], fn, 0], [fn, fn.items[0], fn, 3], [fn, fn.items[0], fn.items[1].b[1], 1], [t, t.items[2], t, 0], [fn, fn.items[0], fn.items[1].b[0], 0]]) { const r = E.move(sample, from, n, to, i); assert.ok(r, 'se mueve'); tree(r.text); assert.deepEqual([...bare(r.text).replace(/[{}]/g, '')].sort().join(''), [...bare(sample).replace(/[{}]/g, '')].sort().join('')); }
  assert.equal(E.move(sample, t, t.items[1], fn, 0), null); assert.equal(E.move(sample, fn, fn.items[0], fn, 1), null);
});
test('ramas, listas, funciones y comentarios', () => {
  let c = 'if (a) {\n\tb();\n}'; c = E.addBranch(c, tree(c).items[0]); c = E.addBranch(c, tree(c).items[0], 'z'); assert.equal(bare(c), 'if(a){b();}elseif(z){}else{}'); c = E.dropBranch(c, tree(c).items[0], 1); assert.equal(bare(c), 'if(a){b();}else{}'); c = E.dropBranch(c, tree(c).items[0], 1); assert.equal(bare(c), 'if(a){b();}');
  let l = 'f();'; const A = () => tree(l).items[0].l.args; l = E.addItem(l, A(), '1'); l = E.addItem(l, A(), "'b'"); l = E.addItem(l, A(), '0', 0); assert.equal(l, "f(0, 1, 'b');"); l = E.swapItems(l, A(), 0, 2); assert.equal(l, "f('b', 1, 0);"); l = E.removeItem(l, A(), 1); l = E.removeItem(l, A(), 1); l = E.removeItem(l, A(), 0); assert.equal(l, 'f();');
  const s = 'a((x) => ({ y: x }));', fn = tree(s).items[0].l.args.items[0]; assert.equal(bare(E.toSteps(s, fn)), 'a((x)=>{return{y:x};});'); let m = 'const a = 1;'; m = E.comment(m, tree(m).items[0], 'hola\nmás'); assert.equal(m, '// hola\n// más\nconst a = 1;'); m = E.comment(m, tree(m).items[0], ''); assert.equal(m, 'const a = 1;');
  let e = 'async function a() {}'; e = E.toggleMod(e, tree(e).items[0], 'export'); assert.equal(e, 'export async function a() {}'); e = E.toggleMod(e, tree(e).items[0], 'async'); assert.equal(e, 'export function a() {}'); e = E.toggleMod(e, tree(e).items[0], 'async'); assert.equal(e, 'export async function a() {}'); e = E.toggleMod(e, tree(e).items[0], 'export'); assert.equal(e, 'async function a() {}');
  const w = E.wrap(sample, tree(sample).items[2], 'try {', '} catch (e) {\n}'); tree(w.text); let y = 'try {\n\ta();\n} catch (e) {\n}'; y = E.addTry(y, tree(y).items[0], 'finally'); tree(y); assert.ok(y.includes('finally')); assert.equal(E.replace('a * b', { s: 0, e: 1 }, 'c + d', true), '(c + d) * b'); assert.equal(E.quote("l'a"), "'l\\'a'");
});

const dir = ['server', 'server-ui'].map((m) => { const d = `libs/types/${m}`, v = fs.existsSync(d) && fs.readdirSync(d).find((x) => !x.includes('beta')); return v && [m, `${d}/${v}/index.d.ts`]; }).filter(Boolean);
/** Programa de TypeScript con los tipos instalados, como en la ventana. */
function program(code) {
  const libDir = 'node_modules/monaco-editor/esm/vs/languages/features/typescript/lib/', map = new Map([['/a.ts', code], ...dir.map(([m, f]) => [`/node_modules/@minecraft/${m}/index.d.ts`, fs.readFileSync(f, 'utf8')])]); map.set('/lib.d.ts', 'interface Array<T> { length: number; [n: number]: T; push(...x: T[]): number; filter(f: (x: T) => boolean): T[] } interface String { length: number } interface Number {} interface Boolean {} interface Function {} interface CallableFunction {} interface NewableFunction {} interface Object {} interface RegExp {} interface IArguments {} interface Promise<T> {} interface Error {} declare function Symbol(): symbol; interface Record2 {}'); void libDir;
  const host = { getSourceFile: (f, v) => (map.has(f) ? ts.createSourceFile(f, map.get(f), v, true) : undefined), getDefaultLibFileName: () => '/lib.d.ts', writeFile() {}, getCurrentDirectory: () => '/', getCanonicalFileName: (f) => f, useCaseSensitiveFileNames: () => true, getNewLine: () => '\n', fileExists: (f) => map.has(f), readFile: (f) => map.get(f) };
  const p = ts.createProgram([...map.keys()], { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, strict: true }, host); return { p, sf: p.getSourceFile('/a.ts'), kit: typesOf(ts, p) };
}
test('los tipos dicen qué hay y qué se puede hacer', { skip: !dir.length }, () => {
  const { p, sf, kit } = program(sample), pos = sample.indexOf('if (ev'), t = readBlocks(ts, sf, p.getTypeChecker()); assert.equal(t.items[1].l.args.items[0].b[0].items[1].b[0].items[0].sym, 'Player.sendMessage');
  assert.equal(kit.fill(sf, pos, "{{Player}}.addTag('a')"), "p.addTag('a')"); assert.equal(kit.fill(sf, 0, '{{Player}}.kill()'), 'world.getAllPlayers()[0].kill()'); assert.equal(kit.fill(sf, pos, '{{Vector3}}'), 'p.location'); assert.deepEqual(kit.needs(sf, "system.run(() => new ItemStack('a'))"), [['@minecraft/server', ['ItemStack', 'system']]]);
  const s = sample.indexOf('p.sendMessage'), m = kit.members(sf, s, s + 1); assert.ok(m.length > 60 && m.find((x) => x.name === 'addTag').code === ".addTag('')" && m.find((x) => x.name === 'teleport').code.includes('location'), JSON.stringify(m.find((x) => x.name === 'teleport'))); assert.ok(kit.near(sf, pos).some((v) => v.code === 'ev.player' && v.ty === 'Player'));
  const c = kit.catalog(); assert.ok(c.length > 900, String(c.length)); let n = 0; for (const x of c) { const code = `async function z() {\n\t${kit.fill(sf, 0, x.code)};\n}`, q = parse(code); assert.equal(q.parseDiagnostics.length, 0, code); n++; } assert.ok(n > 900);
});
test('las plantillas de código se leen como bloques', () => { for (const s of SNIPPETS) tree(s.body.replace(/\$\{\d+\|([^,|]*)[^|]*\|\}/g, '$1').replace(/\$\{\d+:([^}]*(?:\{[^}]*\})?[^}]*)\}/g, '$1').replace(/\$\{?\d+\}?/g, '')); });
const lib = await import('../src/shared/blocklib.js');
test('todos los bloques para añadir se entienden, y los eventos y funciones con nombre existen', () => {
  for (const [cat, label, code, where] of [...lib.ITEMS, ...lib.eventItems()]) { assert.ok(lib.CATS[cat] && label, label); const c = code.replace(/\{\{\w+\}\}/g, 'x'), src = where === 'valor' ? `async () => (${c});` : where === 'clase' ? `class A { ${c} }` : where === 'forma' ? `interface A { ${c} }` : where === 'opción' ? `enum A { ${c} }` : where === 'caso' ? `switch (a) { ${c} }` : `async function f() { a: for (;;) { ${/^(import|export)/.test(c) ? '' : c}\n} }`; tree(src); }
  for (const [, code] of lib.WRAPS) tree(`async () => (${code.replace('§', 'a')});`);
  const t = dir.length && fs.readFileSync(dir[0][1], 'utf8') + fs.readFileSync(dir[1]?.[1] ?? dir[0][1], 'utf8'); if (!t) return; for (const k of Object.keys(lib.SAY)) { const [c, m] = k.split('.'); if (!m || /^(Math|String|Array|Map|Set|Object|JSON|Date|Number|console)$/.test(c)) continue; const i = t.search(new RegExp(`export (class|interface) ${c}\\b`)); assert.ok(i > 0 && new RegExp(`\\n    (static )?${m}[(<]`).test(t.slice(i, t.indexOf('\nexport ', i + 9))), k); }
  for (const w of ['after', 'before']) for (const e of Object.keys(lib.EVENTS[w])) assert.ok(new RegExp(`readonly ${e}: \\w*${w === 'after' ? 'After' : 'Before'}Event`, 'i').test(t), w + ' ' + e);
});
test('con los tipos, las acciones de la lista no tienen errores', { skip: !dir.length }, () => {
  const bad = []; const base = "import { world, system } from '@minecraft/server';\nworld.afterEvents.playerInteractWithBlock.subscribe(async (ev) => {\n\t/*aquí*/\n});\n", { sf, kit } = program(base), pos = base.indexOf('/*aquí') ; const list = lib.ITEMS.filter((x) => /^(player|entity|world|item|screen|time)$/.test(x[0]) && !/repeticion/.test(x[2]));
  const codes = list.map((x, i) => `async function f${i}(ev: import('@minecraft/server').PlayerInteractWithBlockAfterEvent) {\n${x[3] ? 'return ' : ''}${kit.fill(sf, pos, x[2])}\n}`), names = new Set(); for (const c of codes) for (const [, l] of kit.needs(sf, c)) l.forEach((n) => names.add(n)); const need = kit.needs(sf, codes.join('\n')); const r = program(`import { world, system } from '@minecraft/server';\n${need.map(([m, l]) => `import { ${l.join(', ')} } from '${m}';`).join('\n')}\n` + codes.join('\n')); for (const d of r.p.getSemanticDiagnostics(r.sf)) { const m = ts.flattenDiagnosticMessageText(d.messageText, ' '); if (!/possibly|Symbol.iterator|no exported member|Promise|Iterat|Cannot find (global|module|name '(console|Map|Set|Math)')/.test(m)) bad.push(r.sf.text.slice(d.start, d.start + 60).split('\n')[0] + ' → ' + m); } assert.deepEqual(bad, []);
});
