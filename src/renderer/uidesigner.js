/** Diseñador de interfaces: se arrastran elementos y se elige qué hacen. El JSON lo escribe el programa. */
import { h, button, icon, add, fail, toast, menu, idx, state, fillWith, api, strictText, listen, emit, debounce, confirmBox } from './core.js';
import { loadPics, paintUi, windowOf, moveOf } from './uidraw.js';
import { designs, pickTexture, askAi, convertUi } from './newui.js';
import { textureFile } from './assets.js';
import { parseDesign, printDesign, uiOps, rectOf, placeAt, checkDesign, KINDS, TYPES, STYLES, ACTIONS, FIELDS, ANCHORS, SCREENS, TOKENS, TEMPLATES, LAYOUTS, ANIMS, childrenOf, withInside, flow, clipOf, sayer, readLang, hasSystem } from '../shared/ui.js';
import { NEEDS, FAIL, OPS, MISSION_STATES, ECONOMY, needText } from '../shared/uineed.js';

const ICONS = { panel: 'rect', text: 'pencil', button: 'select', image: 'image', bar: 'line', box: 'grid', fields: 'list' };
const HANDLES = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]], CURSORS = ['nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize'];
const ANCHOR_NAMES = ['Arriba a la izquierda', 'Arriba', 'Arriba a la derecha', 'A la izquierda', 'En el centro', 'A la derecha', 'Abajo a la izquierda', 'Abajo', 'Abajo a la derecha'];
const COLORS = ['#3b4256', '#1f2a33', '#5a3d28', '#d9c394', '#5b6b8c', '#3f7a4d', '#7a3f3f', '#8b5cf6', '#2f8f8b', '#e0a030', '#8b8b8b', '#ffffff'];
const NEED_LABELS = { min: 'Mínimo', objective: 'Marcador', item: 'Objeto', amount: 'Cantidad', tag: 'Etiqueta', mission: 'Id de la misión', state: 'Estado', property: 'Propiedad', op: 'Comparación', value: 'Valor', entity: 'Criatura', name: 'Nombre' };
/** Sistemas de juego que tiene el addon abierto. */
export const systemsOf = () => { const all = new Set(state.files.get(state.project?.bp?.id)?.files ?? []), has = (_p, f) => all.has(f); return { economia: hasSystem(has, 'economia'), misiones: hasSystem(has, 'misiones') }; };
/** Idiomas del addon: código → textos. Los del RP y, si falta, los del BP. */
async function langsOf() {
  const out = new Map();
  for (const id of [state.project?.rp?.id, state.project?.bp?.id].filter(Boolean)) for (const f of state.files.get(id)?.files ?? []) { const code = /^texts\/([a-z]{2,3}_[A-Z]{2})\.lang$/.exec(f)?.[1]; if (code) try { out.set(code, new Map([...readLang(strictText((await api('read', id, f)).data) ?? ''), ...out.get(code) ?? []])); } catch { /* no se puede leer: sin ese idioma */ } }
  return out;
}
/** Con qué se mira una interfaz: zona segura, textos largos e idioma. Lo comparten los dos diseñadores. */
export const LOOK = {
  async loadLangs() { this.langs = await langsOf(); if (this.dead) return; if (!this.langs.has(this.lang)) this.lang = ['es_MX', 'es_ES', 'en_US'].find((k) => this.langs.has(k)) ?? [...this.langs.keys()][0] ?? ''; this.look(); this.tools(); },
  /** Cómo se lee cada texto con lo que se ha elegido. */
  look() { this.say = sayer({ long: this.long, lang: this.langs?.get(this.lang) }); this.panel(); this.draw(); },
  looks() {
    const l = [...this.langs?.keys() ?? []];
    return [button('Textos largos', () => { this.long = !this.long; this.look(); this.tools(); }, { ic: 'move', 'aria-pressed': String(!!this.long), title: 'Alarga los textos y los datos, como en los idiomas que ocupan más' }),
      l.length > 1 && h('select', { 'aria-label': 'Idioma del addon', title: 'Idioma con el que se leen los textos que empiezan por %', onchange: (e) => { this.lang = e.target.value; this.look(); } }, l.sort().map((k) => h('option', { value: k, selected: k === this.lang }, k)))];
  },
};
let clip = null, folds = new Set();

export class UiDesigner {
  constructor(host, { getText, onNote, apply, history, file }) {
    Object.assign(this, { getText, onNote, apply, history, file, readOnly: !apply });
    this.sel = new Set(); this.pics = new Map(); this.moved = new Map(); this.say = sayer(); this.langs = new Map(); this.screen = 'pc'; this.others = []; this.snap = true;
    this.bar = h('div.tools'); this.side = h('div.side.wide'); this.canvas = h('canvas.uicanvas', { tabindex: 0, 'aria-label': 'Interfaz' });
    this.stage = h('div.stage', {}, this.canvas); this.layers = h('div.uilayers');
    this.left = h('div.uileft', {}, !this.readOnly && h('strong', {}, 'Añadir'), !this.readOnly && (this.palette = h('div.uipalette')), h('strong', {}, 'Capas'), this.layers);
    host.append(h('div.particlebox.designer', {}, this.bar, h('div.particlemain', {}, this.left, this.stage, this.side)));
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this.down(e)); c.addEventListener('pointermove', (e) => this.move(e)); c.addEventListener('pointerup', (e) => this.up(e)); c.addEventListener('pointercancel', () => this.cancel());
    c.addEventListener('pointerleave', () => { if (!this.drag) { this.hover = null; this.draw(); } });
    c.addEventListener('wheel', (e) => { e.preventDefault(); if (!e.ctrlKey && this.slide(e)) return; this.zoom(e.deltaY > 0 ? 0.87 : 1.15, e); }, { passive: false });
    c.addEventListener('dblclick', (e) => { if (!this.play && this.hit(e)) this.side.querySelector('textarea, input')?.focus(); });
    c.addEventListener('contextmenu', (e) => { e.preventDefault(); if (this.readOnly || this.play) return; const x = this.hit(e); if (x && !this.sel.has(x.id)) this.select([x.id]); this.context(e); });
    c.addEventListener('keydown', (e) => this.key(e));
    this.ro = new ResizeObserver(() => { if (!this.touched) this.fit(); else this.draw(); }); this.ro.observe(this.stage);
    this.off = [listen('index', () => this.reload()), listen('files', () => this.reload())];
    this.reload = debounce(() => { if (this.dead) return; designs().then((l) => { if (this.dead) return; this.others = l.filter((x) => x.design && x.rel !== this.file.rel).map((x) => x.design); this.images(true); this.panel(); }).catch(() => {}); this.loadLangs().catch(() => {}); }, 250);
    this.refresh(); this.reload();
  }
  get size() { return SCREENS[this.screen].slice(1, 3); }
  get picked() { return this.d?.elements.filter((e) => this.sel.has(e.id)) ?? []; }

  // ---------- Datos ----------
  refresh() {
    if (this.dead) return;
    const text = this.getText();
    if (text === this.text) return;
    let d;
    try { d = parseDesign(text.replace(/^\uFEFF/, '')); } catch (e) { this.onNote(e.message); return; }
    this.onNote('');
    const first = !this.d;
    this.text = text; this.d = d; this.drag = null;
    this.sel = new Set([...this.sel].filter((id) => d.elements.some((e) => e.id === id)));
    if (first) this.fit();
    this.images(); this.tools(); this.panel(); this.draw();
  }
  async images(all) { const d = this.d, p = d && await loadPics(d, all ? new Map() : this.pics); if (p && d === this.d && !this.dead) { this.pics = p; this.draw(); } }
  /** Guarda el diseño en el archivo, como un paso que se puede deshacer. */
  commit(d) { const t = printDesign(d); this.apply(this.file.eol === '\r\n' ? t.replaceAll('\n', '\r\n') : t); this.refresh(); }
  run(ops) { if (this.readOnly) return false; try { this.commit(uiOps(this.d, [].concat(ops))); return true; } catch (e) { fail(e); this.panel(); return false; } }
  set(o) { return this.run({ op: 'set', ids: [...this.sel], ...o }); }
  select(ids) { this.sel = new Set(ids); if (this.picked.length === 1) this.reveal(this.picked[0]); this.panel(); this.draw(); }
  undo() { this.history.undo(); this.refresh(); }
  redo() { this.history.redo(); this.refresh(); }
  /** Añade un elemento en el centro de lo que se ve, o donde se suelte. */
  insert(type, at) {
    const [W, H] = this.size, box = windowOf(this.d, W, H), x = at ?? [box[0] + box[2] / 2, box[1] + box[3] / 2], base = { panel: { w: 100, h: 60, style: this.d.elements.find((e) => e.type === 'panel')?.style }, button: { style: this.d.elements.find((e) => e.type === 'button')?.style, color: this.d.elements.find((e) => e.type === 'button')?.color } }[type] ?? {};
    const have = new Set(this.d.elements.map((e) => e.id));
    let next;
    try { next = uiOps(this.d, [{ op: 'add', type, ...base }]); } catch (e) { fail(e); return; }
    const e = next.elements.find((q) => !have.has(q.id));
    placeAt(next, e, clampIn(x[0] - box[0] - e.w / 2, e.w, box[2]), clampIn(x[1] - box[1] - e.h / 2, e.h, box[3]), box[2], box[3]);
    const into = this.picked.length === 1 && !at && type !== 'fields' ? (this.picked[0].type === 'box' ? this.picked[0].id : this.picked[0].in) : undefined;
    if (into) next = uiOps(next, [{ op: 'into', id: e.id, box: into }]);
    this.sel = new Set([e.id]);
    this.commit(next);
    this.canvas.focus({ preventScroll: true });
  }
  copy() { if (this.sel.size) clip = structuredClone(this.picked); }
  paste() { if (!clip) return; const have = new Set(this.d.elements.map((e) => e.id)); if (this.run(clip.map(({ id, ...e }) => ({ op: 'add', ...e, x: e.x + 8, y: e.y + 8 })))) this.select(this.d.elements.filter((e) => !have.has(e.id)).map((e) => e.id)); }
  duplicate() { const have = new Set(this.d.elements.map((e) => e.id)); if (this.sel.size && this.run({ op: 'duplicate', ids: [...this.sel] })) this.select(this.d.elements.filter((e) => !have.has(e.id)).map((e) => e.id)); }
  remove() { if (this.sel.size) this.run({ op: 'remove', ids: [...this.sel] }); }

  // ---------- Vista ----------
  fit() {
    const w = this.stage.clientWidth, hh = this.stage.clientHeight;
    if (!this.d || !w || !hh) return;
    const [W, H] = this.size, b = this.d.kind === 'hud' || this.play ? [0, 0, W, H] : windowOf(this.d, W, H), m = this.d.kind === 'hud' ? 8 : 22, k = Math.min(w / (b[2] + m * 2), hh / (b[3] + m * 2));
    this.k = k >= 1 ? Math.floor(k * 4) / 4 : k; this.touched = false;
    this.ox = w / 2 - (b[0] + b[2] / 2) * this.k; this.oy = hh / 2 - (b[1] + b[3] / 2) * this.k;
    this.draw();
  }
  zoom(f, e) { const r = this.canvas.getBoundingClientRect(), x = e ? e.clientX - r.left : r.width / 2, y = e ? e.clientY - r.top : r.height / 2, k = Math.max(0.4, Math.min(12, this.k * f)); this.ox = x - ((x - this.ox) / this.k) * k; this.oy = y - ((y - this.oy) / this.k) * k; this.k = k; this.touched = true; this.draw(); }
  draw() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; if (!this.dead && this.d && this.k) this.paint(); }); }
  box(e) { const [W, H] = this.size, w = windowOf(this.d, W, H), r = rectOf(this.d, e, w[2], w[3], this.moved); return [w[0] + r[0], w[1] + r[1], r[2], r[3]]; }
  /** Baja o sube la lista que hay bajo el cursor. Devuelve si había alguna. */
  slide(e) {
    const [x, y] = this.point(e), b = this.d?.elements.findLast((q) => { const r = this.box(q); return q.type === 'box' && q.layout === 'scroll' && x >= r[0] && y >= r[1] && x <= r[0] + r[2] && y <= r[1] + r[3]; });
    if (!b || flow(this.d, b).size[1] <= b.h) return false;
    this.roll(b, (this.moved.get(b.id) ?? 0) + Math.sign(e.deltaY) * 20); this.draw(); return true;
  }
  roll(b, v) { this.moved.set(b.id, Math.max(0, Math.min(v, flow(this.d, b).size[1] - b.h))); }
  /** Baja las listas lo justo para que se vea una pieza que está dentro. */
  reveal(e) { for (let q = e; q?.in !== undefined;) { const b = this.d.elements.find((x) => x.id === q.in); if (b.layout === 'scroll') { const r = this.box(e), t = this.box(b), now = this.moved.get(b.id) ?? 0; if (r[1] < t[1]) this.roll(b, now + r[1] - t[1]); else if (r[1] + r[3] > t[1] + t[3]) this.roll(b, now + r[1] + r[3] - t[1] - t[3]); } q = b; } }
  /** Mueve el foco con las flechas, como la cruceta de un mando. */
  steer(k) {
    const l = this.d.elements.filter((q) => q.type === 'button'), c = (q) => { const b = this.box(q); return [b[0] + b[2] / 2, b[1] + b[3] / 2]; }, now = l.find((q) => q.id === this.focus);
    if (!l.length) return;
    if (!now) this.focus = l.toSorted((a, b) => c(a)[1] - c(b)[1] || c(a)[0] - c(b)[0])[0].id;
    else { const [x, y] = c(now), [ax, s] = { arrowup: [1, -1], arrowdown: [1, 1], arrowleft: [0, -1], arrowright: [0, 1] }[k]; const best = l.filter((q) => q !== now).map((q) => { const p = c(q), far = (p[ax] - [x, y][ax]) * s, off = Math.abs(p[1 - ax] - [x, y][1 - ax]); return { q, far, n: far + off * 2 }; }).filter((o) => o.far > 1).sort((a, b) => a.n - b.n)[0]; if (best) this.focus = best.q.id; }
    this.reveal(l.find((q) => q.id === this.focus)); this.draw();
  }
  paint() {
    const c = this.canvas, dpr = devicePixelRatio || 1, w = Math.round(this.stage.clientWidth * dpr), hh = Math.round(this.stage.clientHeight * dpr), x = c.getContext('2d'), [W, H] = this.size;
    if (c.width !== w || c.height !== hh) { c.width = w; c.height = hh; }
    x.clearRect(0, 0, w, hh);
    const k = this.k * dpr, ox = this.ox * dpr, oy = this.oy * dpr;
    paintUi(x, this.d, { W, H, k, ox, oy, pics: this.pics, moved: this.moved, say: this.say, focus: this.play ? this.focus : null, time: this.play ? (performance.now() - this.since) / 1000 : undefined, hover: this.play ? this.hover : null, press: this.play ? this.pressed : null });
    // Mientras se prueba, las animaciones siguen hasta acabar
    if (this.play && this.d.elements.some((e) => e.anim && (e.anim.type === 'pulse' || (performance.now() - this.since) / 1000 < e.anim.time + (e.anim.delay ?? 0)))) this.draw();
    const win = windowOf(this.d, W, H), R = (b) => [ox + b[0] * k, oy + b[1] * k, b[2] * k, b[3] * k];
    if (this.guide) { x.globalAlpha = this.guideAlpha ?? 0.45; x.imageSmoothingEnabled = true; const s = Math.min(win[2] / this.guide.width, win[3] / this.guide.height), gw = this.guide.width * s, gh = this.guide.height * s; x.drawImage(this.guide, ...R([win[0] + (win[2] - gw) / 2, win[1] + (win[3] - gh) / 2, gw, gh])); x.globalAlpha = 1; }
    const [, , , sx, sy] = SCREENS[this.screen];
    if (this.safe && (sx || sy)) { x.fillStyle = '#ff4fa333'; for (const b of [[0, 0, W, sy], [0, H - sy, W, sy], [0, sy, sx, H - 2 * sy], [W - sx, sy, sx, H - 2 * sy]]) x.fillRect(...R(b)); }
    if (this.play) return;
    const line = (b, col, dash = [], lw = 1) => { x.setLineDash(dash.map((q) => q * dpr)); x.lineWidth = lw * dpr; x.strokeStyle = col; x.strokeRect(...R(b)); x.setLineDash([]); };
    line(win, '#ffffff66', [4, 4]);
    const over = this.hover && !this.sel.has(this.hover) && this.d.elements.find((e) => e.id === this.hover);
    if (over) line(this.box(over), '#7fb0ff');
    for (const e of this.picked) { line(this.box(e), '#000000aa', [], 3); line(this.box(e), '#4a8dff', [], 1.5); }
    if (this.sel.size === 1 && !this.readOnly) for (const [px, py] of HANDLES) { const b = R(this.box(this.picked[0])), s = 7 * dpr; x.fillStyle = '#ffffff'; x.strokeStyle = '#1c55c9'; x.lineWidth = dpr; x.beginPath(); x.rect(b[0] + b[2] * px - s / 2, b[1] + b[3] * py - s / 2, s, s); x.fill(); x.stroke(); }
    for (const [v, at] of this.lines ?? []) { x.strokeStyle = '#ff4fa3'; x.lineWidth = dpr; x.beginPath(); if (v) { x.moveTo(ox + at * k, 0); x.lineTo(ox + at * k, hh); } else { x.moveTo(0, oy + at * k); x.lineTo(w, oy + at * k); } x.stroke(); }
    if (this.drag?.kind === 'area' && this.drag.to) { const [a, b] = [this.drag.p, this.drag.to]; line([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])], '#7fb0ff', [3, 3]); }
  }

  // ---------- Ratón y teclado ----------
  point(e) { const r = this.canvas.getBoundingClientRect(); return [(e.clientX - r.left - this.ox) / this.k, (e.clientY - r.top - this.oy) / this.k]; }
  /** Elemento bajo el cursor: el de más arriba que no esté bloqueado. */
  hit(e, only = () => true) { const [x, y] = this.point(e); return this.d?.elements.findLast((q) => { const b = this.box(q); const c = clipOf(this.d, q, ...windowOf(this.d, ...this.size).slice(2), this.moved), o = c && windowOf(this.d, ...this.size); return !q.locked && only(q) && (!c || (x >= o[0] + c[0] && y >= o[1] + c[1] && x <= o[0] + c[0] + c[2] && y <= o[1] + c[1] + c[3])) && x >= b[0] && y >= b[1] && x <= b[0] + b[2] && y <= b[1] + b[3]; }) ?? null; }
  grip(e) { if (this.sel.size !== 1 || this.readOnly) return -1; const b = this.box(this.picked[0]), [x, y] = this.point(e), r = 7 / this.k; return HANDLES.findIndex(([px, py]) => Math.abs(b[0] + b[2] * px - x) <= r && Math.abs(b[1] + b[3] * py - y) <= r); }
  down(e) {
    if (!this.d) return;
    this.canvas.focus({ preventScroll: true });
    if (e.button === 1 || (e.button === 0 && this.space)) { e.preventDefault(); this.canvas.setPointerCapture(e.pointerId); this.drag = { kind: 'pan', x: e.clientX - this.ox, y: e.clientY - this.oy }; return; }
    if (e.button !== 0) return;
    this.canvas.setPointerCapture(e.pointerId);
    const p = this.point(e);
    if (this.play) { this.pressed = this.hit(e, (q) => q.type === 'button')?.id ?? null; this.draw(); return; }
    const g = this.grip(e);
    if (g >= 0) { this.drag = { kind: 'size', g, p, from: this.box(this.picked[0]), base: this.d }; return; }
    const x = this.hit(e);
    if (!x) { this.drag = { kind: 'area', p, keep: e.shiftKey ? [...this.sel] : [] }; if (!e.shiftKey && this.sel.size) this.select([]); return; }
    if (e.shiftKey || e.ctrlKey) { const s = new Set(this.sel); if (!s.delete(x.id)) s.add(x.id); this.select(s); if (!s.has(x.id)) return; } else if (!this.sel.has(x.id)) this.select([x.id]);
    if (!this.readOnly) this.drag = { kind: 'move', p, base: this.d, from: this.picked.map((q) => this.box(q)) };
  }
  move(e) {
    const g = this.drag, p = this.d && this.point(e);
    if (!p) return;
    if (!g) {
      const id = this.hit(e, this.play ? (q) => q.type === 'button' : undefined)?.id ?? null, k = this.play ? -1 : this.grip(e);
      this.canvas.style.cursor = this.space ? 'grab' : k >= 0 ? CURSORS[k % 4] : id ? (this.play ? 'pointer' : 'move') : 'default';
      if (id !== this.hover) { this.hover = id; this.draw(); }
      return;
    }
    if (g.kind === 'pan') { this.ox = e.clientX - g.x; this.oy = e.clientY - g.y; this.touched = true; this.draw(); return; }
    if (g.kind === 'area') { g.to = p; this.draw(); return; }
    let dx = p[0] - g.p[0], dy = p[1] - g.p[1];
    if (!g.live) { if (Math.hypot(dx, dy) * this.k < 3) return; g.live = true; this.d = structuredClone(g.base); if (g.kind === 'move') for (const q of this.picked) delete q.in; }
    const [W, H] = this.size, win = windowOf(this.d, W, H), free = e.altKey || !this.snap;
    this.lines = [];
    if (g.kind === 'move') {
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      const a = [Math.min(...g.from.map((b) => b[0])), Math.min(...g.from.map((b) => b[1])), Math.max(...g.from.map((b) => b[0] + b[2])), Math.max(...g.from.map((b) => b[1] + b[3]))];
      dx = Math.round(dx); dy = Math.round(dy);
      if (!free) { dx += this.near([a[0] + dx, (a[0] + a[2]) / 2 + dx, a[2] + dx], 0); dy += this.near([a[1] + dy, (a[1] + a[3]) / 2 + dy, a[3] + dy], 1); }
      this.picked.forEach((q, i) => placeAt(this.d, q, g.from[i][0] + dx - win[0], g.from[i][1] + dy - win[1], win[2], win[3]));
    } else {
      const [hx, hy] = HANDLES[g.g], b = [...g.from], q = this.picked[0];
      let x0 = b[0], y0 = b[1], x1 = b[0] + b[2], y1 = b[1] + b[3];
      const pull = (v, axis) => Math.round(v) + (free ? 0 : this.near([Math.round(v)], axis));
      if (hx === 0) x0 = Math.min(x1 - 1, pull(x0 + dx, 0)); if (hx === 1) x1 = Math.max(x0 + 1, pull(x1 + dx, 0));
      if (hy === 0) y0 = Math.min(y1 - 1, pull(y0 + dy, 1)); if (hy === 1) y1 = Math.max(y0 + 1, pull(y1 + dy, 1));
      if (hx !== 0.5 && hy !== 0.5 && (e.shiftKey || q.type === 'image') && !e.ctrlKey) { const s = Math.max((x1 - x0) / b[2], (y1 - y0) / b[3]), w = Math.max(1, Math.round(b[2] * s)), hh = Math.max(1, Math.round(b[3] * s)); this.lines = []; if (hx) x1 = x0 + w; else x0 = x1 - w; if (hy) y1 = y0 + hh; else y0 = y1 - hh; }
      q.w = x1 - x0; q.h = y1 - y0;
      placeAt(this.d, q, x0 - win[0], y0 - win[1], win[2], win[3]);
    }
    this.draw();
  }
  /** Cuánto falta para alinearse con el borde o el centro de otro elemento o de la ventana. */
  near(vals, axis) {
    const [W, H] = this.size, tol = Math.max(1, 5 / this.k), of = (b) => [b[axis], b[axis] + b[axis + 2] / 2, b[axis] + b[axis + 2]], marks = [windowOf(this.d, W, H), ...this.d.elements.filter((e) => !this.sel.has(e.id)).map((e) => this.box(e))].flatMap(of);
    let best = null;
    for (const v of vals) for (const m of marks) if (Math.abs(m - v) <= tol && (!best || Math.abs(m - v) < Math.abs(best[0]))) best = [m - v, m];
    if (!best) return 0;
    this.lines.push([axis === 0, best[1]]);
    return Math.round(best[0]);
  }
  up(e) {
    const g = this.drag; this.drag = null; this.lines = null;
    if (this.play) { const x = this.hit(e, (q) => q.type === 'button'); if (x && x.id === this.pressed) this.act(x); this.pressed = null; this.draw(); return; }
    if (!g) return;
    if (g.kind === 'area') { if (g.to) { const [x0, x1] = [g.p[0], g.to[0]].sort((a, b) => a - b), [y0, y1] = [g.p[1], g.to[1]].sort((a, b) => a - b); this.select([...g.keep, ...this.d.elements.filter((q) => { const b = this.box(q); return !q.locked && b[0] >= x0 && b[1] >= y0 && b[0] + b[2] <= x1 && b[1] + b[3] <= y1; }).map((q) => q.id)]); } else this.draw(); return; }
    if (g.live) { const d = this.d, to = g.kind === 'move' && !e.altKey ? this.drop(e) : null; this.d = g.base; try { this.commit(to ? uiOps(d, [{ op: 'into', ids: [...this.sel], ...to }]) : d); } catch (x) { fail(x); } }
    this.draw();
  }
  /** Contenedor y lugar en el que caería lo que se arrastra. */
  drop(e) {
    const d = this.d, [x, y] = this.point(e), mine = new Set(withInside(d, this.picked).map((q) => q.id)), b = d.elements.findLast((q) => { const r = this.box(q); return q.type === 'box' && !q.locked && !mine.has(q.id) && x >= r[0] && y >= r[1] && x <= r[0] + r[2] && y <= r[1] + r[3]; });
    if (!b) return null;
    const kids = childrenOf(d, b.id), at = kids.findIndex((q) => { const r = this.box(q); return b.layout === 'row' ? x < r[0] + r[2] / 2 : b.layout === 'grid' ? y < r[1] + r[3] && x < r[0] + r[2] / 2 || y < r[1] : y < r[1] + r[3] / 2; });
    return { box: b.id, at: at < 0 ? kids.length : at };
  }
  cancel() { if (this.drag?.live) this.d = this.drag.base; this.drag = null; this.lines = null; this.pressed = null; this.draw(); }
  key(e) {
    const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey, step = e.shiftKey ? 10 : 1, go = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }[k];
    if (k === ' ') { e.preventDefault(); this.space = true; this.canvas.style.cursor = 'grab'; addEventListener('keyup', () => { this.space = false; this.canvas.style.cursor = 'default'; }, { once: true }); return; }
    if (k === 'escape') { if (this.drag) this.cancel(); else if (this.play) this.toggle(); else this.select([]); return; }
    if (this.play && go) { e.preventDefault(); this.steer(k); return; }
    if (this.play && k === 'enter' && this.focus) { e.preventDefault(); this.act(this.d.elements.find((q) => q.id === this.focus)); return; }
    if (this.readOnly || this.play) return;
    const f = c ? { z: () => (e.shiftKey ? this.redo() : this.undo()), y: () => this.redo(), c: () => this.copy(), x: () => { this.copy(); this.remove(); }, v: () => this.paste(), d: () => this.duplicate(), a: () => this.select(this.d.elements.filter((q) => !q.locked).map((q) => q.id)) }[k] : go ? () => this.sel.size && this.run({ op: 'move', ids: [...this.sel], dx: go[0], dy: go[1] }) : { delete: () => this.remove(), backspace: () => this.remove() }[k];
    if (!f) return;
    e.preventDefault(); e.stopPropagation(); f();
  }
  context(e) {
    const ids = [...this.sel], order = (to) => () => this.run({ op: 'order', ids, to });
    menu(e.clientX, e.clientY, ids.length ? [{ label: 'Duplicar', key: 'Ctrl+D', run: () => this.duplicate() }, { label: 'Copiar', key: 'Ctrl+C', run: () => this.copy() }, clip && { label: 'Pegar', key: 'Ctrl+V', run: () => this.paste() }, '-', { label: 'Traer al frente', run: order('front') }, { label: 'Enviar al fondo', run: order('back') }, { label: 'Bloquear', run: () => { this.set({ locked: true }); this.select([]); } }, '-', { label: 'Eliminar', key: 'Supr', danger: true, run: () => this.remove() }]
      : [clip && { label: 'Pegar', key: 'Ctrl+V', run: () => this.paste() }, ...this.kinds().map((t) => ({ label: TYPES[t], run: () => this.insert(t, this.point(e)) }))]);
  }
  kinds() { return Object.keys(TYPES).filter((t) => (this.d.kind === 'hud' ? !['button', 'fields'].includes(t) : this.d.kind === 'form' ? t !== 'bar' && (t !== 'fields' || !this.d.elements.some((e) => e.type === 'fields')) : t !== 'fields')); }

  // ---------- Probar ----------
  toggle() { this.play = !this.play; this.since = performance.now(); this.focus = this.hover = this.pressed = null; if (this.play) this.canvas.focus({ preventScroll: true }); this.select([]); this.tools(); this.fit(); }
  act(e) {
    const a = e.action;
    if (a.type === 'open') { const d = this.others.find((x) => x.id === a.target); if (d) { emit('open', { id: this.file.id, rel: `funis_ui/${d.id}.json` }); return; } }
    toast(`${ACTIONS[a.type]}${a.type === 'command' ? ': ' + a.command : a.type === 'buy' || a.type === 'sell' ? `: ${a.amount} × ${a.item} (${a.price})` : a.type === 'event' ? ': ' + a.name : a.target ? ': ' + a.target : ''}`);
  }

  // ---------- Paneles ----------
  tools() {
    const off = this.readOnly;
    if (this.palette) this.palette.replaceChildren(...this.kinds().map((t) => h('button', { type: 'button', title: 'Haz clic para añadirlo o arrástralo a su sitio', disabled: this.play, onpointerdown: (e) => this.pull(e, t), onclick: (e) => { if (!e.detail) this.insert(t); } }, icon(ICONS[t], 20), h('span', {}, TYPES[t]))));
    const file = h('input', { type: 'file', hidden: true, accept: 'image/*', onchange: async () => { try { this.guide = await createImageBitmap(file.files[0]); this.tools(); this.panel(); this.draw(); } catch { toast('Esa imagen no se puede leer', 'error'); } } });
    this.bar.replaceChildren();
    add(this.bar, h('select', { 'aria-label': 'Pantalla', title: 'Tamaño de pantalla con el que se ve', onchange: (e) => { this.screen = e.target.value; this.fit(); this.panel(); } }, Object.entries(SCREENS).map(([k, [l]]) => h('option', { value: k, selected: k === this.screen }, l))),
      button('Zona segura', () => { this.safe = !this.safe; this.tools(); this.draw(); this.panel(); }, { ic: 'rect', 'aria-pressed': String(!!this.safe), title: 'Marca lo que puede tapar la cámara del teléfono, los bordes del televisor o los controles' }), ...this.looks(),
      button('Probar', () => this.toggle(), { ic: this.play ? 'stop' : 'play', 'aria-pressed': String(!!this.play), title: 'Ver cómo responde al pasar el cursor, al pulsar y con las flechas, como un mando' }),
      !off && button('', () => { this.snap = !this.snap; this.tools(); }, { ic: 'magnet', title: 'Alinear al arrastrar (Alt lo evita)', 'aria-pressed': String(this.snap) }),
      !off && button(this.guide ? 'Quitar guía' : 'Imagen de guía', () => { if (this.guide) { this.guide.close(); this.guide = null; this.tools(); this.panel(); this.draw(); } else file.click(); }, { ic: 'image', title: 'Pone una imagen encima, medio transparente, para calcarla. No se guarda en el addon.' }), file,
      h('span.sep'), button('', () => this.zoom(0.8), { cls: 'ghost', ic: 'minus', title: 'Alejar' }), button('', () => this.fit(), { ic: 'fill', cls: 'ghost', title: 'Encuadrar' }), button('', () => this.zoom(1.25), { ic: 'plus', cls: 'ghost', title: 'Acercar' }),
      !off && button('', () => this.undo(), { ic: 'undo', title: 'Deshacer (Ctrl+Z)' }), !off && button('', () => this.redo(), { ic: 'redo', title: 'Rehacer (Ctrl+Y)' }), !off && button('Asistente', askAi, { ic: 'spark', title: 'Pedir cambios al asistente' }));
  }
  /** Arrastra un elemento nuevo desde la lista hasta su sitio. */
  pull(e, type) {
    if (e.button !== 0) return;
    e.preventDefault();
    const ghost = h('div.uighost', {}, icon(ICONS[type], 20), TYPES[type]), start = [e.clientX, e.clientY];
    let far = false;
    const mv = (x) => { far ||= Math.hypot(x.clientX - start[0], x.clientY - start[1]) > 6; if (far && !ghost.isConnected) document.body.append(ghost); ghost.style.left = x.clientX + 10 + 'px'; ghost.style.top = x.clientY + 10 + 'px'; };
    const end = (x) => { removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); ghost.remove(); if (x.type === 'pointercancel' || this.dead) return; const r = this.canvas.getBoundingClientRect(); if (!far) this.insert(type); else if (x.clientX > r.left && x.clientX < r.right && x.clientY > r.top && x.clientY < r.bottom) this.insert(type, this.point(x)); };
    addEventListener('pointermove', mv); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  }
  depth(e) { let n = 0; for (let q = e; q?.in !== undefined; q = this.d.elements.find((x) => x.id === q.in)) n++; return n; }
  nameOf(e) { return e.name || (e.text?.trim() && e.text.replace(/§./g, '').replace(/\s+/g, ' ').slice(0, 26)) || (e.texture && e.texture.split('/').pop()) || TYPES[e.type]; }
  panel() {
    if (!this.d || this.dead) return;
    this.layers.replaceChildren(...[...this.d.elements].reverse().map((e) => h('div.uilayer', { 'aria-current': String(this.sel.has(e.id)), style: { paddingLeft: this.depth(e) * 14 + 'px' } }, h('button', { type: 'button', title: this.nameOf(e), onclick: (x) => { const s = new Set(x.shiftKey || x.ctrlKey ? this.sel : []); if (!s.delete(e.id)) s.add(e.id); this.select(s); } }, icon(ICONS[e.type], 14), h('span', {}, this.nameOf(e))), !this.readOnly && button('', () => this.run({ op: 'set', id: e.id, locked: !e.locked }), { ic: 'lock', cls: 'ghost small' + (e.locked ? ' on' : ''), title: e.locked ? 'Desbloquear' : 'Bloquear', 'aria-pressed': String(!!e.locked) }))));
    const top = this.side.scrollTop, focus = this.side.contains(document.activeElement) ? document.activeElement.dataset.k : null;
    this.side.replaceChildren();
    const l = this.picked;
    if (!l.length) this.screenPanel(); else if (l.length === 1) this.elementPanel(l[0]); else this.manyPanel(l);
    this.side.scrollTop = top;
    if (focus) this.side.querySelector(`[data-k="${focus}"]`)?.focus();
  }

  // Controles sueltos
  input(label, value, save, { area, k, hint, list, ...rest } = {}) { return [h('label.field', {}, label, h(area ? 'textarea' : 'input', { value: String(value ?? ''), disabled: this.readOnly, spellcheck: false, data: { k: k ?? label }, onchange: (e) => save(e.target.value), ...(area ? { rows: area } : {}), ...(list ? { list } : {}), ...rest })), hint && h('p.hint', {}, hint)]; }
  num(label, value, save, o = {}) { return h('label.field', {}, label, h('input', { type: 'number', value: +(+value).toFixed(2), step: 1, disabled: this.readOnly, data: { k: label }, onchange: (e) => { if (e.target.value === '' || !Number.isFinite(+e.target.value)) this.panel(); else save(+e.target.value); }, ...o })); }
  pick(label, value, options, save) { return h('label.field', {}, label, h('select', { disabled: this.readOnly, data: { k: label }, onchange: (e) => save(e.target.value) }, options.map(([v, l]) => h('option', { value: v, selected: v === value }, l)))); }
  check(label, value, save, title) { return h('label.check', { title }, h('input', { type: 'checkbox', checked: value, disabled: this.readOnly, data: { k: label }, onchange: (e) => save(e.target.checked) }), h('span', {}, label)); }
  color(label, value, save) { return h('div.field', {}, label, h('div.uicolors', {}, h('input', { type: 'color', value, disabled: this.readOnly, 'aria-label': label, onchange: (e) => save(e.target.value) }), COLORS.map((c) => h('button', { type: 'button', title: c, disabled: this.readOnly, style: { background: c }, 'aria-pressed': String(c === value), onclick: () => save(c) })))); }
  range(label, value, min, max, step, save) { return h('label.field.inline', {}, h('span', {}, label), h('input', { type: 'range', min, max, step, value, disabled: this.readOnly, onchange: (e) => save(+e.target.value) })); }
  fold(id, title, open, ...kids) { return h('details.fold', { open: folds.has(id) ? !open : open, ontoggle: (e) => { if (e.target.open === open) folds.delete(id); else folds.add(id); } }, h('summary', {}, title), h('div.foldbody', {}, ...kids.flat(4).filter(Boolean))); }
  image(label, value, save) { return h('div.field', {}, label, h('div.row', {}, h('button.btn.grow.uipic', { type: 'button', disabled: this.readOnly, title: value, onclick: async () => { const t = await pickTexture(value); if (t !== undefined) save(t); } }, icon('image'), h('span', {}, value ? value.split('/').pop() : 'Elegir imagen')), value && !this.readOnly && button('', () => save(''), { ic: 'close', cls: 'ghost', title: 'Quitar' }))); }
  /** Botones que escriben un dato que cambia dentro del texto. */
  tokens(e) { return !this.readOnly && this.d.kind !== 'form' && h('div.uitokens', {}, h('span.hint', {}, 'Añadir dato:'), TOKENS.map(([t, l]) => h('button', { type: 'button', title: `{${t}}`, onclick: () => this.set({ text: e.text + `{${t}}` }) }, l))); }

  elementPanel(e) {
    const W = this.size, box = windowOf(this.d, ...W), r = rectOf(this.d, e, box[2], box[3]), set = (o) => this.set(o), S = this.side;
    const place = (o) => { const d = structuredClone(this.d), q = d.elements.find((x) => x.id === e.id), b = { x: r[0], y: r[1], w: e.w, h: e.h, ...o }; q.w = Math.max(1, b.w); q.h = Math.max(1, b.h); placeAt(d, q, b.x, b.y, box[2], box[3]); try { this.commit(d); } catch (x) { fail(x); } };
    add(S, h('div.row', {}, icon(ICONS[e.type]), h('strong.grow', {}, TYPES[e.type]), !this.readOnly && button('', () => this.duplicate(), { ic: 'copy', cls: 'ghost small', title: 'Duplicar (Ctrl+D)' }), !this.readOnly && button('', () => this.remove(), { ic: 'trash', cls: 'ghost small', title: 'Eliminar (Supr)' })));
    if (e.type === 'text') add(S, this.input('Texto', e.text, (v) => set({ text: v }), { area: 4 }), this.tokens(e), this.color('Color', e.color, (v) => set({ color: v })), this.pick('Alineación', e.align, [['left', 'Izquierda'], ['center', 'Centro'], ['right', 'Derecha']], (v) => set({ align: v })), this.range('Tamaño de letra', e.scale, 0.5, 4, 0.5, (v) => set({ scale: v })), this.check('Sombra', e.shadow, (v) => set({ shadow: v })));
    if (e.type === 'button') add(S, this.input('Texto', e.text, (v) => set({ text: v }), { area: 2 }), this.tokens(e), this.image('Icono', e.icon, (v) => set({ icon: v })), this.fold('act', '¿Qué hace al pulsarlo?', true, this.action(e.action, (a) => set({ action: a })), !['close', 'open'].includes(e.action.type) && this.check('Mantener la interfaz abierta', e.keep, (v) => set({ keep: v }))), this.gate(e, set, { hide: false, wait: true }));
    if (e.type === 'box') add(S, this.pick('Reparto', e.layout, Object.entries(LAYOUTS), (v) => set({ layout: v })), this.num('Separación', e.gap, (v) => set({ gap: v }), { min: 0 }), e.layout === 'grid' && this.num('Columnas', e.columns, (v) => set({ columns: v }), { min: 1, max: 20 }), this.pick('Alineación', e.align, e.layout === 'row' ? [['left', 'Arriba'], ['center', 'Centro'], ['right', 'Abajo']] : [['left', 'Izquierda'], ['center', 'Centro'], ['right', 'Derecha']], (v) => set({ align: v })),
      h('p.hint', {}, 'Arrastra piezas dentro y se colocan solas. Al borrarlo se va también lo que lleva.'), h('strong', {}, `Dentro: ${childrenOf(this.d, e.id).length}`), h('div.uilayers.rows', {}, childrenOf(this.d, e.id).map((q, i) => h('div.uilayer', {}, h('button', { type: 'button', onclick: () => this.select([q.id]) }, icon(ICONS[q.type], 14), h('span', {}, this.nameOf(q))), !this.readOnly && i > 0 && button('', () => this.run({ op: 'into', id: q.id, box: e.id, at: i - 1 }), { ic: 'up', cls: 'ghost small', title: 'Subir' })))));
    if (e.type === 'image') add(S, this.num('Borde que no se estira (nine-slice)', e.slice ?? 0, (v) => set({ slice: v }), { min: 0, max: 64 }), h('p.hint', {}, 'En píxeles de la imagen: las esquinas conservan su tamaño y solo crece el centro. 0 estira toda la imagen.'));
    if (e.type === 'image') add(S, this.image('Imagen', e.texture, (v) => set({ texture: v })), this.pics.get(e.texture) && button('Tamaño original', () => { const i = this.pics.get(e.texture); place({ w: i.width, h: i.height }); }, { cls: 'small', disabled: this.readOnly }));
    if (e.type === 'bar') add(S, this.input('Qué mide', e.value, (v) => set({ value: v.trim() || '0' }), { list: 'uidata' }), this.input('Valor cuando está llena', e.max, (v) => set({ max: v.trim() || '1' }), { list: 'uidata', hint: 'Un dato como health o score:monedas, o un número.' }), h('datalist#uidata', {}, TOKENS.map(([v, l]) => h('option', { value: v }, l))), this.color('Color', e.color, (v) => set({ color: v })), this.color('Fondo', e.back, (v) => set({ back: v })), this.range('Tramos', e.steps, 2, 20, 1, (v) => set({ steps: v })));
    if (e.type === 'fields') this.fieldList();
    if (e.style) add(S, this.pick('Estilo', e.style, Object.entries(STYLES), (v) => set({ style: v })), this.color('Color', e.color, (v) => set({ color: v })));
    if (e.type === 'button') add(S, this.color('Color del texto', e.textColor, (v) => set({ textColor: v })), this.range('Tamaño de letra', e.scale, 0.5, 4, 0.5, (v) => set({ scale: v })));
    if (e.alpha !== undefined) add(S, this.range('Opacidad', e.alpha, 0, 1, 0.05, (v) => set({ alpha: v })));
    const holders = this.d.elements.filter((b) => b.type === 'box' && !withInside(this.d, [e]).includes(b));
    if (e.type !== 'box' || holders.length) if (holders.length) add(S, this.pick('Dentro de', e.in ?? '', [['', 'Suelto en la ventana'], ...holders.map((b) => [b.id, this.nameOf(b)])], (v) => this.run({ op: 'into', id: e.id, box: v || null })));
    add(S, this.fold('anim', 'Animación', !!e.anim, this.pick('Al abrirse', e.anim?.type ?? '', [['', 'Ninguna'], ...Object.entries(ANIMS)], (v) => set({ anim: v ? { type: v } : null })), e.anim && this.num('Segundos', e.anim.time, (v) => set({ anim: { ...e.anim, time: v } }), { min: 0.05, max: 10, step: 0.05 }), e.anim && e.anim.type !== 'pulse' && this.num('Empezar después de (s)', e.anim.delay ?? 0, (v) => set({ anim: { ...e.anim, delay: v } }), { min: 0, max: 10, step: 0.05 }), e.anim && h('p.hint', {}, 'Pulsa «Probar» para verla.')));
    if (e.in !== undefined) add(S, h('div.row', {}, this.num('Ancho', e.w, (v) => set({ w: v }), { min: 1 }), this.num('Alto', e.h, (v) => set({ h: v }), { min: 1 })));
    else add(S, this.fold('pos', 'Posición y tamaño', false, h('div.uixy', {}, this.num('X', r[0], (v) => place({ x: v })), this.num('Y', r[1], (v) => place({ y: v })), this.num('Ancho', e.w, (v) => place({ w: v }), { min: 1 }), this.num('Alto', e.h, (v) => place({ h: v }), { min: 1 })),
      this.d.kind === 'hud' && this.pick('Enganchado a', e.anchor, ANCHORS.map((a, i) => [a, ANCHOR_NAMES[i]]), (v) => { const d = structuredClone(this.d), q = d.elements.find((x) => x.id === e.id); q.anchor = v; const n = rectOf(d, q, box[2], box[3]); q.x = Math.round(q.x + r[0] - n[0]); q.y = Math.round(q.y + r[1] - n[1]); this.commit(d); }),
      this.input('Nombre de la capa', e.name ?? '', (v) => set({ name: v.trim() }), { maxLength: 60 })));
    add(S, this.arrange());
    this.review(e.id);
  }
  arrange() {
    if (this.readOnly) return null;
    const ids = [...this.sel], al = (to, l) => button(l, () => this.run({ op: 'align', ids, to }), { cls: 'small' });
    return this.fold('arr', 'Alinear y ordenar', false, h('div.uialign', {}, al('left', 'Izquierda'), al('center', 'Centro'), al('right', 'Derecha'), al('top', 'Arriba'), al('middle', 'Medio'), al('bottom', 'Abajo')), h('div.uialign', {}, [['front', 'Al frente'], ['up', 'Subir'], ['down', 'Bajar'], ['back', 'Al fondo']].map(([to, l]) => button(l, () => this.run({ op: 'order', ids, to }), { cls: 'small' }))));
  }
  manyPanel(l) {
    const S = this.side, all = (k) => l.every((e) => e[k] !== undefined);
    add(S, h('div.row', {}, h('strong.grow', {}, `${l.length} elementos`), !this.readOnly && button('', () => this.duplicate(), { ic: 'copy', cls: 'ghost small', title: 'Duplicar (Ctrl+D)' }), !this.readOnly && button('', () => this.remove(), { ic: 'trash', cls: 'ghost small', title: 'Eliminar (Supr)' })),
      all('style') && this.pick('Estilo', l[0].style, Object.entries(STYLES), (v) => this.set({ style: v })), all('color') && this.color('Color', l[0].color, (v) => this.set({ color: v })), all('alpha') && this.range('Opacidad', l[0].alpha, 0, 1, 0.05, (v) => this.set({ alpha: v })),
      !this.readOnly && h('div.row', {}, h('label.field', {}, 'Columnas', this.cols = h('input', { type: 'number', min: 1, max: 20, value: 3 })), h('label.field', {}, 'Separación', this.gap = h('input', { type: 'number', min: 0, max: 100, value: 4 }))), !this.readOnly && button('Poner en cuadrícula', () => this.run({ op: 'grid', ids: l.map((e) => e.id), columns: +this.cols.value || 3, gap: Math.max(0, +this.gap.value || 0) }), { ic: 'fill' }), this.arrange());
  }
  /** Qué hace un botón, elegido sin escribir código. */
  action(a, save) {
    const set = (o) => save({ ...a, ...o }), targets = (hud) => [['', 'Elige una'], ...[...this.others, this.d].filter((d) => (d.kind === 'hud') === hud).map((d) => [d.id, d.title || d.id])], out = [this.pick('Acción', a.type, Object.entries(ACTIONS).filter(([k]) => k !== 'save' || k === a.type || this.d.kind === 'form' || this.d.kind === 'panel'), (v) => save({ type: v }))];
    if (a.type === 'open') out.push(this.pick('Interfaz', a.target, targets(false), (v) => set({ target: v })));
    if (a.type === 'hud') out.push(this.pick('HUD', a.target, targets(true), (v) => set({ target: v })), this.pick('Qué hacer', String(a.show), [['true', 'Mostrarlo'], ['false', 'Ocultarlo']], (v) => set({ show: v === 'true' })));
    if (a.type === 'command') out.push(this.input('Comando', a.command, (v) => set({ command: v }), { area: 2, placeholder: 'give @s diamond 1', hint: 'Uno por línea. @s es quien pulsa. Puedes usar datos como {player}.' }));
    if (a.type === 'info') out.push(this.input('Texto que enseña', a.text, (v) => set({ text: v }), { area: 4, hint: 'Sale en una ventana con un botón para volver.' }));
    if (a.type === 'save') out.push(h('p.hint', {}, `Se guardan por jugador y vuelven a salir puestas. En un texto: {saved:${this.d.id}.campo}. En tu script: ui.saved(player, "${this.d.id}")`));
    if (a.type === 'mission') out.push(this.input('Id de la misión', a.mission, (v) => set({ mission: v.trim() }), { hint: 'La empieza si no la tiene y la entrega si ya está hecha. Usa el sistema de juego «Misiones».' }));
    if (a.type === 'buy' || a.type === 'sell') out.push(this.input('Objeto', a.item, (v) => set({ item: v.trim() }), { list: 'uiitems' }), h('datalist#uiitems', {}, [...new Set([...idx('item'), ...idx('block')])].slice(0, 3000).map((v) => h('option', { value: v }))), h('div.row', {}, this.num('Cantidad', a.amount, (v) => set({ amount: v }), { min: 1 }), this.num('Precio', a.price, (v) => set({ price: v }), { min: 0 })), this.money(a.objective, (v) => set({ objective: v })));
    if (a.type === 'event') out.push(this.input('Nombre del aviso', a.name, (v) => set({ name: v.trim() }), { hint: `En tu script: ui.on("${this.d.id}", "${a.name || 'nombre'}", (player) => { … })` }));
    return out.flat();
  }
  /** De dónde sale el dinero: un scoreboard o el sistema de juego «Economía». */
  money(value, save) {
    const eco = value === ECONOMY;
    return [this.pick('Dinero', eco ? 'eco' : 'score', [['score', 'Un marcador (scoreboard)'], ['eco', 'El sistema «Economía» del addon']], (v) => save(v === 'eco' ? ECONOMY : 'monedas')), !eco && this.input('Marcador con el dinero', value, (v) => save(v.trim() || 'monedas'), { hint: 'Es un scoreboard: se crea solo si no existe. Para dar dinero: /scoreboard players add @s monedas 100' })].flat().filter(Boolean);
  }
  /** Condiciones para ver o usar una pieza, su motivo y la espera entre usos. */
  gate(e, set, { hide = true, wait = false, title = '¿Cuándo se puede usar?' } = {}) {
    const need = e.need ?? [], save = (l) => set({ need: l }), upd = (i, o) => save(need.map((n, k) => (k === i ? { ...n, ...o } : n)));
    const data = (n, i, k) => {
      const v = n[k], put = (x) => upd(i, { [k]: x }), key = { k: `need${i}${k}` };
      if (k === 'take') return this.check('Gastarlo al pulsar', n.take === true, (x) => put(x));
      if (k === 'objective') return this.money(v, put);
      if (k === 'op') return this.pick(NEED_LABELS.op, v, Object.entries(OPS), put); if (k === 'state') return this.pick(NEED_LABELS.state, v, Object.entries(MISSION_STATES), put);
      return typeof v === 'number' ? this.num(NEED_LABELS[k], v, put, { min: 0, data: key }) : [this.input(NEED_LABELS[k], v, (x) => put(x.trim()), { ...key, list: k === 'item' || k === 'entity' ? 'need-' + k : undefined }), (k === 'item' || k === 'entity') && h('datalist', { id: 'need-' + k }, [...new Set([...idx(k)])].slice(0, 3000).map((x) => h('option', { value: x })))];
    };
    return this.fold('gate' + title, title + (need.length ? ` (${need.length})` : ''), need.length > 0 || !!e.wait,
      !need.length && h('p.hint', {}, 'Siempre. Añade una condición para pedir nivel, dinero, un objeto, una etiqueta…'),
      need.map((n, i) => h('div.card.tight', {}, h('div.row', {}, h('strong.grow', { title: needText(n) }, NEEDS[n.type].label), !this.readOnly && button('', () => save(need.toSpliced(i, 1)), { ic: 'trash', cls: 'ghost small', title: 'Quitar la condición' })), Object.keys(NEEDS[n.type].data).map((k) => data(n, i, k)), !n.take && this.check('Al revés: que no se cumpla', n.not === true, (v) => upd(i, { not: v })))),
      !this.readOnly && h('label.field', {}, 'Añadir una condición', h('select', { data: { k: 'needadd' }, onchange: (x) => x.target.value && save([...need, { type: x.target.value }]) }, h('option', { value: '' }, 'Elige una'), Object.entries(NEEDS).map(([k, n]) => h('option', { value: k }, n.label)))),
      need.length > 0 && hide && this.pick('Si no se cumple', e.fail ?? 'lock', Object.entries(FAIL), (v) => set({ fail: v })),
      need.length > 0 && e.fail !== 'hide' && this.input('Motivo que se enseña', e.reason ?? '', (v) => set({ reason: v }), { placeholder: this.d.messages.locked }),
      wait && this.num('Segundos de espera entre usos', e.wait ?? 0, (v) => set({ wait: v }), { min: 0, max: 86400 }),
      need.length > 0 && h('p.hint', {}, 'El juego lo vuelve a comprobar al pulsar, aunque la pantalla enseñe otra cosa.'));
  }
  fieldList() {
    const l = this.d.fields, save = (n) => this.run({ op: 'screen', fields: n }), upd = (i, o) => save(l.map((f, k) => (k === i ? { ...f, ...o } : f)));
    add(this.side, h('p.hint', {}, 'Lo que rellena el jugador, de arriba abajo.'), l.map((f, i) => h('div.card.tight', {}, h('div.row', {}, h('strong', {}, FIELDS[f.type]), !this.readOnly && i > 0 && button('', () => save(l.toSpliced(i, 1).toSpliced(i - 1, 0, f)), { ic: 'up', cls: 'ghost small', title: 'Subir' }), !this.readOnly && button('', () => save(l.toSpliced(i, 1)), { ic: 'trash', cls: 'ghost small', title: 'Quitar' })),
      this.input('Etiqueta', f.label, (v) => upd(i, { label: v }), { k: 'l' + i }), this.input('Identificador', f.id, (v) => upd(i, { id: v.trim().toLowerCase() }), { k: 'i' + i, hint: `Su respuesta se usa como {field:${f.id}}` }),
      f.type === 'text' && this.input('Texto de ayuda', f.placeholder, (v) => upd(i, { placeholder: v }), { k: 'p' + i }), f.type === 'toggle' && this.check('Activado al empezar', f.value, (v) => upd(i, { value: v })),
      f.type === 'slider' && h('div.uixy', {}, this.num('Mínimo', f.min, (v) => upd(i, { min: v })), this.num('Máximo', f.max, (v) => upd(i, { max: v })), this.num('Salto', f.step, (v) => upd(i, { step: v }), { step: 'any' }), this.num('Inicial', f.value, (v) => upd(i, { value: v }), { step: 'any' })),
      f.type === 'dropdown' && this.input('Opciones, una por línea', f.options.join('\n'), (v) => upd(i, { options: v.split('\n') }), { area: 3, k: 'o' + i }))),
    !this.readOnly && h('div.uialign', {}, Object.entries(FIELDS).map(([t, label]) => button(label, () => save([...l, { type: t, label }]), { ic: 'plus', cls: 'small' }))),
    this.fold('sub', '¿Qué hace al enviarlo?', true, this.action(this.d.submit, (a) => this.run({ op: 'screen', submit: a }))));
  }
  screenPanel() {
    const d = this.d, S = this.side, set = (o) => this.run({ op: 'screen', ...o }), lines = (v) => v.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);
    add(S, h('strong', {}, KINDS[d.kind]), this.input('Título', d.title, (v) => set({ title: v.trim() || d.id })),
      d.kind !== 'hud' && h('div.row', {}, this.num('Ancho', d.size[0], (v) => set({ size: [v, d.size[1]] }), { min: 16 }), this.num('Alto', d.size[1], (v) => set({ size: [d.size[0], v] }), { min: 16 })), d.kind !== 'hud' && this.check('Oscurecer lo de detrás', d.dim, (v) => set({ dim: v })), d.kind === 'hud' && !d.boss && this.check('Mostrar al entrar en el mundo', d.auto, (v) => set({ auto: v })),
      d.kind === 'hud' && this.check('Es la barra de un jefe', !!d.boss, (v) => set({ boss: v ? { type: '' } : null })), d.boss && [this.input('Criatura', d.boss.type, (v) => set({ boss: { ...d.boss, type: v.trim() } }), { list: 'uiboss', hint: 'Sale al acercarse y se va cuando muere. Vacío: la elige tu script con ui.boss(player, entity).' }), h('datalist#uiboss', {}, [...idx('entity')].map((v) => h('option', { value: v }))), this.num('Distancia a la que sale', d.boss.radius, (v) => set({ boss: { ...d.boss, radius: v } }), { min: 4, max: 128 })],
      this.guide && this.range('Opacidad de la guía', this.guideAlpha ?? 0.45, 0.05, 1, 0.05, (v) => { this.guideAlpha = v; this.draw(); }));
    if (d.kind === 'form' && !d.elements.some((e) => e.type === 'fields' && this.sel.has(e.id))) add(S, button('Editar los campos', () => { const f = d.elements.find((e) => e.type === 'fields'); if (f) this.select([f.id]); else this.insert('fields'); }, { ic: 'list' }));
    if (d.kind !== 'hud') add(S, this.fold('open', '¿Cómo se abre?', true, this.input('Al usar estos objetos', d.open.items.join('\n'), (v) => set({ open: { ...d.open, items: lines(v) } }), { area: 2, placeholder: 'minecraft:compass' }), this.input('Al tocar estas criaturas', d.open.entities.join('\n'), (v) => set({ open: { ...d.open, entities: lines(v) } }), { area: 2, placeholder: 'minecraft:villager_v2' }), this.input('Al tocar estos bloques', d.open.blocks.join('\n'), (v) => set({ open: { ...d.open, blocks: lines(v) } }), { area: 2, placeholder: 'minecraft:lectern' })));
    add(S, this.fold('how', 'Para probarla en el juego', false, h('p.hint', {}, 'Guarda, entra en un mundo con el addon y los trucos activados, y escribe:'), h('code.uicode', {}, `/scriptevent ${d.ns}:${d.id}`), h('p.hint', {}, 'Desde tus scripts:'), h('code.uicode', {}, `import { ui } from "./funis_ui.js";\nui.${d.kind === 'hud' ? 'show' : 'open'}(player, "${d.id}");`)));
    if (d.kind === 'menu') add(S, this.fold('msg', 'Mensajes de compra y venta', false, [['ok', 'Al completarla'], ['money', 'Si falta dinero'], ['items', 'Si falta el objeto']].map(([k, l]) => this.input(l, d.messages[k], (v) => set({ messages: { ...d.messages, [k]: v } })))));
    if (!this.readOnly) add(S, this.fold('tpl', 'Empezar desde otra plantilla', false, h('div.uialign', {}, Object.entries(TEMPLATES).map(([k, t]) => button(t.label, async () => { if (!d.elements.length || await confirmBox('Cambiar de plantilla', 'Se sustituye todo lo que hay en esta interfaz. Puedes deshacerlo.', 'Sustituir')) this.run({ op: 'template', name: k }); }, { cls: 'small', title: t.desc })))));
    this.review();
    if (d.kind !== 'hud' && !this.readOnly) add(S, button('Copiar a formularios oficiales…', () => convertUi(this.d), { ic: 'copy' }));
    add(S, h('p.hint', {}, 'Usa el JSON UI de Minecraft. Mojang lo está sustituyendo poco a poco: una versión futura del juego podría cambiar cómo se ve.'));
  }
  review(id) {
    const all = checkDesign(this.d, { say: this.long ? this.say : undefined, name: (e) => this.nameOf(e), texture: (t) => !!textureFile(t), screens: [...this.others, this.d].map((x) => ({ id: x.id, kind: x.kind })), systems: systemsOf() }), l = id ? all.filter((p) => p.id === id) : all;
    const [, W, H, sx, sy] = SCREENS[this.screen];
    if (this.safe && (sx || sy)) for (const e of this.d.elements) { const b = this.box(e); if (e.in === undefined && e.type !== 'panel' && (!id || id === e.id) && (b[0] < sx || b[1] < sy || b[0] + b[2] > W - sx || b[1] + b[3] > H - sy)) l.push({ id: e.id, message: `${TYPES[e.type]} «${this.nameOf(e)}»: en esta pantalla queda fuera de la zona segura.` }); }
    if (id && !l.length) return;
    add(this.side, h('strong', {}, 'Revisión'), l.length ? h('ul.uireview', {}, l.map((p) => h('li', {}, p.id && !id ? h('button.link', { type: 'button', onclick: () => this.select([p.id]) }, p.message) : p.message))) : h('p.hint', {}, 'No se encontró ningún problema.'));
  }
  dispose() { this.dead = true; this.ro.disconnect(); this.off.forEach((f) => f()); cancelAnimationFrame(this.raf); this.guide?.close(); }
}
Object.assign(UiDesigner.prototype, LOOK);
/** Mantiene un elemento dentro de su ventana al añadirlo. */
const clampIn = (v, size, max) => Math.round(Math.max(0, Math.min(Math.max(0, max - size), v)));
