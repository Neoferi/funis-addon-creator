/** Panel visual de una partícula. Cada control cambia solo su parte del JSON, sin tocar el resto. */
import { modify, applyEdits } from 'jsonc-parser';
import { h, button, idx, api, emit, fail, toast, state, debounce } from './core.js';
import { texture, textureFile } from './assets.js';
import { MolangContext } from '../shared/molang.js';
import { compileColor } from '../shared/particles.js';
import { ownVars } from '../shared/molanghints.js';
import { helpFor, unknownParts } from '../shared/particleref.js';
import { TYPES, points, write, convert, editable, round } from '../shared/partcurve.js';
import { molField, molError } from './molfield.js';
import { curveGraph, gradientBar, stops, eight } from './particlecurve.js';
import { eventsFold } from './particleevents.js';
import { copyVanilla } from './newparticle.js';
import { makeParticleTexture } from './particletex.js';

const C = (k) => ['particle_effect', 'components', 'minecraft:' + k];
const at = (o, path) => path.reduce((a, k) => a?.[k], o);
const opened = new Set(['efecto', 'ritmo', 'aspecto', 'color']);
const FACING = [['rotate_xyz', 'Hacia la cámara'], ['rotate_y', 'Hacia la cámara, vertical'], ['lookat_xyz', 'Mira al jugador'], ['lookat_y', 'Mira al jugador, vertical'], ['lookat_direction', 'Estirada en su dirección'], ['direction_x', 'Eje X en su dirección'], ['direction_y', 'Eje Y en su dirección'], ['direction_z', 'Cara en su dirección'], ['emitter_transform_xy', 'Plano XY del emisor'], ['emitter_transform_xz', 'Tumbada en el suelo (XZ)'], ['emitter_transform_yz', 'Plano YZ del emisor']];
const ctx0 = new MolangContext(), T = { def: 'Por defecto:', when: 'Se calcula:' };

export class ParticlePanel {
  constructor(host, view) { this.host = host; this.view = view; this.skip = null; this.focusKey = null; this.picks = {}; this.costBox = h('div.foldbody.costbox', { 'aria-live': 'polite' }); this.live = debounce(() => {}, 0); }
  dispose() { this.dead = true; }

  // ---------- Escritura ----------
  /** @param {[path:any[], value:any][]} list value undefined quita la propiedad */
  write(list, keep = false) {
    const { file } = this.view, o = { formattingOptions: { tabSize: file.tab, insertSpaces: file.spaces, eol: file.eol } };
    let text = this.view.getText();
    try { for (const [path, value] of list) { if (value === undefined && at(this.json, path) === undefined) continue; text = applyEdits(text, modify(text, path, value, o)); } } catch (e) { fail(new Error('No se pudo aplicar el cambio: ' + e.message)); return; }
    if (text === this.view.getText()) return;
    if (keep) this.skip = text;
    this.view.apply(text);
    this.view.refresh();
  }
  set(path, value, keep = true) { this.write([[path, value]], keep); }

  // ---------- Controles ----------
  key(path, el) { el.dataset.k = path.join('/'); return el; }
  field(label, ...kids) { return h('label.field.inline', {}, h('span', { title: label }, label), kids); }
  /** Explicación de un campo según la referencia oficial. */
  tip(path, label) { const r = helpFor(path); return r ? [label, r.text, r.def && `${T.def} ${r.def}`, r.when && `${T.when} ${r.when}`].filter(Boolean).join('\n') : label; }
  /** Número o expresión Molang. */
  mol(path, def, { read, save, label } = {}) {
    const cur = read ? read() : at(this.json, path);
    const el = h('input.mol', { value: cur === undefined || (cur && typeof cur === 'object') ? '' : String(cur), placeholder: String(def ?? helpFor(path)?.def ?? ''), spellcheck: false, 'aria-label': label });
    const check = () => { const bad = molError(el.value); el.setAttribute('aria-invalid', String(!!bad)); el.title = bad?.message ?? el.value; };
    check();
    el.oninput = check;
    el.onchange = () => { const v = el.value.trim(), out = v === '' ? undefined : Number.isNaN(+v) ? v : +v; if (save) save(out); else this.set(path, out); };
    molField(el, () => ownVars(this.view.getText()));
    return this.key(path, el);
  }
  num(label, path, def, o) { const f = this.field(label, this.mol(path, def, { label, ...o })); f.firstChild.title = this.tip(path, label); return f; }
  /** Lista de 2 a 4 valores. */
  vec(label, path, def, axes = 'XYZ') {
    const cur = at(this.json, path), list = Array.isArray(cur) ? cur : cur !== undefined && typeof cur !== 'object' ? def.map(() => cur) : null;
    return h('div.field.inline', {}, h('span', { title: this.tip(path, label) }, label), h('div.vec', {}, def.map((d, i) => this.mol([...path, i], d, { label: `${label} ${axes[i] ?? i + 1}`, read: () => list?.[i], save: (v) => { const now = at(this.view.json, path), next = def.map((x, k) => (Array.isArray(now) ? now[k] : now) ?? x); next[i] = v ?? d; this.set(path, next); } }))));
  }
  check(label, path, def = false) { return h('label.check', { title: this.tip(path, label) }, this.key(path, h('input', { type: 'checkbox', checked: at(this.json, path) ?? def, onchange: (e) => this.set(path, e.target.checked) })), h('span', {}, label)); }
  select(label, options, cur, pick, k) { const known = options.some(([v]) => v === cur); const el = h('select', { 'aria-label': label, onchange: (e) => pick(e.target.value) }, !known && h('option', { value: cur ?? '' }, String(cur ?? '—')), options.map(([v, l]) => h('option', { value: v, selected: v === cur }, l))); if (k) el.dataset.k = k; return this.field(label, el); }
  text(label, path, { list, options, check } = {}) {
    const el = h('input', { value: at(this.json, path) ?? '', spellcheck: false, list, 'aria-label': label });
    el.onchange = () => { const v = el.value.trim(); if (check && !check(v)) { el.setAttribute('aria-invalid', 'true'); return; } el.setAttribute('aria-invalid', 'false'); this.set(path, v || undefined, false); };
    return h('label.field', {}, label, this.key(path, el), options && h('datalist', { id: list }, options.map((v) => h('option', { value: v }))));
  }
  /** Cambia un componente por otro del mismo grupo. */
  swap(label, prefix, kinds, cur) {
    return this.select(label, kinds.map(([k, l]) => [k, l]), cur, (v) => this.write([...kinds.filter(([k]) => k && k !== v).map(([k]) => [C(prefix + k), undefined]), ...(v ? [[C(prefix + v), kinds.find(([k]) => k === v)[2]]] : [])]), 'swap-' + prefix);
  }
  kind(prefix, kinds) { return kinds.map(([k]) => k).find((k) => k && at(this.json, C(prefix + k)) !== undefined) ?? ''; }
  fold(id, title, ...kids) { return h('details.fold', { open: opened.has(id), ontoggle: (e) => { if (e.target.open) opened.add(id); else opened.delete(id); } }, h('summary', {}, title), h('div.foldbody', {}, kids)); }

  // ---------- Panel ----------
  render(json) {
    if (this.dead) return;
    this.json = json;
    const focus = this.host.contains(document.activeElement) ? document.activeElement.dataset.k : null, top = this.host.scrollTop;
    const lock = !this.view.apply;
    const body = h('fieldset.pp', { disabled: lock }, this.effect(), this.rate(), this.life(), this.shape(), this.motion(), this.looks(), this.color(), this.curves(), eventsFold(this), this.vars(), this.other());
    this.host.replaceChildren(...[lock && state.project?.rp && h('div.card', {}, h('span', {}, 'Es una partícula de Minecraft: solo lectura.'), button('Copiar a mi addon', () => copyVanilla(this.view.getText()).catch(fail), { cls: 'primary small' })), body, this.fold('coste', 'Rendimiento', this.costBox), this.scene(), this.sim()].filter(Boolean));
    this.host.scrollTop = top;
    if (focus) this.host.querySelector(`[data-k="${CSS.escape(focus)}"]`)?.focus();
  }

  /** Crea una textura y la pone en la partícula, con su animación si la tiene. */
  async newTexture(path) {
    const id = String(at(this.json, ['particle_effect', 'description', 'identifier']) ?? '').split(':').pop().replace(/[^a-z0-9_]+/gi, '_').toLowerCase(), r = await makeParticleTexture({ path: path ?? 'textures/particle/' + (id || 'nueva'), use: true });
    if (!r || this.dead) return;
    const b = C('particle_appearance_billboard');
    this.write([[['particle_effect', 'description', 'basic_render_parameters', 'texture'], r.path], ...(at(this.view.json, b) === undefined ? [] : [[[...b, 'uv'], r.uv]])]);
    if (r.edit) r.open();
  }
  effect() {
    const d = ['particle_effect', 'description'], r = [...d, 'basic_render_parameters'], mat = at(this.json, [...r, 'material']);
    return this.fold('efecto', 'Efecto',
      this.text('Identificador', [...d, 'identifier'], { check: (v) => /^[\w.-]+:[\w./-]+$/.test(v) }),
      this.text('Textura', [...r, 'texture'], { list: 'pp-tex', options: idx('texture').filter((t) => state.index.get('texture')?.has(t) || /textures\/particles?\/|flame_atlas/.test(t)).slice(0, 3000) }),
      this.select('Material', [['particles_alpha', 'Recorte (alpha)'], ['particles_blend', 'Transparente (blend)'], ['particles_add', 'Luminoso (add)'], ['particles_opaque', 'Opaco']], mat, (v) => this.set([...r, 'material'], v), 'mat'));
  }
  rate() {
    const K = [['steady', 'Continuo', { spawn_rate: 10, max_particles: 100 }], ['instant', 'De golpe', { num_particles: 10 }], ['manual', 'Lo decide el juego', { max_particles: 50 }]], k = this.kind('emitter_rate_', K);
    return this.fold('ritmo', 'Cuántas salen', this.swap('Ritmo', 'emitter_rate_', K, k),
      k === 'steady' && [this.num('Por segundo', [...C('emitter_rate_steady'), 'spawn_rate'], 1), this.num('Máximo a la vez', [...C('emitter_rate_steady'), 'max_particles'], 50)],
      k === 'instant' && this.num('Cantidad', [...C('emitter_rate_instant'), 'num_particles'], 10), k === 'manual' && this.num('Máximo a la vez', [...C('emitter_rate_manual'), 'max_particles'], 50));
  }
  life() {
    const K = [['looping', 'En bucle', { active_time: 1 }], ['once', 'Una vez', { active_time: 1 }], ['expression', 'Según una condición', { activation_expression: 1 }]], k = this.kind('emitter_lifetime_', K), p = C('emitter_lifetime_' + k), i = C('emitter_initialization');
    return this.fold('duracion', 'Duración del emisor', this.swap('Tipo', 'emitter_lifetime_', K, k),
      (k === 'looping' || k === 'once') && this.num('Activo (s)', [...p, 'active_time'], 10), k === 'looping' && this.num('Descanso (s)', [...p, 'sleep_time'], 0),
      k === 'expression' && [this.num('Encendido si', [...p, 'activation_expression'], 1), this.num('Termina si', [...p, 'expiration_expression'], 0)],
      this.num('Al crearse', [...i, 'creation_expression'], 'v.ejemplo = 1;'), this.num('Cada fotograma', [...i, 'per_update_expression'], ''),
      h('p.hint', {}, 'Las partículas siguen al emisor:'), this.check('Posición', [...C('emitter_local_space'), 'position']), this.check('Rotación', [...C('emitter_local_space'), 'rotation']), this.check('Velocidad', [...C('emitter_local_space'), 'velocity']));
  }
  shape() {
    const K = [['point', 'Punto', { offset: [0, 0, 0], direction: [0, 1, 0] }], ['sphere', 'Esfera', { radius: 0.5, direction: 'outwards' }], ['box', 'Caja', { half_dimensions: [0.5, 0.5, 0.5], direction: 'outwards' }], ['disc', 'Disco', { radius: 0.5, plane_normal: 'y', direction: 'outwards' }], ['custom', 'Personalizada', { offset: [0, 0, 0], direction: [0, 1, 0] }], ['entity_aabb', 'Cuerpo de la entidad', { direction: 'outwards' }]];
    const k = this.kind('emitter_shape_', K), p = C('emitter_shape_' + k), d = at(this.json, [...p, 'direction']), solid = k !== 'point' && k !== 'custom', n = at(this.json, [...p, 'plane_normal']);
    if (!k) return this.fold('forma', 'Forma y dirección', this.swap('Forma', 'emitter_shape_', K, k));
    return this.fold('forma', 'Forma y dirección', this.swap('Forma', 'emitter_shape_', K, k),
      k !== 'entity_aabb' && this.vec('Desplazamiento', [...p, 'offset'], [0, 0, 0]), (k === 'sphere' || k === 'disc') && this.num('Radio', [...p, 'radius'], 1), k === 'box' && this.vec('Medio tamaño', [...p, 'half_dimensions'], [0, 0, 0]),
      k === 'disc' && [this.select('Eje', [['x', 'X'], ['y', 'Y (suelo)'], ['z', 'Z'], ['v', 'Otro']], Array.isArray(n) ? 'v' : n ?? 'y', (v) => this.set([...p, 'plane_normal'], v === 'v' ? [0, 1, 0] : v, false), 'normal'), Array.isArray(n) && this.vec('Normal', [...p, 'plane_normal'], [0, 1, 0])],
      solid && this.check('Solo en la superficie', [...p, 'surface_only']),
      solid && this.select('Dirección', [['outwards', 'Hacia fuera'], ['inwards', 'Hacia dentro'], ['v', 'Fija']], Array.isArray(d) ? 'v' : d ?? 'outwards', (v) => this.set([...p, 'direction'], v === 'v' ? [0, 1, 0] : v, false), 'dir'),
      (!solid || Array.isArray(d)) && this.vec('Dirección XYZ', [...p, 'direction'], [0, 0, 0]));
  }
  motion() {
    const j = this.json, dyn = at(j, C('particle_motion_dynamic')) !== undefined, par = at(j, C('particle_motion_parametric')) !== undefined, k = par ? 'parametric' : dyn ? 'dynamic' : '', col = at(j, C('particle_motion_collision')) !== undefined;
    const K = [['', 'Velocidad constante'], ['dynamic', 'Con fuerzas', { linear_acceleration: [0, -9.8, 0], linear_drag_coefficient: 0 }], ['parametric', 'Con una fórmula', { relative_position: ['math.cos(v.particle_age * 180)', 'v.particle_age', 'math.sin(v.particle_age * 180)'] }]];
    const l = C('particle_lifetime_expression'), d = C('particle_motion_dynamic'), q = C('particle_motion_parametric'), s = C('particle_initial_spin'), c = C('particle_motion_collision'), sp = at(j, C('particle_initial_speed'));
    return this.fold('movimiento', 'Vida y movimiento',
      this.num('Vida (s)', [...l, 'max_lifetime'], 'sin límite'), this.num('Desaparece si', [...l, 'expiration_expression'], 0),
      Array.isArray(sp) ? this.vec('Velocidad inicial', C('particle_initial_speed'), [0, 0, 0]) : this.num('Velocidad inicial', C('particle_initial_speed'), 0),
      this.swap('Movimiento', 'particle_motion_', K, k),
      k === 'dynamic' && [this.vec('Aceleración', [...d, 'linear_acceleration'], [0, 0, 0]), this.num('Freno del aire', [...d, 'linear_drag_coefficient'], 0), this.num('Aceleración de giro', [...d, 'rotation_acceleration'], 0), this.num('Freno de giro', [...d, 'rotation_drag_coefficient'], 0)],
      k === 'parametric' && [this.vec('Posición', [...q, 'relative_position'], [0, 0, 0]), this.vec('Dirección', [...q, 'direction'], [0, 0, 0]), this.num('Rotación (°)', [...q, 'rotation'], 0)],
      this.blocks('Desaparece dentro de', 'particle_expire_if_in_blocks'), this.blocks('Desaparece fuera de', 'particle_expire_if_not_in_blocks'), this.plane(),
      this.num('Giro inicial (°)', [...s, 'rotation'], 0), this.num('Giro (° por s)', [...s, 'rotation_rate'], 0),
      h('label.check', {}, h('input', { type: 'checkbox', checked: col, data: { k: 'col' }, onchange: (e) => this.write([[c, e.target.checked ? { collision_radius: 0.1, coefficient_of_restitution: 0.3, collision_drag: 1 } : undefined]]) }), h('span', {}, 'Choca con los bloques')),
      col && [this.num('Choca si', [...c, 'enabled'], 1), this.num('Radio de choque', [...c, 'collision_radius'], 0), this.num('Rebote (0 a 1)', [...c, 'coefficient_of_restitution'], 0), this.num('Rozamiento', [...c, 'collision_drag'], 0), this.check('Desaparece al chocar', [...c, 'expire_on_contact']), this.hits([...c, 'events'])]);
  }
  /** Lista de bloques separados por comas. */
  blocks(label, comp) {
    const cur = at(this.json, C(comp)), el = h('input', { value: Array.isArray(cur) ? cur.map((x) => (typeof x === 'string' ? x : x?.name ?? '')).join(', ') : '', spellcheck: false, placeholder: 'minecraft:water', 'aria-label': label });
    el.onchange = () => { const l = el.value.split(/[,\s]+/).filter(Boolean).map((x) => (x.includes(':') ? x : 'minecraft:' + x)); this.set(C(comp), l.length ? l : undefined); };
    const f = this.field(label, this.key(C(comp), el)); f.firstChild.title = this.tip(C(comp), label); return f;
  }
  plane() { const p = C('particle_kill_plane'), on = at(this.json, p) !== undefined; return [h('label.check', { title: this.tip(p, 'Desaparece al cruzar un plano') }, h('input', { type: 'checkbox', checked: on, data: { k: 'plane' }, onchange: (e) => this.write([[p, e.target.checked ? [0, 1, 0, 1] : undefined]]) }), h('span', {}, 'Desaparece al cruzar un plano')), on && this.vec('Plano A, B, C, D', p, [0, 1, 0, 0], 'ABCD')]; }
  /** Eventos al chocar, cada uno con su velocidad mínima. */
  hits(path) {
    const raw = at(this.json, path), list = Array.isArray(raw) ? raw : raw ? [raw] : [], names = Object.keys(at(this.json, ['particle_effect', 'events']) ?? {}), save = (l) => this.set(path, l.length ? l : undefined, false);
    if (!names.length) return null;
    return [list.map((x, i) => h('div.row.evwhen', {}, h('span.grow', {}, `Al chocar: ${[x?.event].flat().join(', ')}`), h('input', { type: 'number', min: 0, step: 'any', value: x?.min_speed ?? 2, title: 'Velocidad mínima', 'aria-label': 'Velocidad mínima', onchange: (e) => save(list.map((y, k) => (k === i ? { ...y, min_speed: Math.max(0, +e.target.value || 0) } : y))) }), button('', () => save(list.filter((_, k) => k !== i)), { ic: 'trash', cls: 'ghost small', title: 'Quitar' }))),
      this.select('Evento al chocar', [['', 'Añadir…'], ...names.map((n) => [n, n])], '', (v) => v && save([...list, { event: v, min_speed: 2 }]), 'hitadd')];
  }

  looks() {
    const b = C('particle_appearance_billboard'), uv = at(this.json, [...b, 'uv']), mode = !uv ? 'full' : uv.flipbook ? 'flip' : 'rect', f = [...b, 'uv', 'flipbook'];
    if (at(this.json, b) === undefined) return this.fold('aspecto', 'Tamaño y textura', button('Hacer visibles las partículas', () => this.write([[b, { size: [0.1, 0.1], facing_camera_mode: 'lookat_xyz' }]]), { cls: 'primary small' }));
    const canvas = h('canvas.uv', { 'aria-label': 'Textura. Arrastra para elegir la zona.' }), wrap = h('div.uvwrap', {}, canvas, h('p.hint', {}, 'Cargando textura…'));
    this.uvEditor(canvas, wrap, mode);
    return this.fold('aspecto', 'Tamaño y textura', this.vec('Tamaño (medio)', [...b, 'size'], [1, 1], ['ancho', 'alto']), this.select('Orientación', FACING, at(this.json, [...b, 'facing_camera_mode']) ?? 'rotate_xyz', (v) => this.set([...b, 'facing_camera_mode'], v), 'facing'),
      h('label.check', {}, h('input', { type: 'checkbox', checked: at(this.json, C('particle_appearance_lighting')) !== undefined, data: { k: 'lit' }, onchange: (e) => this.set(C('particle_appearance_lighting'), e.target.checked ? {} : undefined) }), h('span', {}, 'Le afecta la luz del mundo')),
      this.select('Zona de la textura', [['full', 'Entera'], ['rect', 'Un recorte'], ['flip', 'Animada (flipbook)']], mode, (v) => {
        const [w, hh] = this.texSize ?? [16, 16], old = uv?.uv ?? uv?.flipbook?.base_UV ?? [0, 0], size = uv?.uv_size ?? uv?.flipbook?.size_UV ?? (v === 'flip' && hh > w ? [w, w] : [w, hh]), base = { texture_width: uv?.texture_width ?? w, texture_height: uv?.texture_height ?? hh };
        this.write([[[...b, 'uv'], v === 'full' ? undefined : v === 'rect' ? { ...base, uv: old, uv_size: size } : { ...base, flipbook: { base_UV: old, size_UV: size, step_UV: [0, typeof size[1] === 'number' ? size[1] : 8], frames_per_second: 8, max_frame: Math.max(1, Math.floor(base.texture_height / (+size[1] || 8))), stretch_to_lifetime: true } }]]);
      }, 'uvmode'), this.aim(b), wrap,
      mode !== 'full' && this.field('Tamaño de textura', h('div.vec', {}, this.mol([...b, 'uv', 'texture_width'], 1, { label: 'Ancho de textura' }), this.mol([...b, 'uv', 'texture_height'], 1, { label: 'Alto de textura' }))),
      mode === 'rect' && [this.vec('Esquina', [...b, 'uv', 'uv'], [0, 0], 'XY'), this.vec('Recorte', [...b, 'uv', 'uv_size'], [16, 16], ['ancho', 'alto'])],
      mode === 'flip' && [this.vec('Primer fotograma', [...f, 'base_UV'], [0, 0], 'XY'), this.vec('Tamaño', [...f, 'size_UV'], [16, 16], ['ancho', 'alto']), this.vec('Paso', [...f, 'step_UV'], [0, 0], 'XY'), this.num('Fotogramas', [...f, 'max_frame'], 1), this.num('Por segundo', [...f, 'frames_per_second'], 1), this.check('Repartir en toda su vida', [...f, 'stretch_to_lifetime']), this.check('En bucle', [...f, 'loop'])]);
  }
  /** De dónde sale la dirección en las orientaciones que la usan. */
  aim(b) {
    if (!/direction/.test(at(this.json, [...b, 'facing_camera_mode']) ?? '')) return null;
    const d = [...b, 'direction'], own = /^custom/.test(at(this.json, [...d, 'mode']) ?? '');
    return [this.select('Dirección del cartel', [['derive_from_velocity', 'La de su movimiento'], ['custom_direction', 'Una fija o con fórmula']], own ? 'custom_direction' : 'derive_from_velocity', (v) => this.set(d, v === 'custom_direction' ? { mode: v, custom_direction: [0, 1, 0] } : { mode: v, min_speed_threshold: 0.01 }, false), 'aim'),
      own ? this.vec('Dirección XYZ', [...d, 'custom_direction'], [0, 0, 0]) : this.num('Velocidad mínima', [...d, 'min_speed_threshold'], 0.01)];
  }
  async uvEditor(canvas, wrap, mode) {
    const name = at(this.json, ['particle_effect', 'description', 'basic_render_parameters', 'texture']) ?? '', img = name ? await texture(name) : null, own = textureFile(name);
    if (this.dead) return;
    this.texSize = img ? [img.width, img.height] : null;
    if (!img) {
      canvas.hidden = true;
      wrap.lastChild.textContent = 'No se encontró la textura.';
      if (this.view.apply && /^textures\/[\w./-]+$/.test(name) && state.project?.rp) wrap.append(button('Crear textura', () => this.newTexture(name), { ic: 'plus', cls: 'primary small' }));
      return;
    }
    const s = Math.min(16, 230 / img.width, 230 / img.height), g = canvas.getContext('2d'), src = h('canvas', { width: img.width, height: img.height });
    src.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
    canvas.width = Math.max(1, Math.round(img.width * s)); canvas.height = Math.max(1, Math.round(img.height * s));
    const base = [...C('particle_appearance_billboard'), 'uv'];
    const draw = (r) => {
      g.clearRect(0, 0, canvas.width, canvas.height); g.imageSmoothingEnabled = false; g.drawImage(src, 0, 0, canvas.width, canvas.height);
      const uv = at(this.view.json, base);
      if (!uv && !r) return;
      const kx = canvas.width / (+uv?.texture_width || 1), ky = canvas.height / (+uv?.texture_height || 1), box = (x, y, w, hh, c) => { g.strokeStyle = c; g.lineWidth = 2; g.strokeRect(x * kx + 1, y * ky + 1, Math.max(1, w * kx - 2), Math.max(1, hh * ky - 2)); };
      if (r) { box(...r, '#ffc800'); return; }
      const n = (a, i) => +(Array.isArray(a) ? a[i] : a) || 0, f = uv.flipbook;
      if (f) for (let i = Math.min(64, +f.max_frame || 1) - 1; i >= 0; i--) box(n(f.base_UV, 0) + n(f.step_UV, 0) * i, n(f.base_UV, 1) + n(f.step_UV, 1) * i, n(f.size_UV, 0), n(f.size_UV, 1), i ? '#6d9bff' : '#ffc800');
      else box(n(uv.uv, 0), n(uv.uv, 1), n(uv.uv_size, 0), n(uv.uv_size, 1), '#ffc800');
    };
    draw();
    const now = at(this.view.json, base), formula = !!now && [now.uv, now.uv_size, now.flipbook?.base_UV, now.flipbook?.size_UV].flat().some((x) => typeof x === 'string'); // arrastrar borraría la fórmula
    if (formula || mode === 'full' || !this.view.apply) canvas.style.cursor = 'default';
    wrap.lastChild.textContent = `${img.width} × ${img.height}` + (mode === 'full' || !this.view.apply ? '' : formula ? ' · la zona se calcula con una fórmula' : ' · arrastra para elegir la zona');
    if (this.view.apply && state.project?.rp) wrap.append(button('Crear otra textura', () => this.newTexture(), { ic: 'plus', cls: 'small' }));
    if (own && !own[0].startsWith('vanilla')) wrap.append(button('Editar textura', () => emit('open', { id: own[0], rel: own[1] }), { ic: 'pencil', cls: 'small' }));
    if (mode === 'full' || formula || !this.view.apply) return;
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId);
      // Se ajusta al píxel de la textura, en las unidades que usa el archivo
      const uv = at(this.view.json, base), tw = +uv.texture_width || 1, th = +uv.texture_height || 1, ux = tw / img.width, uy = th / img.height;
      const p = (q) => { const b = canvas.getBoundingClientRect(); return [Math.min(img.width - 1, Math.max(0, Math.floor(((q.clientX - b.left) / b.width) * img.width))), Math.min(img.height - 1, Math.max(0, Math.floor(((q.clientY - b.top) / b.height) * img.height)))]; };
      const a = p(e);
      let r = null;
      const mv = (q) => { const b = p(q), x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]); r = [x * ux, y * uy, (Math.abs(a[0] - b[0]) + 1) * ux, (Math.abs(a[1] - b[1]) + 1) * uy]; draw(r); };
      mv(e);
      canvas.onpointermove = mv;
      canvas.onpointerup = () => { canvas.onpointermove = canvas.onpointerup = null; const k = mode === 'flip' ? ['flipbook', 'base_UV', 'size_UV'] : [null, 'uv', 'uv_size'], q = (n) => base.concat(k[0] ?? [], n); this.write([[q(k[1]), r.slice(0, 2)], [q(k[2]), r.slice(2)]]); };
    };
  }

  color() {
    const p = [...C('particle_appearance_tinting'), 'color'], c = at(this.json, p), grad = c && typeof c === 'object' && !Array.isArray(c), mol = Array.isArray(c) && c.some((x) => typeof x === 'string'), mode = c === undefined ? '' : grad ? 'grad' : mol ? 'mol' : 'one';
    const now = c === undefined ? [1, 1, 1, 1] : compileColor(c)(ctx0);
    const seven = (v) => '#' + eight(v).slice(3);
    const pick = (v, save) => { const col = h('input', { type: 'color', value: seven(v).toLowerCase(), 'aria-label': 'Color' }), a = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: v[3], title: 'Opacidad', 'aria-label': 'Opacidad' }); const go = () => { const n = [1, 3, 5].map((i) => parseInt(col.value.slice(i, i + 2), 16) / 255); save([...n, +a.value]); }; col.oninput = a.oninput = go; return [col, a]; };
    const kids = [this.select('Color', [['', 'El de la textura'], ['one', 'Un color'], ['grad', 'Degradado'], ['mol', 'Molang por canal']], mode, (v) => this.write([v ? [p, v === 'one' ? eight(now) : v === 'mol' ? now.map((x) => +x.toFixed(3)).map((x, i) => (i === 3 ? '1 - v.particle_age / v.particle_lifetime' : x)) : { interpolant: 'v.particle_age / v.particle_lifetime', gradient: { '0.0': eight(now), '1.0': '#00' + eight(now).slice(3) } }] : [C('particle_appearance_tinting'), undefined]]), 'colormode')];
    if (mode === 'one') kids.push(h('div.stop', {}, pick(now, (v) => this.set(p, eight(v)))));
    if (mode === 'mol') kids.push(this.vec('Rojo, verde, azul', p, [1, 1, 1, 1], ['R', 'G', 'B', 'A']));
    if (grad) {
      const list = stops(c.gradient), save = (keep) => { const l = [...list].sort((a, b) => a[0] - b[0]); this.set([...p, 'gradient'], Object.fromEntries(l.map(([k, v]) => [Number.isInteger(k) ? k.toFixed(1) : String(+k.toFixed(3)), v])), keep); };
      const { bar, paint } = gradientBar(list, { can: !!this.view.apply, save: (_, keep) => save(!!keep) });
      kids.push(this.num('Avance (0 a 1)', [...p, 'interpolant'], 0), bar, list.map((s, i) => h('div.stop', {}, h('input', { type: 'number', step: 0.05, min: 0, value: +s[0].toFixed(3), 'aria-label': 'Posición', data: { k: 'stop' + i }, onchange: (e) => { const v = Math.max(0, +e.target.value || 0); if (list.some((x) => x !== s && x[0] === v)) { e.target.value = s[0]; return; } s[0] = v; save(false); } }), pick(compileColor(s[1])(ctx0), (v) => { s[1] = eight(v); paint(); save(true); }), button('', () => { list.splice(i, 1); save(false); }, { ic: 'close', cls: 'ghost small', title: 'Quitar color', disabled: list.length < 2 }))),
        button('Añadir color', () => { const a = list.at(-2)?.[0] ?? 0, b = list.at(-1)?.[0] ?? 0, k = list.length > 1 ? (a + b) / 2 : b ? 0 : 1; list.push([k, eight(compileColor({ interpolant: k, gradient: c.gradient })(ctx0))]); save(false); }, { ic: 'plus', cls: 'small' }));
    }
    return this.fold('color', 'Color', kids);
  }

  // ---------- Curvas ----------
  curves() {
    const root = ['particle_effect', 'curves'], all = at(this.json, root) ?? {};
    const cards = Object.entries(all).map(([name, c]) => {
      const p = [...root, name], can = editable(c), chain = c?.type === 'bezier_chain', nodes = [...p, 'nodes'], mem = this.picks[name] ??= {};
      const nm = h('input', { value: name, spellcheck: false, 'aria-label': 'Nombre de la curva', data: { k: 'curve-' + name }, onchange: () => { let v = nm.value.trim().toLowerCase().replace(/^v\./, 'variable.'); if (!v.startsWith('variable.')) v = 'variable.' + v; if (!/^variable\.[a-z_]\w*$/.test(v) || (v !== name && v in all)) { nm.setAttribute('aria-invalid', 'true'); return; } if (v !== name) this.write([[p, undefined], [[...root, v], c]]); } });
      const g = c && curveGraph(c, { can: !!this.view.apply, mem, save: (v) => this.set(nodes, v, false) }); if (g) g.querySelector('svg').dataset.k = 'graph-' + name;
      return h('div.card', {}, h('div.row', {}, nm, button('', () => this.set(p, undefined, false), { ic: 'trash', cls: 'ghost small', title: 'Quitar curva' })), g,
        this.select('Tipo', TYPES, c?.type, (v) => this.set(p, can ? convert(c, v) : { ...c, type: v }, false), 'ct-' + name),
        this.num('Entrada', [...p, 'input'], 'v.particle_age'), !chain && this.num('Rango', [...p, 'horizontal_range'], 1),
        can ? this.points(nodes, c, chain) : !chain && Array.isArray(c?.nodes) ? h('div.nodes', {}, c.nodes.slice(0, 24).map((_, i) => this.mol([...nodes, i], 0, { label: 'Punto ' + (i + 1) }))) : h('div.row', {}, h('p.hint.grow', {}, 'Los puntos de esta curva se editan en el código.'), button('Ver', () => this.view.file.find(name), { cls: 'small' })));
    });
    return this.fold('curvas', `Curvas${cards.length ? ` (${cards.length})` : ''}`, h('p.hint', {}, 'Crean una variable que cambia con el tiempo y puedes usar en cualquier campo.'), cards,
      button('Añadir curva', () => { let i = 1; while ('variable.curva' + i in all) i++; this.write([[[...root, 'variable.curva' + i], { type: 'catmull_rom', input: 'v.particle_age', horizontal_range: 'v.particle_lifetime', nodes: [0, 0, 1, 0, 0] }]]); }, { ic: 'plus', cls: 'small' }));
  }
  /** Los mismos puntos en números, para quien no usa el ratón. */
  points(path, c, chain) {
    const pts = points(c), cell = (i, k, label) => { const e = h('input', { type: 'number', step: 'any', value: round(pts[i][k]), 'aria-label': `${label} ${i + 1}`, title: label, onchange: () => { const v = +e.value; if (!Number.isFinite(v) || e.value === '') { e.value = round(pts[i][k]); return; } const q = pts.map((p) => ({ ...p })); if (k === 'y' && q[i].left === q[i].y) q[i].left = v; q[i][k] = v; this.set(path, write(c, q), false); } }); return this.key([...path, i, k], e); };
    if (!chain) return h('div.nodes', {}, pts.slice(0, 24).map((_, i) => cell(i, 'y', 'Punto')));
    return h('details.chain', { open: opened.has('chain'), ontoggle: (e) => { if (e.target.open) opened.add('chain'); else opened.delete('chain'); } }, h('summary', {}, 'Puntos en números'), h('div.chaingrid', {}, ['Tiempo', 'Valor', 'Entra', 'Sale'].map((x) => h('small.dim', {}, x)), pts.slice(0, 32).map((_, i) => [cell(i, 'x', 'Tiempo'), cell(i, 'y', 'Valor'), cell(i, 'inn', 'Pendiente de entrada'), cell(i, 'out', 'Pendiente de salida')])));
  }

  vars() { const i = C('particle_initialization'); return this.fold('expr', 'Expresiones por partícula', this.num('Al moverse', [...i, 'per_update_expression'], ''), this.num('Al dibujarse', [...i, 'per_render_expression'], '')); }

  /** Lo que el panel no conoce: se conserva tal cual y se puede ver en el código. */
  other() {
    const l = unknownParts(this.json); if (!l.length) return null;
    return this.fold('otros', `Otros componentes (${l.length})`, h('p.hint', {}, 'El panel no los conoce. Se guardan tal como están.'), l.map((k) => h('div.row', {}, h('span.grow', {}, k), button('Ver código', () => this.view.file.find(k), { cls: 'small' }))));
  }
  showCost(c) {
    const line = (label, v) => h('div.row', {}, h('span.grow.dim', {}, label), h('strong', {}, v));
    this.costBox.replaceChildren(line('Partículas a la vez', String(c.count)), line('Pantalla cubierta de cerca', `${c.layers} ×`), ...c.textures.map((t) => line(t.path.split('/').pop(), `${t.width} × ${t.height} · ${t.kb} KB`)),
      ...c.notes.map((n) => h('p.note', { class: n.level }, h('strong', {}, n.level === 'warn' ? 'Aviso: ' : 'Nota: '), n.message)), ...(c.notes.length ? [] : [h('p.hint', {}, 'Ligero también para un móvil.')]), h('p.hint', {}, 'Cálculo orientativo: Minecraft no publica límites oficiales.'));
  }

  // ---------- Vista (no cambian el archivo) ----------
  scene() {
    const v = this.view, out = h('small.dim', {}, v.height.toFixed(1) + ' bloques');
    return this.fold('escena', 'Vista', h('label.field', {}, 'Altura del emisor', h('input', { type: 'range', min: 0, max: 6, step: 0.1, value: v.height, oninput: (e) => { v.opt.height = +e.target.value; out.textContent = v.height.toFixed(1) + ' bloques'; v.sync(); } }), out), v.around.controls(this));
  }
  sim() {
    const { vars, queries } = this.view.given ?? { vars: [], queries: [] };
    if (!vars.length && !queries.length) return null;
    const row = (k, pre, def) => h('label', {}, h('span', { title: pre + k }, pre + k), h('input', { type: 'number', step: 'any', value: this.view.values[pre + k] ?? def, oninput: (e) => { this.view.values[pre + k] = +e.target.value || 0; this.view.sync(); this.view.restart(); } }));
    return this.fold('sim', 'Valores de prueba', h('p.hint', {}, 'En el juego los da un script, una animación o la entidad.'), h('div.queries', {}, vars.map((k) => row(k, 'v.', 1)), queries.map((k) => row(k, 'q.', 0))));
  }
}
