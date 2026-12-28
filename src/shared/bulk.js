/** Cambios en muchos archivos a la vez: buscar un nombre exacto, renombrarlo, editar JSON por ruta y comparar textos. */
import { parseTree, findNodeAtLocation, modify, applyEdits } from 'jsonc-parser';
import { readNbt, writeNbt, T } from './nbt.js';
import { parseJsonc } from './jsonc.js';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const EXT = 'png|tga|jpe?g|ogg|wav|fsb|json|mcfunction|mcstructure|js|ts';
/**
 * Encuentra un nombre completo, no como parte de otro. Los identificadores con espacio de nombres se reconocen también
 * dentro de claves de idioma (entity.x:trol.name) y en su huevo (x:trol_spawn_egg).
 */
export function nameFinder(name, flags = 'g') {
  if (name.includes(':') && !/^geometry\./i.test(name)) return new RegExp(`(?<![\\w:-])${esc(name)}(?=$|_spawn_egg(?![\\w-])|[^\\w:-])`, flags);
  return new RegExp(`(?<![\\w-]|\\w[.:/])${esc(name)}(?=$|\\.(?:${EXT})(?!\\w)|[^\\w./-]|\\.(?!\\w)|/(?!\\w))`, flags);
}
/** Cambia un nombre en un texto. Devuelve el texto y cuántas veces. */
export function renameText(text, from, to) { let n = 0; const out = text.replace(nameFinder(from), () => { n++; return to; }); return { text: out, n }; }
/** Cambia un nombre dentro de una estructura: paleta, entidades, botines y datos. */
export function renameNbt(bytes, from, to) {
  const f = readNbt(bytes), re = nameFinder(from); let n = 0;
  const go = (t, v, put) => {
    if (t === T.String) { const x = v.replace(re, () => { n++; return to; }); if (x !== v) put(x); } else if (t === T.Compound) { for (const [k, x] of [...v]) { go(x.t, x.v, (y) => { x.v = y; }); const q = k.replace(re, () => { n++; return to; }); if (q !== k) { const all = [...v]; v.clear(); for (const [a, b] of all) v.set(a === k ? q : a, b); } } } else if (t === T.List && (v.t === T.String || v.t === T.Compound || v.t === T.List)) v.items.forEach((x, i) => go(v.t, x, (y) => { v.items[i] = y; }));
  };
  go(T.Compound, f.root, () => {});
  return { bytes: n ? writeNbt(f) : bytes, n };
}

// ---------- JSON por ruta ----------
const split = (p) => { const l = String(p).split('/').filter(Boolean); if (!l.length) throw new Error('La ruta JSON está vacía. Ejemplo: minecraft:entity/components/minecraft:health/max'); return l; };
/** Lugares del documento que cumplen una ruta. «*» vale por cualquier clave o posición. */
export function matchPaths(json, path) {
  let at = [[[], json]];
  for (const k of split(path)) at = at.flatMap(([p, v]) => { if (!v || typeof v !== 'object') return []; const a = Array.isArray(v); return k === '*' ? Object.keys(v).map((q) => [[...p, a ? +q : q], v[q]]) : Object.hasOwn(v, k) ? [[[...p, a ? +k : k], v[k]]] : []; });
  return at;
}
const fmt = (text) => { const m = /^([\t ]+)\S/m.exec(text)?.[1] ?? '  '; return { formattingOptions: { insertSpaces: m[0] !== '\t', tabSize: m[0] === '\t' ? 1 : m.length, eol: text.includes('\r\n') ? '\r\n' : '\n' } }; };
/**
 * Aplica cambios a un JSON conservando comentarios y formato.
 * change: { set, value, create } · { delete } · { rename_key, to } · { multiply, by }. when: { path, exists, equals }
 */
export function editJson(text, changes, when = null) {
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''; let t = text.slice(bom.length), n = 0;
  if (when) { const l = matchPaths(parseJsonc(t), when.path); if (when.exists === false ? l.length : !l.length || (when.equals !== undefined && !l.some(([, v]) => JSON.stringify(v) === JSON.stringify(when.equals)))) return { text, n: 0 }; }
  const put = (p, v) => { t = applyEdits(t, modify(t, p, v, fmt(t))); n++; };
  for (const c of changes) {
    const j = parseJsonc(t);
    if (c.set !== undefined) {
      if (c.value === undefined) throw new Error('«set» necesita value');
      let l = matchPaths(j, c.set);
      if (!l.length && c.create) { const k = split(c.set), last = k.pop(); let base = k; while (base.length && !matchPaths(j, base.join('/')).length) { if (base.at(-1) === '*') break; base = base.slice(0, -1); } const rest = k.slice(base.length); if (last === '*' || rest.includes('*')) throw new Error('No se puede crear una ruta que acaba en «*»'); l = (base.length ? matchPaths(j, base.join('/')) : [[[], j]]).filter(([, v]) => v && typeof v === 'object').map(([p]) => [[...p, ...rest, last]]); }
      for (const [p, v] of l) if (JSON.stringify(v) !== JSON.stringify(c.value)) put(p, c.value);
    } else if (c.delete !== undefined) for (const [p] of matchPaths(j, c.delete).reverse()) put(p, undefined);
    else if (c.multiply !== undefined) { if (!Number.isFinite(c.by)) throw new Error('«multiply» necesita by'); for (const [p, v] of matchPaths(j, c.multiply)) if (typeof v === 'number') put(p, +(v * c.by).toFixed(6)); } else if (c.rename_key !== undefined) {
      if (typeof c.to !== 'string' || !c.to) throw new Error('«rename_key» necesita to');
      for (const [p] of matchPaths(j, c.rename_key)) { const node = findNodeAtLocation(parseTree(t), p)?.parent, key = node?.children?.[0], owner = p.slice(0, -1).reduce((a, k) => a?.[k], j); if (!key || Array.isArray(owner)) continue; if (Object.hasOwn(owner, c.to)) throw new Error(`Ya existe la clave «${c.to}» en ${p.slice(0, -1).join('/') || 'la raíz'}`); t = t.slice(0, key.offset) + JSON.stringify(c.to) + t.slice(key.offset + key.length); n++; }
    } else throw new Error('Cada cambio lleva set, delete, rename_key o multiply');
  }
  if (n) parseJsonc(t);
  return { text: bom + t, n };
}

// ---------- Diferencias ----------
/** Diferencias entre dos textos, por líneas y con algo de contexto. Los trozos enormes se dan enteros. */
export function diffText(a, b, { context = 2, max = 200 } = {}) {
  const A = a === '' ? [] : a.split(/\r?\n/), B = b === '' ? [] : b.split(/\r?\n/);
  let s = 0, e = 0;
  while (s < A.length && s < B.length && A[s] === B[s]) s++;
  while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
  const x = A.slice(s, A.length - e), y = B.slice(s, B.length - e), ops = [];
  if (x.length * y.length > 4e6) { x.forEach((l) => ops.push(['-', l])); y.forEach((l) => ops.push(['+', l])); } else {
    const w = y.length + 1, L = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i * w + j] = x[i] === y[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
    let i = 0, j = 0;
    while (i < x.length || j < y.length) if (i < x.length && j < y.length && x[i] === y[j]) { ops.push([' ', x[i++]]); j++; } else if (j >= y.length || (i < x.length && L[(i + 1) * w + j] >= L[i * w + j + 1])) ops.push(['-', x[i++]]); else ops.push(['+', y[j++]]);
  }
  const all = [...A.slice(Math.max(0, s - context), s).map((l) => [' ', l]), ...ops, ...A.slice(A.length - e, A.length - e + context).map((l) => [' ', l])], near = all.map((_, i) => all.slice(Math.max(0, i - context), i + context + 1).some((q) => q[0] !== ' ')), out = [];
  let line = Math.max(0, s - context), gap = true;
  for (const [i, [k, l]] of all.entries()) { if (k !== '-') line++; if (!near[i]) { gap = true; continue; } if (gap) { out.push(`@ línea ${k === '-' ? line + 1 : line}`); gap = false; } out.push(k + ' ' + (l.length > 240 ? l.slice(0, 240) + '…' : l)); }
  const added = ops.filter((q) => q[0] === '+').length, removed = ops.filter((q) => q[0] === '-').length;
  return { added, removed, text: out.length > max ? out.slice(0, max).join('\n') + `\n… ${out.length - max} líneas más` : out.join('\n') };
}
