/**
 * Lectores mínimos de .zip y .tgz, sin dependencias externas.
 * El ZIP se lee por rangos: así se descargan solo las carpetas necesarias de un
 * archivo remoto de 167 MB en vez del archivo completo.
 */
import zlib from 'node:zlib';
import { promisify } from 'node:util';

const inflateRaw = promisify(zlib.inflateRaw);
const gunzip = promisify(zlib.gunzip);

const MAX_ENTRY = 64 * 1024 * 1024;
const MAX_TOTAL = 600 * 1024 * 1024;

/** Devuelve una ruta relativa limpia, o null si intenta salir de la carpeta (zip-slip). */
export function safeEntryName(name) {
  const n = name.replace(/\\/g, '/');
  if (!n || n.startsWith('/') || /[\0-\x1f:*?"<>|]/.test(n)) return null;
  const parts = n.split('/').filter((p) => p && p !== '.');
  if (!parts.length || parts.some((p) => p === '..' || /[. ]$/.test(p))) return null;
  return parts.join('/');
}

/**
 * Lee el directorio central de un ZIP.
 * @param {{size:number, read:(offset:number,length:number)=>Promise<Buffer>}} src
 */
export async function readZipDirectory(src) {
  const tailLen = Math.min(src.size, 65557);
  const tail = await src.read(src.size - tailLen, tailLen);
  let e = -1;
  for (let i = tail.length - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('El archivo descargado no es un ZIP válido');
  const count = tail.readUInt16LE(e + 10);
  const cdSize = tail.readUInt32LE(e + 12);
  const cdOffset = tail.readUInt32LE(e + 16);
  if (count === 0xffff || cdOffset === 0xffffffff) throw new Error('ZIP64 no soportado');
  if (cdOffset + cdSize > src.size) throw new Error('ZIP dañado');
  const cd = await src.read(cdOffset, cdSize);
  const entries = [];
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (cd.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP dañado');
    const nameLen = cd.readUInt16LE(p + 28), extra = cd.readUInt16LE(p + 30), comment = cd.readUInt16LE(p + 32);
    entries.push({
      flags: cd.readUInt16LE(p + 8), method: cd.readUInt16LE(p + 10), crc: cd.readUInt32LE(p + 16),
      csize: cd.readUInt32LE(p + 20), size: cd.readUInt32LE(p + 24), offset: cd.readUInt32LE(p + 42),
      name: cd.toString('utf8', p + 46, p + 46 + nameLen),
    });
    p += 46 + nameLen + extra + comment;
  }
  return { entries, cdOffset };
}

/** Extrae las entradas elegidas agrupando lecturas vecinas y validando tamaño y CRC de cada una. */
export async function extractZip(src, filter, onEntry, onProgress = () => {}) {
  const { entries, cdOffset } = await readZipDirectory(src);
  const sorted = [...entries].sort((a, b) => a.offset - b.offset);
  sorted.forEach((x, i) => { x.end = i + 1 < sorted.length ? sorted[i + 1].offset : cdOffset; });
  const wanted = sorted.filter((x) => !x.name.endsWith('/') && filter(x.name));
  let total = 0;
  for (const x of wanted) {
    total += x.size;
    if (x.size > MAX_ENTRY || total > MAX_TOTAL) throw new Error('El archivo descargado supera el tamaño permitido');
  }
  const groups = [];
  for (const x of wanted) {
    const g = groups[groups.length - 1];
    if (g && x.offset - g.end < 256 * 1024 && x.end - g.start < 8 * 1024 * 1024) { g.end = x.end; g.items.push(x); }
    else groups.push({ start: x.offset, end: x.end, items: [x] });
  }
  let done = 0;
  const work = async (g) => {
    const buf = await src.read(g.start, g.end - g.start);
    for (const x of g.items) {
      const o = x.offset - g.start;
      if (buf.readUInt32LE(o) !== 0x04034b50 || x.flags & 1) throw new Error('ZIP dañado o cifrado: ' + x.name);
      const start = o + 30 + buf.readUInt16LE(o + 26) + buf.readUInt16LE(o + 28);
      const raw = buf.subarray(start, start + x.csize);
      let data;
      if (x.method === 0) data = raw;
      else if (x.method === 8) data = await inflateRaw(raw, { maxOutputLength: Math.max(1, x.size) });
      else throw new Error('Compresión ZIP no soportada: ' + x.name);
      if (data.length !== x.size || zlib.crc32(data) !== x.crc) throw new Error('Archivo corrupto en la descarga: ' + x.name);
      const safe = safeEntryName(x.name);
      if (!safe) throw new Error('Ruta no permitida en el ZIP: ' + x.name);
      await onEntry(safe, data);
      onProgress(++done / wanted.length);
    }
  };
  const queue = [...groups];
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await work(queue.shift()); }));
  return wanted.length;
}

export const bufferSource = (buf) => ({ size: buf.length, read: async (o, l) => buf.subarray(o, o + l) });

/** Recorre los archivos normales de un .tgz (ignora enlaces). */
export async function* readTgz(buf) {
  const tar = await gunzip(buf, { maxOutputLength: MAX_TOTAL });
  let p = 0, longName = null;
  const str = (o, l) => { const s = tar.toString('utf8', p + o, p + o + l); const z = s.indexOf('\0'); return z < 0 ? s : s.slice(0, z); };
  while (p + 512 <= tar.length && tar[p] !== 0) {
    const size = parseInt(str(124, 12).trim() || '0', 8);
    if (!Number.isFinite(size) || size < 0 || p + 512 + size > tar.length) throw new Error('TAR dañado');
    const type = String.fromCharCode(tar[p + 156]);
    const prefix = str(345, 155);
    const name = longName ?? (prefix ? prefix + '/' : '') + str(0, 100);
    const data = tar.subarray(p + 512, p + 512 + size);
    p += 512 + Math.ceil(size / 512) * 512;
    if (type === 'L') { longName = data.toString('utf8').replace(/\0+$/, ''); continue; }
    if (type === 'x') { longName = /\d+ path=(.*)\n/.exec(data.toString('utf8'))?.[1] ?? null; continue; }
    longName = null;
    if (type !== '0' && type !== '\0') continue;
    const safe = safeEntryName(name);
    if (!safe) throw new Error('Ruta no permitida en el TAR: ' + name);
    yield { name: safe, data };
  }
}
