/** Panel «Juego»: registro de contenido y depurador de scripts. */
import { h, api, on, emit, listen, button, icon, state, packs, fail, toast, debounce, fillWith, prompt, readText } from './core.js';
import { monaco } from './lang.js';
import { allBreaks, removeBreak, markLine } from './breaks.js';
import { compile } from './code.js';
import { namespace } from './explorer.js';
import { refIndex, refsIn } from '../shared/gamelog.js';
import { toGame, fromGame } from '../shared/debugproto.js';
import { isSource, jsOf, toJs, toTs } from '../shared/scripts.js';
import { tryJsonc } from '../shared/jsonc.js';

const LEVELS = ['error', 'warning', 'info', 'verbose'], MAX = 3000, SHOW = 300;
const link = (r) => h('button.link', { onclick: () => emit('open', { id: r.id, rel: r.rel, line: r.line }), title: r.rel }, r.rel.split('/').pop() + (r.line ? ':' + r.line : ''));

// ---------- Registro ----------
function logView() {
  const list = h('div.scroll.gamelog'), name = h('p.hint'), text = h('input', { type: 'search', placeholder: 'Filtrar mensajes', 'aria-label': 'Filtrar mensajes', spellcheck: false, oninput: () => draw() });
  const level = h('select', { 'aria-label': 'Importancia', onchange: () => draw() }, h('option', { value: 1 }, 'Errores y avisos'), h('option', { value: 0 }, 'Solo errores'), h('option', { value: 3 }, 'Todo'));
  const mine = h('input', { type: 'checkbox', checked: true, onchange: () => draw() });
  let entries = new Map(), index = null, file;
  const el = h('div.fillcol', {}, h('div.panelhead', {}, text, level), h('div.row.logbar', {}, h('label.check', {}, mine, h('span', {}, 'Solo este addon')), h('span.grow'), button('', () => { entries = new Map(); draw(); }, { ic: 'close', cls: 'ghost', title: 'Vaciar la lista' }), button('', () => api('logReveal').catch(fail), { ic: 'folder', cls: 'ghost', title: 'Mostrar el archivo en el Explorador de Windows' })), name, list);
  const own = (e) => {
    index ??= refIndex(packs().map((p) => ({ id: p.id, kind: p.kind, folder: p.folder, files: state.files.get(p.id)?.files ?? [] })));
    e.refs = refsIn(e.text, index);
    const t = e.text.toLowerCase(), ns = namespace();
    e.own = e.refs.length > 0 || (ns && ns !== 'minecraft' && t.includes(ns.toLowerCase() + ':')) || packs().some((p) => t.includes(p.folder.toLowerCase()) || (p.name.length > 3 && t.includes(p.name.toLowerCase())));
  };
  const draw = debounce(() => {
    const q = text.value.trim().toLowerCase(), max = +level.value, l = [];
    for (const e of [...entries.values()].reverse()) {
      if (e.own === undefined) own(e);
      if (LEVELS.indexOf(e.level) > max || (mine.checked && !e.own) || (q && !e.text.toLowerCase().includes(q))) continue;
      l.push(e);
      if (l.length >= SHOW) break;
    }
    fillWith(name, file ? `Leyendo ${file}` : 'El juego todavía no ha creado un registro. Actívalo en Minecraft: Ajustes › Creador › «Registro de contenido».');
    fillWith(list, l.map((e) => h('div.entry', { class: e.level }, h('div', {}, h('time', {}, e.time), h('b', {}, e.area), e.count > 1 && h('span.chip', { title: 'Veces que se repitió' }, '×' + e.count), e.refs.map(link)), h('p', {}, e.text))), !l.length && file && h('p.empty', {}, entries.size ? 'Nada que mostrar con este filtro.' : 'Sin mensajes por ahora.'));
  }, 120);
  on('gamelog', ({ reset, name: n, entries: add, more }) => {
    if (reset) entries = new Map();
    file = n;
    const last = [...entries.values()].at(-1);
    if (more && last) { last.text += more; last.own = undefined; }
    for (const e of add) { const k = e.level + e.area + e.text, x = entries.get(k); if (x) { entries.delete(k); x.count += e.count; x.time = e.time; entries.set(k, x); } else entries.set(k, e); }
    for (const k of entries.keys()) { if (entries.size <= MAX) break; entries.delete(k); }
    draw();
  });
  const again = () => { index = null; for (const e of entries.values()) e.own = undefined; };
  listen('files', again); listen('fsChange', again); listen('projectClosed', () => { entries = new Map(); file = undefined; again(); });
  return { el, show() { draw(); return api('logStart'); }, hide: () => api('logStop') };
}

// ---------- Depurador ----------
function debugView() {
  const el = h('div.fillcol'), out = [];
  let st = { state: 'off' }, frames = [], frame = 0, scopes = [], values = new Map(), maps = new Map(), stopErrors = true, mode = 'listen', port = 19144, verified = new Map(), turn = 0, busy = false, forced = null;
  const id = () => state.project?.bp?.id;
  const cmd = (c, args = {}) => api('debugCommand', c, args);
  const say = (message, level) => { out.push({ message, level }); if (out.length > 500) out.shift(); print(); };
  const print = debounce(() => { const c = el.querySelector('.console'); if (!c) return; const low = c.scrollTop + c.clientHeight > c.scrollHeight - 30; fillWith(c, out.map((x) => h('p', { class: ['verbose', '', 'warn', 'bad'][x.level] ?? '' }, x.message))); if (low) c.scrollTop = c.scrollHeight; }, 60);

  /** Los puntos puestos en un .ts se llevan a su .js con el mapa de líneas. */
  async function points() {
    const by = new Map();
    maps = new Map();
    for (const [rel, lines] of allBreaks()) {
      let to = rel, l = lines;
      if (isSource(rel)) { const c = await compile(id(), rel).catch(() => null); if (!c?.map) continue; maps.set(jsOf(rel), c.map); to = jsOf(rel); l = lines.map((n) => toJs(c.map, n)); }
      by.set(toGame(to), [...new Set([...(by.get(toGame(to)) ?? []), ...l])].sort((a, b) => a - b));
    }
    return [...by].map(([path, lines]) => ({ path, lines }));
  }
  async function sendBreaks() {
    if (st.state === 'off') return;
    const r = await api('debugBreaks', await points(), stopErrors);
    verified = new Map(r.map((x) => [x.path, x.ok]));
    if (r.some((x) => x.ok.includes(false))) say('El juego no aceptó algún punto de interrupción: ponlo en una línea con código que se ejecute.', 2);
  }
  /** Archivo y línea del editor para un marco de la pila. */
  async function place(f) {
    const rel = fromGame(f.filename), files = state.files.get(id())?.files ?? [], ts = rel.replace(/\.js$/i, '.ts');
    if (ts !== rel && files.includes(ts)) {
      if (!maps.has(rel)) { const c = await compile(id(), ts).catch(() => null); if (c?.map) maps.set(rel, c.map); }
      if (maps.has(rel)) return { rel: ts, line: toTs(maps.get(rel), f.line) };
    }
    return files.includes(rel) ? { rel, line: f.line } : null;
  }
  async function pick(i) {
    const mine = ++turn;
    frame = i; scopes = []; values = new Map();
    const f = frames[i];
    render();
    if (!f) return;
    const p = await place(f);
    if (mine !== turn) return;
    if (p) { state.toLine?.(id(), p.rel, p.line).then(() => mine === turn && markLine(id(), p.rel, p.line)).catch(() => {}); }
    const s = await cmd('scopes', { frameId: f.id });
    if (mine !== turn) return;
    scopes = (Array.isArray(s) ? s : s?.scopes ?? []).map((x) => ({ name: x.name, ref: x.reference ?? x.variablesReference, lazy: !!x.expensive }));
    render();
    for (const x of scopes.filter((y) => !y.lazy).reverse()) for (const v of await children(x.ref).catch(() => [])) values.set(v.name, v.value);
  }
  const children = async (ref) => { const r = await cmd('variables', { variablesReference: ref }); return (Array.isArray(r) ? r : r?.variables ?? []).slice(0, 2000); };
  function tree(name, value, ref, open = false) {
    if (!ref) return h('div.var', {}, h('b', {}, name), h('span', { title: value }, value));
    const box = h('div.kids');
    const d = h('details.var', { ontoggle: () => { if (d.open && !box.childElementCount) children(ref).then((l) => fillWith(box, l.length ? l.map((v) => tree(v.name, String(v.value ?? ''), v.variablesReference)) : h('p.dim', {}, 'Vacío'))).catch((e) => fillWith(box, h('p.dim', {}, e.message))); } }, h('summary', {}, h('b', {}, name), value && h('span', { title: value }, value)), box);
    d.open = open;
    return d;
  }
  async function paused({ reason, thread }) {
    st.thread = thread;
    const r = await cmd('stackTrace', { threadId: thread }), l = Array.isArray(r) ? r : r?.stackFrames ?? [];
    frames = l.slice(0, 100);
    st.reason = /exception/i.test(reason) ? 'Parado por un error' : /breakpoint/i.test(reason) ? 'Parado en un punto de interrupción' : 'Parado';
    await pick(0);
  }
  const step = async (c) => { if (busy) return; busy = true; try { await cmd(c, { threadId: st.thread ?? 0, singleThread: false }); } finally { busy = false; } };
  async function choose(list, need) {
    const m = tryJsonc(await readText(id(), 'manifest.json').catch(() => '')), own = (m?.modules ?? []).filter((x) => x?.type === 'script').map((x) => String(x.uuid).toLowerCase());
    const hit = list.find((p) => own.includes(p.uuid.toLowerCase())) ?? (list.length === 1 ? list[0] : null);
    if (hit || !list.length) { await begin(hit?.uuid ?? null, need); return; }
    forced = need; render();
  }
  async function begin(uuid, need) {
    const pass = need ? await prompt('Clave del servidor', 'Clave que pide el depurador del juego', '') : null;
    if (need && !pass) { await api('debugStop'); return; }
    await sendBreaks();
    await api('debugBegin', uuid, pass);
    say('Conectado al juego.', 1);
  }
  on('debug', (e) => {
    if (e.type === 'print') { say(e.message, e.level); return; }
    const was = st.state;
    st = { ...e, thread: st.thread, reason: st.reason };
    if (e.state !== 'paused') { turn++; frames = []; scopes = []; values = new Map(); markLine(); }
    if (was === 'running' && ['off', 'waiting'].includes(e.state)) say('El juego se desconectó.', 2);
    if (e.state === 'choose') choose(e.plugins, e.passcode).catch(fail);
    if (e.state === 'paused') { state.showDebug?.(); paused(e).catch(fail); }
    render();
  });
  listen('breaks', () => { if (['running', 'paused'].includes(st.state)) sendBreaks().catch(fail); render(); });
  listen('projectClosed', () => { out.length = 0; render(); });
  monaco.languages.registerHoverProvider(['javascript', 'typescript'], { provideHover(m, p) { const w = st.state === 'paused' && m.getWordAtPosition(p); return w && values.has(w.word) ? { contents: [{ value: '```js\n' + w.word + ' = ' + String(values.get(w.word)).slice(0, 1000) + '\n```' }] } : null; } });

  const command = () => (port === 19144 ? '/script debugger connect' : `/script debugger connect localhost ${port}`);
  const start = () => api('debugStart', mode, port).catch(fail);
  function render() {
    const on = ['running', 'paused'].includes(st.state), stop = st.state === 'paused', points = allBreaks();
    const kids = [];
    if (st.state === 'off') {
      kids.push(h('div.pad', {}, h('p', {}, 'Detén tus scripts en la línea que quieras y mira el valor de cada variable mientras juegas.'),
        h('ol.steps', {}, h('li', {}, 'Haz clic a la izquierda del número de una línea para poner un punto rojo.'), h('li', {}, 'Pulsa «Empezar a depurar».'), h('li', {}, mode === 'listen' ? 'En un mundo con trucos, escribe el comando que aparecerá aquí.' : 'El servidor tiene que estar esperando: «script debugger listen».')),
        h('label.field', {}, 'Dónde se ejecuta', h('select', { onchange: (e) => { mode = e.target.value; render(); } }, h('option', { value: 'listen', selected: mode === 'listen' }, 'Minecraft en este equipo'), h('option', { value: 'connect', selected: mode === 'connect' }, 'Servidor dedicado en este equipo'))),
        h('label.field', {}, 'Puerto', h('input', { type: 'number', min: 1024, max: 65535, value: port, onchange: (e) => { port = Math.round(+e.target.value) || 19144; } })),
        button('Empezar a depurar', start, { ic: 'bug', cls: 'primary' })));
    } else if (st.state === 'waiting') {
      kids.push(h('div.pad', {}, h('p', {}, h('b', {}, 'Esperando al juego…')), h('p', {}, 'Escribe esto en el chat de Minecraft, en un mundo con los trucos activados:'), h('code.cmd', {}, command()), h('div.row', {}, button('Copiar', () => navigator.clipboard.writeText(command()).then(() => toast('Comando copiado')).catch(fail), { cls: 'primary' }), button('Cancelar', () => api('debugStop').catch(fail))),
        h('p.hint', {}, 'Si el juego dice que no puede conectarse, la guía de Microsoft explica qué permiso falta.'), h('button.link', { onclick: () => api('external', 'https://learn.microsoft.com/minecraft/creator/documents/scriptdevelopertools') }, 'Abrir la guía de Microsoft')));
    } else if (st.state === 'connected') kids.push(h('p.empty', {}, 'Conectando…'));
    else if (st.state === 'choose') kids.push(h('div.pad', {}, h('p', {}, 'Elige el addon que quieres depurar:'), st.plugins.map((p) => button(p.name || p.uuid, () => begin(p.uuid, forced).catch(fail)))));
    if (on) {
      const b = (label, ic, fn, off) => button('', () => fn().catch(fail), { ic, cls: 'tool', title: label, disabled: off });
      kids.push(h('div.dbgbar', {}, stop ? b('Continuar (F5)', 'play', () => step('continue')) : b('Pausar', 'pause', () => cmd('pause', { threadId: 0 })), b('Siguiente línea (F10)', 'step', () => step('next'), !stop), b('Entrar en la función (F11)', 'stepin', () => step('stepIn'), !stop), b('Salir de la función (Mayús+F11)', 'stepout', () => step('stepOut'), !stop), h('span.grow'), h('span.dim', {}, stop ? st.reason ?? 'Parado' : 'En marcha'), button('', () => api('debugStop').catch(fail), { ic: 'stop', cls: 'tool', title: 'Terminar' })));
      if (stop) kids.push(h('div.scroll.dbg', {}, h('h4', {}, 'Llamadas'), frames.map((f, i) => h('button.hit', { 'aria-current': String(i === frame), onclick: () => pick(i).catch(fail) }, h('span', {}, f.name || '(anónima)'), h('small', {}, `${String(f.filename ?? '').split('/').pop()}:${f.line}`))), h('h4', {}, 'Variables'), scopes.map((s, i) => tree(s.name, '', s.ref, !i)), !scopes.length && h('p.dim', {}, 'Cargando…')));
    }
    if (st.state === 'off' || on) {
      kids.push(h('details.dbgpts', { open: !stop }, h('summary', {}, `Puntos de interrupción (${points.reduce((a, [, l]) => a + l.length, 0)})`),
        h('label.check', {}, h('input', { type: 'checkbox', checked: stopErrors, onchange: (e) => { stopErrors = e.target.checked; sendBreaks().catch(fail); } }), h('span', {}, 'Parar también cuando haya un error')),
        points.flatMap(([rel, l]) => l.map((n, i) => h('div.row', {}, h('i.bpdot', { class: verified.get(toGame(jsOf(rel)))?.[i] === false ? 'off' : '', title: verified.get(toGame(jsOf(rel)))?.[i] === false ? 'El juego no puede parar en esta línea' : null }), link({ id: id(), rel, line: n }), h('span.grow'), button('', () => removeBreak(rel, n), { ic: 'close', cls: 'ghost', title: 'Quitar' }))))));
    }
    if (on || out.length) {
      const go = h('input', { placeholder: stop ? 'Escribe una expresión y pulsa Intro' : 'Para calcular algo, el juego tiene que estar parado', disabled: !stop, spellcheck: false, 'aria-label': 'Expresión', onkeydown: async (e) => {
        if (e.key !== 'Enter' || !go.value.trim()) return;
        const x = go.value.trim();
        go.value = '';
        say('> ' + x, 0);
        try { const r = await cmd('evaluate', { expression: x, frameId: frames[frame]?.id, context: 'repl' }); say(String(r?.result ?? r?.value ?? JSON.stringify(r)), 1); } catch (er) { say(er.message, 3); }
      } });
      kids.push(h('div.console', { role: 'log' }), h('div.panelhead', {}, go));
    }
    const keep = document.activeElement?.closest?.('.panelhead') && el.contains(document.activeElement);
    fillWith(el, kids);
    print();
    if (keep) el.querySelector('.panelhead input')?.focus();
  }
  render();
  return { el, render, /** Teclas mientras el juego está parado. */ key(e) { if (st.state !== 'paused') return false; const c = { F5: 'continue', F10: 'next', F11: e.shiftKey ? 'stepOut' : 'stepIn' }[e.key]; if (!c) return false; step(c).catch(fail); return true; } };
}

export function gamePanel(host) {
  const log = logView(), dbg = debugView(), tabs = [['log', 'list', 'Registro'], ['debug', 'bug', 'Depurador']];
  let tab = 'log', visible = false;
  const seg = h('div.seg.full', { role: 'tablist' }, tabs.map(([id, ic, label]) => h('button', { data: { t: id }, onclick: () => set(id) }, icon(ic, 15), ' ', label)));
  host.append(h('div.panelhead', {}, seg), log.el, dbg.el);
  function set(id) {
    tab = id;
    log.el.hidden = id !== 'log'; dbg.el.hidden = id === 'log';
    for (const b of seg.children) b.setAttribute('aria-pressed', String(b.dataset.t === id));
    if (id === 'debug') dbg.render();
    if (visible) (id === 'log' ? log.show() : log.hide()).catch(fail);
  }
  set('log');
  return { set, key: dbg.key, show() { if (visible) return; visible = true; set(tab); }, hide() { if (!visible) return; visible = false; log.hide().catch(() => {}); } };
}
