/** Paleta de la persona: la misma en todos los modelos y texturas. Se importa, exporta, ordena y crea. */
import { h, button, menu, toast, prompt } from './core.js';
import * as T from '../shared/texedit.js';
import * as Paint from '../shared/paint.js';
import { decodePng } from '../shared/image.js';

let mine = []; try { mine = JSON.parse(localStorage.getItem('paleta') ?? '[]').filter((x) => /^#[0-9a-f]{6,8}$/.test(x)).slice(0, T.MAX_COLORS); } catch { /* vacía */ }
export const myColors = () => mine;
export const keepColors = (l) => { mine = [...new Set(l)].slice(0, T.MAX_COLORS); try { localStorage.setItem('paleta', JSON.stringify(mine)); } catch { /* solo esta sesión */ } };
const NAMES = { ramp: 'Escala de tonos', near: 'Colores vecinos', opposite: 'Colores opuestos', three: 'Tres colores', four: 'Cuatro colores' }, SORT = { light: 'Por claridad', hue: 'Por tono', saturation: 'Por saturación' };
/** Pide un archivo de paleta o una imagen y devuelve sus colores. */
export const askPalette = () => new Promise((resolve) => {
  const i = h('input', { type: 'file', accept: '.gpl,.pal,.hex,.txt,.json,image/png', onchange: async () => {
    const f = i.files[0]; if (!f) { resolve(null); return; }
    try { if (f.size > 8e6) throw new Error('El archivo es demasiado grande para ser una paleta'); resolve(/\.png$/i.test(f.name) ? T.colorsOf(await decodePng(new Uint8Array(await f.arrayBuffer()))) : T.readPalette(await f.text())); } catch (e) { toast(e.message, 'error'); resolve(null); }
  } });
  i.addEventListener('cancel', () => resolve(null)); i.click();
});
const save = (kind) => { const url = URL.createObjectURL(new Blob([T.printPalette(mine, kind, 'Funis')], { type: 'text/plain' })); h('a', { href: url, download: 'paleta.' + kind }).click(); setTimeout(() => URL.revokeObjectURL(url), 60000); };
/** Botones y colores de «Mi paleta». color(): el actual; use(c): elegirlo; img(): la textura; redraw(): repintar. */
export function paletteBox({ color, use, img, redraw }) {
  const set = (l) => { keepColors(l); redraw(); };
  const more = (e) => { const r = e.currentTarget.getBoundingClientRect(); menu(r.left, r.bottom + 4, [
    { label: 'Importar…', run: async () => { const l = await askPalette(); if (l) { set(l); toast(`Paleta de ${l.length} colores`); } } },
    ...(mine.length ? [['gpl', 'Exportar para GIMP (.gpl)'], ['hex', 'Exportar como lista (.hex)'], ['pal', 'Exportar como .pal']].map(([k, label]) => ({ label, run: () => save(k) })) : []), '-',
    ...T.SCHEMES.map((k) => ({ label: 'Crear: ' + NAMES[k], run: () => set(T.makePalette(color(), k)) })), img() && { label: 'Crear con los colores de la textura', run: async () => { const n = await prompt('Colores de la textura', 'Cuántos colores', '16', { check: (v) => (+v >= 2 && +v <= T.MAX_COLORS ? null : `Escribe un número entre 2 y ${T.MAX_COLORS}`) }); if (n) set(T.sortPalette(Paint.palette(img(), Math.round(+n)).map((x) => x.color))); } }, '-',
    ...(mine.length ? T.SORTS.map((k) => ({ label: 'Ordenar: ' + SORT[k], run: () => set(T.sortPalette(mine, k)) })) : []), mine.length > 0 && { label: 'Vaciar', danger: true, run: () => set([]) },
  ]); };
  return h('div.mypal', {}, h('div.row', {}, h('small.dim.grow', {}, mine.length ? `Mi paleta (${mine.length})` : 'Mi paleta'), button('', () => { const c = Paint.hexOf(color()); set([...mine, c]); }, { ic: 'plus', cls: 'ghost small', title: 'Guardar este color' }), button('', more, { ic: 'gear', cls: 'ghost small', title: 'Importar, exportar, crear y ordenar' })),
    mine.length > 0 && h('div.swatches', {}, mine.map((c) => h('button', { title: `${c} · clic derecho para quitarlo`, 'aria-label': 'Usar ' + c, style: { background: c }, onclick: () => use(Paint.parseColor(c)), oncontextmenu: (e) => { e.preventDefault(); set(mine.filter((x) => x !== c)); } }))));
}
