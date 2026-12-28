/**
 * Cambios con vuelta atrás sobre una estructura abierta. La ventana usa las mismas operaciones que Claude:
 * aquí se aplican todas o ninguna y se guarda solo la diferencia.
 */
import { T } from './nbt.js';
import { get, cloneNbt } from './structblock.js';
import { StructEditor } from './structops.js';

const struct = (s) => get(s.nbt.root, 'structure');
function setEntities(s, { t, items }) { const l = get(struct(s), 'entities'); if (l) { l.t = t; l.items = items; } s.entities = items; }
function setLayers(s, layers) { const l = get(struct(s), 'block_indices').items; while (l.length < layers.length) l.push({ t: T.Int, items: null }); l.length = layers.length; s.layers = layers; s.syncLayers(); }
function setData(s, list) { s.blockData.clear(); for (const [k, v] of list) s.blockData.set(k, v); }
function cutPalette(s, n) { s.palette.length = n; const l = get(s.paletteNbt, 'block_palette'); if (l) l.items.length = n; }

/** Estado completo, barato de guardar: las listas grandes se copian y lo demás se comparte. */
function photo(s) {
  const l = get(struct(s), 'entities');
  return { size: [...s.size], layers: s.layers.map((x) => x.slice()), data: s.blockData ? [...s.blockData] : null, ents: { t: l?.t ?? T.End, items: [...s.entities] }, pal: s.palette.length };
}
function back(s, p) {
  cutPalette(s, p.pal); s.size = [...p.size]; get(s.nbt.root, 'size').items = Int32Array.from(p.size); setLayers(s, p.layers);
  if (p.data) setData(s, p.data); setEntities(s, p.ents);
}
const sameList = (a, b) => a.length === b.length && a.every((x, i) => x[0] === b[i][0] && x[1] === b[i][1]);

/** Operaciones que cambian entidades guardadas: antes de hacerlas se trabaja con copias. */
const MOVES = new Set(['add_entity', 'move_entity', 'remove_entity', 'set_entity_data', 'move', 'rotate', 'mirror', 'paste', 'join', 'resize', 'crop', 'expand_room']);

/**
 * Aplica operaciones. Si una falla, la estructura queda como estaba y se lanza el error.
 * @returns {{change:object|null, log:string[], notes:string[], rooms:object[]}} change es null si nada cambió
 */
export function transact(s, ops, opt = {}) {
  const was = photo(s), ent = ops.some((o) => MOVES.has(o?.op)), rooms = [];
  let e;
  try {
    if (ent) setEntities(s, { t: was.ents.t, items: s.entities.map((x) => cloneNbt(T.Compound, x)) });
    if (s.blockData) for (const o of ops) if (o?.op === 'set_block_data' && Array.isArray(o.at)) { const k = String(s.index(...o.at.map(Math.round))), d = s.blockData.get(k); if (d) s.blockData.set(k, { t: d.t, v: cloneNbt(d.t, d.v) }); }
    e = new StructEditor(s, opt);
    if (opt.clips) e.clips = opt.clips;
    ops.forEach((o, i) => { const r = e.run(o, i); if (r.room) rooms.push(r.room); });
  } catch (err) { back(s, was); throw err; }
  const change = { pal: [was.pal, s.palette.slice(was.pal), (get(s.paletteNbt, 'block_palette')?.items ?? []).slice(was.pal)] };
  const now = s.blockData ? [...s.blockData] : null;
  let any = false;
  if (now && !sameList(was.data, now)) { change.data = [was.data, now]; any = true; }
  if (ent) { const l = get(struct(s), 'entities'); change.ents = [was.ents, { t: l?.t ?? T.End, items: [...s.entities] }]; any = true; }
  if (was.size.some((v, i) => v !== s.size[i]) || was.layers.length !== s.layers.length) { change.full = [{ size: was.size, layers: was.layers }, { size: [...s.size], layers: s.layers.map((x) => x.slice()) }]; any = true; } else {
    const [A, W] = was.layers, [B, X] = s.layers, idx = [];
    for (let i = 0; i < A.length; i++) if (A[i] !== B[i] || (W && W[i] !== X[i])) idx.push(i);
    const pickAt = (l) => (l ? Int32Array.from(idx, (i) => l[i]) : null);
    Object.assign(change, { idx: Int32Array.from(idx), a: pickAt(A), b: pickAt(B), wa: pickAt(W), wb: pickAt(X) });
    if (idx.length) any = true;
  }
  if (!any) cutPalette(s, was.pal);
  return { change: any ? change : null, log: e.log, notes: [...e.notes], rooms };
}

/** Rehace (dir 1) o deshace (dir -1). Devuelve true si cambió el tamaño o el reparto de capas. */
export function applyChange(s, c, dir) {
  const k = dir > 0 ? 1 : 0;
  if (dir > 0) { s.palette.push(...c.pal[1]); const l = get(s.paletteNbt, 'block_palette'); if (l && c.pal[2].length) { l.t = T.Compound; l.items.push(...c.pal[2]); } }
  if (c.full) { const q = c.full[k]; s.size = [...q.size]; get(s.nbt.root, 'size').items = Int32Array.from(q.size); setLayers(s, q.layers.map((x) => x.slice())); } else {
    const [A, W] = s.layers, v = dir > 0 ? c.b : c.a, w = dir > 0 ? c.wb : c.wa;
    c.idx.forEach((i, j) => { A[i] = v[j]; if (W && w) W[i] = w[j]; });
  }
  if (c.data) setData(s, c.data[k]);
  if (c.ents) setEntities(s, { t: c.ents[k].t, items: [...c.ents[k].items] });
  if (dir < 0) cutPalette(s, c.pal[0]);
  return !!c.full;
}
/** Memoria aproximada de un cambio, para no guardar un historial enorme. */
export const changeSize = (c) => (c.full ? c.full.reduce((n, q) => n + q.layers.reduce((a, l) => a + l.byteLength, 0), 0) : c.idx.byteLength * 5) + ((c.data?.[0].length ?? 0) + (c.data?.[1].length ?? 0)) * 16;
