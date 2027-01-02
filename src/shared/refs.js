/**
 * Referencias entre archivos: qué lista de identificadores corresponde a cada lugar de un JSON.
 * [tipos, expresión sobre la ruta JSON, listas, opciones]
 * «local:x» son nombres definidos en el propio archivo.
 * check: avisa si el identificador no existe en el addon ni en vanilla.
 */
const R = (types, re, lists, o = {}) => ({ types: types.split(' '), re: new RegExp(re), lists: lists.split(' '), ...o });

export const REFS = [
  // Entidades de comportamiento
  R('bp_entity', '/(add|remove)/component_groups/\\d+$', 'local:groups', { check: true }),
  R('bp_entity', '^/minecraft:entity/(components|component_groups)/.*/event$', 'local:events event'),
  R('bp_entity', '^/minecraft:entity/events/.*/(trigger|trigger/event)$', 'local:events event'),
  R('bp_entity', '/minecraft:(loot|equipment)/table$', 'lootTable', { check: true }),
  R('bp_entity', '/loot_table$|/loot/table$|/interact/.*/table$', 'lootTable'),
  R('bp_entity', '/minecraft:(economy_)?trade_table/table$', 'tradeTable', { check: true }),
  R('bp_entity', '/minecraft:type_family/family/\\d+$', 'family'),
  R('bp_entity', '/description/animations/[^/]+$', 'bpAnimation', { check: true }),
  R('bp_entity', '/description/scripts/animate/\\d+$', 'local:animations', { check: true }),
  R('bp_entity', '/(entity_type|entity_types|spawn_entity|into|transform_to_entity|entity_definition)(/\\d+)?$', 'entity'),
  R('bp_entity', '/(item|items|control_items|interact_items|breed_items|feed_items|tame_items|taming_item|spawn_item|transform_to_item|tempt_items|food_items|trade_items|aux_items|accepted_items|allowed_items|item_name)(/\\d+)?$', 'item'),
  R('bp_entity', '/(block|blocks|target_blocks|block_type|block_types|break_blocks|breakable_blocks|avoid_blocks|preferred_path_blocks|name)(/\\d+)?$', 'block', { only: /(blocks?|target_blocks|block_types?|avoid_block|preferred_path|breakable_blocks)\// }),
  R('bp_spawn', '/description/identifier$', 'entity', { check: true }),
  R('bp_spawn', '/minecraft:spawns_on_block_filter.*|/minecraft:spawns_on_block_prevented_filter.*', 'block'),
  // Ítems y bloques
  R('bp_item', '/minecraft:icon(/texture|/textures/[^/]+)?$', 'itemTexture', { check: true }),
  R('bp_item', '/minecraft:block_placer/block$|/use_on/\\d+$', 'block'),
  R('bp_item', '/minecraft:entity_placer/entity$|/minecraft:projectile/projectile_entity$', 'entity'),
  R('bp_item', '/repair_items/\\d+/items/\\d+$|/ammunition/\\d+/item$|/using_converts_to$', 'item'),
  R('bp_block', '/minecraft:material_instances/[^/]+/texture$', 'terrainTexture', { check: true }),
  R('bp_block', '/minecraft:geometry(/identifier)?$|/minecraft:item_visual/geometry(/identifier)?$', 'geometry', { check: true }),
  R('bp_block', '/minecraft:loot$', 'lootTable', { check: true }),
  // Botín, recetas, comercio
  R('bp_loot', '/entries/\\d+/name$', 'item lootTable'),
  R('bp_recipe', '/(item|input|output|reagent|ingredients/\\d+|result|unlock/\\d+/item)$', 'item'),
  R('bp_trading', '/(wants|gives)/.*item(/\\d+)?$|/choice/\\d+/item$', 'item'),
  // Generación de mundo
  R('bp_feature', '/(places_feature|feature_to_snap|vegetation_feature|features/\\d+(/\\d+)?)$', 'feature'),
  R('bp_feature_rule', '/description/places_feature$', 'feature', { check: true }),
  R('bp_feature', '/structure_name$', 'structure', { check: true }),
  R('bp_feature', '/(places_block|may_replace|may_attach_to|may_place_on|fill_with|trunk_block|leaf_block|block|name|contents|edge_block|replaceable_blocks|ground_block)(/|$)', 'block'),
  R('bp_pool', '/location$', 'structure'),
  R('bp_tick', '/values/\\d+$', 'function', { check: true }),
  // Controladores
  R('bp_controller rp_controller', '/initial_state$', 'local:states', { check: true }),
  R('bp_controller rp_controller', '/transitions/\\d+/[^/]+$', 'local:states', { key: true }),
  R('bp_controller', '/states/[^/]+/animations/\\d+$', 'bpAnimation'),
  R('rp_controller', '/particle_effects/\\d+/effect$', 'local:none'),
  // Entidades de cliente y attachables
  R('rp_entity', '/description/identifier$', 'entity', { check: true }),
  R('rp_attachable', '/description/(identifier|item/[^/]+)$', 'item'),
  R('rp_entity rp_attachable', '/description/materials/[^/]+$', 'material'),
  R('rp_entity rp_attachable', '/description/textures/[^/]+$', 'texture', { check: true }),
  R('rp_entity rp_attachable', '/description/geometry/[^/]+$', 'geometry', { check: true }),
  R('rp_entity rp_attachable', '/description/animations/[^/]+$', 'animation animationController', { check: true }),
  R('rp_entity rp_attachable', '/description/animation_controllers/\\d+(/[^/]+)?$', 'animationController', { check: true }),
  R('rp_entity rp_attachable', '/description/render_controllers/\\d+$', 'renderController', { check: true }),
  R('rp_entity rp_attachable', '/description/particle_effects/[^/]+$', 'particle', { check: true }),
  R('rp_entity rp_attachable', '/description/sound_effects/[^/]+$', 'sound', { check: true }),
  R('rp_entity', '/description/spawn_egg/texture$', 'itemTexture', { check: true }),
  R('rp_entity rp_attachable', '/description/scripts/animate/\\d+$', 'local:animations', { check: true }),
  // Texturas, sonidos, niebla
  R('rp_particle', '/basic_render_parameters/texture$', 'texture', { check: true }),
  R('rp_item_texture rp_terrain_texture', '^/texture_data/[^/]+/textures(/\\d+)?(/path)?(/variations/\\d+/path)?$', 'texture', { check: true }),
  R('rp_flipbook', '/flipbook_texture$', 'texture', { check: true }),
  R('rp_flipbook', '/atlas_tile$', 'terrainTexture', { check: true }),
  R('rp_textures_list', '^/\\d+$', 'texture'),
  R('rp_blocks', '^/[^/]+/(textures|carried_textures)(/[^/]+)?$', 'terrainTexture', { check: true }),
  R('rp_blocks', '^/[^/]+$', 'block', { key: true }),
  R('rp_sound_definitions', '/sounds/\\d+(/name)?$', 'soundFile', { check: true }),
  R('rp_sounds', '/sound$|/events/[^/]+$', 'sound'),
  R('rp_music', '/event_name$', 'sound'),
  R('rp_biomes_client rp_biome', '/fog_identifier$|/fog_ids_to_remove.*$', 'fog'),
];

/** Busca la regla de una posición. key indica si el cursor está en el nombre de la propiedad. */
export function refFor(type, path, key) {
  return REFS.find((r) => r.types.includes(type) && !!r.key === key && r.re.test(path) && (!r.only || r.only.test(path))) ?? null;
}

/** Listas que salen del pack de recursos. Las demás son del de comportamiento. */
const FROM_RP = new Set(['geometry', 'texture', 'particle', 'animation', 'animationController', 'renderController', 'sound', 'soundFile', 'fog', 'itemTexture', 'terrainTexture', 'material']);
const ID = /^[\w.-]+:[\w./-]+$/, WHOLE = new Set(['entity', 'item', 'block', 'feature', 'particle', 'fog', 'event']);
/** ¿Merece la pena mirar una referencia que no siempre se puede comprobar? Solo si es un identificador con prefijo. */
export const couldOwn = (ref, v) => ID.test(v) && ref.lists.some((l) => WHOLE.has(l));
/** Prefijos que usa el addon en lo que define. index: lista → Map de identificadores. */
export function prefixesOf(index) { const out = new Set(); for (const l of WHOLE) for (const k of index.get(l)?.keys() ?? []) { const i = k.indexOf(':'); if (i > 0) out.add(k.slice(0, i).toLowerCase()); } out.delete('minecraft'); return out; }
/**
 * Gravedad de una referencia que no aparece. 'warning': seguro que falta. 'info': puede venir de otro pack. null: no hay nada que decir.
 * r: { value, lists, local, quiet }. has(lista, id), own: prefijos del addon, packs: { BP, RP } abiertos, vanilla: ¿están los datos de Minecraft?
 */
export function judgeRef(r, { has, own, packs, vanilla }) {
  const v = r.value.toLowerCase(), i = v.indexOf(':'), mine = i > 0 && ID.test(v) && own.has(v.slice(0, i));
  if (mine && r.lists.length) {
    // Un bloque también es un objeto, y cada criatura trae su huevo
    if (r.lists.includes('item') && (has('block', v) || (v.endsWith('_spawn_egg') && has('entity', v.slice(0, -10))))) return null;
    if (r.lists.every((l) => WHOLE.has(l) && packs[FROM_RP.has(l) ? 'RP' : 'BP'])) return 'warning';
  }
  if (r.quiet) return null;
  return r.local ? 'warning' : vanilla ? 'info' : null;
}

const COMMAND = {
  bp_controller: /\/on_(entry|exit)\/\d+$/, bp_animation: /\/timeline\/[^/]+(\/\d+)?$/,
  bp_entity: /\/(queue_command|run_command)\/command(\/\d+)?$/, bp_dialogue: /\/(commands|on_open_commands|on_close_commands)\/\d+$/,
};
/** ¿Este texto es un comando? Los que empiezan por @s son eventos y por letra, Molang. */
export function isCommand(type, path, value) {
  if (!COMMAND[type]?.test(path)) return false;
  return type === 'bp_entity' || type === 'bp_dialogue' || value.trimStart().startsWith('/');
}

export const looksMolang = (s) => /(^|[^\w.'])(q|query|v|variable|math|t|temp|c|context)\.\w/i.test(s);
const NO_MOLANG = new Set(['manifest', 'languages', 'language_names', 'bp_loot', 'bp_trading', 'bp_recipe', 'rp_ui', 'rp_ui_defs', 'rp_ui_globals', 'rp_blocks', 'rp_sounds', 'rp_sound_definitions', 'rp_music', 'rp_item_texture', 'rp_terrain_texture', 'rp_flipbook', 'rp_textures_list', 'rp_texture_set', 'rp_material', 'rp_model', 'bp_catalog', 'bp_tick']);
export const allowsMolang = (type) => !NO_MOLANG.has(type);
