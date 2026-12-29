/**
 * Formas de escribir un componente que Minecraft cambió: con el format_version nuevo, la antigua impide que cargue la criatura o el bloque entero.
 * Las versiones salen de las notas oficiales y se probaron una a una en el servidor dedicado 1.26.71.
 */
import { compare } from './apiversion.js';
const obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x), known = (v) => /^\d+\.\d+\.\d+$/.test(String(v ?? ''));
const from = (fv, v) => known(fv) && compare(String(fv), v) >= 0;
const box = (b) => (obj(b) && Array.isArray(b.origin) && Array.isArray(b.size) ? { min: [b.origin[0] + 8, b.origin[1], b.origin[2] + 8], max: [b.origin[0] + 8 + b.size[0], b.origin[1] + b.size[1], b.origin[2] + 8 + b.size[2]] } : b);

/** Cada regla: desde cuándo, qué hay mal (o null) y cómo se escribe ahora. `at` es el camino dentro del componente. */
const RULES = {
  entity: {
    'minecraft:pushable': [{ since: '1.26.10', at: [], bad: () => true, tell: '«minecraft:pushable» ya no existe: usa «minecraft:pushable_by_block» y «minecraft:pushable_by_entity».', split: (v) => ({ ...(v?.is_pushable_by_piston === false ? {} : { 'minecraft:pushable_by_block': {} }), ...(v?.is_pushable === false ? {} : { 'minecraft:pushable_by_entity': {} }) }) }],
    'minecraft:behavior.random_fly': ['y_offset', 'avoid_damage_blocks'].map((k) => ({ since: '1.26.30', at: [k], bad: (v) => v !== undefined, tell: `«${k}» ya no vale en «minecraft:behavior.random_fly»: quítalo.`, next: () => undefined })),
    'minecraft:projectile': [{ since: '1.26.50', at: ['on_hit', 'impact_damage', 'damage'], bad: (v) => v !== undefined && !obj(v), tell: 'El daño del proyectil se escribe ahora con mínimo y máximo: { "min": 4, "max": 4 }.', next: (v) => (Array.isArray(v) ? { min: v[0], max: v[1] ?? v[0] } : { min: v, max: v }) }],
  },
  block: {
    'minecraft:destructible_by_mining': [{ since: '1.26.70', at: ['seconds_to_destroy'], bad: (v) => v !== undefined, tell: '«seconds_to_destroy» se llama ahora «base_time_to_destroy».', rename: 'base_time_to_destroy' }],
    'minecraft:collision_box': [
      { since: '1.26.60', at: [], bad: (v, fv) => obj(v) && !from(fv, '1.26.70'), tell: 'La caja de choque va ahora dentro de una lista: [{ "origin": …, "size": … }].', next: (v) => [v] },
      { since: '1.26.70', at: [], bad: (v) => obj(v) || (Array.isArray(v) && v.some((x) => obj(x) && (x.origin || x.size))), tell: 'La caja de choque se escribe ahora como lista de esquinas, de 0 a 16: [{ "min": [2, 0, 2], "max": [14, 8, 14] }].', next: (v) => [v].flat().map(box) }],
  },
};
const read = (o, at) => at.reduce((x, k) => (obj(x) ? x[k] : undefined), o);

/** Componentes escritos como los pide esa versión de formato. No cambia los que recibe. */
export function forFormat(kind, components, fv) {
  const out = {};
  for (const [k, v0] of Object.entries(components)) {
    const rules = (RULES[kind][k] ?? []).filter((r) => from(fv, r.since) && r.bad(read(v0, r.at), fv)); let v = rules.length ? structuredClone(v0) : v0, gone = false;
    for (const r of rules) {
      if (r.split) { Object.assign(out, r.split(v)); gone = true; continue; }
      if (!r.at.length) { v = r.next(v); continue; }
      const up = read(v, r.at.slice(0, -1)), key = r.at.at(-1), old = up[key], next = r.rename ? old : r.next(old); delete up[key]; if (next !== undefined) up[r.rename ?? key] = next;
    }
    if (!gone) out[k] = v;
  }
  return out;
}
/** Lo que impedirá cargar el archivo en su propia versión de formato. @returns {{path:(string|number)[], message:string}[]} */
export function outdated(json) {
  const kind = obj(json?.['minecraft:entity']) ? 'entity' : obj(json?.['minecraft:block']) ? 'block' : null; if (!kind) return [];
  const fv = json.format_version, root = 'minecraft:' + kind, j = json[root], out = [], lists = [[[root, 'components'], j.components], ...Object.entries(obj(j.component_groups) ? j.component_groups : {}).map(([g, c]) => [[root, 'component_groups', g], c]), ...(Array.isArray(j.permutations) ? j.permutations : []).map((p, i) => [[root, 'permutations', i, 'components'], p?.components])];
  for (const [path, c] of lists) if (obj(c)) for (const [k, v] of Object.entries(c)) for (const r of RULES[kind][k] ?? []) if (from(fv, r.since) && r.bad(read(v, r.at), fv)) out.push({ path: [...path, k, ...r.at], message: `${r.tell} Con format_version ${fv}, el juego no carga ${kind === 'entity' ? 'la criatura' : 'el bloque'}.` });
  return out;
}
