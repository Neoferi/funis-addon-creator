/** Partículas: en qué orden se calcula todo, qué variables pone y lee cada campo, y cuánto vale una expresión con el tiempo. */
import { compileMolang } from './molang.js';
import { ParticleSystem, compileEffect } from './particles.js';
import { PARTICLE_VARS } from './molanghints.js';

const C = (k) => ['particle_effect', 'components', 'minecraft:' + k], at = (o, p) => p.reduce((a, k) => a?.[k], o);
export const PHASES = [['setup', 'Al crear el emisor'], ['emitter', 'El emisor, en cada fotograma'], ['spawn', 'Al nacer cada partícula'], ['particle', 'Cada partícula, en cada fotograma'], ['render', 'Al dibujarla']];
const ORDER = [
  ['setup', 'emitter_initialization', ['creation_expression']], ['setup', 'emitter_lifetime_looping', ['active_time', 'sleep_time']], ['setup', 'emitter_lifetime_once', ['active_time']], ['setup', 'emitter_rate_instant', ['num_particles']], ['setup', 'emitter_rate_steady', ['max_particles']], ['setup', 'emitter_rate_manual', ['max_particles']],
  ['emitter', 'emitter_initialization', ['per_update_expression']], ['emitter', 'emitter_lifetime_expression', ['activation_expression', 'expiration_expression']], ['emitter', 'emitter_rate_steady', ['spawn_rate']],
  ['spawn', 'particle_lifetime_expression', ['max_lifetime']], ...['point', 'sphere', 'box', 'disc', 'custom', 'entity_aabb'].map((k) => ['spawn', 'emitter_shape_' + k, ['offset', 'radius', 'half_dimensions', 'plane_normal', 'direction']]), ['spawn', 'particle_initial_speed', ['']], ['spawn', 'particle_initial_spin', ['rotation', 'rotation_rate']],
  ['particle', 'particle_initialization', ['per_update_expression']], ['particle', 'particle_motion_dynamic', ['linear_acceleration', 'linear_drag_coefficient', 'rotation_acceleration', 'rotation_drag_coefficient']], ['particle', 'particle_motion_parametric', ['relative_position', 'direction', 'rotation']], ['particle', 'particle_motion_collision', ['enabled']], ['particle', 'particle_lifetime_expression', ['expiration_expression']],
  ['render', 'particle_initialization', ['per_render_expression']], ['render', 'particle_appearance_billboard', ['size', 'direction', 'uv']], ['render', 'particle_appearance_tinting', ['color']],
];
const SKIP = new Set(['facing_camera_mode', 'mode', 'gradient', 'stretch_to_lifetime', 'loop', 'texture_width', 'texture_height']);
const full = (m) => 'variable.' + m.toLowerCase();
/** Variables que pone y que lee un texto. Un «=» suelto asigna; «==» compara. */
export function uses(src) {
  const set = new Set(), read = new Set();
  for (const part of String(src).split(';')) { const m = /^\s*(?:variable|v)\.([a-z_]\w*)\s*=(?!=)/i.exec(part); for (const x of part.matchAll(/\b(?:variable|v)\.([a-z_]\w*)/gi)) if (!m || x.index !== part.search(/\S/)) read.add(full(x[1])); if (m) set.add(full(m[1])); }
  // Dentro de un bloque { } la asignación no empieza la frase
  for (const m of String(src).matchAll(/[{]\s*(?:variable|v)\.([a-z_]\w*)\s*=(?!=)/gi)) set.add(full(m[1]));
  return { set, read };
}
/** Todos los valores que se calculan, en su orden. */
export function steps(json) {
  const out = [];
  const add = (phase, path, v) => { if (v === undefined || v === null || typeof v === 'boolean') return; if (typeof v === 'object') { for (const [k, x] of Object.entries(v)) if (!SKIP.has(k)) add(phase, [...path, Array.isArray(v) ? +k : k], x); return; } if (typeof v === 'string' && /^#|^(inwards|outwards|[xyz])$/i.test(v)) return; out.push({ n: out.length + 1, phase, path, value: v, ...(typeof v === 'string' ? uses(v) : { set: new Set(), read: new Set() }) }); };
  for (const [phase, comp, keys] of ORDER) for (const k of keys) { const p = k ? [...C(comp), k] : C(comp); add(phase, p, at(json, p)); }
  return out;
}
/** Quién pone y quién lee cada variable. late: se lee antes de que nadie la ponga. */
export function flow(json) {
  const all = new Map(), get = (k) => { if (!all.has(k)) all.set(k, { name: k, set: [], read: [], curve: false }); return all.get(k); };
  const curves = at(json, ['particle_effect', 'curves']) ?? {};
  for (const [k, c] of Object.entries(curves)) { const e = get(full(k.replace(/^(variable|v)\./i, ''))); e.curve = true; const p = ['particle_effect', 'curves', k]; e.set.push({ path: p }); for (const f of ['input', 'horizontal_range']) for (const r of uses(c?.[f] ?? '').read) if (!PARTICLE_VARS.has(r)) get(r).read.push({ path: [...p, f] }); }
  const late = new Set(), done = new Set();
  for (const s of steps(json)) { for (const r of s.read) if (!PARTICLE_VARS.has(r)) { get(r).read.push(s); if (!done.has(r) && !get(r).curve) late.add(r); } for (const x of s.set) { get(x).set.push(s); done.add(x); } }
  for (const [name, ev] of Object.entries(at(json, ['particle_effect', 'events']) ?? {})) walk(ev, ['particle_effect', 'events', name], (p, v) => { if (!/expression$/.test(String(p.at(-1)))) return; const u = uses(v); for (const x of u.set) get(x).set.push({ path: p }); for (const x of u.read) if (!PARTICLE_VARS.has(x)) get(x).read.push({ path: p }); });
  return [...all.values()].map((v) => ({ ...v, late: late.has(v.name) && v.set.length > 0, given: !v.set.length, unused: !v.read.length })).sort((a, b) => a.name.localeCompare(b.name));
}
function walk(o, path, fn) { if (typeof o === 'string') fn(path, o); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) walk(v, [...path, Array.isArray(o) ? +k : k], fn); }
/** Cambios para dar otro nombre a una variable en todo el efecto: [[ruta, valor]]. */
export function renameVar(json, from, to) {
  const a = from.replace(/^(variable|v)\./i, ''), b = to.replace(/^(variable|v)\./i, '').toLowerCase(), re = new RegExp(`\\b(variable|v)\\.${a}\\b`, 'gi'), out = [];
  if (!/^[a-z_]\w*$/.test(b)) throw new Error('Usa letras, números y _');
  const curves = at(json, ['particle_effect', 'curves']), key = Object.keys(curves ?? {}).find((k) => full(k.replace(/^(variable|v)\./i, '')) === full(a));
  const swap = (o) => (typeof o === 'string' ? o.replace(re, (_, p) => p + '.' + b) : Array.isArray(o) ? o.map(swap) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, swap(v)])) : o);
  if (curves) { const next = Object.fromEntries(Object.entries(curves).map(([k, v]) => [k === key ? 'variable.' + b : k, swap(v)])); if (JSON.stringify(next) !== JSON.stringify(curves)) out.push([['particle_effect', 'curves'], next]); }
  for (const part of ['components', 'events']) walk(at(json, ['particle_effect', part]), ['particle_effect', part], (p, v) => { const n = v.replace(re, (_, q) => q + '.' + b); if (n !== v) out.push([p, n]); });
  return out;
}

/** Azar que se puede repetir. */
export const seeded = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** Valores reales de una expresión: una línea por partícula, o una sola si es del emisor. */
export function sample(json, src, { lines = 6, seconds = 6, emitter = false, given = new Map(), queries = {}, seed = 7 } = {}) {
  const fx = compileEffect(json), f = compileMolang(String(src)), sys = new ParticleSystem(); if (!fx) return [];
  sys.random = seeded(seed); sys.given = given; Object.assign(sys.queries, queries); sys.repeat = false; sys.setEffect({ ...fx, events: {} });
  const out = new Map(), main = sys.main, h = 1 / 30;
  for (let t = 0; t < seconds && main && !main.dead; t += h) {
    sys.step(h);
    if (emitter) { const v = f(main.ctx); if (!out.has(0)) out.set(0, []); out.get(0).push([main.age, v]); continue; }
    let live = false;
    for (const p of main.particles) { if (!out.has(p.seq)) { if (out.size >= lines) continue; out.set(p.seq, []); } live = true; main.bind(p); const v = f(main.ctx); out.get(p.seq).push([p.age, v]); }
    if (out.size >= lines && !live) break;
  }
  return [...out.values()].map((l) => l.filter(([, v]) => Number.isFinite(v))).filter((l) => l.length);
}
/** Avisos propios de una partícula, además de los de rendimiento y los del esquema. */
export function notes(json) {
  const c = at(json, ['particle_effect', 'components']) ?? {}, has = (k) => c['minecraft:' + k] !== undefined, out = [], say = (level, message, path) => out.push({ level, message, path });
  if (!has('particle_lifetime_expression')) say('warn', 'Las partículas no tienen vida: desaparecen al nacer.', C('particle_lifetime_expression'));
  if (!has('particle_appearance_billboard')) say('warn', 'Las partículas no tienen aspecto: no se ven.', C('particle_appearance_billboard'));
  if (!['steady', 'instant', 'manual'].some((k) => has('emitter_rate_' + k))) say('warn', 'No sale ninguna partícula: falta el ritmo.', C('emitter_rate_steady'));
  if (has('emitter_lifetime_looping')) say('note', 'En el juego solo se repite si va unida a una criatura. Con /particle o desde un script da una vuelta y termina.', C('emitter_lifetime_looping'));
  if (has('particle_motion_dynamic') && at(c, ['minecraft:particle_motion_parametric', 'relative_position'])) say('note', 'La fórmula de posición manda sobre las fuerzas: la aceleración no se nota.', C('particle_motion_parametric'));
  if (at(c, ['minecraft:emitter_local_space', 'rotation']) && !at(c, ['minecraft:emitter_local_space', 'position'])) say('warn', 'Seguir la rotación necesita seguir también la posición.', [...C('emitter_local_space'), 'rotation']);
  for (const v of flow(json)) { if (v.late) say('warn', `«${v.name}» se lee antes de tener valor.`, v.read[0].path); else if (v.unused) say('note', `«${v.name}» no se usa en ningún sitio.`, v.set[0].path); else if (v.given) say('note', `«${v.name}» no se pone en este efecto: tiene que darla un script o una animación.`, v.read[0].path); }
  return out;
}
