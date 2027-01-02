/**
 * Simulador de partículas de Bedrock (particles/*.json), sin dependencias de dibujo.
 *
 * Escrito desde la documentación de Microsoft. En lo que esta no aclara se sigue el
 * comportamiento medido en el juego: orden de cada fotograma (emisor, movimiento, dibujo),
 * variables compartidas por el emisor, temp.* global, tope de 1000 partículas por emisor y
 * esferas y discos más densos en el centro.
 */
import { MolangContext, compileMolang, parse, withRandom } from './molang.js';

export const MAX_PER_EMITTER = 1000;
const MAX_EMITTERS = 80;
const D = Math.PI / 180;
const FLOOR = { min: [-1e6, -1e6, -1e6], max: [1e6, 0, 1e6], id: 'grass_block' };
const num = (v) => (typeof v === 'number' ? (Number.isFinite(v) ? v : 0) : v ? 1 : 0);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 0]; };

const bad = new Map();
/** Compila un valor numérico o Molang. Si falta o tiene un error se usa el valor por defecto, como en el juego. */
export function expr(v, def = 0) {
  if (typeof v === 'string') {
    if (!bad.has(v)) { let b = !v.trim(); if (!b) try { parse(v); } catch { b = true; } if (bad.size > 5000) bad.clear(); bad.set(v, b); }
    if (bad.get(v)) return () => def;
  } else if (typeof v !== 'number' && typeof v !== 'boolean') return () => def;
  const f = compileMolang(v);
  return (c) => num(f(c));
}
const vec = (v, def = [0, 0, 0]) => { const a = Array.isArray(v) ? v : typeof v === 'string' || typeof v === 'number' ? [v, v, v] : []; const f = def.map((d, i) => expr(a[i], d)); return (c) => f.map((g) => g(c)); };

// ---------- Curvas ----------
const catmull = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
const bezier = (a, b, c, d, t) => { const u = 1 - t; return u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d; };

/** @returns {(ctx:MolangContext)=>number} */
export function compileCurve(c) {
  if (!obj(c)) return () => 0;
  const input = expr(c.input ?? 'variable.particle_age / variable.particle_lifetime'), range = expr(c.horizontal_range, 1);
  if (c.type === 'bezier_chain') {
    const keys = Object.entries(obj(c.nodes) ?? {}).map(([t, n]) => ({ t: +t, l: expr(n?.left_value ?? n?.value), r: expr(n?.right_value ?? n?.value), ls: expr(n?.left_slope ?? n?.slope), rs: expr(n?.right_slope ?? n?.slope) })).filter((k) => Number.isFinite(k.t)).sort((a, b) => a.t - b.t);
    if (!keys.length) return () => 0;
    return (x) => {
      const t = input(x), i = keys.findIndex((k) => k.t > t);
      if (i === 0) return keys[0].l(x);
      if (i < 0) return keys.at(-1).r(x);
      const a = keys[i - 1], b = keys[i], w = b.t - a.t, p0 = a.r(x), p3 = b.l(x);
      return bezier(p0, p0 + (a.rs(x) * w) / 3, p3 - (b.ls(x) * w) / 3, p3, (t - a.t) / w);
    };
  }
  const n = (Array.isArray(c.nodes) ? c.nodes : []).map((v) => expr(obj(v) ? v.value : v));
  if (!n.length) return () => 0;
  const at = (x) => { const r = range(x); return clamp01(r ? input(x) / r : 0); };
  if (c.type === 'catmull_rom' && n.length > 3) {
    const seg = n.length - 3;
    return (x) => { const t = at(x) * seg, i = Math.min(seg - 1, Math.floor(t)); return catmull(n[i](x), n[i + 1](x), n[i + 2](x), n[i + 3](x), t - i); };
  }
  if (c.type === 'bezier' && n.length > 3) return (x) => bezier(n[0](x), n[1](x), n[2](x), n[3](x), at(x));
  if (n.length === 1) return n[0];
  return (x) => { const t = at(x) * (n.length - 1), i = Math.min(n.length - 2, Math.floor(t)), a = n[i](x); return a + (n[i + 1](x) - a) * (t - i); };
}

// ---------- Color ----------
/** Color del juego ("#RRGGBB", "#AARRGGBB" o [r,g,b,a]) a función. */
export function compileColor(c) {
  if (typeof c === 'string') {
    const m = /^#?([0-9a-f]{2})?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c.trim());
    if (!m) return () => [1, 1, 1, 1];
    const [a, r, g, b] = [m[1] ?? 'ff', m[2], m[3], m[4]].map((x) => parseInt(x, 16) / 255);
    return () => [r, g, b, a];
  }
  if (Array.isArray(c)) { const f = [0, 1, 2, 3].map((i) => expr(c[i], 1)); return (x) => f.map((g) => clamp01(g(x))); }
  if (obj(c)?.gradient) {
    const raw = Array.isArray(c.gradient) ? c.gradient.map((v, i, l) => [l.length > 1 ? i / (l.length - 1) : 0, v]) : Object.entries(obj(c.gradient) ?? {}).map(([k, v]) => [+k, v]);
    const g = raw.filter(([k]) => Number.isFinite(k)).sort((a, b) => a[0] - b[0]).map(([k, v]) => [k, compileColor(v)]), t = expr(c.interpolant);
    if (!g.length) return () => [1, 1, 1, 1];
    return (x) => {
      const v = t(x), i = g.findIndex(([k]) => k > v);
      if (i === 0) return g[0][1](x);
      if (i < 0) return g.at(-1)[1](x);
      const [ka, fa] = g[i - 1], [kb, fb] = g[i], a = fa(x), b = fb(x), w = (v - ka) / (kb - ka);
      return a.map((p, j) => p + (b[j] - p) * w);
    };
  }
  return () => [1, 1, 1, 1];
}

// ---------- Efecto ----------
const names = (v) => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const timeline = (o) => Object.entries(obj(o) ?? {}).map(([t, e]) => [+t, names(e)]).filter(([t]) => Number.isFinite(t)).sort((a, b) => a[0] - b[0]);
const PLANES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

/** Prepara el JSON de un efecto para simularlo. */
export function compileEffect(json) {
  const e = obj(json?.particle_effect);
  if (!e) return null;
  const c = obj(e.components) ?? {}, get = (k) => c['minecraft:' + k];
  const has = (k) => Object.hasOwn(c, 'minecraft:' + k), o = (k) => obj(get(k)) ?? {};
  const fx = {
    id: String(e.description?.identifier ?? ''), material: String(e.description?.basic_render_parameters?.material ?? 'particles_alpha'), texture: String(e.description?.basic_render_parameters?.texture ?? ''),
    curves: new Map(Object.entries(obj(e.curves) ?? {}).map(([k, v]) => [k.toLowerCase().replace(/^v\./, 'variable.'), compileCurve(v)])),
    events: obj(e.events) ?? {},
    init: expr(o('emitter_initialization').creation_expression), update: expr(o('emitter_initialization').per_update_expression),
    local: { position: !!o('emitter_local_space').position, rotation: !!o('emitter_local_space').rotation, velocity: !!o('emitter_local_space').velocity },
  };
  // Duración del emisor
  const once = o('emitter_lifetime_once'), loop = o('emitter_lifetime_looping'), ex = o('emitter_lifetime_expression');
  if (has('emitter_lifetime_looping')) fx.life = { type: 'looping', active: expr(loop.active_time, 10), sleep: expr(loop.sleep_time) };
  else if (has('emitter_lifetime_expression')) fx.life = { type: 'expression', on: expr(ex.activation_expression, 1), end: expr(ex.expiration_expression) };
  else fx.life = { type: 'once', active: expr(once.active_time, 10) };
  const le = o('emitter_lifetime_events');
  fx.emitterEvents = { creation: names(le.creation_event), expiration: names(le.expiration_event), timeline: timeline(le.timeline), travel: timeline(le.travel_distance_events), looping: (Array.isArray(le.looping_travel_distance_events) ? le.looping_travel_distance_events : []).map((x) => [+x?.distance, names(x?.effects)]).filter(([d]) => d > 0) };
  // Ritmo
  if (has('emitter_rate_steady')) fx.rate = { type: 'steady', rate: expr(o('emitter_rate_steady').spawn_rate, 1), max: expr(o('emitter_rate_steady').max_particles, 50) };
  else if (has('emitter_rate_manual')) fx.rate = { type: 'manual', max: expr(o('emitter_rate_manual').max_particles, 50) };
  else fx.rate = { type: 'instant', count: expr(has('emitter_rate_instant') ? o('emitter_rate_instant').num_particles : 0, 10) };
  // Forma
  const sk = ['point', 'sphere', 'box', 'disc', 'custom', 'entity_aabb'].find((k) => has('emitter_shape_' + k)) ?? 'point', s = o('emitter_shape_' + sk);
  const dir = Array.isArray(s.direction) ? vec(s.direction) : null;
  fx.shape = {
    type: sk, offset: vec(s.offset), dir, inwards: s.direction === 'inwards', surface: s.surface_only === true || s.surface_only === 'true', radius: expr(s.radius, 1), half: vec(s.half_dimensions),
    normal: typeof s.plane_normal === 'string' ? vec(PLANES[s.plane_normal.toLowerCase()] ?? PLANES.y) : vec(s.plane_normal, [0, 1, 0]),
  };
  // Partícula
  const sp = get('particle_initial_speed'), spin = o('particle_initial_spin'), pl = o('particle_lifetime_expression'), dy = o('particle_motion_dynamic'), pa = o('particle_motion_parametric'), co = o('particle_motion_collision');
  fx.speed = Array.isArray(sp) ? { vec: vec(sp) } : { num: expr(sp) };
  fx.spin = { rotation: expr(spin.rotation), rate: expr(spin.rotation_rate) };
  fx.plife = has('particle_lifetime_expression') ? { max: pl.max_lifetime !== undefined ? expr(pl.max_lifetime) : null, end: expr(pl.expiration_expression) } : null;
  fx.dynamic = has('particle_motion_dynamic') ? { acc: vec(dy.linear_acceleration), drag: expr(dy.linear_drag_coefficient), spin: expr(dy.rotation_acceleration), spinDrag: expr(dy.rotation_drag_coefficient) } : null;
  fx.parametric = has('particle_motion_parametric') ? { pos: pa.relative_position !== undefined ? vec(pa.relative_position) : null, dir: pa.direction !== undefined ? vec(pa.direction) : null, rot: pa.rotation !== undefined ? expr(pa.rotation) : null } : null;
  fx.collision = has('particle_motion_collision') ? { on: expr(co.enabled, 1), drag: num(co.collision_drag), bounce: num(co.coefficient_of_restitution), radius: Math.min(0.5, Math.max(0, num(co.collision_radius))), expire: !!co.expire_on_contact, events: (Array.isArray(co.events) ? co.events : co.events ? [co.events] : []).map((x) => [names(x?.event), num(x?.min_speed ?? 2)]) } : null;
  const pi = o('particle_initialization');
  fx.perUpdate = pi.per_update_expression !== undefined ? expr(pi.per_update_expression) : null;
  fx.perRender = pi.per_render_expression !== undefined ? expr(pi.per_render_expression) : null;
  const pe = o('particle_lifetime_events');
  fx.particleEvents = { creation: names(pe.creation_event), expiration: names(pe.expiration_event), timeline: timeline(pe.timeline) };
  const blocks = (k) => (Array.isArray(get(k)) ? get(k).map((x) => String(x).replace(/^minecraft:/, '')) : null);
  fx.inBlocks = blocks('particle_expire_if_in_blocks'); fx.notInBlocks = blocks('particle_expire_if_not_in_blocks');
  const kp = get('particle_kill_plane');
  fx.killPlane = Array.isArray(kp) && kp.length === 4 ? kp.map(num) : null;
  // Aspecto
  const b = get('particle_appearance_billboard'), uv = obj(obj(b)?.uv), fb = obj(uv?.flipbook), bd = obj(obj(b)?.direction);
  const tw = num(uv?.texture_width) || 1, th = num(uv?.texture_height) || 1;
  fx.billboard = obj(b) ? {
    size: vec(b.size, [1, 1]), facing: String(b.facing_camera_mode ?? 'rotate_xyz'), custom: bd?.mode === 'custom_direction' || bd?.mode === 'custom' ? vec(bd.custom_direction ?? bd.direction) : null, minSpeed: num(bd?.min_speed_threshold ?? 0.01), tw, th,
    uv: !uv ? null : fb ? { base: vec(fb.base_UV, [0, 0]), size: vec(fb.size_UV, [tw, th]), step: vec(fb.step_UV, [0, 0]), fps: expr(fb.frames_per_second, 1), max: expr(fb.max_frame, 1), stretch: !!fb.stretch_to_lifetime, loop: !!fb.loop } : { at: vec(uv.uv, [0, 0]), size: vec(uv.uv_size, [tw, th]) },
  } : null;
  fx.color = compileColor(o('particle_appearance_tinting').color);
  fx.lit = has('particle_appearance_lighting');
  return fx;
}

/** Efectos que puede lanzar un efecto por medio de sus eventos. */
export function childEffects(json) {
  const out = new Set();
  const walk = (n) => { if (!n || typeof n !== 'object') return; if (typeof n.particle_effect?.effect === 'string') out.add(n.particle_effect.effect); for (const v of Object.values(n)) walk(v); };
  walk(json?.particle_effect?.events);
  return [...out];
}

// ---------- Simulación ----------
class Ctx extends MolangContext {
  constructor(sys, emitter) { super(sys.queries); this.sys = sys; this.em = emitter; this.busy = new Set(); this.noCurves = false; }
  get(name, args) {
    if (name.startsWith('temp.')) return this.sys.temps.get(name);
    const c = this.noCurves ? null : this.em.fx.curves.get(name);
    if (c && !this.busy.has(name)) { this.busy.add(name); try { return c(this); } finally { this.busy.delete(name); } }
    return super.get(name, args);
  }
  set(name, v) { if (name.startsWith('temp.')) this.sys.temps.set(name, v); else super.set(name, v); }
}

class Emitter {
  constructor(sys, fx, { pos = [0, 0, 0], parent = null, pre = null, single = null, rot = null } = {}) {
    this.sys = sys; this.fx = fx; this.parent = parent; this.pos = [...pos]; this.particles = []; this.age = 0; this.travel = 0; this.dead = false; this.stopped = false; this.wait = 0; this.loops = 0; this.single = single; this.rot = rot ?? parent?.rot ?? null;
    this.ctx = new Ctx(sys, this);
    // Valores que en el juego entrega un script o una animación al efecto principal
    if (!parent && !pre && fx === sys.fx) for (const [k, v] of sys.given) this.ctx.vars.set(k, v);
    this.startLoop();
    // La creación se ejecuta antes que la expresión del evento que lo lanzó, y sin curvas
    this.ctx.noCurves = true; fx.init(this.ctx); this.ctx.noCurves = false;
    if (pre) expr(pre)(this.ctx);
    if (single) { this.stopped = true; this.spawn(single.velocity); return; }
    this.measure();
    this.fire(fx.emitterEvents.creation);
    this.on = fx.life.type !== 'expression' || !!fx.life.on(this.ctx);
    if (this.on) this.burst();
  }
  startLoop() {
    const v = this.ctx.vars;
    this.age = 0; this.wait = 0; this.next = 0; this.asleep = false; this.loops++;
    v.set('variable.emitter_age', 0); v.set('variable.entity_scale', 1);
    for (let i = 1; i < 5; i++) v.set('variable.emitter_random_' + i, this.sys.random());
  }
  measure() { const l = this.fx.life; this.active = l.active ? Math.max(0, l.active(this.ctx)) : 0; this.sleep = l.sleep ? Math.max(0, l.sleep(this.ctx)) : 0; this.ctx.vars.set('variable.emitter_lifetime', this.active); this.max = this.fx.rate.max ? this.fx.rate.max(this.ctx) : Infinity; }
  burst() { const r = this.fx.rate; if (r.type === 'instant') { const n = Math.min(MAX_PER_EMITTER, Math.floor(r.count(this.ctx) + 1e-6)); for (let i = 0; i < n; i++) this.spawn(); } }
  bind(p) {
    const v = this.ctx.vars;
    v.set('variable.particle_age', p.age); v.set('variable.particle_lifetime', p.life === Infinity ? 0 : p.life);
    for (let i = 0; i < 4; i++) v.set('variable.particle_random_' + (i + 1), p.rnd[i]);
  }
  spawn(inherit) {
    if (this.particles.length >= MAX_PER_EMITTER) return;
    const { fx, ctx } = this, s = fx.shape, rnd = this.sys.random, turned = this.rot && !(fx.local.position && fx.local.rotation) ? this.rot : null;
    const p = { age: 0, life: Infinity, rnd: [rnd(), rnd(), rnd(), rnd()], pos: null, vel: null, rot: 0, spin: 0, next: 0, size: [0, 0], color: [1, 1, 1, 1], uv: [0, 0, 1, 1], dir: [0, 0, 0], origin: [...this.pos], frame: turned, seq: this.sys.seq++ };
    this.bind(p);
    const r = fx.plife ? (fx.plife.max ? fx.plife.max(ctx) : Infinity) : 0;
    p.life = r;
    ctx.vars.set('variable.particle_lifetime', r === Infinity ? 0 : r);
    let at = [0, 0, 0], out = [0, 0, 0];
    if (s.type === 'sphere') { const d = randomDir(rnd), k = s.radius(ctx) * (s.surface ? 1 : rnd()); at = d.map((x) => x * k); out = d; }
    else if (s.type === 'box' || s.type === 'entity_aabb') {
      const half = s.type === 'box' ? s.half(ctx) : this.sys.aabb;
      at = half.map((h) => (rnd() * 2 - 1) * h);
      if (s.surface) { const [x, y, z] = half.map(Math.abs), f = rnd() * (y * z + x * z + x * y), i = f < y * z ? 0 : f < y * z + x * z ? 1 : 2; at[i] = rnd() < 0.5 ? -half[i] : half[i]; }
      out = norm(at);
      if (s.type === 'entity_aabb') at[1] += half[1];
    } else if (s.type === 'disc') {
      const n = norm(s.normal(ctx)), a = norm(Math.abs(n[1]) < 0.99 ? [n[2], 0, -n[0]] : [1, 0, 0]), b = cross(n, a), t = rnd() * Math.PI * 2, k = s.radius(ctx) * (s.surface ? 1 : rnd());
      out = a.map((x, i) => x * Math.cos(t) + b[i] * Math.sin(t)); at = out.map((x) => x * k);
    }
    const off = s.offset(ctx);
    const custom = s.type === 'point' || s.type === 'custom' || s.dir;
    let d = custom ? norm(s.dir ? s.dir(ctx) : [0, 0, 0]) : s.inwards ? out.map((x) => -x) : out;
    // Sale con el giro del emisor; después solo lo sigue si «emitter_local_space» lo pide
    const spot = turn(turned, at.map((x, i) => x + off[i]));
    d = turn(turned, d);
    p.pos = spot.map((x, i) => x + (fx.local.position ? 0 : this.pos[i]));
    if (fx.speed.vec) p.vel = turn(turned, fx.speed.vec(ctx)); else { const v = fx.speed.num(ctx); p.vel = d.map((x) => x * v); }
    if (inherit) p.vel = p.vel.map((x, i) => x + inherit[i]);
    if (fx.local.velocity && !fx.local.position) p.vel = p.vel.map((x, i) => x + this.vel(i));
    p.dir = Math.hypot(...p.vel) > 1e-6 ? norm(p.vel) : d;
    p.rot = fx.spin.rotation(ctx); p.spin = fx.spin.rate(ctx);
    if (fx.parametric) this.parametric(p);
    this.particles.push(p);
    this.fire(fx.particleEvents.creation, p);
  }
  vel(i) { return this.velocity?.[i] ?? 0; }
  parametric(p) {
    const q = this.fx.parametric, { ctx } = this;
    if (q.pos) { const r = turn(p.frame, q.pos(ctx)), base = this.fx.local.position ? [0, 0, 0] : p.origin; p.pos = r.map((x, i) => x + base[i]); }
    if (q.dir) { const d = turn(p.frame, q.dir(ctx)); if (Math.hypot(...d) > 1e-6) p.dir = norm(d); }
    if (q.rot) p.rot = q.rot(ctx);
  }
  /** Giro que llevan ahora las partículas que van pegadas al emisor. */
  get spin() { return this.rot && this.fx.local.position && this.fx.local.rotation ? this.rot : null; }
  world(p) { return this.fx.local.position ? turn(this.spin, p.pos).map((x, i) => x + this.pos[i]) : p.pos; }
  facing(p) { return turn(this.spin, p.dir); }

  step(dt) {
    const { fx, ctx, sys } = this, v = ctx.vars;
    if (this.parent && !this.parent.gone) { this.pos = [...this.parent.pos]; this.rot = this.parent.rot; }
    if (!this.stopped) {
      const l = fx.life;
      this.age += dt;
      v.set('variable.emitter_age', this.age);
      fx.update(ctx);
      this.fireTimeline(fx.emitterEvents.timeline, this, this.age);
      if (this.moved) for (const [d, e] of fx.emitterEvents.looping) if (Math.floor(this.travel / d) > Math.floor((this.travel - this.moved) / d)) this.fire(e);
      if (this.moved) for (const [d, e] of fx.emitterEvents.travel) if (this.travel >= d && this.travel - this.moved < d) this.fire(e);
      let emit = true;
      if (l.type === 'expression') {
        emit = !!l.on(ctx);
        if (emit && !this.on) this.burst();
        this.on = emit;
        if (l.end(ctx)) this.stop();
      } else if (this.age >= this.active) {
        emit = false;
        if (l.type === 'once' || (this.isMain && this.sys.lap)) this.stop();
        else if (!this.asleep) { this.asleep = true; this.fire(fx.emitterEvents.expiration); }
        if (l.type === 'looping' && !this.stopped && this.age >= this.active + this.sleep) { this.startLoop(); this.measure(); this.fire(fx.emitterEvents.creation); this.burst(); emit = true; }
      }
      if (emit && !this.stopped && fx.rate.type !== 'instant') {
        // «manual»: en el juego decide el propio juego cuándo salen; aquí se simulan 8 por segundo
        this.wait += dt * (fx.rate.type === 'manual' ? 8 : Math.min(60000, Math.max(0, fx.rate.rate(ctx))));
        const cap = Math.min(MAX_PER_EMITTER, this.max);
        for (; this.wait >= 1; this.wait--) if (this.particles.length < cap) this.spawn();
      }
    }
    for (const p of this.particles) {
      p.age += dt;
      this.bind(p);
      if (fx.perUpdate) fx.perUpdate(ctx);
      const before = p.pos, from = fx.collision ? this.world(p) : null;
      this.move(p, dt, from);
      this.fireTimeline(fx.particleEvents.timeline, p, p.age, p);
      if (!p.dead && (p.age >= p.life || (fx.plife?.end(ctx)))) p.dead = true;
      if (!p.dead && fx.killPlane) { const [a, b, c, d] = fx.killPlane, o = fx.local.position ? [0, 0, 0] : p.origin, f = (q) => a * (q[0] - o[0]) + b * (q[1] - o[1]) + c * (q[2] - o[2]) + d; if (f(before) * f(p.pos) < 0) p.dead = true; }
      if (!p.dead && (fx.inBlocks || fx.notInBlocks)) { const k = sys.blockAt(this.world(p), fx); if (fx.inBlocks?.includes(k) || (fx.notInBlocks?.length && !fx.notInBlocks.includes(k))) p.dead = true; }
      if (p.dead) this.fire(fx.particleEvents.expiration, p);
    }
    this.particles = this.particles.filter((p) => !p.dead);
    if (this.stopped && !this.particles.length) this.dead = true;
  }
  stop() { if (this.stopped) return; this.stopped = true; this.fire(this.fx.emitterEvents.expiration); }

  move(p, dt, from) {
    const { fx, ctx } = this;
    if (fx.parametric && (fx.parametric.pos || !fx.dynamic)) {
      this.parametric(p);
      if (!fx.parametric.pos) p.pos = p.pos.map((x, i) => x + p.vel[i] * dt);
      if (!fx.parametric.rot) p.rot += p.spin * dt;
      return;
    }
    if (fx.dynamic) {
      const a = fx.dynamic.acc(ctx), k = fx.dynamic.drag(ctx);
      p.vel = p.vel.map((v, i) => { const n = v + (a[i] - k * v) * dt; return k > 0 && !a[i] && n * v < 0 ? 0 : n; });
      const sd = fx.dynamic.spinDrag(ctx), sn = p.spin + (fx.dynamic.spin(ctx) - sd * p.spin) * dt;
      p.spin = sn;
    }
    if (fx.parametric) this.parametric(p); else p.rot += p.spin * dt;
    p.pos = p.pos.map((x, i) => x + p.vel[i] * dt);
    const c = fx.collision;
    if (c && this.sys.solids.length && c.on(ctx) && this.collide(p, dt, from ?? this.world(p))) return;
    if (!fx.parametric?.dir && Math.hypot(...p.vel) > (fx.billboard?.minSpeed ?? 0.01)) p.dir = norm(p.vel);
  }
  /** Choque con los bloques de la escena, en el mundo. Devuelve true si la partícula acaba ahí. */
  collide(p, dt, from) {
    const { fx } = this, c = fx.collision, r = c.radius, at = this.world(p), v = turn(this.spin, p.vel);
    let hit = false;
    for (const b of this.sys.solids) {
      const lo = b.min.map((x) => x - r), hi = b.max.map((x) => x + r);
      if (at.some((x, i) => x < lo[i] || x > hi[i])) continue;
      // La cara por la que entró; si ya estaba dentro, la más cercana
      let k = -1, side = 1, best = -Infinity;
      for (let i = 0; i < 3; i++) for (const s of [1, -1]) { const wall = s > 0 ? hi[i] : lo[i]; if (s * (from[i] - wall) < 0) continue; const d = from[i] - at[i], when = d ? (from[i] - wall) / d : 0; if (when > best) { best = when; k = i; side = s; } }
      if (k < 0) { best = Infinity; for (let i = 0; i < 3; i++) for (const s of [1, -1]) { const d = Math.abs((s > 0 ? hi[i] : lo[i]) - at[i]); if (d < best) { best = d; k = i; side = s; } } }
      if (v[k] * side > 0) continue; // se está yendo
      const speed = Math.hypot(...v);
      at[k] = side > 0 ? hi[k] : lo[k]; hit = true;
      this.place(p, at);
      for (const [e, min] of c.events) if (speed >= min) this.fire(e, p);
      if (c.expire) { p.dead = true; return true; }
      v[k] = -v[k] * c.bounce;
      if (Math.abs(v[k]) < 0.02) v[k] = 0;
      const o = [0, 1, 2].filter((i) => i !== k), s = Math.hypot(v[o[0]], v[o[1]]);
      if (s && c.drag) { const n = Math.max(0, s - c.drag * dt) / s; for (const i of o) v[i] *= n; }
    }
    if (hit) p.vel = back(this.spin, v);
    return false;
  }
  /** Pone una partícula en un punto del mundo. */
  place(p, at) { p.pos = this.fx.local.position ? back(this.spin, at.map((x, i) => x - this.pos[i])) : [...at]; }

  /** Calcula tamaño, textura y color de cada partícula, después de moverlas todas. */
  prepare() {
    const { fx, ctx } = this, b = fx.billboard;
    if (!b) return;
    for (const p of this.particles) {
      this.bind(p);
      if (fx.perRender) fx.perRender(ctx);
      p.size = b.size(ctx);
      if (b.custom) p.dir = norm(b.custom(ctx));
      p.color = fx.color(ctx);
      const u = b.uv;
      if (!u) p.uv = [0, 0, 1, 1];
      else if (u.at) { const [x, y] = u.at(ctx), [w, h] = u.size(ctx); p.uv = [x / b.tw, y / b.th, (x + w) / b.tw, (y + h) / b.th]; }
      else {
        const max = Math.max(1, Math.floor(u.max(ctx))), n = u.stretch && p.life !== Infinity ? (p.age / (p.life || 1)) * max : p.age * u.fps(ctx);
        const f = u.loop && !u.stretch ? Math.floor(n) % max : Math.min(max - 1, Math.floor(n));
        const [x, y] = u.base(ctx), [w, h] = u.size(ctx), [sx, sy] = u.step(ctx), X = x + sx * f, Y = y + sy * f;
        p.uv = [X / b.tw, Y / b.th, (X + w) / b.tw, (Y + h) / b.th];
      }
    }
  }

  fireTimeline(list, o, t, p) { while (o.next < list.length && list[o.next][0] <= t) this.fire(list[o.next++][1], p); }
  fire(list, p) { for (const n of list) if (Object.hasOwn(this.fx.events, n)) { this.sys.onEvent?.(n, this, p); this.node(this.fx.events[n], p, 0); } }
  node(n, p, depth) {
    if (!obj(n) || depth > 12) return;
    // Un nodo con pasos o azar ejecuta solo eso
    if (Array.isArray(n.sequence)) { for (const x of n.sequence) this.node(x, p, depth + 1); return; }
    if (Array.isArray(n.randomize)) {
      const w = n.randomize.map((x) => Math.max(0, num(x?.weight ?? 1))), sum = w.reduce((a, b) => a + b, 0);
      let r = this.sys.random() * sum;
      const i = w.findIndex((x) => x > 0 && (r -= x) < 0);
      if (i >= 0) this.node(n.randomize[i], p, depth + 1);
      return;
    }
    const e = obj(n.particle_effect);
    if (e && typeof e.effect === 'string') this.sys.launch(e, this, p);
    if (typeof n.sound_effect?.event_name === 'string') this.sys.onSound?.(n.sound_effect.event_name);
    if (n.expression !== undefined) expr(n.expression)(this.ctx);
    if (typeof n.log === 'string') this.sys.onLog?.(n.log, this);
  }
}

/** Lleva un vector del emisor al mundo, y al revés. R son sus tres ejes. */
const turn = (R, v) => (R ? [0, 1, 2].map((i) => R[0][i] * v[0] + R[1][i] * v[1] + R[2][i] * v[2]) : v);
const back = (R, v) => (R ? R.map((a) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) : v);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function randomDir(rnd) { const z = rnd() * 2 - 1, t = rnd() * Math.PI * 2, r = Math.sqrt(1 - z * z); return [r * Math.cos(t), z, r * Math.sin(t)]; }

/** Un efecto en marcha con todos los que lanza por eventos. */
export class ParticleSystem {
  /** @param {(id:string)=>object|null} resolve efecto compilado a partir de su identificador */
  constructor(resolve = () => null) {
    this.resolve = resolve; this.temps = new Map(); this.emitters = []; this.seq = 0; this.fx = null; this.depth = 0; this.given = new Map();
    this.ground = true; this.random = () => Math.random(); this.blocks = []; this.rot = null; this.aabb = [0.3, 0.9, 0.3]; this.block = null; this.repeat = true; this.lap = false; this.origin = [0, 0, 0]; this.path = 'still'; this.pathSpeed = 1; this.time = 0; this.pause = 0;
    this.queries = { life_time: 0, delta_time: 0, frame_alpha: 1, is_alive: 1, ground_speed: 0 };
  }
  get count() { return this.emitters.reduce((a, e) => a + e.particles.length, 0); }
  /** Cajas contra las que se choca: los bloques de la escena y el suelo. */
  get solids() { if (this._for !== this.blocks || this._ground !== this.ground) { this._for = this.blocks; this._ground = this.ground; this._solids = [...this.blocks.filter((b) => !b.liquid), ...(this.ground ? [FLOOR] : [])]; } return this._solids; }
  get main() { return this.emitters.find((e) => e.isMain) ?? null; }
  /** Cambia el efecto sin reiniciar: los emisores vivos siguen con los valores nuevos. */
  setEffect(fx) {
    const old = this.fx;
    this.fx = fx;
    if (!fx) { this.emitters = []; return; }
    for (const e of this.emitters) if (e.fx === old) { e.fx = fx; if (e.isMain && !e.stopped) { e.measure(); e.next = 0; while (e.next < fx.emitterEvents.timeline.length && fx.emitterEvents.timeline[e.next][0] <= e.age) e.next++; } }
    if (!old) this.restart();
  }
  restart() { withRandom(this.random, () => this.restartNow()); }
  restartNow() { this.emitters = []; this.temps.clear(); this.time = 0; this.pause = 0; if (this.fx) this.start(); }
  start() { const e = new Emitter(this, this.fx, { pos: this.at(this.time), rot: this.rot }); e.isMain = true; this.emitters.push(e); }
  at(t) {
    const [x, y, z] = this.origin, s = t * this.pathSpeed;
    if (this.path === 'circle') return [x + Math.cos(s * 1.5) * 1.5, y, z + Math.sin(s * 1.5) * 1.5];
    if (this.path === 'line') return [x + Math.sin(s) * 2.5, y, z];
    if (this.path === 'jump') return [x, y + Math.abs(Math.sin(s * 2)) * 1.5, z];
    return [x, y, z];
  }
  blockAt(p, fx) { const b = this.blocks.find((q) => p.every((x, i) => x >= q.min[i] && x <= q.max[i])); if (b) return b.id; if (this.blocks.some((q) => q.liquid)) return p[1] < 0 && this.ground ? 'grass_block' : 'air'; return p[1] < 0 && this.ground ? 'grass_block' : this.block ?? (fx.notInBlocks?.length && !fx.notInBlocks.includes('air') ? fx.notInBlocks[0] : 'air'); }
  launch(e, from, p) {
    // Un efecto puede lanzarse a sí mismo: se limita la cadena y el total
    if (this.emitters.length >= MAX_EMITTERS || this.depth > 8) return;
    const fx = this.resolve(e.effect);
    if (!fx) return;
    this.depth++;
    const pos = p ? from.world(p) : from.pos, one = e.type === 'particle' || e.type === 'particle_with_velocity';
    try { this.emitters.push(new Emitter(this, fx, { pos, parent: e.type === 'emitter_bound' ? from : null, pre: e.pre_effect_expression, single: one ? { velocity: e.type === 'particle_with_velocity' && p ? p.vel : null } : null })); } finally { this.depth--; }
  }
  step(dt) { withRandom(this.random, () => this.stepNow(dt)); }
  stepNow(dt) {
    if (!this.fx || dt <= 0) return;
    this.time += dt;
    const m = this.main;
    if (m) { const to = this.at(this.time), d = to.map((x, i) => x - m.pos[i]); m.moved = Math.hypot(...d); m.travel += m.moved; m.velocity = d.map((x) => x / dt); m.pos = to; m.rot = this.rot; }
    for (const e of [...this.emitters]) e.step(dt);
    for (const e of this.emitters) if (e.dead) e.gone = true;
    this.emitters = this.emitters.filter((e) => !e.dead);
    if (!this.main && this.repeat && !this.emitters.length) { this.pause += dt; if (this.pause > 0.5) { this.pause = 0; this.start(); } }
  }
  /** Avanza t segundos en pasos cortos y constantes. */
  advance(t) { for (const h = 1 / 60; t > 1e-6; t -= h) this.step(Math.min(h, t)); }
  prepare() { for (const e of this.emitters) e.prepare(); }
  /** Vuelve a empezar y llega al segundo t con la misma tirada. */
  seek(t, random) { this.random = random; this.restart(); for (let n = Math.round(t * 60); n > 0; n--) this.step(1 / 60); }
}

// ---------- Orientación ----------
/**
 * Ejes X e Y del cartel en el mundo según facing_camera_mode. axes: giro del emisor.
 * @param {{right:number[],up:number[],back:number[],pos:number[]}} cam ejes de la cámara (back apunta hacia quien mira)
 */
export function billboardAxes(mode, pos, dir, rot, cam, axes = null) {
  let x, y;
  const to = norm(cam.pos.map((c, i) => c - pos[i])), flat = (v) => { const f = norm([v[0], 0, v[2]]); return f[0] || f[2] ? f : [0, 0, 1]; }, up = [0, 1, 0];
  const upright = (n) => { const a = cross(up, n), l = Math.hypot(...a); return l > 1e-5 ? a.map((v) => v / l) : [1, 0, 0]; };
  const d = Math.hypot(...dir) > 1e-6 ? dir : up;
  switch (mode) {
    case 'lookat_xyz': x = upright(to); y = cross(to, x); break;
    case 'rotate_y': { const n = flat(cam.back); y = up; x = cross(up, n); break; }
    case 'lookat_y': { const n = flat(to); y = up; x = cross(up, n); break; }
    case 'lookat_direction': { y = d; const a = cross(d, to), l = Math.hypot(...a); x = l > 1e-5 ? a.map((v) => v / l) : upright(d); break; }
    case 'direction_x': { x = d; const z = upright(d); y = cross(z, d).map((v) => -v); if (y[1] < 0) y = y.map((v) => -v); break; }
    case 'direction_y': { y = d; x = upright(d); break; }
    case 'direction_z': { x = upright(d); y = cross(d, x); break; }
    case 'emitter_transform_xy': x = turn(axes, [1, 0, 0]); y = turn(axes, [0, 1, 0]); break;
    case 'emitter_transform_xz': x = turn(axes, [1, 0, 0]); y = turn(axes, [0, 0, -1]); break;
    case 'emitter_transform_yz': x = turn(axes, [0, 0, 1]); y = turn(axes, [0, 1, 0]); break;
    default: x = cam.right; y = cam.up;
  }
  if (rot) { const c = Math.cos(rot * D), s = Math.sin(rot * D); return [x.map((v, i) => v * c + y[i] * s), y.map((v, i) => v * c - x[i] * s)]; }
  return [x, y];
}
