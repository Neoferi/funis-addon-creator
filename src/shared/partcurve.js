/** Curvas de partícula: puntos con tiempo y valor, tiradores y paso de un tipo a otro. */
import { compileCurve } from './particles.js';
import { MolangContext } from './molang.js';

export const TYPES = [['linear', 'Lineal'], ['catmull_rom', 'Suave'], ['bezier', 'Bézier (4 puntos)'], ['bezier_chain', 'Por tramos, con tiempo libre']];
export const round = (v, n = 3) => +(+v).toFixed(n) + 0;
const isNum = (v) => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v));
/** ¿Se puede editar arrastrando? No, si algún punto usa una fórmula. */
export const editable = (c) => (c?.type === 'bezier_chain' ? !!c.nodes && typeof c.nodes === 'object' && !Array.isArray(c.nodes) && Object.values(c.nodes).every((n) => n && Object.values(n).every(isNum)) : Array.isArray(c?.nodes) && c.nodes.length > 0 && c.nodes.every((v) => typeof v === 'number'));

/** Puntos de la curva: { key, x, y } y, en las de tramos, valor y pendiente por cada lado. */
export function points(c) {
  if (c.type === 'bezier_chain') return Object.entries(c.nodes).map(([key, n]) => { const y0 = +(n.left_value ?? n.value ?? 0), y1 = +(n.right_value ?? n.value ?? 0); return { key, x: +key, y: y1, left: y0, inn: +(n.left_slope ?? n.slope ?? 0), out: +(n.right_slope ?? n.slope ?? 0) }; }).filter((p) => Number.isFinite(p.x)).sort((a, b) => a.x - b.x);
  const n = c.nodes.length, wide = c.type === 'catmull_rom' && n > 3;
  return c.nodes.map((y, i) => ({ key: i, x: wide ? (i - 1) / (n - 3) : n > 1 ? i / (n - 1) : 0, y, ghost: wide && (i === 0 || i === n - 1) }));
}
/** Vuelve a escribir los puntos en el formato del archivo, conservando lo que no se conoce. */
export function write(c, pts) {
  if (c.type !== 'bezier_chain') return pts.map((p) => round(p.y));
  const out = {};
  for (const p of [...pts].sort((a, b) => a.x - b.x)) {
    const { value, left_value, right_value, slope, left_slope, right_slope, ...rest } = c.nodes[p.key] ?? {}; void [value, left_value, right_value, slope, left_slope, right_slope];
    let k = round(p.x); while (key(k) in out) k = round(k + 0.001);
    out[key(k)] = { ...(round(p.left) === round(p.y) ? { value: round(p.y) } : { left_value: round(p.left), right_value: round(p.y) }), ...(round(p.inn) === round(p.out) ? { slope: round(p.out) } : { left_slope: round(p.inn), right_slope: round(p.out) }), ...rest };
  }
  return out;
}
const key = (k) => (Number.isInteger(k) ? k.toFixed(1) : String(k));
/** Valores de la curva entre x0 y x1, sin su entrada ni su rango. */
export function sample(c, x0, x1, n = 80) {
  const f = compileCurve({ ...c, input: 'variable.x', horizontal_range: 1 }), k = new MolangContext();
  return Array.from({ length: n + 1 }, (_, i) => { const x = x0 + ((x1 - x0) * i) / n; k.set('variable.x', x); return [x, +f(k) || 0]; });
}
/** Cambia el tipo manteniendo el dibujo todo lo posible. Devuelve la curva nueva entera. */
export function convert(c, type) {
  if (c.type === type || !editable(c)) return { ...c, type };
  const at = (n) => sample(c, 0, 1, n - 1).map((p) => round(p[1])), out = { ...c, type }, count = Math.max(2, Math.min(9, c.type === 'bezier_chain' ? Object.keys(c.nodes).length : c.type === 'catmull_rom' ? c.nodes.length - 2 : c.nodes.length));
  if (type === 'bezier_chain') {
    const n = count, y = at(n), s = 1 / (n - 1), d = 1e-3, near = (x) => { const a = Math.max(0, x - d), b = Math.min(1, x + d), v = sample(c, a, b, 1); return round((v[1][1] - v[0][1]) / (b - a)); };
    out.nodes = write({ type, nodes: {} }, y.map((v, i) => ({ key: '', x: i * s, y: v, left: v, inn: near(i * s - (i ? d : 0)), out: near(i * s + (i < n - 1 ? d : 0)) })));
    // Las de tramos no usan «horizontal_range»: la división pasa a la entrada
    if (c.horizontal_range !== undefined && c.horizontal_range !== 1) out.input = `(${c.input ?? 'v.particle_age'}) / (${c.horizontal_range})`;
    delete out.horizontal_range; return out;
  }
  if (c.type === 'bezier_chain') out.horizontal_range = 1;
  if (type === 'linear') out.nodes = at(c.type === 'linear' ? count : Math.max(count, 5));
  else if (type === 'catmull_rom') { const y = at(Math.max(count, 3)); out.nodes = [round(2 * y[0] - y[1]), ...y, round(2 * y.at(-1) - y.at(-2))]; }
  else { const [a, p, q, b] = at(4); out.nodes = [a, round((-5 * a + 18 * p - 9 * q + 2 * b) / 6), round((2 * a - 9 * p + 18 * q - 5 * b) / 6), b]; }
  return out;
}
/** Punto nuevo en x sin cambiar la curva más de lo necesario. */
export function insert(c, x) {
  const pts = points(c);
  if (c.type === 'bezier_chain') { const d = 1e-3, [a, , b] = sample(c, x - d, x + d, 2), y = (a[1] + b[1]) / 2, slope = (b[1] - a[1]) / (2 * d); return write(c, [...pts, { key: '', x, y, left: y, inn: slope, out: slope }]); }
  const i = pts.findIndex((p) => p.x > x), to = i < 0 ? pts.length : Math.max(1, i), y = sample(c, x, x + 1e-6, 1)[0][1];
  return [...c.nodes.slice(0, to), round(y), ...c.nodes.slice(to)];
}
/** Quita un punto. null si la curva se quedaría sin los que necesita. */
export function drop(c, k) {
  if (c.type === 'bezier') return null;
  const pts = points(c); if (pts.length <= (c.type === 'catmull_rom' ? 4 : 2)) return null;
  return write(c, pts.filter((p) => p.key !== k));
}
