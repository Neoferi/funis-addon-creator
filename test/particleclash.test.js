import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { clashes, hardEnds } from '../src/shared/particleclash.js'; import { particleCost } from '../src/shared/particlecost.js';
const make = (c) => ({ format_version: '1.10.0', particle_effect: { description: { identifier: 'a:b', basic_render_parameters: { material: 'particles_blend', texture: 't' } }, components: Object.fromEntries(Object.entries(c).map(([k, v]) => ['minecraft:' + k, v])) } });
test('dos formas, dos ritmos o dos duraciones se avisan', () => {
  assert.equal(clashes(make({ emitter_shape_point: {}, emitter_shape_sphere: {} })).length, 1); assert.equal(clashes(make({ emitter_rate_instant: {}, emitter_rate_steady: {} })).length, 1); assert.equal(clashes(make({ emitter_lifetime_once: {}, emitter_lifetime_looping: {} })).length, 1);
  assert.equal(clashes(make({ emitter_shape_point: {}, emitter_rate_steady: {}, emitter_lifetime_once: {}, emitter_lifetime_events: {} })).length, 0);
});
test('parametric con dynamic solo choca si deciden lo mismo: Minecraft usa los dos cuando uno gira', () => {
  assert.equal(clashes(make({ particle_motion_parametric: { rotation: '1' }, particle_motion_dynamic: { linear_acceleration: [0, -1, 0] } })).length, 0);
  assert.equal(clashes(make({ particle_motion_parametric: { relative_position: [0, 1, 0] }, particle_motion_dynamic: { linear_acceleration: [0, -1, 0] } })).length, 1);
});
const pic = (f, w = 8, h = 32) => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([255, 255, 255, f(x, y)], (y * w + x) * 4); return { width: w, height: h, data }; };
test('una partícula alargada con puntas cortadas se avisa y una difuminada no', () => {
  const long = make({ emitter_rate_instant: { num_particles: 1 }, emitter_lifetime_once: { active_time: 1 }, emitter_shape_point: {}, particle_lifetime_expression: { max_lifetime: 1 }, particle_appearance_billboard: { size: [0.05, 0.6], facing_camera_mode: 'lookat_direction', uv: { texture_width: 8, texture_height: 32, uv: [0, 0], uv_size: [8, 32] } } });
  const say = (img) => particleCost(long, { images: new Map([['t', img]]), seconds: 1 }).notes.some((n) => /lámina/.test(n.message));
  assert.ok(say(pic(() => 255))); assert.ok(!say(pic((x, y) => Math.round(255 * Math.sin((Math.PI * y) / 31)))));
  assert.deepEqual(hardEnds(pic(() => 255), [0, 0, 1, 1], false, false), [1, 1]);
});
