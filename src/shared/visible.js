/**
 * Piezas ocultas en el taller 3D. Es solo una ayuda para trabajar: nunca cambia el modelo.
 * Se guarda como un conjunto de claves: el nombre del hueso (lo suyo propio) o «hueso\nnúmero» para cada cubo.
 */
import { boneOf, cubesOf, descendants } from './geo.js';
import { itemsOf, piecesOf } from './workfile.js';

export const keyOf = (bone, index) => (index == null ? bone : bone + '\n' + index);
export const splitKey = (k) => { const i = k.lastIndexOf('\n'); return i < 0 ? { bone: k, index: null } : { bone: k.slice(0, i), index: +k.slice(i + 1) }; };
const ofBone = (b) => [b.name, ...cubesOf(b).map((_, i) => keyOf(b.name, i))];
/** Todo lo que se oculta al ocultar unas piezas. Un hueso arrastra lo que lleva dentro. */
export function keysOf(g, items) {
  const out = new Set();
  for (const s of items) { const b = boneOf(g, s.bone); if (!b) continue; if (s.index != null) { if (cubesOf(b)[s.index]) out.add(keyOf(b.name, s.index)); } else for (const x of [b, ...descendants(g, b.name)]) for (const k of ofBone(x)) out.add(k); }
  return out;
}
export const allKeys = (g) => new Set(g.bones.flatMap(ofBone));
/** Lo que queda fuera de unas piezas, sin contar huesos que no dibujan nada ni los que sostienen lo elegido. */
export function othersOf(g, items) {
  const mine = keysOf(g, items), holds = new Set(items.map((s) => s.bone)), bare = new Set(g.bones.filter((b) => !cubesOf(b).length && !b.poly_mesh && !b.texture_meshes && !b.locators).map((b) => b.name));
  return [...allKeys(g)].filter((k) => !mine.has(k) && !holds.has(k) && !bare.has(k));
}
/** Estado de cada hueso contando lo que lleva dentro: on, off o mixed. Mandan los cubos; sin ellos, el propio hueso. */
export function statesOf(g, hidden) {
  const by = new Map(g.bones.map((b) => [b.name.toLowerCase(), b])), sum = new Map(g.bones.map((b) => [b.name, [0, 0, 0, 0]]));
  for (const b of g.bones) {
    const n = cubesOf(b).length, off = cubesOf(b).reduce((a, _, i) => a + hidden.has(keyOf(b.name, i)), 0), seen = new Set();
    for (let p = b; p && !seen.has(p); p = p.parent ? by.get(p.parent.toLowerCase()) : null) { seen.add(p); const q = sum.get(p.name); q[0] += n; q[1] += off; q[2]++; q[3] += hidden.has(b.name); }
  }
  return new Map([...sum].map(([k, [n, off, bones, boff]]) => { const [a, b] = n ? [n, off] : [bones, boff]; return [k, !b ? 'on' : b === a ? 'off' : 'mixed']; }));
}
/** Cuántas piezas hay ocultas: cubos, o huesos si lo oculto no tiene ninguno. */
export function countHidden(g, hidden) { let c = 0, b = 0; for (const k of hidden) if (splitKey(k).index == null) b++; else c++; return c || b; }

// ---------- Que lo oculto siga a su pieza ----------
const TAG = '__oculto';
/** Aplica un cambio al modelo llevando la marca con cada cubo, para que no pase a otro si cambian de número. */
export function keeping(g, { hidden, only }, fn) {
  if (!hidden.size) { fn(); return { hidden, only }; }
  const was = new Set([...hidden].filter((k) => splitKey(k).index == null)), out = new Set(), solo = new Set([...only].filter((k) => was.has(k)));
  for (const b of g.bones) cubesOf(b).forEach((c, i) => { const k = keyOf(b.name, i); if (hidden.has(k)) c[TAG] = only.has(k) ? 2 : 1; });
  try { fn(); } finally { for (const b of g.bones) { if (was.has(b.name)) out.add(b.name); cubesOf(b).forEach((c, i) => { if (c[TAG]) { if (c[TAG] === 2) solo.add(keyOf(b.name, i)); delete c[TAG]; out.add(keyOf(b.name, i)); } }); } }
  return { hidden: out, only: solo };
}
export const renameKeys = (hidden, map) => new Set([...hidden].map((k) => { const s = splitKey(k); return keyOf(map[s.bone] ?? s.bone, s.index); }));
/** Lo que se guarda en el archivo de trabajo. only marca lo que ocultó «Dejar solo la selección». */
export const toItems = (g, hidden, only) => { const l = [...hidden].map((k) => [k, splitKey(k)]).filter(([, s]) => { const b = boneOf(g, s.bone); return b && (s.index == null || cubesOf(b)[s.index]); }), items = itemsOf(g, l.map((x) => x[1])); return items.map((x, i) => (only?.has(l[i][0]) ? { ...x, only: true } : x)); };
export function fromItems(g, items) { const hidden = new Set(), only = new Set(); for (const x of items ?? []) for (const s of piecesOf(g, { items: [x] })) { const k = keyOf(s.bone, s.index); hidden.add(k); if (x.only) only.add(k); } return { hidden, only }; }
