/** ¿Se sale el modelo de sus límites visibles en algún momento de una animación? */
import { bounds, cubesOf, cubeCorners, insideBounds } from './geo.js';
import { place, worldAt } from './ik.js';
import { lengthOf, poseOf } from './anim.js';

/** Medidas que harían falta, en palabras, o null si cabe. Las expresiones Molang se calculan andando. */
export function reach(g, a, steps = 12) {
  const rest = bounds(g); if (!rest) return null;
  const n = +a?.animation_length || lengthOf(a) || 0, min = [...rest.min], max = [...rest.max];
  for (let i = 0; i <= (n ? steps : 0); i++) {
    const seen = new Map(), pose = (name) => { let v = seen.get(name); if (!v) { v = poseOf(a, name, (n * i) / steps); for (const k of ['rotation', 'position']) v[k] = v[k].map((x) => (Number.isFinite(x) ? x : 0)); seen.set(name, v); } return v; };
    for (const b of g.bones) { const w = cubesOf(b).length && worldAt(g, b, pose); for (const c of cubesOf(b)) for (const p of cubeCorners(c)) { const v = place(w, p); for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], v[k]); max[k] = Math.max(max[k], v[k]); } } }
  }
  if (insideBounds(g.description, { min, max })) return null;
  const y = (g.description.visible_bounds_offset?.[1] ?? 0) * 16, wide = Math.max(...[0, 2].flatMap((k) => [Math.abs(min[k]), Math.abs(max[k])])) / 8, high = Math.max(max[1] - y, y - min[1]) / 8;
  return `hacen falta ${Math.ceil(wide)} de ancho y ${Math.ceil(high)} de alto`;
}
