/**
 * Bloques de Java convertidos a Bedrock. Reglas escritas a partir de los nombres y estados oficiales de Bedrock
 * (mojang-blocks.json): para cada estado del bloque de destino se busca de qué propiedad de Java sale.
 */
const NAMES = {
  oak_door: 'wooden_door', oak_trapdoor: 'trapdoor', oak_fence_gate: 'fence_gate', oak_button: 'wooden_button', oak_pressure_plate: 'wooden_pressure_plate', oak_sign: 'standing_sign', oak_wall_sign: 'wall_sign', dark_oak_sign: 'darkoak_standing_sign', dark_oak_wall_sign: 'darkoak_wall_sign',
  light_gray_glazed_terracotta: 'silver_glazed_terracotta', terracotta: 'hardened_clay', dirt_path: 'grass_path', rooted_dirt: 'dirt_with_roots', slime_block: 'slime', magma_block: 'magma', snow: 'snow_layer', snow_block: 'snow', sugar_cane: 'reeds', cobweb: 'web', dead_bush: 'deadbush', lily_pad: 'waterlily', beetroots: 'beetroot', stonecutter: 'stonecutter_block',
  nether_bricks: 'nether_brick', red_nether_bricks: 'red_nether_brick', end_stone_bricks: 'end_bricks', bricks: 'brick_block', spawner: 'mob_spawner', note_block: 'noteblock', jack_o_lantern: 'lit_pumpkin', powered_rail: 'golden_rail', wall_torch: 'torch', soul_wall_torch: 'soul_torch', copper_wall_torch: 'copper_torch', nether_portal: 'portal', tripwire: 'trip_wire',
  attached_melon_stem: 'melon_stem', attached_pumpkin_stem: 'pumpkin_stem', weeping_vines_plant: 'weeping_vines', twisting_vines_plant: 'twisting_vines', kelp_plant: 'kelp', tall_seagrass: 'seagrass', small_dripleaf: 'small_dripleaf_block', big_dripleaf_stem: 'big_dripleaf', flowering_azalea_leaves: 'azalea_leaves_flowered', melon: 'melon_block', chain: 'iron_chain', grass: 'short_grass',
  stone_slab: 'normal_stone_slab', stone_stairs: 'normal_stone_stairs', cobblestone_stairs: 'stone_stairs', prismarine_brick_stairs: 'prismarine_bricks_stairs', end_stone_brick_stairs: 'end_brick_stairs', waxed_copper_block: 'waxed_copper', petrified_oak_slab: 'oak_slab', shulker_box: 'undyed_shulker_box', nether_quartz_ore: 'quartz_ore', frogspawn: 'frog_spawn',
  water_cauldron: 'cauldron', lava_cauldron: 'cauldron', powder_snow_cauldron: 'cauldron', skeleton_wall_skull: 'skeleton_skull', wither_skeleton_wall_skull: 'wither_skeleton_skull', zombie_wall_head: 'zombie_head', player_wall_head: 'player_head', creeper_wall_head: 'creeper_head', dragon_wall_head: 'dragon_head', piglin_wall_head: 'piglin_head', cave_air: 'air', void_air: 'air',
};
const COLORS = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'], COLOR = new RegExp(`^(${COLORS.join('|')})_(wall_)?(banner|bed)$`);
const FACES = ['down', 'up', 'north', 'south', 'west', 'east'], WEIRD = ['east', 'west', 'south', 'north'], HORIZ = ['south', 'west', 'north', 'east'], OPP = { down: 'up', up: 'down', north: 'south', south: 'north', west: 'east', east: 'west' };
const CW = { south: 'west', west: 'north', north: 'east', east: 'south' };
const RAIL = ['north_south', 'east_west', 'ascending_east', 'ascending_west', 'ascending_north', 'ascending_south', 'south_east', 'south_west', 'north_west', 'north_east'];
/** Siempre están dentro del agua. */
const UNDER = /^(seagrass|kelp|bubble_column|tall_seagrass|kelp_plant)$/;
/** Bloques que conviene mirar en el juego: su giro no se ha podido comparar con una construcción real. */
const REVIEW = /skull|_head$|repeater|comparator|piston$|end_rod|bell|grindstone|jigsaw|crafter|tripwire_hook|item_frame|chiseled_bookshelf|decorated_pot|shelf$/;
/** Lo que Bedrock tiene como entidad o no tiene. */
const NONE = new Map([['piston_head', 'la parte móvil la pone el juego'], ['moving_piston', 'solo existe mientras se mueve'], ['test_block', 'bloque de pruebas de Java'], ['test_instance_block', 'bloque de pruebas de Java']]);

const on = (v) => v === true || v === 'true', int = (v, d = 0) => (Number.isFinite(+v) ? +v : d);

/** Nombre de Bedrock para un bloque de Java. has(nombre) dice si existe. */
export function bedrockName(java, p, has) {
  const n = java.replace(/^minecraft:/, '');
  const c = COLOR.exec(n);
  if (c) return c[3] === 'bed' ? 'bed' : c[2] ? 'wall_banner' : 'standing_banner';
  if (n.startsWith('potted_')) return 'flower_pot';
  if (/_slab$/.test(n) && p.type === 'double') return /cut_copper_slab$/.test(n) ? n.replace('cut_copper', 'double_cut_copper') : (NAMES[n] ?? n).replace(/_slab$/, '_double_slab');
  if (on(p.lit) && has('lit_' + n)) return 'lit_' + n;
  if (n === 'redstone_torch' || n === 'redstone_wall_torch') return p.lit === 'false' || p.lit === false ? 'unlit_redstone_torch' : 'redstone_torch';
  if (n === 'repeater' || n === 'comparator') return (on(p.powered) ? 'powered_' : 'unpowered_') + n;
  if (n === 'daylight_detector' && on(p.inverted)) return 'daylight_detector_inverted';
  if (n === 'light') return 'light_block_' + int(p.level, 15);
  if (n === 'cave_vines') return on(p.berries) ? 'cave_vines_head_with_berries' : 'cave_vines';
  if (n === 'cave_vines_plant') return on(p.berries) ? 'cave_vines_body_with_berries' : 'cave_vines';
  if (NAMES[n]) return NAMES[n];
  if (has(n)) return n;
  const alt = [n.replace(/_wall_hanging_sign$/, '_hanging_sign'), n.replace(/_sign$/, '_standing_sign'), n.replace(/_wall_fan$/, '_wall_fan'), n.replace(/_block$/, ''), n + '_block'];
  return alt.find((x) => x !== n && has(x)) ?? n;
}

/** Valor de un estado de Bedrock a partir de las propiedades de Java; undefined si no se sabe. */
function stateValue(key, java, name, p, values) {
  const f = p.facing, k = key.replace('minecraft:', '');
  const side = /^(wall_connection_type_|connection_|redstone_|pale_moss_carpet_side_)(north|east|south|west|up|down)$/.exec(k);
  if (side) { const v = p[side[2]]; if (v === undefined) return undefined; if (side[1] === 'connection_') return on(v); if (side[1] === 'redstone_') return v === 'side' ? 1 : v === 'up' ? 2 : v === 'none' ? 0 : undefined; return v === 'low' || on(v) ? 'short' : v === 'tall' ? 'tall' : 'none'; }
  switch (k) {
    case 'vertical_half': return p.type === 'top' ? 'top' : 'bottom';
    case 'corner': return p.shape && p.shape !== 'straight' ? p.shape : 'none';
    case 'upside_down_bit': return p.half === 'top';
    case 'weirdo_direction': return f && WEIRD.indexOf(f);
    case 'pillar_axis': return p.axis ?? 'y';
    case 'portal_axis': return p.axis ?? 'x';
    case 'open_bit': return on(p.open ?? p.powered);
    case 'upper_block_bit': return p.half === 'upper';
    case 'door_hinge_bit': return p.hinge === 'right';
    case 'in_wall_bit': return on(p.in_wall);
    case 'cardinal_direction': return !f ? undefined : /_door$/.test(name) ? CW[f] : f;
    case 'direction':
      if (!f) return undefined;
      if (/trapdoor$/.test(name)) return WEIRD.indexOf(f);
      return HORIZ.indexOf(f);
    case 'facing_direction': {
      if (/_button$|^lever$/.test(name)) { const d = p.face === 'floor' ? 'up' : p.face === 'ceiling' ? 'down' : f; return key.startsWith('minecraft:') ? d : FACES.indexOf(d); }
      if (/skull$|head$/.test(name)) return /_wall_/.test(java) ? FACES.indexOf(f) : 1;
      if (name === 'jigsaw') return FACES.indexOf(String(p.orientation ?? 'north_up').split('_')[0]);
      if (/_hanging_sign$/.test(name)) return f ? FACES.indexOf(f) : undefined;
      if (/_stem$/.test(name)) return f ? FACES.indexOf(f) : 0;
      if (!f) return undefined;
      const d = /^(sticky_)?piston$|^end_rod$/.test(name) && f !== 'up' && f !== 'down' ? OPP[f] : f;
      return key.startsWith('minecraft:') ? d : FACES.indexOf(d);
    }
    case 'rotation': return name === 'jigsaw' ? { north: 0, east: 1, south: 2, west: 3 }[String(p.orientation ?? '').split('_')[1]] ?? 0 : undefined;
    case 'block_face': return f ?? 'up';
    case 'torch_facing_direction': return f ? OPP[f] : 'top';
    case 'button_pressed_bit': case 'powered_bit': return on(p.powered);
    case 'redstone_signal': return p.power !== undefined ? int(p.power) : on(p.powered) ? 15 : 0;
    case 'candles': return int(p.candles, 1) - 1;
    case 'lit': return on(p.lit);
    case 'extinguished': return p.lit !== undefined && !on(p.lit);
    case 'persistent_bit': return on(p.persistent);
    case 'update_bit': return false;
    case 'ground_sign_direction': return p.rotation !== undefined ? int(p.rotation) : undefined;
    case 'hanging': return /_hanging_sign$/.test(name) ? !/wall_hanging/.test(java) : p.hanging !== undefined ? on(p.hanging) : p.vertical_direction === 'down';
    case 'attached_bit': return on(p.attached);
    case 'age_bit': return int(p.stage) > 0;
    case 'coral_direction': return f && ['west', 'east', 'north', 'south'].indexOf(f);
    case 'coral_fan_direction': return 0;
    case 'age': return int(p.age);
    case 'growth': return p.age !== undefined ? /beetroots/.test(java) ? [0, 2, 4, 7][int(p.age)] ?? 7 : int(p.age) : p.flower_amount !== undefined || p.segment_amount !== undefined ? int(p.flower_amount ?? p.segment_amount, 1) - 1 : /^attached_/.test(java) ? 7 : 0;
    case 'liquid_depth': return int(p.level);
    case 'rail_direction': return RAIL.indexOf(p.shape ?? 'north_south');
    case 'rail_data_bit': return on(p.powered);
    case 'huge_mushroom_bits': return mushroom(p, java);
    case 'growing_plant_age': case 'weeping_vines_age': case 'twisting_vines_age': case 'kelp_age': return int(p.age);
    case 'conditional_bit': return on(p.conditional);
    case 'triggered_bit': return on(p.triggered);
    case 'multi_face_direction_bits': return ['down', 'up', 'south', 'west', 'north', 'east'].reduce((a, d, i) => a | (on(p[d]) ? 1 << i : 0), 0);
    case 'vine_direction_bits': return HORIZ.reduce((a, d, i) => a | (on(p[d]) ? 1 << i : 0), 0);
    case 'honey_level': return int(p.honey_level);
    case 'dripstone_thickness': return { tip_merge: 'merge' }[p.thickness] ?? p.thickness ?? 'tip';
    case 'output_lit_bit': return on(p.powered);
    case 'output_subtract_bit': return p.mode === 'subtract';
    case 'locked': return on(p.locked);
    case 'repeater_delay': return int(p.delay, 1) - 1;
    case 'brushed_progress': return int(p.dusted);
    case 'explode_bit': return on(p.unstable);
    case 'bamboo_leaf_size': return { none: 'no_leaves', small: 'small_leaves', large: 'large_leaves' }[p.leaves ?? 'none'];
    case 'bamboo_stalk_thickness': return int(p.age) ? 'thick' : 'thin';
    case 'infiniburn_bit': return false;
    case 'head_piece_bit': return p.part === 'head';
    case 'occupied_bit': return on(p.occupied);
    case 'attachment': return p.attachment ? { floor: 'standing', ceiling: 'hanging', single_wall: 'side', double_wall: 'multiple' }[p.attachment] : { floor: 'standing', ceiling: 'hanging', wall: 'side' }[p.face ?? 'floor'];
    case 'toggle_bit': return name === 'hopper' ? p.enabled !== undefined && !on(p.enabled) : on(p.powered);
    case 'big_dripleaf_head': return java !== 'big_dripleaf_stem';
    case 'big_dripleaf_tilt': return { partial: 'partial_tilt', full: 'full_tilt' }[p.tilt] ?? p.tilt ?? 'none';
    case 'brewing_stand_slot_a_bit': return on(p.has_bottle_0);
    case 'brewing_stand_slot_b_bit': return on(p.has_bottle_1);
    case 'brewing_stand_slot_c_bit': return on(p.has_bottle_2);
    case 'drag_down': return p.drag === undefined || on(p.drag);
    case 'bite_counter': return int(p.bites);
    case 'cauldron_liquid': return { lava_cauldron: 'lava', powder_snow_cauldron: 'powder_snow' }[java] ?? 'water';
    case 'fill_level': return java === 'cauldron' ? 0 : java === 'lava_cauldron' ? 6 : int(p.level, 3) * 2;
    case 'books_stored': return [0, 1, 2, 3, 4, 5].reduce((a, i) => a | (on(p[`slot_${i}_occupied`]) ? 1 << i : 0), 0);
    case 'composter_fill_level': return int(p.level);
    case 'crafting': return on(p.crafting);
    case 'orientation': return p.orientation;
    case 'creaking_heart_state': return p.creaking_heart_state ?? (on(p.active) ? 'awake' : 'uprooted');
    case 'natural': return on(p.natural);
    case 'rehydration_level': return int(p.hydration);
    case 'end_portal_eye_bit': return on(p.eye);
    case 'moisturized_amount': return int(p.moisture);
    case 'lever_direction': { const line = f === 'north' || f === 'south' ? 'north_south' : 'east_west'; return p.face === 'floor' ? 'up_' + line : p.face === 'ceiling' ? 'down_' + line : f; }
    case 'propagule_stage': return int(p.age);
    case 'tip': return on(p.tip);
    case 'respawn_anchor_charge': return int(p.charges);
    case 'stability': return int(p.distance);
    case 'stability_check': return false;
    case 'bottom': return on(p.bottom);
    case 'bloom': return on(p.bloom);
    case 'sculk_sensor_phase': return { active: 1, cooldown: 2 }[p.sculk_sensor_phase] ?? 0;
    case 'active': return on(p.shrieking);
    case 'can_summon': return on(p.can_summon);
    case 'cluster_count': return int(p.pickles, 1) - 1;
    case 'dead_bit': return p.waterlogged !== undefined && !on(p.waterlogged);
    case 'sea_grass_type': return java === 'tall_seagrass' ? (p.half === 'upper' ? 'double_top' : 'double_bot') : 'default';
    case 'cracked_state': return ['no_cracks', 'cracked', 'max_cracked'][int(p.hatch)];
    case 'turtle_egg_count': return ['one_egg', 'two_egg', 'three_egg', 'four_egg'][int(p.eggs, 1) - 1];
    case 'height': return int(p.layers, 1) - 1;
    case 'covered_bit': return false;
    case 'structure_block_type': return p.mode;
    case 'ominous': return on(p.ominous);
    case 'trial_spawner_state': return Math.max(0, ['inactive', 'waiting_for_players', 'active', 'waiting_for_reward_ejection', 'ejecting_reward', 'cooldown'].indexOf(p.trial_spawner_state));
    case 'vault_state': return p.vault_state ?? 'inactive';
    case 'disarmed_bit': return on(p.disarmed);
    case 'suspended_bit': return !on(p.attached);
    case 'powered_shelf_type': return { unconnected: 0, right: 1, center: 2, left: 3 }[p.side_chain] ?? 0;
    case 'deprecated': return 0;
    default: return values.includes(int(p[k], NaN)) ? int(p[k]) : undefined;
  }
}
function mushroom(p, java) {
  const s = Object.fromEntries(['down', 'up', 'north', 'south', 'west', 'east'].map((d) => [d, p[d] === undefined || on(p[d])])), n = Object.values(s).filter(Boolean).length;
  if (java === 'mushroom_stem') return n === 6 ? 15 : 10;
  if (n === 6) return 14;
  if (!n) return 0;
  const x = s.west ? 0 : s.east ? 2 : 1, z = s.north ? 0 : s.south ? 2 : 1;
  return z * 3 + x + 1;
}

/**
 * @param {string} java nombre de Java
 * @param {object} p propiedades de Java (textos)
 * @param {Map} blocks bloques de Bedrock: nombre → { estado: [valores] }
 * @returns {{name:string, states:object, wet:boolean, review:boolean, guess:string[]}|{missing:string}}
 */
export function fromJava(java, p, blocks) {
  const n = java.replace(/^minecraft:/, ''), has = (x) => blocks.has('minecraft:' + x);
  if (NONE.has(n)) return { missing: NONE.get(n) };
  if (java.includes(':') && !java.startsWith('minecraft:')) return blocks.has(java) ? { name: java, states: {}, wet: false, review: true, guess: [] } : { missing: 'es de un mod' };
  const name = bedrockName(n, p, has), full = 'minecraft:' + name, props = blocks.get(full);
  if (!props) return { missing: 'no existe en Bedrock' };
  const states = {}, guess = [];
  for (const [k, values] of Object.entries(props)) {
    let v = stateValue(k, n, name, p, values);
    if (v !== undefined && !values.includes(v)) { const w = values.find((x) => String(x) === String(v) || (typeof x === 'boolean' && +x === +v)); v = w ?? (typeof v === 'number' && typeof values[0] === 'number' && values.length ? Math.max(Math.min(...values), Math.min(Math.max(...values), v)) : undefined); }
    if (v === undefined) { v = values[0]; if (/direction|facing|axis|orientation|_face$/.test(k)) guess.push(k); }
    states[k] = v;
  }
  return { name: full, states, wet: on(p.waterlogged) || UNDER.test(n), review: REVIEW.test(n), guess };
}
export const colorOf = (java) => { const m = COLOR.exec(java.replace(/^minecraft:/, '')); return m ? COLORS.indexOf(m[1]) : -1; };
/** Entidades y criaturas con otro nombre en Bedrock. */
export const JAVA_ENTITY = { zombified_piglin: 'zombie_pigman', evoker: 'evocation_illager', illusioner: 'evocation_illager', villager: 'villager_v2', zombie_villager: 'zombie_villager_v2', snow_golem: 'snow_golem', end_crystal: 'ender_crystal', furnace_minecart: 'minecart', spawner_minecart: 'minecart', tropical_fish: 'tropicalfish', experience_orb: 'xp_orb' };
