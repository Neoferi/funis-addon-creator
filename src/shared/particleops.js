/** Cambios en una partícula por operaciones, sin tocar el resto del archivo. */
import { modify, applyEdits } from 'jsonc-parser';
import { parseJsonc } from './jsonc.js';
import { compileEffect } from './particles.js';

const C = (k) => ['particle_effect', 'components', 'minecraft:' + String(k).replace(/^minecraft:/, '')];
const SHAPES = ['point', 'sphere', 'box', 'disc', 'custom', 'entity_aabb'], RATES = ['steady', 'instant', 'manual'], LIVES = ['once', 'looping', 'expression'], MATERIALS = ['particles_alpha', 'particles_blend', 'particles_add', 'particles_opaque'];
const AGE = 'v.particle_age / v.particle_lifetime';
export const PARTICLE_OPS = {
  rate: 'rate {type: steady|instant|manual, spawn_rate, max_particles, num_particles}',
  emitter_life: 'emitter_life {type: once|looping|expression, active_time, sleep_time, activation, expiration}',
  life: 'life {seconds} o {expiration}',
  shape: 'shape {type: point|sphere|box|disc|custom|entity_aabb, radius, half: [x,y,z], offset, direction: inwards|outwards|[x,y,z], normal, surface}',
  motion: 'motion {speed, acceleration: [x,y,z], drag, spin, spin_rate}',
  path: 'path {position: [x,y,z], direction, rotation}: movimiento por fórmula',
  collision: 'collision {radius, bounce, drag, expire, enabled, events: [{event, min_speed}]}; off: true lo quita',
  blocks: 'blocks {in: [bloques], out: [bloques]}: desaparece dentro o fuera de ellos; [] lo quita',
  kill_plane: 'kill_plane {plane: [a,b,c,d]}: desaparece al cruzarlo; off: true lo quita',
  local: 'local {position, rotation, velocity}: qué sigue a la criatura',
  expressions: 'expressions {emitter_creation, emitter_update, particle_update, particle_render}',
  size: 'size {value: número, expresión o [ancho, alto]}',
  facing: 'facing {mode, direction: [x,y,z] o "velocity", min_speed}: los dos últimos, con los modos direction_* y lookat_direction',
  color: 'color {value: "#RRGGBB" o [r,g,b,a]} o {gradient: {"0": "#AARRGGBB", "1": …}, by}',
  texture: 'texture {path, material, size: [ancho, alto], uv: [x,y], uv_size: [ancho, alto]}',
  frames: 'frames {uv, uv_size, step, count, fps, loop, stretch}: textura animada',
  curve: 'curve {name: variable.x, type: linear|catmull_rom|bezier|bezier_chain, nodes, input, range}; bezier_chain usa nodes: {"0.0": {value, slope}} y no usa range; off: true la quita',
  event: 'event {name, value}; value: {particle_effect: {effect, type: emitter|emitter_bound|particle|particle_with_velocity, pre_effect_expression}, sound_effect: {event_name}, expression, log}, {sequence: [...]} o {randomize: [{weight, ...}]}; off: true lo quita',
  when: 'when {on: emitter|particle, creation, expiration, timeline: {"0.5": evento}, travel: {bloques: evento}, looping: [{distance, effects}]}: qué eventos se lanzan',
  light: 'light {on}', identifier: 'identifier {value}',
  component: 'component {name, value}; off: true lo quita', set: 'set {path: "particle_effect/…", value}',
};
export const newParticle = (id) => JSON.stringify({ format_version: '1.10.0', particle_effect: { description: { identifier: id, basic_render_parameters: { material: 'particles_blend', texture: 'textures/particle/particles' } }, components: { 'minecraft:emitter_rate_steady': { spawn_rate: 15, max_particles: 100 }, 'minecraft:emitter_lifetime_looping': { active_time: 1 }, 'minecraft:emitter_shape_sphere': { radius: 0.25, direction: 'outwards' }, 'minecraft:particle_lifetime_expression': { max_lifetime: 1 }, 'minecraft:particle_initial_speed': 1, 'minecraft:particle_motion_dynamic': {}, 'minecraft:particle_appearance_billboard': { size: [0.1, 0.1], facing_camera_mode: 'lookat_xyz', uv: { texture_width: 128, texture_height: 128, uv: [0, 0], uv_size: [8, 8] } } } } }, null, 2) + '\n';
const pick = (o, map) => Object.fromEntries(Object.entries(map).filter(([k]) => o[k] !== undefined).map(([k, n]) => [n, o[k]]));
const one = (v, list, what) => { if (!list.includes(v)) throw new Error(`${what} «${v}» no existe. Usa ${list.join(', ')}`); return v; };

/** @returns {{text:string, log:string[]}} */
export function editParticle(text, ops) {
  const m = /^([\t ]+)\S/m.exec(text)?.[1] ?? '  ', opt = { formattingOptions: { insertSpaces: m[0] !== '\t', tabSize: m[0] === '\t' ? 1 : m.length, eol: text.includes('\r\n') ? '\r\n' : '\n' } }, log = [];
  let t = text, j = parseJsonc(t);
  if (!j?.particle_effect) throw new Error('El archivo no tiene «particle_effect»');
  const at = (p) => p.reduce((a, k) => a?.[k], j), put = (p, v) => { if (v === undefined && at(p) === undefined) return; t = applyEdits(t, modify(t, p, v, opt)); j = parseJsonc(t); };
  const only = (list, keep, prefix) => { for (const x of list) if (x !== keep) put(C(prefix + x), undefined); }, merge = (k, v) => put(C(k), { ...(typeof at(C(k)) === 'object' ? at(C(k)) : {}), ...v });
  const RUN = {
    rate(o) { const k = one(o.type ?? RATES.find((x) => at(C('emitter_rate_' + x))) ?? 'steady', RATES, 'El ritmo'); only(RATES, k, 'emitter_rate_'); merge('emitter_rate_' + k, pick(o, k === 'instant' ? { num_particles: 'num_particles' } : { spawn_rate: 'spawn_rate', max_particles: 'max_particles' })); },
    emitter_life(o) { const k = one(o.type ?? LIVES.find((x) => at(C('emitter_lifetime_' + x))) ?? 'looping', LIVES, 'La duración'); only(LIVES, k, 'emitter_lifetime_'); merge('emitter_lifetime_' + k, k === 'expression' ? pick(o, { activation: 'activation_expression', expiration: 'expiration_expression' }) : pick(o, { active_time: 'active_time', ...(k === 'looping' ? { sleep_time: 'sleep_time' } : {}) })); },
    life(o) { merge('particle_lifetime_expression', pick(o, { seconds: 'max_lifetime', expiration: 'expiration_expression' })); },
    shape(o) { const had = SHAPES.find((x) => at(C('emitter_shape_' + x))), k = one(o.type ?? had ?? 'point', SHAPES, 'La forma'), old = had && had !== k ? pick(at(C('emitter_shape_' + had)) ?? {}, { offset: 'offset', direction: 'direction' }) : {}; if (['point', 'custom'].includes(k) && typeof old.direction === 'string') delete old.direction; only(SHAPES, k, 'emitter_shape_'); merge('emitter_shape_' + k, { ...old, ...pick(o, { offset: 'offset', direction: 'direction', ...({ sphere: { radius: 'radius', surface: 'surface_only' }, disc: { radius: 'radius', normal: 'plane_normal', surface: 'surface_only' }, box: { half: 'half_dimensions', surface: 'surface_only' }, entity_aabb: { surface: 'surface_only' } })[k] }) }); },
    motion(o) { if (o.speed !== undefined) put(C('particle_initial_speed'), o.speed); const d = pick(o, { acceleration: 'linear_acceleration', drag: 'linear_drag_coefficient' }); if (Object.keys(d).length || (!at(C('particle_motion_dynamic')) && !at(C('particle_motion_parametric')))) { put(C('particle_motion_parametric'), undefined); merge('particle_motion_dynamic', d); } const s = pick(o, { spin: 'rotation', spin_rate: 'rotation_rate' }); if (Object.keys(s).length) merge('particle_initial_spin', s); },
    path(o) { if (o.position || o.direction) put(C('particle_motion_dynamic'), undefined); merge('particle_motion_parametric', pick(o, { position: 'relative_position', direction: 'direction', rotation: 'rotation' })); },
    collision(o) { if (o.off) put(C('particle_motion_collision'), undefined); else { merge('particle_motion_collision', { collision_radius: 0.05, ...at(C('particle_motion_collision')), ...pick(o, { radius: 'collision_radius', bounce: 'coefficient_of_restitution', drag: 'collision_drag', expire: 'expire_on_contact', enabled: 'enabled', events: 'events' }) }); if (!at(C('particle_motion_dynamic'))) put(C('particle_motion_dynamic'), {}); } },
    size(o) { if (o.value === undefined) throw new Error('falta value'); merge('particle_appearance_billboard', { size: Array.isArray(o.value) ? o.value : [o.value, o.value] }); },
    blocks(o) { const full = (l) => (l.length ? l.map((x) => (String(x).includes(':') ? x : 'minecraft:' + x)) : undefined); if (o.in) put(C('particle_expire_if_in_blocks'), full([o.in].flat())); if (o.out) put(C('particle_expire_if_not_in_blocks'), full([o.out].flat())); if (!o.in && !o.out) throw new Error('falta in u out'); },
    kill_plane(o) { if (!o.off && !(Array.isArray(o.plane) && o.plane.length === 4 && o.plane.every(Number.isFinite))) throw new Error('plane son cuatro números: [a, b, c, d]'); put(C('particle_kill_plane'), o.off ? undefined : o.plane); },
    local(o) { merge('emitter_local_space', pick(o, { position: 'position', rotation: 'rotation', velocity: 'velocity' })); },
    expressions(o) { const e = pick(o, { emitter_creation: 'creation_expression', emitter_update: 'per_update_expression' }), p = pick(o, { particle_update: 'per_update_expression', particle_render: 'per_render_expression' }); if (Object.keys(e).length) merge('emitter_initialization', e); if (Object.keys(p).length) merge('particle_initialization', p); },
    facing(o) { merge('particle_appearance_billboard', { ...(o.mode && { facing_camera_mode: o.mode }), ...(o.direction !== undefined || o.min_speed !== undefined ? { direction: Array.isArray(o.direction) ? { mode: 'custom_direction', custom_direction: o.direction } : { mode: 'derive_from_velocity', ...(o.min_speed !== undefined && { min_speed_threshold: o.min_speed }) } } : {}) }); },
    color(o) { const v = o.gradient ? { interpolant: o.by ?? AGE, gradient: o.gradient } : o.value; if (v === undefined) throw new Error('falta value o gradient'); put(C('particle_appearance_tinting'), { color: v }); },
    texture(o) { if (o.path) put(['particle_effect', 'description', 'basic_render_parameters', 'texture'], o.path.replace(/\.png$/i, '')); if (o.material) put(['particle_effect', 'description', 'basic_render_parameters', 'material'], one(o.material, MATERIALS, 'El material')); if (o.uv || o.uv_size || o.size) { const b = at(C('particle_appearance_billboard')) ?? {}, u = { ...b.uv, ...(o.size ? { texture_width: o.size[0], texture_height: o.size[1] } : {}), ...pick(o, { uv: 'uv', uv_size: 'uv_size' }) }; if (o.uv || o.uv_size) delete u.flipbook; merge('particle_appearance_billboard', { uv: u }); } },
    frames(o) { const b = at(C('particle_appearance_billboard')) ?? {}, u = { ...b.uv }; u.flipbook = { base_UV: [0, 0], ...u.flipbook, ...pick(o, { uv: 'base_UV', uv_size: 'size_UV', step: 'step_UV', count: 'max_frame', fps: 'frames_per_second', loop: 'loop', stretch: 'stretch_to_lifetime' }) }; delete u.uv; delete u.uv_size; merge('particle_appearance_billboard', { uv: u }); },
    curve(o) { const n = String(o.name ?? ''); if (!/^(variable|v)\.[a-z_]\w*$/i.test(n)) throw new Error('name debe ser como variable.tamano'); if (o.type) one(o.type, ['linear', 'catmull_rom', 'bezier', 'bezier_chain'], 'La curva'); if (o.type === 'bezier_chain') { if (!o.nodes || Array.isArray(o.nodes)) throw new Error('bezier_chain necesita nodes: {"0.0": {value, slope}, …}'); put(['particle_effect', 'curves', n], { type: o.type, input: o.input ?? AGE, nodes: o.nodes }); return; } put(['particle_effect', 'curves', n], o.off ? undefined : { type: o.type ?? 'linear', input: o.input ?? 'v.particle_age', horizontal_range: o.range ?? 'v.particle_lifetime', nodes: o.nodes ?? [0, 1, 0] }); },
    event(o) { if (!o.name) throw new Error('falta name'); put(['particle_effect', 'events', o.name], o.off ? undefined : o.value ?? {}); },
    when(o) { const k = o.on === 'emitter' ? 'emitter_lifetime_events' : 'particle_lifetime_events'; merge(k, pick(o, { creation: 'creation_event', expiration: 'expiration_event', timeline: 'timeline', ...(o.on === 'emitter' ? { travel: 'travel_distance_events', looping: 'looping_travel_distance_events' } : {}) })); },
    light(o) { put(C('particle_appearance_lighting'), o.on === false ? undefined : {}); },
    identifier(o) { if (!/^[\w.-]+:[\w./-]+$/.test(o.value ?? '')) throw new Error('value debe ser como miaddon:chispa'); put(['particle_effect', 'description', 'identifier'], o.value); },
    component(o) { if (!o.name) throw new Error('falta name'); put(C(o.name), o.off ? undefined : o.value ?? {}); },
    set(o) { const p = String(o.path ?? '').split('/').filter(Boolean); if (p[0] !== 'particle_effect' || p.length < 2) throw new Error('path empieza por particle_effect/'); put(p.map((x, i) => (Array.isArray(at(p.slice(0, i))) && /^\d+$/.test(x) ? +x : x)), o.value); },
  };
  for (const [i, o] of ops.entries()) { if (!Object.hasOwn(PARTICLE_OPS, o?.op)) throw new Error(`Operación ${i + 1}: «${o?.op}» no existe. Hay: ${Object.keys(PARTICLE_OPS).join(', ')}`); const before = t; try { RUN[o.op](o); } catch (e) { throw new Error(`Operación ${i + 1} (${o.op}): ${e.message}`, { cause: e }); } log.push(`${o.op}${before === t ? ' (sin cambios)' : ''}`); }
  const fx = compileEffect(j);
  if (!fx.billboard) log.push('Ojo: sin «particle_appearance_billboard» no se ve nada'); if (!fx.plife) log.push('Ojo: sin duración (operación life) desaparecen al instante');
  const names = Object.keys(j.particle_effect.events ?? {}), used = [...JSON.stringify([at(C('emitter_lifetime_events')), at(C('particle_lifetime_events')), at(C('particle_motion_collision'))?.events]).matchAll(/"([\w.:-]+)"/g)].map((m) => m[1]).filter((x) => !/^(creation_event|expiration_event|timeline|travel_distance_events|looping_travel_distance_events|distance|effects|event|min_speed|[\d.]+)$/.test(x) && !names.includes(x));
  if (used.length) log.push(`Ojo: se lanzan eventos que no existen: ${[...new Set(used)].join(', ')}`);
  return { text: t, log };
}
