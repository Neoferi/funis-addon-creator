/**
 * Curvas Bézier entre claves. Bedrock no guarda tiradores: aquí se convierten en claves lineales con un error máximo
 * conocido y los tiradores se guardan aparte, en el archivo de trabajo del modelo.
 * Un tramo: { bone, channel, from, to, out: [[dt, dv] × 3], in: [[dt, dv] × 3], tol, error, sign }.
 */
import { ANIM_OPS, CHANNELS, KIT, animOps, fromKeys, keysOf } from './anim.js';
import { bezierAt, fitLinear } from './curves.js';
import { round } from './geo.js';
import { endsOf, timeMap } from './animedit.js';

const { bad, boneIn, store } = KIT, near = (a, b) => Math.abs(a - b) < 0.0005, low = (x) => String(x).toLowerCase();
const track = (a, bone) => a?.bones?.[Object.keys(a.bones).find((k) => low(k) === low(bone))];
const isNum = (v) => v.every((x) => typeof x === 'number');
export const TOL = { rotation: 0.25, position: 0.05, scale: 0.01 };
/** Lee los tramos guardados sin fiarse de ellos. */
const six = (x) => Array.isArray(x) && x.length === 3 && x.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
export const readSegments = (l) => (Array.isArray(l) ? l : []).filter((s) => s && typeof s.bone === 'string' && CHANNELS.includes(s.channel) && s.from >= 0 && s.to > s.from && six(s.out) && six(s.in)).slice(0, 4000).map((s) => ({ bone: s.bone, channel: s.channel, from: +s.from, to: +s.to, out: s.out, in: s.in, tol: +s.tol > 0 ? +s.tol : TOL[s.channel], error: +s.error || 0, sign: String(s.sign ?? '') }));

/** Firma de las claves de un tramo: si alguien las cambia por otro lado, los tiradores dejan de valer. */
function signOf(l, from, to) { return l.filter((k) => k.t > from - 0.0005 && k.t < to + 0.0005).map((k, i, a) => `${round(k.t, 4)}:${(i ? k.pre : k.post).join()}${i && i < a.length - 1 ? '/' + k.post.join() : ''}`).join(' ').replace(/^(.{0,80}).*?(.{0,80})$/s, (m, a, b) => (m.length < 160 ? m : `${a}…${b}#${hash(m)}`)); }
const hash = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h.toString(36); };
/** Tramos que siguen coincidiendo con las claves. Al deshacer, vuelve a valer el que tocaba. */
export function liveSegments(a, list) {
  const out = new Map(), sets = new Map();
  for (const s of list ?? []) { const id = low(s.bone) + '\n' + s.channel, l = sets.get(id) ?? sets.set(id, keysOf(track(a, s.bone)?.[s.channel])).get(id); if (s.sign && signOf(l, s.from, s.to) === s.sign) out.set(id + '\n' + s.from, s); }
  return [...out.values()];
}
/** Claves que controla la persona: sin las intermedias que genera cada curva. */
export const handKeys = (l, segs, bone, channel) => { const mine = segs.filter((s) => s.channel === channel && low(s.bone) === low(bone)); return mine.length ? l.filter((k) => !mine.some((s) => k.t > s.from + 0.0005 && k.t < s.to - 0.0005)) : l; };

/** Valor de la curva en un momento. */
export const curveAt = (s, p, q, t) => [0, 1, 2].map((i) => bezierAt(p.t, p.post[i], s.out[i], s.in[i], q.t, q.pre[i], t));
/** Escribe las claves de un tramo y apunta su error y su firma. */
function bakeSegment(a, s) {
  const b = boneIn(a, s.bone), l = keysOf(b[s.channel]), i = l.findIndex((k) => near(k.t, s.from)), p = l[i], q = l[i + 1];
  if (!p || !q || !near(q.t, s.to) || !isNum(p.post) || !isNum(q.pre)) return false;
  const r = fitLinear((t) => curveAt(s, p, q, t), p.t, q.t, { error: s.tol }), mid = r.keys.slice(1, -1).map(([t, v]) => ({ t, pre: v, post: v, ease: 'linear' }));
  store(b, s.channel, [...l.slice(0, i), { ...p, ease: 'linear' }, ...mid, { ...q, ease: q.ease === 'smooth' ? 'linear' : q.ease }, ...l.slice(i + 2)]);
  s.error = round(r.error, 4); s.count = mid.length; s.sign = signOf(keysOf(b[s.channel]), s.from, s.to);
  return true;
}
/** Quita las claves intermedias de los tramos. */
function strip(a, segs) { for (const s of segs) { const b = boneIn(a, s.bone); store(b, s.channel, keysOf(b[s.channel]).filter((k) => !(k.t > s.from + 0.0005 && k.t < s.to - 0.0005))); } }

/** Tiradores que dan exactamente la curva que ya hay entre dos claves (recta o suave de Bedrock). */
function handlesFor(l, i) {
  const p = l[i], q = l[i + 1], dt = q.t - p.t, smooth = p.ease === 'smooth' || q.ease === 'smooth', o = l[i - 1]?.post ?? p.post, r = l[i + 2]?.pre ?? q.pre;
  const one = (k) => (smooth ? [(q.pre[k] - (l[i - 1] ? o[k] : p.post[k])) / 6, -((l[i + 2] ? r[k] : q.pre[k]) - p.post[k]) / 6] : [(q.pre[k] - p.post[k]) / 3, -(q.pre[k] - p.post[k]) / 3]);
  return { out: [0, 1, 2].map((k) => [round(dt / 3), round(one(k)[0])]), in: [0, 1, 2].map((k) => [round(-dt / 3), round(one(k)[1])]) };
}
/** Convierte en Bézier el tramo que empieza en una clave. Los tramos suaves pegados también, para que el movimiento no cambie. */
function start(a, segs, o) {
  const b = boneIn(a, String(o.bone)), c = KIT.chan(o.channel), l = keysOf(b[c]), i = l.findIndex((k) => near(k.t, o.time)), out = [];
  if (!l[i + 1] || l[i].fixed) bad('Elige una clave que tenga otra después');
  const has = (k) => segs.some((s) => s.channel === c && low(s.bone) === low(o.bone) && near(s.from, l[k].t)), soft = (k) => l[k + 1] && l[k].ease !== 'step' && (l[k].ease === 'smooth' || l[k + 1].ease === 'smooth');
  let from = i, to = i; while (from > 0 && soft(from - 1)) from--; while (l[to + 2] && soft(to + 1)) to++;
  if (!soft(i)) from = to = i;
  for (let k = from; k <= to; k++) { if (has(k)) continue; if (!isNum(l[k].post) || !isNum(l[k + 1].pre)) { if (k === i) bad('Esa clave usa una expresión: conviértela antes en claves'); continue; } out.push({ bone: String(o.bone), channel: c, from: l[k].t, to: l[k + 1].t, ...handlesFor(l, k), tol: +o.tolerance || TOL[c], error: 0, sign: '' }); }
  // Si la clave de antes hacía un salto, deja de hacerlo en este tramo
  if (l[i].ease === 'step') l[i + 1].pre = l[i + 1].post;
  store(b, c, l.map((k, n) => (n >= from && n <= to + 1 && k.ease !== 'linear' && !(n === to + 1 && k.ease === 'step') ? { ...k, ease: 'linear' } : k)));
  return out;
}
/** Parte un tramo en dos sin cambiar su forma. */
function split(s, p, q, t) {
  const L = { ...s, to: t, out: [], in: [] }, R = { ...s, from: t, out: [], in: [] }, v = [];
  for (let i = 0; i < 3; i++) {
    const w = q.t - p.t, P = [[p.t, p.post[i]], [p.t + Math.max(0, Math.min(w, s.out[i][0])), p.post[i] + s.out[i][1]], [q.t + Math.max(-w, Math.min(0, s.in[i][0])), q.pre[i] + s.in[i][1]], [q.t, q.pre[i]]], mix = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
    let lo = 0, hi = 1, u = 0.5; for (let n = 0; n < 40; n++) { u = (lo + hi) / 2; const x = (1 - u) ** 3 * P[0][0] + 3 * (1 - u) ** 2 * u * P[1][0] + 3 * (1 - u) * u * u * P[2][0] + u ** 3 * P[3][0]; if (x < t) lo = u; else hi = u; }
    const a = mix(P[0], P[1], u), b = mix(P[1], P[2], u), c = mix(P[2], P[3], u), d = mix(a, b, u), e = mix(b, c, u), m = mix(d, e, u);
    v[i] = round(m[1]); L.out[i] = [round(a[0] - P[0][0]), round(a[1] - P[0][1])]; L.in[i] = [round(d[0] - m[0]), round(d[1] - m[1])]; R.out[i] = [round(e[0] - m[0]), round(e[1] - m[1])]; R.in[i] = [round(c[0] - P[3][0]), round(c[1] - P[3][1])];
  }
  return [L, R, v];
}

const KEEP = new Set(['keys', 'remove_key', 'move_keys', 'scale_keys', 'reverse_keys', 'snap_keys', 'pose', 'bezier', 'handles', 'effect', 'move_effect', 'constant', 'clear']);
/**
 * Aplica operaciones respetando los tiradores. list son los tramos guardados de esa animación.
 * Además de las normales admite: bezier {bone, channel, time, tolerance} y handles {bone, channel, from, out, in, tolerance}.
 * Devuelve { log, list }: los tramos nuevos que hay que guardar.
 */
export function curvedOps(json, id, ops, list = []) {
  const a0 = json.animations?.[id], own = ops.some((o) => o.op === 'bezier' || o.op === 'handles');
  if (!a0 || (!own && !list.length) || ops.some((o) => o.id !== id || !KEEP.has(o.op))) return { log: animOps(json, ops), list };
  const w = structuredClone(json), a = () => w.animations[id]; let segs = structuredClone(liveSegments(a(), list)), log = [];
  if (!segs.length && !own) return { log: animOps(json, ops), list };
  strip(a(), segs);
  for (let o of ops) {
    const mine = (s) => s.channel === o.channel && low(s.bone) === low(o.bone);
    if (o.op === 'bezier') { segs = [...segs, ...start(a(), segs, o)]; continue; }
    if (o.op === 'handles') { const s = segs.find((x) => mine(x) && near(x.from, o.from)); if (!s) bad('Ese tramo ya no tiene curva'); if (o.out) s.out = o.out; if (o.in) s.in = o.in; if (o.tolerance > 0) s.tol = +o.tolerance; continue; }
    // Un momento nuevo dentro de una curva la parte en dos
    if (o.op === 'keys' && !o.replace) for (const k of o.keys ?? []) { const t = +(Array.isArray(k) ? k[0] : k.time), s = segs.find((x) => mine(x) && t > x.from + 0.0005 && t < x.to - 0.0005); if (!s) continue; const l = keysOf(track(a(), s.bone)?.[s.channel]), [L, R] = split(s, l.find((x) => near(x.t, s.from)), l.find((x) => near(x.t, s.to)), t); segs.splice(segs.indexOf(s), 1, L, R); o = { ...o, keys: o.keys.map((q) => (q !== k ? q : Array.isArray(q) ? [q[0], q[1], 'linear', q[3]] : { ...q, ease: 'linear' })) }; }
    if (o.op === 'pose') for (const s of segs.filter((x) => +o.time > x.from + 0.0005 && +o.time < x.to - 0.0005)) { const l = keysOf(track(a(), s.bone)?.[s.channel]), [L, R, v] = split(s, l.find((x) => near(x.t, s.from)), l.find((x) => near(x.t, s.to)), +o.time); segs.splice(segs.indexOf(s), 1, L, R); ANIM_OPS.keys(w, { id, bone: s.bone, channel: s.channel, keys: [[+o.time, v, 'linear']] }); }
    const hit = (s, t) => (o.keys ? o.keys.some((k) => low(k.bone) === low(s.bone) && k.channel === s.channel && near(k.time, t)) : o.bone === undefined || low(o.bone) === low(s.bone)), map = timeMap(o, /^(scale|reverse)_/.test(o.op) ? endsOf(a(), o) : null);
    log.push(...animOps(w, [o]).filter((x) => typeof x === 'string'));
    if (map) for (const s of segs) {
      const f = hit(s, s.from), t = hit(s, s.to); if (!f && !t) continue;
      const was = s.to - s.from; let from = f ? map(s.from) : s.from, to = t ? map(s.to) : s.to;
      if (to < from) { [from, to] = [to, from]; [s.out, s.in] = [s.in.map(([x, y]) => [-x, y]), s.out.map(([x, y]) => [-x, y])]; }
      const k = (to - from) / was; for (const side of [s.out, s.in]) for (const p of side) p[0] = round(p[0] * k);
      s.from = round(from, 4); s.to = round(to, 4);
    }
    // Al cambiar una clave a suave o salto, su tramo deja de ser una curva
    if (o.op === 'keys' && !o.stay) for (const k of o.keys ?? []) { const t = +(Array.isArray(k) ? k[0] : k.time), e = Array.isArray(k) ? k[2] : k.ease; if (e === 'smooth' || e === 'step' || (e === 'linear' && o.cut)) segs = segs.filter((s) => !(mine(s) && near(s.from, t))); }
    if (o.op === 'remove_key') {
      const L = segs.find((s) => mine(s) && near(s.to, o.time)), R = segs.find((s) => mine(s) && near(s.from, o.time));
      if (L && R) { const k = (R.to - L.from); L.out = L.out.map(([x, y]) => [round(x * k / (L.to - L.from)), round(y * k / (L.to - L.from))]); L.in = R.in.map(([x, y]) => [round(x * k / (R.to - R.from)), round(y * k / (R.to - R.from))]); L.to = R.to; segs = segs.filter((s) => s !== R); } else segs = segs.filter((s) => s !== L && s !== R);
    }
  }
  segs = segs.filter((s) => { const l = keysOf(track(a(), s.bone)?.[s.channel]), i = l.findIndex((k) => near(k.t, s.from)); return i >= 0 && l[i + 1] && near(l[i + 1].t, s.to) && bakeSegment(a(), s); });
  for (const k of Object.keys(json)) delete json[k];
  Object.assign(json, w);
  // Se guardan también las versiones anteriores: al deshacer, sus tiradores vuelven a valer
  const next = [...list.filter((x) => !segs.some((s) => s.sign === x.sign && s.from === x.from && s.channel === x.channel && low(s.bone) === low(x.bone))), ...segs], count = new Map();
  return { log, list: next.reverse().filter((s) => { const k = low(s.bone) + s.channel + s.from, n = (count.get(k) ?? 0) + 1; count.set(k, n); return n <= 20; }).reverse() };
}
/** Operación para Claude: la curva se escribe con sus tiradores y queda en claves. */
ANIM_OPS.bezier = (j, o) => { const id = o.id, a = KIT.need(j, id), segs = start(a, [], o), s = segs.find((x) => near(x.from, o.time)); for (const k of ['out', 'in']) if (o[k]) { if (!six(o[k])) bad(`«${k}» necesita un tirador [segundos, valor] por eje: [[dt, dv], [dt, dv], [dt, dv]]`); s[k] = o[k]; } let worst = 0; for (const x of segs) if (bakeSegment(a, x)) worst = Math.max(worst, x.error); return `Curva guardada en claves; error máximo ${worst}`; };
export { fromKeys };
