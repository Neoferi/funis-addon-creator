/** Relaciones de un mob, un objeto o cualquier archivo: qué usa, quién lo usa y qué deja de funcionar si falta. */
import { wordsOf, forms } from './usage.js';

/** Listas que no son una pieza del addon por sí mismas. */
export const MINOR = new Set(['family', 'event', 'property', 'lang', 'blockState']);
/** Listas que describen la misma cosa vista desde el comportamiento y desde los recursos. */
const SAME = [['entity', 'clientEntity'], ['item', 'attachable'], ['block']];
/** Qué se nota en el juego cuando algo no existe. */
const LOST = {
  entity: 'No aparecerá ni se podrá invocar.', clientEntity: 'La criatura será invisible.', item: 'El objeto no se podrá dar, fabricar ni soltar.', attachable: 'En la mano se verá solo el icono.', block: 'Donde estaba el bloque quedará uno desconocido.',
  texture: 'Se verá con cuadros negros y magenta.', itemTexture: 'El icono saldrá con cuadros negros y magenta.', terrainTexture: 'El bloque saldrá con cuadros negros y magenta.', geometry: 'No se verá: se queda sin modelo.', material: 'No se verá: se queda sin material.',
  animation: 'Dejará de moverse con esa animación.', animationController: 'Sus animaciones no se activarán.', bpAnimation: 'Lo que hacía esa animación dejará de pasar.', renderController: 'La criatura será invisible.', particle: 'El efecto no se verá.', sound: 'No sonará.', soundFile: 'No sonará.',
  lootTable: 'No soltará nada.', tradeTable: 'No tendrá nada que vender.', recipe: 'No se podrá fabricar.', feature: 'No se generará en el mundo.', featureRule: 'No se generará en el mundo.', biome: 'Lo que dependa de ese bioma no aparecerá.', structure: 'No se podrá colocar.', function: 'El comando que la llama fallará.', fog: 'Se verá la niebla normal.', camera: 'La cámara no se podrá usar.',
};
export const lossOf = (lists) => [...new Set(lists.map((l) => LOST[l]).filter(Boolean))];

/**
 * De qué se habla: los archivos que definen lo mismo que uno (la criatura y su aspecto).
 * defs: todos los del addon, { id, rel, entries: [lista, nombre][] }
 */
export function selfOf(defs, { id, rel, name }) {
  const first = rel ? defs.filter((d) => d.id === id && d.rel === rel) : defs.filter((d) => d.entries.some(([l, n]) => !MINOR.has(l) && n === name));
  const out = new Set(first);
  for (const d of first) for (const [l, n] of d.entries) { if (name && n !== name) continue; const g = SAME.find((s) => s.includes(l)); if (g) for (const x of defs) if (x.entries.some(([a, b]) => g.includes(a) && b === n)) out.add(x); }
  // Si solo se pidió un nombre de un archivo con muchos (un atlas, unos sonidos), el resto no cuenta
  return [...out].map((d) => ({ id: d.id, rel: d.rel, names: d.entries.filter(([l, n]) => !MINOR.has(l) && (!name || n === name || first.length !== 1 || d !== first[0])) }));
}
/** Piezas del addon que nombran unos textos. texts: [{ rel, text }], own: claves «id/ruta» que no cuentan. */
export function usedBy(texts, defs, own) {
  const words = new Set(), prefixes = new Set(), out = new Map();
  for (const t of texts) for (const w of wordsOf(t.rel, t.text, prefixes).keys()) words.add(w);
  for (const d of defs) { if (own.has(d.id + '/' + d.rel)) continue; for (const [list, name] of d.entries) if (!MINOR.has(list) && forms(list, name).some((f) => words.has(f))) { const k = d.id + '/' + d.rel; if (!out.has(k)) out.set(k, { id: d.id, rel: d.rel, names: [] }); out.get(k).names.push([list, name]); } }
  return [...out.values()].sort((a, b) => a.rel.localeCompare(b.rel));
}
/** Identificadores que se pueden cambiar en todo el addon: con prefijo o con puntos. */
export const renamable = (n) => (/^[a-z0-9_.-]+:[\w./-]+$/i.test(n) ? 'ns' : /^[\w]+(\.[\w-]+)+$/.test(n) ? 'dots' : null);
export function renameProblem(from, to) {
  if (!to) return 'Escribe el identificador nuevo';
  if (to === from) return 'Es el mismo identificador';
  if (renamable(to) !== renamable(from)) return `Escríbelo con la misma forma que «${from}»`;
  if (/^minecraft:/i.test(to)) return 'El prefijo «minecraft» es del juego';
  return null;
}
