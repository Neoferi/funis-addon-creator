/**
 * Borradores: copia de lo que aún no se ha guardado, por si el programa o el equipo se cierran de golpe.
 * Viven en la carpeta de datos, nunca dentro del addon. Se borran al guardar o al descartar los cambios.
 * Cada uno es un archivo: una línea con { rel, mtime, time } y, detrás, los datos tal cual.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const MAX = 32 * 1024 * 1024, DAYS = 30, ID = /^[0-9a-f]{16}$/;

export function createDrafts(dir) {
  const folder = (id) => { if (!ID.test(id)) throw new Error('Pack desconocido'); return path.join(dir, id); };
  const fileOf = (id, rel) => path.join(folder(id), crypto.createHash('sha1').update(rel.toLowerCase()).digest('hex') + '.borrador');
  // Guardar y borrar el mismo borrador van siempre en orden
  const line = new Map(), inOrder = (key, fn) => { const p = (line.get(key) ?? Promise.resolve()).then(fn, fn); line.set(key, p); p.finally(() => { if (line.get(key) === p) line.delete(key); }).catch(() => {}); return p; };
  async function open(p) {
    const b = await fsp.readFile(p), i = b.indexOf(10), h = JSON.parse(b.subarray(0, i).toString('utf8'));
    if (i < 0 || typeof h.rel !== 'string' || typeof h.time !== 'number' || h.size !== b.length - i - 1) throw new Error('Borrador incompleto');
    return { rel: h.rel, time: h.time, mtime: typeof h.mtime === 'number' ? h.mtime : null, data: new Uint8Array(b.subarray(i + 1)) };
  }
  return {
    save(id, rel, data, mtime) {
      if (data.length > MAX) return Promise.resolve(false);
      const p = fileOf(id, rel);
      return inOrder(p, async () => {
        await fsp.mkdir(path.dirname(p), { recursive: true });
        await fsp.writeFile(p + '.tmp', Buffer.concat([Buffer.from(JSON.stringify({ rel, mtime, time: Date.now(), size: data.length }) + '\n'), data]), { flush: true });
        await fsp.rename(p + '.tmp', p);
        return true;
      });
    },
    drop(id, rel) { const p = fileOf(id, rel); return inOrder(p, () => fsp.rm(p, { force: true })); },
    /** Lo que quedó sin guardar en unos packs. Un borrador a medias se ignora. */
    async list(ids) {
      const out = [];
      for (const id of ids) for (const f of await fsp.readdir(folder(id)).catch(() => [])) {
        if (!f.endsWith('.borrador')) continue;
        try { const d = await open(path.join(folder(id), f)); out.push({ id, rel: d.rel, time: d.time, mtime: d.mtime, size: d.data.length }); } catch { /* incompleto */ }
      }
      return out.sort((a, b) => a.rel.localeCompare(b.rel));
    },
    read: (id, rel) => open(fileOf(id, rel)),
    /** Al salir sin guardar, porque la persona así lo eligió. */
    clear(ids) { for (const id of ids) fs.rmSync(folder(id), { recursive: true, force: true }); },
    async prune() {
      for (const id of await fsp.readdir(dir).catch(() => [])) if (ID.test(id)) for (const f of await fsp.readdir(path.join(dir, id)).catch(() => [])) {
        const p = path.join(dir, id, f), st = await fsp.stat(p).catch(() => null);
        if (st && Date.now() - st.mtimeMs > DAYS * 864e5) await fsp.rm(p, { force: true }).catch(() => {});
      }
    },
  };
}

/** Lee un JSON de ajustes; si está dañado usa la copia anterior. */
export function readSafe(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; text = ''; }
  try { return JSON.parse(text); } catch { /* dañado: se prueba la copia */ }
  try { return JSON.parse(fs.readFileSync(file + '.bak', 'utf8')); } catch { return null; }
}
/** Escribe un JSON sin poder dejarlo a medias, y conserva el anterior si era bueno. */
export function writeSafe(file, value) {
  fs.writeFileSync(file + '.tmp', JSON.stringify(value, null, 2), { flush: true });
  try { JSON.parse(fs.readFileSync(file, 'utf8')); fs.copyFileSync(file, file + '.bak'); } catch { /* no había o estaba dañado: la copia buena se queda */ }
  fs.renameSync(file + '.tmp', file);
}
