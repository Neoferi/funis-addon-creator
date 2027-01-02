/** Mover, escalar, girar y revisar muchas UV a la vez. Lo usan la ventana y edit_model. */
import { FACES, boneOf, cubesOf, faceDims, faceUv, round, vec } from './geo.js';

export const boxUv = (c) => !c.uv || Array.isArray(c.uv);
export const pieceKey = (bone, index) => bone + '|' + index;
export const faceKey = (s) => `${s.bone}|${s.index}|${s.face}`;
/** Une cada elemento { bone, index, face } con su hueso y su cubo. face vacío es una pieza con UV de caja. */
export function resolve(g, items) {
  const by = new Map(); for (const b of g.bones) if (!by.has(b.name)) by.set(b.name, b);
  return items.flatMap((s) => { const b = by.get(s.bone) ?? boneOf(g, s.bone), c = b && cubesOf(b)[s.index]; return c && (boxUv(c) ? s.face == null : s.face != null && Array.isArray(c.uv[s.face]?.uv)) ? [{ ...s, b, c }] : []; });
}
const sizeOf = ({ c, face }) => c.uv[face].uv_size ?? faceDims(vec(c.size), face);
/** Sitio que ocupa: [x0, y0, x1, y1]. En UV de caja, el de todas sus caras. */
export function rectOf(x) {
  if (x.face != null) { const [u, v] = x.c.uv[x.face].uv, z = sizeOf(x); return [Math.min(u, u + z[0]), Math.min(v, v + z[1]), Math.max(u, u + z[0]), Math.max(v, v + z[1])]; }
  return union(Object.values(faceUv(x.c, vec(x.c.size), x.c.mirror ?? x.b.mirror ?? false)).filter(({ r }) => r[0] !== r[2] && r[1] !== r[3]).map(({ r }) => [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3])])) ?? [...(x.c.uv ?? [0, 0]), ...(x.c.uv ?? [0, 0])];
}
function union(l) { if (!l.length) return null; const o = [Infinity, Infinity, -Infinity, -Infinity]; for (const r of l) { o[0] = Math.min(o[0], r[0]); o[1] = Math.min(o[1], r[1]); o[2] = Math.max(o[2], r[2]); o[3] = Math.max(o[3], r[3]); } return o; }
export const frameOf = (list) => union(list.map(rectOf));

const n6 = (v) => round(v, 6), to = (v, k) => (k ? n6(Math.round(v / k) * k) : n6(v));
/**
 * Cambia el UV de una lista conservando las distancias. t es una de estas cosas:
 * { by } mover · { frame, snap } llevar el conjunto a ese marco · { turn: 90 } girar a la derecha · { flip: 'x'|'y' } reflejar · { snap, whole: true } ajustar a píxeles.
 * from son los valores de partida (por defecto, los actuales). Las piezas con UV de caja solo se mueven y se ajustan. Devuelve cuántas caras o piezas cambian.
 */
export function change(list, t, from = list) {
  const faces = from.filter((x) => x.face != null), f = t.by || t.whole ? null : frameOf(faces); let n = 0;
  const next = from.map((x) => {
    if (x.face == null) { const u = x.c.uv ?? [0, 0]; return t.by ? { uv: [n6(u[0] + t.by[0]), n6(u[1] + t.by[1])] } : t.whole ? { uv: u.map((v) => to(v, t.snap)) } : null; }
    const q = x.c.uv[x.face], o = q.uv, z = sizeOf(x);
    if (t.by) return { uv: [n6(o[0] + t.by[0]), n6(o[1] + t.by[1])] };
    const span = (a, b, k) => { const s = [0, 1].map((i) => n6(b[i] - a[i])); return { uv: a, uv_size: k ? s.map((v, i) => (Math.abs(v) < k - 1e-6 && z[i] ? Math.sign(z[i]) * k : v)) : s }; };
    if (t.whole) return span([to(o[0], t.snap), to(o[1], t.snap)], [to(o[0] + z[0], t.snap), to(o[1] + z[1], t.snap)], t.snap);
    if (t.frame) { const one = faces.length === 1, at = (v, i) => { const w = f[i + 2] - f[i]; return to(w ? t.frame[i] + ((v - f[i]) * (t.frame[i + 2] - t.frame[i])) / w : t.frame[i], one ? 0 : t.snap); }; return span([at(o[0], 0), at(o[1], 1)], [at(o[0] + z[0], 0), at(o[1] + z[1], 1)], t.snap); }
    if (t.flip) { const i = t.flip === 'x' ? 0 : 1, a = [...o], s = [...z]; a[i] = n6(f[i] + f[i + 2] - o[i]); s[i] = -z[i]; return { uv: a, uv_size: s }; }
    // Un cuarto de vuelta a la derecha: la esquina superior izquierda del conjunto no se mueve y la cara gira al revés para verse igual
    return { uv: [n6(f[0] + f[3] - (o[1] + z[1])), n6(f[1] + o[0] - f[0])], uv_size: [z[1], z[0]], rot: ((+q.uv_rotation || 0) + 270) % 360 };
  });
  list.forEach((x, i) => { const v = next[i]; if (!v) return; n++; if (x.face == null) { x.c.uv = v.uv; return; } const q = x.c.uv[x.face]; q.uv = v.uv; if (v.uv_size) q.uv_size = v.uv_size; if (v.rot !== undefined) { if (v.rot) q.uv_rotation = v.rot; else delete q.uv_rotation; } });
  return n;
}

/**
 * Caras que se salen de la textura y caras que pisan otra pieza. k: píxeles de imagen por unidad de UV.
 * outside es un conjunto de claves; over dice con qué pieza coincide cada una.
 */
export function uvIssues(g, w, h, k = 1) {
  const outside = new Set(), over = new Map(), all = [], W = Math.min(4096, Math.max(1, Math.round(w * k))), H = Math.min(4096, Math.max(1, Math.round(h * k))), kx = W / w, ky = H / h, names = [''], one = new Int32Array(W * H), two = new Int32Array(W * H);
  for (const b of g.bones) cubesOf(b).forEach((c, index) => {
    names.push(pieceKey(b.name, index)); const me = names.length - 1;
    for (const [face, { r }] of Object.entries(faceUv(c, vec(c.size), c.mirror ?? b.mirror ?? false))) {
      const x0 = Math.min(r[0], r[2]), y0 = Math.min(r[1], r[3]), x1 = Math.max(r[0], r[2]), y1 = Math.max(r[1], r[3]); if (x0 === x1 || y0 === y1) continue;
      const key = faceKey({ bone: b.name, index, face }); if (x0 < -1e-6 || y0 < -1e-6 || x1 > w + 1e-6 || y1 > h + 1e-6) outside.add(key);
      const q = [Math.max(0, Math.floor(x0 * kx + 1e-4)), Math.max(0, Math.floor(y0 * ky + 1e-4)), Math.min(W, Math.ceil(x1 * kx - 1e-4)), Math.min(H, Math.ceil(y1 * ky - 1e-4))]; all.push([key, me, q]);
      for (let y = q[1]; y < q[3]; y++) for (let i = y * W + q[0], e = y * W + q[2]; i < e; i++) if (!one[i]) one[i] = me; else if (one[i] !== me) two[i] = me;
    }
  });
  for (const [key, me, q] of all) { let hit = 0; for (let y = q[1]; y < q[3] && !hit; y++) for (let i = y * W + q[0], e = y * W + q[2]; i < e; i++) if (two[i]) { hit = one[i] === me ? two[i] : one[i]; break; } if (hit) over.set(key, names[hit]); }
  return { outside, over };
}

/** Sitio en la textura de cada cara, con lo que está mal, para enseñarlo. bones: solo esos huesos. k: píxeles de imagen por unidad. */
export function uvMap(g, { bones, k = 1 } = {}) {
  const d = g.description, w = +d.texture_width || 64, h = +d.texture_height || 64, { outside, over } = uvIssues(g, w, h, k), pieces = [], at = new Map(), want = bones?.length ? new Set(uvItems(g, { bones }).map((s) => pieceKey(s.bone, s.index))) : null;
  const flat = (r) => [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3])];
  for (const b of g.bones) cubesOf(b).forEach((c, index) => { const key = pieceKey(b.name, index), faces = Object.entries(faceUv(c, vec(c.size), c.mirror ?? b.mirror ?? false)).map(([face, { r }]) => ({ face, r: flat(r) })).filter(({ r }) => r[0] !== r[2] && r[1] !== r[3]), p = { bone: b.name, index, name: `${b.name}[${index}]`, faces }; at.set(key, p); if (!want || want.has(key)) pieces.push(p); });
  const out = [], hit = [];
  for (const p of pieces) {
    const o = [], by = new Map();
    for (const f of p.faces) { const key = faceKey({ ...p, face: f.face }); if (outside.has(key)) { f.bad = 'out'; o.push(f.face); } const q = at.get(over.get(key)); if (q) { f.bad ??= 'over'; const same = q.faces.some((x) => x.r.every((v, i) => Math.abs(v - f.r[i]) < 1e-6)), e = by.get(q.name) ?? by.set(q.name, { faces: [], same: true }).get(q.name); e.faces.push(f.face); e.same &&= same; } }
    if (o.length) out.push({ piece: p.name, faces: o }); for (const [other, e] of by) hit.push({ piece: p.name, faces: e.faces, other, same: e.same });
  }
  return { w, h, pieces, outside: out, over: hit };
}

/** Elementos de los huesos o piezas que se piden, para edit_model. Sin nada, todo el modelo. */
export function uvItems(g, { bone, bones, index, cubes, items, faces } = {}) {
  const bad = (m) => { throw new Error(m); }, find = (n) => boneOf(g, n) ?? bad(`No existe el hueso «${n}»`), fs = faces === undefined || faces === 'all' ? FACES : [faces].flat().flatMap((f) => (f === 'sides' ? ['north', 'south', 'east', 'west'] : FACES.includes(f) ? [f] : bad('Cara desconocida: ' + f)));
  const only = cubes ?? (index !== undefined ? [index].flat() : null), out = new Map();
  const add = (b, i, l) => { const c = cubesOf(b)[i] ?? bad(`«${b.name}» no tiene el cubo ${i}`); for (const f of boxUv(c) ? [null] : l.filter((x) => c.uv[x])) { const s = { bone: b.name, index: i, face: f }; out.set(faceKey(s), s); } };
  if (items !== undefined && !Array.isArray(items)) bad('«items» es una lista de { bone, index, faces }');
  if (items) for (const x of items) { const b = find(x?.bone); for (const i of x.index === undefined ? cubesOf(b).keys() : [x.index].flat()) add(b, i, x.faces === undefined ? fs : [x.faces].flat()); }
  if (!items || bone !== undefined || bones !== undefined) for (const b of bones ? bones.map(find) : bone !== undefined ? [find(bone)] : g.bones) for (const i of only ?? cubesOf(b).keys()) add(b, i, fs);
  return [...out.values()];
}
