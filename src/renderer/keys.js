/** Traduce los atajos que el usuario haya cambiado y aplica el tamaño y el contraste. Se carga antes que los editores para oír la primera pulsación. */
import { comboOf, eventOf, translate, cleanKeys, cleanLook, retitle, showCombo, comboFor, ZOOMS, SHORTCUTS } from '../shared/shortcuts.js';

export const prefs = { keys: {}, look: cleanLook() };
let paused = false;
/** Mientras se graba un atajo nuevo, los demás no actúan. */
export const pauseKeys = (v) => { paused = v; };
/** Dónde está el usuario: con el cursor en un campo solo cuentan los atajos generales. */
function scopes() {
  const a = document.activeElement, base = ['global', 'debug'];
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(a?.tagName) || a?.isContentEditable || a?.closest?.('.monaco-editor') || document.querySelector('dialog[open]')) return base;
  const host = a?.closest?.('[data-keys]') ?? [...document.querySelectorAll('[data-keys]')].find((x) => x.offsetParent);
  return [...base, 'visual', ...(host?.dataset.keys ?? '').split(' ').filter(Boolean)];
}
addEventListener('keydown', (e) => {
  if (paused || !e.isTrusted || e.isComposing || !Object.keys(prefs.keys).length) return;
  const to = translate(comboOf(e), scopes(), prefs.keys); if (to === null) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (to) (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', eventOf(to)));
}, true);
const more = matchMedia('(prefers-contrast: more)');
function paint() { document.documentElement.classList.toggle('contrast', prefs.look.contrast === 'on' || (prefs.look.contrast === 'auto' && more.matches)); }
more.addEventListener('change', paint);
export function setPrefs({ keys, look }) { prefs.keys = cleanKeys(keys); prefs.look = cleanLook(look); paint(); }
/** Ayuda de un botón con la combinación de verdad. */
export const tip = (text) => retitle(text, prefs.keys);
/** Combinación que se enseña en un menú: la original, o la elegida. */
export function keyLabel(text) { const s = SHORTCUTS.find((x) => Object.hasOwn(prefs.keys, x.id) && showCombo(x.def) === text && x.in.some((k) => ['global', 'visual'].includes(k))); return s ? showCombo(prefs.keys[s.id]) : text; }
export const comboText = (id) => showCombo(comboFor(id, prefs.keys));
export const nextZoom = (d) => ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(prefs.look.zoom) + d))];
