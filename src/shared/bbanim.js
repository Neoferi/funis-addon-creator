/** Animaciones entre Bedrock y .bbmodel. Los números de rotación y posición son los mismos en los dos. */
import { keysOf, fromKeys, CHANNELS } from './anim.js';
import { bezierAt, fitLinear } from './curves.js';
import { round } from './geo.js';

const num = (x) => (typeof x === 'string' ? (x.trim() !== '' && Number.isFinite(+x) ? +x : x.trim() === '' ? 0 : x) : Number.isFinite(+x) ? +x : 0), str = (x) => String(x ?? ''), axes = (v) => ({ x: str(v[0]), y: str(v[1]), z: str(v[2]) });
const LOOP = { true: 'loop', hold_on_last_frame: 'hold' }, TIMES = ['anim_time_update', 'blend_weight', 'start_delay', 'loop_delay'], FX = { particle: 'particle_effects', sound: 'sound_effects', timeline: 'timeline' };

/** @param ids mapa de nombre de hueso (en minúsculas) a uuid del grupo. Devuelve { animations, lost } */
export function toBbAnimations(json, ids, uuid) {
  const out = [], lost = [];
  for (const [name, a] of Object.entries(json?.animations ?? {})) {
    const animators = {}, extra = Object.keys(a).filter((k) => !['loop', 'animation_length', 'bones', 'override_previous_animation', ...TIMES, ...Object.values(FX)].includes(k));
    if (extra.length) lost.push(`${name}: ${extra.join(', ')}`);
    for (const [bone, d] of Object.entries(a.bones ?? {})) {
      const id = ids.get(bone.toLowerCase()) ?? uuid(), keyframes = [];
      for (const c of CHANNELS) {
        const l = keysOf(d?.[c]);
        l.forEach((k, i) => {
          if (k.raw?.value && typeof k.raw.value === 'object' && k.raw.value.easing) lost.push(`${name}: curva «${k.raw.value.easing}» de ${bone}`);
          const step = l[i - 1]?.ease === 'step', two = !step && JSON.stringify(k.pre) !== JSON.stringify(k.post);
          keyframes.push({ channel: c, data_points: two ? [axes(k.pre), axes(k.post)] : [axes(k.post)], uuid: uuid(), time: k.t, color: -1, interpolation: k.ease === 'smooth' ? 'catmullrom' : k.ease === 'step' ? 'step' : 'linear' });
        });
      }
      const more = Object.keys(d ?? {}).filter((k) => !CHANNELS.includes(k)); if (more.length) lost.push(`${name}: ${bone}.${more.join(', ')}`);
      animators[id] = { name: bone, type: 'bone', keyframes };
    }
    const fx = [];
    for (const [ch, key] of Object.entries(FX)) for (const [t, v] of Object.entries(a[key] ?? {})) {
      const l = [].concat(v ?? []), time = parseFloat(t) || 0;
      if (ch === 'timeline') { fx.push({ channel: ch, data_points: [{ script: l.join('\n') }], uuid: uuid(), time, color: -1, interpolation: 'linear' }); continue; }
      if (l.some((x) => x?.bind_to_actor !== undefined)) lost.push(`${name}: bind_to_actor`);
      fx.push({ channel: ch, data_points: l.map((x) => ({ effect: str(x?.effect), locator: str(x?.locator), script: [].concat(x?.pre_effect_script ?? '').join('\n'), file: '' })), uuid: uuid(), time, color: -1, interpolation: 'linear' });
    }
    if (fx.length) animators.effects = { name: 'Effects', type: 'effects', keyframes: fx };
    out.push({ uuid: uuid(), name, loop: LOOP[a.loop] ?? 'once', override: a.override_previous_animation === true, length: +a.animation_length || Math.max(0, ...Object.values(animators).flatMap((x) => x.keyframes.map((k) => k.time))), snapping: 24, selected: false, ...Object.fromEntries(TIMES.map((k) => [k, str(a[k])])), animators });
  }
  return { animations: out, lost };
}

/** @returns {{ json: object, notes: string[] }} notes dice qué se ha convertido y qué se pierde. */
export function fromBbAnimations(list, { error = 0.1 } = {}) {
  const animations = {}, notes = []; let bez = 0, worst = 0;
  for (const a of Array.isArray(list) ? list : []) {
    if (!a || typeof a !== 'object') continue;
    let name = String(a.name ?? 'animacion').replace(/[^\w.-]/g, '_'); if (!name.startsWith('animation.')) name = 'animation.' + name;
    for (let i = 2, n = name; animations[name]; i++) name = `${n}_${i}`;
    const o = animations[name] = {};
    if (a.loop === 'loop' || a.loop === true) o.loop = true; else if (a.loop === 'hold') o.loop = 'hold_on_last_frame';
    if (+a.length > 0) o.animation_length = round(+a.length, 4);
    if (a.override) o.override_previous_animation = true;
    for (const k of TIMES) if (a[k] !== undefined && a[k] !== '') o[k] = num(a[k]);
    for (const q of Object.values(a.animators ?? {})) {
      const kf = Array.isArray(q?.keyframes) ? q.keyframes : [];
      if (q?.type === 'effects') {
        for (const k of kf) {
          const key = FX[k.channel], t = round(+k.time || 0, 4), at = Number.isInteger(t) ? t + '.0' : String(t); if (!key) continue;
          const dp = (Array.isArray(k.data_points) ? k.data_points : []).filter(Boolean);
          if (k.channel === 'timeline') { const l = dp.flatMap((x) => String(x.script ?? '').split('\n')).map((x) => x.trim()).filter(Boolean); if (l.length) (o[key] ??= {})[at] = l.length > 1 ? l : l[0]; continue; }
          const l = dp.filter((x) => x.effect).map((x) => ({ effect: String(x.effect), ...(x.locator ? { locator: String(x.locator) } : {}), ...(x.script ? { pre_effect_script: String(x.script) } : {}) }));
          if (l.length) (o[key] ??= {})[at] = l.length > 1 ? l : l[0];
        }
        continue;
      }
      if (q?.type && q.type !== 'bone') { notes.push(`${name}: «${q.name ?? '?'}» no es un hueso (${q.type})`); continue; }
      const bone = String(q?.name ?? ''); if (!bone) continue;
      const b = {};
      for (const c of CHANNELS) {
        const l = kf.filter((k) => k.channel === c).sort((x, y) => x.time - y.time); if (!l.length) continue;
        const val = (p) => [num(p?.x), num(p?.y), num(p?.z)], keys = [];
        l.forEach((k, i) => {
          const dp = Array.isArray(k.data_points) && k.data_points.length ? k.data_points : [{}], pre = val(dp[0]), post = val(dp[1] ?? dp[0]), n = l[i + 1];
          keys.push({ t: round(+k.time || 0, 4), pre, post, ease: k.interpolation === 'catmullrom' ? 'smooth' : k.interpolation === 'step' && n ? 'step' : 'linear' });
          if (n && (k.interpolation === 'bezier' || n.interpolation === 'bezier')) {
            const to = val((n.data_points ?? [{}])[0]);
            if ([...post, ...to].some((x) => typeof x === 'string')) { notes.push(`${name}: una curva Bézier con expresiones en «${bone}» pasa a lineal`); return; }
            const hand = (q2, side) => [0, 1, 2].map((ax) => (q2.interpolation === 'bezier' ? [+q2[`bezier_${side}_time`]?.[ax] || 0, +q2[`bezier_${side}_value`]?.[ax] || 0] : [0, 0])), A = hand(k, 'right'), B = hand(n, 'left');
            const f = (t) => [0, 1, 2].map((ax) => bezierAt(k.time, post[ax], A[ax], B[ax], n.time, to[ax], t)), r = fitLinear(f, k.time, n.time, { error: c === 'scale' ? 0.005 : error });
            bez++; worst = Math.max(worst, r.error); keys.at(-1).ease = 'linear';
            for (const [t, v] of r.keys.slice(1, -1)) keys.push({ t, pre: v, post: v, ease: 'linear' });
          }
        });
        // Dos claves en el mismo instante: vale la última, como en Blockbench
        const one = [...new Map(keys.map((k) => [k.t, k])).values()];
        b[c] = one.length === 1 && one[0].t === 0 && one[0].ease === 'linear' && JSON.stringify(one[0].pre) === JSON.stringify(one[0].post) ? one[0].post : fromKeys(one);
      }
      if (Object.keys(b).length) (o.bones ??= {})[bone] = b;
    }
  }
  if (bez) notes.push(`${bez} tramos con curva Bézier pasan a claves normales (error máximo ${round(worst, 3)})`);
  return { json: { format_version: '1.8.0', animations }, notes };
}
