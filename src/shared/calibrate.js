/**
 * Conocimiento de referencia para filtrar falsos avisos del esquema de validación.
 *
 * Para cada tipo se guarda qué propiedades existen de verdad («padre>clave:tipo»), según
 * los archivos vanilla del juego y los esquemas de Microsoft. Se recalcula en cada
 * actualización de librerías, así que se adapta solo a los cambios del juego.
 */
import { TYPES, jsonType } from './filetypes.js';

const kind = (v) => (v === null ? 'n' : Array.isArray(v) ? 'a' : { object: 'o', string: 's', number: 'd', boolean: 'b' }[typeof v]);
export const KIND_NAME = { object: 'o', array: 'a', string: 's', number: 'd', integer: 'd', boolean: 'b', null: 'n' };

export function createCalibration() {
  const known = new Map(TYPES.map((t) => [t.id, new Set()]));
  const walk = (set, v, parent, d) => {
    if (d > 60 || !v || typeof v !== 'object') return;
    if (Array.isArray(v)) { for (const x of v) walk(set, x, parent, d + 1); return; }
    for (const [k, x] of Object.entries(v)) { set.add(`${parent}>${k}:${kind(x)}`); walk(set, x, k, d + 1); }
  };
  return {
    addVanilla(pack, rel, json) {
      const t = jsonType(pack, rel);
      if (t && t.id !== 'bp_recipe' && t.id !== 'rp_model' && t.id !== 'rp_animation') walk(known.get(t.id), json, '', 0);
    },
    /** @param {(path:string)=>object|null} get esquema de Microsoft por ruta relativa */
    addMicrosoft(get) {
      for (const t of TYPES) {
        if (!t.ms) continue;
        const set = known.get(t.id), seen = new Set();
        const visit = (s, file, parent, d) => {
          if (!s || typeof s !== 'object' || d > 40) return;
          if (typeof s.$ref === 'string') {
            const [f, frag] = s.$ref.split('#');
            const target = f ? new URL(f, 'x://h/' + file).pathname.slice(1) : file;
            const id = `${target}#${frag ?? ''}|${parent}`;
            if (!seen.has(id)) {
              seen.add(id);
              let n = get(target);
              for (const p of (frag ?? '').split('/').filter(Boolean)) n = n && Object.hasOwn(n, p) ? n[p] : null;
              visit(n, target, parent, d + 1);
            }
          }
          for (const [k, p] of Object.entries(s.properties ?? {})) {
            for (const x of types(p)) set.add(`${parent}>${k}:${x}`);
            visit(p, file, k, d + 1);
          }
          for (const k of ['oneOf', 'anyOf', 'allOf']) for (const x of s[k] ?? []) visit(x, file, parent, d + 1);
          for (const k of ['items', 'additionalProperties', 'then', 'else']) for (const x of [].concat(s[k] ?? [])) visit(x, file, parent, d + 1);
        };
        visit(get(t.ms), t.ms, '', 0);
      }
    },
    toJSON: () => Object.fromEntries([...known].filter(([, s]) => s.size).map(([k, s]) => [k, [...s]])),
  };
}

function types(p) {
  if (!p || typeof p !== 'object') return ['?'];
  const direct = [].concat(p.type ?? []).map((t) => KIND_NAME[t]).filter(Boolean);
  const nested = [...(p.oneOf ?? []), ...(p.anyOf ?? [])].flatMap(types);
  const all = [...new Set([...direct, ...nested])];
  return all.length ? all : ['?'];
}
