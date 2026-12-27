/**
 * Avisos de rendimiento de los scripts: lo que se repite en cada tick y los bucles que congelan el juego.
 * Solo mira lo que se puede afirmar leyendo el código; ante la duda, calla.
 */
import { parse } from 'acorn';

const FN = new Set(['FunctionExpression', 'ArrowFunctionExpression', 'FunctionDeclaration']);
const LOOP = new Set(['ForStatement', 'WhileStatement', 'DoWhileStatement', 'ForOfStatement', 'ForInStatement']);
/** Un tick dura 50 ms: hasta aquí se considera «en cada tick». */
const FAST = 4;
/** Opciones que acotan una búsqueda de entidades. */
const NARROW = /^(location|maxDistance|volume|closest|farthest|type|families|tags|name|scoreOptions|propertyOptions)$/;
const BLOCKS = new Set(['getBlock', 'setType', 'setPermutation', 'setBlockType', 'setBlockPermutation']);

const kids = (n) => Object.entries(n).flatMap(([k, v]) => (k === 'type' ? [] : Array.isArray(v) ? v : [v])).filter((x) => x && typeof x.type === 'string');
const prop = (n) => (n?.type === 'MemberExpression' ? n.property.name ?? n.property.value : undefined);
const called = (n) => (n.type === 'CallExpression' ? prop(n.callee.type === 'ChainExpression' ? n.callee.expression : n.callee) : undefined);
const always = (t) => !t || (t.type === 'Literal' && !!t.value);
/** ¿Se espacia con el contador de ticks o con un resto? (tick % 20 === 0) */
const spaced = (t) => { let hit = false; const go = (n) => { if (n.type === 'BinaryExpression' && n.operator === '%') hit = true; else kids(n).forEach(go); }; if (t) go(t); return hit; };
/** ¿El bucle puede terminar o ceder el paso? No entra en otras funciones. */
function leaves(body) {
  let out = false;
  const go = (n, inner) => {
    if (out || FN.has(n.type)) return;
    if (['ReturnStatement', 'ThrowStatement', 'AwaitExpression', 'YieldExpression'].includes(n.type) || (n.type === 'BreakStatement' && (!inner || n.label))) { out = true; return; }
    const deeper = inner || LOOP.has(n.type) || n.type === 'SwitchStatement';
    kids(n).forEach((k) => go(k, deeper));
  };
  go(body, false);
  return out;
}

/** @returns {{line:number, severity:'error'|'warning', message:string}[]} vacío si el código no se puede leer */
export function perfCheck(code) {
  let tree;
  try { tree = parse(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowHashBang: true }); } catch { return []; }
  const out = [], seen = new Set(), named = new Map();
  const add = (n, severity, message) => { const k = n.loc.start.line + message; if (!seen.has(k)) { seen.add(k); out.push({ line: n.loc.start.line, severity, message }); } };
  const canStop = /\b(unsubscribe|clearRun|clearJob)\b/.test(code);
  (function collect(n) { if (n.type === 'FunctionDeclaration' && n.id) named.set(n.id.name, n); if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && FN.has(n.init?.type)) named.set(n.id.name, n.init); kids(n).forEach(collect); })(tree);
  const fnOf = (a) => (FN.has(a?.type) ? a : a?.type === 'Identifier' ? named.get(a.name) : null);
  const isInterval = (n) => called(n) === 'runInterval';
  const isSubscribe = (n) => called(n) === 'subscribe' && /^(after|before)Events$/.test(prop(n.callee.object?.object) ?? '');

  /** Lo que se ejecuta sí o sí en cada vuelta de un intervalo rápido. */
  function tick(fn) {
    const body = fn.body.type === 'BlockStatement' ? fn.body.body : [fn.body];
    // «if (tick % 20) return;» al principio ya lo espacia
    if (body.some((s) => s.type === 'IfStatement' && spaced(s.test))) return;
    const go = (n) => {
      if (FN.has(n.type) || n.type === 'IfStatement' || n.type === 'ConditionalExpression' || n.type === 'LogicalExpression' || n.type === 'TryStatement' && false) return;
      const c = called(n);
      if (c === 'getEntities') {
        const o = n.arguments[0];
        if (!o || (o.type === 'ObjectExpression' && !o.properties.some((p) => p.type === 'SpreadElement' || NARROW.test(p.key?.name ?? p.key?.value ?? '')))) add(n, 'warning', 'Recorre todas las entidades en cada tick. Acota la búsqueda (location y maxDistance, o type) o hazlo cada 10 o 20 ticks.');
      } else if (c === 'runCommand' || c === 'runCommandAsync') add(n, 'warning', 'Ejecuta un comando en cada tick. Usa la función equivalente de la API o hazlo cada 10 o 20 ticks.');
      else if (c === 'setDynamicProperty' || c === 'setDynamicProperties') add(n, 'warning', 'Guarda datos en el mundo en cada tick. Guárdalos solo cuando cambien o cada varios segundos.');
      else if (n.type === 'CallExpression' && n.callee.object?.name === 'console') add(n, 'warning', 'Escribe en el registro en cada tick: lo llena y frena el juego.');
      // Lo que se hace con cada elemento de una lista también ocurre en cada tick
      if (c === 'forEach' && FN.has(n.arguments[0]?.type)) go(n.arguments[0].body);
      kids(n).forEach(go);
    };
    body.forEach(go);
  }

  /** depth: bucles seguidos · repeat: función que se repite · gen: generador o asíncrona, que puede ceder el paso */
  (function walk(n, depth, repeat, gen) {
    if (isInterval(n)) {
      if (repeat === 'interval' && !canStop) add(n, 'warning', 'Crea otro intervalo cada vez que se repite este: se acumulan sin parar. Ponlo fuera o páralo con system.clearRun.');
      const f = fnOf(n.arguments[0]), every = n.arguments[1];
      if (f && (!every || (every.type === 'Literal' && typeof every.value === 'number' && every.value <= FAST))) tick(f);
    }
    if (isSubscribe(n) && repeat && !canStop) add(n, 'warning', 'Se suscribe otra vez cada vez que esto se ejecuta: el aviso se repetirá más y más. Suscríbete una sola vez, fuera de esta función.');
    if (['WhileStatement', 'DoWhileStatement', 'ForStatement'].includes(n.type) && always(n.test) && !leaves(n.body)) add(n, 'error', 'Este bucle no termina nunca: el juego se congela y cierra los scripts. Usa system.runInterval o system.runJob.');
    const deep = LOOP.has(n.type) ? depth + 1 : depth;
    if (deep >= 3 && !gen && BLOCKS.has(called(n))) add(n, 'warning', 'Cambia o lee bloques en tres bucles seguidos y puede congelar el juego. Usa fillBlocks, o repártelo con system.runJob.');
    for (const k of kids(n)) {
      if (!FN.has(k.type)) { walk(k, deep, repeat, gen); continue; }
      const mine = n.type === 'CallExpression' && n.arguments.includes(k), next = mine && isInterval(n) ? 'interval' : mine && isSubscribe(n) ? 'event' : mine && /^(forEach|map|run|runTimeout)$/.test(called(n) ?? '') ? repeat : null;
      walk(k, 0, next, k.generator || k.async);
    }
  })(tree, 0, null, false);
  return out.sort((a, b) => a.line - b.line);
}
