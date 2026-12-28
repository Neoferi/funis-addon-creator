/**
 * Registro de errores del programa. Se queda en este equipo: no se envía nada.
 * El usuario lo ve, lo copia o lo vacía en «Versión del programa». Lo guardado ya va sin rutas, nombres ni claves.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { frames, scrub } from '../shared/scrub.js';
import { writeSafe } from './drafts.js';

const MAX = 100;

/** @param {{ file: string, about: () => string[], secret: () => string[] }} o secret: palabras que nunca deben guardarse */
export function createErrorLog({ file, about, secret }) {
  let list = [];
  try { const l = JSON.parse(fs.readFileSync(file, 'utf8')); if (Array.isArray(l)) list = l.filter((e) => typeof e?.message === 'string' && Array.isArray(e.stack)).slice(-MAX); } catch { /* todavía no hay */ }
  let timer = null;
  const flush = () => { clearTimeout(timer); timer = null; try { writeSafe(file, list); } catch { /* disco lleno: se queda en memoria */ } };
  const store = () => { if (!timer) { timer = setTimeout(flush, 1000); timer.unref?.(); } };
  const me = () => { let user = ''; try { user = os.userInfo().username; } catch { /* sin nombre */ } return [user, os.homedir(), os.hostname(), path.basename(os.homedir()), ...secret()]; };

  return {
    /** where: dónde ocurrió, con palabras del programa. */
    add(where, e) {
      try {
        const own = me(), code = /^[A-Z][A-Z0-9_]{1,30}$/.test(e?.code ?? '') ? ` ${e.code}` : '', name = /^[A-Za-z]{1,40}$/.test(e?.name ?? '') ? e.name : 'Error';
        // Los fallos al leer JSON repiten trozos del archivo del usuario
        const text = name === 'SyntaxError' ? 'JSON o código no válido' : scrub(e?.message ?? e, own), entry = { where: scrub(where, own).slice(0, 60), message: `${name}${code}: ${text}`, stack: frames(e?.stack) };
        const same = list.find((x) => x.where === entry.where && x.message === entry.message && x.stack[0] === entry.stack[0]), now = Date.now();
        if (same) { same.count++; same.last = now; list.push(...list.splice(list.indexOf(same), 1)); } else list.push({ ...entry, count: 1, first: now, last: now });
        list.splice(0, Math.max(0, list.length - MAX));
        store();
      } catch { /* el registro nunca puede provocar otro error */ }
    },
    get count() { return list.length; },
    /** Texto para copiar en un aviso. */
    text() {
      const day = (t) => new Date(t).toISOString().slice(0, 16).replace('T', ' ');
      return [...about(), '', ...(list.length ? list.toReversed().map((e) => `[${day(e.last)}${e.count > 1 ? `, ${e.count} veces` : ''}] ${e.where}\n  ${e.message}${e.stack.map((s) => '\n    ' + s).join('')}`) : ['Sin errores registrados'])].join('\n');
    },
    clear() { list = []; flush(); },
    flush: () => { if (timer) flush(); },
  };
}
