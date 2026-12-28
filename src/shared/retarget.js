/** Llevar una animación o una postura de un esqueleto a otro: qué hueso hace de cuál y cómo cambian los números. */
import { CHANNELS, fromKeys, keysOf, parts } from './anim.js';
import { boneOf, eulerOf, mulM, rotM, round, vec } from './geo.js';

/** Nombre sin separadores ni mayúsculas, con los lados y las partes en una sola forma. */
const plain = (n) => String(n).replace(/([a-z\d])([A-Z])/g, '$1_$2').toLowerCase().replace(/izquierd[oa]|izq|\bl\b|left/g, 'left').replace(/derech[oa]|der(?=$|_)|right/g, 'right').split(/[^a-z\d]+/).map((w) => ({ l: 'left', r: 'right', brazo: 'arm', pierna: 'leg', pata: 'leg', cabeza: 'head', cuerpo: 'body', torso: 'body', cola: 'tail', ala: 'wing', mano: 'hand', pie: 'foot', upper: '', arriba: '' }[w] ?? w)).filter(Boolean).sort().join('');
/** Pareja propuesta para cada hueso de origen: { origen: destino }. Los que no la tienen no salen. */
export function matchBones(from, to) {
  const out = {}, used = new Set(), left = () => (from.bones ?? []).filter((b) => !(b.name in out)), take = (a, b) => { if (b && !used.has(b)) { out[a] = b; used.add(b); } };
  for (const f of [(n) => n, (n) => n.toLowerCase(), plain]) { const names = new Map(); for (const b of to.bones) if (!names.has(f(b.name))) names.set(f(b.name), b.name); for (const b of left()) take(b.name, names.get(f(b.name))); }
  // Lo que queda, por el papel que hace: misma parte del cuerpo, mismo lado y mismo orden
  const rig = (g) => parts(g.bones.map((b) => ({ name: b.name, parent: b.parent, pivot: vec(b.pivot), rotation: b.rotation }))), A = rig(from), B = rig(to);
  for (const kind of ['head', 'body', 'jaw', 'tail', 'arms', 'legs', 'wings', 'ears', 'fins', 'root']) {
    const free = B[kind].filter((x) => !used.has(x.name));
    for (const x of A[kind]) { if (x.name in out) continue; const i = free.findIndex((y) => (!x.side || !y.side || x.side === y.side) && x.low === y.low); if (i >= 0) take(x.name, free.splice(i, 1)[0].name); }
  }
  return out;
}
/** Alto del esqueleto por la altura de sus pivotes: sirve para escalar los desplazamientos. */
const tall = (g) => { const y = (g.bones ?? []).filter((b) => Array.isArray(b.pivot)).map((b) => +b.pivot[1] || 0); return y.length ? Math.max(...y) : 0; };
export const ratio = (from, to) => { const a = tall(from), b = tall(to); return a > 0.5 && b > 0.5 ? Math.max(0.05, Math.min(20, b / a)) : 1; };
const turned = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
/** Giro de la animación cuando los dos huesos descansan girados de forma distinta. */
function turn(v, a, b) {
  if (a.every((x, i) => Math.abs(x - b[i]) < 0.01)) return v;
  const e = eulerOf(mulM(mulM(rotM(a.map((x, i) => x + v[i])), turned(rotM(a))), rotM(b))).map((x, i) => x - b[i]);
  return e.map((x, i) => { while (x - v[i] > 180) x -= 360; while (x - v[i] < -180) x += 360; return round(x, 3); });
}
const times = (x, k) => (typeof x === 'string' ? (k === 1 ? x : `(${x}) * ${round(k, 4)}`) : round(x * k, 4));

export function retarget(anim, map, from, to, { scale } = {}) {
  const { bones, ...rest } = structuredClone(anim), out = {}, used = [], lost = [], k = scale === undefined ? ratio(from, to) : +scale || 1; let text = 0;
  for (const [name, d] of Object.entries(bones ?? {})) {
    const key = Object.keys(map).find((x) => x.toLowerCase() === name.toLowerCase()), b = key && map[key] ? boneOf(to, map[key]) : null;
    if (!b) { lost.push(name); continue; }
    const ra = vec(boneOf({ bones: from.bones ?? [] }, name)?.rotation), rb = vec(b.rotation), o = {};
    for (const c of CHANNELS) {
      const l = keysOf(d?.[c]); if (!l.length) continue;
      const fix = (v) => { const plainV = v.every((x) => typeof x === 'number'); if (c === 'position') return v.map((x) => times(x, k)); if (c === 'rotation' && plainV) return turn(v, ra, rb); if (!plainV) text++; return v; };
      const m = l.map((x) => ({ ...x, pre: fix(x.pre), post: fix(x.post) }));
      o[c] = l[0].fixed ? m[0].post : fromKeys(m);
    }
    // Lo que no son canales (relative_to y otros) se conserva
    for (const [x, v] of Object.entries(d ?? {})) if (!CHANNELS.includes(x)) o[x] = v;
    out[b.name] = o; used.push(b.name);
  }
  return { anim: { ...rest, bones: out }, used, lost, scale: k, text };
}
/** Una postura guardada con otro esqueleto. */
export function retargetPose(pose, from, to) {
  const map = matchBones({ bones: from }, to), k = ratio({ bones: from }, to), out = {}, lost = [];
  for (const [n, p] of Object.entries(pose)) { const b = map[n] && boneOf(to, map[n]); if (!b) { if (Object.keys(p).length) lost.push(n); continue; } const ra = vec(from.find((x) => x.name === n)?.rotation), rb = vec(b.rotation); out[b.name] = { ...p, ...(p.rotation ? { rotation: turn(p.rotation, ra, rb) } : {}), ...(p.position ? { position: p.position.map((x) => round(x * k, 3)) } : {}) }; }
  return { pose: out, lost };
}
