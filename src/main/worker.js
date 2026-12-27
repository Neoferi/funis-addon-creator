/** Hilo de trabajo: indexa y busca sin bloquear la ventana. */
import { parentPort, workerData } from 'node:worker_threads';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { indexable, needsContent, indexFile, mergeIndex } from '../shared/indexer.js';
import { finder, TEXTUAL } from '../shared/scripts.js';

globalThis.__texts = workerData?.texts;
const MAX = 8 * 1024 * 1024;
/** packId -> { root, kind, files: Map<rel, entries> } */
let state = new Map(), opening = Promise.resolve();

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) await fn(items[i++]); }));
}

async function indexOne(p, rel) {
  if (!indexable(p.kind, rel)) return;
  try {
    let text = null;
    if (needsContent(rel)) {
      const full = path.join(p.root, rel);
      if ((await fsp.stat(full)).size > MAX) return;
      text = await fsp.readFile(full, 'utf8');
    }
    const e = indexFile(p.kind, rel, text);
    if (e.length) p.files.set(rel, e); else p.files.delete(rel);
  } catch { p.files.delete(rel); }
}

const merged = (s) => mergeIndex([...s].map(([id, p]) => [id, p.files]));

const ops = {
  async open({ packs }) {
    const mine = new Map(packs.map((p) => [p.id, { root: p.root, kind: p.kind, files: new Map() }]));
    state = mine;
    // Si se abre otro proyecto a mitad de la lectura, esta deja de trabajar
    opening = (async () => { for (const p of packs) await pool(p.files, 24, (rel) => (state === mine ? indexOne(mine.get(p.id), rel) : null)); })();
    await opening;
    return merged(mine);
  },
  /** @param {string[]} rels archivos que cambiaron y @param {string[]} files todos los que hay ahora */
  async change({ id, rels, files }) {
    const mine = state, p = mine.get(id);
    if (!p) return null;
    await opening; // un cambio durante la primera lectura no puede dar un índice a medias
    const now = new Set(files);
    for (const r of p.files.keys()) if (!now.has(r)) p.files.delete(r);
    await pool(rels.filter((r) => now.has(r)), 16, (r) => indexOne(p, r));
    return merged(mine);
  },
  /** count: solo cuenta las apariciones de cada archivo, sin límite (para reemplazar). */
  async search({ packs, query, limit, exact, word, count }) {
    const re = finder(query, { exact, word }), out = [];
    for (const p of packs) {
      const files = p.files.filter((f) => TEXTUAL.test(f));
      await pool(files, 24, async (rel) => {
        if (!count && out.length >= limit) return;
        try {
          const full = path.join(p.root, rel);
          if ((await fsp.stat(full)).size > MAX) return;
          const text = await fsp.readFile(full, 'utf8');
          if (count) { const n = text.match(re)?.length; if (n) out.push({ id: p.id, rel, n }); return; }
          if (text.search(re) < 0) return;
          const lines = text.split(/\r?\n/);
          for (let i = 0, n = 0; i < lines.length && n < 20 && out.length < limit; i++) {
            const c = lines[i].search(re);
            if (c >= 0) { n++; out.push({ id: p.id, rel, line: i + 1, col: c + 1, text: lines[i].slice(Math.max(0, c - 40), c + 120).trim() }); }
          }
        } catch { /* archivo ilegible */ }
      });
    }
    return out;
  },
};

parentPort.on('message', async ({ seq, op, args }) => {
  try { parentPort.postMessage({ seq, result: await ops[op](args) }); } catch (e) { parentPort.postMessage({ seq, error: e.message }); }
});
