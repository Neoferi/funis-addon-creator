import { createJsonService } from '../shared/jsonservice.js';

const base = 'app://funis/libs/schemas/';
const service = createJsonService({ base, load: async (p) => { const r = await fetch(base + p); if (!r.ok) throw new Error('Esquema no disponible'); return r.text(); } });

self.onmessage = async ({ data: { seq, op, args } }) => {
  try { self.postMessage({ seq, result: await service[op](args) }); } catch (e) { self.postMessage({ seq, error: e.message }); }
};
