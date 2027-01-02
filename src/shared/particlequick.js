/** Configuración rápida: elige cómo se mueve, cuándo sale, cómo pesa y qué dibujo lleva, y rellena los campos por ti. */
const C = (k) => ['particle_effect', 'components', 'minecraft:' + k], at = (o, p) => p.reduce((a, k) => a?.[k], o);
const SHAPES = ['point', 'sphere', 'box', 'disc', 'custom', 'entity_aabb'].map((k) => 'emitter_shape_' + k);
/** Deja solo un componente de su grupo. */
const only = (group, k, v) => [...group.filter((x) => x !== k).map((x) => [C(x), undefined]), [C(k), v]];
const keep = (j, k) => at(j, C(k)) ?? {};
const off = (j) => { const s = SHAPES.map((k) => at(j, C(k))?.offset).find(Boolean); return s ? { offset: s } : {}; };

export const MOVES = [
  ['esfera', 'Hacia todos lados', 'spark', (j) => [...only(SHAPES, 'emitter_shape_sphere', { ...off(j), radius: 0.3, direction: 'outwards' }), [C('particle_motion_parametric'), undefined], [C('particle_initial_speed'), 2]]],
  ['lluvia', 'Lluvia', 'download', (j) => [...only(SHAPES, 'emitter_shape_box', { offset: [0, 5, 0], half_dimensions: [3, 0.2, 3], direction: [0, -1, 0] }), [C('particle_motion_parametric'), undefined], [C('particle_initial_speed'), 8]]],
  ['anillo', 'Anillo', 'pivot', (j) => [...only(SHAPES, 'emitter_shape_disc', { ...off(j), radius: 1, plane_normal: 'y', surface_only: true, direction: 'outwards' }), [C('particle_motion_parametric'), undefined], [C('particle_initial_speed'), 1]]],
  ['centro', 'Hacia el centro', 'magnet', (j) => [...only(SHAPES, 'emitter_shape_sphere', { ...off(j), radius: 1.5, surface_only: true, direction: 'inwards' }), [C('particle_motion_parametric'), undefined], [C('particle_initial_speed'), 1.5]]],
  ['fuente', 'Fuente', 'up', (j) => [...only(SHAPES, 'emitter_shape_point', { ...off(j), direction: ['math.random(-0.3, 0.3)', 1, 'math.random(-0.3, 0.3)'] }), [C('particle_motion_parametric'), undefined], [C('particle_initial_speed'), 5]]],
  ['espiral', 'Espiral', 'refresh', () => [...only(SHAPES, 'emitter_shape_point', {}), [C('particle_motion_parametric'), { relative_position: ['math.cos(v.particle_age * 260 + v.particle_random_1 * 360)', 'v.particle_age', 'math.sin(v.particle_age * 260 + v.particle_random_1 * 360)'] }]]],
];
export const TIMES = [
  ['golpe', 'De golpe', 'power', (j, n) => [[C('emitter_rate_steady'), undefined], [C('emitter_rate_manual'), undefined], [C('emitter_rate_instant'), { num_particles: n }], [C('emitter_lifetime_looping'), undefined], [C('emitter_lifetime_expression'), undefined], [C('emitter_lifetime_once'), { active_time: 1 }]]],
  ['continuo', 'Sin parar', 'refresh', (j, n, life) => [[C('emitter_rate_instant'), undefined], [C('emitter_rate_manual'), undefined], [C('emitter_rate_steady'), { spawn_rate: n, max_particles: Math.max(50, Math.ceil(n * Math.max(1, life) * 1.5)) }], [C('emitter_lifetime_once'), undefined], [C('emitter_lifetime_expression'), undefined], [C('emitter_lifetime_looping'), at(j, C('emitter_lifetime_looping')) ?? { active_time: 1 }]]],
];
const PHYS = ['particle_motion_dynamic', 'particle_motion_collision'];
const force = (y, drag, hit) => (j) => [[C(PHYS[0]), y === null ? undefined : { ...Object.fromEntries(Object.entries(keep(j, PHYS[0])).filter(([k]) => k.startsWith('rotation'))), linear_acceleration: [0, y, 0], linear_drag_coefficient: drag }], [C(PHYS[1]), hit ? { collision_radius: 0.1, coefficient_of_restitution: hit[0], collision_drag: hit[1] } : undefined]];
export const PHYSICS = [
  ['nada', 'Flota', 'move', force(null)], ['solido', 'Cae', 'download', force(-9.8, 0.1, [0.1, 6])], ['humo', 'Humo que sube', 'up', force(0.8, 0.8, [0, 0.5])], ['pelota', 'Rebota', 'refresh', force(-9.8, 0.05, [0.75, 0.2])], ['papel', 'Cae despacio', 'file', force(-2, 2.5, [0, 8])],
];
/** Dibujos propios: [id, nombre, opciones del creador, material]. */
export const SPRITES = [
  ['bola', 'Bola', { shape: 'punto', size: 16, soft: 0.15 }, 'alpha'], ['brillo', 'Brillo', { shape: 'punto', size: 16, soft: 1 }, 'add'], ['destello', 'Destello', { shape: 'destello', size: 16, soft: 0.3, anim: 'parpadear', frames: 6 }, 'add'], ['estrella', 'Estrella', { shape: 'estrella', size: 16, soft: 0.1 }, 'alpha'],
  ['humo', 'Humo', { shape: 'humo', size: 16, soft: 0.5, inner: '#d8d8d8', outer: '#8a8a8a', anim: 'deshacer', frames: 8 }, 'blend'], ['polvo', 'Polvo', { shape: 'cuadro', size: 8, noise: 0.5, inner: '#cdbb9a', outer: '#a58f6a' }, 'alpha'], ['tierra', 'Tierra', { shape: 'cuadro', size: 8, noise: 0.8, inner: '#8a6242', outer: '#5f4029' }, 'alpha'], ['llama', 'Llama', { shape: 'llama', size: 16, soft: 0.3, inner: '#fff2a0', outer: '#ff6a1a', anim: 'encoger', frames: 8 }, 'add'], ['hoja', 'Hoja', { shape: 'rombo', size: 16, soft: 0, noise: 0.3, inner: '#8fce4a', outer: '#4c8a2c' }, 'alpha'], ['magia', 'Magia', { shape: 'destello', size: 16, soft: 0.4, inner: '#ffffff', outer: '#b465ff', anim: 'girar', frames: 8 }, 'add'],
];
const num = (v, d) => (typeof v === 'number' ? v : Number.isFinite(+v) && v !== undefined && v !== '' ? +v : d);
/** Lo que tiene ahora el efecto, para marcar los botones y colocar los deslizadores. null: es una fórmula. */
export function readQuick(j) {
  const rate = at(j, C('emitter_rate_instant')), steady = at(j, C('emitter_rate_steady')), life = at(j, C('particle_lifetime_expression'))?.max_lifetime, speed = at(j, C('particle_initial_speed')), spin = at(j, C('particle_initial_spin'))?.rotation, size = at(j, C('particle_appearance_billboard'))?.size;
  const has = (k) => at(j, C(k)) !== undefined, d = at(j, C('particle_motion_dynamic')), g = d?.linear_acceleration?.[1], hit = at(j, C('particle_motion_collision')), dir = SHAPES.map((k) => at(j, C(k))?.direction).find((x) => x !== undefined);
  const move = at(j, C('particle_motion_parametric'))?.relative_position ? 'espiral' : has('emitter_shape_sphere') ? (dir === 'inwards' ? 'centro' : 'esfera') : has('emitter_shape_disc') ? 'anillo' : has('emitter_shape_box') && Array.isArray(dir) && dir[1] < 0 ? 'lluvia' : has('emitter_shape_point') && Array.isArray(dir) && dir[1] > 0 ? 'fuente' : '';
  return { move, time: rate ? 'golpe' : steady ? 'continuo' : '', amount: num((rate?.num_particles ?? steady?.spawn_rate), null), life: num(life, null), speed: Array.isArray(speed) ? null : num(speed ?? 0, null), size: Array.isArray(size) ? num(size[0], null) : num(size, null), physics: !d && !hit ? 'nada' : g > 0 ? 'humo' : g < -5 ? (hit?.coefficient_of_restitution > 0.4 ? 'pelota' : 'solido') : g < 0 ? 'papel' : '', spin: typeof spin === 'string' && /random/.test(spin), glow: !has('particle_appearance_lighting') };
}
/** Cambios [[ruta, valor]] de una elección. */
export function quick(j, what, v) {
  const q = readQuick(j), pick = (l) => l.find(([id]) => id === v)?.[3], f = { move: () => pick(MOVES)(j), time: () => pick(TIMES)(j, q.amount ?? 20, q.life ?? 1), physics: () => pick(PHYSICS)(j),
    amount: () => (at(j, C('emitter_rate_instant')) ? [[[...C('emitter_rate_instant'), 'num_particles'], v]] : pickSteady(j, v, q.life ?? 1)), life: () => [[[...C('particle_lifetime_expression'), 'max_lifetime'], v], ...(at(j, C('emitter_rate_steady')) && q.amount !== null ? pickSteady(j, q.amount, v) : [])], speed: () => [[C('particle_initial_speed'), v]], size: () => [[[...C('particle_appearance_billboard'), 'size'], [v, v]]],
    spin: () => [[[...C('particle_initial_spin'), 'rotation'], v ? 'math.random(0, 360)' : undefined]], glow: () => [[C('particle_appearance_lighting'), v ? undefined : {}]] }[what];
  if (!f) throw new Error('Esa opción no existe');
  return f();
}
function pickSteady(j, n, life) { const s = keep(j, 'emitter_rate_steady'), need = Math.ceil(n * Math.max(1, life) * 1.5); return [[C('emitter_rate_steady'), { ...s, spawn_rate: n, max_particles: typeof s.max_particles === 'string' ? s.max_particles : Math.max(num(s.max_particles, 50), need) }]]; }
