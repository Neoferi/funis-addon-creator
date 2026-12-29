/** Motor de animación: fotogramas clave de Bedrock, operaciones y movimientos preparados. */
import { round } from './geo.js';
import { compileMolang, ease as easing, MolangContext } from './molang.js';
import { solveIk } from './ik.js';

const bad = (m) => { throw new Error(m); };
export const CHANNELS = ['rotation', 'position', 'scale'];
export const EASES = ['linear', 'smooth', 'step'];
export const newAnimations = () => ({ format_version: '1.8.0', animations: {} });
export const timeKey = (t) => { const s = String(round(t, 4)); return s.includes('.') ? s : s + '.0'; };
const val = (v) => { const o = (x) => (typeof x === 'string' ? (x.trim() !== '' && Number.isFinite(+x) ? round(+x) : x) : Number.isFinite(+x) ? round(+x) : 0); return Array.isArray(v) ? [0, 1, 2].map((i) => o(v[i] ?? v[0] ?? 0)) : [o(v ?? 0), o(v ?? 0), o(v ?? 0)]; };
const body = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x.vector ?? x.post ?? x.pre ?? 0 : x);

const same3 = (pre, post, smooth) => JSON.stringify([pre, post, !!smooth]);
/** Lo que el programa no conoce de una clave: se conserva aunque cambie su valor. */
const extras = (k) => { const v = k.raw?.value; if (!v || typeof v !== 'object' || Array.isArray(v)) return {}; const { pre, post, vector, lerp_mode, ...rest } = v; return lerp_mode && lerp_mode !== 'catmullrom' && k.ease !== 'smooth' ? { ...rest, lerp_mode } : rest; };
/** Un salto lo sostiene la clave anterior. Al quitar una clave de su sitio, ella y la siguiente dejan de depender de ese salto. */
function detach(l, k) { const i = l.indexOf(k), n = l[i + 1]; if (l[i - 1]?.ease === 'step') k.pre = k.post; if (n && k.ease === 'step') n.pre = n.post; }

/** Canal como lista ordenada de { t, pre, post, ease }. Un valor fijo es una sola clave en 0. */
export function keysOf(ch) {
  if (ch == null) return [];
  if (typeof ch !== 'object' || Array.isArray(ch) || ch.vector) return [{ t: 0, pre: val(body(ch)), post: val(body(ch)), ease: 'linear', fixed: true }];
  const l = Object.entries(ch).filter(([t]) => Number.isFinite(parseFloat(t))).map(([t, k]) => {
    const o = k && typeof k === 'object' && !Array.isArray(k), pre = val(body(o ? k.pre ?? k.vector ?? k.post : k)), post = val(body(o ? k.post ?? k.vector ?? k.pre : k));
    // «raw» es la clave tal como estaba escrita: si no se toca, se devuelve letra por letra
    return { t: parseFloat(t), pre, post, ease: o && k.lerp_mode === 'catmullrom' ? 'smooth' : 'linear', raw: { key: t, value: k, is: same3(pre, post, o && k.lerp_mode === 'catmullrom') } };
  }).sort((a, b) => a.t - b.t);
  // Un salto (el valor anterior se mantiene hasta la clave) se guarda en «pre» de la siguiente
  l.forEach((k, i) => { const n = l[i + 1]; if (n && k.ease === 'linear' && JSON.stringify(n.pre) === JSON.stringify(k.post) && JSON.stringify(n.pre) !== JSON.stringify(n.post)) k.ease = 'step'; });
  return l;
}
export function fromKeys(keys) {
  if (!keys.length) return undefined;
  const l = [...keys].sort((a, b) => a.t - b.t), out = {};
  l.forEach((k, i) => {
    const prev = l[i - 1], pre = prev?.ease === 'step' ? prev.post : JSON.stringify(k.pre) === JSON.stringify(k.post) ? k.post : k.pre, two = JSON.stringify(pre) !== JSON.stringify(k.post);
    const name = k.raw && parseFloat(k.raw.key) === k.t ? k.raw.key : timeKey(k.t);
    if (k.raw?.is === same3(pre, k.post, k.ease === 'smooth')) { out[name] = k.raw.value; return; }
    const more = extras(k);
    if (Object.keys(more).length) { out[name] = { ...more, ...(two ? { pre } : {}), post: k.post, ...(k.ease === 'smooth' ? { lerp_mode: 'catmullrom' } : {}) }; return; }
    out[name] = k.ease === 'smooth' ? (two ? { pre, post: k.post, lerp_mode: 'catmullrom' } : { post: k.post, lerp_mode: 'catmullrom' }) : two ? { pre, post: k.post } : k.post;
  });
  return out;
}
const boneIn = (a, name) => { a.bones ??= {}; const k = Object.keys(a.bones).find((x) => x.toLowerCase() === name.toLowerCase()) ?? name; return a.bones[k] ??= {}; };
function store(b, ch, keys) { const v = fromKeys(keys); if (v) b[ch] = v; else delete b[ch]; }
export const lengthOf = (a) => Math.max(+a.animation_length || 0, ...Object.values(a.bones ?? {}).flatMap((b) => CHANNELS.flatMap((c) => keysOf(b?.[c]).map((k) => k.t))), 0);
const chan = (c) => (CHANNELS.includes(c) ? c : bad(`Canal desconocido: ${c}. Usa rotation, position o scale`));
const at = (t) => { const n = +t; return Number.isFinite(n) && n >= 0 && n <= 3600 ? round(n, 4) : bad('Tiempo no válido: ' + t); };

export const ANIM_OPS = {
  create(j, o) { if (!/^animation\.[\w.-]+$/.test(o.id ?? '')) bad('El identificador debe empezar por «animation.»'); if (j.animations[o.id] && !o.replace) bad(`Ya existe «${o.id}»`); j.animations[o.id] = {}; ANIM_OPS.props(j, { loop: true, length: 1, ...o }); return o.id; },
  remove(j, o) { need(j, o.id); delete j.animations[o.id]; },
  rename(j, o) { const a = need(j, o.id); if (!/^animation\.[\w.-]+$/.test(o.to ?? '')) bad('El identificador debe empezar por «animation.»'); if (j.animations[o.to]) bad(`Ya existe «${o.to}»`); j.animations = Object.fromEntries(Object.entries(j.animations).map(([k, v]) => (v === a ? [o.to, v] : [k, v]))); },
  duplicate(j, o) { const a = need(j, o.id); if (j.animations[o.to] || !/^animation\./.test(o.to ?? '')) bad('Identificador no válido o repetido'); j.animations[o.to] = structuredClone(a); },
  props(j, o) {
    const a = need(j, o.id);
    if (o.loop !== undefined) { if (o.loop === 'hold' || o.loop === 'hold_on_last_frame') a.loop = 'hold_on_last_frame'; else if (o.loop) a.loop = true; else delete a.loop; }
    if (o.length !== undefined) a.animation_length = Math.max(0.0001, at(o.length));
    for (const k of ['anim_time_update', 'blend_weight', 'start_delay', 'loop_delay']) if (o[k] !== undefined) { if (o[k] === '' || o[k] === null) delete a[k]; else a[k] = o[k]; }
    if (o.override_previous_animation !== undefined) { if (o.override_previous_animation) a.override_previous_animation = true; else delete a.override_previous_animation; }
  },
  /** Una clave o varias: keys = [[tiempo, [x,y,z], suavizado?, valor justo antes?], …]. Con «keep» se conserva el valor de antes que ya tuviera. */
  keys(j, o) {
    const a = need(j, o.id), b = boneIn(a, String(o.bone ?? bad('Falta «bone»'))), c = chan(o.channel), l = o.replace ? [] : keysOf(b[c]).filter((k) => !k.fixed || !o.keys?.length);
    for (const k of o.keys ?? [[o.time ?? 0, o.value, o.ease]]) { const [t, v, e, p] = Array.isArray(k) ? k : [k.time, k.value, k.ease, k.pre]; const n = { t: at(t), pre: val(p ?? v), post: val(v), ease: EASES.includes(e ?? o.ease) ? e ?? o.ease : 'linear' }; const i = l.findIndex((x) => Math.abs(x.t - n.t) < 0.0005); if (i >= 0) { const old = l[i]; detach(l, old); if (o.keep && p == null && JSON.stringify(old.pre) !== JSON.stringify(old.post)) n.pre = old.pre; n.t = old.t; n.raw = old.raw; l[i] = n; } else { l.push(n); l.sort((x, y) => x.t - y.t); } }
    store(b, c, l);
    if (o.extend !== false) { const n = lengthOf(a); if (n > (+a.animation_length || 0)) a.animation_length = n; }
  },
  constant(j, o) { const b = boneIn(need(j, o.id), String(o.bone)), v = val(o.value); b[chan(o.channel)] = v[0] === v[1] && v[1] === v[2] && o.channel === 'scale' ? v[0] : v; },
  remove_key(j, o) { const b = boneIn(need(j, o.id), String(o.bone)), c = chan(o.channel); const l = keysOf(b[c]); for (const k of l.filter((x) => Math.abs(x.t - o.time) <= 0.0005)) { detach(l, k); l.splice(l.indexOf(k), 1); } store(b, c, l); },
  move_key(j, o) { const b = boneIn(need(j, o.id), String(o.bone)), c = chan(o.channel), l = keysOf(b[c]), k = l.find((x) => Math.abs(x.t - o.time) < 0.0005); if (!k) return; const t = at(o.to); detach(l, k); store(b, c, [...l.filter((x) => x !== k && Math.abs(x.t - t) > 0.0005), { ...k, t }]); },
  /** Mueve varias claves a la vez, con todo lo que llevan. keys = [{ bone, channel, time }], by = segundos. */
  move_keys(j, o) {
    const a = need(j, o.id), by = +o.by, groups = Map.groupBy(Array.isArray(o.keys) ? o.keys : bad('Falta la lista «keys»'), (k) => String(k.bone).toLowerCase() + '\n' + chan(k.channel));
    if (!Number.isFinite(by)) bad('Falta «by», en segundos');
    for (const list of groups.values()) {
      const b = boneIn(a, String(list[0].bone)), c = list[0].channel, l = keysOf(b[c]), hit = l.filter((x) => !x.fixed && list.some((k) => Math.abs(x.t - k.time) < 0.0005));
      for (const k of hit) detach(l, k);
      const moved = hit.map((k) => ({ ...k, t: at(k.t + by) }));
      if (moved.length) store(b, c, [...l.filter((x) => !hit.includes(x) && !moved.some((k) => Math.abs(k.t - x.t) < 0.0005)), ...moved]);
    }
    const n = lengthOf(a); if (n > (+a.animation_length || 0)) a.animation_length = round(n);
  },
  clear(j, o) { const a = need(j, o.id); if (o.bone === undefined) { a.bones = {}; return; } const b = boneIn(a, String(o.bone)); if (o.channel) delete b[chan(o.channel)]; else for (const k of CHANNELS) delete b[k]; if (!Object.keys(b).length) for (const k of Object.keys(a.bones)) if (a.bones[k] === b) delete a.bones[k]; },
  /** Cambia la duración de todo, conservando el movimiento. */
  retime(j, o) { const a = need(j, o.id), f = +o.factor; if (!(f > 0.01 && f < 100)) bad('Factor no válido'); for (const b of Object.values(a.bones ?? {})) for (const c of CHANNELS) if (b[c] && !keysOf(b[c])[0]?.fixed) store(b, c, keysOf(b[c]).map((k) => ({ ...k, t: k.t * f }))); if (a.animation_length) a.animation_length = round(a.animation_length * f); },
  /** Copia un hueso en el del otro lado, reflejado y si se pide con medio ciclo de retraso. */
  mirror(j, o) {
    const a = need(j, o.id), src = boneIn(a, String(o.bone)), dst = boneIn(a, String(o.to)), n = +a.animation_length || lengthOf(a), d = (+o.offset || 0) * n;
    const neg = (x) => (typeof x === 'string' ? `-(${x})` : round(-x)), flip = { rotation: ([x, y, z]) => [x, neg(y), neg(z)], position: ([x, y, z]) => [neg(x), y, z], scale: (v) => v };
    for (const c of CHANNELS) {
      const l = keysOf(src[c]);
      if (!l.length) continue;
      if (l[0].fixed) { dst[c] = flip[c](l[0].post); continue; }
      let m = l.map((k) => ({ ...k, pre: flip[c](k.pre), post: flip[c](k.post) }));
      if (d && n) m = cycle(m, d, n);
      store(dst, c, m);
    }
  },
  /** Acelera o frena el paso de una clave a la siguiente. Bedrock solo conoce «lineal» y «suave», así que la curva se guarda como claves intermedias. */
  ease(j, o) {
    const b = boneIn(need(j, o.id), String(o.bone)), c = chan(o.channel), l = keysOf(b[c]), i = l.findIndex((k) => Math.abs(k.t - o.time) < 0.0005), p = l[i], q = l[i + 1];
    if (!p || !q || p.fixed) bad('Elige una clave que tenga otra después');
    const from = nums(p.post), to = nums(q.pre), f = curveOf(o.curve), n = Math.max(2, Math.min(60, Math.ceil((q.t - p.t) * (+o.fps || 24))));
    const mid = Array.from({ length: n - 1 }, (_, k) => { const u = (k + 1) / n, y = f(u), v = from.map((x, a) => round(x + (to[a] - x) * y, 3)); return { t: round(p.t + (q.t - p.t) * u), pre: v, post: v, ease: 'linear' }; });
    store(b, c, [...l.slice(0, i), { ...p, ease: 'linear' }, ...mid, ...(q.ease === 'smooth' ? [{ ...q, ease: 'linear' }] : [q]), ...l.slice(i + 2)]);
  },
  /** Convierte expresiones Molang en claves normales, para poder retocarlas a mano. */
  bake(j, o) {
    const a = need(j, o.id), n = +a.animation_length || lengthOf(a) || 1, fps = Math.max(2, Math.min(60, +o.fps || 20)), names = o.bone !== undefined ? [String(o.bone)] : Object.keys(a.bones ?? {});
    if (n * fps > 3000) bad('La animación es demasiado larga para convertirla');
    let done = 0;
    for (const name of names) { const b = boneIn(a, name); for (const c of o.channel ? [chan(o.channel)] : CHANNELS) { const l = keysOf(b[c]); if (!l.length || (!o.all && !l.some((k) => [...k.pre, ...k.post].some((x) => typeof x === 'string')))) continue; const m = Math.max(1, Math.round(n * fps)); store(b, c, slim(Array.from({ length: m + 1 }, (_, i) => { const t = round((n * i) / m), v = valueAt(l, t, o.vars).map((x) => round(x, 3)); return { t, pre: v, post: v, ease: 'linear' }; }), +o.tolerance || (c === 'rotation' ? 0.15 : 0.02))); done++; } }
    if (!done) bad('No hay ninguna expresión que convertir');
    return `${done} canales convertidos`;
  },
  /** Quita las claves que no cambian el movimiento. */
  simplify(j, o) {
    const a = need(j, o.id); let was = 0, now = 0;
    for (const name of o.bone !== undefined ? [String(o.bone)] : Object.keys(a.bones ?? {})) { const b = boneIn(a, name); for (const c of CHANNELS) { const l = keysOf(b[c]); if (l.length < 3 || l.some((k) => k.ease !== 'linear' || [...k.pre, ...k.post].some((x) => typeof x === 'string'))) continue; const s = slim(l, +o.tolerance || (c === 'rotation' ? 0.25 : 0.03)); was += l.length; now += s.length; store(b, c, s); } }
    return `${was - now} claves menos`;
  },
  /** Retrasa el movimiento de uno o varios huesos: con «step» cada uno va un poco más tarde que el anterior (colas, orejas, capas). */
  delay(j, o) {
    const a = need(j, o.id), n = +a.animation_length || lengthOf(a), l = (Array.isArray(o.bones) ? o.bones : [o.bone]).map(String);
    if (!n) bad('La animación no tiene duración');
    l.forEach((name, i) => { const by = (+o.offset || 0) + (+o.step || 0) * i; if (!by) return; const b = boneIn(a, name); for (const c of CHANNELS) { const k = keysOf(b[c]); if (k.length > 1) store(b, c, cycle(k, ((by % n) + n) % n, n)); } });
  },
  /** Lleva la punta de una cadena de huesos a un sitio y guarda las rotaciones. */
  ik(j, o) {
    const a = need(j, o.id), g = o.geo ?? bad('Falta el modelo'), t = at(o.time ?? 0);
    if (!Array.isArray(o.target)) bad('Falta «target»: el punto [x, y, z] al que tiene que llegar');
    const r = solveIk(g, { bone: String(o.bone ?? bad('Falta «bone»')), chain: Math.max(1, Math.min(8, Math.round(+o.chain || 2))), target: val(o.target), bend: o.bend, pole: Array.isArray(o.pole) ? val(o.pole) : null }, (name) => poseOf(a, name, t));
    for (const x of r) ANIM_OPS.keys(j, { id: o.id, bone: x.bone, channel: 'rotation', keys: [[t, x.rotation, o.ease ?? 'smooth']] });
    return r.map((x) => x.bone).join(', ');
  },
  effect(j, o) {
    const a = need(j, o.id), k = { sound: 'sound_effects', particle: 'particle_effects', command: 'timeline' }[o.kind] ?? bad('kind debe ser sound, particle o command'), t = timeKey(at(o.time)); a[k] ??= {}; if (o.value === null && o.index === undefined) { for (const x of Object.keys(a[k])) if (Math.abs(parseFloat(x) - parseFloat(t)) < 0.0005) delete a[k][x]; if (!Object.keys(a[k]).length) delete a[k]; return; } const name = Object.keys(a[k]).find((x) => Math.abs(parseFloat(x) - parseFloat(t)) < 0.0005) ?? t, was = a[k][name] === undefined ? [] : [].concat(a[k][name]), i = o.add ? was.length : o.index ?? 0, old = was[i];
    // Lo que ya llevara esa entrada (guion previo, si va pegada…) se conserva
    if (o.value === null) was.splice(i, 1); else if (o.kind === 'command') was[i] = o.value; else { const { locator, ...rest } = old && typeof old === 'object' ? old : {}; was[i] = { ...rest, effect: String(o.value), ...(o.locator ? { locator: String(o.locator) } : {}) }; }
    if (o.index === undefined && !o.add) was.length = Math.min(was.length, 1);
    if (!was.length) { delete a[k][name]; if (!Object.keys(a[k]).length) delete a[k]; } else a[k][name] = was.length === 1 ? was[0] : was;
  },
  preset(j, o) { const p = PRESETS[o.type] ?? bad(`Movimiento desconocido: ${o.type}. Disponibles: ${Object.keys(PRESETS).join(', ')}`); if (!Array.isArray(o.rig)) bad('Falta la lista de huesos'); if (!j.animations[o.id]) ANIM_OPS.create(j, { id: o.id }); const r = parts(o.rig), k = +o.intensity || 1, made = p(r, k, +o.speed || 1); if (!Object.keys(made.bones).length) bad('Ningún hueso tiene un nombre reconocible (head, body, left_arm, right_leg, tail, wing…).'); const a = j.animations[o.id]; a.animation_length = made.length; if (made.loop === true) a.loop = true; else if (made.loop) a.loop = made.loop; else delete a.loop; a.bones = made.bones; return Object.keys(made.bones).join(', '); },
};
function need(j, id) { return j.animations?.[id] ?? bad(`No existe la animación «${id}»`); }
/** Piezas internas para animedit.js, que añade más operaciones. */
export const KIT = { bad, need: (j, id) => need(j, id), boneIn, store, chan, at, val, nums: (v) => nums(v), slim: (l, t) => slim(l, t), lengthOf };
export function animOps(json, ops) {
  if (!Array.isArray(ops) || !ops.length) bad('Falta la lista de operaciones');
  const w = structuredClone(json), log = [];
  w.animations ??= {};
  ops.forEach((o, i) => { try { const r = (Object.hasOwn(ANIM_OPS, o?.op) ? ANIM_OPS[o.op] : bad(`operación desconocida «${o?.op}». Disponibles: ${Object.keys(ANIM_OPS).join(', ')}`))(w, o); if (r) log.push(r); } catch (e) { throw new Error(`Operación ${i + 1} (${o?.op}): ${e.message}`); } });
  for (const k of Object.keys(json)) delete json[k];
  Object.assign(json, w);
  return log;
}
/** Gira las claves dentro del ciclo: lo que se sale por el final vuelve a entrar por el principio. */
function cycle(l, d, n) {
  const m = l.filter((k) => k.t < n - 0.0005).map((k) => ({ ...k, t: round((k.t + d) % n) })), z = m.find((k) => k.t < 0.0005);
  if (z) return [...m, { ...z, t: n }];
  const s = sample(m, 0, n);
  return [...m, { t: 0, pre: s, post: s, ease: m[0].ease }, { t: n, pre: s, post: s, ease: m[0].ease }];
}
const nums = (v) => (v.every((x) => typeof x === 'number') ? v : bad('Esa clave usa una expresión: conviértela antes en claves'));
/** Curvas para «ease»: nombre (in_quad, out_back, in_out_elastic…) o cuatro números de una curva de Bézier. */
export const CURVES = ['sine', 'quad', 'cubic', 'quart', 'quint', 'expo', 'circ', 'back', 'elastic', 'bounce'].flatMap((n) => ['in', 'out', 'in_out'].map((k) => k + '_' + n));
export function curveOf(c) {
  if (Array.isArray(c)) {
    const [x1, y1, x2, y2] = c.map(Number);
    if (![x1, y1, x2, y2].every(Number.isFinite) || x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) bad('La curva de Bézier necesita cuatro números, con el tiempo entre 0 y 1');
    const at1 = (a, b, u) => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3;
    return (x) => { let lo = 0, hi = 1; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (at1(x1, x2, m) < x) lo = m; else hi = m; } return at1(y1, y2, (lo + hi) / 2); };
  }
  if (!CURVES.includes(c)) bad(`Curva desconocida. Disponibles: ${CURVES.join(', ')}`);
  return (x) => easing(c, x);
}
/** Quita claves intermedias mientras el error no pase de lo indicado. */
function slim(l, tol) {
  const keep = new Set([0, l.length - 1]), stack = [[0, l.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let worst = tol, at = -1;
    for (let i = a + 1; i < b; i++) { const u = (l[i].t - l[a].t) / (l[b].t - l[a].t || 1); for (let c = 0; c < 3; c++) for (const w of [l[i].pre[c], l[i].post[c]]) { const d = Math.abs(l[a].post[c] + (l[b].pre[c] - l[a].post[c]) * u - w); if (d > worst) { worst = d; at = i; } } }
    if (at > 0) { keep.add(at); stack.push([a, at], [at, b]); }
  }
  return l.filter((_, i) => keep.has(i));
}
/** Valor de un canal en un momento, con sus expresiones calculadas. */
export function valueAt(keys, t, vars = {}) {
  const c = new MolangContext({ life_time: t, anim_time: t, modified_move_speed: 1, modified_distance_moved: t * 4, is_on_ground: 1, is_alive: 1, health: 20, max_health: 20, ...vars }), n = (v) => v.map((x) => (typeof x === 'number' ? x : +compileMolang(x)(c) || 0));
  return sample(keys.map((k) => ({ ...k, pre: n(k.pre), post: n(k.post) })), t);
}
/** Rotación y posición de un hueso en un momento de una animación. */
export function poseOf(a, name, t) { const b = a?.bones?.[Object.keys(a?.bones ?? {}).find((k) => k.toLowerCase() === name.toLowerCase())]; return { rotation: valueAt(keysOf(b?.rotation), t), position: valueAt(keysOf(b?.position), t) }; }
/** Valor numérico aproximado de una lista de claves (las expresiones cuentan como 0). */
export function sample(keys, t, wrap = 0) {
  const n = (v) => v.map((x) => (typeof x === 'number' ? x : 0)), l = [...keys].sort((a, b) => a.t - b.t);
  if (!l.length) return [0, 0, 0];
  let i = l.findIndex((k) => k.t > t), a = i < 0 ? l.at(-1) : l[i - 1], b = l[i];
  if (wrap && l.length > 1) { if (i < 0) { a = l.at(-1); b = { ...l[0], t: l[0].t + wrap }; } else if (i === 0) { a = { ...l.at(-1), t: l.at(-1).t - wrap }; } }
  if (!a) return n(b.pre); if (!b) return n(a.post);
  const u = a.ease === 'step' ? 0 : (t - a.t) / (b.t - a.t || 1), p = n(a.post), q = n(b.pre);
  if (u && (a.ease === 'smooth' || b.ease === 'smooth')) {
    const last = l.length - 1, ia = i < 0 ? last : i === 0 ? last : i - 1, ib = i < 0 ? 0 : i, o = l[ia - 1] ? n(l[ia - 1].post) : p, r = l[ib + 1] ? n(l[ib + 1].pre) : q;
    return p.map((x, k) => round(0.5 * (2 * x + (q[k] - o[k]) * u + (2 * o[k] - 5 * x + 4 * q[k] - r[k]) * u * u + (3 * x - o[k] - 3 * q[k] + r[k]) * u ** 3)));
  }
  return p.map((x, k) => round(x + (q[k] - x) * u));
}

// ---------- Movimientos preparados ----------
/** Reconoce las partes del cuerpo por el nombre de sus huesos. */
export function parts(rig) {
  const out = { head: [], body: [], jaw: [], tail: [], arms: [], legs: [], wings: [], ears: [], fins: [], root: [], all: rig };
  const side = (n) => (/left|izq|(^|[_.-])l($|\d|[_.-])|[a-z]L($|\d)/.test(n) ? 1 : /right|der|(^|[_.-])r($|\d|[_.-])|[a-z]R($|\d)/.test(n) ? -1 : 0);
  const names = new Map(rig.map((b) => [b.name.toLowerCase(), b]));
  for (const b of rig) {
    const n = b.name, l = n.toLowerCase(), p = b.pivot ?? [0, 0, 0], s = side(n) || Math.sign(p[0]), up = b.parent ? names.get(b.parent.toLowerCase())?.name.toLowerCase() ?? '' : '';
    const kind = /jaw|mandib|mouth|boca/.test(l) ? 'jaw' : /head|cabeza|craneo|skull/.test(l) ? 'head' : /tail|cola/.test(l) ? 'tail' : /wing|ala(s|_|$)/.test(l) ? 'wings' : /ear|oreja/.test(l) ? 'ears' : /fin|aleta/.test(l) ? 'fins' : /arm|brazo|hand|mano/.test(l) ? 'arms' : /leg|pierna|pata|foot|pie/.test(l) ? 'legs' : /body|torso|cuerpo|chest|waist/.test(l) ? 'body' : /root|raiz/.test(l) ? 'root' : null;
    if (!kind) continue;
    // Antebrazos, espinillas y puntas de ala cuelgan de la misma parte y se mueven menos
    const low = { arms: /arm|brazo/, legs: /leg|pierna|pata/, wings: /wing|ala/, tail: /tail|cola/ }[kind]?.test(up) ?? false;
    out[kind].push({ name: n, side: s, z: p[2], y: p[1], low, rest: b.rotation ?? [0, 0, 0] });
  }
  if (out.head.length > 1) out.head = [out.head.find((x) => /^head$/i.test(x.name)) ?? out.head[0]];
  out.tail.sort((a, b) => a.z - b.z);
  return out;
}
const wave = (n, len, f, ch = 'rotation') => ({ [ch]: fromKeys(Array.from({ length: n + 1 }, (_, i) => { const v = val(f((i / n) * 2 * Math.PI, i / n)); return { t: (len * i) / n, pre: v, post: v, ease: 'smooth' }; })) });
const seq = (l, ease = 'smooth') => fromKeys(l.map(([t, v, e]) => ({ t, pre: val(v), post: val(v), ease: e ?? ease })));
const S = Math.sin, C = Math.cos;
/** Fase de cada pata: en cuadrúpedos van en diagonal. */
const phase = (l, all) => { const legs = all.filter((x) => !x.low), mid = legs.reduce((n, x) => n + x.z, 0) / (legs.length || 1), four = legs.length > 2; return (l.side > 0 ? 0 : Math.PI) + (four && l.z > mid ? Math.PI : 0); };
const make = (length, loop, fill) => { const bones = {}; fill((n, o) => { bones[n] = { ...bones[n], ...o }; }); return { length: round(length), loop, bones }; };
const torso = (r) => r.root[0] ?? r.body[0];
export const PRESETS = {
  idle: (r, k, v) => make(3 / v, true, (set) => { const L = 3 / v, b = r.body[0]; if (b) set(b.name, wave(4, L, (a) => [S(a) * 0.8 * k, 0, 0])); for (const h of r.head) set(h.name, wave(4, L, (a) => [S(a - 0.6) * 1.6 * k, S(a) * 1.2 * k, 0])); for (const a of r.arms) set(a.name, wave(4, L, (x) => [S(x + 0.5) * 1.5 * k, 0, a.low ? 0 : a.side * (-2 + S(x) * 1.2) * k])); r.tail.forEach((t, i) => set(t.name, wave(4, L, (x) => [S(x - i * 0.5) * 2 * k, S(x - i * 0.6) * 5 * k, 0]))); for (const w of r.wings) set(w.name, wave(4, L, (x) => [0, 0, w.side * S(x) * 3 * k])); for (const e of r.ears) set(e.name, { rotation: seq([[0, 0], [L * 0.6, 0], [L * 0.65, [0, 0, e.side * 14 * k]], [L * 0.7, 0], [L, 0]]) }); }),
  walk: (r, k, v) => make(1 / v, true, (set) => gait(r, k, 1 / v, 30, set)),
  run: (r, k, v) => make(0.6 / v, true, (set) => { gait(r, k, 0.6 / v, 52, set); const b = r.body[0]; if (b) set(b.name, wave(4, 0.6 / v, (a) => [(r.legs.filter((x) => !x.low).length > 2 ? S(a) * 6 : 10 + S(a * 2) * 2) * k, 0, 0])); }),
  attack: (r, k, v) => make(0.6 / v, false, (set) => { const L = 0.6 / v, m = r.arms.filter((a) => !a.low && a.side < 0)[0] ?? r.arms.find((a) => !a.low), b = r.body[0], h = r.head[0], bite = !m; if (m) { set(m.name, { rotation: seq([[0, 0], [L * 0.3, [-125 * k, 0, 18 * k]], [L * 0.48, [-28 * k, -18 * k, -6 * k], 'linear'], [L * 0.62, [-14 * k, -14 * k, -4 * k]], [L, 0]]) }); if (b) set(b.name, { rotation: seq([[0, 0], [L * 0.3, [-4 * k, -14 * k, 0]], [L * 0.5, [9 * k, 18 * k, 0]], [L, 0]]) }); } if (h) set(h.name, { rotation: seq(bite ? [[0, 0], [L * 0.3, [-24 * k, 0, 0]], [L * 0.5, [22 * k, 0, 0]], [L, 0]] : [[0, 0], [L * 0.5, [6 * k, 0, 0]], [L, 0]]), ...(bite ? { position: seq([[0, 0], [L * 0.3, [0, 0, 1.5 * k]], [L * 0.48, [0, -1 * k, -3 * k]], [L, 0]]) } : {}) }); for (const j of r.jaw) set(j.name, { rotation: seq([[0, 0], [L * 0.35, [32 * k, 0, 0]], [L * 0.5, 0], [L, 0]]) }); r.tail.forEach((t, i) => set(t.name, { rotation: seq([[0, 0], [L * 0.4, [-8 * k, (6 + i * 3) * k, 0]], [L * 0.7, [6 * k, -(6 + i * 3) * k, 0]], [L, 0]]) })); }),
  hurt: (r, k, v) => make(0.4 / v, false, (set) => { const L = 0.4 / v; for (const b of r.body.slice(0, 1)) set(b.name, { rotation: seq([[0, 0], [L * 0.2, [-9 * k, 6 * k, 5 * k], 'linear'], [L * 0.55, [4 * k, -2 * k, -2 * k]], [L, 0]]) }); for (const h of r.head) set(h.name, { rotation: seq([[0, 0], [L * 0.25, [-18 * k, 0, 10 * k]], [L * 0.6, [6 * k, 0, -3 * k]], [L, 0]]) }); for (const a of r.arms.filter((x) => !x.low)) set(a.name, { rotation: seq([[0, 0], [L * 0.25, [-22 * k, 0, -a.side * 22 * k]], [L, 0]]) }); }),
  death: (r, k, v) => make(1.2 / v, 'hold_on_last_frame', (set) => { const L = 1.2 / v, t = torso(r); if (t) set(t.name, { rotation: seq([[0, 0], [L * 0.25, [-6, 0, 8]], [L * 0.7, [0, 0, 84]], [L * 0.8, [0, 0, 88]], [L * 0.88, [0, 0, 85]], [L, [0, 0, 90]]]), position: seq([[0, 0], [L * 0.7, [0, -Math.max(0, t.y - 3), 0]], [L, [0, -Math.max(0, t.y - 3), 0]]]) }); for (const h of r.head) set(h.name, { rotation: seq([[0, 0], [L * 0.3, [-20 * k, 0, 0]], [L, [12 * k, 0, 10 * k]]]) }); for (const a of [...r.arms, ...r.legs].filter((x) => !x.low)) set(a.name, { rotation: seq([[0, 0], [L * 0.4, [-20 * k, 0, 0]], [L, [(a.side > 0 ? -16 : 12) * k, 0, 0]]]) }); }),
  fly: (r, k, v) => make(0.8 / v, true, (set) => { const L = 0.8 / v, t = torso(r); for (const w of r.wings) set(w.name, wave(6, L, (a) => [0, w.side * S(a - 1.2 - (w.low ? 0.7 : 0)) * 8 * k, w.side * (S(a - (w.low ? 0.8 : 0)) * (w.low ? 26 : 38) - 4) * k])); if (t) set(t.name, wave(4, L, (a) => [0, C(a) * 1.4 * k, 0], 'position')); for (const l of r.legs.filter((x) => !x.low)) set(l.name, wave(4, L, (a) => [(26 + S(a) * 4) * k, 0, 0])); r.tail.forEach((q, i) => set(q.name, wave(4, L, (a) => [S(a - i * 0.6) * 6 * k, 0, 0]))); }),
  swim: (r, k, v) => make(1.2 / v, true, (set) => { const L = 1.2 / v; r.tail.forEach((t, i) => set(t.name, wave(6, L, (a) => [0, S(a - i * 0.8) * (12 + i * 7) * k, 0]))); for (const b of r.body.slice(0, 1)) set(b.name, wave(6, L, (a) => [0, S(a + 0.8) * 5 * k, 0])); for (const h of r.head) set(h.name, wave(6, L, (a) => [0, S(a + 2.4) * 5 * k, 0])); for (const f of [...r.fins, ...r.arms.filter((x) => !x.low)]) set(f.name, wave(6, L, (a) => [S(a) * 16 * k, 0, f.side * (S(a + 0.6) * 14 - 8) * k])); for (const l of r.legs.filter((x) => !x.low)) set(l.name, wave(6, L, (a) => [S(a * 2 + (l.side > 0 ? 0 : Math.PI)) * 24 * k, 0, 0])); }),
  sit: (r, k, v) => make(0.5 / v, 'hold_on_last_frame', (set) => { const L = 0.5 / v, t = torso(r), legs = r.legs.filter((x) => !x.low); if (t) set(t.name, { position: seq([[0, 0], [L, [0, -Math.min(9, (legs[0]?.y ?? 6) * 0.75), 0]]]) }); for (const l of legs) set(l.name, { rotation: seq([[0, 0], [L, [-86 * k, -l.side * 12 * k, 0]]]) }); }),
  jump: (r, k, v) => make(0.8 / v, false, (set) => { const L = 0.8 / v, t = torso(r); if (t) set(t.name, { position: seq([[0, 0], [L * 0.2, [0, -2 * k, 0]], [L * 0.5, [0, 9 * k, 0]], [L * 0.82, [0, -1.5 * k, 0]], [L, 0]]) }); for (const l of r.legs.filter((x) => !x.low)) set(l.name, { rotation: seq([[0, 0], [L * 0.2, [-24 * k, 0, 0]], [L * 0.5, [(l.side > 0 ? 18 : -30) * k, 0, 0]], [L * 0.82, [-16 * k, 0, 0]], [L, 0]]) }); for (const a of r.arms.filter((x) => !x.low)) set(a.name, { rotation: seq([[0, 0], [L * 0.2, [28 * k, 0, 0]], [L * 0.5, [-60 * k, 0, -a.side * 20 * k]], [L, 0]]) }); }),
  roar: (r, k, v) => make(1.6 / v, false, (set) => { const L = 1.6 / v; for (const h of r.head) set(h.name, { rotation: seq([[0, 0], [L * 0.2, [18 * k, 0, 0]], [L * 0.38, [-32 * k, 0, 0]], [L * 0.5, [-30 * k, 5 * k, 2 * k]], [L * 0.62, [-32 * k, -5 * k, -2 * k]], [L * 0.75, [-28 * k, 0, 0]], [L, 0]]) }); for (const j of r.jaw) set(j.name, { rotation: seq([[0, 0], [L * 0.25, 0], [L * 0.38, [38 * k, 0, 0]], [L * 0.75, [34 * k, 0, 0]], [L * 0.9, 0], [L, 0]]) }); for (const b of r.body.slice(0, 1)) set(b.name, { rotation: seq([[0, 0], [L * 0.2, [7 * k, 0, 0]], [L * 0.4, [-9 * k, 0, 0]], [L * 0.75, [-7 * k, 0, 0]], [L, 0]]) }); for (const a of r.arms.filter((x) => !x.low)) set(a.name, { rotation: seq([[0, 0], [L * 0.4, [18 * k, 0, -a.side * 38 * k]], [L * 0.75, [16 * k, 0, -a.side * 34 * k]], [L, 0]]) }); }),
  spin: (r, k, v) => make(2 / v, true, (set) => { const t = torso(r) ?? r.all[0]; if (t) set(t.name, { rotation: seq([[0, 0], [2 / v, [0, 360, 0]]], 'linear') }); }),
  float: (r, k, v) => make(3 / v, true, (set) => { const t = torso(r) ?? r.all[0]; if (t) set(t.name, { ...wave(6, 3 / v, (a) => [0, S(a) * 2 * k, 0], 'position'), ...wave(6, 3 / v, (a) => [S(a) * 2 * k, 0, C(a) * 2 * k]) }); }),
};
function gait(r, k, L, amp, set) {
  const t = torso(r), up = r.legs.filter((x) => !x.low);
  for (const l of r.legs) { const p = phase(l, r.legs); set(l.name, wave(8, L, l.low ? (a) => [Math.max(0, C(a + p)) * amp * 0.9 * k, 0, 0] : (a) => [S(a + p) * amp * k, 0, 0])); }
  for (const a of r.arms) { const p = a.side > 0 ? Math.PI : 0; set(a.name, wave(8, L, a.low ? (x) => [-(Math.max(0, S(x + p)) * amp * 0.4 + 4) * k, 0, 0] : (x) => [S(x + p) * amp * 0.8 * k, 0, -a.side * 3 * k])); }
  // El cuerpo baja cuando las patas están más abiertas y sube al cruzarse
  if (t && up.length) set(t.name, wave(8, L, (a) => [0, (C(a * 2) * 0.5 - 0.2) * k * (amp / 30), 0], 'position'));
  for (const h of r.head) set(h.name, wave(8, L, (a) => [C(a * 2) * 1.6 * k, 0, 0]));
  r.tail.forEach((q, i) => set(q.name, wave(8, L, (a) => [0, S(a - i * 0.7) * (8 + i * 3) * k, 0])));
  for (const e of r.ears) set(e.name, wave(8, L, (a) => [S(a * 2) * 5 * k, 0, 0]));
}

/** Giro entre dos posturas por el camino más corto en cada eje. a y b ya llevan su peso: out y 1 - out. */
export function shortBlend(a = [0, 0, 0], b = [0, 0, 0], out) {
  if (out <= 0) return [...b];
  if (out >= 1) return [...a];
  return a.map((x, i) => { const from = x / out, d = b[i] / (1 - out) - from; return from + (d - 360 * Math.round(d / 360)) * (1 - out); });
}

/** Cambia nombres de huesos en todas las animaciones de un archivo. map: { antes: después }. Devuelve cuántos cambió. */
export function renameBones(json, map) {
  const low = new Map(Object.entries(map).map(([a, b]) => [a.toLowerCase(), b])); let n = 0;
  for (const a of Object.values(json?.animations ?? {})) if (a?.bones && Object.keys(a.bones).some((k) => low.has(k.toLowerCase()))) a.bones = Object.fromEntries(Object.entries(a.bones).map(([k, v]) => { const to = low.get(k.toLowerCase()); if (to) n++; return [to ?? k, v]; }));
  return n;
}
