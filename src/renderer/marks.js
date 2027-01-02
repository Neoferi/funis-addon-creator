/** Peor problema de cada archivo, para señalarlo en su pestaña y en el explorador. Lo abierto manda sobre la última revisión del addon. */
import { h, emit, debounce } from './core.js';
import { monaco, fileOf } from './lang.js';

const live = new Map(), checked = new Map(), tell = debounce(() => emit('marks'), 120);
const count = (e, w) => (e || w ? { e, w } : null);
monaco.editor.onDidChangeMarkers((uris) => {
  for (const u of uris) { const f = fileOf(u); if (!f || f.vanilla) continue; const m = monaco.editor.getModelMarkers({ resource: u }), k = f.id + '/' + f.rel; if (monaco.editor.getModel(u)) live.set(k, count(m.filter((x) => x.severity === 8).length, m.filter((x) => x.severity === 4).length)); else live.delete(k); }
  tell();
});
monaco.editor.onWillDisposeModel((m) => { const f = fileOf(m.uri); if (f) { live.delete(f.id + '/' + f.rel); tell(); } });
/** Resultado del panel Problemas: [{ id, rel, items }]. */
export function setChecked(list) { checked.clear(); for (const f of list) { const n = (s) => f.items.filter((x) => x.severity === s).length, c = count(n('error'), n('warning')); if (c) checked.set(f.id + '/' + f.rel, c); } tell(); }
export function markOf(id, rel) { const k = id + '/' + rel; return live.has(k) ? live.get(k) : checked.get(k) ?? null; }
const say = (n, one, many) => (n === 1 ? one : many);
/** Señal de un archivo: forma y número además del color, y su texto para quien no lo ve. */
export function badge(m) { if (!m) return null; const text = m.e ? say(m.e, '1 error', `${m.e} errores`) : say(m.w, '1 advertencia', `${m.w} advertencias`); return h('span.markn', { class: m.e ? 'bad' : 'warn', role: 'img', 'aria-label': text, title: text }, (m.e ? '×' : '!') + (m.e || m.w)); }
/** Recuento en palabras, sin los ceros. */
export const tally = (e, w, i) => [e && say(e, '1 error', `${e} errores`), w && say(w, '1 advertencia', `${w} advertencias`), i && say(i, '1 nota', `${i} notas`)].filter(Boolean);
