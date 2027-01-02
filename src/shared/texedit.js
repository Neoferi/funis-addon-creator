/** Ajustes de color, selecciones, paletas y mapas PBR sobre píxeles RGBA. Sin DOM: lo usan el taller, el editor de imágenes y Claude. */
import { parseColor, hexOf, toHsl, fromHsl, ramp, regions, usedMask, resizeImage, newImage, getPx, paintOps, addPaintOps } from './paint.js';
import { boneOf, cubesOf, faceUv, faceDims, vec, FACES } from './geo.js';

const bad = (m) => { throw new Error(m); }, clamp = (x, a = 0, b = 255) => (x < a ? a : x > b ? b : x);
const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

// ---------- Ajustes de color ----------
/** Tabla de 256 valores de una curva que pasa por los puntos [[entrada, salida], …] sin pasarse de ellos. */
export function curveTable(points) {
  const p = [...new Map((points ?? []).map(([x, y]) => [clamp(+x || 0), clamp(+y || 0)])).entries()].sort((a, b) => a[0] - b[0]), n = p.length, out = new Uint8ClampedArray(256);
  if (n < 2) { for (let i = 0; i < 256; i++) out[i] = n ? p[0][1] : i; return out; }
  // Cúbica monótona (Fritsch y Carlson, 1980)
  const d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0])), m = p.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2));
  d.forEach((k, i) => { if (!k) { m[i] = m[i + 1] = 0; return; } const a = m[i] / k, b = m[i + 1] / k, s = a * a + b * b; if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * k; m[i + 1] = t * b * k; } });
  for (let x = 0, i = 0; x < 256; x++) {
    if (x <= p[0][0]) { out[x] = p[0][1]; continue; } if (x >= p[n - 1][0]) { out[x] = p[n - 1][1]; continue; }
    while (x > p[i + 1][0]) i++;
    const w = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / w, t2 = t * t, t3 = t2 * t;
    out[x] = (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * w * m[i] + (3 * t2 - 2 * t3) * p[i + 1][1] + (t3 - t2) * w * m[i + 1];
  }
  return out;
}
/** Color de la lista que más se parece. */
export function nearest(list, r, g, b) { let best = 0, d = Infinity; for (let i = 0; i < list.length; i++) { const c = list[i], q = 2 * (c[0] - r) ** 2 + 4 * (c[1] - g) ** 2 + 3 * (c[2] - b) ** 2; if (q < d) { d = q; best = i; } } return best; }
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** ¿Cambia algo? */
export const isFlat = (o) => !o.hue && !o.saturation && !o.brightness && !o.contrast && !o.invert && !o.palette?.length && !(o.curve?.length && curveTable(o.curve).some((v, i) => v !== i));
/**
 * Devuelve los píxeles ya ajustados. La transparencia no se toca.
 * hue en grados; saturation, brightness y contrast de -100 a 100; curve [[x, y]…] en channel rgb|r|g|b; palette: colores permitidos.
 */
export function adjust({ width: w, height: h, data }, o, mask = null) {
  const out = new Uint8ClampedArray(data), hue = +o.hue || 0, sat = clamp(+o.saturation || 0, -100, 100) / 100, bri = clamp(+o.brightness || 0, -100, 100) * 2.55, con = clamp(+o.contrast || 0, -100, 100), k = con >= 0 ? 1 + (con / 100) * 3 : 1 + con / 100;
  const id = Uint8ClampedArray.from({ length: 256 }, (_, i) => i), t = o.curve?.length ? curveTable(o.curve) : id, on = (c) => (!o.channel || o.channel === 'rgb' || o.channel === c ? t : id), T = [on('r'), on('g'), on('b')], pal = o.palette?.length ? o.palette.map(parseColor) : null, seen = new Map();
  const one = (r, g, b) => {
    let c = [T[0][r], T[1][g], T[2][b]].map((v) => clamp((v - 127.5) * k + 127.5 + bri));
    if (hue || sat) { const [H, S, L] = toHsl(c); c = fromHsl([H + hue, sat > 0 ? S + (1 - S) * sat * (S > 0.01 ? 1 : 0) : S * (1 + sat), L]); }
    if (o.invert) c = [255 - c[0], 255 - c[1], 255 - c[2]];
    return c;
  };
  for (let i = 0; i < w * h; i++) {
    const j = i * 4; if ((mask && !mask[i]) || !data[j + 3]) continue;
    const key = (data[j] << 16) | (data[j + 1] << 8) | data[j + 2]; let c = seen.get(key);
    if (!c) { c = one(data[j], data[j + 1], data[j + 2]); if (seen.size < 65536) seen.set(key, c); }
    if (pal) { const e = o.dither ? (BAYER[((Math.floor(i / w) & 3) << 2) | (i % w & 3)] / 16 - 0.47) * 32 * (+o.dither || 1) : 0; c = pal[nearest(pal, c[0] + e, c[1] + e, c[2] + e)]; }
    out[j] = c[0]; out[j + 1] = c[1]; out[j + 2] = c[2];
  }
  return out;
}

// ---------- Selecciones: una lista con 1 en los píxeles elegidos ----------
export const boxMask = (w, h, [x0, y0, x1, y1]) => { const m = new Uint8Array(w * h); for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) m.fill(1, y * w + Math.max(0, x0), y * w + Math.max(Math.max(0, x0), Math.min(w, x1))); return m; };
/** Lo que queda dentro de un trazo a mano, contando los píxeles por los que pasa. points en píxeles. */
export function lassoMask(w, h, points) {
  const m = new Uint8Array(w * h), n = points.length; if (!n) return m;
  const put = (x, y) => { if (x >= 0 && y >= 0 && x < w && y < h) m[y * w + x] = 1; };
  for (let i = 0; i < n; i++) { const [ax, ay] = points[i], [bx, by] = points[(i + 1) % n], k = Math.max(1, Math.abs(bx - ax), Math.abs(by - ay)); if (n > 1 || i === 0) for (let j = 0; j <= Math.min(k, 40000); j++) put(Math.round(ax + ((bx - ax) * j) / k), Math.round(ay + ((by - ay) * j) / k)); }
  if (n > 2) for (let y = 0; y < h; y++) {
    const xs = [], Y = y + 1e-6;
    for (let i = 0; i < n; i++) { const [ax, ay] = points[i], [bx, by] = points[(i + 1) % n]; if ((ay > Y) !== (by > Y)) xs.push(ax + ((Y - ay) * (bx - ax)) / (by - ay)); }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.max(0, Math.ceil(xs[i])); x <= Math.min(w - 1, xs[i + 1]); x++) m[y * w + x] = 1;
  }
  return m;
}
/** Varita: píxeles de color parecido al de (x, y). near: solo los que se tocan. inside: zona a la que se limita. */
export function wandMask({ width: w, height: h, data: d }, x, y, tol = 0, near = true, inside = null) {
  const m = new Uint8Array(w * h); if (x < 0 || y < 0 || x >= w || y >= h) return m;
  const s = (y * w + x) * 4, a0 = d[s + 3], T = +tol || 0, same = (i) => { if (inside && !inside[i]) return false; const j = i * 4; if (!a0 || !d[j + 3]) return !a0 && !d[j + 3]; return Math.max(Math.abs(d[j] - d[s]), Math.abs(d[j + 1] - d[s + 1]), Math.abs(d[j + 2] - d[s + 2]), Math.abs(d[j + 3] - a0)) <= T; };
  if (!near) { for (let i = 0; i < m.length; i++) if (same(i)) m[i] = 1; return m; }
  const st = [y * w + x];
  while (st.length) { const i = st.pop(); if (m[i] || !same(i)) continue; m[i] = 1; const X = i % w; if (X) st.push(i - 1); if (X < w - 1) st.push(i + 1); if (i >= w) st.push(i - w); if (i + w < m.length) st.push(i + w); }
  return m;
}
/** Junta dos selecciones: new, add, sub o and. */
export function mixMask(a, b, how = 'new') { if (!a || how === 'new') return how === 'sub' ? new Uint8Array(b.length) : b.slice(); return a.map((v, i) => (how === 'add' ? v | b[i] : how === 'sub' ? (b[i] ? 0 : v) : v & b[i])); }
/** Amplía (n > 0) o reduce (n < 0) una selección en píxeles. */
export function growMask(m, w, h, n) {
  let a = m.slice(); const out = n < 0 ? 1 : 0;
  for (let k = Math.min(256, Math.abs(Math.trunc(n))); k > 0; k--) { const b = a.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (a[i] !== out) continue; const near = (x && a[i - 1] !== out) || (x < w - 1 && a[i + 1] !== out) || (y && a[i - w] !== out) || (y < h - 1 && a[i + w] !== out) || (out && (!x || !y || x === w - 1 || y === h - 1)); if (near) b[i] = out ? 0 : 1; } a = b; }
  return a;
}
export function maskBounds(m, w, h) { let a = w, b = h, c = -1, d = -1, n = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { n++; if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; } return n ? { box: [a, b, c + 1, d + 1], n } : null; }
/** Bordes de la selección como segmentos [x0, y0, x1, y1], juntando los que siguen la misma línea. */
export function maskEdges(m, w, h) {
  const out = [], at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : m[y * w + x]);
  for (let y = 0; y <= h; y++) for (let x = 0, s = -1; x <= w; x++) { const e = x < w && at(x, y) !== at(x, y - 1); if (e && s < 0) s = x; else if (!e && s >= 0) { out.push([s, y, x, y]); s = -1; } }
  for (let x = 0; x <= w; x++) for (let y = 0, s = -1; y <= h; y++) { const e = y < h && at(x, y) !== at(x - 1, y); if (e && s < 0) s = y; else if (!e && s >= 0) { out.push([x, s, x, y]); s = -1; } }
  return out;
}

// ---------- Paletas ----------
export const MAX_COLORS = 256;
/** Lee una paleta de GIMP (.gpl), JASC (.pal), una lista de códigos (.hex, .txt) o JSON con una lista de colores. */
export function readPalette(text) {
  const t = String(text ?? '').replace(/^\uFEFF/, '').trim(), lines = t.split(/\r?\n/).map((x) => x.trim()).filter(Boolean), out = [], add = (c) => { const x = hexOf(parseColor(c)); if (!out.includes(x) && out.length < MAX_COLORS) out.push(x); };
  if (/^GIMP Palette/i.test(t) || /^JASC-PAL/i.test(t)) { for (const l of lines.slice(1)) { const m = /^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\b/.exec(l); if (m) add([+m[1], +m[2], +m[3], 255]); } } else {
    let j = null; try { j = JSON.parse(t); } catch { /* no es JSON */ }
    const l = Array.isArray(j) ? j : Array.isArray(j?.colors) ? j.colors : null;
    if (l) { for (const c of l) if (/^#?[0-9a-f]{3,8}$/i.test(String(c))) add(c); } else for (const x of lines) { if (x.startsWith(';')) continue; const m = /^#?([0-9a-f]{6}|[0-9a-f]{8})$/i.exec(x); if (m) add(m[1].length === 8 && /^;paint/im.test(t) ? m[1].slice(2) + m[1].slice(0, 2) : m[1]); }
  }
  return out.length ? out : bad('Ese archivo no tiene colores que se entiendan. Valen .gpl, .pal, .hex, .txt y .json');
}
export function printPalette(list, kind = 'gpl', name = 'Paleta') {
  const l = list.map(parseColor);
  if (kind === 'hex') return l.map((c) => hexOf([...c.slice(0, 3), 255]).slice(1)).join('\n') + '\n';
  if (kind === 'pal') return ['JASC-PAL', '0100', l.length, ...l.map((c) => c.slice(0, 3).join(' '))].join('\r\n') + '\r\n';
  return `GIMP Palette\nName: ${String(name).replace(/[\r\n]/g, ' ')}\nColumns: 8\n#\n${l.map((c) => `${c.slice(0, 3).map((v) => String(v).padStart(3)).join(' ')}\t${hexOf(c)}`).join('\n')}\n`;
}
/** Colores exactos de una imagen, del más usado al menos. */
export function colorsOf(img, max = MAX_COLORS, mask = null) { const n = new Map(), d = img.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] && (!mask || mask[i / 4])) { const k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; n.set(k, (n.get(k) ?? 0) + 1); } return [...n].sort((a, b) => b[1] - a[1]).slice(0, max).map(([k]) => '#' + k.toString(16).padStart(6, '0')); }
export const SORTS = ['light', 'hue', 'saturation'];
export function sortPalette(list, by = 'light') {
  const v = (x) => { const c = parseColor(x), [h, s, l] = toHsl(c), L = lum(...c); return by === 'hue' ? [s < 0.08 ? -1 : Math.floor(h / 24), L] : by === 'saturation' ? [s, L] : [L, h]; };
  return list.map((x) => [v(x), x]).sort((a, b) => a[0][0] - b[0][0] || a[0][1] - b[0][1]).map((x) => x[1]);
}
const TURN = { ramp: [0], near: [-30, 0, 30], opposite: [0, 180], three: [0, 120, 240], four: [0, 90, 180, 270] };
export const SCHEMES = Object.keys(TURN);
/** Paleta a partir de un color: una escala de tonos por cada color que combina con él. */
export function makePalette(color, kind = 'ramp', n = 6) { const c = parseColor(color), [h, s, l] = toHsl(c), out = []; for (const d of TURN[kind] ?? bad('Combinación desconocida: ' + kind)) for (const x of ramp(fromHsl([h + d, s, l]), n)) { const k = hexOf(x); if (!out.includes(k)) out.push(k); } return out; }
/** Empareja dos paletas por claridad, aunque no tengan los mismos colores. */
export function pairPalettes(from, to) { const a = sortPalette(from), b = sortPalette(to); return a.map((c, i) => [c, b[a.length > 1 ? Math.round((i * (b.length - 1)) / (a.length - 1)) : Math.floor(b.length / 2)]]); }
/** Cambia unos colores por otros. Los tonos intermedios siguen al color de la lista que más se les parece y conservan su diferencia. */
export function swapColors(img, pairs, { exact = false, mask = null } = {}) {
  const a = pairs.map((p) => parseColor(p[0])), b = pairs.map((p) => parseColor(p[1])), out = new Uint8ClampedArray(img.data), seen = new Map(); let n = 0; if (!a.length) return { data: out, n };
  for (let i = 0; i < out.length; i += 4) {
    if (!out[i + 3] || (mask && !mask[i / 4])) continue;
    const [r, g, u] = [out[i], out[i + 1], out[i + 2]], key = (r << 16) | (g << 8) | u; let c = seen.get(key);
    if (c === undefined) { const k = nearest(a, r, g, u), d = [r - a[k][0], g - a[k][1], u - a[k][2]]; c = exact && d.some(Boolean) ? null : b[k].slice(0, 3).map((v, j) => clamp(Math.round(v + d[j]))); if (seen.size < 65536) seen.set(key, c); }
    if (c) { if (c[0] !== r || c[1] !== g || c[2] !== u) n++; out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; }
  }
  return { data: out, n };
}

// ---------- UV y dibujo ----------
const turned = (z) => { const c = z.cube.uv?.[z.face]; return !!(c && ((c.uv_rotation ?? 0) / 90) & 1); }, span = (z) => (turned(z) ? [z.h, z.w] : [z.w, z.h]), same = (a, b) => a.X === b.X && a.Y === b.Y && a.w === b.w && a.h === b.h && a.at(0, 0).join() === b.at(0, 0).join() && a.at(a.w - 1, 0).join() === b.at(b.w - 1, 0).join();
/** Al mover el UV de g0 a g1, el dibujo de las caras que cambian va con ellas. Lo que otra cara sigue usando no se borra. */
export function carry(g0, img, g1) {
  const key = (z) => z.bone.name + '|' + z.index + '|' + z.face, old = new Map(regions(g0, img).map((z) => [key(z), z])), out = { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) }, still = usedMask(g1, img.width, img.height), moved = [];
  for (const z of regions(g1, img)) { const o = old.get(key(z)); if (o && !same(o, z)) moved.push([o, z]); }
  for (const [o] of moved) { const [W, H] = span(o); for (let y = Math.max(0, o.Y); y < Math.min(img.height, o.Y + H); y++) for (let x = Math.max(0, o.X); x < Math.min(img.width, o.X + W); x++) if (!still[y * img.width + x]) out.data.fill(0, (y * img.width + x) * 4, (y * img.width + x) * 4 + 4); }
  for (const [o, z] of moved) for (let y = 0; y < z.h; y++) for (let x = 0; x < z.w; x++) { const c = getPx(img, ...o.at(Math.floor(((x + 0.5) * o.w) / z.w), Math.floor(((y + 0.5) * o.h) / z.h))), [u, v] = z.at(x, y); if (c && u >= 0 && v >= 0 && u < out.width && v < out.height) out.data.set(c, (v * out.width + u) * 4); }
  return out;
}
/** Piezas que no se mueven pero cuyo dibujo cambiaría al llevar el de las otras: { bone, index }. out es lo que devuelve carry. */
export function trampled(g0, img, out, g1) {
  const key = (z) => z.bone.name + '|' + z.index + '|' + z.face, old = new Map(regions(g0, img).map((z) => [key(z), z])), hit = new Map();
  for (const z of regions(g1, img)) {
    const o = old.get(key(z)), k = z.bone.name + '|' + z.index; if (!o || !same(o, z) || hit.has(k)) continue;
    const [W, H] = span(z);
    look: for (let y = Math.max(0, z.Y); y < Math.min(img.height, z.Y + H); y++) for (let x = Math.max(0, z.X); x < Math.min(img.width, z.X + W); x++) { const i = (y * img.width + x) * 4; if (img.data[i + 3] && (img.data[i] !== out.data[i] || img.data[i + 1] !== out.data[i + 1] || img.data[i + 2] !== out.data[i + 2] || img.data[i + 3] !== out.data[i + 3])) { hit.set(k, { bone: z.bone.name, index: z.index }); break look; } }
  }
  return [...hit.values()];
}
/** Píxeles pintados que ningún modelo usa: 1 donde sobra. */
export function unusedMask(img, geos) { const m = new Uint8Array(img.width * img.height).fill(1); for (const g of geos) usedMask(g, img.width, img.height).forEach((v, i) => { if (v) m[i] = 0; }); for (let i = 0; i < m.length; i++) if (!img.data[i * 4 + 3]) m[i] = 0; return m; }
/** Piezas cuyo sitio en la textura está sin pintar, se sale o lo comparte con otra pieza. */
export function unplaced(g, img) {
  const w = img.width, h = img.height, owner = new Int32Array(w * h), zones = regions(g, img), id = new Map(), out = new Map(); let n = 0;
  const each = (z, fn) => { const [W, H] = span(z); for (let y = z.Y; y < z.Y + H; y++) for (let x = z.X; x < z.X + W; x++) fn(x, y, x >= 0 && y >= 0 && x < w && y < h); };
  for (const z of zones) { const k = z.bone.name + '|' + z.index; if (!id.has(k)) id.set(k, ++n); const me = id.get(k); each(z, (x, y, ok) => { if (ok) { const i = y * w + x; owner[i] = owner[i] && owner[i] !== me ? -1 : me; } }); }
  for (const z of zones) { const k = z.bone.name + '|' + z.index, q = out.get(k) ?? { bone: z.bone.name, index: z.index, paint: 0, clash: 0, outside: 0 }; each(z, (x, y, ok) => { if (!ok) { q.outside++; return; } const i = y * w + x; if (img.data[i * 4 + 3]) q.paint++; if (owner[i] === -1) q.clash++; }); out.set(k, q); }
  return [...out.values()].filter((q) => q.outside || q.clash || !q.paint).map((q) => ({ bone: q.bone, index: q.index, why: q.outside ? 'outside' : q.clash ? 'shared' : 'empty' }));
}
/**
 * Busca sitio libre en la textura para unas piezas, sin tocar lo pintado. Si no cabe, la textura crece hacia abajo.
 * Devuelve las operaciones de modelo y el tamaño nuevo en unidades de UV.
 */
export function placePieces(g, items, k = 1) {
  const d = g.description, W = Math.round(+d.texture_width), H0 = Math.round(+d.texture_height), mine = new Set(items.map((s) => s.bone + '|' + s.index)), rest = { ...g, bones: g.bones.map((b) => ({ ...b, cubes: cubesOf(b).filter((_, i) => !mine.has(b.name + '|' + i)) })) }, ops = [];
  let H = H0; const max = Math.floor(4096 / k); let used = usedMask(rest, W, H);
  const grow = (n) => { const m = new Uint8Array(W * n); m.set(used); used = m; H = n; };
  const free = (x, y, a, b) => { for (let j = y; j < y + b; j++) for (let i = x; i < x + a; i++) if (used[j * W + i]) return i - x + 1; return 0; };
  const todo = items.map((s) => { const b = boneOf(g, s.bone), c = cubesOf(b)[s.index], z = vec(c.size).map((v) => Math.max(0, Math.ceil(Math.abs(v) - 1e-6))); return { ...s, c, a: Math.max(1, 2 * (z[0] + z[2])), b: Math.max(1, z[1] + z[2]) }; }).sort((p, q) => q.b - p.b || q.a - p.a);
  for (const t of todo) {
    if (t.a > W) bad(`«${t.bone}» necesita ${t.a} de ancho y la textura tiene ${W}`);
    let at = null;
    for (let y = 0; !at; y++) {
      if (y + t.b > H) { const n = Math.min(max, Math.max(H * 2, y + t.b)); if (n < y + t.b) bad('No queda sitio en la textura para esas piezas'); grow(n); }
      for (let x = 0; x + t.a <= W;) { const skip = free(x, y, t.a, t.b); if (!skip) { at = [x, y]; break; } x += skip; }
    }
    for (let j = at[1]; j < at[1] + t.b; j++) used.fill(1, j * W + at[0], j * W + at[0] + t.a);
    if (!t.c.uv || Array.isArray(t.c.uv)) ops.push({ op: 'set_uv', bone: t.bone, index: t.index, uv: at });
    else { const l = faceUv({ ...t.c, uv: at }, vec(t.c.size), false); for (const f of FACES) if (t.c.uv[f] && l[f]) { const r = l[f].r, s = faceDims(vec(t.c.size), f); ops.push({ op: 'set_uv', bone: t.bone, index: t.index, face: f, uv: [Math.min(r[0], r[2]), Math.min(r[1], r[3])], uv_size: s }); } }
  }
  if (H !== H0) ops.unshift({ op: 'texture_size', width: W, height: H });
  return { ops, width: W, height: H };
}
/** Plantilla de colores en los píxeles vacíos de unas piezas. Lo pintado no cambia. */
export function templateOn(g, img, items) {
  const t = { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data.length) }, col = { up: '#7fd1ff', down: '#3b6ea8', north: '#ff8f8f', south: '#ffd27f', east: '#8fe3a0', west: '#c9a2ff' };
  for (const s of items) for (const [f, c] of Object.entries(col)) paintOps(t, g, [{ op: 'rect', bone: s.bone, index: s.index, faces: f, color: c }, { op: 'edges', bone: s.bone, index: s.index, faces: f, strength: 0.18 }]);
  const out = { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) }; for (let i = 0; i < out.data.length; i += 4) if (!out.data[i + 3] && t.data[i + 3]) out.data.set(t.data.subarray(i, i + 4), i);
  return out;
}

// ---------- PBR ----------
/** Altura de cada píxel (0 a 255) según su claridad. */
export function heightFrom(img, { invert = false, contrast = 0 } = {}) { const n = img.width * img.height, o = new Uint8ClampedArray(n), k = 1 + (clamp(+contrast || 0, -100, 100) / 100) * (contrast > 0 ? 3 : 1); for (let i = 0; i < n; i++) { const d = img.data, v = d[i * 4 + 3] ? lum(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) : 0, q = clamp((v - 127.5) * k + 127.5); o[i] = invert ? 255 - q : q; } return o; }
/** Mapa de normales a partir de alturas. zone: número de cara de cada píxel, para que el relieve no pase de una cara a otra. down: el verde apunta hacia abajo. */
export function normalFrom(height, w, h, { strength = 1, zone = null, down = false, wrap = false } = {}) {
  const out = newImage(w, h), s = clamp(+strength || 0, 0, 10) / 128;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, at = (dx, dy) => { let X = x + dx, Y = y + dy; if (wrap) { X = (X + w) % w; Y = (Y + h) % h; } else if (X < 0 || Y < 0 || X >= w || Y >= h) return height[i]; const j = Y * w + X; return zone && zone[j] !== zone[i] ? height[i] : height[j]; };
    const gx = (at(1, -1) + 2 * at(1, 0) + at(1, 1) - at(-1, -1) - 2 * at(-1, 0) - at(-1, 1)) / 4, gy = (at(-1, 1) + 2 * at(0, 1) + at(1, 1) - at(-1, -1) - 2 * at(0, -1) - at(1, -1)) / 4;
    const nx = -gx * s, ny = (down ? -gy : gy) * s, l = Math.hypot(nx, ny, 1); out.data.set([Math.round((nx / l) * 127.5 + 127.5), Math.round((ny / l) * 127.5 + 127.5), Math.round((1 / l) * 127.5 + 127.5), 255], i * 4);
  }
  return out;
}
/** Número de cara de cada píxel de la textura. */
export function zoneMap(g, img) { const m = new Int32Array(img.width * img.height); regions(g, img).forEach((z, n) => { const [W, H] = span(z); for (let y = Math.max(0, z.Y); y < Math.min(img.height, z.Y + H); y++) for (let x = Math.max(0, z.X); x < Math.min(img.width, z.X + W); x++) m[y * img.width + x] = n + 1; }); return m; }
/** Superficies listas: [metal, brillo propio, rugosidad], de 0 a 255. */
export const SURFACES = { matte: [0, 0, 230], skin: [0, 0, 190], wood: [0, 0, 205], stone: [0, 0, 220], plastic: [0, 0, 110], wet: [0, 0, 45], iron: [255, 0, 95], gold: [255, 0, 60], mirror: [255, 0, 10], glow: [0, 255, 200] };
/** Pinta metal, brillo y rugosidad en un mapa MER, solo donde diga mask. Un valor sin definir se deja como está. */
export function setMer(mer, [m, e, r], mask = null) { const out = { width: mer.width, height: mer.height, data: new Uint8ClampedArray(mer.data) }; for (let i = 0; i < mer.width * mer.height; i++) if (!mask || mask[i]) { [m, e, r].forEach((v, k) => { if (v !== undefined && v !== null) out.data[i * 4 + k] = v; }); out.data[i * 4 + 3] = 255; } return out; }
/** Archivo texture_set. Las normales y las alturas no pueden ir juntas. */
export function textureSet({ color, mer, normal, heightmap }) { if (normal && heightmap) bad('Usa normales o alturas, no las dos a la vez'); return { format_version: '1.16.100', 'minecraft:texture_set': { color, ...(mer && { metalness_emissive_roughness: mer }), ...(normal && { normal }), ...(heightmap && { heightmap }) } }; }

// ---------- Operaciones de edit_texture ----------
/** Píxeles a los que se limita una operación: los huesos o caras que diga, o un rectángulo. Sin nada, toda la imagen. */
function where(cx, o) {
  const { width: w, height: h } = cx.img; let m = null;
  if (['bone', 'bones', 'index', 'cubes', 'faces'].some((k) => o[k] !== undefined)) { m = new Uint8Array(w * h); for (const z of cx.zones(o)) for (let y = 0; y < z.h; y++) for (let x = 0; x < z.w; x++) { const [u, v] = z.at(x, y); if (u >= 0 && v >= 0 && u < w && v < h) m[v * w + u] = 1; } }
  if (o.w !== undefined || o.h !== undefined) { const x = +o.x || 0, y = +o.y || 0, b = boxMask(w, h, [x, y, x + (+o.w || w), y + (+o.h || h)]); m = m ? mixMask(m, b, 'and') : b; }
  return m;
}
addPaintOps({
  adjust(cx, o) { if (isFlat(o)) bad('Di qué ajustar: hue, saturation, brightness, contrast, curve, invert o palette'); cx.img.data.set(adjust(cx.img, o, where(cx, o))); },
  recolor(cx, o) { const from = o.from ?? colorsOf(cx.img, 16), to = o.to; if (!Array.isArray(o.pairs) && (!Array.isArray(to) || !to.length)) bad('Falta «to»: la lista de colores nuevos'); const pairs = Array.isArray(o.pairs) ? o.pairs :  from.length === to.length && o.sort === false ? from.map((c, i) => [c, to[Math.min(i, to.length - 1)]]) : pairPalettes(from, to); cx.img.data.set(swapColors(cx.img, pairs, { exact: !!o.exact, mask: where(cx, o) }).data); },
  /** Cambia el tamaño de la imagen. anchor: en crop, desde dónde se recorta; en canvas, dónde queda lo que había. */
  resize(cx, o) {
    const m = cx.img, w = o.width ?? m.width, h = o.height ?? m.height, [ax, ay] = o.anchor ?? [0, 0];
    if (![w, h].every((v) => Number.isInteger(v) && v >= 1 && v <= 4096)) bad('«width» y «height» van de 1 a 4096 píxeles');
    if (!['scale', 'canvas', 'crop'].includes(o.mode)) bad('Falta «mode»: scale (estira el dibujo), canvas (amplía el lienzo sin estirar) o crop (recorta)');
    if (![ax, ay].every((v) => Number.isInteger(v) && v >= 0)) bad('«anchor» es [x, y] en píxeles, desde 0');
    if (o.mode === 'crop' && (ax + w > m.width || ay + h > m.height)) bad(`no se puede recortar a ${w} × ${h}${ax || ay ? ` desde [${ax}, ${ay}]` : ''}: la imagen mide ${m.width} × ${m.height}`);
    if (o.mode === 'canvas' && (ax + m.width > w || ay + m.height > h)) bad(`en un lienzo de ${w} × ${h} no cabe la imagen de ${m.width} × ${m.height}: usa crop o scale`);
    const out = o.mode === 'scale' ? resizeImage(m, w, h) : newImage(w, h);
    if (o.mode !== 'scale') for (let y = 0; y < (o.mode === 'crop' ? h : m.height); y++) { const [sx, sy, dx, dy, n] = o.mode === 'crop' ? [ax, ay + y, 0, y, w] : [0, y, ax, ay + y, m.width]; out.data.set(m.data.subarray((sy * m.width + sx) * 4, (sy * m.width + sx + n) * 4), (dy * w + dx) * 4); }
    Object.assign(m, out);
  },
  clean(cx) { if (!cx.g) bad('«clean» necesita un modelo'); const m = unusedMask(cx.img, [cx.g]); for (let i = 0; i < m.length; i++) if (m[i]) cx.img.data.fill(0, i * 4, i * 4 + 4); },
});
export { hexOf, parseColor };
