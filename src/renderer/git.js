/** Panel «Versiones»: git para todo el pack. El historial del reloj sigue aparte y siempre activo. */
import { h, api, emit, listen, button, state, packs, fail, toast, fillWith, debounce, dialog, confirmBox, prompt } from './core.js';
import { monaco, languageOf } from './lang.js';
import { viewKind } from '../shared/filetypes.js';
import { badBranch } from '../shared/gitparse.js';

const { editor } = monaco;
const MARKS = { new: ['+', 'Nuevo'], changed: ['•', 'Cambiado'], deleted: ['−', 'Borrado'], conflict: ['!', 'En conflicto'] }, SHOW = 400;
const text = (d) => { if (!d) return ''; try { return new TextDecoder('utf-8', { fatal: true }).decode(d); } catch { return new TextDecoder('windows-1252').decode(d); } };
const mark = (s) => h('i.gitmark', { class: s, title: MARKS[s][1] }, MARKS[s][0]);

/** Compara varios archivos: load(archivo) da [antes, después]. foot recibe close. */
async function compare(title, hint, files, load, first, foot) {
  const trash = [];
  const out = await dialog(title, (close) => {
    const view = h('div.diff'), list = h('div.versions', { role: 'listbox' }), code = h('div.diff'), other = h('div.diff', { hidden: true });
    let diff = null, seq = 0;
    view.append(code, other);
    const pick = async (f) => {
      const n = ++seq;
      for (const b of list.children) b.setAttribute('aria-selected', String(b.title === f.rel));
      try {
        const [a, b] = await load(f);
        if (n !== seq || !view.isConnected) return;
        const isText = viewKind(f.rel) === 'text' && (a?.length ?? 0) + (b?.length ?? 0) < 6e6;
        code.hidden = !isText; other.hidden = isText;
        if (isText) {
          diff ??= editor.createDiffEditor(code, { theme: 'funis', readOnly: true, automaticLayout: true, renderSideBySide: true, fontSize: 13, minimap: { enabled: false }, scrollBeyondLastLine: false, originalEditable: false });
          const old = diff.getModel(), l = languageOf(f.rel);
          diff.setModel({ original: editor.createModel(text(a), l), modified: editor.createModel(text(b), l) });
          old?.original.dispose(); old?.modified.dispose();
        } else {
          const pic = (d, label) => { if (!d) return h('figure', {}, h('figcaption', {}, `${label}: —`)); if (!/\.(png|jpe?g)$/i.test(f.rel)) return h('figure', {}, h('figcaption', {}, `${label}: ${(d.length / 1024).toFixed(1)} KB`)); const u = URL.createObjectURL(new Blob([d])); trash.push(() => URL.revokeObjectURL(u)); return h('figure', {}, h('img', { src: u, alt: label }), h('figcaption', {}, label)); };
          fillWith(other, pic(a, 'Antes'), pic(b, 'Después'));
        }
      } catch (e) { fail(e); }
    };
    trash.push(() => { const m = diff?.getModel(); diff?.dispose(); m?.original.dispose(); m?.modified.dispose(); });
    fillWith(list, files.slice(0, 2000).map((f) => h('button.gitfile', { role: 'option', title: f.rel, onclick: () => pick(f) }, mark(f.state), h('span', {}, f.rel.split('/').pop()))));
    requestAnimationFrame(() => { const f = first ?? files[0]; if (f) pick(f); });
    return [h('p.hint', {}, hint), h('div.history', {}, list, view), h('footer.sticky', {}, button('Cerrar', () => close()), foot?.(close))];
  }, { wide: 'huge' });
  trash.forEach((f) => f());
  return out;
}

/** @param ws espacio de trabajo: cambiar de rama o volver atrás exige tener todo guardado */
export function gitPanel(host, ws) {
  const box = h('div.scroll.git');
  host.append(box);
  let id = null, info = null, log = [], off = new Set(), message = '', busy = false, turn = 0, problem = null, missing = false;
  const list = () => packs();
  const pack = () => list().find((p) => p.id === id);

  async function load() {
    const n = ++turn;
    if (!state.project) return;
    if (!pack()) id = list()[0]?.id ?? null;
    if (!id) return;
    const mine = id;
    try {
      missing = !(await api('gitAvailable'));
      const s = missing ? null : await api('gitStatus', mine), l = s?.repo ? await api('gitLog', mine) : [];
      if (n !== turn) return;
      info = s; log = l; problem = null;
      const now = new Set(s?.files?.map((f) => f.rel));
      for (const r of off) if (!now.has(r)) off.delete(r);
    } catch (e) { if (n !== turn) return; info = null; problem = e.message; }
    render();
  }
  /** Hace una operación, avisa y vuelve a leer. */
  async function act(fn, done) {
    if (busy) return;
    busy = true; render();
    try { const r = await fn(); const m = typeof done === 'function' ? done(r) : done; if (m) toast(m); } catch (e) { if (e.code === 'WHO') await askWho(); else fail(e); } finally { busy = false; await load(); }
  }
  const clean = () => ws.askClose(ws.tabs.filter((t) => t.id === id)).then((ok) => { if (!ok) return false; const lost = ws.tabs.filter((t) => t.id === id && t.dirty); return ws.discard(lost).then(() => true); });

  async function askWho() {
    const r = await dialog('¿Quién firma las versiones?', (close) => {
      const name = h('input', { value: info?.who?.name ?? '', autofocus: true }), email = h('input', { value: info?.who?.email ?? '', type: 'email' }), err = h('p.error', { role: 'alert' });
      return h('form', { onsubmit: (e) => { e.preventDefault(); if (!name.value.trim() || !email.value.trim()) { err.textContent = 'Escribe un nombre y un correo'; return; } close([name.value, email.value]); } }, h('label.field', {}, 'Nombre', name), h('label.field', {}, 'Correo', email), h('p.hint', {}, 'Quedan escritos en cada versión. Si vas a publicar el repositorio, usa un correo que no te importe mostrar.'), err, h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Aceptar')));
    });
    if (r) await api('gitWho', id, ...r).then(() => toast('Listo. Ya puedes guardar la versión.')).catch(fail);
  }
  const disk = (rel) => api('read', id, rel).then((r) => r.data, () => null);
  const seeChange = (f) => compare('Cambios sin guardar en una versión', 'A la izquierda, la última versión; a la derecha, lo que hay ahora en el disco.', info.files, async (x) => [x.state === 'new' ? null : await api('gitFile', id, x.rel, ''), x.state === 'deleted' ? null : await disk(x.rel)], f);
  async function seeVersion(v) {
    const files = await api('gitChanges', id, v.hash);
    const go = await compare(v.message || v.hash.slice(0, 8), `${v.author} · ${new Date(v.time).toLocaleString(window.funis.lang)} · ${files.length} archivos`, files, async (x) => [x.state === 'new' ? null : await api('gitFile', id, x.rel, v.hash, true), x.state === 'deleted' ? null : await api('gitFile', id, x.rel, v.hash)], null, (close) => button('Volver a esta versión…', () => close(true), { ic: 'history' }));
    if (!go || !(await confirmBox('Volver a esta versión', `«${pack().folder}» quedará como estaba en «${v.message}». No se borra ninguna versión, y lo que tienes ahora pasa al historial del reloj de cada archivo.`, 'Volver a esta versión')) || !(await clean())) return;
    await act(() => api('gitRestore', id, v.hash), (r) => (r.files ? `${r.files} archivos cambiados. Guarda una versión para confirmarlo.` : 'Ya estaba igual que esa versión.'));
  }
  async function switchTo(name) { if (await clean()) await act(() => api('gitBranch', id, 'switch', name), `Ahora estás en «${name}»`); else render(); }
  async function newBranch() { const n = await prompt('Nueva rama', 'Nombre', '', { hint: 'Una copia aparte donde probar cambios sin tocar la rama actual.', check: badBranch }); if (n) await act(() => api('gitBranch', id, 'create', n), `Ahora estás en «${n}»`); }
  async function join() {
    const from = await dialog('Unir una rama', (close) => { const s = h('select', {}, info.branches.filter((b) => b !== info.branch).map((b) => h('option', { value: b }, b))); return [h('label.field', {}, `Traer a «${info.branch}» los cambios de`, s), h('footer', {}, button('Cancelar', () => close()), button('Unir', () => close(s.value), { cls: 'primary' }))]; });
    if (from && await clean()) await act(() => api('gitBranch', id, 'merge', from), (r) => (r ? 'Ramas unidas' : 'Esa rama no tenía nada nuevo'));
  }
  const commit = () => act(async () => {
    const rels = info.files.filter((f) => !off.has(f.rel)).map((f) => f.rel);
    if (ws.dirtyTabs.some((t) => t.id === id) && !(await ws.askSave(id))) return false;
    await api('gitCommit', id, rels, message); message = ''; off.clear();
    return true;
  }, (r) => r && 'Versión guardada en Git');

  function body() {
    if (missing) return [h('p', {}, 'Para guardar versiones de todo el addon hace falta Git, un programa gratuito. Instálalo y vuelve a abrir este.'), button('Ir a la página de Git', () => api('external', 'https://git-scm.com/downloads/win'), { ic: 'link' }), h('p.hint', {}, 'Sin Git, cada archivo sigue teniendo su historial en el botón del reloj.')];
    if (problem) return [h('p.error', { role: 'alert' }, problem), button('Volver a mirar', load, { ic: 'refresh' })];
    if (!info) return h('p.empty', {}, 'Mirando…');
    if (!info.repo) return [h('p', {}, 'Guarda fotos de todo el pack, compara qué cambió y vuelve a cualquiera de ellas. También puedes probar ideas en ramas aparte.'), button('Empezar a guardar versiones', () => act(() => api('gitInit', id), 'Listo. Elige los archivos y guarda la primera versión.'), { ic: 'branch', cls: 'primary', disabled: busy }), h('p.hint', {}, 'Todo se queda en tu equipo. El historial del botón del reloj sigue funcionando igual.')];
    const f = info.files, chosen = f.filter((x) => !off.has(x.rel)).length;
    const msg = h('textarea', { rows: 2, placeholder: 'Qué cambiaste', 'aria-label': 'Qué cambiaste', value: message, oninput: () => { message = msg.value; save.disabled = busy || !message.trim() || !chosen; } }), save = button(`Guardar versión (${chosen})`, commit, { ic: 'check', cls: 'primary', disabled: busy || !message.trim() || !chosen });
    return [
      h('div.row', {}, h('select.grow', { 'aria-label': 'Rama', disabled: busy, onchange: (e) => switchTo(e.target.value) }, !info.branch && h('option', { value: '' }, 'Sin rama'), [...new Set([info.branch, ...info.branches].filter(Boolean))].map((b) => h('option', { value: b, selected: b === info.branch }, b))), button('', newBranch, { ic: 'plus', title: 'Nueva rama', disabled: busy || !info.commit }), button('', join, { ic: 'branch', title: 'Unir otra rama a esta', disabled: busy || !info.branch || info.branches.length < 2 })),
      msg, save,
      h('h4', {}, f.length ? `Cambios (${f.length})` : 'Sin cambios desde la última versión'),
      f.length > 1 && h('label.check', {}, h('input', { type: 'checkbox', checked: chosen === f.length, onchange: (e) => { off = new Set(e.target.checked ? [] : f.map((x) => x.rel)); render(); } }), h('span', {}, 'Todos')),
      h('div', {}, f.slice(0, SHOW).map((x) => h('div.gitrow', {}, h('input', { type: 'checkbox', checked: !off.has(x.rel), 'aria-label': x.rel, onchange: (e) => { if (e.target.checked) off.delete(x.rel); else off.add(x.rel); render(); } }), h('button.gitfile', { title: `${MARKS[x.state][1]}: ${x.rel}`, onclick: () => seeChange(x) }, mark(x.state), h('span', {}, x.rel.split('/').pop()), h('small', {}, x.rel.split('/').slice(0, -1).join('/'))), x.state !== 'new' && button('', () => drop(x), { ic: 'undo', cls: 'ghost', title: 'Descartar los cambios de este archivo' })))),
      f.length > SHOW && h('p.dim', {}, `y ${f.length - SHOW} más`),
      log.length > 0 && h('h4', {}, 'Versiones'),
      h('div', {}, log.map((v) => h('button.gitver', { title: v.hash, onclick: () => seeVersion(v).catch(fail) }, h('strong', {}, v.message || v.hash.slice(0, 8)), h('small', {}, `${new Date(v.time).toLocaleString(window.funis.lang, { dateStyle: 'medium', timeStyle: 'short' })} · ${v.author}`)))),
    ];
  }
  async function drop(x) {
    if (!(await confirmBox('Descartar cambios', `«${x.rel}» volverá a la última versión. Lo de ahora queda en el historial del reloj.`, 'Descartar', true)) || !(await clean())) return;
    await act(() => api('gitDiscard', id, [x.rel]), 'Cambios descartados');
  }
  function render() {
    const typing = document.activeElement?.tagName === 'TEXTAREA' && box.contains(document.activeElement) && document.activeElement.selectionStart, top = box.scrollTop;
    fillWith(box, h('div.pad', {}, h('div.row', {}, h('select.grow', { 'aria-label': 'Pack', disabled: busy, onchange: (e) => { id = e.target.value; info = null; off.clear(); render(); load(); } }, list().map((p) => h('option', { value: p.id, selected: p.id === id }, `${p.kind} · ${p.folder}`))), button('', load, { ic: 'refresh', cls: 'ghost', title: 'Volver a mirar', disabled: busy })), body()));
    box.scrollTop = top;
    if (typing !== false && typing !== undefined) { const t = box.querySelector('textarea'); t?.focus(); t?.setSelectionRange(typing, typing); }
  }
  const later = debounce(() => { if (host.offsetParent && !busy) load(); }, 1200);
  listen('fsChange', later);
  listen('projectClosed', () => { turn++; id = null; info = null; log = []; off.clear(); message = ''; });
  return { show() { render(); load(); } };
}
