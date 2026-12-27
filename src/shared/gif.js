/** Codificador GIF89a propio para guardar animaciones. */

/** Paleta común de 255 colores por corte de la mediana; el índice 255 queda para «transparente». */
function paletteOf(frames) {
  const count = new Map();
  for (const f of frames) for (let i = 0; i < f.length; i += 4) if (f[i + 3] > 127) { const k = (f[i] >> 3 << 10) | (f[i + 1] >> 3 << 5) | (f[i + 2] >> 3); let e = count.get(k); if (!e) count.set(k, e = [0, 0, 0, 0]); e[0]++; e[1] += f[i]; e[2] += f[i + 1]; e[3] += f[i + 2]; }
  const all = [...count.values()].map(([n, r, g, b]) => ({ n, c: [r / n, g / n, b / n] })), boxes = [all];
  const span = (l) => { let best = 0, ax = 0; for (let a = 0; a < 3; a++) { let lo = 255, hi = 0; for (const x of l) { if (x.c[a] < lo) lo = x.c[a]; if (x.c[a] > hi) hi = x.c[a]; } if (hi - lo > best) { best = hi - lo; ax = a; } } return [best, ax]; };
  while (boxes.length < 255) {
    let at = -1, top = 0, ax = 0;
    boxes.forEach((l, i) => { if (l.length < 2) return; const [s, a] = span(l), w = s * Math.sqrt(l.reduce((n, x) => n + x.n, 0)); if (w > top) { top = w; at = i; ax = a; } });
    if (at < 0) break;
    const l = boxes[at].sort((a, b) => a.c[ax] - b.c[ax]), half = l.reduce((n, x) => n + x.n, 0) / 2;
    let n = 0, cut = 0;
    while (cut < l.length - 1 && n < half) n += l[cut++].n;
    boxes.splice(at, 1, l.slice(0, Math.max(1, cut)), l.slice(Math.max(1, cut)));
  }
  return boxes.map((l) => { const n = l.reduce((a, x) => a + x.n, 0) || 1; return [0, 1, 2].map((k) => Math.round(l.reduce((a, x) => a + x.c[k] * x.n, 0) / n)); });
}

function lzw(px) {
  const out = []; let bits = 0, n = 0, size = 9, next = 258, table = new Map();
  const put = (c) => { bits |= c << n; n += size; while (n >= 8) { out.push(bits & 255); bits >>= 8; n -= 8; } };
  put(256);
  let cur = px[0];
  for (let i = 1; i < px.length; i++) {
    const k = cur * 256 + px[i], hit = table.get(k);
    if (hit !== undefined) { cur = hit; continue; }
    put(cur);
    if (next < 4096) { table.set(k, next++); if (next > 1 << size && size < 12) size++; } else { put(256); table = new Map(); next = 258; size = 9; }
    cur = px[i];
  }
  put(cur); put(257);
  if (n) out.push(bits & 255);
  return out;
}

/**
 * @param {Uint8ClampedArray[]} frames imágenes RGBA del mismo tamaño
 * @param {number} fps fotogramas por segundo
 */
export async function encodeGif(frames, width, height, fps = 20, pause) {
  const pal = paletteOf(frames), cache = new Map(), parts = [], word = (v) => [v & 255, (v >> 8) & 255], push = (a) => parts.push(Uint8Array.from(a));
  const near = (r, g, b) => { const k = (r >> 2 << 12) | (g >> 2 << 6) | (b >> 2); let i = cache.get(k); if (i === undefined) { let best = Infinity; i = 0; pal.forEach((c, j) => { const d = (c[0] - r) ** 2 * 0.3 + (c[1] - g) ** 2 * 0.59 + (c[2] - b) ** 2 * 0.11; if (d < best) { best = d; i = j; } }); cache.set(k, i); } return i; };
  push([...'GIF89a'].map((c) => c.charCodeAt(0)).concat(word(width), word(height), 0xf7, 0, 0));
  push(Array.from({ length: 256 }, (_, i) => pal[i] ?? [0, 0, 0]).flat());
  push([0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0]);
  for (const [i, f] of frames.entries()) {
    await pause?.(i);
    // El GIF cuenta en centésimas: se reparte el resto para que la duración total sea exacta
    const wait = Math.max(2, Math.round(((i + 1) * 100) / fps) - Math.round((i * 100) / fps)), px = new Uint8Array(width * height);
    for (let p = 0; p < px.length; p++) px[p] = f[p * 4 + 3] > 127 ? near(f[p * 4], f[p * 4 + 1], f[p * 4 + 2]) : 255;
    push([0x21, 0xf9, 4, 0x09, ...word(wait), 255, 0, 0x2c, 0, 0, 0, 0, ...word(width), ...word(height), 0, 8]);
    const data = lzw(px);
    for (let o = 0; o < data.length; o += 255) { const s = data.slice(o, o + 255); push([s.length, ...s]); }
    push([0]);
  }
  push([0x3b]);
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
