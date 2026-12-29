/**
 * Taller 3D: modelar, repartir UV, pintar, animar y ajustar la presentación de un modelo de Bedrock.
 * Todo se guarda en los archivos normales del addon y cada cambio pasa por el editor, así que se puede deshacer.
 */
import { pluginCommands } from './plugins.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { h, api, button, icon, state, add, dialog, menu, prompt, confirmBox, toast, fail, listen, idx } from './core.js';
import { Scene3D, THREE, makeTexture } from './scene.js';
import { buildModel, textureMesh, resetPose } from './model.js';
import { jsonOf, textureFile, texture, terrain } from './assets.js';
import { refresh } from './explorer.js';
import { hasPartialAlpha } from './preview.js';
import { tryJsonc } from '../shared/jsonc.js';
import { patchJson } from '../shared/jsonpatch.js';
import { encodePng } from '../shared/image.js';
import * as G from '../shared/geo.js';
import * as U from '../shared/uvmove.js';
import * as V from '../shared/visible.js';
import { inspect } from '../shared/geotools.js';
import * as Paint from '../shared/paint.js';
import { Painter, UvView } from './modelpaint.js';
import { Timeline } from './timeline.js';
import { Work } from './modelwork.js';
import { Skins } from './modeltex.js';
import { QuadView } from './quadview.js';
import { ENVS } from './material.js';
import { HandPose } from './handpose.js';
import { chainOf } from '../shared/ik.js';
import { cutCube, renameMany, applyRename, textureMeshes, imageToCubes, LiveCheck } from './modeltools.js';
import { calc } from '../shared/calc.js';
import { Compass, section, scrubbing, hintBar, thumb, pixelUniforms, showPixels } from './studio.js';

const D = Math.PI / 180, r3 = (a) => a.map((x) => G.round(x, 3));
/** Lo que se recuerda entre un modelo y otro. */
const memory = { mode: 'edit', tool: 'move', space: 'bone', snap: 1, turn: 5, shade: 'texture', chain: 2, ortho: false, pixels: true, used: true, uvw: 300, uv: null, tex: new Map() };
const MODES = [['edit', 'cube', 'Modelar'], ['paint', 'brush', 'Pintar'], ['animate', 'play', 'Animar'], ['display', 'eye', 'Mostrar']];
/** Atajos que se enseñan al pie de la vista en cada modo. */
const HINTS = { edit: [['Alt', 'Hueso entero'], ['Mayús', 'Elegir varias'], ['I', 'Ver solo lo elegido'], ['F', 'Encuadrar']], paint: [['Mayús', 'Línea recta'], ['Alt', 'Tomar color'], ['X', 'Cambiar color'], ['[ ]', 'Tamaño']], animate: [['Espacio', 'Reproducir'], ['R', 'Girar'], ['V', 'Mover']], display: [['0', 'Perspectiva'], ['1', 'Frente'], ['7', 'Arriba']] };
const TOOLS = [['select', 'select', 'Seleccionar', 'Seleccionar (Q)', 'q'], ['move', 'move', 'Mover', 'Mover (V)', 'v'], ['resize', 'resize', 'Tamaño', 'Cambiar tamaño (S)', 's'], ['rotate', 'rotate', 'Girar', 'Girar (R)', 'r'], ['pivot', 'pivot', 'Pivote', 'Mover el pivote (P)', 'p', 'edit'], ['vertex', 'magnet', 'Unir vértices', 'Unir vértices (X): elige un vértice de la pieza y después adónde llevarlo', 'x', 'edit'], ['ik', 'reach', 'Arrastrar la punta', 'Arrastrar la punta (I): los huesos de la cadena se doblan solos', 'i', 'animate']];
const fits = (tool, mode) => { const m = TOOLS.find((t) => t[0] === tool)?.[5]; return !m || m === mode; };
export const VIEWS = [['Perspectiva', [1, 0.7, -1.4]], ['Frente', [0, 0, -1]], ['Atrás', [0, 0, 1]], ['Izquierda', [-1, 0, 0]], ['Derecha', [1, 0, 0]], ['Arriba', [0, 1, -0.0001]], ['Abajo', [0, -1, -0.0001]]];
const SLOTS = { gui: 'Inventario', firstperson_righthand: 'Primera persona, mano derecha', firstperson_lefthand: 'Primera persona, mano izquierda', thirdperson_righthand: 'Tercera persona, mano derecha', thirdperson_lefthand: 'Tercera persona, mano izquierda', ground: 'En el suelo', fixed: 'En un marco', head: 'En la cabeza' };
const ROUND = ['cylinder', 'cone', 'tube', 'ring', 'arch', 'gear', 'crystal', 'spiral'];
const DISPLAY_DEFAULT = { gui: { rotation: [30, 225, 0], translation: [0, 0, 0], scale: [0.625, 0.625, 0.625] }, ground: { rotation: [0, 0, 0], translation: [0, 3, 0], scale: [0.25, 0.25, 0.25] }, fixed: { rotation: [0, 0, 0], translation: [0, 0, 0], scale: [0.5, 0.5, 0.5] }, head: { rotation: [0, 0, 0], translation: [0, 0, 0], scale: [1, 1, 1] }, thirdperson_righthand: { rotation: [75, 45, 0], translation: [0, 2.5, 0], scale: [0.375, 0.375, 0.375] }, thirdperson_lefthand: { rotation: [75, 45, 0], translation: [0, 2.5, 0], scale: [0.375, 0.375, 0.375] }, firstperson_righthand: { rotation: [0, 45, 0], translation: [0, 0, 0], scale: [0.4, 0.4, 0.4] }, firstperson_lefthand: { rotation: [0, 225, 0], translation: [0, 0, 0], scale: [0.4, 0.4, 0.4] } };

/** Sustituye un valor dentro de un JSON escribiendo solo lo que cambia. */
export const putNode = patchJson;
export const unitOf = (t) => { const o = t.model.getOptions(); return o.insertSpaces ? ' '.repeat(o.indentSize) : '\t'; };
/** Guarda un archivo generado (OBJ, GLB, PNG…) donde elija la persona. */
export function download(name, data, type = 'application/octet-stream') {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export const eulerFile = (q) => { const e = new THREE.Euler().setFromQuaternion(q, 'ZYX'); return [-e.x / D, -e.y / D, e.z / D]; };
export const quatFile = (r) => new THREE.Quaternion().setFromEuler(new THREE.Euler(-r[0] * D, -r[1] * D, r[2] * D, 'ZYX'));

/** Entidades, objetos y bloques del addon que usan un modelo o alguna de estas animaciones. */
export async function usersOf({ geo, anims }) {
  const out = [];
  for (const list of ['clientEntity', 'attachable']) await Promise.all([...(state.index.get(list) ?? [])].map(async ([id, file]) => {
    const j = await jsonOf(list, id), d = (j?.['minecraft:client_entity'] ?? j?.['minecraft:attachable'])?.description;
    if (!d) return;
    const geos = Object.values(d.geometry ?? {}), an = Object.values(d.animations ?? {});
    if (geo ? geos.includes(geo) : an.some((x) => anims.includes(x))) out.push({ kind: list, id, file, geometry: geos.filter((x) => typeof x === 'string'), textures: Object.values(d.textures ?? {}).filter((x) => typeof x === 'string'), names: d.textures ?? {}, animations: an.filter((x) => typeof x === 'string') });
  }));
  if (geo && state.project?.bp) await Promise.all([...(state.index.get('block') ?? [])].map(async ([id, file]) => {
    const j = await jsonOf('block', id), c = j?.['minecraft:block']?.components, u = c?.['minecraft:geometry'];
    if ((typeof u === 'string' ? u : u?.identifier) !== geo) return;
    const t = await terrain().catch(() => null), keys = Object.values(c['minecraft:material_instances'] ?? {}).map((x) => x?.texture);
    const path = (x) => { x = t?.textures?.[x]?.textures; x = Array.isArray(x) ? x[0] : x; return typeof x === 'string' ? x : x?.path; };
    out.push({ kind: 'block', id, file, geometry: [geo], textures: keys.map(path).filter(Boolean), animations: [] });
  }));
  return out;
}

/** Con más cubos la ventana se para al abrirlo, y el juego tampoco lo movería con soltura. */
const MAX_CUBES = 10000;

export class Modeler {
  constructor(host, { type, getText, onNote, file, tab, docs, apply }) {
    Object.assign(this, { type, getText, onNote, file, tab, docs, readOnly: !apply });
    this.mode = type === 'rp_animation' ? 'animate' : this.readOnly ? 'edit' : memory.mode;
    this.tool = fits(memory.tool, this.mode) ? memory.tool : 'rotate'; this.sel = []; this.hidden = new Set(); this.only = new Set(); this.open = new Set(); this.steps = []; this.back = [];
    this.tex = null; this.anim = null; this.g = null; this.slot = 'gui';
    this.bar = h('div.tools'); this.tree = h('div.outliner', { tabindex: 0, 'aria-label': 'Huesos y cubos' }); this.stage = h('div.stage'); this.side = h('div.side.wide'); this.bottom = h('div.timeline', { hidden: true });
    this.info = h('div.overlay'); this.mark = h('div.vmark', { hidden: true }); this.box = h('div.marquee', { hidden: true }); this.hints = h('div.hintslot'); this.stage.append(this.info, this.hints, this.mark, this.box); scrubbing(this.side);
    this.find = h('input.find', { type: 'search', placeholder: 'Filtrar piezas', 'aria-label': 'Filtrar piezas', spellcheck: false, oninput: () => { this.outliner(); } });
    this.paintU = pixelUniforms(); this.uv = new UvView(this); this.opts = h('div.paintbar', { hidden: true }); this.right = h('div.modelright', {}, this.side, this.tree);
    this.host = h('div.particlebox.modeler', { onpointerdown: (e) => { if (!e.target.closest('input, select, textarea, button, [tabindex]')) this.view.canvas.focus(); } }, this.bar, this.opts, h('div.particlemain', {}, this.uv.el, h('div.modelmid', {}, this.stage, this.bottom), this.right));
    host.append(this.host);
    this.view = new Scene3D(this.stage);
    if (memory.ortho) this.view.camera.fov = 5;
    this.work = new Work(this); this.skins = new Skins(this); this.quad = new QuadView(this); this.check = new LiveCheck(this);
    this.setupScene();
    this.painter = new Painter(this); this.time = new Timeline(this);
    this.host.dataset.keys = 'view ' + this.mode;
    this.keys = (e) => this.key(e);
    addEventListener('keydown', this.keys);
    this.off = [listen('edited', (t) => { if (t === this.anim?.tab || (t === this.geoTab && t !== this.tab)) this.refresh(); }), listen('index', () => { if (!this.linkedOnce) this.link(); })];
    this.refresh();
  }

  setupScene() {
    const s = this.view.scene;
    this.grid = new THREE.Group();
    // Rejilla fina en el bloque central, bloques enteros alrededor y los ejes con su color
    this.view.renderer.setClearColor(0x0f1217);
    const small = new THREE.GridHelper(1, 16, 0x2b323e, 0x2b323e), big = new THREE.GridHelper(9, 9, 0x2b323e, 0x2b323e);
    small.position.y = -0.001; this.grid.add(small, big);
    for (const [to, color] of [[[-0.5, 0, 0], 0xff5470], [[0, 0, 0.5], 0x4a86ff]]) this.grid.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.001, 0), new THREE.Vector3(to[0] * 9, 0.001, to[2] * 9)]), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.7 })));
    this.compass = new Compass(this.stage, this.view.camera, (d) => this.look(d));
    s.add(this.grid);
    this.front = h('div.frontmark', {}, 'Frente');
    this.stage.append(this.front);
    this.anchor = new THREE.Group(); this.anchor.matrixAutoUpdate = false;
    this.proxy = new THREE.Object3D(); this.anchor.add(this.proxy); s.add(this.anchor);
    this.gizmo = new TransformControls(this.view.camera, this.view.canvas);
    this.gizmo.setSize(0.85); this.gizmo.setColors(0xff5470, 0x4fd18b, 0x4a86ff, 0xffd400);
    this.helper = this.gizmo.getHelper(); s.add(this.helper);
    this.gizmo.addEventListener('change', () => this.view.draw());
    this.gizmo.addEventListener('dragging-changed', (e) => { this.view.controls.enabled = !e.value; if (e.value) this.dragStart(); else this.dragEnd(); });
    this.gizmo.addEventListener('objectChange', () => this.dragMove());
    // Tiradores para cambiar el tamaño, uno por cara
    this.handles = new THREE.Group(); this.handles.visible = false;
    const box = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: [0xff5470, 0x4fd18b, 0x4a86ff][i >> 1], depthTest: false, transparent: true, opacity: 0.95 })); m.renderOrder = 10; m.userData = { axis: i >> 1, sign: i & 1 ? -1 : 1 }; this.handles.add(m); }
    this.anchor.add(this.handles);
    this.ray = new THREE.Raycaster();
    const c = this.view.canvas;
    c.addEventListener('pointerdown', (e) => this.down(e), true);
    c.addEventListener('pointermove', (e) => this.move(e));
    c.addEventListener('pointerup', (e) => this.up(e));
    c.addEventListener('pointercancel', (e) => this.up(e));
    c.addEventListener('pointerleave', () => { this.painter.leave(); this.hover(null); });
    c.addEventListener('dblclick', () => { if (this.mode !== 'paint' && this.sel.length) this.focusSel(); });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    this.view.before = () => {
      const p = new THREE.Vector3(), q = new THREE.Vector3(), cam = this.view.camera;
      this.compass.update();
      if (this.handles.visible) for (const m of this.handles.children) { m.getWorldPosition(p); const k = p.distanceTo(cam.position) * Math.tan((cam.fov * Math.PI) / 360) * 0.032 * 16; m.scale.setScalar(k); }
      q.set(0, 0, -1.6).project(cam);
      this.front.hidden = q.z > 1 || this.mode === 'display';
      Object.assign(this.front.style, { left: ((q.x + 1) / 2) * this.stage.clientWidth + 'px', top: ((1 - q.y) / 2) * this.stage.clientHeight + 'px' });
    };
  }

  // ---------- Archivos enlazados ----------
  /** Archivos que se guardan junto a este. */
  linked() { return [this.geoTab, this.tex?.tab, this.anim?.tab, ...(this.hand?.tabs ?? [])].filter((t) => t && t !== this.tab && !t.vanilla); }
  note(m) { this.onNote?.(m); }

  async refresh() {
    if (this.dead || this.dragging) return;
    try {
      if (this.anim?.tab.model?.isDisposed?.() && this.anim.tab !== this.tab) { this.anim = null; this.linkedOnce = false; }
      const g = this.g, was = this.geoText, an = this.anim?.text;
      if (this.type === 'rp_model') { this.geoTab = this.tab; this.readGeo(); } else await this.readAnimFile();
      if (this.dead || !this.g) return;
      if (!this.linkedOnce) await this.link();
      if (this.dead) return;
      if (this.tex && this.tex.tab.obj !== this.tex.ed && this.docs.has(this.tex.tab)) await this.texReady(); // la textura cambió en el disco
      if (this.dead) return;
      if (this.anim) this.time.read();
      // Si el cambio lo hizo el propio taller ya está dibujado
      if (g === this.g && was === this.geoText && an === this.anim?.text && this.model) return;
      this.build(); this.panels();
    } catch (e) { if (!this.dead) this.note(e.message); }
  }
  readGeo() {
    const text = this.geoTab.model.getValue();
    if (text === this.geoText) return;
    const j = tryJsonc(text);
    if (!j) { this.note('El JSON tiene errores; se muestra la última versión válida.'); return; }
    this.old = !Array.isArray(j['minecraft:geometry']);
    const n = G.countCubes(j);
    if (n > MAX_CUBES) { this.note(`Este modelo tiene ${n} cubos y el taller 3D abre hasta ${MAX_CUBES}. Puedes editarlo como código.`); return; }
    const kept = this.g && this.hidden.size ? V.toItems(this.g, this.hidden, this.only) : null;
    this.json = G.upgrade(j);
    this.g = G.pickGeo(this.json, this.json['minecraft:geometry'].some((x) => x?.description?.identifier === this.geoId) ? this.geoId : undefined);
    this.geoId = this.g.description.identifier;
    this.g.bones = this.g.bones.filter((b) => typeof b?.name === 'string');
    this.geoText = text;
    if (kept) this.useHidden(kept);
    this.sel = this.sel.filter((s) => { const b = G.boneOf(this.g, s.bone); return b && (s.index == null || G.cubesOf(b)[s.index]); });
    this.note(null);
    this.work.load().catch(() => {});
  }
  /** En un archivo de animaciones hay que encontrar el modelo que mueven. */
  async readAnimFile() {
    const j = tryJsonc(this.getText());
    if (!j) throw new Error('El JSON tiene errores; se muestra la última versión válida.');
    this.anim = { tab: this.tab };
    if (this.geoTab) { this.readGeo(); return; }
    const u = (await usersOf({ anims: Object.keys(j.animations ?? {}) }))[0], geo = u?.geometry[0], f = state.index.get('geometry')?.get(geo) ?? state.vanilla.get('geometry')?.get(geo);
    if (!f) throw new Error('Ninguna entidad del addon usa estas animaciones, así que no hay modelo que mostrar.');
    this.geoId = geo;
    this.geoTab = await this.docs.open(...f);
    this.geoRead = this.geoTab.vanilla;
    this.readGeo();
  }
  /** Busca la textura y las animaciones que se usan con este modelo. */
  async link() {
    if (!this.g) return;
    const u = await usersOf({ geo: this.geoId });
    if (this.dead) return;
    const before = [this.users?.length, this.tex, this.anim].join();
    this.users = u;
    this.linkedOnce = u.length > 0;
    const paths = [...new Set([memory.tex.get(this.geoId), ...u.flatMap((x) => x.textures)].filter(Boolean))];
    this.texPaths = paths;
    if (!this.tex) for (const p of paths) if (await this.setTexture(p, true)) break;
    if (!this.anim) for (const x of u) for (const a of x.animations) { const f = state.index.get('animation')?.get(a); if (f && !this.anim) { const t = await this.docs.open(...f); if (t && !this.dead) this.anim = { tab: t, want: a }; } }
    if (this.dead || (this.model && before === [u.length, this.tex, this.anim].join())) return;
    if (this.anim) this.time.read();
    this.build(); this.panels();
  }
  async setTexture(path, quiet = false) {
    const f = textureFile(path);
    if (!f) { if (!quiet) toast('No se encontró esa textura', 'error'); return false; }
    const t = await this.docs.open(...f).catch(() => null);
    if (!t?.obj?.img || this.dead) { if (!quiet) toast('Esa textura no se pudo abrir', 'error'); return false; }
    this.tex = { path, tab: t, ed: t.obj };
    t.obj.syncBuffer?.(); // pudo soltarse mientras no se veía
    t.obj.onSel = () => { if (!this.dead && this.tex?.ed === t.obj) this.painter.showSel(); };
    t.obj.onEdit = () => { if (!this.dead && this.tex?.ed === t.obj) { this.syncTexture(); this.docs.saved(); } };
    memory.tex.set(this.geoId, path);
    this.syncTexture(true); this.uv.fit(); this.build(); this.panels(); this.painter.showSel(); this.skins.changed().catch(fail);
    return true;
  }
  /** Si la pestaña de la textura se cerró o se recargó, se vuelve a enlazar. */
  async texReady() {
    if (!this.tex) return false;
    if (this.tex.ed.dead || this.tex.tab.obj !== this.tex.ed) { const p = this.tex.path; this.tex = null; await this.setTexture(p, true); }
    return !!this.tex;
  }
  get img() { return this.tex?.ed.img ?? null; }
  tabOf(ed) { return this.docs.tabOf?.(ed) ?? null; }
  shade() { return memory.shade; }
  carrying() { return memory.carry !== false; }
  setCarry(v) { memory.carry = v; }
  setShade(v) { memory.shade = v; if (['game', 'pbr'].includes(v)) this.skins.redraw().catch(fail); else { this.build(); this.panels(); } }
  /** Las otras texturas de este modelo que se pueden cambiar. */
  otherTextures() {
    const l = (this.texPaths ?? []).filter((p) => p !== this.tex?.path && state.index.get('texture')?.has(p));
    return { count: l.length, open: async () => { const out = []; for (const p of l) { const f = textureFile(p), t = f && (await this.docs.open(...f).catch(() => null)); if (t?.obj?.img && !t.obj.readOnly) out.push(t.obj); } return out; } };
  }
  syncTexture(force) {
    const img = this.img;
    if (!img) return;
    if (force || this.mapOf !== img.data) { this.map?.dispose(); this.map = makeTexture(img); this.mapOf = img.data; this.skins.remap(this.map); }
    this.map.needsUpdate = true; this.paintU.pxSize.value.set(img.width, img.height);
    this.uv.draw(); this.view.draw();
  }

  // ---------- Escena ----------
  build() {
    if (!this.g || this.dead) return;
    const first = !this.model;
    if (this.root) { this.view.scene.remove(this.root); this.root.traverse((o) => o.geometry?.dispose()); [...this.mats, ...(this.tints?.values() ?? [])].forEach((m) => m.dispose()); }
    const tex = !['solid', 'parts', 'wire'].includes(memory.shade) && this.map && this.img, mats = this.skins.mats(memory.shade, tex ? this.map : null);
    this.mats = [mats?.[0] ?? new THREE.MeshBasicMaterial({ map: tex ? this.map : null, color: tex ? 0xffffff : 0x8fb4e8, vertexColors: true, alphaTest: 0.05, side: THREE.DoubleSide, wireframe: memory.shade === 'wire', transparent: !!tex && (this.mode === 'paint' || hasPartialAlpha(this.img)) }), ...(mats?.slice(1) ?? [])];
    if (this.mats[0].isMeshBasicMaterial) showPixels(this.mats[0], this.paintU); this.paintU.pxOn.value = this.mode === 'paint' && memory.pixels ? 1 : 0;
    const d = this.g.description;
    this.hoverKey = this.hoverLine = null; this.uv.stale();
    this.model = buildModel({ bones: this.g.bones, tw: +d.texture_width || 64, th: +d.texture_height || 64 }, this.mats, this.hidden.size ? (b, i) => this.hidden.has(V.keyOf(b, i)) : null);
    this.root = new THREE.Group(); this.root.add(this.model.group);
    this.meshes = [];
    this.model.group.traverse((o) => { if (o.isMesh) this.meshes.push(o); });
    this.view.scene.add(this.root);
    // Cada pieza con su color de trabajo; las que no tienen, en gris
    this.tints = new Map(); if (memory.shade === 'parts' && this.mode === 'edit') for (const m of this.meshes) { const c = this.work.color(m.userData.bone) ?? '#8a93a3'; if (!this.tints.has(c)) this.tints.set(c, new THREE.MeshBasicMaterial({ color: c, vertexColors: true, side: THREE.DoubleSide })); m.material = this.tints.get(c); }
    this.flatsDone = this.flats(); this.pose(); this.displayPose(); this.overlay();
    if (!this.dragging) this.attach();
    if (first) this.look(VIEWS[0][1]);
    this.check.soon(); this.view.draw();
  }
  pose() { if (!this.model) return; resetPose(this.model); if (this.mode === 'animate') this.time.apply(this.model); this.root.updateMatrixWorld(true); if (!this.dragging) this.time.trails.update(); }
  get chain() { return memory.chain; }
  nodeOf(name) { return this.model?.bones.get(name.toLowerCase())?.node; }
  /** Dibujos con grosor. Un nombre sin textura se enseña a cuadros para poder colocarlo. */
  async flats() {
    const model = this.model; if (!this.g.bones.some((b) => Array.isArray(b.texture_meshes) && b.texture_meshes.length)) return;
    const names = new Map((this.users ?? []).flatMap((u) => Object.entries(u.names ?? {}).map(([k, v]) => [k.toLowerCase(), v]))), none = { width: 16, height: 16, data: new Uint8ClampedArray(1024).map((_, i) => ((i & 3) === 3 ? 255 : ((i >> 4) ^ (i >> 8)) & 1 ? 200 : 90)) };
    for (const b of this.g.bones) for (const d of Array.isArray(b.texture_meshes) ? b.texture_meshes : []) { const p = names.get(String(d?.texture).toLowerCase()), img = (p && (p === this.tex?.path ? this.img : await texture(p))) || none; if (this.model !== model || this.dead) return; const m = textureMesh(img, d, undefined, b.pivot); m.visible = !this.hidden.has(b.name); this.nodeOf(b.name)?.add(m); }
    this.view.draw();
  }
  /** Líneas en unidades del modelo dentro de un nodo. */
  marks(node, v, color, opacity = 1) { const l = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)), new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity })); l.renderOrder = 6; node.add(l); this.lines.push(l); }
  /** Localizadores (cruz) y límites visibles (caja). */
  guides() {
    if (memory.locators !== false) for (const b of this.g.bones) { const node = this.nodeOf(b.name), p = G.vec(b.pivot), on = this.sel.some((s) => s.bone === b.name); if (!node || this.hidden.has(b.name)) continue; const v = []; for (const q of Object.values(b.locators ?? {})) { const o = G.vec(Array.isArray(q) ? q : q?.offset), c = [-(o[0] - p[0]), o[1] - p[1], o[2] - p[2]]; for (const i of [0, 1, 2]) for (const s of [-0.75, 0.75]) v.push(...c.map((x, k) => (k === i ? x + s : x))); } if (v.length) this.marks(node, v, 0x37e0ff, on ? 1 : 0.55); }
    if (memory.bounds) { const d = this.g.description, w = (+d.visible_bounds_width || 0) / 2, hh = (+d.visible_bounds_height || 0) / 2, o = G.vec(d.visible_bounds_offset), c = [-o[0], o[1], o[2]], v = []; for (let i = 0; i < 8; i++) for (const k of [1, 2, 4]) if (!(i & k)) for (const q of [i, i | k]) v.push(c[0] + (q & 1 ? w : -w), c[1] + (q & 2 ? hh : -hh), c[2] + (q & 4 ? w : -w)); this.marks(this.root, v, 0xb465ff); }
  }
  /** Guía hacia la que se doblan el codo o la rodilla. */
  poleMark() {
    const p = this.tool === 'ik' && this.main && this.time.pole(this.main.bone); if (!p || !this.model) return;
    const c = [-p[0], p[1], p[2]], v = [], mid = chainOf(this.g, this.main.bone, memory.chain).at(-1), n = this.nodeOf(mid.name); for (const i of [0, 1, 2]) for (const s of [-1.2, 1.2]) v.push(...c.map((x, k) => (k === i ? x + s : x)));
    if (n) v.push(...c, ...this.model.group.worldToLocal(n.getWorldPosition(new THREE.Vector3())).toArray());
    this.marks(this.model.group, v, 0xff9f43);
  }
  /** Bordes de lo seleccionado. */
  overlay() {
    this.lines?.forEach((l) => { l.removeFromParent(); l.geometry.dispose(); l.material.dispose(); });
    this.lines = [];
    if (this.mode === 'display') return;
    const add = (bone, cubes, color) => {
      const node = this.nodeOf(bone.name), v = [], p = G.vec(bone.pivot);
      if (!node || !cubes.length) return;
      for (const c of cubes) { const q = G.cubeCorners(c); for (let i = 0; i < 8; i++) for (const k of [1, 2, 4]) if (!(i & k)) for (const x of [q[i], q[i | k]]) v.push(-(x[0] - p[0]), x[1] - p[1], x[2] - p[2]); }
      const l = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)), new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: color === 0xffd400 ? 1 : 0.5 }));
      l.renderOrder = 5; node.add(l); this.lines.push(l);
    };
    if (this.mode === 'edit') this.guides(); else if (this.mode === 'animate') this.poleMark();
    const by = Map.groupBy(this.sel, (s) => s.bone);
    for (const [name, l] of by) {
      const b = G.boneOf(this.g, name);
      if (!b) continue;
      if (l.some((s) => s.index == null)) { add(b, this.seenCubes(b), 0xffd400); for (const k of G.descendants(this.g, name)) add(k, this.seenCubes(k), 0x9aa9c4); } else if (this.mode !== 'paint') add(b, l.filter((s) => !this.isHidden(s)).map((s) => G.cubesOf(b)[s.index]).filter(Boolean), 0xffd400);
    }
  }
  /** Contorno suave de la pieza bajo el puntero, en la vista o en la lista. */
  hover(s) {
    const key = s && this.mode === 'edit' && !this.isPicked(s) ? s.bone + '\n' + s.index : null;
    if (key === (this.hoverKey ?? null)) return;
    this.hoverKey = key;
    if (this.hoverLine) { this.hoverLine.removeFromParent(); this.hoverLine.geometry.dispose(); this.hoverLine.material.dispose(); this.hoverLine = null; }
    const b = key && G.boneOf(this.g, s.bone), node = b && this.nodeOf(b.name);
    if (node) {
      const v = [], p = G.vec(b.pivot);
      for (const c of s.index == null ? this.seenCubes(b) : this.isHidden(s) ? [] : [G.cubesOf(b)[s.index]].filter(Boolean)) { const q = G.cubeCorners(c); for (let i = 0; i < 8; i++) for (const k of [1, 2, 4]) if (!(i & k)) for (const x of [q[i], q[i | k]]) v.push(-(x[0] - p[0]), x[1] - p[1], x[2] - p[2]); }
      this.hoverLine = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)), new THREE.LineBasicMaterial({ color: 0x8fb4ff, depthTest: false, transparent: true, opacity: 0.75 }));
      this.hoverLine.renderOrder = 4; node.add(this.hoverLine);
    }
    this.view.draw();
  }
  get main() { return this.sel.at(-1) ?? null; }
  get mainBone() { return this.main && G.boneOf(this.g, this.main.bone); }
  get mainCube() { return this.main?.index == null ? null : G.cubesOf(this.mainBone)[this.main.index]; }

  /** Coloca el manipulador sobre la selección. */
  attach() {
    this.gizmo.detach(); this.handles.visible = false;
    const s = this.main, b = this.mainBone, node = b && this.nodeOf(b.name), ani = this.mode === 'animate';
    if (!node || !(this.mode === 'edit' || ani) || this.time.playing || this.tool === 'select' || this.tool === 'vertex' || (this.readOnly && !ani) || (ani && !this.time.can)) return;
    if (this.mode === 'edit' && this.work.locked(b.name)) return;
    if (this.mode === 'edit' && this.geoRead) return;
    if (this.hidden.size && this.sel.every((x) => this.isHidden(x))) return;
    if (this.tool === 'ik') {
      this.anchor.matrix.copy(this.model.group.matrixWorld); this.anchor.matrixWorldNeedsUpdate = true;
      const pole = this.time.poling && this.time.pole(b.name);
      if (pole) this.proxy.position.set(-pole[0], pole[1], pole[2]); else this.proxy.position.copy(this.time.tip(b, node));
       this.proxy.quaternion.identity(); this.proxy.scale.set(1, 1, 1);
      this.anchor.updateMatrixWorld(true);
      this.gizmo.setMode('translate'); this.gizmo.setSpace('local'); this.gizmo.attach(this.proxy);
      return;
    }
    const c = ani ? null : this.mainCube, pv = G.vec(b.pivot), local = (p) => new THREE.Vector3(-(p[0] - pv[0]), p[1] - pv[1], p[2] - pv[2]);
    this.anchor.matrix.copy(c ? node.matrixWorld : node.parent.matrixWorld); this.anchor.matrixWorldNeedsUpdate = true;
    const turn = c ? quatFile(G.vec(c.rotation)) : node.quaternion.clone();
    const at = c ? local(['rotate', 'pivot'].includes(this.tool) ? (c.pivot ? G.vec(c.pivot) : G.center(c)) : G.cubeCorners(c).reduce((a, x) => a.map((y, i) => y + x[i] / 8), [0, 0, 0])) : node.position.clone();
    this.proxy.position.copy(at); this.proxy.scale.set(1, 1, 1);
    this.anchor.updateMatrixWorld(true);
    if (this.tool === 'resize' && !ani) { if (c) this.placeHandles(c, at, turn); return; }
    const mode = { move: 'translate', pivot: 'translate', rotate: 'rotate', resize: 'scale' }[this.tool];
    if (mode === 'rotate' || mode === 'scale') this.proxy.quaternion.copy(turn);
    else if (memory.space === 'global') this.proxy.quaternion.copy(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(this.anchor.matrixWorld)).invert());
    else if (memory.space === 'local') this.proxy.quaternion.copy(turn); else this.proxy.quaternion.identity();
    this.gizmo.setMode(mode);
    this.gizmo.setSpace(mode === 'rotate' && memory.space === 'global' ? 'world' : 'local');
    this.gizmo.setRotationSnap(memory.turn ? memory.turn * D : null);
    this.gizmo.attach(this.proxy);
  }
  placeHandles(c, at, turn) {
    const s = G.vec(c.size), n = +c.inflate || 0;
    this.handles.position.copy(at); this.handles.quaternion.copy(turn); this.handles.visible = true;
    for (const m of this.handles.children) { const { axis, sign } = m.userData, v = [0, 0, 0]; v[axis] = sign * (s[axis] / 2 + n) + sign * 0.6; if (axis === 0) v[0] *= -1; m.position.set(...v); }
    this.anchor.updateMatrixWorld(true);
  }

  // ---------- Arrastre del manipulador ----------
  dragStart() {
    this.dragging = true; this.press = null;
    this.base = structuredClone(this.g); this.moved = false;
    this.p0 = this.proxy.position.clone(); this.q0 = this.proxy.quaternion.clone();
    if (this.mode === 'animate') this.time.dragStart();
  }
  restore() { for (const k of Object.keys(this.g)) delete this.g[k]; Object.assign(this.g, structuredClone(this.base)); }
  /** Desplazamiento desde el inicio, ajustado a la cuadrícula en los ejes del manipulador. */
  delta() {
    const d = this.proxy.position.clone().sub(this.p0).applyQuaternion(this.q0.clone().invert()), k = this.fine ? memory.snap / 4 : memory.snap;
    if (k) for (const a of ['x', 'y', 'z']) d[a] = Math.round(d[a] / k) * k;
    d.applyQuaternion(this.q0);
    this.proxy.position.copy(this.p0).add(d);
    return r3([-d.x, d.y, d.z]);
  }
  dragMove() {
    if (!this.dragging) return;
    if (this.mode === 'animate') { this.time.dragMove(); return; }
    const ops = [], tops = this.topBones();
    if (this.tool === 'rotate') {
      const dq = this.proxy.quaternion.clone().multiply(this.q0.clone().invert());
      for (const s of this.main.index == null ? tops : this.sel.filter((x) => x.index != null)) {
        const b = G.boneOf(this.base, s.bone), item = s.index == null ? b : G.cubesOf(b)[s.index], r = r3(eulerFile(dq.clone().multiply(quatFile(G.vec(item.rotation)))));
        ops.push(s.index == null ? { op: 'set_bone', bone: s.bone, rotation: r } : { op: 'set_cube', bone: s.bone, index: s.index, rotation: r });
      }
    } else {
      const by = this.delta();
      if (this.tool === 'pivot') { const b = G.boneOf(this.base, this.main.bone), c = this.main.index == null ? null : G.cubesOf(b)[this.main.index], p = c ? (c.pivot ? G.vec(c.pivot) : G.center(c)) : G.vec(b.pivot); ops.push({ op: 'pivot', bone: this.main.bone, ...(c ? { index: this.main.index } : {}), pivot: p.map((x, i) => x + by[i]), keep: true }); } else for (const s of [...tops, ...this.sel.filter((x) => x.index != null && !tops.some((t) => t.bone === x.bone))]) ops.push({ op: 'move', bone: s.bone, ...(s.index != null ? { index: s.index } : {}), by });
    }
    this.live(ops);
  }
  /** Huesos seleccionados que no cuelgan de otro ya seleccionado. */
  topBones() { const l = this.sel.filter((s) => s.index == null), low = new Set(l.flatMap((s) => G.descendants(this.g, s.bone).map((b) => b.name))); return l.filter((s) => !low.has(s.bone)); }
  live(ops) {
    this.next = ops; this.moved = true;
    this.raf ||= requestAnimationFrame(() => { this.raf = 0; if (!this.dead && this.next) { this.flushDrag(); this.build(); this.props?.(); } });
  }
  /** Aplica el último movimiento del arrastre sobre el modelo tal como estaba al empezar. */
  flushDrag() { const ops = this.next; this.next = null; if (!ops) return; this.restore(); try { if (ops.length) G.applyOps(this.g, ops); } catch { this.restore(); } }
  /** Termina un cambio de UV: avisa si el dibujo va a pisar el de otra pieza, lo lleva y lo apunta como un solo paso. */
  async uvDone() {
    this.dragging = false; const same = JSON.stringify(this.base) === JSON.stringify(this.g);
    if (!same) {
      const base = this.base, list = this.skins.tramples(base).filter((s) => !this.uv.okOver?.has(U.pieceKey(s.bone, s.index)));
      if (list.length) {
        const names = [...new Set(list.map((s) => s.bone))], who = names.slice(0, 4).join(', ') + (names.length > 4 ? '…' : '');
        if (!(await confirmBox('Mover el dibujo', `Ahí ya hay dibujo de otras piezas (${who}) y se perdería. Para mover solo la UV, quita la marca «Mover el dibujo con la pieza».`, 'Mover igualmente'))) { if (!this.dead) { this.base = base; this.restore(); this.build(); this.panels(true); } return; }
        if (this.dead) return; this.uv.okOver = new Set([...(this.uv.okOver ?? []), ...list.map((s) => U.pieceKey(s.bone, s.index))]);
      }
      this.commit(this.skins.carry(base));
    }
    this.build(); this.panels(true);
  }
  dragEnd() {
    if (!this.dragging) return;
    this.flushDrag();
    this.dragging = false;
    if (this.mode === 'animate') this.time.dragEnd(); else if (this.moved && JSON.stringify(this.base) !== JSON.stringify(this.g)) this.commit();
    this.build(); this.panels(true);
  }

  // ---------- Cambios ----------
  geoValue() { const { bones, ...rest } = this.g; return { ...rest, bones }; }
  commit(more = []) {
    const t = this.geoTab, l = this.json['minecraft:geometry'], i = l.indexOf(this.g), eol = t.model.getEOL();
    const lift = !this.old && G.needsBindFormat(this.json); if (lift) this.json.format_version = G.BIND_FORMAT; // sin este formato el juego no lo une a la mano
    const text = this.old ? G.pretty(this.json, unitOf(t)).replace(/\n/g, eol) : putNode(lift ? putNode(t.model.getValue(), ['format_version'], G.BIND_FORMAT, unitOf(t), eol) : t.model.getValue(), ['minecraft:geometry', i], this.g, unitOf(t), eol);
    this.old = false;
    this.geoText = text;
    const same = t.model.getValue() === text;
    if (!same) this.docs.apply(t, text);
    if (!same || more.length) this.step(same ? more : [t, ...more]);
  }
  step(tabs) { if (memory.shade === 'pbr' && tabs.some((t) => t.kind === 'image')) this.skins.load().then(() => { if (!this.dead) this.build(); }).catch(fail); this.steps.push(tabs); if (this.steps.length > 500) this.steps.shift(); this.back = []; }
  async undo(from = this.steps, to = this.back, act = 'undo') {
    if (this.dragging || this.painter.busy) return;
    const s = from.pop();
    if (!s) { if (from === this.steps) await this.tab.model[act](); return; }
    to.push(s);
    const now = this.seen(), vis = s.find((t) => t.vis);
    for (const t of s) if (!t.vis) await (t.kind === 'image' ? t.obj?.[act]() : t.model?.[act]());
    await this.refresh(); if (this.dead) return;
    // La copia guardada manda: así cada pieza oculta vuelve a ser la misma aunque cambien los números
    Object.assign(this, vis ? (act === 'undo' ? vis.before : vis.after) : now); if (vis || this.hidden.size) this.work.keepHidden();
    if (vis || this.hidden.size) { this.build(); this.panels(true); }
  }
  redo() { return this.undo(this.back, this.steps, 'redo'); }
  can() { if (this.mode === 'edit' && this.sel.some((s) => this.work.locked(s.bone))) { toast('La pieza elegida está bloqueada. Desbloquéala con su candado en la lista.', 'error'); return false; } if (this.readOnly || this.geoRead) { toast('Este modelo es de referencia. Cópialo a tu addon desde «Modelos» para cambiarlo.', 'error'); return false; } return true; }
  edit(ops, sel) {
    if (!this.can()) return false;
    const shut = ops.find((o) => typeof o.bone === 'string' && G.boneOf(this.g, o.bone) && this.work.locked(o.bone)); if (shut) { toast(`«${shut.bone}» está bloqueado. Desbloquéalo con su candado en la lista.`, 'error'); this.panels(true); return false; }
    const g0 = ops.length && ops.every((o) => o.op === 'set_uv') ? structuredClone(this.g) : null;
    const was = this.seen();
    try { Object.assign(this, V.keeping(this.g, was, () => G.applyOps(this.g, ops))); } catch (e) { fail(new Error(e.message.replace(/^Operación \d+ \([^)]*\): /, ''))); this.panels(true); return false; }
    if (sel) this.sel = sel;
    if (sel?.length) this.reveal(sel.at(-1));
    this.sel = this.sel.filter((s) => { const b = G.boneOf(this.g, s.bone); return b && (s.index == null || G.cubesOf(b)[s.index]); });
    this.commit([...(g0 ? this.skins.carry(g0) : []), ...this.visStep(was)]); this.build(); this.panels();
    return true;
  }
  select(s, add = false) {
    if (!s) this.sel = add ? this.sel : []; else { const i = this.sel.findIndex((x) => x.bone === s.bone && x.index === s.index); if (add) { if (i >= 0) this.sel.splice(i, 1); else this.sel.push(s); } else this.sel = [s]; }
    this.uv.synced(add);
    if (s) this.reveal(s);
    this.follow();
  }
  /** Pone al día la lista, el 3D y la textura con lo elegido. */
  follow() { this.overlay(); this.attach(); this.panels(true); this.view.draw(); }

  /** Despliega la lista hasta una pieza. */
  reveal(s) {
    const seen = new Set();
    for (let b = G.boneOf(this.g, s.bone); b?.parent && !seen.has(b); b = G.boneOf(this.g, b.parent)) { seen.add(b); this.open.add(G.boneOf(this.g, b.parent)?.name); }
    if (s.index != null) this.open.add(s.bone);
  }

  // ---------- Ocultar piezas ----------
  /** Lo que está oculto ahora. Los conjuntos no se modifican nunca: cada cambio crea otros. */
  seen() { return { hidden: this.hidden, only: this.only }; }
  useHidden(items) { Object.assign(this, this.g ? V.fromItems(this.g, items) : { hidden: new Set(), only: new Set() }); }
  isHidden(s) { return !!this.hidden.size && (s.index != null ? this.hidden.has(V.keyOf(s.bone, s.index)) : V.statesOf(this.g, this.hidden).get(s.bone) === 'off'); }
  seenCubes(b) { return this.hidden.size ? G.cubesOf(b).filter((_, i) => !this.hidden.has(V.keyOf(b.name, i))) : G.cubesOf(b); }
  /** Números de los cubos de un hueso que se ven. */
  shownIn(bone) { const b = G.boneOf(this.g, bone); return G.cubesOf(b).map((_, i) => i).filter((i) => !this.hidden.has(V.keyOf(b.name, i))); }
  /** Paso de deshacer con lo que se veía antes, o nada si no cambió. */
  visStep(before) { const a = before.hidden, b = this.hidden; return a.size === b.size && [...a].every((k) => b.has(k)) && before.only.size === this.only.size ? [] : [{ vis: true, before, after: this.seen() }]; }
  /** Cambia lo oculto sin apuntarlo todavía para deshacer. */
  putHidden(hidden, only = this.only) { this.hidden = hidden; this.only = new Set([...only].filter((k) => hidden.has(k))); }
  setHidden(hidden, only) { const was = this.seen(); this.putHidden(hidden, only); this.doneHidden(was); }
  doneHidden(was) { const s = this.visStep(was); if (s.length) { this.step(s); this.work.keepHidden(); } this.build(); this.panels(true); }
  cover(items, hide) { const next = new Set(this.hidden), only = new Set(this.only); for (const k of V.keysOf(this.g, items)) { if (hide) next.add(k); else next.delete(k); if (!hide) only.delete(k); } this.putHidden(next, only); }
  showAll() { if (this.hidden.size) this.setHidden(new Set(), new Set()); }
  /** Oculta todo lo que no está elegido, o lo muestra si ya estaba oculto. */
  toggleOthers(s) { const l = V.othersOf(this.g, this.sel.length ? this.sel : [s]), next = new Set(this.hidden), hide = l.some((k) => !next.has(k)); for (const k of l) if (hide) next.add(k); else next.delete(k); this.setHidden(next); }
  /** Deja a la vista solo lo elegido. La segunda vez muestra lo que ocultó la primera, y nada más. */
  onlySel() {
    if (this.only.size) { this.setHidden(new Set([...this.hidden].filter((k) => !this.only.has(k))), new Set()); return; }
    if (!this.sel.length) { toast('Elige primero la pieza que quieres ver sola'); return; }
    const mine = V.othersOf(this.g, this.sel).filter((k) => !this.hidden.has(k)); if (mine.length) this.setHidden(new Set([...this.hidden, ...mine]), new Set(mine));
  }
  /** Pulsar un ojo y arrastrar por la lista: todas las filas reciben lo mismo que la primera. */
  eyeDown(e, s) {
    e.stopPropagation(); if (e.button) return;
    if (e.altKey) { this.toggleOthers(s); return; }
    const was = this.seen(), hide = !this.eyeOff(s), all = this.sel.length > 1 && this.sel.some((x) => x.bone === s.bone && x.index === s.index);
    const rows = [...this.tree.querySelectorAll('.obj')]; let last = rows.indexOf(e.currentTarget.closest('.obj')), raf = 0;
    const put = (items) => { this.cover(items, hide); this.eyes(); raf ||= requestAnimationFrame(() => { raf = 0; if (!this.dead) this.build(); }); };
    const move = (q) => { const i = rows.indexOf(document.elementFromPoint(q.clientX, q.clientY)?.closest?.('.obj')); if (i < 0 || i === last) return; const [a, b] = i > last ? [last + 1, i] : [i, last - 1]; last = i; put(rows.slice(a, b + 1).map((x) => x.piece)); };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); this.sweep = false; cancelAnimationFrame(raf); if (!this.dead) this.doneHidden(was); };
    this.sweep = true; addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    put(all ? this.sel : [s]);
  }
  /** Con un hueso a medias, el ojo primero lo enseña entero. */
  eyeOff(s) { return s.index != null ? this.hidden.has(V.keyOf(s.bone, s.index)) : (this.states ?? V.statesOf(this.g, this.hidden)).get(s.bone) !== 'on'; }
  /** Pone al día los ojos de la lista sin volver a crearla. */
  eyes() {
    this.states = V.statesOf(this.g, this.hidden); const n = V.countHidden(this.g, this.hidden);
    for (const el of this.tree.querySelectorAll('.obj')) {
      const s = el.piece, st = s.index != null ? (this.hidden.has(V.keyOf(s.bone, s.index)) ? 'off' : 'on') : this.states.get(s.bone), b = el.querySelector('.eye.see'); el.classList.toggle('unseen', st === 'off');
      if (b && b.dataset.st !== st) { b.dataset.st = st; b.classList.toggle('off', st !== 'on'); b.replaceChildren(icon({ on: 'eye', off: 'hide', mixed: 'eyehalf' }[st], 14)); b.setAttribute('aria-label', st === 'on' ? 'Ocultar' : 'Mostrar'); b.title = { on: 'Ocultar. Arrastra para hacerlo con varias; Alt + clic, con todo lo no elegido', off: 'Mostrar. Arrastra para hacerlo con varias; Alt + clic, con todo lo no elegido', mixed: 'Dentro hay piezas ocultas. Clic para mostrarlas' }[st]; }
    }
    this.allBtn.hidden = !n; this.allBtn.textContent = n === 1 ? '1 pieza oculta · Mostrar todo' : `${n} piezas ocultas · Mostrar todo`;
  }

  // ---------- Ratón ----------
  cast(e, list = this.meshes) {
    const r = this.view.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.view.camera);
    return this.ray.intersectObjects((list ?? []).filter((m) => m.visible), false);
  }
  /** Cara del modelo bajo el puntero. */
  hit(e) { for (const x of this.cast(e)) { const q = x.object.userData.quads?.[Math.floor(x.faceIndex / 2)]; if (q?.cube !== undefined && !(this.mode === 'edit' && this.work.locked(x.object.userData.bone))) return { ...x, bone: x.object.userData.bone, index: q.cube, face: q.face }; } return null; }
  down(e) {
    this.fine = e.shiftKey;
    if (e.button !== 0) return;
    if (this.mode === 'paint') { if (this.painter.down3d(e)) { e.stopImmediatePropagation(); this.view.controls.enabled = false; this.view.canvas.setPointerCapture(e.pointerId); } return; }
    if (this.handles.visible) {
      const x = this.cast(e, this.handles.children)[0];
      if (x) { e.stopImmediatePropagation(); this.view.canvas.setPointerCapture(e.pointerId); this.view.controls.enabled = false; this.dragStart(); this.pull = { ...x.object.userData, ...this.axisOf(x.object), start: 0 }; this.pull.start = this.along(e); return; }
    }
    if (this.mode === 'edit' && e.shiftKey && !this.gizmo.axis && this.tool !== 'vertex') { e.stopImmediatePropagation(); this.view.canvas.setPointerCapture(e.pointerId); this.view.controls.enabled = false; this.band = [e.clientX, e.clientY]; }
    this.press = [e.clientX, e.clientY];
  }
  axisOf({ userData: { axis, sign } }) { const v = [0, 0, 0]; v[axis] = axis === 0 ? -sign : sign; const o = this.handles.getWorldPosition(new THREE.Vector3()), s = this.anchor.matrixWorld.getMaxScaleOnAxis(); return { o, v: new THREE.Vector3(...v).applyQuaternion(this.handles.getWorldQuaternion(new THREE.Quaternion())).normalize(), s }; }
  /** Distancia, en unidades del modelo, entre el origen del tirador y el punto de su eje más cercano al puntero. */
  along(e) { this.cast(e, []); const { origin: o, direction: d } = this.ray.ray, { v, s } = this.pull, w = o.clone().sub(this.pull.o), b = v.dot(d), k = 1 - b * b; return k < 1e-4 ? this.pull.start : (v.dot(w) - b * d.dot(w)) / k / s; }
  move(e) {
    this.fine = e.shiftKey;
    if (this.mode === 'paint') { this.painter.move3d(e); return; }
    if (this.band) { const r = this.stage.getBoundingClientRect(), [x, y] = this.band; this.box.hidden = Math.hypot(e.clientX - x, e.clientY - y) < 4; Object.assign(this.box.style, { left: Math.min(x, e.clientX) - r.left + 'px', top: Math.min(y, e.clientY) - r.top + 'px', width: Math.abs(e.clientX - x) + 'px', height: Math.abs(e.clientY - y) + 'px' }); return; }
    if (this.tool === 'vertex' && this.mode === 'edit' && !e.buttons) { this.near = this.vertexAt(e); this.showVertex(); } else if (this.mode === 'edit' && !e.buttons && !this.dragging) { const x = this.gizmo.axis ? null : this.hit(e); this.hover(x && { bone: x.bone, index: e.altKey ? null : x.index }); }
    if (!this.pull) return;
    const k = this.fine ? memory.snap / 4 : memory.snap, raw = this.along(e) - this.pull.start, by = k ? Math.round(raw / k) * k : raw, { axis, sign } = this.pull, ops = [];
    for (const s of this.sel.filter((x) => x.index != null)) {
      const c = G.cubesOf(G.boneOf(this.base, s.bone))[s.index], size = G.vec(c.size), o = G.vec(c.origin), d = Math.max(-size[axis], by);
      size[axis] += d; if (sign < 0) o[axis] -= d;
      ops.push({ op: 'set_cube', bone: s.bone, index: s.index, size, origin: o, ...(c.rotation && !c.pivot ? { pivot: G.center(c) } : {}) });
    }
    this.live(ops); this.flushDrag();
    const c = this.mainCube;
    if (c) { const p = G.vec(this.mainBone.pivot), q = c.rotation ? G.cubeCorners(c).reduce((a, x) => a.map((y, i) => y + x[i] / 8), [0, 0, 0]) : G.center(c); this.placeHandles(c, new THREE.Vector3(-(q[0] - p[0]), q[1] - p[1], q[2] - p[2]), this.handles.quaternion.clone()); }
  }
  up(e) {
    if (this.mode === 'paint') { this.painter.up(); this.view.controls.enabled = true; return; }
    if (this.pull) { this.pull = null; this.view.controls.enabled = true; this.dragEnd(); return; }
    if (this.band) { const [x, y] = this.band; this.band = null; this.view.controls.enabled = true; this.box.hidden = true; if (Math.hypot(e.clientX - x, e.clientY - y) >= 4) { this.press = null; this.pickBox(Math.min(x, e.clientX), Math.min(y, e.clientY), Math.max(x, e.clientX), Math.max(y, e.clientY)); return; } }
    if (!this.press || this.dragging) { this.press = null; return; }
    const still = Math.hypot(e.clientX - this.press[0], e.clientY - this.press[1]) < 4;
    this.press = null;
    if (!still || this.gizmo.axis || this.mode === 'display') return;
    if (this.tool === 'vertex' && this.mode === 'edit' && this.near) { this.joinVertex(); return; }
    const x = this.hit(e);
    if (x) this.uv.face = x.face;
    this.select(x && { bone: x.bone, index: this.mode === 'animate' || e.altKey ? null : x.index }, e.ctrlKey || e.metaKey || e.shiftKey);
  }

  // ---------- Vértices y selección en recuadro ----------
  /** Recorre los puntos de cada cubo visible, ya en la pantalla. */
  eachCorner(fn) {
    const r = this.view.canvas.getBoundingClientRect(), cam = this.view.camera, v = new THREE.Vector3(), w = new THREE.Vector3();
    for (const b of this.g.bones) {
      const node = this.nodeOf(b.name), p = G.vec(b.pivot);
      if (!node || (this.mode === 'edit' && this.work.locked(b.name))) continue;
      G.cubesOf(b).forEach((c, index) => { if (this.hidden.has(V.keyOf(b.name, index))) return; for (const q of G.cubeCorners(c)) { w.set(-(q[0] - p[0]), q[1] - p[1], q[2] - p[2]).applyMatrix4(node.matrixWorld); v.copy(w).project(cam); if (v.z < 1) fn({ bone: b.name, index }, r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height, w, v.z); } });
    }
  }
  isPicked(s) { return this.sel.some((x) => x.bone === s.bone && x.index === s.index) || this.sel.some((x) => x.index == null && (x.bone === s.bone || G.descendants(this.g, x.bone).some((b) => b.name === s.bone))); }
  vertexAt(e) {
    let best = null, near = 18; const picked = new Map(), is = (s) => { const k = s.bone + '\n' + s.index; let v = picked.get(k); if (v === undefined) picked.set(k, v = this.isPicked(s)); return v; };
    this.eachCorner((s, x, y, w, z) => { const d = Math.hypot(x - e.clientX, y - e.clientY) + z * 2; if (d < near && (this.from ? !is(s) : !this.sel.length || is(s))) { near = d; best = { ...s, x, y, at: w.clone() }; } });
    return best;
  }
  showVertex() {
    const r = this.stage.getBoundingClientRect(), n = this.near;
    this.mark.hidden = !n;
    if (n) Object.assign(this.mark.style, { left: n.x - r.left + 'px', top: n.y - r.top + 'px' });
    this.mark.classList.toggle('to', !!this.from);
    this.info.textContent = this.from ? 'Ahora elige el vértice adonde llevarlo. Esc cancela.' : 'Elige un vértice de la pieza que quieres mover.';
  }
  joinVertex() {
    const n = this.near;
    if (!this.can()) return;
    if (!this.from) { if (!this.sel.length) this.select({ bone: n.bone, index: n.index }); this.from = n.at; this.near = null; this.showVertex(); return; }
    const d = n.at.clone().sub(this.from).multiplyScalar(16), by = [-d.x, d.y, d.z], tops = this.topBones();
    this.from = this.near = null;
    this.edit([...tops, ...this.sel.filter((s) => s.index != null && !tops.some((t) => t.bone === s.bone))].map((s) => ({ op: 'move', bone: s.bone, ...(s.index == null ? {} : { index: s.index }), by: G.localBy(this.g, s.bone, s.index, by) })));
    this.showVertex();
  }
  /** Selecciona los cubos cuyo centro cae dentro del recuadro. */
  pickBox(x0, y0, x1, y1) {
    const sum = new Map();
    this.eachCorner((s, x, y) => { const k = s.bone + '\n' + s.index, o = sum.get(k) ?? { s, x: 0, y: 0 }; o.x += x / 8; o.y += y / 8; sum.set(k, o); });
    for (const { s, x, y } of sum.values()) if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && !this.sel.some((q) => q.bone === s.bone && q.index === s.index)) this.sel.push(s);
    this.uv.synced(true); this.follow();
  }

  // ---------- Cámara ----------
  look(dir) { this.dir = dir; if (this.quad.on) { this.quad.use(this.quad.panes[0]); this.quad.fit(); } this.view.fit(new THREE.Box3().setFromObject(this.root ?? this.grid), dir); }
  focusSel() { const b = new THREE.Box3(); for (const l of this.lines ?? []) b.expandByObject(l); if (!b.isEmpty()) { if (this.quad.on) { this.quad.fit(b); this.quad.use(this.quad.panes[0]); } const c = this.view.camera, d = c.position.clone().sub(this.view.controls.target).normalize(); this.view.fit(b, d.toArray()); } }

  // ---------- Teclado ----------
  key(e) {
    const a = document.activeElement;
    if (this.dead || !this.host.offsetParent || document.querySelector('dialog[open], .menu') || /^(INPUT|SELECT|TEXTAREA)$/.test(a?.tagName) || !(a === document.body || this.host.contains(a))) return;
    if (e.key === ' ' && a?.matches?.('button:focus-visible')) return; // con el teclado, Espacio pulsa el botón en el que se está
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    const run = ctrl ? { z: () => (e.shiftKey ? this.redo() : this.undo()), y: () => this.redo(), d: () => this.duplicate(), c: () => ({ animate: this.time, paint: this.painter }[this.mode] ?? this).copy(), v: () => ({ animate: this.time, paint: this.painter }[this.mode] ?? this).paste(), a: () => (this.mode === 'edit' ? this.selectAll() : this.mode === 'paint' && this.painter.selectAll()), g: () => this.addBone() }[k]
      : { escape: () => { if (this.mode === 'paint') this.painter.setArea(null); this.from = this.near = null; if (this.tool === 'vertex') this.showVertex(); }, delete: () => ({ animate: this.time, paint: this.painter }[this.mode] ?? this).remove(), f: () => this.focusSel(), ' ': () => this.mode === 'animate' && this.time.toggle(), 0: () => this.look(VIEWS[0][1]), 1: () => this.look(VIEWS[1][1]), 3: () => this.look(VIEWS[4][1]), 7: () => this.look(VIEWS[5][1]), 5: () => this.quads(), k: () => this.mode === 'edit' && cutCube(this), ...(this.mode === 'edit' ? { i: () => this.onlySel() } : ['paint', 'animate'].includes(this.mode) ? { j: () => this.onlySel() } : {}), ...(this.mode === 'animate' ? { m: () => this.time.mark() } : {}), ...(this.mode === 'paint' ? this.painter.keys : Object.fromEntries(TOOLS.filter((t) => fits(t[0], this.mode)).map((t) => [t[4], () => this.setTool(t[0])]))) }[k];
    if (!run) return;
    e.preventDefault(); e.stopPropagation();
    Promise.resolve(run()).catch(fail);
  }
  quads() { if (this.mode === 'display') return; this.quad.toggle(); this.front.classList.toggle('gone', this.quad.on); this.view.draw(); }
  setTool(t) { this.tool = memory.tool = t; if (this.time.poling) this.time.poling = false; if (this.mode === 'animate') this.overlay(); this.from = this.near = null; this.mark.hidden = true; this.attach(); this.toolbar(); if (t === 'vertex') this.showVertex(); this.view.draw(); }
  setMode(m) {
    if (m === this.mode) return;
    if (this.time.playing) this.time.toggle();
    this.mode = m; this.host.dataset.keys = 'view ' + m;
    if (this.type === 'rp_model') memory.mode = m;
    if (!fits(this.tool, m)) this.tool = 'rotate';
    this.mark.hidden = true; this.painter.leave();
    if (m === 'animate') this.sel = this.sel.map((s) => ({ bone: s.bone, index: null })).slice(-1);
    this.view.controls.enabled = true; if (m === 'display' && this.quad.on) this.quads();
    this.build(); this.panels();
  }

  // ---------- Acciones ----------
  selectAll() { this.sel = this.g.bones.filter((b) => !this.work.locked(b.name)).flatMap((b) => this.shownIn(b.name).map((index) => ({ bone: b.name, index }))); this.uv.pickAll(); this.build(); this.panels(); }
  async addBone() {
    if (!this.can()) return;
    const name = await prompt('Nuevo hueso', 'Nombre', G.uniqueName(this.g, 'hueso'), { hint: 'Los nombres con left y right (o izquierda y derecha) permiten reflejar una pieza en la otra.', check: (v) => (!/^[\w .:-]{1,80}$/.test(v) ? 'Usa letras sin acentos, números, _ . y -' : G.boneOf(this.g, v) ? 'Ya existe un hueso con ese nombre' : null) });
    if (name) this.edit([{ op: 'add_bone', name, parent: this.main?.bone, pivot: this.mainBone?.pivot ?? [0, 0, 0] }], [{ bone: name, index: null }]);
  }
  needBone(ops) { if (this.main) return this.main.bone; if (this.g.bones.length) return this.g.bones[0].name; ops.push({ op: 'add_bone', name: 'body', pivot: [0, 0, 0] }); return 'body'; }
  addCube() {
    const ops = [], bone = this.needBone(ops), c = this.mainCube, b = G.boneOf(this.g, bone), p = c ? [G.center(c)[0], c.origin[1] + c.size[1], G.center(c)[2]] : G.vec(b?.pivot), n = G.cubesOf(b).length;
    ops.push({ op: 'add_cube', bone, origin: [p[0] - 2, p[1], p[2] - 2], size: [4, 4, 4] });
    if (this.edit(ops, [{ bone, index: n }]) && this.tool === 'select') this.setTool('move');
  }
  async addShape() {
    if (!this.can()) return;
    const NAMES = { cylinder: 'Cilindro', cone: 'Cono', sphere: 'Esfera', tube: 'Tubo hueco', ring: 'Anillo', wedge: 'Rampa', pyramid: 'Pirámide', rounded_box: 'Caja biselada', stairs: 'Escalera', spiral: 'Espiral', arch: 'Arco', gear: 'Engranaje', crystal: 'Cristal' };
    const c = this.mainCube, at = c ? G.center(c) : this.mainBone ? G.vec(this.mainBone.pivot) : [0, 8, 0];
    const r = await dialog('Añadir forma', (close) => {
      const v = { type: 'cylinder', axis: 'y', w: 8, h: 8, d: 8, sides: 8, steps: 6, thickness: 1, turns: 2, round: false, overlap: 0 }, box = h('div.formgrid'), count = h('p.hint', { role: 'status' });
      const get = () => ({ type: v.type, axis: v.axis, size: [v.w, v.h, v.d], sides: v.sides, steps: v.steps, thickness: v.thickness, turns: v.turns, center: at, ...(ROUND.includes(v.type) ? { radius: v.w / 2, length: v.h } : {}), ...(['ring', 'spiral'].includes(v.type) ? { ...(v.round && { round: true }), ...(v.overlap > 0 && { overlap: v.overlap }), ...(v.type === 'spiral' && { width: v.thickness }) } : {}) });
      const show = () => { try { count.textContent = `${G.shape(get()).length} cubos`; } catch (e) { count.textContent = e.message; } };
      const num = (k, label, min, max, step = 1) => h('label.field', {}, label, h('input', { type: 'number', min, max, step: step === 0.5 ? 'any' : step, value: v[k], oninput: (e) => { v[k] = Math.min(max, Math.max(min, +e.target.value || min)); show(); } }));
      const draw = () => {
        const round = ROUND.includes(v.type);
        box.replaceChildren(...[h('label.field', {}, 'Forma', h('select', { onchange: (e) => { v.type = e.target.value; draw(); } }, Object.entries(NAMES).map(([k, l]) => h('option', { value: k, selected: k === v.type }, l)))), !['wedge', 'stairs', 'rounded_box'].includes(v.type) && h('label.field', {}, 'Eje', h('select', { onchange: (e) => { v.axis = e.target.value; show(); } }, ['x', 'y', 'z'].map((a) => h('option', { value: a, selected: a === v.axis }, a.toUpperCase())))),
          num('w', round ? 'Diámetro' : 'Ancho', 0.1, 256, 0.5), num('h', round ? 'Largo' : 'Alto', 0.1, 256, 0.5), !round && num('d', 'Fondo', 0.1, 256, 0.5), ['cylinder', 'cone', 'sphere', 'tube', 'ring', 'arch', 'spiral'].includes(v.type) && num('sides', 'Lados', 4, 24, 2), ['cone', 'sphere', 'pyramid', 'stairs', 'wedge'].includes(v.type) && num('steps', 'Pasos', 2, 24), ['tube', 'ring', 'arch', 'gear', 'wedge', 'spiral'].includes(v.type) && num('thickness', 'Grosor', 0.1, 64, 0.5), v.type === 'spiral' && num('turns', 'Vueltas', 0.5, 12, 0.5), ['ring', 'spiral'].includes(v.type) && num('overlap', 'Cuánto se pisan los tramos', 0, 16, 0.5), ['ring', 'spiral'].includes(v.type) && h('label.check', {}, h('input', { type: 'checkbox', checked: v.round, onchange: (e) => { v.round = e.target.checked; show(); } }), h('span', {}, 'Sección redonda'))].filter(Boolean));
        show();
      };
      draw();
      return h('form', { onsubmit: (e) => { e.preventDefault(); close(get()); } }, box, count, h('p.hint', {}, 'Más lados y pasos dan una forma más suave, pero usan más cubos.'), h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Añadir')));
    });
    if (!r) return;
    const name = G.uniqueName(this.g, r.type);
    this.edit([{ op: 'add_bone', name, parent: this.mainBone?.name, pivot: at }, { op: 'shape', bone: name, ...r }], [{ bone: name, index: null }]);
  }
  /** Repite la pieza elegida sobre una esfera, mirando hacia fuera. */
  async onSphere() {
    const b = this.mainBone; if (!this.can() || !b) return;
    const r = await dialog('Repartir sobre una esfera', (close) => {
      const v = { count: 42, radius: 16, half: '' }, count = h('p.hint', { role: 'status' }), op = () => ({ op: 'on_sphere', bone: b.name, count: v.count, radius: v.radius, ...(v.half && { half: v.half }) });
      const show = () => { try { const w = structuredClone(this.g); count.textContent = G.applyOps(w, [op()])[0]; } catch (e) { count.textContent = e.message; } };
      const num = (k, label, min, max) => h('label.field', {}, label, h('input', { type: 'number', min, max, step: 'any', value: v[k], oninput: (e) => { v[k] = +e.target.value || min; show(); } }));
      show();
      return h('form', { onsubmit: (e) => { e.preventDefault(); close(op()); } }, num('count', 'Piezas (12, 42, 92 y 162 encajan hexágonos)', 2, 642), num('radius', 'Radio', 0.1, 512), h('label.field', {}, 'Qué parte', h('select', { onchange: (e) => { v.half = e.target.value; show(); } }, [['', 'Toda la esfera'], ['+y', 'Media, hacia arriba'], ['-z', 'Media, hacia delante']].map(([k, l]) => h('option', { value: k }, l)))), count, h('p.hint', {}, 'La parte de arriba de la pieza queda hacia fuera.'), h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Repartir')));
    });
    if (r) this.edit([r], [{ bone: b.name, index: null }]);
  }
  /** Icono del objeto a partir del modelo, con el estilo de los iconos del addon. */
  async makeIcon() {
    const rp = state.project?.rp; if (!rp || !this.img) { toast('Hace falta un resource pack y la textura del modelo', 'error'); return; }
    const [{ snapshot }, { makeIcon, styleOf }, { decodePng }] = await Promise.all([import('./snapshot.js'), import('../shared/iconmaker.js'), import('../shared/image.js')]), icons = [];
    for (const f of (state.files.get(rp.id)?.files ?? []).filter((x) => /^textures\/items\/.+\.png$/i.test(x)).slice(0, 40)) { const i = await api('read', rp.id, f).then((d) => decodePng(new Uint8Array(d.data))).catch(() => null); if (i && i.width === i.height && i.width >= 8 && i.width <= 64) icons.push(i); }
    const st = styleOf(icons), v = { size: 16, view: 'front', colors: st.colors, outline: st.outline, name: this.geoId.replace(/^geometry\./, '').replace(/\W+/g, '_').toLowerCase() }; let icon = null;
    await dialog('Crear icono', (close) => {
      const c = h('canvas.pixel', { width: 16, height: 16, style: { width: '160px', height: '160px', imageRendering: 'pixelated', background: '#20242c' } }), said = h('p.hint', { role: 'status' });
      const show = async () => { try { const photo = await decodePng(await snapshot({ g: this.g, img: this.img, size: 512, views: [v.view], clear: true, labels: false })); icon = makeIcon(photo, { ...v, dark: st.dark }); c.width = c.height = v.size; c.getContext('2d').putImageData(new ImageData(icon.data, v.size, v.size), 0, 0); said.textContent = st.from ? `Estilo tomado de los iconos del addon: ${st.from}` : ''; } catch (e) { icon = null; said.textContent = e.message; } };
      const pick = (k, label, l) => h('label.field', {}, label, h('select', { onchange: (e) => { v[k] = k === 'size' ? +e.target.value : e.target.value; show(); } }, l.map(([a, t]) => h('option', { value: a, selected: a === v[k] }, t))));
      const go = async (e) => { e.preventDefault(); if (!icon) return; const rel = `textures/items/${v.name.trim().replace(/\.png$/i, '')}.png`; try { const w = await api('write', rp.id, rel, await encodePng(icon), null); if (w.exists) { said.textContent = `«${rel}» ya existe: escribe otro nombre`; return; } close(); toast('Icono creado: ' + rel); } catch (x) { fail(x); } };
      show();
      return h('form', { onsubmit: go }, h('div.row', {}, c, h('div.grow', {}, pick('size', 'Tamaño', [[16, '16 × 16'], [32, '32 × 32']]), pick('view', 'Lado', [['front', 'Frente'], ['left', 'Lado izquierdo'], ['right', 'Lado derecho'], ['three_quarter', 'Tres cuartos']]), h('label.field', {}, 'Tonos', h('input', { type: 'number', min: 3, max: 32, value: v.colors, oninput: (e) => { v.colors = Math.max(3, Math.min(32, +e.target.value || 3)); show(); } })), h('label.check', {}, h('input', { type: 'checkbox', checked: v.outline, onchange: (e) => { v.outline = e.target.checked; show(); } }), h('span', {}, 'Borde oscuro')))), h('label.field', {}, 'Nombre', h('input', { value: v.name, required: true, pattern: '[\\w.\\/\\-]+', spellcheck: false, oninput: (e) => { v.name = e.target.value; } })), said, h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Crear icono')));
    });
  }
  remove() {
    if (this.mode !== 'edit' || !this.sel.length) return;
    const tops = this.topBones(), gone = new Set(tops.flatMap((s) => [s.bone, ...G.descendants(this.g, s.bone).map((b) => b.name)]));
    this.edit([...this.sel.filter((s) => s.index != null && !gone.has(s.bone)).sort((a, b) => b.index - a.index).map((s) => ({ op: 'remove_cube', bone: s.bone, index: s.index })), ...tops.map((s) => ({ op: 'remove_bone', bone: s.bone }))], []);
  }
  duplicate() {
    if (this.mode !== 'edit' || !this.sel.length || !this.can()) return;
    const sel = [];
    const w = structuredClone(this.g), ops = [];
    for (const s of this.topBones()) { const o = { op: 'duplicate_bone', bone: s.bone }; sel.push({ bone: G.applyOps(w, [o])[0], index: null }); ops.push(o); }
    for (const s of this.sel.filter((x) => x.index != null)) { const o = { op: 'duplicate', bone: s.bone, index: s.index }; G.applyOps(w, [o]); ops.push(o); sel.push({ bone: s.bone, index: G.cubesOf(G.boneOf(w, s.bone)).length - 1 }); }
    this.edit(ops, sel);
  }
  copy() { if (this.sel.length) state.clipCubes = this.sel.flatMap((s) => { const b = G.boneOf(this.g, s.bone); return s.index == null ? G.cubesOf(b) : [G.cubesOf(b)[s.index]]; }).map((c) => structuredClone(c)); }
  paste() { if (!state.clipCubes?.length || this.mode !== 'edit') return; const ops = [], bone = this.needBone(ops), n = G.cubesOf(G.boneOf(this.g, bone)).length; this.edit([...ops, ...state.clipCubes.map((c) => ({ op: 'add_cube', bone, ...c }))], state.clipCubes.map((_, i) => ({ bone, index: n + i }))); }
  mirror() {
    const b = this.main;
    if (!b) { toast('Selecciona primero la pieza que quieres reflejar'); return; }
    if (b.index == null && G.otherSide(b.bone) !== b.bone) { this.edit([{ op: 'mirror_bone', bone: b.bone }]); return; }
    const n = G.cubesOf(this.mainBone).length, l = this.sel.filter((s) => s.bone === b.bone), src = b.index == null ? G.cubesOf(this.mainBone) : l.map((s) => G.cubesOf(this.mainBone)[s.index]);
    this.edit(src.map((c) => ({ op: 'add_cube', bone: b.bone, ...G.mirrorCube(c) })), src.map((_, i) => ({ bone: b.bone, index: n + i })));
  }
  centerPivot() {
    const ops = this.sel.flatMap((s) => { const b = G.boneOf(this.g, s.bone), l = (s.index == null ? G.cubesOf(b) : [G.cubesOf(b)[s.index]]).flatMap(G.cubeCorners); return l.length ? [{ op: 'pivot', bone: s.bone, ...(s.index != null ? { index: s.index } : {}), pivot: [0, 1, 2].map((i) => (Math.min(...l.map((v) => v[i])) + Math.max(...l.map((v) => v[i]))) / 2) }] : []; });
    if (ops.length) this.edit(ops);
  }
  flip(axis) { const l = this.topBones().map((s) => s.bone); this.edit([{ op: 'flip', axis, ...(l.length ? { bones: l.flatMap((n) => [n, ...G.descendants(this.g, n).map((b) => b.name)]) } : {}) }]); }
  turn(axis, deg) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...[[1, 0, 0], [0, 1, 0], [0, 0, 1]][axis]), deg * D);
    this.edit(this.sel.map((s) => { const b = G.boneOf(this.g, s.bone), it = s.index == null ? b : G.cubesOf(b)[s.index], rotation = r3(eulerFile(q.clone().multiply(quatFile(G.vec(it.rotation))))); return s.index == null ? { op: 'set_bone', bone: s.bone, rotation } : { op: 'set_cube', bone: s.bone, index: s.index, rotation }; }));
  }
  /** Reparte el UV y mueve la pintura a su nuevo sitio. */
  async autoUv() {
    if (!this.can()) return;
    const r = await dialog('Repartir la textura', (close) => {
      const mode = h('select', {}, h('option', { value: 'auto' }, 'Automático'), h('option', { value: 'face' }, 'Por cara (aprovecha mejor el espacio)'), h('option', { value: 'box' }, 'De caja (como los modelos de Minecraft)')), density = h('select', {}, [1, 2, 4, 8].map((n) => h('option', { value: n }, n === 1 ? '16 px por bloque (Minecraft)' : `${n * 16} px por bloque`))), share = h('input', { type: 'checkbox' }), keep = h('input', { type: 'checkbox', checked: !!this.img });
      return h('form', { onsubmit: (e) => { e.preventDefault(); close({ mode: mode.value, density: +density.value, share: share.checked, keep: keep.checked }); } }, h('label.field', {}, 'Tipo de UV', mode), h('label.field', {}, 'Detalle', density), h('label.check', {}, share, h('span', {}, 'Las piezas iguales comparten dibujo')), this.img && h('label.check', {}, keep, h('span', {}, 'Conservar lo que ya está pintado')), h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Repartir')));
    });
    if (!r) return;
    const g0 = structuredClone(this.g), { keep, ...o } = r;
    try { G.applyOps(this.g, [{ op: 'auto_uv', ...o }]); } catch (e) { fail(e); return; }
    const more = [];
    if (this.img && (await this.texReady()) && !this.tex.ed.readOnly) { const d = this.g.description; if (keep) this.tex.ed.each((img) => Paint.remap(g0, img, this.g, 1)); else this.tex.ed.replace(Paint.newImage(d.texture_width, d.texture_height)); more.push(this.tex.tab); }
    this.commit(more); this.syncTexture(true); this.uv.fit(); this.build(); this.panels();
  }
  /** Tamaño del UV del modelo, con o sin ajustar las coordenadas a la vez. */
  async uvSize() {
    if (!this.can()) return;
    const [w0, h0] = this.uv.size, img = this.img, HOW = { uv: ['Compensar UV', 'El dibujo se queda en su sitio: cada cara sigue viendo lo mismo.'], scale: ['Compensar UV y escala', 'Como la anterior, y además las piezas crecen o encogen en la misma proporción. Las animaciones que mueven huesos no se ajustan.'], keep: ['Mantener UV', 'Los números no cambian, así que cada cara pasa a ver otra parte del dibujo.'] };
    const r = await dialog('Tamaño del UV', (close) => {
      const a = h('input', { type: 'number', min: 1, max: 8192, step: 1, value: w0, required: true }), b = h('input', { type: 'number', min: 1, max: 8192, step: 1, value: h0, required: true }), link = h('input', { type: 'checkbox', checked: true });
      const how = h('select', { onchange: () => show() }, Object.entries(HOW).map(([k, [l]]) => h('option', { value: k }, l))), hint = h('p.hint'), out = h('p.dim', { role: 'status' }), err = h('p.error', { role: 'alert' });
      const show = () => {
        const x = +a.value, y = +b.value, some = this.g.bones.some((q) => G.cubesOf(q).some((c) => !c.uv || Array.isArray(c.uv)));
        hint.textContent = HOW[how.value][1] + (how.value !== 'keep' && some && (x !== w0 || y !== h0) ? ' Las piezas con «UV de caja» que lo necesiten pasan a «UV por cara».' : '');
        out.textContent = img && x > 0 && y > 0 ? `Textura de ${img.width} × ${img.height} px: ${+(img.width / x).toFixed(3)} × ${+(img.height / y).toFixed(3)} px por unidad` : '';
        err.textContent = '';
      };
      const set = (x, y) => { a.value = Math.max(1, Math.round(x)); b.value = Math.max(1, Math.round(y)); show(); };
      a.oninput = () => { if (link.checked && +a.value > 0) b.value = Math.max(1, Math.round((+a.value * h0) / w0)); show(); };
      b.oninput = () => { if (link.checked && +b.value > 0) a.value = Math.max(1, Math.round((+b.value * w0) / h0)); show(); };
      show();
      return h('form', { onsubmit: (e) => { e.preventDefault(); if (how.value === 'scale' && +a.value * h0 !== +b.value * w0) { err.textContent = 'Para escalar también las piezas, el ancho y el alto tienen que cambiar en la misma proporción'; return; } close({ width: +a.value, height: +b.value, adjust: how.value }); } },
        h('div.row', {}, h('label.field', {}, 'Ancho', a), h('label.field', {}, 'Alto', b)), h('label.check', {}, link, h('span', {}, 'Mantener la proporción')),
        h('div.row.wrap', {}, button('Original', () => set(w0, h0), { cls: 'small' }), img && button('Igualar a la textura', () => set(img.width, img.height), { cls: 'small' }), button('× 2', () => set(+a.value * 2, +b.value * 2), { cls: 'small' }), button('× ½', () => set(+a.value / 2, +b.value / 2), { cls: 'small' })),
        h('label.field', {}, 'Coordenadas', how), hint, out, err, h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Aplicar')));
    });
    if (!r || (r.width === w0 && r.height === h0)) return;
    this.edit([{ op: 'uv_resize', ...r }]); this.uv.fit();
  }
  async newTexture() {
    const rp = state.project?.rp;
    if (!rp || !this.can()) return;
    const folder = this.users?.some((u) => u.kind === 'block') || /^models\/blocks\//.test(this.file.rel) ? 'blocks' : this.users?.some((u) => u.kind === 'attachable') ? 'items' : 'entity';
    const blank = this.g.bones.every((b) => G.cubesOf(b).every((c) => Array.isArray(c.uv) && c.uv[0] === 0 && c.uv[1] === 0));
    const r = await dialog('Nueva textura', (close) => {
      const path = h('input', { value: `textures/${folder}/${this.geoId.replace(/^geometry\./, '').replace(/[^a-z0-9_]/gi, '_').toLowerCase()}`, spellcheck: false }), base = h('select', {}, h('option', { value: 'template' }, 'Plantilla: cada cara de un color'), h('option', { value: '' }, 'Transparente'), Object.keys(Paint.MATERIALS).map((m) => h('option', { value: m }, MATERIAL[m] ?? m))), color = h('input', { type: 'color', value: '#8a8f99' }), den = h('select', {}, [1, 2, 4, 8].map((n) => h('option', { value: n }, `${n * 16} px`))), uv = h('input', { type: 'checkbox', checked: blank }), err = h('p.error', { role: 'alert' });
      const go = (e) => { e.preventDefault(); const p = path.value.trim().replace(/\.png$/i, ''); if (!/^textures\/[a-z0-9_./-]+$/.test(p) || /\.\.|\/\//.test(p)) { err.textContent = 'La ruta debe empezar por textures/ y usar minúsculas, números, _ y /'; return; } if (state.files.get(rp.id)?.files.includes(p + '.png')) { err.textContent = 'Ya existe esa textura'; return; } close({ p, base: base.value, color: color.value, den: +den.value, uv: uv.checked }); };
      return h('form', { onsubmit: go }, h('label.field', {}, 'Ruta', path), h('div.formgrid', {}, h('label.field', {}, 'Relleno', base), h('label.field', {}, 'Color', color), h('label.field', {}, 'Píxeles por bloque', den)), h('label.check', {}, uv, h('span', {}, 'Repartir el UV para que ninguna cara comparta dibujo')), err, h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Crear')));
    });
    if (!r) return;
    if (r.uv && !this.edit([{ op: 'auto_uv' }])) return;
    const d = this.g.description, img = r.base === 'template' ? Paint.template(this.g, r.den) : Paint.newImage(d.texture_width * r.den, d.texture_height * r.den);
    if (r.base && r.base !== 'template') Paint.paintOps(img, this.g, [{ op: 'fill', material: r.base, color: r.color, edges: 0.7 }]);
    const w = await api('write', rp.id, r.p + '.png', await encodePng(img), null);
    if (w.exists) throw new Error('Ya existe esa textura');
    await refresh(rp.id);
    state.index.get('texture')?.set(r.p, [rp.id, r.p + '.png']);
    this.texPaths = [...new Set([r.p, ...(this.texPaths ?? [])])];
    await this.setTexture(r.p);
    if (!this.users?.length) toast('Textura creada. Para verla en el juego, asígnala en la entidad, el bloque o el objeto que use este modelo.');
  }
  async exportAs(kind) {
    const name = this.geoId.replace(/^geometry\./, '');
    if (this.hidden.size) toast(kind === 'bbmodel' ? 'Se exporta el modelo entero. Lo oculto se abrirá oculto en Blockbench.' : 'Se exporta el modelo entero, también las piezas ocultas.');
    if (kind === 'png') { const { snapshot } = await import('./snapshot.js'); download(name + '.png', await snapshot({ g: this.g, img: this.img, size: 1024 }), 'image/png'); return; }
    if (kind === 'bbmodel') {
      const { toBbmodel, bbLosses } = await import('../shared/bbmodel.js'), ids = [...new Set((this.users ?? []).flatMap((u) => u.animations))], files = new Map(), anims = [], lost = [];
      for (const id of ids) { const x = state.index.get('animation')?.get(id); if (x) files.set(x.join('/'), [x, [...(files.get(x.join('/'))?.[1] ?? []), id]]); }
      if (this.anim && !files.size) files.set('esta', [null, null]);
      for (const [x, only] of files.values()) { const t = x ? await this.docs.open(...x) : this.anim.tab, j = t?.model && tryJsonc(t.model.getValue()); if (j?.animations) anims.push(only ? { animations: Object.fromEntries(Object.entries(j.animations).filter(([k]) => only.includes(k))) } : j); }
      const more = []; for (const p of (this.texPaths ?? []).filter((p) => p !== this.tex?.path).slice(0, 15)) { const f2 = textureFile(p), img = f2 && !f2[0].startsWith('vanilla') && await texture(p); if (img) more.push({ name: p, png: await encodePng(img) }); }
      const out = toBbmodel(this.g, this.img ? await encodePng(this.img) : null, this.tex?.path, { anims, more, lost, hidden: this.hidden }); lost.unshift(...bbLosses(this.g));
      const ctrl = (this.users ?? []).flatMap((u) => u.animations).filter((x) => x.startsWith('controller.')); if (ctrl.length) lost.push(`Los controladores de animación: ${ctrl.slice(0, 4).join(', ')}`);
      if (lost.length && !await confirmBox('Exportar .bbmodel', `Esto no se puede guardar en un .bbmodel: ${lost.slice(0, 12).join('. ')}.`, 'Exportar')) return;
      download(name + '.bbmodel', JSON.stringify(out), 'application/json'); return;
    }
    const was = this.seen(); if (was.hidden.size) { this.putHidden(new Set()); this.build(); await this.flatsDone; }
    resetPose(this.model); this.root.updateMatrixWorld(true);
    const o = this.model.group.clone(), drop = [];
    if (was.hidden.size) { Object.assign(this, was); this.build(); }
    o.traverse((x) => { if (x.isLine) drop.push(x); else if (x.isMesh) { x.geometry = x.geometry.clone(); x.geometry.deleteAttribute('color'); x.visible = true; x.userData = {}; } });
    drop.forEach((x) => x.removeFromParent());
    if (kind === 'obj') {
      const { OBJExporter } = await import('three/addons/exporters/OBJExporter.js');
      o.traverse((x) => { const u = x.isMesh && x.geometry.attributes.uv; if (u) for (let i = 0; i < u.count; i++) u.setY(i, 1 - u.getY(i)); });
      download(name + '.obj', new OBJExporter().parse(o), 'text/plain');
      if (this.img) download(name + '.png', await encodePng(this.img), 'image/png');
    } else {
      const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
      const c = h('canvas', { width: this.img?.width ?? 1, height: this.img?.height ?? 1 }), g = c.getContext('2d');
      if (this.img) g.putImageData(new ImageData(this.img.data.slice(), this.img.width, this.img.height), 0, 0); else { g.fillStyle = '#9db7dc'; g.fillRect(0, 0, 1, 1); }
      const t = new THREE.CanvasTexture(c); t.flipY = false; t.magFilter = t.minFilter = THREE.NearestFilter;
      const mat = new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.05, side: THREE.DoubleSide });
      o.traverse((x) => { if (x.isMesh) x.material = mat; });
      download(name + '.glb', await new GLTFExporter().parseAsync(o, { binary: true }), 'model/gltf-binary');
      t.dispose(); mat.dispose();
    }
    o.traverse((x) => x.geometry?.dispose());
    this.pose(); this.view.draw();
  }

  // ---------- Presentación ----------
  displayPose() {
    if (this.ghost) { this.ghost.removeFromParent(); this.ghost.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.ghost = null; }
    if (this.mode !== 'display' || !this.root) return;
    const t = { ...DISPLAY_DEFAULT[this.slot], ...this.g.item_display_transforms?.[this.slot] }, T = G.vec(t.translation), R = G.vec(t.rotation), S = G.vec(t.scale, [1, 1, 1]);
    // El modelo de un bloque gira alrededor de su centro
    this.model.group.position.set(0, -0.5, 0);
    this.root.rotation.set(R[0] * D, R[1] * D, R[2] * D, 'XYZ'); this.root.scale.set(...S.map((x) => x || 0.001));
    const p = { gui: [0, 0.5, 0], fixed: [0, 0.5, 0], ground: [0, 0.12, 0], head: [0, 1.75, 0], thirdperson_righthand: [-0.37, 0.78, -0.12], thirdperson_lefthand: [0.37, 0.78, -0.12], firstperson_righthand: [-0.5, 1.2, -0.7], firstperson_lefthand: [0.5, 1.2, -0.7] }[this.slot];
    this.root.position.set(p[0] + T[0] / 16, p[1] + T[1] / 16, p[2] + T[2] / 16);
    if (/person|head/.test(this.slot)) { // figura sencilla con las medidas del jugador
      this.ghost = new THREE.Group();
      for (const [x, y, z, w, hh, d] of [[0, 28, 0, 8, 8, 8], [0, 18, 0, 8, 12, 4], [-6, 18, 0, 4, 12, 4], [6, 18, 0, 4, 12, 4], [-2, 6, 0, 4, 12, 4], [2, 6, 0, 4, 12, 4]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w / 16, hh / 16, d / 16), new THREE.MeshBasicMaterial({ color: 0x5b6b84, transparent: true, opacity: 0.35 })); m.position.set(x / 16, y / 16, z / 16); this.ghost.add(m); }
      this.view.scene.add(this.ghost);
    }
  }

  // ---------- Interfaz ----------
  panels(light = false) {
    if (this.dead || !this.g) return;
    this.toolbar(); this.outliner(); this.uv.fill();
    this.opts.hidden = this.mode !== 'paint'; if (this.mode === 'paint') this.painter.options(this.opts);
    this.bottom.hidden = this.mode !== 'animate';
    this.side.replaceChildren(); this.props = null; if (this.mode !== 'display') this.handView(false);
    if (this.mode === 'edit') this.editPanel(); else if (this.mode === 'paint') this.painter.panel(this.side); else if (this.mode === 'animate') this.time.panel(this.side, light); else this.displayPanel();
    const n = this.g.bones.reduce((a, b) => a + G.cubesOf(b).length, 0), b = G.bounds(this.g);
    this.info.textContent = `${n} cubos · ${this.g.bones.length} huesos${b ? ` · ${b.size.map((x) => G.round(x, 1)).join(' × ')}` : ''}`;
    this.hints.replaceChildren(hintBar(HINTS[this.mode]));
  }
  toolbar() {
    const sel = (label, value, list, set) => h('select', { title: label, 'aria-label': label, onchange: (e) => { set(list[e.target.selectedIndex][0]); } }, list.map(([v, l]) => h('option', { selected: v === value }, l)));
    const modes = MODES.filter(([id]) => (this.type === 'rp_model' ? !this.readOnly || id !== 'paint' : id === 'animate'));
    const panel = ['edit', 'paint'].includes(this.mode);
    this.bar.replaceChildren(...[
      panel && h('button.tool', { title: 'Mostrar u ocultar la textura y el UV', 'aria-label': 'Panel de textura', 'aria-pressed': String(this.uv.shown), onclick: () => { memory.uv = !this.uv.shown; this.uv.fill(); this.toolbar(); } }, icon('panel', 17)), panel && h('span.bar'),
      ...(this.mode === 'edit' || this.mode === 'animate' ? TOOLS.filter(([id]) => fits(id, this.mode)).map(([id, ic, label, title]) => h('button.tool', { title, 'aria-label': label, 'aria-pressed': String(id === this.tool), onclick: () => this.setTool(id) }, icon(ic, 17))) : []),
      ...(this.mode === 'paint' ? this.painter.tools() : []),
      ...(this.mode === 'edit' && !this.readOnly ? [button('Cubo', () => this.addCube(), { ic: 'plus', title: 'Añadir cubo' }), button('Forma', () => this.addShape(), { ic: 'plus', title: 'Añadir forma redondeada o compleja' }), button('', () => this.mirror(), { ic: 'mirror', title: 'Reflejar en el otro lado' })] : []),
      ['edit', 'animate'].includes(this.mode) && h('span.bar'),
      this.mode === 'edit' && sel('Ejes', memory.space, [['bone', 'Ejes del hueso'], ['global', 'Ejes globales'], ['local', 'Ejes propios']], (v) => { memory.space = v; this.attach(); this.view.draw(); }),
      this.mode === 'animate' && this.tool === 'ik' && sel('Huesos que se doblan', memory.chain, [1, 2, 3, 4, 5, 6].map((n) => [n, `${n} huesos`]), (v) => { memory.chain = v; this.overlay(); this.view.draw(); }),
      this.mode === 'animate' && this.tool === 'ik' && h('button.btn.ghost.small', { type: 'button', 'aria-pressed': String(!!this.time.poling), title: 'Mover el punto hacia el que se doblan el codo o la rodilla', onclick: () => this.time.guide() }, 'Guía'),
      this.mode === 'animate' && this.tool === 'ik' && this.time.poling && button('Quitar guía', () => this.time.guide(false, true), { cls: 'ghost small' }),
      ['edit', 'animate'].includes(this.mode) && sel('Ajuste al mover', memory.snap, [[1, '1 px'], [0.5, '0,5 px'], [0.25, '0,25 px'], [0.1, '0,1 px'], [0, 'Libre']], (v) => { memory.snap = v; }),
      ['edit', 'animate'].includes(this.mode) && sel('Ajuste al girar', memory.turn, [[45, '45°'], [22.5, '22,5°'], [15, '15°'], [5, '5°'], [1, '1°'], [0, 'Libre']], (v) => { memory.turn = v; this.attach(); }),
      h('span.sep'),
      !this.readOnly && button('', () => this.undo(), { ic: 'undo', title: 'Deshacer (Ctrl+Z)' }), !this.readOnly && button('', () => this.redo(), { ic: 'redo', title: 'Rehacer (Ctrl+Y)' }),
      button('Vista', (e) => { const r = e.currentTarget.getBoundingClientRect(); menu(r.left, r.bottom + 4, [...VIEWS.map(([l, d]) => ({ label: l, run: () => this.look(d) })), '-', { label: memory.ortho ? 'Usar perspectiva' : 'Quitar la perspectiva', run: () => { memory.ortho = !memory.ortho; this.view.camera.fov = memory.ortho ? 5 : 45; this.look(this.dir); } }, { label: this.quad.on ? 'Volver a una sola vista' : 'Cuatro vistas a la vez', key: '5', run: () => this.quads() }, ...this.work.data.cameras.map((c) => ({ label: `Ir a «${c.name}»`, run: () => this.work.goCamera(c) })), this.work.own && { label: 'Guardar esta vista…', run: () => this.work.addCamera() }, this.work.data.cameras.length > 0 && { label: 'Quitar las vistas guardadas', run: () => { this.work.data.cameras = []; this.work.save(); } }, { label: memory.locators === false ? 'Mostrar los localizadores' : 'Ocultar los localizadores', run: () => { memory.locators = memory.locators === false; this.overlay(); this.view.draw(); } }, { label: memory.bounds ? 'Ocultar los límites visibles' : 'Mostrar los límites visibles', run: () => { memory.bounds = !memory.bounds; this.overlay(); this.view.draw(); } }, { label: 'Mostrar u ocultar la cuadrícula', run: () => { this.grid.visible = !this.grid.visible; this.view.draw(); } }, '-', ...[['texture', 'Con textura'], ['game', 'Como en el juego'], ['pbr', 'Brillo y relieve (aproximado)'], ['solid', 'Color liso'], ['parts', 'Color de cada pieza'], ['wire', 'Solo aristas']].map(([v, l]) => ({ label: (memory.shade === v ? '✓ ' : '') + l, run: () => this.setShade(v) })), ...(memory.shade === 'game' ? ['-', ...['day', 'sunset', 'night', 'cave'].map((k) => ({ label: (this.skins.env === k ? '✓ ' : '') + ENVS[k].label, run: () => { this.skins.env = k; this.build(); } }))] : [])]); }, { ic: 'eye' }),
      button('Más', (e) => { const r = e.currentTarget.getBoundingClientRect(); menu(r.left, r.bottom + 4, this.actions()); }, { ic: 'gear' }),
      h('div.seg.modes', { role: 'tablist' }, modes.map(([id, ic, label]) => h('button.tool', { role: 'tab', class: 'm-' + id, 'aria-selected': String(id === this.mode), 'aria-pressed': String(id === this.mode), onclick: () => this.setMode(id) }, icon(ic, 17), h('span', {}, label)))),
    ].filter(Boolean));
  }
  actions() {
    const own = !this.readOnly && !this.geoRead;
    return [
      own && { label: 'Nuevo hueso', key: 'Ctrl+G', run: () => this.addBone() }, own && this.sel.length > 0 && { label: 'Duplicar', key: 'Ctrl+D', run: () => this.duplicate() },
      ...(own ? [['Voltear de izquierda a derecha', 'x'], ['Voltear de arriba abajo', 'y'], ['Voltear de delante atrás', 'z']].map(([label, a]) => ({ label, run: () => this.flip(a) })) : []),
      ...(own && this.sel.length ? [['Girar 90° en X', 0], ['Girar 90° en Y', 1], ['Girar 90° en Z', 2]].map(([label, a]) => ({ label, run: () => this.turn(a, 90) })) : []),
      own && (this.mainCube || (this.mainBone && G.cubesOf(this.mainBone).length === 1)) && { label: 'Cortar cubo…', key: 'K', run: () => cutCube(this) }, own && { label: 'Cambiar nombres en lote…', run: () => renameMany(this) }, this.work.own && this.sel.length > 0 && { label: 'Guardar la selección como grupo…', run: () => this.work.addGroup() },
      own && { label: 'Añadir desde una imagen…', run: () => imageToCubes((cubes, img, o) => this.fromImage(cubes, img, o)) },
      own && this.mainBone && G.cubesOf(this.mainBone).length > 0 && { label: 'Repartir sobre una esfera…', run: () => this.onSphere().catch(fail) },
      own && this.sel.length > 0 && { label: 'Centrar el pivote', run: () => this.centerPivot() },
      own && { label: 'Centrar el modelo y apoyarlo en el suelo', run: () => this.edit([{ op: 'center', ground: true }]) }, own && { label: 'Escalar…', run: async () => { const v = await prompt('Escalar', 'Factor (2 = el doble)', '1.5', { check: (x) => (+x > 0 && +x <= 64 ? null : 'Escribe un número mayor que 0') }); if (v) this.edit([{ op: 'scale', factor: +v, ...(this.main ? { bones: [...new Set(this.sel.flatMap((s) => [s.bone, ...G.descendants(this.g, s.bone).map((b) => b.name)]))], around: G.vec(this.mainBone.pivot) } : {}) }]); } },
      own && '-', own && { label: 'Repartir la textura (UV)…', run: () => this.autoUv() }, own && { label: 'Nueva textura…', run: () => this.newTexture() }, own && this.img && { label: 'Buscar sitio en la textura…', run: () => this.skins.place().catch(fail) }, own && this.img && { label: 'Limpiar lo que no se usa…', run: () => this.skins.clean().catch(fail) }, { label: 'Imagen de referencia…', run: () => this.pickReference() },
      { label: 'Revisar el modelo', run: () => this.report() }, '-',
      ...(own ? pluginCommands('model').map((c) => ({ label: `${c.label} (${c.plugin})`, run: c.run })) : []),
      { label: 'Exportar GLB (glTF)', run: () => this.exportAs('glb') }, { label: 'Exportar OBJ', run: () => this.exportAs('obj') }, { label: 'Exportar .bbmodel', run: () => this.exportAs('bbmodel') }, { label: 'Guardar captura PNG', run: () => this.exportAs('png') }, { label: 'Crear icono…', run: () => this.makeIcon().catch(fail) },
    ];
  }
  pickReference() { const i = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', onchange: () => i.files[0] && this.work.addRef(i.files[0]).catch(() => toast('Esa imagen no se puede leer', 'error')) }); i.click(); }
  /** Añade una imagen como pieza con grosor. Su dibujo se copia debajo del que ya hay, sin mover nada. */
  async fromImage(cubes, img, o) {
    const [w, hh] = this.uv.size, own = this.img && (await this.texReady()) && !this.tex.ed.readOnly, k = own ? this.img.width / w : 1;
    if (own && (k !== Math.round(k) || this.img.height / hh !== k)) { toast('La textura no encaja con el tamaño del UV del modelo. Iguálalos antes en «Tamaño del UV».', 'error'); return; }
    const W = Math.max(w, img.width), H = hh + img.height, name = G.uniqueName(this.g, o.name), at = this.mainBone ? G.vec(this.mainBone.pivot) : [0, 0, 0];
    if (W > 4096 || H > 4096) { toast('No cabe: la textura pasaría de 4096 píxeles', 'error'); return; }
    for (const c of cubes) { c.origin = c.origin.map((x, i) => G.round(x + at[i])); for (const q of Object.values(c.uv)) q.uv[1] += hh; }
    try { G.applyOps(this.g, [{ op: 'texture_size', width: W, height: H }, { op: 'add_bone', name, pivot: at, cubes }]); } catch (e) { fail(e); return; }
    const more = [];
    if (own) { const src = Paint.newImage(img.width * k, img.height * k); for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) { const a = (Math.floor(y / k) * img.width + Math.floor(x / k)) * 4; src.data.set(img.data.subarray(a, a + 4), (y * src.width + x) * 4); } this.tex.ed.grow(W * k, H * k, src, 0, hh * k); more.push(this.tex.tab); }
    this.sel = [{ bone: name, index: null }]; this.commit(more); this.syncTexture(true); this.uv.fit(); this.build(); this.panels();
    if (!own) toast('Las piezas están puestas, pero este modelo no tiene una textura propia donde copiar el dibujo.', 'info', 8000);
  }
  get isBlock() { return !!this.users?.some((u) => u.kind === 'block') || /^models\/blocks\//.test(this.file.rel); }
  report() { const l = [...new Set([...G.check(this.g, { block: this.isBlock }), ...inspect(this.g, { block: this.isBlock, img: this.img }).map((x) => x.text)])]; dialog('Revisión del modelo', () => (l.length ? h('ul', {}, l.map((x) => h('li', {}, x))) : h('p', {}, 'No se encontró ningún problema.'))); }

  outliner() {
    const top = this.tree.scrollTop, rows = [], g = this.g, seen = new Set(), typing = document.activeElement === this.find, filter = this.find.value.trim().toLowerCase();
    const isSel = (b, i) => this.sel.some((s) => s.bone === b && s.index === i);
    const own = !this.readOnly && !this.geoRead && this.mode === 'edit';
    const drop = (el, bone) => { el.addEventListener('dragover', (e) => { if (this.dragRow) { e.preventDefault(); el.classList.add('drop'); } }); el.addEventListener('dragleave', () => el.classList.remove('drop')); el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('drop'); const s = this.dragRow; this.dragRow = null; if (!s || s.bone === bone) return; if (s.index == null) this.edit([{ op: 'set_bone', bone: s.bone, parent: bone }]); else this.edit([{ op: 'move_cube', bone: s.bone, index: s.index, to: bone }], [{ bone, index: G.cubesOf(G.boneOf(g, bone)).length }]); }); };
    const row = (depth, s, ic, label, extra) => Object.assign(h('div.obj', { class: isSel(s.bone, s.index) ? 'on' : '', style: { paddingLeft: 6 + depth * 13 + 'px' }, draggable: own, ondragstart: (e) => { if (this.sweep) { e.preventDefault(); return; } this.dragRow = s; }, ondragend: () => { this.dragRow = null; }, onpointerenter: () => this.hover(s), onpointerleave: () => this.hover(null), onclick: (e) => { this.select(s, e.ctrlKey || e.metaKey || e.shiftKey); }, oncontextmenu: (e) => { e.preventDefault(); if (!isSel(s.bone, s.index)) this.select(s); menu(e.clientX, e.clientY, [...sight(), ...(own ? ['-', s.index == null && { label: 'Cambiar nombre', run: () => this.rename(s.bone) }, { label: 'Duplicar', run: () => this.duplicate() }, { label: 'Reflejar en el otro lado', run: () => this.mirror() }, s.index == null && { label: 'Sacar de su grupo', run: () => this.edit([{ op: 'set_bone', bone: s.bone, parent: null }]) }, '-', { label: 'Eliminar', danger: true, run: () => this.remove() }] : [])]); }, ondblclick: () => { if (own && s.index == null) this.rename(s.bone); } }, extra, icon(ic, 14), h('span', {}, label)), { piece: s });
    const sight = () => [{ label: this.sel.every((x) => this.eyeOff(x)) ? 'Mostrar' : 'Ocultar', run: () => { const was = this.seen(); this.cover(this.sel, !this.sel.every((x) => this.eyeOff(x))); this.doneHidden(was); } }, ...(this.mode === 'display' ? [] : [{ label: this.only.size ? 'Volver a ver lo demás' : 'Ver solo lo elegido', key: this.mode === 'edit' ? 'I' : 'J', run: () => this.onlySel() }]), this.hidden.size > 0 && { label: 'Mostrar todo', run: () => this.showAll() }].filter(Boolean);
    const eye = (s) => h('button.eye.see', { type: 'button', onpointerdown: (e) => this.eyeDown(e, s), onclick: (e) => { e.stopPropagation(); if (e.detail) return; if (e.altKey) this.toggleOthers(s); else { const was = this.seen(), many = this.sel.length > 1 && isSel(s.bone, s.index), i = [...this.tree.querySelectorAll('.obj')].indexOf(e.currentTarget.closest('.obj')); this.cover(many ? this.sel : [s], !this.eyeOff(s)); this.doneHidden(was); this.tree.querySelectorAll('.obj')[i]?.querySelector('.see').focus(); } }, ondblclick: (e) => e.stopPropagation() });
    const walk = (b, depth) => {
      if (seen.has(b.name)) return;
      seen.add(b.name);
      const kids = G.childrenOf(g, b.name), cubes = this.mode === 'animate' ? [] : G.cubesOf(b), full = kids.length + cubes.length > 0, open = this.open.has(b.name);
      const el = row(depth, { bone: b.name, index: null }, 'folder', b.name, h('button.chev', { class: open ? 'open' : '', 'aria-label': 'Desplegar', style: { visibility: full ? 'visible' : 'hidden' }, onclick: (e) => { e.stopPropagation(); if (open) this.open.delete(b.name); else this.open.add(b.name); this.outliner(); } }, icon('chevron', 12)));
      const shut = this.work.data.locked.includes(b.name), tone = this.work.data.colors[b.name];
      if (this.work.own && this.mode === 'edit') el.append(h('button.tone', { type: 'button', title: 'Color de la pieza', 'aria-label': 'Color de la pieza', class: tone ? 'has' : '', style: tone ? { '--tone': tone } : null, onclick: (e) => { e.stopPropagation(); this.work.pickColor(b.name, e.clientX, e.clientY); } }), h('button.eye.lock', { title: shut ? 'Desbloquear' : 'Bloquear', 'aria-label': shut ? 'Desbloquear' : 'Bloquear', 'aria-pressed': String(shut), class: shut ? 'off' : '', onclick: (e) => { e.stopPropagation(); this.work.lock(b.name); } }, icon('lock', 14)));
      el.append(eye({ bone: b.name, index: null }));
      if (own) drop(el, b.name);
      rows.push(el);
      if (filter) return;
      if (!open) { for (const x of kids.length ? G.descendants(g, b.name) : []) seen.add(x.name); return; }
      kids.forEach((k) => walk(k, depth + 1));
      cubes.forEach((c, i) => rows.push(row(depth + 1, { bone: b.name, index: i }, 'cube', `Cubo ${i + 1}`, h('span.chev'))) && rows.at(-1).append(eye({ bone: b.name, index: i })));
    };
    if (!this.opened) { this.opened = true; if (g.bones.length <= 24) for (const b of g.bones) if (G.childrenOf(g, b.name).length) this.open.add(b.name);
      // Con un único hueso raíz se despliega hasta donde empieza a haber partes
      for (let l = g.bones.filter((b) => !b.parent), n = 0; l.length === 1 && n < 8; n++) { this.open.add(l[0].name); l = G.childrenOf(g, l[0].name); } }
    if (filter) { for (const b of g.bones) if (b.name.toLowerCase().includes(filter)) walk(b, 0); for (const b of g.bones) seen.add(b.name); }
    for (const b of g.bones) if (!b.parent || !G.boneOf(g, b.parent)) walk(b, 0);
    for (const b of g.bones) walk(b, 0); // padres en círculo: se muestran igualmente
    const ids = this.json['minecraft:geometry'].map((x) => x?.description?.identifier).filter((x) => typeof x === 'string');
    this.tree.replaceChildren(...[ids.length > 1 && h('select', { 'aria-label': 'Modelo', onchange: (e) => { this.geoId = ids[e.target.selectedIndex]; this.geoText = null; this.sel = []; this.tex = null; this.map = null; this.linkedOnce = false; this.model = null; this.refresh(); } }, ids.map((x) => h('option', { selected: x === this.geoId }, x))), h('div.row.objhead', {}, h('strong', {}, 'Piezas'), h('small.dim', {}, `${this.sel.length} / ${g.bones.reduce((n, b) => n + 1 + (this.mode === 'animate' ? 0 : G.cubesOf(b).length), 0)}`), h('span.grow'), g.bones.length > 1 && button('', () => { const all = g.bones.some((b) => !this.open.has(b.name)); this.open = new Set(all ? g.bones.map((b) => b.name) : []); this.outliner(); }, { ic: 'list', cls: 'ghost small', title: 'Desplegar o plegar todo' }), this.work.own && this.mode === 'edit' && this.sel.length > 0 && button('', () => this.work.addGroup(), { ic: 'select', cls: 'ghost small', title: 'Guardar la selección como grupo' }), own && button('', () => this.addBone(), { ic: 'bone', cls: 'ghost small', title: 'Nuevo hueso (Ctrl+G)' })), this.allBtn = h('button.btn.small.showall', { type: 'button', hidden: true, onclick: () => this.showAll() }), this.find, this.mode === 'edit' && this.work.groupsRow(), ...rows, !rows.length && h('p.empty', {}, filter ? 'Ninguna pieza se llama así.' : own ? 'Pulsa «Cubo» para empezar.' : 'Sin piezas.')].filter(Boolean));
    this.eyes(); this.tree.scrollTop = top;
    if (typing) this.find.focus();
    if (!typing) this.tree.querySelector('.obj.on')?.scrollIntoView({ block: 'nearest' });
  }
  async rename(n) { const v = await prompt('Cambiar nombre', 'Nombre', n, { check: (x) => (!/^[\w .:-]{1,80}$/.test(x) ? 'Usa letras sin acentos, números, _ . y -' : x.toLowerCase() !== n.toLowerCase() && G.boneOf(this.g, x) ? 'Ya existe un hueso con ese nombre' : null) }); if (v && v !== n) await applyRename(this, [{ op: 'set_bone', bone: n, rename: v }], { [n]: v }); }

  vec(label, value, set, step = 1, placeholder) {
    // Se puede escribir una cuenta: «16/3», «*2» o «+=1» sobre el valor que hay
    const l = [0, 1, 2].slice(0, Array.isArray(value) && value.length === 2 ? 2 : 3).map((i) => h('input.calc', { type: 'text', inputMode: 'decimal', step, value: value?.[i] ?? '', placeholder: placeholder?.[i] ?? '', disabled: this.readOnly || this.geoRead, 'aria-label': `${label} ${'XYZ'[i]}`, title: 'Admite cuentas: 16/3, (4+2)*1,5, *2, +=1', spellcheck: false, autocomplete: 'off',
      onkeydown: (e) => { const d = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (!d) return; e.preventDefault(); const x = e.target, n = calc(x.value || x.placeholder, 0); if (n !== null) { x.value = G.round(n + d * step * (e.shiftKey ? 10 : 1)); x.dispatchEvent(new Event('change', { bubbles: true })); } },
      onchange: (e) => { const x = e.target, now = +(value?.[i] ?? placeholder?.[i] ?? 0); if (x.value.trim() !== '') { const n = calc(x.value, now); if (n === null) { toast(`No entiendo «${x.value}». Escribe un número o una cuenta como 16/3.`, 'error'); x.value = value?.[i] ?? ''; return; } x.value = G.round(n); } set(l.map((q, k) => (q.value === '' ? placeholder?.[k] ?? 0 : +q.value))); } }));
    return h('div.field.inline', {}, h('span', {}, label), h('div.vec', {}, l));
  }
  editPanel() {
    const s = this.main, kids = [], off = this.readOnly || this.geoRead;
    if (!s) kids.push(h('p.hint', {}, 'Haz clic en una pieza para editarla. Alt + clic elige el hueso entero y Mayús + arrastrar elige varias. Arrastra para girar la vista, con el botón derecho para moverla y la rueda para acercar.'), this.modelBox());
    else {
      const box = h('div.pp'), fill = () => {
        const bone = this.mainBone, cube = this.mainCube;
        if (!bone) return;
        const many = this.sel.filter((q) => q.index != null), all = (k, v, old) => { const now = G.vec(old); this.edit(many.map((q) => { const c = G.cubesOf(G.boneOf(this.g, q.bone))[q.index], cur = G.vec(c[k]); return { op: 'set_cube', bone: q.bone, index: q.index, [k]: cur.map((x, i) => (q === s || v[i] !== now[i] ? v[i] : x)) }; })); };
        const set = (o) => this.edit([cube ? { op: 'set_cube', bone: s.bone, index: s.index, ...o } : { op: 'set_bone', bone: s.bone, ...o }]);
        box.replaceChildren(...(cube ? [
          h('strong', {}, `${bone.name} · Cubo ${s.index + 1}${this.sel.length > 1 ? ` (+${this.sel.length - 1})` : ''}`),
          this.vec('Posición', cube.origin, (v) => { const by = v.map((x, i) => x - G.vec(cube.origin)[i]); this.edit(this.sel.map((q) => ({ op: 'move', bone: q.bone, ...(q.index != null ? { index: q.index } : {}), by }))); }, memory.snap || 0.1), this.vec('Tamaño', cube.size, (size) => all('size', size.map((x) => Math.max(0, x)), cube.size), memory.snap || 0.1),
          this.vec('Rotación', cube.rotation ?? [0, 0, 0], (rotation) => all('rotation', rotation, cube.rotation), memory.turn || 1), this.vec('Pivote', cube.pivot, (pivot) => this.edit([{ op: 'pivot', bone: s.bone, index: s.index, pivot }]), memory.snap || 0.1, r3(G.center(cube))),
          h('label.field.inline', {}, h('span', { title: 'Agranda la pieza sin cambiar su textura. Útil para capas de ropa o pelo.' }, 'Inflar'), h('input', { type: 'number', step: 0.1, value: cube.inflate ?? 0, disabled: off, onchange: (e) => this.edit(this.sel.filter((q) => q.index != null).map((q) => ({ op: 'set_cube', bone: q.bone, index: q.index, inflate: +e.target.value || 0 }))) })),
        ] : [
          h('strong', {}, bone.name), this.vec('Pivote', bone.pivot ?? [0, 0, 0], (pivot) => this.edit([{ op: 'pivot', bone: s.bone, pivot }]), memory.snap || 0.1), this.vec('Rotación', bone.rotation ?? [0, 0, 0], (rotation) => set({ rotation }), memory.turn || 1),
          h('label.field.inline', {}, h('span', {}, 'Cuelga de'), h('select', { disabled: off, onchange: (e) => set({ parent: e.target.value || null }) }, h('option', { value: '' }, 'Nada'), this.g.bones.filter((x) => x !== bone && !G.descendants(this.g, bone.name).includes(x)).map((x) => h('option', { value: x.name, selected: x.name.toLowerCase() === bone.parent?.toLowerCase() }, x.name)))),
          h('label.field.inline', {}, h('span', { title: 'Expresión Molang que une el hueso a la mano u otra parte del jugador. Ejemplo: q.item_slot_to_bone_name(c.item_slot)' }, 'Unión'), h('input', { value: bone.binding ?? '', spellcheck: false, disabled: off, onchange: (e) => set({ binding: e.target.value.trim() }) })),
          this.locators(bone, off), textureMeshes(this, bone, off),
        ]).filter(Boolean));
      };
      fill();
      this.props = () => { if (!box.contains(document.activeElement)) fill(); };
      kids.push(section('piece', 'Pieza elegida', box));
      if (this.sel.length > 1 && !off) {
        const items = this.sel.map((q) => ({ bone: q.bone, ...(q.index == null ? {} : { index: q.index }) })), run = (o) => this.edit([{ ...o, axis: this.axis ?? 'x', items }]);
        kids.push(h('details.fold', { open: true }, h('summary', {}, `Alinear ${this.sel.length} piezas`), h('div.foldbody', {}, h('div.seg', { role: 'group', 'aria-label': 'Eje' }, ['x', 'y', 'z'].map((a) => h('button.tool', { 'aria-pressed': String((this.axis ?? 'x') === a), onclick: () => { this.axis = a; this.panels(true); } }, a.toUpperCase()))),
          h('div.row.wrap', {}, [['min', 'Al mínimo'], ['center', 'Al centro'], ['max', 'Al máximo']].map(([to, l]) => button(l, () => run({ op: 'align', to }), { cls: 'small' })), this.sel.length > 2 && button('Repartir', () => run({ op: 'distribute' }), { cls: 'small', title: 'Deja el mismo hueco entre todas las piezas' })), h('p.hint', {}, 'Se alinean con la última pieza elegida.'))));
      }
    }
    kids.push(this.work.refsPanel());
    this.side.append(...kids.filter(Boolean));
  }
  locators(bone, off) {
    const l = Object.entries(bone.locators ?? {});
    return h('details.fold', { open: l.length > 0 }, h('summary', { title: 'Puntos con nombre para partículas, correas y efectos' }, `Localizadores (${l.length})`), h('div.foldbody', {}, l.map(([k, v]) => h('div', {}, h('div.row', {}, h('strong.grow', {}, k), !off && button('', () => this.edit([{ op: 'locator', bone: bone.name, name: k, offset: null }]), { ic: 'trash', cls: 'ghost small', title: 'Eliminar' })), this.vec('Posición', Array.isArray(v) ? v : v?.offset, (offset) => this.edit([{ op: 'locator', bone: bone.name, name: k, offset, rotation: v?.rotation }])))), !off && button('Añadir', async () => { const n = await prompt('Nuevo localizador', 'Nombre', 'efecto', { check: (x) => (/^[\w.-]+$/.test(x) ? null : 'Usa letras sin acentos, números, _ . y -') }); if (n) this.edit([{ op: 'locator', bone: bone.name, name: n }]); }, { ic: 'plus', cls: 'small' })));
  }
  bounds(o) { if (!this.can()) return; Object.assign(this.g.description, o); memory.bounds = true; this.commit(); this.build(); this.panels(); }
  modelBox() {
    const d = this.g.description, off = this.readOnly || this.geoRead, u = this.users ?? [];
    return section('model', 'Modelo', h('div.pp', {}, h('label.field', {}, 'Identificador', h('input', { value: d.identifier, spellcheck: false, disabled: off || u.length > 0, title: u.length ? 'Lo usan otros archivos del addon: cámbialo desde el código' : null, onchange: (e) => { const id = e.target.value.trim(); if (this.edit([{ op: 'identifier', id }])) this.geoId = id; } })),
      h('p.hint', {}, u.length ? `Lo usa: ${u.map((x) => x.id).join(', ')}` : 'Todavía no lo usa ninguna entidad, bloque ni objeto.'), this.vec('Límites: ancho y alto', [d.visible_bounds_width ?? 0, d.visible_bounds_height ?? 0], ([w, hh]) => this.bounds({ visible_bounds_width: Math.max(0, w), visible_bounds_height: Math.max(0, hh) }), 0.5), this.vec('Centro de los límites', d.visible_bounds_offset, (v) => this.bounds({ visible_bounds_offset: v }), 0.5),
      !off && button('Ajustar los límites visibles', () => { memory.bounds = true; this.edit([{ op: 'visible_bounds' }]); }, { cls: 'small', title: 'Evita que el modelo desaparezca al mirarlo de cerca o desde un lado' })));
  }
  textureRow() {
    const cur = this.tex?.path, l = [...new Set([...(this.texPaths ?? []), cur].filter(Boolean))], list = h('datalist#model-textures', {}, idx('texture').filter((t) => state.index.get('texture')?.has(t)).slice(0, 3000).map((t) => h('option', { value: t })));
    return h('div.field', {}, h('div.row.texrow', {}, thumb(this.tex?.ed?.buffer), h('div.texinfo.grow', {}, h('strong', {}, cur?.split('/').pop() ?? 'Sin textura'), h('small.dim', {}, this.img ? `${this.img.width} × ${this.img.height} px` : '')), !this.readOnly && !this.geoRead && button('', () => this.newTexture(), { ic: 'plus', cls: 'ghost small', title: 'Nueva textura' })), this.skins.rows(), h('div.row', {}, h('input', { value: cur ?? '', list: 'model-textures', placeholder: l[0] ?? 'textures/entity/…', spellcheck: false, 'aria-label': 'Textura', onchange: (e) => { const v = e.target.value.trim(); if (v) this.setTexture(v); } })), list);
  }
  /** El objeto o la armadura que usa este modelo, sobre un jugador. */
  handView(on) { if (on && !this.hand) this.hand = new HandPose(this, this.users.filter((u) => u.kind === 'attachable' && state.index.get('attachable')?.has(u.id))); else if (!on && this.hand) { const x = this.hand; this.hand = null; x.dispose(); } }
  displayPanel() {
    const worn = this.users?.some((u) => u.kind === 'attachable' && state.index.get('attachable')?.has(u.id)); this.handView(worn && this.asBlock !== true);
    if (worn) add(this.side, h('div.seg', { role: 'group', 'aria-label': 'Qué se coloca' }, [[false, 'En la mano o puesto'], [true, 'Como bloque']].map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String((this.asBlock ?? false) === v), onclick: () => { this.asBlock = v; this.panels(); } }, l))));
    if (this.hand) { this.hand.panel(this.side); return; }
    const t = this.g.item_display_transforms ?? {}, cur = { ...DISPLAY_DEFAULT[this.slot], ...t[this.slot] }, set = (o) => this.edit([{ op: 'display', slot: this.slot, rotation: G.vec(cur.rotation), translation: G.vec(cur.translation), scale: G.vec(cur.scale, [1, 1, 1]), ...o }]);
    add(this.side, h('label.field', {}, 'Dónde se ve', h('select', { onchange: (e) => { this.slot = Object.keys(SLOTS)[e.target.selectedIndex]; this.build(); this.panels(); this.look(this.slot === 'gui' || this.slot === 'fixed' ? [0, 0, 1] : VIEWS[0][1]); } }, Object.entries(SLOTS).map(([k, l]) => h('option', { selected: k === this.slot }, l + (t[k] ? ' ·' : ''))))),
      this.vec('Rotación', cur.rotation, (rotation) => set({ rotation }), 5), this.vec('Posición', cur.translation, (translation) => set({ translation }), 0.5), this.vec('Escala', cur.scale, (scale) => set({ scale }), 0.05),
      h('div.row', {}, button('Usar estos valores', () => set({}), { cls: 'small' }), t[this.slot] && button('Restablecer', () => this.edit([{ op: 'display', slot: this.slot, clear: true }]), { cls: 'small' })),
      h('p.hint', {}, 'Vale para modelos de bloque: decide cómo se ve el bloque en la mano, en el suelo, en un marco o en el inventario. La figura es orientativa. Un objeto con modelo propio (attachable) se coloca con sus animaciones de mano.'));
  }

  dispose() {
    this.dead = true;
    removeEventListener('keydown', this.keys);
    this.off.forEach((f) => f());
    if (this.tex?.ed) this.tex.ed.onEdit = this.tex.ed.onSel = null; this.paintU.pxSel.value?.dispose();
    cancelAnimationFrame(this.raf);
    this.handView(false); if (this.quad.on) this.quad.close(); this.check.dispose(); this.work.dispose(); this.skins.dispose();
    this.time.dispose(); this.uv.dispose();
    this.gizmo.detach(); this.gizmo.dispose();
    this.view.dispose(); this.map?.dispose();
  }
}
export const MATERIAL = { flat: 'Liso', noise: 'Ruido', soft: 'Suave', skin: 'Piel', fur: 'Pelo', feathers: 'Plumas', scales: 'Escamas', wood: 'Madera', planks: 'Tablones', bark: 'Corteza', stone: 'Piedra', cobble: 'Adoquín', bricks: 'Ladrillos', metal: 'Metal', plate: 'Placa con remaches', rust: 'Óxido', leather: 'Cuero', cloth: 'Tela', knit: 'Punto', crystal: 'Cristal', bone: 'Hueso', slime: 'Gelatina', leaves: 'Hojas', grass: 'Hierba', sand: 'Arena', lava: 'Lava', circuit: 'Circuito', glow: 'Brillo', checker: 'Cuadros' };
export { memory };
