/**
 * Calcula src/shared/apihistory.js: desde qué versión existe cada función de la API de scripts, cuáles se quitaron
 * y cuáles no se pueden usar en un «before event». Sale de los tipos oficiales de npm (@minecraft/server y server-ui, MIT).
 *   node scripts/apihistory.js [carpeta con server-X.Y.Z.d.ts y ui-X.Y.Z.d.ts]   sin carpeta, los descarga
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LIST = {
  server: ['1.11.0', '1.13.0', '1.15.0', '1.17.0', '1.19.0', '2.0.0', '2.1.0', '2.2.0', '2.3.0', '2.4.0', '2.5.0', '2.6.0', '2.7.0', '2.8.0', '2.9.0', '2.10.0', '2.11.0', '2.12.0'],
  ui: ['1.1.0', '1.3.0', '2.0.0', '2.1.0', '2.2.0', '2.3.0', '2.4.0'],
};
/** Lee un archivo de tipos: «Clase.miembro» → permisos anotados. */
export function readTypes(text) {
  const out = new Map();
  let cls = null, doc = '', inDoc = false, body = false;
  for (const l of text.split(/\r?\n/)) {
    if (/^\s*\/\*\*/.test(l)) { doc = ''; inDoc = true; }
    if (inDoc) { doc += l + '\n'; if (/\*\//.test(l)) inDoc = false; continue; }
    const top = /^export (?:declare )?(?:abstract )?(class|interface|enum|const|function|type) (\w+)(?:<[^>{]*>)?(?: extends ([\w]+))?/.exec(l);
    if (top) { out.set(top[2], { kind: top[1], ext: top[3] }); body = /\{\s*$/.test(l) || !/[;}]\s*$/.test(l); cls = ['class', 'interface', 'enum'].includes(top[1]) && !/\}\s*$/.test(l) ? top[2] : null; doc = ''; continue; }
    if (/^\}/.test(l)) { cls = null; continue; }
    const m = cls && /^ {4}(?:static )?(readonly )?(\w+)(\??)\s*(\(|<|:|,|=)/.exec(l);
    if (m && m[2] !== 'private' && m[2] !== 'constructor') { const k = cls + '.' + m[2]; out.set(k, { kind: m[4] === '(' || m[4] === '<' ? 'method' : 'prop', deny: /no-restricted-execution/.test(doc), fixed: /restricted-execution-read-only/.test(doc), early: /early-execution-allowed/.test(doc), beta: /@beta/.test(doc) }); }
    if (l.trim()) doc = '';
  }
  return out;
}
/** Resumen de una lista de versiones, de la más antigua a la más nueva. */
export function history(all, beta) {
  const vs = Object.keys(all), last = all[vs.at(-1)], since = {}, gone = {}, first = new Map(), end = new Map();
  for (const v of vs) for (const k of all[v].keys()) { if (!first.has(k)) first.set(k, v); end.set(k, v); }
  const parent = (k) => k.includes('.') && k.split('.')[0];
  // Si la clase entera es nueva o se quitó, basta con decirlo una vez
  for (const [k, v] of first) if (v !== vs[0] && !(parent(k) && first.get(parent(k)) === v)) (since[v] ??= []).push(k);
  for (const [k, v] of end) if (v !== vs.at(-1) && !(parent(k) && end.get(parent(k)) === v)) (gone[vs[vs.indexOf(v) + 1]] ??= []).push(k);
  const by = (test) => { const yes = new Set(), no = new Set(); for (const [k, x] of last) if (k.includes('.')) (test(x) ? yes : no).add(k.split('.')[1]); return [...yes].filter((n) => !no.has(n)).sort(); };
  const early = (c) => [...last].filter(([k, x]) => k.startsWith(c + '.') && x.early).map(([k]) => k.slice(c.length + 1)).sort();
  const up = {}; for (const v of vs) for (const [k, x] of all[v]) if (x.ext) up[k] = x.ext;
  return { versions: vs, up, since, gone, deny: by((x) => x.kind === 'method' && x.deny), fixed: by((x) => x.fixed), early: { world: early('World'), system: early('System') }, beta: beta ? [...beta.keys()].filter((k) => !last.has(k) && !(parent(k) && !last.has(parent(k)))).sort() : [] };
}
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const dir = process.argv[2], get = async (n, v) => { if (dir) return fs.readFileSync(`${dir}/${n}-${v}.d.ts`, 'utf8'); const r = await fetch(`https://unpkg.com/@minecraft/${n === 'ui' ? 'server-ui' : n}@${v}/index.d.ts`); if (!r.ok) throw new Error(`${n} ${v}: ${r.status}`); return r.text(); };
  const out = {};
  for (const n of ['server', 'ui']) { const all = {}; for (const v of LIST[n]) all[v] = readTypes(await get(n, v)); out[n] = history(all, dir && fs.existsSync(`${dir}/${n}-beta.d.ts`) ? readTypes(fs.readFileSync(`${dir}/${n}-beta.d.ts`, 'utf8')) : null); }
  fs.writeFileSync('src/shared/apihistory.js', '/** Generado por scripts/apihistory.js a partir de los tipos oficiales de @minecraft/server y @minecraft/server-ui (MIT, © Microsoft). No lo cambies a mano. */\nexport const API = ' + JSON.stringify(out) + ';\n');
}
