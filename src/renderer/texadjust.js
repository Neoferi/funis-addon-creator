/** Ajustes de color y cambio de paleta, con vista previa. Sirve para el editor de imágenes y para la pintura sobre el modelo. */
import { h, button, dialog, toast } from './core.js';
import * as T from '../shared/texedit.js';
import * as Paint from '../shared/paint.js';
import { compose, effective } from '../shared/layers.js';
import { myColors, askPalette } from './palette.js';

/** Dónde se aplica: la zona elegida, las piezas elegidas (si las da el taller), la capa o la textura entera. */
function scopes(ed, extra) { return [ed.sel?.check() && ['zone', 'La zona elegida', ed.sel.mask], ...(extra?.() ?? []), ed.layers && ['layer', 'La capa elegida', null], ['all', ed.layers ? 'Todas las capas' : 'Toda la textura', null]].filter(Boolean); }
/** Aplica fn(imagen, máscara) → píxeles. En «all» pasa por todas las capas. */
function run(ed, scope, fn) {
  const one = (data) => fn({ width: ed.img.width, height: ed.img.height, data }, scope[2]);
  return ed.change((s) => { if (s.layers) s.layers.forEach((l, i) => { if (scope[0] === 'all' || i === s.active) l.data = one(l.data); }); else s.data = one(s.data); });
}
/** Cómo quedaría, sin tocar nada. */
function look(ed, scope, fn) { const { width: w, height: hh } = ed.img, one = (data) => fn({ width: w, height: hh, data }, scope[2]); if (!ed.layers) return one(ed.img.data); return compose(effective(ed.layers.map((l, i) => (scope[0] === 'all' || i === ed.active ? { ...l, data: one(l.data) } : l)), ed.groups), w, hh, new Uint8ClampedArray(w * hh * 4)); }
/** Lienzo con la imagen, recortado a lo que se cambia. Mantener pulsado enseña el original. */
function preview(ed) {
  const c = h('canvas.adjustview', { title: 'Mantén pulsado para ver el original', 'aria-label': 'Vista previa' }), { width: w, height: hh } = ed.img, b = ed.sel?.box ?? [0, 0, w, hh]; let now = ed.img.data;
  const show = (d) => { c.width = b[2] - b[0]; c.height = b[3] - b[1]; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(d), w, hh), -b[0], -b[1]); }; const k = Math.min(300 / (b[2] - b[0]), 300 / (b[3] - b[1])); c.style.width = Math.max(1, Math.round((b[2] - b[0]) * k)) + 'px';
  c.onpointerdown = (e) => { c.setPointerCapture(e.pointerId); show(ed.img.data); }; c.onpointerup = c.onpointercancel = () => show(now); show(now);
  return { c, set: (d) => { now = d; show(d); } };
}
/** Curva de 0 a 255: clic añade un punto, arrastrar lo mueve y sacarlo fuera lo quita. */
function curveBox(points, change) {
  const N = 168, c = h('canvas.curvebox', { width: N, height: N, tabindex: 0, 'aria-label': 'Curva: clic para añadir un punto, arrastra para moverlo y sácalo para quitarlo' }); let at = -1;
  const draw = () => { const g = c.getContext('2d'), t = T.curveTable(points), k = (v) => (v / 255) * (N - 1); g.clearRect(0, 0, N, N); g.strokeStyle = '#2c3442'; g.lineWidth = 1; g.beginPath(); for (let i = 1; i < 4; i++) { const p = Math.round((N * i) / 4) + 0.5; g.moveTo(p, 0); g.lineTo(p, N); g.moveTo(0, p); g.lineTo(N, p); } g.stroke(); g.strokeStyle = '#ffd400'; g.lineWidth = 2; g.beginPath(); t.forEach((v, i) => g[i ? 'lineTo' : 'moveTo'](k(i), N - 1 - k(v))); g.stroke(); g.fillStyle = '#fff'; for (const [x, y] of points) g.fillRect(k(x) - 3, N - 1 - k(y) - 3, 7, 7); };
  const pos = (e) => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 255, 255 - ((e.clientY - r.top) / r.height) * 255]; };
  c.onpointerdown = (e) => { e.preventDefault(); c.setPointerCapture(e.pointerId); const p = pos(e); at = points.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 14); if (at < 0) { points.push(p.map(Math.round)); points.sort((a, b) => a[0] - b[0]); at = points.findIndex((q) => q[0] === Math.round(p[0])); } draw(); change(); };
  c.onpointermove = (e) => { if (at < 0) return; const p = pos(e), lo = at ? points[at - 1][0] + 1 : 0, hi = at < points.length - 1 ? points[at + 1][0] - 1 : 255; if (points.length > 2 && at && at < points.length - 1 && (p[1] < -40 || p[1] > 295)) { points.splice(at, 1); at = -1; } else points[at] = [Math.round(Math.min(hi, Math.max(lo, p[0]))), Math.round(Math.min(255, Math.max(0, p[1])))]; draw(); change(); };
  c.onpointerup = c.onpointercancel = () => { at = -1; }; c.redraw = draw; draw(); return c;
}
export async function adjustDialog(ed, { extra, done } = {}) {
  const list = scopes(ed, extra), o = { hue: 0, saturation: 0, brightness: 0, contrast: 0, invert: false, channel: 'rgb', curve: [[0, 0], [255, 255]], dither: 0 }; let scope = list[0], limit = false;
  const ok = await dialog('Ajustar color', (close) => {
    const view = preview(ed), opts = () => ({ ...o, palette: limit ? myColors() : null }); let raf = 0;
    const draw = () => { raf ||= requestAnimationFrame(() => { raf = 0; view.set(look(ed, scope, (i, m) => T.adjust(i, opts(), m))); }); };
    const slide = (label, k, min, max) => { const n = h('input', { type: 'number', min, max, value: 0, 'aria-label': label }), r = h('input', { type: 'range', min, max, value: 0, 'aria-label': label, tabindex: -1 }), set = (v) => { o[k] = Math.min(max, Math.max(min, +v || 0)); n.value = r.value = o[k]; draw(); }; n.onchange = () => set(n.value); r.oninput = () => set(r.value); return h('label.popt', {}, h('span', {}, label), r, n); };
    const curve = curveBox(o.curve, draw), pal = myColors().length;
    const check = (label, on, off) => h('label.check', {}, h('input', { type: 'checkbox', disabled: !!off, onchange: (e) => { on(e.target.checked); draw(); } }), h('span', {}, label));
    return h('form.adjust', { onsubmit: (e) => { e.preventDefault(); close(opts()); } }, h('div.adjustcols', {}, h('div', {}, view.c, h('p.hint', {}, 'Mantén pulsado para ver el original')),
      h('div', {}, h('label.field', {}, 'Aplicar en', h('select', { onchange: (e) => { scope = list[e.target.selectedIndex]; draw(); } }, list.map((s) => h('option', {}, s[1])))), slide('Tono', 'hue', -180, 180), slide('Saturación', 'saturation', -100, 100), slide('Brillo', 'brightness', -100, 100), slide('Contraste', 'contrast', -100, 100),
        h('div.row', {}, h('span.grow', {}, 'Curva'), h('select', { 'aria-label': 'Canal de la curva', onchange: (e) => { o.channel = ['rgb', 'r', 'g', 'b'][e.target.selectedIndex]; draw(); } }, ['Todos', 'Rojo', 'Verde', 'Azul'].map((x) => h('option', {}, x))), button('Restablecer', () => { o.curve.splice(0, o.curve.length, [0, 0], [255, 255]); curve.redraw(); draw(); }, { cls: 'small' })), curve,
        check('Invertir los colores', (v) => { o.invert = v; }), check(pal ? `Usar solo los ${pal} colores de «Mi paleta»` : 'Usar solo los colores de «Mi paleta» (está vacía)', (v) => { limit = v; }, !pal), check('Tramar para suavizar los saltos', (v) => { o.dither = v ? 1 : 0; }, !pal))),
      h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Aplicar')));
  }, { wide: true });
  if (!ok || T.isFlat(ok)) return; if (run(ed, scope, (i, m) => T.adjust(i, ok, m))) done?.();
}
/** Cambia unos colores por otros. others: el resto de texturas del modelo, para cambiarlas a la vez. */
export async function recolorDialog(ed, { extra, done, others } = {}) {
  const list = scopes(ed, extra), base = T.sortPalette(Paint.palette(ed.img, 12).map((x) => x.color)); let scope = list.at(-1), exact = false, all = false;
  if (!base.length) { toast('La textura todavía no tiene colores', 'error'); return; }
  const pairs = base.map((c) => [c, c]);
  const ok = await dialog('Cambiar la paleta', (close) => {
    const view = preview(ed), rows = h('div.pairs'), draw = () => view.set(look(ed, scope, (i, m) => T.swapColors(i, pairs, { exact, mask: m }).data)), fill = () => rows.replaceChildren(...pairs.map((p, i) => h('label.pair', {}, h('i', { style: { background: p[0] }, title: p[0] }), '→', h('input', { type: 'color', value: p[1].slice(0, 7), 'aria-label': `Nuevo color para ${p[0]}`, oninput: (e) => { pairs[i][1] = e.target.value; draw(); } }))));
    const use = (l) => { if (l?.length) { T.pairPalettes(base, l).forEach((p, i) => { pairs[i] = p; }); fill(); draw(); } }; fill();
    return h('form.adjust', { onsubmit: (e) => { e.preventDefault(); close(true); } }, h('div.adjustcols', {}, h('div', {}, view.c, h('p.hint', {}, 'Mantén pulsado para ver el original')), h('div', {}, h('label.field', {}, 'Aplicar en', h('select', { onchange: (e) => { scope = list[e.target.selectedIndex]; draw(); } }, list.map((s) => h('option', { selected: s === scope }, s[1])))),
      h('div.row.wrap', {}, button('Usar «Mi paleta»', () => use(myColors()), { cls: 'small', disabled: !myColors().length }), button('Desde un archivo…', async () => use(await askPalette()), { cls: 'small' }), button('Restablecer', () => { base.forEach((c, i) => { pairs[i] = [c, c]; }); fill(); draw(); }, { cls: 'small' })), rows,
      h('label.check', {}, h('input', { type: 'checkbox', onchange: (e) => { exact = e.target.checked; draw(); } }), h('span', {}, 'Solo los colores exactos (sin sus tonos cercanos)')), others?.count > 0 && h('label.check', {}, h('input', { type: 'checkbox', onchange: (e) => { all = e.target.checked; } }), h('span', {}, `También en las otras texturas de este modelo (${others.count})`)))),
      h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Aplicar')));
  }, { wide: true });
  const real = pairs.filter((p) => p[0] !== p[1]); if (!ok || !real.length) return; const fn = (i, m) => T.swapColors(i, pairs, { exact, mask: m }).data;
  const more = all ? await others.open() : []; const did = run(ed, scope, fn); for (const x of more) run(x, ['all', '', null], fn); if (did || more.length) done?.(more);
}
export const colorTools = (ed, o = {}) => h('div.row.wrap', {}, button('Ajustar color…', () => adjustDialog(ed, o), { ic: 'sun', cls: 'small' }), button('Cambiar la paleta…', () => recolorDialog(ed, o), { ic: 'swap', cls: 'small' }));
