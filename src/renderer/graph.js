/** Taller 3D: editor de curvas. Los puntos se arrastran en tiempo y valor; los tramos Bézier enseñan sus tiradores. */
import { button, h, toast } from './core.js';
import { Clip } from './model.js';
import { MolangContext } from '../shared/molang.js';
import * as G from '../shared/geo.js';
import * as A from '../shared/anim.js';
import { TOL, curveAt } from '../shared/beziers.js';

const AXIS = ['#ff5470', '#4fd18b', '#5b9bff'], LEFT = 150, HEAD = 22, near = (a, b) => Math.abs(a - b) < 0.0005;

export class Graph {
  constructor(t) { this.t = t; this.axes = [true, true, true]; this.points = []; this.grips = []; }
  get bone() { const b = this.t.m.main?.bone; return b && this.t.name(b); }
  /** Tramos con curva del hueso y el canal que se ven. */
  segs() { const b = this.bone?.toLowerCase(); return b ? this.t.segs.filter((s) => s.channel === this.t.channel && s.bone.toLowerCase() === b) : []; }
  on(s) { return this.t.keys.some((k) => k.channel === this.t.channel && k.bone.toLowerCase() === this.bone?.toLowerCase() && near(k.t, s)); }

  draw(g, w, hh) {
    const t = this.t, bone = this.bone, all = A.keysOf(t.track(bone)?.[t.channel]), keys = t.hand(all, bone, t.channel), segs = this.segs();
    this.points = []; this.grips = []; this.height = hh;
    if (!keys.length) { g.fillStyle = '#98a2b3'; g.fillText(t.word(bone ? 'Este hueso no tiene claves en ese canal.' : 'Elige un hueso para ver sus curvas.'), LEFT + 12, HEAD + 24); return; }
    const grips = segs.flatMap((s) => { const p = keys.find((k) => near(k.t, s.from)), q = keys.find((k) => near(k.t, s.to)); return p && q ? [0, 1, 2].filter((i) => this.axes[i]).flatMap((i) => [this.on(p.t) && { s, side: 'out', axis: i, key: p, at: [p.t, p.post[i]], to: [p.t + s.out[i][0], p.post[i] + s.out[i][1]] }, this.on(q.t) && { s, side: 'in', axis: i, key: q, at: [q.t, q.pre[i]], to: [q.t + s.in[i][0], q.pre[i] + s.in[i][1]] }]).filter(Boolean) : []; });
    const vals = [...all.flatMap((k) => [...k.pre, ...k.post].filter((v, i) => typeof v === 'number' && this.axes[i % 3])), ...grips.map((x) => x.to[1])], rest = t.channel === 'scale' ? 1 : 0;
    let lo = Math.min(...vals, rest), hi = Math.max(...vals, rest);
    if (hi - lo < 0.5) { lo -= 0.5; hi += 0.5; }
    if (this.hold) [lo, hi] = this.hold;
    this.range = [lo, hi];
    const y = (v) => HEAD + 14 + ((hi - v) / (hi - lo)) * (hh - HEAD - 28);
    g.strokeStyle = '#333b48'; g.fillStyle = '#98a2b3';
    for (const v of [lo, (lo + hi) / 2, hi]) { g.beginPath(); g.moveTo(LEFT, y(v)); g.lineTo(w, y(v)); g.stroke(); g.fillText(String(G.round(v, 2)), 84, y(v)); }
    // Los ejes se encienden y se apagan con un clic
    ['X', 'Y', 'Z'].forEach((l, i) => { g.globalAlpha = this.axes[i] ? 1 : 0.3; g.fillStyle = AXIS[i]; g.fillRect(12 + i * 22, HEAD + 8, 18, 16); g.fillStyle = '#11151a'; g.fillText(l, 17 + i * 22, HEAD + 16.5); }); g.globalAlpha = 1;
    const one = new Clip({ animation_length: t.length, loop: 'hold_on_last_frame', bones: { a: { rotation: A.fromKeys(all) } } }), ctx = new MolangContext({ ...t.vars }), node = { rotation: { x: 0, y: 0, z: 0 } }, bones = new Map([['a', { node }]]), D = 180 / Math.PI;
    g.save(); g.beginPath(); g.rect(LEFT, HEAD, w, hh); g.clip();
    const line = [[], [], []];
    for (let px = Math.max(LEFT, t.x(0)); px <= Math.min(w, t.x(t.length)); px += 2) { node.rotation.x = node.rotation.y = node.rotation.z = 0; one.time = t.scroll + (px - LEFT) / t.zoom; ctx.queries.life_time = one.time; one.apply({ bones }, ctx, 1); [-node.rotation.x * D, -node.rotation.y * D, node.rotation.z * D].forEach((v, i) => line[i].push([px, y(v)])); }
    line.forEach((l, i) => { if (!this.axes[i]) return; g.strokeStyle = AXIS[i]; g.lineWidth = 1.6; g.beginPath(); l.forEach(([a, b], k) => (k ? g.lineTo(a, b) : g.moveTo(a, b))); g.stroke(); });
    g.lineWidth = 1;
    // La curva pedida, a trazos, encima de la que guarda el juego
    g.setLineDash([3, 3]);
    for (const s of segs) { const p = keys.find((k) => near(k.t, s.from)), q = keys.find((k) => near(k.t, s.to)); if (!p || !q) continue; const n = Math.max(8, Math.min(80, Math.round((q.t - p.t) * t.zoom / 6))), pts = Array.from({ length: n + 1 }, (_, i) => { const u = p.t + ((q.t - p.t) * i) / n; return [t.x(u), curveAt(s, p, q, u)]; }); for (let i = 0; i < 3; i++) { if (!this.axes[i]) continue; g.strokeStyle = '#ffffff88'; g.beginPath(); pts.forEach(([a, b], k) => (k ? g.lineTo(a, y(b[i])) : g.moveTo(a, y(b[i])))); g.stroke(); } }
    g.setLineDash([]);
    for (const k of all) if (!keys.includes(k)) k.post.forEach((v, i) => { if (typeof v !== 'number' || !this.axes[i]) return; g.fillStyle = AXIS[i]; g.globalAlpha = 0.6; g.fillRect(t.x(k.t) - 1.5, y(v) - 1.5, 3, 3); g.globalAlpha = 1; });
    for (const k of keys) k.post.forEach((v, i) => { if (typeof v !== 'number' || !this.axes[i]) return; const p = [t.x(k.t), y(v)]; this.points.push({ p, t: k.t, axis: i, v }); g.fillStyle = AXIS[i]; g.beginPath(); g.arc(...p, 4.5, 0, 7); g.fill(); if (this.on(k.t)) { g.strokeStyle = '#ffd400'; g.stroke(); } });
    for (const q of grips) { const a = [t.x(q.at[0]), y(q.at[1])], b = [t.x(q.to[0]), y(q.to[1])]; this.grips.push({ ...q, p: b }); g.strokeStyle = '#ffd400aa'; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); g.fillStyle = AXIS[q.axis]; g.fillRect(b[0] - 4, b[1] - 4, 8, 8); g.strokeStyle = '#ffd400'; g.strokeRect(b[0] - 4, b[1] - 4, 8, 8); }
    g.restore();
  }

  /** @returns {boolean} si el clic era suyo */
  down(e, x, y) {
    const t = this.t;
    if (x < LEFT - 6) { const i = Math.floor((x - 12) / 22); if (y > HEAD + 6 && y < HEAD + 26 && i >= 0 && i < 3) { this.axes[i] = !this.axes[i]; if (!this.axes.some(Boolean)) this.axes = [true, true, true]; t.draw(); } return; }
    const hit = (l) => l.findLast((k) => Math.hypot(k.p[0] - x, k.p[1] - y) < 8), grip = t.can && hit(this.grips), q = !grip && hit(this.points), add = e.ctrlKey || e.metaKey || e.shiftKey;
    if (grip) { this.hold = this.range; t.drag = { kind: 'grip', grip, x, y }; return; }
    if (!q) { if (!add) t.keys = []; t.drag = { kind: 'box', graph: true, x, y }; t.m.panels(true); t.draw(); return; }
    const s = { bone: this.bone, channel: t.channel, t: q.t }, i = t.keys.findIndex((k) => k.bone === s.bone && k.channel === s.channel && near(k.t, s.t));
    if (add && i >= 0) { t.keys.splice(i, 1); t.m.panels(true); t.draw(); return; }
    if (add) t.keys.push(s); else if (i < 0) t.keys = [s];
    if (t.can) { this.hold = this.range; t.drag = { kind: 'point', q, x, y, full: t.keys.filter((k) => k.channel === t.channel && k.bone === s.bone).map((k) => ({ ...k })) }; }
    t.m.panels(true); t.draw();
  }
  per() { const [lo, hi] = this.range; return (hi - lo) / (this.height - HEAD - 28); }
  move(d, e, x, y) {
    const t = this.t, dy = -(y - d.y) * this.per(), dx = (x - d.x) / t.zoom, dig = t.channel === 'rotation' ? 1 : 2;
    if (d.kind === 'grip') {
      const { s, side, axis, key } = d.grip, dt = s.to - s.from, h0 = s[side][axis], time = Math.max(side === 'out' ? 0 : -dt, Math.min(side === 'out' ? dt : 0, h0[0] + dx)), now = [G.round(time, 4), G.round(h0[1] + dy, 3)];
      const put = (seg, k, v) => ({ op: 'handles', id: t.id, bone: seg.bone, channel: seg.channel, from: seg.from, [k]: seg[k].map((o, i) => (i === axis ? v : o)) }), ops = [put(s, side, now)];
      // El tirador del otro lado gira con él para que la curva no haga esquina; con Alt se mueve suelto
      if (!e.altKey) { const o = this.segs0?.find((q) => near(side === 'out' ? q.to : q.from, key.t)), k = side === 'out' ? 'in' : 'out'; if (o) { const len = o[k][axis][0], slope = now[0] ? now[1] / now[0] : 0; ops.push(put(o, k, [len, G.round(slope * len, 3)])); } }
      d.ops = ops; t.preview(ops, t.keys); t.info(`${'XYZ'[axis]} ${now.join(' · ')}`); return;
    }
    // Un movimiento pequeño de lado no cambia el tiempo; con Mayús solo se mueve en una dirección
    const flat = e.shiftKey && Math.abs(x - d.x) > Math.abs(y - d.y), side = Math.abs(x - d.x) > 5 && !(e.shiftKey && !flat), low = Math.min(...d.full.map((k) => k.t));
    const by = side && !d.fixed ? Math.max(-low, t.snap(d.q.t + dx, e) - d.q.t) : 0, up = flat ? 0 : dy, ops = [];
    d.base ??= d.full.map((k) => t.full(k)); if (d.base.some((k) => !k || k.fixed)) d.fixed = true;
    d.full.forEach((k, i) => { const f = d.base[i]; if (!f) return; const v = [...f.post]; if (typeof v[d.q.axis] !== 'number') return; v[d.q.axis] = G.round(v[d.q.axis] + up, dig); ops.push({ op: 'keys', keep: true, stay: true, id: t.id, bone: k.bone, channel: k.channel, keys: [[k.t, v, f.ease]] }); });
    if (Math.abs(by) > 0.0005) ops.push({ op: 'move_keys', id: t.id, by: G.round(by), keys: d.full.map((k) => ({ bone: k.bone, channel: k.channel, time: k.t })) });
    d.ops = ops; d.keep = d.full.map((k) => ({ ...k, t: G.round(k.t + by) })); t.preview(ops, d.keep); t.info(`${G.round(d.q.t + by, 3)} s · ${'XYZ'[d.q.axis]} ${G.round(d.q.v + up, dig)}`);
  }
  up() { this.hold = null; this.segs0 = null; }
  /** Claves dentro del recuadro. */
  boxed(b) { for (const k of this.points) if (k.p[0] >= b[0] && k.p[0] <= b[2] && k.p[1] >= b[1] && k.p[1] <= b[3] && !this.on(k.t)) this.t.keys.push({ bone: this.bone, channel: this.t.channel, t: k.t }); }

  /** Panel del tramo Bézier de una clave: error y precisión. */
  info(bone, channel, time) {
    const t = this.t, s = t.segs.find((x) => x.channel === channel && x.bone.toLowerCase() === bone.toLowerCase() && near(x.from, time));
    if (!s) return null;
    return h('div', {}, h('p.hint', {}, `Curva Bézier guardada en ${s.count ?? 0} claves intermedias. Diferencia máxima con la curva: ${G.round(s.error, 3)}.`),
      h('label.field.inline', { title: 'Cuanto más pequeña, más claves guarda el archivo' }, h('span', {}, 'Diferencia permitida'), h('input', { type: 'number', min: 0.001, step: 0.05, value: s.tol, disabled: !t.can, onchange: (e) => { const v = +e.target.value; if (v > 0) t.edit([{ op: 'handles', id: t.id, bone: s.bone, channel, from: s.from, tolerance: v }], t.keys); } })),
      !t.graph && button('Ver los tiradores', () => { t.graph = true; t.header(); t.draw(); }, { cls: 'small' }));
  }
  /** Pasa a Bézier los tramos que empiezan en las claves dadas. */
  make(keys) {
    const t = this.t, l = keys.filter((k) => A.keysOf(t.track(k.bone)?.[k.channel]).some((x) => x.t > k.t + 0.0005));
    if (!l.length) { toast('Elige una clave que tenga otra después'); return; }
    if (t.edit(l.map((k) => ({ op: 'bezier', id: t.id, bone: k.bone, channel: k.channel, time: k.t, tolerance: TOL[k.channel] })), l)) { t.graph = true; t.header(); t.draw(); }
  }
}
