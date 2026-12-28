/** Texturas de partículas: hechas por fórmula (forma, dos colores y fotogramas) o a partir de una imagen propia. */

export const smooth = (a, b, x) => { if (a === b) return x < a ? 0 : 1; const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const hash = (x, y, s) => { let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
/** Ruido suave entre 0 y 1. */
const noise = (x, y, s) => { const a = Math.floor(x), b = Math.floor(y), u = smooth(0, 1, x - a), v = smooth(0, 1, y - b), l = (p, q, t) => p + (q - p) * t; return l(l(hash(a, b, s), hash(a + 1, b, s), u), l(hash(a, b + 1, s), hash(a + 1, b + 1, s), u), v); };
export const seg = (x, y, [ax, ay], [bx, by]) => { const dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - ax - dx * t, y - ay - dy * t); };
const tear = (x, y, wide) => { const t = (1 - y) / 2; return t <= 0 || t >= 1 ? 9 : Math.abs(x) / (wide * Math.sin(Math.PI * t ** 0.55)); };

/** Cada forma dice a qué distancia del borde está un punto entre -1 y 1: 0 en el centro, 1 en el borde. p es la fase de la animación y s la variación. */
export const DIST = {
  punto: (x, y) => Math.hypot(x, y),
  cuadro: (x, y) => Math.max(Math.abs(x), Math.abs(y)) * 0.98,
  rombo: (x, y) => Math.abs(x) + Math.abs(y),
  destello: (x, y) => (Math.sqrt(Math.abs(x)) + Math.sqrt(Math.abs(y))) ** 2 * 0.8,
  estrella: (x, y) => { const k = (Math.PI * 2) / 5, a = Math.atan2(x, -y) + Math.PI * 4, m = Math.abs((a % k) - k / 2) / (k / 2); return Math.hypot(x, y) / (0.42 + 0.56 * m); },
  anillo: (x, y) => Math.abs(Math.hypot(x, y) - 0.74) / 0.22,
  burbuja: (x, y) => Math.min(Math.abs(Math.hypot(x, y) - 0.82) / 0.13, Math.hypot(x + 0.32, y + 0.34) / 0.17),
  humo: (x, y, p, s) => { const a = Math.atan2(y, x) + s; return Math.hypot(x, y) / (0.8 + 0.1 * Math.sin(a * 5 + p) + 0.07 * Math.sin(a * 9 - p)); },
  llama: (x, y, p, s) => { const t = (1 - y) / 2; return tear(x - 0.24 * t * Math.sin(p + t * 4 + s), y, 0.74); },
  gota: (x, y) => tear(x, y, 0.55),
  corazon: (x, y) => { const X = x * 1.22, Y = 0.12 - y * 1.22, q = X * X + Y * Y - 1; return Math.max(0, 1 + Math.cbrt(q * q * q - X * X * Y * Y * Y)); },
  hoja: (x, y) => (Math.abs(y) >= 0.98 ? 9 : Math.abs(x) / (0.58 * (1 - y * y) ** 0.8)),
  copo: (x, y) => { const k = Math.PI / 3, r = Math.hypot(x, y), a = Math.abs(((Math.atan2(x, y) + 9.5 * k) % k) - k / 2), X = r * Math.cos(a), Y = r * Math.sin(a); return Math.min(seg(X, Y, [0, 0], [0.88, 0]), seg(X, Y, [0.4, 0], [0.56, 0.27]), seg(X, Y, [0.64, 0], [0.76, 0.2])) / 0.1; },
  rayo: (x, y) => Math.min(seg(x, y, [0.32, -0.9], [-0.3, 0.02]), seg(x, y, [-0.3, 0.02], [0.3, -0.04]), seg(x, y, [0.3, -0.04], [-0.32, 0.9])) / 0.15,
  nota: (x, y) => Math.min(Math.hypot((x + 0.22) / 0.42, (y - 0.6) / 0.32), seg(x, y, [0.13, 0.55], [0.13, -0.8]) / 0.11, seg(x, y, [0.13, -0.8], [0.6, -0.4]) / 0.13),
  runa: (x, y, p, s) => { const i = Math.floor((x + 1) * 2.5), j = Math.floor((y + 1) * 2.5); if (i < 0 || j < 0 || i > 4 || j > 4) return 9; return hash(Math.min(i, 4 - i), j, s + 7) > (i === 2 ? 0.35 : 0.5) ? 0.3 : 9; },
  vacio: () => 9,
};
export const SHAPES = [['punto', 'Punto'], ['cuadro', 'Cuadrado'], ['rombo', 'Rombo'], ['destello', 'Destello'], ['estrella', 'Estrella'], ['anillo', 'Anillo'], ['burbuja', 'Burbuja'], ['humo', 'Humo'], ['llama', 'Llama'], ['gota', 'Gota'], ['corazon', 'Corazón'], ['hoja', 'Hoja'], ['copo', 'Copo de nieve'], ['rayo', 'Rayo'], ['nota', 'Nota musical'], ['runa', 'Runa'], ['vacio', 'En blanco']];
export const ANIMS = [['ninguna', 'Sin animación'], ['crecer', 'Crece'], ['encoger', 'Se encoge'], ['girar', 'Gira'], ['desvanecer', 'Se desvanece'], ['deshacer', 'Se deshace'], ['parpadear', 'Parpadea'], ['ondular', 'Se mueve por dentro']];
/** Las que acaban como empiezan van en bucle; las demás se reparten en la vida de la partícula. */
export const LOOPS = new Set(['girar', 'parpadear', 'ondular']);
export const SIZES = [8, 16, 32, 64];
export const DEFAULTS = { shape: 'punto', size: 16, inner: '#ffffff', outer: '#ffffff', soft: 0.6, noise: 0, levels: 0, turn: 0, seed: 1, anim: 'ninguna', frames: 8 };

export const num = (v, a, b, d) => (Number.isFinite(+v) && v !== '' && v !== null ? Math.min(b, Math.max(a, +v)) : d);
export const rgb = (s, d) => { const m = /^#?([0-9a-f]{6})$/i.exec(s ?? ''); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : rgb(d); };
export function clean(o = {}) {
  const D = DEFAULTS, anim = ANIMS.some(([k]) => k === o.anim) ? o.anim : D.anim;
  return { shape: Object.hasOwn(DIST, o.shape) ? o.shape : D.shape, size: SIZES.includes(+o.size) ? +o.size : D.size, inner: rgb(o.inner, D.inner), outer: rgb(o.outer, D.outer), soft: num(o.soft, 0, 1, D.soft), noise: num(o.noise, 0, 1, D.noise), levels: Math.round(num(o.levels, 0, 8, D.levels)), turn: num(o.turn, -360, 360, D.turn), seed: Math.round(num(o.seed, 0, 1e6, D.seed)), anim, frames: anim === 'ninguna' ? 1 : Math.round(num(o.frames, 2, 32, D.frames)) };
}

/** Dibuja la textura. Los fotogramas van uno debajo de otro. fw y fh: tamaño de un fotograma. */
export function drawTexture(opts) {
  const o = clean(opts), { size: n, frames } = o, data = new Uint8ClampedArray(n * n * frames * 4), dist = DIST[o.shape], loop = LOOPS.has(o.anim);
  // Al deshacerse, cada fotograma pierde una parte igual de los píxeles de la forma: así el último nunca queda vacío
  const grains = [], spot = (x, y, p) => noise((x + 1) * 3 + Math.cos(p), (y + 1) * 3 + Math.sin(p), o.seed);
  if (o.anim === 'deshacer') { const a = (o.turn * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const px = ((x + 0.5) / n) * 2 - 1, py = ((y + 0.5) / n) * 2 - 1, X = px * c + py * s, Y = py * c - px * s; if (dist(X, Y, 0, o.seed) < 0.9) grains.push(spot(X, Y, 0)); } grains.sort((a, b) => a - b); }
  for (let f = 0; f < frames; f++) {
    const k = frames === 1 ? 0 : f / (loop ? frames : frames - 1), wave = Math.sin(k * Math.PI * 2);
    const scale = o.anim === 'crecer' ? 0.25 + 0.75 * k : o.anim === 'encoger' ? 1 - 0.8 * k : o.anim === 'parpadear' ? 0.85 + 0.15 * wave : 1;
    const fade = o.anim === 'desvanecer' ? 1 - 0.94 * k : o.anim === 'parpadear' ? 0.7 + 0.3 * wave : 1, phase = o.anim === 'ondular' ? k * Math.PI * 2 : 0;
    const melt = grains.length && k > 0 ? grains[Math.floor((grains.length - 1) * k * 0.9)] : -1;
    const ang = ((o.turn + (o.anim === 'girar' ? 360 * k : 0)) * Math.PI) / 180, c = Math.cos(ang) / scale, s = Math.sin(ang) / scale;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const px = ((x + 0.5) / n) * 2 - 1, py = ((y + 0.5) / n) * 2 - 1, X = px * c + py * s, Y = py * c - px * s;
      const grain = o.noise || o.anim === 'deshacer' ? spot(X, Y, phase) : 0, d = dist(X, Y, phase, o.seed) * (1 + o.noise * (grain - 0.35) * 1.4);
      let a = d >= 1 ? 0 : 1 - smooth(1 - o.soft, 1, d);
      if (grain < melt) a = 0;
      a *= fade;
      let m = Math.min(1, Math.max(0, d));
      if (o.levels) { m = Math.round(m * o.levels) / o.levels; a = Math.ceil(a * o.levels - 0.25) / o.levels; }
      if (a <= 0) continue;
      const i = ((f * n + y) * n + x) * 4;
      for (let q = 0; q < 3; q++) data[i + q] = Math.round(o.inner[q] + (o.outer[q] - o.inner[q]) * m);
      data[i + 3] = Math.round(Math.min(1, a) * 255);
    }
  }
  return { width: n, height: n * frames, data, frames, fw: n, fh: n, loop };
}

/** Reparto más probable de una hoja de fotogramas: cuadrados en fila o en columna. Una foto o unos cuadros enormes se toman enteros. */
export function guessSheet({ width: w, height: h, lossy }) { return lossy || Math.min(w, h) > 128 ? { cols: 1, rows: 1 } : h > w && h % w === 0 && h / w <= 64 ? { cols: 1, rows: h / w } : w > h && w % h === 0 && w / h <= 64 ? { cols: w / h, rows: 1 } : { cols: 1, rows: 1 }; }

/**
 * Prepara una imagen propia: separa los fotogramas de la hoja, los pone uno debajo de otro, los reduce y quita el fondo.
 * max: lado más largo de un fotograma (0 = sin cambios). cut: 0 a 1, cuánto se puede parecer un color al del fondo para quitarlo; null = no quitar.
 */
export function fromImage(img, { cols = 1, rows = 1, count = 0, max = 0, cut = null, loop = false } = {}) {
  cols = Math.trunc(cols); rows = Math.trunc(rows);
  if (!(cols >= 1 && rows >= 1 && cols <= img.width && rows <= img.height)) throw new Error('Las columnas y filas no caben en la imagen');
  if (img.width % cols || img.height % rows) throw new Error(`${img.width} × ${img.height} no se puede repartir en ${cols} columnas y ${rows} filas iguales`);
  const w = img.width / cols, hh = img.height / rows, total = cols * rows, frames = Math.min(total, Math.max(1, Math.trunc(count) || total)), k = max && Math.max(w, hh) > max ? max / Math.max(w, hh) : 1;
  const fw = Math.max(1, Math.round(w * k)), fh = Math.max(1, Math.round(hh * k));
  if (fh * frames > 16384) throw new Error('Salen demasiados fotogramas para una sola textura: elige un tamaño menor');
  const src = img.data, out = new Uint8ClampedArray(fw * fh * frames * 4), back = [...src.slice(0, 4)];
  const gone = (i) => cut !== null && back[3] > 0 && Math.max(Math.abs(src[i] - back[0]), Math.abs(src[i + 1] - back[1]), Math.abs(src[i + 2] - back[2])) <= cut * 255;
  for (let f = 0; f < frames; f++) {
    const ox = (f % cols) * w, oy = Math.floor(f / cols) * hh;
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
      // Media de los píxeles que caen en este, pesada por su opacidad para que el borde no se oscurezca
      const x0 = Math.floor((x * w) / fw), x1 = Math.max(x0 + 1, Math.ceil(((x + 1) * w) / fw)), y0 = Math.floor((y * hh) / fh), y1 = Math.max(y0 + 1, Math.ceil(((y + 1) * hh) / fh));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let sy = y0; sy < y1 && sy < hh; sy++) for (let sx = x0; sx < x1 && sx < w; sx++) { const i = ((oy + sy) * img.width + ox + sx) * 4, q = gone(i) ? 0 : src[i + 3]; r += src[i] * q; g += src[i + 1] * q; b += src[i + 2] * q; a += q; n++; }
      if (a) out.set([r / a, g / a, b / a, a / n].map(Math.round), ((f * fh + y) * fw + x) * 4);
    }
  }
  return { width: fw, height: fh * frames, data: out, frames, fw, fh, loop };
}

/** Lo que va en «uv» de la partícula para usar esa textura. Sin animación no hace falta nada. */
export function uvFor({ width, height, frames, fw, fh, loop }, fps = 10) {
  if (frames <= 1) return undefined;
  return { texture_width: width, texture_height: height, flipbook: { base_UV: [0, 0], size_UV: [fw, fh], step_UV: [0, fh], frames_per_second: fps, max_frame: frames, stretch_to_lifetime: !loop, loop: !!loop } };
}
