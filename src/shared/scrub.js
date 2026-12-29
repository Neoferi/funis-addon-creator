/** Quita de un error todo lo que pueda decir quién es el usuario o en qué trabaja. Ante la duda, se quita. */

const EXT = /\.([a-z0-9]{1,12})$/i;
const file = (m) => { const e = EXT.exec(m.replace(/[)\]»"',;:.\s]+$/, ''))?.[1]; return e ? `<archivo>.${e.toLowerCase()}` : '<ruta>'; };
/** Nombres del propio lenguaje: ayudan a encontrar el fallo y no son del usuario. */
const CODE = /\((reading|setting) '[\w$]{1,40}'\)/g;

/** @param {string} text  @param {string[]} [own] palabras que nunca deben salir: usuario, equipo, proyecto, claves */
export function scrub(text, own = []) {
  const kept = [];
  let t = String(text ?? '').slice(0, 4000).replace(/[\0-\x08\x0b-\x1f\x7f]/g, ' ');
  for (const w of [...new Set(own)].filter((x) => typeof x === 'string' && x.trim().length > 1).sort((a, b) => b.length - a.length)) t = t.replace(new RegExp(w.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\\/]+/g, '[\\\\/]+'), 'giu'), '<privado>');
  t = t.replace(CODE, (m) => `\x01${kept.push(m) - 1}\x01`)
    .replace(/\bBearer\s+\S+/gi, '<clave>')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '<correo>')
    .replace(/\b(?:https?|wss?|file|app|blob):[^\s"'»)]+/gi, '<url>')
    // Rutas de Windows y de red: pueden llevar espacios, así que se quitan hasta la extensión o el final de la frase
    .replace(/(?:\b[a-z]:[\\/]|\\\\)(?:[^\n"'«»<>|?*]*\.[a-z0-9]{1,12}\b|[^\n"'«»<>|?*,;]*)/gi, file)
    .replace(/«[^»]*»|"[^"\n]*"|“[^”]*”|‘[^’]*’|`[^`\n]*`|'[^'\n]*'/g, (m) => { const e = EXT.exec(m.slice(1, -1))?.[1]; return e ? `«<archivo>.${e.toLowerCase()}»` : '«…»'; })
    .replace(/(?:[^\s:()«»<>]+[\\/])+[^\s:()«»<>]*/g, file)
    .replace(/[^\s:()«»<>\\/]+\.(?:json|js|ts|png|tga|jpe?g|lang|mcfunction|mcstructure|mcaddon|mcpack|mcworld|ogg|wav|fsb|material|bbmodel|zip|txt|md)\b/gi, file)
    .replace(/\b[a-z0-9_.-]+:[a-z0-9_./-]+/gi, '<id>')
    .replace(/\b(?:geometry|animation|controller|texture)\.[\w.-]+/gi, '<id>')
    .replace(/\b(?=[\w-]*\d)[\w-]{20,}\b|\b[\w-]{32,}\b/g, '<clave>')
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '<ip>');
  return t.replace(/\x01(\d+)\x01/g, (_, i) => kept[i]).replace(/\s+/g, ' ').trim().slice(0, 300);
}

/** Del rastro solo quedan los archivos del programa, sin su carpeta: «guardar c-AB12.js:3:120». */
export function frames(stack, names = /^(app|start|main|worker|preload|[\w-]+\.worker|c-[A-Za-z0-9_-]{4,16})\.(js|cjs)$/) {
  const out = [];
  for (const line of String(stack ?? '').slice(0, 20000).split('\n')) {
    const m = /([^\\/\s()]+):(\d+):(\d+)\)?\s*$/.exec(line), fn = /^\s*at (?:async )?(?:new )?([\w$.<>]{1,60}) \(/.exec(line)?.[1];
    if (m && names.test(m[1])) out.push(`${fn ? fn + ' ' : ''}${m[1]}:${m[2]}:${m[3]}`);
    if (out.length >= 8) break;
  }
  return out;
}
