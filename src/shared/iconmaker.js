/** Icono de objeto a partir de una foto del modelo sin fondo: en diagonal, con pocos tonos y borde oscuro, como los del juego. */
const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b, median = (l, d) => (l.length ? [...l].sort((a, b) => a - b)[l.length >> 1] : d);

/**
 * Cómo son los iconos que ya tiene el addon: cuántos colores usan y cuánto más oscuro es su borde que su interior.
 * @param {{width:number,height:number,data:ArrayLike<number>}[]} icons
 */
export function styleOf(icons) {
  const tones = [], edges = [];
  for (const { width: w, height: h, data: d } of icons) {
    const seen = new Set(), rim = [], core = [], on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 127;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (!on(x, y)) continue; const i = (y * w + x) * 4; seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]); (on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1) ? core : rim).push(lum(d[i], d[i + 1], d[i + 2])); }
    if (!seen.size || !core.length || !rim.length) continue;
    tones.push(seen.size); const avg = (l) => l.reduce((a, b) => a + b, 0) / l.length; edges.push(avg(rim) / Math.max(1, avg(core)));
  }
  const k = median(edges, 0.4);
  return { from: tones.length, colors: Math.max(4, Math.min(24, median(tones, 10))), outline: k < 0.85, dark: Math.max(0.2, Math.min(0.6, k * 0.8)) };
}

/** Ángulo del eje más largo de la silueta, en radianes, con el que hay que girarla para que vaya de abajo a la izquierda a arriba a la derecha. */
function toDiagonal(img) {
  const { width: w, height: h, data: d } = img; let n = 0, mx = 0, my = 0, xx = 0, yy = 0, xy = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 127) { n++; mx += x; my += y; }
  if (!n) throw new Error('El modelo no se ve desde ese lado');
  mx /= n; my /= n;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 127) { xx += (x - mx) ** 2; yy += (y - my) ** 2; xy += (x - mx) * (y - my); }
  const spread = Math.hypot(xx - yy, 2 * xy) / (xx + yy);
  // Lo que es casi igual de ancho que de alto no tiene una dirección: se deja como está
  if (spread < 0.35) return { mx, my, turn: 0 };
  const a = Math.atan2(2 * xy, xx - yy) / 2; let turn = -Math.PI / 4 - a;
  // Lo de arriba del modelo tiene que quedar arriba
  while (turn > Math.PI / 2) turn -= Math.PI; while (turn < -Math.PI / 2) turn += Math.PI;
  return { mx, my, turn };
}

/** Reduce a n colores juntando cada vez los dos más parecidos, según cuántos píxeles usan. */
function fewer(px, n) {
  let l = [...Map.groupBy(px, (p) => p.c.join())].map(([, q]) => ({ c: q[0].c, n: q.length, px: q }));
  while (l.length > n) {
    let best = Infinity, a = 0, b = 1;
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const v = Math.hypot(...l[i].c.map((x, k) => x - l[j].c[k])) * Math.sqrt(Math.min(l[i].n, l[j].n)); if (v < best) { best = v; a = i; b = j; } }
    const A = l[a], B = l[b], t = A.n + B.n; l[a] = { c: A.c.map((x, k) => (x * A.n + B.c[k] * B.n) / t), n: t, px: [...A.px, ...B.px] }; l.splice(b, 1);
  }
  for (const g of l) { const c = g.c.map(Math.round); for (const p of g.px) p.c = c; }
}

/**
 * @param {{width:number,height:number,data:ArrayLike<number>}} photo modelo sin fondo
 * @param {{size?:number, colors?:number, outline?:boolean, dark?:number, diagonal?:boolean}} o
 */
export function makeIcon(photo, { size = 16, colors = 10, outline = true, dark = 0.35, diagonal = true } = {}) {
  const { width: w, height: h, data: d } = photo, { mx, my, turn } = diagonal ? toDiagonal(photo) : { ...toDiagonal(photo), turn: 0 }, cos = Math.cos(turn), sin = Math.sin(turn), pts = [];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 127) { const X = (x - mx) * cos - (y - my) * sin, Y = (x - mx) * sin + (y - my) * cos; pts.push([X, Y]); if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; }
  const room = size - (outline ? 2 : 0), k = Math.max(x1 - x0, y1 - y0, 1) / room, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, px = new Map(), S = 6;
  // Cada píxel del icono mira la zona de la foto que le toca: se queda si está ocupada en un tercio, así no se pierden las varas finas
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let n = 0; const sum = [0, 0, 0];
    for (let a = 0; a < S; a++) for (let b = 0; b < S; b++) { const X = cx + (x + (a + 0.5) / S - size / 2) * k, Y = cy + (y + (b + 0.5) / S - size / 2) * k, u = Math.round(X * cos + Y * sin + mx), v = Math.round(-X * sin + Y * cos + my); if (u < 0 || v < 0 || u >= w || v >= h) continue; const i = (v * w + u) * 4; if (d[i + 3] < 128) continue; n++; for (let c = 0; c < 3; c++) sum[c] += d[i + c]; }
    if (n >= (S * S) / 3) px.set(y * size + x, { c: sum.map((v) => v / n) });
  }
  if (!px.size) throw new Error('El modelo es demasiado fino para un icono de ese tamaño');
  fewer([...px.values()], Math.max(2, colors - (outline ? 1 : 0)));
  const out = { width: size, height: size, data: new Uint8ClampedArray(size * size * 4) }, put = (i, c) => out.data.set([...c, 255], i * 4);
  if (outline) for (const [i, p] of px) { const x = i % size, y = (i - x) / size; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b, j = Y * size + X; if (X >= 0 && Y >= 0 && X < size && Y < size && !px.has(j)) put(j, p.c.map((v) => Math.round(v * dark))); } }
  for (const [i, p] of px) put(i, p.c);
  return out;
}
