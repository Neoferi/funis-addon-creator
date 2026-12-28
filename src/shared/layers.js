/** Capas de una textura: mezcla, y cómo se guardan aparte del PNG. Cada capa: { id, name, visible, opacity, data } con data en RGBA. */
export const MAX_LAYERS = 16;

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
export function packLayers({ width, height, layers, active }) {
  const head = new TextEncoder().encode(JSON.stringify({ v: 1, width, height, active, layers: layers.map(({ name, visible, opacity }) => ({ name, visible, opacity })) }) + '\n'), n = width * height * 4, out = new Uint8Array(head.length + n * layers.length);
  out.set(head);
  layers.forEach((l, i) => out.set(l.data, head.length + n * i));
  return out;
}
/** Lee lo anterior; null si no es válido. */
export function unpackLayers(bytes) {
  try {
    const i = bytes.indexOf(10), h = JSON.parse(new TextDecoder().decode(bytes.subarray(0, i))), n = h.width * h.height * 4, l = h.layers;
    if (h.v !== 1 || !Number.isInteger(n) || n <= 0 || !Array.isArray(l) || !l.length || l.length > MAX_LAYERS || bytes.length !== i + 1 + n * l.length) return null;
    return { width: h.width, height: h.height, active: Math.min(l.length - 1, Math.max(0, Math.trunc(+h.active) || 0)), layers: l.map((x, k) => ({ id: k + 1, name: String(x.name ?? '').slice(0, 60), visible: x.visible !== false, opacity: Math.min(1, Math.max(0, Number.isFinite(x.opacity) ? x.opacity : 1)), data: new Uint8ClampedArray(bytes.slice(i + 1 + n * k, i + 1 + n * (k + 1)).buffer) })) };
  } catch { return null; }
}
