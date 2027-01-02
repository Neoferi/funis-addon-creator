/**
 * Da formato a un JSON cambiando solo espacios y saltos de línea: comentarios, claves, comas finales y números quedan como estaban.
 * Las listas de números o textos que caben van en una línea, con la misma medida que pretty() en geo.js.
 */
import { createScanner, parseTree } from 'jsonc-parser';

/** Lo más largo que puede ser una lista en una línea. */
const LINE = 400, OPEN = new Set([1, 3]), CLOSE = new Set([2, 4]); // { [ y } ]
const COMMENT = new Set([12, 13]), SPACE = new Set([14, 15]), SIMPLE = new Set([10, 11]); // texto y número

/** Trozos del archivo sin los espacios. null si tiene un error de sintaxis. */
function tokensOf(text) {
  const errors = []; parseTree(text, errors, { allowTrailingComma: true, disallowComments: false }); if (errors.length) return null;
  const s = createScanner(text, false), out = []; let depth = 0;
  for (let k = s.scan(); k !== 17; k = s.scan()) {
    if (SPACE.has(k)) continue; if (k === 16 || (s.getTokenError() && !COMMENT.has(k))) return null;
    const at = s.getTokenOffset(), end = at + s.getTokenLength(), prev = out.at(-1);
    if (CLOSE.has(k)) depth--;
    out.push({ k, at, end, depth, lines: text.slice(prev?.end ?? 0, at).split('\n').length - 1 });
    if (OPEN.has(k)) depth++;
  }
  return out;
}
/** Sangría que usa el archivo. Si no está clara, dos espacios. */
function unitOf(text, toks) {
  const votes = new Map(); let n = 0;
  for (const [i, t] of toks.entries()) {
    if (!i || !t.lines || !t.depth) continue; n++;
    const w = text.slice(text.lastIndexOf('\n', t.at - 1) + 1, t.at), u = /^\t+$/.test(w) ? '\t' : /^ +$/.test(w) && w.length % t.depth === 0 && w.length / t.depth <= 8 ? ' '.repeat(w.length / t.depth) : null;
    if (u) votes.set(u, (votes.get(u) ?? 0) + 1);
  }
  const [u, v] = [...votes].sort((a, b) => b[1] - a[1])[0] ?? []; return v > n / 2 ? u : '  ';
}
/** Listas que van en una línea: posición de «[» → posición de «]». */
function inlineOf(toks, unit) {
  const out = new Map();
  for (const [i, t] of toks.entries()) {
    if (t.k !== 3) continue; let size = 0, n = 0, j = i + 1;
    for (; toks[j].k !== 4; j++) { const x = toks[j]; if (SIMPLE.has(x.k)) { size += x.end - x.at; n++; } else if (x.k !== 5) break; }
    if (toks[j].k === 4 && n && size + (n - 1) * (2 + unit.length * (t.depth + 1)) < LINE) out.set(i, j);
  }
  return out;
}

/** Cambios que dan formato: [{ offset, length, text }]. null si el JSON está roto; [] si ya está bien. */
export function formatEdits(text, eol = text.includes('\r\n') ? '\r\n' : '\n') {
  const toks = tokensOf(text); if (!toks?.length) return null;
  const unit = unitOf(text, toks), inline = inlineOf(toks, unit), edits = []; let stop = -1;
  const put = (a, b, s) => { if (text.slice(a, b) !== s) edits.push({ offset: a, length: b - a, text: s }); };
  const line = (t, blank) => (blank ? eol + eol : eol) + unit.repeat(t.depth);
  put(0, toks[0].at, '');
  for (let i = 0; i < toks.length - 1;) {
    if (inline.has(i)) stop = inline.get(i);
    const a = toks[i]; let j = i + 1; while (COMMENT.has(toks[j]?.k)) j++;
    const b = toks[j], group = toks.slice(i + 1, j);
    // Lo que pide la estructura entre dos trozos, sin contar los comentarios de en medio
    const wrap = COMMENT.has(a.k) || !b || (i < stop ? false : OPEN.has(a.k) ? !CLOSE.has(b.k) : CLOSE.has(b.k) || a.k === 5);
    const between = a.k === 6 || (a.k === 5 && !CLOSE.has(b?.k)) ? ' ' : '';
    // Una línea en blanco puesta a propósito se respeta, salvo junto a una llave
    const blank = (x) => x.lines > 1 && !OPEN.has(toks[toks.indexOf(x, i) - 1].k) && !CLOSE.has(x.k);
    if (!group.length) put(a.end, b.at, wrap ? line(b, blank(b)) : between);
    else {
      // Un comentario pegado delante de lo siguiente baja con ello; el que va detrás se queda en su línea
      const lead = wrap && !!b && a.at !== undefined && ![...group, b].some((x) => x.lines) && group.every((x) => x.k === 13);
      for (const [n, c] of group.entries()) { const p = toks[i + n]; put(p.end, c.at, p.k === 12 || c.lines || (!n && lead) ? line(c, blank(c)) : ' '); }
      if (b) { const p = toks[j - 1]; put(p.end, b.at, p.k === 12 || b.lines ? line(b, blank(b)) : ' '); }
    }
    i = j;
  }
  const last = toks.at(-1), tail = text.slice(last.end); put(last.end, text.length, tail.includes('\n') ? eol : '');
  return edits;
}
export function applyEdits(text, edits) { let out = '', at = 0; for (const e of edits) { out += text.slice(at, e.offset) + e.text; at = e.offset + e.length; } return out + text.slice(at); }
/** Dónde queda una posición después de los cambios. */
export function moveOffset(edits, at) {
  let d = 0;
  for (const e of edits) { if (e.offset + e.length <= at) { d += e.text.length - e.length; continue; } if (e.offset < at) return e.offset + d + Math.min(at - e.offset, e.text.length); break; }
  return at + d;
}
/** El texto con formato, o el mismo si está roto. */
export const formatJson = (text, eol) => { const e = formatEdits(text, eol); return e?.length ? applyEdits(text, e) : text; };
