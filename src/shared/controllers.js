/** Controladores de animación: lectura, cambios y simulación de sus estados. */
import { compileMolang } from './molang.js';

const bad = (m) => { throw new Error(m); };
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : null);
/** Lista de «nombre» o { nombre: condición } como pares [nombre, condición o null]. */
export const pairs = (l) => (Array.isArray(l) ? l : []).flatMap((x) => (typeof x === 'string' ? [[x, null]] : obj(x) ? Object.entries(x).slice(0, 1) : []));
export const unpair = (l) => l.map(([k, c]) => (c === null || c === '' ? k : { [k]: c }));
export const initialOf = (d) => { const s = Object.keys(obj(d?.states) ?? {}); return s.includes(d?.initial_state) ? d.initial_state : s.includes('default') ? 'default' : s[0]; };
const NAME = /^[\w.-]{1,80}$/;

/** Operaciones sobre la definición de un controlador. */
export const STATE_OPS = {
  add(d, { name }) { if (!NAME.test(name ?? '')) bad('Usa letras sin acentos, números, _ . y -'); d.states ??= {}; if (Object.hasOwn(d.states, name)) bad('Ya existe un estado con ese nombre'); d.states[name] = {}; if (Object.keys(d.states).length === 1) d.initial_state = name; },
  remove(d, { name }) { delete d.states?.[name]; for (const s of Object.values(d.states ?? {})) setList(s, 'transitions', pairs(s.transitions).filter(([k]) => k !== name).map(([k, c]) => ({ [k]: c ?? 1 }))); if (d.initial_state === name) d.initial_state = Object.keys(d.states)[0]; if (!d.initial_state) delete d.initial_state; },
  rename(d, { name, to }) {
    if (name === to) return;
    if (!NAME.test(to ?? '')) bad('Usa letras sin acentos, números, _ . y -');
    if (Object.hasOwn(d.states, to)) bad('Ya existe un estado con ese nombre');
    d.states = Object.fromEntries(Object.entries(d.states).map(([k, v]) => [k === name ? to : k, v]));
    for (const s of Object.values(d.states)) if (Array.isArray(s?.transitions)) s.transitions = pairs(s.transitions).map(([k, c]) => ({ [k === name ? to : k]: c ?? 1 }));
    if (d.initial_state === name || (!d.initial_state && name === 'default')) d.initial_state = to;
  },
  initial(d, { name }) { d.initial_state = name; },
  /** Cambia un campo del estado; null lo quita. */
  set(d, { name, key, value }) { const s = d.states?.[name] ?? bad('Ese estado ya no existe'); if (Array.isArray(value)) setList(s, key, value); else if (value === null || value === '' || value === false) delete s[key]; else s[key] = value; },
  link(d, { name, to, when }) { const s = d.states?.[name] ?? bad('Ese estado ya no existe'); if (!Object.hasOwn(d.states, to)) bad('Ese estado ya no existe'); s.transitions = [...pairs(s.transitions).map(([k, c]) => ({ [k]: c ?? 1 })), { [to]: when }]; },
};
function setList(s, key, l) { if (l.length) s[key] = l; else delete s[key]; }
/** Aplica un cambio sobre una copia. @returns la definición nueva */
export function editController(def, op, args) { const d = structuredClone(def); STATE_OPS[op](d, args); return d; }

/** Fallos que el juego no explica bien. */
export function checkController(d) {
  const out = [], st = obj(d?.states) ?? {}, names = Object.keys(st);
  if (!names.length) return ['El controlador no tiene estados.'];
  if (d.initial_state !== undefined && !names.includes(d.initial_state)) out.push(`El estado inicial «${d.initial_state}» no existe.`);
  if (d.initial_state === undefined && !names.includes('default')) out.push('Falta el estado inicial: sin él el juego busca uno que se llame «default».');
  const seen = new Set(), go = (n) => { if (seen.has(n) || !st[n]) return; seen.add(n); for (const [k] of pairs(st[n].transitions)) go(k); };
  go(initialOf(d));
  for (const [n, s] of Object.entries(st)) {
    for (const [k] of pairs(s?.transitions)) if (!names.includes(k)) out.push(`«${n}» pasa a «${k}», que no existe.`);
    if (!seen.has(n)) out.push(`Nunca se llega a «${n}».`);
  }
  return out;
}

/** Recorre los estados como el juego: una transición por paso como mucho, la primera cuya condición se cumple. */
export class StateRun {
  constructor(def) { this.def = def; this.states = obj(def?.states) ?? {}; this.start(); }
  start() { this.name = initialOf(this.def); this.time = 0; this.log = []; }
  step(dt, ctx) {
    this.time += dt;
    for (const [k, c] of pairs(this.states[this.name]?.transitions)) {
      if (!Object.hasOwn(this.states, k) || !(c === null || compileMolang(c)(ctx))) continue;
      const from = this.name;
      this.name = k; this.time = 0;
      this.log.push({ from, to: k, exit: this.states[from]?.on_exit ?? [], entry: this.states[k]?.on_entry ?? [] });
      if (this.log.length > 60) this.log.shift();
      return true;
    }
    return false;
  }
}
