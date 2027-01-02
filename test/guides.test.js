// Las guías que lee Claude dicen la verdad: cada operación se ejecuta y cada parámetro prometido cambia algo.
// Los ejemplos que son llamadas completas a una herramienta se ejecutan en test/ui/guias.mjs, con el programa de verdad.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GUIDES } from '../src/shared/guides.js';
import { OPS, editStructure } from '../src/shared/structops.js';
import * as G from '../src/shared/geo.js';
import * as A from '../src/shared/anim.js';
import '../src/shared/animedit.js';
import '../src/shared/beziers.js';
import '../src/main/tooltex.js';
import { paintOps, newImage, PAINT_OPS } from '../src/shared/paint.js';
import { PARTICLE_OPS, editParticle, newParticle } from '../src/shared/particleops.js';
import { checkOps } from '../src/shared/opkeys.js';
import * as U from '../src/shared/ui.js';
import * as F from '../src/shared/uiforms.js';
import { NEEDS } from '../src/shared/uineed.js';

const literal = (s) => Function(`return (${s})`)();

/** Parámetros que una guía promete para cada operación: «op {a, b: …, c | d}». */
function promised(text, ops) {
  const out = new Map(ops.map((o) => [o, new Set()]));
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '{') continue;
    const names = /((?:[a-z_]+(?:, | y |\/))*[a-z_]+) $/.exec(text.slice(Math.max(0, i - 80), i))?.[1].split(/, | y |\//).filter((n) => out.has(n)) ?? [], seg = [];
    let d = 0, last = i + 1, j = i;
    for (; j < text.length; j++) { if ('{['.includes(text[j])) d++; else if ('}]'.includes(text[j])) d--; if ((text[j] === ',' && d === 1) || !d) { seg.push(text.slice(last, j)); last = j + 1; } if (!d) break; }
    for (const s of seg) for (const w of (s.includes(':') ? s.slice(0, s.indexOf(':')) : s).split(/ o | u | y |\|/)) if (/^[a-z_]+$/.test(w.trim())) for (const n of names) out.get(n).add(w.trim());
    if (names.length) i = j;
  }
  return out;
}
/** Ejecuta cada receta con todo y otra vez sin cada parámetro: si da lo mismo, la guía promete algo que no existe. */
function prove(topic, ops, recipes, run, { skip = {}, text = GUIDES[topic].text, family = { estructura: 'estructura', modelado: 'modelo', textura: 'textura', animacion: 'animacion' }[topic] } = {}) {
  const bad = [];
  for (const [op, params] of promised(text, ops)) {
    const list = recipes[op]; if (!list) { bad.push(`${op}: sin receta`); continue; }
    const missing = new Set([...params].filter((p) => !(skip[op] ?? []).includes(p)));
    for (const { pre = [], ...o } of [].concat(list)) {
      const odd = family && checkOps(family, [...pre, { op, ...o }].map(({ check, ...x }) => x)); if (odd) bad.push(odd);
      let full; try { full = run([...pre, { op, ...o }]); } catch (e) { bad.push(`${op} ${JSON.stringify(o).slice(0, 160)}: ${e.message}`); continue; }
      if (full === run(pre)) bad.push(`${op}: no cambia nada`);
      for (const p of Object.keys(o)) { if (!missing.has(p)) continue; const { [p]: _, ...rest } = o; let less = null; try { less = run([...pre, { op, ...rest }]); } catch { /* sin él no se puede: hace falta */ } if (less !== full) missing.delete(p); }
    }
    if (missing.size) bad.push(`${op}: la guía promete ${[...missing].join(', ')} y no se ha visto que haga nada`);
  }
  assert.deepEqual(bad, []);
}

test('estructura: todas las operaciones de la guía funcionan con sus parámetros', () => {
  const D = ['north', 'south', 'west', 'east'], bool = [false, true], n = (k) => Array.from({ length: k }, (_, i) => i), dir = { 'minecraft:cardinal_direction': D }, stairs = { weirdo_direction: n(4), upside_down_bit: bool };
  const blocks = new Map(Object.entries({ air: {}, stone: {}, dirt: {}, andesite: {}, glass: {}, short_grass: {}, water: { liquid_depth: n(16) }, chest: dir, oak_log: { pillar_axis: ['x', 'y', 'z'] }, oak_stairs: stairs, spruce_stairs: stairs, oak_planks: {}, spruce_planks: {}, standing_sign: { ground_sign_direction: n(16) }, vault: { ...dir, ominous: bool, vault_state: ['inactive'] }, trial_spawner: { ominous: bool, trial_spawner_state: n(6) } }).map(([k, v]) => ['minecraft:' + k, v]));
  const known = { entity: () => true, loot: () => true, item: () => true }, S = [16, 12, 16], other = editStructure(null, [{ op: 'fill', from: [0, 0, 0], to: [2, 1, 1], block: 'glass' }, { op: 'set', at: [0, 1, 0], block: 'dirt' }], { blocks, known, size: [3, 2, 2] }).structure;
  const run = (ops) => Buffer.from(editStructure(null, ops, { blocks, known, size: S, files: new Map([['structures/x/otra.mcstructure', other]]) }).bytes).toString('base64');
  const from = [2, 1, 2], to = [9, 8, 9], block = 'stone', solid = { op: 'fill', from: [0, 0, 0], to: [15, 11, 15], block: 'stone' }, thing = { op: 'fill', from: [3, 2, 3], to: [6, 4, 5], block: 'dirt' }, tuft = { op: 'set', at: [3, 5, 3], block: 'glass' }, hollow = { block, hollow: true, thickness: 2, inside: 'glass' }, cow = { op: 'add_entity', id: 'cow', at: [4, 5, 4] };
  prove('estructura', Object.keys(OPS), {
    set: [{ at: [1, 1, 1], block }, { cells: [[1, 1, 1], [2, 1, 1]], block }], fill: { from, to, ...hollow }, box: { from, to, ...hollow }, clear: { pre: [solid], from, to, to_void: true }, hollow: { pre: [solid], from, to, block: 'dirt', thickness: 2, inside: 'glass' }, walls: { from, to, block, thickness: 2 },
    replace: [{ pre: [solid, { op: 'set', at: [3, 3, 3], block: 'oak_stairs[weirdo_direction=2]' }], find: 'oak_stairs', block: 'spruce_stairs', from, to, keep_states: true }, { pre: [solid], find: 'stone', block: 'dirt', from, to }], replace_palette: { pre: [{ op: 'fill', from, to, block: 'oak_planks' }], map: { oak_planks: 'spruce_planks', oak_stairs: 'spruce_stairs' } }, line: { points: [[1, 1, 1], [9, 5, 9]], block, radius: 1 },
    sphere: { center: [7, 5, 7], radius: 4, ...hollow }, ellipsoid: { center: [7, 5, 7], radii: [5, 3, 4], ...hollow }, dome: { center: [7, 1, 7], radius: 5, height: 3, ...hollow }, cylinder: { base: [7, 6, 7], radius: 3, height: 5, axis: 'x', caps: false, ...hollow }, cone: { base: [7, 1, 7], radius: 4, height: 6, ...hollow },
    shape: [{ kind: 'pyramid', from, to, axis: 'x', flip: true, ...hollow }, { kind: 'wedge', from, to, block }], shell: { pre: [solid], from, to, thickness: 2 }, smooth: { pre: [thing, tuft], from: [2, 0, 2], to: [9, 8, 9], times: 2 }, water: [{ from, to }, { pre: [{ op: 'fill', from: [0, 0, 0], to: [5, 5, 5], block: 'water' }], mode: 'drain', from: [0, 0, 0], to: [2, 2, 2] }, { from, to, block: 'glass' }],
    brush: [{ points: [[4, 4, 4], [8, 4, 4]], radius: 2, shape: 'cube', mode: 'place', block: 'glass', density: 0.5 }, { pre: [solid], points: [[4, 11, 4]], radius: 2, mode: 'paint', block: 'glass', surface: true }],
    tunnel: { pre: [solid], points: [[1, 3, 7], [14, 3, 7]], width: 5, height: 4, round: true, wall: 'glass', floor: 'dirt' }, stairs: { pre: [solid], from: [2, 1, 4], to: [8, 7, 4], block: 'oak_stairs', width: 2, headroom: 2, under: 'dirt' }, carve: [{ pre: [solid], from, to: [13, 9, 13], seed: 4, scale: 3, roughness: 0.8, floor_y: 3, flat: true, wall: 'glass' }, { pre: [solid], center: [7, 5, 7], radii: [4, 3, 4], seed: 2 }],
    expand_room: [{ pre: [solid, { op: 'clear', from: [6, 4, 6], to: [9, 6, 9] }, { op: 'set', at: [7, 4, 7], block: 'glass' }], at: [7, 5, 7], size: [8, 5, 8], floor_y: 3, wall: 'andesite', protect: ['glass'], seed: 3 }, { pre: [solid, { op: 'clear', from: [6, 4, 6], to: [9, 6, 9] }], at: [7, 5, 7], size: [18, 5, 8], grow: true }, { pre: [{ op: 'fill', from: [4, 1, 4], to: [10, 7, 10], block: ['stone', 'andesite', 'dirt'], seed: 1, hollow: true, inside: 'air' }, { op: 'clear', from: [7, 2, 4], to: [7, 3, 4] }], at: [7, 4, 7], size: [9, 6, 9], thickness: 3, exit: [1, 2], seed: 9, grow: true }],
    copy: { pre: [thing], from: [3, 2, 3], to: [6, 4, 5], name: 'a', check: 1 }, paste: { pre: [thing, tuft, { op: 'copy', from: [2, 2, 2], to: [6, 5, 5], name: 'a' }, { op: 'copy', from: [3, 5, 3], to: [3, 5, 3] }, { op: 'fill', from: [8, 1, 8], to: [15, 10, 15], block: 'andesite' }], name: 'a', at: [9, 2, 9], degrees: 90, mirror: 'x', skip_air: true }, move: [{ pre: [thing], from: [3, 2, 3], to: [6, 4, 5], at: [8, 2, 8] }, { pre: [thing], from: [3, 2, 3], to: [6, 4, 5], offset: [2, 0, 1] }], rotate: { pre: [thing], degrees: 90 }, mirror: { pre: [thing, tuft], axis: 'z' }, resize: [{ pre: [solid], size: [18, 12, 16], offset: [1, 0, 0], fill: 'dirt' }, { pre: [solid], size: [8, 8, 8], allow_loss: true }], crop: [{ pre: [thing] }, { pre: [thing], from: [2, 1, 2], to: [7, 7, 7] }], join: { path: 'structures/x/otra.mcstructure', at: [5, 1, 5], degrees: 90, mirror: 'x' },
    scatter: [{ pre: [thing], on: 'ceiling', blocks: ['glass', 'andesite'], density: 0.7, spacing: 2, from: [0, 0, 0], to: [6, 10, 10], seed: 5 }, { pre: [thing, { op: 'fill', from: [8, 2, 3], to: [10, 4, 5], block: 'andesite' }], on: 'floor', blocks: 'short_grass', density: 1, support: 'andesite' }],
    set_block_data: { pre: [{ op: 'set', at: [1, 1, 1], block: 'chest' }], at: [1, 1, 1], loot_table: 'loot_tables/x.json' }, add_entity: { id: 'cow', at: [4, 5, 4], yaw: 90, name: 'Lola' }, move_entity: { pre: [cow], index: 0, to: [6, 5, 6], yaw: 45 }, set_entity_data: [{ pre: [cow], index: 0, data: { CustomName: 'Lola' } }, { pre: [cow], index: 0, snbt: '{identifier:"minecraft:cow",CustomName:"Lola"}' }], remove_entity: [{ pre: [cow], index: 0 }, { pre: [cow], id: 'cow' }, { pre: [cow], from: [3, 4, 3], to: [6, 6, 6] }],
  }, (ops) => (ops.at(-1)?.op === 'copy' && ops.at(-1).check ? run([...ops.map(({ check, ...o }) => o), { op: 'paste', name: 'a', at: [8, 2, 8] }]) : run(ops)), { skip: { shape: ['ellipsoid', 'cylinder', 'cone', 'dome', 'wedge', 'pyramid'], brush: ['cube', 'disc', 'place', 'erase', 'smooth'], remove_entity: ['zona'] } });
});

const rig = () => { const j = G.newGeo('geometry.x'), g = G.pickGeo(j); G.applyOps(g, [{ op: 'add_bone', name: 'body', pivot: [0, 12, 0], cubes: [{ origin: [-4, 10, -2], size: [8, 12, 4] }] }, { op: 'add_bone', name: 'left_arm', parent: 'body', pivot: [5, 20, 0], cubes: [{ origin: [4, 10, -2], size: [3, 12, 4] }, { origin: [4, 8, -1], size: [2, 2, 2] }] }, { op: 'add_bone', name: 'left_forearm', parent: 'left_arm', pivot: [5, 14, 0], cubes: [{ origin: [4, 4, -2], size: [3, 6, 4] }] }, { op: 'add_bone', name: 'left_hand', parent: 'left_forearm', pivot: [5, 4, 0] }, { op: 'auto_uv' }]); return g; };
test('modelado: todas las operaciones de la guía funcionan con sus parámetros', () => {
  const run = (ops) => { const g = rig(); if (ops.length) G.applyOps(g, ops); return JSON.stringify(g); }, bone = 'left_arm', index = 0, loc = { op: 'locator', bone, name: 'a', offset: [1, 2, 3] };
  const three = [{ op: 'add_cube', bone: 'body', origin: [10, 0, 0], size: [2, 2, 2] }, { op: 'add_cube', bone: 'body', origin: [13, 3, 0], size: [2, 2, 2] }];
  prove('modelado', Object.keys(G.OPS), {
    add_bone: { name: 'tail', parent: 'body', pivot: [0, 1, 2], rotation: [5, 0, 0], cubes: [{ origin: [0, 0, 0], size: [1, 1, 1] }] }, set_bone: { bone, parent: 'left_hand' && null, pivot: [1, 2, 3], rotation: [0, 0, 5], rename: 'brazo' }, remove_bone: { bone, keep_children: true }, add_cube: [{ bone, origin: [0, 0, 0], size: [2, 3, 4], rotation: [0, 45, 0], pivot: [1, 1, 1], inflate: 0.2 }, { bone, center: [5, 5, 5], size: [2, 2, 2] }], set_cube: { bone, index: 1, size: [1, 1, 1] }, remove_cube: { bone, index: 1 }, move_cube: { bone, index: 1, to: 'body' }, clear_bone: { bone },
    on_sphere: { bone, radius: 9, count: 12, center: [0, 30, 0], half: '+z' },
    shape: [{ bone: 'cono', parent: 'body', pivot: [1, 2, 3], type: 'cone', center: [0, 30, 0], radius: 3, length: 7, axis: 'x', tilt: [10, 0, 0] }, { bone: 'bola', type: 'sphere', center: [0, 30, 0], size: [6, 9, 6] }], duplicate: { bone, index: 1, count: 3, offset: [0, 3, 0] }, duplicate_bone: { bone, name: 'otro', offset: [0, 5, 0] }, mirror_bone: { bones: [bone] }, flip: { axis: 'y' }, move: { bone, by: [1, 0, 0] }, scale: { bone, factor: 2, around: [0, 5, 0] }, align: { pre: three, items: [{ bone: 'body', index: 1 }, { bone: 'body', index: 2 }], axis: 'y', to: 'max', at: 9 }, distribute: { pre: [...three, { op: 'add_cube', bone: 'body', origin: [22, 0, 9], size: [2, 2, 2] }], items: [1, 2, 3].map((i) => ({ bone: 'body', index: i })), axis: 'z' }, center: { ground: true }, center_pivot: { bone }, pivot: { bone, pivot: [1, 1, 1] },
    display: { slot: 'gui', rotation: [30, 45, 0], translation: [0, 1, 0], scale: [0.5, 0.5, 0.5] }, face_uv: { bone }, set_uv: { pre: [{ op: 'face_uv', bone }], bone, index: 1, face: 'north', uv: [3, 4], uv_size: [5, 6], rotation: 90 }, auto_uv: [{ density: 2 }, { mode: 'face' }, { share: true, pre: [{ op: 'mirror_bone', bones: [bone] }, { op: 'uv_resize', width: 256, height: 128 }] }], move_uv: [{ bone, by: [3, 4] }, { bones: [bone], index: 0, by: [1, 0], carry: false }, { items: [{ bone, index: 0 }], by: [0, 2] }, { pre: [{ op: 'face_uv', bone }], bone, faces: ['north'], by: [2, 0] }], texture_size: { width: 256, height: 128 }, uv_resize: { width: 256, height: 128, adjust: 'keep' }, locator: { bone, name: 'a', offset: [1, 2, 3] }, identifier: { id: 'geometry.y' }, visible_bounds: { width: 6, height: 7, offset: [0, 2, 0] },
    cut: [{ bone, index: 0, axis: 'x', at: 5 }, { bone: 'body', index: 0, axis: 'x', parts: 2 }], rename_all: [{ find: 'left', to: 'izq', prefix: 'p_', suffix: '_s', what: 'all', bones: [bone], pre: [{ op: 'locator', bone, name: 'left_a', offset: [1, 2, 3] }] }], texture_mesh: [{ bone, texture: 'x', position: [1, 2, 3], rotation: [0, 5, 0], scale: [2, 2, 2], local_pivot: [1, 1, 1] }],
    ...Object.fromEntries(['remove_locator', 'locators'].filter((k) => k in G.OPS).map((k) => [k, { pre: [loc], bone, name: 'a' }])),
  }, run, { skip: { move_uv: ['carry'] } }); // carry es del dibujo: se prueba en strict.test.js
});
test('modelado: todas las formas de «shape» y sus medidas', () => {
  const line = GUIDES.modelado.text.split('\n').filter((l) => /cylinder \{radius|curve \{points/.test(l)).join(' · '), V = { radius: 5, length: 9, sides: 12, radius_top: 2, steps: 7, size: [9, 9, 9], thickness: 2, arc: 120, start: 30, bevel: 2, teeth: 9, turns: 3, width: 3, points: [[0, 0, 0], [4, 8, 0], [0, 16, 6]], width_end: 0.5 }, bad = [];
  const run = (o) => { const g = rig(); G.applyOps(g, [{ op: 'shape', bone: 'n', center: [0, 30, 0], ...o }]); return JSON.stringify(g); };
  let n = 0; for (const [, names, params] of line.matchAll(/([a-z_/]+) \{([^{}]*)\}/g)) for (const type of names.split('/')) { n++; assert.ok(G.SHAPES.includes(type), type); const list = params.replace(/:\[\[.*?…\]/, '').split(',').map((x) => x.trim()), o = Object.fromEntries(list.map((k) => [k, V[k]])); if (list.some((k) => V[k] === undefined)) { bad.push(`${type}: falta un valor para ${list.join()}`); continue; } const full = run({ type, ...o }); for (const k of list) { const { [k]: _, ...rest } = o; let less = null; try { less = run({ type, ...rest }); } catch { /* hace falta */ } if (less === full) bad.push(`${type}: ${k} no cambia nada`); } }
  assert.deepEqual(bad, []); assert.ok(n >= 13, String(n));
});

test('textura: todas las operaciones de la guía funcionan con sus parámetros', () => {
  const g = rig(), d = g.description, base = { op: 'fill', bones: ['body', 'left_arm'], color: '#805030', material: 'wood', seed: 1 }, bones = ['body'], faces = 'north', pal = { o: '#112233', x: '#ff0000' };
  const run = (ops) => { const img = newImage(d.texture_width, d.texture_height); if (ops.length) paintOps(img, g, ops); return Buffer.from(img.data).toString('base64'); };
  prove('textura', [...PAINT_OPS], {
    fill: [{ bones, material: 'metal', color: '#446688', contrast: 0.9, tones: 6, shading: 0, edges: 0.8, gradient: 0.7, seed: 7, opacity: 0.5 }, { bones, material: 'stone', colors: ['#111111', '#888888', '#eeeeee'] }], pixels: { pre: [base], bones, faces, rows: ['..oo', '.xo.'], palette: pal, x: 1, y: 2, mirror: true }, rect: { pre: [base], bones, faces, x: 1, y: 1, w: 4, h: 5, color: '#00ff00', outline: '#ff00ff', opacity: 0.5 }, line: { pre: [base], bones, faces, from: [0, 0], to: [5, 7], color: '#ffffff' }, gradient: { bones, from: '#000000', to: '#ffffff', axis: 'x', dither: true },
    edges: { pre: [base], bones, strength: 0.9 }, shade: { pre: [base], bones, strength: 0.9 }, noise: { pre: [base], bones, strength: 0.9 }, spots: { pre: [base], bones, color: '#ffffff', density: 0.5, size: 3 }, clear: { pre: [base], bones }, replace: { pre: [base, { op: 'rect', bones, faces, x: 0, y: 0, w: 4, h: 4, color: '#404040' }], from: '#444444', to: '#00ffff', tolerance: 40 }, image: [{ rows: ['ox', 'xo'], palette: pal, scale: 2, x: 3, y: 4 }, { material: 'stone', color: '#777777' }, { color: '#ff0000', x: 1, y: 2, w: 3, h: 4 }],
    adjust: [{ pre: [base], hue: 90, saturation: 40, brightness: 20, contrast: 30 }, { pre: [base], curve: [[0, 0], [128, 90], [255, 255]], channel: 'r' }, { pre: [base], invert: true }, { pre: [base], palette: ['#000000', '#aa7744', '#ffffff'], dither: 1 }], recolor: [{ pre: [base, { op: 'rect', bones, faces, x: 0, y: 0, w: 4, h: 4, color: '#404040' }], from: ['#404040'], to: ['#00ff00'], exact: true }, { pre: [base], pairs: [['#805030', '#305080']] }], resize: [{ pre: [{ op: 'image', color: '#ff0000', x: 0, y: 0, w: 8, h: 8 }], width: 256, height: 256, mode: 'canvas', anchor: [4, 4] }, { width: 16, height: 16, mode: 'scale' }], clean: { pre: [{ op: 'image', color: '#ff0000', x: 0, y: 0, w: d.texture_width, h: d.texture_height }] },
  }, run);
});

test('animación: todas las operaciones de la guía funcionan con sus parámetros', () => {
  const g = rig(), id = 'animation.x.a', bone = 'left_arm', bones = g.bones.map((b) => ({ name: b.name, parent: b.parent, pivot: b.pivot, rotation: b.rotation }));
  G.applyOps(g, [{ op: 'add_bone', name: 'right_arm', parent: 'body', pivot: [-5, 20, 0], cubes: [{ origin: [-7, 10, -2], size: [3, 12, 4] }] }]);
  const keys = [[0, [0, 0, 0]], [0.5, [40, 0, 0]], [1, [0, 0, 0]]], K = (b = bone, k = keys, channel = 'rotation') => ({ op: 'keys', id, bone: b, channel, keys: k }), some = [{ bone, channel: 'rotation', time: 0.5 }], fx = { op: 'effect', id, kind: 'sound', time: 0.3, value: 'mob.cow.say' };
  const run = (ops) => { const j = A.newAnimations(); A.animOps(j, [{ op: 'create', id, loop: true, length: 1 }, ...ops.map((o) => ({ id, ...o, ...(o.op === 'preset' ? { rig: bones } : ['ik', 'pin', 'ground', 'retarget'].includes(o.op) ? { geo: g } : {}), ...(o.op === 'retarget' ? { from: o.from && { loop: true, animation_length: 1, bones: { zarpa: { rotation: { 0: [0, 0, 0], 0.5: [40, 0, 0] }, position: { 0: [0, 0, 0], 0.5: [0, 4, 0] } } } }, source: o.source && G.pickGeo({ format_version: '1.12.0', 'minecraft:geometry': [{ description: { identifier: 'geometry.o' }, bones: [{ name: 'zarpa', pivot: [5, 40, 0], rotation: [0, 0, 30] }] }] }) } : {}) }))]); return JSON.stringify(j); };
  prove('animacion', Object.keys(A.ANIM_OPS), {
    create: { id: 'animation.x.b', loop: 'hold_on_last_frame', length: 3 }, props: { loop: false, length: 2, anim_time_update: 'query.life_time' }, rename: { to: 'animation.x.z' }, duplicate: { to: 'animation.x.z' }, remove: {}, keys: { pre: [K(bone, [[0.2, [9, 9, 9]]])], bone, channel: 'rotation', keys, replace: true }, constant: { bone, channel: 'rotation', value: ['math.sin(q.anim_time * 180) * 5', 0, 0] }, remove_key: { pre: [K()], bone, channel: 'rotation', time: 0.5 }, move_key: { pre: [K()], bone, channel: 'rotation', time: 0.5, to: 0.7 }, move_keys: { pre: [K()], keys: some, by: 0.1 }, clear: { pre: [K(), K(bone, keys, 'position')], bone, channel: 'rotation' }, retime: { pre: [K()], factor: 2 }, mirror: { pre: [K()], bone, to: 'right_arm', offset: 0.5 },
    ease: { pre: [K()], bone, channel: 'rotation', time: 0, curve: 'out_back' }, delay: { pre: [K('left_arm'), K('left_forearm'), K('left_hand')], bones: ['left_arm', 'left_forearm', 'left_hand'], step: 0.1 }, ik: [{ bone: 'left_forearm', target: [5, 12, -6], chain: 1, time: 0.5 }, { bone: 'left_forearm', target: [5, 12, -6], time: 0, pole: [15, 14, 0] }], pin: [{ pre: [K('body', [[0, [0, 0, 0]], [0.5, [0, -2, 0]], [1, [0, 0, 0]]], 'position')], bone: 'left_forearm', from: 0.1, to: 0.6, chain: 1, target: [5, 8, -6] }, { pre: [K('body', keys, 'position')], bone: 'left_hand', from: 0, to: 1, ground: true }], ground: { pre: [K('body', [[0, [0, 0, 0]], [0.5, [0, -6, 0]], [1, [0, 0, 0]]], 'position')], bones: ['left_hand'], from: 0.2, to: 0.7 },
    bezier: { pre: [K()], bone, channel: 'rotation', time: 0, out: [[0.2, 30], [0.2, 0], [0.2, 0]], in: [[-0.2, -20], [-0.2, 0], [-0.2, 0]], tolerance: 5 }, scale_keys: { pre: [K()], keys: some, factor: 2, pivot: 10 }, reverse_keys: { pre: [K(bone, [[0, [0, 0, 0]], [0.2, [40, 0, 0]], [1, [5, 0, 0]]])], keys: [0, 0.2].map((time) => ({ bone, channel: 'rotation', time })) }, snap_keys: { pre: [K(bone, [[0, [0, 0, 0]], [0.16, [40, 0, 0]], [0.777, [5, 0, 0]]])], keys: [{ bone, channel: 'rotation', time: 0.16 }], fps: 10 },
    pose: { pre: [K('body')], time: 0.25, pose: { left_arm: { rotation: [10, 20, 30] } }, mirror: true, full: true }, retarget: { id: 'animation.nueva', from: 'animation.origen', path: 'otro', source: 'modelo', map: { zarpa: 'left_arm' }, scale: 2 }, optimize: { pre: [bone, 'body'].map((b) => K(b, [[0, [0, 0, 0]], [0.5, [20.3, 0, 0]], [1, [40, 0, 0]]])), bone, tolerance: 0.5 }, bake: { pre: [bone, 'body'].map((b) => ({ op: 'constant', id, bone: b, channel: 'rotation', value: ['math.sin(q.anim_time * 180) * 5', 0, 0] })), bone }, simplify: { pre: [bone, 'body'].map((b) => K(b, [[0, [0, 0, 0]], [0.5, [20.3, 0, 0]], [1, [40, 0, 0]]])), bone, tolerance: 1 }, effect: { pre: [fx], kind: 'sound', time: 0.3, value: 'x:y', locator: 'boca', add: true }, move_effect: { pre: [fx], kind: 'sound', time: 0.3, to: 0.6 }, preset: { type: 'walk', intensity: 2, speed: 2 },
  }, run, { skip: { retarget: ['path'] } });});

test('partículas: todas las operaciones de la ayuda y los ejemplos de la guía funcionan', () => {
  const names = Object.keys(PARTICLE_OPS), help = names.map((k) => PARTICLE_OPS[k]).join('\n'), ev = { op: 'event', name: 'e', value: { log: 'a' } }, col = { op: 'collision', radius: 0.1 };
  const start = editParticle(newParticle('x:y'), [{ op: 'rate', type: 'steady', spawn_rate: 1, max_particles: 5 }]).text, run = (ops) => (ops.length ? editParticle(start, ops).text : start);
  prove(null, names, {
    rate: [{ type: 'steady', spawn_rate: 9, max_particles: 40 }, { type: 'instant', num_particles: 7 }], emitter_life: [{ type: 'looping', active_time: 2, sleep_time: 3 }, { type: 'expression', activation: '1', expiration: '0' }], life: [{ seconds: 3 }, { expiration: 'v.x > 1' }], shape: [{ type: 'disc', radius: 2, offset: [0, 1, 0], direction: 'inwards', normal: 'z', surface: true }, { type: 'box', half: [1, 2, 3] }],
    motion: [{ speed: 4, acceleration: [0, -3, 0], drag: 2, spin: 20, spin_rate: 40 }], path: { position: ['v.particle_age', 0, 0], direction: [0, 1, 0], rotation: 40 }, collision: { radius: 0.3, bounce: 0.6, drag: 2, expire: true, enabled: 'v.x > 1', events: [{ event: 'e', min_speed: 2 }], pre: [ev] }, blocks: [{ in: ['water'], out: ['air'] }], kill_plane: { plane: [0, 1, 0, 2] }, local: { position: true, rotation: true, velocity: true }, expressions: { emitter_creation: 'v.a = 1;', emitter_update: 'v.b = 1;', particle_update: 'v.c = 1;', particle_render: 'v.d = 1;' },
    size: { value: [0.4, 0.8] }, facing: [{ mode: 'direction_y', direction: 'velocity', min_speed: 0.2 }, { direction: [0, 1, 0] }], color: [{ value: '#ff0000' }, { gradient: { 0: '#ff112233', 1: '#00112233' }, by: 'v.particle_random_1' }], texture: { path: 'textures/particle/a', material: 'particles_add', size: [32, 16], uv: [1, 2], uv_size: [8, 9] }, frames: { uv: [1, 2], uv_size: [8, 8], step: [8, 1], count: 6, fps: 12, loop: true, stretch: true },
    curve: [{ name: 'variable.t', type: 'bezier', nodes: [0, 1, 0, 1], input: 'v.emitter_age', range: '7' }, { name: 'variable.t', type: 'bezier_chain', nodes: { '0.0': { value: 0, slope: 1 }, '1.0': { value: 1, slope: 0 } } }], event: { name: 'e', value: { sequence: [{ log: 'a' }] } }, when: { pre: [ev], on: 'emitter', creation: 'e', expiration: 'e', timeline: { 0.5: 'e' }, travel: { 2: 'e' }, looping: [{ distance: 1, effects: ['e'] }] }, light: [{ pre: [{ op: 'light', on: true }], on: false }], identifier: { value: 'x:z' }, component: { name: 'emitter_initialization', value: { creation_expression: 'v.q = 1;' } }, set: { path: 'particle_effect/description/identifier', value: 'x:w' },
  }, run, { text: help, skip: { event: ['particle_effect', 'sound_effect', 'expression', 'log'], when: [] } });
  for (const [k, re] of [['curve', /curve (\{name:"variable\.t".*?\}) y usa/], ['collision', /collision (\{radius.*?\}) y míralo/]]) assert.notEqual(run([{ op: k, ...literal(re.exec(GUIDES.particula.text)[1]) }]), start, k);
  const off = [[col, { op: 'collision', off: true }], [{ op: 'kill_plane', plane: [0, 1, 0, 1] }, { op: 'kill_plane', off: true }], [ev, { op: 'event', name: 'e', off: true }]]; for (const l of off) assert.doesNotMatch(run(l), /collision|kill_plane|"log"/);
});

test('interfaces: plantillas, piezas, acciones, condiciones y operaciones de la guía existen y hacen algo', async () => {
  const text = GUIDES.interfaz.text, cut = text.indexOf('TIPOS (kind'), official = text.slice(0, cut), free = text.slice(cut), at = free.indexOf('OPERACIONES'), acts = free.slice(free.indexOf('ACCIONES'), at), none = (c, m) => assert.ok(c, m);
  // Plantillas: las que nombra la guía existen, y todas se convierten en archivos del juego
  for (const t of new Set(text.match(/official_[a-z]+/g))) none(U.fromTemplate(t, { ns: 'x', id: 'a', live: true }), t);
  for (const t of /elige template: (.*?)\. Es más/.exec(text)[1].split(/, | o /)) none(U.TEMPLATES[t], t);
  for (const t of [...Object.keys(U.TEMPLATES), ...Object.keys(F.FORM_TEMPLATES)]) { const r = await U.buildUi(U.templateSet(t, { ns: 'x', id: 'a', live: false }), { read: async (p, f) => (f === 'manifest.json' ? '{"format_version":2,"header":{},"modules":[]}' : null), exists: () => false }); none(r.writes.length, t); }
  // Acciones: cada ejemplo escrito conserva todos sus datos
  const button = (action) => U.uiOps(U.fromTemplate('blank', { ns: 'x', id: 'a' }), [{ op: 'add', type: 'button', id: 'b', action }]).elements.at(-1).action, examples = [...acts.matchAll(/\{type:"[^{}]*\}/g)].map((m) => literal(m[0]?.replace('", text}', '", text:"hola"}').replace(', mission}', ', mission:"m"}'))).filter(Boolean);
  none(examples.length >= 9, String(examples.length)); for (const a of examples) assert.deepEqual(Object.fromEntries(Object.keys(a).map((k) => [k, button(a)[k]])), a);
  for (const k of Object.keys(U.ACTIONS)) none(new RegExp(`"${k}"|\\b${k} igual`).test(acts), `falta la acción ${k}`);
  // Piezas del diseño libre: cada propiedad llega al diseño guardado
  const base = U.fromTemplate('blank', { ns: 'x', id: 'a' }), run = (d) => (ops) => U.printDesign(ops.length ? U.uiOps(d, ops) : d), add = (type, props) => ({ [type]: props }), P = Object.assign({}, add('panel', { x: 9, y: 8, w: 30, h: 31, style: 'gem', color: '#112233', alpha: 0.5 }), add('text', { text: 'Hola', scale: 2, color: '#112233', align: 'right', shadow: false }), add('button', { text: 'Hola', icon: 'textures/items/diamond', style: 'gem', color: '#112233', textColor: '#445566', scale: 2, keep: true, action: { type: 'back' } }), add('box', { x: 9, y: 8, w: 90, h: 91, layout: 'grid', gap: 9, columns: 5, align: 'right' }), add('image', { texture: 'textures/items/apple', slice: 3 }), add('bar', { value: 'level', max: '30', color: '#112233', back: '#223344', steps: 7 }), add('fields', { x: 9, y: 8, w: 99, h: 98 }));
  prove(null, Object.keys(P), P, (ops) => run(base)(ops.map(({ op, ...o }) => ({ op: 'add', type: op, ...o }))), { text: free.slice(0, at), skip: { text: ['center', 'right'] } });
  for (const type of ['fade', 'left', 'right', 'up', 'down', 'pulse']) assert.equal(U.uiOps(base, [{ op: 'add', type: 'text', id: 't', anim: { type, time: 2, delay: 1 } }]).elements.at(-1).anim.type, type);
  // Operaciones del diseño libre
  const menu = U.uiOps(U.fromTemplate('menu', { ns: 'x', id: 'a' }), [{ op: 'add', type: 'box', id: 'caja', x: 4, y: 4, w: 100, h: 100 }]), form = U.fromTemplate('form', { ns: 'x', id: 'a' }), [, , T1, , B1, B2, B3] = menu.elements.map((e) => e.id), hud = U.fromTemplate('hud', { ns: 'x', id: 'a' });
  const recipes = { add: [{ type: 'text', id: 'z' }, { elements: [{ type: 'text', id: 'z' }], at: 0 }], set: [{ id: T1, text: 'Otra', rename: 'nuevo' }, { ids: [B1, B2], color: '#010203' }], remove: { ids: [T1] }, order: { ids: [T1], to: 'back' }, into: [{ pre: [{ op: 'into', ids: [B1, B2], box: 'caja' }], ids: [B3], box: 'caja', at: 0 }], move: { ids: [B1], dx: 3, dy: 4 }, duplicate: { ids: [B1], count: 3, dx: 9, dy: 5 }, align: { ids: [B1, T1], to: 'right' }, grid: { ids: [B1, B2, B3], columns: 2, gap: 9, x: 3, y: 5 }, template: { name: 'shop' }, screen: { title: 'Otro', size: [210, 170], dim: false, open: { items: ['minecraft:stick'] }, messages: { ok: 'Vale' } } };
  prove(null, U.UI_OPS, recipes, run(menu), { family: 'interfaz', text: free.slice(at), skip: { screen: ['auto', 'boss', 'fields', 'submit'] } });
  for (const [d, o] of [[hud, { auto: false }], [hud, { boss: { type: 'x:rey', radius: 9 } }], [form, { fields: [{ id: 'q', type: 'toggle', label: 'x', value: true }] }], [form, { submit: { type: 'command', command: 'say {field:quien}' } }]]) assert.notEqual(run(d)([{ op: 'screen', ...o }]), run(d)([]), JSON.stringify(o));
  // Formularios oficiales
  const page = U.fromTemplate('official_menu', { ns: 'x', id: 'a' }), quiz = U.fromTemplate('official_form', { ns: 'x', id: 'a' }), sure = U.fromTemplate('official_confirm', { ns: 'x', id: 'a' }), live = U.fromTemplate('official_menu', { ns: 'x', id: 'a', live: true });
  const as = (d) => (ops) => run(d)(ops.map(({ op, ...o }) => ({ op: 'add', type: op, ...o }))), only = (l) => official.split('\n').filter((x) => l.test(x)).join('\n');
  prove(null, ['button', 'label', 'header'], { button: { text: 'Hola', icon: 'textures/items/apple', action: { type: 'back' }, keep: true, confirm: '¿Seguro?' }, label: { text: 'Hola' }, header: { text: 'Hola' } }, as(page), { text: only(/^- official_menu y/) });
  prove(null, ['text', 'slider', 'dropdown'], { text: { id: 'q', label: 'L', placeholder: 'P', value: 'V', required: true, pattern: 'number', min: 3, max: 9 }, slider: { min: 2, max: 9, step: 0.5, value: 4 }, dropdown: { options: ['x', 'y'], value: 1 } }, as(quiz), { text: only(/^- official_form/) });
  assert.deepEqual(sure.items.map((x) => x.id), ['si', 'no']); assert.notEqual(run(sure)([{ op: 'screen', body: 'Otra' }]), run(sure)([])); as(live)([{ op: 'image', texture: 'textures/items/apple', width: 20 }]);
  const row = { id: 'f', text: 'Fila', icon: 'textures/items/apple', category: 'C', action: { type: 'back' }, keep: true, confirm: '¿?', need: [{ type: 'operator' }], reason: 'No', wait: 5 }, list = (o) => U.uiOps(page, [{ op: 'add', type: 'list', id: 'l', entries: [row], ...o }]).items.at(-1);
  assert.deepEqual(Object.fromEntries(Object.keys(row).map((k) => [k, list({}).entries[0][k]])), { ...row, need: [{ type: 'operator' }] }); for (const source of ['entries', 'players', 'missions', 'script']) assert.equal(list({ source, per: 3, search: false }).source, source); assert.deepEqual([list({ per: 3, search: false }).per, list({ search: false }).search], [3, false]);
  const withList = U.uiOps(page, [{ op: 'add', type: 'list', id: 'l', entries: [row, { ...row, id: 'g' }] }]), I = page.items.map((x) => x.id);
  prove(null, ['screen', 'set', 'remove', 'order', 'template', 'add'], { screen: [{ title: 'Otro', messages: { ok: 'V' }, open: { items: ['minecraft:stick'], command: true } }], add: { type: 'label', id: 'z', at: 0 }, set: { id: I[0], text: 'X', rename: 'nuevo' }, remove: { id: I[0] }, order: { id: I[0], to: 'down' }, template: { name: 'official_shop' } }, run(page), { text: only(/^- Operaciones/), skip: { screen: ['send', 'submit', 'body'] } });
  for (const o of [{ send: 'Va' }, { submit: { type: 'back' } }]) assert.notEqual(run(quiz)([{ op: 'screen', ...o }]), run(quiz)([]));
  for (const o of [{ id: 'g', text: 'Nueva' }, { id: 'h', at: 0, text: 'x' }, { id: 'g', remove: true }]) assert.notEqual(run(withList)([{ op: 'entry', list: 'l', ...o }]), run(withList)([]));
  assert.equal(U.uiOps(page, [{ op: 'target', to: 'custom-form' }]).target, 'custom-form'); assert.equal(U.uiOps(live, [{ op: 'target', to: 'forms' }]).target, 'forms');
  // Condiciones
  const line = only(/^- CONDICIONES/), types = [...line.matchAll(/(?:·|Tipos:) ([a-z]+)(?: \{([^{}]*)\})?/g)].map((m) => [m[1], (m[2] ?? '').split(',').map((x) => x.split(':')[0].trim()).filter(Boolean)]);
  assert.deepEqual(types.map((x) => x[0]).sort(), Object.keys(NEEDS).sort()); for (const [k, l] of types) assert.deepEqual(l.sort(), Object.keys(NEEDS[k].data).sort(), k);
  // Datos en los textos y puntos de anclaje
  const data = /DATOS en textos: (.*?)\. Los de var/.exec(free)[1].match(/\{[a-z_]+/g).map((x) => x.slice(1)); for (const k of data) none(!U.fillSample(`{${k}${/score|count|kills|saved|var/.test(k) ? ':a' : ''}}`).includes('{'), k);
  for (const a of U.ANCHORS) none(free.includes(a), a); for (const s of Object.keys(U.STYLES)) none(free.includes(s), s);
});

test('textura: la paleta admite cualquier carácter y colores con transparencia', () => {
  assert.match(GUIDES.textura.text, /cualquiera \(letras, números o signos\)/); const g = rig(), img = newImage(8, 8); paintOps(img, g, [{ op: 'image', rows: ['#7ñ', '. 😀'], palette: { '#': '#ff000080', 7: '#00ff00', ñ: '#0000ff40', '😀': '#ffffff' } }]);
  const at = (x, y) => [...img.data.subarray((y * 8 + x) * 4, (y * 8 + x) * 4 + 4)]; assert.deepEqual([at(0, 0), at(1, 0), at(2, 0), at(0, 1)[3], at(1, 1)[3], at(2, 1)], [[255, 0, 0, 128], [0, 255, 0, 255], [0, 0, 255, 64], 0, 0, [255, 255, 255, 255]]);
});

test('combate: el ejemplo no hiere al que lanza, ni a mascotas, ni a jugadores', () => {
  const code = /(function objetivos[\s\S]*?\n\})\nFIN/.exec(GUIDES.combate.text)[1], objetivos = Function(`${code}; return objetivos`)(); let asked = null;
  const e = (id, comps, more) => ({ id, isValid: true, hasComponent: (c) => comps.includes(c), ...more }), H = 'minecraft:health', player = e('yo', [H]);
  player.dimension = { getEntities(q) { asked = q; return [player, e('zombi', [H]), e('perro', [H, 'minecraft:is_tamed']), e('flecha', []), e('ido', [H], { isValid: false })]; } };
  assert.deepEqual(objetivos(player, { x: 0, y: 0, z: 0 }, 5).map((x) => x.id), ['zombi']); assert.ok(asked.excludeTypes.includes('minecraft:player')); assert.equal(asked.maxDistance, 5);
});

