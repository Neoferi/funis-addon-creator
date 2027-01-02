/** Programación visual: ventana para buscar y elegir un bloque o un valor. */
import { h, icon } from './core.js';

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Ordena por lo bien que encaja con lo escrito. */
export function match(list, q) {
  const w = norm(q).split(/\s+/).filter(Boolean); if (!w.length) return list;
  return list.map((x) => { const a = norm(x.label), b = a + ' ' + norm(x.sub) + ' ' + norm(x.code); return [x, w.every((y) => b.includes(y)) ? (a.startsWith(w[0]) ? 0 : a.includes(w[0]) ? 1 : 2) : 9]; }).filter((x) => x[1] < 9).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
}
/**
 * Abre la lista junto a un elemento. groups(q) da [[título, entradas]]; puede tardar.
 * Entrada: { label, sub, code, color, ic, run }. free: se puede usar lo escrito como código.
 */
export function pick(anchor, { title, groups, free = null, hint = 'Buscar…' }) {
  document.querySelector('.bpick')?.close?.(); const r = anchor.getBoundingClientRect(), q = h('input', { type: 'search', placeholder: hint, 'aria-label': hint }), out = h('div.bplist', { role: 'listbox', 'aria-label': title }), box = h('div.bpick', { role: 'dialog', 'aria-label': title }, h('header', {}, h('b', {}, title)), q, out);
  let job = 0, rows = [], sel = 0; const back = document.activeElement;
  const close = (focus = false) => { box.remove(); removeEventListener('pointerdown', off, true); if (focus && back?.isConnected) back.focus(); }, off = (e) => { if (!box.contains(e.target)) close(); }; box.close = close;
  const mark = () => rows.forEach((x, i) => { x.el.setAttribute('aria-selected', String(i === sel)); if (i === sel) x.el.scrollIntoView({ block: 'nearest' }); }), use = (x) => { close(); x.run(); };
  const draw = async () => {
    const me = ++job, l = await groups(q.value.trim()); if (me !== job || !box.isConnected) return; rows = []; sel = 0; out.replaceChildren();
    const text = q.value.trim(); if (free && text) l.push(['Escribir código', [{ label: text, sub: 'Usar tal cual', ic: 'code', run: () => free(text) }]]);
    for (const [name, list, max = 60] of l) { if (!list.length) continue; out.append(h('div.bpgroup', {}, name)); for (const x of list.slice(0, text ? 80 : max)) { const el = h('button.bprow', { role: 'option', title: x.doc, style: x.color ? { '--c': x.color } : {}, onclick: () => use(x) }, x.ic ? icon(x.ic, 14) : h('i.bpdot'), h('span', {}, x.label), x.sub && h('small', {}, x.sub)); rows.push({ el, x }); out.append(el); } }
    if (!rows.length) out.append(h('p.hint', {}, 'No hay nada con ese nombre.')); mark();
  };
  q.oninput = draw; box.onkeydown = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, Math.min(rows.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1))); mark(); } else if (e.key === 'Enter' && e.target === q) { e.preventDefault(); if (rows[sel]) use(rows[sel].x); } };
  document.body.append(box); const W = 360, H = Math.min(440, innerHeight - 20); box.style.width = W + 'px'; box.style.maxHeight = H + 'px'; box.style.left = Math.max(6, Math.min(r.left, innerWidth - W - 8)) + 'px'; if (r.bottom + H + 6 > innerHeight) box.style.top = Math.max(6, Math.min(innerHeight - H - 6, r.top - H - 4)) + 'px'; else box.style.top = r.bottom + 4 + 'px'; box.style.height = H + 'px';
  addEventListener('pointerdown', off, true); q.focus(); draw(); return close;
}
