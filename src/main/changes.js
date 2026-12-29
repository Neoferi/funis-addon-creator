/**
 * Cambios recientes: agrupa lo que se escribe en una sola acción (reemplazar en 50 archivos, crear una criatura,
 * una herramienta de Claude, una petición al asistente) para poder deshacerlo de una vez.
 *
 * - packs.js avisa de cada escritura; aquí solo se anota. Lo que había queda en el historial de cada archivo.
 * - Al deshacer se compara el contenido: un archivo editado después no se toca y se dice cuál es.
 * - Deshacer es otra acción más, así que también se puede deshacer.
 * - Un encargo reúne las llamadas que Claude hace para una misma petición: se deshace entero, en un paso.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import * as P from './packs.js';

/** Sin actividad durante este rato, lo siguiente que haga Claude ya es otro encargo. */
const PAUSE = 20 * 60000;
const MAX_GROUPS = 400, DAYS = 14, MAX_OPS = 20000;
const hash = (d) => crypto.createHash('sha1').update(d).digest('base64');
const low = (o) => o.id + '|' + o.rel.toLowerCase();

/** @param {{ file: string, trash: (id, rel) => Promise, dirty: () => Promise<{id,rel}[]>, ids: () => string[] }} host */
export function createChanges(host) {
  const als = new AsyncLocalStorage();
  let groups = null, window_ = null, saving = Promise.resolve(), timer = null, lastTask = 0;
  const tasks = new Map(); // conexión → encargo en marcha

  const load = async () => {
    if (groups) return groups;
    const l = await fsp.readFile(host.file, 'utf8').then(JSON.parse).catch(() => []);
    groups ??= (Array.isArray(l) ? l : []).filter((g) => Number.isFinite(g?.n) && g.n > Date.now() - DAYS * 864e5 && Array.isArray(g.ops));
    return groups;
  };
  const store = () => (saving = saving.then(async () => {
    const tmp = host.file + '.tmp';
    await fsp.writeFile(tmp, JSON.stringify(groups)); await fsp.rename(tmp, host.file);
  }).catch(() => {}));

  const now = () => { const g = als.getStore() ?? window_; return g && g.ops.length < MAX_OPS ? g : null; };
  const add = (g, op) => { g.ops.push(op); if (g === window_) arm(); };
  /** Una acción de la ventana que no llegó a cerrarse, por ejemplo porque se recargó, se cierra sola. */
  function arm() { clearTimeout(timer); timer = setTimeout(() => { const g = window_; window_ = null; if (g) close(g); }, 120000); timer.unref?.(); }

  P.setTracker({
    /** ¿Hace falta copiar lo que hay? No, si esta misma acción acaba de escribirlo. */
    wants(id, rel, mtime) { const g = now(); if (!g) return false; const k = low({ id, rel }), last = g.ops.findLast((o) => low(o) === k); return !(last?.k === 'w' && last.mtime === mtime); },
    wrote(o) {
      const g = now(); if (!g) return;
      const k = low(o), last = g.ops.findLast((x) => low(x) === k);
      if (last?.k === 'w' && last.mtime === o.old) { last.after = hash(o.data); last.mtime = o.mtime; return; }
      add(g, { k: 'w', id: o.id, rel: o.rel, time: o.time, after: hash(o.data), mtime: o.mtime });
    },
    moved(id, from, toId, to) { const g = now(); if (g) add(g, { k: 'm', id, rel: from, toId, to }); },
    gone(id, rel, time) { const g = now(); if (g) add(g, { k: 'x', id, rel, time }); },
    active: () => !!now(),
  });

  async function close(g) {
    if (!g.ops.length) return null;
    await load();
    groups.push({ n: g.n, label: g.label, ops: g.ops.map(({ mtime, ...o }) => o), ...(g.of ? { of: g.of } : {}), ...(g.task ? { task: { n: g.task.n, label: g.task.label } } : {}) });
    // Al llegar al máximo se quitan los más antiguos, sin dejar un encargo a medias
    let cut = Math.max(0, groups.length - MAX_GROUPS); const id = cut && groups[cut - 1].task?.n; while (id && groups[cut]?.task?.n === id && cut < groups.length - 1) cut++;
    groups.splice(0, cut);
    await store();
    return g.n;
  }
  const make = (label, of) => { const last = groups?.at(-1)?.n ?? 0; return { n: Math.max(Date.now(), last + 1), label: String(label).slice(0, 120), ops: [], of }; };
  /** Ejecuta algo y anota todo lo que escriba, también si falla a medias. */
  async function run(label, fn, of, task) {
    if (als.getStore()) return fn(); // ya dentro de una acción mayor
    await load();
    const g = make(label, of); g.task = task;
    try { return await als.run(g, fn); } finally { await close(g); }
  }
  /** Empieza un encargo nuevo en esa conexión. Sin nombre, se le pone la hora. */
  function startTask(who, label = '') { lastTask = Math.max(Date.now(), lastTask + 1); const t = { n: lastTask, label: String(label).trim().slice(0, 120), at: Date.now(), home: host.ids()[0] }; tasks.delete(who); tasks.set(who, t); if (tasks.size > 40) tasks.delete(tasks.keys().next().value); return t; }
  /** Una llamada de Claude: se suma al encargo en marcha, o empieza otro si hubo una pausa larga o se cambió de proyecto. */
  async function runTask(who, label, fn) {
    let t = tasks.get(who); if (!t || Date.now() - t.at > PAUSE || t.home !== host.ids()[0]) t = startTask(who);
    t.at = Date.now();
    try { return await run(label, fn, undefined, t); } finally { t.at = Date.now(); }
  }
  const files = (g) => [...new Map(g.ops.map((o) => [low(o), o])).values()];

  async function undoOp(o, dirty, out) {
    const bad = (why) => { out.left.push({ rel: o.rel, why }); return false; };
    if (!host.ids().includes(o.id)) return bad('ya no está abierto ese proyecto');
    const at = o.k === 'm' ? { id: o.toId, rel: o.to } : o;
    if (dirty.has(low(at))) return bad('tiene cambios tuyos sin guardar');
    if (o.k === 'm') {
      const st = await P.statIn(o.toId, o.to), back = await P.statIn(o.id, o.rel), same = o.id === o.toId && o.rel.toLowerCase() === o.to.toLowerCase();
      if (!st) return bad('ya no está donde se movió');
      if (back && !same) return bad('hay otro archivo en su sitio');
      if (st.dir && [...dirty].some((k) => k.startsWith(low(at) + '/'))) return bad('tiene cambios tuyos sin guardar');
      await P.renamePath(o.toId, o.to, o.rel, o.id);
      out.moved.push({ id: o.toId, from: o.to, toId: o.id, to: o.rel });
      return true;
    }
    const cur = await P.readFile(o.id, o.rel).catch((e) => { if (e.code === 'ENOENT') return null; throw e; });
    if (o.k === 'x') {
      if (cur) return bad('ya existe otro archivo ahí');
      const r = await P.writeFile(o.id, o.rel, await P.historyRead(o.id, o.rel, o.time), null);
      return r.mtime ? true : bad('ya existe otro archivo ahí');
    }
    if (!cur) return o.time === null ? true : bad('ya no está en el addon');
    if (hash(cur.data) !== o.after) {
      if (o.time !== null && hash(cur.data) === hash(await P.historyRead(o.id, o.rel, o.time))) return true;
      return bad('se cambió después');
    }
    if (o.time === null) { await host.trash(o.id, o.rel); out.removed.push({ id: o.id, rel: o.rel }); return true; }
    const r = await P.writeFile(o.id, o.rel, await P.historyRead(o.id, o.rel, o.time), cur.mtime);
    return r.mtime ? true : bad('se cambió después');
  }

  return {
    run, startTask, runTask,
    /**
     * Cómo estaban los archivos antes del último cambio de Claude o del asistente, o antes de todo el encargo.
     * @param {'previous'|'task'} which @returns {Promise<{id,rel,time:number|null}[]>} time null: no existía
     */
    async past(which) {
      await load();
      const ids = host.ids(), now = als.getStore(), l = groups.filter((g) => !g.undone && !g.of && /^(Claude|Asistente|Complemento): /.test(g.label) && g.ops.some((o) => o.k === 'w' && ids.includes(o.id))), last = l.at(-1);
      const some = now?.ops.some((o) => o.k === 'w') ? [now] : !last ? [] : which === 'task' && last.task ? l.filter((g) => g.task?.n === last.task.n) : [last], out = new Map();
      for (const g of some) for (const o of g.ops) if (o.k === 'w' && ids.includes(o.id) && !out.has(low(o))) out.set(low(o), { id: o.id, rel: o.rel, time: o.time });
      return [...out.values()];
    },
    /** La ventana escribe con varias peticiones sueltas: begin y end marcan dónde empieza y acaba la acción. */
    async begin(label) { await load(); if (window_ || als.getStore()) return 0; window_ = make(label); arm(); return window_.n; },
    async end(n) { if (!window_ || window_.n !== n) return null; const g = window_; window_ = null; clearTimeout(timer); return close(g); },
    /** Lo que la ventana escriba mientras fn trabaja pertenece a la acción de una herramienta. */
    async lend(fn) { const g = als.getStore(); if (!g || window_) return fn(); window_ = g; try { return await fn(); } finally { if (window_ === g) window_ = null; clearTimeout(timer); } },
    async list() {
      await load();
      const ids = host.ids();
      return groups.filter((g) => g.ops.some((o) => ids.includes(o.id))).reverse().map((g) => { const l = files(g); return { n: g.n, label: g.label, undone: !!g.undone, ...(g.task ? { task: g.task } : {}), files: l.length, some: l.slice(0, 200).map((o) => ({ id: o.id, rel: o.k === 'm' ? `${o.rel} → ${o.to}` : o.rel, kind: o.k === 'w' ? (o.time === null ? 'new' : 'edit') : o.k === 'm' ? 'move' : 'gone' })) }; });
    },
    /** Deshace una acción. later: true, también todas las que vinieron después; 'task', el encargo entero al que pertenece. */
    async undo(n, later, label) {
      if (window_) throw new Error('Espera a que termine el cambio en curso');
      await load();
      const ids = host.ids(), whole = later === 'task' ? groups.find((g) => g.n === n)?.task?.n : null, list = groups.filter((g) => !g.undone && (whole ? g.task?.n === whole : later === true ? g.n >= n : g.n === n) && g.ops.some((o) => ids.includes(o.id)));
      if (!list.length) throw new Error('Ese cambio ya no se puede deshacer');
      const dirty = new Set((await host.dirty()).map(low)), out = { done: 0, left: [], moved: [], removed: [] }, fine = new Set();
      await run(label, async () => {
        for (const g of list.reverse()) {
          let any = false;
          for (const o of g.ops.toReversed()) {
            const ok = await undoOp(o, dirty, out).catch((e) => { out.left.push({ rel: o.rel, why: P.friendly(e).message }); return false; });
            if (ok) { any = true; fine.add(low(o)); }
          }
          if (any) { g.undone = true; for (const x of groups) if (g.of?.includes(x.n)) x.undone = false; }
        }
      }, list.map((g) => g.n));
      await store();
      out.done = fine.size;
      return out;
    },
  };
}
