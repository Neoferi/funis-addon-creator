/** Taller 3D: línea de tiempo, fotogramas clave, curvas y movimientos preparados. */
import { h, api, button, state, fillWith, prompt, dialog, menu, toast, fail } from './core.js';
import { Clip } from './model.js';
import { refresh } from './explorer.js';
import { MolangContext, feed, simulated } from '../shared/molang.js';
import { tryJsonc } from '../shared/jsonc.js';
import * as G from '../shared/geo.js';
import * as A from '../shared/anim.js';
import { solveIk, tipOf } from '../shared/ik.js';
import { putNode, unitOf, eulerFile, download } from './modeler.js';
import { Trails, pickCurve, gifOptions } from './animtools.js';
import { section } from './studio.js';
import { Graph } from './graph.js';
import { AnimFx } from './animfx.js';
import { AnimSide } from './animside.js';
import '../shared/animedit.js';
import { curvedOps, handKeys, liveSegments, readSegments } from '../shared/beziers.js';

const CH = { rotation: 'Rotación', position: 'Posición', scale: 'Escala' }, COL = { rotation: '#ffb648', position: '#6db3ff', scale: '#8fe3a0' }, FX = { sound_effects: 'sound', particle_effects: 'particle', timeline: 'command' };
const EASE = { linear: 'Lineal', smooth: 'Suave', step: 'Salto', bezier: 'Bézier' };
export const MOVES = { idle: 'Reposo', walk: 'Caminar', run: 'Correr', attack: 'Atacar', hurt: 'Recibir daño', death: 'Morir', fly: 'Volar', swim: 'Nadar', sit: 'Sentarse', jump: 'Saltar', roar: 'Rugir', spin: 'Girar', float: 'Flotar' };
const LEFT = 150, ROW = 22, HEAD = 22;

export class Timeline {
  constructor(m) {
    this.m = m; this.t = 0; this.speed = 1; this.keys = []; this.zoom = 160; this.scroll = 0; this.graph = false; this.channel = 'rotation'; this.vars = {}; this.layers = new Set(); this.under = new Map(); this.trails = new Trails(this); this.graphic = new Graph(this); this.fx = new AnimFx(this); this.side = new AnimSide(this); this.live = null; this.loop = null; this.box = null;
    this.canvas = h('canvas', { tabindex: 0, 'aria-label': 'Línea de tiempo' });
    this.head = h('div.timehead'); this.body = h('div.timebody', {}, this.canvas);
    m.bottom.append(this.head, this.body);
    const c = this.canvas; c.timeline = this;
    c.addEventListener('pointerdown', (e) => this.down(e));
    c.addEventListener('pointermove', (e) => this.move(e));
    c.addEventListener('pointerup', () => this.up());
    c.addEventListener('pointercancel', () => this.up());
    c.addEventListener('dblclick', (e) => { const r = this.at(e); if (r.row?.channel && this.can) this.addKey(r.row.bone, r.row.channel, this.snap(r.t)); });
    c.addEventListener('contextmenu', (e) => { e.preventDefault(); const r = this.at(e); if (r.y < HEAD && r.x > LEFT - 6) { menu(e.clientX, e.clientY, this.rulerMenu(r)); return; } if (this.can) menu(e.clientX, e.clientY, [r.row?.channel && { label: 'Añadir clave aquí', run: () => this.addKey(r.row.bone, r.row.channel, this.snap(r.t)) }, this.keys.length > 0 && { label: 'Copiar', key: 'Ctrl+C', run: () => this.copy() }, state.clipKeys && { label: 'Pegar', key: 'Ctrl+V', run: () => this.paste() }, this.keys.length > 0 && '-', ...this.keyMenu(), this.keys.length > 0 && '-', this.keys.length > 0 && { label: 'Eliminar', danger: true, run: () => this.remove() }]); });
    this.body.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.shiftKey) return; e.preventDefault(); const x = e.offsetX - LEFT; if (e.ctrlKey) { const t = this.scroll + x / this.zoom; this.zoom = Math.max(20, Math.min(2000, this.zoom * (e.deltaY < 0 ? 1.2 : 0.83))); this.scroll = Math.max(0, t - x / this.zoom); } else this.scroll = Math.max(0, this.scroll + e.deltaY / this.zoom); this.draw(); }, { passive: false });
    this.ro = new ResizeObserver(() => this.draw());
    this.ro.observe(this.body);
  }
  get doc() { return this.m.anim; }
  get def() { return this.live?.def ?? this.doc?.json?.animations?.[this.id] ?? null; }
  /** Tramos Bézier que siguen valiendo para las claves que hay. */
  get segs() { const list = this.live?.list ?? this.curves(), d = this.def; if (this.seen?.d !== d || this.seen.list !== list) this.seen = { d, list, out: d && list.length ? liveSegments(d, list) : [] }; return this.seen.out; }
  curves(id = this.id) { const c = this.m.work.data.curves; if (c[id] && !this.checked?.has(c[id])) { c[id] = readSegments(c[id]); (this.checked ??= new WeakSet()).add(c[id]); } return c[id] ?? []; }
  setCurves(l, id = this.id) { const c = this.m.work.data.curves; if ((c[id] ?? []) === l || (!l.length && !c[id])) return; if (l.length) { c[id] = l; (this.checked ??= new WeakSet()).add(l); } else delete c[id]; this.m.work.save(); }
  hand(keys, bone, channel) { return handKeys(keys, this.segs, bone ?? '', channel); }
  get marks() { return this.m.work.data.marks[this.id] ?? []; }
  setMarks(l) { const w = this.m.work.data.marks; if (l.length) w[this.id] = l.sort((a, b) => a.t - b.t); else delete w[this.id]; this.m.work.save(); this.draw(); }
  pole(bone) { return this.m.work.data.poles[bone] ?? null; }
  get can() { return !!this.def && !this.doc.tab.readOnly && !this.doc.tab.vanilla; }
  get length() { return this.clip?.length || 1; }
  /** Lee el archivo de animaciones. */
  read() {
    const a = this.doc, text = a.tab.model.getValue();
    if (a.text !== text) {
      const j = tryJsonc(text);
      if (!j || typeof j !== 'object') { this.m.note('El archivo de animaciones tiene errores; se muestra la última versión válida.'); return; }
      a.json = j; a.text = text; j.animations ??= {};
    }
    const ids = Object.keys(a.json.animations);
    if (!ids.includes(this.id)) this.id = ids.includes(a.want) ? a.want : ids[0] ?? null;
    this.compile();
  }
  compile() {
    this.clip = null; this.under.clear();
    for (const id of this.layers) if (id === this.id || !this.doc.json.animations[id]) this.layers.delete(id); else try { this.under.set(id, new Clip(this.doc.json.animations[id])); } catch { this.layers.delete(id); }
    if (this.def) try { this.clip = new Clip(this.def); } catch { this.clip = null; }
    this.keys = this.keys.filter((k) => A.keysOf(this.def?.bones?.[k.bone]?.[k.channel]).some((x) => Math.abs(x.t - k.t) < 0.0005));
    this.t = Math.min(this.t, this.length);
  }
  apply(model, t = this.t) {
    if (!this.clip) return;
    const ctx = new MolangContext({ life_time: t, anim_time: t, delta_time: 0.016, modified_move_speed: 1, modified_distance_moved: t * 4, is_on_ground: 1, is_alive: 1, health: 20, max_health: 20, target_x_rotation: 0, target_y_rotation: 0, ...this.vars }); feed(ctx, this.vars);
    for (const c of [...this.under.values(), this.clip]) {
      c.time = c === this.clip || !c.length ? t : c.loop === true ? t % c.length : Math.min(t, c.length);
      const w = c.weight; c.weight = null; // al editar se ve siempre completa
      c.apply(model, ctx, 1);
      c.weight = w;
    }
  }
  /** Valores de las animaciones de fondo en este momento. */
  base(name) { const o = { rotation: [0, 0, 0], position: [0, 0, 0] }; for (const [id, c] of this.under) { const p = A.poseOf(this.doc.json.animations[id], name, c.loop === true && c.length ? this.t % c.length : this.t); for (const k of ['rotation', 'position']) o[k] = o[k].map((x, i) => x + p[k][i]); } return o; }
  /** Aplica operaciones y guarda el resultado en el archivo. */
  edit(ops, keep) {
    if (!this.doc) return false;
    const a = this.doc;
    if (a.tab.readOnly || a.tab.vanilla) { toast('Esta animación es de referencia y no se puede cambiar', 'error'); return false; }
    this.live = null;
    try { const r = curvedOps(a.json, this.id, ops, this.curves()); this.log = r.log; this.setCurves(r.list); } catch (e) { this.compile(); this.m.pose(); this.draw(); fail(new Error(e.message.replace(/^Operación \d+ \([^)]*\): /, ''))); return false; }
    for (const o of ops) { const c = this.m.work.data, move = (f) => { for (const k of ['curves', 'marks']) if (c[k][o.id]) f(c[k]); this.m.work.save(); }; if (o.op === 'rename') move((x) => { x[o.to] = x[o.id]; delete x[o.id]; }); else if (o.op === 'duplicate') move((x) => { x[o.to] = structuredClone(x[o.id]); }); else if (o.op === 'remove') move((x) => { delete x[o.id]; }); }
    const eol = a.tab.model.getEOL(), old = a.tab.model.getValue();
    a.text = tryJsonc(old)?.animations ? putNode(old, ['animations'], a.json.animations, unitOf(a.tab), eol) : G.pretty(a.json, unitOf(a.tab)).replace(/\n/g, eol);
    if (a.text !== old) { this.m.docs.apply(a.tab, a.text); this.m.step([a.tab]); }
    if (keep) this.keys = keep;
    this.compile(); this.m.pose(); this.m.attach(); this.m.panels(true); this.m.view.draw();
    return true;
  }
  /** Enseña cómo quedaría una operación sin escribirla todavía. */
  preview(ops, keep) {
    const j = { animations: { [this.id]: structuredClone(this.doc.json.animations[this.id]) } };
    try { const r = curvedOps(j, this.id, ops, this.curves()); this.live = { def: j.animations[this.id], list: r.list }; } catch { return; }
    this.keys = keep; this.compile(); this.m.pose(); this.m.view.draw(); this.draw();
  }
  endPreview() { if (!this.live) return; this.live = null; this.compile(); this.m.pose(); this.m.view.draw(); this.draw(); }
  seek(t) { this.t = Math.max(0, Math.min(t, this.length)); this.m.pose(); if (!this.playing) this.m.attach(); this.clock.textContent = this.t.toFixed(2) + ' s'; this.draw(); this.m.view.draw(); this.fields?.(); }
  snap(t, e) { if (e?.altKey) return Math.max(0, G.round(t, 3)); const m = e && this.marks.find((x) => Math.abs(x.t - t) * this.zoom < 6); return m ? m.t : Math.max(0, Math.round(t * 20) / 20); } // 20 pasos por segundo, como el juego
  toggle() {
    if (!this.clip) return;
    this.playing = !this.playing;
    if (this.playing) { if (this.t >= this.length) this.t = 0; this.m.attach(); this.fx.load().catch(() => {}); if (this.loop && (this.t < this.loop[0] || this.t >= this.loop[1])) this.t = this.loop[0]; let was = this.t - 0.0001; this.m.view.play((dt) => { let t = this.t + dt * this.speed; this.fx.step(dt * this.speed); if (this.loop && t > this.loop[1]) t = this.loop[0] + ((t - this.loop[0]) % (this.loop[1] - this.loop[0])); this.fx.cross(was, Math.min(t, this.length)); was = t > this.length ? -0.0001 : t; if (t > this.length) { if (this.clip.loop === true || this.loopView) t %= this.length; else { this.seek(this.length); this.toggle(); return; } } this.seek(t); }); } else { this.m.view.frame = null; this.m.attach(); }
    this.header();
  }

  // ---------- Manipulador ----------
  rest() { return G.vec(this.m.mainBone?.rotation); }
  dragStart() {
    if (this.m.tool === 'ik' && this.poling) return;
    if (this.m.tool === 'ik') { const seen = new Map(), t = this.t; this.ik = { at: (n) => { let v = seen.get(n); if (!v) { const a = A.poseOf(this.def, n, t), b = this.base(n); seen.set(n, v = { rotation: a.rotation.map((x, i) => x + b.rotation[i]), position: a.position.map((x, i) => x + b.position[i]) }); } return v; } }; return; }
    this.at0 = { p: this.m.proxy.position.clone(), s: this.now('scale') };
  }
  /** Punta de la cadena, en la posición que tiene ahora en la escena. */
  tip(b, node) { const t = tipOf(b), p = G.vec(b.pivot); return this.m.model.group.worldToLocal(node.localToWorld(node.position.clone().set(-(t[0] - p[0]), t[1] - p[1], t[2] - p[2]))); }
  now(channel, bone = this.m.main?.bone) { const l = A.keysOf(this.track(bone)?.[channel]); return l.length ? A.sample(l, this.t) : channel === 'scale' ? [1, 1, 1] : [0, 0, 0]; }
  track(bone) { const b = this.def?.bones ?? {}; return b[Object.keys(b).find((k) => k.toLowerCase() === bone?.toLowerCase())]; }
  /** Valor del canal según dónde está el manipulador. */
  value() {
    const m = this.m, tool = m.tool, r = (a) => a.map((x) => G.round(x, 3));
    if (tool === 'move') { const by = m.delta(), was = this.now('position'); return ['position', r(was.map((x, i) => x + by[i]))]; }
    if (tool === 'resize') { const s = m.proxy.scale.toArray(); return ['scale', r(this.at0.s.map((x, i) => x * s[i]))]; }
    // Se elige la vuelta más cercana a la anterior para que el giro no dé un salto de 360°
    const rest = this.rest(), was = this.now('rotation'), e = eulerFile(m.proxy.quaternion), alt = [e[0] + 180, 180 - e[1], e[2] + 180], near = (v) => v.map((x, i) => { let d = x - rest[i]; while (d - was[i] > 180) d -= 360; while (d - was[i] < -180) d += 360; return d; }), far = (v) => v.reduce((n, x, i) => n + Math.abs(x - was[i]), 0), a = near(e), b = near(alt);
    return ['rotation', r(far(b) < far(a) - 0.01 ? b : a)];
  }
  dragMove() {
    const node = this.m.nodeOf(this.m.main.bone), p = this.m.proxy;
    if (this.m.tool === 'ik' && this.poling) { this.m.delta(); this.m.work.data.poles[this.m.main.bone] = [-p.position.x, p.position.y, p.position.z].map((x) => G.round(x, 3)); this.m.overlay(); return; }
    if (this.m.tool === 'ik') {
      this.m.delta();
      this.ik.out = solveIk(this.m.g, { bone: this.m.main.bone, chain: this.m.chain, target: [-p.position.x, p.position.y, p.position.z], pole: this.pole(this.m.main.bone) }, this.ik.at);
      for (const r of this.ik.out) { const rest = G.vec(G.boneOf(this.m.g, r.bone).rotation), D = Math.PI / 180, v = r.rotation.map((x, i) => (x + rest[i]) * D); this.m.nodeOf(r.bone).rotation.set(-v[0], -v[1], v[2]); }
      this.m.root.updateMatrixWorld(true);
      return;
    }
    if (this.m.tool === 'move') { this.m.delta(); node.position.copy(p.position); } else if (this.m.tool === 'rotate') node.quaternion.copy(p.quaternion); else node.scale.set(...this.at0.s.map((x, i) => x * p.scale.getComponent(i)));
    this.m.root.updateMatrixWorld(true);
  }
  dragEnd() {
    if (this.m.tool === 'ik' && this.poling) { this.m.work.save(); return; }
    if (this.m.tool === 'ik') {
      const out = this.ik.out, t = this.snap(this.t); this.ik = null;
      if (!out) return;
      this.t = t; this.channel = 'rotation';
      this.edit(out.map((r) => ({ op: 'keys', id: this.id, bone: this.name(r.bone), channel: 'rotation', keys: [[t, r.rotation.map((x, i) => G.round(x - this.base(r.bone).rotation[i], 3)), 'smooth']] })), out.map((r) => ({ bone: this.name(r.bone), channel: 'rotation', t })));
      return;
    }
    const [channel, value] = this.value(), bone = this.m.main.bone, t = this.snap(this.t), ease = A.keysOf(this.track(bone)?.[channel]).findLast((k) => k.t <= t && !k.fixed)?.ease ?? 'smooth';
    this.t = t; this.channel = channel;
    this.edit([{ op: 'keys', keep: true, id: this.id, bone, channel, keys: [[t, value, ease]] }], [{ bone, channel, t }]);
  }

  /** Activa el punto de guía de la cadena elegida, lo suelta o (con «drop») lo quita. */
  guide(on = !this.poling, drop = false) {
    const m = this.m, b = m.mainBone, w = m.work.data; if (!b) { toast('Elige primero un hueso'); return; }
    if (drop && w.poles[b.name]) { delete w.poles[b.name]; m.work.save(); }
    if (on && !w.poles[b.name]) { const p = G.vec(b.pivot), back = /arm|brazo|hand|mano/i.test(b.name) ? 1 : -1; w.poles[b.name] = [p[0], p[1], p[2] + 16 * back]; m.work.save(); }
    this.poling = on; m.attach(); m.overlay(); m.toolbar(); m.view.draw();
  }

  // ---------- Claves ----------
  addKey(bone, channel, t = this.snap(this.t)) { const l = A.keysOf(this.track(bone)?.[channel]), v = l.length ? A.sample(l, t) : channel === 'scale' ? [1, 1, 1] : [0, 0, 0]; this.edit([{ op: 'keys', id: this.id, bone, channel, keys: [[t, v, 'smooth']] }], [{ bone, channel, t }]); }
  remove() { if (this.keys.length) this.edit(this.keys.map((k) => ({ op: 'remove_key', id: this.id, bone: k.bone, channel: k.channel, time: k.t })), []); }
  full(k) { return A.keysOf(this.track(k.bone)?.[k.channel]).find((x) => Math.abs(x.t - k.t) < 0.0005); }
  copy() { if (!this.keys.length) return; const t = Math.min(...this.keys.map((k) => k.t)); state.clipKeys = this.keys.map((k) => { const f = this.full(k), prev = this.hand(A.keysOf(this.track(k.bone)?.[k.channel]), k.bone, k.channel).findLast((x) => x.t < f.t); return { bone: k.bone, channel: k.channel, dt: k.t - t, value: f.post, ease: f.ease, ...(prev?.ease !== 'step' && JSON.stringify(f.pre) !== JSON.stringify(f.post) ? { pre: f.pre } : {}) }; }); }
  paste() {
    if (!state.clipKeys || !this.can) return;
    const one = new Set(state.clipKeys.map((k) => k.bone)).size === 1, to = this.m.main?.bone, l = state.clipKeys.map((k) => ({ ...k, bone: one && to ? to : k.bone, t: G.round(this.snap(this.t) + k.dt) })).filter((k) => G.boneOf(this.m.g, k.bone));
    if (l.length) this.edit(l.map((k) => ({ op: 'keys', id: this.id, bone: k.bone, channel: k.channel, keys: [[k.t, k.value, k.ease, k.pre]] })), l.map(({ bone, channel, t }) => ({ bone, channel, t })));
  }
  jump(d) { const l = [...new Set(this.rows().filter((r) => r.channel).flatMap((r) => r.keys.map((k) => k.t)))].sort((a, b) => a - b), t = d > 0 ? l.find((x) => x > this.t + 0.001) : l.findLast((x) => x < this.t - 0.001); if (t !== undefined) this.seek(t); }

  scaled(factor, pivot) { return { op: 'scale_keys', id: this.id, factor, pivot, keys: this.keys.map((k) => ({ bone: k.bone, channel: k.channel, time: k.t })) }; }
  span() { const t = this.keys.map((k) => k.t); return [Math.min(...t), Math.max(...t)]; }
  /** Lo que se puede hacer con las claves elegidas. */
  keyMenu() {
    if (!this.can || !this.keys.length) return [];
    const l = this.keys.map((k) => ({ bone: k.bone, channel: k.channel, time: k.t })), [a, b] = this.span(), many = b - a > 0.0005;
    return [{ label: 'Curva Bézier', run: () => this.graphic.make(this.keys) },
      many && { label: 'Escalar en el tiempo…', run: async () => { const v = await prompt('Escalar en el tiempo', 'Factor de duración (2 = el doble de lenta)', '2', { check: (x) => (+x > 0.01 && +x < 100 ? null : 'Escribe un número mayor que 0') }); if (v) this.edit([this.scaled(+v, a)], this.keys.map((k) => ({ ...k, t: G.round(a + (k.t - a) * +v, 4) }))); } },
      many && { label: 'Invertir en el tiempo', run: () => this.edit([{ op: 'reverse_keys', id: this.id, keys: l }], this.keys.map((k) => ({ ...k, t: G.round(a + b - k.t, 4) }))) },
      { label: 'Ajustar a fotogramas…', run: async () => { const v = await prompt('Ajustar a fotogramas', 'Fotogramas por segundo', '20', { hint: 'El juego avanza 20 pasos por segundo.', check: (x) => (+x >= 1 && +x <= 120 ? null : 'Escribe un número') }); if (v) this.edit([{ op: 'snap_keys', id: this.id, fps: +v, keys: l }], this.keys.map((k) => ({ ...k, t: G.round(Math.round(k.t * +v) / +v, 4) }))); } }].filter(Boolean);
  }
  rulerMenu(r) {
    const t = this.snap(r.t), hit = this.marks.find((m) => Math.abs(this.x(m.t) - r.x) < 7), next = this.marks.find((m) => m.t > r.t), prev = this.marks.findLast((m) => m.t <= r.t);
    const name = async (was) => prompt('Marcador', 'Nombre', was, { check: (x) => (x.trim() ? null : 'Escribe un nombre') });
    return [!hit && { label: 'Poner un marcador aquí…', key: 'M', run: () => this.mark(t) }, hit && { label: 'Cambiar el nombre del marcador…', run: async () => { const v = await name(hit.name); if (v) { hit.name = v.trim(); this.setMarks(this.marks); } } }, hit && { label: 'Quitar el marcador', run: () => this.setMarks(this.marks.filter((m) => m !== hit)) }, '-',
      (prev || next) && { label: 'Repetir entre marcadores', run: () => this.setLoop(prev?.t ?? 0, next?.t ?? this.length) }, { label: 'Repetir desde aquí', run: () => this.setLoop(t, this.loop && this.loop[1] > t ? this.loop[1] : this.length) }, { label: 'Repetir hasta aquí', run: () => this.setLoop(this.loop && this.loop[0] < t ? this.loop[0] : 0, t) }, this.loop && { label: 'Reproducir entera', run: () => this.setLoop() }].filter(Boolean);
  }
  async mark(t = this.snap(this.t)) { if (!this.def || this.marks.some((m) => Math.abs(m.t - t) < 0.0005)) return; const v = await prompt('Marcador', 'Nombre', `Marca ${this.marks.length + 1}`, { check: (x) => (x.trim() ? null : 'Escribe un nombre') }); if (v) this.setMarks([...this.marks, { t, name: v.trim() }]); }
  setLoop(a, b) { this.loop = b - a > 0.02 ? [a, b] : null; this.header(); this.draw(); }

  /** Curva de aceleración entre las claves elegidas y la siguiente de cada una. */
  async curve() {
    const l = this.keys.filter((k) => A.keysOf(this.track(k.bone)?.[k.channel]).some((x) => x.t > k.t + 0.0005));
    if (!l.length) { toast('Elige una clave que tenga otra después'); return; }
    const curve = await pickCurve();
    if (curve) this.edit(l.map((k) => ({ op: 'ease', id: this.id, bone: k.bone, channel: k.channel, time: k.t, curve })), l);
  }
  /** Reparte un retraso por una cadena de huesos: colas, orejas, capas o tentáculos. */
  async follow() {
    const b = this.m.mainBone, l = [b, ...G.descendants(this.m.g, b.name)].map((x) => this.name(x.name)).filter((n) => this.def.bones?.[n]);
    if (!l.length) { toast('Ni este hueso ni los que cuelgan de él tienen movimiento'); return; }
    const v = await prompt('Retrasar en cadena', 'Segundos de retraso de cada hueso respecto al anterior', '0.05', { hint: `Huesos: ${l.join(', ')}`, check: (x) => (Number.isFinite(+x) && Math.abs(+x) <= 60 ? null : 'Escribe un número') });
    if (v && +v) this.edit([{ op: 'delay', id: this.id, bones: l, step: +v }], []);
  }
  async gif() {
    const o = await gifOptions(), m = this.m;
    if (!o || !this.clip) return;
    if (this.playing) this.toggle();
    toast('Creando el GIF…');
    const { record } = await import('./snapshot.js'), c = m.view.camera.position.clone().sub(m.view.controls.target).toArray();
    download(this.id + '.gif', await record({ ...o, g: m.g, img: m.img, length: this.length, dir: c, pose: (model, t) => this.apply(model, t), pause: () => new Promise((y) => setTimeout(y)) }), 'image/gif');
    m.pose(); m.view.draw();
  }

  // ---------- Dibujo ----------
  rows() {
    const out = [], a = this.def;
    if (!a) return out;
    const names = Object.keys(a.bones ?? {}), main = this.m.main?.bone;
    if (main && !names.some((n) => n.toLowerCase() === main.toLowerCase())) names.unshift(main);
    for (const bone of names) {
      const on = bone.toLowerCase() === main?.toLowerCase(), t = a.bones?.[bone] ?? {};
      out.push({ bone, on, keys: A.CHANNELS.flatMap((c) => A.keysOf(t[c])) });
      for (const c of A.CHANNELS) { const all = A.keysOf(t[c]), keys = this.hand(all, bone, c); if (on || keys.length) out.push({ bone, channel: c, on, keys, soft: all.length > keys.length ? this.segs.filter((s) => s.channel === c && s.bone.toLowerCase() === bone.toLowerCase()) : [] }); }
    }
    for (const [k, label] of [['sound_effects', 'Sonidos'], ['particle_effects', 'Partículas'], ['timeline', 'Comandos']]) if (a[k]) out.push({ effect: k, label, keys: Object.entries(a[k]).map(([t, v]) => ({ t: parseFloat(t), names: [].concat(v ?? []).map((x) => (typeof x === 'string' ? x : x?.effect ?? '')) })) });
    return out;
  }
  x(t) { return LEFT + (t - this.scroll) * this.zoom; }
  draw() {
    if (this.raf || this.dead || this.m.mode !== 'animate') return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      const c = this.canvas, w = this.body.clientWidth, d = devicePixelRatio;
      if (this.dead || !w) return;
      const rows = this.list = this.rows(), hh = this.graph ? Math.max(120, this.body.clientHeight) : Math.max(this.body.clientHeight, HEAD + rows.length * ROW + 6);
      if (c.width !== Math.round(w * d) || c.height !== Math.round(hh * d)) { c.width = Math.round(w * d); c.height = Math.round(hh * d); c.style.height = hh + 'px'; }
      const g = c.getContext('2d');
      g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#11151a'; g.fillRect(0, 0, w, hh); g.font = '12px "Segoe UI", sans-serif'; g.textBaseline = 'middle';
      const step = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60].find((s) => s * this.zoom >= 48) ?? 60;
      g.fillStyle = '#1b2028'; g.fillRect(LEFT, HEAD, Math.max(0, this.x(this.length) - LEFT), hh);
      g.strokeStyle = '#272d38'; g.fillStyle = '#98a2b3'; g.beginPath();
      for (let t = Math.ceil(this.scroll / step) * step; this.x(t) < w; t += step) { const x = Math.round(this.x(t)) + 0.5; g.moveTo(x, HEAD - 5); g.lineTo(x, hh); g.fillText(G.round(t, 2) + ' s', x + 3, HEAD / 2 - 1); }
      g.stroke();
      if (this.graph) this.graphic.draw(g, w, hh); else rows.forEach((r, i) => {
        const y = HEAD + i * ROW;
        if (!r.channel) { g.fillStyle = '#ffffff0a'; g.fillRect(0, y, w, ROW); }
        if (r.on) { g.fillStyle = '#22355f77'; g.fillRect(0, y, w, ROW); }
        if (r.channel) { g.fillStyle = COL[r.channel]; g.fillRect(12, y + 5, 3, ROW - 10); }
        g.fillStyle = r.channel ? '#b4bccb' : r.effect ? '#c9a2ff' : '#e6e9ef';
        g.save(); g.beginPath(); g.rect(0, y, LEFT - 6, ROW); g.clip(); g.fillText(r.channel ? this.word(CH[r.channel]) : r.label ? this.word(r.label) : r.bone, r.channel ? 24 : 10, y + ROW / 2); g.restore();
        g.save(); g.beginPath(); g.rect(LEFT - 6, y, w, ROW); g.clip();
        for (const s of r.soft ?? []) { g.strokeStyle = COL[r.channel]; g.globalAlpha = 0.6; g.beginPath(); const a = this.x(s.from) + 6, b = this.x(s.to) - 6, c = y + ROW / 2; g.moveTo(a, c); g.bezierCurveTo((a + b) / 2, c - 6, (a + b) / 2, c + 6, b, c); g.stroke(); g.globalAlpha = 1; }
        if (r.effect) for (const k of r.keys) this.drawEffect(g, r, k, y);
        for (const k of r.keys) { const x = this.x(k.t), on = r.channel && this.keys.some((s) => s.bone === r.bone && s.channel === r.channel && Math.abs(s.t - k.t) < 0.0005), q = r.channel ? 5.5 : r.effect ? 4.5 : 3.5; g.fillStyle = on ? '#ffd400' : r.channel ? COL[r.channel] : r.effect ? '#c9a2ff' : '#5f6a7c'; g.beginPath(); if (k.ease === 'smooth') g.arc(x, y + ROW / 2, q - 0.5, 0, 7); else if (k.ease === 'step') g.rect(x - q + 1, y + ROW / 2 - q + 1, q * 2 - 2, q * 2 - 2); else { g.moveTo(x, y + ROW / 2 - q); g.lineTo(x + q, y + ROW / 2); g.lineTo(x, y + ROW / 2 + q); g.lineTo(x - q, y + ROW / 2); } g.fill(); }
        g.restore();
      });
      g.strokeStyle = '#2d3440'; g.beginPath(); g.moveTo(LEFT - 6.5, 0); g.lineTo(LEFT - 6.5, hh); g.moveTo(0, HEAD + 0.5); g.lineTo(w, HEAD + 0.5); g.stroke();
      this.drawRuler(g, w);
      const x = this.x(this.t);
      if (x >= LEFT - 1) { g.strokeStyle = g.fillStyle = '#ffd400'; g.beginPath(); g.moveTo(x, 6); g.lineTo(x, hh); g.stroke(); g.beginPath(); g.moveTo(x - 6, 2); g.lineTo(x + 6, 2); g.lineTo(x, 12); g.fill(); }
      if (this.box) { g.strokeStyle = '#ffd400'; g.fillStyle = '#ffd40022'; const [a, b, p, q] = this.box; g.fillRect(a, b, p - a, q - b); g.strokeRect(a, b, p - a, q - b); }
    });
  }
  /** Tramo que se repite, marcadores y asas para estirar las claves elegidas. */
  drawRuler(g, w) {
    g.save(); g.beginPath(); g.rect(LEFT - 6, 0, w, 9999); g.clip();
    if (this.loop) { const [a, b] = this.loop.map((t) => this.x(t)); g.fillStyle = '#4fd18b55'; g.fillRect(a, 0, b - a, 5); g.fillStyle = '#4fd18b'; g.fillRect(a - 1, 0, 2, HEAD); g.fillRect(b - 1, 0, 2, HEAD); }
    for (const m of this.marks) { const x = Math.round(this.x(m.t)); g.strokeStyle = '#ff9f43'; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(x + 0.5, HEAD); g.lineTo(x + 0.5, 9999); g.stroke(); g.setLineDash([]); g.font = '11px "Segoe UI", sans-serif'; const n = Math.min(90, g.measureText(m.name).width + 8); g.fillStyle = '#ff9f43'; g.fillRect(x, 0, n, 13); g.fillStyle = '#11151a'; g.save(); g.beginPath(); g.rect(x, 0, n - 2, 13); g.clip(); g.fillText(m.name, x + 4, 7); g.restore(); g.font = '12px "Segoe UI", sans-serif'; }
    if (this.can && !this.graph && this.keys.length > 1) { const [a, b] = this.span().map((t) => this.x(t)); if (b - a > 4) { g.fillStyle = '#ffd40066'; g.fillRect(a, HEAD - 5, b - a, 3); g.fillStyle = '#ffd400'; g.fillRect(a - 3, HEAD - 9, 5, 9); g.fillRect(b - 2, HEAD - 9, 5, 9); } }
    g.restore();
  }
  drawEffect(g, r, k, y) {
    const x = this.x(k.t);
    if (r.effect === 'sound_effects') for (const n of k.names) {
      const f = this.fx.wave(n); if (!f) continue;
      const end = this.x(k.t + f.seconds), mid = y + ROW / 2; g.fillStyle = '#c9a2ff66'; for (let p = Math.max(x, LEFT); p < Math.min(end, this.canvas.clientWidth); p += 1) { const i = Math.floor(((p - x) / this.zoom) * 100), hh = Math.max(0.5, (f.peaks[i] ?? 0) * (ROW / 2 - 2)); g.fillRect(p, mid - hh, 1, hh * 2); }
    }
    g.fillStyle = '#e6d9ff'; g.fillText(k.names.join(', ').slice(0, 60), x + 9, y + ROW / 2);
  }
  word(s) { return this.m.word?.(s) ?? s; }

  // ---------- Ratón ----------
  at(e) { const r = this.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return { x, y, t: this.scroll + (x - LEFT) / this.zoom, row: this.graph ? null : (this.list ?? [])[Math.floor((y - HEAD) / ROW)] }; }
  down(e) {
    if (e.button !== 0 || !this.def) return;
    this.canvas.focus(); this.canvas.setPointerCapture(e.pointerId);
    const { x, y, t, row } = this.at(e);
    if (y < HEAD && x > LEFT - 6 && y > HEAD - 11 && !e.shiftKey && this.can && !this.graph && this.keys.length > 1) { const [a, b] = this.span(), side = Math.abs(this.x(a) - x) < 7 ? 0 : Math.abs(this.x(b) - x) < 7 ? 1 : -1; if (side >= 0 && b > a) { this.drag = { kind: 'scale', side, a, b, full: this.keys.map((k) => ({ ...k })) }; return; } }
    if (y < HEAD && x > LEFT - 6 && e.shiftKey) { this.drag = { kind: 'range', from: this.snap(t, e) }; return; }
    if (y < HEAD && x > LEFT - 6) { const m = this.marks.find((q) => x >= this.x(q.t) - 2 && x < this.x(q.t) + 40 && y < 13); if (m) { this.seek(m.t); return; } this.drag = { kind: 'head' }; this.seek(this.snap(t)); return; }
    if (this.graph) { this.graphic.segs0 = this.graphic.segs(); this.graphic.down(e, x, y); return; }
    if (x < LEFT - 6) { if (row?.bone) { if (row.channel) this.channel = row.channel; this.m.select({ bone: G.boneOf(this.m.g, row.bone)?.name ?? row.bone, index: null }); } return; }
    const k = row?.channel && row.keys.findLast((q) => Math.abs(this.x(q.t) - x) < 7), add = e.ctrlKey || e.metaKey || e.shiftKey;
    if (k) {
      const s = { bone: row.bone, channel: row.channel, t: k.t }, i = this.keys.findIndex((q) => q.bone === s.bone && q.channel === s.channel && Math.abs(q.t - s.t) < 0.0005);
      if (add) { if (i >= 0) this.keys.splice(i, 1); else this.keys.push(s); } else if (i < 0) this.keys = [s];
      this.channel = row.channel;
      const b = G.boneOf(this.m.g, row.bone);
      if (b && this.m.main?.bone !== b.name) this.m.sel = [{ bone: b.name, index: null }];
      if (!add && this.can) this.drag = { kind: 'keys', from: t, by: 0, full: this.keys.map((q) => ({ ...q })), first: k.t, one: s };
      this.seek(k.t); this.m.overlay(); this.m.panels(true);
    } else if (row?.effect) { const q = row.keys.findLast((z) => Math.abs(this.x(z.t) - x) < 7); if (q) { if (this.can) this.drag = { kind: 'fx', effect: row.effect, t: q.t, from: t, to: q.t }; else this.seek(q.t); } } else { if (!add) this.keys = []; this.drag = { kind: 'box', x, y }; this.m.panels(true); }
    this.draw();
  }
  name(bone) { return Object.keys(this.def?.bones ?? {}).find((k) => k.toLowerCase() === bone.toLowerCase()) ?? bone; }
  move(e) {
    const d = this.drag;
    if (!d) return;
    const { x, y, t } = this.at(e);
    if (d.kind === 'head') this.seek(this.snap(t, e));
    else if (d.kind === 'range') { const b = this.snap(t, e); this.setLoop(Math.min(d.from, b), Math.max(d.from, b)); }
    else if (d.kind === 'point' || d.kind === 'grip') this.graphic.move(d, e, x, y);
    else if (d.kind === 'scale') { const pivot = d.side ? d.a : d.b, edge = d.side ? d.b : d.a, to = this.snap(t, e), f = (to - pivot) / (edge - pivot); if (!(f > 0.02 && f < 90)) return; this.keys = d.full; d.ops = [this.scaled(f, pivot)]; d.keep = d.full.map((k) => ({ ...k, t: G.round(Math.max(0, pivot + (k.t - pivot) * f), 4) })); this.preview(d.ops, d.keep); this.info(`×${G.round(f, 2)}`); }
    else if (d.kind === 'fx') { d.to = this.snap(d.t + t - d.from, e); if (Math.abs(d.to - d.t) > 0.0005) this.preview([{ op: 'move_effect', id: this.id, kind: FX[d.effect], time: d.t, to: d.to }], this.keys); else this.endPreview(); this.info(`${G.round(d.to, 3)} s`); }
    else if (d.kind === 'box') { this.box = [Math.min(d.x, x), Math.min(d.y, y), Math.max(d.x, x), Math.max(d.y, y)]; this.draw(); } else if (d.kind === 'keys') {
      if (Math.abs(t - d.from) * this.zoom < 3 && !d.by) return;
      const low = Math.min(...d.full.map((k) => k.t));
      d.by = Math.max(-low, this.snap(Math.max(0, d.first + t - d.from), e) - d.first); this.canvas.style.cursor = 'ew-resize';
      this.preview([{ op: 'move_keys', id: this.id, by: d.by, keys: d.full.map((k) => ({ bone: k.bone, channel: k.channel, time: k.t })) }], d.full.map((k) => ({ ...k, t: G.round(k.t + d.by) })));
      this.seek(d.first + d.by);
    }
  }
  info(s) { this.clock.textContent = s; }
  up() {
    const d = this.drag;
    this.drag = null; this.canvas.style.cursor = ''; this.graphic.up();
    if (!d) return;
    if (d.kind === 'keys' && Math.abs(d.by) <= 0.0005) { this.live = null; this.keys = [d.one]; this.compile(); this.m.panels(true); this.draw(); } // un clic sin arrastrar deja solo esa clave
    if (d.kind === 'fx') { this.live = null; if (Math.abs(d.to - d.t) > 0.0005) this.edit([{ op: 'move_effect', id: this.id, kind: FX[d.effect], time: d.t, to: d.to }], this.keys); else { this.endPreview(); this.effect(d.effect, d.t); } }
    if (['point', 'grip', 'scale'].includes(d.kind) && d.ops?.length) this.edit(d.ops, d.keep ?? this.keys);
    if (d.kind === 'box') { const b = this.box; this.box = null; if (b && d.graph) { this.graphic.boxed(b); this.m.panels(true); } else if (b) { (this.list ?? []).forEach((r, i) => { const y = HEAD + i * ROW + ROW / 2; if (!r.channel || y < b[1] || y > b[3]) return; for (const k of r.keys) if (this.x(k.t) >= b[0] && this.x(k.t) <= b[2] && !this.keys.some((s) => s.bone === r.bone && s.channel === r.channel && Math.abs(s.t - k.t) < 0.0005)) this.keys.push({ bone: r.bone, channel: r.channel, t: k.t }); }); this.m.panels(true); } this.draw(); } else if (d.kind === 'keys' && Math.abs(d.by) > 0.0005) {
      const full = d.full;
      this.edit([{ op: 'move_keys', id: this.id, by: d.by, keys: full.map((k) => ({ bone: k.bone, channel: k.channel, time: k.t })) }], full.map((k) => ({ bone: k.bone, channel: k.channel, t: G.round(k.t + d.by) })));
    }
    if (this.clock) this.clock.textContent = this.t.toFixed(2) + ' s';
  }

  // ---------- Paneles ----------
  header() {
    const a = this.def;
    this.clock = h('output.clock', {}, this.t.toFixed(2) + ' s');
    this.head.replaceChildren(...[
      button('', () => this.jump(-1), { ic: 'prev', cls: 'ghost small', title: 'Clave anterior' }), button('', () => this.toggle(), { ic: this.playing ? 'pause' : 'play', cls: 'small', title: 'Reproducir o pausar (Espacio)', disabled: !a }), button('', () => this.jump(1), { ic: 'next', cls: 'ghost small', title: 'Clave siguiente' }), this.clock,
      a && h('label.row', {}, h('span.dim', {}, 'Duración'), h('input', { type: 'number', min: 0.05, step: 0.05, value: G.round(this.length, 3), disabled: !this.can, 'aria-label': 'Duración en segundos', onchange: (e) => { const v = +e.target.value; if (v > 0) this.edit([{ op: 'props', id: this.id, length: v }]); } })),
      a && h('select', { 'aria-label': 'Al terminar', disabled: !this.can, onchange: (e) => this.edit([{ op: 'props', id: this.id, loop: [false, true, 'hold'][e.target.selectedIndex] }]) }, ['Una vez', 'En bucle', 'Mantener el final'].map((l, i) => h('option', { selected: i === (a.loop === true ? 1 : a.loop ? 2 : 0) }, l))),
      h('select', { 'aria-label': 'Velocidad', title: 'Velocidad de reproducción', onchange: (e) => { this.speed = [0.25, 0.5, 1, 2][e.target.selectedIndex]; } }, [0.25, 0.5, 1, 2].map((v) => h('option', { selected: v === this.speed }, '×' + v))),
      h('span.sep'), a && this.can && button('Clave', () => { if (!this.m.main) { toast('Elige primero un hueso'); return; } this.addKey(this.name(this.m.main.bone), this.channel); }, { ic: 'key', cls: 'small', title: 'Añadir una clave en este momento' }),
      a && button('Curvas', () => { this.graph = !this.graph; this.header(); this.draw(); }, { cls: 'small', 'aria-pressed': String(this.graph) }),
      a && h('button.btn.small', { type: 'button', 'aria-pressed': String(!!this.loop), title: 'Repetir solo un tramo. Mayús y arrastrar sobre la regla lo marca', onclick: () => (this.loop ? this.setLoop() : this.setLoop(this.keys.length > 1 ? this.span()[0] : 0, this.keys.length > 1 ? this.span()[1] : this.length)) }, 'Tramo'),
      a && button('Marcador', () => this.mark(), { cls: 'ghost small', title: 'Poner un marcador en este momento (M)' }),
      a && h('button.btn.ghost.small', { type: 'button', 'aria-pressed': String(this.fx.on), title: 'Oír los sonidos y ver las partículas al reproducir', onclick: () => { this.fx.on = !this.fx.on; if (!this.fx.on) this.fx.stop(); else this.fx.load().then(() => { if (this.fx.missing?.length) toast(this.fx.missing[0]); }, () => {}); this.header(); } }, 'Sonido y partículas'),
    ].filter(Boolean));
  }
  panel(side) {
    this.header(); this.draw();
    const m = this.m, a = this.doc, ids = Object.keys(a?.json?.animations ?? {}), own = !!state.project?.rp && !m.readOnly;
    side.append(section('anim', 'Animación', [h('div.row', {}, h('select.grow', { 'aria-label': 'Animación', disabled: !ids.length, onchange: (e) => { this.id = ids[e.target.selectedIndex]; if (a) a.want = this.id; this.keys = []; this.loop = null; this.live = null; this.t = 0; this.compile(); m.build(); m.panels(); } }, ids.length ? ids.map((x) => h('option', { selected: x === this.id }, x)) : h('option', {}, 'Sin animaciones')), (own || a) && button('', (e) => { const r = e.currentTarget.getBoundingClientRect(); menu(r.left - 120, r.bottom + 4, this.menu()); }, { ic: 'gear', title: 'Opciones de animación' })),
      own && button('Nueva animación', () => this.create(), { ic: 'plus', cls: ids.length ? 'small' : 'primary' }), a && h('p.hint', {}, a.tab.rel)].filter(Boolean)));
    if (!this.def) return;
    const b = m.main?.bone;
    if (!b) { side.append(h('p.hint', {}, 'Elige un hueso en la lista o en el modelo y muévelo o gíralo: se crea una clave en el momento actual.')); } else {
      const box = h('div.pp', {}), fill = () => {
        const here = { bone: this.name(b), channel: this.channel, t: G.round(this.t, 4) }, sel = this.keys.length ? this.keys : this.full(here) ? [here] : null, k = sel?.at(-1), f = k && this.full(k), ch = k?.channel ?? this.channel, v = f?.post ?? this.now(ch), bone = k?.bone ?? this.name(b), off = !this.can;
        const curved = f && this.segs.some((s) => s.channel === ch && s.bone.toLowerCase() === bone.toLowerCase() && Math.abs(s.from - k.t) < 0.0005), set = (val, ease, cut) => this.edit((sel ?? [{ bone, channel: ch, t: this.snap(this.t) }]).filter((x) => x === k || ease || !sel).map((x) => ({ op: 'keys', keep: true, cut, id: this.id, bone: x.bone, channel: x.channel, keys: [[x.t, x === k || !sel ? val : this.full(x).post, ease ?? this.full(x)?.ease ?? 'smooth']] })), sel ?? [{ bone, channel: ch, t: this.snap(this.t) }]);
        const l = [0, 1, 2].map((i) => h('input.mol', { value: v[i], disabled: off, spellcheck: false, 'aria-label': 'XYZ'[i], title: 'Admite Molang, por ejemplo math.sin(q.anim_time * 180) * 10', onchange: () => set(l.map((x) => (Number.isFinite(+x.value) && x.value.trim() ? +x.value : x.value.trim() || 0))) }));
        fillWith(box, h('strong', {}, bone), h('div.seg', {}, A.CHANNELS.map((c) => h('button.tool', { 'aria-pressed': String(c === ch), onclick: () => { this.channel = c; this.keys = []; fill(); this.draw(); } }, CH[c]))),
          h('div.hint', {}, f ? `Clave en ${G.round(k.t, 3)} s${sel.length > 1 ? ` (+${sel.length - 1})` : ''}` : 'Sin clave aquí: al escribir un valor se crea una.'), h('div.vec', {}, l),
          f && h('label.field.inline', {}, h('span', {}, 'Transición'), h('select', { disabled: off, onchange: (e) => { const x = [...A.EASES, 'bezier'][e.target.selectedIndex]; if (x === 'bezier') this.graphic.make(sel); else set(v, x, x === 'linear'); } }, [...A.EASES, 'bezier'].map((x) => h('option', { selected: x === (curved ? 'bezier' : f.ease) }, EASE[x])))),
          f && curved && this.graphic.info(bone, ch, k.t),
          h('div.row.wrap', {}, f && !off && !f.fixed && button('Curva…', () => { this.keys = sel; return this.curve(); }, { cls: 'small', title: 'Elegir cómo acelera o frena hasta la clave siguiente' }), f && !off && button('Eliminar clave', () => { this.keys = sel; this.remove(); }, { ic: 'trash', cls: 'small' })));
      };
      fill();
      this.fields = () => { if (!box.contains(document.activeElement) && !this.playing) fill(); };
      side.append(section('key', 'Fotograma clave', box));
    }
    side.append(this.side.poses()); const held = this.side.hold(); if (held) side.append(held);
    const tr = this.trails, redraw = () => { m.pose(); m.view.draw(); }, rest = ids.filter((x) => x !== this.id);
    side.append(h('details.fold', { open: this.helpOpen, ontoggle: (e) => { this.helpOpen = e.target.open; } }, h('summary', {}, 'Ayudas visuales'), h('div.foldbody', {},
      h('label.field.inline', { title: 'Muestra a la vez los momentos anteriores (naranja) y siguientes (azul)' }, h('span', {}, 'Papel cebolla'), h('select', { onchange: (e) => { tr.count = e.target.selectedIndex; redraw(); } }, ['No', '1', '2', '3'].map((l, i) => h('option', { selected: i === tr.count }, l)))),
      h('label.field.inline', {}, h('span', {}, 'Separación (s)'), h('input', { type: 'number', min: 0.05, max: 5, step: 0.05, value: tr.gap, onchange: (e) => { tr.gap = Math.max(0.01, +e.target.value || 0.1); redraw(); } })),
      h('label.check', {}, h('input', { type: 'checkbox', checked: tr.path, onchange: (e) => { tr.path = e.target.checked; redraw(); } }), h('span', {}, 'Dibujar el recorrido del hueso')))));
    if (rest.length) side.append(h('details.fold', { open: this.layersOpen, ontoggle: (e) => { this.layersOpen = e.target.open; } }, h('summary', {}, 'Reproducir a la vez'), h('div.foldbody', {}, rest.map((x) => h('label.check', {}, h('input', { type: 'checkbox', checked: this.layers.has(x), onchange: (e) => { if (e.target.checked) this.layers.add(x); else this.layers.delete(x); this.compile(); redraw(); m.attach(); } }), h('span', {}, x))), h('p.hint', {}, 'Se suman a la animación que editas, como hace el juego, pero no se guardan en ella.'))));
    const used = simulated(JSON.stringify(this.def));
    if (used.length) side.append(h('details.fold', {}, h('summary', {}, 'Consultas y variables de prueba'), h('div.foldbody.queries', {}, used.map((k) => h('label', {}, h('span', {}, k.replace(/^property:/, '')), h('input', { type: 'number', step: 'any', value: this.vars[k] ?? 0, oninput: (e) => { this.vars[k] = +e.target.value || 0; m.pose(); m.view.draw(); } }))))));
    if (this.can) side.append(h('details.fold', {}, h('summary', {}, 'Sonidos, partículas y comandos'), h('div.foldbody', {}, h('div.row.wrap', {}, [['sound_effects', 'Sonido'], ['particle_effects', 'Partícula'], ['timeline', 'Comando']].map(([k, l]) => button(l, () => this.effect(k, this.snap(this.t)), { ic: 'plus', cls: 'small' }))), h('p.hint', {}, 'Se añaden en el momento actual. Los sonidos y partículas usan los nombres cortos que declara la entidad en sound_effects y particle_effects.'))));
  }
  async effect(key, t) {
    const kind = { sound_effects: 'sound', particle_effects: 'particle', timeline: 'command' }[key], cur = Object.entries(this.def[key] ?? {}).find(([k]) => Math.abs(parseFloat(k) - t) < 0.0005)?.[1]; let one = Array.isArray(cur) ? cur[0] : cur;
    let index = 0; const all = [].concat(cur ?? []);
    if (all.length > 1) { index = await dialog('Hay varios en este momento', (close) => h('div.list', {}, all.map((x, i) => button(typeof x === 'string' ? x : x?.effect ?? '', () => close(i))), button('Añadir otro', () => close(all.length), { ic: 'plus' }))); if (index === undefined || index === null) return; one = all[index]; }
    const v = await dialog(kind === 'command' ? 'Comando en la animación' : kind === 'sound' ? 'Sonido en la animación' : 'Partícula en la animación', (close) => {
      const val = h('input', { value: typeof one === 'string' ? one : one?.effect ?? '', spellcheck: false, autofocus: true, placeholder: kind === 'command' ? "/particle minecraft:heart_particle ~~1~ o v.golpe = 1;" : 'paso' }), loc = h('input', { value: one?.locator ?? '', spellcheck: false, list: 'locator-list' }), names = this.m.g.bones.flatMap((b) => Object.keys(b.locators ?? {}));
      return h('form', { onsubmit: (e) => { e.preventDefault(); if (val.value.trim()) close({ value: val.value.trim(), locator: loc.value.trim() }); } }, h('label.field', {}, `En ${G.round(t, 3)} s`, val), kind === 'particle' && h('label.field', {}, 'Localizador (opcional)', loc), h('datalist#locator-list', {}, names.map((n) => h('option', { value: n }))), h('footer', {}, one !== undefined && button('Eliminar', () => close({ value: null }), { cls: 'danger' }), one !== undefined && all.length === 1 && button('Añadir otro', () => { if (val.value.trim() && val.value.trim() !== (typeof one === 'string' ? one : one?.effect)) close({ value: val.value.trim(), locator: loc.value.trim(), add: true }); else { val.value = ''; val.focus(); } }, { title: 'Escribe otro nombre y pulsa para sumarlo al que ya hay' }), button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Aceptar')));
    });
    if (v) { this.fx.forget(); this.edit([{ op: 'effect', id: this.id, kind, time: t, ...(v.add ? {} : { index }), ...v }]); }
  }
  menu() {
    const own = this.can;
    return [own && { label: 'Movimiento preparado…', run: () => this.preset() }, own && this.clients().length > 0 && { label: 'Usar en el juego…', run: () => this.link().catch(fail) }, own && this.m.main && { label: 'Copiar al otro lado', run: () => { const a = this.m.main.bone, b = G.otherSide(a); if (a === b || !G.boneOf(this.m.g, b)) { toast('Este hueso no tiene pareja en el otro lado'); return; } this.edit([{ op: 'mirror', id: this.id, bone: this.name(a), to: this.name(b) }]); } }, own && this.m.main && { label: 'Copiar al otro lado con medio ciclo de diferencia', run: () => { const a = this.m.main.bone, b = G.otherSide(a); if (a === b || !G.boneOf(this.m.g, b)) { toast('Este hueso no tiene pareja en el otro lado'); return; } this.edit([{ op: 'mirror', id: this.id, bone: this.name(a), to: this.name(b), offset: 0.5 }]); } },
      own && { label: 'Cambiar la velocidad de todo…', run: async () => { const v = await prompt('Cambiar la velocidad', 'Factor de duración (2 = el doble de lenta)', '2', { check: (x) => (+x > 0.01 && +x < 100 ? null : 'Escribe un número mayor que 0') }); if (v) this.edit([{ op: 'retime', id: this.id, factor: +v }]); } }, own && '-',
      own && this.m.main && { label: 'Retrasar en cadena…', run: () => this.follow() }, own && { label: 'Traer de otro modelo…', run: () => this.side.bring().catch(fail) }, own && { label: 'Convertir las expresiones en claves', run: () => this.edit([{ op: 'bake', id: this.id, vars: this.vars }], []) }, own && { label: 'Quitar las claves que sobran', run: () => { const n = () => Object.values(this.def.bones ?? {}).reduce((a, b) => a + A.CHANNELS.reduce((s, c) => s + A.keysOf(b?.[c]).length, 0), 0), was = n(); if (this.edit([{ op: 'optimize', id: this.id }], [])) toast(`Claves quitadas: ${was - n()}. ${this.log?.at(-1)?.split('; ')[1] ?? ''}`); } }, this.clip && { label: 'Guardar como GIF…', run: () => this.gif() }, own && '-',
      own && { label: 'Cambiar nombre', run: async () => { const v = await prompt('Cambiar nombre', 'Identificador', this.id, { hint: 'Si una entidad usa esta animación, cambia también su nombre en ella.', check: (x) => (/^animation\.[\w.-]+$/.test(x) ? null : 'Debe empezar por animation.') }); if (v && v !== this.id) { const o = this.id; if (this.edit([{ op: 'rename', id: o, to: v }])) { this.id = v; this.compile(); this.m.panels(); } } } }, own && { label: 'Duplicar', run: () => { let n = this.id + '_2'; while (this.doc.json.animations[n]) n += '_2'; if (this.edit([{ op: 'duplicate', id: this.id, to: n }])) { this.id = n; this.compile(); this.m.panels(); } } }, own && { label: 'Eliminar', danger: true, run: () => { if (this.edit([{ op: 'remove', id: this.id }])) { this.read(); this.m.build(); this.m.panels(); } } }].filter(Boolean);
  }
  rig() { return this.m.g.bones.map((b) => ({ name: b.name, parent: b.parent, pivot: b.pivot, rotation: b.rotation })); }
  async pickMove(title, extra) {
    return dialog(title, (close) => {
      let cur = extra ? '' : 'idle';
      const cards = [...(extra ? [['', 'Vacía']] : []), ...Object.entries(MOVES)].map(([id, l]) => h('button.preset', { type: 'button', data: { id }, onclick: () => { cur = id; mark(); } }, h('strong', {}, l))), mark = () => cards.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.id === cur)));
      const k = h('input', { type: 'range', min: 0.3, max: 2, step: 0.1, value: 1 }), s = h('input', { type: 'range', min: 0.3, max: 3, step: 0.1, value: 1 }), id = extra && h('input', { value: extra, spellcheck: false }), err = h('p.error', { role: 'alert' });
      mark();
      return h('form', { onsubmit: (e) => { e.preventDefault(); const v = id?.value.trim(); if (id && !/^animation\.[\w.-]+$/.test(v)) { err.textContent = 'El identificador debe empezar por animation.'; return; } if (id && this.doc?.json?.animations?.[v]) { err.textContent = 'Ya existe una animación con ese nombre'; return; } close({ type: cur, intensity: +k.value, speed: +s.value, id: v }); } }, id && h('label.field', {}, 'Identificador', id), h('div.presets', {}, cards), h('div.row', {}, h('label.field', {}, 'Intensidad', k), h('label.field', {}, 'Velocidad', s)), h('p.hint', {}, 'Reconoce los huesos por su nombre: head, body, left_arm, right_leg, tail, wing, jaw… Después puedes cambiar cada clave.'), err, h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Aplicar')));
    }, { wide: true });
  }
  async preset() { const r = await this.pickMove('Movimiento preparado'); if (r) this.edit([{ op: 'preset', id: this.id, type: r.type, intensity: r.intensity, speed: r.speed, rig: this.rig() }], []); }
  async create() {
    const m = this.m, base = m.geoId.replace(/^geometry\./, '').replace(/[^\w.-]/g, '_'), r = await this.pickMove('Nueva animación', `animation.${base}.nueva`);
    if (!r || !await this.file()) return;
    if (this.edit([{ op: 'create', id: r.id }, ...(r.type ? [{ op: 'preset', id: r.id, type: r.type, intensity: r.intensity, speed: r.speed, rig: this.rig() }] : [])], [])) { this.pickAnim(r.id); if (this.clients().length) await this.link(); }
  }
  pickAnim(id) { this.id = id; this.doc.want = id; this.t = 0; this.loop = null; this.compile(); this.m.build(); this.m.panels(); }
  /** Asegura que hay un archivo de animaciones propio donde escribir. */
  async file() {
    const m = this.m, base = m.geoId.replace(/^geometry\./, '').replace(/[^\w.-]/g, '_');
    if (!this.doc || this.doc.tab.vanilla) {
      const rp = state.project.rp, has = new Set(state.files.get(rp.id)?.files.map((f) => f.toLowerCase())); let rel = `animations/${base.toLowerCase()}.animation.json`, i = 2;
      while (has.has(rel)) rel = `animations/${base.toLowerCase()}_${i++}.animation.json`;
      await api('write', rp.id, rel, new TextEncoder().encode(G.pretty(A.newAnimations())), null);
      await refresh(rp.id);
      const tab = await m.docs.open(rp.id, rel);
      m.anim = { tab }; this.read();
    }
    return true;
  }
  /** Entidades y objetos que usan este modelo. */
  clients() { return (this.m.users ?? []).filter((u) => u.kind !== 'block'); }
  /** Elige quién usa la animación y cuándo se reproduce. */
  async link() {
    const l = this.clients();
    if (!l.length) { toast('Ninguna entidad del addon usa este modelo todavía'); return; }
    const WHEN = [['', 'Siempre'], ['query.modified_move_speed > 0.05', 'Al moverse'], ['query.modified_move_speed <= 0.05', 'Al estar quieta'], ['variable.attack_time > 0.0', 'Al atacar'], ['query.is_in_water', 'En el agua'], ['!query.is_on_ground', 'En el aire'], ['query.is_sitting', 'Al sentarse'], ['*', 'Otra condición…']];
    const r = await dialog('Usar en el juego', (close) => {
      const who = h('select', {}, l.map((u, i) => h('option', { value: i }, u.id))), own = h('input', { spellcheck: false, placeholder: 'query.is_on_fire' }), box = h('label.field', { hidden: true }, 'Condición Molang', own), when = h('select', { onchange: () => { box.hidden = when.value !== '*'; } }, WHEN.map(([v, t]) => h('option', { value: v }, t)));
      return h('form', { onsubmit: (e) => { e.preventDefault(); close({ u: l[who.value], when: when.value === '*' ? own.value.trim() : when.value }); } }, h('label.field', {}, 'Quién la usa', who), h('label.field', {}, 'Cuándo se reproduce', when), box, h('p.hint', {}, 'Se añade a su archivo de cliente. Si la entidad ya usa controladores de animación, quizá prefieras añadirla a uno de ellos.'), h('footer', {}, button('Ahora no', () => close()), h('button.btn.primary', { type: 'submit' }, 'Añadir')));
    });
    if (!r) return;
    const { linkToEntity } = await import('./newfile.js');
    await linkToEntity(r.u.file, this.id, r.when);
    toast(`Añadida a ${r.u.id}. Guarda también la animación.`);
  }
  dispose() { this.trails.clear(); this.fx.dispose(); this.dead = true; this.playing = false; this.ro.disconnect(); cancelAnimationFrame(this.raf); }
}
