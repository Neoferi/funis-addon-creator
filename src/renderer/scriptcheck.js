/** Revisión de los scripts del proyecto, para el panel de problemas y para las herramientas. */
import { api, state } from './core.js';
import { projectModules, scriptText, setScriptOptions } from './lang.js';
import { diagnose, compile, prefs } from './code.js';
import { SCRIPT, checkAll, isGenerated, isSource, toTs, replacedLater } from '../shared/scripts.js';
import { checkVersions, modulesOf } from '../shared/apiversion.js';
import { perfCheck } from '../shared/perf.js';
import { privilegeCheck, explainVersion, wantOf, workload } from '../shared/apicheck.js';

export async function perfOf(id, rel, text) {
  const { server } = wantOf(projectModules.manifest), all = (js) => [...privilegeCheck(js, server), ...perfCheck(js)];
  if (!isSource(rel)) return all(text);
  const r = await compile(id, rel).catch(() => ({}));
  return r.js ? all(r.js).map((p) => ({ ...p, line: toTs(r.map, p.line) })) : [];
}
/** Si el fallo de tipos se debe a la versión de la API, lo dice en claro. */
export const plain = (list) => { const want = wantOf(projectModules.manifest); return list.map((d) => { const m = d.code >= 2000 && explainVersion(d.message, want); return m ? { ...d, message: m, severity: 'error', sure: true } : d; }); };
/** Trabajo que se repite en todo el addon. */
export async function workOfAll(id, src) {
  const js = new Map(); for (const [r, t] of src) { if (/\.d\.ts$/i.test(r) || isGenerated(t)) continue; js.set(r, isSource(r) ? (await compile(id, r).catch(() => ({}))).js ?? '' : t); }
  return workload(js);
}
/** Fallos de tipos que en un .js casi siempre son reales: propiedad, argumentos o exportación que no existen. El resto son manías de TypeScript. */
const REAL = new Set([2304, 2305, 2339, 2551, 2552, 2554, 2555, 2724]), LOOSE = /on type '(?![A-Z]\w*')/;
/** Entity también abarca a los jugadores: puede ser correcto si antes se comprueba que lo es. */
const grade = (d) => (/on type 'Entity'/.test(d.message) ? 'info' : 'warning');
/** «Expected 0 arguments» en una función que empieza vacía y luego se cambia por otra es normal en JavaScript: TypeScript solo mira la primera. */
const swapped = (d, text) => { const x = d.code === 2554 && /^Expected 0 arguments/.test(d.message) && replacedLater(text, d.at); return x ? { ...d, severity: 'info', message: `${d.message} Seguramente está bien: «${x.name}» empieza vacía y se reemplaza en la línea ${x.line}.` } : d; };
/** @returns {Promise<{scripts:number, modules:[string,string][], list:{rel,line,severity,message}[]}>} */
export async function checkScripts(only) {
  const bp = state.project?.bp, all = bp ? state.files.get(bp.id)?.files ?? [] : [], set = new Set(all), src = new Map(all.filter((f) => SCRIPT.test(f)).map((r) => [r, scriptText(bp.id, r)]).filter(([, t]) => t != null)), m = projectModules.manifest;
  if (!src.size) return { scripts: 0, modules: [], list: [] };
  const list = [...checkAll(src, m, (r) => set.has(r)), ...checkVersions(m, await api('apiTargets').catch(() => [])).map((x) => ({ line: 1, rel: 'manifest.json', ...x }))].filter((x) => !only || x.rel === only);
  const todo = [...src].filter(([r, t]) => !/\.d\.ts$/i.test(r) && !isGenerated(t) && (!only || r === only));
  // Los tipos de los .js solo se miran si el usuario lo pide; aquí se encienden mientras dura la revisión
  const own = prefs.checkJs;
  if (!own) setScriptOptions({ ...prefs, checkJs: true });
  try { for (const [r, t] of todo) { const [a, b] = await Promise.all([diagnose(bp.id, r).catch((e) => [{ line: 1, severity: 'warning', message: 'No se pudo revisar: ' + e.message }]).then((l) => plain(l)).then((l) => (own || isSource(r) ? l : l.filter((d) => d.sure || !(d.code >= 2000) || (REAL.has(d.code) && !LOOSE.test(d.message))).map((d) => (d.code >= 2000 && !d.sure ? swapped({ ...d, severity: grade(d) }, t) : d)))), perfOf(bp.id, r, t)]); for (const x of [...a, ...b]) list.push({ rel: r, line: x.line, severity: x.severity, message: x.message }); } } finally { if (!own) setScriptOptions(prefs); }
  const work = await workOfAll(bp.id, src); if (!only) list.push(...work.problems);
  return { work: work.text, scripts: todo.length, modules: Object.entries(modulesOf(m)).map(([k, v]) => ['@minecraft/' + k, v]), list };
}
