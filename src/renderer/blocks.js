/**
 * Convierte bloques (vanilla y del addon) en caras con textura y arma mallas por sectores.
 * Unidades: 1 = un bloque. Ejes de Minecraft: +x este, +y arriba, +z sur.
 */
import { THREE, missingTexture } from './scene.js';
import { cubeQuads, SHADE } from './model.js';
import { geometry, jsonAt, texture, terrain } from './assets.js';
import { state } from './core.js';
import { MolangContext, compileMolang } from '../shared/molang.js';
import { blockKey } from '../shared/nbt.js';

export const CHUNK = 16;
const DIRS = { down: [0, -1, 0], up: [0, 1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] };
const FACE_ID = ['down', 'up', 'north', 'south', 'west', 'east'];
const TURN = { south: 0, west: 1, north: 2, east: 3 };
const NAMED = { white: 1, orange: 1, magenta: 1, light_blue: 1, yellow: 1, lime: 1, pink: 1, gray: 1, light_gray: 1, cyan: 1, purple: 1, blue: 1, brown: 1, green: 1, red: 1, black: 1 };

// ---------- Construcción de caras ----------
/** Caja en píxeles con UV según su posición (como el juego). */
function box(x0, y0, z0, x1, y1, z1, tex, opt = {}) {
  const c = [x0, y0, z0, x1, y1, z1].map((v) => v / 16), [a, b, d, e, f, g] = c;
  const t = (k) => (typeof tex === 'string' ? tex : tex[k] ?? tex.side ?? tex.up ?? tex.down);
  const q = (face, p, u0, v0, u1, v1, edge) => ({ p, uv: [[u0, v0], [u1, v0], [u0, v1], [u1, v1]], tex: t(face), face, cull: edge ? face : null });
  const all = {
    east: () => q('east', [[e, f, g], [e, f, d], [e, b, g], [e, b, d]], 1 - g, 1 - f, 1 - d, 1 - b, x1 === 16),
    west: () => q('west', [[a, f, d], [a, f, g], [a, b, d], [a, b, g]], d, 1 - f, g, 1 - b, x0 === 0),
    up: () => q('up', [[a, f, d], [e, f, d], [a, f, g], [e, f, g]], a, d, e, g, y1 === 16),
    down: () => q('down', [[a, b, g], [e, b, g], [a, b, d], [e, b, d]], a, 1 - g, e, 1 - d, y0 === 0),
    south: () => q('south', [[a, f, g], [e, f, g], [a, b, g], [e, b, g]], a, 1 - f, e, 1 - b, z1 === 16),
    north: () => q('north', [[e, f, d], [a, f, d], [e, b, d], [a, b, d]], 1 - e, 1 - f, 1 - a, 1 - b, z0 === 0),
  };
  return Object.keys(all).filter((k) => !opt.skip?.includes(k)).map((k) => all[k]());
}
/** Plano vertical de doble cara entre dos puntos del suelo. */
const plane = (x0, z0, x1, z1, tex, y0 = 0, y1 = 16) => {
  const [a, d, e, g, b, f] = [x0, z0, x1, z1, y0, y1].map((v) => v / 16);
  return [{ p: [[a, f, d], [e, f, g], [a, b, d], [e, b, g]], uv: [[0, 1 - f], [1, 1 - f], [0, 1 - b], [1, 1 - b]], tex, face: 'cross', cull: null, two: true }];
};
const flat = (tex, y = 0.3, turns = 0) => turn([{ p: [[0, y / 16, 0], [1, y / 16, 0], [0, y / 16, 1], [1, y / 16, 1]], uv: [[0, 0], [1, 0], [0, 1], [1, 1]], tex, face: 'up', cull: null, two: true }], turns);
const cross = (tex) => [...plane(1, 1, 15, 15, tex), ...plane(1, 15, 15, 1, tex)];
const crop = (tex) => [4, 12].flatMap((k) => [...plane(k, 0, k, 16, tex, 0, 16), ...plane(0, k, 16, k, tex, 0, 16)]);

const TURN_FACE = { south: 'west', west: 'north', north: 'east', east: 'south' };
/** Gira cuartos de vuelta: sur → oeste → norte → este. */
function turn(quads, n) {
  let q = quads;
  for (let i = 0; i < (n & 3); i++) q = q.map((x) => ({ ...x, p: x.p.map(([a, b, c]) => [1 - c, b, a]), face: TURN_FACE[x.face] ?? x.face, cull: TURN_FACE[x.cull] ?? x.cull }));
  return q;
}
const map3 = (quads, f, faces) => quads.map((x) => ({ ...x, p: x.p.map(f), face: faces[x.face] ?? x.face, cull: faces[x.cull] ?? x.cull }));
/** Acuesta un bloque vertical sobre el eje x o z. */
const lay = (quads, axis) => axis === 'x' ? map3(quads, ([a, b, c]) => [b, 1 - a, c], { up: 'east', down: 'west', east: 'down', west: 'up' })
  : axis === 'z' ? map3(quads, ([a, b, c]) => [a, 1 - c, b], { up: 'south', down: 'north', south: 'down', north: 'up' }) : quads;
const flipY = (quads) => quads.map((x) => ({ ...x, p: [2, 3, 0, 1].map((i) => [x.p[i][0], 1 - x.p[i][1], x.p[i][2]]), uv: x.uv.map(([u, v]) => [u, 1 - v]), face: { up: 'down', down: 'up' }[x.face] ?? x.face, cull: { up: 'down', down: 'up' }[x.cull] ?? x.cull }));
/** Orienta hacia una de las 6 caras un modelo cuyo frente mira arriba. */
const aim = (quads, dir) => ({ up: (q) => q, down: flipY, east: (q) => lay(q, 'x'), south: (q) => lay(q, 'z'), west: (q) => turn(lay(q, 'x'), 2), north: (q) => turn(lay(q, 'z'), 2) }[dir] ?? ((q) => q))(quads);

// ---------- Tinte de vegetación y agua ----------
const TINT = [
  [/grass_top|tallgrass|short_grass|tall_grass|fern|double_plant_(grass|fern)|reeds$|bush_?$|^textures\/blocks\/bush|grass_carried$/, [145, 189, 89]], [/leaves_(oak|jungle|acacia|big_oak)|mangrove_leaves|vine$/, [96, 161, 47]],
  [/leaves_birch/, [128, 167, 85]], [/leaves_spruce/, [97, 153, 97]], [/water_(still|flow|placeholder)_?grey|water_still|water_flow|cauldron_water/, [68, 140, 245]], [/redstone_dust/, [230, 20, 10]], [/waterlily/, [32, 128, 48]], [/melon_stem|pumpkin_stem/, [120, 180, 60]],
];

/** Colores de tint_method en un bioma de llanura. */
const TINTS = { grass: [145, 189, 89], default_foliage: [119, 171, 47], birch_foliage: [128, 167, 85], evergreen_foliage: [97, 153, 97], dry_foliage: [163, 117, 70], water: [68, 140, 245] };
/** Brillo según cuántos bloques tapan la esquina. */
const AO = [1, 0.8, 0.65, 0.5];

const INVISIBLE = /^(air|structure_void|barrier|light_block(_\d+)?|moving_block|invisible_bedrock|bubble_column|piston_arm_collision|sticky_piston_arm_collision|client_request_placeholder_block)$/;
const PLANTS = /(_|^)(sapling|flower|tulip|daisy|orchid|bluet|allium|poppy|dandelion|cornflower|lily_of_the_valley|wither_rose|torchflower|fern|bush|deadbush|roots|sprouts|fungus|seagrass|kelp|propagule|eyeblossom|web|reeds|sugar_cane|short_grass|tall_grass|tall_dry_grass|short_dry_grass|large_fern|lilac|peony|rose_bush|sunflower|pitcher_plant|cave_vines\w*|weeping_vines|twisting_vines|hanging_moss|pointed_dripstone|sulfur_spike|amethyst_cluster|\w+_amethyst_bud|cactus_flower|closed_eyeblossom|brown_mushroom|red_mushroom|torchflower_crop|sweet_berry_bush|bamboo_sapling|melon_stem|pumpkin_stem|tube_coral|brain_coral|bubble_coral|fire_coral|horn_coral|coral_fan|frog_spawn_x|small_dripleaf_block|fire|soul_fire|firefly_bush|hanging_roots|spore_blossom|brewing_stand|nether_sprouts|crimson_roots|warped_roots)$/;
const NOT_PLANT = /(_block|^flower_pot|wall_fan|^dirt_with_roots|^(muddy_)?mangrove_roots|^chorus_flower)$/;
const EMPTY = new Set(['minecraft:air', 'minecraft:structure_void']);
const vec = (v, d) => (Array.isArray(v) ? [0, 1, 2].map((i) => (Number.isFinite(+v[i]) ? +v[i] : d)) : [d, d, d]);
export const isAir = (name) => EMPTY.has(name);

export class BlockWorld {
  constructor(overrides = new Map()) { this.overrides = overrides; this.models = new Map(); this.variants = new Map(); this.tiles = new Map(); this.notes = []; this.uv = new Map(); }

  async load() { this.terrain ??= await terrain(); }

  /** Ruta de imagen para una clave de terrain_texture. */
  path(key, index = 0) {
    const e = this.terrain.textures[key]?.textures;
    let t = Array.isArray(e) ? e[Math.min(index, e.length - 1)] : e;
    if (t && typeof t === 'object') {
      const o = t;
      t = o.path ?? o.variations?.[0]?.path;
      if (t && o.overlay_color) return t + '|over';
    }
    return typeof t === 'string' ? t : null;
  }

  /** Texturas por cara de un bloque según blocks.json. */
  faces(name, index = 0) {
    const n = name.replace(/^minecraft:/, '').replace(/^hard_/, '');
    const alias = { grass_block: 'grass', iron_chain: 'chain', sea_lantern: 'seaLantern', trip_wire: 'tripWire', underwater_tnt: 'tnt' };
    const b = this.terrain.blocks;
    const e = (b[name] ?? b[n] ?? b[alias[n]])?.textures;
    const p = (k) => (k ? this.path(k, index) ?? 'missing|' + k : null);
    if (typeof e === 'string') return p(e);
    if (e && typeof e === 'object') {
      const o = {};
      for (const f of FACE_ID) o[f] = p(e[f] ?? (f === 'up' || f === 'down' ? e.up ?? e.down ?? e.side : e.side ?? e.north ?? e.south));
      o.side = p(e.side ?? e.north ?? e.south ?? e.up);
      return o;
    }
    return this.path(n, index) ?? 'missing|' + n;
  }

  /** Genera el modelo de un bloque. */
  async build(name, st) {
    const own = this.overrides.get(name) ?? (state.index.get('block')?.has(name) ? await jsonAt(state.index.get('block').get(name)).catch(() => null) : null);
    if (own?.['minecraft:block']) return this.custom(name, st, own['minecraft:block']);
    const n = name.replace(/^minecraft:/, '');
    if (INVISIBLE.test(n)) return { quads: [] };
    const crops = { wheat: [st.growth ?? 7], carrots: [[0, 0, 1, 1, 2, 2, 2, 3][st.growth ?? 7]], potatoes: [[0, 0, 1, 1, 2, 2, 2, 3][st.growth ?? 7]], beetroot: [[0, 0, 1, 1, 2, 2, 2, 3][st.growth ?? 7]], nether_wart: [[0, 1, 1, 2][st.age ?? 3]] };
    if (Object.hasOwn(crops, n)) return { quads: crop(one(this.faces(name, crops[n][0]))) };
    const lit = st.lit === true || st.extinguished === false ? 1 : 0;
    const F = this.faces(name, n.endsWith('candle') ? lit : 0);
    const S = one(F), full = () => ({ quads: box(0, 0, 0, 16, 16, 16, F), cube: true });
    const card = TURN[st['minecraft:cardinal_direction']] ?? (st.direction !== undefined ? st.direction & 3 : 0);
    const fd = FACE_ID[st.facing_direction ?? st['minecraft:facing_direction'] ?? -1] ?? st['minecraft:block_face'] ?? null;

    if (/^(flowing_)?(water|lava)$/.test(n)) {
      const d = +st.liquid_depth || 0, top = d >= 8 || d === 0 ? 14.2 : Math.max(1.6, 14.2 - d * 1.75);
      const tex = n.includes('lava') ? { up: this.path('still_lava') ?? S, side: this.path('flowing_lava') ?? S, down: this.path('still_lava') ?? S } : F;
      return { quads: box(0, 0, 0, 16, top, 16, tex), liquid: n.includes('lava') ? 'lava' : 'water' };
    }
    if (/_double_slab$|double_.*slab|^double_/.test(n) && n.includes('slab')) return full();
    if (/slab\d*$/.test(n)) { const up = st['minecraft:vertical_half'] === 'top' || st.top_slot_bit; return { quads: box(0, up ? 8 : 0, 0, 16, up ? 16 : 8, 16, F) }; }
    if (/stairs$/.test(n)) {
      let q = box(0, 0, 0, 16, 8, 16, F);
      const c = st['minecraft:corner'] ?? 'none';
      const quad = (x, z) => box(x, 8, z, x + 8, 16, z + 8, F, { skip: ['down'] });
      if (c === 'outer_left') q.push(...quad(8, 0)); else if (c === 'outer_right') q.push(...quad(8, 8));
      else { q.push(...box(8, 8, 0, 16, 16, 16, F, { skip: ['down'] })); if (c === 'inner_left') q.push(...quad(0, 0)); if (c === 'inner_right') q.push(...quad(0, 8)); }
      q = turn(q, [0, 2, 1, 3][st.weirdo_direction ?? 0]);
      return { quads: st.upside_down_bit ? flipY(q) : q };
    }
    if (/_wall$|^border_block$/.test(n) || n === 'cobblestone_wall') return { connect: 'wall', st, tex: F, quads: [] };
    if (/fence_gate$/.test(n)) {
      const o = !!st.open_bit;
      const q = [...box(0, 5, 7, 2, 16, 9, F), ...box(14, 5, 7, 16, 16, 9, F)];
      if (o) q.push(...[0, 14].flatMap((x) => [...box(x, 6, 9, x + 2, 9, 15, F), ...box(x, 12, 9, x + 2, 15, 15, F), ...box(x, 6, 13, x + 2, 15, 15, F)]));
      else q.push(...box(2, 6, 7, 14, 9, 9, F), ...box(2, 12, 7, 14, 15, 9, F), ...box(6, 9, 7, 10, 12, 9, F));
      return { quads: turn(q, card) };
    }
    if (/fence$/.test(n)) return { connect: 'fence', st, tex: F, quads: [], group: n === 'nether_brick_fence' ? 'nether' : 'wood' };
    if (/glass_pane$|^(iron|copper|\w+_copper)_bars$/.test(n)) return { connect: 'pane', st, tex: F, quads: [] };
    if (/trapdoor$/.test(n)) {
      const t = S;
      if (!st.open_bit) return { quads: st.upside_down_bit ? box(0, 13, 0, 16, 16, 16, t) : box(0, 0, 0, 16, 3, 16, t) };
      return { quads: turn(box(0, 0, 0, 3, 16, 16, t), [0, 2, 1, 3][st.direction ?? 0]) };
    }
    if (/_door$/.test(n)) {
      const t = this.terrain.blocks[n]?.textures;
      const top = this.path(t?.side), low = this.path(t?.down ?? t?.up);
      let k = card;
      if (st.open_bit) k += st.door_hinge_bit ? 3 : 1;
      return { quads: turn(box(0, 0, 0, 3, 16, 16, (st.upper_block_bit ? top : low) ?? S), k) };
    }
    if (/^(chest|trapped_chest|ender_chest|\w*copper_chest)$/.test(n)) return { quads: turn(box(1, 0, 1, 15, 14, 15, F), card) };
    if (/torch(_|$)/.test(n) && !/torchflower/.test(n)) {
      const q = box(7, 0, 7, 9, 10, 9, S).map((x) => (x.face === 'up' ? { ...x, uv: [[7 / 16, 6 / 16], [9 / 16, 6 / 16], [7 / 16, 8 / 16], [9 / 16, 8 / 16]] } : x));
      const d = st.torch_facing_direction;
      if (!d || d === 'top' || d === 'unknown') return { quads: q };
      const lean = q.map((x) => ({ ...x, p: x.p.map(([a, b, c]) => [a - 0.45 + b * 0.4, b + 0.2, c]) })); // apoyada al oeste
      return { quads: turn(lean, { west: 0, north: 1, east: 2, south: 3 }[d]) };
    }
    if (/lantern$/.test(n) && !/jack|sea/.test(n)) {
      const y = st.hanging ? 1 : 0;
      const f = (x0, v0, x1, v1) => [[x0 / 16, v0 / 16], [x1 / 16, v0 / 16], [x0 / 16, v1 / 16], [x1 / 16, v1 / 16]];
      return { quads: [...box(5, y, 5, 11, y + 7, 11, S).map((q) => ({ ...q, uv: q.face === 'up' || q.face === 'down' ? f(0, 9, 6, 15) : f(0, 2, 6, 9) })), ...box(6, y + 7, 6, 10, y + 9, 10, S).map((q) => ({ ...q, uv: q.face === 'up' || q.face === 'down' ? f(1, 10, 5, 14) : f(1, 0, 5, 2) }))] };
    }
    if (/^(iron_chain|chain|\w*copper_chain)$/.test(n)) return { quads: lay([...plane(6.5, 6.5, 9.5, 9.5, S).map((q) => ({ ...q, uv: [[0, 0], [3 / 16, 0], [0, 1], [3 / 16, 1]] })), ...plane(6.5, 9.5, 9.5, 6.5, S).map((q) => ({ ...q, uv: [[3 / 16, 0], [6 / 16, 0], [3 / 16, 1], [6 / 16, 1]] }))], st.pillar_axis) };
    if (/carpet$/.test(n)) return { quads: box(0, 0, 0, 16, 1, 16, F) };
    if (n === 'snow_layer') return { quads: box(0, 0, 0, 16, ((st.height ?? 0) + 1) * 2, 16, F) };
    if (/pressure_plate$/.test(n)) return { quads: box(1, 0, 1, 15, 1, 15, F) };
    if (/button$/.test(n)) return { quads: aim(box(5, 0, 6, 11, st.button_pressed_bit ? 1 : 2, 10, F), fd ?? 'up') };
    if (n === 'lever') { const d = String(st.lever_direction ?? 'up'); return { quads: aim([...box(5, 0, 4, 11, 3, 12, this.path('cobblestone') ?? S), ...box(7, 3, 7, 9, 11, 9, S)], d.startsWith('up') ? 'up' : d.startsWith('down') ? 'down' : d) }; }
    if (n === 'ladder') return { quads: turn(plane(0, 0.8, 16, 0.8, S), TURN[fd] ?? 0) };
    if (n === 'vine') { const b = +st.vine_direction_bits || 0; const q = []; if (b & 1) q.push(...plane(0, 15.2, 16, 15.2, S)); if (b & 2) q.push(...plane(0.8, 0, 0.8, 16, S)); if (b & 4) q.push(...plane(0, 0.8, 16, 0.8, S)); if (b & 8) q.push(...plane(15.2, 0, 15.2, 16, S)); return { quads: q.length ? q : flat(S, 15.2) }; }
    if (/^(glow_lichen|sculk_vein|resin_clump)$/.test(n)) { const b = +st.multi_face_direction_bits || 1; const q = []; if (b & 1) q.push(...flat(S)); if (b & 2) q.push(...flat(S, 15.7)); if (b & 4) q.push(...plane(0, 15.7, 16, 15.7, S)); if (b & 8) q.push(...plane(0.3, 0, 0.3, 16, S)); if (b & 16) q.push(...plane(0, 0.3, 16, 0.3, S)); if (b & 32) q.push(...plane(15.7, 0, 15.7, 16, S)); return { quads: q }; }
    if (/rail$/.test(n)) {
      const r = st.rail_direction ?? 0;
      if (r >= 6) return { quads: flat(F.up ?? S, 1, r - 6) };
      const base = F.side ?? S;
      if (r < 2) return { quads: flat(base, 1, r) };
      const q = flat(base, 1).map((x) => ({ ...x, p: x.p.map(([a, b, c]) => [a, b + (1 - c), c]) })); // sube al norte
      return { quads: turn(q, { 4: 0, 2: 1, 5: 2, 3: 3 }[r]) };
    }
    if (n === 'redstone_wire') return { quads: flat(F.up ?? S) };
    if (/^(trip_?wire|frog_spawn|waterlily|pink_petals|wildflowers|leaf_litter)$/i.test(n)) return { quads: flat(F.up ?? S, 0.5, card) };
    if (n === 'farmland' || n === 'grass_path') return { quads: box(0, 0, 0, 16, 15, 16, F) };
    if (n === 'cactus') return { quads: [...box(0, 0, 0, 16, 16, 16, F).filter((q) => q.cull === 'up' || q.cull === 'down'), ...box(1, 0, 0, 15, 16, 16, F).filter((q) => q.face === 'east' || q.face === 'west'), ...box(0, 0, 1, 16, 16, 15, F).filter((q) => q.face === 'north' || q.face === 'south')] };
    if (/(^|_)bed$/.test(n)) return { quads: box(0, 3, 0, 16, 9, 16, this.path(`wool_colored_${n === 'bed' ? 'red' : n.replace(/_bed$/, '').replace('light_gray', 'silver')}`) ?? S) };
    if (/(skull|_head)$/.test(n)) return { quads: box(4, fd && fd !== 'up' ? 4 : 0, 4, 12, fd && fd !== 'up' ? 12 : 8, 12, S) };
    if (/hanging_sign$/.test(n)) return { quads: turn(box(1, 0, 7, 15, 10, 9, S), TURN[fd] ?? Math.round((st.ground_sign_direction ?? 0) / 4)) };
    if (/banner$/.test(n)) { const w = this.path('wool_colored_white') ?? S; return { quads: n.startsWith('wall') ? turn(box(1, 0, 0, 15, 14, 1, w), TURN[fd] ?? 0) : turn([...box(7, 0, 7, 9, 16, 9, this.path('planks') ?? S), ...box(1, 2, 9, 15, 16, 10, w)], Math.round((st.ground_sign_direction ?? 0) / 4)) }; }
    if (/wall_sign$/.test(n)) return { quads: turn(box(0, 4, 0, 16, 12, 2, S), TURN[fd] ?? 0) };
    if (/sign$/.test(n)) return { quads: turn([...box(7, 0, 7, 9, 8, 9, S), ...box(0, 8, 7, 16, 16, 9, S)], Math.round((st.ground_sign_direction ?? 0) / 4)) };
    if (/candle$/.test(n)) return { quads: Array.from({ length: (st.candles ?? 0) + 1 }, (_, i) => { const [x, z] = [[7, 7], [4, 8], [9, 5], [6, 10]][i]; return box(x, 0, z, x + 2, 6 - (i % 3), z + 2, S).map((q) => ({ ...q, uv: q.face === 'up' ? [[0, 6 / 16], [2 / 16, 6 / 16], [0, 8 / 16], [2 / 16, 8 / 16]] : [[0, 8 / 16], [2 / 16, 8 / 16], [0, 14 / 16], [2 / 16, 14 / 16]] })); }).flat() };
    if (/candle_cake$|^cake$/.test(n)) return { quads: box(1 + (st.bite_counter ?? 0) * 2, 0, 1, 15, 8, 15, n === 'cake' ? F : this.faces('minecraft:cake')) };
    if (/^(end_rod|\w*lightning_rod)$/.test(n)) return { quads: aim(box(7, 0, 7, 9, 16, 9, S), fd ?? 'up') };
    if (n === 'flower_pot') return { quads: box(5, 0, 5, 11, 6, 11, S) };
    if (n === 'enchanting_table') return { quads: box(0, 0, 0, 16, 12, 16, F) };
    if (n === 'end_portal_frame') return { quads: box(0, 0, 0, 16, 13, 16, F) };
    if (/^daylight_detector/.test(n)) return { quads: box(0, 0, 0, 16, 6, 16, F) };
    if (/sculk_sensor$|^sculk_shrieker$/.test(n)) return { quads: box(0, 0, 0, 16, 8, 16, F) };
    if (n === 'stonecutter_block') return { quads: box(0, 0, 0, 16, 9, 16, F) };
    if (/repeater$|comparator$/.test(n)) return { quads: turn(box(0, 0, 0, 16, 2, 16, F), card) };
    if (/anvil$/.test(n)) return { quads: turn([...box(2, 0, 2, 14, 4, 14, F), ...box(6, 4, 4, 10, 10, 12, F), ...box(3, 10, 0, 13, 16, 16, F)], card + 1) };
    if (/campfire$/.test(n)) { const log = F.down ?? S; const q = [...box(1, 0, 0, 5, 4, 16, log), ...box(11, 0, 0, 15, 4, 16, log), ...box(0, 3, 1, 16, 7, 5, log), ...box(0, 3, 11, 16, 7, 15, log)]; if (!st.extinguished) q.push(...cross(F.up ?? S)); return { quads: turn(q, card) }; }
    if (n === 'hopper') return { quads: [...box(0, 10, 0, 16, 16, 16, F), ...box(4, 4, 4, 12, 10, 12, F), ...(fd === 'down' || !fd ? box(6, 0, 6, 10, 4, 10, F) : turn(box(6, 4, 12, 10, 8, 16, F), TURN[fd] ?? 0))] };
    if (/cauldron$/.test(n)) { const t = { side: F.north ?? S, up: F.up ?? S, down: F.down ?? S }; return { quads: [...box(0, 3, 0, 2, 16, 16, t), ...box(14, 3, 0, 16, 16, 16, t), ...box(2, 3, 0, 14, 16, 2, t), ...box(2, 3, 14, 14, 16, 16, t), ...box(2, 3, 2, 14, 4, 14, { up: F.south ?? S, down: t.down, side: t.side }), ...[[0, 0], [12, 0], [0, 12], [12, 12]].flatMap(([x, z]) => box(x, 0, z, x + 4, 3, z + 4, t)), ...((st.fill_level ?? 0) > 0 ? flat(st.cauldron_liquid === 'lava' ? this.path('still_lava') : F.west ?? S, 5 + st.fill_level * 1.6) : [])] }; }
    if (n === 'lectern') return { quads: turn([...box(0, 0, 0, 16, 2, 16, F), ...box(4, 2, 4, 12, 13, 12, F), ...box(0, 12, 1, 16, 16, 15, F)], card) };
    if (n === 'scaffolding') return { quads: [...box(0, 14, 0, 16, 16, 16, F), ...[[0, 0], [14, 0], [0, 14], [14, 14]].flatMap(([x, z]) => box(x, 0, z, x + 2, 14, z + 2, F))] };
    if (n === 'bamboo') return { quads: box(6.5, 0, 6.5, 9.5, 16, 9.5, S) };
    if (n === 'cocoa') return { quads: turn(box(5, 5, 9, 11, 12, 15, S), card) };
    if (/^(dragon_egg|turtle_egg|sniffer_egg|bell|grindstone|conduit|decorated_pot|dried_ghast)$/.test(n)) return { quads: box(2, 0, 2, 14, n === 'turtle_egg' ? 6 : 14, 14, F) };
    if (/coral_wall_fan$/.test(n)) return { quads: flat(S, 8) };
    if (PLANTS.test(n) && !NOT_PLANT.test(n)) {
      let t = S;
      if (/^(tall_grass|large_fern|lilac|peony|rose_bush|sunflower|pitcher_plant)$/.test(n) && typeof F === 'object') t = st.upper_block_bit ? F.up ?? S : F.down ?? S;
      const hang = st.hanging === true || /weeping_vines|hanging|spore_blossom|cave_vines/.test(n);
      const q = cross(t);
      return { quads: /amethyst|coral$/.test(n) && fd ? aim(q, fd) : hang && /dripstone|spike/.test(n) ? flipY(q) : q };
    }
    if (st.pillar_axis !== undefined) return { quads: lay(box(0, 0, 0, 16, 16, 16, F), st.pillar_axis), cube: true };
    if (st['minecraft:cardinal_direction'] !== undefined) return { quads: turn(box(0, 0, 0, 16, 16, 16, F), card), cube: true };
    if (fd) return { quads: ['up', 'down'].includes(fd) || /shulker|barrel|piston|command|observer|dropper|dispenser/.test(n) ? aim(box(0, 0, 0, 16, 16, 16, F), fd) : turn(box(0, 0, 0, 16, 16, 16, F), TURN[fd] ?? 0), cube: !/piston/.test(n) || true };
    if (NAMED[n]) return full();
    return full();
  }

  /** Bloque del addon: componentes, permutaciones, geometría y materiales. */
  async custom(name, st, b) {
    const q = { block_state: (k) => { const v = st[k]; return v === undefined ? 0 : typeof v === 'boolean' ? +v : v; }, block_property: (k) => st[k] ?? 0, has_block_state: (k) => +(k in st) };
    const ctx = new MolangContext(q);
    const comp = { ...b.components };
    for (const p of Array.isArray(b.permutations) ? b.permutations : []) if (compileMolang(p?.condition ?? 0)(ctx)) Object.assign(comp, p.components);
    const mi = comp['minecraft:material_instances'];
    const fallback = this.faces(name);
    const inst = (k) => { let v = mi?.[k]; for (let i = 0; typeof v === 'string' && i < 5; i++) v = mi[v]; return v?.texture ? v : null; };
    const tex = (face, mat) => {
      if (!mi) return typeof fallback === 'string' ? fallback : fallback[face] ?? fallback.side;
      const m = inst(mat ?? face) ?? inst(face) ?? inst('*');
      if (!m) return 'missing|?';
      const mode = /blend/.test(m.render_method) ? '|blend' : /alpha/.test(m.render_method) ? '|cut' : '|opaque';
      return (this.path(m.texture) ?? 'missing|' + m.texture) + mode + (Object.hasOwn(TINTS, m.tint_method) ? '|tint:' + m.tint_method : '');
    };
    const opt = (q) => { const m = (mi && (inst(q.mat ?? q.face) ?? inst(q.face) ?? inst('*'))) || {}; return { ...q, dim: m.face_dimming !== false, ao: m.ambient_occlusion === false ? 0 : Number.isFinite(m.ambient_occlusion) ? Math.max(0, m.ambient_occlusion) : 1, solid: !/double|alpha|blend/.test(m.render_method ?? 'opaque') || /single_sided/.test(m.render_method) }; };
    const g = comp['minecraft:geometry'];
    const id = typeof g === 'string' ? g : g?.identifier;
    let quads, cube = false;
    if (!id || /geometry\.(full_block|unit_cube)$/.test(id)) { quads = box(0, 0, 0, 16, 16, 16, Object.fromEntries(FACE_ID.map((f) => [f, tex(f)]))); cube = true; }
    else if (/^minecraft:geometry\.cross$/.test(id)) quads = cross(tex('north'));
    else {
      const geo = await geometry(id);
      if (!geo) { this.notes.push(`No se encontró «${id}».`); quads = box(0, 0, 0, 16, 16, 16, 'missing|' + id); } else {
        const vis = typeof g === 'object' ? g.bone_visibility ?? {} : {};
        quads = bake(geo, (n) => (n in vis ? !!(typeof vis[n] === 'boolean' ? vis[n] : compileMolang(vis[n])(ctx)) : true)).map((x) => ({ ...x, tex: tex(x.face, x.mat) + '|full', cull: null, two: true }));
      }
    }
    quads = quads.map((x) => { const q = opt(x); return cube ? q : { ...q, two: !q.solid }; });
    const t = comp['minecraft:transformation'];
    if (t) {
      const r = vec(t.rotation, 0).map((v) => (v * Math.PI) / 180), s = vec(t.scale, 1), d = vec(t.translation, 0);
      const m = new THREE.Matrix4().makeTranslation(0.5 + d[0], 0.5 + d[1], 0.5 + d[2]).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r[0], r[1], r[2], 'ZYX'))).multiply(new THREE.Matrix4().makeScale(...s)).multiply(new THREE.Matrix4().makeTranslation(-0.5, -0.5, -0.5));
      const v = new THREE.Vector3();
      const plain = r.every((x) => !x) && s.every((x) => x === 1) && d.every((x) => !x);
      if (!plain) {
        const moved = s.some((x) => x !== 1) || d.some((x) => x);
        quads = quads.map((x) => ({ ...x, cull: null, p: x.p.map((p) => v.set(...p).applyMatrix4(m).toArray()) }));
        if (moved) cube = false;
      }
    }
    return { quads, cube, glow: Math.min(15, Math.max(0, +comp['minecraft:light_emission'] || 0)) / 15 };
  }

  /** Variante de vallas, muros y paneles según a qué lados se conectan. */
  variant(m, mask) {
    const key = m.key + '#' + mask;
    let v = this.variants.get(key);
    if (v) return v;
    const on = [mask & 1, mask & 2, mask & 4, mask & 8].map(Boolean); // norte, este, sur, oeste
    const T = m.tex, q = [];
    const arm = (...b) => on.forEach((x, i) => { if (x) q.push(...turn(box(...b), [2, 3, 0, 1][i])); });
    if (m.connect === 'fence') { q.push(...box(6, 0, 6, 10, 16, 10, T)); arm(7, 12, 10, 9, 15, 16, T); arm(7, 6, 10, 9, 9, 16, T); } else if (m.connect === 'pane') {
      const edge = typeof T === 'object' ? T.east ?? T.side : T, face = typeof T === 'object' ? T.north ?? T.side : T;
      const t = { up: edge, down: edge, side: face, north: edge, south: edge, east: face, west: face };
      q.push(...box(7, 0, 7, 9, 16, 9, t));
      arm(7, 0, 9, 9, 16, 16, t);
    } else {
      const straight = (on[0] && on[2] && !on[1] && !on[3]) || (on[1] && on[3] && !on[0] && !on[2]);
      if (m.st.wall_post_bit ?? !straight) q.push(...box(4, 0, 4, 12, 16, 12, T));
      const types = ['north', 'east', 'south', 'west'].map((d) => m.st['wall_connection_type_' + d]);
      on.forEach((x, i) => { if (x) q.push(...turn(box(5, 0, 8, 11, types[i] === 'tall' ? 16 : 14, 16, T), [2, 3, 0, 1][i])); });
    }
    this.variants.set(key, v = this.finish(q));
    return v;
  }

  /** Prepara modelos y atlas para una lista de bloques. Devuelve true si el atlas cambió. */
  async prepare(palette) {
    await this.load();
    const fresh = palette.filter((b) => !this.models.has(b.key));
    if (!fresh.length) return false;
    const built = await Promise.all(fresh.map((b) => this.build(b.name, b.states).catch((e) => { this.notes.push(`${b.name}: ${e.message}`); return { quads: box(0, 0, 0, 16, 16, 16, 'missing|x'), cube: true }; })));
    const keys = new Set();
    fresh.forEach((b, i) => {
      const m = built[i];
      m.key = b.key; m.name = b.name;
      this.models.set(b.key, m);
      m.quads.forEach((q) => keys.add(q.tex));
      if (m.connect) (typeof m.tex === 'string' ? [m.tex] : Object.values(m.tex)).forEach((t) => t && keys.add(t));
    });
    let changed = false;
    await Promise.all([...keys].map(async (k) => {
      if (this.tiles.has(k)) return;
      this.tiles.set(k, null);
      this.tiles.set(k, await tile(k, this.terrain.flip));
      changed = true;
    }));
    if (changed || !this.atlas) this.pack();
    for (const m of this.models.values()) if (m.quads && (changed || !m.done)) {
      m.done = this.finish(m.quads);
      m.opaque = !!m.cube && m.quads.length === 6 && m.quads.every((q) => this.tiles.get(q.tex)?.opaque);
    }
    this.variants.clear();
    return true;
  }

  /** Aplana las caras a posiciones/UV finales dentro del atlas. */
  finish(quads) {
    return quads.filter((q) => this.uv.has(q.tex)).map((q) => {
      const [x, y, w, hh] = this.uv.get(q.tex), W = this.atlas.width, H = this.atlas.height, e = 0.03;
      const c = (v) => Math.min(1, Math.max(0, v));
      return { p: q.p.flat(), uv: q.uv.flatMap(([u, v]) => [(x + e + c(u) * (w - 2 * e)) / W, (y + e + c(v) * (hh - 2 * e)) / H]), shade: q.dim === false ? 1 : SHADE[q.face] ?? 0.92, ao: q.ao ?? 1, cull: q.cull ? FACE_ID.indexOf(q.cull) : -1, two: !!q.two, blend: this.tiles.get(q.tex).partial };
    });
  }

  pack() {
    const max = 8192;
    const list = [...this.tiles].filter(([, t]) => t);
    for (let shrink = 0; shrink < 5; shrink++) {
      const items = list.map(([k, t]) => { let s = t; for (let i = 0; i < shrink; i++) if (s.width > 32) s = half(s); return [k, s]; }).sort((a, b) => b[1].height - a[1].height);
      const area = items.reduce((s, [, t]) => s + (t.width + 2) * (t.height + 2), 0);
      let W = 256;
      while (W < max && (W * W < area * 1.15 || items.some(([, t]) => t.width > W))) W *= 2;
      const uv = new Map();
      let x = 0, y = 0, row = 0;
      for (const [k, t] of items) { if (x + t.width > W) { x = 0; y += row + 1; row = 0; } uv.set(k, [x, y, t.width, t.height]); x += t.width + 1; row = Math.max(row, t.height); }
      const H = Math.max(1, y + row);
      if (H > max || items.some(([, t]) => t.width > W)) continue; // aún no caben: se prueban a la mitad
      const data = new Uint8Array(W * H * 4);
      for (const [k, t] of items) { const [tx, ty] = uv.get(k); for (let r = 0; r < t.height; r++) data.set(t.data.subarray(r * t.width * 4, (r + 1) * t.width * 4), ((ty + r) * W + tx) * 4); }
      this.atlas = { width: W, height: H };
      this.uv = uv;
      this.map?.dispose();
      const m = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
      m.magFilter = m.minFilter = THREE.NearestFilter;
      m.needsUpdate = true;
      this.map = m;
      if (!this.solid) {
        this.solid = new THREE.MeshBasicMaterial({ vertexColors: true, alphaTest: 0.4 });
        this.double = new THREE.MeshBasicMaterial({ vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide });
        this.blend = new THREE.MeshBasicMaterial({ vertexColors: true, alphaTest: 0.02, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      }
      for (const x of [this.solid, this.double, this.blend]) { x.map = m; x.needsUpdate = true; }
      return;
    }
    throw new Error('Demasiadas texturas para mostrarlas a la vez');
  }

  /**
   * Malla de un sector. at(x,y,z,capa) devuelve el índice de paleta o -1.
   * @returns {THREE.Group|null}
   */
  mesh(palette, at, [x0, y0, z0], [x1, y1, z1]) {
    const M = palette.map((b) => this.models.get(b.key));
    const out = [bucket(), bucket(), bucket()], corner = [1, 1, 1, 1], solidAt = (x, y, z) => { const i = at(x, y, z, 0); return i >= 0 && M[i]?.opaque ? 1 : 0; };
    const links = (m, x, y, z) => {
      let mask = 0;
      [[0, -1, 'north'], [1, 0, 'east'], [0, 1, 'south'], [-1, 0, 'west']].forEach(([dx, dz, d], i) => {
        const s = m.st['minecraft:connection_' + d] ?? (m.connect === 'wall' ? m.st['wall_connection_type_' + d] : undefined);
        if (s !== undefined) { if (s === true || s === 'short' || s === 'tall') mask |= 1 << i; return; }
        const o = M[at(x + dx, y, z + dz, 0)];
        if (o && (o.opaque || (o.connect && (o.connect === m.connect ? o.group === m.group : m.connect !== 'fence' && o.connect !== 'fence')) || (/fence_gate$/.test(o.name) && m.connect !== 'pane'))) mask |= 1 << i;
      });
      return mask;
    };
    for (let layer = 0; layer < 2; layer++) for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) {
      const pi = at(x, y, z, layer);
      if (pi < 0) continue;
      const m = M[pi];
      if (!m) continue;
      const quads = m.connect ? this.variant(m, links(m, x, y, z)) : m.done;
      for (const q of quads) {
        if (q.cull >= 0) {
          const d = DIRS[FACE_ID[q.cull]];
          const ni = at(x + d[0], y + d[1], z + d[2], 0), o = M[ni];
          if (o && (o.opaque || (ni === pi && m.cube && q.blend) || (m.liquid && o.liquid === m.liquid))) continue;
          if (m.liquid && M[at(x + d[0], y + d[1], z + d[2], 1)]?.liquid === m.liquid) continue;
        } else if (m.liquid) { const o = at(x, y + 1, z, 0), o1 = at(x, y + 1, z, 1); if (M[o]?.liquid === m.liquid || M[o1]?.liquid === m.liquid) continue; }
        let ao = null;
        if (q.cull >= 0 && q.ao && !m.liquid) {
          // Oclusión ambiental: cada esquina se oscurece según los bloques que la tapan
          const d = DIRS[FACE_ID[q.cull]], a = d[0] ? 1 : 0, b = d[2] ? 1 : 2;
          for (let k = 0; k < 4; k++) {
            const s = [d[0], d[1], d[2]], t = [d[0], d[1], d[2]], c = [d[0], d[1], d[2]], u = q.p[k * 3 + a] > 0.5 ? 1 : -1, v = q.p[k * 3 + b] > 0.5 ? 1 : -1;
            s[a] += u; t[b] += v; c[a] += u; c[b] += v;
            const p = solidAt(x + s[0], y + s[1], z + s[2]), r = solidAt(x + t[0], y + t[1], z + t[2]), n = p && r ? 3 : p + r + solidAt(x + c[0], y + c[1], z + c[2]);
            if (n) ao = corner;
            corner[k] = AO[n] ** q.ao;
          }
        }
        out[q.blend ? 2 : q.two ? 1 : 0].add(q, x, y, z, ao);
      }
    }
    const g = new THREE.Group();
    [this.solid, this.double, this.blend].forEach((mat, i) => { const geo = out[i].geometry(); if (geo) { const me = new THREE.Mesh(geo, mat); me.renderOrder = i; me.matrixAutoUpdate = false; g.add(me); } });
    return g.children.length ? g : null;
  }

  /** Luz del ambiente; los bloques que emiten luz se ven iluminados igualmente. */
  light(rgb) {
    const g = Math.max(0, ...[...this.models.values()].map((m) => m.glow ?? 0));
    for (const m of [this.solid, this.double, this.blend]) m?.color.setRGB(...rgb.map((x) => Math.max(x, g)));
  }

  /** Un bloque suelto o, con around, una base de 3×3 con otro encima para ver uniones y sombras. */
  async single(name, states, around = false) {
    const b = { name, states, key: blockKey(name, states) };
    await this.prepare([b]);
    const has = around ? (x, y, z) => (y === 0 && Math.abs(x) < 2 && Math.abs(z) < 2) || (y === 1 && !x && !z) : (x, y, z) => !(x | y | z);
    const g = this.mesh([b], (x, y, z, l) => (!l && has(x, y, z) ? 0 : -1), around ? [-1, 0, -1] : [0, 0, 0], around ? [2, 2, 2] : [1, 1, 1]) ?? new THREE.Group();
    const o = new THREE.Group();
    g.position.set(-0.5, 0, -0.5);
    o.add(g);
    return o;
  }

  dispose() { this.map?.dispose(); for (const m of [this.solid, this.double, this.blend]) m?.dispose(); }
}

const one = (f) => (typeof f === 'string' ? f : f.side ?? f.up ?? f.north ?? Object.values(f)[0]);

/** Búfer que crece sin crear objetos por vértice. */
function bucket() {
  let n = 0, cap = 256, pos = new Float32Array(cap * 12), uv = new Float32Array(cap * 8), col = new Uint8Array(cap * 12), turned = new Uint8Array(cap);
  return {
    add(q, x, y, z, ao) {
      if (n === cap) { cap *= 2; const a = new Float32Array(cap * 12), b = new Float32Array(cap * 8), c = new Uint8Array(cap * 12), d = new Uint8Array(cap); a.set(pos); b.set(uv); c.set(col); d.set(turned); pos = a; uv = b; col = c; turned = d; }
      const o = n * 12, s = q.shade * 255;
      for (let i = 0; i < 12; i += 3) { pos[o + i] = q.p[i] + x; pos[o + i + 1] = q.p[i + 1] + y; pos[o + i + 2] = q.p[i + 2] + z; }
      uv.set(q.uv, n * 8);
      if (ao) { for (let k = 0; k < 4; k++) col.fill(s * ao[k], o + k * 3, o + k * 3 + 3); turned[n] = ao[0] + ao[3] > ao[1] + ao[2] ? 1 : 0; } else { col.fill(s, o, o + 12); turned[n] = 0; }
      n++;
    },
    geometry() {
      if (!n) return null;
      const idx = new Uint32Array(n * 6);
      for (let i = 0; i < n; i++) { const a = i * 4, b = i * 6; if (turned[i]) { idx[b] = a; idx[b + 1] = a + 2; idx[b + 2] = a + 3; idx[b + 3] = a; idx[b + 4] = a + 3; idx[b + 5] = a + 1; continue; } idx[b] = a; idx[b + 1] = a + 2; idx[b + 2] = a + 1; idx[b + 3] = a + 2; idx[b + 4] = a + 3; idx[b + 5] = a + 1; }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos.slice(0, n * 12), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv.slice(0, n * 8), 2));
      g.setAttribute('color', new THREE.BufferAttribute(col.slice(0, n * 12), 3, true));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      return g;
    },
  };
}

/** Geometría de Bedrock a caras fijas en coordenadas de bloque. */
function bake(geo, visible) {
  const D = Math.PI / 180, mats = new Map(), byName = new Map(geo.bones.map((b) => [b.name, b]));
  const matrix = (b, d = 0) => {
    if (!b || d > 64) return new THREE.Matrix4();
    if (mats.has(b.name)) return mats.get(b.name);
    const p = vec(b.pivot, 0), r = vec(b.rotation, 0);
    const m = matrix(byName.get(b.parent), d + 1).clone().multiply(new THREE.Matrix4().makeTranslation(-p[0], p[1], p[2])).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-r[0] * D, -r[1] * D, r[2] * D, 'ZYX'))).multiply(new THREE.Matrix4().makeTranslation(p[0], -p[1], -p[2]));
    mats.set(b.name, m);
    return m;
  };
  const v = new THREE.Vector3(), out = [];
  for (const b of geo.bones) {
    if (!visible(b.name)) continue;
    const m = matrix(b);
    for (const c of b.cubes ?? []) for (const q of cubeQuads(c, b, geo.tw, geo.th)) out.push({ ...q, p: q.p.map((p) => { v.set(...p).applyMatrix4(m); return [v.x / 16 + 0.5, v.y / 16, v.z / 16 + 0.5]; }) });
  }
  return out;
}

const half = (t) => { const w = t.width >> 1, hh = Math.max(1, t.height >> 1), d = new Uint8ClampedArray(w * hh * 4); for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) d.set(t.data.subarray((y * 2 * t.width + x * 2) * 4, (y * 2 * t.width + x * 2) * 4 + 4), (y * w + x) * 4); return { ...t, width: w, height: hh, data: d }; };

/** Un fotograma de una tira animada: el primero o, si alguno está vacío (texturas que aparecen poco a poco), el más visible. */
function frame(img, animated) {
  const n = img.width * img.width * 4;
  let best = 0, top = -1, first = 0;
  for (let f = 0; animated && f < img.data.length / n; f++) {
    let sum = 0;
    for (let i = f * n + 3; i < (f + 1) * n; i += 4) sum += img.data[i];
    if (!f) first = sum;
    if (sum > top) { top = sum; best = f; }
  }
  if (first > top / 2) best = 0;
  return { width: img.width, height: img.width, data: img.data.slice(best * n, (best + 1) * n) };
}

/** Imagen lista para el atlas: recorta animaciones y aplica tintes. */
async function tile(key, flip) {
  const [path, ...flags] = key.split('|');
  let img = path === 'missing' ? null : await texture(path);
  img = img ? { width: img.width, height: img.height, data: img.data } : missingTexture();
  if ((!flags.includes('full') || flip.has(path)) && img.height > img.width && img.height % img.width === 0) img = frame(img, flip.has(path));
  const over = flags.includes('over') || /grass_side$/.test(path);
  const own = flags.find((x) => x.startsWith('tint:'))?.slice(5);
  const tint = own ? TINTS[own] : over ? [145, 189, 89] : TINT.find(([re]) => re.test(path))?.[1];
  if (tint) {
    const d = new Uint8ClampedArray(img.data), water = /water/.test(path);
    for (let i = 0; i < d.length; i += 4) {
      const a = over ? d[i + 3] / 255 : 1;
      for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * (1 - a) + ((d[i + c] * tint[c]) / 255) * a;
      if (over) d[i + 3] = 255; else if (water) d[i + 3] = 165;
    }
    img = { ...img, data: d };
  }
  if (flags.includes('opaque')) { const d = new Uint8ClampedArray(img.data); for (let i = 3; i < d.length; i += 4) d[i] = 255; return { ...img, data: d, opaque: true, partial: false }; }
  let opaque = true, partial = 0;
  for (let i = 3; i < img.data.length; i += 4) { const a = img.data[i]; if (a < 250) { opaque = false; if (a > 25 && a < 230) partial++; } }
  // Las máscaras de alfa pequeñas no convierten el bloque en translúcido
  return { ...img, opaque, partial: flags.includes('cut') ? false : flags.includes('blend') ? !opaque : partial > img.data.length / 4 / 8 };
}
