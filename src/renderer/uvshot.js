/** Foto del reparto UV: la textura con el sitio de cada pieza encima y su nombre. */
import { h } from './core.js';

const BAD = { out: '#ff4d4d', over: '#ffa52e' }, LETTER = { north: 'N', south: 'S', east: 'E', west: 'O', up: 'Ar', down: 'Ab' };
/**
 * w, h: tamaño del UV. pieces: [{ bone, name, faces: [{ face, r: [x0, y0, x1, y1], bad }] }]. img: la textura, si la hay.
 * Los nombres que no caben van con un número: names dice cuál es cada uno.
 * @returns {Promise<{ image: Uint8Array, names: [number, string][] }>}
 */
export async function uvSheet({ w, h: high, pieces, img }) {
  // Lo que se sale de la textura también se ve, hasta media textura más allá
  const all = pieces.flatMap((p) => p.faces.map((f) => f.r)), pad = Math.max(w, high) / 64, lim = (v, a, b) => Math.max(a, Math.min(b, v));
  const x0 = lim(Math.min(0, ...all.map((r) => r[0])), -w / 2, 0) - pad, y0 = lim(Math.min(0, ...all.map((r) => r[1])), -high / 2, 0) - pad, x1 = lim(Math.max(w, ...all.map((r) => r[2])), w, w * 1.5) + pad, y1 = lim(Math.max(high, ...all.map((r) => r[3])), high, high * 1.5) + pad;
  const k = Math.min(1400 / Math.max(x1 - x0, y1 - y0), 48), out = h('canvas', { width: Math.max(1, Math.round((x1 - x0) * k)), height: Math.max(1, Math.round((y1 - y0) * k)) }), c = out.getContext('2d'), X = (v) => (v - x0) * k, Y = (v) => (v - y0) * k;
  c.fillStyle = '#14171e'; c.fillRect(0, 0, out.width, out.height); c.fillStyle = '#2b303b'; c.fillRect(X(0), Y(0), w * k, high * k);
  if (img) { const b = await createImageBitmap(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height)); c.imageSmoothingEnabled = false; c.drawImage(b, X(0), Y(0), w * k, high * k); b.close(); c.fillStyle = 'rgba(16,19,26,.35)'; c.fillRect(X(0), Y(0), w * k, high * k); }
  c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.strokeRect(X(0), Y(0), w * k, high * k);
  const hue = new Map(); for (const p of pieces) if (!hue.has(p.bone)) hue.set(p.bone, (hue.size * 137.5) % 360);
  const edge = (r) => [X(r[0]) + 1, Y(r[1]) + 1, Math.max(1, (r[2] - r[0]) * k - 2), Math.max(1, (r[3] - r[1]) * k - 2)];
  for (const p of pieces) for (const f of p.faces) { const q = edge(f.r); c.fillStyle = `hsla(${hue.get(p.bone)}, 80%, 60%, .22)`; c.fillRect(...q); c.strokeStyle = `hsl(${hue.get(p.bone)}, 85%, 68%)`; c.lineWidth = 1.5; c.strokeRect(...q); }
  // Los fallos se dibujan al final: nada los tapa
  for (const p of pieces) for (const f of p.faces) if (f.bad) { c.strokeStyle = BAD[f.bad]; c.lineWidth = 3; c.strokeRect(...edge(f.r)); }
  const names = [], used = [], put = (text, cx, cy, px) => {
    c.font = `bold ${px}px sans-serif`; const tw = c.measureText(text).width;
    // Dos piezas en el mismo sitio: un nombre debajo del otro
    for (let i = 0; i < 12; i++) { const q = used.find((u) => Math.abs(u[0] - cx) < (u[2] + tw) / 2 + 4 && Math.abs(u[1] - cy) < (u[3] + px) / 2 + 2); if (!q) break; cy = q[1] + (q[3] + px) / 2 + 3; } used.push([cx, cy, tw, px]);
    c.fillStyle = 'rgba(8,10,14,.82)'; c.fillRect(cx - tw / 2 - 2, cy - px / 2 - 1, tw + 4, px + 2); c.fillStyle = '#ffffff'; c.fillText(text, cx, cy + 1);
  };
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const p of pieces) {
    const l = p.faces.map((f) => ({ f, q: edge(f.r) })).sort((a, b) => b.q[2] * b.q[3] - a.q[2] * a.q[3]); if (!l.length) continue;
    const [{ q }] = l, mid = [q[0] + q[2] / 2, q[1] + q[3] / 2], fits = (text, px) => { c.font = `bold ${px}px sans-serif`; return c.measureText(text).width + 6 <= q[2] && px + 4 <= q[3]; }, px = [16, 13, 11].find((n) => fits(p.name, n));
    if (px) put(p.name, ...mid, px); else { names.push([names.length + 1, p.name]); put(String(names.length), ...mid, 11); }
    for (const { f, q } of l.slice(1)) if (q[2] > 20 && q[3] > 16) { c.font = '11px sans-serif'; c.fillStyle = 'rgba(255,255,255,.85)'; c.fillText(LETTER[f.face], q[0] + q[2] / 2, q[1] + q[3] / 2); }
  }
  const b = await new Promise((y) => out.toBlob(y, 'image/png')); if (!b) throw new Error('No se pudo crear la imagen');
  return { image: new Uint8Array(await b.arrayBuffer()), names };
}
