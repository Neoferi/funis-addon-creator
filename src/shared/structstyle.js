/** Cambia una familia de bloques por otra: oak_planks, oak_stairs, oak_fence… por sus parejas de spruce. */
const OAK = { wooden_door: 'oak_door', trapdoor: 'oak_trapdoor', fence_gate: 'oak_fence_gate', wooden_button: 'oak_button', wooden_pressure_plate: 'oak_pressure_plate', standing_sign: 'oak_standing_sign', wall_sign: 'oak_wall_sign', darkoak_standing_sign: 'dark_oak_standing_sign', darkoak_wall_sign: 'dark_oak_wall_sign' };
const BACK = Object.fromEntries(Object.entries(OAK).map(([a, b]) => [b, a]));
const PART = /_(planks|log|wood|leaves|stairs|slab|double_slab|fence|fence_gate|door|trapdoor|button|pressure_plate|standing_sign|wall_sign|hanging_sign|sapling|shelf|bricks|brick_stairs|brick_slab|brick_double_slab|brick_wall|wall|pillar|wool|carpet|concrete|concrete_powder|terracotta|glazed_terracotta|stained_glass|stained_glass_pane|stem|hyphae|block|candle|shulker_box)$/;
const norm = (n) => OAK[n] ?? n, short = (n) => n.replace(/^minecraft:/, '');
/** Familias que se reconocen en unos nombres. */
export function families(names) {
  const m = new Map();
  for (const x of names) { const n = norm(short(x)), p = PART.exec(n); if (!p) continue; const f = n.slice(0, p.index).replace(/^stripped_/, ''); if (f) m.set(f, (m.get(f) ?? 0) + 1); }
  return [...m].filter(([, k]) => k > 0).sort((a, b) => b[1] - a[1]).map(([f]) => f);
}
/** Parejas para replace_palette y lo que no tiene pareja. exists(nombre completo) dice si el bloque existe. */
export function styleMap(names, from, to, exists = () => true) {
  const map = {}, none = [];
  for (const x of new Set(names)) {
    const n = norm(short(x)), i = n === from ? 0 : n.startsWith(from + '_') ? 0 : n.startsWith('stripped_' + from + '_') ? 9 : -1;
    if (i < 0 || !(n.length === from.length + i || PART.test(n.slice(i)))) continue;
    // «dark_oak_planks» no es de la familia «oak», y «stone_brick_stairs» no es «stone»
    const rest = n.slice(i + from.length), tail = ['', rest, /_log$/.test(rest) ? '_stem' : /_wood$/.test(rest) ? '_hyphae' : /_stem$/.test(rest) ? '_log' : /_hyphae$/.test(rest) ? '_wood' : null].filter((v) => v !== null);
    if (/^_brick/.test(rest) && !/brick$/.test(from)) continue;
    const hit = tail.slice(1).map((v) => n.slice(0, i) + to + v).flatMap((v) => [BACK[v] ?? v, v]).find((v) => exists('minecraft:' + v));
    if (hit && 'minecraft:' + hit !== x) map[x] = 'minecraft:' + hit; else if (!hit) none.push(short(x));
  }
  return { map, none };
}
