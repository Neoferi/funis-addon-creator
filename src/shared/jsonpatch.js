/**
 * Escribe un valor nuevo en un JSON tocando solo lo que cambia.
 * Lo demás queda letra por letra: comentarios, sangría, orden, números como «1.0» y campos que el programa no conoce.
 */
import { parseTree, findNodeAtLocation, getNodeValue } from 'jsonc-parser';
import { pretty, needsBindFormat, BIND_FORMAT } from './geo.js';
import { tryJsonc } from './jsonc.js';

const OPT = { allowTrailingComma: true, disallowComments: false, allowEmptyContent: false }, MAX_LCS = 4e6;
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
export const sameJson = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
/** Lo mismo para dos valores recién leídos de un JSON, sin copiarlos: en un modelo grande es varias veces más rápido. */
function equal(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const k = Object.keys(a);
  return k.length === Object.keys(b).length && k.every((x) => Object.hasOwn(b, x) && equal(a[x], b[x]));
}

/** Parejas [i, j] de elementos iguales y en el mismo orden. */
function common(a, b) {
  const out = []; let s = 0, x = a.length, y = b.length;
  while (s < x && s < y && a[s] === b[s]) out.push([s, s++]);
  const tail = [];
  while (x > s && y > s && a[x - 1] === b[y - 1]) tail.unshift([--x, --y]);
  const m = x - s, n = y - s;
  if (m && n && m * n <= MAX_LCS) {
    const w = n + 1, t = new Uint32Array((m + 1) * w);
    for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) t[i * w + j] = a[s + i] === b[s + j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    for (let i = 0, j = 0; i < m && j < n;) if (a[s + i] === b[s + j]) out.push([s + i++, s + j++]); else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++; else j++;
  }
  return [...out, ...tail];
}

/**
 * Orden en que se escriben las claves. JavaScript adelanta las que parecen enteros («4» antes que «0.5»), así que el orden del objeto no vale:
 * se respeta el del archivo, los tiempos van de menor a mayor y una clave nueva va detrás de la que tenía delante.
 */
function arrange(have, keys) {
  const time = (k) => /^-?\d*\.?\d+$/.test(k), left = new Set(keys), out = have.filter((k) => left.has(k)), old = new Set(out);
  if ([...have, ...keys].every(time) && have.every((k, i) => !i || +have[i - 1] <= +k)) return [...keys].sort((x, y) => x - y);
  let prev = null;
  for (const k of keys) { if (!old.has(k)) out.splice(prev === null ? 0 : out.indexOf(prev) + 1, 0, k); if (!/^\d+$/.test(k)) prev = k; else if (!old.has(k) && prev === null) prev = k; }
  return out;
}

/**
 * @param {string} text  @param {(string|number)[]} path dónde está el valor ([] = todo)  @param {any} value valor completo que debe quedar
 * @returns {string} el texto con los mínimos cambios
 */
export function patchJson(text, path, value, unit = '\t', eol = text.includes('\r\n') ? '\r\n' : '\n') {
  const root = parseTree(text, [], OPT), node = root && (path.length ? findNodeAtLocation(root, path) : root);
  if (!node) throw new Error('El archivo cambió de forma inesperada');
  value = JSON.parse(JSON.stringify(value));
  const edits = [], put = (from, to, s) => edits.push({ from, to, s, n: edits.length });
  const lineAt = (at) => text.lastIndexOf('\n', at - 1) + 1, indentAt = (at) => /^[ \t]*/.exec(text.slice(lineAt(at), at))[0], own = (at) => !text.slice(lineAt(at), at).trim();
  const print = (v, ind) => pretty(v, unit).trimEnd().replace(/\n/g, eol + ind);
  /** Tras un elemento: dónde acaba su coma (o -1 si no tiene) y dónde el comentario que lleva en la misma línea. */
  const after = (end) => {
    let i = end, comma = -1;
    for (;;) {
      if (/[ \t\r\n]/.test(text[i] ?? '')) { if (comma >= 0 && text[i] === '\n') break; i++; } else if (text.startsWith('//', i)) { const e = text.indexOf('\n', i); i = e < 0 ? text.length : e; if (comma >= 0) break; } else if (text.startsWith('/*', i)) { const e = text.indexOf('*/', i + 2); if (comma >= 0 && text.slice(i, e).includes('\n')) break; i = e < 0 ? text.length : e + 2; } else if (text[i] === ',' && comma < 0) comma = ++i; else break;
    }
    if (comma < 0) { const m = /^[ \t]*(\/\/[^\r\n]*|\/\*[^\r\n]*?\*\/)?/.exec(text.slice(end)); return { comma, line: end + (m[1] ? m[0].length : 0) }; }
    const m = /^[ \t]*(\/\/[^\r\n]*|\/\*[^\r\n]*?\*\/)?(?=[ \t]*(\r?\n|$))/.exec(text.slice(comma));
    return { comma, line: comma + (m?.[1] ? m[0].length : 0) };
  };
  const visit = (nd, v) => {
    const kind = Array.isArray(v) ? 'array' : v && typeof v === 'object' ? 'object' : 'value', all = nd.children ?? [], names = nd.type === 'object' ? all.map((k) => k.children?.[0]?.value) : null;
    // Si una clave está repetida manda la última, como al leer; la otra se queda como estaba
    const kids = names && new Set(names).size !== names.length ? all.filter((_, i) => names.lastIndexOf(names[i]) === i) : all;
    const whole = () => put(nd.offset, nd.offset + nd.length, print(v, /^[ \t]*/.exec(text.slice(lineAt(nd.offset)))[0]));
    if (kind === 'value') { if ((kind === 'value' && (nd.type === 'array' || nd.type === 'object')) || nd.value !== v) put(nd.offset, nd.offset + nd.length, JSON.stringify(v)); return; }
    if (nd.type !== kind) return whole();
    const isObj = kind === 'object', keys = isObj ? arrange(kids.map((k) => k.children?.[0]?.value), Object.keys(v)) : null, vals = isObj ? keys.map((k) => v[k]) : v;
    if (!kids.length) { if (vals.length) whole(); return; }
    if (!vals.length || (isObj && kids.some((k) => k.children.length < 2))) return whole();
    const a = isObj ? kids.map((k) => k.children[0].value) : kids.map((k) => JSON.stringify(getNodeValue(k))), b = isObj ? keys : vals.map((x) => JSON.stringify(x));
    if (!isObj && a.length !== b.length && vals.every((x) => x === null || typeof x !== 'object')) return whole();
    const pairs = [...common(a, b), [kids.length, vals.length]], live = new Map(), gone = [], extra = []; // live: elemento viejo → nuevo
    let i = 0, j = 0;
    for (const [x, y] of pairs) {
      while (i < x && j < y) live.set(i++, j++);
      const from = i; while (i < x) i++;
      if (i > from) gone.push([from, i - 1]);
      if (j < y) extra.push([from - 1, vals.slice(j, y).map((_, k) => j + k)]);
      j = y;
      if (x < kids.length) { live.set(x, y); i = x + 1; j = y + 1; }
    }
    if (!live.size) return whole();
    for (const [o, n] of live) {
      if (!isObj) { if (a[o] !== b[n]) visit(kids[o], vals[n]); continue; }
      const [kn, vn] = kids[o].children;
      if (a[o] !== b[n]) put(kn.offset, kn.offset + kn.length, JSON.stringify(b[n]));
      visit(vn, vals[n]);
    }
    const end = (k) => kids[k].offset + kids[k].length;
    for (const [f, l] of gone) {
      const x = after(end(l)), alone = own(kids[f].offset);
      let from = kids[f].offset, to = x.comma < 0 ? end(l) : x.line;
      if (x.comma < 0 && f > 0) { const p = after(end(f - 1)); put(p.comma - 1, p.comma, ''); } // la coma que ya no separa nada
      const rest = /^[ \t]*(\r?\n|$)/.exec(text.slice(to));
      if (alone && rest) { from = lineAt(from); to += rest[0].length; if (x.comma < 0) { to = end(l); from = Math.max(0, from - (text[from - 2] === '\r' ? 2 : 1)); } } else if (x.comma >= 0) to += /^[ \t]*/.exec(text.slice(to))[0].length; else if (f > 0) from -= /[ \t]*$/.exec(text.slice(0, from))[0].length;
      put(from, to, '');
    }
    for (const [p, list] of extra) {
      const near = kids[p < 0 ? 0 : p], multi = own(near.offset), ind = multi ? indentAt(near.offset) : /^[ \t]*/.exec(text.slice(lineAt(near.offset)))[0], gap = multi ? eol + ind : ' ';
      const items = list.map((n) => (isObj ? JSON.stringify(b[n]) + ': ' : '') + print(vals[n], ind));
      if (p < 0) { put(near.offset, near.offset, items.map((s) => s + ',' + gap).join('')); continue; }
      const x = after(end(p));
      if (x.comma >= 0) put(x.line, x.line, items.map((s) => gap + s + ',').join('')); else { put(end(p), end(p), ','); put(x.line, x.line, items.map((s) => gap + s).join(',')); }
    }
  };
  visit(node, value);
  if (!edits.length) return text;
  edits.sort((x, y) => x.from - y.from || x.n - y.n);
  let out = '', at = 0, clash = false;
  for (const e of edits) { if (e.from < at) { clash = true; break; } out += text.slice(at, e.from) + e.s; at = e.to; }
  out += text.slice(at);
  // Red de seguridad: si el resultado no es exactamente lo pedido, se escribe el valor entero
  const now = clash ? null : tryJsonc(out), got = now && path.reduce((o, k) => o?.[k], now);
  if (now && equal(got, value)) return out;
  return text.slice(0, node.offset) + print(value, /^[ \t]*/.exec(text.slice(lineAt(node.offset)))[0]) + text.slice(node.offset + node.length);
}

/** Cambia el nombre de una clave sin tocar nada más. */
export function renameKey(text, path, to) {
  const node = findNodeAtLocation(parseTree(text, [], OPT), path), key = node?.parent?.type === 'property' ? node.parent.children[0] : null;
  if (!key) throw new Error('El archivo cambió de forma inesperada');
  return text.slice(0, key.offset) + JSON.stringify(to) + text.slice(key.offset + key.length);
}

/** Texto completo de un archivo ya cambiado en memoria. «raw» es lo que hay en el disco (con su BOM) o null si es nuevo. */
export function rewriteJson(raw, json) {
  if (raw == null) return pretty(json);
  const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : '', text = raw.slice(bom.length);
  if (needsBindFormat(json)) json.format_version = BIND_FORMAT;
  return bom + patchJson(text, [], json, /^\t/m.test(text) ? '\t' : /^( +)\S/m.exec(text)?.[1] ?? '\t');
}
