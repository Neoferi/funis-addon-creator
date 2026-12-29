/** Hilo de trabajo: indexa y busca sin bloquear la ventana. */
import { parentPort, workerData } from 'node:worker_threads';
import fsp from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';
import { indexable, needsContent, indexFile, mergeIndex, touched } from '../shared/indexer.js';
import { review, mentions, forms } from '../shared/usage.js';
import { finder, TEXTUAL } from '../shared/scripts.js';
import { parseJsonc } from '../shared/jsonc.js';
import { nameFinder } from '../shared/bulk.js';
import { chained, checkChains } from '../shared/chains.js';
import { selfOf, usedBy } from '../shared/relations.js';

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

const merged = (s, only) => mergeIndex([...s].map(([id, p]) => [id, p.files]), only);

const ops = {
  async open({ packs }) {
    const mine = new Map(packs.map((p) => [p.id, { root: p.root, kind: p.kind, files: new Map() }]));
    state = mine;
    // Si se abre otro proyecto a mitad de la lectura, esta deja de trabajar
    opening = (async () => { for (const p of packs) await pool(p.files, 24, (rel) => (state === mine ? indexOne(mine.get(p.id), rel) : null)); })();
    await opening;
    return merged(mine);
  },
  /**
   * @param {string[]} rels archivos que cambiaron y @param {string[]} files todos los que hay ahora
   * @returns solo las listas que cambian, o null si los identificadores siguen igual (lo normal al guardar)
   */
  async change({ id, rels, files }) {
    const mine = state, p = mine.get(id);
    if (!p) return null;
    await opening; // un cambio durante la primera lectura no puede dar un índice a medias
    const now = new Set(files), lists = new Set(), note = (a, b) => { for (const l of touched(a, b)) lists.add(l); };
    for (const [r, e] of p.files) if (!now.has(r)) { note(e, []); p.files.delete(r); }
    await pool(rels.filter((r) => now.has(r)), 16, async (r) => { const old = p.files.get(r); await indexOne(p, r); note(old, p.files.get(r)); });
    return lists.size ? merged(mine, lists) : null;
  },
  /** Lo que se define dos veces y lo que nadie usa. Se lee en el momento: no ocupa memoria mientras se edita. */
  async review({ packs }) {
    const mine = state;
    await opening;
    const linked = [], res = await review([...mine].map(([id, p]) => [id, p.files]), async (add) => {
      for (const p of packs) await pool(p.files.filter(mentions), 16, async (rel) => {
        if (state !== mine) return;
        try {
          const full = path.join(p.root, rel);
          if ((await fsp.stat(full)).size > MAX) return;
          const text = await fsp.readFile(full, /\.mcstructure$/i.test(rel) ? 'latin1' : 'utf8'), kind = mine.get(p.id)?.kind;
          add(p.id, rel, text);
          if (chained(kind, rel)) linked.push({ id: p.id, kind, rel, text });
        } catch { /* archivo ilegible */ }
      });
    });
    return { ...res, chains: checkChains(linked.sort((a, b) => a.rel.localeCompare(b.rel))) };
  },
  /** Qué usa y quién usa un archivo o un identificador. */
  async relations({ id, rel, name, packs }) {
    await opening;
    const defs = [...state].flatMap(([p, x]) => [...x.files].map(([r, entries]) => ({ id: p, rel: r, entries }))), self = selfOf(defs, { id, rel, name }), own = new Set(self.map((x) => x.id + '/' + x.rel)), texts = [];
    // Un script o una función no define nada, pero sí usa cosas
    for (const s of self.length ? self : rel ? [{ id, rel }] : []) { const p = state.get(s.id); if (!p || !(TEXTUAL.test(s.rel) || /\.mcstructure$/i.test(s.rel))) continue; let text = await fsp.readFile(path.join(p.root, s.rel), /\.mcstructure$/i.test(s.rel) ? 'latin1' : 'utf8').catch(() => ''); if (name && self.length === 1 && s.names.length < (p.files.get(s.rel)?.length ?? 0)) { try { const cut = (o) => (!o || typeof o !== 'object' ? undefined : Object.hasOwn(o, name) ? o[name] : Object.values(o).map(cut).find((x) => x !== undefined)); text = JSON.stringify(cut(parseJsonc(text)) ?? ''); } catch { /* se mira entero */ } } texts.push({ rel: s.rel, text }); }
    const names = self.flatMap((s) => s.names.map(([list, n]) => ({ list, name: n }))), users = names.length ? await ops.usages({ names: names.slice(0, 400), own: self, packs, max: 3 }) : [];
    return { self, uses: usedBy(texts, defs, new Set([...own, ...(rel ? [id + '/' + rel] : [])])), users: users.map((u) => ({ ...u, names: (state.get(u.id)?.files.get(u.rel) ?? []).slice(0, 3) })) };
  },
  /** Lo que definen unos archivos: pares [lista, nombre]. */
  async defs({ id, rels }) { await opening; return rels.flatMap((r) => state.get(id)?.files.get(r) ?? []); },
  /** Archivos que definen un nombre. */
  async defined({ name }) { await opening; const out = []; for (const [id, p] of state) for (const [rel, l] of p.files) for (const [list, n] of l) if (n === name) out.push({ id, rel, list }); return out; },
  /** Todas las líneas donde aparece alguno de los nombres, también en textos traducidos y dentro de las estructuras. */
  async usages({ names, own, packs, max }) {
    const all = [...new Set(names.flatMap((n) => (n.list === 'lootTable' ? forms(n.list, n.name) : [n.name])))], res = all.map((n) => nameFinder(n, 'gi')), whole = new Set(names.map((n) => n.name.toLowerCase())), low = all.map((n) => n.toLowerCase()), skip = new Set(own.map((o) => o.id + '/' + o.rel)), out = [];
    for (const p of packs) await pool(p.files.filter((f) => (TEXTUAL.test(f) || /\.mcstructure$/i.test(f)) && !skip.has(p.id + '/' + f)), 16, async (rel) => {
      try {
        const full = path.join(p.root, rel), nbt = /\.mcstructure$/i.test(rel);
        if ((await fsp.stat(full)).size > MAX * (nbt ? 4 : 1)) return;
        const text = (await fsp.readFile(full, nbt ? 'latin1' : 'utf8')).replaceAll('\\/', '/'), l = text.toLowerCase();
        if (!low.some((n) => l.includes(n))) return;
        // Un NBT guarda delante la longitud del texto; ese byte podría parecer una letra del nombre
        if (nbt) { let n = 0; for (const w of low) for (let i = l.indexOf(w); i >= 0; i = l.indexOf(w, i + 1)) if ([0, 1].some((q) => text.charCodeAt(i - q - 2) + 256 * text.charCodeAt(i - q - 1) === w.length + q)) n++; if (n) out.push({ id: p.id, rel, n, lines: [] }); return; }
        const at = []; for (const [i, re] of res.entries()) if (whole.has(low[i]) || /\.mcfunction$/i.test(rel)) for (const m of text.matchAll(re)) at.push(m.index); // la forma corta de un botín solo vale en comandos
        if (!at.length) return;
        at.sort((a, b) => a - b); const lines = []; let line = 1, i = 0;
        for (const a of at) { while ((i = text.indexOf('\n', i)) >= 0 && i < a) { line++; i++; } if (i < 0) i = text.length; if (lines.at(-1) !== line) lines.push(line); if (lines.length > max) break; }
        out.push({ id: p.id, rel, n: at.length, lines });
      } catch { /* archivo ilegible */ }
    });
    return out.sort((a, b) => a.rel.localeCompare(b.rel));
  },
  /** Búsqueda con expresión regular, carpeta, contexto y límite. Una expresión que no termina se corta. */
  async find({ packs, query, regex, exact, word, folder, context, limit, skip = 0 }) {
    const re = regex ? new RegExp(query, exact ? 'u' : 'iu') : new RegExp(finder(query, { exact, word }).source, exact ? 'u' : 'iu'), out = [], dir = folder?.toLowerCase(), k = Math.max(0, Math.min(10, context ?? 0)), box = vm.createContext({ re, lines: null }), test = new vm.Script('lines.map((l, i) => (re.test(l.length > 4000 ? l.slice(0, 4000) : l) ? i : -1)).filter((i) => i >= 0)');
    let total = 0, slow = 0;
    for (const p of packs) for (const rel of p.files) {
      if (!TEXTUAL.test(rel) || (dir && !rel.toLowerCase().startsWith(dir))) continue;
      try {
        const full = path.join(p.root, rel);
        if ((await fsp.stat(full)).size > MAX) continue;
        const lines = (await fsp.readFile(full, 'utf8')).split(/\r?\n/);
        box.lines = lines;
        for (const i of test.runInContext(box, { timeout: 1500 })) { if (++total > skip && out.length < limit) out.push({ id: p.id, rel, line: i + 1, text: lines[i].trim().slice(0, 240), ...(k ? { around: lines.slice(Math.max(0, i - k), i + k + 1).map((l, q) => [Math.max(0, i - k) + q + 1, l.slice(0, 240)]) } : {}) }); }
      } catch (e) { if (e.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT' && ++slow > 2) throw new Error('La expresión regular tarda demasiado. Hazla más concreta'); }
    }
    return Object.assign({ list: out, total });
  },
  /** Reemplazos de texto; una expresión que no termina se corta. */
  async replace({ text, list }) {
    let t = text, n = 0;
    for (const r of list) {
      const re = r.regex ? new RegExp(r.find, 'gmu') : new RegExp(r.find.replaceAll('\r\n', '\n').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll('\n', '\\r?\\n'), 'gu');
      const v = new vm.Script('({ n: (t.match(re) || []).length, t: t.replace(re, plain ? () => to : to) })').runInNewContext({ t, re, to: r.replace, plain: !r.regex }, { timeout: 3000 });
      t = v.t; n += v.n;
    }
    return { text: t, n };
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
