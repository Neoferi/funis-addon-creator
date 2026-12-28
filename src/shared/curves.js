/** Curvas de animación. Bedrock solo guarda «lineal» y «suave»: las Bézier se pasan a claves con un error conocido. */
import { round } from './geo.js';

/** Punto de una Bézier entre dos claves. t0..t1 en segundos; a y b son tiradores [tiempo, valor] relativos a su clave. */
export function bezierAt(t0, v0, a, b, t1, v1, t) {
  const span = t1 - t0; if (!(span > 0)) return v1;
  // Los tiradores no pueden pasarse del tramo: el tiempo iría hacia atrás
  const x1 = Math.max(0, Math.min(1, a[0] / span)), x2 = Math.max(0, Math.min(1, 1 + b[0] / span)), y1 = v0 + a[1], y2 = v1 + b[1], goal = Math.max(0, Math.min(1, (t - t0) / span));
  let lo = 0, hi = 1, u = goal;
  for (let i = 0; i < 40; i++) { const x = 3 * (1 - u) ** 2 * u * x1 + 3 * (1 - u) * u * u * x2 + u ** 3; if (Math.abs(x - goal) < 1e-7) break; if (x < goal) lo = u; else hi = u; u = (lo + hi) / 2; }
  return (1 - u) ** 3 * v0 + 3 * (1 - u) ** 2 * u * y1 + 3 * (1 - u) * u * u * y2 + u ** 3 * v1;
}
/**
 * Menos claves lineales posibles para que ninguna se aparte más de «error» de la curva.
 * f(t) devuelve una lista de números. Devuelve { keys: [[t, valores]], error } sin las dos puntas repetidas.
 */
export function fitLinear(f, t0, t1, { error = 0.25, fps = 60, max = 400 } = {}) {
  const n = Math.max(2, Math.min(4000, Math.round((t1 - t0) * fps * 4))), ts = Array.from({ length: n + 1 }, (_, i) => t0 + ((t1 - t0) * i) / n), vs = ts.map(f), keep = new Set([0, n]);
  const worst = (i, j) => { let w = 0, at = -1; for (let k = i + 1; k < j; k++) { const u = (ts[k] - ts[i]) / (ts[j] - ts[i]); for (let c = 0; c < vs[k].length; c++) { const d = Math.abs(vs[k][c] - (vs[i][c] + (vs[j][c] - vs[i][c]) * u)); if (d > w) { w = d; at = k; } } } return [w, at]; };
  let list = [[0, n, ...worst(0, n)]];
  while (keep.size < max) { list.sort((a, b) => b[2] - a[2]); const [i, j, w, k] = list[0]; if (w <= error || k < 0) break; keep.add(k); list.splice(0, 1, [i, k, ...worst(i, k)], [k, j, ...worst(k, j)]); }
  return { keys: [...keep].sort((a, b) => a - b).map((i) => [round(ts[i], 4), vs[i].map((x) => round(x, 4))]), error: Math.max(0, ...list.map((x) => x[2])) };
}
/** Punto de una curva suave de Bedrock (Catmull-Rom uniforme), igual que la dibuja el programa. */
export const catmull = (p0, p1, p2, p3, u) => 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u ** 3);
