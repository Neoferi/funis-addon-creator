/** Partículas: qué hace cada evento (pasos, azar, partícula, sonido, expresión, mensaje) y cuándo se lanza, en el panel y en una línea de tiempo. */
import { h, button, idx, menu, prompt, toast } from './core.js';

const C = (k) => ['particle_effect', 'components', 'minecraft:' + k], ROOT = ['particle_effect', 'events'];
const at = (o, path) => path.reduce((a, k) => a?.[k], o);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
export const listOf = (v) => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const pack = (l) => (l.length > 1 ? l : l[0]);
const EM = 'emitter_lifetime_events', PA = 'particle_lifetime_events';
const time = (t) => { const v = +(+t).toFixed(3); return Number.isInteger(v) ? v.toFixed(1) : String(v); };
const HOW = [['emitter', 'Emisor nuevo'], ['emitter_bound', 'Emisor unido a este'], ['particle', 'Una partícula'], ['particle_with_velocity', 'Una partícula con su velocidad']];

/** Fichas de los eventos de una lista, con botón para quitar y un selector para añadir otro. */
function chips(panel, label, list, save) {
  const names = Object.keys(at(panel.json, ROOT) ?? {}), left = names.filter((n) => !list.includes(n));
  return h('div.field.inline', {}, h('span', { title: label }, label), h('div.evchips', {}, list.map((n, i) => h('span.evchip', { class: names.includes(n) ? '' : 'bad', title: names.includes(n) ? '' : 'Ese evento no existe' }, n, button('', () => save(list.filter((_, k) => k !== i)), { ic: 'close', cls: 'ghost small', title: 'Quitar' }))),
    left.length > 0 && h('select', { 'aria-label': label + ': añadir evento', onchange: (e) => { if (e.target.value) save([...list, e.target.value]); } }, h('option', { value: '' }, list.length ? '+' : 'Nada'), left.map((n) => h('option', { value: n }, n)))));
}

/** Un paso de un evento. */
function node(panel, path, n, depth, more = []) {
  const kind = Array.isArray(n?.sequence) ? 'sequence' : Array.isArray(n?.randomize) ? 'randomize' : 'do', q = [...path, 'particle_effect'], o = obj(n) ?? {}, list = o[kind], act = kind === 'do' || o.particle_effect || o.sound_effect || o.expression !== undefined || o.log !== undefined;
  const turn = (v) => {
    const kids = kind === 'do' ? (Object.keys(o).filter((k) => k !== 'weight').length ? [Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'weight'))] : []) : list, w = depth && o.weight !== undefined ? { weight: o.weight } : {};
    const next = v === 'do' ? (kids.length === 1 && obj(kids[0]) ? { ...kids[0], ...w } : null) : { ...(kind === 'do' ? {} : Object.fromEntries(Object.entries(o).filter(([k]) => k !== kind))), ...w, [v]: kids.map((k) => (v === 'randomize' ? { weight: 1, ...k } : Object.fromEntries(Object.entries(k ?? {}).filter(([x]) => x !== 'weight')))) };
    if (!next) { toast('Deja un solo paso antes de cambiarlo', 'error'); panel.render(panel.json); return; }
    panel.set(path, next, false);
  };
  const swap = (i, j) => { const l = [...list], [x] = l.splice(i, 1); l.splice(j, 0, x); panel.set([...path, kind], l, false); };
  return h('div.evnode', { class: depth ? 'in' : '' }, h('div.row', {}, h('select', { 'aria-label': 'Qué hace', onchange: (e) => turn(e.target.value) }, [['do', 'Hace esto'], ['sequence', 'Todos los pasos'], ['randomize', 'Uno al azar']].map(([v, l]) => h('option', { value: v, selected: v === kind }, l))), h('span.grow'), more),
    act && [panel.text('Partícula que lanza', [...q, 'effect'], { list: 'pp-fx', options: depth ? null : idx('particle').slice(0, 2000) }), o.particle_effect && [panel.select('Cómo', HOW, o.particle_effect.type ?? 'emitter', (v) => panel.set([...q, 'type'], v), 'et-' + path.join('/')), panel.num('Antes de empezar', [...q, 'pre_effect_expression'], 'v.tamano = 2;')],
      panel.text('Sonido', [...path, 'sound_effect', 'event_name'], { list: 'pp-snd', options: depth ? null : idx('sound').slice(0, 2500) }), panel.num('Expresión', [...path, 'expression'], ''), panel.text('Mensaje para el registro', [...path, 'log'], { live: true })],
    kind !== 'do' && [list.map((k, i) => node(panel, [...path, kind, i], k, depth + 1, [
      kind === 'randomize' && h('label.evweight', { title: 'Cuanto más peso, más veces sale' }, 'Peso', panel.key([...path, kind, i, 'weight'], h('input', { type: 'number', min: 0, step: 'any', value: k?.weight ?? 1, 'aria-label': 'Peso', onchange: (e) => panel.set([...path, kind, i, 'weight'], Math.max(0, +e.target.value || 0)) }))),
      i > 0 && button('', () => swap(i, i - 1), { ic: 'up', cls: 'ghost small', title: 'Subir' }), button('', () => panel.set([...path, kind], list.filter((_, j) => j !== i), false), { ic: 'trash', cls: 'ghost small', title: 'Quitar paso' })])),
    button('Añadir paso', () => panel.set([...path, kind], [...list, kind === 'randomize' ? { weight: 1 } : {}], false), { ic: 'plus', cls: 'small' })]);
}

/** Apartado «Eventos» del panel. */
export function eventsFold(panel) {
  const all = at(panel.json, ROOT) ?? {}, keys = Object.keys(all), em = at(panel.json, C(EM)) ?? {}, pa = at(panel.json, C(PA)) ?? {}, loop = Array.isArray(em.looping_travel_distance_events) ? em.looping_travel_distance_events : [];
  const add = h('input', { placeholder: 'nombre_del_evento', spellcheck: false, 'aria-label': 'Nombre del evento nuevo' }), pick = (label, comp, key) => chips(panel, label, listOf(at(panel.json, [...C(comp), key])), (l) => panel.set([...C(comp), key], pack(l), false));
  const make = () => { const v = add.value.trim(); if (!/^[\w.:-]+$/.test(v) || v in all) { add.setAttribute('aria-invalid', 'true'); return; } panel.write([[[...ROOT, v], { particle_effect: { effect: at(panel.json, ['particle_effect', 'description', 'identifier']) ?? '', type: 'emitter' } }]]); };
  const far = (o, comp, key, unit) => Object.entries(obj(o) ?? {}).map(([t, e]) => h('div.row.evwhen', {}, h('input', { type: 'number', step: 'any', min: 0, value: +t, 'aria-label': unit, onchange: (x) => moveKey(panel, C(comp).concat(key), t, +x.target.value) }), h('small.dim', {}, unit), h('span.grow', {}, listOf(e).join(', ')), button('', () => dropAt(panel, C(comp).concat(key), t), { ic: 'trash', cls: 'ghost small', title: 'Quitar' })));
  return panel.fold('eventos', `Eventos${keys.length ? ` (${keys.length})` : ''}`,
    Object.entries(all).map(([name, e]) => h('div.card', {}, h('div.row', {}, h('strong.grow', {}, name), button('', () => panel.view.fireNow(name), { ic: 'play', cls: 'ghost small', title: 'Probar ahora' }), button('', () => rename(panel, name), { ic: 'pencil', cls: 'ghost small', title: 'Cambiar el nombre' }), button('', () => panel.set([...ROOT, name], undefined, false), { ic: 'trash', cls: 'ghost small', title: 'Quitar evento' })), node(panel, [...ROOT, name], e, 0))),
    h('div.row', {}, add, button('Añadir', make, { ic: 'plus', cls: 'small' })),
    keys.length > 0 && [h('p.hint', {}, 'Cuándo se lanzan. Los de un segundo concreto se ponen en la línea de tiempo, debajo de la vista.'),
      pick('Nace el emisor', EM, 'creation_event'), pick('Termina el emisor', EM, 'expiration_event'), pick('Nace la partícula', PA, 'creation_event'), pick('Muere la partícula', PA, 'expiration_event'),
      far(em.travel_distance_events, EM, 'travel_distance_events', 'bloques recorridos'), h('select', { 'aria-label': 'Añadir evento al recorrer una distancia', onchange: (e) => { if (e.target.value) { const p = C(EM).concat('travel_distance_events'), o = readAt(panel, p); let d = 1; while (Object.keys(o).some((k) => +k === d)) d++; putAt(panel, p, d, e.target.value); } } }, h('option', { value: '' }, 'Una vez, al recorrer…'), keys.map((n) => h('option', { value: n }, n))),
      loop.map((x, i) => h('div.row.evwhen', {}, 'Cada', h('input', { type: 'number', step: 'any', min: 0.01, value: +x?.distance || 1, 'aria-label': 'Cada cuántos bloques', onchange: (e) => panel.set([...C(EM), 'looping_travel_distance_events', i, 'distance'], Math.max(0.01, +e.target.value || 1)) }), h('small.dim', {}, 'bloques de distancia'), h('span.grow', {}, listOf(x?.effects).join(', ')), button('', () => panel.set([...C(EM), 'looping_travel_distance_events'], loop.length > 1 ? loop.filter((_, k) => k !== i) : undefined, false), { ic: 'trash', cls: 'ghost small', title: 'Quitar' }))),
      h('select', { 'aria-label': 'Añadir evento por distancia', onchange: (e) => { const n = e.target.value; if (n) panel.set([...C(EM), 'looping_travel_distance_events'], [...loop, { distance: 1, effects: [n] }], false); } }, h('option', { value: '' }, 'Cada cierta distancia…'), keys.map((n) => h('option', { value: n }, n)))]);
}
/** Cambia el nombre de un evento y todos los sitios de la partícula que lo usan. */
async function rename(panel, name) {
  const all = at(panel.view.json, ROOT) ?? {}, to = await prompt('Cambiar el nombre', 'Nombre', name, { check: (v) => (!/^[\w.:-]+$/.test(v) ? 'Usa letras, números, _ . : y -' : v !== name && v in all ? 'Ya existe' : null) });
  if (!to || to === name || panel.dead) return;
  const swap = (v) => (typeof v === 'string' ? (v === name ? to : v) : Array.isArray(v) ? v.map(swap) : obj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ['distance', 'min_speed'].includes(k) ? x : swap(x)])) : v), list = [];
  for (const k of [EM, PA]) { const v = at(panel.view.json, C(k)); if (v) list.push([C(k), swap(v)]); }
  const hit = at(panel.view.json, [...C('particle_motion_collision'), 'events']); if (hit) list.push([[...C('particle_motion_collision'), 'events'], swap(hit)]);
  panel.write([[ROOT, Object.fromEntries(Object.entries(all).map(([k, v]) => [k === name ? to : k, v]))], ...list]);
}

const readAt = (panel, path) => obj(at(panel.view.json, path)) ?? {};
function putAt(panel, path, t, name) { const o = readAt(panel, path), k = Object.keys(o).find((x) => +x === +t) ?? time(t); panel.set(path, { ...o, [k]: pack([...listOf(o[k]), name]) }, false); }
function dropAt(panel, path, t, name) { const o = { ...readAt(panel, path) }, l = name ? listOf(o[t]).filter((x) => x !== name) : []; if (l.length) o[t] = pack(l); else delete o[t]; panel.set(path, Object.keys(o).length ? o : undefined, false); }
function moveKey(panel, path, from, to, name) {
  const o = { ...readAt(panel, path) }, go = name ? [name] : listOf(o[from]), stay = listOf(o[from]).filter((x) => !go.includes(x)); to = Math.max(0, Number.isFinite(to) ? to : 0);
  if (stay.length) o[from] = pack(stay); else delete o[from];
  const k = Object.keys(o).find((x) => +x === +time(to)) ?? time(to); o[k] = pack([...listOf(o[k]), ...go]);
  panel.set(path, Object.fromEntries(Object.entries(o).sort((a, b) => a[0] - b[0])), false);
}

/** Línea de tiempo de los eventos: una fila para el emisor y otra para cada partícula. */
export class EventLine {
  constructor(view) { this.view = view; this.el = h('div.evline', { role: 'group', 'aria-label': 'Línea de tiempo de los eventos' }); this.marks = []; }
  get panel() { return this.view.panel; }
  render() {
    const j = this.view.json, names = Object.keys(at(j, ROOT) ?? {}), can = !!this.view.apply, main = this.view.sys.main, em = at(j, C(EM)) ?? {}, pa = at(j, C(PA)) ?? {};
    this.el.hidden = !names.length || !this.view.opt.line;
    if (this.el.hidden) return;
    // Solo se rehace si algo cambió: así no se pierde el foco ni un arrastre
    const life = this.view.life ?? 0, sig = JSON.stringify([names, em, pa, life, main?.active, can]); if (sig === this.sig) return;
    this.sig = sig; this.marks = [];
    const row = (label, comp, key, o, dur, first, last) => {
      const track = h('div.evtrack', { title: can ? 'Pulsa en un hueco para poner un evento' : '' }), times = Object.entries(obj(o[key]) ?? {}).filter(([t]) => Number.isFinite(+t)), end = Math.max(0.1, dur || 0, ...times.map(([t]) => +t * 1.05)), path = [...C(comp), key], ends = [];
      const put = (name, x, fixed, t) => {
        // Las que se pisan bajan de fila
        let y = 0; while (y < 3 && ends[y] > x) y++; if (y > 2) y = 2; ends[y] = x + 0.13;
        const m = h('button.evmark', { type: 'button', class: (fixed ? 'fixed ' : '') + (names.includes(name) ? '' : 'bad'), title: fixed ? `${name} · ${fixed}` : `${name} · ${t} s`, style: { left: `min(${x * 100}%, calc(100% - 14px))`, top: 3 + y * 17 + 'px' } }, name);
        this.marks.push({ m, name, part: comp === PA }); track.append(m);
        if (!can || fixed) return;
        m.onpointerdown = (e) => {
          if (e.button) return; e.preventDefault(); e.stopPropagation(); m.focus(); m.setPointerCapture(e.pointerId); const r = track.getBoundingClientRect(), x0 = e.clientX; let to = null;
          m.onpointermove = (q) => { if (to === null && Math.abs(q.clientX - x0) < 3) return; to = Math.min(end, Math.max(0, +t + ((q.clientX - x0) / r.width) * end)); if (!q.shiftKey) to = Math.round(to * 20) / 20; m.style.left = (to / end) * 100 + '%'; m.title = `${name} · ${time(to)} s`; };
          m.onpointerup = m.onpointercancel = () => { m.onpointermove = m.onpointerup = m.onpointercancel = null; if (to !== null) moveKey(this.panel, path, t, to, name); };
        };
        m.onkeydown = (e) => { const d = { ArrowLeft: -0.05, ArrowRight: 0.05 }[e.key]; if (d) { e.preventDefault(); moveKey(this.panel, path, t, +t + d, name); } else if (e.key === 'Delete') { e.preventDefault(); dropAt(this.panel, path, t, name); } };
        m.oncontextmenu = (e) => { e.preventDefault(); menu(e.clientX, e.clientY, [{ label: 'Quitar de aquí', run: () => dropAt(this.panel, path, t, name) }, { label: 'Probar ahora', run: () => this.view.fireNow(name) }]); };
      };
      for (const n of listOf(o.creation_event)) put(n, 0, first);
      for (const [t, e] of times.sort((a, b) => a[0] - b[0])) for (const n of listOf(e)) put(n, +t / end, null, t);
      for (const n of listOf(o.expiration_event)) put(n, Math.max(0, 1 - 0.1), last);
      track.style.height = 6 + Math.max(1, ends.length) * 17 + 'px';
      if (can) track.onclick = (e) => { if (e.target !== track) return; const r = track.getBoundingClientRect(), t = Math.round(((e.clientX - r.left) / r.width) * end * 20) / 20; menu(e.clientX, e.clientY, names.map((n) => ({ label: `${n} · ${time(t)} s`, run: () => putAt(this.panel, path, t, n) }))); };
      const head = comp === EM ? (this.head = h('i.evhead')) : null; if (head) { track.append(head); this.end = end; }
      return h('div.evrow', {}, h('span', { title: label }, label), track, h('small.dim', {}, +end.toFixed(2) + ' s'));
    };
    this.el.replaceChildren(row('Emisor', EM, 'timeline', em, Number.isFinite(main?.active) ? main.active : 0, 'al nacer el emisor', 'al terminar el emisor'), row('Partícula', PA, 'timeline', pa, life, 'al nacer la partícula', 'al morir la partícula'));
  }
  tick() { const m = this.view.sys.main; if (!this.el.hidden && this.head) { this.head.hidden = !m; if (m) this.head.style.left = Math.min(100, (m.age / this.end) * 100) + '%'; } }
  /** Un evento acaba de lanzarse: su marca parpadea. */
  flash(name, part) { const now = performance.now(); for (const k of this.marks) if (k.name === name && k.part === part && now - (k.last ?? 0) > 120) { k.last = now; k.m.classList.add('lit'); clearTimeout(k.off); k.off = setTimeout(() => k.m.classList.remove('lit'), 160); } }
}
