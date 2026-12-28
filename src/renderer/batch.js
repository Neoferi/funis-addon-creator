/** Leer y escribir varios archivos de un pack como una sola acción: o se guardan todos o ninguno. */
import { api, state, strictText, fail } from './core.js';
import { refresh } from './explorer.js';
import { grouped } from './recent.js';

const enc = new TextEncoder(), BOM = '\uFEFF';
/** Acceso a un pack que recuerda la versión leída, para no pisar un cambio posterior. */
export function packIo(id) {
  const meta = new Map(), real = (rel) => state.files.get(id)?.files.find((f) => f.toLowerCase() === rel.toLowerCase());
  const io = {
    has: (rel) => !!real(rel), uuid: () => crypto.randomUUID(),
    async read(rel) {
      const r = real(rel); if (!r) return null;
      const { data, mtime } = await api('read', id, r), t = strictText(data);
      if (t === null) throw new Error(`«${r}» no está en UTF-8: conviértelo antes de continuar`);
      meta.set(r.toLowerCase(), { mtime, data, bom: t.startsWith(BOM) }); return t.replace(/^\uFEFF/, '');
    },
    /** @param {{ path: string, data: string }[]} writes */
    write: async (label, writes) => writeJobs(label, await io.jobs(writes)),
    async jobs(writes) {
      const jobs = [];
      for (const w of writes) { const r = real(w.path); if (state.unsaved(id, r ?? w.path)) throw new Error(`Guarda antes «${r ?? w.path}»: hay que añadirle datos`); if (r && !meta.has(r.toLowerCase())) await io.read(r); jobs.push({ id, rel: r ?? w.path, m: r ? meta.get(r.toLowerCase()) : null, data: w.data }); }
      meta.clear();
      return jobs;
    },
  };
  return io;
}
/** Escribe lo que preparó jobs(), también de varios packs a la vez. */
export async function writeJobs(label, jobs) {
  const done = [], ids = new Set(jobs.map((j) => j.id));
  try {
    await grouped(label, async () => {
      try {
        for (const j of jobs) {
          const r = await api('write', j.id, j.rel, enc.encode((j.m?.bom ? BOM : '') + j.data), j.m?.mtime ?? null);
          if (r.exists) throw new Error(`Ya existe «${j.rel}»`);
          if (r.conflict) throw new Error(`«${j.rel}» cambió mientras se escribía. Vuelve a intentarlo.`);
          done.push({ ...j, now: r.mtime });
        }
      } catch (e) { for (const d of done.reverse()) await (d.m ? api('write', d.id, d.rel, d.m.data, d.now) : api('trash', d.id, d.rel)).catch(fail); throw e; }
    });
  } finally { for (const id of ids) await refresh(id).catch(fail); }
  return done.length;
}
