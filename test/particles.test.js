// Partículas: mismos números que Wintersky, choque con bloques, giro del emisor, coste y sugerencias de Molang.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ParticleSystem, compileEffect } from '../src/shared/particles.js';
import { particleCost } from '../src/shared/particlecost.js';
import { hints, ownVars } from '../src/shared/molanghints.js';
import { FX_PRESETS, cleanFx, drawFx, seam } from '../src/shared/fxtex.js';
import { convert, drop, editable, insert, points, sample, write } from '../src/shared/partcurve.js';
import { brightness, emitterAxes } from '../src/shared/partscene.js';

const fx = (c, more = {}) => ({ particle_effect: { description: { identifier: 'a:b', basic_render_parameters: { material: 'particles_blend', texture: 't' } }, ...more, components: Object.fromEntries(Object.entries({ emitter_rate_instant: { num_particles: 1 }, emitter_lifetime_once: { active_time: 5 }, particle_lifetime_expression: { max_lifetime: 5 }, particle_motion_dynamic: {}, particle_appearance_billboard: { size: [0.1, 0.1] }, ...c }).map(([k, v]) => ['minecraft:' + k, v])) } });
const near = (a, b, by, what) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= by, `${what}: ${v} y ${b[i]}`));
const run = (json, set = {}, secs = 1) => { const s = new ParticleSystem(); s.repeat = false; Object.assign(s, set); s.setEffect(compileEffect(json)); for (let i = 0; i < secs * 60; i++) s.step(1 / 60); s.prepare(); return s; };

test('posición, tamaño, color, giro, fotograma y vida como en Wintersky', () => {
  const { azar, hz, efectos } = JSON.parse(fs.readFileSync('test/datos/wintersky.json', 'utf8'));
  for (const [name, { json, cuantas, vida, fotogramas }] of Object.entries(efectos)) {
    const s = new ParticleSystem(); s.repeat = false; s.random = () => azar;
    const old = Math.random; Math.random = () => azar;
    try {
      s.setEffect(compileEffect(json)); s.prepare();
      const m = s.main, p = m.particles[0], mine = new Map(), keep = () => { s.prepare(); if (!p.dead) mine.set(Math.round(p.age * hz), { pos: m.world(p), size: [...p.size], color: [...p.color], rot: p.rot, uv: [...p.uv] }); };
      assert.equal(m.particles.length, cuantas, name); near([p.life], [vida], 1e-6, name + ' vida');
      keep(); for (let i = 0; i < 80; i++) { s.step(1 / hz); keep(); }
      for (const [k, w] of Object.entries(fotogramas)) {
        // Wintersky calcula el aspecto y las fórmulas con la edad del fotograma anterior
        const now = mine.get(+k), last = mine.get(k - 1), move = name === 'formula' ? last : now;
        near(move.pos, w.pos, 0.001, `${name} posición ${k}`); near([move.rot], [w.rot], 0.001, `${name} giro ${k}`);
        near(last.size, w.size, 0.001, `${name} tamaño ${k}`); near(last.color, w.color, 0.004, `${name} color ${k}`);
        if (name === 'fotogramas') assert.ok([last, now].some((x) => x.uv.every((v, i) => Math.abs(v - w.uv[i]) < 0.001)), `fotograma ${k}: ${last.uv} y ${w.uv}`);
      }
    } finally { Math.random = old; }
  }
});

test('choca con paredes, techos y bloques, y respeta los líquidos', () => {
  const wall = [{ min: [1, 0, -1], max: [2, 3, 1], id: 'stone' }], go = (extra, set) => run(fx({ emitter_shape_point: { offset: [0, 1, 0], direction: [1, 0, 0] }, particle_initial_speed: 4, particle_motion_collision: { collision_radius: 0.1, coefficient_of_restitution: 0.5 }, ...extra }), set).main;
  const p = go({}, { blocks: wall }).particles[0];
  assert.ok(p.pos[0] < 0.9 && p.vel[0] === -2, `rebota: ${p.pos} ${p.vel}`);
  assert.ok(go({}, {}).particles[0].pos[0] > 3.9, 'sin pared sigue recto');
  assert.ok(go({}, { blocks: [{ ...wall[0], id: 'water', liquid: true }] }).particles[0].pos[0] > 3.9, 'el agua no frena');
  assert.equal(go({ particle_expire_if_in_blocks: ['minecraft:water'] }, { blocks: [{ ...wall[0], id: 'water', liquid: true }] })?.particles.length ?? 0, 0, 'muere dentro del agua');
  const fast = go({ particle_initial_speed: 40, particle_motion_collision: { collision_radius: 0.1, coefficient_of_restitution: 0 } }, { blocks: wall }).particles[0];
  assert.ok(Math.abs(fast.pos[0] - 0.9) < 1e-9, 'se queda pegada a la cara por la que entró: ' + fast.pos[0]);
});

test('el emisor unido a una criatura gira la salida y, si se pide, también lo que ya salió', () => {
  const R = [[0, 0, -1], [0, 1, 0], [1, 0, 0]], base = { emitter_shape_point: { offset: [1, 0, 0], direction: [1, 0, 0] }, particle_initial_speed: 1 }, at = (local) => { const s = run(fx({ ...base, ...(local && { emitter_local_space: local }) }), { rot: R, origin: [0, 5, 0] }), m = s.main, a = m.world(m.particles[0]); s.rot = null; s.origin = [10, 5, 0]; s.step(1e-4); return [a, m.world(m.particles[0])].map((v) => v.map((x) => +x.toFixed(2) + 0)); };
  assert.deepEqual(at(), [[0, 5, -2], [0, 5, -2]]);
  assert.deepEqual(at({ position: true }), [[0, 5, -2], [10, 5, -2]]);
  assert.deepEqual(at({ position: true, rotation: true }), [[0, 5, -2], [12, 5, 0]]);
});

test('los eventos avisan al dispararse y escriben su mensaje', () => {
  const seen = [], logs = [];
  run(fx({ emitter_lifetime_events: { creation_event: 'a', timeline: { 0.5: ['b'] } } }, { events: { a: { sequence: [{ log: 'hola' }, { expression: 'v.x = 1;' }] }, b: { log: 'medio' } } }), { onEvent: (n) => seen.push(n), onLog: (t) => logs.push(t) });
  assert.deepEqual([seen, logs], [['a', 'b'], ['hola', 'medio']]);
});

test('coste: cuenta partículas, área y textura, y avisa', () => {
  const heavy = fx({ emitter_rate_instant: undefined, emitter_rate_steady: { spawn_rate: 900, max_particles: 900 }, particle_appearance_billboard: { size: [1, 1] } }), r = particleCost(heavy, { images: new Map([['t', { width: 2048, height: 2048, data: new Uint8ClampedArray(4) }]]) });
  assert.ok(r.count >= 890 && r.layers > 8, JSON.stringify([r.count, r.layers]));
  assert.equal(r.notes.filter((n) => n.level === 'warn').length, 3, JSON.stringify(r.notes));
  const light = particleCost(fx({}), { images: new Map([['t', { width: 16, height: 16, data: new Uint8ClampedArray(1024).fill(255) }]]) });
  assert.deepEqual([light.count, light.notes], [1, []]);
});

test('sugerencias de Molang según lo escrito', () => {
  const library = new Map([['math.sin', { min_args: 1, max_args: 1 }], ['math.pi', { min_args: 0, max_args: 0 }], ['query.is_alive', {}]]), own = ownVars('v.tamano = 1; variable.particle_age'), at = (t, n = t.length) => hints(t, n, { library, own });
  assert.deepEqual(own, ['variable.tamano']);
  assert.equal(at('v.particle_a').items[0].insert, 'v.particle_age');
  assert.equal(at('1 + variable.tam').items[0].insert, 'variable.tamano');
  const s = at('math.s'); assert.deepEqual([s.from, s.items[0].insert, s.items[0].back], [0, 'math.sin()', 1]);
  assert.equal(at('math.p').items[0].insert, 'math.pi');
  assert.equal(at('age * 2', 3).to, 3); assert.ok(at('age * 2', 3).items.some((i) => i.label === 'v.particle_age'));
  assert.deepEqual([at("q.x == 'v.").items, at('v.particle_age ').items], [[], []]);
  assert.ok(at('').items[0].label.includes('particle_lifetime'));
});
test('texturas por capas: formas, máscara, bucle sin salto y semillas', () => {
  for (const p of FX_PRESETS) {
    const t = drawFx(p.o), s = seam(t); let n = 0; for (let i = 3; i < t.data.length; i += 4) if (t.data[i]) n++;
    assert.ok(n > 20, p.id + ' dibuja algo'); if (cleanFx(p.o).loop) assert.ok(s.end <= s.step * 1.35 + 1, `${p.id}: cierra sin salto (${s.end} frente a ${s.step})`);
    assert.deepEqual(drawFx({ ...p.o, seed: 5 }).data, drawFx({ ...p.o, seed: 5 }).data);
  }
  assert.notDeepEqual(drawFx({ ...FX_PRESETS[0].o, seed: 1 }).data, drawFx({ ...FX_PRESETS[0].o, seed: 2 }).data);
  const full = { shape: 'lleno', soft: 0 }, at = (t, x, y) => [...t.data.slice((y * 16 + x) * 4, (y * 16 + x) * 4 + 4)], red = { ...full, inner: '#ff0000', outer: '#ff0000' };
  const m = drawFx({ size: 16, layers: [red, { shape: 'cuadro', how: 'mascara', scale: 0.5, soft: 0 }] }); assert.equal(at(m, 8, 8)[3], 255); assert.equal(at(m, 0, 0)[3], 0);
  const r = drawFx({ size: 16, layers: [red, { shape: 'cuadro', how: 'recortar', scale: 0.5, soft: 0 }] }); assert.equal(at(r, 8, 8)[3], 0); assert.deepEqual(at(r, 0, 0), [255, 0, 0, 255]);
  assert.deepEqual(at(drawFx({ size: 16, layers: [red, { ...full, how: 'multiplicar', inner: '#808080', outer: '#808080' }] }), 3, 3), [128, 0, 0, 255]);
  for (const bad of [{}, { layers: [] }, { layers: [null, { shape: 'nada', scale: 'x' }] }, { size: 9999, frames: -3 }]) assert.ok(drawFx(bad).width);
});
test('curvas: puntos, conversiones, puntos nuevos y valores sueltos', () => {
  const c = { type: 'catmull_rom', input: 'v.particle_age', horizontal_range: 2, nodes: [0, 0, 1, 0, 0] }, val = (x, k) => sample(k, x, x + 1e-9, 1)[0][1];
  for (const type of ['linear', 'bezier_chain']) for (const x of [0, 0.5, 1]) assert.ok(Math.abs(val(x, convert(c, type)) - val(x, c)) < 0.02, type + ' en ' + x);
  const chain = convert(c, 'bezier_chain'); assert.equal(chain.input, '(v.particle_age) / (2)'); assert.ok(!('horizontal_range' in chain));
  const more = { ...chain, nodes: insert(chain, 0.25) }; assert.equal(Object.keys(more.nodes).length, 4); assert.ok(Math.abs(val(0.25, more) - val(0.25, chain)) < 0.01);
  assert.equal(Object.keys(drop(chain, Object.keys(chain.nodes)[1])).length, 2); assert.equal(drop({ type: 'bezier', nodes: [0, 1, 1, 0] }, 1), null);
  const own = { type: 'bezier_chain', nodes: { '0.0': { value: 1, slope: 2, futuro: 'x' }, '1.0': { left_value: 0, right_value: 3, slope: 0 } } }; assert.deepEqual(write(own, points(own)), own.nodes);
  const b = { type: 'bezier', nodes: [0, 0, 1, 1] }; assert.ok(Math.abs(val(0.3, convert(convert(b, 'linear'), 'bezier')) - val(0.3, b)) < 0.08);
  assert.equal(editable({ type: 'linear', nodes: [0, 'v.x'] }), false); assert.equal(editable({ type: 'bezier_chain', nodes: { a: null } }), false);
});
test('escena: luz de 0 a 15 y ejes de un localizador', () => {
  assert.ok(brightness(0) > 0 && brightness(0) < 0.1); assert.equal(brightness(15), 1); for (let i = 1; i < 16; i++) assert.ok(brightness(i) > brightness(i - 1));
  assert.deepEqual(emitterAxes([[2, 0, 0], [0, 2, 0], [0, 0, 2]], true), [[-1, 0, 0], [0, -1, 0], [0, 0, 1]]); assert.deepEqual(emitterAxes([[1, 0, 0], [0, 1, 0], [0, 0, 1]], false), [[-1, 0, 0], [0, 1, 0], [0, 0, -1]]);
});

test('la tabla de cobertura del manual coincide con la referencia', async () => {
  const fsp = await import('node:fs/promises'), { coverage } = await import('../src/shared/particleref.js');
  const doc = (await fsp.readFile(new URL('../docs/PARTICULAS.md', import.meta.url), 'utf8')).replace(/\r\n/g, '\n'); assert.ok(doc.includes(coverage()), 'docs/PARTICULAS.md no está al día');
});
