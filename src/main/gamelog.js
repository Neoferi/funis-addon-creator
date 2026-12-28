/** Sigue el registro de contenido del juego mientras el panel está abierto. Solo lee, y solo el final: puede ocupar cientos de MB. */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { parseLog } from '../shared/gamelog.js';

const START = 1024 * 1024, STEP = 2 * 1024 * 1024, EVERY = 1000;

export function createGameLog({ dirs, emit }) {
  let timer = null, file = '', pos = 0, rest = Buffer.alloc(0), turn = 0, last = null;
  async function newest() {
    let best = null;
    for (const dir of dirs()) for (const n of await fsp.readdir(dir).catch(() => [])) {
      if (!/^ContentLog.*\.txt$/i.test(n)) continue;
      const p = path.join(dir, n), st = await fsp.stat(p).catch(() => null);
      if (st?.isFile() && (!best || st.mtimeMs > best.mtime)) best = { path: p, mtime: st.mtimeMs, size: st.size };
    }
    return best;
  }
  async function tick(mine) {
    const f = await newest();
    if (mine !== turn) return;
    if (!f) { if (file !== null) { file = null; emit({ reset: true, name: null, entries: [] }); } return; }
    let reset = false;
    if (f.path !== file || f.size < pos) { file = f.path; pos = Math.max(0, f.size - START); rest = Buffer.alloc(0); last = null; reset = true; }
    if (f.size === pos && !reset) return;
    let skipped = false;
    if (f.size - pos > STEP) { pos = f.size - STEP; rest = Buffer.alloc(0); last = null; skipped = true; }
    const cut = (reset || skipped) && pos > 0, h = await fsp.open(f.path, 'r');
    let data;
    try { const b = Buffer.alloc(f.size - pos); const r = await h.read(b, 0, b.length, pos); data = b.subarray(0, r.bytesRead); } finally { await h.close(); }
    if (mine !== turn) return;
    pos += data.length;
    const all = Buffer.concat([rest, data]), end = all.lastIndexOf(10) + 1;
    rest = all.subarray(end);
    if (rest.length > STEP) rest = Buffer.alloc(0);
    const lines = all.subarray(0, end).toString('utf8').split(/\r?\n/);
    if (cut) lines.shift(); // la primera quedó a medias
    const n = last?.text.length, prev = last, list = parseLog(lines, last);
    last = list.at(-1) ?? last;
    // El mismo aviso puede repetirse miles de veces por segundo: se envía una vez con su cuenta
    const map = new Map();
    for (const e of list) { const k = e.level + e.area + e.text, x = map.get(k); if (x) { x.count++; x.time = e.time; map.delete(k); map.set(k, x); } else map.set(k, { ...e, count: 1 }); }
    emit({ reset, name: path.basename(f.path), entries: [...map.values()].slice(-1500), more: prev && prev.text.length > n ? prev.text.slice(n) : '' });
  }
  function stop() { turn++; clearTimeout(timer); timer = null; file = ''; pos = 0; }
  return {
    stop,
    start() {
      stop();
      const mine = turn;
      const loop = async () => { await tick(mine).catch(() => {}); if (mine === turn) timer = setTimeout(loop, EVERY); };
      loop();
    },
    /** Final del último registro, para las herramientas. */
    async recent(max = 4 * 1024 * 1024) {
      const f = await newest();
      if (!f) return null;
      const h = await fsp.open(f.path, 'r');
      try { const from = Math.max(0, f.size - max), b = Buffer.alloc(f.size - from), r = await h.read(b, 0, b.length, from), t = b.subarray(0, r.bytesRead).toString('utf8'); return { name: path.basename(f.path), time: f.mtime, cut: from > 0, text: from ? t.slice(t.indexOf('\n') + 1) : t }; } finally { await h.close(); }
    },
    folder: async () => { const f = await newest(); return f?.path ?? null; },
  };
}
