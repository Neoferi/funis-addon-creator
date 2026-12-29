/** Estados de un bloque del addon: los suyos y los que añaden sus «traits». */
const TRAITS = { 'minecraft:cardinal_direction': ['south', 'north', 'east', 'west'], 'minecraft:facing_direction': ['down', 'up', 'north', 'south', 'west', 'east'], 'minecraft:block_face': ['down', 'up', 'north', 'south', 'west', 'east'], 'minecraft:vertical_half': ['bottom', 'top'] };
/** @returns {{id?:string, states:object, open:boolean}} open: se puede atravesar */
export function ownBlock(j) {
  const b = j?.['minecraft:block'], d = b?.description ?? {}, st = {};
  for (const [k, v] of Object.entries({ ...d.properties, ...d.states })) st[k] = Array.isArray(v) ? v : Number.isInteger(v?.values?.min) && Number.isInteger(v.values.max) ? Array.from({ length: Math.min(256, v.values.max - v.values.min + 1) }, (_, i) => v.values.min + i) : [];
  for (const t of Object.values(d.traits ?? {})) for (const k of t?.enabled_states ?? []) if (k === 'minecraft:cardinal_connections') for (const q of ['north', 'east', 'south', 'west']) st['minecraft:connection_' + q] = [false, true]; else if (TRAITS[k]) st[k] = TRAITS[k];
  for (const k of Object.keys(st)) if (!st[k].length) delete st[k];
  return { id: d.identifier, states: st, open: b?.components?.['minecraft:collision_box'] === false };
}
