/** Partículas: tiradores en la vista 3D para mover, girar y dar tamaño a la forma del emisor. */
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { button, toast } from './core.js';
import { THREE } from './scene.js';

const C = (k) => ['particle_effect', 'components', 'minecraft:' + k], AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const r3 = (v) => +v.toFixed(3) + 0, nums = (v, d) => (v === undefined ? d : Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number') ? v : null);
const UP = new THREE.Vector3(0, 1, 0);

export class Rig {
  constructor(view) {
    this.view = view; this.mode = null; this.space = new THREE.Group(); this.space.matrixAutoUpdate = false; this.proxy = new THREE.Object3D(); this.space.add(this.proxy);
    const g = this.gizmo = new TransformControls(view.view.camera, view.view.canvas); g.setSize(0.7); g.setSpace('local'); g.setColors(0xff5470, 0x4fd18b, 0x4a86ff, 0xffd400);
    this.helper = g.getHelper(); this.arrow = new THREE.ArrowHelper(UP, new THREE.Vector3(), 0.6, 0xffd400, 0.14, 0.09); this.arrow.visible = false; this.space.add(this.arrow);
    view.view.scene.add(this.space, this.helper);
    g.addEventListener('change', () => view.view.draw());
    g.addEventListener('dragging-changed', (e) => { view.view.controls.enabled = !e.value; if (e.value) this.start = { size: this.size(), scale: this.proxy.scale.clone() }; else this.drop(); });
    g.addEventListener('objectChange', () => this.move());
    this.buttons = [['translate', 'move', 'Mover', 'Mover la salida'], ['rotate', 'refresh', 'Girar', 'Girar la dirección'], ['scale', 'fill', 'Tamaño', 'Cambiar el tamaño de la forma']].map(([m, ic, label, title]) => { const b = button(label, () => this.set(this.mode === m ? null : m), { ic, cls: 'small', title, 'aria-pressed': 'false' }); b.dataset.rig = m; return b; });
  }
  get kind() { const c = this.view.json?.particle_effect?.components ?? {}; return ['point', 'sphere', 'box', 'disc', 'custom', 'entity_aabb'].find((k) => c['minecraft:emitter_shape_' + k]) ?? null; }
  get shape() { return this.view.json?.particle_effect?.components?.['minecraft:emitter_shape_' + this.kind] ?? {}; }
  get normal() { const n = this.shape.plane_normal; return typeof n === 'string' ? AXES[n.toLowerCase()] ?? AXES.y : nums(n, AXES.y); }
  /** Lo que gira: la dirección fija o, en un disco, hacia dónde mira. */
  get turns() { const s = this.shape; if (Array.isArray(s.direction) || this.kind === 'point' || this.kind === 'custom') return ['direction', nums(s.direction, [0, 1, 0])]; return this.kind === 'disc' ? ['plane_normal', this.normal] : [null, null]; }
  size() { const s = this.shape; if (this.kind === 'box') return nums(s.half_dimensions, [0, 0, 0]); if (this.kind === 'sphere' || this.kind === 'disc') return s.radius === undefined ? 1 : typeof s.radius === 'number' ? s.radius : null; return undefined; }

  /** Dice por qué no se puede usar un tirador, o null. */
  why(mode) {
    const k = this.kind, offset = nums(this.shape.offset, [0, 0, 0]);
    if (!k) return 'Elige antes una forma en «Forma y dirección»';
    if (mode === 'translate') return k === 'entity_aabb' ? 'La forma del cuerpo de la criatura no se puede mover' : offset ? null : 'El desplazamiento usa una fórmula: cámbialo en el panel';
    if (mode === 'rotate') { const [key, v] = this.turns; return !key ? 'Pon una dirección fija para poder girarla' : v ? null : 'La dirección usa una fórmula: cámbiala en el panel'; }
    const s = this.size(); return s === undefined ? 'Esta forma no tiene tamaño' : s === null ? 'El tamaño usa una fórmula: cámbialo en el panel' : null;
  }
  set(mode) { const bad = mode && this.why(mode); if (bad) { toast(bad); return; } this.mode = mode; this.sync(); }

  /** Coloca los tiradores según el archivo. */
  sync() {
    if (this.gizmo.dragging) return;
    if (this.mode && this.why(this.mode)) this.mode = null;
    for (const b of this.buttons) b.setAttribute('aria-pressed', String(b.dataset.rig === this.mode));
    const g = this.gizmo, p = this.proxy, [key, v] = this.turns; this.arrow.visible = false;
    if (!this.mode) { g.detach(); this.view.view.draw(); return; }
    p.position.set(...(nums(this.shape.offset, [0, 0, 0]) ?? [0, 0, 0])); p.quaternion.identity(); p.scale.setScalar(1);
    if (this.mode === 'rotate' && Math.hypot(...v) > 1e-6) p.quaternion.setFromUnitVectors(UP, new THREE.Vector3(...v).normalize());
    if (key && v && Math.hypot(...v) > 1e-6) { this.arrow.visible = true; this.arrow.position.copy(p.position); this.arrow.setDirection(new THREE.Vector3(...v).normalize()); }
    if (this.mode === 'scale' && this.kind === 'disc') p.quaternion.setFromUnitVectors(UP, new THREE.Vector3(...(this.normal ?? AXES.y)).normalize());
    g.setMode(this.mode); g.setTranslationSnap(null); g.setRotationSnap(null); g.attach(p); this.place(); this.view.view.draw();
  }
  /** La forma va con el emisor, que puede moverse y girar. */
  place() {
    const s = this.view.sys, m = s.main, o = m?.pos ?? s.origin, R = s.rot ?? [AXES.x, AXES.y, AXES.z];
    this.space.matrix.makeBasis(...R.map((a) => new THREE.Vector3(...a))).setPosition(...o); this.space.matrixWorldNeedsUpdate = true;
  }
  value() {
    const p = this.proxy;
    if (this.mode === 'translate') return ['offset', p.position.toArray().map(r3)];
    if (this.mode === 'rotate') { const [key, v] = this.turns, len = key === 'direction' ? Math.hypot(...v) || 1 : 1; return [key, UP.clone().applyQuaternion(p.quaternion).multiplyScalar(len).toArray().map(r3)]; }
    const f = p.scale.toArray().map((x) => Math.max(0.01, Math.abs(x))), s = this.start?.size ?? this.size();
    if (this.kind === 'box') return ['half_dimensions', s.map((x, i) => r3(Math.max(0, (x || 0.05) * f[i])))];
    // En una esfera o un disco manda el eje del que se tira
    return ['radius', r3((s || 0.05) * f.reduce((a, b) => (Math.abs(b - 1) > Math.abs(a - 1) ? b : a), 1))];
  }
  /** Mientras se arrastra solo cambia la vista. */
  move() {
    const [key, v] = this.value(), s = this.view.fx.shape, give = (x) => () => x;
    if (key === 'offset') s.offset = give(v); else if (key === 'radius') s.radius = give(v); else if (key === 'half_dimensions') s.half = give(v); else if (key === 'plane_normal') s.normal = give(v); else s.dir = give(v);
    if (key === 'direction' || key === 'plane_normal') this.arrow.setDirection(new THREE.Vector3(...v).normalize()); else if (key === 'offset') this.arrow.position.set(...v);
    this.view.drawGuide(); this.view.stat.textContent = `${{ offset: 'Desplazamiento', radius: 'Radio', half_dimensions: 'Medio tamaño', plane_normal: 'Normal', direction: 'Dirección' }[key]}: ${[v].flat().join(' · ')}`;
  }
  drop() { const [key, v] = this.value(); this.start = null; this.view.panel.write([[[...C('emitter_shape_' + this.kind), key], v]]); this.sync(); }
  dispose() { this.gizmo.detach(); this.gizmo.dispose(); }
}
