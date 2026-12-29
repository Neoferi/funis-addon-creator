/** Visor y editor de estructuras .mcstructure. */
import { h, button, icon, idx, lib, toast, fail, dialog, isOwn, debounce } from './core.js';
import { Scene3D, THREE } from './scene.js';
import { BlockWorld, CHUNK, isAir } from './blocks.js';
import { Structure, readNbt, blockKey } from '../shared/nbt.js';
import { makeTurn, makeBlock } from '../shared/structblock.js';
import { localPos } from '../shared/structops.js';
import { transact, applyChange, changeSize } from '../shared/structedit.js';
import { structWorld, lenient } from './structworld.js';
import { Zones, boxOf } from './structzones.js';
import { zonePanel, brushPanel, checkPanel, hideSpots } from './structtools.js';
import { blockForm, entityList } from './structforms.js';

const TOOLS = [
  ['look', 'eye', 'Mirar', 'Girar la cámara e inspeccionar bloques (1)'], ['place', 'plus', 'Colocar', 'Pone el bloque elegido junto a la cara señalada (2)'], ['erase', 'eraser', 'Borrar', 'Quita el bloque señalado (3)'],
  ['paint', 'swap', 'Cambiar', 'Sustituye el bloque señalado por el elegido (4)'], ['pick', 'pick', 'Copiar', 'Elige el bloque señalado (5)'], ['fill', 'fill', 'Rellenar', 'Marca dos esquinas y rellena la zona (6)'],
  ['select', 'select', 'Seleccionar', 'Marca dos esquinas. Con Mayús se añade otra caja (7)'], ['brush', 'pencil', 'Pincel', 'Pinta, añade, quita o suaviza arrastrando (8)'],
];
/** Lo copiado se puede pegar en otra estructura abierta. */
const clips = new Map(), MAX_UNDO = 200, UNDO_BYTES = 256 * 1024 * 1024;
const short = (n) => n.replace(/^minecraft:/, '');

export class StructureEditor {
  constructor(host, bytes, { onDirty, readOnly = false }) {
    this.onDirty = onDirty;
    this.readOnly = readOnly;
    this.s = new Structure(readNbt(bytes));
    this.undoStack = []; this.redoStack = []; this.saved = 0;
    this.tool = 'look';
    this.world = new BlockWorld();
    this.chunks = new Map();
    this.layer = [0, this.s.size[1]];
    this.hidden = new Set();
    this.brush = { mode: 'paint', radius: 2, shape: 'sphere', density: 1, surface: true };
    this.forms = {}; this.queue = Promise.resolve();
    this.build(host);
    this.undoBtn.disabled = this.redoBtn.disabled = true;
    this.ready = this.reload(true);
    structWorld().then((w) => { this.values = w.blocks; }).catch(fail);
  }

  build(host) {
    this.toolbar = h('div.tools', { role: 'toolbar', 'aria-label': 'Herramientas' }, TOOLS.filter(([id]) => !this.readOnly || id === 'look').map(([id, ic, label, title]) => h('button.tool', { title, 'aria-pressed': String(id === this.tool), data: { tool: id }, onclick: () => this.setTool(id) }, icon(ic, 18), h('span', {}, label))),
      h('span.sep'), this.undoBtn = button('', () => this.undo(), { ic: 'undo', title: 'Deshacer (Ctrl+Z)' }), this.redoBtn = button('', () => this.redo(), { ic: 'redo', title: 'Rehacer (Ctrl+Y)' }));
    this.stage = h('div.stage');
    this.status = h('div.overlay', { 'aria-live': 'polite' });
    this.stage.append(this.status);
    this.side = h('div.side.wide');
    host.append(this.toolbar, this.stage, this.side);
    this.view = new Scene3D(this.stage);
    this.root = new THREE.Group();
    this.cursor = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 1.01, 1.01)), new THREE.LineBasicMaterial({ color: 0xffd400 }));
    this.cursor.visible = false;
    this.region = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0x4d9fff }));
    this.region.visible = false;
    this.view.scene.add(this.root, this.cursor, this.region);
    this.zones = new Zones(this.view, { size: () => this.s.size, onChange: () => { this.clampZones(); this.panel(); }, onDrag: () => this.showZone(this.zones) });
    this.ghostZone = new Zones(this.view, { moveOnly: true, color: 0xffa53d, onChange: () => this.panel(), onDrag: (_, z) => { this.moveGhost(z.lo); this.showZone(this.ghostZone); } });
    this.ball = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(1, 1)), new THREE.LineBasicMaterial({ color: 0xffd400, transparent: true, opacity: 0.55 }));
    this.ball.visible = false; this.view.scene.add(this.ball);
    const c = this.view.canvas, zone = () => (this.ghost ? this.ghostZone : this.zones);
    let down = null, own = false;
    // Antes que la cámara: arrastrar un tirador o pintar no debe girar la vista
    c.addEventListener('pointerdown', (e) => { if (e.button) return; own = zone().down(e) || this.startStroke(e); if (own) { this.view.controls.enabled = false; c.setPointerCapture(e.pointerId); } }, { capture: true });
    c.addEventListener('pointerdown', (e) => { down = own ? null : [e.clientX, e.clientY, e.button]; });
    const end = () => { own = false; this.view.controls.enabled = true; if (!zone().up()) this.endStroke(); };
    c.addEventListener('pointercancel', end);
    c.addEventListener('pointerup', (e) => { if (own) { end(); return; } if (down && down[2] === 0 && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) this.click(e).catch(fail); down = null; });
    c.addEventListener('pointermove', (e) => { if (own) { if (!zone().move(e)) this.moveStroke(e); } else if (!e.buttons) { if (zone().hover(e)) this.cursor.visible = this.ball.visible = false; else this.hover(e); } });
    c.addEventListener('pointerleave', () => { this.cursor.visible = this.ball.visible = false; this.view.draw(); });
    host.dataset.keys = 'structure';
    this.keys = (e) => {
      if (!host.isConnected || !host.offsetParent || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) || document.querySelector('dialog[open]')) return;
      const n = '12345678'.indexOf(e.key), k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, step = { arrowleft: [-1, 0, 0], arrowright: [1, 0, 0], arrowup: [0, 0, -1], arrowdown: [0, 0, 1], pageup: [0, 1, 0], pagedown: [0, -1, 0] }[k];
      const back = () => { if (hideSpots(this)) return; if (this.corner) { this.corner = null; this.region.visible = false; this.view.draw(); } else this.zones.clear(); };
      let act = null;
      if (ctrl && k === 'z') act = () => (e.shiftKey ? this.redo() : this.undo());
      else if (ctrl && k === 'y') act = () => this.redo();
      else if (this.readOnly) act = null;
      else if (this.ghost) act = ctrl ? null : { enter: () => this.dropGhost(), escape: () => this.endGhost(), r: () => this.turnGhost(e.shiftKey ? -90 : 90), m: () => this.turnGhost(0, true) }[k] ?? (step && (() => this.nudge(step)));
      else if (ctrl) act = { a: () => this.zones.set([{ lo: [0, 0, 0], hi: this.s.size.map((v) => v - 1) }]), c: () => this.copy(), x: () => this.copy(true), v: () => this.paste() }[k];
      else if (n >= 0) act = () => this.setTool(TOOLS[n][0]);
      else if (k === 'escape') act = back;
      else if (k === 'delete' && this.zones.box) act = () => this.onZones((z) => ({ op: 'clear', ...z }));
      else if (step && this.zones.box) act = () => this.nudge(step);
      if (act) { e.preventDefault(); Promise.resolve(act()).catch(fail); }
    };
    addEventListener('keydown', this.keys);
  }

  setTool(id) {
    this.endStroke();
    this.tool = id;
    this.corner = null;
    this.region.visible = false;
    for (const b of this.toolbar.querySelectorAll('.tool')) b.setAttribute('aria-pressed', String(b.dataset.tool === id));
    if (['place', 'paint', 'fill'].includes(id) && !this.block) this.chooseBlock().catch(fail);
    this.ball.visible = false;
    this.panel(); this.view.draw();
  }

  // ---------- Mallas ----------
  async reload(fit = false) {
    this.status.textContent = 'Preparando bloques…';
    try {
      const pal = this.s.palette;
      // La paleta puede listar bloques que ya no aparecen; se preparan todos para poder editarlos
      await this.world.prepare(pal);
      if (this.dead) return;
      for (const g of this.chunks.values()) this.drop(g);
      this.chunks.clear();
      const [sx, sy, sz] = this.s.size;
      const list = [];
      for (let x = 0; x < sx; x += CHUNK) for (let y = 0; y < sy; y += CHUNK) for (let z = 0; z < sz; z += CHUNK) list.push([x, y, z]);
      if (this.frame) { this.view.scene.remove(this.frame); this.frame.geometry.dispose(); this.frame.material.dispose(); }
      this.frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(sx, sy, sz)), new THREE.LineBasicMaterial({ color: 0x3a4352 }));
      this.frame.position.set(sx / 2, sy / 2, sz / 2);
      this.view.scene.add(this.frame);
      if (fit) this.view.fit(new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(sx, sy, sz)), [1, 0.8, 1.3]);
      this.panel(); this.drawEntities();
      const job = (this.job = {});
      let t = performance.now();
      for (let i = 0; i < list.length; i++) {
        this.chunk(...list[i]);
        // Cede el paso a la interfaz cada 12 ms en estructuras grandes
        if (performance.now() - t > 12) { this.status.textContent = `Dibujando ${Math.round((i / list.length) * 100)} %`; this.view.draw(); await new Promise((r) => setTimeout(r)); if (this.dead || this.job !== job) return; t = performance.now(); }
      }
      this.status.textContent = '';
      this.view.draw();
    } catch (e) { this.status.textContent = 'No se pudo mostrar la estructura: ' + e.message; }
  }
  drop(g) { this.root.remove(g); g.children.forEach((m) => m.geometry.dispose()); }

  chunk(x, y, z) {
    const key = `${x},${y},${z}`, old = this.chunks.get(key);
    if (old) { this.drop(old); this.chunks.delete(key); }
    const [lo, hi] = this.layer, s = this.s;
    const at = (a, b, c, l) => { if (b < lo || b >= hi) return -1; const p = s.at(a, b, c, l); return p >= 0 && this.hidden.has(p) ? -1 : p; };
    const g = this.world.mesh(s.palette, at, [x, Math.max(y, lo), z], [Math.min(x + CHUNK, s.size[0]), Math.min(y + CHUNK, s.size[1], hi), Math.min(z + CHUNK, s.size[2])]);
    if (g) { this.root.add(g); this.chunks.set(key, g); }
  }

  // ---------- Puntero ----------
  /** Recorre la cuadrícula en línea recta hasta el primer bloque visible. */
  ray(e) {
    const r = this.view.canvas.getBoundingClientRect();
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.view.camera);
    const { origin: o, direction: d } = rc.ray, [sx] = this.s.size, sz = this.s.size[2], [lo, hi] = this.layer;
    const bounds = new THREE.Box3(new THREE.Vector3(0, lo, 0), new THREE.Vector3(sx, hi, sz));
    const start = bounds.containsPoint(o) ? o.clone() : rc.ray.intersectBox(bounds, new THREE.Vector3());
    if (!start) return null;
    start.addScaledVector(d, 1e-4);
    const p = [start.x, start.y, start.z], v = [d.x, d.y, d.z], c = p.map(Math.floor), step = v.map(Math.sign);
    const next = c.map((x, i) => (v[i] ? ((x + (step[i] > 0 ? 1 : 0)) - p[i]) / v[i] : Infinity)), delta = v.map((x) => (x ? Math.abs(1 / x) : Infinity));
    let axis = -1;
    const inside = () => c[0] >= 0 && c[0] < sx && c[1] >= lo && c[1] < hi && c[2] >= 0 && c[2] < sz;
    let last = null;
    for (let i = 0; i < 4096 && inside(); i++) {
      const pi = this.stroke ? this.stroke.was[this.s.index(...c)] : this.s.at(...c), wi = this.s.at(...c, 1); // durante un trazo cuenta lo que había al empezar
      if ((pi >= 0 && !isAir(this.s.palette[pi].name) && !this.hidden.has(pi)) || (wi >= 0 && !isAir(this.s.palette[wi].name))) {
        const n = [0, 0, 0];
        if (axis >= 0) n[axis] = -step[axis]; else { const q = p.map((x, k) => [Math.min(x - Math.floor(x), Math.ceil(x) - x), k]).sort((a, b) => a[0] - b[0])[0][1]; n[q] = -step[q]; }
        return { cell: [...c], normal: n };
      }
      last = [...c];
      axis = next.indexOf(Math.min(...next));
      c[axis] += step[axis];
      next[axis] += delta[axis];
    }
    // Sin bloque: se usa el fondo de la caja para poder construir desde cero
    return last ? { cell: last, normal: [0, 0, 0], empty: true } : null;
  }

  target(hit) { return ['place', 'fill', 'select'].includes(this.tool) ? (hit.empty ? hit.cell : this.tool === 'place' ? hit.cell.map((x, i) => x + hit.normal[i]) : hit.cell) : hit.cell; }

  hover(e) {
    const hit = this.ray(e);
    const cell = hit && !(hit.empty && !['place', 'fill', 'select', 'brush'].includes(this.tool)) ? this.target(hit) : null;
    const ok = cell && this.s.inside(...cell);
    const brush = this.tool === 'brush' && !this.ghost;
    this.cursor.visible = !!ok && !brush; this.ball.visible = !!ok && brush;
    if (ok) {
      if (brush) { const q = this.brush.radius + 0.5; this.ball.position.set(...cell.map((v) => v + 0.5)); this.ball.scale.set(q, this.brush.shape === 'disc' ? 0.5 : q, q); }
      this.cursor.position.set(cell[0] + 0.5, cell[1] + 0.5, cell[2] + 0.5);
      const p = this.s.at(...(hit.empty ? cell : hit.cell));
      this.status.textContent = `${cell.join(', ')}${p >= 0 ? ' · ' + short(this.s.palette[p].name) : ''}`;
      if (this.corner) this.showRegion(this.corner, cell);
    }
    this.view.draw();
  }
  showRegion(a, b) {
    const lo = a.map((x, i) => Math.min(x, b[i])), hi = a.map((x, i) => Math.max(x, b[i]) + 1);
    this.region.visible = true;
    this.region.position.set(...lo.map((x, i) => (x + hi[i]) / 2));
    this.region.scale.set(...lo.map((x, i) => hi[i] - x + 0.02));
  }

  async click(e) {
    const hit = this.ray(e);
    if (!hit) return;
    if (this.ghost) { this.placeGhost(hit.empty ? hit.cell : hit.cell.map((v, i) => v + hit.normal[i])); return; }
    const cell = this.target(hit);
    if (this.tool === 'brush') return;
    if (this.tool === 'select') {
      if (!this.corner) { this.corner = cell; this.more = e.shiftKey; this.showRegion(cell, cell); } else { const z = boxOf(this.corner, cell); this.corner = null; this.region.visible = false; this.zones.add(z, this.more || e.shiftKey); }
      this.view.draw(); return;
    }
    if (!this.s.inside(...cell)) { if (this.tool === 'place') toast('Fuera del tamaño de la estructura. Puedes ampliarlo en «Tamaño».'); return; }
    if (this.tool === 'look') { if (!hit.empty) blockForm(this, cell).catch(fail); return; }
    if (this.tool === 'pick') { const p = this.s.at(...cell); if (p >= 0 && !hit.empty) { const b = this.s.palette[p]; this.block = { name: b.name, states: { ...b.states } }; this.panel(); toast('Bloque elegido: ' + short(b.name)); } return; }
    if (this.tool === 'erase') { if (!hit.empty) await this.run([{ op: 'set', at: cell, block: 'minecraft:air' }]); return; }
    if (!this.block) { this.chooseBlock(); return; }
    if (this.tool === 'fill') {
      if (!this.corner) { this.corner = cell; this.showRegion(cell, cell); toast('Ahora marca la esquina opuesta. Esc para cancelar.'); return; }
      const a = this.corner;
      this.corner = null; this.region.visible = false;
      await this.run([{ op: 'fill', from: a, to: cell, block: this.block }]);
      return;
    }
    if (this.tool === 'paint' && hit.empty) return;
    await this.run([{ op: 'set', at: cell, block: this.block }]);
  }

  // ---------- Edición ----------
  /** Aplica operaciones, las mismas que usa Claude. Se deshacen juntas. */
  run(ops, { label = '', join = null } = {}) {
    const go = async () => {
      if (this.readOnly || this.dead || !ops.length) return null;
      const w = await structWorld(), opt = { blocks: lenient(w.blocks, this.s.palette), own: w.own, known: w.known, clips }; let r;
      try { r = transact(this.s, ops, opt); } catch (e) { throw new Error(e.cause?.message ?? e.message); }
      if (!r.change) return r;
      if (join) { if (!join.list.length) this.push(join); join.list.push(r.change); } else this.push({ label, list: [r.change] });
      await this.show(r.change);
      return r;
    };
    return (this.queue = this.queue.catch(() => {}).then(go));
  }
  push(op) {
    this.trial = null;
    this.undoStack.push(op);
    let all = 0, i = this.undoStack.length;
    while (i > 0 && (all += this.undoStack[i - 1].list.reduce((n, c) => n + changeSize(c), 0)) < UNDO_BYTES) i--;
    const cut = Math.max(this.undoStack.length - MAX_UNDO, Math.min(i, this.undoStack.length - 1));
    if (cut > 0) { this.undoStack.splice(0, cut); this.saved = this.saved < cut ? -1 : this.saved - cut; }
    if (this.saved > this.undoStack.length - 1) this.saved = -1;
    this.redoStack = [];
  }
  /** Redibuja solo lo que cambió. */
  async show(c) {
    this.changed();
    if (c.full) { this.layer = [0, this.s.size[1]]; this.clampZones(); await this.reload(true); return; }
    if (c.ents) this.drawEntities();
    const rebuilt = await this.world.prepare(this.s.palette);
    if (rebuilt || c.idx.length > 60000) { await this.reload(); return; }
    const touched = new Set(), [, sy, sz] = this.s.size;
    for (const i of c.idx) {
      const z = i % sz, y = ((i / sz) | 0) % sy, x = (i / (sz * sy)) | 0;
      for (const [a, b, d] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) if (this.s.inside(x + a, y + b, z + d)) touched.add([x + a, y + b, z + d].map((v) => v - (v % CHUNK)).join());
    }
    for (const t of touched) this.chunk(...t.split(',').map(Number));
    this.view.draw(); this.count();
  }
  step(from, to, dir) {
    return (this.queue = this.queue.catch(() => {}).then(async () => {
      const op = from.pop(); if (!op) return;
      to.push(op); this.trial = null;
      const few = op.list.length < 40;
      for (const c of dir > 0 ? op.list : [...op.list].reverse()) { applyChange(this.s, c, dir); if (few) await this.show(c); }
      if (!few) { this.changed(); await this.reload(); }
      this.panel();
    }));
  }
  undo() { return this.step(this.undoStack, this.redoStack, -1); }
  redo() { return this.step(this.redoStack, this.undoStack, 1); }
  get dirty() { return this.undoStack.length !== this.saved; }
  changed() { this.undoBtn.disabled = !this.undoStack.length; this.redoBtn.disabled = !this.redoStack.length; this.onDirty(this.dirty); }
  bytes() { return this.s.toBytes(); }
  markSaved() { this.saved = this.undoStack.length; this.trial = null; this.changed(); }

  // ---------- Selección, copiar y pegar ----------
  clampZones() { const m = this.s.size; for (const z of this.zones.list) { z.lo = z.lo.map((v, i) => Math.max(0, Math.min(m[i] - 1, v))); z.hi = z.hi.map((v, i) => Math.max(z.lo[i], Math.min(m[i] - 1, v))); } this.zones.draw(); }
  showZone(z) { const b = z.box; if (b) this.status.textContent = `${b.lo.join(', ')} → ${b.hi.join(', ')} · ${b.lo.map((v, i) => b.hi[i] - v + 1).join(' × ')}`; }
  /** Aplica una operación a cada caja; make recibe { from, to }. Sin cajas, a toda la estructura. */
  onZones(make, opt) { const l = this.zones.list.length ? this.zones.ranges() : [{ from: [0, 0, 0], to: this.s.size.map((v) => v - 1) }]; return this.run(l.flatMap(make), opt); }
  nudge(d) {
    const z = this.ghost ? this.ghostZone : this.zones, b = z.box; if (!b) return;
    z.shift(d);
    if (this.ghost) this.moveGhost(b.lo);
    z.draw(); z.onChange(); this.showZone(z);
  }
  async copy(cut = false) {
    if (!this.zones.list.length) { toast('Marca antes una zona con «Seleccionar».'); return; }
    const boxes = this.zones.ranges();
    await this.run([{ op: 'copy', boxes, name: 'portapapeles' }, ...(cut ? boxes.map((z) => ({ op: 'clear', ...z })) : [])], { label: 'Cortar' });
    const size = clips.get('portapapeles').size.join(' × ');
    toast(cut ? `Cortado: ${size}. Ctrl+V para pegar, también en otra estructura.` : `Copiado: ${size}. Ctrl+V para pegar, también en otra estructura.`); this.panel();
  }
  async paste() { const c = clips.get('portapapeles'); if (!c) { toast('No hay nada copiado.'); return; } await this.startGhost(c, this.zones.box?.lo ?? [0, 0, 0]); }
  get canPaste() { return clips.has('portapapeles'); }
  /** Enseña un trozo sin colocarlo todavía. */
  async startGhost(clip, at) { this.endGhost(); this.ghost = { clip, at: [...at], degrees: 0, mirror: null, air: true, grow: true }; this.zones.locked = true; await this.buildGhost(); this.view.canvas.focus({ preventScroll: true }); }
  async buildGhost() {
    const g = this.ghost, c = g.clip.turn(makeTurn(g.degrees, g.mirror)), pal = c.blocks.map((b) => ({ name: b.name, states: b.states, key: blockKey(b.name, b.states) }));
    if (await this.world.prepare(pal)) await this.reload();
    if (this.ghost !== g || this.dead) return;
    this.dropMesh();
    const [sx, sy, sz] = c.size, group = (this.ghostMesh = new THREE.Group());
    const at = (x, y, z, l) => (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz ? -1 : c.layers[l ? 1 : 0][(x * sy + y) * sz + z]);
    for (let x = 0; x < sx; x += CHUNK) for (let y = 0; y < sy; y += CHUNK) for (let z = 0; z < sz; z += CHUNK) { const m = this.world.mesh(pal, at, [x, y, z], [Math.min(x + CHUNK, sx), Math.min(y + CHUNK, sy), Math.min(z + CHUNK, sz)]); if (m) group.add(m); }
    g.size = c.size; this.view.scene.add(group); this.moveGhost(g.at);
    this.ghostZone.set([{ lo: g.at, hi: g.at.map((v, i) => v + c.size[i] - 1) }]);
  }
  dropMesh() { if (this.ghostMesh) { this.view.scene.remove(this.ghostMesh); this.ghostMesh.traverse((o) => o.geometry?.dispose()); this.ghostMesh = null; } }
  moveGhost(at) { this.ghost.at = [...at]; this.ghostMesh?.position.set(...at.map((v) => v + 0.002)); this.view.draw(); }
  placeGhost(cell) { const g = this.ghost, at = [cell[0] - Math.floor(g.size[0] / 2), cell[1], cell[2] - Math.floor(g.size[2] / 2)]; this.moveGhost(at); this.ghostZone.set([{ lo: at, hi: at.map((v, i) => v + g.size[i] - 1) }]); this.showZone(this.ghostZone); }
  async turnGhost(deg, flip = false) { const g = this.ghost; if (!g) return; if (flip) g.mirror = g.mirror ? null : 'x'; g.degrees = (g.degrees + deg + 360) % 360; await this.buildGhost(); }
  endGhost() { this.ghost = null; this.dropMesh(); this.zones.locked = false; this.ghostZone.clear(); this.view.draw(); this.panel(); }
  async dropGhost() {
    const g = this.ghost; if (!g) return;
    const ops = [], size = this.s.size; let at = g.at;
    clips.set('pegar', g.clip);
    if (g.grow) {
      const lo = at.map((v) => Math.min(0, v)), big = size.map((v, i) => Math.max(v, at[i] + g.size[i]) - lo[i]);
      if (big.some((v, i) => v !== size[i])) ops.push({ op: 'resize', size: big, offset: lo.map((v) => -v), fill: 'air' });
      at = at.map((v, i) => v - lo[i]);
    }
    ops.push({ op: 'paste', name: 'pegar', at, degrees: g.degrees, ...(g.mirror ? { mirror: g.mirror } : {}), skip_air: !g.air });
    const r = await this.run(ops, { label: 'Pegar' });
    for (const n of r?.notes ?? []) toast(n);
    this.endGhost(); this.zones.set([{ lo: at, hi: at.map((v, i) => v + g.size[i] - 1) }]); this.clampZones();
  }

  // ---------- Pincel ----------
  startStroke(e) {
    if (this.tool !== 'brush' || this.readOnly || this.ghost) return false;
    const b = this.brush, hit = this.ray(e);
    if (!hit || (hit.empty && b.mode !== 'place')) return false;
    if ((b.mode === 'paint' || b.mode === 'place') && !b.blocks?.length && !this.block) { this.chooseBlock().catch(fail); return false; }
    this.stroke = { was: this.s.layers[0].slice(), op: { label: 'Pincel', list: [] }, todo: [], last: null };
    this.moveStroke(e);
    return true;
  }
  moveStroke(e) {
    const k = this.stroke, hit = k && this.ray(e); if (!hit) return;
    const c = this.brush.mode === 'place' && !hit.empty ? hit.cell.map((v, i) => v + hit.normal[i]) : hit.cell;
    if (k.last?.join() === c.join()) return;
    const a = k.last ?? c, n = Math.max(1, ...c.map((v, i) => Math.abs(v - a[i])));
    // Un salto grande es otro sitio de la vista, no una línea
    for (let i = n > 24 || !k.last ? n : 1; i <= n; i++) k.todo.push(a.map((v, j) => Math.round(v + ((c[j] - v) * i) / n)));
    k.last = c; this.ball.position.set(...c.map((v) => v + 0.5)); this.view.draw(); this.flush(k);
  }
  flush(k) {
    if (k.busy || !k.todo.length) return;
    const points = k.todo.splice(0), b = this.brush; k.busy = true;
    this.run([{ op: 'brush', points, radius: b.radius, shape: b.shape, mode: b.mode, density: b.density, surface: b.surface, block: b.blocks?.length ? b.blocks : this.block, seed: (Math.random() * 1e9) | 0 }], { join: k.op }).catch(fail).finally(() => { k.busy = false; this.flush(k); });
  }
  endStroke() { this.stroke = null; }

  // ---------- Panel ----------
  counts() {
    const n = new Uint32Array(this.s.palette.length);
    for (const p of this.s.layers[0]) if (p >= 0) n[p]++;
    return n;
  }
  count = debounce(() => { if (!this.dead) this.panel(); }, 250);

  panel() {
    if (this.dead || !this.ghostZone) return;
    const s = this.s, n = this.counts(), top = this.side.scrollTop;
    const range = (i) => h('input', { type: 'range', min: 0, max: s.size[1], value: this.layer[i], 'aria-label': i ? 'Capa superior' : 'Capa inferior', oninput: (e) => { this.layer[i] = +e.target.value; if (this.layer[0] >= this.layer[1]) this.layer[1 - i] = i ? Math.max(0, this.layer[1] - 1) : Math.min(s.size[1], this.layer[0] + 1); out.textContent = `${this.layer[0]} – ${this.layer[1]}`; this.redraw(); } });
    const out = h('output', {}, `${this.layer[0]} – ${this.layer[1]}`);
    const rows = [...s.palette.keys()].filter((i) => n[i] && !isAir(s.palette[i].name)).sort((a, b) => n[b] - n[a]);
    this.side.replaceChildren(...[
      h('div.row', {}, h('h3', {}, 'Tamaño'), h('span.dim', {}, s.size.join(' × ')), !this.readOnly && button('Cambiar', () => this.resizeDialog(), { cls: 'small' })),
      s.entities.length || !this.readOnly ? h('div.row', {}, h('h3', {}, 'Entidades'), h('span.dim', {}, String(s.entities.length)), button('Ver', () => entityList(this), { cls: 'small' })) : null,
      !this.readOnly && zonePanel(this), !this.readOnly && this.tool === 'brush' && brushPanel(this),
      h('div.row', {}, h('h3', {}, 'Capas visibles ', out), button('', () => this.oneLayer(-1), { ic: 'minus', cls: 'ghost', title: 'Ver solo una capa, bajando' }), button('', () => this.oneLayer(1), { ic: 'plus', cls: 'ghost', title: 'Ver solo una capa, subiendo' }), button('Todas', () => { this.layer = [0, s.size[1]]; this.panel(); this.redraw(); }, { cls: 'small' })), range(0), range(1),
      !this.readOnly && h('h3', {}, 'Bloque elegido'), !this.readOnly && this.blockBox(),
      checkPanel(this),
      h('h3', {}, `Bloques (${rows.length})`),
      h('div.list', {}, rows.slice(0, 400).map((i) => h('div.blockrow', { title: JSON.stringify(s.palette[i].states) },
        h('button.name', { onclick: () => { this.block = { name: s.palette[i].name, states: { ...s.palette[i].states } }; this.panel(); } }, short(s.palette[i].name)), h('span.dim', {}, n[i].toLocaleString()),
        button('', () => { if (this.hidden.has(i)) this.hidden.delete(i); else this.hidden.add(i); this.panel(); this.redraw(); }, { ic: 'eye', cls: 'ghost' + (this.hidden.has(i) ? ' off' : ''), title: this.hidden.has(i) ? 'Mostrar' : 'Ocultar' }),
        !this.readOnly && button('', () => this.replaceAll(i), { ic: 'swap', cls: 'ghost', title: 'Reemplazar todos por el bloque elegido' })))),
      ...[...new Set(this.world.notes)].slice(0, 6).map((x) => h('p.hint', {}, x)),
    ].filter(Boolean));
    this.side.scrollTop = top;
  }
  oneLayer(d) { const [a, b] = this.layer, y = b - a === 1 ? Math.max(0, Math.min(this.s.size[1] - 1, a + d)) : d > 0 ? a : b - 1; this.layer = [y, y + 1]; this.panel(); this.redraw(); }
  redraw = debounce(() => { const [sx, sy, sz] = this.s.size; for (const g of this.chunks.values()) this.drop(g); this.chunks.clear(); for (let x = 0; x < sx; x += CHUNK) for (let y = 0; y < sy; y += CHUNK) for (let z = 0; z < sz; z += CHUNK) this.chunk(x, y, z); this.view.draw(); }, 40);

  blockBox() {
    if (!this.block) return button('Elegir bloque…', () => this.chooseBlock(), { ic: 'cube' });
    const b = this.block;
    return h('div.card', {}, h('div.row', {}, h('strong', {}, short(b.name)), button('Cambiar', () => this.chooseBlock(), { cls: 'small' })),
      Object.entries(b.states).map(([k, v]) => {
        const vals = this.values?.get(b.name)?.[k] ?? (typeof v === 'boolean' ? [false, true] : [v]);
        const opts = vals.includes(v) ? vals : [v, ...vals];
        return h('label.field.inline', {}, h('span', {}, k.replace('minecraft:', '')), h('select', { onchange: (e) => { this.block = { ...b, states: { ...b.states, [k]: opts[e.target.selectedIndex] } }; this.panel(); } }, opts.map((x) => h('option', { selected: x === v }, String(x)))));
      }));
  }

  async chooseBlock() {
    const name = await this.askBlock(); if (!name) return;
    this.block = await this.withStates(name);
    if (this.tool === 'look') this.setTool('place');
    this.panel();
  }
  /** Un bloque con los estados que ya usa la estructura o, si no, los normales. */
  async withStates(name) {
    const used = this.s.palette.find((b) => b.name === name), { blocks } = await structWorld();
    this.values = blocks;
    return used ? { name, states: { ...used.states } } : makeBlock(name, blocks?.has(name) ? blocks : null);
  }
  /** Pide un bloque y devuelve su nombre. */
  askBlock() {
    const all = idx('block').filter((n) => !isAir(n) || n === 'minecraft:air');
    return dialog('Elegir bloque', (close) => {
      const list = h('div.pick', { role: 'listbox' });
      const show = (q) => {
        const w = q.toLowerCase().split(/\s+/).filter(Boolean);
        const hits = all.filter((n) => w.every((x) => n.includes(x))).sort((a, b) => isOwn('block', b) - isOwn('block', a) || a.length - b.length);
        list.replaceChildren(...hits.slice(0, 150).map((n) => h('button', { role: 'option', onclick: () => close(n) }, short(n), isOwn('block', n) && h('small', {}, 'addon'))), hits.length > 150 && h('p.hint', {}, `${hits.length - 150} más: escribe para filtrar`), !hits.length && h('p.hint', {}, 'Ningún bloque coincide'));
      };
      show('');
      return [h('input', { placeholder: 'Buscar bloque…', autofocus: true, spellcheck: false, oninput: (e) => show(e.target.value), onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); list.querySelector('button')?.click(); } } }), list];
    });
  }
  async replaceAll(from) {
    if (!this.block) { await this.chooseBlock(); if (!this.block) return; }
    const b = this.s.palette[from], n = this.counts()[from];
    if (blockKey(b.name, b.states) === blockKey(this.block.name, this.block.states)) return;
    if (await this.run([{ op: 'replace', find: { name: b.name, states: b.states }, block: this.block }])) toast(`${n.toLocaleString()} bloques reemplazados por ${short(this.block.name)}`);
  }
  /** Lleva la cámara a una casilla y la señala. */
  goTo(cell) {
    const p = new THREE.Vector3(...cell.map((v) => v + 0.5)), d = this.view.camera.position.clone().sub(this.view.controls.target).setLength(12);
    this.view.controls.target.copy(p); this.view.camera.position.copy(p).add(d); this.view.controls.update();
    this.cursor.position.copy(p); this.cursor.visible = true; this.view.draw();
  }
  dropEntities() { if (this.ents) { this.view.scene.remove(this.ents); this.ents.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.ents = null; } }
  drawEntities() {
    this.dropEntities(); this.ents = new THREE.Group(); this.view.scene.add(this.ents);
    for (const e of this.s.entities.slice(0, 2000)) {
      const p = localPos(this.s, e); if (!p) continue;
      const hue = [...String(e.get('identifier')?.v)].reduce((q, c) => (q * 31 + c.charCodeAt(0)) % 360, 7), m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.4, 0.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(`hsl(${hue}, 70%, 60%)`), transparent: true, opacity: 0.75 }));
      m.position.set(p[0], p[1] + 0.7, p[2]); this.ents.add(m);
    }
    this.view.draw();
  }

  async resizeDialog() {
    const size = await dialog('Cambiar tamaño', (close) => {
      const inputs = this.s.size.map((v) => h('input', { type: 'number', min: 1, max: 512, value: v }));
      const go = (e) => { e.preventDefault(); const v = inputs.map((i) => Math.trunc(+i.value)); if (v.every((x) => x >= 1 && x <= 512) && v[0] * v[1] * v[2] <= 2e7) close(v); else toast('Cada lado debe estar entre 1 y 512', 'error'); };
      return h('form', { onsubmit: go }, h('div.row', {}, ['X', 'Y', 'Z'].map((n, i) => h('label.field', {}, n, inputs[i]))), h('p.hint', {}, 'Lo que quede fuera se elimina. En el juego, el bloque de estructura carga hasta 64 × 384 × 64.'), h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Aplicar')));
    });
    if (!size || size.every((v, i) => v === this.s.size[i])) return;
    await this.run([{ op: 'resize', size, fill: 'air', allow_loss: true }]);
  }

  dispose() {
    this.endStroke(); hideSpots(this); this.dropMesh(); this.dropEntities(); this.zones.dispose(); this.ghostZone.dispose(); this.ball.geometry.dispose(); this.ball.material.dispose();
    this.dead = true; removeEventListener('keydown', this.keys); this.world.dispose(); this.view.dispose(); }
}
