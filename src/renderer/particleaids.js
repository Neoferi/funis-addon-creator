/** Partículas: guías de la vista. Ejes, bloque y jugador de referencia, recorridos, velocidad y hacia dónde mira cada una. */
import { h } from './core.js';
import { THREE } from './scene.js';
import { billboardAxes } from '../shared/particles.js';

export const AIDS = [['axes', 'Ejes'], ['block', 'Bloque de referencia'], ['player', 'Jugador de referencia'], ['trail', 'Recorridos'], ['speed', 'Flechas de velocidad'], ['face', 'Hacia dónde mira cada una']];
const MANY = 300, LONG = 40;
const lines = (color, depth = false) => { const l = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial(color === null ? { vertexColors: true, depthTest: depth } : { color, depthTest: depth, transparent: true, opacity: 0.8 })); l.frustumCulled = false; l.renderOrder = 5; return l; };
const wire = (w, hh, d, color) => { const g = new THREE.BoxGeometry(w, hh, d), e = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color })), m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, depthWrite: false })); m.add(e); return m; };
export class Aids {
  constructor(view) {
    this.view = view; this.on = {}; this.group = new THREE.Group(); view.view.scene.add(this.group); this.paths = new Map();
    const a = new THREE.AxesHelper(1); a.setColors(0xff5470, 0x4fd18b, 0x4a86ff); a.material.depthTest = false; a.renderOrder = 4;
    const block = wire(1, 1, 1, 0x8fa3c4); block.position.set(1.5, 0.5, 0);
    // Medidas del jugador: 0,6 de ancho y 1,8 de alto
    const player = new THREE.Group(); for (const [w, hh, d, x, y] of [[0.45, 0.45, 0.45, 0, 1.575], [0.45, 0.675, 0.225, 0, 1.0125], [0.225, 0.675, 0.225, 0.3375, 1.0125], [0.225, 0.675, 0.225, -0.3375, 1.0125], [0.225, 0.675, 0.225, 0.1125, 0.3375], [0.225, 0.675, 0.225, -0.1125, 0.3375]]) { const b = wire(w, hh, d, 0xc9a77c); b.position.set(x, y, 0); player.add(b); } player.position.set(-1.5, 0, 0);
    this.parts = { axes: a, block, player, trail: lines(0xffc800), speed: lines(0x4fd18b), face: lines(null) }; for (const p of Object.values(this.parts)) { p.visible = false; this.group.add(p); }
  }
  set(on) { this.on = on; for (const [k, p] of Object.entries(this.parts)) p.visible = !!on[k]; if (!on.trail) this.paths.clear(); }
  clear() { this.paths.clear(); }
  fill(k, pts, colors) { const g = this.parts[k].geometry; g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); g.setDrawRange(0, pts.length / 3); }
  /** Un paso de la simulación: apunta por dónde va cada partícula. */
  note(sys) { if (!this.on.trail) return; const seen = new Set(); for (const e of sys.emitters) for (const p of e.particles) { if (seen.size >= MANY) break; seen.add(p.seq); let l = this.paths.get(p.seq); if (!l) this.paths.set(p.seq, l = []); l.push(e.world(p)); if (l.length > LONG) l.shift(); } for (const k of this.paths.keys()) if (!seen.has(k)) this.paths.delete(k); }
  draw(sys, cam) {
    const { on } = this, main = sys.main; if (on.axes) this.parts.axes.position.set(...(main?.pos ?? sys.origin));
    if (on.trail) { const pts = []; for (const l of this.paths.values()) for (let i = 1; i < l.length; i++) pts.push(...l[i - 1], ...l[i]); this.fill('trail', pts); }
    if (!on.speed && !on.face) return;
    const sp = [], fa = [], col = []; let n = 0;
    for (const e of sys.emitters) for (const p of e.particles) { if (n++ >= MANY) break; const at = e.world(p); if (on.speed) sp.push(...at, ...at.map((x, i) => x + p.vel[i] * 0.2)); if (on.face && e.fx.billboard) { const [x, y] = billboardAxes(e.fx.billboard.facing, at, e.facing(p), p.rot, cam, e.rot ?? null), z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], s = Math.max(0.08, Math.abs(p.size[0]) * 1.3); for (const [v, c] of [[x, [1, 0.33, 0.44]], [y, [0.31, 0.82, 0.55]], [z, [0.29, 0.53, 1]]]) { fa.push(...at, ...at.map((q, i) => q + v[i] * s)); col.push(...c, ...c); } } }
    if (on.speed) this.fill('speed', sp); if (on.face) this.fill('face', fa, col);
  }
}

// ---------- Fotos, GIF y vídeo ----------
export const MOVES = [['quieta', 'Cámara quieta'], ['orbita', 'Da la vuelta'], ['vaiven', 'De lado a lado'], ['acerca', 'Se acerca'], ['aleja', 'Se aleja'], ['sube', 'Sube'], ['espiral', 'Sube dando vueltas']];
/** Coloca la cámara en el momento k (0 a 1) de un movimiento. */
export function moveCamera(scene, how, from, k) {
  const t = from.target, v = from.pos.clone().sub(t), s = new THREE.Spherical().setFromVector3(v), P = Math.PI;
  if (how === 'orbita' || how === 'espiral') s.theta += k * P * 2; if (how === 'vaiven') s.theta += Math.sin(k * P * 2) * 0.5; if (how === 'acerca') s.radius *= 1 - 0.5 * k; if (how === 'aleja') s.radius *= 1 + 0.9 * k; if (how === 'sube' || how === 'espiral') s.phi = Math.max(0.15, s.phi - k * 0.7);
  scene.camera.position.copy(t).add(new THREE.Vector3().setFromSpherical(s)); scene.controls.update(); scene.camera.updateMatrixWorld(true);
}
export const saveFile = (name, data, type) => { const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })); h('a', { href: url, download: name }).click(); setTimeout(() => URL.revokeObjectURL(url), 60000); };
