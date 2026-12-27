/**
 * Extrae de cada archivo los identificadores que otros archivos pueden referenciar.
 * Con ellos el autocompletado propone cosas del propio addon (geometrías, texturas,
 * animaciones, tablas de botín…) además de las vanilla.
 */
import { parseJsonc } from './jsonc.js';

const keys = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o) : []);
const noExt = (p) => p.replace(/\.[^./]+$/, '');

/** Categoría del archivo dentro de su pack: primera carpeta o nombre si está en la raíz. */
export function indexable(kind, rel) {
  if (/^subpacks\//.test(rel)) return false;
  if (/\.(png|tga|jpe?g|mcfunction|mcstructure|ogg|wav|fsb)$/i.test(rel)) return true;
  if (/\.lang$/i.test(rel)) return kind === 'RP' && /en_US\.lang$/i.test(rel);
  return /\.(json|material)$/i.test(rel);
}

/** ¿Hace falta leer el contenido, o basta con la ruta? */
export const needsContent = (rel) => /\.(json|material|lang)$/i.test(rel) && !/^(loot_tables|trading|ui|dialogue)\//.test(rel);

/** @returns {[string,string][]} pares [lista, identificador] */
export function indexFile(kind, rel, text) {
  const out = [];
  const add = (list, id) => { if (typeof id === 'string' && id && id.length < 300) out.push([list, id]); };
  const top = rel.includes('/') ? rel.split('/')[0] : '';
  const lower = rel.toLowerCase();

  if (/\.(png|tga|jpe?g)$/.test(lower)) { if (kind === 'RP') add('texture', noExt(rel)); return out; }
  if (/\.(ogg|wav|fsb)$/.test(lower)) { if (kind === 'RP') add('soundFile', noExt(rel)); return out; }
  if (lower.endsWith('.mcfunction')) { if (top === 'functions') add('function', noExt(rel.slice(10))); return out; }
  if (lower.endsWith('.mcstructure')) {
    if (top === 'structures') {
      const p = noExt(rel.slice(11)).split('/');
      add('structure', p.length > 1 ? p[0] + ':' + p.slice(1).join('/') : 'mystructure:' + p[0]);
    }
    return out;
  }
  if (lower.endsWith('.lang')) {
    for (const l of (text ?? '').split(/\r?\n/)) { const i = l.indexOf('='); if (i > 0 && l[0] !== '#') add('lang', l.slice(0, i)); }
    return out;
  }
  if (top === 'loot_tables') { add('lootTable', rel); return out; }
  if (top === 'trading') { add('tradeTable', rel); return out; }
  if (text == null) return out;

  let j;
  try { j = parseJsonc(text); } catch { return out; }
  if (!j || typeof j !== 'object') return out;

  if (kind === 'BP') {
    const e = j['minecraft:entity'];
    if (e && top === 'entities') {
      add('entity', e.description?.identifier);
      for (const p of keys(e.description?.properties)) add('property', p);
      for (const ev of keys(e.events)) add('event', ev);
      for (const c of [e.components, ...Object.values(e.component_groups ?? {})]) {
        const f = c?.['minecraft:type_family']?.family;
        if (Array.isArray(f)) f.forEach((x) => add('family', x));
      }
    }
    if (top === 'items') add('item', j['minecraft:item']?.description?.identifier);
    if (top === 'blocks') {
      const b = j['minecraft:block'];
      add('block', b?.description?.identifier);
      for (const s of [...keys(b?.description?.states), ...keys(b?.description?.properties)]) add('blockState', s);
    }
    if (top === 'biomes') add('biome', j['minecraft:biome']?.description?.identifier);
    if (top === 'recipes') for (const v of Object.values(j)) add('recipe', v?.description?.identifier);
    if (top === 'features') for (const v of Object.values(j)) add('feature', v?.description?.identifier);
    if (top === 'feature_rules') add('featureRule', j['minecraft:feature_rules']?.description?.identifier);
    if (top === 'animations') keys(j.animations).forEach((x) => add('bpAnimation', x));
    if (top === 'animation_controllers') keys(j.animation_controllers).forEach((x) => add('bpAnimation', x));
    if (top === 'cameras') add('camera', j['minecraft:camera_preset']?.identifier);
    return out;
  }

  if (top === 'entity') add('clientEntity', j['minecraft:client_entity']?.description?.identifier);
  if (top === 'attachables') add('attachable', j['minecraft:attachable']?.description?.identifier);
  if (top === 'animations') keys(j.animations).forEach((x) => add('animation', x));
  if (top === 'animation_controllers') keys(j.animation_controllers).forEach((x) => add('animationController', x));
  if (top === 'render_controllers') keys(j.render_controllers).forEach((x) => add('renderController', x));
  if (top === 'particles') add('particle', j.particle_effect?.description?.identifier);
  if (top === 'fogs') add('fog', j['minecraft:fog_settings']?.description?.identifier);
  if (top === 'models') {
    if (Array.isArray(j['minecraft:geometry'])) for (const g of j['minecraft:geometry']) add('geometry', g?.description?.identifier);
    for (const k of keys(j)) if (k.startsWith('geometry.')) add('geometry', k.split(':')[0]);
  }
  if (top === 'materials') for (const k of keys(j.materials ?? j)) if (k !== 'version') add('material', k.split(':')[0]);
  if (lower === 'sounds/sound_definitions.json') keys(j.sound_definitions ?? j).filter((k) => k !== 'format_version').forEach((x) => add('sound', x));
  if (lower === 'textures/item_texture.json') keys(j.texture_data).forEach((x) => add('itemTexture', x));
  if (lower === 'textures/terrain_texture.json') keys(j.texture_data).forEach((x) => add('terrainTexture', x));
  return out;
}

/** Listas que cambian cuando un archivo pasa de definir `before` a definir `after`. */
export function touched(before = [], after = []) {
  const key = (e) => e.join('|'), a = new Set(before.map(key)), b = new Set(after.map(key));
  return new Set([...before.filter((e) => !b.has(key(e))), ...after.filter((e) => !a.has(key(e)))].map((e) => e[0]));
}

/** Une varios índices por archivo en { lista: { id: [pack, ruta] } }. only: solo esas listas, aunque queden vacías. */
export function mergeIndex(sources, only = null) {
  const lists = Object.fromEntries([...(only ?? [])].map((l) => [l, new Map()]));
  for (const [pack, files] of sources) for (const [rel, entries] of files) for (const [list, id] of entries) {
    if (only && !only.has(list)) continue;
    const l = (lists[list] ??= new Map());
    if (!l.has(id)) l.set(id, [pack, rel]);
  }
  return Object.fromEntries(Object.entries(lists).map(([k, m]) => [k, [...m]]));
}
