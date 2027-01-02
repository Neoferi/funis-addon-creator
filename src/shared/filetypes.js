/**
 * Tipos de archivo de Bedrock. Cada uno decide qué esquema se usa, y por tanto qué
 * propiedades se autocompletan: en un controlador de animación solo aparecen las suyas.
 *
 * [id, pack, expresión de ruta, etiqueta, esquema de validación, esquema de Microsoft, color]
 */
const E = '\\.json$';
const RAW = [
  ['manifest', '*', '^(subpacks/[^/]+/)?manifest\\.json$', 'Manifest', 'general/manifest.json', null, '#9aa4b2'],
  ['languages', '*', '^texts/languages\\.json$', 'Idiomas', 'language/languages.json', null, '#9aa4b2'],
  ['language_names', '*', '^texts/language_names\\.json$', 'Nombres de idiomas', 'language/language_names.json', null, '#9aa4b2'],

  ['bp_entity', 'BP', '^entities/.+' + E, 'Entidad (comportamiento)', 'behavior/entities/entities.json', 'bp/entities/index.schema.json', '#ef7d57'],
  ['bp_item', 'BP', '^items/.+' + E, 'Ítem', 'behavior/items/items.json', 'bp/items/index.schema.json', '#5fb3e6'],
  ['bp_block', 'BP', '^blocks/.+' + E, 'Bloque', 'behavior/blocks/blocks.json', 'bp/blocks/index.schema.json', '#8bc34a'],
  ['bp_biome', 'BP', '^biomes/.+' + E, 'Bioma', 'behavior/biomes/biomes.json', 'bp/biomes/index.schema.json', '#4db6ac'],
  ['bp_feature', 'BP', '^features/.+' + E, 'Feature', 'behavior/features/features.json', 'bp/features/index.schema.json', '#4db6ac'],
  ['bp_feature_rule', 'BP', '^feature_rules/.+' + E, 'Regla de feature', 'behavior/feature_rules/feature_rules.json', 'bp/feature_rules/index.schema.json', '#4db6ac'],
  ['bp_spawn', 'BP', '^spawn_rules/.+' + E, 'Regla de aparición', 'behavior/spawn_rules/spawn_rules.json', 'bp/spawn_rules/index.schema.json', '#ef7d57'],
  ['bp_loot', 'BP', '^loot_tables/.+' + E, 'Tabla de botín', 'behavior/loot_tables/loot_tables.json', 'bp/loot_tables/index.schema.json', '#ffca55'],
  ['bp_recipe', 'BP', '^recipes/.+' + E, 'Receta', 'behavior/recipes/recipes.json', null, '#ffca55'],
  ['bp_trading', 'BP', '^trading/.+' + E, 'Comercio', 'behavior/trading/trading.json', null, '#ffca55'],
  ['bp_animation', 'BP', '^animations/.+' + E, 'Animación (comportamiento)', 'behavior/animations/animations.json', 'bp/animations/index.schema.json', '#c792ea'],
  ['bp_controller', 'BP', '^animation_controllers/.+' + E, 'Controlador de animación (comportamiento)', 'behavior/animation_controllers/animation_controller.json', 'bp/animation_controllers/index.schema.json', '#c792ea'],
  ['bp_dialogue', 'BP', '^dialogue/.+' + E, 'Diálogo', 'behavior/dialogue/dialogue.json', 'bp/dialogue/index.schema.json', '#9aa4b2'],
  ['bp_camera', 'BP', '^cameras/.+' + E, 'Cámara', 'behavior/cameras/presets/cameras.json', null, '#9aa4b2'],
  ['bp_aim_categories', 'BP', '^aim_assist/categories/.+' + E, 'Ayuda de puntería: categorías', null, null, '#9aa4b2'],
  ['bp_aim_preset', 'BP', '^aim_assist/presets/.+' + E, 'Ayuda de puntería: preset', null, null, '#9aa4b2'],
  ['bp_dimension', 'BP', '^dimensions/.+' + E, 'Dimensión', 'behavior/dimensions/dimensions.json', null, '#4db6ac'],
  ['bp_tick', 'BP', '^functions/tick\\.json$', 'Funciones por tick', 'behavior/functions/tick.json', 'bp/functions/tick.schema.json', '#9aa4b2'],
  ['bp_catalog', 'BP', '^item_catalog/.+' + E, 'Catálogo de ítems', 'behavior/item_catalog/crafting_item_catalog.json', null, '#5fb3e6'],
  ['bp_voxel', 'BP', '^(voxel_)?shapes/.+' + E, 'Forma de vóxeles', 'behavior/voxel_shapes/voxel_shape.json', 'bp/voxel_shapes/index.schema.json', '#8bc34a'],
  ['bp_sound', 'BP', '^sounds/.+' + E, 'Sonidos del servidor', 'behavior/sounds/server_sound_definitions.json', null, '#80cbc4'],
  ['bp_processor', 'BP', '^worldgen/processors/.+' + E, 'Procesador de estructura', 'behavior/worldgen/processors/processor_list.json', null, '#4db6ac'],
  ['bp_set', 'BP', '^worldgen/structure_sets/.+' + E, 'Conjunto de estructuras', 'behavior/worldgen/structure_sets/structure_set.json', null, '#4db6ac'],
  ['bp_pool', 'BP', '^worldgen/template_pools/.+' + E, 'Grupo de plantillas', 'behavior/worldgen/template_pools/template_pool.json', null, '#4db6ac'],
  ['bp_jigsaw', 'BP', '^worldgen/structures/.+' + E, 'Estructura jigsaw', 'behavior/worldgen/jigsaw_structures/jigsaw.json', null, '#4db6ac'],

  ['rp_entity', 'RP', '^entity/.+' + E, 'Entidad (cliente)', 'resource/entity/entity.json', 'rp/entity/index.schema.json', '#ef7d57'],
  ['rp_attachable', 'RP', '^attachables/.+' + E, 'Attachable', 'resource/attachables/attachables.json', null, '#5fb3e6'],
  ['rp_model', 'RP', '^models/.+' + E, 'Modelo 3D', 'resource/models/entity/model_entity.json', null, '#8bc34a'],
  ['rp_animation', 'RP', '^animations/.+' + E, 'Animación', 'resource/animations/actor_animation.json', null, '#c792ea'],
  ['rp_controller', 'RP', '^animation_controllers/.+' + E, 'Controlador de animación', 'resource/animation_controllers/animation_controller.json', null, '#c792ea'],
  ['rp_render', 'RP', '^render_controllers/.+' + E, 'Controlador de renderizado', 'resource/render_controllers/render_controllers.json', 'rp/render_controllers/index.schema.json', '#c792ea'],
  ['rp_particle', 'RP', '^particles/.+' + E, 'Partícula', 'resource/particles/particles.json', 'rp/particles/index.schema.json', '#f48fb1'],
  ['rp_biome', 'RP', '^biomes/.+' + E, 'Bioma (cliente)', 'resource/biomes/biomes.json', null, '#4db6ac'],
  ['rp_biomes_client', 'RP', '^biomes_client\\.json$', 'Biomas (cliente, antiguo)', 'resource/biomes_client.json', 'rp/biomes_client/index.schema.json', '#4db6ac'],
  ['rp_fog', 'RP', '^fogs/.+' + E, 'Niebla', 'resource/fog/fog.json', null, '#90a4ae'],
  ['rp_blocks', 'RP', '^blocks\\.json$', 'Bloques (cliente)', 'resource/blocks.json', null, '#8bc34a'],
  ['rp_sounds', 'RP', '^sounds\\.json$', 'Eventos de sonido', 'resource/sounds.json', null, '#80cbc4'],
  ['rp_sound_definitions', 'RP', '^sounds/sound_definitions\\.json$', 'Definiciones de sonido', 'resource/sounds/sound_definitions.json', null, '#80cbc4'],
  ['rp_music', 'RP', '^sounds/music_definitions\\.json$', 'Definiciones de música', 'resource/sounds/music_definitions.json', 'rp/sounds/music_definitions.schema.json', '#80cbc4'],
  ['rp_item_texture', 'RP', '^textures/item_texture\\.json$', 'Texturas de ítems', 'resource/textures/item_texture.json', null, '#ffca55'],
  ['rp_terrain_texture', 'RP', '^textures/terrain_texture\\.json$', 'Texturas de bloques', 'resource/textures/terrain_texture.json', null, '#ffca55'],
  ['rp_flipbook', 'RP', '^textures/flipbook_textures\\.json$', 'Texturas animadas', 'resource/textures/flipbook_textures.json', null, '#ffca55'],
  ['rp_textures_list', 'RP', '^textures/textures_list\\.json$', 'Lista de texturas', 'resource/textures/textures_list.json', null, '#ffca55'],
  ['rp_texture_set', 'RP', '^textures/.+\\.texture_set\\.json$', 'Conjunto de texturas (PBR)', 'resource/textures/texture_set.json', null, '#ffca55'],
  ['rp_splashes', 'RP', '^splashes\\.json$', 'Textos de la pantalla de título', null, null, '#90a4ae'],
  ['sp_skins', 'SP', '^skins\\.json$', 'Lista de skins', 'skinpacks/skins.json', null, '#ffa53d'],
  ['wt_packs', 'WT', '^world_(behavior|resource)_packs\\.json$', 'Packs activos del mundo', 'general/world_x_packs.json', null, '#4fd18b'],
  ['rp_ui_design', 'RP', '^funis_ui/[^/]+' + E, 'Diseño de interfaz', null, null, '#b465ff'],
  ['bp_ui_design', 'BP', '^funis_ui/[^/]+' + E, 'Diseño de interfaz', null, null, '#b465ff'],
  ['rp_ui_defs', 'RP', '^ui/_ui_defs\\.json$', 'Índice de interfaz', 'resource/ui/_ui_defs.json', null, '#90a4ae'],
  ['rp_ui_globals', 'RP', '^ui/_global_variables\\.json$', 'Variables de interfaz', 'resource/ui/_global_variables.json', null, '#90a4ae'],
  ['rp_ui', 'RP', '^ui/.+' + E, 'Interfaz (JSON UI)', 'resource/ui/ui.json', null, '#90a4ae'],
  ['rp_ui_texture', 'RP', '^textures/ui/.+' + E, 'Textura de interfaz', 'resource/textures/ui_texture_definition.json', null, '#90a4ae'],
  ['rp_cubemap', 'RP', '^cubemaps/.+' + E, 'Ajustes de cubemap', null, null, '#90a4ae'],
  ['rp_culling', 'RP', '^block_culling/.+' + E, 'Culling de bloques', 'resource/block_culling/block_culling.json', 'rp/block_culling/index.schema.json', '#8bc34a'],
  ['rp_material', 'RP', '^materials/.+\\.(json|material)$', 'Material', 'resource/materials/materials.json', null, '#90a4ae'],
  ['rp_lighting', 'RP', '^lighting/.+' + E, 'Iluminación', 'resource/lighting/lighting.json', null, '#90a4ae'],
  ['rp_local_lighting', 'RP', '^local_lighting/.+' + E, 'Iluminación local', 'resource/local_lighting/local_lighting.json', null, '#90a4ae'],
  ['rp_atmospherics', 'RP', '^atmospherics/.+' + E, 'Atmósfera', 'resource/atmospherics/atmospherics.json', null, '#90a4ae'],
  ['rp_color', 'RP', '^color_grading/.+' + E, 'Gradación de color', 'resource/color_grading/color_grading.json', null, '#90a4ae'],
  ['rp_shadows', 'RP', '^shadows/.+' + E, 'Sombras', 'resource/shadows/shadows.json', null, '#90a4ae'],
  ['rp_water', 'RP', '^water/.+' + E, 'Agua', 'resource/water/water.json', null, '#90a4ae'],
  ['rp_point_lights', 'RP', '^point_lights/.+' + E, 'Luces puntuales', 'resource/point_lights/point_lights.json', null, '#90a4ae'],
  ['rp_pbr', 'RP', '^pbr/.+' + E, 'PBR', 'resource/pbr/pbr.json', null, '#90a4ae'],
];

export const TYPES = RAW.map(([id, pack, re, label, bc, ms, color]) => ({ id, pack, re: new RegExp(re, 'i'), label, bc, ms, color }));
const BY_ID = new Map(TYPES.map((t) => [t.id, t]));
export const typeById = (id) => BY_ID.get(id);

/** Tipo de un JSON según su pack y su ruta. Los subpacks usan las mismas reglas. */
export function jsonType(kind, rel) {
  const r = rel.replace(/^subpacks\/[^/]+\//i, '');
  // Las reglas más específicas de texturas/ui van antes que las genéricas en la tabla.
  return TYPES.find((t) => (t.pack === '*' || t.pack === kind) && t.re.test(r)) ?? null;
}

export function viewKind(rel) {
  if (/\.(png|tga|jpe?g)$/i.test(rel)) return 'image';
  if (/\.mcstructure$/i.test(rel)) return 'structure';
  if (/\.(ogg|wav|mp3)$/i.test(rel)) return 'audio';
  if (/\.(json|js|ts|mjs|cjs|mcfunction|lang|material|txt|md|properties|fragment|vertex|geometry|h|gitignore|mcattributes|css|html|xml|yml)$/i.test(rel)) return 'text';
  return 'binary';
}

/** Tipos con vista previa o editor visual. */
export const PREVIEW = new Set(['bp_entity', 'rp_entity', 'rp_attachable', 'rp_model', 'bp_block', 'rp_animation', 'rp_particle', 'rp_controller', 'bp_controller', 'rp_ui_design', 'bp_ui_design', 'rp_ui']);

/** Plantillas de «Nuevo archivo». {ns} y {id} se sustituyen. */
const j = (o) => JSON.stringify(o, null, 2) + '\n';
export const TEMPLATES = [
  { id: 'bp_entity', pack: 'BP', path: 'entities/{id}.json', label: 'Entidad (comportamiento)', body: j({ format_version: '1.21.0', 'minecraft:entity': { description: { identifier: '{ns}:{id}', is_spawnable: true, is_summonable: true }, component_groups: {}, components: { 'minecraft:type_family': { family: ['{id}', 'mob'] }, 'minecraft:health': { value: 20, max: 20 }, 'minecraft:movement': { value: 0.25 }, 'minecraft:navigation.walk': { avoid_water: true }, 'minecraft:movement.basic': {}, 'minecraft:jump.static': {}, 'minecraft:physics': {}, 'minecraft:collision_box': { width: 0.6, height: 1.8 }, 'minecraft:behavior.random_stroll': { priority: 6 }, 'minecraft:behavior.random_look_around': { priority: 7 } }, events: {} } }) },
  { id: 'rp_entity', pack: 'RP', path: 'entity/{id}.entity.json', label: 'Entidad (cliente)', body: j({ format_version: '1.10.0', 'minecraft:client_entity': { description: { identifier: '{ns}:{id}', materials: { default: 'entity_alphatest' }, textures: { default: 'textures/entity/{id}' }, geometry: { default: 'geometry.{id}' }, render_controllers: ['controller.render.default'], spawn_egg: { base_color: '#3b6ef5', overlay_color: '#b41cf0' } } } }) },
  { id: 'bp_item', pack: 'BP', path: 'items/{id}.json', label: 'Ítem', body: j({ format_version: '1.21.40', 'minecraft:item': { description: { identifier: '{ns}:{id}', menu_category: { category: 'items' } }, components: { 'minecraft:icon': '{id}', 'minecraft:display_name': { value: '{id}' }, 'minecraft:max_stack_size': 64 } } }) },
  { id: 'bp_block', pack: 'BP', path: 'blocks/{id}.json', label: 'Bloque', body: j({ format_version: '1.21.40', 'minecraft:block': { description: { identifier: '{ns}:{id}', menu_category: { category: 'construction' } }, components: { 'minecraft:destructible_by_mining': { seconds_to_destroy: 1.5 }, 'minecraft:destructible_by_explosion': { explosion_resistance: 6 }, 'minecraft:geometry': 'minecraft:geometry.full_block', 'minecraft:material_instances': { '*': { texture: '{id}', render_method: 'opaque' } } } } }) },
  { id: 'rp_attachable', pack: 'RP', path: 'attachables/{id}.json', label: 'Attachable', body: j({ format_version: '1.10.0', 'minecraft:attachable': { description: { identifier: '{ns}:{id}', materials: { default: 'entity_alphatest', enchanted: 'entity_alphatest_glint' }, textures: { default: 'textures/entity/{id}', enchanted: 'textures/misc/enchanted_item_glint' }, geometry: { default: 'geometry.{id}' }, render_controllers: ['controller.render.item_default'] } } }) },
  { id: 'rp_model', pack: 'RP', path: 'models/entity/{id}.geo.json', label: 'Modelo 3D', body: j({ format_version: '1.12.0', 'minecraft:geometry': [{ description: { identifier: 'geometry.{id}', texture_width: 64, texture_height: 64, visible_bounds_width: 2, visible_bounds_height: 2, visible_bounds_offset: [0, 1, 0] }, bones: [{ name: 'body', pivot: [0, 0, 0], cubes: [{ origin: [-4, 0, -4], size: [8, 8, 8], uv: [0, 0] }] }] }] }) },
  { id: 'rp_animation', pack: 'RP', path: 'animations/{id}.animation.json', label: 'Animación', body: j({ format_version: '1.8.0', animations: { 'animation.{id}.idle': { loop: true, animation_length: 2, bones: { body: { rotation: { '0.0': [0, 0, 0], '1.0': [0, 5, 0], '2.0': [0, 0, 0] } } } } } }) },
  { id: 'rp_controller', pack: 'RP', path: 'animation_controllers/{id}.animation_controllers.json', label: 'Controlador de animación', body: j({ format_version: '1.10.0', animation_controllers: { 'controller.animation.{id}': { initial_state: 'default', states: { default: { animations: ['idle'], transitions: [{ moving: 'query.is_moving' }] }, moving: { animations: ['walk'], transitions: [{ default: '!query.is_moving' }] } } } } }) },
  { id: 'bp_controller', pack: 'BP', path: 'animation_controllers/{id}.json', label: 'Controlador de animación (comportamiento)', body: j({ format_version: '1.10.0', animation_controllers: { 'controller.animation.{id}': { initial_state: 'default', states: { default: { transitions: [{ active: 'query.is_sneaking' }] }, active: { on_entry: ['/say hola'], transitions: [{ default: '!query.is_sneaking' }] } } } } }) },
  { id: 'rp_render', pack: 'RP', path: 'render_controllers/{id}.render_controllers.json', label: 'Controlador de renderizado', body: j({ format_version: '1.8.0', render_controllers: { 'controller.render.{id}': { geometry: 'Geometry.default', materials: [{ '*': 'Material.default' }], textures: ['Texture.default'] } } }) },
  { id: 'rp_particle', pack: 'RP', path: 'particles/{id}.particle.json', label: 'Partícula', wizard: true, desc: 'Se abre el asistente con preajustes (fuego, humo, chispas…) y vista en 3D.', body: j({ format_version: '1.10.0', particle_effect: { description: { identifier: '{ns}:{id}', basic_render_parameters: { material: 'particles_alpha', texture: 'textures/particle/particles' } }, components: { 'minecraft:emitter_rate_steady': { spawn_rate: 10, max_particles: 100 }, 'minecraft:emitter_lifetime_looping': { active_time: 1 }, 'minecraft:emitter_shape_sphere': { radius: 0.5, direction: 'outwards' }, 'minecraft:particle_lifetime_expression': { max_lifetime: 1 }, 'minecraft:particle_initial_speed': 1, 'minecraft:particle_appearance_billboard': { size: [0.1, 0.1], facing_camera_mode: 'lookat_xyz', uv: { texture_width: 128, texture_height: 128, uv: [0, 88], uv_size: [8, 8] } } } } }) },
  { id: 'bp_recipe', pack: 'BP', path: 'recipes/{id}.json', label: 'Receta con forma', body: j({ format_version: '1.20.10', 'minecraft:recipe_shaped': { description: { identifier: '{ns}:{id}' }, tags: ['crafting_table'], pattern: ['###', '# #', '###'], key: { '#': { item: 'minecraft:stick' } }, unlock: [{ item: 'minecraft:stick' }], result: { item: '{ns}:{id}', count: 1 } } }) },
  { id: 'bp_loot', pack: 'BP', path: 'loot_tables/entities/{id}.json', label: 'Tabla de botín', ic: 'folder', body: j({ pools: [{ rolls: 1, entries: [{ type: 'item', name: 'minecraft:diamond', weight: 1, functions: [{ function: 'set_count', count: { min: 1, max: 3 } }] }] }] }) },
  { id: 'bp_spawn', pack: 'BP', path: 'spawn_rules/{id}.json', label: 'Regla de aparición', body: j({ format_version: '1.8.0', 'minecraft:spawn_rules': { description: { identifier: '{ns}:{id}', population_control: 'animal' }, conditions: [{ 'minecraft:spawns_on_surface': {}, 'minecraft:brightness_filter': { min: 7, max: 15, adjust_for_weather: false }, 'minecraft:weight': { default: 10 }, 'minecraft:herd': { min_size: 1, max_size: 3 }, 'minecraft:biome_filter': { test: 'has_biome_tag', operator: '==', value: 'plains' } }] } }) },
  { id: 'bp_biome', pack: 'BP', path: 'biomes/{id}.biome.json', label: 'Bioma', body: j({ format_version: '1.21.110', 'minecraft:biome': { description: { identifier: '{ns}:{id}' }, components: { 'minecraft:climate': { temperature: 0.8, downfall: 0.4 }, 'minecraft:tags': { tags: ['overworld', 'animal'] } } } }) },
  { id: 'rp_biome', pack: 'RP', path: 'biomes/{id}.client_biome.json', label: 'Bioma (cliente)', body: j({ format_version: '1.21.40', 'minecraft:client_biome': { description: { identifier: '{ns}:{id}' }, components: { 'minecraft:sky_color': { sky_color: '#78a7ff' } } } }) },
  { id: 'rp_fog', pack: 'RP', path: 'fogs/{id}.json', label: 'Niebla', body: j({ format_version: '1.16.100', 'minecraft:fog_settings': { description: { identifier: '{ns}:{id}' }, distance: { air: { fog_start: 0.92, fog_end: 1, fog_color: '#ABD2FF', render_distance_type: 'render' } } } }) },
  { id: 'script', pack: 'BP', path: 'scripts/{id}.js', label: 'Script', body: 'import { world, system } from "@minecraft/server";\n\n' },
  { id: 'script_blocks', pack: 'BP', path: 'scripts/{id}.js', label: 'Programar con bloques', desc: 'Programa arrastrando bloques, sin escribir código. Por debajo es un script normal.', body: '\n' },
  { id: 'script_blocks_ts', pack: 'BP', path: 'scripts/{id}.ts', label: 'Programar con bloques (TypeScript)', desc: 'Lo mismo en TypeScript, que avisa de más errores antes de entrar en el juego.', body: '\n' },
  { id: 'function', pack: 'BP', path: 'functions/{id}.mcfunction', label: 'Función', body: '# {id}\n' },
  { id: 'bp_aim_categories', pack: 'BP', path: 'aim_assist/categories/{id}.json', label: 'Ayuda de puntería: categorías', ic: 'pick', body: j({ format_version: '1.21.50', 'minecraft:aim_assist_categories': { categories: [{ name: '{ns}:{id}', priorities: { block_default: 30, entity_default: 30, blocks: {}, entities: { 'minecraft:end_crystal': 40 } } }] } }) },
  { id: 'bp_aim_preset', pack: 'BP', path: 'aim_assist/presets/{id}.json', label: 'Ayuda de puntería: preset', ic: 'pick', body: j({ format_version: '1.21.50', 'minecraft:aim_assist_preset': { identifier: '{ns}:{id}', item_settings: {}, default_item_settings: 'minecraft:default', hand_settings: 'minecraft:empty_hand', exclusion_list: [], liquid_targeting_list: ['minecraft:bucket'] } }) },
  { id: 'bp_camera', pack: 'BP', path: 'cameras/presets/{id}.json', label: 'Preset de cámara', body: j({ format_version: '1.21.0', 'minecraft:camera_preset': { identifier: '{ns}:{id}', inherit_from: 'minecraft:free', pos_x: 0, pos_y: 0, pos_z: 0, rot_x: 0, rot_y: 0 } }) },
  { id: 'bp_dialogue', pack: 'BP', path: 'dialogue/{id}.json', label: 'Diálogo', body: j({ format_version: '1.17.0', 'minecraft:npc_dialogue': { scenes: [{ scene_tag: '{id}', npc_name: 'NPC', text: 'Hola', buttons: [{ name: 'Aceptar', commands: [] }] }] } }) },
  { id: 'bp_dimension', pack: 'BP', path: 'dimensions/{id}.json', label: 'Dimensión', ic: 'globe', desc: 'Una dimensión vacía. Necesita la versión 1.26.70 o posterior.', body: j({ format_version: '1.26.70', 'minecraft:dimension': { description: { identifier: '{ns}:{id}' }, components: { 'minecraft:generation': { generator_type: 'void' }, 'minecraft:dimension_height': { min_y: -64, height_range: 384 }, 'minecraft:default_biome': { biome: 'minecraft:plains' } } } }) },
  { id: 'bp_feature', pack: 'BP', path: 'features/{id}.json', label: 'Feature', ic: 'globe', fixed: true, body: j({ format_version: '1.13.0', 'minecraft:single_block_feature': { description: { identifier: '{ns}:{id}' }, places_block: 'minecraft:stone', enforce_survivability_rules: false, enforce_placement_rules: false } }) },
  { id: 'bp_feature_rule', pack: 'BP', path: 'feature_rules/{id}.json', label: 'Regla de feature', ic: 'globe', fixed: true, body: j({ format_version: '1.13.0', 'minecraft:feature_rules': { description: { identifier: '{ns}:{id}', places_feature: '{ns}:{id}' }, conditions: { placement_pass: 'surface_pass', 'minecraft:biome_filter': [{ test: 'has_biome_tag', operator: '==', value: 'overworld' }] }, distribution: { iterations: 1, x: { distribution: 'uniform', extent: [0, 16] }, y: 'query.heightmap(variable.worldx, variable.worldz)', z: { distribution: 'uniform', extent: [0, 16] } } } }) },
  { id: 'bp_jigsaw', pack: 'BP', path: 'worldgen/structures/{id}.json', label: 'Estructura jigsaw', ic: 'cube', body: j({ format_version: '1.21.20', 'minecraft:jigsaw': { description: { identifier: '{ns}:{id}' }, step: 'surface_structures', start_pool: '{ns}:{id}', max_depth: 7, heightmap_projection: 'world_surface', start_height: { type: 'constant', value: { absolute: 0 } }, terrain_adaptation: 'beard_thin', biome_filters: [{ test: 'has_biome_tag', operator: '==', value: 'plains' }] } }) },
  { id: 'bp_pool', pack: 'BP', path: 'worldgen/template_pools/{id}.json', label: 'Grupo de plantillas', ic: 'cube', body: j({ format_version: '1.21.20', 'minecraft:template_pool': { description: { identifier: '{ns}:{id}' }, elements: [{ weight: 1, element: { element_type: 'minecraft:single_pool_element', location: '{ns}/{id}', projection: 'rigid' } }] } }) },
  { id: 'bp_processor', pack: 'BP', path: 'worldgen/processors/{id}.json', label: 'Lista de procesadores', ic: 'cube', body: j({ format_version: '1.21.20', 'minecraft:processor_list': { description: { identifier: '{ns}:{id}' }, processors: [{ processor_type: 'minecraft:block_ignore', blocks: ['minecraft:structure_block'] }] } }) },
  { id: 'bp_set', pack: 'BP', path: 'worldgen/structure_sets/{id}.json', label: 'Conjunto de estructuras', ic: 'cube', body: j({ format_version: '1.21.20', 'minecraft:structure_set': { description: { identifier: '{ns}:{id}' }, placement: { type: 'minecraft:random_spread', salt: 89673456, separation: 8, spacing: 32, spread_type: 'linear' }, structures: [{ structure: '{ns}:{id}', weight: 1 }] } }) },
  { id: 'bp_recipe_shapeless', pack: 'BP', path: 'recipes/{id}.json', label: 'Receta sin forma', body: j({ format_version: '1.20.10', 'minecraft:recipe_shapeless': { description: { identifier: '{ns}:{id}' }, tags: ['crafting_table'], ingredients: [{ item: 'minecraft:stick' }], unlock: [{ item: 'minecraft:stick' }], result: { item: '{ns}:{id}', count: 1 } } }) },
  { id: 'bp_recipe_furnace', pack: 'BP', path: 'recipes/{id}.json', label: 'Receta de horno', body: j({ format_version: '1.20.10', 'minecraft:recipe_furnace': { description: { identifier: '{ns}:{id}' }, tags: ['furnace', 'blast_furnace'], input: 'minecraft:raw_iron', output: '{ns}:{id}' } }) },
  { id: 'bp_animation', pack: 'BP', path: 'animations/{id}.json', label: 'Animación (comportamiento)', body: j({ format_version: '1.10.0', animations: { 'animation.{id}.timeline': { loop: false, animation_length: 1, timeline: { '0.0': ['/say hola'] } } } }) },
  { id: 'bp_trading', pack: 'BP', path: 'trading/{id}.json', label: 'Tabla de comercio', ic: 'swap', body: j({ tiers: [{ total_exp_required: 0, trades: [{ wants: [{ item: 'minecraft:emerald', quantity: 1 }], gives: [{ item: 'minecraft:diamond', quantity: 1 }], max_uses: 12, trader_exp: 1 }] }] }) },
  { id: 'script_component', pack: 'BP', path: 'scripts/components/{id}.js', label: 'Componente propio (script)', desc: 'Úsalo en un bloque como "{ns}:{id}". Impórtalo desde tu script principal. Necesita @minecraft/server 2.0.0 o posterior.', body: 'import { system } from "@minecraft/server";\n\nsystem.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {\n\tblockComponentRegistry.registerCustomComponent("{ns}:{id}", {\n\t\tonPlayerInteract({ block, player }) {\n\t\t\tplayer?.sendMessage(block.typeId);\n\t\t},\n\t});\n});\n' },
  { id: 'script_command', pack: 'BP', path: 'scripts/commands/{id}.js', label: 'Comando propio (script)', desc: 'Se usa en el juego como /{ns}:{id}. Impórtalo desde tu script principal. Necesita @minecraft/server 2.1.0 o posterior.', body: 'import { system, CommandPermissionLevel, CustomCommandStatus } from "@minecraft/server";\n\nsystem.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {\n\tcustomCommandRegistry.registerCommand(\n\t\t{ name: "{ns}:{id}", description: "{name}", permissionLevel: CommandPermissionLevel.Any },\n\t\t(origin) => {\n\t\t\treturn { status: CustomCommandStatus.Success, message: "Hola" };\n\t\t},\n\t);\n});\n' },
  { id: 'rp_culling', pack: 'RP', path: 'block_culling/{id}.json', label: 'Culling de bloques', ic: 'cube', body: j({ format_version: '1.21.80', 'minecraft:block_culling_rules': { description: { identifier: '{ns}:{id}' }, rules: [{ direction: 'up', geometry_part: { bone: 'body' } }] } }) },
  { id: 'rp_texture_set', pack: 'RP', path: 'textures/blocks/{id}.texture_set.json', label: 'Conjunto de texturas (PBR)', ic: 'image', body: j({ format_version: '1.21.30', 'minecraft:texture_set': { color: '{id}', metalness_emissive_roughness_subsurface: [0, 0, 255, 0] } }) },
  { id: 'rp_cubemap', pack: 'RP', path: 'cubemaps/{id}.json', label: 'Ajustes de cubemap', ic: 'image', body: j({ format_version: '1.21.130', 'minecraft:cubemap_settings': { description: { identifier: '{ns}:{id}' }, lighting: { ambient_light_illuminance: 5.625, sky_light_contribution: 1, directional_light_contribution: 0, affected_by_atmospheric_scattering: false, affected_by_volumetric_scattering: true } } }) },
  { id: 'rp_atmospherics', pack: 'RP', path: 'atmospherics/{id}.json', label: 'Ajustes de atmósfera', ic: 'sun', lib: 'vanilla/resource_pack/atmospherics/atmospherics.json' },
  { id: 'rp_color', pack: 'RP', path: 'color_grading/{id}.json', label: 'Ajustes de color', ic: 'fill', lib: 'vanilla/resource_pack/color_grading/color_grading.json' },
  { id: 'rp_lighting', pack: 'RP', path: 'lighting/{id}.json', label: 'Ajustes de iluminación', ic: 'sun', lib: 'vanilla/resource_pack/lighting/global.json' },
  { id: 'rp_water', pack: 'RP', path: 'water/{id}.json', label: 'Ajustes de agua', ic: 'bucket', lib: 'vanilla/resource_pack/water/water.json' },
  { id: 'rp_material', pack: 'RP', path: 'materials/{id}.material', label: 'Material', ic: 'fill', body: j({ materials: { version: '1.0.0', '{id}:entity_alphatest': {} } }) },
  { id: 'rp_ui', pack: 'RP', path: 'ui/{id}.json', label: 'Interfaz (JSON UI)', ic: 'rect', desc: 'Añádelo también a ui/_ui_defs.json.', body: j({ namespace: '{id}', main: { type: 'panel', size: ['100%', '100%'], controls: [{ title: { type: 'label', text: 'Hola' } }] } }) },
  { id: 'rp_lang', pack: 'RP', path: 'texts/{id}.lang', label: 'Idioma', ic: 'globe', fixed: true, desc: 'El nombre debe ser el código del idioma, como es_MX o en_US. Añádelo también a texts/languages.json.', upper: true, body: '' },
];
