/**
 * Vuelve a calcular test/datos/wintersky.json: los números que da Wintersky (JannisX11, MIT) para efectos propios.
 * node scripts/wintersky.mjs <carpeta>   carpeta con node_modules/{wintersky,three@0.134,molangjs,tinycolor2}. No va dentro del programa.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const HZ = 60, dir = path.resolve(process.argv[2] ?? '.'), req = createRequire(pathToFileURL(dir + '/x.cjs'));
globalThis.Image = class { addEventListener() {} set src(v) {} };
globalThis.document = { createElement: () => ({ getContext: () => null }), createElementNS: () => new Image() };
const W = req('wintersky').default ?? req('wintersky');

const AGE = 'v.particle_age / v.particle_lifetime', bill = (o = {}) => ({ size: [0.1, 0.1], facing_camera_mode: 'lookat_xyz', ...o });
const fx = (c, curves) => ({ format_version: '1.10.0', particle_effect: { description: { identifier: 'prueba:x', basic_render_parameters: { material: 'particles_blend', texture: 'textures/x' } }, ...(curves && { curves }), components: Object.fromEntries(Object.entries({ emitter_rate_instant: { num_particles: 3 }, emitter_lifetime_once: { active_time: 1 }, emitter_shape_point: { direction: [0.3, 0.9, -0.2] }, particle_initial_speed: 3, particle_lifetime_expression: { max_lifetime: 'math.random(1, 2)' }, particle_motion_dynamic: {}, particle_appearance_billboard: bill(), ...c }).map(([k, v]) => ['minecraft:' + k, v])) } });
const EFFECTS = {
  fuerzas: fx({ particle_motion_dynamic: { linear_acceleration: [0.5, -9.8, 0.4], linear_drag_coefficient: 1.5 } }),
  caja: fx({ emitter_shape_point: undefined, emitter_shape_box: { offset: [1, 2, 3], half_dimensions: [1, 0.5, 2], direction: [0, 1, 0] } }),
  rebote: fx({ emitter_shape_point: { offset: [0, 1.5, 0], direction: [0, -1, 0] }, particle_motion_dynamic: { linear_acceleration: [0, -9.8, 0] }, particle_motion_collision: { collision_radius: 0.1, coefficient_of_restitution: 0.6 } }),
  curvas: fx({ particle_appearance_billboard: bill({ size: ['v.lineal', 'v.suave'] }), particle_appearance_tinting: { color: ['v.bez', 'v.lineal', 0.5, '1 - ' + AGE] } }, { 'variable.lineal': { type: 'linear', input: AGE, horizontal_range: 1, nodes: [0.1, 1, 0.4, 0.7] }, 'variable.suave': { type: 'catmull_rom', input: 'v.particle_age', horizontal_range: 'v.particle_lifetime', nodes: [0.2, 0.3, 1, 0.5, 0.4, 0.2] }, 'variable.bez': { type: 'bezier', input: AGE, horizontal_range: 1, nodes: [0, 0.9, 0.2, 1] } }),
  degradado: fx({ particle_appearance_tinting: { color: { interpolant: AGE, gradient: { '0.0': '#ff8000', '0.4': '#20c0ff', '1.0': '#101040' } } } }),
  formula: fx({ particle_motion_dynamic: undefined, particle_motion_parametric: { relative_position: ['math.cos(v.particle_age * 180)', 'v.particle_age * 2', 'math.sin(v.particle_age * 180)'], rotation: 'v.particle_age * 90' } }),
  giro: fx({ particle_initial_spin: { rotation: 'v.particle_random_1 * 360', rotation_rate: 45 } }),
  fotogramas: fx({ particle_appearance_billboard: bill({ uv: { texture_width: 64, texture_height: 8, flipbook: { base_UV: [0, 0], size_UV: [8, 8], step_UV: [8, 0], frames_per_second: 7, max_frame: 8, loop: true } } }) }),
};
const c6 = (v) => +(+v).toFixed(6), out = { azar: 0.37, hz: HZ, version: JSON.parse(fs.readFileSync(dir + '/node_modules/wintersky/package.json', 'utf8')).version, efectos: {} };
for (const [name, json] of Object.entries(EFFECTS)) {
  const clean = JSON.parse(JSON.stringify(json)), old = Math.random; Math.random = () => out.azar;
  const e = new W.Emitter(new W.Scene({ tick_rate: HZ, fetchTexture: () => '' }), clean, { loop_mode: 'once' }), all = [], frames = {};
  const read = () => e.particles.forEach((p) => { if (!all.includes(p)) all.push(p); if (p !== all[0]) return; const a = p.geometry.getAttribute('clr').array, u = p.geometry.getAttribute('uv').array; frames[Math.round(p.age * HZ)] = { pos: p.position.toArray().map(c6), size: [p.mesh.scale.x, p.mesh.scale.y].map(c6), color: [...a.slice(0, 4)].map(c6), rot: c6((p.rotation * 180) / Math.PI), uv: [u[0], 1 - u[1], u[6], 1 - u[7]].map(c6) }; });
  e.start(); read(); for (let i = 0; i < 75; i++) { e.tick(); read(); }
  Math.random = old;
  out.efectos[name] = { json: clean, cuantas: all.length, vida: c6(all[0].lifetime), fotogramas: Object.fromEntries(Object.entries(frames).filter(([k]) => k % 6 === 1)) };
}
fs.mkdirSync('test/datos', { recursive: true });
fs.writeFileSync('test/datos/wintersky.json', JSON.stringify(out) + '\n');
console.log(Object.entries(out.efectos).map(([k, v]) => `${k}: ${v.cuantas}, vida ${v.vida}, ${Object.keys(v.fotogramas).length} muestras`).join('\n'));
