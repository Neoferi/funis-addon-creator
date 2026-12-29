/**
 * Preajustes de «Nuevo archivo». Cada uno describe sus campos y, con los datos escritos,
 * devuelve lo que hay que crear. Aquí no se toca el disco ni la pantalla.
 *
 * build(c) recibe:
 *   ns, id, name, sub ('' o 'carpeta/'), fv (format_version del proyecto), has(kind), files (imágenes y modelos), opt, json (librerías pedidas en lib)
 * y devuelve { write: [[pack, ruta, datos]], merge: [[pack, ruta, base, [[clave, valor]]]], lang: { clave: texto }, open: [pack, ruta] }
 */
import { TEMPLATES } from './filetypes.js';
import { encodePng } from './image.js';
import { pretty, bounds } from './geo.js';
import { forFormat } from './formats.js';
import { BASES, HOLD, buildBase, controller, holdAnims, holdable } from './bases.js';

const js = (o) => JSON.stringify(o, null, '\t') + '\n';
const full = (c) => `${c.ns}:${c.id}`;
/** Nombre corto para texturas: no choca con otros addons. */
const short = (c) => `${c.ns}_${c.id}`;

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;
/** format_version para archivos nuevos: la versión mínima del proyecto, y nunca menos de 1.20.80. */
export function formatVersion(min) {
  const m = VERSION.exec(Array.isArray(min) ? min.join('.') : String(min ?? ''));
  if (!m) return '1.21.40';
  const [a, b, c] = m.slice(1).map(Number), patch = c >= 10 ? Math.floor(c / 10) * 10 : c;
  return a < 1 || (a === 1 && (b < 20 || (b === 20 && patch < 80))) ? '1.20.80' : `${a}.${b}.${patch}`;
}

/** Modelo de partida elegido, con sus colores. Los archivos propios tienen preferencia. */
async function withBase(c, base, id) {
  if (!base || base === 'none' || c.files.model) return c;
  const b = buildBase(base, { id, colors: [].concat(c.opt.colors ?? []), density: Math.max(1, Math.min(4, Math.round(+c.opt.density || 1))) });
  return { ...c, files: { ...c.files, model: b.json, texture: c.files.texture ?? await encodePng(b.img), anims: b.anims, states: b.states } };
}
const baseField = (kind) => ({ key: 'base', type: 'select', label: 'Modelo de partida', value: 'none', options: [['none', 'Ejemplo sencillo'], ...Object.entries(BASES).filter(([, b]) => b.kind === kind).map(([k, b]) => [k, b.label])] });

// ---------- Piezas comunes ----------
const itemAtlas = (c, key, path) => ['RP', 'textures/item_texture.json', { resource_pack_name: c.ns, texture_name: 'atlas.items', texture_data: {} }, [[['texture_data', key], { textures: path }]]];
const terrainAtlas = (c, key, path) => ['RP', 'textures/terrain_texture.json', { resource_pack_name: c.ns, texture_name: 'atlas.terrain', padding: 8, num_mip_levels: 4, texture_data: {} }, [[['texture_data', key], { textures: path }]]];
/** Icono de un ítem: la imagen elegida o, mientras no haya, una de Minecraft. */
function iconOf(c, out, key, file, vanilla) {
  if (!c.has('RP')) return;
  const path = `textures/items/${c.sub}${key}`;
  if (file) out.write.push(['RP', path + '.png', file]);
  out.merge.push(itemAtlas(c, key, file ? path : vanilla));
}
const start = () => ({ write: [], merge: [], lang: {} });

const cubeModel = (id, size, y = 0) => ({ format_version: '1.12.0', 'minecraft:geometry': [{ description: { identifier: id, texture_width: 64, texture_height: 64, visible_bounds_width: 2, visible_bounds_height: 2, visible_bounds_offset: [0, 0.5, 0] }, bones: [{ name: 'body', pivot: [0, 0, 0], cubes: [{ origin: [-size[0] / 2, y, -size[2] / 2], size, uv: [0, 0] }] }] }] });
/** Textura de ejemplo a cuadros, para que lo creado se vea desde el principio. */
function checker(n = 64) {
  const data = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) data.set([...((x >> 2) + (y >> 2)) & 1 ? [92, 132, 214] : [122, 160, 236], 255], (y * n + x) * 4);
  return encodePng({ width: n, height: n, data });
}
/** Modelo elegido. Se le pone un identificador propio para que no choque con otro. */
function modelOf(model, id) {
  if (!Array.isArray(model?.['minecraft:geometry'])) return { id: Object.keys(model ?? {}).find((k) => k.startsWith('geometry.'))?.split(':')[0] ?? id, json: model };
  const json = structuredClone(model);
  json['minecraft:geometry'][0].description.identifier = id;
  return { id, json };
}
/** Comprueba un modelo antes de aceptarlo. Devuelve el problema o null. */
export function checkModel(j) {
  if (j?.meta?.format_version && j.elements) return 'Es un proyecto de Blockbench. Expórtalo como «Bedrock Geometry» (.geo.json).';
  const g = j?.['minecraft:geometry'];
  if (Array.isArray(g) ? g[0]?.description?.identifier : Object.keys(j ?? {}).some((k) => k.startsWith('geometry.'))) return null;
  return 'Ese archivo no es un modelo de Bedrock (.geo.json).';
}

// ---------- Entidades ----------
const TEXTURE = { key: 'texture', type: 'image', label: 'Textura (opcional)' }, MODEL = { key: 'model', type: 'model', label: 'Modelo .geo.json (opcional)' }, EGG = { key: 'egg', type: 'image', label: 'Imagen del huevo generador (opcional)' }, IMAGE = { key: 'texture', type: 'image', label: 'Imagen (opcional)' };
const entityLang = (c, out) => { out.lang[`entity.${full(c)}.name`] = c.name; out.lang[`item.spawn_egg.entity.${full(c)}.name`] = `Generar ${c.name}`; };
function eggOf(c, out, def) {
  if (!c.files.egg) return def;
  const key = short(c) + '_spawn_egg';
  iconOf(c, out, key, c.files.egg);
  return { texture: key, texture_index: 0 };
}
const entity = (c, components) => ({ format_version: c.fv, 'minecraft:entity': { description: { identifier: full(c), is_spawnable: true, is_summonable: true, is_experimental: false }, component_groups: {}, components: forFormat('entity', components, c.fv), events: {} } });
const bpEntity = (c) => ['BP', `entities/${c.sub}${c.id}.json`];
const rpEntity = (c) => ['RP', `entity/${c.sub}${c.id}.entity.json`];

/** Comportamientos completos para empezar. */
const MOVES = {
  none: () => ({}),
  hostile: (c) => ({ ...WALK(c), 'minecraft:type_family': { family: [c.id, 'monster', 'mob'] }, 'minecraft:behavior.nearest_attackable_target': { priority: 2, must_see: true, within_radius: 16, entity_types: [{ filters: { test: 'is_family', subject: 'other', value: 'player' }, max_dist: 16 }] }, 'minecraft:behavior.melee_attack': { priority: 3, speed_multiplier: 1.2 } }),
  calm: (c) => { const { 'minecraft:attack': _a, 'minecraft:behavior.hurt_by_target': _h, 'minecraft:behavior.melee_attack': _m, ...w } = WALK(c); return { ...w, 'minecraft:behavior.panic': { priority: 1, speed_multiplier: 1.4 }, 'minecraft:behavior.tempt': { priority: 3, speed_multiplier: 1.1, items: ['minecraft:wheat'] }, 'minecraft:leashable': {} }; },
  fly: (c) => ({ 'minecraft:type_family': { family: [c.id, 'mob'] }, 'minecraft:health': { value: 8, max: 8 }, 'minecraft:movement': { value: 0.3 }, 'minecraft:flying_speed': { value: 0.3 }, 'minecraft:movement.fly': {}, 'minecraft:can_fly': {}, 'minecraft:navigation.fly': { can_path_over_water: true, can_path_from_air: true }, 'minecraft:jump.static': {}, 'minecraft:physics': { has_gravity: false }, 'minecraft:pushable': { is_pushable: true, is_pushable_by_piston: true }, 'minecraft:collision_box': { width: 0.6, height: 0.7 }, 'minecraft:damage_sensor': { triggers: { cause: 'fall', deals_damage: 'no' } }, 'minecraft:nameable': {}, 'minecraft:behavior.float': { priority: 0 }, 'minecraft:behavior.random_fly': { priority: 2, xz_dist: 10, y_dist: 4, y_offset: 0, can_land_on_trees: true, avoid_damage_blocks: true }, 'minecraft:behavior.look_at_player': { priority: 7, look_distance: 8 } }),
  swim: (c) => ({ 'minecraft:type_family': { family: [c.id, 'aquatic', 'mob'] }, 'minecraft:health': { value: 6, max: 6 }, 'minecraft:movement': { value: 0.12 }, 'minecraft:underwater_movement': { value: 0.12 }, 'minecraft:movement.sway': { sway_amplitude: 0 }, 'minecraft:navigation.swim': { can_path_over_water: false, can_swim: true, can_walk: false }, 'minecraft:jump.static': {}, 'minecraft:physics': { has_gravity: false }, 'minecraft:pushable': { is_pushable: true, is_pushable_by_piston: true }, 'minecraft:collision_box': { width: 0.5, height: 0.5 }, 'minecraft:breathable': { total_supply: 15, suffocate_time: 0, breathes_water: true, breathes_air: false }, 'minecraft:nameable': {}, 'minecraft:behavior.random_swim': { priority: 3, speed_multiplier: 1, xz_dist: 16, y_dist: 4, interval: 0 }, 'minecraft:behavior.avoid_mob_type': { priority: 1, entity_types: [{ filters: { test: 'is_family', subject: 'other', value: 'player' }, max_dist: 6, walk_speed_multiplier: 1.5, sprint_speed_multiplier: 2 }] } }),
};
const BEHAVIOR = { key: 'behavior', type: 'select', label: 'Comportamiento', value: 'none', options: [['none', 'Ninguno'], ['calm', 'Pacífico'], ['hostile', 'Hostil'], ['fly', 'Vuela'], ['swim', 'Nada']] };

async function blankEntity(c0) {
  const c = await withBase(c0, c0.opt.base, short(c0)), out = start();
  out.open = bpEntity(c);
  out.write.push([...out.open, js(entity(c, (MOVES[c.opt.behavior] ?? MOVES.none)(c)))]);
  if (c.has('RP')) {
    const m = modelOf(c.files.model ?? cubeModel('', [8, 8, 8]), `geometry.${short(c)}`), tex = `textures/entity/${c.sub}${c.id}`;
    out.write.push(['RP', `models/entity/${c.sub}${c.id}.geo.json`, pretty(m.json)], ['RP', tex + '.png', c.files.texture ?? await checker()]);
    const st = c.files.states, ctl = st && controller(short(c), st);
    if (c.files.anims) out.write.push(['RP', `animations/${c.sub}${c.id}.animation.json`, pretty(c.files.anims)]);
    if (ctl) out.write.push(['RP', `animation_controllers/${c.sub}${c.id}.animation_controllers.json`, js(ctl)]);
    const moves = st ? { animations: { ...st, ...Object.fromEntries(Object.keys(ctl?.animation_controllers ?? {}).map((k) => ['ctrl_' + k.split('.').pop(), k])) }, scripts: { animate: Object.keys(ctl?.animation_controllers ?? {}).map((k) => 'ctrl_' + k.split('.').pop()) } } : {};
    out.write.push([...rpEntity(c), js({ format_version: '1.10.0', 'minecraft:client_entity': { description: { identifier: full(c), materials: { default: 'entity_alphatest' }, textures: { default: tex }, geometry: { default: m.id }, ...moves, render_controllers: ['controller.render.default'], spawn_egg: eggOf(c, out, { base_color: '#3b6ef5', overlay_color: '#b41cf0' }) } } })]);
  }
  entityLang(c, out);
  return out;
}

/** Cambia el identificador vanilla por el nuevo en todo el archivo (también en crías y apareamiento). */
const rename = (o, from, to) => JSON.parse(JSON.stringify(o, (_k, v) => (v === from ? to : v)));
function clientFrom(c, out, source, from) {
  const j = rename(source, from, full(c)), d = j['minecraft:client_entity'].description;
  if (c.files.texture) {
    const tex = `textures/entity/${c.sub}${c.id}`;
    out.write.push(['RP', tex + '.png', c.files.texture]);
    for (const k of Object.keys(d.textures)) if (!/baby|saddle|armor|collar|glow|mer/i.test(k)) d.textures[k] = tex;
  }
  d.spawn_egg = eggOf(c, out, d.spawn_egg);
  if (!d.spawn_egg) delete d.spawn_egg;
  out.write.push([...rpEntity(c), js(j)]);
}
/** Comportamientos que el juego solo deja tener al aldeano o al creeper auténticos: en una copia dan error y no hacen nada. */
const ONLY = ['minecraft:behavior.make_love', 'minecraft:behavior.receive_love', 'minecraft:behavior.swell'];
const freeCopy = (e) => { for (const c of [e.components, ...Object.values(e.component_groups ?? {})]) for (const k of ONLY) if (c) delete c[k]; };
const B = 'vanilla/behavior_pack/entities/', R = 'vanilla/resource_pack/entity/';
const vanillaMob = (file, label, ic) => ({
  id: 'e_' + file, group: 'entity', label, ic, desc: `Copia de ${label.toLowerCase()} de Minecraft con tu identificador: mismo comportamiento, modelo y animaciones. Cambia lo que quieras a partir de ahí.`, fields: [TEXTURE, EGG], named: true,
  lib: { bp: `${B}${file}.json`, rp: `${R}${file}.entity.json` },
  build(c) {
    const out = start(), src = c.json.bp['minecraft:entity'].description.identifier, j = rename(c.json.bp, src, full(c));
    Object.assign(j['minecraft:entity'].description, { is_spawnable: true, is_summonable: true }); freeCopy(j['minecraft:entity']);
    out.open = bpEntity(c);
    out.write.push([...out.open, js(j)]);
    if (c.has('RP')) clientFrom(c, out, c.json.rp, c.json.rp['minecraft:client_entity'].description.identifier);
    entityLang(c, out);
    return out;
  },
});
const WALK = (c) => ({
  'minecraft:type_family': { family: [c.id, 'mob'] }, 'minecraft:health': { value: 20, max: 20 }, 'minecraft:attack': { damage: 3 }, 'minecraft:movement': { value: 0.25 }, 'minecraft:movement.basic': {}, 'minecraft:navigation.walk': { avoid_water: true, can_open_doors: true }, 'minecraft:jump.static': {},
  'minecraft:physics': {}, 'minecraft:pushable': { is_pushable: true, is_pushable_by_piston: true }, 'minecraft:collision_box': { width: 0.6, height: 1.9 }, 'minecraft:can_climb': {}, 'minecraft:breathable': { total_supply: 15, suffocate_time: 0 }, 'minecraft:nameable': {},
  'minecraft:behavior.float': { priority: 0 }, 'minecraft:behavior.hurt_by_target': { priority: 1 }, 'minecraft:behavior.melee_attack': { priority: 2, speed_multiplier: 1.2 }, 'minecraft:behavior.random_stroll': { priority: 6 }, 'minecraft:behavior.look_at_player': { priority: 7, look_distance: 8 }, 'minecraft:behavior.random_look_around': { priority: 8 },
});

// ---------- Ítems ----------
const CATEGORY = (value) => ({ key: 'category', type: 'select', label: 'Categoría del inventario creativo', value, options: [['nature', 'Naturaleza'], ['construction', 'Construcción'], ['equipment', 'Equipo'], ['items', 'Ítems'], ['none', 'Oculto']] });
const itemJson = (c, id, icon, components, category = c.opt.category) => ({ format_version: c.fv, 'minecraft:item': { description: { identifier: id, menu_category: { category } }, components: { 'minecraft:icon': icon, ...components } } });
const item = (id, label, ic, desc, category, vanilla, components, fields = []) => ({
  id: 'i_' + id, group: 'item', label, ic, desc, fields: [IMAGE, ...fields, CATEGORY(category)], named: true,
  build(c) {
    const out = start();
    out.open = ['BP', `items/${c.sub}${c.id}.json`];
    out.write.push([...out.open, js(itemJson(c, full(c), short(c), components(c)))]);
    iconOf(c, out, short(c), c.files.texture, 'textures/items/' + vanilla);
    out.lang[`item.${full(c)}`] = c.name;
    return out;
  },
});
const N = (key, label, value, step = 1) => ({ key, type: 'number', label, value, step, min: 0 });
const tool = (id, label, tag, slot, damage, desc, ic) => item(id, label, ic, desc, 'equipment', 'iron_' + id, (c) => ({
  'minecraft:max_stack_size': 1, 'minecraft:hand_equipped': true, 'minecraft:damage': Math.round(c.opt.damage), 'minecraft:durability': { max_durability: Math.max(1, Math.round(c.opt.durability)) },
  'minecraft:enchantable': { slot, value: 14 }, ...(id === 'sword' ? { 'minecraft:can_destroy_in_creative': false } : {}),
  'minecraft:digger': { use_efficiency: true, destroy_speeds: [...(id === 'sword' ? [{ block: 'minecraft:web', speed: 15 }] : []), { block: { tags: `query.any_tag('minecraft:is_${id}_item_destructible')` }, speed: Math.round(c.opt.speed) }] },
  'minecraft:tags': { tags: ['minecraft:is_' + tag, 'minecraft:is_tool', 'minecraft:iron_tier'] },
  'minecraft:repairable': { repair_items: [{ items: ['minecraft:iron_ingot'], repair_amount: 'query.max_durability * 0.25' }] },
}), [N('damage', 'Daño', damage), N('durability', 'Durabilidad', 250), N('speed', 'Velocidad al picar', id === 'sword' ? 2 : 6)]);

const ARMOR = [['helmet', 'Casco', 'head', 2, 165, 1, 'armor_head', 'helmet_layer_visible'], ['chestplate', 'Pechera', 'chest', 6, 240, 1, 'armor_torso', 'chest_layer_visible'], ['leggings', 'Pantalones', 'legs', 5, 225, 2, 'armor_legs', 'leg_layer_visible'], ['boots', 'Botas', 'feet', 2, 195, 1, 'armor_feet', 'boot_layer_visible']];

// ---------- Bloques ----------
const blockJson = (c, components) => ({ format_version: c.fv, 'minecraft:block': { description: { identifier: full(c) }, components: forFormat('block', components, c.fv) } });
function blockTexture(c, out, vanilla, entry = true) {
  if (!c.has('RP')) return;
  const path = `textures/blocks/${c.sub}${c.id}`;
  if (c.files.texture) out.write.push(['RP', path + '.png', c.files.texture]);
  out.merge.push(terrainAtlas(c, short(c), c.files.texture ? path : vanilla));
  if (entry) out.merge.push(['RP', 'blocks.json', { format_version: '1.21.40' }, [[[full(c)], { textures: short(c), sound: 'stone' }]]]);
}
/** Caja de choque y de selección ajustadas al modelo, dentro de lo que admite un bloque. */
function blockBoxes(json) {
  const g = json?.['minecraft:geometry']?.[0], b = g && bounds(g);
  if (!b) return {};
  const lo = b.min.map((v, i) => Math.max(i === 1 ? 0 : -8, Math.floor(v))), hi = b.max.map((v, i) => Math.min(i === 1 ? 16 : 8, Math.ceil(v))), size = hi.map((v, i) => v - lo[i]);
  if (size.some((v) => v < 1) || (size.every((v) => v === 16))) return {};
  return { 'minecraft:collision_box': { origin: lo, size }, 'minecraft:selection_box': { origin: lo, size } };
}
const block = (c, components) => { const out = start(); out.open = ['BP', `blocks/${c.sub}${c.id}.json`]; out.write.push([...out.open, js(blockJson(c, components))]); out.lang[`tile.${full(c)}.name`] = c.name; return out; };
const MINE = { 'minecraft:destructible_by_mining': { seconds_to_destroy: 3 }, 'minecraft:destructible_by_explosion': { explosion_resistance: 3 } };

// ---------- Archivos sueltos ----------
const ICONS = { entity: 'person', item: 'spark', block: 'cube', biome: 'globe', particle: 'spark', fog: 'fill', camera: 'camera', script: 'code', function: 'code', settings: 'sun', animation: 'play', ui: 'rect', recipe: 'book', loot: 'folder' };
const file = (t) => ({
  id: 'f_' + t.id, group: 'file', label: t.label, ic: t.ic ?? ICONS[Object.keys(ICONS).find((k) => t.id.includes(k))] ?? 'file', pack: t.pack, desc: t.desc ?? '', fields: [], type: t.id, wizard: t.wizard, noNs: !t.lib && !(typeof t.body === 'string' && t.body.includes('{ns}')), fixed: t.fixed,
  lib: t.lib ? { src: t.lib } : undefined, folder: t.path.split('/').slice(0, -1).join('/'),
  build(c) {
    const path = t.path.replaceAll('{ns}', c.ns).replaceAll('{id}', c.id).replace(/[^/]*$/, (n) => (t.fixed ? '' : c.sub) + n);
    let body;
    if (t.lib) { const j = structuredClone(c.json.src); Object.values(j).find((x) => x?.description).description.identifier = full(c); body = js(j); }
    else body = t.body.replaceAll('{ns}', c.ns).replaceAll('{id}', c.id).replaceAll('{fv}', c.fv).replaceAll('{name}', c.name);
    return { ...start(), write: [[t.pack, path, body]], open: [t.pack, path] };
  },
});

export const GROUPS = [['entity', 'Entidad'], ['item', 'Ítem'], ['block', 'Bloque'], ['file', 'Archivos sueltos']];
export const PRESETS = [
  { id: 'e_blank', group: 'entity', label: 'Entidad en blanco', ic: 'person', desc: 'Una entidad básica, sin comportamiento. Si no eliges textura o modelo se crea uno de ejemplo.', fields: [TEXTURE, MODEL, EGG, baseField('entity'), BEHAVIOR], named: true, build: blankEntity },
  {
    id: 'e_humanoid', group: 'entity', label: 'Humanoide', ic: 'person', desc: 'Camina, mira al jugador y se defiende. Usa el modelo y las animaciones del zombi.', fields: [TEXTURE, EGG], named: true, lib: { rp: R + 'zombie.entity.json' },
    build(c) { const out = start(); out.open = bpEntity(c); out.write.push([...out.open, js(entity(c, WALK(c)))]); if (c.has('RP')) clientFrom(c, out, c.json.rp, 'minecraft:zombie'); entityLang(c, out); return out; },
  },
  ...[['bee', 'Abeja'], ['enderman', 'Enderman'], ['villager_v2', 'Aldeano'], ['spider', 'Araña'], ['blaze', 'Blaze'], ['goat', 'Cabra'], ['pig', 'Cerdo'], ['creeper', 'Creeper'], ['dolphin', 'Delfín'], ['skeleton', 'Esqueleto'], ['cat', 'Gato'], ['ghast', 'Ghast'], ['chicken', 'Gallina'], ['iron_golem', 'Gólem de hierro'], ['wolf', 'Lobo'], ['bat', 'Murciélago'], ['sheep', 'Oveja'], ['panda', 'Panda'], ['tropicalfish', 'Pez tropical'], ['frog', 'Rana'], ['slime', 'Slime'], ['cow', 'Vaca'], ['zombie', 'Zombi'], ['zombie_pigman', 'Piglin zombificado'], ['fox', 'Zorro']].sort((a, b) => a[1].localeCompare(b[1], 'es')).map(([f, l]) => vanillaMob(f, l, 'person')),

  item('blank', 'Ítem en blanco', 'spark', 'Un ítem básico con su icono.', 'nature', 'stick', () => ({})),
  {
    id: 'i_model', group: 'item', label: 'Ítem con modelo 3D', ic: 'model', desc: 'Se ve en 3D en la mano, en primera y tercera persona. El icono del inventario es una imagen aparte.', named: true,
    fields: [{ key: 'icon', type: 'image', label: 'Icono del inventario (opcional)' }, { key: 'texture', type: 'image', label: 'Textura del modelo (opcional)' }, MODEL, { ...baseField('item'), value: 'sword' }, N('damage', 'Daño', 5), CATEGORY('equipment')],
    async build(c0) {
      const own = !!c0.files.model, c = await withBase(c0, own ? null : c0.opt.base === 'none' || !c0.opt.base ? 'sword' : c0.opt.base, short(c0)), out = start(), id = short(c);
      out.open = ['BP', `items/${c.sub}${c.id}.json`];
      out.write.push([...out.open, js(itemJson(c, full(c), id, { 'minecraft:max_stack_size': 1, 'minecraft:hand_equipped': true, ...(+c.opt.damage ? { 'minecraft:damage': Math.round(c.opt.damage) } : {}) }))]);
      if (c.has('RP')) {
        const m = modelOf(structuredClone(c.files.model), 'geometry.' + id), g = m.json['minecraft:geometry']?.[0];
        if (!g) throw new Error('Ese modelo usa un formato antiguo. Ábrelo en el editor 3D y guárdalo antes.');
        const bone = holdable(g), tex = `textures/entity/${c.sub}${c.id}`;
        out.write.push(['RP', `models/entity/${c.sub}${c.id}.geo.json`, pretty(m.json)], ['RP', tex + '.png', c.files.texture ?? await checker()], ['RP', `animations/${c.sub}${c.id}.animation.json`, pretty(holdAnims(id, bone))]);
        out.write.push(['RP', `attachables/${c.sub}${c.id}.json`, js({ format_version: '1.10.0', 'minecraft:attachable': { description: { identifier: full(c), materials: { default: 'entity_alphatest', enchanted: 'entity_alphatest_glint' }, textures: { default: tex, enchanted: 'textures/misc/enchanted_item_glint' }, geometry: { default: m.id }, animations: { first_person: `animation.${id}.hold_first_person`, third_person: `animation.${id}.hold_third_person` }, scripts: { animate: [{ first_person: 'context.is_first_person == 1.0' }, { third_person: 'context.is_first_person == 0.0' }] }, render_controllers: ['controller.render.item_default'] } } })]);
      }
      iconOf(c, out, id, c.files.icon, 'textures/items/' + (own ? 'iron_sword' : { staff: 'blaze_rod', axe: 'iron_axe' }[c0.opt.base] ?? 'iron_sword'));
      out.lang[`item.${full(c)}`] = c.name;
      return out;
    },
  },
  {
    id: 'i_armor', group: 'item', label: 'Armadura', ic: 'person', desc: 'Casco, pechera, pantalones y botas. Sin imágenes usa las de hierro.', named: true,
    fields: [...ARMOR.map(([k, l]) => ({ key: k, type: 'image', label: `Icono: ${l.toLowerCase()} (opcional)` })), { key: 'layer1', type: 'image', label: 'Textura puesta, capa 1 (opcional)' }, { key: 'layer2', type: 'image', label: 'Textura puesta, capa 2: pantalones (opcional)' }],
    build(c) {
      const out = start(), layer = {};
      if (c.has('RP')) for (const n of [1, 2]) { layer[n] = c.files['layer' + n] ? `textures/models/armor/${short(c)}_${n}` : 'textures/models/armor/iron_' + n; if (c.files['layer' + n]) out.write.push(['RP', layer[n] + '.png', c.files['layer' + n]]); }
      for (const [k, label, slot, protection, durability, n, enchant, hide] of ARMOR) {
        const id = `${full(c)}_${k}`, key = `${short(c)}_${k}`;
        out.write.push(['BP', `items/${c.sub}${c.id}_${k}.json`, js(itemJson(c, id, key, { 'minecraft:max_stack_size': 1, 'minecraft:wearable': { slot: 'slot.armor.' + slot, protection }, 'minecraft:durability': { max_durability: durability }, 'minecraft:enchantable': { slot: enchant, value: 9 }, 'minecraft:repairable': { repair_items: [{ items: ['minecraft:iron_ingot'], repair_amount: 'query.max_durability * 0.25' }] } }, 'equipment'))]);
        iconOf(c, out, key, c.files[k], 'textures/items/iron_' + k);
        if (c.has('RP')) out.write.push(['RP', `attachables/${c.sub}${c.id}_${k}.json`, js({ format_version: '1.8.0', 'minecraft:attachable': { description: { identifier: id, materials: { default: 'armor', enchanted: 'armor_enchanted' }, textures: { default: layer[n], enchanted: 'textures/misc/enchanted_actor_glint' }, geometry: { default: 'geometry.humanoid.armor.' + k }, scripts: { parent_setup: `variable.${hide} = 0.0;` }, render_controllers: ['controller.render.armor'] } } })]);
        out.lang[`item.${id}`] = `${label} de ${c.name}`;
      }
      out.open = ['BP', `items/${c.sub}${c.id}_helmet.json`];
      return out;
    },
  },
  tool('axe', 'Hacha', 'axe', 'axe', 5, 'Corta madera más rápido.', 'pick'),
  item('food', 'Comida', 'bucket', 'Se puede comer y quita hambre.', 'nature', 'apple', (c) => ({ 'minecraft:food': { nutrition: Math.round(c.opt.nutrition), saturation_modifier: c.opt.saturation, can_always_eat: false }, 'minecraft:use_animation': 'eat', 'minecraft:use_modifiers': { use_duration: 1.6, movement_modifier: 0.35 } }), [N('nutrition', 'Hambre que quita (2 = un muslo)', 4), N('saturation', 'Saturación', 0.6, 0.1)]),
  tool('hoe', 'Azada', 'hoe', 'hoe', 3, 'Quita hojas y cultivos más rápido. Para arar la tierra necesita un script.', 'pick'),
  tool('pickaxe', 'Pico', 'pickaxe', 'pickaxe', 4, 'Pica piedra y minerales más rápido.', 'pick'),
  tool('shovel', 'Pala', 'shovel', 'shovel', 3, 'Cava tierra y arena más rápido.', 'pick'),
  tool('sword', 'Espada', 'sword', 'sword', 6, 'Arma cuerpo a cuerpo.', 'spark'),
  {
    ...item('throwable', 'Arrojadizo', 'spark', '', 'equipment', 'snowball', () => ({})), desc: 'Se lanza como una bola de nieve. Crea también la entidad del proyectil.', fields: [IMAGE, N('damage', 'Daño al golpear', 4), CATEGORY('equipment')],
    build(c) {
      const out = start(), id = full(c) + '_projectile', tex = c.files.texture && c.has('RP') ? `textures/items/${c.sub}${short(c)}` : 'textures/items/snowball';
      out.open = ['BP', `items/${c.sub}${c.id}.json`];
      out.write.push([...out.open, js(itemJson(c, full(c), short(c), { 'minecraft:max_stack_size': 16, 'minecraft:throwable': { do_swing_animation: true, launch_power_scale: 1, max_launch_power: 1.5 }, 'minecraft:projectile': { projectile_entity: id, minimum_critical_power: 1 } }))]);
      out.write.push(['BP', `entities/${c.sub}${c.id}_projectile.json`, js({ format_version: c.fv, 'minecraft:entity': { description: { identifier: id, is_spawnable: false, is_summonable: true }, components: forFormat('entity', { 'minecraft:type_family': { family: ['projectile'] }, 'minecraft:collision_box': { width: 0.25, height: 0.25 }, 'minecraft:physics': {}, 'minecraft:projectile': { anchor: 'eye_height', offset: [0, -0.1, 0], power: 1.5, gravity: 0.03, on_hit: { impact_damage: { damage: Math.round(c.opt.damage), knockback: true }, remove_on_hit: {} } }, 'minecraft:pushable': { is_pushable: false, is_pushable_by_piston: true } }, c.fv) } })]);
      if (c.has('RP')) out.write.push(['RP', `entity/${c.sub}${c.id}_projectile.entity.json`, js({ format_version: '1.10.0', 'minecraft:client_entity': { description: { identifier: id, materials: { default: 'snowball' }, textures: { default: tex }, geometry: { default: 'geometry.item_sprite' }, render_controllers: ['controller.render.item_sprite'], animations: { flying: 'animation.actor.billboard' }, scripts: { animate: ['flying'] } } } })]);
      iconOf(c, out, short(c), c.files.texture, 'textures/items/snowball');
      out.lang[`item.${full(c)}`] = c.name; out.lang[`entity.${id}.name`] = c.name;
      return out;
    },
  },

  { id: 'b_blank', group: 'block', label: 'Bloque en blanco', ic: 'cube', desc: 'Un cubo con la misma textura en todas las caras. Sin imagen usa la de piedra.', fields: [IMAGE], named: true, build(c) { const out = block(c, {}); blockTexture(c, out, 'textures/blocks/stone'); return out; } },
  {
    id: 'b_geometry', group: 'block', label: 'Bloque con modelo', ic: 'cube', desc: 'Usa un modelo 3D propio. Si no eliges uno se crea un ejemplo.', fields: [IMAGE, MODEL, baseField('block'), N('light', 'Luz que emite (0 a 15)', 0)], named: true,
    async build(c0) {
      const c = await withBase(c0, c0.opt.base, short(c0)), m = modelOf(c.files.model ?? cubeModel('', [12, 8, 12]), `geometry.${short(c)}`), out = block(c, { 'minecraft:geometry': m.id, 'minecraft:material_instances': { '*': { texture: short(c), render_method: 'alpha_test' } }, 'minecraft:light_dampening': 0, ...(+c.opt.light ? { 'minecraft:light_emission': Math.min(15, Math.round(c.opt.light)) } : {}), ...blockBoxes(m.json), 'minecraft:destructible_by_mining': { seconds_to_destroy: 1 } });
      if (c.has('RP')) out.write.push(['RP', `models/blocks/${c.sub}${c.id}.geo.json`, pretty(m.json)]);
      blockTexture(c, out, 'textures/blocks/stone', false);
      return out;
    },
  },
  {
    id: 'b_ore', group: 'block', label: 'Mineral', ic: 'cube', desc: 'Un bloque que además aparece bajo tierra al generar el mundo. Sin imagen usa la del mineral de hierro.', named: true,
    fields: [IMAGE, N('size', 'Bloques por veta', 8), N('tries', 'Vetas por chunk', 10), { ...N('min', 'Altura mínima', -32), min: -64 }, { ...N('max', 'Altura máxima', 48), min: -64 }],
    build(c) {
      const out = block(c, MINE), f = `${c.ns}:${c.id}_ore_feature`, r = `${c.ns}:${c.id}_ore_rule`, y = [c.opt.min, c.opt.max].map(Math.round).sort((a, b) => a - b);
      blockTexture(c, out, 'textures/blocks/iron_ore');
      out.write.push(['BP', `features/${c.id}_ore_feature.json`, js({ format_version: '1.13.0', 'minecraft:ore_feature': { description: { identifier: f }, count: Math.max(1, Math.round(c.opt.size)), replace_rules: [{ places_block: full(c), may_replace: ['minecraft:stone', 'minecraft:deepslate', 'minecraft:andesite', 'minecraft:diorite', 'minecraft:granite', 'minecraft:tuff'] }] } })]);
      out.write.push(['BP', `feature_rules/${c.id}_ore_rule.json`, js({ format_version: '1.13.0', 'minecraft:feature_rules': { description: { identifier: r, places_feature: f }, conditions: { placement_pass: 'underground_pass', 'minecraft:biome_filter': [{ test: 'has_biome_tag', operator: '==', value: 'overworld' }] }, distribution: { iterations: Math.max(1, Math.round(c.opt.tries)), coordinate_eval_order: 'zyx', x: { distribution: 'uniform', extent: [0, 16] }, y: { distribution: 'uniform', extent: y }, z: { distribution: 'uniform', extent: [0, 16] } } } })]);
      return out;
    },
  },
  ...TEMPLATES.map(file).sort((a, b) => a.label.localeCompare(b.label, 'es')),
];

/** Agrupa los cambios que van al mismo archivo. */
export function plan(out) {
  const merge = new Map();
  for (const [pack, path, base, edits] of out.merge) { const k = pack + '/' + path, m = merge.get(k) ?? { pack, path, base, edits: [] }; m.edits.push(...edits); merge.set(k, m); }
  return { write: out.write.map(([pack, path, data]) => ({ pack, path, data })), merge: [...merge.values()], lang: out.lang, open: out.open };
}

/** Añade traducciones a un .lang sin cambiar las que ya existan ni el resto del archivo. */
export function addLang(text, entries) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n', has = new Set(text.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.split('=')[0].trim()));
  const add = Object.entries(entries).filter(([k]) => !has.has(k)).map(([k, v]) => `${k}=${v}`);
  return add.length ? text + (text && !text.endsWith('\n') ? eol : '') + add.join(eol) + eol : text;
}
