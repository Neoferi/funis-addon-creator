/** Qué entra en el addon terminado y cómo. No toca el disco. */
import { parseJsonc, stripJsonc } from './jsonc.js';

/** desarrollo: tal cual, para buscar fallos. producción: limpio y pequeño, para publicar. */
export const PROFILES = { desarrollo: 'Desarrollo', produccion: 'Producción' };

/** Trabajo del autor o de un programa: el juego no lo lee. */
const JUNK = [
  /(^|\/)[.][^/]*(\/|$)/, /(^|\/)node_modules\//i, /^funis_(ui|work)\//i, /(^|\/)(thumbs\.db|desktop\.ini)$/i, /~$/,
  /\.(ts|tsx|mts|map|tmp|temp|bak|old|orig|log|swp|psd|psb|xcf|kra|ase|aseprite|pdn|blend|blend1|bbmodel|zip|rar|7z|mcaddon|mcpack|mcworld|mctemplate|exe|bat|cmd|ps1|sh|py)$/i,
  /^(scripts\/)?(package(-lock)?|tsconfig|jsconfig)([.][^/]*)?\.json$/i, /(^|\/)(yarn\.lock|pnpm-lock\.yaml|eslint\.config\.[cm]?js|esbuild\.[cm]?js|just\.config\.[cm]?js)$/i,
];
const DOCS = /(^|\/)(readme|changelog|todo|notas?)([._-][^/]*)?\.(md|txt)$/i;
/** ¿Se queda fuera del paquete? */
export const left = (rel, profile) => JUNK.some((r) => r.test(rel)) || (profile === 'produccion' && DOCS.test(rel));

/** Quita comentarios, comas sobrantes y espacios sin cambiar ningún valor: 1.0 sigue siendo 1.0. Falla si no es JSON. */
export function squeeze(text) {
  parseJsonc(text);
  let out = '';
  for (const m of stripJsonc(text).matchAll(/"(?:[^"\\]|\\.)*"|\s+|[^"\s]+/gs)) if (!/^\s/.test(m[0])) out += m[0];
  return out;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const version = (v) => (Array.isArray(v) ? v.length === 3 && v.every((n) => Number.isInteger(n) && n >= 0) : typeof v === 'string' && /^\d+\.\d+\.\d+(-[\w.]+)?$/.test(v));
const same = (a, b) => [].concat(a).join('.') === [].concat(b).join('.');
/**
 * Lo que impide al juego importar los packs.
 * @param {{name:string, manifest:any, has:(rel:string)=>boolean}[]} packs
 */
export function checkManifests(packs) {
  const out = [], ids = new Map(), add = (severity, p, message) => out.push({ severity, message: `${p.name}: ${message}` });
  const one = (p, id, what) => { if (typeof id !== 'string' || !UUID.test(id)) add('error', p, `el identificador (uuid) de ${what} no es válido.`); else if (ids.has(id.toLowerCase())) add('error', p, `el identificador (uuid) de ${what} está repetido en ${ids.get(id.toLowerCase())}.`); else ids.set(id.toLowerCase(), `${p.name}, ${what}`); };
  for (const p of packs) {
    const m = p.manifest, h = m?.header;
    if (!h) { add('error', p, 'falta el manifest.json o no se puede leer.'); continue; }
    one(p, h.uuid, 'header');
    if (!version(h.version)) add('error', p, 'la versión del pack no es válida.');
    if (typeof h.name !== 'string' || !h.name.trim()) add('error', p, 'el pack no tiene nombre.');
    if (!Array.isArray(m.modules) || !m.modules.length) add('error', p, 'el manifest no tiene «modules».');
    else m.modules.forEach((x, i) => { one(p, x?.uuid, `modules[${i}]`); if (!version(x?.version)) add('error', p, `la versión de modules[${i}] no es válida.`); if (x?.type === 'script' && (typeof x.entry !== 'string' || !(p.has(x.entry) || p.has(x.entry.replace(/\.js$/i, '.ts'))))) add('error', p, `no existe el script de entrada «${x?.entry}».`); });
    if (!h.min_engine_version && m.format_version === 2 && !m.modules?.some?.((x) => /skin_pack|world_template/.test(x?.type))) add('warning', p, 'falta «min_engine_version».');
    if (!p.has('pack_icon.png')) add('warning', p, 'no tiene icono (pack_icon.png).');
  }
  for (const p of packs) for (const d of Array.isArray(p.manifest?.dependencies) ? p.manifest.dependencies : []) {
    if (d?.uuid) { const o = packs.find((x) => x.manifest?.header?.uuid?.toLowerCase?.() === String(d.uuid).toLowerCase()); if (o && !same(d.version, o.manifest.header.version)) add('warning', p, `depende de ${o.name} ${[].concat(d.version).join('.')}, pero su versión es ${[].concat(o.manifest.header.version).join('.')}.`); }
    if (/-beta$/.test(d?.version ?? '')) add('warning', p, `usa ${d.module_name} ${d.version}: el mundo necesita activar el experimento «API beta».`);
  }
  return out;
}

/** Activa un pack en la lista de un mundo, sin quitar los demás ni cambiar su orden. */
export function activate(list, id, v) {
  const l = (Array.isArray(list) ? list : []).filter((x) => x && typeof x === 'object'), i = l.findIndex((x) => String(x.pack_id).toLowerCase() === id.toLowerCase());
  if (i >= 0) return l.map((x, n) => (n === i ? { ...x, version: v } : x));
  return [{ pack_id: id, version: v }, ...l];
}
