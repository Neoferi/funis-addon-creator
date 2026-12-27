/** Taller 3D: vista UV y pintura directa sobre el modelo. La imagen es la misma que abre el editor de texturas. */
import { h, button, icon, toast, add } from './core.js';
import { THREE } from './scene.js';
import * as G from '../shared/geo.js';
import * as Paint from '../shared/paint.js';
import { MATERIAL } from './modeler.js';
import { section, colorPlane } from './studio.js';

const FACE = { north: 'Frente', south: 'Atrás', east: 'Este', west: 'Oeste', up: 'Arriba', down: 'Abajo' };
const COLOR = { north: '#ff8f8f', south: '#ffd27f', east: '#8fe3a0', west: '#c9a2ff', up: '#7fd1ff', down: '#5f93d6' };

// ---------- Vista UV ----------
export class UvView {
  constructor(m) {
    this.m = m; this.zoom = 4; this.off = [0, 0]; this.face = 'north';
    this.canvas = h('canvas.uvview', { tabindex: 0, 'aria-label': 'Textura y UV. Rueda para acercar, botón derecho para mover.' });
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this.down(e));
    c.addEventListener('pointermove', (e) => this.move(e));
    c.addEventListener('pointerup', (e) => this.up(e));
    c.addEventListener('pointercancel', (e) => this.up(e));
    c.addEventListener('pointerleave', () => { this.over = null; this.draw(); });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => { e.preventDefault(); const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, z = Math.min(64, Math.max(0.2, this.zoom * (e.deltaY < 0 ? 1.25 : 0.8))), k = z / this.zoom; this.off = [x - (x - this.off[0]) * k, y - (y - this.off[1]) * k]; this.zoom = z; this.draw(); }, { passive: false });
    this.ro = new ResizeObserver(() => { const r = c.getBoundingClientRect(); if (!r.width) return; const w = Math.round(r.width * devicePixelRatio), hh = Math.round(r.height * devicePixelRatio); if (c.width === w && c.height === hh) return; c.width = w; c.height = hh; if (!this.fitted) this.fit(); this.draw(); });
    this.ro.observe(c);
  }
  get size() { const d = this.m.g.description; return [+d.texture_width || 64, +d.texture_height || 64]; }
  fit() { const r = this.canvas.getBoundingClientRect(); this.fitted = r.width > 0; if (!this.fitted || !this.m.g) return; const [w, hh] = this.size; this.zoom = Math.max(0.2, Math.min((r.width - 12) / w, (r.height - 12) / hh)); this.off = [(r.width - w * this.zoom) / 2, (r.height - hh * this.zoom) / 2]; this.draw(); }
  /** Caras UV de lo seleccionado (o de todo el modelo al pintar). */
  rects() {
    const m = this.m, out = [], all = m.mode === 'paint' && !m.sel.length;
    const add = (b, i) => { const c = G.cubesOf(b)[i]; if (c) for (const [face, q] of Object.entries(G.faceUv(c, G.vec(c.size), c.mirror ?? b.mirror ?? false))) out.push({ bone: b.name, index: i, face, r: q.r }); };
    if (all) { if (m.g.bones.reduce((n, b) => n + G.cubesOf(b).length, 0) <= 300) for (const b of m.g.bones) G.cubesOf(b).forEach((_, i) => add(b, i)); } else for (const s of m.sel) { const b = G.boneOf(m.g, s.bone); if (!b) continue; if (s.index == null) G.cubesOf(b).forEach((_, i) => add(b, i)); else add(b, s.index); }
    return out;
  }
  draw() {
    if (this.raf || this.dead) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      const c = this.canvas, m = this.m;
      if (this.dead || !m.g || !c.isConnected || !c.width) return;
      const g = c.getContext('2d'), d = devicePixelRatio, z = this.zoom, [ox, oy] = this.off, [w, hh] = this.size;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(d, 0, 0, d, 0, 0);
      if (!this.checker) { const k = h('canvas', { width: 16, height: 16 }), x = k.getContext('2d'); x.fillStyle = '#2b303a'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#383f4b'; x.fillRect(0, 0, 8, 8); x.fillRect(8, 8, 8, 8); this.checker = g.createPattern(k, 'repeat'); }
      g.fillStyle = this.checker; g.fillRect(ox, oy, w * z, hh * z);
      g.imageSmoothingEnabled = false;
      if (m.img) g.drawImage(m.tex.ed.buffer, ox, oy, w * z, hh * z);
      g.lineWidth = 1; g.strokeStyle = '#5b6575'; g.strokeRect(ox - 0.5, oy - 0.5, w * z + 1, hh * z + 1);
      const cur = m.main;
      for (const { r, face, bone, index } of this.rects()) {
        const x = Math.min(r[0], r[2]), y = Math.min(r[1], r[3]), W = Math.abs(r[2] - r[0]), H = Math.abs(r[3] - r[1]), on = m.mode === 'edit' && cur?.index === index && cur.bone === bone;
        g.globalAlpha = m.mode === 'paint' ? 0.45 : 0.9;
        g.strokeStyle = COLOR[face]; g.lineWidth = on && face === this.face ? 2.5 : 1;
        g.strokeRect(ox + x * z, oy + y * z, W * z, H * z);
        if (on && m.mode === 'edit') { g.globalAlpha = face === this.face ? 0.3 : 0.12; g.fillStyle = COLOR[face]; g.fillRect(ox + x * z, oy + y * z, W * z, H * z); }
        g.globalAlpha = 1;
      }
      const f = this.active();
      if (f && !this.isBox()) { const [x, y] = this.corner(f.r); g.fillStyle = '#ffd400'; g.fillRect(ox + x * z - 4, oy + y * z - 4, 8, 8); }
      if (this.over && m.mode === 'paint' && m.img) { const kx = w / m.img.width, s = m.painter.size, n = Math.floor((s - 1) / 2); g.strokeStyle = '#ffd400'; g.lineWidth = 1; g.strokeRect(ox + (this.over[0] - n) * kx * z, oy + (this.over[1] - n) * (hh / m.img.height) * z, s * kx * z, s * (hh / m.img.height) * z); }
    });
  }
  isBox() { const c = this.m.mainCube; return !c?.uv || Array.isArray(c.uv); }
  active() { const m = this.m, c = m.mode === 'edit' && m.mainCube; if (!c) return null; const q = G.faceUv(c, G.vec(c.size), c.mirror ?? m.mainBone.mirror ?? false)[this.face]; return q && { r: q.r }; }
  corner(r) { return [Math.max(r[0], r[2]), Math.max(r[1], r[3])]; }
  /** Punto del puntero en unidades UV. */
  at(e) { const r = this.canvas.getBoundingClientRect(); return [(e.clientX - r.left - this.off[0]) / this.zoom, (e.clientY - r.top - this.off[1]) / this.zoom]; }
  px(e) { const [u, v] = this.at(e), [w, hh] = this.size, i = this.m.img; return [Math.floor((u * i.width) / w), Math.floor((v * i.height) / hh)]; }
  get snap() { const i = this.m.img; return i ? Math.min(1, this.size[0] / i.width) : 1; }
  down(e) {
    const m = this.m;
    this.canvas.focus(); this.canvas.setPointerCapture(e.pointerId);
    if (e.button !== 0) { this.pan = [e.clientX - this.off[0], e.clientY - this.off[1]]; return; }
    if (m.mode === 'paint') { if (m.img) m.painter.down2d(this.px(e), e); return; }
    const [u, v] = this.at(e), f = this.active();
    if (f && !this.isBox() && !m.readOnly && !m.geoRead) { const [x, y] = this.corner(f.r); if (Math.hypot(x - u, y - v) * this.zoom < 9) { this.drag = { kind: 'size', from: [u, v] }; } }
    if (!this.drag) {
      const hit = this.rects().filter(({ r }) => u >= Math.min(r[0], r[2]) && u <= Math.max(r[0], r[2]) && v >= Math.min(r[1], r[3]) && v <= Math.max(r[1], r[3]));
      const x = hit.find((q) => q.face === this.face && q.index === m.main?.index) ?? hit[0];
      if (!x) return;
      this.face = x.face;
      if (m.main.index == null) { m.select({ bone: x.bone, index: x.index }); return; }
      this.drag = { kind: 'move', from: [u, v] };
      m.panels(true);
    }
    if (m.readOnly || m.geoRead) { this.drag = null; return; }
    m.dragging = true; m.moved = false; m.base = structuredClone(m.g);
  }
  move(e) {
    const m = this.m;
    if (this.pan) { this.off = [e.clientX - this.pan[0], e.clientY - this.pan[1]]; this.draw(); return; }
    if (m.mode === 'paint') { if (m.img) { this.over = this.px(e); m.painter.move2d(e.getCoalescedEvents?.().map((x) => this.px(x)) ?? [this.over]); this.draw(); } return; }
    if (!this.drag) return;
    const [u, v] = this.at(e), k = this.snap, d = [Math.round((u - this.drag.from[0]) / k) * k, Math.round((v - this.drag.from[1]) / k) * k], ops = [];
    for (const s of m.sel.filter((x) => x.index != null)) {
      const c = G.cubesOf(G.boneOf(m.base, s.bone))[s.index];
      if (!c.uv || Array.isArray(c.uv)) { const q = c.uv ?? [0, 0]; if (this.drag.kind === 'move') ops.push({ op: 'set_uv', bone: s.bone, index: s.index, uv: [q[0] + d[0], q[1] + d[1]] }); continue; }
      const q = c.uv[this.face];
      if (!q) continue;
      const size = q.uv_size ?? G.faceDims(G.vec(c.size), this.face);
      if (this.drag.kind === 'move') ops.push({ op: 'set_uv', bone: s.bone, index: s.index, face: this.face, uv: [q.uv[0] + d[0], q.uv[1] + d[1]] });
      else { const o = [...q.uv], z = [...size]; for (const i of [0, 1]) { const n = Math.max(k, Math.abs(size[i]) + d[i]); if (size[i] < 0) { o[i] = q.uv[i] + (n - Math.abs(size[i])); z[i] = -n; } else z[i] = n; } ops.push({ op: 'set_uv', bone: s.bone, index: s.index, face: this.face, uv: o, uv_size: z }); }
    }
    m.live(ops); this.draw();
  }
  up() { this.pan = null; if (this.m.mode === 'paint') { this.m.painter.up(); return; } if (this.drag) { this.drag = null; this.m.dragEnd(); } }
  panel() {
    const m = this.m, c = m.mainCube, off = m.readOnly || m.geoRead, kids = [this.canvas];
    if (c && m.mode === 'edit') {
      const box = this.isBox(), one = (o) => m.edit(m.sel.filter((s) => s.index != null).map((s) => ({ op: 'set_uv', bone: s.bone, index: s.index, ...o })));
      kids.push(h('div.row', {}, h('select', { disabled: off, 'aria-label': 'Tipo de UV', onchange: (e) => { if (e.target.value === 'face') m.edit([{ op: 'face_uv', bones: [m.main.bone] }]); else if (c.uv.north ?? Object.values(c.uv)[0]) { const q = Object.values(c.uv).map((x) => x.uv); one({ uv: [Math.floor(Math.min(...q.map((x) => x[0]))), Math.floor(Math.min(...q.map((x) => x[1])))] }); } } }, h('option', { value: 'box', selected: box }, 'UV de caja'), h('option', { value: 'face', selected: !box }, 'UV por cara')),
        box ? h('label.check', {}, h('input', { type: 'checkbox', disabled: off, checked: !!(c.mirror ?? m.mainBone.mirror), onchange: (e) => { const mirror = e.target.checked; m.edit([{ op: 'set_cube', bone: m.main.bone, index: m.main.index, mirror }]); } }), h('span', {}, 'Reflejado')) : h('select', { 'aria-label': 'Cara', onchange: (e) => { this.face = G.FACES[e.target.selectedIndex]; m.panels(true); this.draw(); } }, G.FACES.map((f) => h('option', { selected: f === this.face }, FACE[f] + (c.uv[f] ? '' : ' (sin cara)'))))));
      if (!box) {
        const q = c.uv[this.face], size = q && (q.uv_size ?? G.faceDims(G.vec(c.size), this.face)), nums = (label, v, set) => { const l = [0, 1].map((i) => h('input', { type: 'number', step: this.snap, value: v[i], disabled: off, 'aria-label': `${label} ${'XY'[i]}`, onchange: () => set(l.map((x) => +x.value || 0)) })); return h('div.field.inline', {}, h('span', {}, label), h('div.vec', {}, l)); };
        if (q) kids.push(nums('Posición', q.uv, (uv) => one({ face: this.face, uv })), nums('Tamaño', size, (uv_size) => one({ face: this.face, uv_size })), h('div.row', {}, button('', () => one({ face: this.face, uv: [q.uv[0] + size[0], q.uv[1]], uv_size: [-size[0], size[1]] }), { ic: 'mirror', cls: 'small', title: 'Reflejar en horizontal', disabled: off }), button('', () => one({ face: this.face, uv: [q.uv[0], q.uv[1] + size[1]], uv_size: [size[0], -size[1]] }), { ic: 'swap', cls: 'small', title: 'Reflejar en vertical', disabled: off }), button('90°', () => one({ face: this.face, rotation: ((q.uv_rotation ?? 0) + 90) % 360 }), { cls: 'small', title: 'Girar la textura de esta cara', disabled: off }), button('Quitar cara', () => one({ face: this.face, uv: null }), { cls: 'small', disabled: off })), h('label.field.inline', {}, h('span', { title: 'Nombre del material de esta cara en minecraft:material_instances' }, 'Material'), h('input', { value: q.material_instance ?? '', disabled: off, spellcheck: false, placeholder: '*', onchange: (e) => one({ face: this.face, material: e.target.value.trim() }) })));
        else kids.push(button('Añadir cara', () => one({ face: this.face, uv: [0, 0] }), { cls: 'small', disabled: off }));
      }
    }
    if (m.mode === 'edit' && !off) kids.push(h('div.row', {}, button('Repartir la textura', () => m.autoUv(), { cls: 'small' }), button('Encajar', () => this.fit(), { cls: 'small' })));
    requestAnimationFrame(() => this.draw());
    return h('div.uvbox', {}, kids);
  }
  dispose() { this.dead = true; this.ro.disconnect(); }
}

// ---------- Pintura ----------
const TOOLS = [['brush', 'brush', 'Pincel', 'Pincel (B)', 'b'], ['eraser', 'eraser', 'Borrador', 'Borrador (E)', 'e'], ['fill', 'bucket', 'Rellenar', 'Rellenar (G)', 'g'], ['pick', 'pick', 'Cuentagotas', 'Tomar color (I)', 'i'], ['gradient', 'shade', 'Degradado', 'Degradado: arrastra sobre una cara (D)', 'd'], ['rect', 'rect', 'Rectángulo', 'Rectángulo (R)', 'r'], ['light', 'sun', 'Aclarar', 'Aclarar; con Alt oscurece (L)', 'l'], ['noise', 'spark', 'Ruido', 'Ruido: varía el tono (N)', 'n']];
const memory = { tool: 'brush', color: [122, 160, 236, 255], second: [40, 48, 66, 255], size: 1, opacity: 1, soft: 0, round: false, mirror: false, lock: false, fill: 'zone', material: 'fur' };

export class Painter {
  constructor(m) {
    this.m = m;
    this.keys = Object.fromEntries([...TOOLS.map((t) => [t[4], () => this.set(t[0])]), ['x', () => { [memory.color, memory.second] = [memory.second, memory.color]; this.m.panels(); }], ['[', () => this.resize(-1)], [']', () => this.resize(1)]]);
  }
  get size() { return ['brush', 'eraser', 'light', 'noise'].includes(memory.tool) ? memory.size : 1; }
  set(t) { memory.tool = t; this.m.panels(); }
  resize(d) { memory.size = Math.min(64, Math.max(1, memory.size + d)); this.m.panels(); }
  get busy() { return !!this.job; }
  tools() {
    return [...TOOLS.map(([id, ic, label, title]) => h('button.tool', { title, 'aria-label': label, 'aria-pressed': String(id === memory.tool), onclick: () => this.set(id) }, icon(ic, 17))),
      h('button.tool', { title: 'Pintar a la vez en los dos lados', 'aria-label': 'Pintura simétrica', 'aria-pressed': String(memory.mirror), onclick: () => { memory.mirror = !memory.mirror; this.m.toolbar(); } }, icon('mirror', 17)), h('button.tool', { title: 'No pintar en lo transparente', 'aria-label': 'Bloquear transparencia', 'aria-pressed': String(memory.lock), onclick: () => { memory.lock = !memory.lock; this.m.toolbar(); } }, icon('lock', 17))];
  }
  panel(side) {
    const m = this.m, hex = (c) => Paint.hexOf(c).slice(0, 7), ed = m.tex?.ed;
    if (!ed || ed.dead) { add(side, m.textureRow(), h('p.hint', {}, 'Elige la textura de este modelo o crea una nueva para empezar a pintar.'), !m.readOnly && !m.geoRead && button('Nueva textura', () => m.newTexture(), { ic: 'plus', cls: 'primary' })); return; }
    const setColor = (c) => { memory.color = c; m.panels(); };
    const swatch = h('input', { type: 'color', value: hex(memory.color), 'aria-label': 'Color', oninput: (e) => { memory.color = Paint.parseColor(e.target.value); }, onchange: () => m.panels() });
    const range = (label, k, min, max, step, show = (x) => x) => { const o = h('output', {}, show(memory[k])); return h('label.field.slim', {}, h('span', {}, label, ' ', o), h('input', { type: 'range', min, max, step, value: memory[k], oninput: (e) => { memory[k] = +e.target.value; o.textContent = show(memory[k]); } })); };
    const pct = (x) => Math.round(x * 100) + ' %', code = h('input', { value: Paint.hexOf(memory.color), spellcheck: false, 'aria-label': 'Color en hexadecimal', onchange: (e) => { try { setColor(Paint.parseColor(e.target.value)); } catch { m.panels(); } } });
    add(side, section('uv', 'Textura y UV', [m.textureRow(), m.uv.panel()]), section('color', 'Color', [
      colorPlane(memory.color, (c) => { memory.color = c; swatch.value = hex(c); code.value = Paint.hexOf(c); }, () => m.panels()), h('div.row', {}, swatch, button('', () => { [memory.color, memory.second] = [memory.second, memory.color]; m.panels(); }, { ic: 'swap', cls: 'ghost small', title: 'Cambiar por el segundo color (X)' }), h('input', { type: 'color', value: hex(memory.second), 'aria-label': 'Segundo color', oninput: (e) => { memory.second = Paint.parseColor(e.target.value); } }), code),
      h('div.swatches', {}, Paint.ramp(memory.color, 8).map((c) => h('button', { title: Paint.hexOf(c), 'aria-label': 'Usar ' + Paint.hexOf(c), style: { background: hex(c) }, onclick: () => setColor(c) })), this.palette().map((c) => h('button', { title: c, 'aria-label': 'Usar ' + c, style: { background: c }, onclick: () => setColor(Paint.parseColor(c)) })))]),
      section('brush', 'Pincel', [
      ['brush', 'eraser', 'light', 'noise'].includes(memory.tool) && range('Tamaño', 'size', 1, 32, 1), range('Opacidad', 'opacity', 0.05, 1, 0.05, pct), ['brush', 'eraser'].includes(memory.tool) && range('Suavidad', 'soft', 0, 1, 0.05, pct),
      ['brush', 'eraser'].includes(memory.tool) && h('label.check', {}, h('input', { type: 'checkbox', checked: memory.round, onchange: (e) => { memory.round = e.target.checked; } }), h('span', {}, 'Pincel redondo')),
      memory.tool === 'fill' && h('label.field', {}, 'Qué rellenar', h('select', { onchange: (e) => { memory.fill = e.target.value; } }, [['zone', 'Zona del mismo color'], ['face', 'La cara entera'], ['cube', 'El cubo entero'], ['bone', 'El hueso entero'], ['color', 'Todo lo que tenga ese color']].map(([v, l]) => h('option', { value: v, selected: v === memory.fill }, l))))].filter(Boolean)),
      h('details.fold', {}, h('summary', {}, 'Materiales y sombreado'), h('div.foldbody', {}, h('label.field', {}, 'Material', h('select', { onchange: (e) => { memory.material = e.target.value; } }, Object.keys(Paint.MATERIALS).map((k) => h('option', { value: k, selected: k === memory.material }, MATERIAL[k] ?? k)))), h('p.hint', {}, 'Se aplica a las piezas seleccionadas en la lista, o a todo el modelo si no hay ninguna.'), h('div.row.wrap', {}, button('Aplicar material', () => this.apply([{ op: 'fill', material: memory.material, color: Paint.hexOf(memory.color), edges: 0.7, seed: (Math.random() * 1e6) | 0 }]), { cls: 'small' }), button('Sombra de altura', () => this.apply([{ op: 'shade' }]), { cls: 'small' }), button('Marcar bordes', () => this.apply([{ op: 'edges' }]), { cls: 'small' }), button('Añadir ruido', () => this.apply([{ op: 'noise', seed: (Math.random() * 1e6) | 0 }]), { cls: 'small' })))),
      h('p.hint', {}, 'Shift + clic une con una línea. Alt + clic toma el color. Con el botón derecho se mueve la vista y arrastrando fuera del modelo se gira.'));
  }
  palette() { const i = this.m.img; if (!i) return []; return Paint.palette(i, 16).map((x) => x.color); }
  /** Operaciones sobre la selección (o todo), como un solo paso. */
  async apply(ops) {
    const m = this.m;
    if (!(await this.ready())) return;
    const l = m.sel.length ? [...Map.groupBy(m.sel, (s) => s.bone)].map(([bone, x]) => (x.some((s) => s.index == null) ? { bones: [bone, ...G.descendants(m.g, bone).map((b) => b.name)] } : { bone, cubes: x.map((s) => s.index) })) : [{}];
    const img = { width: m.img.width, height: m.img.height, data: m.img.data.slice() };
    try { Paint.paintOps(img, m.g, l.flatMap((z) => ops.map((o) => ({ ...o, ...z })))); } catch (e) { toast(e.message, 'error'); return; }
    m.tex.ed.replace(img); m.step([m.tex.tab]); m.panels();
  }
  async ready() {
    const m = this.m;
    if (!(await m.texReady())) { toast('Elige o crea primero una textura', 'error'); return false; }
    if (m.tex.ed.readOnly) { toast('Esta textura es de solo lectura. Crea una nueva o elige una de tu addon.', 'error'); return false; }
    return true;
  }
  okNow() { const m = this.m, e = m.tex?.ed; if (!e || e.dead || e.readOnly || m.tex.tab.obj !== e) { this.ready(); return false; } return true; }
  /** Zona de la textura de una cara; se pinta sin salirse de ella. */
  zone(x) { return Paint.regions(this.m.g, this.m.img, { bone: x.bone, index: x.index, faces: x.face })[0] ?? null; }
  pixel(hit) { const i = this.m.img; return [Math.min(i.width - 1, Math.floor(hit.uv.x * i.width)), Math.min(i.height - 1, Math.floor(hit.uv.y * i.height))]; }
  /** Punto opuesto del modelo, para pintar en los dos lados a la vez. */
  opposite(hit) {
    const m = this.m, p = hit.point.clone(), n = hit.normal, d = n ? n.clone().transformDirection(hit.object.matrixWorld) : m.view.camera.position.clone().sub(p).normalize();
    if (d.dot(m.view.camera.position.clone().sub(p)) < 0) d.negate();
    p.x *= -1; d.x *= -1;
    m.ray.set(p.clone().addScaledVector(d, 0.02), d.clone().negate());
    for (const x of m.ray.intersectObjects(m.meshes.filter((o) => o.visible), false)) { if (x.distance > 0.05) break; const q = x.object.userData.quads?.[Math.floor(x.faceIndex / 2)]; if (q?.cube !== undefined) return { ...x, bone: x.object.userData.bone, index: q.cube, face: q.face }; }
    return null;
  }
  find(e) { const x = this.m.hit(e); return x && Object.assign(x, { normal: new THREE.Triangle(...['a', 'b', 'c'].map((k) => { const i = x.object.geometry.index.getX(x.faceIndex * 3 + 'abc'.indexOf(k)); return new THREE.Vector3().fromBufferAttribute(x.object.geometry.attributes.position, i); })).getNormal(new THREE.Vector3()) }); }

  down3d(e) {
    const m = this.m, x = m.img && this.find(e);
    if (!x?.uv) return false;
    if (memory.tool === 'pick' || e.altKey && memory.tool !== 'light') { this.take(this.pixel(x)); return true; }
    if (!this.okNow()) return true;
    this.start(e);
    this.stamp3d(x, e.shiftKey);
    return true;
  }
  take(p) { const c = Paint.getPx(this.m.img, ...p); if (c?.[3]) { memory.color = c; this.m.panels(); } }
  start(e) { const ed = this.m.tex.ed; ed.begin(); this.job = { ed, mask: new Map(), last: [null, null], dark: e.altKey, moved: false }; }
  stamp3d(x, line) {
    const both = [x, memory.mirror ? this.opposite(x) : null];
    both.forEach((q, i) => {
      if (!q?.uv) { this.job.last[i] = null; return; }
      const key = q.bone + '|' + q.index + '|' + q.face, last = this.job.last[i], prev = last?.key === key ? last.p : line && this.lastEnd?.[i]?.key === key ? this.lastEnd[i].p : null, p = this.pixel(q), z = last?.key === key ? last.z : this.zone(q);
      if (z) this.draw(p, prev, z, { ...q, first: last?.key === key ? last.first : p });
      this.job.last[i] = { key, p, z, first: last?.key === key ? last.first : p };
    });
    this.flush();
  }
  move3d(e) {
    const m = this.m;
    if (this.job) { const x = this.find(e); if (x?.uv) this.stamp3d(x); return; }
    if (e.buttons || !m.img) return;
    const x = m.hit(e);
    m.uv.over = x?.uv ? this.pixel(x) : null; m.uv.draw();
    m.view.canvas.style.cursor = x ? 'crosshair' : '';
  }
  leave() { this.m.uv.over = null; this.m.uv.draw(); this.m.view.canvas.style.cursor = ''; }
  down2d(p, e) {
    if (memory.tool === 'pick' || e.altKey && memory.tool !== 'light') { this.take(p); return; }
    if (!this.okNow()) return;
    this.start(e);
    const z = Paint.regions(this.m.g, this.m.img).find((r) => p[0] >= r.X && p[1] >= r.Y && p[0] < r.X + (this.turned(r) ? r.h : r.w) && p[1] < r.Y + (this.turned(r) ? r.w : r.h));
    this.job.flat = z ?? { X: 0, Y: 0, w: this.m.img.width, h: this.m.img.height };
    this.draw(p, e.shiftKey ? this.lastEnd?.[0]?.p : null, this.job.flat, { bone: z?.bone.name, index: z?.index, face: z?.face, first: p });
    this.job.last[0] = { p, first: p, key: '2d' }; this.flush();
  }
  move2d(list) { if (!this.job?.flat) return; for (const p of list) { const l = this.job.last[0], z = this.job.flat; this.draw(p, l.p, z, { bone: z.bone?.name, index: z.index, face: z.face, first: l.first }); l.p = p; } this.flush(); }
  turned(z) { const c = z.cube?.uv?.[z.face]; return c && ((c.uv_rotation ?? 0) / 90) & 1; }
  flush() { const ed = this.job.ed; ed.flush(); this.m.syncTexture(); }
  up() {
    if (!this.job) return;
    const { ed, last } = this.job, top = ed.undoStack.at(-1);
    this.lastEnd = last; this.job = null;
    ed.flush(); ed.commit();
    if (ed.undoStack.at(-1) !== top) this.m.step([this.m.tex.tab]);
    this.m.syncTexture();
  }
  /** Escribe un píxel mezclando con el color que había al empezar el trazo. */
  px(x, y, z, k, make) {
    const { ed, mask } = this.job, W = this.turned(z) ? z.h : z.w, H = this.turned(z) ? z.w : z.h;
    if (x < z.X || y < z.Y || x >= z.X + W || y >= z.Y + H || x < 0 || y < 0 || x >= ed.img.width || y >= ed.img.height) return;
    const id = y * ed.img.width + x, was = mask.get(id) ?? 0;
    if (k <= was) return;
    mask.set(id, k);
    const old = [...ed.before.subarray(id * 4, id * 4 + 4)];
    if (memory.lock && !old[3]) return;
    const c = make(old, x, y), one = { width: 1, height: 1, data: new Uint8ClampedArray(old) };
    if (memory.lock) c[3] = 255;
    if (c[3] === 255 && k >= 1) one.data.set(c); else if (memory.tool === 'light' || memory.tool === 'noise') for (let i = 0; i < 3; i++) one.data[i] = old[i] + (c[i] - old[i]) * k; else Paint.blendPx(one, 0, 0, c, k);
    if (memory.lock) one.data[3] = old[3];
    ed.put(x, y, [...one.data]);
  }
  draw(p, prev, z, info) {
    const { ed } = this.job, t = memory.tool, op = memory.opacity;
    if (t === 'fill') { if (!this.job.done) { this.fill(p, z, info); if (!memory.mirror || this.job.half) this.job.done = true; this.job.half = true; } return; }
    if (t === 'rect' || t === 'gradient') {
      const a = info.first, x0 = Math.min(a[0], p[0]), x1 = Math.max(a[0], p[0]), y0 = Math.min(a[1], p[1]), y1 = Math.max(a[1], p[1]), old = ed.box;
      if (this.job.last[1] === null || !memory.mirror) { ed.img.data.set(ed.before); this.job.mask.clear(); ed.box = [...old]; }
      if (t === 'rect') { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.px(x, y, z, op, () => [...memory.color]); return; }
      const dx = p[0] - a[0], dy = p[1] - a[1], n = dx * dx + dy * dy || 1, W = this.turned(z) ? z.h : z.w, H = this.turned(z) ? z.w : z.h;
      for (let y = z.Y; y < z.Y + H; y++) for (let x = z.X; x < z.X + W; x++) { const k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / n)); this.px(x, y, z, op, () => memory.color.map((v, i) => Math.round(v + (memory.second[i] - v) * k))); }
      return;
    }
    const s = memory.size, r = s / 2, o = Math.floor((s - 1) / 2), [ax, ay] = prev ?? p, n = Math.max(1, Math.abs(p[0] - ax), Math.abs(p[1] - ay));
    const make = t === 'eraser' ? () => [0, 0, 0, 0] : t === 'light' ? (c) => { const d = this.job.dark ? -1 : 1; return c.map((v, i) => (i < 3 ? (d > 0 ? v + (255 - v) * 0.16 : v * 0.84) : v)); } : t === 'noise' ? (c) => { const d = (Math.random() - 0.5) * 34; return c.map((v, i) => (i < 3 ? Math.max(0, Math.min(255, v + d)) : v)); } : () => [...memory.color];
    for (let i = prev ? 1 : 0; i <= (prev ? n : 0); i++) {
      const cx = Math.round(ax + ((p[0] - ax) * i) / n), cy = Math.round(ay + ((p[1] - ay) * i) / n);
      for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
        const d = memory.round || memory.soft ? Math.hypot(x + 0.5 - r, y + 0.5 - r) / r : 0;
        if (d > 1 && s > 1) continue;
        const k = op * (memory.soft && s > 1 ? Math.min(1, (1 - d) / memory.soft) : 1);
        if (k > 0.01) this.px(cx - o + x, cy - o + y, z, k, make);
      }
    }
  }
  fill(p, z, { bone, index }) {
    const m = this.m, img = this.job.ed.img, c = () => [...memory.color], k = memory.opacity, all = (l) => { for (const q of l) for (let y = 0; y < q.h; y++) for (let x = 0; x < q.w; x++) this.px(...q.at(x, y), q, k, c); };
    if (memory.fill === 'face' && z.at) return all([z]);
    if (memory.fill === 'cube' && bone) return all(Paint.regions(m.g, img, { bone, index }));
    if (memory.fill === 'bone' && bone) return all(Paint.regions(m.g, img, { bone }));
    const from = Paint.getPx(img, ...p)?.join(), same = (x, y) => Paint.getPx({ ...img, data: this.job.ed.before }, x, y)?.join() === from;
    if (memory.fill === 'color') { const full = { X: 0, Y: 0, w: img.width, h: img.height }; for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (same(x, y)) this.px(x, y, full, k, c); return undefined; }
    const W = this.turned(z) ? z.h : z.w, H = this.turned(z) ? z.w : z.h, st = [p], seen = new Set();
    while (st.length) { const [x, y] = st.pop(), id = y * img.width + x; if (seen.has(id) || x < z.X || y < z.Y || x >= z.X + W || y >= z.Y + H || !same(x, y)) continue; seen.add(id); this.px(x, y, z, k, c); st.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]); }
    return undefined;
  }
}
