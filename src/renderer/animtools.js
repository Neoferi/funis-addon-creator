/** Taller 3D: ayudas para animar (papel cebolla, recorrido, curvas de aceleración y GIF). */
import { h, button, dialog } from './core.js';
import { THREE } from './scene.js';
import { buildModel, resetPose } from './model.js';
import { tipOf } from '../shared/ik.js';
import { curveOf } from '../shared/anim.js';
import * as G from '../shared/geo.js';

/** Sombras de los momentos anteriores y siguientes, y camino que sigue la punta de un hueso. */
export class Trails {
  constructor(t) { this.t = t; this.count = 0; this.gap = 0.1; this.path = false; this.ghosts = []; }
  get m() { return this.t.m; }
  clear() {
    for (const g of this.ghosts) { g.model.group.removeFromParent(); g.model.group.traverse((o) => o.geometry?.dispose()); g.mat.dispose(); }
    this.ghosts = []; this.of = null; this.clearPath();
  }
  clearPath() { if (this.line) for (const l of this.line) { l.removeFromParent(); l.geometry.dispose(); l.material.dispose(); } this.line = null; this.key = null; }
  /** Se llama cada vez que cambia la postura del modelo. */
  update() {
    const m = this.m, on = m.mode === 'animate' && this.t.clip && m.model;
    if (!on) { this.clear(); return; }
    if (this.of !== m.model || this.ghosts.length !== this.count * 2) { this.clear(); this.make(); }
    for (const g of this.ghosts) {
      let t = this.t.t + g.by * this.gap; const n = this.t.length;
      if (this.t.clip.loop === true) t = ((t % n) + n) % n;
      const show = !this.t.playing && t >= -1e-6 && t <= n + 1e-6;
      g.model.group.visible = show;
      if (!show) continue;
      resetPose(g.model); this.t.apply(g.model, t);
    }
    this.route();
  }
  make() {
    const m = this.m, d = m.g.description;
    this.of = m.model;
    for (let i = 1; i <= this.count; i++) for (const s of [-1, 1]) {
      const mat = new THREE.MeshBasicMaterial({ color: s < 0 ? 0xff8a4a : 0x4aa8ff, transparent: true, opacity: 0.26 / i, depthWrite: false, side: THREE.DoubleSide });
      const model = buildModel({ bones: m.g.bones.filter((b) => !m.hidden.has(b.name)), tw: +d.texture_width || 64, th: +d.texture_height || 64 }, mat);
      m.view.scene.add(model.group); this.ghosts.push({ model, mat, by: i * s });
    }
  }
  route() {
    const m = this.m, bone = this.path && !this.t.playing ? m.mainBone : null;
    if (!bone) { this.clearPath(); return; }
    const key = [this.t.clip, bone, [...this.t.layers].join()];
    if (this.line && this.of === m.model && this.key?.every((x, i) => x === key[i])) return;
    this.clearPath(); this.key = key;
    const node = m.nodeOf(bone.name), tip = tipOf(bone), p = G.vec(bone.pivot), at = new THREE.Vector3(-(tip[0] - p[0]), tip[1] - p[1], tip[2] - p[2]), n = this.t.length, steps = Math.min(240, Math.max(12, Math.round(n * 20))), pts = [];
    if (!node) return;
    for (let i = 0; i <= steps; i++) { resetPose(m.model); this.t.apply(m.model, (n * i) / steps); m.model.group.updateMatrixWorld(true); pts.push(node.localToWorld(at.clone())); }
    resetPose(m.model); this.t.apply(m.model); m.model.group.updateMatrixWorld(true);
    const g = new THREE.BufferGeometry().setFromPoints(pts), line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffd400, depthTest: false, transparent: true, opacity: 0.8 })), dots = new THREE.Points(g.clone(), new THREE.PointsMaterial({ color: 0xffd400, size: 4, sizeAttenuation: false, depthTest: false, transparent: true }));
    line.renderOrder = dots.renderOrder = 6;
    m.view.scene.add(line, dots); this.line = [line, dots];
  }
}

const SHAPES = { bezier: 'A mano', sine: 'Muy suave', quad: 'Suave', cubic: 'Normal', quart: 'Fuerte', quint: 'Muy fuerte', expo: 'Brusca', circ: 'Circular', back: 'Con retroceso', elastic: 'Elástica', bounce: 'Con rebote' };
/** Elige cómo acelera el paso de una clave a la siguiente. @returns {Promise<string|number[]|undefined>} */
export function pickCurve() {
  return dialog('Curva de la transición', (close) => {
    const S = 240, c = h('canvas.curve', { width: S * 2, height: S * 2, tabindex: 0, 'aria-label': 'Curva: el tiempo avanza hacia la derecha y el movimiento hacia arriba' }), pt = [0.42, 0, 0.58, 1];
    const shape = h('select', { onchange: () => draw() }, Object.entries(SHAPES).map(([k, l]) => h('option', { value: k }, l))), side = h('select', { onchange: () => draw() }, [['in', 'Empieza despacio'], ['out', 'Termina despacio'], ['in_out', 'Las dos cosas']].map(([k, l]) => h('option', { value: k, selected: k === 'in_out' }, l)));
    const get = () => (shape.value === 'bezier' ? pt.map((x) => G.round(x, 3)) : `${side.value}_${shape.value}`), X = (x) => 24 + x * (S - 48), Y = (y) => S - 60 - y * (S - 120);
    const draw = () => {
      const g = c.getContext('2d'), f = curveOf(get()), hand = shape.value === 'bezier';
      side.disabled = hand;
      g.setTransform(2, 0, 0, 2, 0, 0); g.fillStyle = '#14171c'; g.fillRect(0, 0, S, S);
      g.strokeStyle = '#333b48'; g.strokeRect(X(0), Y(1), X(1) - X(0), Y(0) - Y(1));
      g.strokeStyle = '#ffb648'; g.lineWidth = 2; g.beginPath();
      for (let i = 0; i <= 100; i++) g[i ? 'lineTo' : 'moveTo'](X(i / 100), Y(f(i / 100)));
      g.stroke(); g.lineWidth = 1;
      if (hand) for (const [a, i] of [[[0, 0], 0], [[1, 1], 2]]) { g.strokeStyle = '#6db3ff'; g.fillStyle = '#6db3ff'; g.beginPath(); g.moveTo(X(a[0]), Y(a[1])); g.lineTo(X(pt[i]), Y(pt[i + 1])); g.stroke(); g.beginPath(); g.arc(X(pt[i]), Y(pt[i + 1]), 6, 0, 7); g.fill(); }
    };
    let hold = -1;
    const at = (e) => { const r = c.getBoundingClientRect(), k = S / r.width; return [(e.clientX - r.left) * k, (e.clientY - r.top) * k]; };
    c.addEventListener('pointerdown', (e) => { if (shape.value !== 'bezier') return; const [x, y] = at(e); hold = Math.hypot(X(pt[0]) - x, Y(pt[1]) - y) < Math.hypot(X(pt[2]) - x, Y(pt[3]) - y) ? 0 : 2; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', (e) => { if (hold < 0) return; const [x, y] = at(e); pt[hold] = Math.max(0, Math.min(1, (x - 24) / (S - 48))); pt[hold + 1] = Math.max(-0.45, Math.min(1.45, (S - 60 - y) / (S - 120))); draw(); });
    for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, () => { hold = -1; });
    draw();
    return h('form', { onsubmit: (e) => { e.preventDefault(); close(get()); } }, h('div.curverow', {}, c, h('div.pp', {}, h('label.field', {}, 'Forma', shape), h('label.field', {}, 'Dónde', side), h('p.hint', {}, 'En «A mano» arrastra los dos puntos azules. El juego solo conoce transiciones lineales y suaves, así que la curva se guarda como claves intermedias.'))), h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Aplicar')));
  });
}

export function gifOptions() {
  return dialog('Guardar como GIF', (close) => {
    const size = h('select', {}, [256, 400, 600].map((n) => h('option', { value: n, selected: n === 400 }, `${n} × ${n}`))), fps = h('select', {}, [10, 20, 25].map((n) => h('option', { value: n, selected: n === 20 }, n))), back = h('select', {}, [['#2a2f38', 'Oscuro'], ['#ffffff', 'Blanco'], ['', 'Transparente']].map(([v, l]) => h('option', { value: v }, l)));
    return h('form', { onsubmit: (e) => { e.preventDefault(); close({ size: +size.value, fps: +fps.value, back: back.value }); } }, h('div.formgrid', {}, h('label.field', {}, 'Tamaño', size), h('label.field', {}, 'Imágenes por segundo', fps), h('label.field', {}, 'Fondo', back)), h('p.hint', {}, 'Se graba desde el punto de vista actual.'), h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Guardar')));
  });
}
