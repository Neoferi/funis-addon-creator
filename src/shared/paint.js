/** Motor de texturas: pinta sobre las caras de un modelo, con materiales, sombreado y dibujo píxel a píxel. */
import { FACES, boneOf, cubesOf, faceUv, vec, toWorld, center, cubeCorners } from './geo.js';

const bad = (m) => { throw new Error(m); };
const clamp = (x, a = 0, b = 255) => (x < a ? a : x > b ? b : x);
export function parseColor(c) {
  if (Array.isArray(c)) return [0, 1, 2, 3].map((i) => clamp(Math.round(+(c[i] ?? 255)) || 0));
  const m = /^#?([0-9a-f]{3,8})$/i.exec(String(c ?? '').trim())?.[1];
  if (!m || m.length === 5 || m.length === 7) bad(`Color no válido: ${c}. Usa #RRGGBB o #RRGGBBAA`);
  const s = m.length < 6 ? [...m].map((x) => x + x).join('') : m;
  return [0, 2, 4, 6].map((i) => (i < s.length ? parseInt(s.slice(i, i + 2), 16) : 255));
}
export const hexOf = (c) => '#' + c.slice(0, 3).map((x) => clamp(Math.round(x)).toString(16).padStart(2, '0')).join('') + (c[3] < 255 ? clamp(Math.round(c[3])).toString(16).padStart(2, '0') : '');
export function toHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m, l = (M + m) / 2;
  const h = !d ? 0 : M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
}
export function fromHsl([h, s, l], a = 255) {
  h = ((h % 360) + 360) % 360; s = clamp(s, 0, 1); l = clamp(l, 0, 1);
  const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return [f(0), f(8), f(4), a];
}
/** Escala de tonos: las sombras tiran a frío y las luces a cálido, como en el pixel art de Minecraft. */
export function ramp(color, n = 5, spread = 0.3) {
  const c = parseColor(color), [h, s, l] = toHsl(c);
  const toward = (to, k) => { const d = ((to - h + 540) % 360) - 180; return h + Math.max(-1, Math.min(1, d / 60)) * k; };
  return Array.from({ length: n }, (_, i) => { const t = n > 1 ? (i / (n - 1)) * 2 - 1 : 0; return fromHsl([s < 0.05 ? h : t < 0 ? toward(250, -t * 18) : toward(55, t * 14), s * (1 - 0.12 * Math.abs(t)), l + t * spread * (t < 0 ? Math.min(1, l * 1.7) : Math.min(1, (1 - l) * 1.7))], c[3]); });
}

export const newImage = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
export function getPx(img, x, y) { if (x < 0 || y < 0 || x >= img.width || y >= img.height) return null; const i = (y * img.width + x) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]]; }
/** Mezcla un color encima; con alfa 0 borra. */
export function blendPx(img, x, y, c, k = 1) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const i = (y * img.width + x) * 4, d = img.data, a = (c[3] / 255) * k;
  if (c[3] === 0) { d[i + 3] = d[i + 3] * (1 - k); return; }
  const b = d[i + 3] / 255, o = a + b * (1 - a);
  for (let j = 0; j < 3; j++) d[i + j] = o ? (c[j] * a + d[i + j] * b * (1 - a)) / o : 0;
  d[i + 3] = o * 255;
}
const shadePx = (img, x, y, k) => { const p = getPx(img, x, y); if (!p || !p[3]) return; const i = (y * img.width + x) * 4; for (let j = 0; j < 3; j++) img.data[i + j] = k < 0 ? p[j] * (1 + k) : p[j] + (255 - p[j]) * k; };
/** Cambia el tamaño con vecino más próximo. */
export function resizeImage(img, w, h) {
  const out = newImage(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = (Math.floor(((y + 0.5) * img.height) / h) * img.width + Math.floor(((x + 0.5) * img.width) / w)) * 4; for (let j = 0; j < 4; j++) out.data[(y * w + x) * 4 + j] = img.data[s + j]; }
  return out;
}

const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const smoothN = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, k = (t) => t * t * (3 - 2 * t), a = k(u), b = k(v); return (hash(i, j, s) * (1 - a) + hash(i + 1, j, s) * a) * (1 - b) + (hash(i, j + 1, s) * (1 - a) + hash(i + 1, j + 1, s) * a) * b; };

/**
 * Materiales. Cada uno devuelve un tono de 0 (oscuro) a 1 (claro) para un píxel de la cara,
 * o null para dejarlo transparente. w y h son el tamaño de la cara.
 */
export const MATERIALS = {
  flat: () => 0.5,
  noise: (x, y, w, h, s) => 0.3 + hash(x, y, s) * 0.4,
  soft: (x, y, w, h, s) => 0.25 + smoothN(x / 3, y / 3, s) * 0.5,
  skin: (x, y, w, h, s) => 0.62 - (y / Math.max(1, h)) * 0.25 + (hash(x, y, s) > 0.86 ? -0.14 : 0),
  fur: (x, y, w, h, s) => { const k = hash(x, Math.floor((y + hash(x, 0, s) * 4) / 3), s); return 0.25 + k * 0.5 - (((y + Math.floor(hash(x, 1, s) * 4)) % 4) === 3 ? 0.16 : 0); },
  feathers: (x, y, w, h, s) => { const r = Math.floor(y / 3), q = (x + (r % 2) * 2) % 4; return y % 3 === 2 ? (q === 1 || q === 2 ? 0.2 : 0.45) : 0.55 + (q === 1 ? 0.2 : 0) + hash(x, y, s) * 0.08; },
  scales: (x, y, w, h, s) => { const r = Math.floor(y / 3), q = (x + (r % 2) * 2) % 4, e = y % 3; return e === 2 && q !== 0 ? 0.18 : q === 0 ? 0.28 : e === 0 ? 0.78 : 0.55 + hash(x, r, s) * 0.1; },
  wood: (x, y, w, h, s) => { const c = Math.floor(x / 4), v = smoothN(x * 1.3, y / 7, s + c); return x % 4 === 3 && w > 4 ? 0.12 : 0.32 + v * 0.42 + (hash(x, Math.floor(y / 5), s) > 0.9 ? -0.16 : 0); },
  planks: (x, y, w, h, s) => { const r = Math.floor(y / 4), off = (r * 7) % 16; return y % 4 === 3 ? 0.1 : (x + off) % 16 === 0 ? 0.16 : 0.36 + smoothN(x / 6, y * 1.4, s + r) * 0.38; },
  bark: (x, y, w, h, s) => { const v = smoothN(x * 1.1, y / 4, s); return v < 0.32 ? 0.08 : 0.25 + v * 0.45; },
  stone: (x, y, w, h, s) => { const v = smoothN(x / 2.6, y / 2.2, s); return v < 0.26 ? 0.14 : 0.34 + v * 0.38 + hash(x, y, s) * 0.08; },
  cobble: (x, y, w, h, s) => { let a = 9, b = 9; const cx = Math.floor(x / 4), cy = Math.floor(y / 4); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const d = Math.hypot(x - (cx + i + hash(cx + i, cy + j, s)) * 4, y - (cy + j + hash(cy + j, cx + i, s + 1)) * 4); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return b - a < 0.9 ? 0.08 : 0.72 - a * 0.12; },
  bricks: (x, y, w, h, s) => { const r = Math.floor(y / 4); return y % 4 === 3 || (x + (r % 2) * 4) % 8 === 7 ? 0.92 : 0.32 + hash(Math.floor((x + (r % 2) * 4) / 8), r, s) * 0.24 + hash(x, y, s) * 0.08; },
  metal: (x, y, w, h, s) => { const t = (x / Math.max(1, w) + y / Math.max(1, h)) / 2; return 0.42 + Math.max(0, 0.42 - Math.abs(t - 0.32) * 2.2) + hash(x, Math.floor(y / 2), s) * 0.07; },
  plate: (x, y, w, h, s) => { const e = x === 0 || y === 0 ? 0.82 : x === w - 1 || y === h - 1 ? 0.14 : 0.48 + hash(x, y, s) * 0.07; const rivet = w > 5 && h > 5 && (x === 1 || x === w - 2) && (y === 1 || y === h - 2); return rivet ? 0.95 : e; },
  rust: (x, y, w, h, s) => { const v = smoothN(x / 2.4, y / 2.4, s); return 0.2 + v * 0.55 + (hash(x, y, s) > 0.85 ? 0.12 : 0); },
  leather: (x, y, w, h, s) => { const st = (x === 1 || x === w - 2 || y === 1 || y === h - 2) && (x + y) % 2 === 0 && w > 5 && h > 5; return st ? 0.92 : 0.38 + smoothN(x / 2, y / 2, s) * 0.2 + hash(x, y, s) * 0.06; },
  cloth: (x, y, w, h, s) => ((x + y) % 2 ? 0.46 : 0.56) - Math.max(0, smoothN(x / 2, y / 9, s) - 0.55) * 0.7,
  knit: (x, y) => ((y + (x % 2)) % 3 === 0 ? 0.24 : x % 2 ? 0.66 : 0.52),
  crystal: (x, y, w, h, s) => { const d = Math.floor((x + y * 0.6 + hash(0, Math.floor(y / 5), s) * 3) / 3), f = Math.floor((x - y * 0.8 + 40) / 4); return 0.22 + hash(d, f, s) * 0.68; },
  bone: (x, y, w, h, s) => 0.72 - Math.abs(x / Math.max(1, w - 1) - 0.4) * 0.3 - (hash(x, Math.floor(y / 2), s) > 0.88 ? 0.24 : 0),
  slime: (x, y, w, h, s) => 0.44 + smoothN(x / 4, y / 4, s) * 0.2 + (x > 0 && y > 0 && x < 3 && y < 2 && w > 5 ? 0.4 : 0),
  leaves: (x, y, w, h, s) => { const v = hash(x, y, s); return v < 0.16 ? null : 0.2 + smoothN(x / 1.6, y / 1.6, s) * 0.62; },
  grass: (x, y, w, h, s) => 0.28 + hash(x, y, s) * 0.44,
  sand: (x, y, w, h, s) => 0.48 + (hash(x, y, s) - 0.5) * 0.24,
  lava: (x, y, w, h, s) => { const v = Math.abs(smoothN(x / 3, y / 3, s) - 0.5) * 2; return 1 - v * 1.05; },
  circuit: (x, y, w, h, s) => { const a = x % 5 === 2 && hash(Math.floor(x / 5), Math.floor(y / 6), s) > 0.35, b = y % 6 === 3 && hash(Math.floor(y / 6), Math.floor(x / 7), s) > 0.35; return a && b ? 1 : a || b ? 0.78 : 0.24 + hash(x, y, s) * 0.06; },
  glow: (x, y, w, h) => { const d = Math.max(Math.abs((x + 0.5) / w - 0.5), Math.abs((y + 0.5) / h - 0.5)) * 2; return 1 - d * 0.6; },
  checker: (x, y) => ((x >> 1) + (y >> 1) & 1 ? 0.3 : 0.7),
};

/** Caras de un modelo como zonas de la textura. Cada zona traduce (x, y) de la cara a la imagen. */
export function regions(g, img, { bone, bones, index, cubes, faces } = {}) {
  const want = bones ?? (bone !== undefined ? [bone] : null), list = want ? want.map((n) => boneOf(g, n) ?? bad(`No existe el hueso «${n}»`)) : g.bones;
  const only = cubes ?? (index !== undefined ? [index] : null), kx = img.width / g.description.texture_width, ky = img.height / g.description.texture_height, out = [];
  const set = faces === undefined || faces === 'all' ? FACES : (Array.isArray(faces) ? faces : [faces]).flatMap((f) => (f === 'sides' ? ['north', 'south', 'east', 'west'] : FACES.includes(f) ? [f] : bad('Cara desconocida: ' + f)));
  for (const b of list) cubesOf(b).forEach((c, i) => {
    if (only && !only.includes(i)) return;
    for (const [face, { r, rot }] of Object.entries(faceUv(c, vec(c.size), c.mirror ?? b.mirror ?? false))) {
      if (!set.includes(face)) continue;
      const x0 = Math.min(r[0], r[2]) * kx, x1 = Math.max(r[0], r[2]) * kx, y0 = Math.min(r[1], r[3]) * ky, y1 = Math.max(r[1], r[3]) * ky;
      const X = Math.floor(x0 + 1e-4), Y = Math.floor(y0 + 1e-4), w = Math.ceil(x1 - 1e-4) - X, h = Math.ceil(y1 - 1e-4) - Y;
      if (w < 1 || h < 1) continue;
      const fx = r[2] < r[0], fy = r[3] < r[1], turn = ((rot ?? 0) / 90) & 3, side = turn & 1;
      out.push({ bone: b, cube: c, index: i, face, X, Y, w: side ? h : w, h: side ? w : h, at(x, y) { let u = x, v = y; if (turn === 1) { u = w - 1 - y; v = x; } else if (turn === 2) { u = w - 1 - x; v = h - 1 - y; } else if (turn === 3) { u = y; v = h - 1 - x; } return [X + (fx ? w - 1 - u : u), Y + (fy ? h - 1 - v : v)]; } });
    }
  });
  return out;
}
/** Píxeles de la textura que alguna pieza usa: 1 usado, 2 compartido por varias caras, 0 libre. */
export function usedMask(g, w, h) {
  const m = new Uint8Array(w * h);
  for (const r of regions(g, { width: w, height: h })) {
    const side = (((r.cube.uv?.[r.face]?.uv_rotation ?? 0) / 90) & 1) === 1, W = side ? r.h : r.w, H = side ? r.w : r.h;
    for (let y = Math.max(0, r.Y); y < Math.min(h, r.Y + H); y++) for (let x = Math.max(0, r.X); x < Math.min(w, r.X + W); x++) if (m[y * w + x] < 2) m[y * w + x]++;
  }
  return m;
}
/** Píxeles de un rectángulo o una elipse entre dos esquinas, rellenos o solo el borde. */
export function shapePixels(kind, x0, y0, x1, y1, hollow = false) {
  const rx = (x1 - x0 + 1) / 2, ry = (y1 - y0 + 1) / 2, out = [];
  const inside = (x, y) => x >= x0 && y >= y0 && x <= x1 && y <= y1 && (kind !== 'ellipse' || ((x + 0.5 - x0 - rx) / rx) ** 2 + ((y + 0.5 - y0 - ry) / ry) ** 2 <= 1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inside(x, y) && !(hollow && inside(x - 1, y) && inside(x + 1, y) && inside(x, y - 1) && inside(x, y + 1))) out.push([x, y]);
  return out;
}
const LIGHT = { up: 0.14, down: -0.26, north: 0.02, south: -0.02, east: -0.07, west: -0.07 };
const tone = (rp, t) => rp[clamp(Math.floor(t * rp.length), 0, rp.length - 1)];

/** Dibujo con letras: cada fila es un texto y cada letra un color de la paleta; «.» y espacio no pintan. */
function drawRows(rows, palette, put) {
  const pal = Object.fromEntries(Object.entries(palette ?? {}).map(([k, v]) => [k, parseColor(v)]));
  rows.forEach((row, y) => [...String(row)].forEach((ch, x) => { if (ch === '.' || ch === ' ') return; put(x, y, pal[ch] ?? bad(`La letra «${ch}» no está en la paleta`)); }));
}
const POPS = {
  /** Rellena caras con un material y sombreado. */
  fill(cx, o) {
    const f = MATERIALS[o.material ?? 'flat'] ?? bad(`Material desconocido: ${o.material}. Disponibles: ${Object.keys(MATERIALS).join(', ')}`);
    const rp = o.colors?.length > 1 ? o.colors.map(parseColor) : ramp(o.colors?.[0] ?? o.color ?? '#8a8a8a', o.tones ?? 7, o.contrast ?? 0.26);
    const seed = (+o.seed || 1) | 0, sh = o.shading ?? 1, edge = o.edges ?? 0, l = cx.zones(o);
    const ys = l.map((z) => z.face !== 'up' && z.face !== 'down').some(Boolean) && o.gradient ? cx.heights(l) : null;
    for (const z of l) for (let y = 0; y < z.h; y++) for (let x = 0; x < z.w; x++) {
      let t = f(x, y, z.w, z.h, seed + z.index * 7 + FACES.indexOf(z.face) * 13);
      const [px, py] = z.at(x, y);
      if (t === null) { if (o.cutout !== false) blendPx(cx.img, px, py, [0, 0, 0, 0]); continue; }
      t += LIGHT[z.face] * sh;
      if (edge) { if (y === 0 || x === 0) t += 0.16 * edge; if (y === z.h - 1 || x === z.w - 1) t -= 0.16 * edge; }
      if (ys) t += (cx.level(z, y, ys) - 0.5) * o.gradient;
      const c = tone(rp, t), i = (py * cx.img.width + px) * 4;
      if (px < 0 || py < 0 || px >= cx.img.width || py >= cx.img.height) continue;
      if (o.opacity !== undefined && o.opacity < 1) blendPx(cx.img, px, py, c, +o.opacity); else cx.img.data.set(c, i);
    }
  },
  /** Dibuja en una cara con filas de letras, desde (x, y). */
  pixels(cx, o) { if (!Array.isArray(o.rows)) bad('Falta «rows»'); for (const z of cx.zones(o)) drawRows(o.rows, o.palette, (x, y, c) => { x += +o.x || 0; y += +o.y || 0; if (x >= 0 && y >= 0 && x < z.w && y < z.h) { const [u, v] = z.at(o.mirror ? z.w - 1 - x : x, y); cx.set(u, v, c); } }); },
  rect(cx, o) { const c = parseColor(o.color); for (const z of cx.zones(o)) { const x0 = +o.x || 0, y0 = +o.y || 0, x1 = x0 + (o.w ?? z.w), y1 = y0 + (o.h ?? z.h); for (let y = Math.max(0, y0); y < Math.min(z.h, y1); y++) for (let x = Math.max(0, x0); x < Math.min(z.w, x1); x++) if (!o.outline || x === x0 || y === y0 || x === x1 - 1 || y === y1 - 1) cx.set(...z.at(x, y), c, o.opacity ?? 1); } },
  line(cx, o) { const c = parseColor(o.color), [a, b] = [o.from, o.to].map((p) => (Array.isArray(p) ? p.map(Number) : bad('Faltan «from» y «to»'))); for (const z of cx.zones(o)) { const n = Math.min(4096, Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), 1)); for (let i = 0; i <= n; i++) { const x = Math.round(a[0] + ((b[0] - a[0]) * i) / n), y = Math.round(a[1] + ((b[1] - a[1]) * i) / n); if (x >= 0 && y >= 0 && x < z.w && y < z.h) cx.set(...z.at(x, y), c); } } },
  /** Degradado vertical u horizontal en cada cara. */
  gradient(cx, o) { const a = parseColor(o.from), b = parseColor(o.to), H = o.axis === 'x'; for (const z of cx.zones(o)) for (let y = 0; y < z.h; y++) for (let x = 0; x < z.w; x++) { const n = (H ? z.w : z.h) - 1, t = n ? (H ? x : y) / n : 0; const q = o.dither ? clamp(t + ((x + y) % 2 ? 0.08 : -0.08), 0, 1) : t; cx.set(...z.at(x, y), a.map((v, i) => Math.round(v + (b[i] - v) * q)), o.opacity ?? 1); } },
  /** Oscurece los bordes de cada cara y aclara los de arriba. */
  edges(cx, o) { const k = +(o.strength ?? 0.2); for (const z of cx.zones(o)) for (let y = 0; y < z.h; y++) for (let x = 0; x < z.w; x++) { const top = y === 0, low = y === z.h - 1, s = x === 0 || x === z.w - 1; if (top || low || s) shadePx(cx.img, ...z.at(x, y), top ? k * 0.8 : low ? -k : -k * 0.5); } },
  /** Sombra de contacto: oscurece lo que queda bajo o contra otras piezas. */
  shade(cx, o) { const k = +(o.strength ?? 0.35), l = cx.zones(o), ys = cx.heights(l); for (const z of l) for (let y = 0; y < z.h; y++) for (let x = 0; x < z.w; x++) { const t = cx.level(z, y, ys); shadePx(cx.img, ...z.at(x, y), (t - 0.62) * k); } },
  noise(cx, o) { const k = +(o.strength ?? 0.08), s = (+o.seed || 1) | 0; for (const z of cx.zones(o)) for (let y = 0; y < z.h; y++) for (let x = 0; x < z.w; x++) { const [u, v] = z.at(x, y); shadePx(cx.img, u, v, (hash(u, v, s) - 0.5) * 2 * k); } },
  /** Motas, manchas o grietas de otro color. */
  spots(cx, o) { const c = parseColor(o.color), d = +(o.density ?? 0.1), q = Math.max(1, +o.size || 1), s = (+o.seed || 1) | 0; for (const z of cx.zones(o)) for (let y = 0; y < z.h; y++) for (let x = 0; x < z.w; x++) { const n = q > 1 ? smoothN(x / q, y / q, s + z.index * 3 + FACES.indexOf(z.face)) : hash(x, y, s + z.index * 3 + FACES.indexOf(z.face)); if (n < (q > 1 ? d * 1.6 : d)) cx.set(...z.at(x, y), c, o.opacity ?? 1); } },
  clear(cx, o) { if (!cx.g) { const { width: W, height: H } = cx.img, x0 = Math.max(0, +o.x || 0), y0 = Math.max(0, +o.y || 0), x1 = Math.min(W, x0 + (+o.w || W)), y1 = Math.min(H, y0 + (+o.h || H)); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) cx.set(x, y, [0, 0, 0, 0]); return; } for (const z of cx.zones(o)) for (let y = 0; y < z.h; y++) for (let x = 0; x < z.w; x++) cx.set(...z.at(x, y), [0, 0, 0, 0]); },
  /** Dibujo directo en la imagen, sin modelo: iconos y texturas de bloque. */
  image(cx, o) { if (o.rows) { const k = Math.max(1, Math.round(+o.scale || 1)); drawRows(o.rows, o.palette, (x, y, c) => { for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) cx.set((+o.x || 0) + x * k + a, (+o.y || 0) + y * k + b, c); }); return; } if (o.material) { const f = MATERIALS[o.material] ?? bad('Material desconocido: ' + o.material), rp = o.colors?.length > 1 ? o.colors.map(parseColor) : ramp(o.colors?.[0] ?? o.color ?? '#888888', 7, o.contrast ?? 0.26), W = o.w ?? cx.img.width, H = o.h ?? cx.img.height; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const t = f(x, y, W, H, (+o.seed || 1) | 0); cx.set((+o.x || 0) + x, (+o.y || 0) + y, t === null ? [0, 0, 0, 0] : tone(rp, t)); } return; } const c = parseColor(o.color); for (let y = +o.y || 0; y < (+o.y || 0) + (o.h ?? cx.img.height); y++) for (let x = +o.x || 0; x < (+o.x || 0) + (o.w ?? cx.img.width); x++) cx.set(x, y, c); },
  replace(cx, o) { const a = parseColor(o.from), b = parseColor(o.to), k = +(o.tolerance ?? 0), d = cx.img.data; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - a[0]) + Math.abs(d[i + 1] - a[1]) + Math.abs(d[i + 2] - a[2]) <= k && d[i + 3]) d.set(b, i); },
};
/** Operaciones que aporta otro módulo. */
export const addPaintOps = (o) => { Object.assign(POPS, o); PAINT_OPS.splice(0, PAINT_OPS.length, ...Object.keys(POPS)); };
export const PAINT_OPS = Object.keys(POPS);
/** Aplica operaciones de pintura sobre la imagen (la modifica). */
export function paintOps(img, g, ops) {
  if (!Array.isArray(ops) || !ops.length) bad('Falta la lista de operaciones');
  if (ops.length > 1000) bad('Demasiadas operaciones de una vez (máximo 1000)');
  const world = new Map();
  const mid = (z) => { if (!world.has(z.cube)) { const l = cubeCorners(z.cube).map((p) => toWorld(g, z.bone, p)[1]); world.set(z.cube, [Math.min(...l), Math.max(...l)]); } return world.get(z.cube); };
  const cx = {
    img, g,
    zones(o) { if (!g) bad('Esta operación necesita un modelo'); return regions(g, img, o); },
    set(x, y, c, k = 1) { if (x < 0 || y < 0 || x >= img.width || y >= img.height) return; if (c[3] === 255 && k >= 1) img.data.set(c, (y * img.width + x) * 4); else blendPx(img, x, y, c, k); },
    heights(l) { let a = Infinity, b = -Infinity; for (const z of l) { const [p, q] = mid(z); a = Math.min(a, p); b = Math.max(b, q); } return [a, b]; },
    level(z, y, [a, b]) { const [p, q] = mid(z), h = z.face === 'up' ? q : z.face === 'down' ? p : q - ((y + 0.5) / z.h) * (q - p); return b > a ? (h - a) / (b - a) : 0.5; },
  };
  ops.forEach((o, i) => { try { (Object.hasOwn(POPS, o?.op) ? POPS[o.op] : bad(`operación desconocida «${o?.op}». Disponibles: ${PAINT_OPS.join(', ')}`))(cx, o); } catch (e) { throw new Error(`Operación ${i + 1} (${o?.op}): ${e.message}`); } });
  return img;
}
/** Lleva la pintura de un reparto UV a otro: cada cara conserva su dibujo. */
export function remap(g0, img0, g1, density = img0.width / g0.description.texture_width) {
  const d = g1.description, out = newImage(Math.round(d.texture_width * density), Math.round(d.texture_height * density)), old = new Map(regions(g0, img0).map((z) => [z.bone.name + '|' + z.index + '|' + z.face, z]));
  for (const z of regions(g1, out)) {
    const o = old.get(z.bone.name + '|' + z.index + '|' + z.face);
    if (!o) continue;
    for (let y = 0; y < z.h; y++) for (let x = 0; x < z.w; x++) { const c = getPx(img0, ...o.at(Math.floor(((x + 0.5) * o.w) / z.w), Math.floor(((y + 0.5) * o.h) / z.h))); if (c) { const [u, v] = z.at(x, y); if (u >= 0 && v >= 0 && u < out.width && v < out.height) out.data.set(c, (v * out.width + u) * 4); } }
  }
  return out;
}
/** Plantilla: cada cara de un color para distinguirlas al pintar. */
export function template(g, density = 1) {
  const d = g.description, img = newImage(d.texture_width * density, d.texture_height * density), col = { up: '#7fd1ff', down: '#3b6ea8', north: '#ff8f8f', south: '#ffd27f', east: '#8fe3a0', west: '#c9a2ff' };
  for (const [f, c] of Object.entries(col)) paintOps(img, g, [{ op: 'rect', faces: f, color: c }, { op: 'edges', faces: f, strength: 0.18 }]);
  return img;
}

// ---------- Imágenes de referencia ----------
/** Colores principales de una imagen o de una zona de ella (en fracciones 0-1), con cuánto ocupan. */
export function palette(img, n = 10, area = [0, 0, 1, 1]) {
  const [x0, y0, x1, y1] = [area[0] * img.width, area[1] * img.height, area[2] * img.width, area[3] * img.height].map((v) => Math.floor(clamp(+v || 0, 0, 1e5))), step = Math.max(1, Math.floor(Math.sqrt(((x1 - x0) * (y1 - y0)) / 40000)));
  const bins = new Map();
  let total = 0;
  for (let y = y0; y < Math.min(img.height, y1); y += step) for (let x = x0; x < Math.min(img.width, x1); x += step) {
    const p = getPx(img, x, y);
    if (p[3] < 128) continue;
    total++;
    const k = (p[0] >> 4 << 8) | (p[1] >> 4 << 4) | (p[2] >> 4), b = bins.get(k) ?? [0, 0, 0, 0];
    b[0] += p[0]; b[1] += p[1]; b[2] += p[2]; b[3]++; bins.set(k, b);
  }
  const out = [];
  for (const b of [...bins.values()].sort((a, c) => c[3] - a[3])) {
    const c = [b[0] / b[3], b[1] / b[3], b[2] / b[3]], near = out.find((q) => Math.hypot(q.c[0] - c[0], q.c[1] - c[1], q.c[2] - c[2]) < 30);
    if (near) near.n += b[3]; else if (out.length < n) out.push({ c, n: b[3] });
  }
  return out.sort((a, b) => b.n - a.n).map((q) => ({ color: hexOf([...q.c, 255]), percent: Math.round((q.n / Math.max(1, total)) * 1000) / 10 }));
}
/** Separa la figura del fondo: lo transparente o parecido al color del borde queda fuera. */
export function mask(img, tol = 42) {
  const { width: w, height: h, data: d } = img, out = new Uint8Array(w * h).fill(1), st = [];
  let clear = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 128) clear++;
  if (clear > w * h * 0.02) { for (let i = 0; i < w * h; i++) out[i] = d[i * 4 + 3] >= 128 ? 1 : 0; return out; }
  const seen = new Uint8Array(w * h), push = (x, y) => { const i = y * w + x; if (!seen[i] && far(i) < 130) { seen[i] = 1; st.push(i); } };
  // El fondo es el color que más se repite en el borde: así una figura que toca los lados no se confunde con él
  const edge = [], bins = new Map();
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) edge.push(y * w, y * w + w - 1);
  for (const i of edge) { const k = (d[i * 4] >> 5 << 6) | (d[i * 4 + 1] >> 5 << 3) | (d[i * 4 + 2] >> 5), b = bins.get(k) ?? [0, 0, 0, 0]; b[0] += d[i * 4]; b[1] += d[i * 4 + 1]; b[2] += d[i * 4 + 2]; b[3]++; bins.set(k, b); }
  const top = [...bins.values()].sort((a, b) => b[3] - a[3])[0], far = (i) => Math.abs(d[i * 4] - top[0] / top[3]) + Math.abs(d[i * 4 + 1] - top[1] / top[3]) + Math.abs(d[i * 4 + 2] - top[2] / top[3]);
  // Se recorre desde los bordes, comparando con el vecino para admitir degradados
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (st.length) {
    const i = st.pop(), x = i % w, y = (i - x) / w;
    out[i] = 0;
    for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (a >= 0 && b >= 0 && a < w && b < h) { const j = b * w + a; if (!seen[j] && Math.abs(d[i * 4] - d[j * 4]) + Math.abs(d[i * 4 + 1] - d[j * 4 + 1]) + Math.abs(d[i * 4 + 2] - d[j * 4 + 2]) < tol / 2) { seen[j] = 1; st.push(j); } }
  }
  return out;
}
export function maskBox(m, w, h) {
  let a = w, b = h, c = -1, d = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; }
  return c < 0 ? null : [a, b, c + 1, d + 1];
}
/** Medidas de la silueta: proporción y ancho por alturas, para repartir el modelo en piezas. */
export function silhouette(img, rows = 16) {
  const { width: w, height: h } = img, m = mask(img), q = maskBox(m, w, h);
  if (!q) return null;
  const [x0, y0, x1, y1] = q, W = x1 - x0, H = y1 - y0, spans = [];
  for (let r = 0; r < rows; r++) {
    const y = Math.floor(y0 + ((r + 0.5) * H) / rows), runs = [];
    for (let x = x0, s = -1; x <= x1; x++) { const on = x < x1 && m[y * w + x]; if (on && s < 0) s = x; else if (!on && s >= 0) { if (x - s > W * 0.015) runs.push([Math.round(((s - x0) / W) * 100), Math.round(((x - x0) / W) * 100)]); s = -1; } }
    spans.push({ height_percent: Math.round(100 - ((r + 0.5) * 100) / rows), filled_percent: runs });
  }
  return { figure_box: q, image: [w, h], width_to_height: Math.round((W / H) * 1000) / 1000, rows_top_to_bottom: spans };
}
/** Parecido entre dos siluetas, ajustadas a la misma caja: 1 es idéntico. */
export function overlap(a, b, n = 96) {
  const grid = (img) => { const m = mask(img), q = maskBox(m, img.width, img.height); if (!q) return null; const o = new Uint8Array(n * n), W = q[2] - q[0], H = q[3] - q[1], k = Math.max(W, H); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = Math.floor(q[0] + W / 2 + ((x + 0.5) / n - 0.5) * k), v = Math.floor(q[1] + H / 2 + ((y + 0.5) / n - 0.5) * k); o[y * n + x] = u >= 0 && v >= 0 && u < img.width && v < img.height ? m[v * img.width + u] : 0; } return o; };
  const p = grid(a), q = grid(b);
  if (!p || !q) return 0;
  let i = 0, u = 0;
  for (let k = 0; k < p.length; k++) { if (p[k] && q[k]) i++; if (p[k] || q[k]) u++; }
  return u ? i / u : 0;
}
