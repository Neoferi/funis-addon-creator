/** Revisa la generación de mundo: features, reglas, jigsaw, pools, conjuntos, biomas y dimensiones. */
import { featureLinks, cycles } from './chains.js';
import { MAX_PIECE, tooWide } from './structblock.js';

const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {}), arr = (x) => (Array.isArray(x) ? x : []);
export const WORLDGEN = /^(features|feature_rules|worldgen|biomes|dimensions|spawn_rules)\/.+\.json$/i;
/** «funiworld/casa», «structures/funiworld/casa» y «funiworld:casa» son el mismo archivo. */
export const pieceKey = (s) => String(s).toLowerCase().replace(/^structures\//, '').replace(/\.mcstructure$/, '').replace(':', '/').replace(/^mystructure\//, '');
/** Recorre los filtros: cada prueba { test, operator, value }. */
function tests(o, f) { if (Array.isArray(o)) o.forEach((x) => tests(x, f)); else if (o && typeof o === 'object') { if (typeof o.test === 'string') f(o); for (const v of Object.values(o)) if (v && typeof v === 'object') tests(v, f); } }
const close = (a, set) => { const w = String(a).replace(/^minecraft:/, ''); let best = null; for (const s of set) { const x = s.replace(/^minecraft:/, ''); if (x === w || (Math.abs(x.length - w.length) < 3 && dist(x, w) <= (w.length > 5 ? 2 : 1))) { best = s; break; } } return best ? ` ¿Querías decir «${best}»?` : ''; };
function dist(a, b) { let p = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; }

/**
 * @param {{rel:string, text:string, json:object}[]} docs
 * @param {{pieces:Map<string,{rel:string,size:number[],jigsaws:object[]}>, tags:Set<string>, biomes:Set<string>, features:Set<string>, blocks:Set<string>}} known datos del juego y piezas del addon
 * @returns {{rel:string,line:number,severity:string,message:string}[]}
 */
export function checkWorld(docs, { pieces, tags, biomes, features, blocks }) {
  const out = [], add = (f, name, severity, message) => { const i = name ? f.text.indexOf('"' + name + '"') : -1; out.push({ rel: f.rel, line: i < 0 ? 1 : f.text.slice(0, i).split('\n').length, severity, message }); };
  const at = (dir) => docs.filter((d) => d.rel.toLowerCase().startsWith(dir + '/')), own = (dir, key) => { const m = new Map(); for (const f of at(dir)) { const d = key ? f.json[key] : Object.values(f.json).find((v) => typeof v?.description?.identifier === 'string'), id = d?.description?.identifier; if (typeof id !== 'string') { add(f, '', 'error', 'Falta «description.identifier»: el juego no lo cargará.'); continue; } if (m.has(id)) add(f, id, 'warning', `«${id}» también está en «${m.get(id).f.rel}»: el juego solo usará uno.`); else m.set(id, { f, d }); } return m; };
  const F = own('features'), R = own('feature_rules', 'minecraft:feature_rules'), POOL = own('worldgen/template_pools', 'minecraft:template_pool'), JIG = own('worldgen/structures', 'minecraft:jigsaw'), SET = own('worldgen/structure_sets', 'minecraft:structure_set'), PROC = own('worldgen/processors', 'minecraft:processor_list'), BIO = own('biomes', 'minecraft:biome');
  const allBiomes = new Set([...biomes, ...BIO.keys()]), allTags = new Set(tags);
  for (const { d } of BIO.values()) for (const t of arr(d.components?.['minecraft:tags']?.tags)) allTags.add(t);
  const big = (p) => (tooWide(p.size) ? p.size.join(' × ') : null);

  // Etiquetas y biomas de los filtros
  for (const f of docs) {
    const seen = new Set();
    tests(f.json, (t) => {
      const v = t.value, k = t.test + v;
      if (typeof v !== 'string' || seen.has(k)) return;
      seen.add(k);
      if (t.test === 'has_biome_tag' && allTags.size && !allTags.has(v)) add(f, v, t.operator === '!=' || t.operator === 'not' ? 'info' : 'warning', `Ningún bioma tiene la etiqueta «${v}»${t.operator === '!=' || t.operator === 'not' ? ': esta condición no quita nada.' : ': esta condición no se cumple nunca.'}${close(v, allTags)}`);
      if (t.test === 'is_biome' && !allBiomes.has(v) && !allBiomes.has('minecraft:' + v)) add(f, v, 'warning', `No existe el bioma «${v}».${close(v, allBiomes)}`);
    });
  }
  // Features y reglas
  const known = (id) => F.has(id) || features.has(id) || id.startsWith('minecraft:');
  for (const c of cycles(new Map([...F].map(([k, x]) => [k, featureLinks(x.d)])))) add(F.get(c[0]).f, c[1] ?? c[0], 'error', `Estas features se colocan en círculo: ${c.concat(c[0]).join(' → ')}`);
  const placed = new Set();
  for (const [id, { f, d }] of F) {
    for (const n of new Set(featureLinks(d))) { placed.add(n); if (!known(n)) add(f, n, 'error', `Coloca «${n}», que no existe.${close(n, F.keys())}`); }
    if (typeof d.structure_name === 'string') { const p = pieces.get(pieceKey(d.structure_name)); if (!p && !d.structure_name.startsWith('minecraft:')) add(f, d.structure_name, 'error', `No existe la estructura «${d.structure_name}».`); else if (p && big(p)) add(f, d.structure_name, 'warning', `La estructura tiene más de ${MAX_PIECE} de ancho o de fondo: puede no generarse, y el juego no avisa. Ábrela con structure_info.`); }
    const file = f.rel.split('/').pop().replace(/\.json$/i, ''), want = id.split(':').pop().split('/').pop();
    if (want.toLowerCase() !== file.toLowerCase()) add(f, id, 'error', `El archivo debe llamarse «${want}.json», igual que su identificador.`);
  }
  for (const { f, d } of R.values()) {
    const n = d.description.places_feature; if (typeof n === 'string') { placed.add(n); if (!known(n)) add(f, n, 'error', `Coloca «${n}», que no existe.${close(n, F.keys())}`); } else add(f, '', 'error', 'Falta «places_feature»: la regla no coloca nada.');
    if (!d.conditions?.['minecraft:biome_filter']) add(f, '', 'info', 'Sin «minecraft:biome_filter» se intenta en todos los biomas.');
  }
  for (const [id, { f }] of F) if (!placed.has(id)) add(f, id, 'info', `Ninguna regla ni feature coloca «${id}». Puede sobrar, salvo que la uses con /place o scripts.`);
  // Pools y piezas
  const useProc = (f, v) => { if (typeof v === 'string' && !PROC.has(v) && !v.startsWith('minecraft:')) add(f, v, 'error', `No existe la lista de procesadores «${v}».`); };
  const inPool = new Map(), poolUsed = new Set();
  const each = (l, g) => { for (const e of arr(l)) { const x = obj(e?.element ?? e), t = String(x.element_type ?? ''); if (/list_pool_element$/.test(t)) each(x.elements, g); else g(x, t, e); } };
  for (const [id, { f, d }] of POOL) {
    const mine = new Set(); inPool.set(id, mine);
    if (!arr(d.elements).length) add(f, 'elements', 'warning', 'La lista «elements» está vacía: no coloca nada.');
    each(d.elements, (x, t, e) => {
      if (/feature_pool_element$/.test(t)) { if (typeof x.feature === 'string') { placed.add(x.feature); if (!known(x.feature)) add(f, x.feature, 'error', `Coloca «${x.feature}», que no existe.`); } return; }
      if (/empty_pool_element$/.test(t)) return;
      if (typeof x.location !== 'string') { add(f, '', 'error', 'Una pieza no tiene «location».'); return; }
      const k = pieceKey(x.location), p = pieces.get(k); mine.add(k); useProc(f, x.processors);
      if (!p) add(f, x.location, 'error', `No existe la pieza «structures/${k}.mcstructure».${close(k, pieces.keys())}`);
      else { p.used = true; if (big(p)) add(f, x.location, 'error', `La pieza «${x.location}» mide ${big(p)}. El juego no genera piezas de más de ${MAX_PIECE} de ancho o de fondo y no avisa: divídela.`); }
      if (e.weight !== undefined && !(e.weight >= 1)) add(f, x.location, 'warning', `Peso ${e.weight}: debe ser 1 o más.`);
    });
    if (typeof d.fallback === 'string' && d.fallback !== 'minecraft:empty') { poolUsed.add(d.fallback); if (!POOL.has(d.fallback) && !d.fallback.startsWith('minecraft:')) add(f, d.fallback, 'error', `No existe el pool de reserva «${d.fallback}».`); }
  }
  // Bloques jigsaw de cada pieza
  for (const p of pieces.values()) if (p.used) for (const j of p.jigsaws) {
    if (!j.pool || j.pool === 'minecraft:empty') continue;
    poolUsed.add(j.pool); const f = { rel: p.rel, text: '' };
    if (!POOL.has(j.pool)) { if (!j.pool.startsWith('minecraft:')) add(f, '', 'error', `El jigsaw de ${j.at?.join(' ')} busca el pool «${j.pool}», que no existe.`); continue; }
    const list = [...inPool.get(j.pool)].map((k) => pieces.get(k)).filter(Boolean);
    if (list.length && j.target && !list.some((x) => x.jigsaws.some((q) => q.name === j.target))) add(f, '', 'error', `El jigsaw de ${j.at?.join(' ')} busca «${j.target}» en el pool «${j.pool}», pero ninguna de sus piezas tiene un jigsaw con ese nombre: no se unirá nada.`);
    if (j.final && blocks.size && !blocks.has(j.final.replace(/\[.*$/, '')) && j.final.includes(':')) add(f, '', 'warning', `El jigsaw de ${j.at?.join(' ')} se convierte en «${j.final}», que no existe.`);
  }
  // Estructuras jigsaw y conjuntos
  for (const { f, d } of JIG.values()) {
    if (typeof d.start_pool !== 'string') { add(f, '', 'error', 'Falta «start_pool».'); continue; }
    poolUsed.add(d.start_pool);
    if (!POOL.has(d.start_pool) && !d.start_pool.startsWith('minecraft:')) add(f, d.start_pool, 'error', `No existe el pool «${d.start_pool}».${close(d.start_pool, POOL.keys())}`);
    else if (d.start_jigsaw_name && POOL.has(d.start_pool)) { const l = [...inPool.get(d.start_pool)].map((k) => pieces.get(k)).filter(Boolean); if (l.length && !l.some((x) => x.jigsaws.some((q) => q.name === d.start_jigsaw_name))) add(f, d.start_jigsaw_name, 'error', `Ninguna pieza de «${d.start_pool}» tiene el jigsaw «${d.start_jigsaw_name}».`); }
    const far = typeof d.max_distance_from_center === 'number' ? d.max_distance_from_center : d.max_distance_from_center?.horizontal;
    if (far > 128) add(f, 'max_distance_from_center', 'error', 'El máximo de «max_distance_from_center» es 128.');
    if (d.max_depth !== undefined && !(d.max_depth >= 0 && d.max_depth <= 20)) add(f, 'max_depth', 'error', '«max_depth» va de 0 a 20.');
    if (POOL.has(d.start_pool) && far) for (const k of inPool.get(d.start_pool)) { const p = pieces.get(k); if (p && Math.max(p.size[0], p.size[2]) / 2 > far) add(f, 'max_distance_from_center', 'warning', `La primera pieza mide ${p.size.join(' × ')} y no cabe en ${far} bloques desde el centro.`); }
    if (!arr(d.biome_filters).length) add(f, '', 'info', 'Sin «biome_filters» puede salir en cualquier bioma.');
  }
  const inSet = new Set(), salts = new Map();
  for (const [id, { f, d }] of SET) {
    if (!arr(d.structures).length) add(f, '', 'error', 'El conjunto no tiene estructuras.');
    for (const s of arr(d.structures)) { const n = s?.structure; if (typeof n !== 'string') continue; inSet.add(n); if (!JIG.has(n) && !n.startsWith('minecraft:')) add(f, n, 'error', `No existe la estructura «${n}» en worldgen/structures.${close(n, JIG.keys())}`); }
    const p = obj(d.placement);
    if (/random_spread$/.test(p.type ?? '')) {
      if (!(p.separation < p.spacing)) add(f, 'separation', 'error', `«separation» (${p.separation}) debe ser menor que «spacing» (${p.spacing}): si no, no se genera.`);
      const k = [p.salt, p.spacing, p.separation, p.spread_type ?? 'linear'].join('|'), o = salts.get(k);
      if (o) add(f, 'salt', 'warning', `Tiene el mismo «salt» y separación que «${o}»: saldrán en los mismos sitios, una encima de otra.`); else salts.set(k, id);
    }
  }
  for (const [id, { f }] of JIG) if (!inSet.has(id)) add(f, id, 'warning', `Ningún conjunto usa «${id}»: no se generará sola, solo con /place.`);
  for (const [id, { f }] of POOL) if (!poolUsed.has(id)) add(f, id, 'info', `Nada usa el pool «${id}».`);
  // Biomas y dimensiones
  const biomeRef = (f, v) => { if (typeof v === 'string' && !allBiomes.has(v) && !allBiomes.has('minecraft:' + v)) add(f, v, 'error', `No existe el bioma «${v}».${close(v, allBiomes)}`); };
  for (const [id, { f, d }] of BIO) {
    const c = obj(d.components), rep = c['minecraft:replace_biomes'];
    for (const x of arr(rep?.replacements)) { for (const t of arr(x?.targets)) { biomeRef(f, t); if (BIO.has(t)) add(f, t, 'warning', `Sustituye a «${t}», que es un bioma propio: solo se puede sustituir a los de Minecraft.`); } if (!(x?.amount > 0)) add(f, 'amount', 'warning', '«amount» es 0: el bioma no aparecerá.'); }
    if (!rep && !c['minecraft:multinoise_generation_rules'] && !docs.some((q) => q !== f && q.text.includes('"' + id + '"') && /^dimensions\//i.test(q.rel))) add(f, id, 'info', `«${id}» no sustituye a ningún bioma: solo aparecerá si una dimensión lo usa.`);
    if (!arr(c['minecraft:tags']?.tags).length) add(f, '', 'info', 'Sin etiquetas, los filtros por etiqueta no lo encontrarán (criaturas, features y estructuras).');
  }
  for (const f of at('dimensions')) { const go = (o, k) => { if (typeof o === 'string') { if (/^(biome|biomes|identifier_biome|default_biome)$/.test(k)) biomeRef(f, o); } else if (Array.isArray(o)) o.forEach((x) => go(x, k)); else if (o && typeof o === 'object') for (const [a, b] of Object.entries(o)) go(b, a); }; go(f.json, ''); }
  return out;
}
