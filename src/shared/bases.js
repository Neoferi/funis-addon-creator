/** Modelos de partida: volumen, textura y movimientos listos para seguir trabajando sobre ellos. */
import * as G from './geo.js';
import { paintOps, newImage } from './paint.js';
import { newAnimations, animOps } from './anim.js';

const bone = (name, parent, pivot, cubes = [], extra) => ({ op: 'add_bone', name, ...(parent ? { parent } : {}), pivot, cubes: cubes.map(([origin, size, more]) => ({ origin, size, ...more })), ...extra });
const mirror = (...bones) => ({ op: 'mirror_bone', bones });
const fill = (bones, color, material = 'noise', more) => ({ op: 'fill', ...(bones ? { bones } : {}), color, material, ...more });
const eyes = (o) => ({ op: 'pixels', bone: 'head', index: o.index ?? 0, faces: 'north', x: o.x, y: o.y, palette: { o: '#14161c', w: '#f4f4f4', ...o.palette }, rows: o.rows });

/** colors: [principal, secundario, detalle] */
export const BASES = {
  biped: {
    label: 'Humanoide', kind: 'entity', colors: ['#4f8f5b', '#3b5f8a', '#5a4634'], anims: ['idle', 'walk', 'attack'], behavior: 'hostile',
    ops: [bone('body', '', [0, 12, 0], [[[-4, 12, -2], [8, 12, 4]]]), bone('head', 'body', [0, 24, 0], [[[-4, 24, -4], [8, 8, 8]]]), bone('left_arm', 'body', [5, 22, 0], [[[4, 12, -2], [4, 12, 4]]]), bone('left_leg', '', [2, 12, 0], [[[0, 0, -2], [4, 12, 4]]]), mirror('left_arm', 'left_leg')],
    paint: ([a, b, c]) => [fill(['head', 'left_arm', 'right_arm'], a, 'skin', { gradient: 0.15 }), fill(['body'], b, 'cloth', { edges: 0.4 }), fill(['left_leg', 'right_leg'], c, 'cloth', { gradient: 0.3 }), { op: 'rect', bone: 'body', faces: 'sides', y: 11, h: 1, color: '#2b211a' }, eyes({ x: 1, y: 3, rows: ['oo..oo', 'ow..wo'] }), { op: 'rect', bone: 'head', faces: 'north', x: 2, y: 6, w: 4, h: 1, color: '#1f2a22' }],
  },
  quadruped: {
    label: 'Cuadrúpedo', kind: 'entity', colors: ['#a9794f', '#e6d3b3', '#4a3524'], anims: ['idle', 'walk', 'attack'], behavior: 'calm',
    ops: [bone('body', '', [0, 12, 2], [[[-4, 8, -7], [8, 8, 16]], [[-4.5, 8.5, -7.5], [9, 8, 7]]]), bone('neck', 'body', [0, 14, -7], [[[-2.5, 12, -10], [5, 7, 5], { rotation: [25, 0, 0], pivot: [0, 14, -7] }]]), bone('head', 'neck', [0, 17, -9], [[[-3, 15, -14], [6, 6, 6]], [[-2, 15, -18], [4, 3, 4]]]), bone('jaw', 'head', [0, 15, -14], [[[-1.5, 14, -17.5], [3, 1, 4]]]), bone('left_ear', 'head', [2, 21, -9], [[[1, 20, -9.5], [2, 3, 1]]]), bone('tail', 'body', [0, 15, 9], [[[-1, 7, 9], [2, 9, 2], { rotation: [-20, 0, 0], pivot: [0, 15, 9] }]]), bone('left_front_leg', 'body', [2.5, 9, -5], [[[1, 0, -6.5], [3, 9, 3]]]), bone('left_back_leg', 'body', [2.5, 9, 6], [[[1, 0, 4.5], [3, 9, 3]]]), mirror('left_ear', 'left_front_leg', 'left_back_leg')],
    paint: ([a, b, c]) => [fill(null, a, 'fur', { gradient: 0.25 }), fill(['jaw'], b, 'fur'), { op: 'fill', bone: 'head', index: 1, color: b, material: 'fur' }, { op: 'fill', bone: 'body', faces: 'down', color: b, material: 'fur' }, ...['left', 'right'].flatMap((s) => ['front', 'back'].map((k) => ({ op: 'rect', bone: `${s}_${k}_leg`, faces: 'sides', y: 7, h: 2, color: c }))), eyes({ x: 0, y: 2, rows: ['ow..wo'] }), { op: 'rect', bone: 'head', index: 1, faces: 'north', x: 1, y: 0, w: 2, h: 1, color: c }],
  },
  bird: {
    label: 'Ave', kind: 'entity', colors: ['#4c7fd0', '#f0ece0', '#f0a531'], anims: ['idle', 'fly', 'walk'], behavior: 'fly',
    ops: [bone('body', '', [0, 6, 0], [[[-2, 4, -3], [4, 4, 7], { rotation: [-12, 0, 0] }]]), bone('head', 'body', [0, 8, -2], [[[-1.5, 7, -5], [3, 4, 4]], [[-0.5, 8, -7], [1, 1, 2]]]), bone('left_wing', 'body', [2, 7.5, -1], [[[2, 6.5, -3], [5, 1, 5]]]), bone('left_wing_tip', 'left_wing', [7, 7.5, -1], [[[7, 6.6, -2.5], [4, 1, 4]]]), bone('tail', 'body', [0, 6, 4], [[[-1.5, 5.5, 3.5], [3, 1, 5], { rotation: [12, 0, 0], pivot: [0, 6, 4] }]]), bone('left_leg', 'body', [1, 4, 0.5], [[[0.5, 1, 0], [1, 3, 1]], [[0, 0, -1.5], [2, 1, 3]]]), mirror('left_wing', 'left_leg')],
    paint: ([a, b, c]) => [fill(null, a, 'feathers', { gradient: 0.2 }), { op: 'fill', bone: 'body', faces: 'down', color: b, material: 'feathers' }, { op: 'fill', bone: 'body', faces: 'north', color: b, material: 'feathers' }, fill(['left_leg', 'right_leg'], c, 'skin'), { op: 'fill', bone: 'head', index: 1, color: c, material: 'skin' }, { op: 'pixels', bone: 'head', index: 0, faces: ['east', 'west'], x: 1, y: 1, palette: { o: '#14161c' }, rows: ['oo'] }],
  },
  fish: {
    label: 'Pez', kind: 'entity', colors: ['#e07b39', '#f7e2c4', '#9c4722'], anims: ['swim'], behavior: 'swim',
    ops: [bone('body', '', [0, 4, 0], [[[-1.5, 1.5, -4], [3, 5, 7]]]), bone('head', 'body', [0, 4, -4], [[[-1, 2, -7], [2, 4, 3]]]), bone('dorsal_fin', 'body', [0, 6.5, 0], [[[0, 6.5, -2], [0, 2, 5]]]), bone('left_fin', 'body', [1.5, 3, -2], [[[1.5, 2.5, -2], [3, 0, 2], { rotation: [0, 0, 25], pivot: [1.5, 2.5, -1] }]]), bone('tail', 'body', [0, 4, 3], [[[-0.5, 2.5, 3], [1, 3, 3]]]), bone('tail_fin', 'tail', [0, 4, 6], [[[0, 1, 5.5], [0, 6, 4]]]), mirror('left_fin')],
    paint: ([a, b, c]) => [fill(null, a, 'scales', { gradient: 0.3 }), { op: 'fill', bones: ['body', 'head'], faces: 'down', color: b, material: 'scales' }, fill(['dorsal_fin', 'left_fin', 'right_fin', 'tail_fin'], c, 'soft'), { op: 'pixels', bone: 'head', faces: ['east', 'west'], x: 1, y: 1, palette: { o: '#14161c' }, rows: ['o'] }],
  },
  dragon: {
    label: 'Dragón', kind: 'entity', colors: ['#8c2f39', '#e0b060', '#3a1620'], anims: ['idle', 'fly', 'walk', 'roar'], behavior: 'hostile',
    ops: [bone('body', '', [0, 14, 0], [[[-5, 9, -8], [10, 10, 17]], [[-4, 8, -7], [8, 1, 14]]]), ...[-5, 0, 5].map((z, i) => ({ op: 'shape', bone: 'body', type: 'pyramid', center: [0, 20.5, z], size: [1.5, 3 - i * 0.3, 3], steps: 3 })), bone('neck', 'body', [0, 17, -8], [[[-2.5, 15, -15], [5, 5, 9], { rotation: [-35, 0, 0], pivot: [0, 17, -8] }]]), bone('head', 'neck', [0, 22, -14], [[[-3.5, 20, -20], [7, 6, 7]], [[-2.5, 21, -26], [5, 3, 6]]]), { op: 'shape', bone: 'left_horn', parent: 'head', pivot: [2.5, 25, -14], type: 'curve', points: [[2.5, 25, -15], [4, 27.5, -12], [4.5, 28, -8]], width: 1.6, width_end: 0.5, steps: 2 }, bone('jaw', 'head', [0, 21, -20], [[[-2, 20, -25.5], [4, 1, 6]]]), bone('left_wing', 'body', [5, 18, -4], [[[5, 17.5, -5], [12, 1.5, 1.5]], [[5, 18, -3.5], [12, 0, 10]]]), bone('left_wing_tip', 'left_wing', [17, 18, -4], [[[17, 17.7, -4.8], [11, 1, 1]], [[17, 18.05, -3.8], [11, 0, 8]]]), bone('tail', 'body', [0, 15, 9], [[[-3, 12, 9], [6, 5, 8]]]), bone('tail_2', 'tail', [0, 14.5, 17], [[[-2, 12.5, 17], [4, 4, 8]]]), bone('tail_3', 'tail_2', [0, 14.5, 25], [[[-1, 13.5, 25], [2, 2, 8]], [[-2.5, 14.5, 31], [5, 0, 4]]]), bone('left_front_leg', 'body', [4, 11, -5], [[[2.5, 0, -7], [4, 11, 4]], [[2.5, 0, -9], [4, 2, 2]]]), bone('left_back_leg', 'body', [4, 12, 6], [[[2.5, 0, 4], [4.5, 12, 5]], [[2.5, 0, 2], [4.5, 2, 2]]]), mirror('left_horn', 'left_wing', 'left_front_leg', 'left_back_leg')],
    paint: ([a, b, c]) => [fill(null, a, 'scales', { gradient: 0.3 }), { op: 'fill', bones: ['body', 'neck', 'tail'], faces: 'down', color: b, material: 'scales' }, { op: 'fill', bone: 'body', index: 1, color: b, material: 'scales' }, fill(['left_horn', 'right_horn'], '#e8dcc0', 'bone'), ...['left', 'right'].flatMap((s) => ['wing', 'wing_tip'].map((w) => ({ op: 'fill', bone: `${s}_${w}`, index: 1, color: b, material: 'leather', contrast: 0.2 }))), { op: 'pixels', bone: 'head', index: 0, faces: 'north', x: 0, y: 2, palette: { y: '#ffd23e', o: '#14161c' }, rows: ['yo...oy'] }, { op: 'rect', bone: 'head', index: 1, faces: ['east', 'west', 'north'], y: 2, h: 1, color: c }],
  },
  slime: {
    label: 'Criatura blanda', kind: 'entity', colors: ['#6cc36a', '#3f8a46', '#1f3f24'], anims: ['idle', 'jump'], behavior: 'hostile',
    ops: [bone('body', '', [0, 0, 0], [[[-5, 0, -5], [10, 9, 10]], [[-6, 0, -6], [12, 3, 12]]]), bone('head', 'body', [0, 5, 0], [[[-4, 9, -4], [8, 2, 8]]])],
    paint: ([a, , c]) => [fill(null, a, 'slime', { gradient: 0.35 }), { op: 'pixels', bone: 'body', index: 0, faces: 'north', x: 2, y: 2, palette: { o: c }, rows: ['oo..oo', 'oo..oo', '......', '..oo..'] }],
  },
  cube: { label: 'Cubo', kind: 'block', colors: ['#8d8f98'], ops: [bone('block', '', [0, 0, 0], [[[-8, 0, -8], [16, 16, 16]]])], paint: ([a]) => [fill(null, a, 'stone', { edges: 0.5 })] },
  table: {
    label: 'Mesa', kind: 'block', colors: ['#a8794a', '#6e4a2b'],
    ops: [bone('block', '', [0, 0, 0], [[[-8, 13, -8], [16, 3, 16]], [[-6, 11, -6], [12, 2, 12]], [[-7, 0, -7], [2, 13, 2]], [[5, 0, -7], [2, 13, 2]], [[-7, 0, 5], [2, 13, 2]], [[5, 0, 5], [2, 13, 2]]])],
    paint: ([a, b]) => [fill(null, b, 'wood', { gradient: 0.2 }), { op: 'fill', bone: 'block', index: 0, color: a, material: 'planks', edges: 0.5 }],
  },
  chair: {
    label: 'Silla', kind: 'block', colors: ['#a8794a', '#7d2f3a'],
    ops: [bone('block', '', [0, 0, 0], [[[-6, 7, -6], [12, 2, 12]], [[-5, 9, -5], [10, 1, 9]], [[-6, 0, -6], [2, 7, 2]], [[4, 0, -6], [2, 7, 2]], [[-6, 0, 4], [2, 18, 2]], [[4, 0, 4], [2, 18, 2]], [[-4, 11, 4.5], [8, 2, 1]], [[-4, 14.5, 4.5], [8, 3, 1]]])],
    paint: ([a, b]) => [fill(null, a, 'wood', { gradient: 0.15 }), { op: 'fill', bone: 'block', index: 1, color: b, material: 'cloth', edges: 0.5 }],
  },
  lamp: {
    label: 'Farol', kind: 'block', colors: ['#3b3f4a', '#ffd27a'],
    ops: [bone('block', '', [0, 0, 0], [[[-4, 0, -4], [8, 1, 8]], [[-2.5, 1, -2.5], [5, 7, 5]], [[-3.5, 1, -3.5], [1, 7, 1]], [[2.5, 1, -3.5], [1, 7, 1]], [[-3.5, 1, 2.5], [1, 7, 1]], [[2.5, 1, 2.5], [1, 7, 1]], [[-4, 8, -4], [8, 1, 8]], [[-2.5, 9, -2.5], [5, 2, 5]], [[-1, 11, -1], [2, 1, 2]]])],
    paint: ([a, b]) => [fill(null, a, 'metal', { edges: 0.4 }), { op: 'fill', bone: 'block', index: 1, color: b, material: 'glow', shading: 0 }],
  },
  plant: {
    label: 'Planta', kind: 'block', colors: ['#5fae4d', '#e2607a', '#8a5a3c'],
    ops: [bone('pot', '', [0, 0, 0], [[[-3, 0, -3], [6, 5, 6]], [[-3.5, 4, -3.5], [7, 2, 7]]]), bone('stem', 'pot', [0, 6, 0], [[[-0.5, 6, -0.5], [1, 6, 1]], [[-4, 6, 0], [8, 8, 0], { rotation: [0, 45, 0], pivot: [0, 6, 0] }], [[-4, 6, 0], [8, 8, 0], { rotation: [0, -45, 0], pivot: [0, 6, 0] }]]), { op: 'shape', bone: 'flower', parent: 'stem', pivot: [0, 13, 0], type: 'sphere', center: [0, 13.5, 0], size: [5, 4, 5], steps: 3 }],
    paint: ([a, b, c]) => [fill(['pot'], c, 'soft', { edges: 0.5 }), fill(['stem'], a, 'leaves'), fill(['flower'], b, 'soft', { gradient: 0.4 })],
  },
  sword: {
    label: 'Espada', kind: 'item', colors: ['#c9d3df', '#c99a3c', '#5a3524'],
    ops: [bone('item', '', [0, 24, 0], [[[-0.5, 20.5, -0.5], [1, 6, 1]], [[-1, 19, -1], [2, 1.5, 2]], [[-3.5, 26.5, -1], [7, 1.5, 2]], [[-4.5, 27, -0.5], [1, 2, 1]], [[3.5, 27, -0.5], [1, 2, 1]], [[-1.5, 28, -0.4], [3, 15, 0.8]], [[-0.4, 28, -0.6], [0.8, 14, 1.2]], [[-1, 43, -0.4], [2, 1.5, 0.8]], [[-0.5, 44.5, -0.4], [1, 1.5, 0.8]]])],
    paint: ([a, b, c]) => [fill(null, a, 'metal', { edges: 0.6 }), { op: 'fill', bone: 'item', cubes: [1, 2, 3, 4], color: b, material: 'metal', edges: 0.4 }, { op: 'fill', bone: 'item', index: 0, color: c, material: 'leather' }],
  },
  staff: {
    label: 'Bastón mágico', kind: 'item', colors: ['#6a4a2f', '#7fd8ff', '#d6a94a'],
    ops: [bone('item', '', [0, 24, 0], [[[-0.6, 12, -0.6], [1.2, 26, 1.2]], [[-1, 11, -1], [2, 1.5, 2]], [[-1, 36.5, -1], [2, 1.5, 2]]]), ...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => ({ op: 'shape', bone: 'item', type: 'curve', points: [[x * 0.8, 38, z * 0.8], [x * 3, 40.5, z * 3], [x * 2.4, 44, z * 2.4]], width: 0.9, width_end: 0.4, steps: 2 })), { op: 'shape', bone: 'gem', parent: 'item', pivot: [0, 42, 0], type: 'crystal', center: [0, 42, 0], size: [3, 6, 3] }],
    paint: ([a, b, c]) => [fill(null, a, 'bark'), { op: 'fill', bone: 'item', cubes: [1, 2], color: c, material: 'metal' }, fill(['gem'], b, 'crystal', { shading: 0.4 })],
  },
  axe: {
    label: 'Hacha', kind: 'item', colors: ['#aeb8c4', '#6a4a2f', '#5a3524'],
    ops: [bone('item', '', [0, 24, 0], [[[-0.6, 15, -0.6], [1.2, 24, 1.2]], [[-0.8, 21, -0.8], [1.6, 6, 1.6]], [[-1, 33.5, -1], [2, 5, 2]], [[-0.5, 33, -4.5], [1, 6, 4]], [[-0.3, 32, -6.5], [0.6, 8, 2]], [[-0.8, 34.5, 1], [1.6, 3, 2]]])],
    paint: ([a, b, c]) => [fill(null, a, 'metal', { edges: 0.6 }), { op: 'fill', bone: 'item', index: 0, color: b, material: 'wood' }, { op: 'fill', bone: 'item', index: 1, color: c, material: 'leather' }],
  },
};

/** Cómo se sujeta en la mano: valores deducidos del tridente de Minecraft, con el agarre en el pivote (0, 24, 0). */
export const HOLD = { bone: 'item', binding: 'q.item_slot_to_bone_name(c.item_slot)', first: { position: [-3.3, 7, 3.5], rotation: [152, -9, 25] }, third: { position: [0, -1, 1], rotation: [80, 0, 0] } };
/** Prepara un modelo para llevarlo en la mano: un hueso raíz unido al del jugador. */
export function holdable(g) {
  let root = G.boneOf(g, HOLD.bone);
  const tops = g.bones.filter((b) => !b.parent);
  if (!root && tops.length === 1) root = tops[0];
  if (!root) { root = { name: HOLD.bone, pivot: [0, 24, 0] }; g.bones.unshift(root); for (const b of tops) b.parent = root.name; }
  root.binding = HOLD.binding;
  return root.name;
}
export const holdAnims = (id, bone) => ({ format_version: '1.10.0', animations: { [`animation.${id}.hold_first_person`]: { loop: true, bones: { [bone]: { ...HOLD.first } } }, [`animation.${id}.hold_third_person`]: { loop: true, bones: { [bone]: { ...HOLD.third } } } } });

/** Construye una base completa: modelo, imagen y animaciones. */
export function buildBase(type, { id = 'modelo', colors = [], density = 1, scale = 1 } = {}) {
  const b = BASES[type];
  if (!b) throw new Error(`Base desconocida: ${type}. Disponibles: ${Object.keys(BASES).join(', ')}`);
  const json = G.newGeo('geometry.' + id), g = G.pickGeo(json), col = b.colors.map((c, i) => colors[i] || c);
  G.applyOps(g, [...structuredClone(b.ops), ...(scale !== 1 ? [{ op: 'scale', factor: scale }] : []), { op: 'auto_uv', density }, { op: 'visible_bounds' }]);
  if (b.kind === 'item') holdable(g);
  const img = newImage(g.description.texture_width, g.description.texture_height);
  paintOps(img, g, b.paint(col));
  let anims = null;
  const states = {};
  if (b.anims) {
    anims = newAnimations();
    const rig = g.bones.map((x) => ({ name: x.name, parent: x.parent, pivot: x.pivot, rotation: x.rotation }));
    for (const t of b.anims) { states[t] = `animation.${id}.${t}`; animOps(anims, [{ op: 'create', id: states[t] }, { op: 'preset', id: states[t], type: t, rig }]); }
  }
  return { kind: b.kind, behavior: b.behavior, json, img, anims, states };
}

/**
 * Controlador que mezcla reposo, movimiento y golpes con transiciones suaves.
 * states: { idle, walk, fly, swim, attack… } con los identificadores de las animaciones.
 */
export function controller(id, states) {
  const move = ['walk', 'fly', 'swim', 'run'].find((k) => states[k] && (k !== 'walk' || !states.fly)), rest = states.idle ? 'idle' : null, out = {};
  if (move || rest) out[`controller.animation.${id}.move`] = { initial_state: 'reposo', states: { reposo: { animations: rest ? [rest] : move ? [move] : [], ...(move && rest ? { transitions: [{ movimiento: 'query.modified_move_speed > 0.05' }] } : {}), blend_transition: 0.2 }, ...(move && rest ? { movimiento: { animations: [move], transitions: [{ reposo: 'query.modified_move_speed <= 0.05' }], blend_transition: 0.2 } } : {}) } };
  if (states.attack) out[`controller.animation.${id}.attack`] = { initial_state: 'espera', states: { espera: { transitions: [{ golpe: 'variable.attack_time > 0.0' }], blend_transition: 0.1 }, golpe: { animations: ['attack'], transitions: [{ espera: 'query.all_animations_finished' }], blend_transition: 0.1 } } };
  return Object.keys(out).length ? { format_version: '1.10.0', animation_controllers: out } : null;
}

/** Añade una animación al archivo de cliente de una entidad (o a un attachable) para que se use en el juego. */
export function linkAnimation(client, id, when) {
  const d = (client?.['minecraft:client_entity'] ?? client?.['minecraft:attachable'])?.description;
  if (!d) throw new Error('El archivo no es una entidad de cliente ni un attachable');
  d.animations ??= {};
  let key = Object.keys(d.animations).find((k) => d.animations[k] === id);
  if (!key) { const base = id.split('.').pop().replace(/\W/g, '_') || 'animacion'; key = base; for (let i = 2; d.animations[key]; i++) key = `${base}_${i}`; d.animations[key] = id; }
  const list = (d.scripts ??= {}).animate ??= [], old = list.findIndex((x) => (typeof x === 'string' ? x === key : x && Object.hasOwn(x, key))), entry = when ? { [key]: when } : key;
  if (old >= 0) list[old] = entry; else list.push(entry);
  return key;
}
