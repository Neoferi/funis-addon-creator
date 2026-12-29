/**
 * Condiciones de una interfaz: qué hace falta para ver o pulsar algo.
 * Se guardan en «need» (lista; se tienen que cumplir todas). El juego las vuelve a mirar justo antes de actuar.
 */
/** Marcador especial: el dinero del sistema de juego «Economía» en lugar de un scoreboard. */
export const ECONOMY = '@economia';
export const FAIL = { lock: 'Se ve, pero bloqueado', hide: 'No se ve' };
export const MISSION_STATES = { done: 'Hecha', active: 'En curso', none: 'Sin empezar' };
export const OPS = { is: 'es igual a', min: 'es al menos', max: 'es como mucho' };
/** Cada clase de condición: nombre y datos con su valor inicial. «take»: además de tenerlo, se gasta. */
export const NEEDS = {
  level: { label: 'Nivel del jugador', data: { min: 5, take: false } },
  score: { label: 'Dinero o marcador', data: { objective: 'monedas', min: 10, take: false } },
  item: { label: 'Tener un objeto', data: { item: 'minecraft:diamond', amount: 1, take: false } },
  tag: { label: 'Tener una etiqueta (tag)', data: { tag: '' } },
  mission: { label: 'Una misión', data: { mission: '', state: 'done' } },
  property: { label: 'Una propiedad guardada', data: { property: '', op: 'is', value: '' } },
  kills: { label: 'Criaturas vencidas', data: { entity: 'minecraft:zombie', amount: 1 } },
  count: { label: 'Jugadores con una etiqueta', data: { tag: '', op: 'max', amount: 4 } },
  operator: { label: 'Ser operador', data: {} },
  script: { label: 'Lo decide mi script', data: { name: '' } },
};
const ID = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;
/** Limpia una lista de condiciones. tools: { str, num } de ui.js. */
export function normalizeNeed(l, { str, num }) {
  if (l === undefined || l === null) return [];
  if (!Array.isArray(l)) throw new Error('«need» debe ser una lista de condiciones');
  if (l.length > 10) throw new Error('Una pieza admite hasta 10 condiciones');
  return l.map((n) => {
    if (!Object.hasOwn(NEEDS, n?.type ?? '')) throw new Error(`Condición desconocida: «${n?.type}». Hay: ${Object.keys(NEEDS).join(', ')}`);
    const r = { type: n.type };
    for (const [k, v] of Object.entries(NEEDS[n.type].data)) {
      if (typeof v === 'number') r[k] = Math.round(num(n[k], v, k === 'amount' && n.type !== 'count' ? 1 : 0, 1e9));
      else if (typeof v === 'boolean') { if (n[k] === true) r[k] = true; }
      else if (k === 'op') r.op = Object.hasOwn(OPS, n.op ?? '') ? n.op : v; else if (k === 'state') r.state = Object.hasOwn(MISSION_STATES, n.state ?? '') ? n.state : v;
      else r[k] = str(typeof n[k] === 'number' || typeof n[k] === 'boolean' ? String(n[k]) : n[k], v, 200).trim();
    }
    if (n.not === true && !r.take) r.not = true;
    return r;
  });
}
/** Lo que comparten las piezas con condiciones. Solo se guarda lo que se usa. */
export function normalizeGate(e, tools) {
  const need = normalizeNeed(e.need, tools), r = {};
  if (need.length) { r.need = need; r.fail = Object.hasOwn(FAIL, e.fail ?? '') ? e.fail : 'lock'; const t = tools.str(e.reason, '', 200).trim(); if (t) r.reason = t; }
  return r;
}
/** Una condición en pocas palabras, para la lista del editor. */
export function needText(n) {
  const not = n.not ? 'NO ' : '';
  return not + { level: () => `nivel ${n.min}`, score: () => `${n.min} de ${n.objective === ECONOMY ? 'dinero' : n.objective}`, item: () => `${n.amount} × ${n.item}`, tag: () => `tag ${n.tag || '…'}`, mission: () => `misión ${n.mission || '…'}`, property: () => `${n.property || '…'} ${{ is: '=', min: '≥', max: '≤' }[n.op]} ${n.value}`, kills: () => `${n.amount} × ${n.entity}`, count: () => `${{ is: '=', min: '≥', max: '≤' }[n.op]} ${n.amount} con ${n.tag || '…'}`, operator: () => 'operador', script: () => n.name || '…' }[n.type]() + (n.take ? ' −' : '');
}
/** Fallos que se notarían en el juego. */
export function needProblems(l, { systems = {} } = {}) {
  const out = [];
  for (const n of l ?? []) {
    if ((n.type === 'tag' || n.type === 'count') && !n.tag) out.push('falta la etiqueta de una condición.');
    if (n.type === 'property' && !n.property) out.push('falta el nombre de la propiedad de una condición.');
    if (n.type === 'script' && !n.name) out.push('falta el nombre de una condición de tu script.');
    if (n.type === 'mission' && !n.mission) out.push('falta el id de la misión de una condición.');
    if (n.type === 'mission' && systems.misiones === false) out.push('mira una misión, y el addon no tiene el sistema «Misiones».');
    if (n.type === 'score' && n.objective === ECONOMY && systems.economia === false) out.push('usa el dinero del sistema «Economía», que el addon no tiene.');
    if (n.type === 'item' && !ID.test(n.item)) out.push('el identificador del objeto de una condición no es válido.');
    if (n.type === 'kills' && !ID.test(n.entity)) out.push('el identificador de la criatura de una condición no es válido.');
  }
  return out;
}
/** Condiciones de ejemplo cumplidas o no, para la vista previa. */
export const sampleMeets = (l, open) => !l?.length || open;
