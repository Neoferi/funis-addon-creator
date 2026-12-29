/**
 * Edición de estructuras por operaciones. Trabaja sobre una copia en memoria: si una operación falla
 * se lanza un error y quien llama no guarda nada.
 */
import { T, Structure, readNbt, blockKey } from './nbt.js';
import { fromSnbt } from './snbt.js';
import { shapeOps } from './structshape.js';
import { get, cloneNbt, makeBlock, splitBlock, passable, fullBlock, isDecor, hangs, isWater, AIR, makeTurn, turnStates, turnData, oddStates, label } from './structblock.js';

const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], SIDE4 = [[0, 1, 'south'], [-1, 0, 'west'], [0, -1, 'north'], [1, 0, 'east']];
const MAX = 512, MAXN = 2e7;
export const rng = (seed = 1) => { let a = (Math.trunc(+seed) || 1) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
/** Ruido suave de 0 a 1, igual para la misma semilla. */
function noise(seed) {
  const h = (x, y, z) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(seed | 0, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
  const f = (t) => t * t * (3 - 2 * t), l = (a, b, t) => a + (b - a) * t;
  return (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = f(x - X), v = f(y - Y), w = f(z - Z); return l(l(l(h(X, Y, Z), h(X + 1, Y, Z), u), l(h(X, Y + 1, Z), h(X + 1, Y + 1, Z), u), v), l(l(h(X, Y, Z + 1), h(X + 1, Y, Z + 1), u), l(h(X, Y + 1, Z + 1), h(X + 1, Y + 1, Z + 1), u), v), w); };
}
const point = (v, name) => { if (!Array.isArray(v) || v.length !== 3 || !v.every((x) => Number.isFinite(x))) throw new Error(`«${name}» debe ser una posición [x, y, z]`); return v.map(Math.round); };
const num = (v, name, d, lo = -Infinity, hi = Infinity) => { if (v === undefined || v === null) { if (d === undefined) throw new Error(`Falta «${name}»`); return d; } if (!Number.isFinite(v) || v < lo || v > hi) throw new Error(`«${name}» debe ser un número${lo > -Infinity ? ` entre ${lo} y ${hi === Infinity ? 'más' : hi}` : ''}`); return v; };
const cmpd = (o) => new Map(o);

/** Parte de una estructura, con todo lo que contiene, para pegarla en otro sitio. */
export class Clip {
  static from(s, lo, hi, { entities = true, all = false } = {}) {
    const c = new Clip(), size = (c.size = hi.map((x, i) => x - lo[i] + 1)), n = size[0] * size[1] * size[2];
    c.layers = [new Int32Array(n), new Int32Array(n).fill(-1)]; c.data = new Map(); c.entities = [];
    const pal = get(s.paletteNbt, 'block_palette')?.items ?? [];
    c.blocks = s.palette.map((b, i) => ({ name: b.name, states: { ...b.states }, nbt: cloneNbt(T.Compound, pal[i]) }));
    let k = 0;
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++, k++) {
      const i = s.index(x, y, z); c.layers[0][k] = s.layers[0][i]; if (s.layers[1]) c.layers[1][k] = s.layers[1][i];
      const d = s.blockData?.get(String(i)); if (d) c.data.set(k, { t: d.t, v: cloneNbt(d.t, d.v), off: shift(d.v, originOf(s), [x, y, z]) });
    }
    if (entities) for (const e of s.entities) { const p = localPos(s, e); if (p && (all || p.every((v, i) => v >= lo[i] && v < hi[i] + 1))) c.entities.push({ pos: p.map((v, i) => v - lo[i]), nbt: cloneNbt(T.Compound, e) }); }
    return c;
  }
  /** Deja solo lo que cae en alguna de estas cajas; lo demás no se pega. */
  only(boxes) {
    const has = (p) => boxes.some(([a, b]) => p.every((v, i) => v >= a[i] && v <= b[i])); let k = 0;
    for (let x = 0; x < this.size[0]; x++) for (let y = 0; y < this.size[1]; y++) for (let z = 0; z < this.size[2]; z++, k++) if (!has([x, y, z])) { this.layers[0][k] = this.layers[1][k] = -1; this.data.delete(k); }
    this.entities = this.entities.filter((e) => has(e.pos.map(Math.floor)));
    return this;
  }
  turn(t) {
    if (t.none) return this;
    const c = new Clip(), [sx, sy, sz] = this.size, size = (c.size = t.size(this.size)), n = this.layers[0].length;
    c.all = this.all;
    c.layers = [new Int32Array(n), new Int32Array(n)]; c.data = new Map();
    let k = 0;
    for (let x = 0; x < sx; x++) for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++, k++) {
      const p = t.pos([x, y, z], this.size), m = (p[0] * size[1] + p[1]) * size[2] + p[2];
      c.layers[0][m] = this.layers[0][k]; c.layers[1][m] = this.layers[1][k];
      const d = this.data.get(k); if (d) { const v = cloneNbt(d.t, d.v), be = get(v, 'block_entity_data'); if (be) { turnData(be, t); const px = be.get('pairx'), pz = be.get('pairz'); if (px && pz && be.get('x') && be.get('z')) { const w = t.pos([px.v - be.get('x').v, 0, pz.v - be.get('z').v], [1, 1, 1]); px.v = be.get('x').v + w[0]; pz.v = be.get('z').v + w[2]; } } c.data.set(m, { t: d.t, v, off: d.off }); }
    }
    c.blocks = this.blocks.map((b) => { const states = turnStates(b.name, b.states, t), nbt = cloneNbt(T.Compound, b.nbt), st = nbt.get('states'); if (st) { const old = st.v; st.v = new Map(Object.entries(states).map(([key, v]) => { const was = old.get(key) ?? [...old.values()].find((x) => x.t === (typeof v === 'string' ? T.String : x.t)); return [key, { t: typeof v === 'string' ? T.String : typeof v === 'boolean' ? T.Byte : was?.t ?? T.Int, v: typeof v === 'boolean' ? +v : v }]; })); } return { name: b.name, states, nbt }; });
    c.entities = this.entities.map((e) => { const nbt = cloneNbt(T.Compound, e.nbt), r = get(nbt, 'Rotation')?.items; if (r?.length) r[0] = t.yaw(r[0]); const m = get(nbt, 'Motion')?.items; if (m?.length === 3) { const w = t.pos([m[0], 0, m[2]], [0, 0, 0], false); m[0] = w[0] || 0; m[2] = w[2] || 0; } return { pos: t.pos(e.pos, this.size, false), nbt }; });
    return c;
  }
}
/** Lo que se aparta la posición guardada en un bloque de la que le toca. Se conserva: el juego la escribe a su manera según cómo se guardó. */
function shift(v, origin, p) { const be = get(v, 'block_entity_data'), l = ['x', 'y', 'z'].map((k, i) => (get(be, k) ?? NaN) - origin[i] - p[i]); return l.every(Number.isFinite) ? l : [0, 0, 0]; }
const originOf = (s) => { const o = get(s.nbt.root, 'structure_world_origin')?.items; return o?.length === 3 ? [...o] : [0, 0, 0]; };
/** Posición de una entidad dentro de la estructura. */
export function localPos(s, e) { const p = get(e, 'Pos')?.items; return p?.length === 3 ? [...p].map((v, i) => v - originOf(s)[i]) : null; }

export class StructEditor {
  /** @param {{blocks?:Map, own?:Function, files?:Map<string,Structure>}} o */
  constructor(s, { blocks = null, own, files = new Map(), known = null } = {}) {
    Object.assign(this, { s, blocks, own, files, known, clips: new Map(), notes: new Set(), log: [] });
    this.begin();
  }
  begin() { this.cache = new Map(); this.mask = null; this.count = 0; this.out = 0; }
  get origin() { return originOf(this.s); }
  block(p) { return p < 0 ? null : this.s.palette[p]; }
  at(x, y, z) { return this.block(this.s.at(x, y, z)); }

  /** Índice de paleta de un bloque escrito por el usuario; -1 para «void». */
  spec(b, name = 'block') {
    if (b === undefined || b === null) throw new Error(`Falta «${name}»`);
    if (b === 'void') return -1;
    const k = JSON.stringify(b);
    if (!this.cache.has(k)) { const m = makeBlock(b, this.blocks); this.cache.set(k, this.s.paletteIndex(m.name, m.states)); }
    return this.cache.get(k);
  }
  /** Uno o varios bloques con peso. Devuelve una función que elige. */
  pick(b, rand, name = 'block') {
    if (!Array.isArray(b)) { const p = this.spec(b, name); return () => p; }
    if (!b.length) throw new Error(`«${name}» está vacío`);
    const l = b.map((x) => (x && typeof x === 'object' && x.block !== undefined ? [this.spec(x.block, name), num(x.weight, 'weight', 1, 0)] : [this.spec(x, name), 1])), sum = l.reduce((a, x) => a + x[1], 0);
    if (!(sum > 0)) throw new Error(`Los pesos de «${name}» suman 0`);
    return () => { let r = rand() * sum; for (const [p, w] of l) if ((r -= w) < 0) return p; return l.at(-1)[0]; };
  }
  /** ¿Cumple la casilla i alguno de estos filtros? Admite air, void, solid, water, data, decor, comodines y estados. */
  match(list) {
    const l = [].concat(list).map((f) => {
      if (['air', 'void', 'solid', 'water', 'data', 'decor'].includes(f)) return f;
      const b = splitBlock(f), re = new RegExp('^' + b.name.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
      if (this.blocks && !b.name.includes('*') && !this.blocks.has(b.name) && !this.s.palette.some((p) => p.name === b.name)) makeBlock(b.name, this.blocks);
      return (x) => re.test(x.name) && Object.entries(b.states).every(([k, v]) => { const w = x.states[k] ?? x.states['minecraft:' + k]; return w === v || String(w) === String(v) || (typeof w === 'boolean' && +w === v); });
    }), memo = new Map(), data = l.includes('data');
    const test = (p) => { const b = this.block(p); return l.some((f) => (typeof f === 'function' ? !!b && f(b) : f === 'void' ? !b : f === 'air' ? !!b && AIR.has(b.name) : f === 'solid' ? !!b && !passable(b, this.own) : f === 'water' ? !!b && isWater(b.name) : f === 'decor' ? isDecor(b) : false)); };
    return (i) => { const p = this.s.layers[0][i]; if (!memo.has(p)) memo.set(p, test(p)); return memo.get(p) || (data && !!this.s.blockData?.has(String(i))) || (l.includes('water') && this.wet(i)); };
  }
  wet(i) { const w = this.s.layers[1]?.[i] ?? -1; return w >= 0 && isWater(this.s.palette[w].name); }
  setMask(m) {
    this.mask = null;
    if (!m) return;
    if (typeof m !== 'object' || Array.isArray(m) || !(m.only || m.protect)) throw new Error('«mask» necesita only (solo cambiar estos bloques) o protect (no tocar estos bloques)');
    const only = m.only && this.match(m.only), no = m.protect && this.match(m.protect);
    this.mask = (i) => (!only || only(i)) && !no?.(i);
  }
  /** Único punto que cambia una casilla. Devuelve true si se podía cambiar. */
  put(x, y, z, p, water) {
    if (!this.s.inside(x, y, z)) { this.out++; return false; }
    const i = this.s.index(x, y, z);
    if (this.mask && !this.mask(i)) return false;
    const [a, b] = this.s.layers, w = water === undefined ? -1 : water;
    if (a[i] === p && (b?.[i] ?? -1) === w) return true;
    if (a[i] !== p) this.s.blockData?.delete(String(i));
    a[i] = p; if (b) b[i] = w;
    this.count++;
    return true;
  }
  zone(o, whole = true) {
    if (!o.from && !o.to && whole) return [[0, 0, 0], this.s.size.map((v) => v - 1)];
    const a = point(o.from, 'from'), b = point(o.to, 'to');
    return [a.map((v, i) => Math.min(v, b[i])), a.map((v, i) => Math.max(v, b[i]))];
  }
  each([lo, hi], fn) {
    const a = lo.map((v) => Math.max(0, v)), b = hi.map((v, i) => Math.min(this.s.size[i] - 1, v)), n = (q, w) => (w[0] - q[0] + 1) * (w[1] - q[1] + 1) * (w[2] - q[2] + 1);
    if (a.some((v, i) => v > b[i])) throw new Error(`La zona ${JSON.stringify([lo, hi])} queda fuera de la estructura, que mide ${this.s.size.join(' × ')}`);
    this.out += n(lo, hi) - n(a, b);
    for (let x = a[0]; x <= b[0]; x++) for (let y = a[1]; y <= b[1]; y++) for (let z = a[2]; z <= b[2]; z++) fn(x, y, z);
  }
  fill(o, zone, inside, border) {
    const rand = rng(o.seed), put = this.pick(o.block, rand), water = o.waterlogged ? this.spec('water') : undefined, hollow = o.hollow === true, th = num(o.thickness, 'thickness', 1, 1, 64), clear = hollow && o.inside !== undefined ? this.pick(o.inside, rand, 'inside') : null;
    this.each(zone, (x, y, z) => { if (!inside(x, y, z)) return; if (hollow && !border(x, y, z, th)) { if (clear) this.put(x, y, z, clear()); return; } this.put(x, y, z, put(), water); });
  }

  // ---------- Operaciones ----------
  run(o, i = 0) {
    const f = OPS[o?.op];
    if (!f) throw new Error(`Operación ${i + 1}: no existe «${o?.op}». Hay: ${Object.keys(OPS).join(', ')}`);
    this.begin();
    try { this.setMask(o.mask); const r = f(this, o) ?? {}; this.mask = null; const t = [r.text ?? `${this.count} bloques`, this.out && `${this.out} casillas quedaban fuera`].filter(Boolean).join(', '); this.log.push(`${o.op}: ${t}`); return r; } catch (e) { throw new Error(`Operación ${i + 1} (${o.op}): ${e.message}. No se ha guardado nada.`, { cause: e }); }
  }
  /** Pega un trozo. skip: qué casillas del trozo no se copian. */
  paste(c, at, { air = true, empty = false, entities = true, all = false } = {}) {
    const s = this.s, [ox, oy, oz] = this.origin, map = c.blocks.map(() => -2), pal = get(s.paletteNbt, 'block_palette');
    const to = (p) => {
      if (p < 0) return -1;
      if (map[p] === -2) { const b = c.blocks[p], key = blockKey(b.name, b.states), ver = get(b.nbt, 'version') ?? 0; let i = s.palette.findIndex((x) => x.key === key && (x.version ?? 0) === ver); if (i < 0) { pal.t = T.Compound; pal.items.push(b.nbt); i = s.palette.push({ name: b.name, states: b.states, version: get(b.nbt, 'version') ?? 0, key }) - 1; } map[p] = i; }
      return map[p];
    };
    const [sx, sy, sz] = c.size;
    if (at.some((v, i) => v >= s.size[i] || v + c.size[i] <= 0)) throw new Error(`Lo que se pega (${c.size.join(' × ')}) queda fuera de la estructura, que mide ${s.size.join(' × ')}. Amplíala antes con resize`);
    let k = 0;
    for (let x = 0; x < sx; x++) for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++, k++) {
      const p = c.layers[0][k], X = at[0] + x, Y = at[1] + y, Z = at[2] + z;
      if (p < 0 ? !empty : !air && AIR.has(c.blocks[p].name)) continue;
      if (!this.put(X, Y, Z, to(p), to(c.layers[1][k]))) continue;
      const key = String(s.index(X, Y, Z)), d = c.data.get(k);
      s.blockData?.delete(key);
      if (d && s.blockData) { const v = cloneNbt(d.t, d.v), be = get(v, 'block_entity_data'); const [a1, a2, a3] = d.off ?? [0, 0, 0]; if (be) place(be, [ox + X + a1, oy + Y + a2, oz + Z + a3]); s.blockData.set(key, { t: d.t, v }); }
    }
    if (entities) for (const e of c.entities) { const p = e.pos.map((v, i) => v + at[i]); if (all || p.every((v, i) => v >= 0 && v < s.size[i])) this.addEntity(cloneNbt(T.Compound, e.nbt), p, false); }
  }
  addEntity(nbt, p, fresh = true) {
    const o = this.origin, l = get(get(this.s.nbt.root, 'structure'), 'entities');
    l.t = T.Compound;
    if (l.items !== this.s.entities) this.s.entities = l.items;
    nbt.set('Pos', { t: T.List, v: { t: T.Float, items: p.map((v, i) => v + o[i]) } });
    if (!fresh && get(nbt, 'UniqueID') === undefined) { l.items.push(nbt); return; } // no lo tenía: así lo guardó el juego
    const ids = new Set(l.items.map((e) => get(e, 'UniqueID')));
    let id = get(nbt, 'UniqueID') ?? -4294967295n;
    while (ids.has(id)) id--;
    nbt.set('UniqueID', { t: T.Long, v: id });
    l.items.push(nbt);
  }
  /** Rehace la estructura con otro tamaño a partir de un trozo. */
  rebuild(size, at, c, fill = 'void') {
    if (size.some((v) => !Number.isInteger(v) || v < 1 || v > MAX) || size[0] * size[1] * size[2] > MAXN) throw new Error(`Tamaño no válido: ${size.join(' × ')}. Cada lado va de 1 a ${MAX}`);
    const s = this.s, n = size[0] * size[1] * size[2], f = this.spec(fill, 'fill'), l = get(get(s.nbt.root, 'structure'), 'entities');
    s.size = [...size]; s.layers = [new Int32Array(n).fill(f), new Int32Array(n).fill(-1)];
    const idx = get(get(s.nbt.root, 'structure'), 'block_indices'); while (idx.items.length < 2) idx.items.push({ t: T.Int, items: null });
    s.syncLayers(); get(s.nbt.root, 'size').items = Int32Array.from(size); s.blockData?.clear(); l.items = []; s.entities = l.items;
    this.paste(c, at, { empty: true, all: c.all && at.every((v) => !v) && size.every((v, i) => v === c.size[i]) });
  }
  /** La estructura entera, también con las entidades que se quedaron un poco fuera del borde. */
  whole() { const c = Clip.from(this.s, [0, 0, 0], this.s.size.map((v) => v - 1), { all: true }); c.all = true; return c; }
  /** Casillas unidas a una, sin salir de «ok». */
  flood(starts, ok) {
    const s = this.s, seen = new Uint8Array(s.layers[0].length), q = [];
    const add = (x, y, z) => { if (!s.inside(x, y, z)) return; const i = s.index(x, y, z); if (!seen[i] && ok(x, y, z, i)) { seen[i] = 1; q.push(x, y, z); } };
    for (const p of starts) add(...p);
    for (let k = 0; k < q.length; k += 3) for (const [a, b, c] of N6) add(q[k] + a, q[k + 1] + b, q[k + 2] + c);
    return { seen, list: q };
  }
}
/** Posición absoluta que cada bloque con datos guarda de sí mismo; la pareja de un cofre doble se mueve con él. */
function place(be, p) {
  const old = ['x', 'y', 'z'].map((k) => be.get(k)?.v);
  for (const [k, i] of [['pairx', 0], ['pairz', 2]]) { const v = be.get(k); if (v && Number.isFinite(old[i])) v.v += p[i] - old[i]; }
  ['x', 'y', 'z'].forEach((k, i) => { const v = be.get(k); if (v) v.v = p[i]; });
}
const box = ([lo, hi]) => (x, y, z, th = 1) => x < lo[0] + th || y < lo[1] + th || z < lo[2] + th || x > hi[0] - th || y > hi[1] - th || z > hi[2] - th;
/** Forma definida por una función: está dentro si es ≤ 1. grow(th) da la misma forma encogida. */
function solid(e, o, zone, make) { const f = make(0); let last = null, g = null; e.fill(o, zone, (x, y, z) => f(x, y, z), (x, y, z, th) => { if (last !== th) { last = th; g = make(th); } return !g(x, y, z); }); }
const radii = (c, r) => [c.map((v, i) => Math.floor(v - r[i])), c.map((v, i) => Math.ceil(v + r[i]))];
const ell = (c, r) => (th) => { const q = r.map((v) => v - th + 0.35); return (x, y, z) => q.every((v) => v > 0) && ((x - c[0]) / q[0]) ** 2 + ((y - c[1]) / q[1]) ** 2 + ((z - c[2]) / q[2]) ** 2 <= 1; };
const RAD = (v, name) => num(v, name, undefined, 0, 256);
/** Puntos de un camino, con pasos de una casilla como mucho en horizontal. */
function route(points) {
  if (!Array.isArray(points) || points.length < 2) throw new Error('«points» necesita al menos 2 posiciones');
  const l = points.map((p) => point(p, 'points')), out = [];
  for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], n = Math.max(1, ...a.map((v, k) => Math.abs(b[k] - v))); for (let k = i > 1 ? 1 : 0; k <= n; k++) out.push(a.map((v, j) => Math.round(v + ((b[j] - v) * k) / n))); }
  return out;
}
const steep = (l) => l.some((p, i) => i && Math.abs(p[1] - l[i - 1][1]) > 1);

export const OPS = {
  set(e, o) { const put = e.pick(o.block, rng(o.seed)), l = o.cells ?? [o.at], w = o.waterlogged ? e.spec('water') : undefined; if (!Array.isArray(l) || !l.length) throw new Error('Indica «at» o «cells»'); for (const p of l) e.put(...point(p, 'at'), put(), w); if (e.out === l.length) throw new Error(`La posición queda fuera de la estructura, que mide ${e.s.size.join(' × ')}`); },
  fill(e, o) { const z = e.zone(o, false); e.fill(o, z, () => true, box(z)); },
  box(e, o) { OPS.fill(e, o); },
  hollow(e, o) { OPS.fill(e, { inside: 'air', ...o, hollow: true }); },
  walls(e, o) { const z = e.zone(o, false), [lo, hi] = z, th = num(o.thickness, 'thickness', 1, 1, 64), put = e.pick(o.block, rng(o.seed)); e.each(z, (x, y, q) => { if (x < lo[0] + th || x > hi[0] - th || q < lo[2] + th || q > hi[2] - th) e.put(x, y, q, put()); }); },
  clear(e, o) { const z = e.zone(o, false), p = o.to_void ? -1 : e.spec('air'); e.each(z, (x, y, q) => e.put(x, y, q, p)); },
  replace(e, o) {
    if (o.find === undefined) throw new Error('Falta «find»: qué bloques cambiar');
    const m = e.match(o.find), put = e.pick(o.block, rng(o.seed)), keep = o.keep_states === true;
    e.each(e.zone(o), (x, y, z) => { const i = e.s.index(x, y, z); if (!m(i)) return; const w = e.s.layers[1]?.[i] ?? -1; e.put(x, y, z, keep ? e.like(e.s.layers[0][i], put()) : put(), w); });
    if (!e.count) e.notes.add(`replace no encontró ${[].concat(o.find).map((x) => JSON.stringify(x)).join(', ')} en esa zona`);
  },
  replace_palette(e, o) {
    const map = Object.entries(o.map ?? {});
    if (!map.length) throw new Error('Falta «map»: { "bloque actual": "bloque nuevo" }');
    const to = new Map(), miss = new Set(map.map(([a]) => a));
    for (const [p, b] of [...e.s.palette].entries()) for (const [a, n] of map) { const m = splitBlock(a); if (b.name !== m.name || !Object.entries(m.states).every(([k, v]) => String(b.states[k] ?? b.states['minecraft:' + k]) === String(v))) continue; miss.delete(a); to.set(p, e.like(p, e.spec(n))); break; }
    e.each(e.zone(o), (x, y, z) => { const i = e.s.index(x, y, z), p = e.s.layers[0][i]; if (!to.has(p)) return; const d = e.s.blockData?.get(String(i)); if (e.put(x, y, z, to.get(p), e.s.layers[1]?.[i] ?? -1) && d && kin(e.block(p).name, e.block(to.get(p)).name)) e.s.blockData.set(String(i), d); });
    if (miss.size) e.notes.add(`No había ${[...miss].join(', ')}`);
  },
  line(e, o) { const r = num(o.radius, 'radius', 0, 0, 32), put = e.pick(o.block, rng(o.seed)), k = Math.floor(r); for (const [x, y, z] of route(o.points ?? [o.from, o.to])) for (let a = -k; a <= k; a++) for (let b = -k; b <= k; b++) for (let c = -k; c <= k; c++) if (a * a + b * b + c * c <= (r + 0.35) ** 2) e.put(x + a, y + b, z + c, put()); },
  sphere(e, o) { const c = point(o.center, 'center'), r = RAD(o.radius, 'radius'); solid(e, o, radii(c, [r, r, r]), ell(c, [r, r, r])); },
  ellipsoid(e, o) { const c = point(o.center, 'center'), r = point(o.radii, 'radii'); r.forEach((v) => RAD(v, 'radii')); solid(e, o, radii(c, r), ell(c, r)); },
  dome(e, o) { const c = point(o.center, 'center'), r = RAD(o.radius, 'radius'), h = RAD(o.height ?? r, 'height'), z = radii(c, [r, h, r]); z[0][1] = c[1]; solid(e, o, z, ell(c, [r, h, r])); },
  cylinder(e, o) {
    const c = point(o.base, 'base'), r = RAD(o.radius, 'radius'), h = num(o.height, 'height', undefined, 1, MAX), ax = { x: 0, y: 1, z: 2 }[o.axis ?? 'y'];
    if (ax === undefined) throw new Error('«axis» debe ser x, y o z');
    const [a, b] = [0, 1, 2].filter((i) => i !== ax), z = radii(c, [r, r, r]); z[0][ax] = c[ax]; z[1][ax] = c[ax] + h - 1;
    solid(e, o, z, (th) => (...p) => ((p[a] - c[a]) ** 2 + (p[b] - c[b]) ** 2 <= (r - th + 0.35) ** 2 && r - th + 0.35 > 0) && (o.caps === false || !th || (p[ax] >= c[ax] + th && p[ax] < c[ax] + h - th)));
  },
  cone(e, o) { const c = point(o.base, 'base'), r = RAD(o.radius, 'radius'), h = num(o.height, 'height', undefined, 1, MAX), z = radii(c, [r, r, r]); z[0][1] = c[1]; z[1][1] = c[1] + h - 1; solid(e, o, z, (th) => (x, y, q) => { const v = r * (1 - (y - c[1]) / h) - th + 0.35; return v > 0 && y >= c[1] + th && (x - c[0]) ** 2 + (q - c[2]) ** 2 <= v * v; }); },
  tunnel(e, o) {
    const l = route(o.points), w = num(o.width, 'width', 3, 1, 64), h = num(o.height, 'height', 3, 1, 64), air = e.pick(o.block ?? 'air', rng(o.seed)), lo = -Math.floor((w - 1) / 2), hi = lo + w - 1, open = new Set(), cells = [];
    const add = (x, y, z) => { const k = x + ',' + y + ',' + z; if (!open.has(k)) { open.add(k); cells.push([x, y, z]); } };
    for (const [x, y, z] of l) for (let a = lo; a <= hi; a++) for (let b = lo; b <= hi; b++) for (let c = 0; c < h; c++) if (!o.round || w < 3 || ((a - (lo + hi) / 2) / (w / 2)) ** 2 + ((b - (lo + hi) / 2) / (w / 2)) ** 2 + ((c - 0.5) / (h - 0.2)) ** 2 <= 1.05 || c === 0) add(x + a, y + c, z + b);
    if (o.wall !== undefined || o.floor !== undefined) {
      const wall = o.wall !== undefined && e.pick(o.wall, rng(o.seed), 'wall'), floor = o.floor !== undefined ? e.pick(o.floor, rng(o.seed), 'floor') : wall, was = e.match(['air', 'decor']);
      for (const [x, y, z] of cells) for (const [a, b, c] of N6) { const p = [x + a, y + b, z + c]; if (open.has(p.join()) || !e.s.inside(...p) || was(e.s.index(...p))) continue; const f = b < 0 ? floor : wall; if (f) e.put(...p, f()); }
    }
    for (const p of cells) e.put(...p, air());
    if (steep(l)) e.notes.add('El túnel sube más de un bloque de golpe en algún punto: hará falta una escalera.');
  },
  stairs(e, o) {
    const a = point(o.from, 'from'), b = point(o.to, 'to'), dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], alongX = Math.abs(dx) >= Math.abs(dz), len = Math.max(Math.abs(dx), Math.abs(dz)), w = num(o.width, 'width', 1, 1, 64), h = num(o.headroom, 'headroom', 3, 0, 64);
    if (!dy || Math.abs(dy) > len + 1) throw new Error('La escalera necesita subir, y al menos tanto largo como alto');
    const up = dy > 0 ? 1 : -1, sx = alongX ? Math.sign(dx) : 0, sz = alongX ? 0 : Math.sign(dz) || 1, dir = { '1,0': 0, '-1,0': 1, '0,1': 2, '0,-1': 3 }[[sx * up + 0, sz * up + 0].join()], s = splitBlock(o.block ?? 'stone_brick_stairs');
    if (/stairs$/.test(s.name)) s.states.weirdo_direction ??= dir;
    const step = e.spec(s), under = o.under === undefined ? null : e.pick(o.under, rng(o.seed), 'under'), air = e.spec('air'), n = Math.abs(dy) + 1, lo = -Math.floor((w - 1) / 2);
    for (let i = 0; i < n; i++) for (let k = 0; k < w; k++) { const x = a[0] + sx * i + (alongX ? 0 : lo + k), z = a[2] + sz * i + (alongX ? lo + k : 0), y = a[1] + up * i; e.put(x, y, z, step); for (let q = 1; q <= h; q++) e.put(x, y + q, z, air); if (under) for (let q = Math.min(a[1], b[1]) - 0; q < y; q++) e.put(x, q, z, under()); }
    return { text: `${n} escalones, el último en ${[a[0] + sx * (n - 1), b[1], a[2] + sz * (n - 1)].join(', ')}` };
  },
  carve(e, o) {
    const [lo, hi] = o.center ? radii(point(o.center, 'center'), point(o.radii, 'radii')) : e.zone(o, false), c = lo.map((v, i) => (v + hi[i]) / 2), r = lo.map((v, i) => Math.max(1, (hi[i] - v + 1) / 2)), rough = num(o.roughness, 'roughness', 0.35, 0, 1), seed = num(o.seed, 'seed', 1), n = noise(seed), sc = num(o.scale, 'scale', 5, 1, 64), floor = Math.round(num(floorY(o), 'floor_y', lo[1])), air = e.spec(o.block ?? 'air'), step = o.flat ? 0 : 1, in3 = new Map(), safe = o.protect_data === false ? null : e.match('data');
    const ground = (x, z) => floor + (step && n(x / 6 + 91, 7, z / 6 - 13) > 0.62 ? 1 : 0);
    e.each([lo, hi], (x, y, z) => { if (y < ground(x, z)) return; const dy = Math.max(0, (y - floor) / Math.max(1, hi[1] - floor + 0.5)), d = Math.abs((x - c[0]) / r[0]) ** 2.4 + dy ** 2.4 + Math.abs((z - c[2]) / r[2]) ** 2.4; if (d <= 1 - rough * (n(x / sc, y / sc, z / sc) * 0.9 + 0.1 * n(x / 2, y / 2, z / 2)) * 1.1) in3.set(e.s.index(x, y, z), [x, y, z]); });
    // Los huecos sueltos que deja el ruido no se excavan: todo lo excavado queda unido
    let best = [];
    const left = new Set(in3.keys());
    for (const k of in3.keys()) { if (!left.has(k)) continue; const { list } = e.flood([in3.get(k)], (x, y, z, i) => left.has(i)); for (let i = 0; i < list.length; i += 3) left.delete(e.s.index(list[i], list[i + 1], list[i + 2])); if (list.length > best.length) best = list; }
    if (!best.length) throw new Error('No quedó nada que excavar: baja roughness o amplía la zona');
    for (let i = 0; i < best.length; i += 3) { const p = best.slice(i, i + 3); if (!safe?.(e.s.index(...p))) e.put(...p, air); }
    if (o.wall !== undefined) lining(e, best, o);
  },
  expand_room: (e, o) => expandRoom(e, o),
  copy(e, o) { const l = o.boxes?.map((b) => e.zone(b, false)), z = l?.length ? [l.reduce((a, b) => a.map((v, i) => Math.min(v, b[0][i])), l[0][0]), l.reduce((a, b) => a.map((v, i) => Math.max(v, b[1][i])), l[0][1])] : e.zone(o); check(e, z); const c = Clip.from(e.s, ...z, { entities: o.entities !== false }); if (l?.length > 1) c.only(l.map(([a, b]) => [a.map((v, i) => v - z[0][i]), b.map((v, i) => v - z[0][i])])); e.clips.set(String(o.name ?? 'copia'), c); return { text: `copiado ${z[0].map((v, i) => z[1][i] - v + 1).join(' × ')}` }; },
  paste(e, o) { const n = String(o.name ?? 'copia'), c = e.clips.get(n); if (!c) throw new Error(`No hay nada copiado con el nombre «${n}»; usa antes copy`); e.paste(warn(e, c, o).turn(makeTurn(o.degrees, o.mirror)), point(o.at, 'at'), { air: o.skip_air !== true, entities: o.entities !== false }); },
  move(e, o) {
    const z = e.zone(o, false); check(e, z);
    const to = o.at ? point(o.at, 'at') : z[0].map((v, i) => v + point(o.offset, 'offset')[i]), c = Clip.from(e.s, ...z), air = e.spec(o.leave ?? 'air');
    e.s.entities.splice(0, e.s.entities.length, ...e.s.entities.filter((x) => { const p = localPos(e.s, x); return !(p && p.every((v, i) => v >= z[0][i] && v < z[1][i] + 1)); }));
    e.each(z, (x, y, q) => { if (e.s.at(x, y, q) >= 0) e.put(x, y, q, air); }); e.paste(c, to, { air: o.skip_air !== true });
  },
  rotate(e, o) { const t = makeTurn(num(o.degrees, 'degrees')); return turnZone(e, o, t); },
  mirror(e, o) { if (!o.axis) throw new Error('Falta «axis»: x o z'); return turnZone(e, o, makeTurn(0, o.axis)); },
  resize(e, o) { const size = point(o.size, 'size'), at = o.offset ? point(o.offset, 'offset') : [0, 0, 0], old = e.s.size, c = e.whole(); const lost = lossOf(c, at, size); if (lost && o.allow_loss !== true) throw new Error(`Se perderían ${lost} bloques que no son aire. Si es lo que quieres, repítelo con allow_loss: true`); e.rebuild(size, at, c, o.fill ?? 'void'); return { text: `${old.join(' × ')} → ${size.join(' × ')}` }; },
  crop(e, o) {
    let z;
    if (o.from || o.to) { z = e.zone(o, false); check(e, z); } else { const lo = [Infinity, Infinity, Infinity], hi = [-1, -1, -1]; e.each(e.zone({}), (x, y, q) => { const b = e.at(x, y, q); if (!b || AIR.has(b.name)) return; [x, y, q].forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); }); }); if (hi[0] < 0) throw new Error('La estructura está vacía'); z = [lo, hi]; }
    const old = e.s.size, c = Clip.from(e.s, ...z); e.rebuild(c.size, [0, 0, 0], c); return { text: `${old.join(' × ')} → ${c.size.join(' × ')}, desde ${z[0].join(', ')}` };
  },
  join(e, o) {
    const f = e.files.get(o.path);
    if (!f) throw new Error(`No se encontró la estructura «${o.path}»`);
    const c = warn(e, Clip.from(f, [0, 0, 0], f.size.map((v) => v - 1)), o).turn(makeTurn(o.degrees, o.mirror)), at = point(o.at, 'at'), lo = at.map((v) => Math.min(0, v)), size = e.s.size.map((v, i) => Math.max(v, at[i] + c.size[i]) - lo[i]);
    if (size.some((v, i) => v !== e.s.size[i])) { const w = e.whole(); e.rebuild(size, lo.map((v) => -v), w, o.fill ?? 'void'); }
    e.paste(c, at.map((v, i) => v - lo[i]), { air: o.skip_air !== true, entities: o.entities !== false });
    return { text: `unida; ahora mide ${size.join(' × ')}` };
  },
  scatter(e, o) {
    const rand = rng(num(o.seed, 'seed', 1)), on = o.on ?? 'floor', den = num(o.density, 'density', 0.1, 0, 1), gap = num(o.spacing, 'spacing', 0, 0, 32), put = e.pick(o.blocks ?? o.block, rand, 'blocks'), can = o.support !== undefined && e.match(o.support), used = [], s = e.s, blockAt = (x, y, z) => e.at(x, y, z), mask = o.mask?.only ? null : e.match('air');
    if (!['floor', 'ceiling', 'wall'].includes(on)) throw new Error('«on» debe ser floor, ceiling o wall');
    const good = (x, y, z) => s.inside(x, y, z) && fullBlock(blockAt(x, y, z), e.own) && (!can || can(s.index(x, y, z)));
    e.each(e.zone(o), (x, y, z) => {
      if (mask && !mask(s.index(x, y, z))) return;
      const side = on === 'wall' ? SIDE4.filter(([a, c]) => good(x + a, y, z + c)) : null;
      if (on === 'floor' ? !good(x, y - 1, z) : on === 'ceiling' ? !good(x, y + 1, z) : !side.length) return;
      if (rand() >= den || (gap && used.some((p) => Math.hypot(p[0] - x, p[1] - y, p[2] - z) < gap))) return;
      let p = put();
      const b = e.block(p);
      if (b && side) p = e.lean(p, side[Math.floor(rand() * side.length)][2]); else if (b && on === 'ceiling') p = e.lean(p, 'up');
      if (b && 'upper_block_bit' in b.states && on === 'floor') { if (!s.inside(x, y + 1, z) || !AIR.has(blockAt(x, y + 1, z)?.name)) return; e.put(x, y, z, s.paletteIndex(b.name, { ...b.states, upper_block_bit: false })); e.put(x, y + 1, z, s.paletteIndex(b.name, { ...b.states, upper_block_bit: true })); } else e.put(x, y, z, p);
      used.push([x, y, z]);
    });
    if (!used.length) e.notes.add('scatter no encontró ningún hueco adecuado, o la densidad es muy baja');
    return { text: `${used.length} adornos` };
  },
  set_block_data(e, o) { const p = point(o.at, 'at'), b = e.at(...p); if (!b) throw new Error('En esa posición no hay ningún bloque'); return { text: blockData(e, p, b, o) }; },
  add_entity(e, o) {
    const id = splitBlock(o.id).name, p = o.at;
    if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)) throw new Error('«at» debe ser una posición [x, y, z]');
    if (e.known && !e.known.entity(id)) throw new Error(`No existe la entidad «${id}» en el addon ni en Minecraft`);
    const pos = p.map((v, i) => (Number.isInteger(v) && i !== 1 ? v + 0.5 : v)), same = e.s.entities.find((x) => get(x, 'identifier') === id);
    if (!pos.every((v, i) => v >= 0 && v < e.s.size[i])) throw new Error(`La posición queda fuera de la estructura, que mide ${e.s.size.join(' × ')}`);
    const nbt = same ? cloneNbt(T.Compound, same) : cmpd([['identifier', { t: T.String, v: id }], ['definitions', { t: T.List, v: { t: T.String, items: ['+' + id] } }], ['Persistent', { t: T.Byte, v: 1 }]]);
    nbt.set('Rotation', { t: T.List, v: { t: T.Float, items: [num(o.yaw, 'yaw', 0, -360, 360), num(o.pitch, 'pitch', 0, -90, 90)] } });
    if (o.name !== undefined) { nbt.set('CustomName', { t: T.String, v: String(o.name) }); nbt.set('CustomNameVisible', { t: T.Byte, v: 1 }); }
    e.addEntity(nbt, pos);
    return { text: `${id} en ${pos.join(', ')}` };
  },
  move_entity(e, o) { const l = entitiesOf(e, o); if (l.length !== 1) throw new Error(`Eso señala ${l.length} entidades; indica una sola con index`); const p = o.to.map((v, i) => v + e.origin[i]); if (!o.to.every((v, i) => Number.isFinite(v) && v >= 0 && v < e.s.size[i])) throw new Error('El destino queda fuera de la estructura'); get(l[0], 'Pos').items = p; if (o.yaw !== undefined) { const r = get(l[0], 'Rotation')?.items; if (r) r[0] = num(o.yaw, 'yaw', 0, -360, 360); } return { text: `${get(l[0], 'identifier')} movida` }; },
  set_entity_data(e, o) { const l = entitiesOf(e, o); if (l.length !== 1) throw new Error(`Eso señala ${l.length} entidades; indica una sola con index`); const m = l[0]; if (o.snbt !== undefined) { const n = fromSnbt(o.snbt, { t: T.Compound, v: m }); if (n.t !== T.Compound || !get(n.v, 'identifier')) throw new Error('Los datos de una entidad son un objeto con «identifier»'); m.clear(); for (const [k, v] of n.v) m.set(k, v); } else { if (!o.data || typeof o.data !== 'object') throw new Error('Indica «data» o «snbt»'); const n = toNbt(o.data, '', { t: T.Compound, v: m }).v; m.clear(); for (const [k, v] of n) m.set(k, v); } return { text: get(m, 'identifier') }; },
  remove_entity(e, o) { const l = new Set(entitiesOf(e, o)); if (!l.size) throw new Error('Ninguna entidad cumple eso. Mira la lista con structure_info'); e.s.entities.splice(0, e.s.entities.length, ...e.s.entities.filter((x) => !l.has(x))); return { text: `${l.size} entidades quitadas` }; },
};
Object.assign(OPS, shapeOps({ num, point, rng }));
function entitiesOf(e, o) {
  if (o.index !== undefined) { const x = e.s.entities[num(o.index, 'index')]; if (!x) throw new Error(`No hay entidad número ${o.index}; hay ${e.s.entities.length}, desde 0`); return [x]; }
  if (!o.id && !o.from) throw new Error('Indica index, id o una zona con from y to');
  const id = o.id && splitBlock(o.id).name, z = o.from && e.zone(o, false);
  return e.s.entities.filter((x) => { const p = localPos(e.s, x); return (!id || get(x, 'identifier') === id) && (!z || (p && p.every((v, i) => v >= z[0][i] && v < z[1][i] + 1))); });
}
const check = (e, [lo, hi]) => { if (lo.some((v) => v < 0) || hi.some((v, i) => v >= e.s.size[i])) throw new Error(`La zona se sale de la estructura, que mide ${e.s.size.join(' × ')}`); };
const lossOf = (c, at, size) => { let n = 0, k = 0; for (let x = 0; x < c.size[0]; x++) for (let y = 0; y < c.size[1]; y++) for (let z = 0; z < c.size[2]; z++, k++) { const p = c.layers[0][k]; if (p >= 0 && !AIR.has(c.blocks[p].name) && [x + at[0], y + at[1], z + at[2]].some((v, i) => v < 0 || v >= size[i])) n++; } return n; };
function warn(e, c, o) { if (o.degrees || o.mirror) { const l = new Set(c.blocks.flatMap((b, i) => (c.layers[0].includes(i) ? oddStates(b).map((k) => `${b.name} (${k})`) : []))); if (l.size) e.notes.add(`Estos bloques del addon guardan una dirección que el programa no sabe girar, revísalos: ${[...l].slice(0, 6).join(', ')}`); } return c; }
function turnZone(e, o, t) {
  if (!o.from && !o.to) { const c = warn(e, e.whole(), { degrees: 90 }).turn(t); e.rebuild(c.size, [0, 0, 0], c); return { text: `ahora mide ${c.size.join(' × ')}` }; }
  const z = e.zone(o, false); check(e, z);
  const c = warn(e, Clip.from(e.s, ...z), { degrees: 90 }).turn(t), size = z[0].map((v, i) => z[1][i] - v + 1);
  if (c.size.some((v, i) => v !== size[i])) throw new Error('Para girar un cuarto de vuelta solo una zona, su base debe ser cuadrada. Copia, amplía y pega si no lo es');
  e.s.entities.splice(0, e.s.entities.length, ...e.s.entities.filter((x) => { const p = localPos(e.s, x); return !(p && p.every((v, i) => v >= z[0][i] && v < z[1][i] + 1)); }));
  e.paste(c, z[0], { empty: true });
}
const kin = (a, b) => { const k = (n) => /(chest|barrel|shulker_box|sign|spawner|vault|furnace|smoker|hopper|dispenser|dropper|bed|banner|campfire|pot|shelf|skull|head)$/.exec(n)?.[1]; return !!k(a) && k(a) === k(b); };

Object.assign(StructEditor.prototype, {
  /** El mismo bloque con otro nombre: conserva los estados que el nuevo también tiene. */
  like(from, to) { const a = this.block(from), b = this.block(to); if (!a || !b) return to; const st = { ...b.states }; for (const [k, v] of Object.entries(a.states)) if (k in st && (!this.blocks || this.blocks.get(b.name)?.[k]?.includes(v))) st[k] = v; return this.s.paletteIndex(b.name, st); },
  /** Orienta un adorno para que se apoye en ese lado. */
  lean(p, side) {
    const b = this.block(p), st = { ...b.states }, away = { up: 'down', down: 'up', north: 'south', south: 'north', east: 'west', west: 'east' }[side], F = ['down', 'up', 'north', 'south', 'west', 'east'];
    if ('multi_face_direction_bits' in st) st.multi_face_direction_bits = 1 << ['down', 'up', 'south', 'west', 'north', 'east'].indexOf(side);
    if ('vine_direction_bits' in st && side !== 'up') st.vine_direction_bits = 1 << ['south', 'west', 'north', 'east'].indexOf(side);
    if ('facing_direction' in st) st.facing_direction = F.indexOf(away);
    if ('minecraft:block_face' in st) st['minecraft:block_face'] = away;
    if ('torch_facing_direction' in st && side !== 'up') st.torch_facing_direction = side;
    if ('hanging' in st && side === 'up') st.hanging = true;
    return this.s.paletteIndex(b.name, st);
  },
});

/** Recubre de pared lo que rodea a unas casillas, sin tapar lo que ya era aire. */
/** Altura del suelo: «floor_y». «floor», el nombre antiguo, sigue valiendo si es un número; en tunnel «floor» es un bloque. */
const floorY = (o) => { if (o.floor_y !== undefined && o.floor !== undefined && +o.floor !== +o.floor_y) throw new Error('floor_y y floor son lo mismo: pon solo floor_y'); const v = o.floor_y ?? o.floor; if (v !== undefined && !Number.isFinite(+v)) throw new Error(`Aquí el suelo es una altura: floor_y es un número${typeof v === 'string' ? `. Para cambiar el bloque del suelo usa después replace o fill con «${v}»` : ''}`); return v; };
function lining(e, cells, o) {
  const th = num(o.thickness, 'thickness', 1, 1, 8), put = e.pick(o.wall, rng(o.seed), 'wall'), was = e.match('void'), inside = new Set();
  for (let i = 0; i < cells.length; i += 3) inside.add(cells[i] + ',' + cells[i + 1] + ',' + cells[i + 2]);
  for (let i = 0; i < cells.length; i += 3) for (let a = -th; a <= th; a++) for (let b = -th; b <= th; b++) for (let c = -th; c <= th; c++) { const p = [cells[i] + a, cells[i + 1] + b, cells[i + 2] + c]; if (e.s.inside(...p) && !inside.has(p.join()) && was(e.s.index(...p))) e.put(...p, put()); }
}

/**
 * Agranda un hueco: vacía una sala de esas medidas alrededor de «at», y rehace fuera la pared, el suelo y el techo con
 * los materiales que tenía. No cierra ninguna salida ni toca bloques con datos (cofres, vaults, generadores).
 */
function expandRoom(e, o) {
  const s = e.s, at = point(o.at, 'at'), [w, h, d] = point(o.size, 'size'), th = num(o.thickness, 'thickness', 2, 1, 16), safe = e.match(o.protect ? ['data', ...[].concat(o.protect)] : 'data'), open = (x, y, z) => { const b = e.at(x, y, z); return !!b && passable(b, e.own); };
  if ([w, h, d].some((v) => v < 1 || v > 256)) throw new Error('«size» es [ancho, alto, largo], cada uno de 1 a 256');
  if (!s.inside(...at)) throw new Error('«at» queda fuera de la estructura');
  // El centro puede caer en un mueble o un saliente: vale el hueco más cercano
  let seed = null;
  for (let r = 0; r <= 3 && !seed; r++) for (let b = 0; b <= r && !seed; b++) for (let a = -r; a <= r && !seed; a++) for (let c = -r; c <= r && !seed; c++) if (Math.max(Math.abs(a), b, Math.abs(c)) === r && open(at[0] + a, at[1] + b, at[2] + c)) seed = [at[0] + a, at[1] + b, at[2] + c];
  if (!seed) throw new Error(`En «at» hay ${label(e.at(...at))} y no hay ningún hueco cerca. Indica una casilla de aire dentro de la sala`);
  let fy = seed[1];
  if (floorY(o) !== undefined) fy = Math.round(num(floorY(o), 'floor_y')); else while (fy > 0 && open(seed[0], fy - 1, seed[2])) fy--;
  const lo = [at[0] - Math.floor(w / 2), fy, at[2] - Math.floor(d / 2)], hi = [lo[0] + w - 1, fy + h - 1, lo[2] + d - 1], need = [lo.map((v) => v - th), hi.map((v) => v + th)];
  if (o.floor_thickness !== undefined) need[0][1] = fy - num(o.floor_thickness, 'floor_thickness', 1, 1, 16);
  if (need[0].some((v) => v < 0) || need[1].some((v, i) => v >= s.size[i])) {
    const a = need[0].map((v) => Math.max(0, -v)), b = need[1].map((v, i) => Math.max(0, v - s.size[i] + 1));
    if (a[1] && !a[0] && !a[2] && !b.some(Boolean) && o.floor_thickness === undefined && fy >= 1) need[0][1] = 0; // el suelo no puede ser más grueso que lo que hay debajo
    else if (o.grow !== true) throw new Error(`La sala con sus paredes no cabe: faltan ${a.map((v, i) => `${'xyz'[i]}: ${v} antes y ${b[i]} después`).join('; ')}. Mueve «at», baja thickness, o usa grow: true para ampliar la estructura`);
    else { const size = s.size.map((v, i) => v + a[i] + b[i]), c = e.whole(); e.rebuild(size, a, c); const r = expandRoom(e, { ...o, at: at.map((v, i) => v + a[i]), floor: undefined, floor_y: fy + a[1], grow: false }); e.notes.add(`La estructura creció a ${size.join(' × ')}; todo se desplazó ${a.join(', ')}`); return r; }
  }
  // La sala de ahora: lo que está unido a «at» dentro de la zona de trabajo, y de qué está hecha
  const [nl, nh] = need, near = (x, y, z) => x >= nl[0] - 1 && x <= nh[0] + 1 && y >= nl[1] - 1 && y <= nh[1] + 1 && z >= nl[2] - 1 && z <= nh[2] + 1;
  const covered = (x, y, z) => { for (let q = y + 1; q < s.size[1]; q++) { const b = e.at(x, q, z); if (b && !passable(b, e.own)) return true; } return false; }, seeds = [seed];
  for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) if (open(x, y, z) && covered(x, y, z)) seeds.push([x, y, z]);
  const room = e.flood(seeds, (x, y, z) => near(x, y, z) && open(x, y, z) && covered(x, y, z)), skin = { floor: [], ceiling: [], wall: [] };
  const useful = (b, i) => fullBlock(b, e.own) && !safe(i) && !/spawner|vault|command_block|structure_block|jigsaw|bedrock/.test(b.name);
  for (let k = 0; k < room.list.length; k += 3) for (const [a, b, c] of N6) { const p = [room.list[k] + a, room.list[k + 1] + b, room.list[k + 2] + c]; if (!s.inside(...p)) continue; const i = s.index(...p), q = e.block(s.layers[0][i]); if (!q || !near(...p) || !useful(q, i)) continue; skin[b < 0 ? 'floor' : b > 0 ? 'ceiling' : 'wall'].push([...p, s.layers[0][i]]); }
  // Un material suelto (un mueble, una esquina) no se copia por toda la pared
  const share = new Map(), total = skin.floor.length + skin.ceiling.length + skin.wall.length; for (const l of Object.values(skin)) for (const q of l) share.set(q[3], (share.get(q[3]) ?? 0) + 1);
  for (const k of Object.keys(skin)) { const l = skin[k].filter((q) => share.get(q[3]) >= total * 0.04 && !/_log$|_stem$|slab|barrel|_wood$/.test(e.block(q[3]).name)); if (l.length) skin[k] = l; }
  const any = [...skin.wall, ...skin.ceiling, ...skin.floor];
  if (!any.length && o.wall === undefined) throw new Error('La sala no tiene paredes de las que copiar el material; indícalo con wall');
  const rand = rng(o.seed), given = o.wall !== undefined && e.pick(o.wall, rand, 'wall');
  /** Material de la pared original más cercana, para que el dibujo de la sala se mantenga. */
  const like = (kind, x, y, z) => { if (given) return given(); const l = skin[kind].length ? skin[kind] : any; let best = Infinity, r = l[0][3]; const n = Math.min(l.length, 400), st = l.length / n; for (let i = 0; i < n; i++) { const q = l[Math.floor(i * st)], v = (q[0] - x) ** 2 + (q[1] - y) ** 2 + (q[2] - z) ** 2 + rand() * 6; if (v < best) { best = v; r = q[3]; } } return r; };
  const inRoom = (x, y, z) => x >= lo[0] && x <= hi[0] && y >= lo[1] && y <= hi[1] && z >= lo[2] && z <= hi[2], air = e.spec('air'), before = e.whole();
  const was = (x, y, z) => before.layers[0][s.index(x, y, z)], wasB = (x, y, z) => { const p = was(x, y, z); return p < 0 ? null : before.blocks[p]; }, wasOpen = (x, y, z) => { const b = wasB(x, y, z); return !!b && passable(b, e.own); };
  // Muebles: vallas, faroles, hogueras… que estaban en la sala y llegan al suelo se quedan donde estaban
  const thing = (x, y, z) => { const b = inRoom(x, y, z) ? wasB(x, y, z) : null; return !!b && !passable(b, e.own) && !fullBlock(b, e.own) && !hangs(b) && !/slab|stairs|_wall$|pane|dripstone/.test(b.name); }, feet = [];
  for (let x = lo[0]; x <= hi[0]; x++) for (let z = lo[2]; z <= hi[2]; z++) if (thing(x, fy, z)) feet.push([x, fy, z]);
  const stay = e.flood(feet, thing).seen;
  // 1. Vaciar. Lo que cuelga del techo sube con él y lo que estaba sobre un desnivel baja al suelo
  const kept = [], shift = [];
  for (let x = lo[0]; x <= hi[0]; x++) for (let z = lo[2]; z <= hi[2]; z++) {
    const col = [];
    for (let y = lo[1]; y <= hi[1]; y++) { const i = s.index(x, y, z), b = wasB(x, y, z); if (safe(i)) { kept.push([x, y, z]); continue; } if (stay[i]) continue; if (isDecor(b)) col.push([y, before.layers[0][i], before.layers[1][i], b]); if (!b || !AIR.has(b.name)) e.put(x, y, z, air); }
    const hang = [], stand = [], side = [];
    for (const c of col) { let up = c[0], dn = c[0]; while (isDecor(wasB(x, up + 1, z)) && s.inside(x, up + 1, z)) up++; while (dn > 0 && isDecor(wasB(x, dn - 1, z))) dn--; if (hangs(c[3])) hang.push([c, up]); else if (/vine$|lichen|vein|clump|torch|ladder|button|wall_sign|lever/.test(c[3].name) && !(c[3].states.torch_facing_direction === 'top')) side.push(c); else stand.push([c, dn]); }
    for (const [c, up] of hang) shift.push([x, c[0] + hi[1] - up, z, c[1], c[2]]);
    for (const [c, dn] of stand) shift.push([x, c[0] - dn + lo[1], z, c[1], c[2]]);
    // Lo que se apoyaba en una pared solo se queda si su pared sigue ahí
    for (const c of side) if ([[0, 1], [1, 0], [0, -1], [-1, 0]].some(([a, b]) => !inRoom(x + a, c[0], z + b) && fullBlock(e.at(x + a, c[0], z + b), e.own))) shift.push([x, c[0], z, c[1], c[2]]);
  }
  // 2. Pared nueva: rellena el vacío y cierra el techo. Por los lados no tapa los pasos cubiertos: ahí están las salidas.
  // Lo que quedaba al aire libre sí se cierra, salvo que sea la única salida
  let built = 0;
  const outside = [], sky = (x, y, z) => { for (let q = y + 1; q < s.size[1]; q++) { const b = wasB(x, q, z); if (b && !passable(b, e.own)) return false; } return true; };
  for (let x = nl[0]; x <= nh[0]; x++) for (let y = nl[1]; y <= nh[1]; y++) for (let z = nl[2]; z <= nh[2]; z++) {
    if (inRoom(x, y, z) || !s.inside(x, y, z)) continue;
    const i = s.index(x, y, z);
    if (safe(i) || (s.layers[0][i] >= 0 && !open(x, y, z))) continue;
    const dx = Math.max(lo[0] - x, x - hi[0], 0), dz = Math.max(lo[2] - z, z - hi[2], 0), kind = dx || dz ? 'wall' : y < lo[1] ? 'floor' : 'ceiling';
    if (s.layers[0][i] >= 0 && kind !== 'ceiling') { if (kind === 'floor' || !sky(x, y, z)) continue; outside.push([x, y, z, s.layers[0][i], s.layers[1]?.[i] ?? -1]); }
    if (e.put(x, y, z, like(kind, x, y, z))) built++;
  }
  // El suelo de la sala tiene que ser firme aunque antes hubiera un hueco debajo
  if (fy > 0) for (let x = lo[0]; x <= hi[0]; x++) for (let z = lo[2]; z <= hi[2]; z++) if (open(x, fy - 1, z) && !safe(s.index(x, fy - 1, z)) && !(wasOpen(x, fy, z) && wasOpen(x, fy - 1, z) && o.keep_pits)) e.put(x, fy - 1, z, like('floor', x, fy - 1, z));
  // La boca por la que se entraba desde fuera se conserva, con altura para lo que quepa en la sala
  const door = o.exit === false ? null : point([...(o.exit ?? [4, Math.min(h, 5)]), 1], 'exit');
  let mouth = null;
  if (door && outside.length) {
    const past = new Set(outside.map((q) => q.slice(0, 3).join())), seen = new Set(), dist = (p) => Math.hypot(p[0] - at[0], (p[1] - at[1]) * 3, p[2] - at[2]);
    // Desde el centro hacia fuera: la primera casilla al aire libre a la que se llega andando es la entrada
    for (const first of seeds.sort((a, b) => dist(a) - dist(b))) if (!mouth && !seen.has(first.join())) for (let way = [first], k = 0; k < way.length && !mouth; k++) { seen.add(way[k].join()); if (past.has(way[k].join())) { mouth = way[k]; break; } for (const [a, b, c] of [...SIDE4.map((q) => [q[0], 0, q[1]]), [0, 1, 0], [0, -1, 0]]) { const p = [way[k][0] + a, way[k][1] + b, way[k][2] + c], id = p.join(); if (seen.has(id) || !s.inside(...p) || p[1] < lo[1] || p[1] > hi[1] || !wasOpen(...p)) continue; seen.add(id); way.push(p); } }
    if (mouth) {
      const ax = mouth[0] < lo[0] || mouth[0] > hi[0] ? 0 : 2, side = 2 - ax, low = mouth[ax] < lo[ax], c0 = Math.max(lo[side], Math.min(hi[side] - door[0] + 1, mouth[side] - Math.floor(door[0] / 2)));
      for (let t = 1; t <= th; t++) for (let k = 0; k < door[0]; k++) { const p = [0, 0, 0]; p[ax] = low ? lo[ax] - t : hi[ax] + t; p[side] = c0 + k; for (let y = lo[1]; y < Math.min(hi[1] + 1, lo[1] + door[1]); y++) { p[1] = y; if (s.inside(...p) && !safe(s.index(...p))) e.put(...p, air); } p[1] = lo[1] - 1; if (s.inside(...p) && s.at(...p) < 0) e.put(...p, like('floor', ...p)); }
    }
  }
  // 3. Volver a poner la decoración
  let decor = 0;
  for (const [x, y, z, p, q] of shift) { if (!inRoom(x, y, z) || safe(s.index(x, y, z)) || !AIR.has(e.at(x, y, z)?.name)) continue; const b = e.block(p), base = hangs(b) ? [x, y + 1, z] : [x, y - 1, z], under = e.at(...base); if (!fullBlock(under, e.own) && !isDecor(under) && !/vine$|lichen|vein|clump|torch|ladder|button|sign|lever/.test(b.name)) continue; if (e.put(x, y, z, p, q)) decor++; }
  // 4. ¿Se puede salir?
  const leave = () => {
    const out = e.flood([lo, hi, [seed[0], fy, seed[2]]].filter((p) => open(...p)), (x, y, z) => open(x, y, z)).list;
    let exit = false;
    for (let k = 0; k < out.length && !exit; k += 3) exit = N6.some(([a, b, c]) => { const p = [out[k] + a, out[k + 1] + b, out[k + 2] + c]; return b <= 0 && !inRoom(...p) && (!s.inside(...p) || s.at(...p) < 0); });
    return exit;
  };
  let exit = leave();
  if (!exit && outside.length) { for (const [x, y, z, p, w] of outside) e.put(x, y, z, p, w); built -= outside.length; exit = leave(); }
  if (!exit) e.notes.add('La sala no tiene salida: une otro hueco con tunnel');
  return { text: `sala de ${w} × ${h} × ${d} desde ${lo.join(', ')} hasta ${hi.join(', ')}; ${built} bloques de pared nuevos, ${decor} adornos recolocados, ${kept.length} bloques con datos intactos${exit ? ', con salida' : ''}${mouth ? `, entrada en ${mouth.join(', ')}` : ''}`, room: { from: lo, to: hi } };
}

// ---------- Datos de bloque ----------
const KIND = [[/trial_spawner$/, 'TrialSpawner'], [/vault$/, 'Vault'], [/mob_spawner$/, 'MobSpawner'], [/(^|:|_)(trapped_|copper_)?chest$/, 'Chest'], [/barrel$/, 'Barrel'], [/shulker_box$/, 'ShulkerBox'], [/dispenser$/, 'Dispenser'], [/dropper$/, 'Dropper'], [/hopper$/, 'Hopper'], [/hanging_sign$/, 'HangingSign'], [/sign$/, 'Sign'], [/jigsaw$/, 'JigsawBlock'], [/command_block$/, 'CommandBlock']];
/** Tipos que usa el juego para datos que quizá no existan todavía. */
const TYPES = { Command: T.String, CustomName: T.String, LootTable: T.String, LootTableSeed: T.Int, Findable: T.Byte, IsWaxed: T.Byte, isMovable: T.Byte, EntityIdentifier: T.String, SpawnCount: T.Short, SpawnRange: T.Short, Delay: T.Short, MinSpawnDelay: T.Short, MaxSpawnDelay: T.Short, MaxNearbyEntities: T.Short, RequiredPlayerRange: T.Short, required_player_range: T.Int, name: T.String, target: T.String, target_pool: T.String, final_state: T.String, joint: T.String, placement_priority: T.Int, selection_priority: T.Int, TickDelay: T.Int, auto: T.Byte, activation_range: T.Float, deactivation_range: T.Float, loot_table: T.String, override_loot_table_to_display: T.String, simultaneous_mobs: T.Float, simultaneous_mobs_added_per_player: T.Float, spawn_range: T.Int, total_mobs: T.Float, total_mobs_added_per_player: T.Float, ticks_between_spawn: T.Int, target_cooldown_length: T.Int };
/** Convierte un valor de JSON a NBT con el tipo que ya tenía o el que usa el juego. */
function toNbt(v, key, old) {
  if (Array.isArray(v)) { const items = v.map((x, i) => toNbt(x, key, old?.t === T.List && old.v.items[i] !== undefined ? { t: old.v.t, v: old.v.items[i] } : old?.t === T.List && old.v.items.length ? { t: old.v.t, v: old.v.items[0] } : undefined)); return { t: T.List, v: { t: items[0]?.t ?? T.End, items: items.map((x) => x.v) } }; }
  if (v && typeof v === 'object') { const m = old?.t === T.Compound ? cloneNbt(T.Compound, old.v) : new Map(); for (const [k, x] of Object.entries(v)) if (x === null) m.delete(k); else m.set(k, toNbt(x, k, m.get(k))); return { t: T.Compound, v: m }; }
  const t = old && old.t !== T.List && old.t !== T.Compound ? old.t : TYPES[key] ?? (typeof v === 'string' ? T.String : typeof v === 'boolean' ? T.Byte : Number.isInteger(v) ? T.Int : T.Float);
  if (t === T.String) return { t, v: String(v) };
  if (t === T.Long) return { t, v: BigInt(v) };
  if (!Number.isFinite(+v)) throw new Error(`«${key}» necesita un número`);
  return { t, v: t === T.Float || t === T.Double ? +v : Math.trunc(+v) };
}
const item = (e, x, i) => { const o = typeof x === 'string' ? { item: x } : x, name = splitBlock(o.item ?? '').name; if (e.known && !e.known.item(name)) throw new Error(`No existe el ítem «${name}»`); return new Map([['Count', { t: T.Byte, v: Math.round(num(o.count, 'count', 1, 1, 64)) }], ['Damage', { t: T.Short, v: Math.round(num(o.damage, 'damage', 0, 0, 32767)) }], ['Name', { t: T.String, v: name }], ...(i === null ? [] : [['Slot', { t: T.Byte, v: Math.round(num(o.slot, 'slot', i, 0, 53)) }]]), ['WasPickedUp', { t: T.Byte, v: 0 }]]); };
const loot = (e, t) => { const p = String(t).replace(/\\/g, '/'); if (!/^loot_tables\/.+\.json$/.test(p)) throw new Error(`La tabla de botín se escribe entera: loot_tables/….json (llegó «${t}»)`); if (e.known && !e.known.loot(p)) throw new Error(`No existe la tabla de botín «${p}» en el addon ni en Minecraft`); return p; };
const mob = (e, id) => { const n = splitBlock(id).name; if (e.known && !e.known.entity(n)) throw new Error(`No existe la entidad «${n}» en el addon ni en Minecraft`); return n; };

function blockData(e, p, b, o) {
  const s = e.s, i = String(s.index(...p)), kind = KIND.find(([re]) => re.test(b.name))?.[1], done = [];
  if (!s.blockData) throw new Error('La estructura no admite datos de bloque');
  let d = s.blockData.get(i), be = d && get(d.v, 'block_entity_data');
  if (!be) {
    if (!kind) throw new Error(`«${label(b)}» no guarda datos. Sirve para cofres, barriles, generadores, vaults, carteles, jigsaw y bloques de comandos`);
    be = new Map([['id', { t: T.String, v: kind }], ['isMovable', { t: T.Byte, v: 1 }], ...p.map((v, k) => ['xyz'[k], { t: T.Int, v: v + e.origin[k] }])]);
    d ??= { t: T.Compound, v: new Map() }; d.v.set('block_entity_data', { t: T.Compound, v: be }); s.blockData.set(i, d);
  }
  const id = get(be, 'id'), merge = (x) => { const m = toNbt(x, '', { t: T.Compound, v: be }).v; be.clear(); for (const [k, v] of m) be.set(k, v); };
  const only = (what, ...ids) => { if (!ids.includes(id)) throw new Error(`«${what}» es para ${ids.join(' o ')}, y ahí hay ${label(b)}`); };
  if (o.loot_table !== undefined) {
    const t = o.loot_table === null ? null : loot(e, o.loot_table);
    if (id === 'Vault') merge({ config: { loot_table: t } }); else { only('loot_table', 'Chest', 'Barrel', 'ShulkerBox', 'Dispenser', 'Dropper', 'Hopper'); if (t === null) { be.delete('LootTable'); be.delete('LootTableSeed'); } else { merge({ LootTable: t, LootTableSeed: o.loot_seed ?? 0 }); be.set('Items', { t: T.List, v: { t: T.Compound, items: [] } }); } }
    done.push('botín');
  }
  if (o.items !== undefined) { only('items', 'Chest', 'Barrel', 'ShulkerBox', 'Dispenser', 'Dropper', 'Hopper'); if (!Array.isArray(o.items)) throw new Error('«items» debe ser una lista'); be.set('Items', { t: T.List, v: { t: T.Compound, items: o.items.map((x, k) => item(e, x, k)) } }); be.delete('LootTable'); be.delete('LootTableSeed'); done.push(`${o.items.length} ítems`); }
  if (o.text !== undefined || o.back_text !== undefined) { only('text', 'Sign', 'HangingSign'); const side = (t) => ({ IgnoreLighting: 0, PersistFormatting: 1, SignTextColor: -16777216, TextOwner: '', Text: String(t) }); for (const [k, t] of [['FrontText', o.text], ['BackText', o.back_text]]) { const old = get(be, k); if (t !== undefined || !old) merge({ [k]: old && t !== undefined ? { Text: String(t) } : side(t ?? '') }); const m = get(be, k); for (const q of ['IgnoreLighting', 'PersistFormatting']) if (m.get(q)) m.get(q).t = T.Byte; } done.push('texto'); }
  if (o.key_item !== undefined) { only('key_item', 'Vault'); const c = get(be, 'config'); if (!c) merge({ config: {} }); get(be, 'config').set('key_item', { t: T.Compound, v: item(e, o.key_item, null) }); done.push('llave'); }
  if (o.spawner !== undefined) {
    const q = o.spawner;
    if (!q || typeof q !== 'object') throw new Error('«spawner» es un objeto: { entity, spawn_range, total_mobs… }');
    if (id === 'MobSpawner') merge({ ...(q.entity ? { EntityIdentifier: mob(e, q.entity) } : {}), ...(q.spawn_range !== undefined ? { SpawnRange: num(q.spawn_range, 'spawn_range', 4, 0, 128) } : {}), ...(q.player_range !== undefined ? { RequiredPlayerRange: q.player_range } : {}), ...(q.count !== undefined ? { SpawnCount: q.count } : {}) });
    else {
      only('spawner', 'TrialSpawner', 'MobSpawner');
      const list = q.entities ?? (q.entity ? [{ entity: q.entity }] : null), cfg = {};
      for (const k of ['spawn_range', 'total_mobs', 'total_mobs_added_per_player', 'simultaneous_mobs', 'simultaneous_mobs_added_per_player', 'ticks_between_spawn', 'target_cooldown_length']) if (q[k] !== undefined) cfg[k] = num(q[k], k, 0, 0);
      if (list) cfg.spawn_potentials = list.map((x) => ({ weight: x.weight ?? 1, data: { entity: { id: mob(e, x.entity ?? x) } } }));
      if (q.loot_tables) cfg.loot_tables_to_eject = q.loot_tables.map((x) => ({ weight: x.weight ?? 1, data: loot(e, x.table ?? x) }));
      const both = { ...(q.only !== 'ominous' ? { normal_config: cfg } : {}), ...(q.only !== 'normal' ? { ominous_config: cfg } : {}) };
      merge({ ...both, ...(q.player_range !== undefined ? { required_player_range: q.player_range } : {}), ...(list && q.only !== 'ominous' ? { spawn_data: { TypeId: mob(e, list[0].entity ?? list[0]), Weight: list[0].weight ?? 1 } } : {}) });
    }
    done.push('generador');
  }
  if (o.data !== undefined) { if (!o.data || typeof o.data !== 'object' || Array.isArray(o.data)) throw new Error('«data» es un objeto con los datos que cambian'); const { x, y, z, id: other, ...rest } = o.data; merge(rest); done.push(Object.keys(rest).join(', ')); }
  if (o.snbt !== undefined) { const n = fromSnbt(o.snbt, { t: T.Compound, v: be }); if (n.t !== T.Compound) throw new Error('Los datos de un bloque son un objeto { … }'); const own = ['id', 'x', 'y', 'z'].map((k) => [k, be.get(k)]); be.clear(); for (const [k, v] of n.v) be.set(k, v); for (const [k, v] of own) if (v) be.set(k, v); done.push('datos'); }
  if (!done.length) throw new Error('Indica qué cambiar: loot_table, items, text, key_item, spawner o data');
  return `${id}: ${done.join(', ')}`;
}

/** Aplica la lista entera o nada. Devuelve la estructura nueva y un resumen. */
export function editStructure(bytes, ops, opt = {}) {
  const s = bytes ? new Structure(readNbt(bytes)) : Structure.create(point(opt.size ?? [16, 16, 16], 'size'));
  if (!bytes) s.layers[0].fill(0);
  const e = new StructEditor(s, opt), room = [];
  if (!Array.isArray(ops)) throw new Error('«ops» debe ser una lista de operaciones');
  ops.forEach((o, i) => { const r = e.run(o, i); if (r.room) room.push(r.room); });
  return { structure: s, log: e.log, notes: [...e.notes], rooms: room, bytes: s.toBytes() };
}
