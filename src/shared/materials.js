/**
 * Qué hace cada material de entidad de Bedrock, deducido de su nombre o del archivo .material del addon.
 * Los materiales del juego no vienen en las librerías oficiales, así que se clasifican por su nombre.
 *   mode: opaque | cut | blend · emissive: '' | 'color' | 'alpha' · add · one (solo la cara de delante) · tint (admite color) · hidden
 */
const GLOW = /^(spider|enderman|phantom|magma_cube|warden|warden_bioluminescent_layer|creaking_eyes|copper_golem_eyes|breeze_eyes|blaze_body|blaze_head|glow_squid|fireball|vex)$/;
const BLEND = /blend|transl|ghost|slime_outer|sulfur_cube_outer|breeze_wind|_beam|^villager_v2_masked$|^zombie_villager_v2_masked$/;
const SOLID = /^(entity|entity_static|entity_nocull|entity_emissive|entity_emissive_nocull|entity_change_color|entity_multitexture|entity_nocull_emissive)$/;

/** Materiales de Minecraft muy usados en addons que ninguna criatura suya nombra directamente. */
export const COMMON = /^(entity|entity_static|entity_nocull|entity_alphatest(_one_sided|_change_color(_glint)?|_glint(_item)?)?|entity_alphablend(_nocull)?|entity_emissive(_alpha(_one_sided)?|_nocull)?|entity_change_color(_glint)?|entity_glint|entity_lead_base|entity_loyalty_rope|entity_multitexture(_\w+)?|entity_dissolve_layer\d|item_in_hand\w*|armor\w*)$/;
export function classify(name) {
  const n = String(name ?? '').toLowerCase().replace(/\.skinning$/, '');
  const m = { mode: 'cut', emissive: '', add: false, one: false, tint: false };
  if (SOLID.test(n)) m.mode = 'opaque';
  if (BLEND.test(n)) m.mode = 'blend';
  if (/additive|charged_creeper|wither_boss_armor|_glint$|enchanted$/.test(n)) { m.add = /additive|charged_creeper|wither_boss_armor/.test(n); if (m.add) m.mode = 'blend'; }
  if (/emissive_alpha/.test(n)) { m.emissive = 'alpha'; if (m.mode !== 'blend') m.mode = 'cut'; } else if (/emissive/.test(n) || GLOW.test(n)) m.emissive = 'color';
  if (/^(entity|entity_static|entity_emissive|entity_change_color|entity_alphablend|entity_multitexture)$/.test(n) || /one_sided|single_sided/.test(n)) m.one = true;
  if (/change_color/.test(n)) m.tint = true;
  return m;
}

/** Lee los archivos .material: Map(nombre → {parent, def}). */
export function readMaterials(list) {
  const out = new Map();
  for (const j of list) for (const [k, def] of Object.entries(j?.materials ?? {})) {
    if (k === 'version' || !def || typeof def !== 'object' || Array.isArray(def)) continue;
    const [name, parent] = k.split(':');
    out.set(name.toLowerCase(), { parent: parent?.toLowerCase() ?? null, def });
  }
  return out;
}

const words = (v) => (Array.isArray(v) ? v : []).map((x) => String(x).toLowerCase());
/** Comportamiento de un material teniendo en cuenta los del addon. */
export function materialOf(name, own = new Map()) {
  const chain = [];
  let n = String(name ?? '').toLowerCase();
  for (const seen = new Set(); own.has(n) && !seen.has(n); n = own.get(n).parent ?? n) { seen.add(n); chain.unshift(own.get(n).def); if (!own.get(n).parent) break; }
  const m = classify(n);
  for (const d of chain) {
    const on = new Set([...words(d.states), ...words(d['+states'])]), off = new Set(words(d['-states']));
    const def = new Set([...words(d.defines), ...words(d['+defines'])]), undef = new Set(words(d['-defines']));
    if (on.has('blending')) m.mode = 'blend';
    if (off.has('blending') && m.mode === 'blend') { m.mode = 'cut'; m.add = false; }
    if (on.has('disableculling')) m.one = false;
    if (off.has('disableculling')) m.one = true;
    if (def.has('alpha_test') && m.mode !== 'blend') m.mode = 'cut';
    if (undef.has('alpha_test') && m.mode === 'cut') m.mode = 'opaque';
    if (def.has('use_emissive')) m.emissive = 'color';
    if (def.has('use_only_emissive')) m.emissive = 'alpha';
    if (undef.has('use_emissive') || undef.has('use_only_emissive')) m.emissive = '';
    if (def.has('use_color_mask') || def.has('use_overlay') === false && def.has('color_based')) m.tint = def.has('use_color_mask') || m.tint;
    if (String(d.blendDst ?? '').toLowerCase() === 'one') { m.add = true; m.mode = 'blend'; }
  }
  return m;
}

/** Color de un controlador de renderizado ({r,g,b,a} con Molang) ya calculado. */
export function colorOf(def, run, base = [0, 0, 0, 0]) {
  if (!def || typeof def !== 'object') return base;
  return ['r', 'g', 'b', 'a'].map((k, i) => { if (def[k] === undefined) return base[i]; const v = +run(def[k], base[i]); return Number.isFinite(v) ? v : base[i]; });
}
/** ¿Coincide un hueso con un patrón como «*» o «leg*»? */
export function matches(pattern, name) {
  const p = String(pattern).toLowerCase(), n = String(name).toLowerCase();
  let i = 0, j = 0, star = -1, from = 0; // sin expresiones regulares: un patrón con muchos «*» no puede bloquear el programa
  while (j < n.length) {
    if (p[i] === '*') { star = i++; from = j; } else if (p[i] === n[j]) { i++; j++; } else if (star >= 0) { i = star + 1; j = ++from; } else return false;
  }
  while (p[i] === '*') i++;
  return i === p.length;
}
