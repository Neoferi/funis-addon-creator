/** Crear partículas: preajustes con su textura, copia de las vanilla y lista del panel lateral. */
import { h, api, button, dialog, state, emit, toast, fail, listen, indexReady } from './core.js';
import { namespace, refresh } from './explorer.js';
import { encodePng } from '../shared/image.js';
import { parseJsonc } from '../shared/jsonc.js';
import { makeParticleTexture } from './particletex.js';

// ---------- Texturas propias, dibujadas aquí ----------
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Cada una devuelve [brillo, opacidad] para un punto entre -1 y 1. */
const SHAPES = {
  punto: [16, (x, y) => [1, 1 - smooth(0.1, 1, Math.hypot(x, y))]],
  cuadro: [8, () => [1, 1]],
  estrella: [16, (x, y) => { const v = Math.max(0, 1 - Math.hypot(x, y)) * Math.min(1, 0.09 / (Math.abs(x * y) + 0.02)); return [1, v > 0.12 ? Math.min(1, v * 1.6) : 0]; }],
  humo: [16, (x, y) => { const a = Math.atan2(y, x), r = Math.hypot(x, y) / (0.82 + 0.1 * Math.sin(a * 5 + 1) + 0.06 * Math.sin(a * 9)); return [0.78 + 0.22 * smooth(0.6, -0.8, y), (1 - smooth(0.55, 1, r)) * 0.9]; }],
  anillo: [16, (x, y) => { const r = Math.hypot(x, y); return [1, r > 0.68 && r < 0.95 ? 1 : r <= 0.68 ? (Math.hypot(x + 0.3, y + 0.3) < 0.16 ? 1 : 0.18) : 0]; }],
  gota: [8, (x, y) => [1, Math.abs(x) < 0.2 ? smooth(-1, 0.4, y) : 0]],
};
export async function paintTexture(kind) {
  const [n, f] = SHAPES[kind], data = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const [l, a] = f(((x + 0.5) / n) * 2 - 1, ((y + 0.5) / n) * 2 - 1); data.set([l * 255, l * 255, l * 255, a * 255], (y * n + x) * 4); }
  return encodePng({ width: n, height: n, data });
}

// ---------- Preajustes ----------
const AGE = 'v.particle_age / v.particle_lifetime', LEFT = '(1 - v.particle_age / v.particle_lifetime)';
const bill = (size, facing = 'lookat_xyz') => ({ size: Array.isArray(size) ? size : [size, size], facing_camera_mode: facing });
const grad = (g) => ({ color: { interpolant: AGE, gradient: g } });
const PRESETS = [
  { id: 'basica', label: 'Básica', desc: 'Puntos que salen en todas direcciones', tex: 'punto', mat: 'blend', c: { emitter_rate_steady: { spawn_rate: 15, max_particles: 100 }, emitter_lifetime_looping: { active_time: 1 }, emitter_shape_sphere: { radius: 0.25, direction: 'outwards' }, particle_lifetime_expression: { max_lifetime: 1 }, particle_initial_speed: 1, particle_appearance_billboard: bill(0.1) } },
  { id: 'fuego', label: 'Fuego', desc: 'Llamas que suben y se apagan', tex: 'punto', mat: 'add', c: { emitter_rate_steady: { spawn_rate: 45, max_particles: 120 }, emitter_lifetime_looping: { active_time: 1 }, emitter_shape_disc: { radius: 0.25, direction: ['math.random(-0.2, 0.2)', 1, 'math.random(-0.2, 0.2)'] }, particle_lifetime_expression: { max_lifetime: 'math.random(0.5, 1.1)' }, particle_initial_speed: 'math.random(0.6, 1.4)', particle_motion_dynamic: { linear_acceleration: [0, 0.6, 0] }, particle_appearance_billboard: bill(`0.26 * ${LEFT} + 0.03`), particle_appearance_tinting: grad({ '0.0': '#FFFFE08A', 0.35: '#FFFF8A1E', 0.75: '#B0D42A0A', '1.0': '#00400A00' }) } },
  { id: 'humo', label: 'Humo', desc: 'Nubes que crecen y se deshacen', tex: 'humo', mat: 'blend', c: { emitter_rate_steady: { spawn_rate: 10, max_particles: 60 }, emitter_lifetime_looping: { active_time: 1 }, emitter_shape_disc: { radius: 0.15, direction: ['math.random(-0.2, 0.2)', 1, 'math.random(-0.2, 0.2)'] }, particle_lifetime_expression: { max_lifetime: 'math.random(1.5, 2.8)' }, particle_initial_speed: 'math.random(0.6, 1)', particle_initial_spin: { rotation: 'math.random(0, 360)', rotation_rate: 'math.random(-40, 40)' }, particle_motion_dynamic: { linear_acceleration: [0.1, 0.1, 0], linear_drag_coefficient: 0.4 }, particle_appearance_billboard: bill(`0.12 + 0.3 * ${AGE}`), particle_appearance_tinting: grad({ '0.0': '#00808080', 0.15: '#C0909090', '1.0': '#00505050' }) } },
  { id: 'chispas', label: 'Chispas', desc: 'Estallido que cae y rebota', tex: 'gota', mat: 'add', c: { emitter_rate_instant: { num_particles: 35 }, emitter_lifetime_once: { active_time: 1 }, emitter_shape_point: { direction: ['math.random(-1, 1)', 'math.random(0.3, 1.4)', 'math.random(-1, 1)'] }, particle_lifetime_expression: { max_lifetime: 'math.random(0.6, 1.2)' }, particle_initial_speed: 'math.random(2, 4.5)', particle_motion_dynamic: { linear_acceleration: [0, -9.8, 0], linear_drag_coefficient: 0.5 }, particle_motion_collision: { collision_radius: 0.02, coefficient_of_restitution: 0.45, collision_drag: 3 }, particle_appearance_billboard: bill([0.05, `0.13 * ${LEFT}`], 'lookat_direction'), particle_appearance_tinting: grad({ '0.0': '#FFFFFFFF', 0.3: '#FFFFD24A', '1.0': '#FFFF5A00' }) } },
  { id: 'magia', label: 'Magia', desc: 'Espiral de destellos', tex: 'estrella', mat: 'add', c: { emitter_rate_steady: { spawn_rate: 40, max_particles: 150 }, emitter_lifetime_looping: { active_time: 2 }, emitter_shape_point: {}, particle_lifetime_expression: { max_lifetime: 2 }, particle_motion_parametric: { relative_position: ['(0.9 - 0.3 * v.particle_age) * math.cos(v.particle_age * 260 + v.particle_random_1 * 40)', 'v.particle_age', '(0.9 - 0.3 * v.particle_age) * math.sin(v.particle_age * 260 + v.particle_random_1 * 40)'], rotation: 'v.particle_age * 120' }, particle_appearance_billboard: bill(`(0.06 + 0.1 * v.particle_random_2) * ${LEFT}`), particle_appearance_tinting: grad({ '0.0': '#FF6AE8FF', 0.5: '#FFB465FF', '1.0': '#FFFF6AD5' }) } },
  { id: 'explosion', label: 'Explosión', desc: 'Bola de fuego que termina en humo', tex: 'humo', mat: 'blend', c: { emitter_rate_instant: { num_particles: 60 }, emitter_lifetime_once: { active_time: 0.5 }, emitter_shape_sphere: { radius: 0.2, direction: 'outwards' }, particle_lifetime_expression: { max_lifetime: 'math.random(0.5, 1.3)' }, particle_initial_speed: 'math.random(1.5, 6)', particle_initial_spin: { rotation: 'math.random(0, 360)', rotation_rate: 'math.random(-90, 90)' }, particle_motion_dynamic: { linear_acceleration: [0, 0.8, 0], linear_drag_coefficient: 3.5 }, particle_appearance_billboard: bill(`0.15 + 0.35 * math.sqrt(${AGE})`), particle_appearance_tinting: grad({ '0.0': '#FFFFFFFF', 0.12: '#FFFFD040', 0.35: '#FFFF6A10', 0.6: '#C0484040', '1.0': '#00303030' }) } },
  { id: 'nieve', label: 'Nieve', desc: 'Copos que caen despacio', tex: 'punto', mat: 'blend', c: { emitter_rate_steady: { spawn_rate: 40, max_particles: 400 }, emitter_lifetime_looping: { active_time: 10 }, emitter_shape_box: { offset: [0, 4, 0], half_dimensions: [3, 0.2, 3], direction: [0, -1, 0] }, particle_lifetime_expression: { max_lifetime: 8 }, particle_initial_speed: 'math.random(0.5, 0.9)', particle_motion_dynamic: { linear_acceleration: ['0.4 * math.sin(v.particle_age * 120 + v.particle_random_1 * 360)', 0, '0.4 * math.cos(v.particle_age * 100 + v.particle_random_2 * 360)'] }, particle_motion_collision: { collision_radius: 0.03, expire_on_contact: true }, particle_appearance_billboard: bill('0.04 + 0.04 * v.particle_random_3') } },
  { id: 'lluvia', label: 'Lluvia', desc: 'Gotas rápidas hasta el suelo', tex: 'gota', mat: 'blend', c: { emitter_rate_steady: { spawn_rate: 150, max_particles: 400 }, emitter_lifetime_looping: { active_time: 10 }, emitter_shape_box: { offset: [0, 5, 0], half_dimensions: [3, 0.2, 3], direction: [0, -1, 0] }, particle_lifetime_expression: { max_lifetime: 3 }, particle_initial_speed: 'math.random(9, 12)', particle_motion_collision: { collision_radius: 0.05, expire_on_contact: true }, particle_appearance_billboard: bill([0.05, 0.22], 'lookat_y'), particle_appearance_tinting: { color: '#B07FB2FF' } } },
  { id: 'burbujas', label: 'Burbujas', desc: 'Suben flotando de lado a lado', tex: 'anillo', mat: 'blend', c: { emitter_rate_steady: { spawn_rate: 9, max_particles: 60 }, emitter_lifetime_looping: { active_time: 1 }, emitter_shape_disc: { radius: 0.5, direction: [0, 1, 0] }, particle_lifetime_expression: { max_lifetime: 'math.random(1.5, 3)' }, particle_initial_speed: 'math.random(0.4, 0.8)', particle_motion_dynamic: { linear_acceleration: ['math.sin(v.particle_age * 300 + v.particle_random_1 * 360)', 0.1, 'math.cos(v.particle_age * 260 + v.particle_random_2 * 360)'] }, particle_appearance_billboard: bill('0.05 + 0.08 * v.particle_random_3'), particle_appearance_tinting: { color: '#FFBFE6FF' } } },
  { id: 'aura', label: 'Aura', desc: 'Anillo de luz que sube del suelo', tex: 'punto', mat: 'add', c: { emitter_rate_steady: { spawn_rate: 70, max_particles: 200 }, emitter_lifetime_looping: { active_time: 1 }, emitter_shape_disc: { radius: 1, plane_normal: 'y', surface_only: true, direction: [0, 1, 0] }, particle_lifetime_expression: { max_lifetime: 'math.random(0.8, 1.6)' }, particle_initial_speed: 'math.random(0.4, 1)', particle_appearance_billboard: bill([`0.05 * ${LEFT}`, `0.2 * ${LEFT}`], 'lookat_y'), particle_appearance_tinting: grad({ '0.0': '#FFFFE36A', '1.0': '#003BE0A0' }) } },
  { id: 'estela', label: 'Estela', desc: 'Rastro detrás de algo que se mueve', tex: 'punto', mat: 'add', move: 'circle', c: { emitter_rate_steady: { spawn_rate: 60, max_particles: 150 }, emitter_lifetime_looping: { active_time: 1 }, emitter_shape_sphere: { radius: 0.03, direction: 'outwards' }, particle_lifetime_expression: { max_lifetime: 1.2 }, particle_initial_speed: 0.1, particle_appearance_billboard: bill(`0.16 * ${LEFT}`), particle_appearance_tinting: grad({ '0.0': '#FFFFFFFF', 0.2: '#FF5AC8FF', '1.0': '#002040FF' }) } },
];
export function presetJson(p, id, tex) {
  return { format_version: '1.10.0', particle_effect: { description: { identifier: id, basic_render_parameters: { material: 'particles_' + p.mat, texture: tex } }, components: Object.fromEntries(Object.entries(p.c).map(([k, v]) => ['minecraft:' + k, v])) } };
}
export { PRESETS };

const free = (id, path, ext) => { const has = new Set((state.files.get(id)?.files ?? []).map((f) => f.toLowerCase())); let i = 1, p = path; while (has.has((p + ext).toLowerCase())) p = path + ++i; return p; };
async function put(rel, data) { const r = await api('write', state.project.rp.id, rel, data, null); if (r.exists) throw new Error('Ya existe «' + rel + '»'); }

/** Asistente «Nueva partícula». */
export async function newParticle() {
  const rp = state.project?.rp;
  if (!rp) { toast('Las partículas van en el resource pack y este proyecto no tiene', 'error'); return; }
  const r = await dialog('Nueva partícula', (close) => {
    let cur = PRESETS[0], typed = false;
    const err = h('p.error', { role: 'alert' }), name = h('input', { spellcheck: false, autofocus: true, oninput: () => { typed = true; } }), ns = h('input', { value: namespace(), spellcheck: false, oninput: () => { typedNs = true; } });
    let typedNs = false;
    indexReady().then(() => { if (!typedNs) ns.value = namespace(); });
    const cards = PRESETS.map((p) => h('button.preset', { type: 'button', onclick: () => { cur = p; sync(); } }, h('strong', {}, p.label), h('small', {}, p.desc)));
    const sync = () => { cards.forEach((c, i) => c.setAttribute('aria-pressed', String(PRESETS[i] === cur))); if (!typed) name.value = cur.id; };
    sync();
    const go = (e) => {
      e.preventDefault();
      const n = name.value.trim();
      if (!/^[a-z0-9_]{1,60}$/.test(n)) { err.textContent = 'El nombre solo admite minúsculas, números y _'; return; }
      if (!/^[a-z0-9_-]+$/.test(ns.value) || ns.value === 'minecraft') { err.textContent = 'El espacio de nombres solo admite minúsculas, números, _ y -'; return; }
      if (state.files.get(rp.id)?.files.includes(`particles/${n}.particle.json`) || state.index.get('particle')?.has(ns.value + ':' + n)) { err.textContent = 'Ya existe una partícula con ese nombre'; return; }
      close({ p: cur, n, ns: ns.value });
    };
    return h('form', { onsubmit: go }, h('div.presets', {}, cards), h('div.row', {}, h('label.field', {}, 'Nombre', name), h('label.field', {}, 'Espacio de nombres', ns)), h('p.hint', {}, 'También se crea su textura. Después puedes repintarla, crear otra o usar una imagen tuya.'), err, h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Crear')));
  }, { wide: true });
  if (!r) return;
  try {
    const tex = free(rp.id, 'textures/particle/' + r.n, '.png'), rel = `particles/${r.n}.particle.json`;
    await put(tex + '.png', await paintTexture(r.p.tex));
    await put(rel, new TextEncoder().encode(JSON.stringify(presetJson(r.p, r.ns + ':' + r.n, tex), null, 2) + '\n'));
    await refresh(rp.id);
    state.particlePath = r.p.move;
    emit('open', { id: rp.id, rel });
  } catch (e) { fail(e); }
}

/** Copia una partícula vanilla al addon con identificador propio. */
export async function copyVanilla(text) {
  await indexReady();
  if (!state.project?.rp) return;
  const rp = state.project.rp, j = parseJsonc(text), base = String(j.particle_effect.description.identifier).split(':').pop().replace(/[^a-z0-9_]/gi, '_').toLowerCase();
  const path = free(rp.id, 'particles/' + base, '.particle.json'), rel = path + '.particle.json';
  j.particle_effect.description.identifier = namespace() + ':' + path.split('/').pop();
  await put(rel, new TextEncoder().encode(JSON.stringify(j, null, 2) + '\n'));
  await refresh(rp.id);
  emit('open', { id: rp.id, rel });
}

/** Lista de partículas del addon y de Minecraft. */
export function particleList(host) {
  const list = h('div.scroll'), input = h('input', { type: 'search', placeholder: 'Buscar partícula', spellcheck: false, 'aria-label': 'Buscar partícula', oninput: () => render() });
  host.append(h('div.panelhead', {}, input, button('Nueva', () => newParticle(), { ic: 'plus', cls: 'primary', title: 'Nueva partícula' }), button('', () => makeParticleTexture().then((r) => r?.open()).catch(fail), { ic: 'image', title: 'Crear textura de partícula o usar una imagen' })), list);
  function render() {
    if (host.hidden || !state.project) return;
    const w = input.value.trim().toLowerCase(), hit = ([id]) => id.toLowerCase().includes(w), sort = (m) => [...(m ?? [])].filter(hit).sort((a, b) => a[0].localeCompare(b[0]));
    const own = sort(state.index.get('particle')), van = sort(state.vanilla.get('particle'));
    const row = ([id, [pack, rel]]) => h('button.doc', { title: rel, onclick: () => emit('open', { id: pack, rel }) }, h('span', {}, id));
    list.replaceChildren(h('p.hint.grouphead', {}, `Tu addon (${own.length})`), ...(own.length ? own.map(row) : [h('p.empty', {}, w ? 'Ninguna coincide.' : 'Aún no hay partículas. Crea la primera con «Nueva».')]), h('p.hint.grouphead', {}, `Minecraft (${van.length})`), ...van.map(row));
  }
  listen('index', render);
  return { show: render };
}
