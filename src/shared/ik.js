/**
 * Cinemática inversa: gira una cadena de huesos (muslo y pierna, brazo y antebrazo…) para que su punta llegue a un sitio.
 * Bedrock no la tiene, así que el resultado se guarda como claves de rotación normales.
 */
import { applyM, boneOf, cubeCorners, cubesOf, eulerOf, mulM, rotM, round, vec } from './geo.js';

const sub = (a, b) => a.map((x, i) => x - b[i]), plus = (a, b) => a.map((x, i) => x + b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const turned = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
function axisM([x, y, z], a) { const s = Math.sin(a), c = Math.cos(a), k = 1 - c; return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k]; }

/** Huesos de la cadena, del más cercano al cuerpo a la punta. */
export function chainOf(g, bone, n = 2) {
  const out = [];
  for (let b = boneOf(g, bone); b && out.length < n && !out.includes(b); b = b.parent ? boneOf(g, b.parent) : null) out.unshift(b);
  return out;
}
/** Punta de un hueso: el extremo de sus cubos más alejado del pivote. */
export function tipOf(b) {
  const p = vec(b.pivot), l = cubesOf(b).flatMap(cubeCorners);
  if (!l.length) return p;
  const lo = [0, 1, 2].map((i) => Math.min(...l.map((v) => v[i]))), hi = [0, 1, 2].map((i) => Math.max(...l.map((v) => v[i]))), c = lo.map((x, i) => (x + hi[i]) / 2), far = [0, 1, 2].map((i) => (Math.abs(lo[i] - p[i]) > Math.abs(hi[i] - p[i]) ? lo[i] : hi[i])), k = [0, 1, 2].reduce((a, i) => (Math.abs(far[i] - p[i]) > Math.abs(far[a] - p[a]) ? i : a), 1);
  c[k] = far[k];
  return c;
}
/**
 * Transformación de un hueso en el espacio del modelo: v → m·v + t.
 * @param {(name:string)=>{rotation:number[],position:number[]}} at valores de la animación en ese momento
 */
export function worldAt(g, bone, at, depth = 0) {
  const p = vec(bone.pivot), a = at(bone.name), m = rotM(plus(vec(bone.rotation), a.rotation)), t = plus(sub(p, applyM(m, p)), a.position), up = bone.parent && depth < 64 ? boneOf(g, bone.parent) : null;
  if (!up) return { m, t };
  const w = worldAt(g, up, at, depth + 1);
  return { m: mulM(w.m, m), t: plus(applyM(w.m, t), w.t) };
}
export const place = (w, v) => plus(applyM(w.m, v), w.t);

/** @returns {{bone:string,rotation:number[]}[]} rotación de animación de cada hueso de la cadena */
export function solveIk(g, { bone, chain = 2, target, bend, pole = null }, at) {
  const list = chainOf(g, bone, chain), end = list.at(-1);
  if (!end) throw new Error(`No existe el hueso «${bone}»`);
  const tip = tipOf(end), was = list.map((b) => at(b.name).rotation), now = new Map(list.map((b, i) => [b.name, { m: rotM(plus(vec(b.rotation), was[i])), position: at(b.name).position }]));
  const up = list[0].parent ? boneOf(g, list[0].parent) : null, base = up ? worldAt(g, up, at) : { m: rotM([0, 0, 0]), t: [0, 0, 0] };
  const worlds = () => { let w = base; return list.map((b) => { const { m, position } = now.get(b.name), p = vec(b.pivot), t = plus(sub(p, applyM(m, p)), position), out = { parent: w, joint: place(w, plus(p, position)), m: mulM(w.m, m), t: plus(applyM(w.m, t), w.t) }; w = out; return out; }); };
  const reach = () => { const w = worlds(); return { w, e: place(w.at(-1), tip) }; };
  // Una cadena estirada no sabe hacia dónde doblarse: se le da un primer giro
  if (list.length > 1) {
    const { w, e } = reach(), a = sub(e, w.at(-1).joint), b = sub(w.at(-1).joint, w.at(-2).joint), straight = len(a) > 0.01 && len(b) > 0.01 && dot(a, b) / (len(a) * len(b)) > 0.995;
    if (straight && len(sub(target, w[0].joint)) < len(sub(e, w[0].joint)) - 0.05) { const k = bend ?? (/arm|brazo|hand|mano/i.test(end.name) ? -18 : 18), n = now.get(end.name); n.m = mulM(n.m, rotM([k, 0, 0])); }
  }
  /** Gira un hueso alrededor de un eje del modelo. */
  const spin = (i, w, axis, ang) => { const pm = w[i].parent.m, n = now.get(list[i].name); n.m = mulM(mulM(turned(pm), mulM(axisM(axis, ang), pm)), n.m); };
  const aim = (i, max) => {
    const { w, e } = reach(), a = sub(e, w[i].joint), b = sub(target, w[i].joint), la = len(a), lb = len(b);
    if (la < 0.01 || lb < 0.01) return;
    const ax = cross(a, b), s = len(ax) / (la * lb);
    if (s > 1e-6) spin(i, w, ax.map((x) => x / (s * la * lb)), Math.max(-max, Math.min(max, Math.atan2(s, dot(a, b) / (la * lb)))));
  };
  if (list.length === 2) {
    // Dos huesos: el codo o la rodilla se abre lo justo y después se orienta el conjunto
    const { w, e } = reach(), a = sub(w[0].joint, w[1].joint), b = sub(e, w[1].joint), L1 = len(a), L2 = len(b), ax = cross(a, b), s = len(ax);
    if (L1 > 0.01 && L2 > 0.01 && s > 1e-6) { const d = Math.max(Math.abs(L1 - L2) + 1e-4, Math.min(L1 + L2 - 1e-4, len(sub(target, w[0].joint)))), want = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2)))), has = Math.atan2(s, dot(a, b)); spin(1, w, ax.map((x) => x / s), want - has); }
    aim(0, Math.PI); aim(0, Math.PI);
  } else for (let it = 0; it < 80 && len(sub(reach().e, target)) > 0.02; it++) for (let i = 0; i < list.length; i++) aim(i, 0.6);
  // Guía: se gira la cadena entera alrededor de la línea hombro-mano hasta que el codo mire hacia el punto
  if (pole && list.length > 1) {
    const { w, e } = reach(), o = w[0].joint, line = sub(e, o), n = len(line);
    if (n > 0.01) { const axis = line.map((x) => x / n), flat = (v) => { const d = sub(v, o), k = dot(d, axis); return d.map((x, i) => x - axis[i] * k); }, a = flat(w[Math.floor(list.length / 2)].joint), b = flat(pole); if (len(a) > 0.01 && len(b) > 0.01) spin(0, w, axis, Math.atan2(dot(cross(a, b), axis), dot(a, b))); }
  }
  return list.map((b, i) => {
    const e = eulerOf(now.get(b.name).m), rest = vec(b.rotation), near = (v) => v.map((x, k) => { let d = x - rest[k]; while (d - was[i][k] > 180) d -= 360; while (d - was[i][k] < -180) d += 360; return d; }), far = (v) => v.reduce((n, x, k) => n + Math.abs(x - was[i][k]), 0);
    const one = near(e), two = near([e[0] + 180, 180 - e[1], e[2] + 180]);
    return { bone: b.name, rotation: (far(two) < far(one) - 0.01 ? two : one).map((x) => round(x, 3)) };
  });
}
