/** Vista en vivo de partículas: reproduce el efecto y aloja el panel de edición. */
import { h, button, icon, state } from './core.js';
import { Scene3D, THREE, makeTexture, missingTexture } from './scene.js';
import { jsonOf, texture } from './assets.js';
import { tryJsonc } from '../shared/jsonc.js';
import { ParticleSystem, compileEffect, childEffects, billboardAxes, MAX_PER_EMITTER } from '../shared/particles.js';
import { ParticlePanel } from './particlepanel.js';

const BACK = { oscuro: 0x101318, cielo: 0x78a7ff, claro: 0xe8ebf0 };
/** Tipo de mezcla según el material. */
export const blendOf = (m) => (m === 'particles_alpha' ? 'alpha' : m === 'particles_opaque' ? 'opaque' : /add/.test(m) ? 'add' : 'blend');

/** Todas las partículas de un mismo efecto, dibujadas de una vez. */
export class Batch {
  constructor(fx) { this.fx = fx; this.size = 0; this.key = fx.material + '|' + fx.texture; this.make(256); }
  make(n) {
    this.cap = n;
    const g = new THREE.BufferGeometry(), index = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) index.set([0, 1, 2, 2, 1, 3].map((k) => i * 4 + k), i * 6);
    for (const [k, s] of [['position', 3], ['uv', 2], ['color', 4]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 4 * s), s).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    if (this.mesh) { this.mesh.geometry.dispose(); this.mesh.geometry = g; return; }
    const kind = blendOf(this.fx.material);
    this.kind = kind;
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, alphaTest: kind === 'alpha' ? 0.5 : 0, transparent: kind === 'blend' || kind === 'add', depthWrite: kind === 'alpha' || kind === 'opaque', blending: kind === 'add' ? THREE.AdditiveBlending : THREE.NormalBlending }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = kind === 'add' ? 2 : kind === 'blend' ? 1 : 0;
  }
  update(list, cam) {
    if (list.length > this.cap) this.make(Math.ceil(list.length / 256) * 256);
    const g = this.mesh.geometry, P = g.attributes.position.array, U = g.attributes.uv.array, C = g.attributes.color.array, mode = this.fx.billboard?.facing;
    if (this.kind === 'blend') { for (const q of list) q.d = (q.pos[0] - cam.pos[0]) ** 2 + (q.pos[1] - cam.pos[1]) ** 2 + (q.pos[2] - cam.pos[2]) ** 2; list.sort((a, b) => b.d - a.d); }
    const solid = this.kind === 'alpha' || this.kind === 'opaque';
    list.forEach(({ pos, p }, i) => {
      const [x, y] = billboardAxes(mode, pos, p.dir, p.rot, cam), [w, hh] = p.size, [u0, v0, u1, v1] = p.uv;
      for (let k = 0; k < 4; k++) {
        const sx = k & 1 ? w : -w, sy = k & 2 ? -hh : hh, o = i * 4 + k;
        for (let a = 0; a < 3; a++) P[o * 3 + a] = pos[a] + x[a] * sx + y[a] * sy;
        U[o * 2] = k & 1 ? u1 : u0; U[o * 2 + 1] = k & 2 ? v1 : v0;
        C[o * 4] = p.color[0]; C[o * 4 + 1] = p.color[1]; C[o * 4 + 2] = p.color[2]; C[o * 4 + 3] = solid ? 1 : p.color[3];
      }
    });
    for (const a of Object.values(g.attributes)) a.needsUpdate = true;
    g.setDrawRange(0, list.length * 6);
    this.mesh.visible = list.length > 0;
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.map?.dispose(); this.mesh.material.dispose(); }
}

/** Variables que el efecto lee pero nadie asigna: llegan de un script o de una animación. */
export function givenVars(json) {
  const src = JSON.stringify(json?.particle_effect ?? {}).toLowerCase(), set = new Set(), read = new Set();
  for (const m of src.matchAll(/\b(?:variable|v)\.([a-z_][\w.]*)(\s*=(?!=))?/g)) (m[2] ? set : read).add(m[1]);
  for (const k of Object.keys(json?.particle_effect?.curves ?? {})) set.add(k.toLowerCase().replace(/^(variable|v)\./, ''));
  const q = new Set([...src.matchAll(/\b(?:query|q)\.([a-z_]\w*)\b(?!\s*\()/g)].map((m) => m[1]).filter((k) => !/^(life_time|delta_time|frame_alpha)$/.test(k)));
  return { vars: [...read].filter((k) => !set.has(k) && !/^(emitter|particle)_(age|lifetime|random_[1-4])$|^entity_scale$/.test(k)).sort(), queries: [...q].sort() };
}

const memory = { ground: true, repeat: true, path: 'still', back: 'oscuro', speed: 1, guide: true };

export class ParticlePreview {
  constructor(host, { getText, onNote, apply, history, file }) {
    this.getText = getText; this.onNote = onNote; this.apply = apply; this.file = file;
    this.opt = { ...memory, height: null };
    if (state.particlePath) { this.opt.path = state.particlePath; state.particlePath = null; } // la estela recién creada se ve en movimiento
    this.stat = h('div.overlay');
    this.stage = h('div.stage', {}, this.stat);
    this.playBtn = button('', () => this.toggle(), { ic: 'pause', title: 'Pausar' });
    const speed = h('select', { 'aria-label': 'Velocidad', title: 'Velocidad', onchange: (e) => { this.opt.speed = memory.speed = +e.target.value; } }, [[0.1, '0,1×'], [0.25, '0,25×'], [0.5, '0,5×'], [1, '1×'], [2, '2×']].map(([v, l]) => h('option', { value: v, selected: v === this.opt.speed }, l)));
    const flag = (k, ic, label) => { const b = button(label, () => { this.opt[k] = memory[k] = !this.opt[k]; b.setAttribute('aria-pressed', String(this.opt[k])); this.sync(); }, { ic, cls: 'small', 'aria-pressed': String(this.opt[k]) }); return b; };
    const pick = (k, label, list) => h('select', { 'aria-label': label, title: label, onchange: (e) => { this.opt[k] = memory[k] = e.target.value; this.sync(); } }, list.map(([v, l]) => h('option', { value: v, selected: v === this.opt[k] }, l)));
    this.bar = h('div.tools', {}, this.playBtn, button('', () => this.restart(), { ic: 'refresh', title: 'Reiniciar' }), speed, flag('repeat', 'swap', 'Repetir'), flag('ground', 'rect', 'Suelo'), flag('guide', 'eye', 'Guía'),
      pick('path', 'Movimiento del emisor', [['still', 'Emisor quieto'], ['circle', 'En círculo'], ['line', 'De lado a lado'], ['jump', 'Saltando']]), pick('back', 'Fondo', [['oscuro', 'Fondo oscuro'], ['cielo', 'Fondo cielo'], ['claro', 'Fondo claro']]), button('', () => this.frame(true), { ic: 'fill', title: 'Centrar la cámara' }),
      h('span.sep'), apply && button('', () => history.undo(), { ic: 'undo', title: 'Deshacer' }), apply && button('', () => history.redo(), { ic: 'redo', title: 'Rehacer' }));
    this.side = h('div.side.wide');
    host.append(h('div.particlebox', {}, this.bar, h('div.particlemain', {}, this.stage, this.side)));
    this.view = new Scene3D(this.stage);
    this.grid = new THREE.GridHelper(16, 16, 0x4a5568, 0x2a313d);
    this.guide = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffc800, transparent: true, opacity: 0.55 }));
    this.view.scene.add(this.grid, this.guide);
    this.children = new Map(); this.batches = new Map(); this.textures = new Map(); this.values = {}; this.playing = true; this.gen = 0;
    this.sys = new ParticleSystem((id) => this.children.get(id) ?? null);
    this.view.before = () => this.draw();
    this.panel = new ParticlePanel(this.side, this);
    this.sync();
    this.refresh(true);
  }

  async refresh(first = false) {
    const n = this.gen + 1;
    try { await this.rebuild(first); } catch (e) { if (n === this.gen && !this.dead) this.onNote('No se pudo mostrar el efecto: ' + e.message); }
  }
  async rebuild(first) {
    const gen = ++this.gen, text = this.getText(), json = tryJsonc(text), fx = json && compileEffect(json);
    if (!fx) { this.onNote(json ? 'Falta «particle_effect».' : 'El JSON tiene errores; se muestra la última versión válida.'); return; }
    this.json = json;
    // Efectos que lanzan los eventos, también los de dentro de esos efectos
    const kids = new Map([[fx.id, fx]]), missing = [];
    const load = async (j, depth) => {
      for (const id of childEffects(j)) {
        if (kids.has(id) || depth > 4) continue;
        const c = await jsonOf('particle', id), f = c && compileEffect(c);
        if (f) { kids.set(id, f); await load(c, depth + 1); } else missing.push(`No se encontró la partícula «${id}».`);
      }
    };
    await load(json, 0);
    if (gen !== this.gen || this.dead) return;
    this.children = kids;
    this.fx = fx;
    this.given = givenVars(json);
    this.sys.origin = [0, this.height, 0];
    this.sys.setEffect(fx);
    await Promise.all([...kids.values()].map(async (f) => {
      const atlas = f.texture.startsWith('atlas.'), img = f.texture ? await texture(atlas ? 'textures/blocks/dirt' : f.texture) : null; // atlas: el juego pone la textura del bloque
      if (atlas) missing.push('El juego usa aquí la textura del bloque; se muestra tierra como ejemplo.');
      this.textures.set(f.texture, img);
      if (!img) missing.push(f.texture ? `No se encontró la textura «${f.texture}».` : 'Falta la textura.');
    }));
    if (gen !== this.gen || this.dead) return;
    this.resetBatches();
    if (!fx.billboard) missing.push('Sin «particle_appearance_billboard» las partículas no se ven.');
    if (!fx.plife) missing.push('Sin «particle_lifetime_expression» las partículas desaparecen al instante.');
    if (fx.rate.type === 'manual') missing.push('Ritmo manual: en el juego decide el propio juego cuándo salen; aquí se simulan 8 por segundo.');
    this.onNote([...new Set(missing)].join(' '));
    if (this.panel.skip !== text) this.panel.render(json); else this.panel.json = json;
    this.panel.skip = null;
    this.drawGuide();
    this.sync();
    if (first || !this.framed) this.frame();
  }

  /** Altura del emisor: automática salvo que se elija una. */
  get height() { return this.opt.height ?? (this.fx?.collision || this.fx?.inBlocks || this.fx?.notInBlocks ? 1 : 0); }
  sync() {
    Object.assign(this.sys, { ground: this.opt.ground, repeat: this.opt.repeat, path: this.opt.path, origin: [0, this.height, 0] });
    this.sys.given = new Map((this.given?.vars ?? []).map((k) => ['variable.' + k, this.values['v.' + k] ?? 1]));
    for (const k of this.given?.queries ?? []) this.sys.queries[k] = this.values['q.' + k] ?? 0;
    this.grid.visible = this.opt.ground; this.guide.visible = this.opt.guide;
    this.view.renderer.setClearColor(BACK[this.opt.back] ?? BACK.oscuro);
    this.run();
  }
  run() { if (this.playing) this.view.play((dt) => this.sys.advance(Math.min(0.1, dt) * this.opt.speed)); else { this.view.frame = null; this.view.draw(); } }
  toggle() { this.playing = !this.playing; this.playBtn.replaceChildren(icon(this.playing ? 'pause' : 'play')); this.playBtn.title = this.playing ? 'Pausar' : 'Reproducir'; this.run(); }
  restart() { this.sys.restart(); this.view.draw(); }

  resetBatches() {
    for (const b of this.batches.values()) { this.view.scene.remove(b.mesh); b.dispose(); }
    this.batches.clear();
  }
  batch(fx) {
    let b = this.batches.get(fx);
    if (!b) {
      b = new Batch(fx);
      b.mesh.material.map = makeTexture(this.textures.get(fx.texture) ?? missingTexture());
      this.batches.set(fx, b);
      this.view.scene.add(b.mesh);
    }
    return b;
  }
  draw() {
    if (!this.fx) return;
    const m = this.view.camera.matrixWorld.elements, cam = { right: [m[0], m[1], m[2]], up: [m[4], m[5], m[6]], back: [m[8], m[9], m[10]], pos: [m[12], m[13], m[14]] };
    this.view.camera.updateMatrixWorld();
    this.sys.prepare();
    const lists = new Map();
    for (const e of this.sys.emitters) { if (!e.fx.billboard) continue; let l = lists.get(e.fx); if (!l) lists.set(e.fx, l = []); for (const p of e.particles) l.push({ p, pos: e.world(p) }); }
    for (const fx of lists.keys()) this.batch(fx);
    for (const [fx, b] of this.batches) b.update(lists.get(fx) ?? [], cam);
    const main = this.sys.main, n = this.sys.count;
    this.guide.position.set(...(main?.pos ?? this.sys.origin));
    this.stat.textContent = `${n} partículas${n >= MAX_PER_EMITTER ? ' (tope del juego)' : ''}${this.sys.emitters.length > 1 ? ` · ${this.sys.emitters.length} emisores` : ''}${main ? ` · ${main.age.toFixed(1)} s` : ''}`;
  }

  /** Dibuja la forma desde la que salen las partículas. */
  drawGuide() {
    const pts = [], s = this.fx.shape, probe = new ParticleSystem();
    probe.given = this.sys.given; probe.setEffect({ ...this.fx, rate: { type: 'steady', rate: () => 0, max: () => 0 }, emitterEvents: { creation: [], expiration: [], timeline: [], travel: [], looping: [] } });
    const c = probe.main.ctx, o = s.offset(c), line = (a, b) => pts.push(...a.map((x, i) => x + o[i]), ...b.map((x, i) => x + o[i]));
    const ring = (a, b, r) => { for (let i = 0; i < 40; i++) { const f = (k) => { const t = (k / 40) * Math.PI * 2; return a.map((x, j) => (x * Math.cos(t) + b[j] * Math.sin(t)) * r); }; line(f(i), f(i + 1)); } };
    const box = (hx, hy, hz, cy = 0) => { const v = [...Array(8)].map((_, i) => [i & 1 ? hx : -hx, (i & 2 ? hy : -hy) + cy, i & 4 ? hz : -hz]); for (let i = 0; i < 8; i++) for (const b of [1, 2, 4]) if (!(i & b)) line(v[i], v[i | b]); };
    if (s.type === 'sphere') { const r = s.radius(c); ring([1, 0, 0], [0, 1, 0], r); ring([1, 0, 0], [0, 0, 1], r); ring([0, 1, 0], [0, 0, 1], r); }
    else if (s.type === 'box') box(...s.half(c));
    else if (s.type === 'entity_aabb') { const [x, y, z] = this.sys.aabb; box(x, y, z, y); }
    else if (s.type === 'disc') { const n = new THREE.Vector3(...s.normal(c)).normalize(), a = new THREE.Vector3(Math.abs(n.y) < 0.99 ? n.z : 1, 0, Math.abs(n.y) < 0.99 ? -n.x : 0).normalize(), b = n.clone().cross(a); ring(a.toArray(), b.toArray(), s.radius(c)); }
    else for (const a of [[0.12, 0, 0], [0, 0.12, 0], [0, 0, 0.12]]) line(a.map((x) => -x), a);
    this.guide.geometry.dispose();
    this.guide.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.guide.frustumCulled = false;
  }

  /** Encuadra el efecto a partir de una simulación corta. */
  frame() {
    const s = new ParticleSystem((id) => this.children.get(id) ?? null), box = new THREE.Box3(), o = this.sys.origin;
    s.given = this.sys.given; s.origin = o; s.queries = { ...this.sys.queries }; s.ground = this.sys.ground;
    s.setEffect(this.fx);
    const pts = [];
    for (let i = 0; i < 80 && pts.length < 20000; i++) { s.step(0.05); if (i % 2) continue; s.prepare(); for (const e of s.emitters) for (const p of e.particles) { const r = Math.min(4, Math.max(...p.size.map(Math.abs))); pts.push([e.world(p), r]); } }
    // Se ignoran las que se alejan mucho, para no ver el efecto diminuto
    const far = pts.map(([p]) => Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2])).sort((a, b) => a - b)[Math.floor(pts.length * 0.9)] ?? 0;
    box.expandByPoint(new THREE.Vector3(...o));
    for (const [p, r] of pts) if (Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]) <= Math.min(12, far + 0.01)) { const v = new THREE.Vector3(...p); box.expandByPoint(v.clone().addScalar(r)); box.expandByPoint(v.addScalar(-r)); }
    if (box.getSize(new THREE.Vector3()).length() < 0.8) box.expandByScalar(0.4);
    this.view.fit(box, [0.6, 0.45, 1.4]);
    this.framed = true;
  }
  dispose() { this.dead = true; this.gen++; this.resetBatches(); this.view.dispose(); this.panel.dispose(); }
}
