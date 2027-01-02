/** Lo que acompaña a un modelo sin ir en el addon: grupos, piezas bloqueadas, colores, cámaras e imágenes de referencia. */
import { h, api, button, icon, state, prompt, menu, toast, fail, readText } from './core.js';
import { THREE } from './scene.js';
import { refresh } from './explorer.js';
import { tryJsonc } from '../shared/jsonc.js';
import { encodePng, decodePng } from '../shared/image.js';
import * as G from '../shared/geo.js';
import { toItems } from '../shared/visible.js';
import { readWork, printWork, emptyWork, isEmpty, workPath, itemsOf, piecesOf, renameWork } from '../shared/workfile.js';

const enc = new TextEncoder(), D = Math.PI / 180;
export const PIECE_COLORS = ['#ff5470', '#ff9f43', '#ffd23f', '#4fd18b', '#37c8d8', '#4a86ff', '#b465ff', '#f08bd0'];
/** Desde qué lado se mira cada imagen y cómo se coloca detrás del modelo. */
export const REF_VIEWS = [['front', 'Frente'], ['back', 'Atrás'], ['left', 'Izquierda'], ['right', 'Derecha'], ['top', 'Arriba']];

/** Lo oculto en modelos que no son del addon: se recuerda mientras el programa siga abierto. */
const guests = new Map();

export class Work {
  constructor(m) { this.m = m; this.data = emptyWork(); this.pics = new Map(); this.meshes = []; this.timer = 0; }
  get rp() { return this.m.geoTab?.vanilla ? null : state.project?.rp; }
  get rel() { return workPath(this.m.geoId); }
  get own() { return !this.m.readOnly && !this.m.geoRead && !!this.rp; }
  async load() {
    const id = this.m.geoId; if (this.id === id) return;
    this.flush(); this.id = id; this.data = emptyWork(); this.pics.clear(); this.m.useHidden(guests.get(id));
    const rp = this.rp; if (!rp || !state.files.get(rp.id)?.files.includes(this.rel)) { this.show(); return; }
    const w = readWork(tryJsonc(await readText(rp.id, this.rel).catch(() => '')));
    if (this.id !== id || this.m.dead) return;
    this.data = w; this.m.useHidden(w.hidden);
    await Promise.all(w.refs.map(async (r) => { const f = await api('read', rp.id, r.file).catch(() => null); if (f) this.pics.set(r.file, await this.canvas(await decodePng(f.data).catch(() => null))); }));
    if (this.id === id && !this.m.dead) { this.show(); await this.m.skins.load(); if (this.id !== id || this.m.dead) return; this.m.build(); this.m.panels(true); }
  }
  canvas(img) { if (!img) return null; const c = h('canvas', { width: img.width, height: img.height }); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0); return c; }
  /** Se guarda solo, un momento después del último cambio. */
  save() { if (!this.own) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 700); }
  flush() {
    if (!this.timer) return this.busy ?? Promise.resolve();
    clearTimeout(this.timer); this.timer = 0;
    const rp = this.rp, rel = workPath(this.id), text = printWork(this.data), none = isEmpty(this.data);
    this.busy = (this.busy ?? Promise.resolve()).then(async () => { const old = await api('read', rp.id, rel).catch(() => null); if (none && !old) return; await api('write', rp.id, rel, enc.encode(text), old?.mtime ?? null); if (!old) await refresh(rp.id); }).catch((e) => fail(new Error('No se pudo guardar el archivo de trabajo del modelo: ' + e.message)));
    return this.busy;
  }

  /** Sin avisos de caras que pisan otra pieza, en este modelo. */
  get quiet() { return !!this.data.quietUv; }
  setQuiet(v) { this.data.quietUv = v; this.save(); }
  /** Recuerda qué piezas están ocultas. */
  keepHidden() { const l = toItems(this.m.g, this.m.hidden, this.m.only); if (this.own) { this.data.hidden = l; this.save(); } else guests.set(this.id, l); }

  // ---------- Bloquear y colorear ----------
  /** Un hueso está bloqueado si lo está él o alguno de los que lo sostienen. */
  locked(name) { const g = this.m.g, set = this.data.locked; if (!set.length) return false; const seen = new Set(); for (let b = G.boneOf(g, name); b && !seen.has(b); b = b.parent ? G.boneOf(g, b.parent) : null) { seen.add(b); if (set.includes(b.name)) return true; } return false; }
  lock(name) { const l = this.data.locked, i = l.indexOf(name); if (i >= 0) l.splice(i, 1); else l.push(name); this.save(); this.m.attach(); this.m.panels(true); this.m.view.draw(); }
  color(name) { const g = this.m.g, seen = new Set(); for (let b = G.boneOf(g, name); b && !seen.has(b); b = b.parent ? G.boneOf(g, b.parent) : null) { seen.add(b); if (this.data.colors[b.name]) return this.data.colors[b.name]; } return null; }
  pickColor(name, x, y) {
    const set = (c) => { if (c) this.data.colors[name] = c; else delete this.data.colors[name]; this.save(); this.m.build(); this.m.panels(true); };
    const box = h('div.menu.swatches', { role: 'dialog', 'aria-label': 'Color de la pieza' }, PIECE_COLORS.map((c) => h('button', { type: 'button', title: c, 'aria-label': c, style: { background: c }, onclick: () => { close(); set(c); } })), h('button', { type: 'button', title: 'Sin color', 'aria-label': 'Sin color', onclick: () => { close(); set(null); } }, icon('close', 13)));
    const away = (e) => { if (!box.contains(e.target)) close(); }, esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }, close = () => { box.remove(); removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc, true); };
    document.body.append(box); Object.assign(box.style, { left: Math.min(x, innerWidth - box.offsetWidth - 8) + 'px', top: Math.min(y, innerHeight - box.offsetHeight - 8) + 'px' });
    addEventListener('pointerdown', away, true); addEventListener('keydown', esc, true); box.querySelector('button').focus();
  }
  renamed(map) { renameWork(this.data, map); this.save(); }

  // ---------- Grupos de selección ----------
  async addGroup() {
    const m = this.m; if (!m.sel.length) { toast('Elige primero las piezas del grupo'); return; }
    const name = await prompt('Nuevo grupo de selección', 'Nombre', `Grupo ${this.data.groups.length + 1}`, { hint: 'Guarda qué piezas están elegidas para volver a elegirlas de un clic. No cambia el modelo.', check: (v) => (v.trim() ? null : 'Escribe un nombre') });
    if (!name) return;
    this.data.groups.push({ name: name.trim(), items: itemsOf(m.g, m.sel) }); this.save(); m.panels(true);
  }
  groupsRow() {
    const m = this.m, l = this.data.groups; if (!l.length) return null;
    return h('div.pgroups', { role: 'group', 'aria-label': 'Grupos de selección' }, l.map((g, i) => h('button.chip', { type: 'button', title: 'Clic: elegir sus piezas. Mayús + clic: añadirlas. Clic derecho: más opciones', onclick: (e) => { const p = piecesOf(m.g, g); if (!p.length) { toast('Las piezas de este grupo ya no existen'); return; } const add = e.shiftKey || e.ctrlKey; m.sel = add ? [...m.sel, ...p.filter((x) => !m.sel.some((s) => s.bone === x.bone && s.index === x.index))] : p; m.reveal(p.at(-1)); m.build(); m.panels(); }, oncontextmenu: (e) => { e.preventDefault(); menu(e.clientX, e.clientY, [{ label: 'Guardar aquí la selección actual', run: () => { g.items = itemsOf(m.g, m.sel); this.save(); m.panels(true); } }, { label: 'Cambiar nombre', run: async () => { const v = await prompt('Cambiar nombre', 'Nombre', g.name); if (v?.trim()) { g.name = v.trim(); this.save(); m.panels(true); } } }, { label: 'Quitar el grupo', danger: true, run: () => { l.splice(i, 1); this.save(); m.panels(true); } }]); } }, `${g.name} · ${g.items.length}`)));
  }

  // ---------- Cámaras ----------
  async addCamera() { const c = this.m.view.camera, t = this.m.view.controls.target, name = await prompt('Guardar esta vista', 'Nombre', `Vista ${this.data.cameras.length + 1}`); if (!name?.trim()) return; this.data.cameras.push({ name: name.trim(), position: c.position.toArray().map((x) => G.round(x)), target: t.toArray().map((x) => G.round(x)) }); this.save(); }
  goCamera(c) { const v = this.m.view; v.camera.position.set(...c.position); v.controls.target.set(...c.target); v.controls.update(); v.draw(); }

  // ---------- Imágenes de referencia ----------
  async addRef(file) {
    const rp = this.rp; if (!this.own) { toast('Este modelo es de referencia', 'error'); return; }
    const b = await createImageBitmap(file), k = Math.min(1, 1024 / Math.max(b.width, b.height)), c = h('canvas', { width: Math.max(1, Math.round(b.width * k)), height: Math.max(1, Math.round(b.height * k)) }), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(b, 0, 0, c.width, c.height); b.close();
    const have = new Set(state.files.get(rp.id)?.files), base = this.rel.replace(/\.json$/, ''), used = new Set(this.data.refs.map((r) => r.view)); let i = 1; while (have.has(`${base}_ref${i}.png`)) i++;
    const f = `${base}_ref${i}.png`, img = x.getImageData(0, 0, c.width, c.height), w = await api('write', rp.id, f, await encodePng(img), null);
    if (w.exists) throw new Error('Ya existe esa imagen');
    this.pics.set(f, c); this.data.refs.push({ file: f, name: file.name?.replace(/\.\w+$/, '').slice(0, 60) || 'Referencia', view: REF_VIEWS.find(([v]) => !used.has(v))?.[0] ?? 'front', size: 32, x: 0, y: 16, opacity: 0.5, hidden: false });
    this.save(); await refresh(rp.id); this.show(); this.m.panels();
  }
  /** pane: vista fija que se está dibujando en la vista cuádruple; así cada una enseña solo sus imágenes. */
  only(pane) { for (const m of this.meshes) m.visible = !m.userData.ref.hidden && (!pane || m.userData.ref.view === pane || (pane === 'right' && m.userData.ref.view === 'side')); }
  show() {
    for (const m of this.meshes) { m.removeFromParent(); m.geometry.dispose(); m.material.map.dispose(); m.material.dispose(); }
    this.meshes = [];
    for (const r of this.data.refs) {
      const c = this.pics.get(r.file); if (!c) continue;
      const t = new THREE.CanvasTexture(c), w = (r.size / 16) * (c.width / c.height), x = r.x / 16, y = r.y / 16; t.colorSpace = THREE.NoColorSpace; if (c.width <= 128 && c.height <= 128) t.magFilter = THREE.NearestFilter;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, r.size / 16), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: r.opacity, side: THREE.DoubleSide, depthWrite: false })); m.renderOrder = -1; m.userData.ref = r;
      const turn = { front: 180, back: 0, left: -90, right: 90, side: 90 }[r.view], far = 1.5;
      if (r.view === 'top') { m.rotation.set(-90 * D, 0, Math.PI); m.position.set(-x, -0.01, y - r.size / 32); } else { m.rotation.y = turn * D; m.position.set(...{ front: [-x, y, far], back: [x, y, -far], left: [far, y, x], right: [-far, y, -x], side: [-far, y, -x] }[r.view]); }
      this.m.view.scene.add(m); this.meshes.push(m);
    }
    this.only(null); this.m.view.draw();
  }
  async dropRef(r) { this.data.refs = this.data.refs.filter((x) => x !== r); this.pics.delete(r.file); this.save(); this.show(); this.m.panels(); const rp = this.rp; await this.flush(); await api('trash', rp.id, r.file).catch(() => {}); await refresh(rp.id); }
  refsPanel() {
    if (!this.data.refs.length) return null;
    return h('details.fold', { open: true }, h('summary', {}, `Imágenes de referencia (${this.data.refs.length})`), h('div.foldbody', {}, this.data.refs.map((r) => {
      const ch = (k, v) => { r[k] = v; this.show(); this.save(); };
      return h('details.refrow', { open: this.data.refs.length === 1 || this.openRef === r, ontoggle: (e) => { if (e.target.open) this.openRef = r; } }, h('summary', {}, h('span.grow', {}, r.name), h('small.dim', {}, REF_VIEWS.find(([v]) => v === r.view)?.[1] ?? 'Derecha'), h('button.eye2', { type: 'button', title: r.hidden ? 'Mostrar' : 'Ocultar', 'aria-label': r.hidden ? 'Mostrar' : 'Ocultar', onclick: (e) => { e.preventDefault(); ch('hidden', !r.hidden); this.m.panels(true); } }, icon(r.hidden ? 'hide' : 'eye', 14))),
        h('label.field.inline', {}, h('span', {}, 'Vista'), h('select', { onchange: (e) => { ch('view', e.target.value); this.m.panels(true); } }, REF_VIEWS.map(([v, l]) => h('option', { value: v, selected: v === r.view }, l)))),
        ...[['size', 'Altura', 0.5], ['x', 'Mover X', 0.5], ['y', 'Mover Y', 0.5]].map(([k, l, step]) => h('label.field.inline', {}, h('span', {}, l), h('input', { type: 'number', step, value: r[k], oninput: (e) => { const v = +e.target.value; if (Number.isFinite(v) && (k !== 'size' || v > 0)) ch(k, v); } }))),
        h('label.field', {}, 'Opacidad', h('input', { type: 'range', min: 0.05, max: 1, step: 0.05, value: r.opacity, oninput: (e) => ch('opacity', +e.target.value) })), button('Quitar', () => this.dropRef(r).catch(fail), { cls: 'small' }));
    }), button('Añadir otra', () => this.m.pickReference(), { ic: 'plus', cls: 'small' })));
  }
  dispose() { this.flush(); for (const m of this.meshes) { m.material.map.dispose(); } }
}
