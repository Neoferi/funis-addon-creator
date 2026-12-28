/** NBT como texto que se puede editar sin perder el tipo de cada número: 1b, 2s, 3, 4L, 5.0f, 6.0d, [I;1,2] y [B;1,2]. */
import { T } from './nbt.js';

const quote = (s) => JSON.stringify(s), key = (k) => (/^[A-Za-z0-9_.+-]+$/.test(k) ? k : quote(k));
/** El número más corto que vuelve a dar el mismo valor de 32 bits. */
function f32(v) { if (!Number.isFinite(v)) return String(v); for (let p = 6; p < 10; p++) { const s = Number(v.toPrecision(p)); if (Math.fround(s) === Math.fround(v)) return String(s); } return String(v); }

export function toSnbt(t, v, pad = '') {
  const inner = pad + '  ';
  switch (t) {
    case T.Byte: return v + 'b';
    case T.Short: return v + 's';
    case T.Int: return String(v);
    case T.Long: return v + 'L';
    case T.Float: return f32(v) + 'f';
    case T.Double: return v + 'd';
    case T.String: return typeof v === 'string' ? quote(v) : `[U;${[...v].join(',')}]`; // texto dañado: se conserva byte a byte
    case T.ByteArray: return `[B;${[...v].map((x) => (x << 24) >> 24).join(',')}]`;
    case T.IntArray: return `[I;${[...v].join(',')}]`;
    case T.LongArray: return `[L;${[...v].join(',')}]`;
    case T.List: { if (!v.items.length) return '[]'; const l = [...v.items].map((x) => toSnbt(v.t, x, inner)); return l.join(', ').length < 72 && !l.some((x) => x.includes('\n')) ? `[${l.join(', ')}]` : `[\n${l.map((x) => inner + x).join(',\n')}\n${pad}]`; }
    case T.Compound: { const l = [...v].map(([k, x]) => `${key(typeof k === 'string' ? k : '')}: ${toSnbt(x.t, x.v, inner)}`); return !l.length ? '{}' : `{\n${l.map((x) => inner + x).join(',\n')}\n${pad}}`; }
    default: return '';
  }
}

/** @returns {{t:number, v:any}} old: valor anterior; de él sale el tipo de las listas vacías. */
export function fromSnbt(text, old = null) {
  let p = 0;
  const line = () => text.slice(0, p).split('\n').length, bad = (m) => { throw new Error(`Línea ${line()}: ${m}`); };
  const ws = () => { while (/\s/.test(text[p] ?? '')) p++; }, eat = (c) => { ws(); if (text[p] !== c) bad(`se esperaba «${c}»${p >= text.length ? ' y se acaba el texto' : ` y hay «${text[p]}»`}`); p++; };
  const str = () => { const q = text[p]; let i = p + 1; while (i < text.length && text[i] !== q) i += text[i] === '\\' ? 2 : 1; if (i >= text.length) bad('falta cerrar unas comillas'); const raw = text.slice(p, i + 1); p = i + 1; if (q === '"') try { return JSON.parse(raw.replace(/\n/g, '\\n')); } catch { bad('texto mal escrito'); } return raw.slice(1, -1).replace(/\\(.)/g, '$1'); };
  const word = () => { const m = /^[^\s,:{}[\]"';]+/.exec(text.slice(p, p + 400)); if (!m) bad(`no se entiende «${text[p] ?? ''}»`); p += m[0].length; return m[0]; };
  const LIM = { b: [T.Byte, -128, 127], s: [T.Short, -32768, 32767], '': [T.Int, -2147483648, 2147483647] };
  const number = (w) => {
    const m = /^([+-]?(?:\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|Infinity)|NaN)([bslfd]?)$/i.exec(w); if (!m) return null;
    const s = m[2].toLowerCase(), n = Number(m[1]);
    if (s === 'l') { try { return { t: T.Long, v: BigInt.asIntN(64, BigInt(m[1])) }; } catch { bad(`«${w}» debe ser un número entero`); } }
    if (s === 'f') return { t: T.Float, v: n };
    if (s === 'd' || (!s && /[.e]|N/i.test(m[1]))) return { t: T.Double, v: n };
    const [t, lo, hi] = LIM[s]; if (!Number.isInteger(n) || n < lo || n > hi) bad(`«${w}» debe ser un entero de ${lo} a ${hi}`); return { t, v: n };
  };
  const value = (o, depth) => {
    if (depth > 100) bad('demasiado anidado');
    ws();
    const c = text[p];
    if (c === '{') {
      p++; const m = new Map(); ws(); if (text[p] === '}') { p++; return { t: T.Compound, v: m }; }
      for (;;) { ws(); const k = text[p] === '"' || text[p] === "'" ? str() : word(); if (m.has(k)) bad(`«${k}» está repetido`); eat(':'); m.set(k, value(o?.t === T.Compound ? o.v.get(k) : null, depth + 1)); ws(); if (text[p] === ',') { p++; ws(); if (text[p] === '}') { p++; return { t: T.Compound, v: m }; } continue; } eat('}'); return { t: T.Compound, v: m }; }
    }
    if (c === '[') {
      const a = /^\[\s*([BILU]);/.exec(text.slice(p, p + 12));
      if (a) {
        p += a[0].length; const end = text.indexOf(']', p); if (end < 0) bad('falta cerrar «]»');
        const l = text.slice(p, end).split(',').map((x) => x.trim().replace(/[bl]$/i, '')).filter(Boolean); if (l.some((x) => !/^[+-]?\d+$/.test(x))) bad('la lista solo admite números enteros'); p = end + 1;
        return a[1] === 'L' ? { t: T.LongArray, v: BigInt64Array.from(l, BigInt) } : a[1] === 'I' ? { t: T.IntArray, v: Int32Array.from(l, Number) } : { t: a[1] === 'U' ? T.String : T.ByteArray, v: Uint8Array.from(l, (x) => +x & 255) };
      }
      p++; ws(); const same = o?.t === T.List ? o.v : null; if (text[p] === ']') { p++; const t = same?.t ?? T.End; return { t: T.List, v: { t, items: t === T.Int ? new Int32Array(0) : [] } }; }
      const l = [];
      for (;;) { const like = same && same.items.length ? { t: same.t, v: same.items[l.length] ?? same.items[0] } : null, x = value(like, depth + 1); if (l.length && x.t !== l[0].t) bad('todos los elementos de una lista deben ser del mismo tipo'); l.push(x); ws(); if (text[p] === ',') { p++; continue; } eat(']'); break; }
      const t = l[0].t; return { t: T.List, v: { t, items: t === T.Int ? Int32Array.from(l, (x) => x.v) : l.map((x) => x.v) } };
    }
    if (c === '"' || c === "'") return { t: T.String, v: str() };
    const w = word(); if (w === 'true' || w === 'false') return { t: T.Byte, v: +(w === 'true') };
    return number(w) ?? { t: T.String, v: w };
  };
  const r = value(old, 0); ws(); if (p < text.length) bad(`sobra texto: «${text.slice(p, p + 20)}»`);
  return r;
}
