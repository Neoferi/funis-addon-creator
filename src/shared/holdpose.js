/** Postura de un objeto en la mano (o puesto): qué animación la decide y cómo guardar un cambio en ella. */
import { compileMolang, MolangContext } from './molang.js';
import { round } from './geo.js';
import { CHANNELS } from './anim.js';

const bad = (m) => { throw new Error(m); };
export const SLOTS = ['main_hand', 'off_hand', 'head', 'chest', 'legs', 'feet'];
const descOf = (j) => j?.['minecraft:attachable']?.description ?? bad('El archivo no es un attachable');

/** Animaciones del attachable y si se ven en esa vista: [{ key, id, on, when }]. */
export function clipsOf(att, { first, slot }) {
  const d = descOf(att), ctx = new MolangContext({ item_slot_to_bone_name: () => '' }); ctx.vars = new Map([['context.is_first_person', +first], ['context.item_slot', slot]]);
  const list = Array.isArray(d.scripts?.animate) ? d.scripts.animate : [], on = new Map();
  for (const x of list) { const [k, c] = typeof x === 'string' ? [x, 1] : Object.entries(x ?? {})[0] ?? []; if (!k) continue; let v = 0; try { v = +compileMolang(c)(ctx) || 0; } catch { /* condición rota */ } on.set(k, { on: v !== 0, when: c === 1 ? '' : String(c) }); }
  return Object.entries(d.animations ?? {}).filter(([, id]) => typeof id === 'string').map(([key, id]) => ({ key, id, on: false, when: null, ...on.get(key) }));
}
const cond = (first, slot, both) => `context.is_first_person == ${first ? '1.0' : '0.0'}` + (both ? '' : ` && context.item_slot == '${slot}'`);
/** Crea la animación que falta para esa vista y la enlaza. Cambia att y anims. Devuelve su identificador. */
export function addHold(att, anims, { first, slot, bone, from = null, both = true }) {
  const d = descOf(att), short = String(d.identifier ?? 'objeto').split(':').pop().replace(/\W/g, '_'), base = `hold_${first ? 'first' : 'third'}_person${both ? '' : '_' + slot}`;
  let id = `animation.${short}.${base}`, key = base; anims.animations ??= {};
  for (let i = 2; anims.animations[id]; i++) id = `animation.${short}.${base}_${i}`;
  d.animations ??= {}; for (let i = 2; d.animations[key]; i++) key = `${base}_${i}`;
  anims.animations[id] = from ? structuredClone(from) : { loop: true, bones: { [bone]: { rotation: [0, 0, 0], position: [0, 0, 0] } } };
  d.animations[key] = id; ((d.scripts ??= {}).animate ??= []).push({ [key]: cond(first, slot, both) });
  return id;
}
/** Da a una mano su propia postura: la animación que compartía deja de valer para ella y se crea una copia. */
export function splitSlot(att, anims, { key, first, slot, mirror = true }) {
  const d = descOf(att), id = d.animations?.[key], src = anims.animations?.[id] ?? bad('La postura compartida no está en este archivo de animaciones'), i = (d.scripts?.animate ?? []).findIndex((x) => x === key || (x && Object.hasOwn(x, key)));
  if (i < 0) bad('El attachable no reproduce esa animación');
  const old = d.scripts.animate[i], was = typeof old === 'string' ? '' : String(old[key]);
  d.scripts.animate[i] = { [key]: `${was ? `(${was}) && ` : ''}context.item_slot != '${slot}'` };
  return addHold(att, anims, { first, slot, both: false, from: mirror ? mirrorPose(src) : src });
}
const neg = (x) => (typeof x === 'string' ? `-(${x})` : round(-x));
/** La misma postura vista en un espejo, para la otra mano. Conserva claves y expresiones. */
export function mirrorPose(a) {
  const n = structuredClone(a), flip = { rotation: (v) => [v[0], neg(v[1]), neg(v[2])], position: (v) => [neg(v[0]), v[1], v[2]] }, three = (v) => (Array.isArray(v) ? v : [v, v, v]);
  for (const b of Object.values(n.bones ?? {})) for (const c of ['rotation', 'position']) if (b?.[c] !== undefined) b[c] = each(b[c], (v) => flip[c](three(v)));
  return n;
}
/** Aplica f a todos los valores de un canal, tenga la forma que tenga. */
function each(ch, f) {
  if (Array.isArray(ch) || typeof ch !== 'object' || ch === null) return f(ch);
  const val = (v) => { if (v && typeof v === 'object' && !Array.isArray(v)) { const o = { ...v }; for (const k of ['pre', 'post', 'vector']) if (o[k] !== undefined) o[k] = val(o[k]); return o; } return f(v); };
  if (ch.vector !== undefined) return val(ch);
  return Object.fromEntries(Object.entries(ch).map(([t, v]) => [t, Number.isFinite(parseFloat(t)) ? val(v) : v]));
}
/** Suma un cambio a la postura de un hueso. delta: { rotation, position } se suman y { scale } multiplica. Las expresiones se respetan. */
export function shiftPose(anims, id, bone, delta) {
  const a = anims.animations?.[id] ?? bad(`No existe «${id}» en el archivo`), k = Object.keys(a.bones ??= {}).find((x) => x.toLowerCase() === bone.toLowerCase()) ?? bone, b = a.bones[k] ??= {};
  for (const c of CHANNELS) {
    const d = delta[c]; if (!d || d.every((x) => Math.abs(x - (c === 'scale' ? 1 : 0)) < 1e-4)) continue;
    const mix = (x, i) => (typeof x === 'string' && !Number.isFinite(+x) ? (c === 'scale' ? (Math.abs(d[i] - 1) < 1e-4 ? x : `(${x}) * ${round(d[i], 3)}`) : Math.abs(d[i]) < 1e-4 ? x : `(${x}) ${d[i] < 0 ? '-' : '+'} ${round(Math.abs(d[i]), 3)}`) : round(c === 'scale' ? +x * d[i] : +x + d[i], 3));
    b[c] = each(b[c] ?? (c === 'scale' ? [1, 1, 1] : [0, 0, 0]), (v) => (Array.isArray(v) ? v : [v, v, v]).map(mix));
  }
}
/** Valor fijo de un canal, o null si tiene claves o expresiones. */
export function fixedOf(anims, id, bone, c) { const bs = anims?.animations?.[id]?.bones ?? {}, b = bs[Object.keys(bs).find((x) => x.toLowerCase() === bone.toLowerCase())], v = b?.[c]; if (v === undefined) return c === 'scale' ? [1, 1, 1] : [0, 0, 0]; const l = Array.isArray(v) ? v : typeof v === 'object' ? null : [v, v, v]; return l?.length === 3 && l.every((x) => Number.isFinite(+x)) ? l.map(Number) : null; }
