/**
 * Cuatro vistas a la vez: perspectiva, frente, derecha y arriba, sobre el mismo lienzo.
 * El ratón trabaja en la que tiene debajo: mientras está activa, el lienzo «mide» solo ese cuadro y así
 * la selección, el manipulador y la cámara funcionan igual que con una sola vista.
 */
import { h } from './core.js';
import { THREE } from './scene.js';

const SIDES = [['persp', 'Perspectiva', 0, 0], ['top', 'Arriba', 1, 0], ['front', 'Frente', 0, 1], ['right', 'Derecha', 1, 1]];
const LOOK = { top: [0, 1, 0], front: [0, 0, -1], right: [1, 0, 0] };

export class QuadView {
  constructor(m) { this.m = m; this.on = false; }
  toggle() { if (this.on) this.close(); else this.open(); }
  open() {
    const { view, stage } = this.m, c = view.canvas; this.on = true; this.main = view.camera; this.mainTarget = view.controls.target.clone();
    this.panes = SIDES.map(([id, label, x, y]) => { const cam = id === 'persp' ? this.main : new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 200), target = this.mainTarget.clone(); if (id === 'top') cam.up.set(0, 0, 1); return { id, label, x, y, cam, target, half: 1.5 }; });
    this.box = h('div.quad', { 'aria-hidden': 'true' }, this.panes.map((p) => (p.el = h('span', { style: { left: p.x * 50 + '%', top: p.y * 50 + '%' } }, p.label)))); stage.append(this.box); stage.classList.add('isquad');
    this.real = () => HTMLCanvasElement.prototype.getBoundingClientRect.call(c);
    c.getBoundingClientRect = () => { const r = this.real(), p = this.live; return new DOMRect(r.left + (p.x * r.width) / 2, r.top + (p.y * r.height) / 2, r.width / 2, r.height / 2); };
    for (const k of ['clientWidth', 'clientHeight']) Object.defineProperty(c, k, { configurable: true, get: () => Math.max(1, stage[k] / 2) });
    this.over = (e) => { if (e.buttons || this.m.dragging) return; const r = this.real(), i = (e.clientX - r.left > r.width / 2 ? 1 : 0) + (e.clientY - r.top > r.height / 2 ? 2 : 0); this.use(this.panes.find((p) => p.x + p.y * 2 === i)); };
    c.addEventListener('pointermove', this.over, true); c.addEventListener('pointerdown', this.over, true); c.addEventListener('wheel', this.over, { capture: true, passive: true });
    this.live = this.panes[0]; view.paint = () => this.paint(); this.fit(); this.use(this.panes[0], true);
  }
  close() {
    const { view, stage } = this.m, c = view.canvas; this.use(this.panes[0], true); this.on = false;
    delete c.getBoundingClientRect; delete c.clientWidth; delete c.clientHeight;
    c.removeEventListener('pointermove', this.over, true); c.removeEventListener('pointerdown', this.over, true); c.removeEventListener('wheel', this.over, true);
    this.box.remove(); stage.classList.remove('isquad'); view.paint = null; view.renderer.setScissorTest(false); this.m.work.only(null); view.resize(stage);
  }
  use(p, force) {
    if (!p || (p === this.live && !force)) return;
    const { view, gizmo } = this.m, k = view.controls; this.live = p;
    view.camera = p.cam; k.object = p.cam; k.target = p.target; k.enableRotate = p.id === 'persp'; gizmo.camera = p.cam;
    for (const q of this.panes) q.el.classList.toggle('on', q === p);
    view.draw();
  }
  /** Encuadra el modelo en las cuatro. */
  fit(box = new THREE.Box3().setFromObject(this.m.root ?? this.m.grid)) {
    if (box.isEmpty()) return; const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    for (const p of this.panes) { if (p.id === 'persp') continue; p.target.copy(c); p.cam.position.copy(c).add(new THREE.Vector3(...LOOK[p.id]).multiplyScalar(20)); p.cam.zoom = 1; p.half = Math.max(p.id === 'top' ? s.z : s.y, p.id === 'right' ? s.z : s.x, 0.5) * 0.62; p.cam.lookAt(c); }
    this.m.view.draw();
  }
  paint() {
    const { view, gizmo, work, handles } = this.m, r = view.renderer, w = this.m.stage.clientWidth / 2, hh = this.m.stage.clientHeight / 2, p3 = new THREE.Vector3(); if (!w || !hh) return;
    r.setScissorTest(true);
    for (const p of this.panes) {
      const c = p.cam;
      if (p.id === 'persp') c.aspect = w / hh; else { c.left = (-p.half * w) / hh; c.right = (p.half * w) / hh; c.top = p.half; c.bottom = -p.half; }
      c.updateProjectionMatrix(); r.setViewport(p.x * w, (1 - p.y) * hh, w, hh); r.setScissor(p.x * w, (1 - p.y) * hh, w, hh);
      gizmo.camera = c; work.only(p.id === 'persp' ? null : p.id);
      if (handles.visible) for (const m of handles.children) { m.getWorldPosition(p3); m.scale.setScalar(p.id === 'persp' ? p3.distanceTo(c.position) * Math.tan((c.fov * Math.PI) / 360) * 0.6 : (p.half / c.zoom) * 0.6); }
      r.render(view.scene, c);
    }
    gizmo.camera = this.live.cam;
  }
}
