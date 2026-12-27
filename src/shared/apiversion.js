/** Versión de los módulos de scripts: qué parejas funcionan juntas y cómo cambiarlas en el manifest sin tocar lo demás. */
import { modify, applyEdits } from 'jsonc-parser';
import { tryJsonc } from './jsonc.js';

const num = (v) => /^(\d+)\.(\d+)\.(\d+)(-beta)?/.exec([].concat(v ?? '').join('.'));
/** Compara 1.21.90 con 1.26.0. */
export function compare(a, b) { const x = num(a), y = num(b); if (!x || !y) return 0; for (let i = 1; i < 4; i++) if (+x[i] !== +y[i]) return +x[i] - +y[i]; return 0; }

/** Módulos de scripts que pide un manifest: { server, 'server-ui', … } */
export function modulesOf(m) {
  const out = {};
  for (const d of Array.isArray(m?.dependencies) ? m.dependencies : []) { const n = /^@minecraft\/([\w-]+)$/.exec(d?.module_name ?? '')?.[1]; if (n) out[n] = [].concat(d.version ?? '').join('.'); }
  return out;
}

/**
 * Fallos de versiones. targets: lista de project.js, de la más nueva a la más antigua.
 * Las reglas salen de lo que Microsoft declara en npm: cada server-ui pide un server de su misma serie.
 */
export function checkVersions(manifest, targets) {
  const m = modulesOf(manifest), s = num(m.server), u = num(m['server-ui']), out = [];
  if (s && u) {
    if (s[1] !== u[1]) out.push({ severity: 'error', message: `@minecraft/server-ui ${m['server-ui']} no funciona con @minecraft/server ${m.server}: los dos tienen que ser de la serie ${s[1]} o de la ${u[1]}.` });
    else if (u[4] && !s[4]) out.push({ severity: 'error', message: `@minecraft/server-ui ${m['server-ui']} es beta y necesita también la beta de @minecraft/server.` });
  }
  const game = manifest?.header?.min_engine_version;
  if (num(game) && s) {
    const first = targets.filter((t) => t[s[4] ? 'serverBeta' : 'server'] === m.server).at(-1);
    if (first && compare(first.v, game) > 0) out.push({ severity: 'warning', message: `@minecraft/server ${m.server} apareció en Minecraft ${first.v}, pero el addon dice que funciona desde la ${[].concat(game).join('.')}. En las anteriores, los scripts no cargarán.` });
  }
  return out;
}

/** Opción que corresponde a lo que ya pide el manifest, o null. */
export function current(manifest, targets) {
  const m = modulesOf(manifest), beta = /-beta/.test(m.server ?? '');
  const t = targets.find((x) => x[beta ? 'serverBeta' : 'server'] === m.server);
  return t ? { v: t.v, beta } : null;
}

/** Cambia las versiones conservando comentarios, orden y formato. engine: también sube o baja la versión mínima del juego. */
export function setVersions(text, target, { beta = false, engine = false } = {}) {
  const m = tryJsonc(text), bom = text.charCodeAt(0) === 0xfeff ? '\uFEFF' : '';
  if (!m) throw new Error('El manifest.json no se puede leer');
  const want = { '@minecraft/server': beta ? target.serverBeta : target.server, '@minecraft/server-ui': beta ? target.uiBeta : target.ui };
  let out = text.slice(bom.length), n = 0;
  const opt = { formattingOptions: { insertSpaces: true, tabSize: 2, eol: text.includes('\r\n') ? '\r\n' : '\n' } }, put = (path, v) => { out = applyEdits(out, modify(out, path, v, opt)); n++; };
  (Array.isArray(m.dependencies) ? m.dependencies : []).forEach((d, i) => { const v = want[d?.module_name]; if (v && d.version !== v) put(['dependencies', i, 'version'], v); });
  const e = target.v.split('.').map(Number);
  if (engine && m.header && [].concat(m.header.min_engine_version ?? '').join('.') !== target.v) put(['header', 'min_engine_version'], typeof m.header.min_engine_version === 'string' ? target.v : e);
  return n ? bom + out : text;
}

/** Componentes que declara un conjunto de esquemas oficiales: { entities: [...], items: [...], blocks: [...] } */
export function componentsOf(schemas) {
  const out = {};
  for (const [file, s] of schemas) {
    const kind = /^bp\/(entities|items|blocks|biomes)\//.exec(file)?.[1];
    if (!kind) continue;
    const set = (out[kind] ??= new Set()), go = (o) => { if (!o || typeof o !== 'object') return; if (o.properties && !Array.isArray(o.properties)) for (const k of Object.keys(o.properties)) if (k.startsWith('minecraft:')) set.add(k); for (const v of Object.values(o)) go(v); };
    go(s);
  }
  return Object.fromEntries(Object.entries(out).map(([k, s]) => [k, [...s].sort()]));
}
/** Componentes de un archivo que Microsoft publicó después de la versión elegida. */
export function tooNew(rel, j, then, now) {
  const kind = /^(entities|items|blocks|biomes)\//.exec(rel)?.[1];
  if (!kind || !then?.[kind] || !now?.[kind]) return [];
  const old = new Set(then[kind]), fresh = new Set(now[kind].filter((c) => !old.has(c))), out = new Set();
  if (!fresh.size) return [];
  const root = j?.[{ entities: 'minecraft:entity', items: 'minecraft:item', blocks: 'minecraft:block', biomes: 'minecraft:biome' }[kind]], look = (c) => { for (const k of Object.keys(c && typeof c === 'object' ? c : {})) if (fresh.has(k)) out.add(k); };
  look(root?.components);
  for (const g of Object.values(root?.component_groups ?? {})) look(g);
  for (const p of Array.isArray(root?.permutations) ? root.permutations : []) look(p?.components);
  return [...out];
}
