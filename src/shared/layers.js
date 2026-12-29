/** Capas de una textura: mezcla, y cómo se guardan aparte del PNG. Cada capa: { id, name, visible, opacity, mode, lock, group, data } con data en RGBA. */
export const MAX_LAYERS = 32, MAX_GROUPS = 16;

/** Modos de mezcla: fondo y color en 0-1, por canal. Las fórmulas son las de «Compositing and Blending» del W3C. */
const MIX = {
  multiply: (b, s) => b * s,
  screen: (b, s) => b + s - b * s,
  overlay: (b, s) => (b <= 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s)),
  soft: (b, s) => (s <= 0.5 ? b - (1 - 2 * s) * b * (1 - b) : b + (2 * s - 1) * ((b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b)) - b)),
  darken: Math.min, lighten: Math.max,
  add: (b, s) => Math.min(1, b + s), subtract: (b, s) => Math.max(0, b - s), difference: (b, s) => Math.abs(b - s),
};
export const MODES = ['normal', ...Object.keys(MIX), 'color'];
const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
/** Color del segundo con la claridad del primero. */
function tinted(b, s) {
  const d = lum(b) - lum(s), c = s.map((v) => v + d), l = lum(c), lo = Math.min(...c), hi = Math.max(...c);
  return c.map((v) => { if (lo < 0) v = l + ((v - l) * l) / (l - lo); if (hi > 1) v = l + ((v - l) * (1 - l)) / (hi - l); return Math.min(1, Math.max(0, v)); });
}
/** Mezcla un color sobre otro. Los dos en 0-255; devuelve [r, g, b] sin contar la transparencia. */
export function mixColor(mode, b, s) {
  if (mode === 'color') return tinted([b[0] / 255, b[1] / 255, b[2] / 255], [s[0] / 255, s[1] / 255, s[2] / 255]).map((v) => v * 255);
  const f = MIX[mode]; return f ? [0, 1, 2].map((i) => f(b[i] / 255, s[i] / 255) * 255) : [s[0], s[1], s[2]];
}
/** Las capas tal como se ven: el grupo oculta o rebaja a las suyas. */
export const effective = (layers, groups) => (groups?.length ? layers.map((l) => { const g = l.group && groups.find((x) => x.id === l.group); return g ? { ...l, visible: l.visible && g.visible, opacity: l.opacity * g.opacity } : l; }) : layers);

/** Mezcla las capas (la primera es la de abajo) en out, solo dentro de box. */
export function compose(layers, w, h, out, [x0, y0, x1, y1] = [0, 0, w, h]) {
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(w, x1); y1 = Math.min(h, y1);
  if (x1 <= x0 || y1 <= y0) return out;
  const on = layers.filter((l) => l.visible && l.opacity > 0);
  for (let y = y0; y < y1; y++) {
    const from = (y * w + x0) * 4, to = (y * w + x1) * 4;
    out.fill(0, from, to);
    for (const l of on) for (let i = from; i < to; i += 4) {
      const s = l.data, a = (s[i + 3] / 255) * l.opacity;
      if (l.mode && l.mode !== 'normal' && a && out[i + 3]) {
        const ab = out[i + 3] / 255, n = a + ab * (1 - a), m = mixColor(l.mode, [out[i], out[i + 1], out[i + 2]], [s[i], s[i + 1], s[i + 2]]);
        for (let k = 0; k < 3; k++) out[i + k] = Math.round((s[i + k] * a * (1 - ab) + out[i + k] * ab * (1 - a) + m[k] * a * ab) / n);
        out[i + 3] = Math.round(n * 255); continue;
      }
      // Un píxel opaco, o uno sobre nada y sin rebajar, se copia tal cual para no perder color
      if (a === 1 || (out[i + 3] === 0 && l.opacity === 1)) { out[i] = s[i]; out[i + 1] = s[i + 1]; out[i + 2] = s[i + 2]; out[i + 3] = s[i + 3]; continue; }
      if (!a) continue;
      const b = (out[i + 3] / 255) * (1 - a), n = a + b;
      for (let k = 0; k < 3; k++) out[i + k] = Math.round((s[i + k] * a + out[i + k] * b) / n);
      out[i + 3] = Math.round(n * 255);
    }
  }
  return out;
}

/** Todas las capas en un solo bloque: una línea con los datos y, detrás, los píxeles de cada una. */
export function packLayers({ width, height, layers, active, groups = [], print }) {
  const head = new TextEncoder().encode(JSON.stringify({ v: 1, width, height, active, ...(print && { print }), ...(groups.length && { groups: groups.map(({ id, name, visible, opacity }) => ({ id, name, visible, opacity })) }), layers: layers.map(({ name, visible, opacity, mode, lock, group }) => ({ name, visible, opacity, ...(mode && mode !== 'normal' && { mode }), ...(lock && { lock }), ...(group && { group }) })) }) + '\n'), n = width * height * 4, out = new Uint8Array(head.length + n * layers.length);
  out.set(head);
  layers.forEach((l, i) => out.set(l.data, head.length + n * i));
  return out;
}
/** Lee lo anterior; null si no es válido. */
export function unpackLayers(bytes) {
  try {
    const i = bytes.indexOf(10), h = JSON.parse(new TextDecoder().decode(bytes.subarray(0, i))), n = h.width * h.height * 4, l = h.layers;
    if (h.v !== 1 || !Number.isInteger(n) || n <= 0 || !Array.isArray(l) || !l.length || l.length > MAX_LAYERS || bytes.length !== i + 1 + n * l.length) return null;
    const unit = (x) => Math.min(1, Math.max(0, Number.isFinite(x) ? x : 1)), groups = (Array.isArray(h.groups) ? h.groups : []).filter((g) => Number.isInteger(g?.id) && g.id > 0).slice(0, MAX_GROUPS).map((g) => ({ id: g.id, name: String(g.name ?? '').slice(0, 60), visible: g.visible !== false, opacity: unit(g.opacity) }));
    return { width: h.width, height: h.height, groups, print: typeof h.print === 'string' ? h.print : null, active: Math.min(l.length - 1, Math.max(0, Math.trunc(+h.active) || 0)), layers: l.map((x, k) => ({ id: k + 1, name: String(x.name ?? '').slice(0, 60), visible: x.visible !== false, opacity: unit(x.opacity), mode: MODES.includes(x.mode) ? x.mode : 'normal', lock: x.lock === true, group: groups.some((g) => g.id === x.group) ? x.group : null, data: new Uint8ClampedArray(bytes.slice(i + 1 + n * k, i + 1 + n * (k + 1)).buffer) })) };
  } catch { return null; }
}

/** Huella de una imagen: con ella se encuentran sus capas. */
export async function printOf({ width, height, data }) {
  const b = new Uint8Array(data.length + 8), v = new DataView(b.buffer);
  v.setUint32(0, width); v.setUint32(4, height); b.set(data, 8);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-1', b))].map(hex).join('');
}
export const hex = (n) => n.toString(16).padStart(2, '0');
/** Marca de «esta textura se dejó en una sola capa». El dibujo es el mismo, así que sin ella volverían las capas viejas. */
export const flatMark = async (rel, print) => [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(print + rel.toLowerCase())))].map(hex).join('');
