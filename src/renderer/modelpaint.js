/** Taller 3D: vista UV y pintura directa sobre el modelo. La imagen es la misma que abre el editor de texturas. */
import { h, button, icon, toast, add, state, fail } from './core.js';
import { THREE } from './scene.js';
import * as G from '../shared/geo.js';
import * as U from '../shared/uvmove.js';
import { keyOf } from '../shared/visible.js';
import { refreshUv } from './model.js';
import * as Paint from '../shared/paint.js';
import { MATERIAL, memory as shop } from './modeler.js';
import { layersBox, modeSelect } from './layers.js';
import { mixColor } from '../shared/layers.js';
import { SEL_TOOLS } from './pixsel.js';
import { colorTools } from './texadjust.js';
import { paletteBox } from './palette.js';
import { boxMask } from '../shared/texedit.js';
import { section, colorPlane, scrubbing, toHsv, fromHsv } from './studio.js';

const FACE = { north: 'Frente', south: 'Atrás', east: 'Este', west: 'Oeste', up: 'Arriba', down: 'Abajo' };
const COLOR = { north: '#ff8f8f', south: '#ffd27f', east: '#8fe3a0', west: '#c9a2ff', up: '#7fd1ff', down: '#5f93d6' };

const CORNERS = [[0, 1], [2, 1], [0, 3], [2, 3]];
const SCOPE = { faces: ['Caras', 'Ver solo las caras seleccionadas'], pieces: ['Piezas', 'Ver las piezas seleccionadas'], all: ['Todas', 'Ver las UV de todas las piezas. Lo no seleccionado queda atenuado'] };
const lastScope = () => { try { const v = localStorage.getItem('uvscope'); return Object.hasOwn(SCOPE, v) ? v : 'pieces'; } catch { return 'pieces'; } };

// ---------- Vista UV ----------
export class UvView {
  constructor(m) {
    shop.uvscope ??= lastScope(); this.m = m; this.zoom = 4; this.off = [0, 0]; this.face = 'north'; this.picked = new Set();
    this.canvas = h('canvas.uvview', { tabindex: 0, 'aria-label': 'Textura y UV. Rueda para acercar, botón derecho para mover.' }); this.canvas.modeler = m;
    const c = this.canvas;
    this.top = h('div.uvtop'); this.scopes = h('div.uvscope'); this.status = h('div.uvstatus'); this.tools = h('div.uvtools');
    this.grip = h('div.uvgrip', { title: 'Arrastra para cambiar el ancho', onpointerdown: (e) => { const x = e.clientX, w = this.el.offsetWidth, g = e.currentTarget; g.setPointerCapture(e.pointerId); g.onpointermove = (q) => { shop.uvw = Math.min(720, Math.max(200, w + q.clientX - x)); this.el.style.width = shop.uvw + 'px'; }; g.onpointerup = g.onpointercancel = () => { g.onpointermove = null; this.fit(); }; } });
    this.el = h('aside.uvcol', { 'aria-label': 'Textura y UV', style: { width: shop.uvw + 'px' } }, this.top, this.scopes, h('div.uvwrapper', {}, c), this.status, this.tools, this.grip);
    scrubbing(this.el);
    c.addEventListener('pointerdown', (e) => this.down(e));
    c.addEventListener('pointermove', (e) => this.move(e));
    c.addEventListener('pointerup', (e) => this.up(e));
    c.addEventListener('pointercancel', (e) => this.up(e));
    c.addEventListener('pointerleave', () => { this.over = null; this.m.painter.cursor(null); this.say(); this.draw(); });
    c.addEventListener('dblclick', (e) => { if (e.button === 0 && this.m.mode === 'edit' && !this.hits(...this.at(e)).length) this.fit(); });
    c.addEventListener('keydown', (e) => this.arrow(e));
    c.addEventListener('keyup', (e) => { if (e.key.startsWith('Arrow') && this.drag?.keys) this.finish(); });
    c.addEventListener('blur', () => { if (this.drag?.keys) this.finish(); });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => { e.preventDefault(); const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, z = Math.min(64, Math.max(0.2, this.zoom * (e.deltaY < 0 ? 1.25 : 0.8))), k = z / this.zoom; this.off = [x - (x - this.off[0]) * k, y - (y - this.off[1]) * k]; this.zoom = z; this.draw(); }, { passive: false });
    this.ro = new ResizeObserver(() => { const r = c.getBoundingClientRect(); if (!r.width) return; const w = Math.round(r.width * devicePixelRatio), hh = Math.round(r.height * devicePixelRatio); if (c.width === w && c.height === hh) return; c.width = w; c.height = hh; if (!this.fitted) this.fit(); this.draw(); });
    this.ro.observe(c);
  }
  get size() { const d = this.m.g.description; return [+d.texture_width || 64, +d.texture_height || 64]; }
  fit() { const r = this.canvas.getBoundingClientRect(); this.fitted = r.width > 0; if (!this.fitted || !this.m.g) return; const [w, hh] = this.size; this.zoom = Math.max(0.2, Math.min((r.width - 12) / w, (r.height - 12) / hh)); this.off = [(r.width - w * this.zoom) / 2, Math.min(8, (r.height - hh * this.zoom) / 2)]; this.draw(); }
  get shown() { return ['edit', 'paint'].includes(this.m.mode) && (shop.uv ?? this.m.host.offsetWidth > 860); }
  /** El modelo cambió: hay que volver a calcular qué píxeles usa. */
  stale() { this.used = this.bad = null; }
  /** Oscurece lo que ninguna pieza usa, para ver de un vistazo dónde se puede pintar. */
  shadow() {
    const { img, g } = this.m;
    if (this.used?.w !== img.width || this.used?.h !== img.height) {
      const c = h('canvas', { width: img.width, height: img.height }), mask = Paint.usedMask(g, img.width, img.height), d = new ImageData(img.width, img.height);
      for (let i = 0; i < mask.length; i++) if (!mask[i]) { d.data[i * 4] = 12; d.data[i * 4 + 1] = 14; d.data[i * 4 + 2] = 18; d.data[i * 4 + 3] = 176; }
      c.getContext('2d').putImageData(d, 0, 0); this.used = { c, w: img.width, h: img.height };
    }
    return this.used.c;
  }
  say(text = '') { this.status.textContent = text || (this.m.img ? `${this.m.img.width} × ${this.m.img.height} px · ${Math.round(this.zoom * 100)} %` : ''); }
  /** Qué caras se enseñan: faces, pieces o all. Se recuerda al cerrar el programa. */
  get scope() { return this.m.mode === 'paint' && shop.uvscope === 'faces' ? 'pieces' : shop.uvscope; }
  setScope(v) { shop.uvscope = v; try { localStorage.setItem('uvscope', v); } catch { /* solo esta sesión */ } this.fill(); }
  /** Piezas elegidas, una a una. Un hueso vale por todo lo que lleva dentro. */
  pieces() {
    const g = this.m.g, by = new Map(g.bones.map((b) => [b.name, b])), out = new Map();
    const add = (b, i, whole) => { const c = b && G.cubesOf(b)[i], k = b && U.pieceKey(b.name, i); if (c && !out.has(k)) out.set(k, { bone: b.name, index: i, b, c, whole }); };
    for (const s of this.m.sel) if (s.index != null) add(by.get(s.bone), s.index, false); else for (const b of by.get(s.bone) ? [by.get(s.bone), ...G.descendants(g, s.bone)] : []) G.cubesOf(b).forEach((_, i) => add(b, i, true));
    return out;
  }
  /** Caras que se enseñan. on: es de una pieza elegida; me: se moverá con el ratón. Lo elegido va al final, encima. */
  rects() {
    const m = this.m, sel = this.pieces(), mine = new Set(this.chosen(sel).map(U.faceKey)), out = [], top = [], scope = sel.size ? this.scope : 'all';
    for (const b of m.g.bones) G.cubesOf(b).forEach((c, index) => {
      const on = sel.has(U.pieceKey(b.name, index)); if (!on && (scope !== 'all' || m.hidden.has(keyOf(b.name, index)))) return;
      const whole = U.boxUv(c);
      for (const [face, q] of Object.entries(G.faceUv(c, G.vec(c.size), c.mirror ?? b.mirror ?? false))) { const me = mine.has(U.faceKey({ bone: b.name, index, face: whole ? null : face })); if (scope !== 'faces' || me) (on ? top : out).push({ bone: b.name, index, face, whole, on, me, r: [Math.min(q.r[0], q.r[2]), Math.min(q.r[1], q.r[3]), Math.max(q.r[0], q.r[2]), Math.max(q.r[1], q.r[3])] }); }
    });
    return [...out, ...top];
  }
  /** Caras fuera de la textura y caras que pisan otra pieza. */
  get issues() { return this.bad ??= U.uvIssues(this.m.g, ...this.size, this.m.img ? Math.max(1, this.m.img.width / this.size[0]) : 1); }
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
      if (m.img) {
        g.drawImage(m.tex.ed.buffer, ox, oy, w * z, hh * z);
        if (m.mode === 'paint' && shop.used) g.drawImage(this.shadow(), ox, oy, w * z, hh * z);
        // Rejilla: una línea por píxel de la imagen y otra más clara cada 16
        const kx = (w * z) / m.img.width, ky = (hh * z) / m.img.height, W = c.width / d, H = c.height / d;
        if (shop.pixels && Math.min(kx, ky) >= 3.5) for (const strong of [false, true]) {
          const step = strong ? 16 : 1;
          g.beginPath();
          for (let x = Math.max(0, Math.ceil(-ox / kx / step) * step); x <= m.img.width && ox + x * kx <= W; x += step) { const X = Math.round(ox + x * kx) + 0.5; g.moveTo(X, Math.max(0, oy)); g.lineTo(X, Math.min(H, oy + hh * z)); }
          for (let y = Math.max(0, Math.ceil(-oy / ky / step) * step); y <= m.img.height && oy + y * ky <= H; y += step) { const Y = Math.round(oy + y * ky) + 0.5; g.moveTo(Math.max(0, ox), Y); g.lineTo(Math.min(W, ox + w * z), Y); }
          g.lineWidth = 1; g.strokeStyle = strong ? 'rgba(255,255,255,.3)' : `rgba(255,255,255,${Math.min(0.2, Math.min(kx, ky) * 0.02)})`; g.stroke();
        }
      }
      g.lineWidth = 1; g.strokeStyle = '#5b6575'; g.strokeRect(ox - 0.5, oy - 0.5, w * z + 1, hh * z + 1);
      // Todo en este lienzo y por grupos del mismo color: con miles de caras hacen falta muy pocos trazos
      const cur = m.main, edit = m.mode === 'edit', free = !m.sel.length, lines = new Map(), fills = new Map(), warn = { red: new Path2D(), yellow: new Path2D() }, { outside, over } = this.issues, quiet = m.work.quiet;
      const put = (map, k, x, y, W, H) => { let p = map.get(k); if (!p) map.set(k, p = new Path2D()); p.rect(x, y, W, H); };
      for (const q of this.rects()) {
        const { r, face, bone, index, on, me } = q, x = ox + r[0] * z, y = oy + r[1] * z, W = (r[2] - r[0]) * z, H = (r[3] - r[1]) * z, main = edit && cur?.index === index && cur.bone === bone, bold = edit && (q.whole ? main && face === this.face : me);
        if (x > c.width / d || y > c.height / d || x + W < 0 || y + H < 0) continue;
        put(lines, `${bold ? 3 : on ? 2 : free || !edit ? 1 : 0}${face}`, x, y, W, H);
        if (edit && (main || me)) put(fills, (bold ? 3 : 1) + face, x, y, W, H);
        const k = U.faceKey(q), red = outside.has(k); if (edit && (red || (!quiet && over.has(k)))) warn[red ? 'red' : 'yellow'].rect(x + 1.5, y + 1.5, Math.max(1, W - 3), Math.max(1, H - 3));
      }
      for (const [k, p] of fills) { g.globalAlpha = k[0] === '3' ? 0.3 : 0.12; g.fillStyle = COLOR[k.slice(1)]; g.fill(p); }
      for (const [k, p] of [...lines].sort((a, b) => a[0][0] - b[0][0])) { g.globalAlpha = [0.28, 0.5, edit ? 0.9 : 0.5, 0.95][k[0]]; g.strokeStyle = COLOR[k.slice(1)]; g.lineWidth = k[0] === '3' ? 2.5 : 1; g.stroke(p); }
      g.globalAlpha = 1; g.lineWidth = 2; g.strokeStyle = '#ffd23f'; g.stroke(warn.yellow); g.strokeStyle = '#ff4646'; g.stroke(warn.red);
      const f = this.frame();
      if (f) {
        g.fillStyle = '#ffd400'; if (this.chosen().some((s) => s.face)) for (const [i, j] of CORNERS) g.fillRect(ox + f[i] * z - 4, oy + f[j] * z - 4, 8, 8);
        if (this.chosen().length > 1) { g.strokeStyle = '#ffd400'; g.setLineDash([4, 3]); g.lineWidth = 1; g.strokeRect(ox + f[0] * z, oy + f[1] * z, (f[2] - f[0]) * z, (f[3] - f[1]) * z); g.setLineDash([]); }
      }
      if (this.lasso) { const [a, b, c2, e] = this.lasso; g.strokeStyle = '#fff'; g.setLineDash([4, 4]); g.lineWidth = 1; g.strokeRect(ox + Math.min(a, c2) * z, oy + Math.min(b, e) * z, Math.abs(c2 - a) * z, Math.abs(e - b) * z); g.setLineDash([]); }
      if (m.mode === 'paint' && m.img) {
        const kx = (w * z) / m.img.width, ky = (hh * z) / m.img.height, box = ([x0, y0, x1, y1]) => g.strokeRect(ox + x0 * kx, oy + y0 * ky, (x1 - x0) * kx, (y1 - y0) * ky);
        m.painter.sel?.draw(g, ox, oy, kx, ky); g.lineWidth = 1;
        if (this.over) { g.strokeStyle = '#000'; g.lineWidth = 3; box(m.painter.around(this.over)); g.strokeStyle = '#ffd400'; g.lineWidth = 1; box(m.painter.around(this.over)); }
      }
    });
  }
  /** Lo que se mueve: caras { bone, index, face, b, c } y piezas con UV de caja (face vacío). Sin elegir caras a mano es la cara activa de cada pieza, o todas si se eligió su hueso. */
  chosen(sel = this.pieces()) {
    if (this.m.mode !== 'edit') return [];
    const all = [], own = [];
    for (const p of sel.values()) {
      const faces = U.boxUv(p.c) ? [null] : G.FACES.filter((f) => Array.isArray(p.c.uv[f]?.uv));
      for (const face of faces) { const s = { bone: p.bone, index: p.index, face, b: p.b, c: p.c }; if (this.picked.size && this.picked.has(U.faceKey(s))) own.push(s); if (face === null || p.whole || face === this.face) all.push(s); }
    }
    return own.length ? own : all;
  }
  /** Marco de lo que se puede escalar; si solo hay UV de caja, el de esas piezas. */
  frame(l = this.chosen()) { const f = l.filter((s) => s.face); return U.frameOf(f.length ? f : l); }
  isBox() { const c = this.m.mainCube; return !c || U.boxUv(c); }
  /** Pestaña de cara: vale para todas las piezas elegidas. more la suma o la quita. */
  tab(face, more) {
    const l = [...this.pieces().values()].map((p) => ({ bone: p.bone, index: p.index, face }));
    if (!more) this.picked.clear(); else { const now = new Set(this.chosen().map(U.faceKey)), keys = l.map(U.faceKey), on = keys.every((k) => now.has(k)); if (on && now.size <= keys.length) return; for (const k of keys) if (on) now.delete(k); else now.add(k); this.picked = now; if (on) face = this.chosen()[0]?.face ?? face; }
    this.face = face;
  }
  /** Elige una cara de cualquier pieza, también en la lista y en 3D. more la suma o la quita. */
  pick(x, more = false) {
    const m = this.m, sel = this.pieces(), k = U.pieceKey(x.bone, x.index), item = { bone: x.bone, index: x.index }, key = U.faceKey({ ...item, face: x.whole ? null : x.face }), list = () => [...this.pieces().values()].map((p) => ({ bone: p.bone, index: p.index }));
    if (!more) { if (sel.has(k) && sel.size > 1) { m.sel = [...list().filter((s) => U.pieceKey(s.bone, s.index) !== k), item]; this.picked = new Set([key]); } else { m.sel = [item]; this.picked = new Set(); } this.face = x.face; } else {
      const now = new Set(this.chosen(sel).map(U.faceKey));
      if (now.has(key)) { if (now.size === 1) return; now.delete(key); if (![...now].some((q) => q.startsWith(k + '|'))) m.sel = list().filter((s) => U.pieceKey(s.bone, s.index) !== k); else m.sel = list(); } else { now.add(key); m.sel = [...list().filter((s) => U.pieceKey(s.bone, s.index) !== k), item]; this.face = x.face; }
      this.picked = now; const main = m.main; if (main && !now.has(U.faceKey({ ...main, face: this.face }))) this.face = G.FACES.find((f) => now.has(U.faceKey({ ...main, face: f }))) ?? this.face;
    }
    this.okOver = null; m.reveal(item); m.follow();
  }
  /** La selección cambió fuera de aquí. add: se conserva lo ya elegido y las piezas nuevas entran con su cara activa. */
  synced(add) {
    this.okOver = null; if (!this.picked.size) return; if (!add) { this.picked.clear(); return; }
    const sel = this.pieces(), keep = new Set(), seen = new Set(); for (const k of this.picked) { const p = k.slice(0, k.lastIndexOf('|')); if (sel.has(p)) { keep.add(k); seen.add(p); } }
    if (keep.size) for (const [k, p] of sel) if (!seen.has(k)) keep.add(k + '|' + (U.boxUv(p.c) ? null : p.c.uv[this.face] ? this.face : G.FACES.find((f) => p.c.uv[f])));
    this.picked = keep;
  }
  /** Todas las caras de todas las piezas elegidas. */
  pickAll() { this.okOver = null; this.picked = new Set([...this.pieces().values()].flatMap((p) => (U.boxUv(p.c) ? [null] : G.FACES.filter((f) => p.c.uv[f])).map((face) => U.faceKey({ ...p, face })))); }

  // ---------- Cambiar las UV ----------
  get fixed() { return this.m.readOnly || this.m.geoRead; }
  /** Prepara un cambio. Devuelve falso si no se puede y dice por qué. */
  begin(kind, extra) {
    const m = this.m, l = this.chosen(); if (!l.length || !m.can()) return false;
    const shut = l.find((s) => m.work.locked(s.bone)); if (shut) { toast(`«${shut.bone}» está bloqueado. Desbloquéalo con su candado en la lista.`, 'error'); return false; }
    m.base = structuredClone(m.g); m.dragging = true; m.moved = false;
    const pieces = new Map(); for (const s of l) { if (!pieces.has(s.bone)) pieces.set(s.bone, new Set()); pieces.get(s.bone).add(s.index); }
    this.drag = { kind, list: l, from: U.resolve(m.base, l), pieces, d: [0, 0], ...extra }; return true;
  }
  /** Aplica el cambio sin guardarlo todavía. Con el dibujo viajando, el modelo 3D no cambia y no hace falta tocarlo. */
  apply(t) { const m = this.m, q = this.drag; if (!q) return; U.change(q.list, t, q.from); m.moved = true; this.bad = null; if (!m.skins.canCarry) { const [tw, th] = this.size; refreshUv(m.meshes, { bones: m.g.bones, tw, th }, q.pieces); m.view.draw(); } this.draw(); }
  finish() { const q = this.drag; this.drag = null; if (!q) return Promise.resolve(); return this.m.uvDone().catch(fail); }
  /** Un cambio de una vez, desde un botón o un número. */
  now(t) { if (this.begin('now')) { this.apply(t); return this.finish(); } this.fill(); return null; }
  /** Flechas: mientras se mantiene pulsada es un solo paso de deshacer. */
  arrow(e) {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d || this.m.mode !== 'edit' || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); e.stopPropagation(); if (this.drag && !this.drag.keys) return; if (!this.drag && !this.begin('move', { keys: true })) return;
    const k = this.snap * (e.shiftKey ? 8 : 1), q = this.drag; q.d = [q.d[0] + d[0] * k, q.d[1] + d[1] * k]; this.apply({ by: q.d }); this.say(`Mover ${q.d.map((v) => G.round(v, 2)).join(', ')}`);
  }
  /** Punto del puntero en unidades UV. */
  at(e) { const r = this.canvas.getBoundingClientRect(); return [(e.clientX - r.left - this.off[0]) / this.zoom, (e.clientY - r.top - this.off[1]) / this.zoom]; }
  px(e) { const [u, v] = this.at(e), [w, hh] = this.size, i = this.m.img; return [Math.floor((u * i.width) / w), Math.floor((v * i.height) / hh)]; }
  get snap() { const i = this.m.img; return i ? Math.min(1, this.size[0] / i.width) : 1; }
  hits(u, v) { return this.rects().filter(({ r }) => u >= r[0] && u <= r[2] && v >= r[1] && v <= r[3]).reverse(); }
  down(e) {
    const m = this.m;
    this.canvas.focus(); this.canvas.setPointerCapture(e.pointerId); if (this.drag) this.finish();
    if (e.button !== 0) { this.pan = [e.clientX - this.off[0], e.clientY - this.off[1]]; return; }
    if (m.mode === 'paint') { if (m.img) m.painter.down2d(this.px(e), e); return; }
    const [u, v] = this.at(e), mine = this.chosen(), f = this.frame(mine), more = e.shiftKey || e.ctrlKey || e.metaKey, start = (kind, extra) => { if (!this.fixed) this.wait = { kind, at: [u, v], ...extra }; };
    if (e.altKey && mine.length) { start('move'); return; }
    const corner = f && !more && mine.some((s) => s.face) && CORNERS.find(([i, j]) => Math.hypot(f[i] - u, f[j] - v) * this.zoom < 9);
    if (corner) { start('size', { box: f, corner }); return; }
    const hit = this.hits(u, v), own = hit.find((q) => q.me);
    if (!hit.length) { this.lasso = [u, v, u, v, more]; return; }
    if (more) { this.pick(hit.find((q) => !q.me) ?? hit[0], true); return; }
    // Donde hay varias caras juntas manda la elegida; al soltar sin mover se pasa a la siguiente
    if (own) { const l = hit.filter((q, i) => !q.whole || hit.findIndex((x) => x.whole && x.bone === q.bone && x.index === q.index) === i), i = l.findIndex((q) => q.me); start('move'); this.tap = l.length > 1 ? l[(i + 1) % l.length] : mine.length > 1 || (own.whole && own.face !== this.face) ? own : null; return; }
    this.pick(hit.find((q) => q.face === this.face && q.index === m.main?.index && q.bone === m.main.bone) ?? hit[0]); start('move');
  }
  move(e) {
    const m = this.m;
    if (this.pan) { this.off = [e.clientX - this.pan[0], e.clientY - this.pan[1]]; this.draw(); return; }
    if (m.mode === 'paint') { if (m.img) { this.over = this.px(e); m.painter.cursor(this.over); this.say(m.painter.describe(this.over)); m.painter.move2d(e.getCoalescedEvents?.().map((x) => this.px(x)) ?? [this.over]); this.draw(); } return; }
    if (this.lasso) { const p = this.at(e); this.lasso[2] = p[0]; this.lasso[3] = p[1]; this.draw(); return; }
    const w = this.wait, k = this.snap, [u, v] = this.at(e);
    if (!w) { if (!this.drag && !e.buttons) this.peek(u, v); return; }
    const d = [Math.round((u - w.at[0]) / k) * k, Math.round((v - w.at[1]) / k) * k];
    if (!this.drag) { if (!d[0] && !d[1]) return; if (!this.begin(w.kind)) { this.wait = null; return; } }
    if (this.drag.d[0] === d[0] && this.drag.d[1] === d[1]) return; this.drag.d = d;
    if (w.kind === 'move') this.apply({ by: d });
    else { const n = [...w.box]; for (const [a, i] of w.corner.entries()) n[i] = i > 1 ? Math.max(n[i - 2] + k, n[i] + d[a]) : Math.min(n[i + 2] - k, n[i] + d[a]); this.apply({ frame: n, snap: k }); }
    const f = this.frame(this.drag.list); this.say(w.kind === 'move' ? `Mover ${d.map((x) => G.round(x, 2)).join(', ')}` : `Tamaño ${G.round(f[2] - f[0], 2)} × ${G.round(f[3] - f[1], 2)}`);
  }
  /** Al pasar por encima dice de quién es la cara. */
  peek(u, v) { const h = this.hits(u, v), k = h[0] && U.faceKey(h[0]); if (this.near === k) return; this.near = k; this.say(h[0] ? `${h[0].bone} · Cubo ${h[0].index + 1} · ${FACE[h[0].face]}${h.length > 1 ? ` (+${h.length - 1})` : ''}` : ''); }
  up() {
    const tap = this.tap; this.tap = this.wait = null;
    if (this.lasso) {
      const [a, b, c, d, more] = this.lasso, x0 = Math.min(a, c), x1 = Math.max(a, c), y0 = Math.min(b, d), y1 = Math.max(b, d), m = this.m;
      this.lasso = null;
      // Entran las caras que quedan enteras dentro, sean de la pieza que sean
      const l = this.rects().filter(({ r }) => r[0] >= x0 && r[2] <= x1 && r[1] >= y0 && r[3] <= y1);
      if (l.length) {
        const keys = new Set([...(more ? this.chosen().map(U.faceKey) : []), ...l.map((q) => U.faceKey({ ...q, face: q.whole ? null : q.face }))]), sel = new Map(); if (more) for (const [k, p] of this.pieces()) sel.set(k, p); for (const q of l) sel.set(U.pieceKey(q.bone, q.index), q);
        m.sel = [...sel.values()].map((p) => ({ bone: p.bone, index: p.index })); this.picked = keys; this.face = l.at(-1).face; this.okOver = null; m.follow();
      } else this.draw();
      return;
    }
    this.pan = null; if (this.m.mode === 'paint') { this.m.painter.up(); return; }
    if (this.drag && !this.drag.keys) this.finish(); else if (tap) this.pick(tap);
  }
  /** Un cuarto de vuelta. Con una sola cara gira su textura; con varias, el conjunto. */
  turn() { const l = this.chosen().filter((s) => s.face); if (l.length > 1) return this.now({ turn: 90 }); if (!this.begin('now')) return null; const q = l[0].c.uv[l[0].face], r = ((+q.uv_rotation || 0) + 90) % 360; if (r) q.uv_rotation = r; else delete q.uv_rotation; this.m.moved = true; return this.finish(); }
  /** Ancho o alto de cada cara. Las reflejadas siguen reflejadas. */
  resize(i, n) { const l = this.chosen().filter((s) => s.face); if (!n || !this.begin('now')) { this.fill(); return null; } for (const s of l) { const q = s.c.uv[s.face], z = [...(q.uv_size ?? G.faceDims(G.vec(s.c.size), s.face))]; z[i] = l.length > 1 && z[i] < 0 ? -Math.abs(n) : n; q.uv_size = z; } return this.finish(); }
  remove() { const l = this.chosen().filter((s) => s.face); if (!this.begin('now')) return null; for (const s of l) delete s.c.uv[s.face]; return this.finish(); }
  /** Rellena la columna. El lienzo no se vuelve a crear, para no perder el encuadre. */
  fill() {
    const m = this.m, c = m.mainCube, off = m.readOnly || m.geoRead, kids = [];
    this.el.hidden = !this.shown;
    if (this.el.hidden) return;
    this.top.replaceChildren(m.textureRow()); this.say();
    const sel = this.chosen(), faces = sel.filter((s) => s.face), boxes = sel.length - faces.length, sets = m.mode === 'paint' ? ['pieces', 'all'] : ['faces', 'pieces', 'all'];
    this.scopes.hidden = !['edit', 'paint'].includes(m.mode);
    this.scopes.replaceChildren(h('div.seg', { role: 'group', 'aria-label': 'Qué UV se ven' }, sets.map((k) => h('button', { type: 'button', title: SCOPE[k][1], 'aria-pressed': String(this.scope === k), onclick: () => this.setScope(k) }, SCOPE[k][0]))));
    if (m.mode === 'edit' && sel.length) {
      const why = 'El UV de caja sale del tamaño de la pieza: solo se puede mover entero. Elige «UV por cara» para esto', num = (label, i, vals, set) => { const v = vals.length && vals.every((x) => Math.abs(x - vals[0]) < 1e-6) ? G.round(vals[0], 4) : null, no = off || !vals.length; return h('input', { type: 'number', step: this.snap, value: v ?? '', placeholder: v === null && vals.length ? 'varios' : '', disabled: no, title: !vals.length ? why : v === null ? 'Hay valores distintos. No cambian hasta que escribas uno' : null, 'aria-label': `${label} ${'XY'[i]}`, onchange: (e) => { if (e.target.value === '') { this.fill(); return; } const n = Number(e.target.value); if (Number.isFinite(n)) set(n); } }); };
      const raw = (i) => sel.map((s) => (s.face ? s.c.uv[s.face].uv[i] : (s.c.uv ?? [0, 0])[i])), dims = (i) => faces.map((s) => (s.c.uv[s.face].uv_size ?? G.faceDims(G.vec(s.c.size), s.face))[i]), f = U.frameOf(sel), many = sel.length > 1, noFace = !faces.length;
      // Con varias, X e Y colocan el conjunto entero sin cambiar las distancias
      const at = (i) => num('Posición', i, raw(i), (n) => { const by = [0, 0]; by[i] = n - (many ? f[i] : raw(i)[0]); this.now({ by }); }), big = (i) => num('Tamaño', i, dims(i), (n) => this.resize(i, n));
      if (c) {
        const on = new Set(sel.filter((s) => s.bone === m.main.bone && s.index === m.main.index).map((s) => s.face)), box = this.isBox(), one = (o) => m.edit([...this.pieces().values()].map((s) => ({ op: 'set_uv', bone: s.bone, index: s.index, ...o })));
        kids.push(h('div.faces', { role: 'group', 'aria-label': 'Cara' }, G.FACES.map((x) => h('button', { type: 'button', style: { '--c': COLOR[x] }, class: !box && !c.uv[x] ? 'none' : '', 'aria-pressed': String(x === this.face || on.has(x)), title: !box && !c.uv[x] ? 'Esta cara no se dibuja' : box ? null : 'Mayús + clic elige varias', onclick: (e) => { this.tab(x, e.shiftKey || e.ctrlKey); this.fill(); this.draw(); } }, FACE[x]))));
        kids.push(h('div.row', {}, h('select', { disabled: off, 'aria-label': 'Tipo de UV', onchange: (e) => { if (e.target.value === 'face') m.edit([{ op: 'face_uv', bones: [...new Set(m.sel.map((s) => s.bone))] }]); else if (c.uv.north ?? Object.values(c.uv)[0]) { const q = Object.values(c.uv).map((x) => x.uv); one({ uv: [Math.floor(Math.min(...q.map((x) => x[0]))), Math.floor(Math.min(...q.map((x) => x[1])))] }); } } }, h('option', { value: 'box', selected: box }, 'UV de caja'), h('option', { value: 'face', selected: !box }, 'UV por cara')),
          box ? h('label.check', {}, h('input', { type: 'checkbox', disabled: off, checked: !!(c.mirror ?? m.mainBone.mirror), onchange: (e) => { const mirror = e.target.checked; m.edit([{ op: 'set_cube', bone: m.main.bone, index: m.main.index, mirror }]); } }), h('span', {}, 'Reflejado')) : null));
      }
      const nb = this.pieces().size, gap = c && !this.isBox() && !c.uv[this.face];
      if (many) kids.push(h('p.hint', {}, faces.length && boxes ? `${faces.length} caras y ${boxes} con UV de caja. Se mueven juntas.` : boxes ? `${boxes} piezas elegidas. Se mueven juntas.` : nb > 1 ? `${faces.length} caras elegidas de ${nb} piezas. Se mueven y cambian de tamaño juntas.` : `${faces.length} caras elegidas. Se mueven y cambian de tamaño juntas.`));
      const line = (label, l) => h('div.field.inline', {}, h('span', {}, label), h('div.vec', {}, l)), act = (label, o, fn, need = true) => button(label, fn, { ...o, cls: 'small', title: need && noFace ? why : o.title, disabled: off || (need && noFace) });
      if (!gap) kids.push(line('Posición', [at(0), at(1)]), line('Tamaño', [big(0), big(1)]), h('div.row.wrap', {}, act('', { ic: 'mirror', title: 'Reflejar en horizontal' }, () => this.now({ flip: 'x' })), act('', { ic: 'swap', title: 'Reflejar en vertical' }, () => this.now({ flip: 'y' })), act('90°', { title: faces.length > 1 ? 'Girar el conjunto a la derecha' : 'Girar la textura de esta cara' }, () => this.turn()), act('Ajustar', { title: 'Ajustar a píxel completo' }, () => this.now({ whole: true, snap: this.snap }), false), !noFace && act('Quitar cara', {}, () => this.remove())));
      if (noFace) kids.push(h('p.hint', {}, why + '.')); else if (boxes) kids.push(h('p.hint', {}, 'Las piezas con UV de caja se mueven, pero no se escalan ni giran.'));
      if (c && !this.isBox()) { const q = c.uv[this.face]; if (q) kids.push(h('label.field.inline', {}, h('span', { title: 'Nombre del material de esta cara en minecraft:material_instances' }, 'Material'), h('input', { value: q.material_instance ?? '', disabled: off, spellcheck: false, placeholder: '*', onchange: (e) => m.edit([...this.pieces().values()].filter((s) => !U.boxUv(s.c) && s.c.uv[this.face]).map((s) => ({ op: 'set_uv', bone: s.bone, index: s.index, face: this.face, material: e.target.value.trim() }))) }))); else kids.push(button('Añadir cara', () => m.edit([...this.pieces().values()].map((s) => ({ op: 'set_uv', bone: s.bone, index: s.index, face: this.face, uv: [0, 0] }))), { cls: 'small', disabled: off })); }
    } else if (m.mode === 'edit' && c && !this.isBox()) kids.push(h('div.faces', { role: 'group', 'aria-label': 'Cara' }, G.FACES.map((x) => h('button', { type: 'button', style: { '--c': COLOR[x] }, class: c.uv[x] ? '' : 'none', 'aria-pressed': String(x === this.face), title: c.uv[x] ? null : 'Esta cara no se dibuja', onclick: () => { this.tab(x, false); this.fill(); this.draw(); } }, FACE[x]))), button('Añadir cara', () => m.edit([{ op: 'set_uv', bone: m.main.bone, index: m.main.index, face: this.face, uv: [0, 0] }]), { cls: 'small', disabled: off }));
    if (m.mode === 'edit') {
      const { outside, over } = this.issues, l = this.rects(), nOut = l.filter((q) => outside.has(U.faceKey(q))).length, nOver = l.filter((q) => over.has(U.faceKey(q))).length;
      if (nOut) kids.push(h('p.hint.uvbad', {}, nOut === 1 ? '1 cara sale de la textura' : `${nOut} caras salen de la textura`));
      if (nOver || m.work.quiet) kids.push(h('label.check.uvover', { title: 'Compartir el dibujo a propósito es normal. Quita la marca para no verlo en este modelo' }, h('input', { type: 'checkbox', checked: !m.work.quiet, onchange: (e) => { m.work.setQuiet(!e.target.checked); this.fill(); } }), h('span', {}, m.work.quiet ? 'Avisar si una cara pisa otra pieza' : nOver === 1 ? '1 cara pisa otra pieza' : `${nOver} caras pisan otra pieza`)));
      if (sel.length && !off) kids.push(h('p.hint', {}, 'Flechas: 1 píxel; con Mayús, 8. Alt + arrastrar mueve lo elegido desde cualquier sitio. Ctrl + A elige todo.'));
    }
    kids.push(h('div.row.wrap', {}, m.mode === 'edit' && !off && button('Repartir la textura', () => m.autoUv(), { cls: 'small' }), m.mode === 'edit' && !off && button('Tamaño del UV', () => m.uvSize(), { cls: 'small' }), button('Encajar', () => { this.fit(); this.say(); }, { cls: 'small' }), h('span.grow'), h('button.tool', { type: 'button', title: 'Rejilla de píxeles', 'aria-label': 'Rejilla de píxeles', 'aria-pressed': String(shop.pixels), onclick: () => m.painter.toggle('pixels') }, icon('grid', 15))));
    if (m.mode === 'edit' && !off && m.img && !m.tex.ed.readOnly) kids.push(h('label.check', { title: 'Al mover o cambiar una cara en la textura, sus píxeles van con ella' }, h('input', { type: 'checkbox', checked: m.carrying(), onchange: (e) => m.setCarry(e.target.checked) }), h('span', {}, 'Mover el dibujo con la pieza')), h('div.row.wrap', {}, button('Buscar sitio…', () => m.skins.place().catch(fail), { cls: 'small', title: 'Sitio libre y plantilla para piezas nuevas, sin tocar lo pintado' }), button('Limpiar…', () => m.skins.clean().catch(fail), { cls: 'small', title: 'Borra lo pintado que ninguna pieza usa' })));
    this.tools.replaceChildren(...kids);
    this.draw();
  }
  dispose() { this.dead = true; this.ro.disconnect(); }
}

// ---------- Pintura ----------
const TOOLS = [['area', 'marquee', 'Zona', 'Elegir una zona (M). Mayús suma y Alt resta. Ctrl+C la copia y Supr la borra', 'm'], ['lasso', 'lasso', 'Lazo', 'Elegir a mano alzada (O)', 'o'], ['wand', 'wand', 'Varita', 'Elegir por color (W)', 'w'], ['brush', 'brush', 'Pincel', 'Pincel (B)', 'b'], ['eraser', 'eraser', 'Borrador', 'Borrador (E)', 'e'], ['fill', 'bucket', 'Rellenar', 'Rellenar (G)', 'g'], ['pick', 'pick', 'Cuentagotas', 'Tomar color (I)', 'i'], ['gradient', 'shade', 'Degradado', 'Degradado: arrastra sobre una cara (D)', 'd'], ['rect', 'rect', 'Forma', 'Rectángulo o elipse (R)', 'r'], ['stamp', 'stamp', 'Sello', 'Sello: pega lo copiado (T)', 't'], ['light', 'sun', 'Aclarar', 'Aclarar; con Alt oscurece (L)', 'l'], ['noise', 'spark', 'Ruido', 'Ruido: varía el tono (N)', 'n']];
const memory = { tool: 'brush', color: [122, 160, 236, 255], second: [40, 48, 66, 255], size: 1, opacity: 1, soft: 0, round: false, mirror: false, lock: false, fill: 'zone', shape: 'rect', hollow: false, material: 'fur', mode: 'normal' };

export class Painter {
  constructor(m) {
    this.m = m;
    this.keys = Object.fromEntries([...TOOLS.map((t) => [t[4], () => this.set(t[0])]), ['x', () => { [memory.color, memory.second] = [memory.second, memory.color]; this.m.panels(); }], ['[', () => this.resize(-1)], [']', () => this.resize(1)]]);
  }
  get size() { return ['brush', 'eraser', 'light', 'noise'].includes(memory.tool) ? memory.size : 1; }
  set(t) { memory.tool = t; this.m.panels(); }
  resize(d) { memory.size = Math.min(64, Math.max(1, memory.size + d)); this.m.panels(); }
  get busy() { return !!this.job || !!this.picking; }
  toggle(k) { shop[k] = !shop[k]; this.m.paintU.pxOn.value = this.m.mode === 'paint' && shop.pixels ? 1 : 0; this.m.panels(); this.m.uv.draw(); this.m.view.draw(); }
  /** Píxeles que tocará la herramienta si se usa en p. */
  around(p) { const c = memory.tool === 'stamp' && state.clipPixels, [w, hh] = c ? [c.width, c.height] : [this.size, this.size], x = p[0] - Math.floor((w - 1) / 2), y = p[1] - Math.floor((hh - 1) / 2); return [x, y, x + w, y + hh]; }
  /** Enseña el pincel sobre el modelo, también cuando el puntero está en la textura. */
  cursor(p) {
    const m = this.m, u = m.paintU, key = p ? this.around(p).join() + memory.tool : '';
    if (key === this.curKey) return;
    this.curKey = key;
    u.pxCur.value.set(...(p ? this.around(p) : [0, 0, 0, 0]));
    const c = memory.tool === 'eraser' ? [40, 44, 52] : ['brush', 'fill', 'rect', 'gradient'].includes(memory.tool) ? memory.color : [255, 255, 255];
    u.pxTint.value.set(c[0] / 255, c[1] / 255, c[2] / 255);
    m.view.draw();
  }
  describe(p) {
    const { img, g } = this.m, c = img && Paint.getPx(img, ...p);
    if (!c) return '';
    if (this.zones?.g !== g || this.zones.img !== img || this.zones.text !== this.m.geoText) this.zones = { g, img, text: this.m.geoText, l: Paint.regions(g, img) };
    const l = this.zones.l.filter((r) => { const t = this.turned(r); return p[0] >= r.X && p[1] >= r.Y && p[0] < r.X + (t ? r.h : r.w) && p[1] < r.Y + (t ? r.w : r.h); });
    return `${p[0]}, ${p[1]} · ${c[3] ? Paint.hexOf(c) : 'transparente'}` + (l.length ? ` · ${l[0].bone.name} · ${FACE[l[0].face]}${l.length > 1 ? ` (+${l.length - 1})` : ''}` : ' · sin usar');
  }

  // ---------- Zona elegida, copiar y sellar ----------
  /** La selección es de la textura: la misma en la imagen, en el UV y sobre el modelo. */
  get sel() { return this.m.tex?.ed.sel ?? null; }
  get area() { return this.sel?.box ?? null; }
  setArea(a) { const i = this.m.img; if (i && this.sel) this.sel.set(a ? boxMask(i.width, i.height, a) : null); }
  selectAll() { this.sel?.all(); }
  /** Lleva la selección al dibujo del modelo. */
  showSel() {
    const u = this.m.paintU, s = this.sel, on = !!s?.check() && this.m.mode === 'paint'; u.pxSelOn.value = on ? 1 : 0;
    if (on && u.pxSel.value?.mask !== s.mask) { u.pxSel.value?.dispose(); const t = new THREE.DataTexture(s.mask.map((v) => v * 255), s.w, s.h, THREE.RedFormat); t.unpackAlignment = 1; t.mask = s.mask; t.needsUpdate = true; u.pxSel.value = t; }
    this.m.uv.draw(); this.m.view.draw();
  }
  /** Empieza a elegir. Sobre el modelo no se sale de la cara. */
  pickAt(p, e, z, key) {
    const i = this.m.img, t = z && this.turned(z), limit = z ? [Math.max(0, z.X), Math.max(0, z.Y), Math.min(i.width, z.X + (t ? z.h : z.w)), Math.min(i.height, z.Y + (t ? z.w : z.h))] : null, inside = limit && boxMask(i.width, i.height, limit);
    this.picking = this.sel.start(memory.tool, p, e, { img: i, limit, inside }) ? { key } : null; if (!this.picking) this.m.panels();
  }
  drag(p) { this.sel.move(p); }
  copy() {
    const c = this.m.img && this.sel?.cut(this.m.img);
    if (!c) { toast('Elige primero una zona con la herramienta Zona (M)'); return; }
    state.clipPixels = c;
    toast(`Copiados ${c.width} × ${c.height} píxeles. Pégalos con el sello (Ctrl+V).`);
  }
  paste() { if (!state.clipPixels) { toast('Todavía no has copiado ninguna zona'); return; } this.setArea(null); this.set('stamp'); }
  remove() {
    const a = this.area;
    if (!a || !this.okNow()) return;
    this.start({ altKey: false });
    for (let y = a[1]; y < a[3]; y++) for (let x = a[0]; x < a[2]; x++) if (this.sel.has(y * this.m.img.width + x)) this.job.ed.put(x, y, [0, 0, 0, 0]);
    this.up();
  }
  tools() {
    return [...TOOLS.map(([id, ic, label, title]) => h('button.tool', { title, 'aria-label': label, 'aria-pressed': String(id === memory.tool), onclick: () => this.set(id) }, icon(ic, 17))),
      h('button.tool', { title: 'Pintar a la vez en los dos lados', 'aria-label': 'Pintura simétrica', 'aria-pressed': String(memory.mirror), onclick: () => { memory.mirror = !memory.mirror; this.m.toolbar(); } }, icon('mirror', 17)), h('button.tool', { title: 'No pintar en lo transparente', 'aria-label': 'Bloquear transparencia', 'aria-pressed': String(memory.lock), onclick: () => { memory.lock = !memory.lock; this.m.toolbar(); } }, icon('lock', 17)), h('span.bar'),
      h('button.tool', { title: 'Ver la división entre píxeles, también sobre el modelo', 'aria-label': 'Rejilla de píxeles', 'aria-pressed': String(shop.pixels), onclick: () => this.toggle('pixels') }, icon('grid', 17)), h('button.tool', { title: 'Oscurecer en la textura lo que ninguna pieza usa', 'aria-label': 'Marcar lo que se puede pintar', 'aria-pressed': String(shop.used), onclick: () => this.toggle('used') }, icon('used', 17))];
  }
  /** Opciones de la herramienta elegida, en una barra sobre la vista. */
  options(bar) {
    const t = memory.tool, brush = ['brush', 'eraser', 'light', 'noise'].includes(t), pct = (x) => Math.round(x * 100);
    const slide = (label, k, min, max, step, scale = 1) => { const set = (v) => { memory[k] = Math.min(max, Math.max(min, v)); num.value = scale === 100 ? pct(memory[k]) : memory[k]; range.value = memory[k]; this.curKey = null; }; const num = h('input', { type: 'number', min: min * scale, max: max * scale, step: step * scale, value: scale === 100 ? pct(memory[k]) : memory[k], 'aria-label': label, onchange: (e) => set(+e.target.value / scale || min) }), range = h('input', { type: 'range', min, max, step, value: memory[k], 'aria-label': label, tabindex: -1, oninput: (e) => set(+e.target.value) }); return h('label.popt', {}, h('span', {}, label), range, num, scale === 100 && h('small', {}, '%')); };
    const pick = (label, k, list) => h('div.seg', { role: 'group', 'aria-label': label }, list.map(([v, l]) => h('button.tool', { type: 'button', 'aria-pressed': String(memory[k] === v), onclick: () => { memory[k] = v; this.m.panels(); } }, l)));
    const kids = SEL_TOOLS.includes(t) ? (this.sel ? this.sel.controls(t, { redraw: () => this.m.panels(), copy: () => this.copy(), remove: () => this.remove() }) : [])
      : t === 'pick' ? [h('span.dim', {}, 'Haz clic en un píxel para usar su color.')]
      : [t === 'stamp' && h('span.dim', {}, state.clipPixels ? `${state.clipPixels.width} × ${state.clipPixels.height} px` : 'Copia primero una zona con Ctrl+C.'), brush && slide('Tamaño', 'size', 1, 64, 1), slide('Opacidad', 'opacity', 0.05, 1, 0.05, 100), ['brush', 'fill', 'rect', 'gradient', 'stamp'].includes(t) && modeSelect(memory.mode, (v) => { memory.mode = v; }, 'Modo del pincel'), ['brush', 'eraser'].includes(t) && slide('Suavidad', 'soft', 0, 1, 0.05, 100),
        ['brush', 'eraser'].includes(t) && pick('Punta', 'round', [[false, 'Cuadrada'], [true, 'Redonda']]), t === 'rect' && pick('Forma', 'shape', [['rect', 'Rectángulo'], ['ellipse', 'Elipse']]), t === 'rect' && pick('Relleno', 'hollow', [[false, 'Rellena'], [true, 'Solo el borde']]),
        t === 'fill' && h('select', { 'aria-label': 'Qué rellenar', onchange: (e) => { memory.fill = e.target.value; } }, [['zone', 'Zona del mismo color'], ['face', 'La cara entera'], ['cube', 'El cubo entero'], ['bone', 'El hueso entero'], ['color', 'Todo lo que tenga ese color']].map(([v, l]) => h('option', { value: v, selected: v === memory.fill }, l)))];
    if (this.area && !SEL_TOOLS.includes(t)) kids.push(h('span.grow'), h('span.dim', {}, 'Solo se pinta en la zona elegida.'), button('Quitar la zona', () => { this.setArea(null); this.m.panels(); }, { cls: 'small' }));
    bar.replaceChildren(...kids.filter(Boolean));
  }
  panel(side) {
    const m = this.m, hex = (c) => Paint.hexOf(c).slice(0, 7), ed = m.tex?.ed;
    if (!ed || ed.dead) { add(side, h('p.hint', {}, 'Elige la textura de este modelo o crea una nueva para empezar a pintar.'), !m.readOnly && !m.geoRead && button('Nueva textura', () => m.newTexture(), { ic: 'plus', cls: 'primary' })); return; }
    const setColor = (c) => { memory.color = c; m.panels(); };
    const swatch = h('input', { type: 'color', value: hex(memory.color), 'aria-label': 'Color', oninput: (e) => { memory.color = Paint.parseColor(e.target.value); }, onchange: () => m.panels() });
    const code = h('input', { value: Paint.hexOf(memory.color), spellcheck: false, 'aria-label': 'Color en hexadecimal', onchange: (e) => { try { setColor(Paint.parseColor(e.target.value)); } catch { m.panels(); } } });
    const hsv = () => { const [a, b, c] = toHsv(memory.color); return [a, b * 100, c * 100, ((memory.color[3] ?? 255) / 255) * 100].map(Math.round); }, nums = hsv().map((v, i) => h('input', { type: 'number', min: 0, max: i ? 100 : 359, value: v, 'aria-label': ['Tono', 'Saturación', 'Brillo', 'Opacidad del color'][i], onchange: () => { const [a, b, c, o] = nums.map((x) => Math.max(+x.min, Math.min(+x.max, +x.value || 0))); setColor([...fromHsv(a, b / 100, c / 100), Math.round(o * 2.55)]); } }));
    add(side, section('color', 'Color', [
      colorPlane(memory.color, (c) => { memory.color = c; swatch.value = hex(c); code.value = Paint.hexOf(c); hsv().forEach((v, i) => { nums[i].value = v; }); }, () => m.panels()), h('div.row', {}, swatch, button('', () => { [memory.color, memory.second] = [memory.second, memory.color]; m.panels(); }, { ic: 'swap', cls: 'ghost small', title: 'Cambiar por el segundo color (X)' }), h('input', { type: 'color', value: hex(memory.second), 'aria-label': 'Segundo color', oninput: (e) => { memory.second = Paint.parseColor(e.target.value); } }), code),
      h('div.hsv', {}, nums.map((n, i) => h('label', {}, h('span', {}, 'HSVA'[i]), n))),
      h('div.swatches', {}, Paint.ramp(memory.color, 8).map((c) => h('button', { title: Paint.hexOf(c), 'aria-label': 'Usar ' + Paint.hexOf(c), style: { background: hex(c) }, onclick: () => setColor(c) })), this.palette().map((c) => h('button', { title: c, 'aria-label': 'Usar ' + c, style: { background: c }, onclick: () => setColor(Paint.parseColor(c)) }))),
      paletteBox({ color: () => memory.color, use: setColor, img: () => m.img, redraw: () => m.panels() })]),
      !ed.readOnly && section('capas', 'Capas', [layersBox(ed, { done: () => { m.step([m.tex.tab]); m.panels(); }, redraw: () => m.panels() }), colorTools(ed, { extra: () => this.pieceScope(), done: (more = []) => { m.step([m.tex.tab, ...more.map((x) => m.tabOf(x)).filter(Boolean)]); m.panels(); }, others: m.otherTextures() })]),
      !ed.readOnly && m.skins.panel(),
      h('details.fold', {}, h('summary', {}, 'Materiales y sombreado'), h('div.foldbody', {}, h('label.field', {}, 'Material', h('select', { onchange: (e) => { memory.material = e.target.value; } }, Object.keys(Paint.MATERIALS).map((k) => h('option', { value: k, selected: k === memory.material }, MATERIAL[k] ?? k)))), h('p.hint', {}, 'Se aplica a las piezas seleccionadas en la lista, o a todo el modelo si no hay ninguna.'), h('div.row.wrap', {}, button('Aplicar material', () => this.apply([{ op: 'fill', material: memory.material, color: Paint.hexOf(memory.color), edges: 0.7, seed: (Math.random() * 1e6) | 0 }]), { cls: 'small' }), button('Sombra de altura', () => this.apply([{ op: 'shade' }]), { cls: 'small' }), button('Marcar bordes', () => this.apply([{ op: 'edges' }]), { cls: 'small' }), button('Añadir ruido', () => this.apply([{ op: 'noise', seed: (Math.random() * 1e6) | 0 }]), { cls: 'small' })))),
      h('p.hint', {}, 'Shift + clic une con una línea. Alt + clic toma el color. Con el botón derecho se mueve la vista y arrastrando fuera del modelo se gira.'));
  }
  /** Las piezas elegidas en la lista, como zona de la textura. */
  pieceScope() {
    const m = this.m, i = m.img; if (!m.sel.length || !i) return []; const mask = new Uint8Array(i.width * i.height);
    for (const s of m.sel) for (const z of Paint.regions(m.g, i, s.index == null ? { bones: [s.bone, ...G.descendants(m.g, s.bone).map((b) => b.name)] } : { bone: s.bone, cubes: [s.index] })) for (let y = 0; y < z.h; y++) for (let x = 0; x < z.w; x++) { const [u, v] = z.at(x, y); if (u >= 0 && v >= 0 && u < i.width && v < i.height) mask[v * i.width + u] = 1; }
    return [['pieces', 'Las piezas elegidas', mask]];
  }
  palette() { const i = this.m.img; if (!i) return []; return Paint.palette(i, 16).map((x) => x.color); }
  /** Operaciones sobre la selección (o todo), como un solo paso. */
  async apply(ops) {
    const m = this.m;
    if (!(await this.ready())) return;
    const l = m.sel.length ? [...Map.groupBy(m.sel, (s) => s.bone)].map(([bone, x]) => (x.some((s) => s.index == null) ? { bones: [bone, ...G.descendants(m.g, bone).map((b) => b.name)] } : { bone, cubes: x.map((s) => s.index) })) : m.hidden.size ? m.g.bones.map((b) => ({ bone: b.name, cubes: m.shownIn(b.name) })).filter((x) => x.cubes.length) : [{}];
    if (!m.tex.ed.canPaint()) return;
    const img = { width: m.img.width, height: m.img.height, data: m.tex.ed.paper.slice() };
    try { Paint.paintOps(img, m.g, l.flatMap((z) => ops.map((o) => ({ ...o, ...z })))); } catch (e) { toast(e.message, 'error'); return; }
    m.tex.ed.replace(img); m.step([m.tex.tab]); m.panels();
  }
  async ready() {
    const m = this.m;
    if (!(await m.texReady())) { toast('Elige o crea primero una textura', 'error'); return false; }
    if (m.tex.ed.readOnly) { toast('Esta textura es de solo lectura. Crea una nueva o elige una de tu addon.', 'error'); return false; }
    return true;
  }
  okNow() { const m = this.m, e = m.tex?.ed; if (!e || e.dead || e.readOnly || m.tex.tab.obj !== e) { this.ready(); return false; } return e.canPaint(); }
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
    if (SEL_TOOLS.includes(memory.tool)) { this.pickAt(this.pixel(x), e, this.zone(x), x.bone + '|' + x.index + '|' + x.face); return true; }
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
    if (this.picking) { const x = m.hit(e); if (x?.uv && x.bone + '|' + x.index + '|' + x.face === this.picking.key) this.drag(this.pixel(x)); return; }
    if (this.job) { const x = this.find(e); if (x?.uv) { this.stamp3d(x); this.cursor(this.pixel(x)); } return; }
    if (e.buttons || !m.img) return;
    const x = m.hit(e);
    m.uv.over = x?.uv ? this.pixel(x) : null; this.cursor(m.uv.over); m.uv.say(m.uv.over ? this.describe(m.uv.over) : ''); m.uv.draw();
    m.view.canvas.style.cursor = x ? 'crosshair' : '';
  }
  leave() { this.m.uv.over = null; this.cursor(null); this.m.uv.say(); this.m.uv.draw(); this.m.view.canvas.style.cursor = ''; }
  down2d(p, e) {
    if (SEL_TOOLS.includes(memory.tool)) { this.pickAt(p, e, null); return; }
    if (memory.tool === 'pick' || e.altKey && memory.tool !== 'light') { this.take(p); return; }
    if (!this.okNow()) return;
    this.start(e);
    const z = Paint.regions(this.m.g, this.m.img).find((r) => p[0] >= r.X && p[1] >= r.Y && p[0] < r.X + (this.turned(r) ? r.h : r.w) && p[1] < r.Y + (this.turned(r) ? r.w : r.h));
    this.job.flat = (memory.tool !== 'stamp' && z) || { X: 0, Y: 0, w: this.m.img.width, h: this.m.img.height };
    this.draw(p, e.shiftKey ? this.lastEnd?.[0]?.p : null, this.job.flat, { bone: z?.bone.name, index: z?.index, face: z?.face, first: p });
    this.job.last[0] = { p, first: p, key: '2d' }; this.flush();
  }
  move2d(list) { if (this.picking) { for (const p of list) this.drag(p); return; } if (!this.job?.flat) return; for (const p of list) { const l = this.job.last[0], z = this.job.flat; this.draw(p, l.p, z, { bone: z.bone?.name, index: z.index, face: z.face, first: l.first }); l.p = p; } this.flush(); }
  turned(z) { const c = z.cube?.uv?.[z.face]; return c && ((c.uv_rotation ?? 0) / 90) & 1; }
  flush() { const ed = this.job.ed; ed.flush(); this.m.syncTexture(); }
  up() {
    if (this.picking) { this.picking = null; this.sel?.end(); this.m.panels(); return; }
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
    const id = y * ed.img.width + x; if (!ed.sel.has(id)) return; const was = mask.get(id) ?? 0;
    if (k <= was) return;
    mask.set(id, k);
    const old = [...ed.before.subarray(id * 4, id * 4 + 4)];
    if (memory.lock && !old[3]) return;
    let c = make(old, x, y); if (memory.mode !== 'normal' && old[3] && c[3] && ['brush', 'fill', 'rect', 'gradient', 'stamp'].includes(memory.tool)) c = [...mixColor(memory.mode, old, c).map(Math.round), c[3]];
    const one = { width: 1, height: 1, data: new Uint8ClampedArray(old) };
    if (memory.lock) c[3] = 255;
    if (c[3] === 255 && k >= 1) one.data.set(c); else if (memory.tool === 'light' || memory.tool === 'noise') for (let i = 0; i < 3; i++) one.data[i] = old[i] + (c[i] - old[i]) * k; else Paint.blendPx(one, 0, 0, c, k);
    if (memory.lock) one.data[3] = old[3];
    ed.put(x, y, [...one.data]);
  }
  draw(p, prev, z, info) {
    const { ed } = this.job, t = memory.tool, op = memory.opacity;
    if (t === 'fill') { if (!this.job.done) { this.fill(p, z, info); if (!memory.mirror || this.job.half) this.job.done = true; this.job.half = true; } return; }
    if (t === 'stamp') {
      const c = state.clipPixels;
      if (this.job.done || !c) return;
      this.job.done = !memory.mirror || this.job.half; this.job.half = true;
      const [X, Y] = this.around(p);
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; if (c.data[i + 3]) this.px(X + x, Y + y, z, op, () => [...c.data.subarray(i, i + 4)]); }
      return;
    }
    if (t === 'rect' || t === 'gradient') {
      const a = info.first, x0 = Math.min(a[0], p[0]), x1 = Math.max(a[0], p[0]), y0 = Math.min(a[1], p[1]), y1 = Math.max(a[1], p[1]), old = ed.box;
      if (this.job.last[1] === null || !memory.mirror) { ed.paper.set(ed.before); this.job.mask.clear(); ed.box = [...old]; }
      if (t === 'rect') { for (const [x, y] of Paint.shapePixels(memory.shape, x0, y0, x1, y1, memory.hollow)) this.px(x, y, z, op, () => [...memory.color]); return; }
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
    if (memory.fill === 'bone' && bone) return all(Paint.regions(m.g, img, { bone, cubes: m.shownIn(bone) }));
    const from = Paint.getPx({ ...img, data: this.job.ed.before }, ...p)?.join(), same = (x, y) => Paint.getPx({ ...img, data: this.job.ed.before }, x, y)?.join() === from;
    if (memory.fill === 'color') { const full = { X: 0, Y: 0, w: img.width, h: img.height }; for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (same(x, y)) this.px(x, y, full, k, c); return undefined; }
    const W = this.turned(z) ? z.h : z.w, H = this.turned(z) ? z.w : z.h, st = [p], seen = new Set();
    while (st.length) { const [x, y] = st.pop(), id = y * img.width + x; if (seen.has(id) || x < z.X || y < z.Y || x >= z.X + W || y >= z.Y + H || !same(x, y)) continue; seen.add(id); this.px(x, y, z, k, c); st.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]); }
    return undefined;
  }
}
