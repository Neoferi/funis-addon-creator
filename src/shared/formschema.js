/** De un esquema JSON a un formulario: qué campos hay en un sitio, de qué tipo son y con qué valor empiezan. */
import { refFor } from './refs.js';

/** Archivos que se pueden rellenar con formulario. */
export const FORM = new Set(['bp_entity', 'bp_item', 'bp_block', 'bp_recipe', 'bp_loot', 'bp_trading', 'bp_spawn', 'bp_biome', 'bp_feature', 'bp_feature_rule', 'bp_dimension', 'bp_dialogue', 'bp_camera', 'bp_jigsaw', 'bp_pool', 'bp_set', 'bp_processor', 'rp_entity', 'rp_attachable', 'rp_fog', 'rp_biome', 'rp_item_texture', 'rp_terrain_texture', 'rp_sounds', 'rp_sound_definitions', 'manifest']);
const ORDER = ['string', 'number', 'boolean', 'object', 'array', 'null'];
/** Todas las alternativas de un esquema, sin repetir y sin seguir para siempre los que se nombran a sí mismos. */
export function flat(list, depth = 0, out = new Set()) {
  for (const s of list) { if (!s || typeof s !== 'object' || out.has(s)) continue; out.add(s); if (depth < 6) flat([...(s.allOf ?? []), ...(s.anyOf ?? []), ...(s.oneOf ?? [])], depth + 1, out); }
  return [...out];
}
const text = (s) => (typeof s?.description === 'string' && s.description) || (typeof s?.markdownDescription === 'string' && s.markdownDescription) || '';
/** Resumen de lo que admite un sitio. */
export function describe(list) {
  const all = flat(list), types = new Set(), values = [], out = { types: [] };
  for (const s of all) {
    for (const t of [].concat(s.type ?? [])) types.add(t === 'integer' ? 'number' : t);
    if (Array.isArray(s.enum)) values.push(...s.enum); if (s.const !== undefined) values.push(s.const);
    if (s.properties || s.patternProperties) types.add('object'); if (s.items) types.add('array');
    if (out.def === undefined && s.default !== undefined) out.def = s.default;
    if (typeof s.minimum === 'number' && out.min === undefined) out.min = s.minimum; if (typeof s.maximum === 'number' && out.max === undefined) out.max = s.maximum;
  }
  for (const v of values) types.add(v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
  const opts = [...new Set(values.filter((v) => typeof v === 'string' || typeof v === 'number'))];
  if (opts.length) { out.options = opts.slice(0, 1500); out.only = all.every((s) => !s.type || s.enum || s.const !== undefined || (s.type !== 'string' && s.type !== 'number' && s.type !== 'integer')); }
  out.whole = types.has('number') && all.some((s) => [].concat(s.type ?? []).includes('integer')) && !all.some((s) => [].concat(s.type ?? []).includes('number'));
  out.types = ORDER.filter((t) => types.has(t)); out.title = all.map((s) => s.title).find((t) => typeof t === 'string' && !/\[|\bRange\b|^Value$/i.test(t)); out.doc = all.map(text).filter(Boolean).sort((a, b) => b.length - a.length)[0]?.slice(0, 600) ?? '';
  return out;
}
/** Valor con el que empieza un campo nuevo: lo obligatorio, relleno con lo más razonable. */
export function starter(list, depth = 0, want = null) {
  const kind = (x) => (x === null ? 'null' : Array.isArray(x) ? 'array' : typeof x), d = describe(want ? flat(list).filter((s) => [].concat(s.type ?? []).map((t) => (t === 'integer' ? 'number' : t)).includes(want) || (!s.type && !s.anyOf && !s.oneOf && !s.allOf)) : list), all = flat(list);
  if (want) { if (d.def !== undefined && kind(d.def) !== want) d.def = undefined; d.options = d.options?.filter((x) => kind(x) === want); d.types = [want]; }
  if (d.def !== undefined) return d.def;
  if (d.options?.length) return d.options[0];
  const t = d.types[0] === 'string' && d.types.includes('object') ? 'object' : d.types[0];
  if (t === 'number') return d.min !== undefined && d.min > 0 ? d.min : d.max !== undefined && d.max < 1 ? d.max : 1;
  if (t === 'boolean') return true;
  if (t === 'null') return null;
  if (t === 'string') return '';
  if (t === 'array') { const it = all.map((s) => s.items).filter((x) => x && !Array.isArray(x)); return depth < 3 && it.length && all.some((s) => s.minItems > 0) ? [starter(it, depth + 1)] : []; }
  const out = {};
  if (depth < 4) { const s = all.find((x) => Array.isArray(x.required) && x.required.length && x.properties) ?? {}; for (const k of s.required ?? []) out[k] = starter([s.properties[k] ?? {}], depth + 1); }
  return out;
}
/** Esquemas de una clave de un objeto, según lo que admite el objeto. */
export function childSchemas(list, key) {
  const out = [];
  for (const s of flat(list)) {
    if (typeof key === 'number') { if (Array.isArray(s.items)) out.push(s.items[key] ?? s.additionalItems); else out.push(s.items); continue; }
    if (s.properties && Object.hasOwn(s.properties, key)) { out.push(s.properties[key]); continue; }
    let hit = false; for (const [re, x] of Object.entries(s.patternProperties ?? {})) try { if (new RegExp(re, 'u').test(key)) { out.push(x); hit = true; } } catch { /* patrón raro */ }
    if (!hit && s.additionalProperties && typeof s.additionalProperties === 'object') out.push(s.additionalProperties);
  }
  return out.filter((x) => x && typeof x === 'object');
}
/**
 * Un nivel del formulario.
 * @param {any} value valor que hay  @param {object[]} schemas los que le corresponden  @param {string} at ruta «/a/b»  @param {string} type tipo de archivo
 * @param {(key: string | number) => object[]} deeper esquemas afinados de un hijo que ya existe
 */
export function level(value, schemas, at, type, deeper = () => []) {
  const isList = Array.isArray(value), all = flat(schemas), field = (key, has) => {
    const s = [...(has ? deeper(key) : []), ...childSchemas(schemas, key)], d = describe(s), v = has ? value[key] : undefined, now = v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v, path = `${at === '/' ? '' : at}/${key}`, ref = refFor(type, path, false), vec = now === 'array' && v.length > 1 && v.length <= 4 && v.every((x) => typeof x === 'number') ? v : undefined;
    if (has && !d.types.includes(now)) d.types.push(now);
    return { key, has, ...d, now: has ? now : null, value: has && now !== 'object' && now !== 'array' ? v : undefined, size: now === 'array' ? v.length : now === 'object' && has ? Object.keys(v).length : 0, vec, lists: ref?.lists.filter((l) => !l.startsWith('local:')) ?? [], locals: ref?.lists.filter((l) => l.startsWith('local:')).map((l) => l.slice(6)) ?? [], known: s.length > 0, fixed: all.some((x) => x.properties && Object.hasOwn(x.properties, key)) };
  };
  if (isList) return { list: true, fields: value.slice(0, 200).map((_, i) => field(i, true)), more: Math.max(0, value.length - 200), item: { ...describe(childSchemas(schemas, value.length)), lists: refFor(type, `${at === '/' ? '' : at}/0`, false)?.lists.filter((l) => !l.startsWith('local:')) ?? [] } };
  const have = Object.keys(value ?? {}), need = new Set(all.flatMap((s) => (s.properties && s.required) || [])), rest = new Set(all.flatMap((s) => Object.keys(s.properties ?? {})).filter((k) => !have.includes(k) && k !== '$schema'));
  return { list: false, fields: have.map((k) => ({ ...field(k, true), need: need.has(k) })), add: [...rest].map((k) => { const d = describe(childSchemas(schemas, k)); return { key: k, title: d.title, doc: d.doc.slice(0, 220), types: d.types, need: need.has(k) }; }).sort((a, b) => b.need - a.need || a.key.localeCompare(b.key)), free: all.some((s) => s.patternProperties || (s.additionalProperties && s.properties === undefined) || (typeof s.additionalProperties === 'object')) };
}
