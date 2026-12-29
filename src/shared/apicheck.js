/**
 * Lo que la documentación oficial dice de cada función y TypeScript no avisa: versiones, permisos de los
 * «before events», lo que aún no existe al cargar y el trabajo que se hace en cada tick.
 */
import { parse } from 'acorn';
import { API } from './apihistory.js';
import { compare, modulesOf } from './apiversion.js';
import { targets } from './project.js';

const FN = new Set(['FunctionExpression', 'ArrowFunctionExpression', 'FunctionDeclaration']), DELAY = /^(run|runTimeout|runInterval|runJob|then|catch|finally)$/;
/** Nombres que también tienen las listas y mapas de JavaScript: no se puede afirmar nada. */
const COMMON = new Set(['at', 'clear', 'delete', 'pop', 'push', 'next', 'close', 'stop', 'place', 'take', 'exists', 'release', 'pause', 'resume', 'show', 'getData', 'setData', 'image']);
const DENY = new Set(API.server.deny.filter((x) => !COMMON.has(x))), FIXED = new Set(API.server.fixed), SHOW = new Set(['show']);
const kids = (n) => Object.entries(n).flatMap(([k, v]) => (k === 'type' || k === 'loc' ? [] : Array.isArray(v) ? v : [v])).filter((x) => x && typeof x.type === 'string');
const open = (n) => { while (n?.type === 'ChainExpression' || n?.type === 'AwaitExpression') n = n.expression ?? n.argument; return n; };
const prop = (n) => (n?.type === 'MemberExpression' ? n.property.name ?? n.property.value : undefined);
const callName = (n) => (n.type === 'CallExpression' ? prop(open(n.callee)) : undefined);
/** Nombre del que cuelga una expresión: player.getComponent('x').container → player */
const root = (n) => { for (n = open(n); n;) { if (n.type === 'Identifier') return n.name; n = open(n.type === 'MemberExpression' ? n.object : n.type === 'CallExpression' ? n.callee : n.type === 'LogicalExpression' ? n.left : null); } return null; };
const names = (p) => (!p ? [] : p.type === 'Identifier' ? [p.name] : p.type === 'ObjectPattern' ? p.properties.flatMap((x) => names(x.value ?? x.argument)) : p.type === 'ArrayPattern' ? p.elements.flatMap(names) : p.type === 'AssignmentPattern' ? names(p.left) : p.type === 'RestElement' ? names(p.argument) : []);
const subscribed = (n) => (callName(n) === 'subscribe' ? open(open(n.callee).object) : null);
const eventOf = (e) => (e?.type === 'MemberExpression' && /^(before|after)Events$/.test(prop(open(e.object)) ?? '') ? { when: prop(open(e.object)), name: prop(e), from: root(e) } : null);

function read(code) { try { return parse(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowHashBang: true }); } catch { return null; } }

/**
 * Permisos y orden de carga. server: versión de @minecraft/server que pide el manifest.
 * @returns {{ line: number, severity: 'error' | 'warning' | 'info', message: string }[]}
 */
export function privilegeCheck(code, server) {
  const tree = read(code), out = [], seen = new Set();
  if (!tree) return out;
  const add = (n, severity, message) => { const k = n.loc.start.line + message; if (!seen.has(k)) { seen.add(k); out.push({ line: n.loc.start.line, severity, message }); } };
  const named = new Map();
  (function collect(n) { if (n.type === 'FunctionDeclaration' && n.id) named.set(n.id.name, n); if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && FN.has(n.init?.type)) named.set(n.id.name, n.init); kids(n).forEach(collect); })(tree);
  const fnOf = (a) => (FN.has(a?.type) ? a : a?.type === 'Identifier' ? named.get(a.name) : null);

  /** Recorre lo que se ejecuta dentro del aviso, sin entrar en lo que queda para después. */
  function inside(fn, from, where, depth = 0, done = new Set()) {
    if (!fn || depth > 3 || done.has(fn) || fn.async) return;
    done.add(fn);
    const mine = new Set(from);
    const go = (n) => {
      if (n.type === 'VariableDeclarator' && n.init && mine.has(root(n.init))) names(n.id).forEach((x) => mine.add(x));
      if (n.type === 'ForOfStatement' && mine.has(root(n.right))) names(n.left.declarations?.[0]?.id ?? n.left).forEach((x) => mine.add(x));
      if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression' && FIXED.has(prop(n.left)) && mine.has(root(n.left.object))) add(n, 'error', `En ${where} no se puede cambiar «${prop(n.left)}»: hazlo dentro de system.run(() => { … }).`);
      const c = callName(n);
      if (c && (DENY.has(c) || SHOW.has(c)) && (mine.has(root(open(n.callee).object)) || (SHOW.has(c) && n.arguments.some((a) => mine.has(root(a)))))) add(n, 'error', `En ${where} no se puede usar «${c}»: ponlo dentro de system.run(() => { … }) para que se haga en el tick siguiente.`);
      // Una función propia que recibe datos del aviso corre con los mismos límites
      if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && named.has(n.callee.name)) { const f = named.get(n.callee.name), pass = f.params.flatMap((p, i) => (n.arguments[i] && mine.has(root(n.arguments[i])) ? names(p) : [])); inside(f, [...pass, 'world'], where, depth + 1, done); }
      for (const k of kids(n)) { if (FN.has(k.type)) { if (n.type === 'CallExpression' && n.arguments.includes(k) && !DELAY.test(c ?? '')) { if (mine.has(root(open(n.callee).object))) k.params.flatMap(names).forEach((x) => mine.add(x)); go(k.body); } continue; } go(k); }
    };
    go(fn.body);
  }
  const modern = !server || compare(server, '2.0.0') >= 0, early = new Set(API.server.early.world);
  (function walk(n, top) {
    const ev = eventOf(subscribed(n)), f = ev && fnOf(n.arguments[0]);
    if (ev?.when === 'beforeEvents' && f) { if (ev.name === 'startup') { if (modern) loading(f.body); } else inside(f, [...f.params.flatMap(names), 'world'], `beforeEvents.${ev.name}`); }
    // La función de un comando también corre con permisos limitados
    if (callName(n) === 'registerCommand') { const g = fnOf(n.arguments[1]); if (g) inside(g, [...g.params.flatMap(names), 'world'], 'la función de un comando'); }
    if (top && modern) early1(n);
    for (const k of kids(n)) walk(k, top && !FN.has(k.type) && k.type !== 'ClassBody');
  })(tree, true);
  function early1(n) {
    const c = callName(n), obj = c && open(open(n.callee).object);
    if (c && obj?.type === 'Identifier' && obj.name === 'world' && !early.has(c) && !named.has('world')) add(n, 'error', `«world.${c}» aún no se puede usar al cargar el script. Úsalo dentro de world.afterEvents.worldLoad.subscribe(() => { … }).`);
    else if (c && obj?.type === 'MemberExpression' && root(obj) === 'world' && /^(scoreboard|structureManager|gameRules|tickingAreaManager)$/.test(prop(obj))) add(n, 'error', `«world.${prop(obj)}» aún no se puede usar al cargar el script. Úsalo dentro de world.afterEvents.worldLoad.subscribe(() => { … }).`);
  }
  function loading(body) { (function go(n) { early1(n); for (const k of kids(n)) if (!FN.has(k.type)) go(k); })(body); }
  return out.sort((a, b) => a.line - b.line);
}

/** Qué usar en lugar de lo que ya no está. */
const INSTEAD = {
  runCommandAsync: 'usa runCommand', worldInitialize: 'usa worldLoad, o system.beforeEvents.startup para registrar componentes', itemUseOn: 'usa playerInteractWithBlock', resetHudElements: 'usa resetHudElementsVisibility',
  adventure: 'escribe GameMode.Adventure', creative: 'escribe GameMode.Creative', spectator: 'escribe GameMode.Spectator', survival: 'escribe GameMode.Survival', onPlayerDestroy: 'usa onPlayerBreak', cameraEnabled: 'usa setPermissionCategory', movementEnabled: 'usa setPermissionCategory', MinecraftDimensionTypes: "escribe el nombre: 'overworld', 'nether' o 'the_end'", dehydration: 'ya no hay ese daño',
  playSound: 'usa dimension.playSound', suicide: 'usa EntityDamageCause.selfDestruct',
};
const at = (map, key) => { for (const [v, l] of Object.entries(map)) if (l.includes(key)) return v; return null; };
const since = new Map(), gone = new Map(), betas = new Map();
for (const m of ['server', 'ui']) { for (const [map, to] of [[API[m].since, since], [API[m].gone, gone]]) for (const [v, l] of Object.entries(map)) for (const k of l) to.set(k, { v, m }); for (const k of API[m].beta) betas.set(k, { m }); }
const gameOf = (m, v) => targets().filter((t) => t[m] === v).at(-1)?.v;
const PKG = { server: '@minecraft/server', ui: '@minecraft/server-ui' };
/**
 * Explica un fallo de TypeScript cuando la causa es la versión. want: { server, ui } del manifest.
 * @returns {string | null}
 */
export function explainVersion(message, want) {
  if (/^Property/.test(message)) { // lo heredado: Player → Entity
    const c = /on type '(?:typeof )?(\w+)/.exec(message)?.[1], n = /^Property '(\w+)'/.exec(message)[1];
    if (c && ![gone, since, betas].some((m) => m.has(`${c}.${n}`))) { const u = API.server.up[c] ?? API.ui.up[c]; if (u) return explainVersion(`Property '${n}' does not exist on type '${u}'.`, want); }
  }
  const p = /Property '(\w+)' does not exist on type '(?:typeof )?(\w+)/.exec(message), e = /has no exported member (?:named )?'(\w+)'/.exec(message), key = p ? `${p[2]}.${p[1]}` : e?.[1];
  if (!key) return null;
  const name = p ? p[1] : key, old = gone.get(key) ?? (p && gone.get(p[2])), v = want[(old ?? since.get(key) ?? betas.get(key))?.m] ?? want.server;
  if (old && v && compare(v, old.v) >= 0) return `«${name}» se quitó en ${PKG[old.m]} ${old.v}${INSTEAD[name] ? `: ${INSTEAD[name]}` : ''}.`;
  const fresh = since.get(key) ?? (p && since.get(p[2]));
  if (fresh && v && compare(v, fresh.v) < 0) return `«${name}» existe desde ${PKG[fresh.m]} ${fresh.v}${gameOf(fresh.m, fresh.v) ? ` (Minecraft ${gameOf(fresh.m, fresh.v)})` : ''} y el manifest pide la ${v}.`;
  if (betas.has(key) || (p && betas.has(p[2]))) return `«${name}» solo está en la versión beta de ${PKG[(betas.get(key) ?? betas.get(p[2])).m]}. Con ella el addon necesita el experimento «API beta».`;
  return null;
}
export const wantOf = (manifest) => { const m = modulesOf(manifest); return { server: m.server, ui: m['server-ui'] }; };
export const sinceOf = (key) => since.get(key) ?? null, goneIn = (key) => at(API.server.gone, key);

/** Sucesos que ocurren muchas veces por segundo: oírlos desde muchos sitios sale caro. */
const BUSY = /^(entityHurt|entityHitEntity|entityHitBlock|entitySpawn|entityLoad|entityRemove|playerBreakBlock|playerPlaceBlock|itemUse|playerInteractWithBlock|dataDrivenEntityTrigger|projectileHitBlock|projectileHitEntity|entityHealthChanged|playerSwingStart|playerInventoryItemChange)$/;
/** Tareas repetidas y avisos de un script. */
export function workOf(code) {
  const tree = read(code), out = { intervals: [], events: [] };
  if (!tree) return out;
  const consts = new Map();
  (function go(n) {
    if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && typeof n.init?.value === 'number') consts.set(n.id.name, n.init.value);
    if (callName(n) === 'runInterval') { const a = n.arguments[1]; out.intervals.push({ line: n.loc.start.line, every: !a ? 1 : typeof a.value === 'number' ? Math.max(1, a.value) : consts.get(a.name) ?? null }); }
    const ev = eventOf(subscribed(n)); if (ev) out.events.push({ line: n.loc.start.line, name: ev.name, when: ev.when });
    kids(n).forEach(go);
  })(tree);
  return out;
}
/**
 * Resumen de todo el addon. sources: ruta → JavaScript.
 * @returns {{ text: string, tasks: { rel: string, line: number, every: number | null }[], problems: { rel: string, line: number, severity: 'info', message: string }[] }}
 */
export function workload(sources) {
  const tasks = [], by = new Map(), problems = [];
  for (const [rel, code] of sources) { const w = workOf(code); tasks.push(...w.intervals.map((x) => ({ rel, ...x }))); for (const e of w.events) if (BUSY.test(e.name)) { const k = e.when + '.' + e.name; if (!by.has(k)) by.set(k, []); by.get(k).push({ rel, line: e.line }); } }
  for (const [k, l] of by) if (l.length >= 6) problems.push({ ...l.at(-1), severity: 'info', message: `«${k}» se escucha en ${l.length} sitios y cada uno se ejecuta siempre. Júntalos en uno que reparta según el objeto, la criatura o el bloque.` });
  const each = tasks.filter((t) => t.every !== null && t.every <= 2);
  if (each.length >= 6) problems.push({ rel: each.at(-1).rel, line: each.at(-1).line, severity: 'info', message: `Hay ${each.length} tareas que se repiten en cada tick. Júntalas en una o repártelas cada 10 o 20 ticks.` });
  const perSecond = tasks.reduce((n, t) => n + (t.every ? 20 / t.every : 0), 0);
  return { tasks, problems, text: tasks.length ? `Tareas repetidas: ${tasks.length}. Ejecuciones por segundo: ${perSecond < 1 ? 'menos de 1' : Math.round(perSecond)}. En cada tick: ${each.length}.` : 'Sin tareas repetidas.' };
}
