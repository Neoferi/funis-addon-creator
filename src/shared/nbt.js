/**
 * NBT little-endian (formato de .mcstructure). Conserva tipos y orden, de modo que leer
 * y volver a guardar sin cambios produce exactamente los mismos bytes.
 *
 * Valores: { t: tipo, v: valor }. Listas: v = { t: tipoHijo, items }. Las listas de enteros
 * usan Int32Array para manejar estructuras grandes sin crear millones de objetos.
 */
import { Unzlib, zlibSync } from 'three/examples/jsm/libs/fflate.module.js'; // fflate (MIT), incluida en three.js
export const T = { End: 0, Byte: 1, Short: 2, Int: 3, Long: 4, Float: 5, Double: 6, ByteArray: 7, String: 8, List: 9, Compound: 10, IntArray: 11, LongArray: 12 };
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const enc = new TextEncoder();
const MAX_DEPTH = 512;

/** big: enteros con el byte alto primero, como en Java. */
export function readNbt(bytes, { big = false } = {}) {
  const le = !big;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 0;
  const need = (n) => { if (n < 0 || p + n > bytes.length) throw new Error('NBT incompleto o dañado'); };
  const str = () => {
    need(2);
    const n = dv.getUint16(p, le);
    p += 2; need(n);
    const b = bytes.subarray(p, p + n);
    p += n;
    try { return utf8.decode(b); } catch { return new Uint8Array(b); } // texto no UTF-8: se guarda tal cual
  };
  const len = (size) => { need(4); const n = dv.getInt32(p, le); p += 4; need(Math.max(0, n) * size); return Math.max(0, n); };
  const value = (t, d) => {
    if (d > MAX_DEPTH) throw new Error('NBT demasiado anidado');
    let v;
    switch (t) {
      case T.Byte: need(1); v = dv.getInt8(p); p += 1; return v;
      case T.Short: need(2); v = dv.getInt16(p, le); p += 2; return v;
      case T.Int: need(4); v = dv.getInt32(p, le); p += 4; return v;
      case T.Long: need(8); v = dv.getBigInt64(p, le); p += 8; return v;
      case T.Float: need(4); v = dv.getFloat32(p, le); p += 4; return v;
      case T.Double: need(8); v = dv.getFloat64(p, le); p += 8; return v;
      case T.ByteArray: { const n = len(1); v = bytes.slice(p, p + n); p += n; return v; }
      case T.String: return str();
      case T.List: {
        need(1);
        const ct = bytes[p++];
        if (ct > 12) throw new Error('NBT dañado');
        if (ct === T.Int) { const n = len(4); const a = new Int32Array(n); for (let i = 0; i < n; i++) a[i] = dv.getInt32(p + i * 4, le); p += n * 4; return { t: ct, items: a }; }
        const n = len(ct === T.End ? 0 : 1);
        const items = [];
        if (ct !== T.End) for (let i = 0; i < n; i++) items.push(value(ct, d + 1));
        return { t: ct, items };
      }
      case T.Compound: {
        const m = new Map();
        for (;;) {
          need(1);
          const ct = bytes[p++];
          if (ct === T.End) return m;
          const k = str();
          m.set(k, { t: ct, v: value(ct, d + 1) });
        }
      }
      case T.IntArray: { const n = len(4); v = new Int32Array(n); for (let i = 0; i < n; i++) v[i] = dv.getInt32(p + i * 4, le); p += n * 4; return v; }
      case T.LongArray: { const n = len(8); v = new BigInt64Array(n); for (let i = 0; i < n; i++) v[i] = dv.getBigInt64(p + i * 8, le); p += n * 8; return v; }
      default: throw new Error('Tipo NBT desconocido: ' + t);
    }
  };
  need(1);
  const t = bytes[p++];
  if (t !== T.Compound) throw new Error(big ? 'El archivo no es un NBT de Java' : 'No es un NBT de Bedrock (se esperaba un compuesto)');
  const name = str(), root = value(t, 0);
  return { name, root: big ? root : unpack(root) };
}

// ---------- Estructuras de Minecraft 26.50 en adelante ----------
// Versión 2: cada capa es un IntArray y la segunda falta si está vacía. Desde la 26.60, compression: 1 guarda
// «structure» como un ByteArray con zlib. En memoria todas tienen la forma de la versión 1; al escribir vuelve la suya.
const MAX_OUT = 512 * 1024 * 1024;
function inflate(bytes) {
  const out = []; let n = 0;
  try {
    const z = new Unzlib((c) => { n += c.length; if (n > MAX_OUT) throw new RangeError(); out.push(c); });
    for (let i = 0; i < bytes.length; i += 65536) z.push(bytes.subarray(i, i + 65536), i + 65536 >= bytes.length);
  } catch (e) { throw new Error(e instanceof RangeError ? 'La estructura es demasiado grande' : 'NBT incompleto o dañado'); }
  const all = new Uint8Array(n); let p = 0; for (const c of out) { all.set(c, p); p += c.length; }
  return all;
}
function unpack(root) {
  const s = root.get('structure');
  if (root.get('compression')?.v === 1 && s?.t === T.ByteArray) root.set('structure', { t: T.Compound, v: readNbt(inflate(s.v)).root });
  const l = root.get('structure')?.v?.get?.('block_indices')?.v;
  if (l?.t === T.IntArray) {
    l.t = T.List; l.items = l.items.map((a) => ({ t: T.Int, items: a }));
    if (l.items.length === 1) l.items.push({ t: T.Int, items: new Int32Array(l.items[0].items.length).fill(-1) });
  }
  return root;
}
function pack(root) {
  const s = root.get('structure'), l = s?.v?.get?.('block_indices');
  if (root.get('format_version')?.v !== 2 || l?.v?.t !== T.List) return root;
  const items = l.v.items.map((x) => (x.items instanceof Int32Array ? x.items : Int32Array.from(x.items))); while (items.length > 1 && items.at(-1).every((v) => v === -1)) items.pop();
  const st = new Map(s.v), out = new Map(root); st.set('block_indices', { t: T.List, v: { t: T.IntArray, items } });
  out.set('structure', root.get('compression')?.v === 1 ? { t: T.ByteArray, v: zlibSync(writeNbt({ name: '', root: st })) } : { t: T.Compound, v: st });
  return out;
}

export function writeNbt({ name, root }, { big = false } = {}) {
  const le = !big;
  let buf = new Uint8Array(1 << 16), dv = new DataView(buf.buffer), p = 0;
  const room = (n) => {
    if (p + n <= buf.length) return;
    const b = new Uint8Array(Math.max(buf.length * 2, p + n));
    b.set(buf);
    buf = b; dv = new DataView(b.buffer);
  };
  const str = (s) => { const b = typeof s === 'string' ? enc.encode(s) : s; if (b.length > 65535) throw new Error('Texto NBT demasiado largo'); room(2 + b.length); dv.setUint16(p, b.length, le); buf.set(b, p + 2); p += 2 + b.length; };
  const i32 = (n) => { room(4); dv.setInt32(p, n, le); p += 4; };
  const ints = (a) => { i32(a.length); room(a.length * 4); for (let i = 0; i < a.length; i++) dv.setInt32(p + i * 4, a[i], le); p += a.length * 4; };
  const value = (t, v) => {
    switch (t) {
      case T.Byte: room(1); dv.setInt8(p, v); p += 1; break;
      case T.Short: room(2); dv.setInt16(p, v, le); p += 2; break;
      case T.Int: i32(v); break;
      case T.Long: room(8); dv.setBigInt64(p, v, le); p += 8; break;
      case T.Float: room(4); dv.setFloat32(p, v, le); p += 4; break;
      case T.Double: room(8); dv.setFloat64(p, v, le); p += 8; break;
      case T.ByteArray: i32(v.length); room(v.length); buf.set(v, p); p += v.length; break;
      case T.String: str(v); break;
      case T.List: room(1); buf[p++] = v.t; if (v.t === T.Int) ints(v.items); else { i32(v.items.length); for (const x of v.items) value(v.t, x); } break;
      case T.Compound: for (const [k, x] of v) { room(1); buf[p++] = x.t; str(k); value(x.t, x.v); } room(1); buf[p++] = 0; break;
      case T.IntArray: ints(v); break;
      case T.LongArray: i32(v.length); room(v.length * 8); for (let i = 0; i < v.length; i++) dv.setBigInt64(p + i * 8, v[i], le); p += v.length * 8; break;
      default: throw new Error('Tipo NBT desconocido: ' + t);
    }
  };
  room(1); buf[p++] = T.Compound;
  str(name);
  value(T.Compound, big ? root : pack(root));
  return buf.slice(0, p);
}

// ---------- Estructuras ----------
const cmp = (entries) => new Map(entries);
const get = (m, k) => m?.get?.(k)?.v;

/** Modelo editable de una .mcstructure. */
export class Structure {
  constructor(nbt) {
    this.nbt = nbt;
    const root = nbt.root;
    const size = get(root, 'size')?.items;
    const st = get(root, 'structure');
    const layers = get(st, 'block_indices')?.items;
    if (get(root, 'format_version') > 2) throw new Error('Esta estructura es de una versión de Minecraft más nueva que este programa');
    if (!size || size.length !== 3 || !layers?.length) throw new Error('El archivo no es una estructura válida');
    this.size = [size[0], size[1], size[2]];
    const n = this.size[0] * this.size[1] * this.size[2];
    if (this.size.some((x) => x < 0) || n > 64e6) throw new Error('Tamaño de estructura no válido');
    this.layers = layers.map((l) => l.items);
    if (this.layers.some((l) => !(l instanceof Int32Array) || l.length !== n)) {
      if (n === 0 || this.layers.every((l) => l.length === 0)) this.layers = this.layers.map(() => new Int32Array(n).fill(-1));
      else throw new Error('Los datos de bloques no coinciden con el tamaño');
    }
    this.syncLayers();
    const pals = get(st, 'palette');
    this.paletteName = pals?.has('default') ? 'default' : pals?.keys().next().value;
    const pal = this.paletteName !== undefined ? pals.get(this.paletteName).v : null;
    if (!pal) {
      this.palette = [];
      this.blockData = null;
    } else {
      this.paletteNbt = pal;
      this.palette = (get(pal, 'block_palette')?.items ?? []).map((b) => blockFromNbt(b));
      this.blockData = get(pal, 'block_position_data') ?? null;
    }
    const max = this.palette.length;
    for (const l of this.layers) for (let i = 0; i < l.length; i++) if (l[i] >= max || l[i] < -1) throw new Error('La estructura usa un bloque que no está en su paleta');
    this.entities = get(st, 'entities')?.items ?? [];
  }

  static create(size, version = 18168865) {
    const n = size[0] * size[1] * size[2];
    const root = cmp([
      ['format_version', { t: T.Int, v: 1 }],
      ['size', { t: T.List, v: { t: T.Int, items: Int32Array.from(size) } }],
      ['structure', { t: T.Compound, v: cmp([
        ['block_indices', { t: T.List, v: { t: T.List, items: [{ t: T.Int, items: new Int32Array(n) }, { t: T.Int, items: new Int32Array(n).fill(-1) }] } }],
        ['entities', { t: T.List, v: { t: T.End, items: [] } }],
        ['palette', { t: T.Compound, v: cmp([['default', { t: T.Compound, v: cmp([
          ['block_palette', { t: T.List, v: { t: T.Compound, items: [cmp([['name', { t: T.String, v: 'minecraft:air' }], ['states', { t: T.Compound, v: cmp([]) }], ['version', { t: T.Int, v: version }]])] } }],
          ['block_position_data', { t: T.Compound, v: cmp([]) }],
        ]) }]]) }],
      ]) }],
      ['structure_world_origin', { t: T.List, v: { t: T.Int, items: new Int32Array(3) } }],
    ]);
    return new Structure({ name: '', root });
  }

  index(x, y, z) { return (x * this.size[1] + y) * this.size[2] + z; }
  inside(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < this.size[0] && y < this.size[1] && z < this.size[2]; }
  at(x, y, z, layer = 0) { return this.inside(x, y, z) ? this.layers[layer]?.[this.index(x, y, z)] ?? -1 : -1; }

  /** Índice en la paleta de un bloque; lo añade si no existe. */
  paletteIndex(name, states) {
    const key = blockKey(name, states);
    let i = this.palette.findIndex((b) => b.key === key);
    if (i < 0) {
      if (!this.paletteNbt) throw new Error('La estructura no tiene paleta de bloques');
      const version = this.palette.find((b) => b.version)?.version ?? 18168865;
      const nbt = cmp([
        ['name', { t: T.String, v: name }],
        ['states', { t: T.Compound, v: cmp(Object.entries(states).map(([k, v]) => [k, typeof v === 'boolean' ? { t: T.Byte, v: v ? 1 : 0 } : typeof v === 'number' ? { t: T.Int, v } : { t: T.String, v }])) }],
        ['version', { t: T.Int, v: version }],
      ]);
      const list = this.paletteNbt.get('block_palette')?.v;
      if (!list) throw new Error('La estructura no tiene paleta de bloques');
      list.t = T.Compound;
      list.items.push(nbt);
      i = this.palette.push(blockFromNbt(nbt)) - 1;
    }
    return i;
  }

  /** Cambia el tamaño conservando el contenido que siga cabiendo. */
  resize(size) {
    const old = this.size, oldLayers = this.layers;
    const n = size[0] * size[1] * size[2];
    const air = this.paletteIndex('minecraft:air', {});
    const moved = new Map();
    this.layers = oldLayers.map((l, li) => {
      const a = new Int32Array(n).fill(li === 0 ? air : -1);
      for (let x = 0; x < Math.min(old[0], size[0]); x++) for (let y = 0; y < Math.min(old[1], size[1]); y++) for (let z = 0; z < Math.min(old[2], size[2]); z++) {
        const o = (x * old[1] + y) * old[2] + z, m = (x * size[1] + y) * size[2] + z;
        a[m] = l[o];
        moved.set(o, m);
      }
      return a;
    });
    if (this.blockData) {
      const e = [...this.blockData];
      this.blockData.clear();
      for (const [k, v] of e) if (moved.has(+k)) this.blockData.set(String(moved.get(+k)), v);
    }
    this.size = [...size];
    this.nbt.root.get('size').v.items = Int32Array.from(size);
    this.syncLayers();
  }

  /** Copia de tamaño, capas y datos de bloque para deshacer un cambio de tamaño. */
  snapshot() { return { size: [...this.size], layers: this.layers.map((l) => l.slice()), data: this.blockData ? [...this.blockData] : null }; }
  restore(s) {
    this.size = [...s.size];
    this.layers = s.layers.map((l) => l.slice());
    if (this.blockData) { this.blockData.clear(); for (const [k, v] of s.data) this.blockData.set(k, v); }
    this.nbt.root.get('size').v.items = Int32Array.from(s.size);
    this.syncLayers();
  }

  syncLayers() {
    const l = get(get(this.nbt.root, 'structure'), 'block_indices').items;
    this.layers.forEach((a, i) => { l[i].t = T.Int; l[i].items = a; });
  }

  toBytes() { return writeNbt(this.nbt); }
}

export function blockKey(name, states) { return name + '|' + Object.keys(states).sort().map((k) => `${k}=${typeof states[k]}:${states[k]}`).join(','); }

function blockFromNbt(b) {
  const states = {}, name = String(get(b, 'name') ?? 'minecraft:air');
  for (const [k, v] of get(b, 'states') ?? []) if (k !== '__proto__') states[k] = v.t === T.Byte ? v.v !== 0 : v.v;
  return { name, states, version: get(b, 'version') ?? 0, key: blockKey(name, states) };
}

/** NBT a objeto simple (solo para mostrarlo). */
export function toPlain(t, v) {
  if (t === T.Compound) return Object.fromEntries([...v].map(([k, x]) => [k, toPlain(x.t, x.v)]));
  if (t === T.List) return [...v.items].map((x) => toPlain(v.t, x));
  if (t === T.Long) return String(v);
  if (ArrayBuffer.isView(v)) return `<${v.length} valores>`;
  return v;
}
