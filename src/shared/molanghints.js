/** Sugerencias de Molang para un campo suelto: qué se puede escribir donde está el cursor. Sin pantalla, para poder probarlo. */

const R = (what, n) => `Número al azar entre 0 y 1 (${n} de 4). ${what}`;
const EMITTER = 'No cambia mientras dura la vuelta del emisor.', PART = 'No cambia en toda la vida de la partícula.';
/** Variables que el juego da a las partículas (referencia oficial). */
export const PARTICLE_VARS = new Map([
  ['variable.particle_age', 'Segundos que lleva viva la partícula.'], ['variable.particle_lifetime', 'Segundos que va a vivir la partícula.'],
  ...[1, 2, 3, 4].map((n) => ['variable.particle_random_' + n, R(PART, n)]),
  ['variable.emitter_age', 'Segundos desde que empezó la vuelta del emisor.'], ['variable.emitter_lifetime', 'Segundos que dura la vuelta del emisor.'],
  ...[1, 2, 3, 4].map((n) => ['variable.emitter_random_' + n, R(EMITTER, n)]),
  ['variable.entity_scale', 'Tamaño de la criatura a la que va unido el efecto.'],
]);
/** Fórmulas hechas que resuelven lo más pedido en una partícula. */
export const RECIPES = [
  ['v.particle_age / v.particle_lifetime', 'Avance de la vida: 0 al nacer, 1 al morir.'],
  ['1 - v.particle_age / v.particle_lifetime', 'Lo que queda de vida: 1 al nacer, 0 al morir.'],
  ['math.sin(v.particle_age * 360)', 'Vaivén: una vuelta por segundo, entre -1 y 1.'],
  ['math.random(0.5, 1.5)', 'Un número al azar en ese intervalo.'],
  ['math.lerp(0.1, 0.4, v.particle_random_1)', 'Distinto en cada partícula y fijo durante su vida.'],
];
const SHORT = { variable: 'v', query: 'q', temp: 't', context: 'c' }, LONG = { v: 'variable', q: 'query', t: 'temp', c: 'context' };

/** Variables propias que un texto asigna o usa. */
export function ownVars(text) {
  const out = new Set();
  for (const m of String(text).matchAll(/\b(?:variable|v)\.([a-z_]\w*)/gi)) { const k = 'variable.' + m[1].toLowerCase(); if (!PARTICLE_VARS.has(k)) out.add(k); }
  return [...out].sort();
}

/**
 * @param {string} text lo escrito  @param {number} caret posición del cursor
 * @param {{library?:Map<string,{description?:string,min_args?:number,max_args?:number}>, own?:string[]}} from funciones y consultas instaladas, variables del archivo
 * @returns {{from:number,to:number,items:{label:string,insert:string,back:number,doc:string}[]}} back: cuántos caracteres retrocede el cursor al insertarlo
 */
export function hints(text, caret, { library = new Map(), own = [] } = {}) {
  const head = text.slice(0, caret), quotes = (head.match(/'/g) ?? []).length;
  if (quotes % 2) return { from: caret, to: caret, items: [] };
  const word = /[a-z_][\w.]*$/i.exec(head)?.[0] ?? '', from = caret - word.length, to = caret + (/^[\w.]*/.exec(text.slice(caret))?.[0].length ?? 0);
  if (!word && /[\w)\]]\s*$/.test(head)) return { from: caret, to: caret, items: [] }; // después de un valor va un operador
  const typed = word.toLowerCase(), dot = typed.indexOf('.'), root = dot < 0 ? '' : LONG[typed.slice(0, dot)] ?? typed.slice(0, dot), rest = dot < 0 ? typed : typed.slice(dot + 1), short = dot >= 0 && typed.slice(0, dot).length === 1;
  const all = [
    ...[...PARTICLE_VARS].map(([k, doc]) => ({ k, doc, w: 0 })), ...own.map((k) => ({ k, doc: 'Variable de este efecto.', w: 0 })),
    ...[...library].filter(([k]) => /^(math|query)\./.test(k)).map(([k, d]) => ({ k, doc: d.description ?? '', call: (d.max_args ?? d.min_args ?? 0) !== 0, w: k.startsWith('math.') ? 1 : 2 })),
  ];
  const score = ({ k, w }) => { const [r, ...n] = k.split('.'), name = n.join('.'); if (root) return r !== root ? -1 : !rest ? w : name.startsWith(rest) ? 0 : name.split('_').some((x) => x.startsWith(rest)) ? 1 : name.includes(rest) ? 2 : -1; if (!rest) return w; return r.startsWith(rest) || SHORT[r] === rest ? 3 + w : name.startsWith(rest) ? 1 + w : name.split('_').some((x) => x.startsWith(rest)) ? 4 + w : -1; };
  const items = all.map((x) => ({ ...x, s: score(x) })).filter((x) => x.s >= 0).sort((a, b) => a.s - b.s || (a.w - b.w)).slice(0, 40).map(({ k, doc, call }) => { const [r, ...n] = k.split('.'), label = (short || !root ? (SHORT[r] ?? r) : r) + '.' + n.join('.'); return { label, insert: label + (call ? '()' : ''), back: call ? 1 : 0, doc }; });
  if (!head.trim() && !text.slice(caret).trim()) items.unshift(...RECIPES.map(([label, doc]) => ({ label, insert: label, back: 0, doc })));
  return { from, to, items };
}
