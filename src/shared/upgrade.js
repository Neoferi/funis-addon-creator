/**
 * Llevar un addon a una versión más nueva: qué se puede cambiar solo, qué hay que mirar a mano y cómo quedaría cada archivo.
 * Los cambios de nombre salen de comparar los tipos oficiales (apihistory.js). No toca el disco.
 */
import { compare, modulesOf, setVersions } from './apiversion.js';
import { privilegeCheck } from './apicheck.js';
import { tryJsonc } from './jsonc.js';
import { patchJson } from './jsonpatch.js';

/** El mismo texto con comentarios y cadenas en blanco, sin mover nada de sitio. Lo que hay dentro de ${ } se conserva. */
export function mask(s) {
  const out = s.split(''), wipe = (a, b) => { for (let i = a; i < b && i < s.length; i++) if (out[i] !== '\n' && out[i] !== '\r') out[i] = ' '; }, stack = [];
  let i = 0;
  const template = (from) => { let j = from; while (j < s.length) { if (s[j] === '\\') { j += 2; continue; } if (s[j] === '`') { wipe(from, j); return j + 1; } if (s[j] === '$' && s[j + 1] === '{') { wipe(from, j); stack.push(0); return j + 2; } j++; } wipe(from, j); return j; };
  while (i < s.length) {
    const c = s[i], d = s[i + 1];
    if (c === '/' && d === '/') { let j = s.indexOf('\n', i); if (j < 0) j = s.length; wipe(i, j); i = j; } else if (c === '/' && d === '*') { let j = s.indexOf('*/', i + 2); j = j < 0 ? s.length : j + 2; wipe(i, j); i = j; } else if (c === '"' || c === "'") { let j = i + 1; while (j < s.length && s[j] !== c && s[j] !== '\n') j += s[j] === '\\' ? 2 : 1; wipe(i + 1, j); i = j + 1; } else if (c === '`') i = template(i + 1);
    else { if (stack.length) { if (c === '{') stack[stack.length - 1]++; else if (c === '}' && stack[stack.length - 1]-- === 0) { stack.pop(); i = template(i + 1); continue; } } i++; }
  }
  return out.join('');
}
/** Argumentos de una llamada cuyo paréntesis está en open: posiciones de cada uno y del cierre. */
function args(m, open) {
  const out = []; let depth = 0, from = open + 1;
  for (let i = open; i < m.length; i++) {
    const c = m[i];
    if (c === '(' || c === '[' || c === '{') depth++; else if (c === ')' || c === ']' || c === '}') { if (--depth === 0) { if (m.slice(from, i).trim() || out.length) out.push([from, i]); return { list: out, end: i }; } } else if (c === ',' && depth === 1) { out.push([from, i]); from = i + 1; }
  }
  return null;
}
const lineAt = (t, i) => t.slice(0, i).split('\n').length;
/** Cambia trozos de un texto: [[desde, hasta, nuevo], …] */
const splice = (t, list) => list.sort((a, b) => b[0] - a[0]).reduce((s, [a, b, x]) => s.slice(0, a) + x + s.slice(b), t);
const IMPORT = (pkg) => new RegExp(`import\\s*(?:type\\s*)?\\{([^}]*)\\}\\s*from\\s*(['"])@minecraft/${pkg}\\2`, 'g');
const importsOf = (t, pkg = 'server') => [...t.matchAll(IMPORT(pkg))].flatMap((m) => m[1].split(',').map((x) => /^\s*(\w+)(?:\s+as\s+(\w+))?/.exec(x)).filter(Boolean).map((x) => [x[1], x[2] ?? x[1]]));
const spaceName = (t, pkg = 'server') => new RegExp(`import\\s*\\*\\s*as\\s+(\\w+)\\s*from\\s*['"]@minecraft/${pkg}['"]`).exec(t)?.[1];
/** Nombre con el que un archivo usa algo del módulo: GameMode, o mc.GameMode */
const usedAs = (t, name, pkg) => { const own = importsOf(t, pkg).find(([n]) => n === name)?.[1], all = spaceName(t, pkg); return [own, all && `${all}\\.${name}`].filter(Boolean).join('|') || null; };
function addName(t, name) { const m = IMPORT('server').exec(t); if (!m || importsOf(t).some(([n]) => n === name)) return t; const at = m.index + m[0].indexOf('{') + 1; return t.slice(0, at) + ` ${name},` + t.slice(at).replace(/^(?=\S)/, ' '); }
function dropName(t, name) { return t.replace(IMPORT('server'), (all, list) => all.replace(list, () => { const rest = list.split(',').filter((x) => x.trim() && !new RegExp(`^\\s*${name}\\b`).test(x)); return rest.length ? rest.join(',').replace(/\s*$/, ' ') : ' '; })).replace(/import\s*\{\s*\}\s*from\s*(['"])@minecraft\/server\1;?[ \t]*\r?\n?/g, ''); }
const each = (t, re, fn) => { const m = mask(t), out = []; for (const x of m.matchAll(re)) { const r = fn(x, m); if (r) out.push(r); } return out; };
const ui2 = (name, from, make) => (t) => (/@minecraft\/server-ui/.test(t) ? each(t, new RegExp(`\\.${name}\\s*\\(`, 'g'), (x, m) => { const a = args(m, x.index + x[0].length - 1); if (!a || a.list.length <= from || /^\s*\{/.test(m.slice(...a.list[from])) || !m.slice(...a.list[from]).trim() && !t.slice(...a.list[from]).trim()) return null; const get = (i) => (a.list[i] ? t.slice(...a.list[i]).trim() : undefined); return [a.list[from][0], a.end, ' ' + make(get)]; }) : []);

/** Cambios que el programa sabe hacer. since: versión de @minecraft/server en la que dejó de valer lo antiguo. run devuelve trozos o el texto nuevo. */
export const RULES = [
  { id: 'async', since: '2.0.0', label: 'runCommandAsync → runCommand', detail: 'Ahora el comando se ejecuta en el momento y devuelve el resultado sin esperar.', run: (t) => each(t, /\.runCommandAsync(?=\s*\()/g, (x, m) => { const a = args(m, m.indexOf('(', x.index)); return a && /^\s*\??\.\s*(then|catch|finally)\b/.test(m.slice(a.end + 1)) ? null : [x.index, x.index + x[0].length, '.runCommand']; }) },
  { id: 'gamemode', since: '2.0.0', label: 'GameMode con mayúscula', detail: 'GameMode.creative se escribe GameMode.Creative.', run: (t) => { const n = usedAs(t, 'GameMode'); return n ? each(t, new RegExp(`\\b(?:${n})\\.(adventure|creative|spectator|survival)\\b`, 'g'), (x) => { const at = x.index + x[0].length - x[1].length; return [at, at + 1, x[1][0].toUpperCase()]; }) : []; } },
  { id: 'gamemodetext', since: '2.0.0', label: 'Comparar el modo de juego con un texto', detail: "getGameMode() devuelve ahora 'Creative' en lugar de 'creative'.", run: (t) => [...t.matchAll(/getGameMode\(\)\s*[!=]==?\s*(['"])(adventure|creative|spectator|survival)\1/g)].filter((x) => /getGameMode/.test(mask(t).slice(x.index, x.index + 12))).map((x) => { const at = x.index + x[0].length - x[2].length - 1; return [at, at + 1, x[2][0].toUpperCase()]; }) },
  { id: 'valid', since: '2.0.0', label: 'isValid() → isValid', detail: 'Ya no es una función.', run: (t, all) => (all.some((s) => /(^|[^.\w])isValid\s*\([^)]*\)\s*\{|isValid\s*[:=]\s*(function|\(|\w+\s*=>)/m.test(s)) ? [] : each(t, /\.isValid\s*\(\s*\)/g, (x) => [x.index, x.index + x[0].length, '.isValid'])) },
  { id: 'startup', since: '2.0.0', label: 'worldInitialize → startup y worldLoad', detail: 'Los componentes propios se registran en system.beforeEvents.startup.', run: (t) => {
    const w = usedAs(t, 'world'); if (!w) return [];
    const a = each(t, new RegExp(`\\b(?:${w})(\\s*\\.\\s*)beforeEvents(\\s*\\.\\s*)worldInitialize\\b`, 'g'), (x) => [x.index, x.index + x[0].length, `${spaceName(t) && x[0].startsWith(spaceName(t)) ? spaceName(t) + '.' : ''}system.beforeEvents.startup`]), b = each(t, new RegExp(`\\b(?:${w})\\s*\\.\\s*afterEvents\\s*\\.\\s*worldInitialize\\b`, 'g'), (x) => [x.index + x[0].length - 15, x.index + x[0].length, 'worldLoad']);
    if (!a.length && !b.length) return [];
    const out = splice(t, [...a, ...b]); return { text: a.length ? addName(out, 'system') : out, n: a.length + b.length };
  } },
  { id: 'destroy', since: '2.0.0', label: 'onPlayerDestroy → onPlayerBreak', detail: 'En los componentes de bloque, destroyedBlockPermutation pasa a llamarse brokenBlockPermutation.', run: (t) => { const a = each(t, /\bonPlayerDestroy\b/g, (x) => [x.index, x.index + x[0].length, 'onPlayerBreak']); return a.length ? [...a, ...each(t, /\bdestroyedBlockPermutation\b/g, (x) => [x.index, x.index + x[0].length, 'brokenBlockPermutation'])] : []; } },
  { id: 'knockback', since: '2.0.0', label: 'applyKnockback con la forma nueva', detail: 'Recibe {x, z} y la fuerza vertical. Comprueba en el juego que el empujón es el que querías.', run: (t) => each(t, /\.applyKnockback\s*\(/g, (x, m) => { const a = args(m, x.index + x[0].length - 1); if (a?.list.length !== 4) return null; const g = a.list.map((r) => t.slice(...r).trim()), p = (s) => (/^[\w.$]+$|^-?[\d.]+$/.test(s) ? s : `(${s})`); return [x.index + x[0].length, a.end, `{ x: ${p(g[0])} * ${p(g[2])}, z: ${p(g[1])} * ${p(g[2])} }, ${g[3]}`]; }) },
  { id: 'dimension', since: '2.0.0', label: 'MinecraftDimensionTypes → el nombre de la dimensión', detail: 'La lista desapareció: se escribe el nombre.', run: (t) => { const n = usedAs(t, 'MinecraftDimensionTypes'); if (!n) return []; const l = each(t, new RegExp(`\\b(?:${n})\\.(nether|overworld|theEnd)\\b`, 'g'), (x) => [x.index, x.index + x[0].length, `'minecraft:${x[1] === 'theEnd' ? 'the_end' : x[1]}'`]); return l.length ? { text: dropName(splice(t, l), 'MinecraftDimensionTypes'), n: l.length } : []; } },
  { id: 'damage', since: '2.0.0', label: 'EntityDamageCause.suicide → selfDestruct', detail: 'Mismo daño con otro nombre.', run: (t) => { const n = usedAs(t, 'EntityDamageCause'); return n ? each(t, new RegExp(`\\b(?:${n})\\.suicide\\b`, 'g'), (x) => [x.index + x[0].length - 7, x.index + x[0].length, 'selfDestruct']) : []; } },
  { id: 'hud', since: '2.0.0', label: 'resetHudElements → resetHudElementsVisibility', detail: 'Mismo efecto con otro nombre.', run: (t) => each(t, /\.resetHudElements\b/g, (x) => [x.index, x.index + x[0].length, '.resetHudElementsVisibility']) },
  { id: 'forms', since: '2.0.0', ui: true, label: 'Formularios: valores iniciales en un objeto', detail: 'textField, toggle, slider y dropdown reciben {defaultValue: …} en lugar de un valor suelto.', run: (t) => [
    ...ui2('textField', 2, (g) => `{ defaultValue: ${g(2)} }`)(t), ...ui2('toggle', 1, (g) => `{ defaultValue: ${g(1)} }`)(t), ...ui2('dropdown', 2, (g) => `{ defaultValueIndex: ${g(2)} }`)(t), ...ui2('slider', 3, (g) => `{ valueStep: ${g(3)}${g(4) ? `, defaultValue: ${g(4)}` : ''} }`)(t)] },
];
/** Lo que hay que mirar a mano, desde una versión. */
const MANUAL = [
  { since: '2.0.0', re: /\bitemUseOn\b/g, message: 'itemUseOn desapareció: usa playerInteractWithBlock. El jugador se llama player en lugar de source.' },
  { since: '2.0.0', re: /\bworld\s*\.\s*playSound\s*\(/g, message: 'world.playSound desapareció: usa dimension.playSound(sonido, sitio).' },
  { since: '2.0.0', rule: 'async', re: /\.runCommandAsync\b/g, message: 'runCommandAsync desapareció y aquí se usa con then: cámbialo por runCommand, que da el resultado en el momento.' },
  { since: '2.0.0', rule: 'valid', re: /\.isValid\s*\(\s*\)/g, message: 'isValid ya no es una función en las entidades y bloques del juego. Tu addon tiene una propia con ese nombre: quita los paréntesis solo en las del juego.' },
  { since: '2.0.0', re: /\b(cameraEnabled|movementEnabled)\b/g, message: 'Los permisos de entrada del jugador se cambian con inputPermissions.setPermissionCategory.' },
  { since: '2.5.0', re: /\bEntityDamageCause\.dehydration\b/g, message: 'El daño dehydration desapareció.' },
];
const verOf = (m) => modulesOf(m).server;
const cut = (r, t) => (Array.isArray(r) ? (r.length ? { text: splice(t, r), n: r.length } : null) : r);

/**
 * @param {{ manifest: string, rpManifest?: string | null, scripts: Map<string, string>, target: any, beta?: boolean, blocks?: Map<string, string> }} o
 *   scripts: ruta → texto, sin lo generado. target: una de targets(). blocks: JSON de objetos y bloques.
 * @returns {{ from: any, to: any, parts: { id: string, label: string, detail: string, count: number, files: string[], on: boolean }[], build(ids: string[]): { pack: 'BP' | 'RP', path: string, before: string, data: string }[], manual(ids: string[]): { rel: string, line: number, message: string }[] }}
 */
export function planUpgrade({ manifest, rpManifest = null, scripts, target, beta = false, blocks = new Map() }) {
  const m = tryJsonc(manifest); if (!m) throw new Error('El manifest.json no se puede leer');
  const from = { server: verOf(m), ui: modulesOf(m)['server-ui'], game: [].concat(m.header?.min_engine_version ?? '').join('.') }, to = { server: beta ? target.serverBeta : target.server, ui: beta ? target.uiBeta : target.ui, game: target.v };
  if (from.server && compare(to.server, from.server) < 0) throw new Error(`El addon ya pide @minecraft/server ${from.server}, que es más nueva que la ${to.server}`);
  if (!from.server && from.game && compare(to.game, from.game) < 0) throw new Error(`El addon ya pide Minecraft ${from.game}`);
  const crosses = (r) => { const a = r.ui ? from.ui : from.server, b = r.ui ? to.ui : to.server; return a && b && compare(a, r.since) < 0 && compare(b, r.since) >= 0; };
  const src = [...scripts].filter(([r]) => !/\.d\.ts$/i.test(r)), texts = src.map(([, t]) => mask(t)), rules = RULES.filter(crosses), parts = [];
  const bpNext = setVersions(manifest, target, { beta, engine: compare(target.v, from.game) > 0 || !from.game }), rm = rpManifest && tryJsonc(rpManifest), rpNext = rm && compare(target.v, rm.header?.min_engine_version) > 0 ? setVersions(rpManifest, target, { engine: true }) : rpManifest;
  if (bpNext !== manifest || rpNext !== rpManifest) parts.push({ id: 'manifest', label: 'Versión en el manifest', detail: `${from.server ? `@minecraft/server ${from.server} → ${to.server}. ` : ''}${compare(target.v, from.game) > 0 || !from.game ? `Minecraft ${from.game || '?'} → ${target.v}. ` : ''}En versiones anteriores del juego el addon dejará de cargar.`, count: 1, files: [bpNext !== manifest && 'BP/manifest.json', rpNext !== rpManifest && 'RP/manifest.json'].filter(Boolean), on: true });
  for (const r of rules) { const files = []; let n = 0; for (const [rel, t] of src) { const x = cut(r.run(t, texts), t); if (x && x.text !== t) { files.push(rel); n += x.n; } } if (files.length) parts.push({ id: r.id, label: r.label, detail: r.detail, count: n, files, on: true }); }
  const comps = [...blocks].map(([rel, t]) => [rel, t, customParts(t, to.game)]).filter((x) => x[2]);
  if (comps.length) parts.push({ id: 'components', label: 'Componentes propios escritos como cualquier otro', detail: 'Cambia la lista minecraft:custom_components por la forma nueva y sube el formato del archivo a 1.21.90. Es opcional: la lista sigue valiendo en los formatos anteriores.', count: comps.length, files: comps.map((x) => x[0]), on: false });
  const textsAfter = (ids) => new Map(src.map(([rel, t]) => [rel, rules.filter((r) => ids.includes(r.id)).reduce((s, r) => cut(r.run(s, texts), s)?.text ?? s, t)]));
  return {
    from, to, parts,
    build(ids) {
      const out = [];
      if (ids.includes('manifest')) { if (bpNext !== manifest) out.push({ pack: 'BP', path: 'manifest.json', before: manifest, data: bpNext }); if (rpNext !== rpManifest) out.push({ pack: 'RP', path: 'manifest.json', before: rpManifest, data: rpNext }); }
      for (const [rel, t] of textsAfter(ids)) if (t !== scripts.get(rel)) out.push({ pack: 'BP', path: rel, before: scripts.get(rel), data: t });
      if (ids.includes('components')) for (const [rel, t, next] of comps) out.push({ pack: 'BP', path: rel, before: t, data: next });
      return out;
    },
    /** Lo que quedará por mirar si se aplican esas partes. */
    manual(ids) {
      const out = [];
      for (const [rel, t] of textsAfter(ids)) {
        const k = mask(t); for (const x of MANUAL.filter((y) => crosses(y) && (!y.rule || ids.includes(y.rule) || !parts.some((q) => q.id === y.rule)))) for (const h of k.matchAll(x.re)) out.push({ rel, line: lineAt(t, h.index), message: x.message });
        // Lo que antes se podía hacer al cargar el script y ahora no
        if (from.server && /\.js$/i.test(rel) && compare(from.server, '2.0.0') < 0 && compare(to.server, '2.0.0') >= 0) for (const p of privilegeCheck(t, to.server)) if (/al cargar el script/.test(p.message)) out.push({ rel, line: p.line, message: p.message });
        for (const r of rules) if (!ids.includes(r.id)) { const n = cut(r.run(t, texts), t)?.n; if (n) out.push({ rel, line: 1, message: `Sin cambiar: ${r.label} (${n})` }); }
      }
      return out.sort((a, b) => a.rel.localeCompare(b.rel) || a.line - b.line);
    },
  };
}
/** Pasa la lista de componentes propios a la forma nueva, o null si no la usa. */
function customParts(text, game) {
  if (!text.includes('minecraft:custom_components') || compare(game, '1.21.90') < 0) return null;
  const j = tryJsonc(text), root = j?.['minecraft:block'] ? 'minecraft:block' : j?.['minecraft:item'] ? 'minecraft:item' : null; if (!root) return null;
  let out = text, n = 0;
  const one = (path, c) => { const l = c?.['minecraft:custom_components']; if (!Array.isArray(l) || l.some((x) => typeof x !== 'string')) return; const next = {}; for (const [k, v] of Object.entries(c)) if (k === 'minecraft:custom_components') for (const x of l) next[x] ??= {}; else next[k] = v; out = patchJson(out, path, next); n++; };
  one([root, 'components'], j[root].components); (Array.isArray(j[root].permutations) ? j[root].permutations : []).forEach((p, i) => one([root, 'permutations', i, 'components'], p?.components));
  if (!n) return null;
  return compare(j.format_version, '1.21.90') < 0 ? patchJson(out, ['format_version'], '1.21.90') : out;
}
/** Informe corto en texto. */
export const upgradeText = (p, ids, left) => `Minecraft ${p.from.game || '?'} → ${p.to.game}${p.from.server ? `, @minecraft/server ${p.from.server} → ${p.to.server}` : ''}\n${p.parts.length ? p.parts.map((x) => `- [${ids.includes(x.id) ? 'x' : ' '}] ${x.id}: ${x.label}, ${x.count} en ${x.files.length} archivos. ${x.detail}`).join('\n') : 'No hay nada que cambiar.'}${left.length ? `\nA mano (${left.length}):\n${left.slice(0, 40).map((x) => `- ${x.rel}:${x.line} ${x.message}`).join('\n')}${left.length > 40 ? `\n… y ${left.length - 40} más` : ''}` : '\nNada queda por mirar a mano.'}`;
