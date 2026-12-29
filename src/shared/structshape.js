/** Formas, pincel, suavizado y agua para estructuras. Se suman a las operaciones de structops.js. */
import { AIR, passable, fullBlock, isWater } from './structblock.js';

const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const need = (v, name, lo, hi, d) => { const n = v ?? d; if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`«${name}» debe ser un número entre ${lo} y ${hi}`); return n; };
export const SHAPES = ['box', 'ellipsoid', 'cylinder', 'cone', 'pyramid', 'dome', 'wedge'];
const AXIS = { x: 0, y: 1, z: 2 };

/** Prueba de una forma metida justo en una caja. Con th se encoge ese grosor por todos lados. */
export function shapeTest(kind, lo, hi, { axis = 'y', flip = false } = {}) {
  const a = AXIS[axis], c = lo.map((v, i) => (v + hi[i]) / 2), r = lo.map((v, i) => (hi[i] - v + 1) / 2), len = hi[a] - lo[a] + 1, [b, d] = [0, 1, 2].filter((i) => i !== a);
  if (a === undefined) throw new Error('«axis» debe ser x, y o z');
  /** Altura de 0 (base) a 1 (punta), medida en el centro de la casilla. */
  const up = (p) => { const q = (p[a] - lo[a] + 0.5) / len; return flip ? 1 - q : q; };
  const edge = (p, th) => p[a] >= lo[a] + th && p[a] <= hi[a] - th;
  const near = (p, i, k) => Math.abs(p[i] - c[i]) / k;
  return (p, th = 0) => {
    const R = r.map((v) => v - th);
    if (R.some((v) => v <= 0)) return false;
    switch (kind) {
      case 'box': return p.every((v, i) => v >= lo[i] + th && v <= hi[i] - th);
      case 'ellipsoid': return near(p, 0, R[0]) ** 2 + near(p, 1, R[1]) ** 2 + near(p, 2, R[2]) ** 2 <= 1;
      case 'cylinder': return edge(p, th) && near(p, b, R[b]) ** 2 + near(p, d, R[d]) ** 2 <= 1;
      case 'dome': { const h = up(p) * len; return h <= len - th && h >= th && near(p, b, R[b]) ** 2 + near(p, d, R[d]) ** 2 + (h / (len - th)) ** 2 <= 1; }
      case 'cone': case 'pyramid': { const q = up(p), k = 1 - q + 0.5 / len, x = Math.abs(p[b] - c[b]) + th, y = Math.abs(p[d] - c[d]) + th; if (q * len < th) return false; const w = (i, tip) => Math.max(r[i] * k, (r[i] % 1 ? 0.5 : tip)); return kind === 'cone' ? (x / w(b, 0.71)) ** 2 + (y / w(d, 0.71)) ** 2 <= 1 : x + 0.5 <= w(b, 1) + 1e-9 && y + 0.5 <= w(d, 1) + 1e-9; }
      case 'wedge': { const i = b, q = (p[i] - lo[i] + 0.5) / (hi[i] - lo[i] + 1); return p.every((v, j) => v >= lo[j] + th && v <= hi[j] - th) && up(p) <= q + 0.5 / len - (th ? th / len : 0); }
      default: throw new Error(`No existe la forma «${kind}». Hay: ${SHAPES.join(', ')}`);
    }
  };
}

/** Casillas que toca un trazo de pincel, sin repetir. */
export function strokeCells(points, radius, shape = 'sphere') {
  const seen = new Set(), out = [], k = Math.floor(radius), r = (radius + 0.35) ** 2;
  for (const [x, y, z] of points) for (let a = -k; a <= k; a++) for (let b = shape === 'disc' ? 0 : -k; b <= (shape === 'disc' ? 0 : k); b++) for (let c = -k; c <= k; c++) {
    if (shape !== 'cube' && a * a + b * b + c * c > r) continue;
    const p = [x + a, y + b, z + c], id = p.join();
    if (!seen.has(id)) { seen.add(id); out.push(p); }
  }
  return out;
}

/** Quita picos y rellena huecos: cada casilla se queda con lo que más hay a su alrededor. No toca adornos, medios bloques ni bloques con datos. */
function smoothCells(e, cells, times) {
  const s = e.s, full = new Map(), air = e.spec('air');
  const kind = (p) => { if (p < 0) return 0; if (!full.has(p)) { const b = e.block(p); full.set(p, AIR.has(b.name) ? 1 : isWater(b.name) || !fullBlock(b, e.own) ? 3 : 2); } return full.get(p); };
  for (let t = 0; t < times; t++) {
    const change = [];
    for (const [x, y, z] of cells) {
      if (!s.inside(x, y, z)) continue;
      const i = s.index(x, y, z), k = kind(s.layers[0][i]);
      if ((k !== 1 && k !== 2) || s.blockData?.has(String(i))) continue;
      let solid = 0, seen = 0; const by = new Map();
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        if (!a && !b && !c) continue;
        const p = s.at(x + a, y + b, z + c), q = kind(p);
        if (p < 0) continue; // fuera de la estructura o vacío: no cuenta
        seen++;
        if (q === 2) { solid++; by.set(p, (by.get(p) ?? 0) + (b ? 1 : 1.5)); }
      }
      if (!seen) continue;
      const part = solid / seen;
      if (k === 2 && part < 0.46) change.push([x, y, z, air]);
      else if (k === 1 && part > 0.54) change.push([x, y, z, [...by].sort((a, b) => b[1] - a[1])[0][0]]);
    }
    if (!change.length) break;
    for (const [x, y, z, p] of change) e.put(x, y, z, p);
  }
}

/** kit: funciones de structops que no se exportan. */
export function shapeOps({ num, point, rng }) {
  return {
    shape(e, o) {
      const zone = e.zone(o, false), t = shapeTest(o.kind ?? 'box', ...zone, o);
      e.fill(o, zone, (x, y, z) => t([x, y, z]), (x, y, z, th) => !t([x, y, z], th));
    },
    /** Vacía lo macizo y deja solo la cáscara. */
    shell(e, o) {
      const s = e.s, th = num(o.thickness, 'thickness', 1, 1, 16), z = e.zone(o), inside = o.inside === undefined ? e.spec('air') : e.spec(o.inside, 'inside'), out = [], keep = e.match('data');
      const solid = (x, y, q) => { const b = e.at(x, y, q); return !!b && !passable(b, e.own); };
      // Distancia al exterior por capas: lo que queda a más de th se vacía
      const [lo, hi] = z, dist = new Map(), id = (x, y, q) => s.index(x, y, q); let front = [];
      const isIn = (x, y, q) => x >= lo[0] && y >= lo[1] && q >= lo[2] && x <= hi[0] && y <= hi[1] && q <= hi[2];
      e.each(z, (x, y, q) => { if (solid(x, y, q) && N6.some(([a, b, c]) => !isIn(x + a, y + b, q + c) || !solid(x + a, y + b, q + c))) { dist.set(id(x, y, q), 1); front.push([x, y, q]); } });
      for (let d = 2; d <= th; d++) { const next = []; for (const [x, y, q] of front) for (const [a, b, c] of N6) { const p = [x + a, y + b, q + c]; if (!isIn(...p) || !solid(...p) || dist.has(id(...p))) continue; dist.set(id(...p), d); next.push(p); } front = next; }
      e.each(z, (x, y, q) => { if (solid(x, y, q) && !dist.has(id(x, y, q)) && !keep(id(x, y, q))) out.push([x, y, q]); });
      for (const p of out) e.put(...p, inside);
      if (!out.length) e.notes.add('shell no encontró nada macizo que vaciar en esa zona');
    },
    smooth(e, o) { const l = []; e.each(e.zone(o), (x, y, z) => l.push([x, y, z])); if (l.length > 3e6) throw new Error('La zona es demasiado grande para suavizarla de una vez'); smoothCells(e, l, Math.round(num(o.times, 'times', 1, 1, 20))); if (!e.count) e.notes.add('smooth no encontró nada que suavizar'); },
    water(e, o) {
      const z = e.zone(o), mode = o.mode ?? 'fill', air = e.spec('air'), wet = e.spec(o.block ?? 'water'), s = e.s;
      if (!['fill', 'drain'].includes(mode)) throw new Error('«mode» debe ser fill o drain');
      const inner = o.waterlog !== false && isWater(e.block(wet).name);
      e.each(z, (x, y, q) => {
        const i = s.index(x, y, q), b = e.at(x, y, q), l = s.layers[1]?.[i] ?? -1;
        if (!b) return;
        if (mode === 'drain') { if (/^minecraft:(flowing_)?(water|lava)$/.test(b.name)) e.put(x, y, q, air); else if (l >= 0) e.put(x, y, q, s.layers[0][i], undefined); return; }
        if (AIR.has(b.name)) e.put(x, y, q, wet); else if (inner && l < 0 && !isWater(b.name) && WETTABLE.test(b.name)) e.put(x, y, q, s.layers[0][i], wet);
      });
    },
    brush(e, o) {
      const pts = (o.points ?? (o.at ? [o.at] : null))?.map((p) => point(p, 'points'));
      if (!pts?.length) throw new Error('Indica «points» o «at»');
      const mode = o.mode ?? 'paint', cells = strokeCells(pts, need(o.radius, 'radius', 0, 32, 1), o.shape), rand = rng(o.seed), den = num(o.density, 'density', 1, 0, 1), s = e.s;
      if (!['paint', 'place', 'erase', 'smooth'].includes(mode)) throw new Error('«mode» debe ser paint, place, erase o smooth');
      if (mode === 'smooth') { smoothCells(e, cells, Math.round(num(o.times, 'times', 1, 1, 20))); return; }
      const put = mode === 'erase' ? null : e.pick(o.block, rand), air = e.spec('air');
      for (const [x, y, z] of cells) {
        if (den < 1 && rand() >= den) continue;
        const b = e.at(x, y, z);
        if (mode === 'paint' && (!b || AIR.has(b.name) || passable(b, e.own) || (o.surface && !N6.some(([a, c, d]) => { const q = e.at(x + a, y + c, z + d); return !s.inside(x + a, y + c, z + d) || !q || passable(q, e.own); })))) continue;
        if (mode === 'place' && b && !AIR.has(b.name)) continue;
        if (mode === 'erase' && (!b || AIR.has(b.name))) continue;
        e.put(x, y, z, put ? put() : air);
      }
    },
  };
}
/** Bloques que admiten agua dentro (en la segunda capa). */
const WETTABLE = /(slab|stairs|fence|_wall|_pane|_bars|bars|trapdoor|door|sign|ladder|chain|lantern|campfire|chest|lightning_rod|grate|rail|scaffolding|sea_pickle|coral\w*|leaves|amethyst_(bud|cluster)|\w+_bud|candle|\w*dripstone|big_dripleaf\w*|small_dripleaf_block|hanging_roots|mangrove_roots|mangrove_propagule|glow_lichen|sculk_vein|conduit|lectern|cauldron|heavy_core|decorated_pot)$/;
