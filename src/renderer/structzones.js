/** Cajas de selección de una estructura: se dibujan, se estiran por sus caras y se mueven. */
import { THREE } from './scene.js';

const COLOR = 0x4d9fff, DIM = 0x3a6fb0, AX = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
const edges = () => new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
export const boxOf = (a, b) => ({ lo: a.map((v, i) => Math.min(v, b[i])), hi: a.map((v, i) => Math.max(v, b[i])) });

export class Zones {
  /** @param {import('./scene.js').Scene3D} view */
  constructor(view, { onChange, onDrag, moveOnly = false, color = COLOR, size = null }) {
    Object.assign(this, { view, onChange, onDrag, moveOnly, color, size, list: [], active: -1, drag: null, hot: -1 });
    this.group = new THREE.Group(); this.group.name = 'zonas'; view.scene.add(this.group);
    this.handles = Array.from({ length: 7 }, (_, i) => { const m = new THREE.Mesh(i === 6 ? new THREE.OctahedronGeometry(0.75) : new THREE.ConeGeometry(0.5, 1.1, 12), new THREE.MeshBasicMaterial({ color: i === 6 ? 0xffffff : [0xff5c5c, 0x5ce07a, 0x5c8cff][i >> 1], depthTest: false, transparent: true })); m.renderOrder = 10; if (i < 6) m.quaternion.setFromUnitVectors(AX[1], AX[i >> 1].clone().multiplyScalar(i & 1 ? 1 : -1)); return m; });
    this.group.add(...this.handles); this.boxes = [];
    this.old = view.before; view.before = () => { this.old?.(); this.place(); };
    this.draw();
  }
  get box() { return this.list[this.active] ?? null; }
  set(list, active = list.length - 1) { this.list = list.map((b) => ({ lo: [...b.lo], hi: [...b.hi] })); this.active = Math.min(active, list.length - 1); this.draw(); this.onChange(); }
  add(b, keep = false) { this.set(keep ? [...this.list, b] : [b]); }
  clear() { if (this.list.length) this.set([]); }
  /** Mueve la caja activa sin que se salga de la estructura. */
  shift(d, from = this.box) { const z = this.box, m = this.size?.(), q = d.map((v, i) => (m ? Math.max(-from.lo[i], Math.min(m[i] - 1 - from.hi[i], v)) : v)); z.lo = from.lo.map((v, i) => v + q[i]); z.hi = from.hi.map((v, i) => v + q[i]); }
  /** Zonas como las piden las operaciones. */
  ranges() { return this.list.map((b) => ({ from: [...b.lo], to: [...b.hi] })); }

  draw() {
    while (this.boxes.length > this.list.length) { const b = this.boxes.pop(); this.group.remove(b.line, b.fill); for (const m of [b.line, b.fill]) { m.geometry.dispose(); m.material.dispose(); } }
    while (this.boxes.length < this.list.length) { const b = { line: new THREE.LineSegments(edges(), new THREE.LineBasicMaterial()), fill: new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide })) }; this.boxes.push(b); this.group.add(b.line, b.fill); }
    this.list.forEach((z, i) => { const b = this.boxes[i], on = i === this.active; for (const m of [b.line, b.fill]) { m.position.set(...z.lo.map((v, k) => (v + z.hi[k] + 1) / 2)); m.scale.set(...z.lo.map((v, k) => z.hi[k] - v + 1.03)); m.material.color.set(on ? this.color : DIM); } b.fill.material.opacity = on ? 0.14 : 0.07; });
    this.view.draw();
  }
  /** Los tiradores se ven siempre del mismo tamaño. */
  place() {
    const z = this.box; this.handles.forEach((m, i) => { m.visible = !!z && !this.locked && (i === 6 || !this.moveOnly); }); if (!z || this.locked) return;
    const c = z.lo.map((v, k) => (v + z.hi[k] + 1) / 2);
    this.handles.forEach((m, i) => {
      const p = [...c]; if (i < 6) p[i >> 1] = i & 1 ? z.hi[i >> 1] + 1 : z.lo[i >> 1];
      const q = new THREE.Vector3(...p), s = q.distanceTo(this.view.camera.position) * 0.022; if (i < 6) q.addScaledVector(AX[i >> 1], (i & 1 ? 1 : -1) * s * 0.9);
      m.position.copy(q); m.scale.setScalar(s); m.material.opacity = i === this.hot ? 1 : 0.85; m.updateMatrixWorld();
    });
  }
  ray(e) { const r = this.view.canvas.getBoundingClientRect(), rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.view.camera); return rc; }
  over(e) { if (!this.box || this.locked) return -1; this.place(); const h = this.ray(e).intersectObjects(this.handles.filter((m) => m.visible), false)[0]; return h ? this.handles.indexOf(h.object) : -1; }
  hover(e) { const h = this.over(e); if (h !== this.hot) { this.hot = h; this.view.canvas.style.cursor = h < 0 ? '' : 'grab'; this.view.draw(); } return h >= 0; }

  /** Empieza a arrastrar si hay un tirador bajo el puntero. */
  down(e) {
    const h = this.over(e); if (h < 0) return false;
    const z = this.box, start = { lo: [...z.lo], hi: [...z.hi] }, at = this.handles[h].position.clone();
    this.drag = { h, start, at, from: h === 6 ? this.onPlane(e, at) : this.onAxis(e, at, h >> 1), last: '' };
    return true;
  }
  /** Punto del eje más cercano a la recta del puntero. */
  onAxis(e, at, k) { const { origin: o, direction: d } = this.ray(e).ray, a = AX[k], w = at.clone().sub(o), b = a.dot(d), den = 1 - b * b; return den < 1e-5 ? 0 : (b * d.dot(w) - a.dot(w)) / den; }
  onPlane(e, at) { const n = this.view.camera.getWorldDirection(new THREE.Vector3()), up = Math.abs(n.y) > 0.35, p = new THREE.Plane().setFromNormalAndCoplanarPoint(up ? AX[1] : Math.abs(n.x) > Math.abs(n.z) ? AX[0] : AX[2], at); return this.ray(e).ray.intersectPlane(p, new THREE.Vector3()) ?? at.clone(); }
  move(e) {
    const g = this.drag; if (!g) return false;
    const z = this.box, k = g.h >> 1;
    if (g.h === 6) { const p = this.onPlane(e, g.at); this.shift([p.x - g.from.x, p.y - g.from.y, p.z - g.from.z].map(Math.round), g.start); } else {
      const d = Math.round(this.onAxis(e, g.at, k) - g.from);
      if (g.h & 1) z.hi[k] = Math.max(z.lo[k], g.start.hi[k] + d); else z.lo[k] = Math.min(z.hi[k], g.start.lo[k] + d);
    }
    const id = [...z.lo, ...z.hi].join(); if (id !== g.last) { g.last = id; this.onDrag?.(g.h === 6 ? 'move' : 'size', z); this.draw(); }
    return true;
  }
  up() { const g = this.drag; if (!g) return false; this.drag = null; this.onChange(true); return true; }
  dispose() { this.view.before = this.old; }
}
