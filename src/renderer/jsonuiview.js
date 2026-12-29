/**
 * Vista de un JSON UI que ya existe: árbol, pantalla aproximada y propiedades.
 * Se edita el propio archivo y cada cambio toca solo su sitio, así que no se pierde nada de lo que tenga.
 */
import { h, api, button, icon, add, fail, toast, listen, debounce, emit, state, strictText, fillWith } from './core.js';
import { UiDesigner, LOOK } from './uidesigner.js';
import { Pen, canvasOf } from './uidraw.js';
import { texture, textureFile } from './assets.js';
import { SCREENS, LINE, sayer, isMade } from '../shared/ui.js';
import { readUi, treeOf, place, flat, walk, shown, jsonUiOps, checkUi, shift, isJsonUi } from '../shared/jsonui.js';

const ICON = { image: 'image', label: 'pencil', button: 'select', stack_panel: 'list', grid: 'grid', scroll: 'list', screen: 'window' }, NEW = { panel: ['Panel', { type: 'panel', size: [80, 40] }], image: ['Imagen', { type: 'image', texture: 'textures/ui/White', size: [40, 40] }], label: ['Texto', { type: 'label', text: 'Texto', color: [1, 1, 1] }], stack_panel: ['Pila', { type: 'stack_panel', orientation: 'vertical', size: [80, 80], controls: [] }], grid: ['Cuadrícula', { type: 'grid', grid_dimensions: [3, 3], size: [60, 60], controls: [] }] };
const ANCHOR_LIST = [['top_left', 'Arriba a la izquierda'], ['top_middle', 'Arriba'], ['top_right', 'Arriba a la derecha'], ['left_middle', 'A la izquierda'], ['center', 'En el centro'], ['right_middle', 'A la derecha'], ['bottom_left', 'Abajo a la izquierda'], ['bottom_middle', 'Abajo'], ['bottom_right', 'Abajo a la derecha']];
const hex = (c) => '#' + [0, 1, 2].map((i) => Math.round(Math.max(0, Math.min(1, +c[i] || 0)) * 255).toString(16).padStart(2, '0')).join(''), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Lo que se escribe en una casilla: un número, o una medida como "50% + 4px". */
const parse = (v) => (v.trim() !== '' && Number.isFinite(+v) ? +v : v.trim());
const tints = new Map();
function tinted(img, path, color) { const k = path + color; if (!tints.has(k)) { if (tints.size > 200) tints.clear(); const c = h('canvas', { width: img.width, height: img.height }), x = c.getContext('2d'); x.drawImage(img, 0, 0); x.globalCompositeOperation = 'multiply'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'destination-in'; x.drawImage(img, 0, 0); tints.set(k, c); } return tints.get(k); }

export class JsonUiView {
  constructor(host, { getText, onNote, apply, history, file }) {
    this.made = isMade(file.rel);
    Object.assign(this, { getText, onNote, apply, history, file, readOnly: !apply || this.made, screen: 'pc', texts: new Map(), pics: new Map(), say: sayer(), langs: new Map(), shut: new Set() });
    this.bar = h('div.tools'); this.side = h('div.side.wide'); this.canvas = h('canvas.uicanvas', { tabindex: 0, 'aria-label': 'Interfaz' }); this.stage = h('div.stage', {}, this.canvas); this.layers = h('div.uilayers');
    this.roots = h('select', { 'aria-label': 'Pieza del archivo', title: 'Pieza del archivo que se enseña', onchange: () => { this.root = this.roots.value; this.sel = null; this.build(); } });
    host.append(h('div.particlebox.designer', {}, this.bar, h('div.particlemain', {}, h('div.uileft', {}, h('strong', {}, 'Pieza'), this.roots, h('strong', {}, 'Contenido'), this.layers), this.stage, this.side)));
    const c = this.canvas; c.addEventListener('pointerdown', (e) => this.down(e)); c.addEventListener('pointermove', (e) => this.move(e)); c.addEventListener('pointerup', () => this.up()); c.addEventListener('pointercancel', () => { this.drag = null; this.draw(); });
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(e.deltaY > 0 ? 0.87 : 1.15, e); }, { passive: false }); c.addEventListener('keydown', (e) => this.key(e));
    this.ro = new ResizeObserver(() => { if (this.touched) this.draw(); else this.fit(); }); this.ro.observe(this.stage);
    this.reload = debounce(() => { if (!this.dead) this.load().catch(fail); }, 250);
    this.off = [listen('files', () => this.reload()), listen('fsChange', ({ id, rels }) => { if (id === file.id && rels.some(isJsonUi)) { for (const r of rels) this.texts.delete(r); this.reload(); } })];
    this.tools(); this.load().catch(fail); this.loadLangs().catch(() => {});
  }
  /** Lee los demás JSON UI del pack: una pieza puede heredar de cualquiera. */
  async load() {
    const rels = (state.files.get(this.file.id)?.files ?? []).filter((r) => isJsonUi(r) && r !== this.file.rel).slice(0, 400);
    await Promise.all(rels.filter((r) => !this.texts.has(r)).map(async (r) => { try { this.texts.set(r, strictText((await api('read', this.file.id, r)).data) ?? ''); } catch { this.texts.set(r, ''); } }));
    if (this.dead) return; this.text = undefined; this.refresh();
  }
  refresh() {
    if (this.dead) return; const text = this.getText(); if (text === this.text) return; this.text = text;
    const all = (state.files.get(this.file.id)?.files ?? []).filter((r) => isJsonUi(r)); this.ui = readUi([{ rel: this.file.rel, text }, ...all.filter((r) => r !== this.file.rel && this.texts.get(r)).map((rel) => ({ rel, text: this.texts.get(rel) }))]);
    if (!this.ui.spaces.has(this.file.rel)) { this.onNote('El JSON tiene errores: la vista se actualizará cuando se pueda leer.'); return; }
    this.onNote(this.made ? 'Este archivo lo escribe el programa a partir de un diseño: los cambios se hacen en Interfaces.' : '');
    const mine = [...this.ui.defs.values()].filter((d) => d.rel === this.file.rel && !d.value.anim_type);
    if (!mine.some((d) => d.key === this.root)) this.root = (mine.find((d) => d.name === 'main') ?? mine.find((d) => d.value.type === 'screen') ?? mine.find((d) => d.value.modifications) ?? mine.find((d) => d.value.controls) ?? mine[0])?.key;
    fillWith(this.roots, mine.map((d) => h('option', { value: d.key, selected: d.key === this.root }, d.name || d.key)));
    this.build();
  }
  build() {
    const old = this.sel; this.tree = this.root === undefined ? null : treeOf(this.ui, this.file.rel, this.root);
    this.nodes = this.tree ? [...walk(this.tree)] : []; this.sel = old && this.nodes.find((n) => n.rel === old.rel && same(n.path, old.path)) || null;
    this.layout(); this.images(); this.panel(); if (!this.touched) this.fit(); else this.draw();
  }
  layout() { if (this.tree) { place(this.tree, ...this.size, (t) => this.words(t)); this.list = flat(this.tree); } }
  get size() { return SCREENS[this.screen].slice(1, 3); }
  async images() { const want = [...new Set((this.nodes ?? []).map((n) => n.props.texture).filter((t) => typeof t === 'string' && !/^[$#]/.test(t) && !this.pics.has(t)))].slice(0, 300); if (!want.length) return; await Promise.all(want.map(async (p) => { this.pics.set(p, null); const i = await texture(p).catch(() => null); if (i) this.pics.set(p, canvasOf(i)); })); if (!this.dead) this.draw(); }
  run(ops) { if (this.readOnly) return false; try { this.apply(jsonUiOps(this.getText(), [].concat(ops))); this.refresh(); return true; } catch (e) { fail(e); this.panel(); return false; } }
  set(props) { return this.sel && this.run({ op: 'set', path: this.sel.path, props }); }
  select(n) { this.sel = n; this.panel(); this.draw(); }
  /** ¿Se puede cambiar aquí? Una pieza heredada de otro archivo se cambia allí. */
  mine(n) { return !this.readOnly && n.rel === this.file.rel; }

  // ---------- Vista ----------
  fit() { const w = this.stage.clientWidth, hh = this.stage.clientHeight, [W, H] = this.size; if (!w || !hh) return; this.k = Math.min(w / (W + 16), hh / (H + 16)); this.ox = (w - W * this.k) / 2; this.oy = (hh - H * this.k) / 2; this.touched = false; this.draw(); }
  zoom(f, e) { UiDesigner.prototype.zoom.call(this, f, e); }
  draw() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; if (!this.dead && this.list && this.k) this.paint(); }); }
  paint() {
    const c = this.canvas, dpr = devicePixelRatio || 1, w = Math.round(this.stage.clientWidth * dpr), hh = Math.round(this.stage.clientHeight * dpr), x = c.getContext('2d'), [W, H] = this.size, k = this.k * dpr; if (c.width !== w || c.height !== hh) { c.width = w; c.height = hh; }
    x.clearRect(0, 0, w, hh); const p = new Pen(x, k, this.ox * dpr, this.oy * dpr), move = this.drag?.live ? this.drag.by : null, box = (b, col, dash = [], lw = 1) => { x.setLineDash(dash.map((q) => q * dpr)); x.lineWidth = lw * dpr; x.strokeStyle = col; x.strokeRect(...p.edges(...b)); x.setLineDash([]); };
    p.rect(0, 0, W, H, '#2a3140');
    for (const n of this.list) {
      const [nx, ny, nw, nh] = n.rect, q = n.props, inside = move && [...walk(this.sel)].includes(n), X = nx + (inside ? move[0] : 0), Y = ny + (inside ? move[1] : 0);
      x.save(); if (n.clip) { x.beginPath(); x.rect(...p.edges(...n.clip)); x.clip(); } x.globalAlpha = Math.max(0, Math.min(1, n.alpha));
      if (n.type === 'image' && nw > 0 && nh > 0) {
        const img = this.pics.get(q.texture), col = Array.isArray(q.color) ? hex(q.color) : null, pic = img && col && col !== '#ffffff' ? tinted(img, q.texture, col) : img;
        if (pic) { const uv = Array.isArray(q.uv) ? q.uv.map(Number) : null, us = Array.isArray(q.uv_size) ? q.uv_size.map(Number) : null, s = q.nineslice_size; if (uv?.every(Number.isFinite) || us?.every(Number.isFinite)) p.image(pic, X, Y, nw, nh, [...uv ?? [0, 0], ...us ?? [pic.width, pic.height]]); else if (s) p.nine(pic, Math.min(Math.max(...[].concat(s).map((v) => +v || 0)), Math.floor(Math.min(pic.width, pic.height) / 2)), X, Y, nw, nh); else if (q.tiled === true) { for (let a = 0, m = 0; a < nw && m < 60; a += pic.width, m++) for (let b = 0, l = 0; b < nh && l < 60; b += pic.height, l++) { const cw = Math.min(pic.width, nw - a), ch = Math.min(pic.height, nh - b); p.image(pic, X + a, Y + b, cw, ch, [0, 0, cw, ch]); } } else p.image(pic, X, Y, nw, nh); } else { p.rect(X, Y, nw, nh, col ? col + '99' : '#7d4fae55'); }
      } else if (n.type === 'label') p.text(this.words(q.text), X, Y, Math.max(nw, 8), { scale: +q.font_scale_factor || 1, color: Array.isArray(q.color) ? hex(q.color) : '#ffffff', align: ['left', 'center', 'right'].includes(q.text_alignment) ? q.text_alignment : /left/.test(q.anchor_from ?? '') ? 'left' : /right/.test(q.anchor_from ?? '') ? 'right' : 'center', shadow: q.shadow === true });
      else if (n.lost && !n.kids.some(shown)) { p.rect(X, Y, nw, nh, '#5b6b8c55'); x.globalAlpha = 1; box([X, Y, nw, nh], '#8fa4cc', [3, 3]); if (nh >= 8) p.text(n.name || n.lost, X + 2, Y + Math.max(1, (nh - LINE) / 2), Math.max(8, nw - 4), { max: 1, align: 'center' }); }
      x.restore();
    }
    box([0, 0, W, H], '#ffffff66', [4, 4]);
    const [, , , sx, sy] = SCREENS[this.screen]; if (this.safe && (sx || sy)) for (const b of [[0, 0, W, sy], [0, H - sy, W, sy], [0, sy, sx, H - 2 * sy], [W - sx, sy, sx, H - 2 * sy]]) p.rect(...b, '#ff4fa333');
    if (this.hover && this.hover !== this.sel) box(this.hover.rect, '#7fb0ff');
    if (this.sel?.rect) { const r = [...this.sel.rect]; if (move) { r[0] += move[0]; r[1] += move[1]; } box(r, '#000000aa', [], 3); box(r, '#4a8dff', [], 1.5); }
  }
  /** Un texto que el juego rellena se enseña con el nombre del dato. */
  words(t) { return typeof t === 'number' ? String(t) : typeof t !== 'string' ? '' : /^[#$]/.test(t) ? `[${t.slice(1)}]` : this.say(this.langs.get(this.lang)?.has(t) ? '%' + t : t); }
  point(e) { return UiDesigner.prototype.point.call(this, e); }
  /** La pieza más pequeña bajo el cursor entre las que se dibujan. */
  hit(e) { const [x, y] = this.point(e), l = (this.list ?? []).filter((n) => { const r = n.clip ? [Math.max(n.rect[0], n.clip[0]), Math.max(n.rect[1], n.clip[1]), Math.min(n.rect[0] + n.rect[2], n.clip[0] + n.clip[2]), Math.min(n.rect[1] + n.rect[3], n.clip[1] + n.clip[3])] : [n.rect[0], n.rect[1], n.rect[0] + n.rect[2], n.rect[1] + n.rect[3]]; return n !== this.tree && x >= r[0] && y >= r[1] && x <= r[2] && y <= r[3]; }); return l.findLast((n) => n.type === 'image' || n.type === 'label' || n.lost) ?? l.at(-1) ?? null; }
  down(e) {
    this.canvas.focus({ preventScroll: true }); this.canvas.setPointerCapture(e.pointerId);
    if (e.button === 1) { e.preventDefault(); this.drag = { pan: true, x: e.clientX - this.ox, y: e.clientY - this.oy }; return; } if (e.button !== 0) return;
    const p = this.point(e), r = this.sel?.rect, keep = r && this.sel !== this.tree && p[0] >= r[0] && p[1] >= r[1] && p[0] <= r[0] + r[2] && p[1] <= r[1] + r[3]; // lo elegido en el árbol se puede arrastrar aunque algo lo tape
    const n = keep ? this.sel : this.hit(e); if (n !== this.sel) this.select(n); this.drag = { p, n, again: keep ? this.hit(e) : null, by: [0, 0] };
  }
  move(e) {
    const g = this.drag; if (!g) { const n = this.list && this.hit(e); if (n !== this.hover) { this.hover = n; this.draw(); } return; }
    if (g.pan) { this.ox = e.clientX - g.x; this.oy = e.clientY - g.y; this.touched = true; this.draw(); return; }
    const p = this.point(e); if (!g.n || !this.mine(g.n)) return; g.by = [Math.round(p[0] - g.p[0]), Math.round(p[1] - g.p[1])]; if (!g.live && Math.hypot(...g.by) * this.k < 3) return; g.live = true; this.draw();
  }
  up() { const g = this.drag; this.drag = null; if (!g || g.pan) return; if (!g.live) { if (g.again && g.again !== g.n) this.select(g.again); return; } this.nudge(...g.by); this.draw(); }
  nudge(dx, dy) { const n = this.sel; if (!n || !this.mine(n) || (!dx && !dy)) return; const o = Array.isArray(n.own.offset) ? n.own.offset : Array.isArray(n.props.offset) ? n.props.offset : [0, 0], next = [shift(o[0], dx), shift(o[1], dy)]; if (typeof n.own.offset === 'string' || next.includes(null)) { toast('Su posición depende de una variable o de una animación: cámbiala en el código', 'error'); return; } this.set({ offset: next }); }
  key(e) {
    const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey, s = e.shiftKey ? 10 : 1, go = { arrowleft: [-s, 0], arrowright: [s, 0], arrowup: [0, -s], arrowdown: [0, s] }[k];
    const f = c ? { z: () => { if (e.shiftKey) this.history.redo(); else this.history.undo(); this.refresh(); }, y: () => { this.history.redo(); this.refresh(); }, d: () => this.sel && this.mine(this.sel) && this.run({ op: 'duplicate', path: this.sel.path }) }[k] : go ? () => this.nudge(...go) : k === 'delete' ? () => this.remove() : k === 'escape' ? () => this.select(null) : null;
    if (f && !this.readOnly) { e.preventDefault(); e.stopPropagation(); f(); }
  }
  remove() { if (this.sel && this.mine(this.sel) && this.sel.path.length > 1) this.run({ op: 'remove', path: this.sel.path }); }

  // ---------- Paneles ----------
  tools() {
    this.bar.replaceChildren();
    add(this.bar, h('select', { 'aria-label': 'Pantalla', title: 'Tamaño de pantalla con el que se ve', onchange: (e) => { this.screen = e.target.value; this.layout(); this.fit(); } }, Object.entries(SCREENS).map(([k, [l]]) => h('option', { value: k, selected: k === this.screen }, l))),
      button('Zona segura', () => { this.safe = !this.safe; this.tools(); this.draw(); }, { ic: 'rect', 'aria-pressed': String(!!this.safe), title: 'Marca lo que puede tapar la cámara del teléfono, los bordes del televisor o los controles' }), ...this.looks(), h('span.sep'),
      button('', () => this.zoom(0.8), { cls: 'ghost', ic: 'minus', title: 'Alejar' }), button('', () => this.fit(), { ic: 'fill', cls: 'ghost', title: 'Encuadrar' }), button('', () => this.zoom(1.25), { ic: 'plus', cls: 'ghost', title: 'Acercar' }),
      !this.readOnly && button('', () => { this.history.undo(); this.refresh(); }, { ic: 'undo', title: 'Deshacer (Ctrl+Z)' }), !this.readOnly && button('', () => { this.history.redo(); this.refresh(); }, { ic: 'redo', title: 'Rehacer (Ctrl+Y)' }));
  }
  title(n) { return n.name || n.key || 'pieza'; }
  row(n, depth) {
    const key = JSON.stringify([n.rel, n.path]), shut = this.shut.has(key);
    return [h('div.uilayer', { 'aria-current': String(n === this.sel), class: shown(n) ? '' : 'off', style: { paddingLeft: depth * 12 + 'px' } }, n.kids.length ? button('', () => { if (shut) this.shut.delete(key); else this.shut.add(key); this.panel(); }, { ic: shut ? 'next' : 'chevron', cls: 'ghost small', title: shut ? 'Desplegar' : 'Plegar', 'aria-expanded': String(!shut) }) : null, h('button', { type: 'button', title: n.key, onclick: () => this.select(n) }, icon(ICON[n.type] ?? 'rect', 14), h('span', {}, this.title(n)))), ...(shut ? [] : n.kids.flatMap((k) => this.row(k, depth + 1)))];
  }
  panel() {
    if (this.dead || !this.ui) return;
    const top = this.layers.scrollTop; fillWith(this.layers, this.tree ? this.row(this.tree, 0).slice(0, 600) : h('p.hint', {}, 'No hay ninguna pieza.')); this.layers.scrollTop = top;
    const S = this.side, at = S.scrollTop, focus = S.contains(document.activeElement) ? document.activeElement.dataset.k : null; S.replaceChildren(); if (this.sel) this.nodePanel(this.sel); else this.filePanel(); S.scrollTop = at; if (focus) S.querySelector(`[data-k="${CSS.escape(focus)}"]`)?.focus();
  }
  filePanel() {
    const l = checkUi(this.ui, this.file.rel, { texture: (t) => !!textureFile(t) });
    add(this.side, h('strong', {}, 'Interfaz (JSON UI)'), h('p.hint', {}, 'Elige una pieza en la lista o en la pantalla. Cada cambio toca solo esa propiedad: el resto del archivo, con sus comentarios, se queda igual.'),
      !this.readOnly && this.adders(null), h('strong', {}, 'Revisión'), l.length ? h('ul.uireview', {}, l.slice(0, 60).map((m) => h('li', {}, m))) : h('p.hint', {}, 'No se encontró ningún problema.'),
      h('p.hint', {}, 'Vista orientativa: lo que se hereda de las pantallas del propio juego no está en el addon y se enseña como una caja.'), h('p.hint', {}, 'Usa el JSON UI de Minecraft. Mojang lo está sustituyendo poco a poco: una versión futura del juego podría cambiar cómo se ve.'));
  }
  /** Botones para añadir una pieza dentro de otra, o suelta en el archivo. */
  adders(n) { return h('div.uialign', {}, Object.entries(NEW).map(([t, [label, value]]) => button(label, () => { const used = new Set(this.nodes.map((x) => x.name).concat([...this.ui.defs.values()].filter((d) => d.rel === this.file.rel).map((d) => d.name))); let i = 1; while (used.has(`${t}_${i}`)) i++; const name = `${t}_${i}`; if (!this.run({ op: 'add', path: n?.path ?? [], name, value: structuredClone(value) })) return; if (n) this.select(this.nodes.find((x) => x.name === name) ?? null); else { this.root = name; this.sel = null; this.text = undefined; this.refresh(); } }, { ic: 'plus', cls: 'small' }))); }
  nodePanel(n) {
    const S = this.side, can = this.mine(n), was = this.readOnly, own = n.own, val = (k) => (own[k] !== undefined ? own[k] : n.props[k]), set = (o) => this.set(o), pair = (k, a, b, def) => { const v = Array.isArray(val(k)) ? val(k) : [val(k) ?? def, val(k) ?? def]; if (typeof val(k) === 'string' && /^[$@]/.test(val(k))) return h('p.hint', {}, `${a}, ${b}: ${val(k)}`); return h('div.row', {}, this.input(a, v[0], (x) => set({ [k]: [parse(x), v[1]] })), this.input(b, v[1], (x) => set({ [k]: [v[0], parse(x)] }))); };
    add(S, h('div.row', {}, icon(ICON[n.type] ?? 'rect'), h('strong.grow', {}, this.title(n)), can && n.path.length > 2 && button('', () => this.run({ op: 'order', path: n.path, to: 'up' }), { ic: 'up', cls: 'ghost small', title: 'Subir' }), can && button('', () => this.run({ op: 'duplicate', path: n.path }), { ic: 'copy', cls: 'ghost small', title: 'Duplicar (Ctrl+D)' }), can && n.path.length > 1 && button('', () => this.remove(), { ic: 'trash', cls: 'ghost small', title: 'Eliminar (Supr)' })),
      n.bases.length > 0 && h('p.hint', {}, `Hereda de ${n.bases.join(' → ')}`), n.lost && h('p.hint', {}, `Hereda de «${n.lost}», que es del juego: aquí no se puede leer.`),
      n.rel !== this.file.rel && [h('p.hint', {}, `Está escrita en ${n.rel}.`), button('Abrir ese archivo', () => emit('open', { id: this.file.id, rel: n.rel }), { ic: 'file', cls: 'small' })], n.rel === this.file.rel && !n.owned && h('p.hint', {}, 'La usan otras piezas que la heredan: el cambio se notará en todas.'));
    this.readOnly = !can;
    if (n.type === 'label') add(S, this.input('Texto', val('text') ?? '', (v) => set({ text: v }), { area: 3 }), this.input('Tamaño de letra', val('font_scale_factor') ?? 1, (v) => set({ font_scale_factor: parse(v) })), this.pick('Alineación', val('text_alignment') ?? '', [['', 'Según el anclaje'], ['left', 'Izquierda'], ['center', 'Centro'], ['right', 'Derecha']], (v) => set({ text_alignment: v || null })), this.check('Sombra', val('shadow') === true, (v) => set({ shadow: v })));
    if (n.type === 'image') add(S, /^[$#]/.test(String(val('texture') ?? '')) ? h('p.hint', {}, `Imagen: ${val('texture')}`) : this.image('Imagen', String(val('texture') ?? ''), (v) => set({ texture: v || null })), typeof (val('nineslice_size') ?? 0) === 'number' && this.num('Borde que no se estira (nine-slice)', val('nineslice_size') ?? 0, (v) => set({ nineslice_size: v || null }), { min: 0, max: 64 }));
    if ((n.type === 'image' || n.type === 'label') && !/^[$#]/.test(String(val('color') ?? ''))) add(S, h('label.field.inline', {}, h('span', {}, 'Color'), h('input', { type: 'color', disabled: this.readOnly, value: hex(Array.isArray(n.props.color) ? n.props.color : [1, 1, 1]), onchange: (e) => set({ color: [1, 3, 5].map((i) => +(parseInt(e.target.value.slice(i, i + 2), 16) / 255).toFixed(3)) }) })));
    if (n.type === 'stack_panel') add(S, this.pick('Reparto', val('orientation') === 'horizontal' ? 'horizontal' : 'vertical', [['vertical', 'Uno debajo de otro'], ['horizontal', 'Uno al lado de otro']], (v) => set({ orientation: v })));
    if (n.type === 'grid') add(S, pair('grid_dimensions', 'Columnas', 'Filas', 1));
    add(S, pair('size', 'Ancho', 'Alto', 'default'), pair('offset', 'X', 'Y', 0), this.pick('Enganchado a', val('anchor_from') === val('anchor_to') ? val('anchor_from') ?? 'center' : 'mix', [...(val('anchor_from') !== val('anchor_to') ? [['mix', `${val('anchor_from') ?? 'center'} → ${val('anchor_to') ?? 'center'}`]] : []), ...ANCHOR_LIST], (v) => v !== 'mix' && set({ anchor_from: v, anchor_to: v })), h('p.hint', {}, 'Medidas: 20, "50%", "100% - 12px", "100%c" (lo que ocupa su contenido) o "fill" (lo que sobra).'),
      this.fold('more', 'Capa y visibilidad', false, this.input('Capa', val('layer') ?? 0, (v) => set({ layer: parse(v) })), this.input('Opacidad', val('alpha') ?? 1, (v) => set({ alpha: parse(v) })), typeof (val('visible') ?? true) === 'boolean' ? this.check('Visible', val('visible') !== false, (v) => set({ visible: v })) : h('p.hint', {}, `Visible: ${val('visible')}`)));
    this.readOnly = was;
    const rest = Object.entries(own).filter(([k]) => !['type', 'controls', 'text', 'font_scale_factor', 'text_alignment', 'shadow', 'texture', 'nineslice_size', 'color', 'orientation', 'grid_dimensions', 'size', 'offset', 'anchor_from', 'anchor_to', 'layer', 'alpha', 'visible'].includes(k));
    if (rest.length) add(S, this.fold('rest', `Otras propiedades (${rest.length})`, false, h('pre.uicode', {}, rest.map(([k, v]) => `${k}: ${JSON.stringify(v).slice(0, 300)}`).join('\n')), h('p.hint', {}, 'Se conservan tal cual. Se cambian en el código.')));
    if (can && !['label', 'image'].includes(n.type)) add(S, h('strong', {}, 'Añadir dentro'), this.adders(n));
    if (n.rel === this.file.rel) add(S, button('Ver en el código', () => this.file.find(JSON.stringify(n.key)), { ic: 'code', cls: 'small' }));
  }
  dispose() { this.dead = true; this.ro.disconnect(); this.off.forEach((f) => f()); cancelAnimationFrame(this.raf); }
}
for (const k of ['input', 'num', 'pick', 'check', 'fold', 'image']) JsonUiView.prototype[k] = UiDesigner.prototype[k];
Object.assign(JsonUiView.prototype, LOOK, { look() { this.say = sayer({ long: this.long, lang: this.langs?.get(this.lang) }); this.layout(); this.panel(); this.draw(); } });
