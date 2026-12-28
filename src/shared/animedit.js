/**
 * Operaciones para retocar animaciones: escalar, invertir y ajustar claves, posturas, sujetar pies y limpiar sin cambiar el movimiento.
 * Se suman a ANIM_OPS, así que valen igual en el taller, en el asistente y en Claude.
 */
import { ANIM_OPS, CHANNELS, KIT, keysOf, poseOf, sample, timeKey, valueAt } from './anim.js';
import { boneOf, otherSide, round } from './geo.js';
import { chainOf, place, solveIk, tipOf, worldAt } from './ik.js';
import { matchBones, retarget } from './retarget.js';

const { bad, need, boneIn, store, chan, at, val, slim, lengthOf } = KIT, near = (a, b) => Math.abs(a - b) < 0.0005;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), zero = (c) => (c === 'scale' ? [1, 1, 1] : [0, 0, 0]);
const grow = (a) => { const n = lengthOf(a); if (n > (+a.animation_length || 0)) a.animation_length = round(n); };
/** Claves pedidas por canal: [{ bone, channel, l: todas, hit: las elegidas }]. Sin lista, todas las de la animación. */
function picked(a, keys, bone) {
  const out = [];
  if (keys === undefined) { for (const [n, b] of Object.entries(a.bones ?? {})) if (bone === undefined || n.toLowerCase() === String(bone).toLowerCase()) for (const c of CHANNELS) { const l = keysOf(b?.[c]).filter((k) => !k.fixed); if (l.length) out.push({ b, channel: c, l, hit: [...l] }); } return out; }
  if (!Array.isArray(keys) || !keys.length) bad('Falta la lista «keys»');
  for (const list of Map.groupBy(keys, (k) => String(k.bone).toLowerCase() + '\n' + chan(k.channel)).values()) { const b = boneIn(a, String(list[0].bone)), c = list[0].channel, l = keysOf(b[c]), hit = l.filter((x) => !x.fixed && list.some((k) => near(x.t, k.time))); if (hit.length) out.push({ b, channel: c, l, hit }); }
  return out;
}
const ends = (sets) => { const t = sets.flatMap((s) => s.hit.map((k) => k.t)); return [Math.min(...t), Math.max(...t)]; };
/** Lleva las claves elegidas a otro momento. Si dos caen en el mismo sitio se queda la primera. Devuelve cuántas se juntaron. */
function remap(a, sets, fn) {
  let lost = 0;
  for (const { b, channel, l, hit } of sets) {
    const moved = []; for (const k of hit) { const t = at(Math.max(0, fn(k.t))); if (moved.some((x) => near(x.t, t))) lost++; else moved.push({ ...k, t }); }
    store(b, channel, [...l.filter((x) => !hit.includes(x) && !moved.some((k) => near(k.t, x.t))), ...moved]);
  }
  grow(a); return lost;
}
/** A qué momento va una clave con cada operación. Lo usan también los tiradores Bézier para seguir a sus claves. */
export function timeMap(o, all) {
  if (o.op === 'move_keys') return (t) => t + +o.by;
  if (o.op === 'scale_keys') { const p = o.pivot ?? all[0]; return (t) => p + (t - p) * +o.factor; }
  if (o.op === 'reverse_keys') return (t) => all[0] + all[1] - t;
  if (o.op === 'snap_keys') { const f = +o.fps || 20; return (t) => Math.round(t * f) / f; }
  return null;
}
export const endsOf = (a, o) => ends(picked(a, o.keys, o.bone));

/** Todo lo que un hueso tiene en un momento. */
export function fullPose(a, names, t) {
  const out = {};
  for (const n of names) { const b = a?.bones?.[Object.keys(a.bones ?? {}).find((k) => k.toLowerCase() === n.toLowerCase())], o = {}; if (b) for (const c of CHANNELS) { const l = keysOf(b[c]); if (!l.length) continue; const v = valueAt(l, t).map((x) => round(x, 3)); if (!same(v, zero(c))) o[c] = v; } out[n] = o; }
  return out;
}
/** La misma postura vista en un espejo. */
export function mirrorBones(pose) {
  const flip = { rotation: ([x, y, z]) => [x, round(-y), round(-z)], position: ([x, y, z]) => [round(-x), y, z], scale: (v) => v };
  return Object.fromEntries(Object.entries(pose).map(([n, p]) => [otherSide(n), Object.fromEntries(Object.entries(p).map(([c, v]) => [c, flip[c](v)]))]));
}
/** Punta de un hueso en el espacio del modelo. */
export const tipAt = (g, bone, at) => place(worldAt(g, bone, at), tipOf(bone));

/** Resuelve una cadena en muchos momentos y guarda el resultado como claves lineales. goal(t, punta) devuelve el destino o null. */
function bakeChain(a, o, goal) {
  const g = o.geo ?? bad('Falta el modelo'), end = boneOf(g, String(o.bone ?? bad('Falta «bone»'))) ?? bad(`No existe el hueso «${o.bone}»`), n = +a.animation_length || lengthOf(a) || 1;
  const from = Math.max(0, +o.from || 0), to = Math.min(n, o.to === undefined ? n : +o.to), fps = Math.max(4, Math.min(60, +o.fps || 20)), steps = Math.max(1, Math.round((to - from) * fps)), count = Math.max(1, Math.min(8, Math.round(+o.chain || 2)));
  if (!(to > from)) bad('El tramo tiene que durar algo'); if (steps > 1200) bad('El tramo es demasiado largo');
  const chain = chainOf(g, end.name, count), rows = new Map(chain.map((b) => [b.name, []])); let moved = 0, far = 0;
  if (from > 0.0005 || to < n - 0.0005) for (const b of chain) if (keysOf(boneInMaybe(a, b.name)?.rotation).some((k) => [...k.pre, ...k.post].some((x) => typeof x === 'string'))) bad(`«${b.name}» se mueve con una expresión: conviértela antes en claves`);
  for (let i = 0; i <= steps; i++) {
    const t = round(from + ((to - from) * i) / steps), seen = new Map(), pose = (name) => { let v = seen.get(name); if (!v) seen.set(name, v = poseOf(a, name, t)); return v; }, tip = tipAt(g, end, pose), want = goal(t, tip);
    let turns = null;
    if (want) { moved++; turns = solveIk(g, { bone: end.name, chain: count, target: want, bend: o.bend, pole: Array.isArray(o.pole) ? val(o.pole) : null }, pose); const now = tipAt(g, end, (name) => { const r = turns.find((x) => x.bone === name); return r ? { ...pose(name), rotation: r.rotation } : pose(name); }); far = Math.max(far, Math.hypot(...now.map((x, k) => x - want[k]))); }
    for (const b of chain) { const v = turns ? turns.find((x) => x.bone === b.name).rotation : pose(b.name).rotation.map((x) => round(x, 3)), l = rows.get(b.name), last = l.at(-1); if (last) for (let k = 0; k < 3; k++) { while (v[k] - last.post[k] > 180) v[k] -= 360; while (v[k] - last.post[k] < -180) v[k] += 360; } l.push({ t, pre: v, post: v, ease: 'linear' }); }
  }
  if (!moved) return { moved, far };
  for (const [name, l] of rows) { const b = boneIn(a, name), old = keysOf(b.rotation).filter((k) => !k.fixed && (k.t < from - 0.0005 || k.t > to + 0.0005)); store(b, 'rotation', [...old, ...slim(l, +o.tolerance || 0.2)]); }
  return { moved, far, chain: chain.map((b) => b.name) };
}
const reach = (r) => (r.far > 0.1 ? [`La cadena no llega: se queda a ${round(r.far, 2)} píxeles.`] : []);

/** ¿Cuánto cambia un canal si se cambian sus claves? */
function gap(a, b, times) { let w = 0; for (const t of times) { const x = sample(a, t), y = sample(b, t); for (let i = 0; i < 3; i++) w = Math.max(w, Math.abs(x[i] - y[i])); } return w; }

Object.assign(ANIM_OPS, {
  /** Estira o encoge en el tiempo solo las claves elegidas. */
  scale_keys(j, o) { const a = need(j, o.id), f = +o.factor; if (!(f > 0.01 && f < 100)) bad('Factor no válido'); const s = picked(a, o.keys, o.bone); if (!s.length) bad('No hay claves que cambiar'); const n = remap(a, s, timeMap(o, ends(s))); return n ? `${n} claves se juntaron` : undefined; },
  /** Las claves elegidas, del final al principio. */
  reverse_keys(j, o) {
    const a = need(j, o.id), s = picked(a, o.keys, o.bone); if (!s.length) bad('No hay claves que cambiar');
    const [lo, hi] = ends(s);
    for (const { b, channel, l, hit } of s) {
      const last = hit.length - 1, back = hit.map((k, i) => ({ ...k, t: round(lo + hi - k.t), pre: i === last ? k.pre : k.post, post: i ? k.pre : k.post, ease: k.ease === 'step' ? 'linear' : k.ease }));
      store(b, channel, [...l.filter((x) => !hit.includes(x) && !back.some((k) => near(k.t, x.t))), ...back]);
    }
  },
  /** Ajusta los tiempos a fotogramas exactos. */
  snap_keys(j, o) { const a = need(j, o.id), s = picked(a, o.keys, o.bone), f = +o.fps || 20; if (f < 1 || f > 120) bad('fps debe estar entre 1 y 120'); if (!s.length) return; const n = remap(a, s, timeMap(o)); return n ? `${n} claves se juntaron` : undefined; },
  /** Pega una postura: pose = { hueso: { rotation, position, scale } }. Con «full» también pone a cero lo que la postura no mueve. */
  pose(j, o) {
    const a = need(j, o.id), t = at(o.time ?? 0); let p = o.pose; if (!p || typeof p !== 'object' || Array.isArray(p)) bad('Falta «pose»: { hueso: { rotation: [x, y, z] } }');
    if (o.mirror) p = mirrorBones(p);
    const names = new Map(Object.keys(p).map((n) => [n.toLowerCase(), n])); if (o.full) for (const n of Object.keys(a.bones ?? {})) if (!names.has(n.toLowerCase())) { names.set(n.toLowerCase(), n); p = { ...p, [n]: {} }; }
    let n = 0; const kept = new Set();
    for (const name of names.values()) for (const c of CHANNELS) { const v = p[name]?.[c], l = keysOf(boneInMaybe(a, name)?.[c]), has = l.length; if (l[0]?.fixed && l[0].post.some((x) => typeof x === 'string')) { kept.add(name); continue; } // una expresión no se pisa con una clave
      if (!v && !(o.full !== false && has)) continue; ANIM_OPS.keys(j, { id: o.id, bone: name, channel: c, keys: [[t, v ?? zero(c), o.ease ?? 'smooth']] }); n++; }
    const left = [...kept].join(', '); return left ? `Claves puestas: ${n}. Se mueven con una expresión y se quedan igual: ${left}` : `Claves puestas: ${n}`;
  },
  /** Deja la punta de una pata o una mano clavada en un sitio durante un tramo, aunque el cuerpo se mueva. */
  pin(j, o) {
    const a = need(j, o.id); let spot = Array.isArray(o.target) ? val(o.target) : null;
    const r = bakeChain(a, o, (t, tip) => (spot ??= o.ground ? [tip[0], +o.height || 0, tip[2]] : tip));
    const at0 = spot.map((x) => round(x, 2)).join(', '); return [`Sujeto en ${at0}.`, ...reach(r)].join(' ');
  },
  /** Ninguna de estas puntas baja del suelo. bones = huesos de los pies. */
  ground(j, o) {
    const a = need(j, o.id), l = (Array.isArray(o.bones) ? o.bones : [o.bone]).map(String), h = +o.height || 0; let n = 0, far = 0;
    for (const bone of l) { const r = bakeChain(a, { ...o, bone }, (t, tip) => (tip[1] < h - 0.01 ? [tip[0], h, tip[2]] : null)); if (r.moved) n++; far = Math.max(far, r.far); }
    return [n ? `Pies corregidos: ${n}.` : 'Ningún pie bajaba del suelo.', ...reach({ far })].join(' ');
  },
  /** Quita claves y canales que no cambian lo que se ve, también en curvas suaves. */
  optimize(j, o) {
    const a = need(j, o.id), names = o.bone !== undefined ? [String(o.bone)] : Object.keys(a.bones ?? {}), n = +a.animation_length || lengthOf(a); let was = 0, now = 0, worst = 0;
    for (const name of names) {
      const b = boneInMaybe(a, name); if (!b) continue;
      for (const c of CHANNELS) {
        const full = keysOf(b[c]); if (!full.length || full.some((k) => [...k.pre, ...k.post].some((x) => typeof x === 'string'))) continue;
        const tol = +o.tolerance || (c === 'rotation' ? 0.1 : 0.01); was += full.length;
        // Un canal entero en su valor de reposo no hace nada, salvo que la animación anule a las anteriores
        if (!a.override_previous_animation && full.every((k) => [k.pre, k.post].every((v) => v.every((x, i) => Math.abs(x - zero(c)[i]) < 1e-6)))) { delete b[c]; continue; }
        let l = full;
        if (!full[0].fixed && full.length > 2) {
          const grid = [...new Set([...full.flatMap((k, i) => { const q = full[i + 1]; return q ? [0, 1, 2, 3, 4, 5, 6, 7].map((u) => k.t + ((q.t - k.t) * u) / 8) : [k.t]; })])];
          const plain = full.every((k) => k.ease !== 'step' && same(k.pre, k.post));
          // En una curva suave las claves tienen que quedar a la misma distancia: primero se prueba a dejar una de cada varias
          if (plain && full.some((k) => k.ease === 'smooth')) for (let s = Math.min(8, full.length >> 1); s > 1; s--) { const less = full.filter((_, i) => i % s === 0 || i === full.length - 1), e = gap(full, less, grid); if (e <= tol) { l = less; worst = Math.max(worst, e); break; } }
          for (const k of l.slice(1, -1)) { const less = l.filter((x) => x !== k), i = l.indexOf(k); if (l[i - 1].ease === 'step' || k.ease === 'step' || !same(k.pre, k.post)) continue; const t0 = (l[i - 2] ?? l[0]).t, t1 = (l[i + 2] ?? l.at(-1)).t, e = gap(full, less, grid.filter((t) => t >= t0 && t <= t1)); if (e <= tol) { l = less; worst = Math.max(worst, e); } }
        }
        // Todas las claves iguales: basta un valor fijo si ocupa toda la duración
        if (l.length > 1 && l.every((k) => same(k.pre, l[0].post) && same(k.post, l[0].post))) l = [l[0]];
        now += l.length; if (l.length < full.length) store(b, c, l);
      }
      if (!Object.keys(b).length) for (const k of Object.keys(a.bones)) if (a.bones[k] === b) delete a.bones[k];
    }
    if (n && a.animation_length === undefined) a.animation_length = n;
    return `${was - now} claves menos; diferencia máxima ${round(worst, 3)}`;
  },
  /** Mueve sonidos, partículas o comandos a otro momento. */
  move_effect(j, o) {
    const a = need(j, o.id), k = { sound: 'sound_effects', particle: 'particle_effects', command: 'timeline' }[o.kind] ?? bad('kind debe ser sound, particle o command'), from = Object.keys(a[k] ?? {}).find((t) => near(parseFloat(t), +o.time)) ?? bad('No hay nada en ese momento'), to = Object.keys(a[k]).find((t) => near(parseFloat(t), +o.to)) ?? timeKey(at(o.to)); if (from === to) return;
    const l = [].concat(a[k][from], a[k][to] ?? []); delete a[k][from]; a[k][to] = l.length === 1 ? l[0] : l;
    a[k] = Object.fromEntries(Object.entries(a[k]).sort((x, y) => parseFloat(x[0]) - parseFloat(y[0]))); if (parseFloat(to) > (+a.animation_length || 0)) a.animation_length = parseFloat(to);
  },
  /** Trae una animación hecha para otro esqueleto. from = animación de origen; source = modelo de origen; geo = este modelo. */
  retarget(j, o) {
    const src = typeof o.from === 'string' ? j.animations[o.from] ?? bad(`No existe la animación «${o.from}»`) : o.from; if (!src || typeof src !== 'object') bad('Falta «from»: la animación de origen');
    if (!/^animation\.[\w.-]+$/.test(o.id ?? '')) bad('El identificador debe empezar por «animation.»'); if (j.animations[o.id] && !o.replace) bad(`Ya existe «${o.id}»`);
    const g = o.geo ?? bad('Falta el modelo'), rig = o.source ?? { bones: Object.keys(src.bones ?? {}).map((name) => ({ name })) }, map = { ...matchBones(rig, g), ...(o.map ?? {}) }, r = retarget(src, map, rig, g, { scale: o.scale });
    j.animations[o.id] = r.anim; const lost = r.lost.join(', '); return lost ? `Huesos traídos: ${r.used.length}; sin pareja: ${lost}` : `Huesos traídos: ${r.used.length}`;
  },
});
function boneInMaybe(a, name) { return a.bones?.[Object.keys(a.bones).find((k) => k.toLowerCase() === name.toLowerCase())]; }
