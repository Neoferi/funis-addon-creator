/**
 * Lectura y escritura exacta de PNG y TGA.
 *
 * No se usa <canvas> para guardar porque premultiplica el alfa y altera el color de los
 * píxeles transparentes; Bedrock usa ese color en texturas emisivas y máscaras.
 */
const SIG = [137, 80, 78, 71, 13, 10, 26, 10];
export const MAX_SIDE = 16384;
const MAX_PIXELS = 64e6;

async function pipe(data, stream, limit = Infinity) {
  const w = stream.writable.getWriter();
  const done = w.write(data).then(() => w.close());
  done.catch(() => {});
  const chunks = [];
  let n = 0;
  const r = stream.readable.getReader();
  for (;;) {
    const { done: end, value } = await r.read();
    if (end) break;
    n += value.length;
    if (n > limit) { r.cancel().catch(() => {}); throw new Error('Imagen dañada'); }
    chunks.push(value);
  }
  const out = new Uint8Array(n);
  let p = 0;
  for (const c of chunks) { out.set(c, p); p += c.length; }
  return out;
}

const CRC = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc32 = (b) => { let c = ~0; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };

const checkSize = (w, h) => { if (!w || !h || w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS) throw new Error('Tamaño de imagen no válido'); };

export const isPng = (b) => b.length > 24 && SIG.every((x, i) => b[i] === x);

/** @returns {Promise<{width:number,height:number,data:Uint8ClampedArray}>} RGBA de 8 bits sin premultiplicar */
export async function decodePng(b) {
  if (!isPng(b)) throw new Error('No es un PNG válido');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 8, w = 0, h = 0, depth = 0, type = 0, inter = 0, pal = null, trns = null;
  const idat = [];
  while (p + 12 <= b.length) {
    const n = dv.getUint32(p);
    const t = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]);
    if (p + 12 + n > b.length) throw new Error('PNG incompleto');
    const d = b.subarray(p + 8, p + 8 + n);
    if (t === 'IHDR') { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); depth = d[8]; type = d[9]; inter = d[12]; checkSize(w, h); }
    else if (t === 'PLTE') pal = d;
    else if (t === 'tRNS') trns = d;
    else if (t === 'IDAT') idat.push(d);
    else if (t === 'IEND') break;
    p += 12 + n;
  }
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!ch || ![1, 2, 4, 8, 16].includes(depth) || !idat.length) throw new Error('PNG no soportado');
  const z = new Uint8Array(idat.reduce((a, c) => a + c.length, 0));
  idat.reduce((o, c) => { z.set(c, o); return o + c.length; }, 0);
  const bits = ch * depth, bpp = Math.max(1, bits >> 3);
  const passes = inter ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]] : [[0, 0, 1, 1]];
  const dims = passes.map(([x, y, dx, dy]) => [Math.ceil((w - x) / dx), Math.ceil((h - y) / dy)]);
  const total = dims.reduce((a, [pw, ph]) => a + (pw > 0 && ph > 0 ? (1 + Math.ceil((pw * bits) / 8)) * ph : 0), 0);
  const raw = await pipe(z, new DecompressionStream('deflate'), total + 1024).catch(() => { throw new Error('PNG dañado'); });
  if (raw.length < total) throw new Error('PNG incompleto');
  const out = new Uint8ClampedArray(w * h * 4);
  let o = 0;
  passes.forEach(([x0, y0, dx, dy], k) => {
    const [pw, ph] = dims[k];
    if (pw <= 0 || ph <= 0) return;
    const stride = Math.ceil((pw * bits) / 8);
    let prev = new Uint8Array(stride);
    for (let y = 0; y < ph; y++) {
      const f = raw[o++];
      const row = raw.subarray(o, o + stride);
      o += stride;
      if (f > 4) throw new Error('PNG dañado');
      if (f) for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? row[i - bpp] : 0, u = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
        if (f === 1) row[i] += a;
        else if (f === 2) row[i] += u;
        else if (f === 3) row[i] += (a + u) >> 1;
        else { const e = a + u - c, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - c); row[i] += pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
      }
      prev = row;
      const s = (i) => (depth === 8 ? row[i] : depth === 16 ? row[i * 2] : (row[(i * depth) >> 3] >> (8 - depth - ((i * depth) & 7))) & ((1 << depth) - 1));
      const wide = (i) => (depth === 16 ? (row[i * 2] << 8) | row[i * 2 + 1] : s(i));
      const scale = depth < 8 ? 255 / ((1 << depth) - 1) : 1;
      for (let x = 0; x < pw; x++) {
        const q = ((y0 + y * dy) * w + x0 + x * dx) * 4;
        if (type === 6) { out[q] = s(x * 4); out[q + 1] = s(x * 4 + 1); out[q + 2] = s(x * 4 + 2); out[q + 3] = s(x * 4 + 3); }
        else if (type === 2) {
          out[q] = s(x * 3); out[q + 1] = s(x * 3 + 1); out[q + 2] = s(x * 3 + 2);
          out[q + 3] = trns?.length >= 6 && [0, 1, 2].every((i) => wide(x * 3 + i) === ((trns[i * 2] << 8) | trns[i * 2 + 1])) ? 0 : 255;
        } else if (type === 3) {
          const i = s(x);
          if (!pal || i * 3 + 2 >= pal.length) throw new Error('PNG dañado');
          out[q] = pal[i * 3]; out[q + 1] = pal[i * 3 + 1]; out[q + 2] = pal[i * 3 + 2]; out[q + 3] = trns && i < trns.length ? trns[i] : 255;
        } else {
          const g = s(type === 4 ? x * 2 : x) * scale;
          out[q] = out[q + 1] = out[q + 2] = g;
          out[q + 3] = type === 4 ? s(x * 2 + 1) : trns?.length >= 2 && wide(x) === ((trns[0] << 8) | trns[1]) ? 0 : 255;
        }
      }
    }
  });
  return { width: w, height: h, data: out };
}

export async function encodePng({ width: w, height: h, data }) {
  checkSize(w, h);
  const stride = w * 4;
  const raw = new Uint8Array((stride + 1) * h);
  // Filtro adaptativo sencillo: por fila se elige el de menor suma absoluta.
  const cand = [new Uint8Array(stride), new Uint8Array(stride), new Uint8Array(stride)];
  for (let y = 0; y < h; y++) {
    const q = y * stride;
    const sum = [0, 0, 0];
    for (let i = 0; i < stride; i++) {
      const v = data[q + i], a = i >= 4 ? data[q + i - 4] : 0, u = y ? data[q + i - stride] : 0;
      const l = [v, (v - a) & 255, (v - u) & 255];
      for (let k = 0; k < 3; k++) { cand[k][i] = l[k]; sum[k] += l[k] < 128 ? l[k] : 256 - l[k]; }
    }
    const k = sum[0] <= sum[1] && sum[0] <= sum[2] ? 0 : sum[1] <= sum[2] ? 1 : 2;
    raw[y * (stride + 1)] = k;
    raw.set(cand[k], y * (stride + 1) + 1);
  }
  return pack(w, h, 6, await pipe(raw, new CompressionStream('deflate')));
}
/** Une las partes de un PNG. type: 6 con color y transparencia, 0 en un solo canal. */
function pack(w, h, type, z) {
  const chunk = (t, d) => {
    const c = new Uint8Array(12 + d.length), v = new DataView(c.buffer);
    v.setUint32(0, d.length);
    for (let i = 0; i < 4; i++) c[4 + i] = t.charCodeAt(i);
    c.set(d, 8);
    v.setUint32(8 + d.length, crc32(c.subarray(4, 8 + d.length)));
    return c;
  };
  const ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer);
  v.setUint32(0, w); v.setUint32(4, h); ihdr[8] = 8; ihdr[9] = type;
  const parts = [new Uint8Array(SIG), chunk('IHDR', ihdr), chunk('IDAT', z), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((a, c) => a + c.length, 0));
  parts.reduce((o, c) => { out.set(c, o); return o + c.length; }, 0);
  return out;
}
/** PNG de un solo canal, como pide el mapa de alturas. */
export async function encodeGray({ width: w, height: h, data }) {
  checkSize(w, h); const raw = new Uint8Array((w + 1) * h); for (let y = 0; y < h; y++) raw.set(data.subarray(y * w, (y + 1) * w), y * (w + 1) + 1);
  return pack(w, h, 0, await pipe(raw, new CompressionStream('deflate')));
}

export function decodeTga(b) {
  if (b.length < 18) throw new Error('TGA incompleto');
  const type = b[2], w = b[12] | (b[13] << 8), h = b[14] | (b[15] << 8), bpp = b[16], desc = b[17];
  checkSize(w, h);
  const base = type & 7, rle = type & 8;
  const cmapLen = b[1] ? b[5] | (b[6] << 8) : 0, cmapBytes = b[1] ? Math.ceil(b[7] / 8) : 0;
  const cmapStart = 18 + b[0];
  let p = cmapStart + cmapLen * cmapBytes;
  const px = (bpp + 7) >> 3; // las de 15 bits también ocupan 2 bytes
  if (![1, 2, 3].includes(base) || ![1, 2, 3, 4].includes(px) || (base === 1 && px !== 1)) throw new Error('TGA no soportado');
  const out = new Uint8ClampedArray(w * h * 4);
  const color = (o, n, q) => {
    if (o + n > b.length) throw new Error('TGA incompleto');
    if (n >= 3) { out[q] = b[o + 2]; out[q + 1] = b[o + 1]; out[q + 2] = b[o]; out[q + 3] = n === 4 ? b[o + 3] : 255; }
    else if (n === 2 && base === 3) { out[q] = out[q + 1] = out[q + 2] = b[o]; out[q + 3] = b[o + 1]; } // gris con alfa
    else if (n === 2) { const v = b[o] | (b[o + 1] << 8); out[q] = ((v >> 10) & 31) * 8.226; out[q + 1] = ((v >> 5) & 31) * 8.226; out[q + 2] = (v & 31) * 8.226; out[q + 3] = 255; }
    else { out[q] = out[q + 1] = out[q + 2] = b[o]; out[q + 3] = 255; }
  };
  const put = (i, o) => {
    let x = i % w, y = (i / w) | 0;
    if (!(desc & 32)) y = h - 1 - y;
    if (desc & 16) x = w - 1 - x;
    if (o >= b.length) throw new Error('TGA incompleto');
    if (base === 1) color(cmapStart + (b[o] - (b[3] | (b[4] << 8))) * cmapBytes, cmapBytes, (y * w + x) * 4);
    else color(o, px, (y * w + x) * 4);
  };
  for (let i = 0; i < w * h;) {
    if (!rle) { put(i++, p); p += px; continue; }
    if (p >= b.length) throw new Error('TGA incompleto');
    const c = b[p++], n = (c & 127) + 1;
    if (c & 128) { for (let k = 0; k < n && i < w * h; k++) put(i++, p); p += px; }
    else for (let k = 0; k < n && i < w * h; k++) { put(i++, p); p += px; }
  }
  return { width: w, height: h, data: out };
}

export function encodeTga({ width: w, height: h, data }) {
  checkSize(w, h);
  const out = new Uint8Array(18 + w * h * 4);
  out[2] = 2; out[12] = w & 255; out[13] = w >> 8; out[14] = h & 255; out[15] = h >> 8; out[16] = 32; out[17] = 0x28;
  for (let i = 0, o = 18; i < data.length; i += 4, o += 4) { out[o] = data[i + 2]; out[o + 1] = data[i + 1]; out[o + 2] = data[i]; out[o + 3] = data[i + 3]; }
  return out;
}

export async function decodeImage(bytes, rel) {
  if (isPng(bytes)) return decodePng(bytes);
  if (/\.tga$/i.test(rel)) return decodeTga(bytes);
  // JPG con extensión .png/.jpg: lo decodifica el navegador (no tiene transparencia que conservar)
  const bmp = await createImageBitmap(new Blob([bytes])).catch(() => { throw new Error(bytes.length ? 'el archivo está dañado o no es una imagen' : 'el archivo está vacío'); });
  checkSize(bmp.width, bmp.height);
  const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d');
  g.drawImage(bmp, 0, 0);
  return { width: bmp.width, height: bmp.height, data: g.getImageData(0, 0, bmp.width, bmp.height).data, lossy: true };
}
