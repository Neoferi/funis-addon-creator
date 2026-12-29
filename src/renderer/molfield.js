/** Sugerencias y errores de Molang en cualquier campo de texto: escribe, elige con las flechas y acepta con Intro o Tab. */
import { h } from './core.js';
import { libData } from './lang.js';
import { hints } from '../shared/molanghints.js';
import { validate } from '../shared/molang.js';

const box = h('div.molbox', { role: 'listbox', id: 'molbox', 'aria-label': 'Sugerencias', hidden: true });
let owner = null, items = [], at = 0, span = [0, 0];
const close = () => { box.hidden = true; owner?.setAttribute('aria-expanded', 'false'); owner?.removeAttribute('aria-activedescendant'); items = []; };
const place = (el) => {
  const r = el.getBoundingClientRect(), host = el.closest('dialog') ?? document.body;
  if (box.parentElement !== host) host.append(box);
  box.hidden = false;
  const w = Math.min(340, innerWidth - 16), low = innerHeight - r.bottom > 190 || r.top < 190;
  Object.assign(box.style, { width: w + 'px', left: Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px', top: low ? r.bottom + 3 + 'px' : 'auto', bottom: low ? 'auto' : innerHeight - r.top + 3 + 'px' });
};
/** Primer error de una expresión, o null. */
export const molError = (v) => {
  const t = String(v ?? '').trim(); if (!t || !Number.isNaN(+t)) return null;
  const bad = validate(t)[0]; if (bad) return bad;
  const known = libData().molang, m = known.has('math.sin') && [...t.toLowerCase().matchAll(/\bmath\.\w+/g)].map((x) => x[0]).find((k) => !known.has(k));
  return m ? { message: `«${m}» no existe` } : null;
};

function take(i) {
  const el = owner, it = items[i];
  if (!el || !it) return;
  // Como si se tecleara: así Ctrl+Z y el aviso de cambio del campo siguen funcionando
  el.setSelectionRange(...span); document.execCommand('insertText', false, it.insert);
  const c = span[0] + it.insert.length - it.back;
  el.setSelectionRange(c, c); close();
}
function mark(n) {
  at = (n + items.length) % items.length;
  [...box.querySelectorAll('[role=option]')].forEach((e, i) => { e.setAttribute('aria-selected', String(i === at)); if (i === at) { e.scrollIntoView({ block: 'nearest' }); owner.setAttribute('aria-activedescendant', e.id); } });
}
function show(el, own, all = false) {
  const text = el.value, r = hints(text, el.selectionStart ?? text.length, { library: libData().molang, own: own?.() ?? [] }), bad = molError(text);
  owner = el; items = (all || text.trim() ? r.items : []).slice(0, 12); span = [r.from, r.to];
  // Lo ya escrito entero no se sugiere otra vez
  if (items.length === 1 && items[0].insert === text.slice(...span)) items = [];
  if (!items.length && !bad) { close(); return; }
  box.replaceChildren(...items.map((it, i) => h('div', { role: 'option', id: 'mol-' + i, 'aria-selected': 'false', onpointerdown: (e) => { e.preventDefault(); take(i); } }, h('code', {}, it.label), it.doc && h('small', {}, it.doc))), ...(bad && !items.length ? [h('p.molbad', { role: 'alert' }, bad.message)] : []));
  place(el); el.setAttribute('aria-expanded', String(items.length > 0));
  // Con una sola letra Intro sigue guardando lo escrito
  at = -1; if (items.length && !all && (/[.]/.test(text.slice(...span)) || span[1] - span[0] > 2)) mark(0);
}

/** Activa la ayuda en un campo. own: función que da las variables propias del archivo. */
export function molField(el, own) {
  el.setAttribute('autocomplete', 'off'); el.setAttribute('role', 'combobox'); el.setAttribute('aria-controls', 'molbox'); el.setAttribute('aria-expanded', 'false');
  el.addEventListener('input', () => { if (document.activeElement === el) show(el, own); });
  el.addEventListener('blur', () => { if (owner === el) close(); });
  el.addEventListener('focus', () => { if (molError(el.value)) show(el, own); });
  el.addEventListener('keydown', (e) => {
    const open = owner === el && !box.hidden && items.length;
    if ((e.key === ' ' && e.ctrlKey) || (e.key === 'ArrowDown' && !open)) { e.preventDefault(); show(el, own, true); if (items.length) mark(0); return; }
    if (!open) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mark(at + (e.key === 'ArrowDown' ? 1 : -1)); }
    else if ((e.key === 'Enter' || e.key === 'Tab') && at >= 0) { e.preventDefault(); e.stopPropagation(); take(at); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  }, true);
  return el;
}
