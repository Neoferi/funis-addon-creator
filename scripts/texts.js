/**
 * Textos del programa. En el código están en español; al compilar, los que figuran en src/i18n se cambian por
 * llamadas al traductor. Así solo se traduce lo que escribió el programa, nunca nombres ni datos del usuario.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'acorn';

const parsed = (code) => parse(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowHashBang: true });
/** Textos literales de un archivo. Una plantilla `Hola ${x}` se representa como «Hola {0}». */
export function literals(code) {
  const out = [];
  const walk = (n, parent, key) => {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'Literal' && typeof n.value === 'string') {
      const fixed = /^(Import|Export)/.test(parent.type) || (key === 'key' && !parent.computed) || (parent.type === 'ExpressionStatement' && parent.directive);
      if (!fixed) out.push({ start: n.start, end: n.end, line: n.loc.start.line, text: n.value, args: [] });
      return;
    }
    if (n.type === 'TemplateLiteral' && parent.type !== 'TaggedTemplateExpression') out.push({ start: n.start, end: n.end, line: n.loc.start.line, text: n.quasis.map((q, i) => q.value.cooked + (i < n.expressions.length ? `{${i}}` : '')).join(''), args: n.expressions.map((e) => [e.start, e.end]) });
    for (const k of Object.keys(n)) {
      if (k === 'loc') continue;
      const v = n[k];
      if (Array.isArray(v)) v.forEach((x) => walk(x, n, k)); else if (v && typeof v === 'object') walk(v, n, k);
    }
  };
  walk(parsed(code), { type: '' }, '');
  return out;
}
/** Cambia en el código los textos conocidos por llamadas a __t. */
export function wrap(code, known) {
  const list = literals(code).filter((x) => known.has(x.text));
  if (!list.length) return code;
  const build = (from, to) => {
    let s = '', at = from;
    for (const x of list.filter((l) => l.start >= from && l.end <= to && !list.some((o) => o !== l && o.start >= from && o.end <= to && o.start <= l.start && o.end >= l.end)).sort((a, b) => a.start - b.start)) {
      s += code.slice(at, x.start) + `__t(${[JSON.stringify(x.text), ...x.args.map(([a, b]) => `(${inner(a, b)})`)].join(',')})`;
      at = x.end;
    }
    return s + code.slice(at, to);
  };
  const inner = (a, b) => build(a, b);
  return build(0, code.length);
}
export const LANGS = ['en', 'it', 'zh', 'ja', 'pt'];
/** Diccionarios: src/i18n/NN.txt con bloques «español / en / it / zh / ja / pt», separados por una línea vacía. */
export function readTexts(root) {
  const dir = path.join(root, 'src/i18n'), all = new Map();
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.txt')).sort() : []) {
    for (const block of fs.readFileSync(path.join(dir, f), 'utf8').replaceAll('\r', '').split(/\n{2,}/)) {
      const l = block.split('\n').filter((x) => x && !x.startsWith('#'));
      if (!l.length) continue;
      if (l.length !== 6) throw new Error(`${f}: faltan idiomas en «${l[0]}» (${l.length} líneas)`);
      const un = (s) => s.replaceAll('\\n', '\n').replaceAll('\\s', ' '), [es, ...rest] = l.map(un), holes = (s) => (s.match(/\{\d+\}/g) ?? []).sort().join();
      rest.forEach((s, i) => { if (holes(s) !== holes(es)) throw new Error(`${f}: huecos distintos en ${LANGS[i]} de «${es}»`); });
      if (all.has(es)) throw new Error(`${f}: repetido «${es}»`);
      all.set(es, rest);
    }
  }
  return all;
}
