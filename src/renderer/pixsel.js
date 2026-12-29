/** Selección de píxeles: rectángulo, trazo libre y varita. La usan el editor de imágenes y la pintura sobre el modelo. */
import { h, button } from './core.js';
import * as T from '../shared/texedit.js';

export const SEL_TOOLS = ['area', 'lasso', 'wand'];
const HOWS = [['new', 'Nueva'], ['add', 'Sumar'], ['sub', 'Restar'], ['and', 'Cruzar']];
/** Ajustes de selección, los mismos en todos los editores. */
export const pickSet = { how: 'new', tol: 0, near: true };

export class PixSel {
  /** size: () => [ancho, alto]; changed: después de cada cambio */
  constructor(size, changed) { this.size = size; this.changed = changed; this.mask = null; this.box = null; this.n = 0; }
  set(mask) {
    const [w, hh] = this.size(), b = mask && mask.length === w * hh ? T.maskBounds(mask, w, hh) : null;
    this.mask = b ? mask : null; this.box = b?.box ?? null; this.n = b?.n ?? 0; this.w = w; this.h = hh; this.edges = null; this.changed();
  }
  /** Una selección hecha para otro tamaño ya no vale. */
  check() { const [w, hh] = this.size(); if (this.mask && (w !== this.w || hh !== this.h)) this.set(null); return this.mask; }
  has(i) { return !this.mask || this.mask[i] === 1; }
  /** Con Mayús suma y con Alt resta, sin cambiar el modo elegido. */
  how(e) { return e?.shiftKey && e?.altKey ? 'and' : e?.shiftKey ? 'add' : e?.altKey ? 'sub' : pickSet.how; }
  start(tool, p, e, { inside = null, limit = null, img } = {}) {
    this.check(); const how = this.how(e), base = this.mask;
    if (tool === 'wand') { this.set(T.mixMask(base, T.wandMask(img, p[0], p[1], pickSet.tol, pickSet.near, inside), how)); return false; }
    this.job = { tool, from: p, points: [p], how, base, inside, limit, moved: false }; return true;
  }
  move(p) {
    const j = this.job; if (!j) return; const [w, hh] = this.size(), l = j.limit ?? [0, 0, w, hh], k = (v, a, b) => Math.min(b, Math.max(a, v)), q = [k(p[0], l[0], l[2] - 1), k(p[1], l[1], l[3] - 1)];
    const last = j.points.at(-1); if (last[0] === q[0] && last[1] === q[1]) return;
    if (q.join() !== j.from.join()) j.moved = true; if (!j.moved) return;
    if (j.tool === 'lasso') j.points.push(q);
    const f = [k(j.from[0], l[0], l[2] - 1), k(j.from[1], l[1], l[3] - 1)], m = j.tool === 'lasso' ? T.lassoMask(w, hh, j.points) : T.boxMask(w, hh, [Math.min(f[0], q[0]), Math.min(f[1], q[1]), Math.max(f[0], q[0]) + 1, Math.max(f[1], q[1]) + 1]);
    if (j.inside) for (let i = 0; i < m.length; i++) if (!j.inside[i]) m[i] = 0;
    this.set(T.mixMask(j.base, m, j.how));
  }
  end() { const j = this.job; this.job = null; if (j && !j.moved && j.how === 'new') this.set(null); }
  all() { const [w, hh] = this.size(); this.set(new Uint8Array(w * hh).fill(1)); }
  invert() { const [w, hh] = this.size(), m = this.check() ?? new Uint8Array(w * hh); this.set(m.map((v) => (v ? 0 : 1))); }
  grow(n) { const m = this.check(); if (m) this.set(T.growMask(m, this.w, this.h, n)); }
  /** Copia lo elegido; fuera de la selección queda transparente. */
  cut(img) { const m = this.check(); if (!m) return null; const [x0, y0, x1, y1] = this.box, w = x1 - x0, hh = y1 - y0, data = new Uint8ClampedArray(w * hh * 4); for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const i = (y0 + y) * img.width + x0 + x; if (m[i]) data.set(img.data.subarray(i * 4, i * 4 + 4), (y * w + x) * 4); } return { width: w, height: hh, data }; }
  /** Dibuja el borde sobre un lienzo 2D. */
  draw(g, ox, oy, kx, ky) {
    if (!this.check()) return; this.edges ??= T.maskEdges(this.mask, this.w, this.h);
    g.beginPath(); for (const [a, b, c, d] of this.edges) { g.moveTo(ox + a * kx, oy + b * ky); g.lineTo(ox + c * kx, oy + d * ky); }
    g.lineWidth = 1; g.strokeStyle = '#000'; g.stroke(); g.setLineDash([4, 4]); g.strokeStyle = '#fff'; g.stroke(); g.setLineDash([]);
  }
  /** Botones de la barra. redraw: vuelve a pintar el panel; copy y remove: lo que hace cada editor. */
  controls(tool, { redraw, copy, remove }) {
    const off = !this.mask, seg = (label, list, on, set) => h('div.seg', { role: 'group', 'aria-label': label }, list.map(([v, l]) => h('button.tool', { type: 'button', 'aria-pressed': String(on === v), onclick: () => { set(v); redraw(); } }, l)));
    return [seg('Cómo se combina la selección', HOWS, pickSet.how, (v) => { pickSet.how = v; }),
      tool === 'wand' && h('label.popt', { title: 'Cuánto puede cambiar el color' }, h('span', {}, 'Tolerancia'), h('input', { type: 'number', min: 0, max: 255, value: pickSet.tol, 'aria-label': 'Tolerancia', onchange: (e) => { pickSet.tol = Math.min(255, Math.max(0, +e.target.value || 0)); } })),
      tool === 'wand' && seg('Alcance de la varita', [[true, 'Lo que se toca'], [false, 'Toda la imagen']], pickSet.near, (v) => { pickSet.near = v; }),
      off ? h('span.dim', {}, 'Mayús suma y Alt resta.') : h('span.dim', {}, `${this.box[2] - this.box[0]} × ${this.box[3] - this.box[1]} · ${this.n} px`),
      button('Invertir', () => { this.invert(); redraw(); }, { cls: 'small' }), button('+1', () => { this.grow(1); redraw(); }, { cls: 'small', title: 'Ampliar un píxel', disabled: off }), button('−1', () => { this.grow(-1); redraw(); }, { cls: 'small', title: 'Reducir un píxel', disabled: off }),
      copy && button('Copiar', copy, { ic: 'copy', cls: 'small', disabled: off }), button('Borrar', remove, { ic: 'trash', cls: 'small', disabled: off }), button('Quitar la zona', () => { this.set(null); redraw(); }, { cls: 'small', disabled: off })].filter(Boolean);
  }
}
