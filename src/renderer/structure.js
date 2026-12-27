/** Visor y editor de estructuras .mcstructure. */
import { h, button, icon, idx, lib, toast, fail, dialog, isOwn, debounce } from './core.js';
import { Scene3D, THREE } from './scene.js';
import { BlockWorld, CHUNK, isAir } from './blocks.js';
import { Structure, readNbt, toPlain, T } from '../shared/nbt.js';

const TOOLS = [
  ['look', 'eye', 'Mirar', 'Girar la cámara e inspeccionar bloques (1)'], ['place', 'plus', 'Colocar', 'Pone el bloque elegido junto a la cara señalada (2)'], ['erase', 'eraser', 'Borrar', 'Quita el bloque señalado (3)'],
  ['paint', 'swap', 'Cambiar', 'Sustituye el bloque señalado por el elegido (4)'], ['pick', 'pick', 'Copiar', 'Elige el bloque señalado (5)'], ['fill', 'fill', 'Rellenar', 'Marca dos esquinas y rellena la zona (6)'],
];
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
    this.build(host);
    this.undoBtn.disabled = this.redoBtn.disabled = true;
    this.ready = this.reload(true);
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
    const c = this.view.canvas;
    let down = null;
    c.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY, e.button]; });
    c.addEventListener('pointerup', (e) => { if (down && down[2] === 0 && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) this.click(e).catch(fail); down = null; });
    c.addEventListener('pointermove', (e) => { if (!e.buttons) this.hover(e); });
    c.addEventListener('pointerleave', () => { this.cursor.visible = false; this.view.draw(); });
    this.keys = (e) => {
      if (!host.isConnected || !host.offsetParent || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) || document.querySelector('dialog[open]')) return;
      const n = '123456'.indexOf(e.key);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); } else if (e.ctrlKey && e.key.toLowerCase() === 'y') { e.preventDefault(); this.redo(); } else if (n >= 0 && !e.ctrlKey && !this.readOnly) this.setTool(TOOLS[n][0]); else if (e.key === 'Escape') { this.corner = null; this.region.visible = false; this.view.draw(); }
    };
    addEventListener('keydown', this.keys);
  }

  setTool(id) {
    this.tool = id;
    this.corner = null;
    this.region.visible = false;
    for (const b of this.toolbar.querySelectorAll('.tool')) b.setAttribute('aria-pressed', String(b.dataset.tool === id));
    if (['place', 'paint', 'fill'].includes(id) && !this.block) this.chooseBlock().catch(fail);
    this.view.draw();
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
      this.panel();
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
      const pi = this.s.at(...c), wi = this.s.at(...c, 1);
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

  target(hit) { return this.tool === 'place' || this.tool === 'fill' ? (hit.empty ? hit.cell : this.tool === 'place' ? hit.cell.map((x, i) => x + hit.normal[i]) : hit.cell) : hit.cell; }

  hover(e) {
    const hit = this.ray(e);
    const cell = hit && !(hit.empty && !['place', 'fill'].includes(this.tool)) ? this.target(hit) : null;
    const ok = cell && this.s.inside(...cell);
    this.cursor.visible = !!ok;
    if (ok) {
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
    const cell = this.target(hit);
    if (!this.s.inside(...cell)) { if (this.tool === 'place') toast('Fuera del tamaño de la estructura. Puedes ampliarlo en «Tamaño».'); return; }
    if (this.tool === 'look') { if (!hit.empty) this.inspect(cell); return; }
    if (this.tool === 'pick') { const p = this.s.at(...cell); if (p >= 0 && !hit.empty) { const b = this.s.palette[p]; this.block = { name: b.name, states: { ...b.states } }; this.panel(); toast('Bloque elegido: ' + short(b.name)); } return; }
    if (this.tool === 'erase') { if (!hit.empty) await this.edit([[cell, 'minecraft:air', {}]]); return; }
    if (!this.block) { this.chooseBlock(); return; }
    if (this.tool === 'fill') {
      if (!this.corner) { this.corner = cell; this.showRegion(cell, cell); toast('Ahora marca la esquina opuesta. Esc para cancelar.'); return; }
      const a = this.corner;
      this.corner = null; this.region.visible = false;
      const lo = a.map((x, i) => Math.min(x, cell[i])), hi = a.map((x, i) => Math.max(x, cell[i]));
      const list = [];
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) list.push([[x, y, z], this.block.name, this.block.states]);
      await this.edit(list);
      return;
    }
    if (this.tool === 'paint' && hit.empty) return;
    await this.edit([[cell, this.block.name, this.block.states]]);
  }

  // ---------- Edición ----------
  async edit(list) {
    if (this.readOnly || !list.length) return;
    try {
      const cache = new Map(), cells = [];
      for (const [c, name, states] of list) {
        if (!cache.has(states)) cache.set(states, this.s.paletteIndex(name, states));
        cells.push([this.s.index(...c), cache.get(states)]);
      }
      const rebuilt = await this.world.prepare(this.s.palette);
      this.apply(this.record(cells), 1, rebuilt);
    } catch (e) { fail(e); }
  }

  /** Guarda el estado anterior de las celdas: capa principal, agua y datos de bloque. */
  record(cells) {
    const n = cells.length, data = this.s.blockData, second = this.s.layers[1];
    const op = { idx: new Int32Array(n), a: new Int32Array(n), b: new Int32Array(n), wa: new Int32Array(n), data: new Map() };
    cells.forEach(([i, to], k) => {
      op.idx[k] = i; op.a[k] = this.s.layers[0][i]; op.b[k] = to; op.wa[k] = second ? second[i] : -1;
      const d = data?.get(String(i));
      if (d && op.a[k] !== to) op.data.set(String(i), d);
    });
    this.undoStack.push(op);
    if (this.undoStack.length > 200) { this.undoStack.shift(); this.saved--; }
    if (this.saved > this.undoStack.length - 1) this.saved = -1;
    this.redoStack = [];
    return op;
  }

  apply(op, dir, all = false) {
    if (op.resize) { this.s.restore(dir > 0 ? op.after : op.before); this.layer = [0, this.s.size[1]]; this.changed(); this.reload(true); return; }
    const touched = new Set(), [, sy, sz] = this.s.size, second = this.s.layers[1];
    for (let k = 0; k < op.idx.length; k++) {
      const i = op.idx[k];
      this.s.layers[0][i] = dir > 0 ? op.b[k] : op.a[k];
      if (second) second[i] = dir > 0 ? (op.a[k] === op.b[k] ? op.wa[k] : -1) : op.wa[k];
      const z = i % sz, y = ((i / sz) | 0) % sy, x = (i / (sz * sy)) | 0;
      for (const [a, b, c] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) if (this.s.inside(x + a, y + b, z + c)) touched.add([x + a, y + b, z + c].map((v) => v - (v % CHUNK)).join());
    }
    for (const [k, v] of op.data) if (dir > 0) this.s.blockData.delete(k); else this.s.blockData.set(k, v);
    this.changed();
    if (all) this.reload(); else { for (const t of touched) this.chunk(...t.split(',').map(Number)); this.view.draw(); this.count(); }
  }
  undo() { const op = this.undoStack.pop(); if (op) { this.redoStack.push(op); this.apply(op, -1); } }
  redo() { const op = this.redoStack.pop(); if (op) { this.undoStack.push(op); this.apply(op, 1); } }
  get dirty() { return this.undoStack.length !== this.saved; }
  changed() { this.undoBtn.disabled = !this.undoStack.length; this.redoBtn.disabled = !this.redoStack.length; this.onDirty(this.dirty); }
  bytes() { return this.s.toBytes(); }
  markSaved() { this.saved = this.undoStack.length; this.changed(); }

  // ---------- Panel ----------
  counts() {
    const n = new Uint32Array(this.s.palette.length);
    for (const p of this.s.layers[0]) if (p >= 0) n[p]++;
    return n;
  }
  count = debounce(() => { if (!this.dead) this.panel(); }, 250);

  panel() {
    const s = this.s, n = this.counts(), top = this.side.scrollTop;
    const range = (i) => h('input', { type: 'range', min: 0, max: s.size[1], value: this.layer[i], 'aria-label': i ? 'Capa superior' : 'Capa inferior', oninput: (e) => { this.layer[i] = +e.target.value; if (this.layer[0] >= this.layer[1]) this.layer[1 - i] = i ? Math.max(0, this.layer[1] - 1) : Math.min(s.size[1], this.layer[0] + 1); out.textContent = `${this.layer[0]} – ${this.layer[1]}`; this.redraw(); } });
    const out = h('output', {}, `${this.layer[0]} – ${this.layer[1]}`);
    const rows = [...s.palette.keys()].filter((i) => n[i] && !isAir(s.palette[i].name)).sort((a, b) => n[b] - n[a]);
    this.side.replaceChildren(...[
      h('div.row', {}, h('h3', {}, 'Tamaño'), h('span.dim', {}, s.size.join(' × ')), !this.readOnly && button('Cambiar', () => this.resizeDialog(), { cls: 'small' })),
      s.entities.length ? h('div.row', {}, h('h3', {}, 'Entidades'), h('span.dim', {}, String(s.entities.length)), button('Ver', () => this.showEntities(), { cls: 'small' })) : null,
      h('h3', {}, 'Capas visibles ', out), range(0), range(1),
      !this.readOnly && h('h3', {}, 'Bloque elegido'), !this.readOnly && this.blockBox(),
      h('h3', {}, `Bloques (${rows.length})`),
      h('div.list', {}, rows.slice(0, 400).map((i) => h('div.blockrow', { title: JSON.stringify(s.palette[i].states) },
        h('button.name', { onclick: () => { this.block = { name: s.palette[i].name, states: { ...s.palette[i].states } }; this.panel(); } }, short(s.palette[i].name)), h('span.dim', {}, n[i].toLocaleString()),
        button('', () => { if (this.hidden.has(i)) this.hidden.delete(i); else this.hidden.add(i); this.panel(); this.redraw(); }, { ic: 'eye', cls: 'ghost' + (this.hidden.has(i) ? ' off' : ''), title: this.hidden.has(i) ? 'Mostrar' : 'Ocultar' }),
        !this.readOnly && button('', () => this.replaceAll(i), { ic: 'swap', cls: 'ghost', title: 'Reemplazar todos por el bloque elegido' })))),
      ...[...new Set(this.world.notes)].slice(0, 6).map((x) => h('p.hint', {}, x)),
    ].filter(Boolean));
    this.side.scrollTop = top;
  }
  redraw = debounce(() => { const [sx, sy, sz] = this.s.size; for (const g of this.chunks.values()) this.drop(g); this.chunks.clear(); for (let x = 0; x < sx; x += CHUNK) for (let y = 0; y < sy; y += CHUNK) for (let z = 0; z < sz; z += CHUNK) this.chunk(x, y, z); this.view.draw(); }, 40);

  blockBox() {
    if (!this.block) return button('Elegir bloque…', () => this.chooseBlock(), { ic: 'cube' });
    const b = this.block;
    return h('div.card', {}, h('div.row', {}, h('strong', {}, short(b.name)), button('Cambiar', () => this.chooseBlock(), { cls: 'small' })),
      Object.entries(b.states).map(([k, v]) => {
        const vals = this.stateValues?.get(k) ?? (typeof v === 'boolean' ? [false, true] : [v]);
        const opts = vals.includes(v) ? vals : [v, ...vals];
        return h('label.field.inline', {}, h('span', {}, k.replace('minecraft:', '')), h('select', { onchange: (e) => { this.block = { ...b, states: { ...b.states, [k]: opts[e.target.selectedIndex] } }; this.panel(); } }, opts.map((x) => h('option', { selected: x === v }, String(x)))));
      }));
  }

  /** Estados y valores oficiales de cada bloque. */
  async vanillaStates() {
    if (this.blockProps) return;
    const d = await lib('vanilla/metadata/vanilladata_modules/mojang-blocks.json');
    this.stateValues = new Map(d.block_properties.map((p) => [p.name, p.values.map((v) => v.value)]));
    this.blockProps = new Map(d.data_items.map((x) => [x.name, x.properties.map((p) => p.name)]));
  }

  async chooseBlock() {
    await this.vanillaStates().catch(() => {});
    const all = idx('block').filter((n) => !isAir(n) || n === 'minecraft:air');
    const name = await dialog('Elegir bloque', (close) => {
      const list = h('div.pick', { role: 'listbox' });
      const show = (q) => {
        const w = q.toLowerCase().split(/\s+/).filter(Boolean);
        const hits = all.filter((n) => w.every((x) => n.includes(x))).sort((a, b) => isOwn('block', b) - isOwn('block', a) || a.length - b.length);
        list.replaceChildren(...hits.slice(0, 150).map((n) => h('button', { role: 'option', onclick: () => close(n) }, short(n), isOwn('block', n) && h('small', {}, 'addon'))), hits.length > 150 && h('p.hint', {}, `${hits.length - 150} más: escribe para filtrar`), !hits.length && h('p.hint', {}, 'Ningún bloque coincide'));
      };
      show('');
      return [h('input', { placeholder: 'Buscar bloque…', autofocus: true, spellcheck: false, oninput: (e) => show(e.target.value), onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); list.querySelector('button')?.click(); } } }), list];
    });
    if (!name) return;
    const used = this.s.palette.find((b) => b.name === name);
    let states = used ? { ...used.states } : Object.fromEntries((this.blockProps?.get(name) ?? []).map((k) => [k, this.stateValues.get(k)?.[0]]).filter(([, v]) => v !== undefined));
    if (!used && isOwn('block', name)) states = await this.customStates(name);
    this.block = { name, states };
    if (this.tool === 'look') this.setTool('place');
    this.panel();
  }
  async customStates(name) {
    const { jsonOf } = await import('./assets.js');
    const d = (await jsonOf('block', name))?.['minecraft:block']?.description;
    const out = {};
    for (const [k, v] of Object.entries({ ...d?.properties, ...d?.states })) {
      const vals = Array.isArray(v) ? v : v?.values ? Array.from({ length: Math.min(256, v.values.max - v.values.min + 1) }, (_, i) => v.values.min + i) : [];
      if (vals.length) { out[k] = vals[0]; this.stateValues?.set(k, vals); }
    }
    const en = Object.values(d?.traits ?? {}).flatMap((t) => t?.enabled_states ?? []);
    if (en.includes('minecraft:cardinal_direction')) out['minecraft:cardinal_direction'] = 'south';
    if (en.includes('minecraft:facing_direction')) out['minecraft:facing_direction'] = 'down';
    if (en.includes('minecraft:block_face')) out['minecraft:block_face'] = 'up';
    if (en.includes('minecraft:vertical_half')) out['minecraft:vertical_half'] = 'bottom';
    return out;
  }

  async replaceAll(from) {
    if (!this.block) { await this.chooseBlock(); if (!this.block) return; }
    const cells = [], to = this.s.paletteIndex(this.block.name, this.block.states);
    if (to === from) return;
    this.s.layers[0].forEach((p, i) => { if (p === from) cells.push([i, to]); });
    if (!cells.length) return;
    await this.world.prepare(this.s.palette);
    this.apply(this.record(cells), 1, true);
    toast(`${cells.length.toLocaleString()} bloques reemplazados por ${short(this.block.name)}`);
  }

  inspect(cell) {
    const p = this.s.at(...cell), b = this.s.palette[p], i = String(this.s.index(...cell));
    const data = this.s.blockData?.get(i), w = this.s.at(...cell, 1);
    if (!b) return;
    dialog(short(b.name), () => [
      h('p.dim', {}, `Posición ${cell.join(', ')}${w >= 0 && !isAir(this.s.palette[w].name) ? ' · dentro de ' + short(this.s.palette[w].name) : ''}`),
      Object.keys(b.states).length ? h('table', {}, Object.entries(b.states).map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, String(v))))) : h('p', {}, 'Sin estados.'),
      data && h('details', {}, h('summary', {}, 'Datos del bloque (NBT)'), h('pre', {}, JSON.stringify(toPlain(data.t, data.v), null, 2).slice(0, 60000))),
    ]);
  }
  showEntities() {
    dialog('Entidades guardadas', () => this.s.entities.slice(0, 200).map((e) => h('details', {}, h('summary', {}, String(e.get('identifier')?.v ?? 'entidad')), h('pre', {}, JSON.stringify(toPlain(T.Compound, e), null, 2).slice(0, 40000)))), { wide: true });
  }

  async resizeDialog() {
    const size = await dialog('Cambiar tamaño', (close) => {
      const inputs = this.s.size.map((v) => h('input', { type: 'number', min: 1, max: 512, value: v }));
      const go = (e) => { e.preventDefault(); const v = inputs.map((i) => Math.trunc(+i.value)); if (v.every((x) => x >= 1 && x <= 512) && v[0] * v[1] * v[2] <= 2e7) close(v); else toast('Cada lado debe estar entre 1 y 512', 'error'); };
      return h('form', { onsubmit: go }, h('div.row', {}, ['X', 'Y', 'Z'].map((n, i) => h('label.field', {}, n, inputs[i]))), h('p.hint', {}, 'Lo que quede fuera se elimina. En el juego, el bloque de estructura carga hasta 64 × 384 × 64.'), h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Aplicar')));
    });
    if (!size || size.every((v, i) => v === this.s.size[i])) return;
    const before = this.s.snapshot();
    this.s.resize(size);
    const op = { resize: true, before, after: this.s.snapshot() };
    this.undoStack.push(op);
    if (this.undoStack.length > 200) { this.undoStack.shift(); this.saved--; }
    if (this.saved > this.undoStack.length - 1) this.saved = -1;
    this.redoStack = [];
    this.apply(op, 1);
  }

  dispose() { this.dead = true; removeEventListener('keydown', this.keys); this.world.dispose(); this.view.dispose(); }
}
