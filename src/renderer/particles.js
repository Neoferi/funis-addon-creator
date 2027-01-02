/** Vista en vivo de partículas: reproduce el efecto y aloja el panel de edición. */
import { h, button, icon, state, debounce } from './core.js';
import { Scene3D, THREE, makeTexture, missingTexture } from './scene.js';
import { jsonOf, texture } from './assets.js';
import { tryJsonc } from '../shared/jsonc.js';
import { ParticleSystem, compileEffect, childEffects, billboardAxes, MAX_PER_EMITTER } from '../shared/particles.js';
import { particleCost } from '../shared/particlecost.js';
import { ParticlePanel } from './particlepanel.js';
import { Surround } from './particlescene.js';
import { Rig } from './particlerig.js';
import { EventLine } from './particleevents.js';
import { Effects } from './effects.js';
import { seeded } from '../shared/particleflow.js';
import { ParticleDock } from './particledock.js';
import { Aids } from './particleaids.js';
import { captureMenu, loadViews, saveViews } from './particlecapture.js';
import { molField, molError } from './molfield.js';
import { ownVars } from '../shared/molanghints.js';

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
  /** light: color de la luz del sitio; solo cuenta si al efecto le afecta. */
  update(list, cam, light) {
    if (list.length > this.cap) this.make(Math.ceil(list.length / 256) * 256);
    const g = this.mesh.geometry, P = g.attributes.position.array, U = g.attributes.uv.array, C = g.attributes.color.array, mode = this.fx.billboard?.facing;
    if (this.kind === 'blend') { for (const q of list) q.d = (q.pos[0] - cam.pos[0]) ** 2 + (q.pos[1] - cam.pos[1]) ** 2 + (q.pos[2] - cam.pos[2]) ** 2; list.sort((a, b) => b.d - a.d); }
    const solid = this.kind === 'alpha' || this.kind === 'opaque', L = this.fx.lit && light ? light : [1, 1, 1];
    list.forEach(({ pos, p, e }, i) => {
      const [x, y] = billboardAxes(mode, pos, e ? e.facing(p) : p.dir, p.rot, cam, e?.rot ?? null), [w, hh] = p.size, [u0, v0, u1, v1] = p.uv;
      for (let k = 0; k < 4; k++) {
        const sx = k & 1 ? w : -w, sy = k & 2 ? -hh : hh, o = i * 4 + k;
        for (let a = 0; a < 3; a++) P[o * 3 + a] = pos[a] + x[a] * sx + y[a] * sy;
        U[o * 2] = k & 1 ? u1 : u0; U[o * 2 + 1] = k & 2 ? v1 : v0;
        C[o * 4] = p.color[0] * L[0]; C[o * 4 + 1] = p.color[1] * L[1]; C[o * 4 + 2] = p.color[2] * L[2]; C[o * 4 + 3] = solid ? 1 : p.color[3];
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

const LOOPS = [['siempre', 'Repetir siempre', 'Vuelve a empezar aunque el efecto dure una sola vez'], ['unida', 'Unida a una criatura', 'Como en el juego desde una criatura: si su duración es en bucle, se repite'], ['suelta', 'Con /particle o un script', 'Como en el juego al lanzarla suelta: da una vuelta y termina']];
const STEP = 1 / 60, SIDE = (() => { try { return Math.max(300, Math.min(640, +localStorage.getItem('particleSide') || 400)); } catch { return 400; } })();
const memory = { side: SIDE, aids: {}, loop: 'siempre', ground: true, path: 'still', back: 'oscuro', speed: 1, guide: true, line: true, sound: false };

export class ParticlePreview {
  constructor(host, { getText, onNote, apply, history, file, docs }) {
    this.docs = docs; this.log = []; this.fired = []; this.acc = 0; this.seed = 1; this.frames = 0; this.fpsAt = performance.now(); this.views = loadViews();
    this.getText = getText; this.onNote = onNote; this.apply = apply; this.file = file;
    this.opt = { ...memory, height: null };
    if (state.particlePath) { this.opt.path = state.particlePath; state.particlePath = null; } // la estela recién creada se ve en movimiento
    this.stat = h('div.overlay');
    this.said = h('ul.simlog.over', { 'aria-live': 'off' });
    this.stage = h('div.stage', {}, this.stat, this.said);
    this.playBtn = button('', () => this.toggle(), { ic: 'pause', title: 'Pausar' });
    const speed = h('select', { 'aria-label': 'Velocidad', title: 'Velocidad', onchange: (e) => { this.opt.speed = memory.speed = +e.target.value; } }, [[0.1, '0,1×'], [0.25, '0,25×'], [0.5, '0,5×'], [1, '1×'], [2, '2×']].map(([v, l]) => h('option', { value: v, selected: v === this.opt.speed }, l)));
    const flag = (k, ic, label) => { const b = button(label, () => { this.opt[k] = memory[k] = !this.opt[k]; b.setAttribute('aria-pressed', String(this.opt[k])); this.sync(); }, { ic, cls: 'small', 'aria-pressed': String(this.opt[k]) }); return b; };
    const pick = (k, label, list) => h('select', { 'aria-label': label, title: label, onchange: (e) => { this.opt[k] = memory[k] = e.target.value; this.sync(); } }, list.map(([v, l]) => h('option', { value: v, selected: v === this.opt[k] }, l)));
    const loop = h('select', { 'aria-label': 'Cómo se lanza', title: 'Cómo se lanza', onchange: () => { this.opt.loop = memory.loop = loop.value; this.sync(); this.restart(); } }, LOOPS.map(([v, l, t]) => h('option', { value: v, title: t, selected: v === this.opt.loop }, l)));
    this.pick = pick;
    this.bar = h('div.tools', {}, this.playBtn, button('', () => this.stepOnce(), { ic: 'step', title: 'Avanzar un fotograma' }), button('', () => this.restart(), { ic: 'refresh', title: 'Reiniciar' }), speed, loop, h('span.sep'), flag('ground', 'rect', 'Suelo'), flag('guide', 'eye', 'Guía'), flag('line', 'clock', 'Eventos'), flag('sound', 'sound', 'Sonido'),
      h('span.sep'), button('', () => this.frame(true), { ic: 'fill', title: 'Centrar la cámara' }), button('', (e) => captureMenu(this, e), { ic: 'camera', title: 'Foto, GIF o vídeo' }),
      h('span.sep'), apply && button('', () => history.undo(), { ic: 'undo', title: 'Deshacer' }), apply && button('', () => history.redo(), { ic: 'redo', title: 'Rehacer' }));
    this.side = h('div.side.wide.pside', { style: { width: memory.side + 'px' } });
    const grip = h('div.sidegrip', { title: 'Arrastra para cambiar el ancho', onpointerdown: (e) => { const x = e.clientX, a = memory.side; grip.setPointerCapture(e.pointerId); grip.onpointermove = (q) => { memory.side = Math.max(300, Math.min(640, a + x - q.clientX)); this.side.style.width = memory.side + 'px'; }; grip.onpointerup = grip.onpointercancel = () => { grip.onpointermove = null; try { localStorage.setItem('particleSide', memory.side); } catch { /* solo esta sesión */ } }; } });
    const left = h('div.particleleft', {}, this.exprBar(), this.stage);
    const box = h('div.particlebox', {}, this.bar, h('div.particlemain.pnew', {}, left, grip, this.side)); box.view = this; host.append(box);
    // Mientras se arrastra no se rehace el panel: un aviso del disco dejaría el gesto a medias
    box.addEventListener('pointerdown', (e) => { if (e.target.closest?.('.graph, .gradbar, .evtrack, canvas.uv, canvas.ppaint')) this.held = true; }, true);
    this.free = () => { if (!this.held) return; this.held = false; if (this.late) setTimeout(() => this.dead || this.held || this.refresh()); };
    addEventListener('pointerup', this.free); addEventListener('pointercancel', this.free);
    this.view = new Scene3D(this.stage);
    this.grid = new THREE.GridHelper(16, 16, 0x4a5568, 0x2a313d);
    this.guide = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffc800, transparent: true, opacity: 0.55 }));
    this.view.scene.add(this.grid, this.guide);
    this.children = new Map(); this.batches = new Map(); this.textures = new Map(); this.values = {}; this.playing = true; this.gen = 0;
    this.sys = new ParticleSystem((id) => this.children.get(id) ?? null);
    this.view.before = () => this.draw();
    this.panel = new ParticlePanel(this.side, this);
    this.line = new EventLine(this); this.dock = new ParticleDock(this); left.append(this.line.el, this.dock.el); this.aids = new Aids(this); this.aids.set(this.opt.aids);
    this.sys.random = seeded(this.seed); this.picker();
    this.audio = new Effects(this.view); this.around = new Surround(this);
    if (apply) { this.rig = new Rig(this); this.bar.append(h('span.sep'), ...this.rig.buttons); }
    this.sys.onEvent = (name, e, p) => { this.noteEvent(name + (p ? ' · partícula' : ' · emisor')); if (this.quiet) return; if (e.fx === this.fx) this.line.flash(name, !!p); };
    this.sys.onSound = (id) => { this.noteEvent('♪ ' + id); if (this.quiet) return; this.say('♪ ' + id); if (this.opt.sound) this.audio.play(id); };
    this.sys.onLog = (text) => { this.noteEvent(text); if (!this.quiet) this.say(text); };
    this.count = debounce(() => this.cost(), 350);
    this.sync();
    this.refresh(true).then(() => this.dead || this.around.load());
  }
  /** Sonidos y mensajes que lanzan los eventos, los últimos arriba. */
  say(text) { this.said.prepend(h('li', {}, text)); while (this.said.childElementCount > 5) this.said.lastChild.remove(); clearTimeout(this.hush); this.hush = setTimeout(() => this.said.replaceChildren(), 2500); }
  /** Carga la textura de un efecto. Devuelve lo que falte por avisar. */
  async image(f) {
    const atlas = f.texture.startsWith('atlas.'), img = f.texture ? await texture(atlas ? 'textures/blocks/dirt' : f.texture) : null; // atlas: el juego pone la textura del bloque
    this.textures.set(f.texture, img);
    return [atlas && 'El juego usa aquí la textura del bloque; se muestra tierra como ejemplo.', !img && (f.texture ? `No se encontró la textura «${f.texture}».` : 'Falta la textura.')].filter(Boolean);
  }
  /** Lanza un evento a mano, desde una partícula si es de los suyos. */
  fireNow(name) {
    const m = this.sys.main ?? (this.sys.restart(), this.sys.main); if (!m) return;
    const own = [this.fx.particleEvents.creation, this.fx.particleEvents.expiration, this.fx.particleEvents.timeline.map((t) => t[1])].flat(3).includes(name) || this.fx.collision?.events.some(([e]) => e.includes(name));
    m.fire([name], own ? m.particles.at(-1) : undefined); this.view.draw();
  }
  /** Partículas a la vez, superficie y texturas, con sus avisos. */
  cost() {
    if (this.dead || !this.fx) return;
    const used = new Set([...this.children.values()].map((f) => f.texture));
    this.panel.showCost(particleCost(this.json, { resolve: (id) => this.children.get(id) ?? null, images: new Map([...this.textures].filter(([k]) => used.has(k))), given: this.sys.given }));
  }

  async refresh(first = false) {
    if (this.held) { this.late = true; return; }
    this.late = false;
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
    if (!this.around.model) this.sys.origin = [0, this.height, 0];
    this.sys.setEffect(fx);
    // Lo que se calcula al crear el emisor solo se nota si vuelve a nacer
    const born = JSON.stringify(json.particle_effect.components?.['minecraft:emitter_initialization']?.creation_expression ?? ''); if (this.born !== undefined && this.born !== born) this.restart(); this.born = born;
    this.life = this.guess();
    missing.push(...(await Promise.all([...kids.values()].map((f) => this.image(f)))).flat());
    if (gen !== this.gen || this.dead) return;
    if (this.held) { this.late = true; return; }
    this.resetBatches();
    if (!fx.billboard) missing.push('Sin «particle_appearance_billboard» las partículas no se ven.');
    if (!fx.plife) missing.push('Sin «particle_lifetime_expression» las partículas desaparecen al instante.');
    if (fx.rate.type === 'manual') missing.push('Ritmo manual: en el juego decide el propio juego cuándo salen; aquí se simulan 8 por segundo.');
    this.onNote([...new Set(missing)].join(' '));
    if (this.panel.skip !== text) this.panel.render(json); else this.panel.json = json;
    this.panel.skip = null;
    this.drawGuide();
    this.sync();
    this.rig?.sync(); this.count(); this.dock.refresh(); this.syncExpr();
    if (first || !this.framed) this.frame();
  }

  /** Altura del emisor: automática salvo que se elija una. */
  get height() { return this.opt.height ?? (this.fx?.collision || this.fx?.inBlocks || this.fx?.notInBlocks ? 1 : 0); }
  sync() {
    Object.assign(this.sys, { ground: this.opt.ground, repeat: this.opt.loop === 'siempre', lap: this.opt.loop === 'suelta', path: this.around.model ? 'still' : this.opt.path });
    if (!this.around.model) this.sys.origin = [0, this.height, 0]; else this.around.step(0, this.sys);
    this.around.apply(this.sys); this.audio.mute(!this.opt.sound);
    if (this.json) this.line.render();
    this.sys.given = new Map((this.given?.vars ?? []).map((k) => ['variable.' + k, this.values['v.' + k] ?? 1]));
    for (const k of this.given?.queries ?? []) this.sys.queries[k] = this.values['q.' + k] ?? 0;
    this.grid.visible = this.opt.ground; this.guide.visible = this.opt.guide;
    this.view.renderer.setClearColor(BACK[this.opt.back] ?? BACK.oscuro); this.wall();
    this.run();
  }
  /** Pared de piedra detrás del efecto, para el fondo de bloque. */
  async wall() {
    const on = this.opt.back === 'bloque'; if (on && !this.stone) { const img = await texture('textures/blocks/stone'); if (this.dead || !img || this.stone) return; this.stone = makeTexture({ width: img.width, height: img.width, data: img.data.slice(0, img.width * img.width * 4) }); this.stone.repeat.set(8, 6); }
    this.view.scene.background = on && this.opt.back === 'bloque' ? this.stone ?? null : null; this.view.draw();
  }
  /** Lo que suele vivir una partícula, para la escala de la línea de tiempo. */
  guess() { const s = new ParticleSystem(); s.given = this.sys.given; s.queries = { ...this.sys.queries }; s.setEffect({ ...this.fx, events: {} }); let m = 0; for (let i = 0; i < 20; i++) { s.step(0.1); for (const e of s.emitters) for (const p of e.particles) if (Number.isFinite(p.life)) m = Math.max(m, p.life); } return m; }
  tick(dt) { const t = Math.min(0.1, dt) * this.opt.speed; this.around.step(t, this.sys); this.move(t); this.around.advance(t, this.sys); this.line.tick(); this.dock.tick(); if (this.rig?.mode && (this.around.model || this.opt.path !== 'still')) this.rig.place(); }
  run() { if (this.playing) this.view.play((dt) => this.tick(dt)); else { this.view.frame = null; this.view.draw(); } }
  // ---------- Tiempo ----------
  /** Avanza en pasos iguales, para que volver a un segundo dé lo mismo. A cámara lenta se parten, para que se vea suave. */
  move(t) { if (this.opt.speed < 0.5) { this.sys.step(t); this.mark(); return; } for (this.acc += t; this.acc >= STEP; this.acc -= STEP) { this.sys.step(STEP); this.mark(); } }
  /** Un trozo fijo de tiempo, para grabar. */
  tickFor(dt) { this.around.step(dt, this.sys); this.move(dt * this.opt.speed); this.around.advance(dt, this.sys); }
  mark() { const t = this.sys.time, l = this.log; this.aids.note(this.sys); if (t <= (l.at(-1)?.[0] ?? -1) + 0.045) return; l.push([t, this.sys.count]); if (l.length > 1600) l.splice(0, 400); }
  noteEvent(text) { const t = this.sys.time; if (this.quiet && t <= (this.fired.at(-1)?.[0] ?? -1)) return; this.fired.push([t, text]); if (this.fired.length > 300) this.fired.shift(); }
  /** Va a un segundo de la misma tirada, hacia atrás o hacia delante. */
  seek(t) { if (this.playing) this.toggle(); this.quiet = true; this.aids.clear(); this.acc = 0; try { this.sys.random = seeded(this.seed); this.sys.restart(); for (let n = Math.min(3600, Math.round(t * 60)); n > 0; n--) { this.sys.step(STEP); this.mark(); } } finally { this.quiet = false; } this.after(); }
  stepOnce() { if (this.playing) this.toggle(); this.around.step(1 / 20, this.sys); for (let i = 0; i < 3; i++) { this.sys.step(STEP); this.mark(); } this.around.advance(1 / 20, this.sys); this.after(); }
  after() { this.line.tick(); this.dock.last = 0; this.dock.tick(); this.view.draw(); }
  // ---------- Una partícula ----------
  /** Partícula elegida, o la primera viva. */
  watched() { let first = null; for (const e of this.sys.emitters) for (const p of e.particles) { if (p.seq === this.seq) return { e, p }; first ??= { e, p }; } if (first) this.seq = first.p.seq; return first; }
  next() { const l = this.sys.emitters.flatMap((e) => e.particles); if (!l.length) return; const i = l.findIndex((p) => p.seq === this.seq); this.seq = l[(i + 1) % l.length].seq; this.after(); }
  /** Pulsar una partícula en la vista la elige, si está abierta su ficha. */
  picker() {
    this.ring = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.35, 28), new THREE.MeshBasicMaterial({ color: 0xffc800, depthTest: false, transparent: true })); this.ring.renderOrder = 9; this.ring.visible = false; this.view.scene.add(this.ring);
    const c = this.view.canvas; let from = null; c.addEventListener('pointerdown', (e) => { from = [e.clientX, e.clientY]; });
    c.addEventListener('pointerup', (e) => { if (this.dock.tab !== 'mirar' || !from || Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 4) return; const r = c.getBoundingClientRect(); let best = 40, hit = null; for (const em of this.sys.emitters) for (const p of em.particles) { const v = new THREE.Vector3(...em.world(p)).project(this.view.camera); if (v.z > 1) continue; const d = Math.hypot(r.left + ((v.x + 1) / 2) * r.width - e.clientX, r.top + ((1 - v.y) / 2) * r.height - e.clientY); if (d < best) { best = d; hit = p; } } if (hit) { this.seq = hit.seq; this.after(); } });
  }
  // ---------- Barra de expresión ----------
  /** Campo grande para la expresión elegida: se ve entera y se corrige con sitio. */
  exprBar() {
    this.exprName = h('span.exprname', {}, 'Expresión'); this.expr = h('textarea.mol', { rows: 1, spellcheck: false, disabled: true, placeholder: 'Pulsa un campo del panel para escribir aquí su fórmula con más sitio', 'aria-label': 'Expresión del campo elegido' }); this.exprNote = h('small.exprnote');
    const grow = () => { const e = this.expr; e.style.height = '0'; e.style.height = Math.min(140, Math.max(30, e.scrollHeight + 2)) + 'px'; }; this.growExpr = grow;
    const say = () => { const b = molError(this.expr.value); this.expr.setAttribute('aria-invalid', String(!!b)); this.exprNote.textContent = b?.message ?? ''; };
    this.expr.oninput = () => { grow(); say(); const el = this.panel.pickedEl(); if (el) { el.value = this.expr.value.replace(/\s*\n\s*/g, ' '); el.oninput?.(); } };
    this.expr.onchange = () => this.panel.pickedEl()?.onchange?.();
    molField(this.expr, () => ownVars(this.getText())); this.expr.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.defaultPrevented) { e.preventDefault(); this.expr.onchange(); } });
    return h('div.exprbar', {}, this.exprName, h('div.grow', {}, this.expr, this.exprNote));
  }
  syncExpr() {
    const el = this.panel.pickedEl(); this.expr.disabled = !el || !this.apply; this.exprName.textContent = el ? this.dock.label(this.panel.picked) : 'Expresión'; this.exprName.title = this.exprName.textContent; if (document.activeElement === this.expr) return;
    this.expr.value = el?.value ?? ''; const b = molError(this.expr.value); this.expr.setAttribute('aria-invalid', String(!!b)); this.exprNote.textContent = b?.message ?? ''; this.growExpr();
  }
  /** Cambia la imagen de una textura sin volver a leerla: es lo que se está pintando. */
  swapImage(path, img) { this.textures.set(path, img); for (const [fx, b] of this.batches) if (fx.texture === path) { b.mesh.material.map?.dispose(); b.mesh.material.map = makeTexture(img); b.mesh.material.needsUpdate = true; } this.view.draw(); }
  /** La textura que se pinta aquí se guarda junto con la partícula. */
  linked() { const t = this.panel.paint?.tab; return t?.obj && this.docs?.has(t) ? [t] : []; }
  /** Aleja la cámara hasta esa distancia, para que quepan las guías. */
  back(d) { const c = this.view.camera.position, t = this.view.controls.target, v = c.clone().sub(t); if (v.length() < d) { c.copy(t).add(v.setLength(d)); this.view.controls.update(); } }
  keepViews() { saveViews(this.views); }

  toggle() { if (!this.playing && !this.sys.emitters.length && this.opt.loop !== 'siempre') this.restart(); this.playing = !this.playing; this.playBtn.replaceChildren(icon(this.playing ? 'pause' : 'play')); this.playBtn.title = this.playing ? 'Pausar' : 'Reproducir'; this.run(); }
  restart() { this.seed = (this.seed * 31 + 7) % 99991; this.sys.random = seeded(this.seed); this.log = []; this.fired = []; this.acc = 0; this.aids.clear(); this.sys.restart(); this.around.restart(); this.view.draw(); }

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
    const lists = new Map(), k = this.around.shade, light = [k, k, k];
    for (const s of [this.sys, ...this.around.more.map((x) => x.sys)]) { s.prepare(); for (const e of s.emitters) { if (!e.fx.billboard) continue; let l = lists.get(e.fx); if (!l) lists.set(e.fx, l = []); for (const p of e.particles) l.push({ p, e, pos: e.world(p) }); } }
    for (const fx of lists.keys()) this.batch(fx);
    for (const [fx, b] of this.batches) b.update(lists.get(fx) ?? [], cam, light);
    this.aids.draw(this.sys, cam); const w = this.dock.tab === 'mirar' ? this.watched() : null; this.ring.visible = !!w; if (w) { this.ring.position.set(...w.e.world(w.p)); this.ring.quaternion.copy(this.view.camera.quaternion); this.ring.scale.setScalar(Math.max(0.05, ...w.p.size.map(Math.abs))); }
    this.frames++; const at = performance.now(); if (at - this.fpsAt > 1000) { this.fps = Math.round((this.frames * 1000) / (at - this.fpsAt)); this.frames = 0; this.fpsAt = at; }
    const main = this.sys.main, n = this.sys.count;
    this.guide.position.set(...(main?.pos ?? this.sys.origin));
    const R = this.sys.rot; if (R) this.guide.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(...R.map((a) => new THREE.Vector3(...a)))); else this.guide.quaternion.identity();
    if (this.rig?.gizmo.dragging) return;
    this.stat.textContent = `${n} partículas${n >= MAX_PER_EMITTER ? ' (tope del juego)' : ''}${this.sys.emitters.length > 1 ? ` · ${this.sys.emitters.length} emisores` : ''}${main ? ` · ${main.age.toFixed(1)} s` : ''}${this.playing && this.fps ? ` · ${this.fps} FPS` : ''}`;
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
  dispose() { this.dead = true; this.gen++; this.stone?.dispose(); removeEventListener('pointerup', this.free); removeEventListener('pointercancel', this.free); clearTimeout(this.hush); this.rig?.dispose(); this.around.dispose(); this.audio.dispose(); this.resetBatches(); this.view.dispose(); this.panel.dispose(); }
}
