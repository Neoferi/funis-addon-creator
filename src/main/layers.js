/**
 * Capas de las texturas. Un PNG de Minecraft no tiene capas, así que viven en la carpeta de datos y nunca dentro del addon.
 * Se guardan con la huella de la imagen ya mezclada: si el PNG cambia con otro programa, sus capas viejas no se le aplican.
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';

const deflate = promisify(zlib.deflate), inflate = promisify(zlib.inflate), KEY = /^[0-9a-f]{40}$/, MAX = 512 * 1024 * 1024;

export function createLayers(dir, limit = 500 * 1024 * 1024) {
  const fileOf = (key) => { if (!KEY.test(key)) throw new Error('Capas desconocidas'); return path.join(dir, key + '.capas'); };
  return {
    async save(key, data) {
      const p = fileOf(key);
      if (!data.length) { await fsp.rm(p, { force: true }); return true; } // sin datos se quita
      if (data.length > MAX) return false;
      await fsp.mkdir(dir, { recursive: true });
      const tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
      await fsp.writeFile(tmp, await deflate(data, { level: 6 }), { flush: true });
      await fsp.rename(tmp, p);
      return true;
    },
    async read(key) {
      const p = fileOf(key), b = await fsp.readFile(p).catch(() => null);
      if (!b) return null;
      const now = new Date();
      await fsp.utimes(p, now, now).catch(() => {}); // lo que se usa es lo último en irse
      return inflate(b, { maxOutputLength: MAX }).then((x) => new Uint8Array(x), () => null);
    },
    /** Si ocupan demasiado se van las que llevan más tiempo sin abrirse. */
    async prune() {
      const l = [];
      for (const f of await fsp.readdir(dir).catch(() => [])) { const p = path.join(dir, f), st = await fsp.stat(p).catch(() => null); if (!st) continue; if (f.endsWith('.tmp')) { if (Date.now() - st.mtimeMs > 864e5) await fsp.rm(p, { force: true }).catch(() => {}); } else l.push({ p, size: st.size, t: st.mtimeMs }); }
      let n = l.reduce((a, x) => a + x.size, 0);
      for (const x of l.sort((a, b) => a.t - b.t)) { if (n <= limit) break; await fsp.rm(x.p, { force: true }).catch(() => {}); n -= x.size; }
    },
  };
}
