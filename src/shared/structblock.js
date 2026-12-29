/** Bloques de una estructura: nombres, estados, y cómo cambian al girar o reflejar. */
import { T } from './nbt.js';

/** Ancho y fondo máximos de una pieza generada. El alto no cuenta: comprobado en el juego, 64 × 70 × 64 sale y 65 de fondo no. */
export const MAX_PIECE = 64;
export const tooWide = (size) => size[0] > MAX_PIECE || size[2] > MAX_PIECE;

// ---------- NBT ----------
export const get = (m, k) => m?.get?.(k)?.v;
/** Copia independiente de un valor NBT. */
export function cloneNbt(t, v) {
  if (t === T.Compound) return new Map([...v].map(([k, x]) => [k, { t: x.t, v: cloneNbt(x.t, x.v) }]));
  if (t === T.List) return { t: v.t, items: ArrayBuffer.isView(v.items) ? v.items.slice() : v.items.map((x) => cloneNbt(v.t, x)) };
  return ArrayBuffer.isView(v) ? v.slice() : v;
}

// ---------- Nombres ----------
export const AIR = new Set(['minecraft:air', 'minecraft:cave_air', 'minecraft:void_air']);
export const isWater = (n) => /^minecraft:(flowing_)?water$/.test(n);
const full = (n) => (n.includes(':') ? n : 'minecraft:' + n);
const short = (n) => n.replace(/^minecraft:/, '');
export const label = (b) => (!b ? 'vacío' : short(b.name) + (Object.keys(b.states).length ? `[${Object.entries(b.states).map(([k, v]) => `${short(k)}=${v}`).join(',')}]` : ''));

/** Separa «oak_stairs[weirdo_direction=1,upside_down_bit=true]». */
export function splitBlock(spec) {
  if (spec && typeof spec === 'object' && typeof spec.name === 'string') return { name: full(spec.name), states: { ...spec.states } };
  const m = typeof spec === 'string' && /^\s*([\w.:*/-]+)\s*(?:\[(.*)\])?\s*$/.exec(spec);
  if (!m) throw new Error(`Bloque no válido: ${JSON.stringify(spec)}. Ejemplo: "stone" o "oak_stairs[weirdo_direction=1]"`);
  const states = {};
  for (const p of (m[2] ?? '').split(',').filter((x) => x.trim())) {
    const i = p.indexOf('=');
    if (i < 1) throw new Error(`Estado no válido «${p.trim()}» en «${spec}»: se escribe nombre=valor`);
    const v = p.slice(i + 1).trim().replace(/^"|"$/g, '');
    states[p.slice(0, i).trim().replace(/^"|"$/g, '')] = v === 'true' ? true : v === 'false' ? false : /^-?\d+$/.test(v) ? +v : v;
  }
  return { name: full(m[1]), states };
}
/** Valores que conviene poner cuando no se indican: lo que haría un jugador al colocarlo. */
const USUAL = { 'minecraft:block_face': 'up', persistent_bit: true, facing_direction: null };

/**
 * Bloque listo para colocar. blocks: Map nombre → { estado: [valores] }, o null si no hay datos del juego.
 */
export function makeBlock(spec, blocks) {
  const b = splitBlock(spec);
  if (!blocks) return b;
  const props = blocks.get(b.name);
  if (!props) { const w = short(b.name).split(/[_:]/).filter((x) => x.length > 2), near = [...blocks.keys()].map((n) => [w.filter((x) => n.includes(x)).length, n]).filter((x) => x[0]).sort((a, c) => c[0] - a[0] || a[1].length - c[1].length).slice(0, 6).map((x) => short(x[1])); throw new Error(`No existe el bloque «${b.name}»${near.length ? `. Parecidos: ${near.join(', ')}` : ''}`); }
  const states = {};
  for (const [k, v] of Object.entries(b.states)) {
    const key = Object.hasOwn(props, k) ? k : Object.hasOwn(props, 'minecraft:' + k) ? 'minecraft:' + k : null;
    if (!key) throw new Error(`«${short(b.name)}» no tiene el estado «${k}». Tiene: ${Object.keys(props).join(', ') || 'ninguno'}`);
    const ok = props[key].find((x) => x === v || (typeof x === 'boolean' && +x === v) || String(x) === String(v));
    if (ok === undefined) throw new Error(`«${k}» de «${short(b.name)}» no admite «${v}». Valores: ${props[key].slice(0, 20).join(', ')}`);
    states[key] = ok;
  }
  for (const [k, l] of Object.entries(props)) if (!Object.hasOwn(states, k)) states[k] = USUAL[k] != null && l.includes(USUAL[k]) ? USUAL[k] : l[0];
  return { name: b.name, states };
}

/** ¿Deja pasar a una criatura? own(nombre) responde por los bloques del addon, o undefined si no se sabe. */
const OPEN = /^((cave_|void_)?air|structure_void|light_block.*|.*(sapling|torch|button|pressure_plate|_sign|banner|carpet|rail|tulip|orchid|roots|sprouts|fungus|fern|_grass|vines?|vines_.*|lichen|vein|clump|coral|coral_fan|wall_fan|flower|petals|wildflowers|bush|daisy|bluet|allium|poppy|dandelion|valley|rose|propagule|eyeblossom|seagrass|kelp|wart|wheat|carrots|potatoes|beetroot|stem|mushroom|moss|litter|lilac|peony|reeds|web|wire|tripwire_hook|lever|fire|portal|redstone_torch|ladder|cobweb|snow_layer|frame|dripleaf|pickle|egg|blossom))$/;
const SOLID = /^(.*(_block|_stem_block)|moss_block|pale_moss_block|(crimson|warped|mushroom)_stem|stripped_.*_stem|big_dripleaf|dragon_egg|turtle_egg|sniffer_egg|sea_pickle|nether_wart_block|warped_wart_block|melon_block|snow|dried_ghast|rail_.*|dirt_with_roots|(muddy_)?mangrove_roots|chorus_flower|end_portal_frame)$/;
export function passable(b, own) {
  if (!b) return false;
  if (AIR.has(b.name)) return true;
  if (!b.name.startsWith('minecraft:')) return own?.(b.name) === true;
  const n = short(b.name);
  if (isWater(b.name)) return true;
  if (SOLID.test(n)) return false;
  if (/_door$|trapdoor$|fence_gate$/.test(n)) return !!b.states.open_bit || (/_door$/.test(n) && n !== 'iron_door');
  return OPEN.test(n);
}
/** Bloques en los que se puede apoyar otro: enteros y sin huecos. */
const PARTIAL = /slab|stairs|fence|wall$|pane|bars|door|chest|anvil|bed$|lantern|chain|campfire|cauldron|hopper|pot$|skull|head$|candle|cake|egg|pickle|rod$|dripstone|cactus|bamboo|bell|grindstone|lectern|table_?$|scaffolding|sensor|shrieker|dripleaf|azalea$|conduit|cocoa|_shelf$|spike|bud$|cluster$|repeater|comparator|detector|water|lava/;
export const fullBlock = (b, own) => !!b && !passable(b, own) && (b.name.startsWith('minecraft:') ? !PARTIAL.test(short(b.name)) || /_block$|bookshelf|double/.test(b.name) : own?.(b.name) !== true);
/** Adorno: ni aire ni pared. */
export const isDecor = (b) => !!b && !AIR.has(b.name) && passable(b) && !isWater(b.name);
/** Cuelga del bloque de arriba. */
export const hangs = (b) => !!b && (b.states.hanging === true || /weeping_vines|cave_vines|hanging_roots|spore_blossom|pale_hanging_moss|hanging_sign/.test(b.name) || (b.name === 'minecraft:vine' && !b.states.vine_direction_bits));

// ---------- Giros y reflejos ----------
const NEXT = { south: 'west', west: 'north', north: 'east', east: 'south' };
/** Transformación: cuartos de vuelta en el sentido del reloj visto desde arriba, después del reflejo en x o z. */
export function makeTurn(degrees = 0, mirror = null) {
  const q = ((Math.round(degrees / 90) % 4) + 4) % 4;
  if (degrees % 90) throw new Error('Solo se puede girar 90, 180 o 270 grados');
  if (mirror && mirror !== 'x' && mirror !== 'z') throw new Error('mirror debe ser "x" (cambia este por oeste) o "z" (cambia norte por sur)');
  const dir = (d) => { if (mirror === 'x' && (d === 'east' || d === 'west')) d = d === 'east' ? 'west' : 'east'; if (mirror === 'z' && (d === 'north' || d === 'south')) d = d === 'north' ? 'south' : 'north'; for (let i = 0; i < q && NEXT[d]; i++) d = NEXT[d]; return d; };
  /** Ángulo donde 0 es sur y 90 oeste, como el del juego. */
  const yaw = (a) => { let y = mirror === 'x' ? -a : mirror === 'z' ? 180 - a : a; y = (y + q * 90) % 360; return y > 180 ? y - 360 : y <= -180 ? y + 360 : y; };
  /** Posición dentro de una caja; cell: casilla (true) o punto. Devuelve la posición en la caja girada. */
  const pos = ([x, y, z], [sx, , sz], cell = true) => {
    const e = cell ? 1 : 0;
    if (mirror === 'x') x = sx - e - x; if (mirror === 'z') z = sz - e - z;
    for (let i = 0; i < q; i++) { [x, z] = [sz - e - z, x]; [sx, sz] = [sz, sx]; }
    return [x, y, z];
  };
  return { q, mirror, dir, yaw, pos, size: ([x, y, z]) => (q % 2 ? [z, y, x] : [x, y, z]), none: !q && !mirror };
}
const FACES = ['down', 'up', 'north', 'south', 'west', 'east'], WEIRD = ['east', 'west', 'south', 'north'], SIDES = ['north', 'east', 'south', 'west'];
const RAILS = ['north south', 'east west', 'up east', 'up west', 'up north', 'up south', 'east south', 'south west', 'north west', 'east north'];
const code = (list, v, t) => { const i = list.indexOf(t.dir(list[v])); return i < 0 ? v : i; };
const bits = (order, v, t) => { let o = 0; order.forEach((d, i) => { if (v & (1 << i)) o |= 1 << order.indexOf(t.dir(d)); }); return o; };

/** Estados de un bloque después de girarlo. */
export function turnStates(name, states, t) {
  if (t.none) return states;
  const out = {}, n = short(name), odd = t.q % 2 === 1;
  for (let [k, v] of Object.entries(states)) {
    const side = /^(wall_connection_type_|minecraft:connection_|redstone_|pale_moss_carpet_side_)(north|east|south|west)$/.exec(k);
    if (side) k = side[1] + t.dir(side[2]);
    else switch (k) {
      case 'minecraft:cardinal_direction': case 'minecraft:facing_direction': case 'minecraft:block_face': case 'torch_facing_direction': v = t.dir(v); break;
      case 'facing_direction': v = code(FACES, v, t); break;
      case 'weirdo_direction': v = code(WEIRD, v, t); break;
      case 'direction': v = code(/trapdoor$/.test(n) ? WEIRD : /_door$/.test(n) ? ['east', 'south', 'west', 'north'] : ['south', 'west', 'north', 'east'], v, t); break;
      case 'coral_direction': v = code(['west', 'east', 'north', 'south'], v, t); break;
      case 'coral_fan_direction': if (odd) v = v ? 0 : 1; break;
      case 'pillar_axis': case 'portal_axis': if (odd) v = { x: 'z', z: 'x' }[v] ?? v; break;
      case 'lever_direction': v = /_/.test(v) ? (odd ? v.replace(/north_south|east_west/, (m) => (m === 'north_south' ? 'east_west' : 'north_south')) : v) : t.dir(v); break;
      case 'orientation': v = String(v).split('_').map(t.dir).join('_'); break;
      case 'rotation': if (n === 'jigsaw' && states.facing_direction < 2) v = code(SIDES, v, t); break;
      case 'ground_sign_direction': v = Math.round(((t.yaw(v * 22.5) + 360) % 360) / 22.5) % 16; break;
      case 'vine_direction_bits': v = bits(['south', 'west', 'north', 'east'], v, t); break;
      case 'multi_face_direction_bits': v = bits(['down', 'up', 'south', 'west', 'north', 'east'], v, t); break;
      case 'rail_direction': { const w = RAILS[v]?.split(' ').map(t.dir); if (w) { const i = RAILS.findIndex((r) => r.split(' ').every((x) => w.includes(x)) && w.every((x) => r.split(' ').includes(x))); if (i >= 0) v = i; } break; }
      case 'huge_mushroom_bits': if (v >= 1 && v <= 9) { const [x, , z] = t.pos([(v - 1) % 3, 0, Math.floor((v - 1) / 3)], [3, 1, 3]); v = z * 3 + x + 1; } break;
      case 'minecraft:corner': if (t.mirror) v = String(v).replace(/left|right/, (m) => (m === 'left' ? 'right' : 'left')); break;
      case 'door_hinge_bit': if (t.mirror) v = !v; break;
      default:
    }
    out[k] = v;
  }
  return out;
}
/** Estados propios del addon que parecen una dirección: el programa no sabe cómo girarlos. */
export const oddStates = (b) => (b.name.startsWith('minecraft:') ? [] : Object.keys(b.states).filter((k) => !k.startsWith('minecraft:') && /dir|facing|rot|axis|orient/i.test(k)));

/** Datos de bloque después de girar: calaveras y cofres de shulker guardan ahí su orientación. */
export function turnData(be, t) {
  const r = be.get('Rotation');
  if (r?.t === T.Float) r.v = t.yaw(r.v);
  const f = be.get('facing');
  if (f?.t === T.Byte) f.v = code(FACES, f.v, t);
}
export { SIDES };
