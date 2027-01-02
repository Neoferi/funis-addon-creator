/**
 * Motor de modelado: operaciones sobre un archivo de geometría de Bedrock.
 * No depende de la interfaz: lo usan el taller 3D, el asistente, Claude y los complementos.
 * Unidades: 16 = 1 bloque. X positiva es la izquierda de la criatura, Y arriba y el frente mira a -Z.
 */
import { change, resolve as uvFaces, uvItems } from './uvmove.js';

const D = Math.PI / 180;
export const FACES = ['north', 'south', 'east', 'west', 'up', 'down'];
export const round = (n, d = 4) => { const f = 10 ** d, r = Math.round(n * f) / f; return r === 0 ? 0 : r; };
export const vec = (a, d = [0, 0, 0]) => (Array.isArray(a) ? [0, 1, 2].map((i) => (Number.isFinite(+a[i]) ? +a[i] : d[i])) : [...d]);
const rv = (a) => a.map((x) => round(x));
const isZero = (a) => !a || a.every((x) => !+x);
const bad = (m) => { throw new Error(m); };

// ---------- Archivo ----------
export function newGeo(id = 'geometry.modelo', tw = 64, th = 64) {
  return { format_version: '1.12.0', 'minecraft:geometry': [{ description: { identifier: id, texture_width: tw, texture_height: th, visible_bounds_width: 3, visible_bounds_height: 3, visible_bounds_offset: [0, 1, 0] }, bones: [] }] };
}
/** Cubos de un archivo entero, en cualquiera de los dos formatos. */
export const countCubes = (j) => (Array.isArray(j?.['minecraft:geometry']) ? j['minecraft:geometry'] : Object.values(j ?? {})).reduce((a, g) => a + (Array.isArray(g?.bones) ? g.bones.reduce((s, b) => s + (Array.isArray(b?.cubes) ? b.cubes.length : 0), 0) : 0), 0);
/** Pasa los modelos 1.8 al formato 1.12, que admite rotar cubos y UV por cara. */
export function upgrade(json) {
  if (Array.isArray(json?.['minecraft:geometry'])) return json;
  const list = [];
  for (const [k, g] of Object.entries(json ?? {})) {
    if (!k.startsWith('geometry.') || !g || typeof g !== 'object') continue;
    if (k.includes(':')) bad('Este modelo hereda de otro. Ábrelo como código o crea uno nuevo a partir de él.');
    const { texturewidth, textureheight, visible_bounds_width, visible_bounds_height, visible_bounds_offset, bones, ...rest } = g;
    list.push({ description: { identifier: k, texture_width: +texturewidth || 64, texture_height: +textureheight || 64, visible_bounds_width: visible_bounds_width ?? 3, visible_bounds_height: visible_bounds_height ?? 3, visible_bounds_offset: visible_bounds_offset ?? [0, 1, 0] }, ...rest, bones: (Array.isArray(bones) ? bones : []).map(({ bind_pose_rotation, ...b }) => (bind_pose_rotation ? { ...b, rotation: bind_pose_rotation } : b)) });
  }
  if (!list.length) bad('El archivo no contiene ningún modelo de Bedrock');
  return { format_version: '1.12.0', 'minecraft:geometry': list };
}
export function pickGeo(json, id) {
  const l = json['minecraft:geometry'].filter((g) => typeof g?.description?.identifier === 'string');
  const g = id ? l.find((x) => x.description.identifier === id) : l[0];
  if (!g) bad(id ? `No existe el modelo «${id}» en el archivo` : 'El archivo no contiene ningún modelo');
  if (!Array.isArray(g.bones)) g.bones = [];
  return g;
}
/** El juego solo une un hueso a la mano («binding») desde este formato. En los anteriores lo ignora sin avisar. */
export const BIND_FORMAT = '1.16.0';
export const bindsFrom = (version) => { const [a, b] = String(version ?? '').split('.').map(Number); return a > 1 || (a === 1 && b >= 16); };
export const needsBindFormat = (json) => Array.isArray(json?.['minecraft:geometry']) && !bindsFrom(json.format_version) && json['minecraft:geometry'].some((g) => Array.isArray(g?.bones) && g.bones.some((b) => b?.binding));
/** JSON con las listas de números en una sola línea, como los guarda Blockbench. */
export function pretty(json, tab = '\t') {
  if (needsBindFormat(json)) json = { ...json, format_version: BIND_FORMAT };
  return JSON.stringify(json, null, tab).replace(/\[\s+((?:-?[\d.eE+-]+|"(?:[^"\\]|\\.)*")(?:,\s+(?:-?[\d.eE+-]+|"(?:[^"\\]|\\.)*"))*)\s+\]/g, (m, s) => (s.length < 400 ? '[' + s.replace(/,\s+/g, ', ') + ']' : m)) + '\n';
}

// ---------- Consultas ----------
export const boneOf = (g, name) => g.bones.find((b) => b?.name?.toLowerCase() === String(name ?? '').toLowerCase());
const needBone = (g, name) => boneOf(g, name) ?? bad(`No existe el hueso «${name}»`);
export const cubesOf = (b) => (Array.isArray(b?.cubes) ? b.cubes : []);
const needCube = (g, bone, i) => cubesOf(needBone(g, bone))[i] ?? bad(`El hueso «${bone}» no tiene el cubo ${i}`);
export const childrenOf = (g, name) => g.bones.filter((b) => b.parent && b.parent.toLowerCase() === name.toLowerCase());
export function descendants(g, name, seen = new Set()) {
  if (seen.has(name.toLowerCase())) return [];
  seen.add(name.toLowerCase());
  return childrenOf(g, name).flatMap((b) => [b, ...descendants(g, b.name, seen)]);
}
export function uniqueName(g, base) {
  let n = base || 'hueso', i = 2;
  const stem = n.replace(/\d+$/, '') || n;
  while (boneOf(g, n)) n = stem + i++;
  return n;
}
/** Nombre del lado contrario: left_arm ↔ right_arm, ArmL ↔ ArmR. */
export function otherSide(name) {
  for (const [a, b] of [['left', 'right'], ['Left', 'Right'], ['LEFT', 'RIGHT'], ['izquierda', 'derecha'], ['izquierdo', 'derecho']]) {
    if (name.includes(a)) return name.replace(a, b);
    if (name.includes(b)) return name.replace(b, a);
  }
  const m = /^(.*?)([_.-]?)([lrLR])(\d*)$/.exec(name);
  if (m && (m[2] || /[a-z]$/.test(m[1]) && /[LR]/.test(m[3]))) return m[1] + m[2] + { l: 'r', r: 'l', L: 'R', R: 'L' }[m[3]] + m[4];
  return name;
}

// ---------- Matrices (espacio del archivo) ----------
export const mulM = (a, b) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6]; return o; };
export const applyM = (m, v) => [0, 1, 2].map((r) => m[r * 3] * v[0] + m[r * 3 + 1] * v[1] + m[r * 3 + 2] * v[2]);
/** Matriz de una rotación del archivo: X se aplica invertida, Y directa y Z invertida, en orden ZYX. */
export function rotM([x, y, z]) {
  const a = -x * D, b = y * D, c = -z * D, s = Math.sin, k = Math.cos;
  return mulM([k(c), -s(c), 0, s(c), k(c), 0, 0, 0, 1], mulM([k(b), 0, s(b), 0, 1, 0, -s(b), 0, k(b)], [1, 0, 0, 0, k(a), -s(a), 0, s(a), k(a)]));
}
export function eulerOf(m) {
  const b = Math.asin(Math.max(-1, Math.min(1, -m[6]))), flat = Math.abs(m[6]) > 0.99999;
  const a = flat ? 0 : Math.atan2(m[7], m[8]), c = flat ? Math.atan2(-m[1], m[4]) : Math.atan2(m[3], m[0]);
  return rv([-a / D, b / D, -c / D]);
}
export const center = (c) => { const o = vec(c.origin), s = vec(c.size); return o.map((x, i) => x + s[i] / 2); };
export function cubeCorners(c) {
  const o = vec(c.origin), s = vec(c.size), n = +c.inflate || 0, out = [];
  const m = isZero(c.rotation) ? null : rotM(vec(c.rotation)), p = c.pivot ? vec(c.pivot) : center(c);
  for (let i = 0; i < 8; i++) {
    const v = [0, 1, 2].map((k) => (i >> k & 1 ? o[k] + s[k] + n : o[k] - n));
    out.push(m ? applyM(m, v.map((x, k) => x - p[k])).map((x, k) => x + p[k]) : v);
  }
  return out;
}
/** Lleva un punto desde un hueso a la posición final del modelo en reposo. */
export function toWorld(g, bone, v) {
  for (let b = bone, i = 0; b && i < 64; b = b.parent ? boneOf(g, b.parent) : null, i++) if (!isZero(b.rotation)) { const p = vec(b.pivot); v = applyM(rotM(vec(b.rotation)), v.map((x, k) => x - p[k])).map((x, k) => x + p[k]); }
  return v;
}
/** Transformación en reposo de cada hueso, calculada una sola vez para todo el modelo. */
export function worldOf(g) {
  const by = new Map(g.bones.map((b) => [b.name?.toLowerCase(), b])), done = new Map();
  const get = (b, depth) => {
    if (done.has(b)) return done.get(b);
    const up = b.parent && depth < 64 ? by.get(b.parent.toLowerCase()) : null, p = up ? get(up, depth + 1) : null;
    let r = p;
    if (!isZero(b.rotation)) { const m = rotM(vec(b.rotation)), v = vec(b.pivot), t = applyM(m, v).map((x, i) => v[i] - x); r = p ? { m: mulM(p.m, m), t: applyM(p.m, t).map((x, i) => x + p.t[i]) } : { m, t }; }
    done.set(b, r);
    return r;
  };
  return (b) => get(b, 0);
}
export function bounds(g, bones = g.bones) {
  const a = [Infinity, Infinity, Infinity], z = [-Infinity, -Infinity, -Infinity], world = worldOf(g);
  for (const b of bones) { const w = world(b); for (const c of cubesOf(b)) for (const q of cubeCorners(c)) { const v = w ? applyM(w.m, q) : q; for (let i = 0; i < 3; i++) { const x = w ? v[i] + w.t[i] : v[i]; if (x < a[i]) a[i] = x; if (x > z[i]) z[i] = x; } } }
  return a[0] === Infinity ? null : { min: rv(a), max: rv(z), size: rv(z.map((x, i) => x - a[i])) };
}

// ---------- UV ----------
export const faceDims = (s, f) => (f === 'up' || f === 'down' ? [s[0], s[2]] : f === 'east' || f === 'west' ? [s[2], s[1]] : [s[0], s[1]]);
/** Rectángulos UV [x1,y1,x2,y2] de cada cara; x2<x1 significa reflejado. */
export function faceUv(cube, size, mirror) {
  const uv = cube.uv;
  if (uv && !Array.isArray(uv)) {
    const out = {};
    for (const f of FACES) {
      const q = uv[f];
      if (!q || !Array.isArray(q.uv)) continue;
      const s = q.uv_size ?? faceDims(size, f), r = [q.uv[0], q.uv[1], q.uv[0] + s[0], q.uv[1] + s[1]];
      out[f] = { r: f === 'up' || f === 'down' ? [r[2], r[3], r[0], r[1]] : r, mat: q.material_instance, rot: +q.uv_rotation || 0 };
    }
    return out;
  }
  const [u, v] = Array.isArray(uv) ? uv : [0, 0], [x, y, z] = size.map(Math.floor);
  const f = { east: [0, z, z, y], west: [z + x, z, z, y], up: [z + x, z, -x, -z], down: [z + x * 2, 0, -x, z], south: [z * 2 + x, z, x, y], north: [z, z, x, y] };
  if (mirror) {
    for (const k in f) { f[k][0] += f[k][2]; f[k][2] *= -1; }
    [f.east, f.west] = [f.west, f.east];
  }
  return Object.fromEntries(Object.entries(f).map(([k, [a, b, w, hh]]) => [k, { r: [u + a, v + b, u + a + w, v + b + hh] }]));
}
const isBox = (c) => !c.uv || Array.isArray(c.uv);
/** Convierte el UV de caja en UV por cara, sin mover nada en la textura. */
export function toFaceUv(c, bone) {
  if (!isBox(c)) return;
  const q = faceUv(c, vec(c.size), c.mirror ?? bone?.mirror ?? false);
  c.uv = Object.fromEntries(Object.entries(q).map(([f, { r }]) => [f, f === 'up' || f === 'down' ? { uv: [r[2], r[3]], uv_size: [r[0] - r[2], r[1] - r[3]] } : { uv: [r[0], r[1]], uv_size: [r[2] - r[0], r[3] - r[1]] }]));
  delete c.mirror;
}
/** Coloca rectángulos en una textura sin que se pisen. Crece si no caben. */
export function pack(rects, w = 16, h = w, max = 4096) {
  const list = [...rects].sort((a, b) => b.h - a.h || b.w - a.w), area = list.reduce((n, r) => n + r.w * r.h, 0), wide = Math.max(1, ...list.map((r) => r.w));
  while (w < wide || (w * h < area && w < max)) { if (w <= h) w *= 2; else h *= 2; }
  for (;;) {
    // Perfil de alturas: cada pieza va al hueco más bajo en el que cabe
    const top = new Int32Array(w);
    let ok = true;
    for (const r of list) {
      let best = Infinity, at = 0;
      for (let x = 0; x + r.w <= w;) {
        let y = 0, k = 0, last = x;
        for (; k < r.w; k++) if (top[x + k] >= y) { y = top[x + k]; last = x + k; }
        if (y < best) { best = y; at = x; }
        x = y > 0 ? last + 1 : x + 1;
        if (best === 0) break;
      }
      if (best + r.h > h) { ok = false; break; }
      r.x = at; r.y = best;
      top.fill(best + r.h, at, at + r.w);
    }
    if (ok) return { w, h };
    if (w >= max && h >= max) bad('El modelo no cabe en una textura de 4096 × 4096. Baja la densidad.');
    if (h <= w && h < max) h *= 2; else w *= 2;
  }
}
/** Reparte la textura: cada cubo (o cara) recibe su propio espacio. Los iguales comparten si se pide. */
export function autoUv(g, { mode = 'auto', density = 1, share = false, bones } = {}) {
  density = Math.min(16, Math.max(1, Math.round(+density || 1)));
  const rects = new Map(), jobs = [], want = bones?.length ? new Set(bones.map((x) => String(x).toLowerCase())) : null;
  const add = (key, w, h, put) => { let r = share && rects.get(key); if (!r) { r = { w, h }; rects.set(share ? key : key + '#' + rects.size, r); } jobs.push([r, put]); };
  for (const b of g.bones) for (const c of cubesOf(b)) {
    if (want && !want.has(b.name.toLowerCase())) bad('Para repartir la textura hay que incluir todos los huesos');
    const s = vec(c.size), whole = s.every((x) => Number.isInteger(x) && x >= 1), box = density === 1 && (mode === 'box' || (mode === 'auto' && whole));
    if (box) { const [x, y, z] = s.map((v) => Math.max(1, Math.floor(v))); add('b' + s, 2 * (x + z), y + z, (r) => { c.uv = [r.x, r.y]; }); continue; }
    delete c.mirror;
    const old = isBox(c) ? null : c.uv, uv = c.uv = {};
    for (const f of FACES) {
      const [w, h] = faceDims(s, f).map((v) => Math.max(1, Math.ceil(v * density - 1e-6)));
      if (!faceDims(s, f).every((v) => v > 0)) continue;
      add(`f${b.name}${f}${s}`, w, h, (r) => { uv[f] = { uv: [r.x, r.y], uv_size: [w, h], ...(old?.[f]?.material_instance ? { material_instance: old[f].material_instance } : {}) }; });
    }
  }
  const d = g.description, size = pack([...rects.values()], 16, 16);
  for (const [r, put] of jobs) put(r);
  d.texture_width = size.w; d.texture_height = size.h;
  return size;
}

// ---------- Espejo y transformaciones ----------
export function mirrorCube(c, axis = 0) {
  const o = vec(c.origin), s = vec(c.size), n = structuredClone(c);
  n.origin = o.map((x, i) => (i === axis ? round(-(x + s[i])) : x));
  if (c.pivot) n.pivot = vec(c.pivot).map((x, i) => (i === axis ? round(-x) : x));
  if (c.rotation) n.rotation = vec(c.rotation).map((x, i) => (i === axis ? x : round(-x)));
  if (axis === 0 && isBox(c)) { if (c.mirror) delete n.mirror; else n.mirror = true; }
  else if (!isBox(c)) {
    const [a, b] = [['east', 'west'], ['up', 'down'], ['north', 'south']][axis], u = n.uv, t = u[a];
    if (u[b]) u[a] = u[b]; else delete u[a];
    if (t) u[b] = t; else delete u[b];
    if (axis === 0) for (const q of Object.values(u)) { const sz = q.uv_size; if (sz) { q.uv = [q.uv[0] + sz[0], q.uv[1]]; q.uv_size = [-sz[0], sz[1]]; } }
  }
  return n;
}
function flipBone(b, axis) {
  if (b.pivot) b.pivot = vec(b.pivot).map((x, i) => (i === axis ? round(-x) : x));
  if (b.rotation) b.rotation = vec(b.rotation).map((x, i) => (i === axis ? x : round(-x)));
  if (Array.isArray(b.cubes)) b.cubes = b.cubes.map((c) => mirrorCube(b.mirror && c.mirror === undefined ? { ...c, mirror: true } : c, axis));
  delete b.mirror;
  for (const [k, l] of Object.entries(b.locators ?? {})) { if (Array.isArray(l)) b.locators[k] = vec(l).map((x, i) => (i === axis ? round(-x) : x)); else if (Array.isArray(l?.offset)) l.offset = vec(l.offset).map((x, i) => (i === axis ? round(-x) : x)); }
}
function moveCube(c, d) { c.origin = rv(vec(c.origin).map((x, i) => x + d[i])); if (c.pivot) c.pivot = rv(vec(c.pivot).map((x, i) => x + d[i])); }
function moveBone(b, d) {
  b.pivot = rv(vec(b.pivot).map((x, i) => x + d[i]));
  for (const c of cubesOf(b)) moveCube(c, d);
  for (const [k, l] of Object.entries(b.locators ?? {})) { if (Array.isArray(l)) b.locators[k] = rv(vec(l).map((x, i) => x + d[i])); else if (Array.isArray(l?.offset)) l.offset = rv(vec(l.offset).map((x, i) => x + d[i])); }
}

// ---------- Formas complejas hechas con cubos ----------
const AX = { x: 0, y: 1, z: 2 };
/** Cubo con centro, tamaño y rotación; el pivote queda en su centro o donde se diga. */
export function box(c, size, rotation, pivot) {
  const o = { origin: rv(c.map((x, i) => x - size[i] / 2)), size: rv(size.map((x) => Math.max(0, x))) };
  if (rotation && !isZero(rotation)) { o.pivot = rv(pivot ?? c); o.rotation = rv(rotation); }
  return o;
}
/** Rotación del archivo que gira `deg` grados alrededor de un eje, en sentido matemático. */
const spin = (axis, deg) => [0, 1, 2].map((i) => (i === axis ? (i === 1 ? deg : -deg) : 0));
/** Prisma de lados regulares: n/2 cubos cruzados, como hacen los modelos de bloques. */
function prism(c, r, len, axis, sides) {
  sides = Math.max(4, Math.min(24, Math.round(sides / 2) * 2));
  const out = [], side = 2 * r * Math.tan(Math.PI / sides), u = (axis + 1) % 3, v = (axis + 2) % 3;
  // Con 4k lados cada cubo cubre dos pares de caras; con 4k+2, uno
  for (let i = 0; i < sides / 2; i++) { const s = [0, 0, 0]; s[axis] = len - i * 0.01; s[u] = 2 * r; s[v] = side; out.push(box(c, s, spin(axis, (i * 360) / sides))); }
  return out;
}
/**
 * Cubos a lo largo de una línea de puntos: cuernos, colas, cables, tentáculos, ramas.
 * more: { widths (grosor en cada punto), round (sección de ocho lados), overlap (cuánto se pisan los tramos), closed }. out.segs dice de qué tramo es cada cubo.
 */
function strip(points, w0, w1, h0, h1, { widths = null, round: octo = false, overlap = 0, closed = false } = {}) {
  const out = [], K = Math.tan(Math.PI / 8); out.segs = []; let seg = -1;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i], b = points[i + 1], d = b.map((x, k) => x - a[k]), len = Math.hypot(...d);
    if (len < 1e-4) continue;
    const t = points.length > 2 ? i / (points.length - 2) : 0, thin = (octo || overlap) && i % 2 ? 0.02 : 0, W = widths ? (widths[i] + widths[i + 1]) / 2 : w0 + (w1 - w0) * t, w = W - thin, h = (widths ? W * (h0 / w0) : h0 + (h1 - h0) * t) - thin; seg++; // un tramo sí y otro no, un poco más fino: donde se pisan, sus caras no parpadean
    // Se alarga lo justo para que la esquina exterior de cada giro quede cerrada
    const grow = (p, q) => { if (!p || !q) return 0; const l = Math.hypot(...p) * Math.hypot(...q), an = Math.acos(Math.max(-1, Math.min(1, p.reduce((n, x, k) => n + x * q[k], 0) / l))); return Math.min(len / 2, (Math.max(w, h) / 2) * Math.tan(Math.min(an, 2) / 2)); };
    const prev = i ? a.map((x, k) => x - points[i - 1][k]) : closed ? a.map((x, k) => x - points.at(-2)[k]) : null, next = (points[i + 2] ?? (closed ? points[1] : null))?.map((x, k) => x - b[k]);
    const g0 = grow(prev, d) + (prev ? overlap / 2 : 0), g1 = grow(d, next) + (next ? overlap / 2 : 0), mid = a.map((x, k) => (x + b[k]) / 2 + (d[k] / len) * ((g1 - g0) / 2));
    const turn = [Math.asin(d[1] / len) / D, Math.atan2(d[0], d[2]) / D, 0], L = len + g0 + g1, add = (s, r) => { out.push(box(mid, s, r)); out.segs.push(seg); };
    // Ocho lados: dos cajas cruzadas y las mismas giradas 45°
    if (octo) { const lean = eulerOf(mulM(rotM(turn), rotM([0, 0, 45]))); add([w, h * K, L], turn); add([w * K, h, L - 0.01], turn); add([w, h * K, L - 0.02], lean); add([w * K, h, L - 0.03], lean); } else add([w, h, L], turn);
  }
  return out;
}
/** Curva suave que pasa por los puntos. */
export function smooth(points, per = 4) {
  if (points.length < 3 || per < 2) return points;
  const out = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b, c, d] = [points[i - 1] ?? points[i], points[i], points[i + 1], points[i + 2] ?? points[i + 1]];
    for (let k = 0; k < per; k++) { const t = k / per; out.push(b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3))); }
  }
  return [...out, points.at(-1)];
}
export const SHAPES = ['box', 'cylinder', 'cone', 'sphere', 'tube', 'ring', 'wedge', 'pyramid', 'rounded_box', 'stairs', 'curve', 'spiral', 'arch', 'gear', 'crystal', 'plate'];
/** @returns {object[]} cubos de la forma pedida */
export function shape(o) {
  const type = o.type ?? 'box', c = vec(o.center), axis = AX[o.axis ?? 'y'] ?? 1, u = (axis + 1) % 3, v = (axis + 2) % 3;
  const size = vec(o.size, [8, 8, 8]), r = +o.radius || Math.min(size[u], size[v]) / 2, len = +o.length || size[axis], sides = +o.sides || 8, steps = Math.max(1, Math.min(48, Math.round(+o.steps || 6)));
  const at = (a, b = 0, k = 0) => { const p = [...c]; p[axis] += a; p[u] += b; p[v] += k; return p; };
  const more = { round: o.round === true, overlap: Math.max(0, Math.min(16, +o.overlap || 0)) }, list = o.widths?.length ? o.widths.map((x) => { if (!(+x > 0)) bad('«widths» son grosores mayores que 0'); return +x; }) : null;
  if ((o.round || o.overlap || o.widths) && !['curve', 'spiral', 'ring'].includes(type)) bad('round, widths y overlap son para curve, spiral y ring');
  switch (type) {
    case 'box': return [box(c, size, o.rotation && vec(o.rotation))];
    case 'cylinder': return prism(c, r, len, axis, sides);
    case 'plate': { const s = [r * 2, r * 2, r * 2]; s[axis] = 0; return [box(c, s)]; }
    case 'cone': { const top = +o.radius_top || 0, out = []; for (let i = 0; i < steps; i++) { const q = r + (top - r) * ((i + 0.5) / steps); if (q > 0.05) out.push(...prism(at(-len / 2 + (len * (i + 0.5)) / steps), q, len / steps, axis, sides)); } return out; }
    case 'sphere': {
      const out = [], n = Math.max(3, steps), R = [size[0] / 2, size[1] / 2, size[2] / 2].map((x) => (+o.radius || x)), H = R[axis];
      for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (Math.PI * i) / n, b = a + Math.PI / n, y0 = Math.sin(a) * H, y1 = Math.sin(b) * H, k = Math.cos((a + b) / 2); const list = prism(at((y0 + y1) / 2), k * R[u], y1 - y0, axis, sides); out.push(...list); }
      return out;
    }
    case 'pyramid': { const out = []; for (let i = 0; i < steps; i++) { const k = 1 - i / steps, s = [...size]; s[axis] = size[axis] / steps; s[u] *= k; s[v] *= k; out.push(box(at(-size[axis] / 2 + (size[axis] * (i + 0.5)) / steps), s)); } return out; }
    case 'stairs': { const out = []; for (let i = 0; i < steps; i++) { const h = (size[1] * (i + 1)) / steps, d = size[2] / steps; out.push(box([c[0], c[1] - size[1] / 2 + h / 2, c[2] - size[2] / 2 + d * (i + 0.5)], [size[0], h, d])); } return out; }
    case 'wedge': { // rampa: sube hacia +Z
      const [w, h, d] = size, L = Math.hypot(h, d), t = Math.min(+o.thickness || Math.min(1, h / 8, d / 8), h, d), an = Math.atan2(h, d), k = 1 / L;
      const mid = [c[0], c[1] - (d * k * t) / 2, c[2] + (h * k * t) / 2], out = [box(mid, [w, t, L], [an / D, 0, 0])];
      for (let i = 1; i < steps; i++) { const z = (d * i) / steps, y = (h * z) / d - t / Math.cos(an) / 2; if (y > 0.05) out.push(box([c[0], c[1] - h / 2 + y / 2, c[2] - d / 2 + z + d / steps / 2], [w - 0.02, y, d / steps])); }
      return out;
    }
    case 'rounded_box': { // caja con aristas redondeadas: núcleo cruzado y listones a 45°
      const q = Math.min(+o.bevel || 1, ...size.map((x) => x / 2.01)), [w, h, d] = size, out = [box(c, [w - 2 * q, h, d - 2 * q]), box(c, [w, h - 2 * q, d - 2 * q]), box(c, [w - 2 * q, h - 2 * q, d])], s = q * Math.SQRT2;
      for (const [a, L] of [[0, w], [1, h], [2, d]]) { const m = (a + 1) % 3, n = (a + 2) % 3; for (const i of [-1, 1]) for (const j of [-1, 1]) { const p = [...c], z = [s, s, s]; p[m] += i * (size[m] / 2 - q); p[n] += j * (size[n] / 2 - q); z[a] = L - 2 * q - 0.02; out.push(box(p, z, spin(a, 45))); } }
      return out;
    }
    case 'tube': case 'ring': case 'arch': {
      if (type === 'ring' && (more.round || more.overlap || list || o.groups)) { // anillo como una curva cerrada, hecho en horizontal y girado a su eje
        const n = Math.max(3, Math.min(64, Math.round(sides))), t = +o.thickness || 1, w = Array.from({ length: n + 1 }, (_, i) => { if (!list) return t; const p = ((i % n) / n) * list.length, k = Math.floor(p); return list[k] + (list[(k + 1) % list.length] - list[k]) * (p - k); });
        const pts = w.map((_, i) => { const a = ((i % n) / n) * 2 * Math.PI, q = r - (list ? 0 : t / 2); return [Math.sin(a) * q, 0, Math.cos(a) * q]; }), got = strip(pts, t, t, more.round ? t : +o.length || t, more.round ? t : +o.length || t, { ...more, widths: list ? w : null, closed: true }), m = rotM(axis === 0 ? [0, 0, 90] : axis === 2 ? [90, 0, 0] : [0, 0, 0]);
        return Object.assign(got.map((q) => box(applyM(m, center(q)).map((x, i) => x + c[i]), q.size, eulerOf(mulM(m, rotM(vec(q.rotation)))))), { segs: got.segs });
      }
      const n = Math.max(3, Math.min(48, Math.round(sides))), t = +o.thickness || 1, arc = type === 'arch' ? +o.arc || 180 : 360, from = +o.start || 0, m = type === 'arch' ? Math.max(1, Math.round((n * arc) / 360)) : n, step = arc / m, mid = r - t / 2, tan = 2 * r * Math.tan((step * D) / 2), depth = type === 'tube' ? len : +o.length || t, out = [];
      for (let i = 0; i < m; i++) { const a = from + step * (i + 0.5), s = [0, 0, 0]; s[axis] = depth - (i % 2) * 0.01; s[u] = t; s[v] = tan; out.push(box(at(0, Math.cos(a * D) * mid, Math.sin(a * D) * mid), s, spin(axis, a))); }
      return out;
    }
    case 'gear': { const n = Math.max(4, Math.min(32, Math.round(+o.teeth || 8))), t = +o.thickness || r / 4, out = prism(c, r - t, len, axis, Math.max(8, sides)); for (let i = 0; i < n; i++) { const a = (360 * i) / n, s = [0, 0, 0]; s[axis] = len; s[u] = t * 1.6; s[v] = ((2 * Math.PI * r) / n) * 0.5; out.push(box(at(0, Math.cos(a * D) * (r - t * 0.7), Math.sin(a * D) * (r - t * 0.7)), s, spin(axis, a))); } return out; }
    case 'crystal': { const w = r * 1.4, h = len, out = [box(at(-h * 0.1), [0, 1, 2].map((i) => (i === axis ? h * 0.6 : w)), spin(axis, 45))]; for (let i = 1; i <= 3; i++) out.push(box(at(h * 0.2 + (h * 0.3 * (i - 0.5)) / 3), [0, 1, 2].map((k) => (k === axis ? (h * 0.3) / 3 : w * (1 - i * 0.26))), spin(axis, 45))); return out; }
    case 'curve': case 'spiral': {
      let pts;
      if (type === 'spiral') { const turns = +o.turns || 2, n = Math.max(8, Math.round(turns * sides)); pts = Array.from({ length: Math.min(160, n + 1) }, (_, i) => { const k = i / n, a = k * turns * 2 * Math.PI, q = r + ((o.radius_top ?? r) - r) * k; return at(-len / 2 + len * k, Math.cos(a) * q, Math.sin(a) * q); }); } else {
        if (!Array.isArray(o.points) || o.points.length < 2) bad('La curva necesita «points» con al menos dos puntos');
        if (list && list.length !== o.points.length) bad(`«widths» lleva un grosor por punto: hay ${o.points.length} puntos y ${list.length} grosores`);
        pts = smooth(o.points.slice(0, 64).map((p, i) => (list ? [...vec(p), list[i]] : vec(p))), o.smooth === false ? 1 : Math.max(1, Math.min(8, Math.round(+o.steps || 3))));
      }
      const w = +o.width || 2, e = o.width_end ?? w, h = +o.height || w;
      if (list && type === 'spiral') pts = pts.map((p, i) => { const q = (i / (pts.length - 1)) * (list.length - 1), k = Math.min(list.length - 2, Math.floor(q)); return [...p, list.length < 2 ? list[0] : list[k] + (list[k + 1] - list[k]) * (q - k)]; });
      return strip(pts.map((p) => p.slice(0, 3)), w, +e, h, o.height_end ?? (h * e) / w, { ...more, widths: list ? pts.map((p) => Math.max(0.05, p[3])) : null });
    }
    default: return bad(`Forma desconocida: ${type}. Disponibles: ${SHAPES.join(', ')}`);
  }
}

/** Puntos repartidos sobre una esfera. Con 12, 42, 92, 162… (10·f² + 2) salen los de una cúpula geodésica: hexágonos y 12 pentágonos. */
export function spherePoints(n) {
  const f = Math.sqrt((n - 2) / 10), out = [];
  if (!Number.isInteger(f) || f < 1) { const G = Math.PI * (3 - Math.sqrt(5)); for (let i = 0; i < n; i++) { const y = 1 - (2 * (i + 0.5)) / n, q = Math.sqrt(1 - y * y); out.push([Math.cos(G * i) * q, y, Math.sin(G * i) * q]); } return out; }
  const V = [[0, 1, 0]], h = 1 / Math.sqrt(5), q = 2 / Math.sqrt(5); for (const [y, s] of [[h, 0], [-h, 0.5]]) for (let i = 0; i < 5; i++) { const a = ((i + s) * 2 * Math.PI) / 5; V.push([Math.cos(a) * q, y, Math.sin(a) * q]); } V.push([0, -1, 0]);
  const F = []; for (let i = 0; i < 5; i++) { const j = (i + 1) % 5; F.push([0, 1 + i, 1 + j], [1 + i, 1 + j, 6 + i], [6 + i, 6 + j, 1 + j], [11, 6 + i, 6 + j]); }
  const seen = new Set();
  for (const [a, b, c] of F) for (let i = 0; i <= f; i++) for (let j = 0; i + j <= f; j++) { const p = [0, 1, 2].map((k) => (V[a][k] * (f - i - j) + V[b][k] * i + V[c][k] * j) / f), l = Math.hypot(...p), u = p.map((x) => x / l), key = u.map((x) => Math.round(x * 1e4) + 0).join(); if (!seen.has(key)) { seen.add(key); out.push(u); } }
  return out;
}

// ---------- Operaciones ----------
export const DISPLAY = ['gui', 'firstperson_righthand', 'firstperson_lefthand', 'thirdperson_righthand', 'thirdperson_lefthand', 'ground', 'fixed', 'head'];
const CUBE_KEYS = ['origin', 'size', 'pivot', 'rotation', 'inflate', 'mirror', 'uv'];
const LIMIT = 4096;
function clean(c, src) {
  for (const k of CUBE_KEYS) if (src[k] !== undefined) {
    if (k === 'origin' || k === 'size' || k === 'pivot' || k === 'rotation') { if (src[k] === null) { delete c[k]; continue; } if (!Array.isArray(src[k]) || src[k].length !== 3 || !src[k].every((x) => Number.isFinite(+x) && Math.abs(x) < 1e5)) bad(`«${k}» debe ser una lista de tres números`); c[k] = rv(src[k].map(Number)); if (k === 'size' && c.size.some((x) => x < 0)) bad('«size» no puede ser negativo'); }
    else if (k === 'inflate') { if (+src[k]) c[k] = round(+src[k]); else delete c[k]; } else if (k === 'mirror') { if (src[k]) c[k] = true; else delete c[k]; } else c[k] = structuredClone(src[k]);
  }
  if (c.rotation && isZero(c.rotation)) { delete c.rotation; }
  return c;
}
const setBone = (b, o) => {
  if (o.pivot !== undefined) b.pivot = rv(vec(o.pivot));
  if (o.rotation !== undefined) { if (isZero(o.rotation)) delete b.rotation; else b.rotation = rv(vec(o.rotation)); }
  if (o.binding !== undefined) { if (o.binding) b.binding = String(o.binding); else delete b.binding; }
  if (o.mirror !== undefined) { if (o.mirror) b.mirror = true; else delete b.mirror; }
};
const names = (g, o) => (o.bones ?? (o.bone !== undefined ? [o.bone] : g.bones.map((b) => b.name))).map((n) => needBone(g, n));
export const OPS = {
  add_bone(g, o) {
    const n = String(o.name ?? '').trim();
    if (!n || !/^[\w .:-]{1,80}$/u.test(n)) bad('El hueso necesita un nombre de letras, números, _ . y -');
    if (boneOf(g, n)) bad(`Ya existe el hueso «${n}»`);
    if (o.parent) needBone(g, o.parent);
    const b = { name: n, ...(o.parent ? { parent: boneOf(g, o.parent).name } : {}), pivot: [0, 0, 0] };
    setBone(b, o);
    for (const c of o.cubes ?? []) OPS.add_cube(g, { ...c, bone: n }, b);
    g.bones.push(b);
    return 'hueso ' + n;
  },
  set_bone(g, o) {
    const b = needBone(g, o.bone ?? o.name);
    if (o.parent !== undefined) { if (!o.parent) delete b.parent; else { const p = needBone(g, o.parent); if (p === b || descendants(g, b.name).includes(p)) bad('Un hueso no puede colgar de sí mismo'); b.parent = p.name; } }
    setBone(b, o);
    if (o.rename && o.rename !== b.name) { const x = boneOf(g, o.rename); if (x && x !== b) bad(`Ya existe el hueso «${o.rename}»`); for (const k of childrenOf(g, b.name)) k.parent = o.rename; b.name = String(o.rename); }
  },
  remove_bone(g, o) {
    const b = needBone(g, o.bone ?? o.name), kids = descendants(g, b.name);
    if (o.keep_children) { for (const k of childrenOf(g, b.name)) if (b.parent) k.parent = b.parent; else delete k.parent; g.bones = g.bones.filter((x) => x !== b); } else g.bones = g.bones.filter((x) => x !== b && !kids.includes(x));
  },
  add_cube(g, o, b = needBone(g, o.bone)) {
    if (!o.size) bad('Falta «size»');
    if (!o.origin && !o.center) bad('Falta «origin» o «center»');
    const s = vec(o.size), c = clean({ origin: [0, 0, 0], size: [1, 1, 1] }, { ...o, origin: o.origin ?? vec(o.center).map((x, i) => x - s[i] / 2) });
    if (c.rotation && !c.pivot) c.pivot = rv(center(c));
    c.uv ??= [0, 0];
    (b.cubes ??= []).push(c);
    return `${b.name}#${b.cubes.length - 1}`;
  },
  set_cube(g, o) { const c = needCube(g, o.bone, o.index); clean(c, o); if (c.rotation && !c.pivot) c.pivot = rv(center(c)); },
  remove_cube(g, o) { needCube(g, o.bone, o.index); boneOf(g, o.bone).cubes.splice(o.index, 1); },
  move_cube(g, o) { const c = needCube(g, o.bone, o.index), to = needBone(g, o.to); boneOf(g, o.bone).cubes.splice(o.index, 1); (to.cubes ??= []).push(c); },
  clear_bone(g, o) { needBone(g, o.bone).cubes = []; },
  shape(g, o) {
    const b = o.bone && !boneOf(g, o.bone) ? (OPS.add_bone(g, { name: o.bone, parent: o.parent, pivot: o.pivot ?? o.center }), boneOf(g, o.bone)) : needBone(g, o.bone);
    let list = shape(o); const segs = list.segs;
    if (o.groups !== undefined && (!Array.isArray(o.groups) || o.groups.length < 2 || !segs)) bad('«groups» son dos o más nombres, para curve, spiral o ring');
    if (o.tilt && !isZero(o.tilt)) { // inclina la forma entera alrededor de su centro
      const m = rotM(vec(o.tilt)), c = vec(o.center);
      list = list.map((q) => { const p = applyM(m, center(q).map((x, i) => x - c[i])).map((x, i) => x + c[i]), k = mulM(m, rotM(vec(q.rotation))); return box(p, q.size, eulerOf(k)); });
    }
    for (const c of list) { c.uv = [0, 0]; if (o.inflate) c.inflate = +o.inflate; }
    if (o.groups) { // tramos alternos en huesos hijos, para pintarlos por separado
      const every = Math.max(1, Math.round(+o.every || 1)), names = o.groups.map((n) => `${b.name}_${n}`);
      for (const n of names) if (!boneOf(g, n)) OPS.add_bone(g, { name: n, parent: b.name, pivot: vec(b.pivot) });
      list.forEach((c, i) => (boneOf(g, names[Math.floor(segs[i] / every) % names.length]).cubes ??= []).push(c));
      return `${list.length} cubos en ${names.join(' y ')}`;
    }
    (b.cubes ??= []).push(...list);
    return `${list.length} cubos en ${b.name}`;
  },
  on_sphere(g, o) { // la pieza del hueso, repetida sobre una esfera y mirando hacia fuera
    const b = needBone(g, o.bone), src = [...cubesOf(b)], p = vec(b.pivot), c = vec(o.center ?? b.pivot), r = +o.radius, n = Math.round(+o.count);
    if (!src.length) bad('Modela antes la pieza en ese hueso: su +Y mirará hacia fuera'); if (!(r > 0)) bad('Falta «radius»'); if (!(n >= 2 && n <= 642)) bad('«count» va de 2 a 642');
    const all = spherePoints(n), dirs = o.half ? all.filter((d) => d[AX[String(o.half).slice(-1)] ?? 1] * (String(o.half)[0] === '-' ? -1 : 1) >= -1e-6) : all;
    if (dirs.length * src.length > LIMIT) bad(`Saldrían ${dirs.length * src.length} cubos; el tope es ${LIMIT}. Simplifica la pieza o baja count`);
    b.cubes = dirs.flatMap((d) => {
      // La pieza gira para que su +Z mire a la vecina más cercana: así los lados de los hexágonos casan
      let near = null, top = -2; for (const q of all) { const k = q[0] * d[0] + q[1] * d[1] + q[2] * d[2]; if (k < 0.99999 && k > top) { top = k; near = q; } }
      const k = near[0] * d[0] + near[1] * d[1] + near[2] * d[2]; let z = near.map((v, i) => v - d[i] * k), l = Math.hypot(...z); if (l < 1e-6) { z = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; const h = z[0] * d[0] + z[1] * d[1] + z[2] * d[2]; z = z.map((v, i) => v - d[i] * h); l = Math.hypot(...z); } z = z.map((v) => v / l);
      const x = [d[1] * z[2] - d[2] * z[1], d[2] * z[0] - d[0] * z[2], d[0] * z[1] - d[1] * z[0]], m = [x[0], d[0], z[0], x[1], d[1], z[1], x[2], d[2], z[2]];
      return src.map((q) => { const at = applyM(m, center(q).map((v, i) => v - p[i])).map((v, i) => v + c[i] + d[i] * r); return { ...structuredClone(q), ...box(at, vec(q.size), eulerOf(mulM(m, rotM(vec(q.rotation))))) }; });
    });
    return `${dirs.length} piezas sobre la esfera, ${b.cubes.length} cubos en ${b.name}`;
  },
  duplicate(g, o) { // cubo repetido en línea o en círculo
    const b = needBone(g, o.bone), src = o.index === undefined ? [...cubesOf(b)] : [needCube(g, o.bone, o.index)], n = Math.max(1, Math.min(256, Math.round(+o.count || 1))), d = vec(o.offset), ax = AX[o.axis ?? 'y'] ?? 1, an = +o.angle || 0, p = vec(o.around ?? b.pivot);
    for (let i = 1; i <= n; i++) for (const c of src) {
      const q = structuredClone(c);
      if (an) { const m = rotM(spin(ax, an * i)), k = applyM(m, center(c).map((x, j) => x - p[j])).map((x, j) => x + p[j]), e = eulerOf(mulM(m, rotM(vec(c.rotation)))); Object.assign(q, box(k, vec(c.size), e)); }
      moveCube(q, d.map((x) => x * i));
      b.cubes.push(q);
    }
  },
  duplicate_bone(g, o) {
    const b = needBone(g, o.bone), all = [b, ...descendants(g, b.name)], map = new Map();
    for (const x of all) map.set(x.name.toLowerCase(), uniqueName({ bones: [...g.bones, ...[...map.values()].map((name) => ({ name }))] }, x === b && o.name ? o.name : x.name));
    for (const x of all) { const n = structuredClone(x); n.name = map.get(x.name.toLowerCase()); if (x !== b && n.parent) n.parent = map.get(n.parent.toLowerCase()) ?? n.parent; if (o.offset) moveBone(n, vec(o.offset)); g.bones.push(n); }
    return map.get(b.name.toLowerCase());
  },
  /** Crea (o rehace) la parte contraria: brazo izquierdo a partir del derecho, con todo lo que cuelga de él. */
  mirror_bone(g, o) {
    const src = names(g, o), done = [];
    for (const top of src) for (const b of [top, ...descendants(g, top.name)]) {
      const name = b === top && o.to ? o.to : otherSide(b.name);
      if (name === b.name) bad(`«${b.name}» no indica un lado (left/right). Pasa «to» con el nombre nuevo.`);
      const n = structuredClone(b);
      flipBone(n, 0);
      n.name = name;
      if (n.parent) n.parent = boneOf(g, otherSide(n.parent))?.name ?? n.parent;
      const old = boneOf(g, name);
      if (old) g.bones[g.bones.indexOf(old)] = n; else g.bones.push(n);
      done.push(name);
    }
    return done.join(', ');
  },
  flip(g, o) {
    const axis = AX[o.axis ?? 'x'], l = names(g, o);
    for (const b of l) flipBone(b, axis);
    if (axis === 0 && l.length === g.bones.length) { const map = new Map(l.map((b) => [b.name, otherSide(b.name)])); const ok = [...map.values()].every((n, i, a) => a.indexOf(n) === i); if (ok) for (const b of l) { if (b.parent) b.parent = map.get(b.parent) ?? b.parent; b.name = map.get(b.name); } }
  },
  move(g, o) { const d = vec(o.by ?? o.offset); if (o.index !== undefined) { moveCube(needCube(g, o.bone, o.index), d); return; } const l = o.bones || o.bone !== undefined ? new Set(names(g, o).flatMap((b) => [b, ...(o.only ? [] : descendants(g, b.name))])) : g.bones; for (const b of l) moveBone(b, d); },
  scale(g, o) {
    const f = Array.isArray(o.factor) ? vec(o.factor, [1, 1, 1]) : [1, 1, 1].map(() => +o.factor || 1), l = names(g, o), p = vec(o.around);
    if (f.some((x) => x <= 0)) bad('La escala debe ser mayor que cero');
    const k = (v) => rv(v.map((x, i) => p[i] + (x - p[i]) * f[i]));
    for (const b of l) { b.pivot = k(vec(b.pivot)); for (const c of cubesOf(b)) { if (isBox(c) && !o.keep_uv) toFaceUv(c, b); c.origin = k(vec(c.origin)); c.size = rv(vec(c.size).map((x, i) => x * f[i])); if (c.pivot) c.pivot = k(vec(c.pivot)); if (c.inflate) c.inflate = round(c.inflate * Math.min(...f)); } for (const [n, x] of Object.entries(b.locators ?? {})) { if (Array.isArray(x)) b.locators[n] = k(vec(x)); else if (x?.offset) x.offset = k(vec(x.offset)); } }
  },
  /** Alinea varias piezas: items = [{bone, index?}], axis y to = min, center o max. Se alinean con la última, o con «at» si se da. */
  align(g, o) {
    const ax = AX[o.axis ?? 'x'], l = pieces(g, o.items), k = { min: 0, center: 1, max: 2 }[o.to ?? 'center'];
    if (ax === undefined || k === undefined) bad('Usa axis x, y o z y to min, center o max');
    const pick = (b) => [b.min[ax], (b.min[ax] + b.max[ax]) / 2, b.max[ax]][k], goal = Number.isFinite(o.at) ? +o.at : pick(l.at(-1).box);
    for (const p of l) shift(g, p, ax, goal - pick(p.box));
  },
  /** Reparte varias piezas dejando el mismo hueco entre ellas. */
  distribute(g, o) {
    const ax = AX[o.axis ?? 'x'], l = pieces(g, o.items).sort((a, b) => a.box.min[ax] - b.box.min[ax]);
    if (ax === undefined) bad('Usa axis x, y o z');
    if (l.length < 3) bad('Hacen falta al menos tres piezas');
    const free = l.at(-1).box.max[ax] - l[0].box.min[ax] - l.reduce((n, p) => n + p.box.max[ax] - p.box.min[ax], 0), gap = free / (l.length - 1);
    let at = l[0].box.min[ax];
    for (const p of l) { shift(g, p, ax, at - p.box.min[ax]); at += p.box.max[ax] - p.box.min[ax] + gap; }
  },
  /** Centra en X y Z y apoya el modelo en el suelo. */
  center(g, o) { const b = bounds(g); if (!b) return; const ax = o.axis ?? 'xz', d = [0, 1, 2].map((i) => (ax.includes('xyz'[i]) ? (i === 1 ? -b.min[1] : -(b.min[i] + b.max[i]) / 2) : 0)); if (!ax.includes('y') && o.ground) d[1] = -b.min[1]; for (const x of g.bones) moveBone(x, d); },
  center_pivot(g, o) { if (o.index !== undefined) { const c = needCube(g, o.bone, o.index); c.pivot = rv(center(c)); return; } for (const b of names(g, o)) { const l = cubesOf(b).flatMap(cubeCorners); if (l.length) b.pivot = rv([0, 1, 2].map((i) => (Math.min(...l.map((v) => v[i])) + Math.max(...l.map((v) => v[i]))) / 2)); } },
  /** Cambia el pivote sin que la pieza se mueva (con keep: false gira alrededor del nuevo). */
  pivot(g, o) {
    const p = rv(vec(o.pivot)), fix = (item, list) => { const d = vec(item.pivot).map((x, i) => p[i] - x); if (o.keep !== false && !isZero(item.rotation)) { const m = rotM(vec(item.rotation)), t = [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]], k = applyM(t, d), s = d.map((x, i) => x - k[i]); list(s); } item.pivot = p; };
    if (o.index !== undefined) { const c = needCube(g, o.bone, o.index); c.pivot ??= rv(center(c)); fix(c, (s) => { c.origin = rv(vec(c.origin).map((x, i) => x + s[i])); }); return; }
    const b = needBone(g, o.bone);
    fix(b, (s) => { for (const x of [b, ...descendants(g, b.name)]) moveBone(x, s); });
  },
  /** Cómo se ve un bloque en la mano, en el suelo, en un marco o en el inventario. */
  display(g, o) {
    if (!DISPLAY.includes(o.slot)) bad('Posición desconocida. Disponibles: ' + DISPLAY.join(', '));
    const t = g.item_display_transforms ??= {};
    if (o.clear) delete t[o.slot]; else { const q = t[o.slot] ??= {}; for (const k of ['rotation', 'translation', 'scale']) if (o[k] !== undefined) q[k] = rv(vec(typeof o[k] === 'number' ? [o[k], o[k], o[k]] : o[k], k === 'scale' ? [1, 1, 1] : undefined)); }
    if (!Object.keys(t).length) delete g.item_display_transforms;
  },
  set_uv(g, o) {
    const b = needBone(g, o.bone), c = needCube(g, o.bone, o.index);
    if (o.face) { if (!FACES.includes(o.face)) bad('Cara desconocida: ' + o.face); toFaceUv(c, b); if (o.uv === null) { delete c.uv[o.face]; return; } const q = c.uv[o.face] ??= { uv: [0, 0], uv_size: faceDims(vec(c.size), o.face) }; if (o.uv) q.uv = o.uv.slice(0, 2).map(Number); if (o.uv_size) q.uv_size = o.uv_size.slice(0, 2).map(Number); if (o.rotation !== undefined) { if (+o.rotation) q.uv_rotation = +o.rotation; else delete q.uv_rotation; } if (o.material !== undefined) { if (o.material) q.material_instance = String(o.material); else delete q.material_instance; } } else c.uv = structuredClone(o.uv);
  },
  /** Mueve a la vez el UV de varias piezas o huesos. carry lo lee edit_model, que es quien tiene la textura. */
  move_uv(g, o) {
    const by = Array.isArray(o.by) ? o.by : []; if (by.length !== 2 || !by.every((v) => typeof v === 'number' && Number.isFinite(v))) bad('Falta by: [hacia la derecha, hacia abajo], en píxeles de UV');
    if (o.carry !== undefined && typeof o.carry !== 'boolean') bad('carry es true o false');
    const l = uvFaces(g, uvItems(g, o)); if (!l.length) bad('No hay ninguna cara con UV en lo que pides');
    const box = o.faces !== undefined && o.faces !== 'all' && l.find((x) => x.face == null); if (box) bad(`«${box.bone}[${box.index}]» tiene UV de caja y sus caras van juntas. Quita faces, o sepáralas antes con face_uv`);
    change(l, { by }); const n = new Set(l.map((x) => x.bone + '|' + x.index)).size; return `UV de ${n} ${n === 1 ? 'pieza movido' : 'piezas movido'} ${by.join(', ')}`;
  },
  face_uv(g, o) { for (const b of names(g, o)) for (const c of cubesOf(b)) toFaceUv(c, b); },
  auto_uv(g, o) { const s = autoUv(g, o); return `textura de ${s.w} × ${s.h}`; },
  texture_size(g, o) { const w = Math.round(+o.width), h = Math.round(+o.height); if (!(w >= 1 && h >= 1 && w <= 8192 && h <= 8192)) bad('Tamaño de textura no válido'); g.description.texture_width = w; g.description.texture_height = h; },
  /**
   * Cambia el tamaño del UV del modelo. adjust: keep no toca las coordenadas; uv las ajusta para que cada cara
   * siga viendo el mismo dibujo; scale agranda además las piezas en la misma proporción.
   */
  uv_resize(g, o) {
    const d = g.description, w = Math.round(+o.width), h = Math.round(+o.height), k = [w / (+d.texture_width || 64), h / (+d.texture_height || 64)], how = o.adjust ?? 'uv';
    if (!['keep', 'uv', 'scale'].includes(how)) bad('Usa adjust keep, uv o scale');
    if (how === 'scale' && Math.abs(k[0] - k[1]) > 1e-9) bad('Para escalar también las piezas, el ancho y el alto tienen que cambiar en la misma proporción');
    OPS.texture_size(g, { width: w, height: h });
    if (how === 'keep' || (k[0] === 1 && k[1] === 1)) return;
    const f = (v) => v.map((x, i) => round(x * k[i], 6));
    for (const b of g.bones) for (const c of cubesOf(b)) {
      // El UV de caja depende del tamaño del cubo: solo sirve si el cubo crece lo mismo y sigue midiendo enteros
      if (isBox(c) && how === 'scale' && vec(c.size).every((x) => Number.isInteger(x) && Number.isInteger(round(x * k[0], 6)))) { c.uv = f(c.uv ?? [0, 0]); continue; }
      toFaceUv(c, b);
      for (const [n, q] of Object.entries(c.uv)) if (Array.isArray(q?.uv)) { q.uv_size = f(q.uv_size ?? faceDims(vec(c.size), n)); q.uv = f(q.uv); }
    }
    if (how === 'scale') OPS.scale(g, { factor: k[0], keep_uv: true });
  },
  locator(g, o) { const b = needBone(g, o.bone); if (!o.name) bad('Falta el nombre del localizador'); if (o.offset === null) { delete b.locators?.[o.name]; if (b.locators && !Object.keys(b.locators).length) delete b.locators; } else (b.locators ??= {})[o.name] = isZero(o.rotation) ? rv(vec(o.offset ?? b.pivot)) : { offset: rv(vec(o.offset ?? b.pivot)), rotation: rv(vec(o.rotation)) }; },
  identifier(g, o) { if (!/^geometry\.[\w.-]+$/.test(o.id ?? '')) bad('El identificador debe empezar por «geometry.»'); g.description.identifier = o.id; },
  /** Lo que se pide a mano manda; lo que falta se calcula. */
  visible_bounds(g, o) {
    const given = (k) => o[k] !== undefined && o[k] !== null, d = g.description, b = bounds(g);
    for (const k of ['width', 'height']) if (given(k) && !(Number.isFinite(o[k]) && o[k] > 0 && o[k] <= 1000)) bad(`«${k}» es una medida en bloques mayor que 0`);
    if (given('offset') && !(Array.isArray(o.offset) && o.offset.length === 3 && o.offset.every(Number.isFinite))) bad('«offset» es [x, y, z] en bloques');
    if (b) Object.assign(d, { visible_bounds_width: Math.ceil(Math.max(...[0, 2].flatMap((i) => [Math.abs(b.min[i]), Math.abs(b.max[i])])) / 8 + 1), visible_bounds_height: Math.ceil(b.size[1] / 16 + 1), visible_bounds_offset: [0, round((b.min[1] + b.max[1]) / 32, 2), 0] });
    if (given('width')) d.visible_bounds_width = o.width; if (given('height')) d.visible_bounds_height = o.height; if (given('offset')) d.visible_bounds_offset = [...o.offset];
    return b && !insideBounds(d, b) ? 'los límites visibles son más pequeños que el modelo: puede desaparecer al mirarlo desde un lado' : undefined;
  },
};
/** ¿Cabe una caja (en unidades) en los límites visibles de la descripción? */
export function insideBounds(d, b) { const o = vec(d.visible_bounds_offset), w = (+d.visible_bounds_width || 0) * 8, h = (+d.visible_bounds_height || 0) * 8; return [0, 2].every((i) => Math.abs(b.min[i] - o[i] * 16) <= w + 0.5 && Math.abs(b.max[i] - o[i] * 16) <= w + 0.5) && b.max[1] <= o[1] * 16 + h + 0.5 && b.min[1] >= o[1] * 16 - h - 0.5; }
/** Piezas con la caja que ocupan de verdad en el modelo. */
function pieces(g, items) {
  if (!Array.isArray(items) || items.length < 2) bad('Hacen falta al menos dos piezas');
  return items.map((q) => { const b = needBone(g, q.bone), l = q.index === undefined || q.index === null ? [b, ...descendants(g, b.name)] : null, pts = l ? l.flatMap((x) => cubesOf(x).flatMap(cubeCorners).map((v) => toWorld(g, x, v))) : cubeCorners(needCube(g, q.bone, q.index)).map((v) => toWorld(g, b, v)); if (!pts.length) pts.push(toWorld(g, b, vec(b.pivot))); return { bone: b, index: l ? undefined : q.index, box: { min: [0, 1, 2].map((i) => Math.min(...pts.map((v) => v[i]))), max: [0, 1, 2].map((i) => Math.max(...pts.map((v) => v[i]))) } }; });
}
/** Convierte un desplazamiento del modelo al espacio en el que se guarda una pieza. */
export function localBy(g, bone, index, d) {
  const b = needBone(g, bone), ref = index === undefined || index === null ? (b.parent ? boneOf(g, b.parent) : null) : b, w = ref && worldOf(g)(ref);
  if (!w) return rv(d);
  const m = w.m;
  return rv(applyM([m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]], d));
}
function shift(g, p, ax, by) { if (Math.abs(by) < 1e-6) return; const d = [0, 0, 0]; d[ax] = by; OPS.move(g, { bone: p.bone.name, ...(p.index === undefined ? {} : { index: p.index }), by: localBy(g, p.bone.name, p.index, d) }); }
/** Aplica una lista de operaciones. Si alguna falla no cambia nada. */
export function applyOps(g, ops, at = 0) {
  if (!Array.isArray(ops) || !ops.length) bad('Falta la lista de operaciones');
  if (ops.length > 2000) bad('Demasiadas operaciones de una vez (máximo 2000)');
  const w = structuredClone(g), log = [];
  ops.forEach((o, i) => {
    const f = o && Object.hasOwn(OPS, o.op) && OPS[o.op];
    try { if (!f) bad(`operación desconocida «${o?.op}». Disponibles: ${Object.keys(OPS).join(', ')}`); const r = f(w, o); if (r) log.push(r); if (w.bones.reduce((n, b) => n + cubesOf(b).length, 0) > LIMIT || w.bones.length > 1024) bad(`el modelo supera ${LIMIT} cubos o 1024 huesos`); } catch (e) { throw new Error(`Operación ${at + i + 1} (${o?.op}): ${e.message}`); }
  });
  for (const k of Object.keys(g)) delete g[k];
  Object.assign(g, w);
  return log;
}

// ---------- Revisión ----------
/** Problemas que se verían en el juego. */
export function check(g, { block = false } = {}) {
  const out = [], n = g.bones.reduce((k, b) => k + cubesOf(b).length, 0), d = g.description, low = g.bones.map((b) => b.name?.toLowerCase());
  if (!n) out.push('El modelo no tiene cubos.');
  for (const [i, x] of low.entries()) if (low.indexOf(x) !== i) out.push(`Hay dos huesos llamados «${g.bones[i].name}».`);
  for (const b of g.bones) if (b.parent && !boneOf(g, b.parent)) out.push(`El hueso «${b.name}» cuelga de «${b.parent}», que no existe.`);
  let flat = 0, outUv = 0, tiny = 0;
  const seen = new Map();
  for (const b of g.bones) cubesOf(b).forEach((c, i) => {
    const s = vec(c.size), key = JSON.stringify([b.name, c.origin, c.size, c.rotation, c.inflate]);
    if (seen.has(key)) flat++; seen.set(key, 1);
    if (isBox(c) && s.some((x) => x > 0 && x < 1)) tiny++;
    for (const { r } of Object.values(faceUv(c, s, false))) if (Math.min(...r) < -0.01 || Math.max(r[0], r[2]) > d.texture_width + 0.01 || Math.max(r[1], r[3]) > d.texture_height + 0.01) { outUv++; break; }
    void i;
  });
  if (flat) out.push(`${flat} cubos repetidos en el mismo sitio (parpadearán).`);
  if (tiny) out.push(`${tiny} cubos con lados menores de 1 usan UV de caja: alguna cara no se verá. Usa auto_uv.`);
  if (outUv) out.push(`${outUv} cubos tienen UV fuera de la textura.`);
  if (block) { const b = bounds(g); if (b && (b.size.some((x) => x > 30.01) || b.min.some((x) => x < -30) || b.max.some((x) => x > 30))) out.push('Un bloque no puede medir más de 30 unidades por lado ni salir más de 30 del centro.'); }
  return out;
}
/** Resumen legible para el asistente. */
export function describe(g, full = true) {
  const b = bounds(g), d = g.description;
  return {
    identifier: d.identifier, texture: [d.texture_width, d.texture_height], cubes: g.bones.reduce((n, x) => n + cubesOf(x).length, 0), bounds: b, problems: check(g),
    bones: g.bones.map((x) => ({ name: x.name, parent: x.parent, pivot: x.pivot, rotation: x.rotation, locators: x.locators, cubes: full ? cubesOf(x).map((c, i) => ({ i, origin: c.origin, size: c.size, ...(c.rotation ? { rotation: c.rotation, pivot: c.pivot } : {}), ...(c.inflate ? { inflate: c.inflate } : {}) })) : cubesOf(x).length })),
  };
}
/** Sitio de un dibujo con grosor dentro de su hueso: «position» va en el espacio de la entidad, así que se le resta el pivote. */
export const flatAt = (def, pivot) => { const p = vec(def?.position), o = vec(pivot); return p.map((x, i) => x - o[i]); };
