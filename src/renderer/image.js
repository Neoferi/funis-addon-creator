/** Visor y editor de texturas PNG/TGA. Trabaja sobre los bytes RGBA, sin pasar por el lienzo, para no perder color. */
import { h, button, icon, toast, dialog } from './core.js';
import { decodeImage, encodePng, encodeTga, isPng } from '../shared/image.js';

const TOOLS = [
  ['pan', 'select', 'Mover', 'Mover la imagen (H)', 'h'], ['pencil', 'pencil', 'Lápiz', 'Lápiz (B)', 'b'], ['eraser', 'eraser', 'Borrador', 'Borrador (E)', 'e'], ['bucket', 'bucket', 'Relleno', 'Rellenar zona del mismo color (G)', 'g'],
  ['pick', 'pick', 'Cuentagotas', 'Tomar color (I)', 'i'], ['line', 'line', 'Línea', 'Línea (L)', 'l'], ['rect', 'rect', 'Rectángulo', 'Rectángulo (R)', 'r'],
];
const hex = (n) => n.toString(16).padStart(2, '0');

export class ImageEditor {
  constructor(host, { rel, bytes, onDirty, readOnly = false }) {
    this.host = host; this.rel = rel; this.onDirty = onDirty;
    this.tga = /\.tga$/i.test(rel);
    this.readOnly = readOnly || (!this.tga && !isPng(bytes));
    this.why = readOnly ? '' : this.readOnly ? 'Este archivo es un JPG: se puede ver, pero no editar.' : '';
    this.undoStack = []; this.redoStack = []; this.saved = 0;
    this.color = [59, 110, 245, 255]; this.size = 1; this.grid = true;
    this.tool = 'pan'; this.zoom = 1; this.off = [0, 0];
    this.ready = decodeImage(bytes, rel).then((img) => { if (!this.dead) { this.img = { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) }; this.build(); } }).catch((e) => host.append(h('p.empty', {}, 'No se pudo abrir la imagen: ' + e.message)));
  }

  build() {
    const list = TOOLS.filter(([id]) => !this.readOnly || id === 'pan');
    this.toolbar = h('div.tools', { role: 'toolbar', 'aria-label': 'Herramientas' }, list.map(([id, ic, label, title]) => h('button.tool', { title, 'aria-pressed': String(id === this.tool), data: { tool: id }, onclick: () => this.setTool(id) }, icon(ic, 18), h('span', {}, label))), h('span.sep'),
      !this.readOnly && [this.undoBtn = button('', () => this.undo(), { ic: 'undo', title: 'Deshacer (Ctrl+Z)', disabled: true }), this.redoBtn = button('', () => this.redo(), { ic: 'redo', title: 'Rehacer (Ctrl+Y)', disabled: true })],
      button('Ajustar', () => this.fit(), { title: 'Ajustar a la ventana (0)' }), button('Cuadrícula', (e) => { this.grid = !this.grid; e.currentTarget.setAttribute('aria-pressed', String(this.grid)); this.draw(); }, { 'aria-pressed': 'true' }));
    this.canvas = h('canvas.pixels', { tabindex: 0, 'aria-label': 'Lienzo de la textura' });
    this.info = h('div.overlay');
    this.stage = h('div.stage', {}, this.canvas, this.info);
    this.side = h('div.side');
    this.host.append(this.toolbar, this.stage, this.side);
    this.buffer = document.createElement('canvas');
    this.syncBuffer();
    this.panel();
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this.down(e));
    c.addEventListener('pointermove', (e) => this.move(e));
    c.addEventListener('pointerup', (e) => this.up(e));
    c.addEventListener('pointercancel', (e) => this.up(e));
    c.addEventListener('pointerleave', () => { this.over = null; this.draw(); });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomAt(e, e.deltaY < 0 ? 1.25 : 0.8); }, { passive: false });
    this.keys = (e) => {
      if (!this.host.offsetParent || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) || document.querySelector('dialog[open]')) return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) { if (k === 'z') { e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); } else if (k === 'y') { e.preventDefault(); this.redo(); } return; }
      const t = list.find((x) => x[4] === k);
      if (t) this.setTool(t[0]); else if (k === '0') this.fit();
    };
    addEventListener('keydown', this.keys);
    this.ro = new ResizeObserver(() => { const r = this.stage.getBoundingClientRect(); if (!r.width) { this.rest(); return; } if (!this.buffer.width) this.syncBuffer(); const d = devicePixelRatio; c.width = r.width * d; c.height = r.height * d; if (!this.fitted) this.fit(); this.draw(); });
    this.ro.observe(this.stage);
  }

  setTool(id) { this.tool = id; for (const b of this.toolbar.querySelectorAll('.tool')) b.setAttribute('aria-pressed', String(b.dataset.tool === id)); this.canvas.style.cursor = id === 'pan' ? 'grab' : 'crosshair'; }

  // ---------- Vista ----------
  syncBuffer(x0 = 0, y0 = 0, x1 = this.img.width, y1 = this.img.height) {
    const { width: w, height: hh, data } = this.img, b = this.buffer;
    if (b.width !== w || b.height !== hh) { b.width = w; b.height = hh; x0 = y0 = 0; x1 = w; y1 = hh; }
    if (x1 > x0 && y1 > y0) b.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(data, w, hh), 0, 0, x0, y0, x1 - x0, y1 - y0);
  }
  fit() {
    const r = this.stage.getBoundingClientRect(), { width: w, height: hh } = this.img;
    const z = Math.max(0.02, Math.min((r.width - 40) / w, (r.height - 40) / hh)); // un panel muy pequeño no puede dar un zoom negativo
    this.zoom = z >= 1 ? Math.min(64, Math.floor(z)) : z;
    this.off = [Math.round((r.width - w * this.zoom) / 2), Math.round((r.height - hh * this.zoom) / 2)];
    this.fitted = r.width > 0;
    this.draw();
  }
  zoomAt(e, f) {
    const r = this.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const z = Math.min(128, Math.max(0.02, this.zoom * f)), k = z / this.zoom;
    this.off = [x - (x - this.off[0]) * k, y - (y - this.off[1]) * k];
    this.zoom = z;
    this.draw();
  }
  draw() {
    if (this.raf || this.dead) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      if (this.dead || !this.canvas.width) return; // en reposo: se dibujará al volver a verse
      if (!this.buffer.width) this.syncBuffer();
      const g = this.canvas.getContext('2d'), d = devicePixelRatio, z = this.zoom, [ox, oy] = this.off, { width: w, height: hh } = this.img;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, this.canvas.width, this.canvas.height);
      g.setTransform(d, 0, 0, d, 0, 0);
      if (!this.checker) { const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d'); x.fillStyle = '#2b303a'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#383f4b'; x.fillRect(0, 0, 8, 8); x.fillRect(8, 8, 8, 8); this.checker = g.createPattern(c, 'repeat'); }
      g.fillStyle = this.checker;
      g.fillRect(ox, oy, w * z, hh * z);
      g.imageSmoothingEnabled = z < 1;
      g.drawImage(this.buffer, ox, oy, w * z, hh * z);
      if (this.grid && z >= 8) {
        const W = this.canvas.width / d, H = this.canvas.height / d;
        g.beginPath();
        for (let x = Math.max(0, Math.floor(-ox / z)); x <= w && ox + x * z <= W; x++) { g.moveTo(ox + x * z + 0.5, Math.max(0, oy)); g.lineTo(ox + x * z + 0.5, Math.min(H, oy + hh * z)); }
        for (let y = Math.max(0, Math.floor(-oy / z)); y <= hh && oy + y * z <= H; y++) { g.moveTo(Math.max(0, ox), oy + y * z + 0.5); g.lineTo(Math.min(W, ox + w * z), oy + y * z + 0.5); }
        g.strokeStyle = 'rgba(255,255,255,.13)'; g.lineWidth = 1; g.stroke();
      }
      g.strokeStyle = '#5b6575'; g.strokeRect(ox - 0.5, oy - 0.5, w * z + 1, hh * z + 1);
      if (this.over && this.tool !== 'pan') { const s = ['pencil', 'eraser', 'line', 'rect'].includes(this.tool) ? this.size : 1, k = Math.floor((s - 1) / 2); g.strokeStyle = '#ffd400'; g.strokeRect(ox + (this.over[0] - k) * z, oy + (this.over[1] - k) * z, s * z, s * z); }
      const p = this.over && this.get(...this.over);
      this.info.textContent = `${w} × ${hh} · ${Math.round(z * 100)} %${p ? ` · ${this.over.join(', ')} · #${p.slice(0, 3).map(hex).join('')} α ${p[3]}` : ''}${this.why ? ' · ' + this.why : ''}`;
    });
  }

  /** En una pestaña que no se ve se sueltan los lienzos; los píxeles y su «deshacer» se conservan. */
  rest() { this.canvas.width = this.canvas.height = 0; if (!this.onEdit) this.buffer.width = this.buffer.height = 0; }
  /** ¿Se puede cerrar y volver a leer del disco sin perder nada? */
  get idle() { return !this.dirty && !this.undoStack.length && !this.redoStack.length && !this.onEdit && !this.before; }

  // ---------- Dibujo ----------
  at(e) { const r = this.canvas.getBoundingClientRect(); return [Math.floor((e.clientX - r.left - this.off[0]) / this.zoom), Math.floor((e.clientY - r.top - this.off[1]) / this.zoom)]; }
  get(x, y) { const { width: w, height: hh, data } = this.img; if (x < 0 || y < 0 || x >= w || y >= hh) return null; const i = (y * w + x) * 4; return [...data.subarray(i, i + 4)]; }
  touch(x, y) { const b = this.box; if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x + 1 > b[2]) b[2] = x + 1; if (y + 1 > b[3]) b[3] = y + 1; }
  put(x, y, c) { const { width: w, height: hh, data } = this.img; if (x < 0 || y < 0 || x >= w || y >= hh) return; const i = (y * w + x) * 4; data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = c[3]; this.touch(x, y); }
  dab(x, y, c) { const k = Math.floor((this.size - 1) / 2); for (let a = 0; a < this.size; a++) for (let b = 0; b < this.size; b++) this.put(x - k + a, y - k + b, c); }
  stroke([x0, y0], [x1, y1], c) {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    for (let e = dx + dy, i = 0; i < 40000; i++) { this.dab(x0, y0, c); if (x0 === x1 && y0 === y1) break; const t = 2 * e; if (t >= dy) { e += dy; x0 += sx; } if (t <= dx) { e += dx; y0 += sy; } }
  }
  flood(x, y, c) {
    const { width: w, height: hh, data } = this.img, px = new Uint32Array(data.buffer, data.byteOffset, w * hh);
    if (x < 0 || y < 0 || x >= w || y >= hh) return;
    const from = px[y * w + x];
    const to = new Uint32Array(new Uint8Array(c).buffer)[0];
    if (from === to) return;
    const st = [y * w + x];
    while (st.length) {
      const i = st.pop();
      if (px[i] !== from) continue;
      const row = i - (i % w), yy = row / w;
      let a = i, b = i;
      while (a > row && px[a - 1] === from) a--;
      while (b < row + w - 1 && px[b + 1] === from) b++;
      for (let k = a; k <= b; k++) { px[k] = to; if (yy && px[k - w] === from) st.push(k - w); if (yy < hh - 1 && px[k + w] === from) st.push(k + w); }
      this.touch(a - row, yy); this.touch(b - row, yy);
    }
  }
  begin() { this.before = this.img.data.slice(); this.box = [Infinity, Infinity, 0, 0]; }
  commit() {
    const [x0, y0, x1, y1] = this.box, w = this.img.width, before = this.before;
    this.before = null;
    if (x1 <= x0) return;
    const cut = (src) => { const o = new Uint8ClampedArray((x1 - x0) * (y1 - y0) * 4); for (let y = y0; y < y1; y++) o.set(src.subarray((y * w + x0) * 4, (y * w + x1) * 4), (y - y0) * (x1 - x0) * 4); return o; };
    this.push({ box: this.box, a: cut(before), b: cut(this.img.data) });
  }
  push(op) {
    this.undoStack.push(op);
    let bytes = 0;
    for (const o of this.undoStack) bytes += (o.a.data ?? o.a).length * 2;
    while (this.undoStack.length > 1 && (this.undoStack.length > 300 || bytes > 256e6)) { const o = this.undoStack.shift(); bytes -= (o.a.data ?? o.a).length * 2; this.saved--; }
    if (this.saved > this.undoStack.length - 1) this.saved = -1;
    this.redoStack = [];
    this.changed();
  }
  apply(op, v) {
    if (op.whole) { this.img = { ...v, data: v.data.slice() }; this.syncBuffer(); this.fit(); this.panel(); } else {
      const [x0, y0, x1, y1] = op.box, w = this.img.width;
      for (let y = y0; y < y1; y++) this.img.data.set(v.subarray((y - y0) * (x1 - x0) * 4, (y - y0 + 1) * (x1 - x0) * 4), (y * w + x0) * 4);
      this.syncBuffer(x0, y0, x1, y1);
    }
    this.draw(); this.changed();
  }
  undo() { if (this.before) return; const op = this.undoStack.pop(); if (op) { this.redoStack.push(op); this.apply(op, op.a); } }
  redo() { if (this.before) return; const op = this.redoStack.pop(); if (op) { this.undoStack.push(op); this.apply(op, op.b); } }
  get dirty() { return this.undoStack.length !== this.saved; }
  changed() { if (this.undoBtn) { this.undoBtn.disabled = !this.undoStack.length; this.redoBtn.disabled = !this.redoStack.length; } this.onDirty(this.dirty); this.onEdit?.(); }
  /** Reemplaza la imagen entera como un solo paso que se puede deshacer. */
  replace(img) { const op = { whole: true, a: { ...this.img, data: this.img.data.slice() }, b: { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) } }; this.push(op); this.apply(op, op.b); }
  markSaved() { this.saved = this.undoStack.length; this.changed(); }
  async bytes() { return this.tga ? encodeTga(this.img) : encodePng(this.img); }

  down(e) {
    this.canvas.setPointerCapture(e.pointerId);
    this.canvas.focus();
    if (this.tool === 'pan' || e.button === 1 || e.button === 2) { this.drag = [e.clientX - this.off[0], e.clientY - this.off[1]]; return; }
    const p = this.at(e);
    if (this.tool === 'pick' || e.altKey) { this.take(p); return; }
    if (this.readOnly) return;
    this.begin();
    this.start = this.prev = p;
    const c = this.tool === 'eraser' ? [0, 0, 0, 0] : this.color;
    if (this.tool === 'bucket') { this.flood(...p, c); this.finish(); return; }
    this.paint = c;
    this.stroke(p, p, c);
    this.flush();
  }
  take(p) { const c = this.get(...p); if (c) { this.color = c; this.panel(); } }
  move(e) {
    if (this.drag) { this.off = [e.clientX - this.drag[0], e.clientY - this.drag[1]]; this.draw(); return; }
    const p = this.at(e);
    this.over = p;
    if (this.before) {
      if (this.tool === 'line' || this.tool === 'rect') {
        this.img.data.set(this.before);
        const [a, b] = [this.start, p];
        const old = this.box;
        this.box = [Infinity, Infinity, 0, 0];
        if (this.tool === 'line') this.stroke(a, b, this.paint); else { this.stroke(a, [b[0], a[1]], this.paint); this.stroke([b[0], a[1]], b, this.paint); this.stroke(b, [a[0], b[1]], this.paint); this.stroke([a[0], b[1]], a, this.paint); }
        this.syncBuffer(Math.min(old[0], this.box[0]), Math.min(old[1], this.box[1]), Math.max(old[2], this.box[2]), Math.max(old[3], this.box[3]));
      } else for (const q of e.getCoalescedEvents?.() ?? [e]) { const n = this.at(q); this.stroke(this.prev, n, this.paint); this.prev = n; }
      if (this.tool !== 'line' && this.tool !== 'rect') this.flush();
    } else if (this.tool === 'pick' && e.buttons === 1) this.take(p);
    this.draw();
  }
  flush() { const b = this.box; if (b[2] > b[0]) this.syncBuffer(...b); this.draw(); }
  up() { this.drag = null; if (this.before) this.finish(); }
  finish() { this.flush(); this.commit(); this.palette(); }

  // ---------- Panel ----------
  panel() {
    if (this.readOnly) { this.side.hidden = true; return; }
    const [r, g, b, a] = this.color, set = (c) => { this.color = c; this.panel(); };
    const code = h('input', { value: [r, g, b, a].map(hex).join(''), maxLength: 9, spellcheck: false, 'aria-label': 'Color en hexadecimal RRGGBBAA', onchange: (e) => { const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(e.target.value.trim()); if (m) set([0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(m[2] ? parseInt(m[2], 16) : 255)); else this.panel(); } });
    const alpha = h('output', {}, String(a));
    this.colors = h('div.swatches');
    this.side.replaceChildren(
      h('h3', {}, 'Color'), h('div.row', {}, h('input', { type: 'color', value: '#' + [r, g, b].map(hex).join(''), 'aria-label': 'Color', oninput: (e) => { const v = e.target.value; this.color = [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)).concat(this.color[3]); code.value = this.color.map(hex).join(''); }, onchange: () => { if (this.color[3] === 0) this.color[3] = 255; this.panel(); } }), code),
      h('label.field', {}, h('span', {}, 'Opacidad ', alpha), h('input', { type: 'range', min: 0, max: 255, value: a, oninput: (e) => { this.color = [...this.color.slice(0, 3), +e.target.value]; alpha.textContent = e.target.value; code.value = this.color.map(hex).join(''); } })),
      h('label.field', {}, 'Tamaño del pincel', h('input', { type: 'number', min: 1, max: 64, value: this.size, oninput: (e) => { this.size = Math.min(64, Math.max(1, Math.trunc(+e.target.value) || 1)); } })),
      h('h3', {}, 'Colores de la imagen'), this.colors,
      h('h3', {}, 'Imagen'), h('div.row', {}, h('span.dim', {}, `${this.img.width} × ${this.img.height}`), button('Cambiar tamaño', () => this.resize(), { cls: 'small' })),
      h('p.hint', {}, 'Rueda: acercar. Botón derecho: mover. Alt + clic: tomar color.'));
    this.film();
    this.palette();
  }
  /** Vista en movimiento de una tira de fotogramas cuadrados. */
  film() {
    clearInterval(this.reel); this.reel = 0;
    const { width: w, height: hh } = this.img, n = hh / w;
    if (!Number.isInteger(n) || n < 2 || n > 64) return;
    const c = h('canvas.film', { width: w, height: w, 'aria-label': 'Animación' }), out = h('output', {}, String(this.fps ??= 10));
    let f = 0;
    const run = () => { clearInterval(this.reel); this.reel = setInterval(() => { if (!c.offsetParent || !this.buffer.width) return; f = (f + 1) % n; const g = c.getContext('2d'); g.clearRect(0, 0, w, w); g.drawImage(this.buffer, 0, f * w, w, w, 0, 0, w, w); }, 1000 / this.fps); };
    this.side.append(h('h3', {}, 'Animación'), c, h('label.field', {}, h('span', {}, 'Por segundo', ' ', out), h('input', { type: 'range', min: 1, max: 30, value: this.fps, 'aria-label': 'Por segundo', oninput: (e) => { this.fps = +e.target.value; out.textContent = e.target.value; run(); } })), h('p.hint', {}, `${n} fotogramas de ${w} × ${w}, de arriba abajo.`));
    run();
  }
  palette() {
    if (!this.colors) return;
    const { data, width: w, height: hh } = this.img, px = new Uint32Array(data.buffer, data.byteOffset, w * hh), n = new Map(), step = Math.max(1, Math.floor(px.length / 262144));
    for (let i = 0; i < px.length; i += step) if (px[i] >>> 24) n.set(px[i], (n.get(px[i]) ?? 0) + 1);
    this.colors.replaceChildren(...[...n].sort((a, b) => b[1] - a[1]).slice(0, 48).map(([v]) => { const c = [v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24], s = '#' + c.map(hex).join(''); return h('button', { title: s, 'aria-label': 'Usar ' + s, style: { background: s }, onclick: () => { this.color = c; this.panel(); } }); }));
  }

  async resize() {
    const v = await dialog('Cambiar tamaño', (close) => {
      const a = h('input', { type: 'number', min: 1, max: 4096, value: this.img.width }), b = h('input', { type: 'number', min: 1, max: 4096, value: this.img.height });
      const mode = h('select', {}, h('option', { value: 'canvas' }, 'Lienzo: conservar píxeles, ampliar o recortar'), h('option', { value: 'scale' }, 'Escalar la imagen (píxeles nítidos)'));
      const go = (e) => { e.preventDefault(); const w = Math.trunc(+a.value), hh = Math.trunc(+b.value); if (w >= 1 && hh >= 1 && w <= 4096 && hh <= 4096) close({ w, hh, mode: mode.value }); else toast('El tamaño debe estar entre 1 y 4096', 'error'); };
      return h('form', { onsubmit: go }, h('div.row', {}, h('label.field', {}, 'Ancho', a), h('label.field', {}, 'Alto', b)), h('label.field', {}, 'Modo', mode), h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Aplicar')));
    });
    if (!v || (v.w === this.img.width && v.hh === this.img.height)) return;
    const s = this.img, out = { width: v.w, height: v.hh, data: new Uint8ClampedArray(v.w * v.hh * 4) };
    for (let y = 0; y < v.hh; y++) for (let x = 0; x < v.w; x++) {
      const sx = v.mode === 'scale' ? Math.floor(((x + 0.5) * s.width) / v.w) : x, sy = v.mode === 'scale' ? Math.floor(((y + 0.5) * s.height) / v.hh) : y;
      if (sx < s.width && sy < s.height) out.data.set(s.data.subarray((sy * s.width + sx) * 4, (sy * s.width + sx) * 4 + 4), (y * v.w + x) * 4);
    }
    const op = { whole: true, a: s, b: { ...out, data: out.data.slice() } };
    this.push(op);
    this.apply(op, op.b);
  }

  dispose() { this.dead = true; clearInterval(this.reel); this.ro?.disconnect(); if (this.keys) removeEventListener('keydown', this.keys); }
}
