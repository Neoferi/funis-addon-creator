/** Partículas: pintar la textura dentro del panel y verla cambiar en el efecto. Usa la misma pestaña, el mismo deshacer y el mismo guardado que el editor de texturas. */
import { h, button, icon, emit } from './core.js';
import { parseColor } from '../shared/paint.js';

const TOOLS = [['pencil', 'pencil', 'Lápiz'], ['eraser', 'eraser', 'Borrador'], ['bucket', 'bucket', 'Rellenar'], ['pick', 'pick', 'Tomar color'], ['line', 'line', 'Línea'], ['rect', 'rect', 'Rectángulo']];
const hex = (c) => '#' + c.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('');
let memory = { tool: 'pencil', size: 1, color: [255, 255, 255, 255] };
export class ParticlePaint {
  constructor(view, tab, path) {
    this.view = view; this.tab = tab; this.path = path; this.ed = tab.obj; this.zoom = 0; this.off = [0, 0];
    this.canvas = h('canvas.ppaint', { tabindex: 0, 'aria-label': 'Lienzo de la textura. Rueda para acercar, botón derecho para mover.' });
    this.tools = TOOLS.map(([id, ic, label]) => h('button.tool', { type: 'button', title: label, 'aria-label': label, data: { paint: id }, onclick: () => { memory.tool = id; this.sync(); } }, icon(ic, 18)));
    this.color = h('input', { type: 'color', value: hex(memory.color), 'aria-label': 'Color del pincel', oninput: () => { memory.color = [...parseColor(this.color.value).slice(0, 3), memory.color[3]]; } });
    this.alpha = h('input', { type: 'range', min: 0, max: 255, value: memory.color[3], title: 'Opacidad', 'aria-label': 'Opacidad del pincel', oninput: () => { memory.color[3] = +this.alpha.value; } });
    this.size = h('select', { 'aria-label': 'Tamaño del pincel', title: 'Tamaño del pincel', onchange: () => { memory.size = +this.size.value; } }, [1, 2, 3, 4, 6, 8].map((n) => h('option', { value: n, selected: n === memory.size }, n + ' px')));
    this.undo = button('', () => this.ed.undo(), { ic: 'undo', cls: 'ghost small', title: 'Deshacer el último trazo' }); this.redo = button('', () => this.ed.redo(), { ic: 'redo', cls: 'ghost small', title: 'Rehacer el trazo' }); this.info = h('small.dim');
    this.el = h('div.ppaintbox', {}, h('div.ppbar', { role: 'toolbar', 'aria-label': 'Herramientas de dibujo' }, this.tools, h('span.sep'), this.undo, this.redo), this.canvas, h('div.ppbar', {}, this.color, this.alpha, this.size, button('', () => this.fit(), { ic: 'fill', cls: 'ghost small', title: 'Ver entera' }), button('', () => emit('open', { id: tab.id, rel: tab.rel }), { ic: 'resize', cls: 'ghost small', title: 'Abrir a pantalla completa, con capas y más herramientas' })), this.info);
    const c = this.canvas;
    c.oncontextmenu = (e) => e.preventDefault(); c.onwheel = (e) => { e.preventDefault(); const [x, y] = this.spot(e), z = Math.max(0.5, Math.min(64, this.zoom * (e.deltaY < 0 ? 1.25 : 0.8))), k = z / this.zoom; this.off = [x - (x - this.off[0]) * k, y - (y - this.off[1]) * k]; this.zoom = z; this.draw(); };
    c.onpointerdown = (e) => this.down(e); c.onpointerleave = () => { this.over = null; this.draw(); }; c.onpointermove = (e) => { this.over = this.px(e); this.draw(); };
    c.onkeydown = (e) => { if (!(e.ctrlKey || e.metaKey)) return; const k = e.key.toLowerCase(); if (k === 'z' || k === 'y') { e.preventDefault(); e.stopPropagation(); if (k === 'y' || e.shiftKey) this.ed.redo(); else this.ed.undo(); } };
    this.ro = new ResizeObserver(() => { const r = c.getBoundingClientRect(); if (!r.width) return; const d = devicePixelRatio, w = Math.round(r.width * d), hh = Math.round(r.height * d); if (c.width === w && c.height === hh) return; c.width = w; c.height = hh; this.fit(); }); this.ro.observe(c);
    this.prev = this.ed.onEdit; this.ed.onEdit = () => { this.prev?.(); this.sync(); this.show(); this.view.docs?.saved(); }; this.sync();
  }
  get img() { return this.ed.img; }
  /** Lleva lo pintado al efecto, sin esperar a guardar. */
  show() { if (this.wait) return; this.wait = requestAnimationFrame(() => { this.wait = 0; if (this.dead || !this.img) return; this.view.swapImage(this.path, { width: this.img.width, height: this.img.height, data: this.img.data.slice() }); this.draw(); }); }
  sync() { for (const b of this.tools) b.setAttribute('aria-pressed', String(b.dataset.paint === memory.tool)); this.undo.disabled = !this.ed.undoStack.length; this.redo.disabled = !this.ed.redoStack.length; this.color.value = hex(memory.color); this.alpha.value = memory.color[3]; this.draw(); }
  fit() { const r = this.canvas.getBoundingClientRect(), { width: w, height: hh } = this.img; if (!r.width) return; this.zoom = Math.max(0.5, Math.min((r.width - 12) / w, (r.height - 12) / Math.min(hh, w * 2))); this.off = [(r.width - w * this.zoom) / 2, Math.max(6, (r.height - hh * this.zoom) / 2)]; this.draw(); }
  spot(e) { const r = this.canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  px(e) { const [x, y] = this.spot(e); return [Math.floor((x - this.off[0]) / this.zoom), Math.floor((y - this.off[1]) / this.zoom)]; }
  draw() {
    const c = this.canvas; if (this.dead || !this.img || !c.width) return; const g = c.getContext('2d'), d = devicePixelRatio, z = this.zoom, [ox, oy] = this.off, { width: w, height: hh, data } = this.img;
    this.buf ??= h('canvas'); if (this.buf.width !== w || this.buf.height !== hh) { this.buf.width = w; this.buf.height = hh; } this.buf.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), w, hh), 0, 0);
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, c.width, c.height); g.imageSmoothingEnabled = false; g.fillStyle = '#2b303a'; g.fillRect(ox, oy, w * z, hh * z); g.drawImage(this.buf, ox, oy, w * z, hh * z);
    if (z >= 8) { g.strokeStyle = '#ffffff1c'; g.lineWidth = 1; g.beginPath(); for (let x = 0; x <= w; x++) { g.moveTo(ox + x * z, oy); g.lineTo(ox + x * z, oy + hh * z); } for (let y = 0; y <= hh; y++) { g.moveTo(ox, oy + y * z); g.lineTo(ox + w * z, oy + y * z); } g.stroke(); }
    g.strokeStyle = '#5b6575'; g.strokeRect(ox, oy, w * z, hh * z); if (this.over) { const n = ['bucket', 'pick'].includes(memory.tool) ? 1 : memory.size, k = Math.floor((n - 1) / 2); g.strokeStyle = '#ffc800'; g.strokeRect(ox + (this.over[0] - k) * z, oy + (this.over[1] - k) * z, n * z, n * z); }
    this.info.textContent = `${w} × ${hh}` + (this.over && this.ed.get(...this.over) ? ` · ${this.over.join(', ')}` : '');
  }
  down(e) {
    const c = this.canvas; c.focus(); c.setPointerCapture(e.pointerId);
    if (e.button) { let [x, y] = this.spot(e); c.onpointermove = (q) => { const [a, b] = this.spot(q); this.off = [this.off[0] + a - x, this.off[1] + b - y]; x = a; y = b; this.draw(); }; c.onpointerup = c.onpointercancel = () => this.rest(); return; }
    const ed = this.ed, a = this.px(e), t = memory.tool, col = t === 'eraser' ? [0, 0, 0, 0] : memory.color; if (ed.readOnly || ed.before) return;
    const take = (p) => { const v = ed.get(...p); if (v) { memory.color = v; this.sync(); } };
    if (t === 'pick' || e.altKey) { take(a); return; }
    if (!ed.canPaint()) return;
    ed.sel.check?.(); const old = ed.size; ed.size = memory.size; ed.begin(); let last = a;
    const mark = (fn) => { fn(); if (ed.box[2] > ed.box[0]) { ed.mix(ed.box); ed.syncBuffer(...ed.box); } this.show(); };
    const shape = (p) => { ed.paper.set(ed.before); ed.box = [0, 0, ed.img.width, ed.img.height]; if (t === 'line') ed.stroke(a, p, col); else { ed.stroke(a, [p[0], a[1]], col); ed.stroke([p[0], a[1]], p, col); ed.stroke(p, [a[0], p[1]], col); ed.stroke([a[0], p[1]], a, col); } };
    mark(() => (t === 'bucket' ? ed.flood(...a, col) : t === 'line' || t === 'rect' ? shape(a) : ed.stroke(a, a, col)));
    if (t !== 'bucket') c.onpointermove = (q) => { const p = this.px(q); this.over = p; mark(() => (t === 'line' || t === 'rect' ? shape(p) : ed.stroke(last, p, col))); last = p; };
    c.onpointerup = c.onpointercancel = () => { ed.commit(); ed.size = old; this.rest(); };
  }
  rest() { const c = this.canvas; c.onpointerup = c.onpointercancel = null; c.onpointermove = (e) => { this.over = this.px(e); this.draw(); }; }
  dispose() { this.dead = true; this.ro.disconnect(); cancelAnimationFrame(this.wait); this.ed.onEdit = this.prev ?? null; this.el.remove(); }
}
