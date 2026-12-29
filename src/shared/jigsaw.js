/**
 * Arma un edificio jigsaw como lo haría el juego: elige piezas de los pools, casa los bloques jigsaw y evita que se pisen.
 * No conoce el terreno: todas las piezas se colocan como «rigid». El reparto exacto por semilla no es el de Minecraft.
 */
import { T, Structure } from './nbt.js';
import { get, makeTurn, splitBlock, tooWide } from './structblock.js';
import { Clip, rng, StructEditor } from './structops.js';
import { dataBlocks } from './structview.js';
import { pieceKey } from './worldcheck.js';

const DIR = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]], FACE = ['down', 'up', 'north', 'south', 'west', 'east'], TOP = ['north', 'east', 'south', 'west'], OPP = { down: 'up', up: 'down', north: 'south', south: 'north', west: 'east', east: 'west' };
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});

/** Bloques jigsaw de una pieza. */
export function jigsawsOf(s) {
  const out = [];
  for (const d of dataBlocks(s)) if (get(d.be, 'id') === 'JigsawBlock' && d.block) out.push({ at: d.at, front: FACE[d.block.states.facing_direction ?? 1], top: d.block.states.facing_direction < 2 ? TOP[d.block.states.rotation ?? 0] : 'up', name: get(d.be, 'name') ?? '', target: get(d.be, 'target') ?? '', pool: get(d.be, 'target_pool') ?? '', final: get(d.be, 'final_state') ?? 'minecraft:air', joint: get(d.be, 'joint') ?? 'rollable', place: get(d.be, 'placement_priority') ?? 0, select: get(d.be, 'selection_priority') ?? 0 });
  return out;
}
/** Piezas de un pool con su peso. Las listas se colocan juntas. */
export function poolEntries(def) {
  const flat = (x) => { const t = String(x?.element_type ?? ''); return /list_pool_element$/.test(t) ? (x.elements ?? []).flatMap((q) => flat(obj(q.element ?? q))) : /single_pool_element$/.test(t) || typeof x?.location === 'string' ? [pieceKey(x.location)] : []; };
  return (def?.elements ?? []).map((e) => { const x = obj(e.element ?? e); return { weight: Math.max(1, Math.round(+e.weight || 1)), pieces: flat(x), empty: /empty_pool_element$/.test(String(x.element_type ?? '')) }; }).filter((e) => e.pieces.length || e.empty);
}

/**
 * @param {{start:string, startName?:string, depth:number, distance:number, height?:number, seed:number, pools:Map<string,object>, piece:(key:string)=>Structure|null, max?:number}} o
 * @returns {{placed:{key:string, at:number[], turn:number, depth:number, from:number}[], problems:string[], open:{at:number[], pool:string, why:string}[], lo:number[], hi:number[]}}
 */
export function assemble({ start, startName = '', depth = 7, distance = 80, height = 512, seed = 1, pools, piece, max = 400 }) {
  const rand = rng(seed), problems = new Set(), open = [], placed = [], cache = new Map(), turns = [0, 90, 180, 270].map((d) => makeTurn(d));
  const shuffle = (l) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const load = (key) => { if (!cache.has(key)) { const s = piece(key); if (!s) problems.add(`No existe la pieza «${key}»`); else if (tooWide(s.size)) problems.add(`«${key}» mide ${s.size.join(' × ')}: el juego no genera piezas de más de 64 de ancho o de fondo`); cache.set(key, s ? { size: s.size, jig: jigsawsOf(s) } : null); } return cache.get(key); };
  const pool = (id) => { const d = pools.get(id); if (!d) { if (id && id !== 'minecraft:empty') problems.add(`No existe el pool «${id}»`); return null; } return d; };
  /** Candidatas en orden de sorteo, con peso. */
  const draw = (d) => { const l = []; for (const e of poolEntries(d)) for (let i = 0; i < Math.min(e.weight, 150); i++) l.push(e); const seen = new Set(); return shuffle(l).filter((e) => !seen.has(e) && seen.add(e)); };
  const turned = (p, t) => p.jig.map((j) => ({ ...j, at: t.pos(j.at, p.size), front: t.dir(j.front), top: t.dir(j.top) }));
  const hit = (a, b) => a.lo.every((v, i) => v <= b.hi[i] && a.hi[i] >= b.lo[i]);
  const put = (keys, at, q, d, from) => { const n = placed.length; for (const key of keys) { const p = load(key); if (!p) continue; const t = turns[q], size = t.size(p.size); placed.push({ key, at, turn: q * 90, depth: d, from, lo: at, hi: at.map((v, i) => v + size[i] - 1), jig: turned(p, t), used: new Set(), inside: [] }); } return n; };

  const first = pool(start);
  if (!first) return { placed, problems: [...problems], open, lo: [0, 0, 0], hi: [0, 0, 0] };
  const pick = draw(first).find((e) => e.pieces.length && load(e.pieces[0]));
  if (!pick) { problems.add(`El pool «${start}» no tiene ninguna pieza que colocar`); return { placed, problems: [...problems], open, lo: [0, 0, 0], hi: [0, 0, 0] }; }
  put(pick.pieces, [0, 0, 0], Math.floor(rand() * 4), 0, -1);
  if (startName && !placed[0].jig.some((j) => j.name === startName)) problems.add(`La primera pieza no tiene un jigsaw llamado «${startName}»`);
  const c0 = placed[0].lo.map((v, i) => (v + placed[0].hi[i]) / 2), near = (b) => Math.max(Math.abs(b.lo[0] - c0[0]), Math.abs(b.hi[0] - c0[0]), Math.abs(b.lo[2] - c0[2]), Math.abs(b.hi[2] - c0[2])) <= distance && b.hi[1] - c0[1] <= height && c0[1] - b.lo[1] <= height;
  const queue = [0];
  while (queue.length) {
    const n = queue.shift(), me = placed[n];
    for (const j of shuffle(me.jig).sort((a, b) => b.select - a.select)) {
      if (me.entry === j.at.join() || !j.pool || j.pool === 'minecraft:empty') continue;
      const def = pool(j.pool); if (!def) { open.push({ at: j.at.map((v, i) => v + me.at[i]), pool: j.pool, why: 'no existe el pool' }); continue; }
      const spare = def.fallback && def.fallback !== 'minecraft:empty' ? pool(def.fallback) : null, list = [...(me.depth < depth ? draw(def) : []), ...(spare ? draw(spare) : [])];
      const d = DIR[FACE.indexOf(j.front)], from = j.at.map((v, i) => v + me.at[i]), to = from.map((v, i) => v + d[i]), within = to.every((v, i) => v >= me.lo[i] && v <= me.hi[i]);
      let ok = false, why = list.length ? 'ninguna pieza encaja' : me.depth >= depth ? 'se llegó a la profundidad máxima' : 'el pool está vacío', named = false, bump = false;
      for (const e of list) {
        if (e.empty) { ok = true; break; }
        const p = load(e.pieces[0]); if (!p) continue;
        for (const q of shuffle([0, 1, 2, 3])) {
          for (const k of shuffle(turned(p, turns[q]))) {
            if (k.name !== j.target) continue; named = true;
            if (k.front !== OPP[j.front] || (j.joint === 'aligned' && j.top !== k.top)) continue;
            const at = to.map((v, i) => v - k.at[i]), size = turns[q].size(p.size), b = { lo: at, hi: at.map((v, i) => v + size[i] - 1) };
            // Dentro de su pieza solo choca con lo que ya se puso dentro; fuera, con todas las demás
            const fits = within ? b.lo.every((v, i) => v >= me.lo[i] && b.hi[i] <= me.hi[i]) && !me.inside.some((x) => hit(b, placed[x])) : near(b) && !placed.some((x, i) => hit(b, x) && !(me.within !== undefined && i === me.within));
            if (!fits) { bump = true; continue; }
            if (placed.length + e.pieces.length > max) { problems.add(`El edificio pasa de ${max} piezas: se para aquí`); queue.length = 0; ok = true; break; }
            const id = put(e.pieces, at, q, me.depth + 1, n); placed[id].entry = k.at.join(); if (within) { me.inside.push(id); placed[id].within = n; } me.used.add(j.at.join());
            let i = 0; while (i < queue.length && placed[queue[i]].order >= j.place) i++; placed[id].order = j.place; queue.splice(i, 0, id);
            ok = true; break;
          }
          if (ok) break;
        }
        if (ok) break;
      }
      if (!ok) open.push({ at: from, pool: j.pool, why: !list.length ? why : !named ? `ninguna pieza tiene un jigsaw llamado «${j.target}»` : bump ? 'no queda sitio' : 'ningún jigsaw mira hacia el lado contrario' });
    }
  }
  const lo = [0, 1, 2].map((i) => Math.min(...placed.map((p) => p.lo[i]))), hi = [0, 1, 2].map((i) => Math.max(...placed.map((p) => p.hi[i])));
  // Conectores que nadie usó y que no piden nada: si están en una puerta, se queda abierta
  const loose = placed.flatMap((p) => p.jig.filter((j) => p.entry !== j.at.join() && !p.used.has(j.at.join()) && (!j.pool || j.pool === 'minecraft:empty') && j.target && j.target !== 'minecraft:empty').map((j) => j.at.map((v, i) => v + p.at[i])));
  return { placed: placed.map(({ key, at, turn, depth: d, from }) => ({ key, at, turn, depth: d, from })), problems: [...problems], open, loose, lo, hi };
}

/** Trozo listo para dibujar o pegar: girado y con cada jigsaw cambiado por su bloque final. */
export function pieceClip(s, turn, keepJigsaw = false) {
  const c = Clip.from(s, [0, 0, 0], s.size.map((v) => v - 1), { all: true });
  if (!keepJigsaw) for (const j of jigsawsOf(s)) {
    const k = (j.at[0] * s.size[1] + j.at[1]) * s.size[2] + j.at[2]; let b; try { b = splitBlock(j.final); } catch { b = { name: 'minecraft:air', states: {} }; }
    if (b.name === 'minecraft:structure_void') { c.layers[0][k] = -1; c.data.delete(k); continue; }
    let i = c.blocks.findIndex((x) => x.name === b.name && JSON.stringify(x.states) === JSON.stringify(b.states));
    if (i < 0) i = c.blocks.push({ ...b, nbt: new Map([['name', { t: T.String, v: b.name }], ['states', { t: T.Compound, v: new Map(Object.entries(b.states).map(([q, v]) => [q, typeof v === 'boolean' ? { t: T.Byte, v: +v } : typeof v === 'number' ? { t: T.Int, v } : { t: T.String, v }])) }], ['version', { t: T.Int, v: s.palette[0]?.version ?? 18168865 }]]) }) - 1;
    c.layers[0][k] = i; c.data.delete(k);
  }
  return c.turn(makeTurn(turn));
}

/** Pools y estructuras jigsaw de unos JSON, y lo que se puede armar con ellos. */
export function jigsawSources(docs) {
  const pools = new Map(), structs = new Map();
  for (const j of docs) { const p = j?.['minecraft:template_pool'], s = j?.['minecraft:jigsaw']; if (p?.description?.identifier) pools.set(p.description.identifier, p); if (s?.description?.identifier) structs.set(s.description.identifier, s); }
  const far = (v) => (typeof v === 'number' ? v : v?.horizontal);
  return { pools, structs, opts: [...[...structs].map(([id, s]) => ({ id, start: s.start_pool, startName: s.start_jigsaw_name, depth: s.max_depth, far: far(s.max_distance_from_center) })), ...[...pools.keys()].map((id) => ({ id, pool: true, start: id }))] };
}
/** Claves de todas las piezas que nombran los pools. */
export function poolPieces(pools) {
  const out = new Set(), walk = (x) => { if (typeof x?.location === 'string') out.add(pieceKey(x.location)); for (const v of Object.values(x ?? {})) if (v && typeof v === 'object') walk(v); };
  for (const p of pools.values()) walk(p.elements);
  return [...out];
}
/** Une las piezas colocadas en una sola estructura. */
export function joinPieces(r, files) {
  const size = r.hi.map((v, i) => v - r.lo[i] + 1);
  if (size.some((v) => v > 512) || size[0] * size[1] * size[2] > 2e7) throw new Error(`Mide ${size.join(' × ')}: es demasiado grande para una sola estructura`);
  const s = Structure.create(size), e = new StructEditor(s); s.layers[0].fill(-1);
  for (const p of r.placed) { e.begin(); e.paste(pieceClip(files.get(p.key), p.turn), p.at.map((v, i) => v - r.lo[i])); }
  return s;
}
