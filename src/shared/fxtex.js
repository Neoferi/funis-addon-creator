/**
 * Texturas de partículas por capas: formas, ruido y máscaras que se combinan y se animan.
 * En bucle todas las animaciones acaban donde empiezan, así que el último fotograma enlaza con el primero sin salto.
 */
import { DIST, SHAPES as OLD, hash, num, rgb, seg, smooth } from './particletex.js';

const TAU = Math.PI * 2, mix = (a, b, t) => a + (b - a) * t;
const wrap = (n, p) => (p ? ((n % p) + p) % p : n);
/** Ruido suave que se repite cada py casillas hacia abajo, para que pueda desplazarse sin corte. */
const noise = (x, y, s, py = 0) => { const a = Math.floor(x), b = Math.floor(y), u = smooth(0, 1, x - a), v = smooth(0, 1, y - b), h = (i, j) => hash(i, wrap(j, py), s); return mix(mix(h(a, b), h(a + 1, b), u), mix(h(a, b + 1), h(a + 1, b + 1), u), v); };
const cloud = (x, y, s, py = 0) => (noise(x, y, s, py) * 4 + noise(x * 2, y * 2, s + 11, py * 2) * 2 + noise(x * 4, y * 4, s + 23, py * 4)) / 7;
const ringAt = (r, at, w) => Math.abs(r - at) / w;

/** Línea quebrada de un rayo: puntos de arriba abajo, con ramas. */
function bolt(s) {
  const out = [], n = 7; let p = [(hash(1, 0, s) - 0.5) * 0.5, -0.95];
  for (let i = 1; i <= n; i++) { const q = [Math.max(-0.75, Math.min(0.75, p[0] + (hash(i, 1, s) - 0.5) * 0.75)), -0.95 + (1.9 * i) / n]; out.push([p, q, 1]); if (i > 1 && i < n && hash(i, 2, s) > 0.45) { const d = hash(i, 3, s) > 0.5 ? 1 : -1, r = [Math.max(-0.92, Math.min(0.92, q[0] + d * (0.25 + 0.3 * hash(i, 4, s)))), Math.min(0.95, q[1] + 0.2 + 0.2 * hash(i, 5, s))]; out.push([q, r, 0.6]); } p = q; }
  return out;
}
const bolts = new Map(), boltOf = (s) => { if (bolts.size > 200) bolts.clear(); if (!bolts.has(s)) bolts.set(s, bolt(s)); return bolts.get(s); };
const star = (x, y, k, step, r) => { let d = 9; for (let i = 0; i < k; i++) { const a = (i / k) * TAU - Math.PI / 2, b = (((i + step) % k) / k) * TAU - Math.PI / 2; d = Math.min(d, seg(x, y, [Math.cos(a) * r, Math.sin(a) * r], [Math.cos(b) * r, Math.sin(b) * r])); } return d; };

/** Formas nuevas, con el mismo criterio: 0 en el centro del trazo y 1 en el borde. z es el grosor. */
const MORE = {
  tajo: (x, y, p, s, z) => { const r = Math.hypot(x, y + 0.1), a = Math.atan2(y + 0.1, x) + Math.PI / 2, t = Math.abs(a > Math.PI ? a - TAU : a) / 1.75; return t >= 1 ? 9 : Math.abs(r - 0.78 + 0.1 * t) / Math.max(0.001, 0.32 * z * (1 - t * t)); },
  circulo: (x, y, p, s, z) => { const r = Math.hypot(x, y), a = Math.atan2(y, x), k = 5 + Math.floor(hash(3, 7, s) * 4), w = 0.07 * z, tick = Math.abs((((a + Math.PI) * 24) / TAU) % 1 - 0.5); return Math.min(ringAt(r, 0.93, w), ringAt(r, 0.72, w), r > 0.76 && r < 0.88 && tick > 0.28 && hash(Math.floor(((a + Math.PI) * 24) / TAU) % 24, 9, s) > 0.35 ? 0.35 : 9, star(x, y, k, 2, 0.7) / w, ringAt(r, 0.27, w)); },
  onda: (x, y, p, s, z) => Math.abs(Math.hypot(x, y) - 0.95 + 0.12 * z) / (0.12 * z),
  rayos: (x, y, p, s, z) => { const r = Math.hypot(x, y), a = Math.atan2(y, x), n = 9 + Math.floor(hash(5, 5, s) * 6), i = Math.floor(((a + Math.PI) / TAU) * n), f = ((a + Math.PI) / TAU) * n - i, long = 0.45 + 0.55 * hash(i % n, 6, s); return Math.max(r / long, Math.abs(f - 0.5) * 2 * (0.4 + r) / (0.7 * z)); },
  relampago: (x, y, p, s, z) => { let d = 9; for (const [a, b, w] of boltOf(s)) d = Math.min(d, seg(x, y, a, b) / (0.11 * z * w)); return d; },
  estela: (x, y, p, s, z) => { const t = (y + 1) / 2; return t <= 0 || t >= 1 ? 9 : Math.max(Math.abs(x) / (0.3 * z * (1 - t) ** 0.6 * Math.min(1, t * 8)), t * 0.98); },
  motas: (x, y, p, s, z) => { let d = 9; for (let i = 0; i < 11; i++) { const r = 0.08 + 0.12 * hash(i, 1, s), X = (hash(i, 2, s) * 2 - 1) * (0.95 - r), Y = (hash(i, 3, s) * 2 - 1) * (0.95 - r); d = Math.min(d, Math.hypot(x - X, y - Y) / (r * z)); } return d; },
  lleno: () => 0,
};
const ALL = { ...DIST, ...MORE };
export const FX_SHAPES = [...OLD.filter(([k]) => k !== 'vacio'), ['tajo', 'Tajo'], ['circulo', 'Círculo mágico'], ['onda', 'Onda'], ['rayos', 'Rayos'], ['relampago', 'Relámpago'], ['estela', 'Estela'], ['motas', 'Motas'], ['lleno', 'Todo el cuadro']];
export const HOWS = [['encima', 'Encima'], ['sumar', 'Sumar luz'], ['mascara', 'Máscara: deja ver solo aquí'], ['recortar', 'Recortar: borra aquí'], ['multiplicar', 'Oscurecer']];
export const MOVES = [['quieta', 'Quieta'], ['girar', 'Gira'], ['latir', 'Late'], ['crecer', 'Crece'], ['subir', 'Sube por dentro'], ['ondular', 'Se mueve por dentro'], ['parpadear', 'Parpadea'], ['saltar', 'Cambia de dibujo']];
export const FX_SIZES = [16, 32, 64, 128];
export const LAYER = { shape: 'punto', how: 'encima', x: 0, y: 0, scale: 1, tall: 1, turn: 0, thick: 1, inner: '#ffffff', outer: '#ffffff', opacity: 1, soft: 0.5, noise: 0, grain: 3, move: 'quieta', times: 1, phase: 0, seed: 0, on: true };
export const BASE = { size: 32, frames: 1, loop: true, levels: 0, seed: 1, fps: 12, layers: [{ ...LAYER }] };
export const MAX_LAYERS = 8;

export function cleanFx(o = {}) {
  const one = (x) => { const l = x && typeof x === 'object' ? x : {}; return ({ shape: Object.hasOwn(ALL, l.shape) ? l.shape : LAYER.shape, how: HOWS.some(([k]) => k === l.how) ? l.how : LAYER.how, move: MOVES.some(([k]) => k === l.move) ? l.move : LAYER.move, x: num(l.x, -1, 1, 0), y: num(l.y, -1, 1, 0), scale: num(l.scale, 0.05, 4, 1), tall: num(l.tall, 0.1, 4, 1), turn: num(l.turn, -360, 360, 0), thick: num(l.thick, 0.2, 4, 1), inner: hex(l.inner), outer: hex(l.outer), opacity: num(l.opacity, 0, 1, 1), soft: num(l.soft, 0, 1, LAYER.soft), noise: num(l.noise, 0, 1, 0), grain: Math.round(num(l.grain, 1, 12, 3)), times: Math.round(num(l.times, -8, 8, 1)), phase: num(l.phase, 0, 1, 0), seed: Math.round(num(l.seed, 0, 1e6, 0)), on: l.on !== false }); };
  return { size: FX_SIZES.includes(+o.size) ? +o.size : BASE.size, frames: Math.round(num(o.frames, 1, 64, 1)), loop: o.loop !== false, levels: Math.round(num(o.levels, 0, 12, 0)), seed: Math.round(num(o.seed, 0, 1e6, 1)), fps: num(o.fps, 1, 60, 12), layers: (Array.isArray(o.layers) && o.layers.length ? o.layers : BASE.layers).slice(0, MAX_LAYERS).map(one) };
}
const hex = (s) => '#' + rgb(s, '#ffffff').map((x) => x.toString(16).padStart(2, '0')).join('');

/** Función que da [r, g, b, a] de una capa en un punto y un momento k (0 a 1, sin llegar a 1 en bucle). */
function painter(l, o) {
  const dist = ALL[l.shape], A = rgb(l.inner), B = rgb(l.outer), base = (l.turn * Math.PI) / 180;
  return (k0) => {
    const k = (k0 + l.phase) % 1.0000001, w = k * TAU * l.times, wave = (1 - Math.cos(w)) / 2, seed = o.seed + l.seed * 101 + (l.move === 'saltar' ? Math.floor(k * Math.max(1, Math.abs(l.times) * 4) + 1e-6) * 977 : 0);
    const grow = l.move === 'crecer' ? (o.loop ? mix(0.35, 1, wave) : mix(0.25, 1, k0)) : l.move === 'latir' ? mix(0.82, 1, wave) : 1, fade = l.move === 'parpadear' ? mix(0.35, 1, wave) : 1;
    const ang = base + (l.move === 'girar' ? w : 0), z = 1 / (l.scale * grow), c = Math.cos(ang), s = Math.sin(ang), P = l.grain * 2, up = l.move === 'subir' ? k * P * l.times : 0, dx = l.move === 'ondular' ? Math.cos(w) * 0.6 : 0, dy = l.move === 'ondular' ? Math.sin(w) * 0.6 : 0, phase = l.move === 'ondular' ? w : 0;
    return (px, py) => {
      const x = px - l.x, y = py - l.y, X = (x * c + y * s) * z, Y = ((y * c - x * s) * z) / l.tall;
      let d = dist(X, Y, phase, seed, l.thick);
      if (l.noise) d = l.shape === 'lleno' ? cloud((X + 1) * l.grain + dx, (Y + 1) * l.grain + up + dy, seed, P) * 1.6 * l.noise + 0.2 : d * (1 + l.noise * (cloud((X + 1) * l.grain + dx, (Y + 1) * l.grain + up + dy, seed, P) - 0.32) * 2.6);
      const a = d >= 1 ? 0 : (1 - smooth(1 - l.soft, 1, d)) * l.opacity * fade, m = o.levels ? Math.round(Math.min(1, Math.max(0, d)) * o.levels) / o.levels : Math.min(1, Math.max(0, d));
      return [mix(A[0], B[0], m), mix(A[1], B[1], m), mix(A[2], B[2], m), a];
    };
  };
}

/** Dibuja la textura entera; los fotogramas van uno debajo de otro, como los espera uvFor. */
export function drawFx(opts) {
  const o = cleanFx(opts), { size: n, frames } = o, data = new Uint8ClampedArray(n * n * frames * 4), list = o.layers.filter((l) => l.on).map((l) => [l, painter(l, o)]);
  for (let f = 0; f < frames; f++) {
    const k = frames === 1 ? 0 : o.loop ? f / frames : f / (frames - 1), at = list.map(([l, p]) => [l, p(k)]);
    // Si no va en bucle, el final se apaga poco a poco
    const end = o.loop || frames === 1 ? 1 : 1 - 0.92 * smooth(0.45, 1, k);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const px = ((x + 0.5) / n) * 2 - 1, py = ((y + 0.5) / n) * 2 - 1;
      let r = 0, g = 0, b = 0, a = 0;
      for (const [l, p] of at) {
        const q = p(px, py), qa = q[3];
        if (l.how === 'mascara') { a *= qa; continue; }
        if (l.how === 'recortar') { a *= 1 - qa; continue; }
        if (qa <= 0) continue;
        if (l.how === 'multiplicar') { r *= mix(1, q[0] / 255, qa); g *= mix(1, q[1] / 255, qa); b *= mix(1, q[2] / 255, qa); continue; }
        if (l.how === 'sumar') { const na = a + qa * (1 - a), s = na ? 1 / na : 0; r = Math.min(255, (r * a + q[0] * qa) * s); g = Math.min(255, (g * a + q[1] * qa) * s); b = Math.min(255, (b * a + q[2] * qa) * s); a = na; continue; }
        const na = qa + a * (1 - qa); r = (q[0] * qa + r * a * (1 - qa)) / na; g = (q[1] * qa + g * a * (1 - qa)) / na; b = (q[2] * qa + b * a * (1 - qa)) / na; a = na;
      }
      a *= end;
      if (o.levels) a = Math.ceil(a * o.levels - 0.25) / o.levels;
      if (a <= 0) continue;
      data.set([r, g, b, Math.min(1, a) * 255].map(Math.round), ((f * n + y) * n + x) * 4);
    }
  }
  return { width: n, height: n * frames, data, frames, fw: n, fh: n, loop: o.loop && frames > 1 };
}
/** Mayor diferencia media entre un fotograma y el siguiente, y la que hay del último al primero (0 a 255). */
export function seam(t) {
  const len = t.fw * t.fh * 4, d = (a, b) => { let s = 0; for (let i = 0; i < len; i++) s += Math.abs(t.data[a * len + i] - t.data[b * len + i]); return s / len; };
  let step = 0; for (let f = 1; f < t.frames; f++) step = Math.max(step, d(f - 1, f));
  return { step, end: t.frames > 1 ? d(t.frames - 1, 0) : 0 };
}

const L = (o) => ({ ...LAYER, ...o });
export const FX_PRESETS = [
  { id: 'fuego', label: 'Fuego', o: { size: 32, frames: 12, layers: [L({ shape: 'llama', inner: '#ffcf3a', outer: '#d8280c', soft: 0.45, noise: 0.75, grain: 3, move: 'subir', scale: 0.95 }), L({ shape: 'llama', inner: '#fffbe0', outer: '#ffd84a', scale: 0.52, y: 0.38, soft: 0.6, noise: 0.5, grain: 3, move: 'subir', times: 2, seed: 3 })] } },
  { id: 'humo', label: 'Humo', o: { size: 32, frames: 12, layers: [L({ shape: 'humo', inner: '#d8d8d8', outer: '#7a7a7a', soft: 0.8, noise: 0.8, grain: 2, move: 'ondular', scale: 1.25 }), L({ shape: 'punto', how: 'sumar', inner: '#ffffff', outer: '#cfcfcf', scale: 0.5, x: -0.2, y: -0.25, opacity: 0.5, soft: 1 })] } },
  { id: 'rayo', label: 'Rayo', o: { size: 64, frames: 8, fps: 16, layers: [L({ shape: 'relampago', inner: '#4a8dff', outer: '#2030c0', thick: 2.4, soft: 1, opacity: 0.7, move: 'saltar', scale: 0.98 }), L({ shape: 'relampago', inner: '#ffffff', outer: '#bfe0ff', thick: 0.8, soft: 0.4, move: 'saltar', scale: 0.98 })] } },
  { id: 'tajo', label: 'Tajo', o: { size: 64, frames: 8, loop: false, layers: [L({ shape: 'tajo', inner: '#ffffff', outer: '#7fd0ff', soft: 0.7, move: 'crecer' }), L({ shape: 'lleno', how: 'recortar', noise: 1, grain: 5, soft: 0.3, opacity: 0.55, move: 'subir' })] } },
  { id: 'circulo', label: 'Círculo mágico', o: { size: 64, frames: 16, layers: [L({ shape: 'circulo', inner: '#f3d9ff', outer: '#9b3cff', soft: 0.7, move: 'girar', times: 1 }), L({ shape: 'punto', how: 'sumar', inner: '#ffffff', outer: '#a040ff', scale: 0.4, soft: 1, opacity: 0.7, move: 'latir', times: 2 })] } },
  { id: 'onda', label: 'Onda', o: { size: 64, frames: 10, loop: false, layers: [L({ shape: 'onda', inner: '#ffffff', outer: '#ffe2a8', thick: 1.4, soft: 0.9, move: 'crecer' })] } },
  { id: 'polvo', label: 'Polvo', o: { size: 16, frames: 8, levels: 3, layers: [L({ shape: 'motas', inner: '#e6d2ad', outer: '#a68a5e', soft: 0.3, move: 'ondular', noise: 0.5 }), L({ shape: 'punto', how: 'mascara', scale: 1.05, soft: 0.5 })] } },
  { id: 'chispa', label: 'Chispa', o: { size: 32, frames: 8, fps: 16, layers: [L({ shape: 'rayos', inner: '#fff6c8', outer: '#ff9a20', soft: 0.7, move: 'saltar' }), L({ shape: 'punto', how: 'sumar', inner: '#ffffff', outer: '#ffe9a0', scale: 0.35, soft: 0.8, move: 'latir', times: 2 })] } },
  { id: 'runa', label: 'Runa', o: { size: 32, frames: 12, layers: [L({ shape: 'punto', inner: '#30ffd0', outer: '#0a6a80', soft: 1, opacity: 0.45, move: 'latir' }), L({ shape: 'runa', inner: '#e8fff8', outer: '#30ffd0', scale: 0.62, soft: 0.2, move: 'parpadear' })] } },
];
