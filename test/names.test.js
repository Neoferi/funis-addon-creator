import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as acorn from 'acorn';

/** Nombres que un módulo usa sin declararlos ni importarlos. El empaquetador no avisa y solo falla al llegar a esa línea. */
export function undeclared(src) {
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true }), out = new Map();
  const names = (p, s) => { if (!p) return; if (p.type === 'Identifier') s.add(p.name); else if (p.type === 'ObjectPattern') p.properties.forEach((x) => names(x.value ?? x.argument, s)); else if (p.type === 'ArrayPattern') p.elements.forEach((x) => names(x, s)); else if (p.type === 'AssignmentPattern') names(p.left, s); else if (p.type === 'RestElement') names(p.argument, s); };
  const kids = (n) => Object.entries(n).filter(([k]) => k !== 'type').flatMap(([, v]) => (Array.isArray(v) ? v : [v])).filter((x) => x && typeof x.type === 'string');
  const fn = (n) => /Function/.test(n.type);
  /** Lo que declara un ámbito, sin entrar en las funciones de dentro. */
  const scope = (n) => { const s = new Set(['arguments']); if (fn(n)) { n.params.forEach((p) => names(p, s)); if (n.id) s.add(n.id.name); } if (n.type === 'ClassExpression' && n.id) s.add(n.id.name); const go = (x) => { if (x.type === 'VariableDeclaration') x.declarations.forEach((d) => names(d.id, s)); else if ((x.type === 'FunctionDeclaration' || x.type === 'ClassDeclaration') && x.id) s.add(x.id.name); else if (x.type === 'ImportDeclaration') x.specifiers.forEach((i) => s.add(i.local.name)); else if (x.type === 'CatchClause') names(x.param, s); if (!fn(x)) kids(x).forEach(go); }; kids(n).forEach(go); return s; };
  const walk = (n, up, chain) => {
    if (n.type === 'Program' || fn(n) || n.type === 'ClassExpression') chain = [...chain, scope(n)];
    if (n.type === 'Identifier') {
      const label = /^(Break|Continue|Labeled)Statement$/.test(up.type), member = (up.type === 'MemberExpression' && up.property === n && !up.computed) || (/^(Property|MethodDefinition|PropertyDefinition)$/.test(up.type) && up.key === n && !up.computed && !(up.shorthand && up.value === n)), other = /^(Import|Export)\w*Specifier$/.test(up.type) || up.type === 'MetaProperty';
      if (!label && !member && !other && !chain.some((s) => s.has(n.name))) out.set(n.name, n.loc.start.line);
    }
    kids(n).forEach((k) => walk(k, n, chain));
  };
  walk(ast, {}, []);
  return out;
}
const WEB = 'window document navigator localStorage sessionStorage location HTMLElement HTMLCanvasElement HTMLInputElement HTMLTextAreaElement HTMLImageElement Element Node Image ImageData OffscreenCanvas createImageBitmap Path2D FileReader File DOMRect DOMParser ResizeObserver IntersectionObserver MutationObserver PerformanceObserver requestAnimationFrame cancelAnimationFrame requestIdleCallback getComputedStyle matchMedia innerWidth innerHeight devicePixelRatio KeyboardEvent MouseEvent PointerEvent CustomEvent Audio AudioContext Worker self postMessage onmessage addEventListener removeEventListener dispatchEvent getSelection CSS WebGL2RenderingContext WebGLRenderingContext speechSynthesis Option NodeFilter XMLSerializer DragEvent InputEvent ClipboardItem MediaRecorder screen importScripts'.split(' ');
test('ningún módulo usa un nombre que no existe', () => {
  const own = new Set([...WEB, ...Object.getOwnPropertyNames(globalThis), 'require', '__dirname', '__filename', 'undefined']), bad = [];
  for (const f of fs.readdirSync('src', { recursive: true }).map(String).filter((x) => x.endsWith('.js'))) for (const [n, line] of undeclared(fs.readFileSync('src/' + f, 'utf8'))) if (!own.has(n) && !/^__[A-Z_]+__$/.test(n)) bad.push(`${f}:${line} ${n}`);
  assert.deepEqual(bad, []);
});
test('la comprobación de nombres encuentra los que faltan y no se confunde', () => {
  assert.deepEqual([...undeclared('import { a } from "x"; const { b, c: [d] } = a; function f(e = d) { return falta(e.g, { h: b, i }); } class K { j() { return arguments; } } f(K);').keys()], ['falta', 'i']);
});
