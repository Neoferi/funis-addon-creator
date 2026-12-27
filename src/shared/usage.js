/**
 * Qué se define dos veces y qué no usa nadie en el addon.
 *
 * Es prudente a propósito: basta con que otro archivo mencione un nombre, donde sea, para darlo por usado.
 * Así nunca hay que adivinar en qué propiedad de qué versión del juego se puede poner cada cosa.
 */

/** Listas donde dos archivos con el mismo nombre se pisan. */
const UNIQUE = new Set(['entity', 'clientEntity', 'item', 'block', 'biome', 'feature', 'featureRule', 'recipe', 'geometry', 'animation', 'animationController', 'bpAnimation', 'renderController', 'particle', 'fog', 'camera']);
/** Listas que solo sirven si otro archivo las nombra. Funciones y estructuras no están: se pueden usar a mano en el juego. */
const NEEDED = new Set(['texture', 'geometry', 'animation', 'animationController', 'renderController', 'particle', 'sound', 'soundFile', 'lootTable', 'tradeTable', 'feature', 'itemTexture', 'terrainTexture']);
/** Texturas que el juego carga por su ruta sin que el addon las nombre (cambian las del propio juego). */
const BUILTIN = /^textures\/(ui|gui|map|misc|environment|colormap|painting|trims|models|persona_thumbnails|cape|font|environments?|loading_messages)\//;

/** Archivos cuyo contenido cuenta como uso. Las listas que nombran todo y los textos traducidos no dicen nada. */
export const mentions = (rel) => /\.(json|material|js|ts|mcfunction|mcstructure)$/i.test(rel) && !/(^|\/)(textures\/textures_list|manifest)\.json$/i.test(rel);

const WORD = /[\w./:\-\u00c0-\uffff]+/g, ODD = /[^\w./:\-\u00c0-\uffff]/, EXT = /\.(png|tga|jpe?g|ogg|wav|fsb)$/;
const PREFIX = /([\w./:-]{4,})(?:\$\{|["'`]\s*\+)/g;

/** Nombres que menciona un texto: Map(nombre en minúsculas -> veces). prefixes recibe los comienzos de nombres que se completan en un script. */
export function wordsOf(rel, text, prefixes) {
  const out = new Map(), low = text.replaceAll('\\/', '/').toLowerCase();
  const add = (w) => { for (const x of w.split(':geometry.')) { const k = (x === w || w.startsWith(x) ? x : 'geometry.' + x).replace(EXT, ''); out.set(k, (out.get(k) ?? 0) + 1); } };
  if (/\.mcstructure$/i.test(rel)) { for (const m of low.matchAll(/loot_tables\/[\w./-]+?\.json/g)) add(m[0]); return out; }
  for (const m of low.matchAll(WORD)) add(m[0]);
  // Nombres con espacios u otros signos: solo se reconocen enteros, entre comillas
  for (const m of low.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)) if (ODD.test(m[1])) add(m[1]);
  // Un conjunto de texturas nombra sus capas sin la carpeta
  if (/\.texture_set\.json$/i.test(rel)) { const dir = rel.toLowerCase().replace(/[^/]+$/, ''); for (const m of low.matchAll(/"([^"\n]+)"/g)) add(dir + m[1]); }
  if (/\.[jt]s$/i.test(rel)) for (const m of low.matchAll(PREFIX)) prefixes.add(m[1]);
  return out;
}

/** Formas en que se puede escribir un nombre. */
export function forms(list, name) {
  const n = name.toLowerCase();
  if (list !== 'lootTable') return [n];
  const bare = n.replace(/\.json$/, '');
  return [n, bare, n.replace(/^loot_tables\//, ''), bare.replace(/^loot_tables\//, '')]; // el comando /loot la escribe sin carpeta ni extensión
}

/** Línea donde un texto menciona alguno de los nombres, o 0. names: formas en minúsculas. */
export function mentioned(rel, text, names) {
  const low = text.replaceAll('\\/', '/').toLowerCase();
  if (!names.some((n) => low.includes(n))) return 0;
  const words = wordsOf(rel, text, new Set()), hit = names.find((n) => words.has(n));
  if (!hit) return 0;
  return /\.mcstructure$/i.test(rel) ? 1 : low.slice(0, Math.max(0, low.indexOf(hit))).split('\n').length;
}

/**
 * @param {Iterable<[string, Map<string, [string,string][]>]>} packs [pack, ruta -> pares [lista, nombre]] del índice
 * @param {(add: (pack: string, rel: string, text: string) => void) => Promise<void>} read entrega el texto de cada archivo de mentions()
 */
export async function review(packs, read) {
  const defs = [...packs].flatMap(([id, files]) => [...files].map(([rel, entries]) => ({ id, rel, entries }))), of = new Map(defs.map((d) => [d.id + '/' + d.rel, d]));
  const used = new Set(), prefixes = new Set();
  await read((id, rel, text) => {
    const own = new Set((of.get(id + '/' + rel)?.entries ?? []).flatMap(([l, n]) => forms(l, n)));
    // Que un archivo se nombre a sí mismo al definirse no es un uso; una segunda vez, sí
    for (const [w, n] of wordsOf(rel, text, prefixes)) if (n > 1 || !own.has(w)) used.add(w);
  });
  const starts = [...prefixes], isUsed = (l, n) => forms(l, n).some((f) => used.has(f) || starts.some((p) => f.startsWith(p)));
  const orphans = [], repeated = [], first = new Map();
  for (const { id, rel, entries } of defs.sort((a, b) => a.rel.localeCompare(b.rel))) {
    for (const [list, name] of entries) {
      if (UNIQUE.has(list)) {
        const k = list + '|' + name.toLowerCase(), f = first.get(k);
        if (!f) first.set(k, { id, rel }); else if (f.id === id && f.rel !== rel) repeated.push({ id, rel, list, name, other: f.rel });
      }
      if (!NEEDED.has(list) || (list === 'texture' && (!name.startsWith('textures/') || BUILTIN.test(name.toLowerCase())))) continue;
      if (!isUsed(list, name)) orphans.push({ id, rel, list, name });
    }
  }
  return { orphans, repeated };
}
