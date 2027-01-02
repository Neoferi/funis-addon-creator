/** Panel «Problemas»: revisa todos los archivos del addon, no solo los abiertos. */
import { h, api, emit, listen, button, state, packs, packOf, fail, toast, fillWith, indexReady, strictText, debounce, lib, lite } from './core.js';
import { validateText, projectModules, scriptText } from './lang.js';
import { perfOf, plain, workOfAll } from './scriptcheck.js';
import { diagnose, prefs, setPref, emitAll } from './code.js';
import { legacyNotice } from '../shared/uiforms.js';
import { tryJsonc } from '../shared/jsonc.js';
import { setChecked, tally } from './marks.js';
import { checkVersions, compare, tooNew } from '../shared/apiversion.js';
import { checkAll, isGenerated, isSource, SCRIPT } from '../shared/scripts.js';

const JSONS = /\.(json|material)$/i, BIG = 2e6, SHOW = 800, RANK = { error: 0, warning: 1, info: 2 };
const key = (id, rel) => id + '/' + rel, PATHS = new Set(['texture', 'soundFile', 'lootTable', 'tradeTable']); // su nombre es la ruta del archivo

export function problemsPanel(host, { textOf, onCount }) {
  let found = new Map(), extra = new Map(), stale = false, done = false, running = null, progress = null, notes = false, turn = 0, queue = new Set();
  const list = h('div.scroll'), head = h('div.pad');
  host.append(head, list);
  const filesOf = (id) => state.files.get(id)?.files ?? [];

  async function json(id, rel) {
    let text = textOf(id, rel);
    if (text == null) { const { data } = await api('read', id, rel); if (data.length > BIG) return []; text = strictText(data)?.replace(/^\uFEFF/, ''); if (text == null) return [{ line: 1, severity: 'warning', message: 'No está guardado en UTF-8: el juego puede leer mal los acentos.' }]; }
    if (text.length > BIG) return [];
    const { problems } = await validateText(id, rel, text), old = packOf(id)?.kind === 'RP' && legacyNotice(rel, text, tryJsonc);
    const fresh = known?.then && packOf(id)?.kind === 'BP' ? tooNew(rel, tryJsonc(text), known.then, known.now).map((c) => { const i = text.indexOf(`"${c}"`); return { line: i < 0 ? 1 : text.slice(0, i).split('\n').length, severity: 'warning', message: `«${c}» no existe en Minecraft ${engine}, la versión mínima de este addon.` }; }) : [];
    return [...problems, ...(old ? [old] : []), ...fresh];
  }
  /** Rendimiento: en un .ts se mira su JavaScript y se traduce la línea. */
  let known = null, engine = '';
  /** Componentes que existían en la versión mínima del addon. Solo se descargan si el usuario lo pide. */
  async function target(download = false) {
    const m = projectModules.manifest?.header?.min_engine_version;
    engine = m ? [].concat(m).join('.') : ''; known = null;
    if (!engine) return;
    const [M, n, p] = engine.split('.').map(Number), v = `${M}.${n}.${Math.floor(p / 10) * 10}`;
    known = compare(v, '1.26.20') < 0 ? { none: true } : await api('components', v, download);
    known ??= { none: true };
  }
  async function scripts(put, live) {
    const bp = state.project?.bp;
    if (!bp) return;
    const all = filesOf(bp.id), set = new Set(all), rels = all.filter((f) => SCRIPT.test(f)), src = new Map(rels.map((r) => [r, scriptText(bp.id, r)]).filter(([, t]) => t != null));
    for (const r of rels) put(bp.id, r, []);
    const own = Map.groupBy(checkAll(src, projectModules.manifest, (r) => set.has(r)), (x) => x.rel);
    for (const [r, l] of own) if (r !== 'manifest.json') put(bp.id, r, l);
    const vers = checkVersions(projectModules.manifest, await api('apiTargets').catch(() => [])).map((x) => ({ line: 1, ...x }));
    found.set(bp.id + '/:manifest', { id: bp.id, rel: 'manifest.json', items: [...(own.get('manifest.json') ?? []), ...vers] });
    const heavy = Map.groupBy((await workOfAll(bp.id, src)).problems, (x) => x.rel);
    for (const r of src.keys()) {
      if (/\.d\.ts$/i.test(r) || isGenerated(src.get(r))) continue;
      const l = [...plain(await diagnose(bp.id, r).catch(() => [])), ...await perfOf(bp.id, r, src.get(r)), ...(heavy.get(r) ?? [])];
      if (!live()) return;
      put(bp.id, r, [...(own.get(r) ?? []), ...l]);
    }
  }
  /** Nombres repetidos y archivos que nadie usa: dependen de todo el addon, no de un solo archivo. */
  async function whole(live) {
    stale = false;
    const { orphans, repeated, chains } = await api('review'), out = new Map();
    const item = (x, o) => { const k = key(x.id, x.rel); if (!out.has(k)) out.set(k, { id: x.id, rel: x.rel, items: [] }); out.get(k).items.push(o); };
    for (const x of chains.problems) item(x, { line: x.line, severity: x.severity, message: x.message });
    if (state.vanilla.size) for (const x of chains.missing) if (!state.vanilla.get(x.list)?.has(x.name)) item(x, { line: x.line, severity: 'warning', message: `No existe la tabla de botín «${x.name}» en el addon ni en Minecraft.` });
    const put = (x, severity, message) => { const k = key(x.id, x.rel); if (!out.has(k)) out.set(k, { id: x.id, rel: x.rel, items: [] }); out.get(k).items.push({ line: 1, severity, message, find: PATHS.has(x.list) ? undefined : x.name }); };
    for (const x of repeated) put(x, 'warning', `«${x.name}» también está en «${x.other}»: el juego solo usará uno de los dos.`);
    // Sin los datos de Minecraft no se sabe qué archivos sustituyen a uno del juego
    if (state.vanilla.size) {
      const sounds = orphans.some((x) => x.list === 'soundFile') ? JSON.stringify(await lib('vanilla/resource_pack/sounds/sound_definitions.json').catch(() => '')) : '';
      for (const x of orphans) if (!state.vanilla.get(x.list)?.has(x.name) && !(x.list === 'soundFile' && (!sounds || sounds.includes('"' + x.name + '"')))) put(x, 'info', `Nada en el addon usa «${x.name}». Puede sobrar, salvo que lo uses con comandos dentro del juego.`);
    }
    if (live()) extra = out;
  }
  const all = () => { const l = new Map(found); for (const [k, f] of extra) l.set(k, { ...f, items: [...(l.get(k)?.items ?? []), ...f.items] }); return [...l.values()]; };
  async function run() {
    const mine = ++turn, live = () => mine === turn, put = (id, rel, items) => { if (items.length) found.set(key(id, rel), { id, rel, items }); else found.delete(key(id, rel)); };
    if (!state.project) return;
    running = true; done = false; progress = 0; found = new Map(); extra = new Map(); queue.clear();
    render();
    try {
      await Promise.all([indexReady(), state.scriptsReady]);
      await target().catch(() => {});
      const todo = packs().flatMap((p) => filesOf(p.id).filter((f) => JSONS.test(f)).map((f) => [p.id, f])), total = todo.length || 1;
      let n = 0;
      const worker = async () => { for (let x; live() && (x = todo.shift());) { put(...x, await json(...x).catch(() => [])); if (++n % 25 === 0) { progress = n / total; bar(); await new Promise((r) => setTimeout(r)); } } };
      await Promise.all(Array.from({ length: lite.on ? 2 : 6 }, worker));
      if (live()) await scripts(put, live);
      if (live()) await whole(live).catch((e) => { stale = true; fail(e); });
      if (live()) done = true;
    } finally { if (live()) { running = null; render(); if (done) emit('checked', count('error')); } }
  }
  /** Después de la primera revisión se repasa solo lo que cambia. */
  const later = debounce(async () => {
    if (!done || running) return;
    const mine = turn, l = [...queue];
    queue.clear();
    const put = (id, rel, items) => { if (mine === turn) { if (items.length) found.set(key(id, rel), { id, rel, items }); else found.delete(key(id, rel)); } };
    for (const k of l) { const id = k.slice(0, k.indexOf('/')), rel = k.slice(id.length + 1); if (JSONS.test(rel)) put(id, rel, filesOf(id).includes(rel) ? await json(id, rel).catch(() => []) : []); }
    if (l.some((k) => /\/scripts\/|\/manifest\.json$/.test(k))) { for (const r of found.values()) if (SCRIPT.test(r.rel) && !filesOf(r.id).includes(r.rel)) found.delete(key(r.id, r.rel)); await scripts(put, () => mine === turn); }
    if (mine === turn) { render(); emit('checked', count('error')); }
  }, 900);
  const again = debounce(() => { const mine = turn; if (done && stale && !running && host.offsetParent) whole(() => mine === turn).then(() => { if (mine === turn) render(); }).catch(() => { stale = true; }); }, 2500);
  const changed = (id, rels) => { if (done) { stale = true; again(); for (const r of rels) queue.add(key(id, r)); later(); } };
  listen('fsChange', ({ id, rels }) => changed(id, rels));
  listen('edited', (t) => changed(t.id, [t.rel]));
  listen('projectClosed', () => { turn++; found = new Map(); extra = new Map(); done = false; running = null; render(); });

  const count = (s) => all().reduce((a, f) => a + f.items.filter((x) => x.severity === s).length, 0);
  const bar = () => { const p = head.querySelector('progress'); if (p) p.value = progress; };
  const pref = (k, label, hint) => h('label.check', { title: hint }, h('input', { type: 'checkbox', checked: prefs[k], onchange: (e) => { setPref(k, e.target.checked); if (done && k !== 'compile') run().catch(fail); } }), h('span', {}, label));
  function render() {
    const e = count('error'), w = count('warning'), i = count('info'), ts = state.project?.bp && filesOf(state.project.bp.id).some(isSource);
    onCount(done ? e : 0); setChecked(done ? all() : []);
    fillWith(head, h('div.row', {}, button(done ? 'Volver a revisar' : 'Revisar todo el addon', () => run(), { ic: 'refresh', cls: done ? '' : 'primary', disabled: !!running }), h('span.grow'), done && h('span.sum', {}, e > 0 && h('b.bad', {}, tally(e, 0, 0)), e > 0 && w > 0 && ' · ', w > 0 && h('b.warn', {}, tally(0, w, 0)))),
      !state.vanilla.size && h('p.hint.nolibs', {}, 'Faltan los datos de Minecraft: solo se ven los errores de escritura, no las advertencias. ', h('button.link', { type: 'button', onclick: () => emit('needLibs') }, 'Descargarlos')),
      running && h('progress', { max: 1, value: progress ?? 0 }),
      h('details.dbgpts', {}, h('summary', {}, 'Opciones de scripts'),
        pref('checkJs', 'Revisar los tipos en los .js', 'Avisa de propiedades que no existen, argumentos de más y otros fallos sin ejecutar el juego'),
        pref('strict', 'Reglas estrictas', 'Obliga a comprobar los valores que pueden faltar (undefined)'),
        pref('compile', 'Convertir los .ts a .js al guardar', 'Si el addon tiene tsconfig.json se respeta su propio sistema y no se convierte solo'),
        ts && button('Convertir todos los .ts ahora', async () => { const r = await emitAll(); toast(`${r.ok} de ${r.total} archivos convertidos`); }, { ic: 'code' })),
      done && known?.ask && h('p.hint', {}, `Este addon funciona desde Minecraft ${engine}. `, h('button.link', { type: 'button', onclick: async (ev) => { ev.currentTarget.disabled = true; try { await target(true); if (known.none) { render(); return; } await run(); } catch (x) { fail(x); render(); } } }, 'Descargar los datos oficiales de esa versión'), ' para comprobar que no usa nada más nuevo.'),
      done && known?.none && h('p.hint', {}, `Microsoft no publica datos de Minecraft ${engine}: no se puede comprobar si usas algo más nuevo.`),
      done && i > 0 && h('label.check', {}, h('input', { type: 'checkbox', checked: notes, onchange: (ev) => { notes = ev.target.checked; render(); } }), h('span', {}, i === 1 ? 'Mostrar también 1 nota' : `Mostrar también ${i} notas`)));
    let n = 0;
    const groups = all().map((f) => ({ ...f, items: f.items.filter((x) => notes || x.severity !== 'info').sort((a, b) => RANK[a.severity] - RANK[b.severity] || a.line - b.line) })).filter((f) => f.items.length).sort((a, b) => RANK[a.items[0].severity] - RANK[b.items[0].severity] || a.rel.localeCompare(b.rel));
    fillWith(list, groups.map((f) => (n > SHOW ? null : h('div.group', {}, h('strong', { title: f.rel }, `${packOf(f.id)?.kind} · ${f.rel}`), f.items.slice(0, 50).map((x) => { n++; return h('button.hit.prob', { class: x.severity, onclick: () => emit('open', x.find ? { id: f.id, rel: f.rel, find: x.find } : { id: f.id, rel: f.rel, line: x.line }) }, h('i'), h('small', {}, String(x.line)), h('span', { title: x.message }, x.message)); }), f.items.length > 50 && h('p.dim', {}, `y ${f.items.length - 50} más`)))),
      !groups.length && h('p.empty', {}, running ? 'Revisando…' : done ? 'Todo en orden: no hay errores ni avisos.' : 'Revisa de una vez todos los JSON y los scripts, también los que no tienes abiertos.'));
  }
  render();
  return { check() { return running ? null : run(); }, show() { if (!done && !running) run().catch(fail); else { render(); again(); } } };
}
