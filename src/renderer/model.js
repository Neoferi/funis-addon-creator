/**
 * Geometría de Bedrock a mallas y reproducción de animaciones.
 * Convención: igual que Blockbench, se refleja X (posición -x; rotación -x, -y, +z; orden ZYX).
 */
import { THREE } from './scene.js';
import { compileMolang, ease } from '../shared/molang.js';
import { faceUv, flatAt } from '../shared/geo.js';
import { shortBlend } from '../shared/anim.js';

const D = Math.PI / 180;
const v3 = (a, d = 0) => (Array.isArray(a) ? [+a[0] || 0, +a[1] || 0, +a[2] || 0] : [d, d, d]);
export const SHADE = { up: 1, down: 0.55, north: 0.82, south: 0.82, east: 0.68, west: 0.68 };

const CORNERS = {
  east: [[1, 1, 1], [1, 1, 0], [1, 0, 1], [1, 0, 0]], west: [[0, 1, 0], [0, 1, 1], [0, 0, 0], [0, 0, 1]], up: [[0, 1, 0], [1, 1, 0], [0, 1, 1], [1, 1, 1]],
  down: [[0, 0, 1], [1, 0, 1], [0, 0, 0], [1, 0, 0]], south: [[0, 1, 1], [1, 1, 1], [0, 0, 1], [1, 0, 1]], north: [[1, 1, 0], [0, 1, 0], [1, 0, 0], [0, 0, 0]],
};

/**
 * Caras de un cubo en píxeles, ya reflejadas y con su rotación aplicada.
 * @returns {{p:number[][], uv:number[][], face:string, mat?:string}[]}
 */
export function cubeQuads(cube, bone, tw, th) {
  const o = v3(cube.origin), s = v3(cube.size), inf = +(cube.inflate ?? bone.inflate) || 0;
  const uvs = faceUv(cube, s, cube.mirror ?? bone.mirror ?? false);
  const a = [-(o[0] + s[0]) - inf, o[1] - inf, o[2] - inf], b = [-o[0] + inf, o[1] + s[1] + inf, o[2] + s[2] + inf];
  let m = null, pv = null;
  if (Array.isArray(cube.rotation) && cube.rotation.some(Number)) {
    const r = v3(cube.rotation);
    pv = cube.pivot ? v3(cube.pivot) : [o[0] + s[0] / 2, o[1] + s[1] / 2, o[2] + s[2] / 2];
    pv = [-pv[0], pv[1], pv[2]];
    m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-r[0] * D, -r[1] * D, r[2] * D, 'ZYX'));
  }
  const out = [], t = new THREE.Vector3();
  for (const [face, { r, mat, rot }] of Object.entries(uvs)) {
    if (r[0] === r[2] || r[1] === r[3]) continue;
    const p = CORNERS[face].map((c) => {
      const q = [c[0] ? b[0] : a[0], c[1] ? b[1] : a[1], c[2] ? b[2] : a[2]];
      if (!m) return q;
      t.set(q[0] - pv[0], q[1] - pv[1], q[2] - pv[2]).applyMatrix4(m);
      return [t.x + pv[0], t.y + pv[1], t.z + pv[2]];
    });
    let uv = [[r[0] / tw, r[1] / th], [r[2] / tw, r[1] / th], [r[0] / tw, r[3] / th], [r[2] / tw, r[3] / th]];
    for (let k = 0; k < ((rot / 90) & 3); k++) uv = [uv[2], uv[0], uv[3], uv[1]];
    out.push({ p, uv, face, mat });
  }
  return out;
}

/** Construye el árbol de huesos. Las unidades finales son bloques (16 px). */
/** skip(hueso, cubo) dice qué no se dibuja; sin cubo pregunta por la malla del propio hueso. */
export function buildModel(geo, material, skip = null) {
  const group = new THREE.Group(), bones = new Map();
  const mats = Array.isArray(material) ? material : [material];
  for (const b of geo.bones) {
    if (!b || typeof b.name !== 'string') continue;
    const node = new THREE.Group();
    node.name = b.name;
    node.rotation.order = 'ZYX';
    const pivot = v3(b.pivot);
    const quads = b.neverRender ? [] : (Array.isArray(b.cubes) ? b.cubes : []).flatMap((c, i) => (c && !skip?.(b.name, i) ? cubeQuads(c, b, geo.tw, geo.th).map((q) => { q.cube = i; return q; }) : []));
    const poly = skip?.(b.name, null) ? [] : polyQuads(b.poly_mesh, geo);
    if (quads.length || poly.length) {
      const g = quadsGeometry([...quads, ...poly], [-pivot[0], pivot[1], pivot[2]]);
      for (const m of mats) { const mesh = new THREE.Mesh(g, m); mesh.renderOrder = mats.indexOf(m); mesh.userData = { bone: b.name, quads }; node.add(mesh); }
    }
    bones.set(b.name.toLowerCase(), { node, pivot: [-pivot[0], pivot[1], pivot[2]], rot: v3(b.rotation ?? b.bind_pose_rotation), parent: typeof b.parent === 'string' ? b.parent.toLowerCase() : null });
  }
  for (const [name, b] of bones) {
    // Evita ciclos de padres mal escritos
    const seen = new Set([name]);
    let p = b.parent;
    while (p && bones.has(p) && !seen.has(p)) { seen.add(p); p = bones.get(p).parent; }
    const parent = b.parent && b.parent !== name && !(p && seen.has(p)) ? bones.get(b.parent) : null;
    (parent?.node ?? group).add(b.node);
    b.base = parent ? b.pivot.map((x, i) => x - parent.pivot[i]) : b.pivot;
    resetBone(b);
  }
  group.scale.setScalar(1 / 16);
  return { group, bones };
}
/** Pone al día solo la textura de unos cubos, sin volver a crear el modelo. pieces: hueso → números de cubo. */
export function refreshUv(meshes, geo, pieces) {
  const by = new Map(geo.bones.map((b) => [b.name, b])), done = new Set();
  for (const mesh of meshes) {
    const { bone, quads } = mesh.userData, set = pieces.get(bone), b = by.get(bone); if (!set || !b || done.has(mesh.geometry)) continue; done.add(mesh.geometry);
    const uv = mesh.geometry.getAttribute('uv'), now = new Map([...set].flatMap((i) => cubeQuads(b.cubes[i], b, geo.tw, geo.th).map((q) => [i + q.face, q.uv])));
    quads.forEach((q, i) => { const v = set.has(q.cube) && now.get(q.cube + q.face); if (v) { q.uv = v; for (let k = 0; k < 4; k++) uv.setXY(i * 4 + k, v[k][0], v[k][1]); } }); uv.needsUpdate = true;
  }
}
function resetBone(b) {
  b.node.position.set(...b.base);
  b.node.rotation.set(-b.rot[0] * D, -b.rot[1] * D, b.rot[2] * D);
  b.node.scale.set(1, 1, 1);
}

function polyQuads(pm, geo) {
  if (!pm || !Array.isArray(pm.polys) || !Array.isArray(pm.positions)) return [];
  const out = [];
  for (const poly of pm.polys) {
    if (!Array.isArray(poly) || poly.length < 3) continue;
    const at = (i) => { const [p, , t] = poly[Math.min(i, poly.length - 1)]; const q = v3(pm.positions[p]), uv = pm.uvs?.[t] ?? [0, 0]; return [[-q[0], q[1], q[2]], pm.normalized_uvs ? [uv[0], 1 - uv[1]] : [uv[0] / geo.tw, 1 - uv[1] / geo.th]]; };
    const [a, b, c, d] = [at(0), at(1), at(3), at(2)];
    out.push({ p: [a[0], b[0], c[0], d[0]], uv: [a[1], b[1], c[1], d[1]], face: 'north' });
  }
  return out;
}

export function quadsGeometry(quads, origin = [0, 0, 0]) {
  const n = quads.length;
  const pos = new Float32Array(n * 12), uv = new Float32Array(n * 8), col = new Float32Array(n * 12), index = new Uint32Array(n * 6);
  quads.forEach((q, i) => {
    const s = SHADE[q.face] ?? 0.8;
    for (let k = 0; k < 4; k++) {
      for (let c = 0; c < 3; c++) { pos[i * 12 + k * 3 + c] = q.p[k][c] - origin[c]; col[i * 12 + k * 3 + c] = s; }
      uv[i * 8 + k * 2] = q.uv[k][0]; uv[i * 8 + k * 2 + 1] = q.uv[k][1];
    }
    index.set([0, 2, 1, 2, 3, 1].map((x) => x + i * 4), i * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

// ---------- Animaciones ----------
const triple = (v) => {
  if (Array.isArray(v)) return [0, 1, 2].map((i) => compileMolang(v[i] ?? v[0] ?? 0));
  const f = compileMolang(v);
  return [f, f, f];
};
/** Tres valores. «this» es lo que ya vale cada eje; solo se rellena si se pide (c.withThis). */
const ev = (f, c) => (c.cur ? f.map((x, i) => { c.vars.set('this', c.cur[i]); return +x(c) || 0; }) : f.map((x) => +x(c) || 0));
function channel(v) {
  if (v == null) return null;
  if (typeof v !== 'object' || Array.isArray(v)) { const f = triple(v); return (c) => ev(f, c); }
  if (v.vector) { const f = triple(v.vector); return (c) => ev(f, c); }
  const keys = Object.entries(v).filter(([t]) => Number.isFinite(parseFloat(t))).map(([t, k]) => {
    const o = k && typeof k === 'object' && !Array.isArray(k);
    const pre = o ? k.pre ?? k.vector ?? k.post : k, post = o ? k.post ?? k.vector ?? k.pre : k;
    const val = (x) => triple(x && typeof x === 'object' && !Array.isArray(x) ? x.vector ?? 0 : x ?? 0);
    return { t: parseFloat(t), pre: val(pre), post: val(post), smooth: o && k.lerp_mode === 'catmullrom', easing: o ? k.easing : null };
  }).sort((a, b) => a.t - b.t);
  if (!keys.length) return null;
  return (c, time) => {
    let i = 0;
    while (i < keys.length && keys[i].t <= time) i++;
    const a = keys[i - 1], b = keys[i];
    if (!a) return ev(b.pre, c);
    if (!b) return ev(a.post, c);
    let u = (time - a.t) / (b.t - a.t);
    const p1 = ev(a.post, c), p2 = ev(b.pre, c);
    if (typeof b.easing === 'string') u = ease(b.easing.replace(/([a-z])([A-Z])/g, '$1_$2'), u);
    else if (a.smooth || b.smooth) {
      const p0 = keys[i - 2] ? ev(keys[i - 2].post, c) : p1, p3 = keys[i + 1] ? ev(keys[i + 1].pre, c) : p2;
      return p1.map((_, k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * u ** 3));
    }
    return p1.map((x, k) => x + (p2[k] - x) * u);
  };
}

/** Sonidos, partículas e instrucciones de una animación, por orden de tiempo. */
export function eventsOf(def) {
  const out = [], each = (o, f) => { for (const [t, v] of Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {})) if (Number.isFinite(parseFloat(t))) for (const x of [].concat(v ?? [])) f(parseFloat(t), x); };
  each(def.sound_effects, (t, x) => x?.effect && out.push({ t, kind: 'sound', effect: x.effect, locator: x.locator }));
  each(def.particle_effects, (t, x) => x?.effect && out.push({ t, kind: 'particle', effect: x.effect, locator: x.locator, pre: x.pre_effect_script, bound: x.bind_to_actor }));
  each(def.timeline, (t, x) => typeof x === 'string' && out.push({ t, kind: 'run', code: x }));
  return out.sort((a, b) => a.t - b.t);
}
/** Las instrucciones que empiezan por / o @ son comandos y eventos: aquí no se ejecutan. */
const runLines = (list, ctx) => { for (const x of [].concat(list ?? [])) if (typeof x === 'string' && !/^\s*[/@]/.test(x)) compileMolang(x)(ctx); };
const fire = (ev, ctx) => { if (ev.kind === 'run') { runLines(ev.code, ctx); return null; } if (!ctx.fire) return null; if (ev.pre) runLines(ev.pre, ctx); return ctx.fire(ev); };

/** Animación compilada; se aplica sobre un modelo con un peso. */
export class Clip {
  constructor(def) {
    this.loop = def.loop ?? false;
    this.tracks = Object.entries(def.bones ?? {}).map(([bone, d]) => ({ bone: bone.toLowerCase(), rot: channel(d?.rotation), pos: channel(d?.position), scale: channel(d?.scale) }));
    let len = +def.animation_length || 0;
    if (!len) for (const d of Object.values(def.bones ?? {})) for (const ch of [d?.rotation, d?.position, d?.scale]) if (ch && typeof ch === 'object' && !Array.isArray(ch)) for (const k of Object.keys(ch)) len = Math.max(len, parseFloat(k) || 0);
    this.length = len;
    this.update = def.anim_time_update != null ? compileMolang(def.anim_time_update) : null;
    this.weight = def.blend_weight != null ? compileMolang(def.blend_weight) : null;
    this.startDelay = def.start_delay != null ? compileMolang(def.start_delay) : null;
    this.loopDelay = def.loop_delay != null ? compileMolang(def.loop_delay) : null;
    this.override = def.override_previous_animation === true;
    this.events = eventsOf(def);
    this.reset();
  }
  reset() { this.time = 0; this.wait = null; this.from = -1; this.over = false; }
  get finished() { return this.loop !== true && this.length > 0 && this.time >= this.length; }
  advance(dt, ctx) {
    if (this.update) { ctx.queries.anim_time = this.time; ctx.queries.delta_time = dt; this.time = +this.update(ctx) || 0; if (this.length && this.time > this.length) this.time = this.loop === true ? this.time % this.length : this.length; return; }
    if (this.wait === null) this.wait = this.startDelay ? Math.max(0, +this.startDelay(ctx) || 0) : 0;
    if (this.wait > 0) { this.wait -= dt; return; }
    if (this.finished) { this.over = !this.loop; return; } // sin bucle vuelve a la postura de reposo
    this.time += dt;
    let to = this.time;
    if (this.length && to > this.length) to = this.time = this.loop === true ? to % this.length : this.length;
    if (this.events.length) { const back = to < this.from; for (const e of this.events) if (back ? e.t > this.from || e.t <= to : e.t > this.from && e.t <= to) fire(e, ctx); }
    if (this.loop === true && to < this.from && this.loopDelay) this.wait = Math.max(0, +this.loopDelay(ctx) || 0);
    this.from = to;
  }
  /** turns: en vez de girar los huesos, suma aquí sus giros (Map de hueso a [x, y, z] en grados). */
  apply(model, ctx, w = 1, turns = null) {
    if (this.over || this.wait > 0) return;
    ctx.queries.anim_time = this.time;
    if (this.weight) w *= +this.weight(ctx) || 0;
    if (!w) return;
    for (const t of this.tracks) {
      const b = model.bones.get(t.bone);
      if (!b) continue;
      if (this.override) resetBone(b);
      if (ctx.withThis) ctx.cur = [-b.node.rotation.x / D, -b.node.rotation.y / D, b.node.rotation.z / D];
      if (t.rot && turns) { const r = t.rot(ctx, this.time), o = turns.get(b) ?? turns.set(b, [0, 0, 0]).get(b); for (let i = 0; i < 3; i++) o[i] += r[i] * w; } else if (t.rot) { const r = t.rot(ctx, this.time); b.node.rotation.x -= r[0] * D * w; b.node.rotation.y -= r[1] * D * w; b.node.rotation.z += r[2] * D * w; }
      ctx.cur = null;
      if (t.pos) { const p = t.pos(ctx, this.time); b.node.position.x -= p[0] * w; b.node.position.y += p[1] * w; b.node.position.z += p[2] * w; }
      if (t.scale) { const s = t.scale(ctx, this.time); b.node.scale.x *= 1 + (s[0] - 1) * w; b.node.scale.y *= 1 + (s[1] - 1) * w; b.node.scale.z *= 1 + (s[2] - 1) * w; }
    }
  }
}
export const resetPose = (model) => { for (const b of model.bones.values()) resetBone(b); };

/** blend_transition: segundos o curva {tiempo: peso del estado que se deja}. */
function fadeOf(b) {
  if (typeof b === 'number') return b > 0 ? [[0, 1], [b, 0]] : null;
  if (!b || typeof b !== 'object') return null;
  const l = Object.entries(b).map(([t, v]) => [parseFloat(t), +v]).filter((x) => x.every(Number.isFinite)).sort((x, y) => x[0] - y[0]);
  return l.length > 1 && l.at(-1)[0] > 0 ? l : null;
}
const level = (l, t) => { const i = l.findIndex((x) => x[0] > t); if (i < 0) return l.at(-1)[1]; if (!i) return l[0][1]; const [a, b] = [l[i - 1], l[i]]; return a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]); };

/** Máquina de estados de un controlador de animación. */
export class Controller {
  constructor(def, find) {
    this.states = def.states ?? {};
    this.find = find; this.old = null; this.live = [];
    this.enter(def.initial_state && this.states[def.initial_state] ? def.initial_state : this.states.default ? 'default' : Object.keys(this.states)[0]);
  }
  enter(name) {
    this.name = name; this.fresh = true;
    const s = this.state = this.states[name] ?? {};
    this.items = (Array.isArray(s.animations) ? s.animations : []).map((a) => {
      const [k, cond] = typeof a === 'string' ? [a, 1] : Object.entries(a ?? {})[0] ?? ['', 0];
      return { clip: this.find(k), weight: compileMolang(cond) };
    }).filter((x) => x.clip);
    this.next = (Array.isArray(s.transitions) ? s.transitions : []).map((t) => { const [k, c] = Object.entries(t ?? {})[0] ?? []; return [k, compileMolang(c)]; }).filter(([k]) => this.states[k]);
  }
  advance(dt, ctx) {
    if (this.fresh) this.begin(ctx);
    const clips = this.items.map((i) => i.clip).filter((c) => c instanceof Clip);
    ctx.queries.any_animation_finished = clips.some((c) => c.finished) ? 1 : 0;
    ctx.queries.all_animations_finished = clips.every((c) => c.finished) ? 1 : 0;
    const go = this.next.find(([, f]) => f(ctx));
    if (go) {
      runLines(this.state.on_exit, ctx);
      for (const x of this.live) ctx.stop?.(x);
      const fade = fadeOf(this.state.blend_transition);
      this.old = fade ? { items: this.items, t: 0, fade, short: this.state.blend_via_shortest_path === true } : null;
      this.enter(go[0]); this.begin(ctx);
    }
    if (this.old && (this.old.t += dt) >= this.old.fade.at(-1)[0]) this.old = null;
    for (const i of [...this.items, ...this.old?.items ?? []]) i.clip.advance(dt, ctx);
  }
  /** Al entrar en un estado: instrucciones, sonidos y partículas. */
  begin(ctx) {
    this.fresh = false;
    const s = this.state, list = (l, kind) => (Array.isArray(l) ? l : []).filter((x) => x?.effect).map((x) => fire({ kind, effect: x.effect, locator: x.locator, pre: x.pre_effect_script, bound: x.bind_to_actor }, ctx));
    runLines(s.on_entry, ctx);
    list(s.sound_effects, 'sound');
    this.live = list(s.particle_effects, 'particle').filter(Boolean);
  }
  apply(model, ctx, w = 1, turns = null) {
    const out = this.old ? level(this.old.fade, this.old.t) : 0;
    const put = (items, f, to = turns) => { if (f) for (const i of items) { const k = +i.weight(ctx) || 0; if (k) i.clip.apply(model, ctx, w * k * f, to); } };
    // Por el camino más corto: de 350° a 10° se avanza 20°, no se retroceden 340°
    if (this.old?.short) {
      const a = new Map(), b = new Map();
      put(this.old.items, out, a); put(this.items, 1 - out, b);
      for (const bone of new Set([...a.keys(), ...b.keys()])) {
        const r = shortBlend(a.get(bone), b.get(bone), out);
        if (turns) { const o = turns.get(bone) ?? turns.set(bone, [0, 0, 0]).get(bone); r.forEach((x, i) => { o[i] += x; }); } else { bone.node.rotation.x -= r[0] * D; bone.node.rotation.y -= r[1] * D; bone.node.rotation.z += r[2] * D; }
      }
      return;
    }
    if (this.old) put(this.old.items, out);
    put(this.items, 1 - out);
  }
}

/** Dibujo con un píxel de grosor. Ocupa de 0 a 1: x a la derecha, y hacia arriba. */
export function pixelGeometry(img) {
  const n = Math.max(img.width, img.height), W = img.width, H = Math.min(img.height, img.width), P = [], C = [], at = (x, y) => x >= 0 && y >= 0 && x < W && y < H && img.data[(y * W + x) * 4 + 3] > 25, z0 = 7.5 / 16, z1 = 8.5 / 16;
  const face = (a, b, c, d, rgb, k) => { for (const v of [a, b, c, a, c, d]) { P.push(...v); C.push(rgb[0] * k, rgb[1] * k, rgb[2] * k); } };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!at(x, y)) continue;
    const o = (y * W + x) * 4, rgb = [0, 1, 2].map((i) => img.data[o + i] / 255), x0 = x / n, x1 = (x + 1) / n, y1 = 1 - y / n, y0 = 1 - (y + 1) / n;
    face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], rgb, 1); face([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], rgb, 1);
    if (!at(x - 1, y)) face([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], rgb, 0.7); if (!at(x + 1, y)) face([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], rgb, 0.7);
    if (!at(x, y - 1)) face([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], rgb, 0.85); if (!at(x, y + 1)) face([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], rgb, 0.55);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return g;
}
/** «texture_meshes»: un dibujo tumbado (ancho en x, alto en z) que gira sobre su «local_pivot». */
export function textureMesh(img, def, light = [1, 1, 1], pivot) {
  // «position» va en el espacio de la entidad, no en el del hueso: se le resta su pivote
  const node = new THREE.Group(), p = flatAt(def, pivot), r = v3(def.rotation), q = v3(def.local_pivot), s = def.scale === undefined ? [1, 1, 1] : v3([].concat(def.scale).length === 1 ? Array(3).fill([].concat(def.scale)[0]) : def.scale), n = Math.max(img.width, img.height);
  const mesh = new THREE.Mesh(pixelGeometry(img), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, color: new THREE.Color(...light) }));
  node.position.set(-p[0], p[1], p[2]); node.rotation.order = 'ZYX'; node.rotation.set(-r[0] * D, -r[1] * D, r[2] * D); node.scale.set(...s);
  // Del dibujo (x, y, grosor) al modelo: x → −x, y → −z, grosor → y
  mesh.matrixAutoUpdate = false; mesh.matrix.set(-n, 0, 0, q[0], 0, 0, 16, -7.5 - q[1], 0, -n, 0, n - q[2], 0, 0, 0, 1);
  node.add(mesh);
  return node;
}
