/** Programación visual: cambios en el código a partir de los bloques. Cada uno devuelve el texto nuevo; lo demás no se toca. */
const nlOf = (t) => (t.includes('\r\n') ? '\r\n' : '\n');
const lineStart = (t, i) => t.lastIndexOf('\n', i - 1) + 1, indentAt = (t, i) => /^[ \t]*/.exec(t.slice(lineStart(t, i)))[0];
/** Sangría que usa el archivo. */
export function unitOf(t) { const m = /^([ \t]+)\S/m.exec(t.replace(/\/\*[\s\S]*?\*\//g, '')); return !m ? '\t' : m[1][0] === '\t' ? '\t' : ' '.repeat(Math.min(4, m[1].length)); }
/** Pone un código de varias líneas con la sangría de su sitio. Las plantillas vienen con tabuladores. */
const lay = (t, code, ind) => { const u = unitOf(t), nl = nlOf(t); return code.replace(/\r\n/g, '\n').split('\n').map((l, i) => { const m = /^\t*/.exec(l)[0].length; return (i && l.trim() ? ind : '') + u.repeat(m) + l.slice(m); }).join(nl); };
const splice = (t, s, e, x) => t.slice(0, s) + x + t.slice(e);
/** Principio de un bloque con su comentario. */
export const startOf = (n) => n.cs ?? n.s;
/** Final de un bloque con el comentario que lleva en su misma línea. */
export const endOf = (t, n) => n.e + (/^[ \t]*;?[ \t]*\/\/[^\r\n]*/.exec(t.slice(n.e, n.e + 2000))?.[0].length ?? 0);

/** Un valor que se puede poner junto a un operador o un punto sin paréntesis. */
export const atomic = (c) => /^(?:[\w$.]+|'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`[^`]*`|[\w$.?]+\([^()]*\)|\[[^[\]]*\]|\((?:[^()]|\([^()]*\))*\))$/.test(c.trim()) && !/^\d+\.?$/.test(c.trim());
/** Cambia un valor. tight: va pegado a un operador. */
export const replace = (t, r, code, tight = false) => splice(t, r.s, r.e, tight && !atomic(code) && !/^-?\d+(\.\d+)?$/.test(code.trim()) ? `(${code})` : lay(t, code, indentAt(t, r.s)));
export const quote = (s, q = "'") => q + String(s).replace(/\\/g, '\\\\').replaceAll(q, '\\' + q).replace(/\r?\n/g, '\\n') + q;
/** Trozo de un texto con variables. */
export const chunk = (s) => String(s).replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');

/** Mete un bloque en un cuerpo, en la posición i. Devuelve { text, at } con el sitio donde quedó. */
export function insert(t, body, i, code) {
  const nl = nlOf(t), items = body.items;
  if (body.bare) { // una instrucción sin llaves: se le ponen antes
    const ind = indentAt(t, body.s), u = unitOf(t), old = items.length ? t.slice(startOf(items[0]), items[0].e) : '', list = old ? [old] : []; list.splice(i, 0, lay(t, code, ind + u)); const open = '{' + nl, text = open + list.map((x) => ind + u + x).join(nl) + nl + ind + '}';
    return { text: splice(t, body.s, body.e, text), at: body.s + open.length + list.slice(0, i).reduce((a, x) => a + ind.length + u.length + x.length + nl.length, 0) + ind.length + u.length };
  }
  if (!items.length) {
    const top = body.top, inner = t.slice(body.s, body.e), ind = top ? '' : indentAt(t, body.s) + unitOf(t); if (top) { const pre = inner.trim() ? inner.replace(/\s*$/, nl) : ''; return { text: splice(t, body.s, body.e, pre + lay(t, code, '') + nl), at: body.s + pre.length }; }
    const x = nl + ind + lay(t, code, ind); return { text: splice(t, body.s, body.e, x + (body.inline ? '' : nl + indentAt(t, body.s))), at: body.s + nl.length + ind.length };
  }
  if (i < items.length) {
    const n = items[i], s = startOf(n), from = lineStart(t, s), alone = !t.slice(from, s).trim(), ind = alone ? t.slice(from, s) : indentAt(t, s);
    return { text: splice(t, s, s, lay(t, code, ind) + (alone ? nl + ind : ' ')), at: s };
  }
  const n = items.at(-1), s = startOf(n), ind = t.slice(lineStart(t, s), s).trim() ? indentAt(t, body.s) + unitOf(t) : indentAt(t, s), eol = t.indexOf('\n', n.e), rest = t.slice(n.e, eol < 0 ? t.length : eol), tail = /^[ \t]*;?[ \t]*(\/\/[^\r\n]*)?\r?$/.test(rest) ? n.e + rest.replace(/\r$/, '').length : n.e, close = !body.top && !body.inline && tail === n.e && rest.trim().startsWith('}');
  return { text: splice(t, tail, tail, nl + ind + lay(t, code, ind) + (close ? nl + indentAt(t, body.s) : '')), at: tail + nl.length + ind.length };
}
/** Quita un bloque con su comentario y su línea. */
export function remove(t, body, n) {
  if (body.bare) return splice(t, body.s, body.e, '{' + nlOf(t) + indentAt(t, body.s) + '}');
  let s = startOf(n), e = n.e; const from = lineStart(t, s), eol = t.indexOf('\n', e), rest = t.slice(e, eol < 0 ? t.length : eol);
  if (!t.slice(from, s).trim() && /^[ \t]*;?[ \t]*(\/\/[^\r\n]*)?\r?$/.test(rest)) { s = from; e = eol < 0 ? t.length : eol + 1; if (eol < 0 && s > 0) s = t[s - 2] === '\r' ? s - 2 : s - 1; }
  return splice(t, s, e, '');
}
/** Texto de un bloque sin la sangría de donde estaba, con tabuladores. */
export function cut(t, n) { const s = startOf(n), ind = indentAt(t, s), u = unitOf(t); return t.slice(s, endOf(t, n)).replace(/\r\n/g, '\n').split('\n').map((l, i) => { const x = i && l.startsWith(ind) ? l.slice(ind.length) : l; let k = 0; while (x.startsWith(u, k * u.length)) k++; return '\t'.repeat(k) + x.slice(k * u.length); }).join('\n'); }
/** Lleva un bloque a otro sitio. No se puede meter dentro de sí mismo. */
export function move(t, from, n, to, i) {
  const s = startOf(n); if (to.s >= s && to.e <= n.e && !(to.s === from.s && to.e === from.e)) return null;
  const same = to.s === from.s && to.e === from.e, j = from.items.indexOf(n); if (same && (i === j || i === j + 1)) return null;
  const code = cut(t, n), MARK = '/*\u0000funis\u0000*/';
  // Se marca el sitio nuevo, se quita el viejo y se pone: así las posiciones no se estorban
  const a = insert(t, to, i, MARK), at = a.text.indexOf(MARK), shift = at <= s ? a.text.length - t.length : 0, n2 = { ...n, s: n.s + shift, e: n.e + shift, ...(n.cs !== undefined && { cs: n.cs + shift }) };
  const nested = to.s < s && to.e > n.e && !same, b2 = { ...from, s: from.s + (at <= from.s ? shift : 0), e: from.e + (at <= from.e ? a.text.length - t.length : 0), items: from.items }; void nested;
  const left = remove(a.text, b2, n2), k = left.indexOf(MARK); if (k < 0) return null;
  return { text: left.slice(0, k) + lay(t, code, indentAt(left, k)) + left.slice(k + MARK.length), at: k };
}
export const duplicate = (t, body, n) => insert(t, body, body.items.indexOf(n) + 1, cut(t, n));
/** Envuelve un bloque: antes y después llevan su línea; en medio queda el bloque con más sangría. */
export function wrap(t, n, before, after) { const s = startOf(n), code = cut(t, n).split('\n').map((l) => (l ? '\t' + l : l)).join('\n'); return { text: splice(t, s, endOf(t, n), lay(t, `${before}\n${code}\n${after}`, indentAt(t, s))), at: s }; }
/** Apaga un bloque dejándolo como comentario. */
export function disable(t, n) { const s = startOf(n), ind = indentAt(t, s); return splice(t, s, endOf(t, n), cut(t, n).split('\n').map((l, i) => (i ? ind : '') + '// ' + l).join(nlOf(t))); }
/** Vuelve a encender un comentario que era código. */
export const enable = (t, n) => splice(t, n.s, n.e, lay(t, n.text, indentAt(t, n.s)));
/** Comentario de un bloque: lo pone, lo cambia o lo quita. */
export function comment(t, n, text) { const s = n.cs ?? n.s, ind = indentAt(t, s), nl = nlOf(t), c = text.trim(); return splice(t, s, n.s, c ? c.split('\n').map((l) => `// ${l}`).join(nl + ind) + nl + ind : ''); }
/** Cambia el texto de una nota suelta. */
export const note = (t, n, text) => splice(t, n.s, n.e, text.split('\n').map((l) => `// ${l}`).join(nlOf(t) + indentAt(t, n.s)));

// ---------- Listas separadas por comas ----------
export function addItem(t, l, code, i = l.items.length) {
  if (l.none) return splice(t, l.s, l.e, `(${code})`); if (l.bare) { const old = t.slice(l.items[0].s, l.items[0].e); return splice(t, l.items[0].s, l.items[0].e, `(${old}, ${code})`); }
  if (!l.items.length) return splice(t, l.s, l.s, code); if (i < l.items.length) { const s = l.items[i].s, multi = t.slice(l.s, s).includes('\n') && !t.slice(lineStart(t, s), s).trim(); return splice(t, s, s, lay(t, code, indentAt(t, s)) + ',' + (multi ? nlOf(t) + indentAt(t, s) : ' ')); }
  const last = l.items.at(-1), s = last.s, multi = !t.slice(lineStart(t, s), s).trim() && lineStart(t, s) > l.s; return splice(t, last.e, last.e, ',' + (multi ? nlOf(t) + indentAt(t, s) : ' ') + lay(t, code, indentAt(t, s)));
}
export function removeItem(t, l, i) {
  if (l.bare) return splice(t, l.items[0].s, l.items[0].e, '()'); const n = l.items[i], next = l.items[i + 1], prev = l.items[i - 1];
  if (next) return splice(t, n.s, next.s, ''); if (prev) return splice(t, prev.e, n.e, ''); return splice(t, l.s, l.e, '');
}
export function swapItems(t, l, i, j) { if (i > j) [i, j] = [j, i]; const a = l.items[i], b = l.items[j]; if (!a || !b) return t; return t.slice(0, a.s) + t.slice(b.s, b.e) + t.slice(a.e, b.s) + t.slice(a.s, a.e) + t.slice(b.e); }

// ---------- Ramas ----------
/** Añade «si no, si» o «si no» a un bloque «si». */
export function addBranch(t, n, cond = null) { const nl = nlOf(t), ind = indentAt(t, n.s), last = n.b.at(-1), tail = last.n === 'else' ? t.slice(0, last.bare ? last.s : last.s - 1).lastIndexOf('else') : -1, code = cond === null ? ` else {${nl}${ind}}` : `else if (${cond}) {${nl}${ind}}`; if (cond !== null && tail > 0) return splice(t, tail, tail, code + ' '); if (last.bare) return splice(t, last.e, last.e, nl + ind + code.trim()); return splice(t, n.e, n.e, cond === null ? code : ' ' + code); }
/** Quita una rama «si no» o «catch/finally». */
export function dropBranch(t, n, i) { const b = n.b[i], prev = n.b[i - 1], s = prev.bare ? prev.e : prev.e + 1, e = b.bare ? b.e : b.e + 1; return splice(t, s, e, ''); }
/** Añade «pase lo que pase» o «si falla» a un bloque de intentar. */
export const addTry = (t, n, which) => { const nl = nlOf(t), ind = indentAt(t, n.s), tail = n.b.at(-1); return which === 'finally' ? splice(t, n.e, n.e, ` finally {${nl}${ind}}`) : splice(t, n.b[0].e + 1, n.b[0].e + 1, ` catch (error) {${nl}${ind}}`) + (tail ? '' : ''); };
/** Convierte «(x) => valor» en una función con pasos. */
export const toSteps = (t, fn) => { const r = fn.v.ret, nl = nlOf(t), ind = indentAt(t, fn.s), inner = t.slice(r.s, r.e).replace(/^\(([\s\S]*)\)$/, (a, b) => (b.trim().startsWith('{') ? b : a)); return splice(t, r.s, r.e, `{${nl}${ind}${unitOf(t)}return ${inner};${nl}${ind}}`); };
/** Pone o quita una palabra como «export» o «async» delante de una declaración. */
export function toggleMod(t, n, mod) { const head = t.slice(n.s), m = new RegExp(`^((?:\\w+\\s+)*?)${mod}\\s+`).exec(head); if ((n.mods ?? []).includes(mod) && m) return splice(t, n.s + m[1].length, n.s + m[0].length, ''); const order = ['export', 'default', 'declare', 'public', 'private', 'protected', 'static', 'abstract', 'override', 'readonly', 'async'], after = (n.mods ?? []).filter((x) => order.indexOf(x) < order.indexOf(mod)); let at = n.s; for (const x of after) at = t.indexOf(x, at) + x.length; return after.length ? splice(t, at, at, ' ' + mod) : splice(t, at, at, mod + ' '); }
