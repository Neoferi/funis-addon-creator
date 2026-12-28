/** Taller 3D: línea de tiempo, fotogramas clave, curvas y movimientos preparados. */
import { h, api, button, state, fillWith, prompt, dialog, menu, toast, fail } from './core.js';
import { Clip } from './model.js';
import { refresh } from './explorer.js';
import { MolangContext } from '../shared/molang.js';
import { tryJsonc } from '../shared/jsonc.js';
import * as G from '../shared/geo.js';
import * as A from '../shared/anim.js';
import { solveIk, tipOf } from '../shared/ik.js';
import { putNode, unitOf, eulerFile, download } from './modeler.js';
import { Trails, pickCurve, gifOptions } from './animtools.js';
import { section } from './studio.js';

const CH = { rotation: 'Rotación', position: 'Posición', scale: 'Escala' }, COL = { rotation: '#ffb648', position: '#6db3ff', scale: '#8fe3a0' }, AXIS = ['#ff5470', '#4fd18b', '#5b9bff'];
const EASE = { linear: 'Lineal', smooth: 'Suave', step: 'Salto' };
export const MOVES = { idle: 'Reposo', walk: 'Caminar', run: 'Correr', attack: 'Atacar', hurt: 'Recibir daño', death: 'Morir', fly: 'Volar', swim: 'Nadar', sit: 'Sentarse', jump: 'Saltar', roar: 'Rugir', spin: 'Girar', float: 'Flotar' };
const LEFT = 150, ROW = 22, HEAD = 22;

export class Timeline {
  constructor(m) {
    this.m = m; this.t = 0; this.speed = 1; this.keys = []; this.zoom = 160; this.scroll = 0; this.graph = false; this.channel = 'rotation'; this.vars = {}; this.layers = new Set(); this.under = new Map(); this.trails = new Trails(this);
    this.canvas = h('canvas', { tabindex: 0, 'aria-label': 'Línea de tiempo' });
    this.head = h('div.timehead'); this.body = h('div.timebody', {}, this.canvas);
    m.bottom.append(this.head, this.body);
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this.down(e));
    c.addEventListener('pointermove', (e) => this.move(e));
    c.addEventListener('pointerup', () => this.up());
    c.addEventListener('pointercancel', () => this.up());
    c.addEventListener('dblclick', (e) => { const r = this.at(e); if (r.row?.channel && this.can) this.addKey(r.row.bone, r.row.channel, this.snap(r.t)); });
    c.addEventListener('contextmenu', (e) => { e.preventDefault(); const r = this.at(e); if (this.can) menu(e.clientX, e.clientY, [r.row?.channel && { label: 'Añadir clave aquí', run: () => this.addKey(r.row.bone, r.row.channel, this.snap(r.t)) }, this.keys.length > 0 && { label: 'Copiar', key: 'Ctrl+C', run: () => this.copy() }, state.clipKeys && { label: 'Pegar', key: 'Ctrl+V', run: () => this.paste() }, this.keys.length > 0 && '-', this.keys.length > 0 && { label: 'Eliminar', danger: true, run: () => this.remove() }]); });
    this.body.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.shiftKey) return; e.preventDefault(); const x = e.offsetX - LEFT; if (e.ctrlKey) { const t = this.scroll + x / this.zoom; this.zoom = Math.max(20, Math.min(2000, this.zoom * (e.deltaY < 0 ? 1.2 : 0.83))); this.scroll = Math.max(0, t - x / this.zoom); } else this.scroll = Math.max(0, this.scroll + e.deltaY / this.zoom); this.draw(); }, { passive: false });
    this.ro = new ResizeObserver(() => this.draw());
    this.ro.observe(this.body);
  }
  get doc() { return this.m.anim; }
  get def() { return this.doc?.json?.animations?.[this.id] ?? null; }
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
    const ctx = new MolangContext({ life_time: t, anim_time: t, delta_time: 0.016, modified_move_speed: 1, modified_distance_moved: t * 4, is_on_ground: 1, is_alive: 1, health: 20, max_health: 20, target_x_rotation: 0, target_y_rotation: 0, ...this.vars });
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
    try { A.animOps(a.json, ops); } catch (e) { fail(new Error(e.message.replace(/^Operación \d+ \([^)]*\): /, ''))); return false; }
    const eol = a.tab.model.getEOL(), old = a.tab.model.getValue();
    a.text = tryJsonc(old)?.animations ? putNode(old, ['animations'], a.json.animations, unitOf(a.tab), eol) : G.pretty(a.json, unitOf(a.tab)).replace(/\n/g, eol);
    if (a.text !== old) { this.m.docs.apply(a.tab, a.text); this.m.step([a.tab]); }
    if (keep) this.keys = keep;
    this.compile(); this.m.pose(); this.m.attach(); this.m.panels(true); this.m.view.draw();
    return true;
  }
  seek(t) { this.t = Math.max(0, Math.min(t, this.length)); this.m.pose(); if (!this.playing) this.m.attach(); this.clock.textContent = this.t.toFixed(2) + ' s'; this.draw(); this.m.view.draw(); this.fields?.(); }
  snap(t) { return Math.max(0, Math.round(t * 20) / 20); } // 20 pasos por segundo, como el juego
  toggle() {
    if (!this.clip) return;
    this.playing = !this.playing;
    if (this.playing) { if (this.t >= this.length) this.t = 0; this.m.attach(); this.m.view.play((dt) => { let t = this.t + dt * this.speed; if (t > this.length) { if (this.clip.loop === true || this.loopView) t %= this.length; else { this.seek(this.length); this.toggle(); return; } } this.seek(t); }); } else { this.m.view.frame = null; this.m.attach(); }
    this.header();
  }

  // ---------- Manipulador ----------
  rest() { return G.vec(this.m.mainBone?.rotation); }
  dragStart() {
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
    if (this.m.tool === 'ik') {
      this.m.delta();
      this.ik.out = solveIk(this.m.g, { bone: this.m.main.bone, chain: this.m.chain, target: [-p.position.x, p.position.y, p.position.z] }, this.ik.at);
      for (const r of this.ik.out) { const rest = G.vec(G.boneOf(this.m.g, r.bone).rotation), D = Math.PI / 180, v = r.rotation.map((x, i) => (x + rest[i]) * D); this.m.nodeOf(r.bone).rotation.set(-v[0], -v[1], v[2]); }
      this.m.root.updateMatrixWorld(true);
      return;
    }
    if (this.m.tool === 'move') { this.m.delta(); node.position.copy(p.position); } else if (this.m.tool === 'rotate') node.quaternion.copy(p.quaternion); else node.scale.set(...this.at0.s.map((x, i) => x * p.scale.getComponent(i)));
    this.m.root.updateMatrixWorld(true);
  }
  dragEnd() {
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

  // ---------- Claves ----------
  addKey(bone, channel, t = this.snap(this.t)) { const l = A.keysOf(this.track(bone)?.[channel]), v = l.length ? A.sample(l, t) : channel === 'scale' ? [1, 1, 1] : [0, 0, 0]; this.edit([{ op: 'keys', id: this.id, bone, channel, keys: [[t, v, 'smooth']] }], [{ bone, channel, t }]); }
  remove() { if (this.keys.length) this.edit(this.keys.map((k) => ({ op: 'remove_key', id: this.id, bone: k.bone, channel: k.channel, time: k.t })), []); }
  full(k) { return A.keysOf(this.track(k.bone)?.[k.channel]).find((x) => Math.abs(x.t - k.t) < 0.0005); }
  copy() { if (!this.keys.length) return; const t = Math.min(...this.keys.map((k) => k.t)); state.clipKeys = this.keys.map((k) => { const f = this.full(k), prev = A.keysOf(this.track(k.bone)?.[k.channel]).findLast((x) => x.t < f.t); return { bone: k.bone, channel: k.channel, dt: k.t - t, value: f.post, ease: f.ease, ...(prev?.ease !== 'step' && JSON.stringify(f.pre) !== JSON.stringify(f.post) ? { pre: f.pre } : {}) }; }); }
  paste() {
    if (!state.clipKeys || !this.can) return;
    const one = new Set(state.clipKeys.map((k) => k.bone)).size === 1, to = this.m.main?.bone, l = state.clipKeys.map((k) => ({ ...k, bone: one && to ? to : k.bone, t: G.round(this.snap(this.t) + k.dt) })).filter((k) => G.boneOf(this.m.g, k.bone));
    if (l.length) this.edit(l.map((k) => ({ op: 'keys', id: this.id, bone: k.bone, channel: k.channel, keys: [[k.t, k.value, k.ease, k.pre]] })), l.map(({ bone, channel, t }) => ({ bone, channel, t })));
  }
  jump(d) { const l = [...new Set(this.rows().filter((r) => r.channel).flatMap((r) => r.keys.map((k) => k.t)))].sort((a, b) => a - b), t = d > 0 ? l.find((x) => x > this.t + 0.001) : l.findLast((x) => x < this.t - 0.001); if (t !== undefined) this.seek(t); }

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
      for (const c of A.CHANNELS) { const keys = A.keysOf(t[c]); if (on || keys.length) out.push({ bone, channel: c, on, keys }); }
    }
    for (const [k, label] of [['sound_effects', 'Sonidos'], ['particle_effects', 'Partículas'], ['timeline', 'Comandos']]) if (a[k]) out.push({ effect: k, label, keys: Object.keys(a[k]).map((t) => ({ t: +t })) });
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
      if (this.graph) this.drawGraph(g, w, hh); else rows.forEach((r, i) => {
        const y = HEAD + i * ROW;
        if (!r.channel) { g.fillStyle = '#ffffff0a'; g.fillRect(0, y, w, ROW); }
        if (r.on) { g.fillStyle = '#22355f77'; g.fillRect(0, y, w, ROW); }
        if (r.channel) { g.fillStyle = COL[r.channel]; g.fillRect(12, y + 5, 3, ROW - 10); }
        g.fillStyle = r.channel ? '#b4bccb' : r.effect ? '#c9a2ff' : '#e6e9ef';
        g.save(); g.beginPath(); g.rect(0, y, LEFT - 6, ROW); g.clip(); g.fillText(r.channel ? this.word(CH[r.channel]) : r.label ? this.word(r.label) : r.bone, r.channel ? 24 : 10, y + ROW / 2); g.restore();
        g.save(); g.beginPath(); g.rect(LEFT - 6, y, w, ROW); g.clip();
        for (const k of r.keys) { const x = this.x(k.t), on = r.channel && this.keys.some((s) => s.bone === r.bone && s.channel === r.channel && Math.abs(s.t - k.t) < 0.0005), q = r.channel ? 5.5 : 3.5; g.fillStyle = on ? '#ffd400' : r.channel ? COL[r.channel] : '#5f6a7c'; g.beginPath(); if (k.ease === 'smooth') g.arc(x, y + ROW / 2, q - 0.5, 0, 7); else if (k.ease === 'step') g.rect(x - q + 1, y + ROW / 2 - q + 1, q * 2 - 2, q * 2 - 2); else { g.moveTo(x, y + ROW / 2 - q); g.lineTo(x + q, y + ROW / 2); g.lineTo(x, y + ROW / 2 + q); g.lineTo(x - q, y + ROW / 2); } g.fill(); }
        g.restore();
      });
      g.strokeStyle = '#2d3440'; g.beginPath(); g.moveTo(LEFT - 6.5, 0); g.lineTo(LEFT - 6.5, hh); g.moveTo(0, HEAD + 0.5); g.lineTo(w, HEAD + 0.5); g.stroke();
      const x = this.x(this.t);
      if (x >= LEFT - 1) { g.strokeStyle = g.fillStyle = '#ffd400'; g.beginPath(); g.moveTo(x, 6); g.lineTo(x, hh); g.stroke(); g.beginPath(); g.moveTo(x - 6, 2); g.lineTo(x + 6, 2); g.lineTo(x, 12); g.fill(); }
      if (this.box) { g.strokeStyle = '#ffd400'; g.fillStyle = '#ffd40022'; const [a, b, p, q] = this.box; g.fillRect(a, b, p - a, q - b); g.strokeRect(a, b, p - a, q - b); }
    });
  }
  word(s) { return this.m.word?.(s) ?? s; }
  /** Curvas de los tres ejes del canal elegido. */
  drawGraph(g, w, hh) {
    const bone = this.m.main?.bone, keys = A.keysOf(this.track(bone)?.[this.channel]);
    this.points = [];
    if (!keys.length) { g.fillStyle = '#98a2b3'; g.fillText(this.word(bone ? 'Este hueso no tiene claves en ese canal.' : 'Elige un hueso para ver sus curvas.'), LEFT + 12, HEAD + 24); return; }
    const vals = keys.flatMap((k) => [...k.pre, ...k.post]).filter((v) => typeof v === 'number');
    let lo = Math.min(...vals, this.channel === 'scale' ? 1 : 0), hi = Math.max(...vals, this.channel === 'scale' ? 1 : 0);
    if (hi - lo < 0.5) { lo -= 0.5; hi += 0.5; }
    if (this.hold) [lo, hi] = this.hold;
    this.range = [lo, hi];
    const y = (v) => HEAD + 14 + ((hi - v) / (hi - lo)) * (hh - HEAD - 28);
    g.strokeStyle = '#333b48'; g.fillStyle = '#98a2b3';
    for (const v of [lo, (lo + hi) / 2, hi]) { g.beginPath(); g.moveTo(LEFT, y(v)); g.lineTo(w, y(v)); g.stroke(); g.fillText(String(G.round(v, 2)), 84, y(v)); }
    const one = new Clip({ animation_length: this.length, loop: 'hold_on_last_frame', bones: { a: { rotation: A.fromKeys(keys) } } }), ctx = new MolangContext({ ...this.vars }), node = { rotation: { x: 0, y: 0, z: 0 } };
    g.save(); g.beginPath(); g.rect(LEFT, HEAD, w, hh); g.clip();
    const line = [[], [], []];
    for (let px = Math.max(LEFT, this.x(0)); px <= Math.min(w, this.x(this.length)); px += 2) { node.rotation.x = node.rotation.y = node.rotation.z = 0; one.time = this.scroll + (px - LEFT) / this.zoom; ctx.queries.life_time = one.time; one.apply({ bones: new Map([['a', { node }]]) }, ctx, 1); const D = 180 / Math.PI; [-node.rotation.x * D, -node.rotation.y * D, node.rotation.z * D].forEach((v, i) => line[i].push([px, y(v)])); }
    line.forEach((l, i) => { g.strokeStyle = AXIS[i]; g.lineWidth = 1.6; g.beginPath(); l.forEach(([a, b], k) => (k ? g.lineTo(a, b) : g.moveTo(a, b))); g.stroke(); });
    g.lineWidth = 1;
    for (const k of keys) k.post.forEach((v, i) => { if (typeof v !== 'number') return; const p = [this.x(k.t), y(v)]; this.points.push({ p, t: k.t, axis: i }); g.fillStyle = AXIS[i]; g.beginPath(); g.arc(...p, 4.5, 0, 7); g.fill(); if (this.keys.some((s) => s.bone === bone && s.channel === this.channel && Math.abs(s.t - k.t) < 0.0005)) { g.strokeStyle = '#ffd400'; g.stroke(); } });
    g.restore();
  }

  // ---------- Ratón ----------
  at(e) { const r = this.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return { x, y, t: this.scroll + (x - LEFT) / this.zoom, row: this.graph ? null : (this.list ?? [])[Math.floor((y - HEAD) / ROW)] }; }
  down(e) {
    if (e.button !== 0 || !this.def) return;
    this.canvas.focus(); this.canvas.setPointerCapture(e.pointerId);
    const { x, y, t, row } = this.at(e);
    if (y < HEAD && x > LEFT - 6) { this.drag = { kind: 'head' }; this.seek(this.snap(t)); return; }
    if (this.graph) { const q = this.points?.findLast((k) => Math.hypot(k.p[0] - x, k.p[1] - y) < 8); if (q && this.can) { const s = { bone: this.m.main.bone, channel: this.channel, t: q.t }, f = this.full(s); this.keys = [{ ...s, bone: this.name(s.bone) }]; this.hold = this.range; this.drag = { kind: 'point', q, y, key: f, start: f.post[q.axis] }; this.m.panels(true); } return; }
    if (x < LEFT - 6) { if (row?.bone) { if (row.channel) this.channel = row.channel; this.m.select({ bone: G.boneOf(this.m.g, row.bone)?.name ?? row.bone, index: null }); } return; }
    const k = row?.channel && row.keys.findLast((q) => Math.abs(this.x(q.t) - x) < 7), add = e.ctrlKey || e.metaKey || e.shiftKey;
    if (k) {
      const s = { bone: row.bone, channel: row.channel, t: k.t }, i = this.keys.findIndex((q) => q.bone === s.bone && q.channel === s.channel && Math.abs(q.t - s.t) < 0.0005);
      if (add) { if (i >= 0) this.keys.splice(i, 1); else this.keys.push(s); } else if (i < 0) this.keys = [s];
      this.channel = row.channel;
      const b = G.boneOf(this.m.g, row.bone);
      if (b && this.m.main?.bone !== b.name) this.m.sel = [{ bone: b.name, index: null }];
      if (!add && this.can) this.drag = { kind: 'keys', from: t, by: 0 };
      this.seek(k.t); this.m.overlay(); this.m.panels(true);
    } else if (row?.effect) { const q = row.keys.findLast((z) => Math.abs(this.x(z.t) - x) < 7); if (q) this.effect(row.effect, q.t); } else { if (!add) this.keys = []; this.drag = { kind: 'box', x, y }; this.m.panels(true); }
    this.draw();
  }
  name(bone) { return Object.keys(this.def?.bones ?? {}).find((k) => k.toLowerCase() === bone.toLowerCase()) ?? bone; }
  move(e) {
    const d = this.drag;
    if (!d) return;
    const { x, y, t } = this.at(e);
    if (d.kind === 'head') this.seek(this.snap(t));
    else if (d.kind === 'box') { this.box = [Math.min(d.x, x), Math.min(d.y, y), Math.max(d.x, x), Math.max(d.y, y)]; this.draw(); } else if (d.kind === 'keys') {
      const by = this.snap(Math.max(0, this.keys[0].t + t - d.from)) - this.keys[0].t, low = Math.min(...this.keys.map((k) => k.t));
      d.by = Math.max(-low, by); this.canvas.style.cursor = 'ew-resize';
      this.seek(this.keys[0].t + d.by);
    } else if (d.kind === 'point') { const [lo, hi] = this.range, v = d.start - ((y - d.y) / (this.canvas.clientHeight - HEAD - 28)) * (hi - lo); d.value = G.round(v, this.channel === 'rotation' ? 1 : 2); this.info(`${'XYZ'[d.q.axis]} ${d.value}`); }
  }
  info(s) { this.clock.textContent = s; }
  up() {
    const d = this.drag;
    this.drag = null; this.canvas.style.cursor = ''; this.hold = null;
    if (!d) return;
    if (d.kind === 'box') { const b = this.box; this.box = null; if (b) { (this.list ?? []).forEach((r, i) => { const y = HEAD + i * ROW + ROW / 2; if (!r.channel || y < b[1] || y > b[3]) return; for (const k of r.keys) if (this.x(k.t) >= b[0] && this.x(k.t) <= b[2] && !this.keys.some((s) => s.bone === r.bone && s.channel === r.channel && Math.abs(s.t - k.t) < 0.0005)) this.keys.push({ bone: r.bone, channel: r.channel, t: k.t }); }); this.m.panels(true); } this.draw(); } else if (d.kind === 'keys' && Math.abs(d.by) > 0.0005) {
      const full = [...this.keys];
      this.edit([{ op: 'move_keys', id: this.id, by: d.by, keys: full.map((k) => ({ bone: k.bone, channel: k.channel, time: k.t })) }], full.map((k) => ({ bone: k.bone, channel: k.channel, t: G.round(k.t + d.by) })));
    } else if (d.kind === 'point' && d.value !== undefined) { const v = [...d.key.post]; v[d.q.axis] = d.value; this.edit([{ op: 'keys', keep: true, id: this.id, bone: this.keys[0].bone, channel: this.channel, keys: [[d.q.t, v, d.key.ease]] }], this.keys); }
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
    ].filter(Boolean));
  }
  panel(side) {
    this.header(); this.draw();
    const m = this.m, a = this.doc, ids = Object.keys(a?.json?.animations ?? {}), own = !!state.project?.rp && !m.readOnly;
    side.append(section('anim', 'Animación', [h('div.row', {}, h('select.grow', { 'aria-label': 'Animación', disabled: !ids.length, onchange: (e) => { this.id = ids[e.target.selectedIndex]; if (a) a.want = this.id; this.keys = []; this.t = 0; this.compile(); m.build(); m.panels(); } }, ids.length ? ids.map((x) => h('option', { selected: x === this.id }, x)) : h('option', {}, 'Sin animaciones')), (own || a) && button('', (e) => { const r = e.currentTarget.getBoundingClientRect(); menu(r.left - 120, r.bottom + 4, this.menu()); }, { ic: 'gear', title: 'Opciones de animación' })),
      own && button('Nueva animación', () => this.create(), { ic: 'plus', cls: ids.length ? 'small' : 'primary' }), a && h('p.hint', {}, a.tab.rel)].filter(Boolean)));
    if (!this.def) return;
    const b = m.main?.bone;
    if (!b) { side.append(h('p.hint', {}, 'Elige un hueso en la lista o en el modelo y muévelo o gíralo: se crea una clave en el momento actual.')); } else {
      const box = h('div.pp', {}), fill = () => {
        const here = { bone: this.name(b), channel: this.channel, t: G.round(this.t, 4) }, sel = this.keys.length ? this.keys : this.full(here) ? [here] : null, k = sel?.at(-1), f = k && this.full(k), ch = k?.channel ?? this.channel, v = f?.post ?? this.now(ch), bone = k?.bone ?? this.name(b), off = !this.can;
        const set = (val, ease) => this.edit((sel ?? [{ bone, channel: ch, t: this.snap(this.t) }]).filter((x) => x === k || ease || !sel).map((x) => ({ op: 'keys', keep: true, id: this.id, bone: x.bone, channel: x.channel, keys: [[x.t, x === k || !sel ? val : this.full(x).post, ease ?? this.full(x)?.ease ?? 'smooth']] })), sel ?? [{ bone, channel: ch, t: this.snap(this.t) }]);
        const l = [0, 1, 2].map((i) => h('input.mol', { value: v[i], disabled: off, spellcheck: false, 'aria-label': 'XYZ'[i], title: 'Admite Molang, por ejemplo math.sin(q.anim_time * 180) * 10', onchange: () => set(l.map((x) => (Number.isFinite(+x.value) && x.value.trim() ? +x.value : x.value.trim() || 0))) }));
        fillWith(box, h('strong', {}, bone), h('div.seg', {}, A.CHANNELS.map((c) => h('button.tool', { 'aria-pressed': String(c === ch), onclick: () => { this.channel = c; this.keys = []; fill(); this.draw(); } }, CH[c]))),
          h('div.hint', {}, f ? `Clave en ${G.round(k.t, 3)} s${sel.length > 1 ? ` (+${sel.length - 1})` : ''}` : 'Sin clave aquí: al escribir un valor se crea una.'), h('div.vec', {}, l),
          f && h('label.field.inline', {}, h('span', {}, 'Transición'), h('select', { disabled: off, onchange: (e) => set(v, A.EASES[e.target.selectedIndex]) }, A.EASES.map((x) => h('option', { selected: x === f.ease }, EASE[x])))),
          h('div.row.wrap', {}, f && !off && !f.fixed && button('Curva…', () => { this.keys = sel; return this.curve(); }, { cls: 'small', title: 'Elegir cómo acelera o frena hasta la clave siguiente' }), f && !off && button('Eliminar clave', () => { this.keys = sel; this.remove(); }, { ic: 'trash', cls: 'small' })));
      };
      fill();
      this.fields = () => { if (!box.contains(document.activeElement) && !this.playing) fill(); };
      side.append(section('key', 'Fotograma clave', box));
    }
    const tr = this.trails, redraw = () => { m.pose(); m.view.draw(); }, rest = ids.filter((x) => x !== this.id);
    side.append(h('details.fold', { open: this.helpOpen, ontoggle: (e) => { this.helpOpen = e.target.open; } }, h('summary', {}, 'Ayudas visuales'), h('div.foldbody', {},
      h('label.field.inline', { title: 'Muestra a la vez los momentos anteriores (naranja) y siguientes (azul)' }, h('span', {}, 'Papel cebolla'), h('select', { onchange: (e) => { tr.count = e.target.selectedIndex; redraw(); } }, ['No', '1', '2', '3'].map((l, i) => h('option', { selected: i === tr.count }, l)))),
      h('label.field.inline', {}, h('span', {}, 'Separación (s)'), h('input', { type: 'number', min: 0.05, max: 5, step: 0.05, value: tr.gap, onchange: (e) => { tr.gap = Math.max(0.01, +e.target.value || 0.1); redraw(); } })),
      h('label.check', {}, h('input', { type: 'checkbox', checked: tr.path, onchange: (e) => { tr.path = e.target.checked; redraw(); } }), h('span', {}, 'Dibujar el recorrido del hueso')))));
    if (rest.length) side.append(h('details.fold', { open: this.layersOpen, ontoggle: (e) => { this.layersOpen = e.target.open; } }, h('summary', {}, 'Reproducir a la vez'), h('div.foldbody', {}, rest.map((x) => h('label.check', {}, h('input', { type: 'checkbox', checked: this.layers.has(x), onchange: (e) => { if (e.target.checked) this.layers.add(x); else this.layers.delete(x); this.compile(); redraw(); m.attach(); } }), h('span', {}, x))), h('p.hint', {}, 'Se suman a la animación que editas, como hace el juego, pero no se guardan en ella.'))));
    const src = JSON.stringify(this.def), used = [...new Set([...src.matchAll(/\b(?:query|q)\.([a-z_]+)\b(?!\s*\()/gi)].map((x) => x[1].toLowerCase()))].filter((x) => !['anim_time', 'life_time', 'delta_time'].includes(x));
    if (used.length) side.append(h('details.fold', {}, h('summary', {}, 'Consultas simuladas'), h('div.foldbody.queries', {}, used.map((k) => h('label', {}, h('span', {}, k), h('input', { type: 'number', step: 'any', value: this.vars[k] ?? 0, oninput: (e) => { this.vars[k] = +e.target.value || 0; m.pose(); m.view.draw(); } }))))));
    if (this.can) side.append(h('details.fold', {}, h('summary', {}, 'Sonidos, partículas y comandos'), h('div.foldbody', {}, h('div.row.wrap', {}, [['sound_effects', 'Sonido'], ['particle_effects', 'Partícula'], ['timeline', 'Comando']].map(([k, l]) => button(l, () => this.effect(k, this.snap(this.t)), { ic: 'plus', cls: 'small' }))), h('p.hint', {}, 'Se añaden en el momento actual. Los sonidos y partículas usan los nombres cortos que declara la entidad en sound_effects y particle_effects.'))));
  }
  async effect(key, t) {
    const kind = { sound_effects: 'sound', particle_effects: 'particle', timeline: 'command' }[key], cur = this.def[key]?.[A.timeKey(t)], one = Array.isArray(cur) ? cur[0] : cur;
    const v = await dialog(kind === 'command' ? 'Comando en la animación' : kind === 'sound' ? 'Sonido en la animación' : 'Partícula en la animación', (close) => {
      const val = h('input', { value: typeof one === 'string' ? one : one?.effect ?? '', spellcheck: false, autofocus: true, placeholder: kind === 'command' ? "/particle minecraft:heart_particle ~~1~ o v.golpe = 1;" : 'paso' }), loc = h('input', { value: one?.locator ?? '', spellcheck: false, list: 'locator-list' }), names = this.m.g.bones.flatMap((b) => Object.keys(b.locators ?? {}));
      return h('form', { onsubmit: (e) => { e.preventDefault(); if (val.value.trim()) close({ value: val.value.trim(), locator: loc.value.trim() }); } }, h('label.field', {}, `En ${G.round(t, 3)} s`, val), kind === 'particle' && h('label.field', {}, 'Localizador (opcional)', loc), h('datalist#locator-list', {}, names.map((n) => h('option', { value: n }))), h('footer', {}, cur && button('Eliminar', () => close({ value: null }), { cls: 'danger' }), button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Aceptar')));
    });
    if (v) this.edit([{ op: 'effect', id: this.id, kind, time: t, ...v }]);
  }
  menu() {
    const own = this.can;
    return [own && { label: 'Movimiento preparado…', run: () => this.preset() }, own && this.clients().length > 0 && { label: 'Usar en el juego…', run: () => this.link().catch(fail) }, own && this.m.main && { label: 'Copiar al otro lado', run: () => { const a = this.m.main.bone, b = G.otherSide(a); if (a === b || !G.boneOf(this.m.g, b)) { toast('Este hueso no tiene pareja en el otro lado'); return; } this.edit([{ op: 'mirror', id: this.id, bone: this.name(a), to: this.name(b) }]); } }, own && this.m.main && { label: 'Copiar al otro lado con medio ciclo de diferencia', run: () => { const a = this.m.main.bone, b = G.otherSide(a); if (a === b || !G.boneOf(this.m.g, b)) { toast('Este hueso no tiene pareja en el otro lado'); return; } this.edit([{ op: 'mirror', id: this.id, bone: this.name(a), to: this.name(b), offset: 0.5 }]); } },
      own && { label: 'Cambiar la velocidad de todo…', run: async () => { const v = await prompt('Cambiar la velocidad', 'Factor de duración (2 = el doble de lenta)', '2', { check: (x) => (+x > 0.01 && +x < 100 ? null : 'Escribe un número mayor que 0') }); if (v) this.edit([{ op: 'retime', id: this.id, factor: +v }]); } }, own && '-',
      own && this.m.main && { label: 'Retrasar en cadena…', run: () => this.follow() }, own && { label: 'Convertir las expresiones en claves', run: () => this.edit([{ op: 'bake', id: this.id, vars: this.vars }], []) }, own && { label: 'Quitar las claves que sobran', run: () => { const n = () => Object.values(this.def.bones ?? {}).reduce((a, b) => a + A.CHANNELS.reduce((s, c) => s + A.keysOf(b?.[c]).length, 0), 0), was = n(); if (this.edit([{ op: 'simplify', id: this.id }], [])) toast(`Claves quitadas: ${was - n()}`); } }, this.clip && { label: 'Guardar como GIF…', run: () => this.gif() }, own && '-',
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
    if (!r) return;
    if (!this.doc || this.doc.tab.vanilla) {
      const rp = state.project.rp, has = new Set(state.files.get(rp.id)?.files.map((f) => f.toLowerCase())); let rel = `animations/${base.toLowerCase()}.animation.json`, i = 2;
      while (has.has(rel)) rel = `animations/${base.toLowerCase()}_${i++}.animation.json`;
      await api('write', rp.id, rel, new TextEncoder().encode(G.pretty(A.newAnimations())), null);
      await refresh(rp.id);
      const tab = await m.docs.open(rp.id, rel);
      m.anim = { tab }; this.read();
    }
    if (this.edit([{ op: 'create', id: r.id }, ...(r.type ? [{ op: 'preset', id: r.id, type: r.type, intensity: r.intensity, speed: r.speed, rig: this.rig() }] : [])], [])) { this.id = r.id; this.doc.want = r.id; this.t = 0; this.compile(); m.build(); m.panels(); if (this.clients().length) await this.link(); }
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
  dispose() { this.trails.clear(); this.dead = true; this.playing = false; this.ro.disconnect(); cancelAnimationFrame(this.raf); }
}
