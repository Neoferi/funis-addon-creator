/** Piezas para describir los datos que admite cada herramienta. */
import { checkOps } from '../shared/opkeys.js';

export const S = (description, more) => ({ type: 'string', description, ...more });
export const N = (description) => ({ type: 'number', description });
export const B = (description) => ({ type: 'boolean', description });
export const ARR = (items, description) => ({ type: 'array', items, description });
export const OBJ = (properties, required = [], description) => ({ type: 'object', properties, required, additionalProperties: false, ...(description ? { description } : {}) });
/** Ocultar piezas solo en una foto. */
export const HIDE = ARR(S('Hueso o pieza'), 'No dibujar esto, solo en esta foto. Un hueso, con todo lo que cuelga de él, o una pieza: "cabeza" o "cabeza[0]" (el número es el de model_info).'), ONLY = ARR(S('Hueso o pieza'), 'Dibujar solo esto, con los mismos nombres que hide.');
export const COMPARE = S('Antes y después, en una sola imagen: previous, como estaba antes del último cambio; task, antes de todo el encargo', { enum: ['previous', 'task'] });
/** Lo más largo que se responde de una vez, en letras: unas 12 000 palabras. */
export const MAX_ANSWER = 48000;
export const FROM = N('Desde qué elemento, para pedir la página siguiente');
/** Una página de una lista larga. Si no es la única, dice cuántos hay y cómo pedir la siguiente. a: { from, limit } */
export function page(list, a = {}, size = 100, max = 500, f = (x) => x) {
  const from = Math.max(0, Math.round(a.from ?? 0)), l = list.slice(from, from + Math.max(1, Math.min(max, Math.round(a.limit ?? size)))), end = from + l.length;
  if (!l.length) return from ? `No hay más: son ${list.length}` : '';
  return l.map((x, i) => f(x, from + i)).join('\n') + (l.length < list.length ? `\n… del ${from + 1} al ${end} de ${list.length}${end < list.length ? `; sigue con from: ${end}` : ''}` : '');
}
/** Un texto largo por trozos de líneas enteras. a: { from_line, lines } */
export function chunk(text, a = {}, max = MAX_ANSWER - 200) {
  const l = text.split('\n'), from = Math.max(1, Math.round(a.from_line ?? 1)), last = a.from_line || a.lines ? Math.min(l.length, from - 1 + Math.max(1, Math.round(a.lines ?? 400))) : l.length;
  if (from > l.length) return `No hay más: el archivo tiene ${l.length} líneas`;
  let n = from - 1, size = 0; while (n < last && size + l[n].length + 1 <= max) size += l[n++].length + 1;
  if (n === from - 1) return l[n].slice(0, max) + `\n… cortado: la línea ${from} tiene ${l[n].length} letras. Sigue con from_line: ${from + 1}`;
  return l.slice(from - 1, n).join('\n') + (n < l.length ? `\n… del ${from} al ${n} de ${l.length} líneas; sigue con from_line: ${n + 1}` : '');
}
/** Última defensa: ninguna respuesta pasa de este tamaño. */
export const short = (t) => (t.length <= MAX_ANSWER ? t : t.slice(0, Math.max(t.lastIndexOf('\n', MAX_ANSWER - 200), MAX_ANSWER - 2000)) + `\n… cortado: la respuesta entera tiene ${t.length} letras. Pide menos: usa filter, limit, from o una zona más pequeña.`);
export const PACK = S('BP (comportamiento) o RP (recursos)', { enum: ['BP', 'RP'] });
export const PATH = S('Ruta relativa al pack, con /. Ejemplo: entities/zombie.json');
/** Comprobación que no se envía al modelo: un símbolo no sale en el JSON del esquema. */
export const TEST = Symbol('test');
/** Lista de operaciones. families: dónde mirar qué datos admite cada una (shared/opkeys.js). */
export const OPSLIST = (d, ...families) => Object.assign(ARR({ type: 'object', properties: { op: { type: 'string' } }, required: ['op'], additionalProperties: true }, d), { [TEST]: (l) => { let bad = null; for (const f of families) { bad = checkOps(f, l); if (!bad) return null; } return bad; } });
