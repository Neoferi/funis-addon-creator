/** Pestañas, editor de texto, visores y guardado. */
import { h, $, api, button, icon, state, packOf, lib, listen, emit, toast, fail, dialog, menu, debounce, lite, confirmBox, MAX_TEXT } from './core.js';
import { breakGutter } from './breaks.js';
import { emitJs, renameSymbol } from './code.js';
import { isSource, isGenerated, SCRIPT } from '../shared/scripts.js';
import { monaco, uriOf, fileOf, languageOf, forget, goToRef, scriptOpened, scriptShown, scriptClosed } from './lang.js';
import { typeById, viewKind, PREVIEW } from '../shared/filetypes.js';
import { FORM } from '../shared/formschema.js';
import { fileColor } from './explorer.js';
import { isOfficial } from '../shared/uiforms.js';
import { tryJsonc } from '../shared/jsonc.js';
import { edPrefs } from './editorprefs.js';
import { markOf, badge, tally } from './marks.js';
import { formatTab } from './formatsave.js';

const { editor: med, KeyMod, KeyCode, Uri } = monaco;
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const maxViews = () => (lite.on ? 2 : 6);
/** Tipos que se abren en su editor visual, y dónde se recuerda si se prefiere ver el código. */
const VISUAL = { rp_particle: 'particleCode', rp_model: 'modelCode', rp_animation: 'modelCode', rp_controller: 'controllerCode', bp_controller: 'controllerCode', rp_ui_design: 'uiCode', bp_ui_design: 'uiCode', rp_ui: 'jsonUiCode' };
state.jsonUiCode = true; // un JSON UI escrito a mano se abre con su código a la vista
/** Editor de una interfaz: libre o con los formularios oficiales. */
const uiEditor = async (text) => (isOfficial(tryJsonc(text.replace(/^\uFEFF/, ''))) ? (await import('./formdesigner.js')).FormDesigner : (await import('./uidesigner.js')).UiDesigner);
/** ¿Hay algo que enseñar al lado del código? El formulario, si se eligió, o la vista de ese tipo de archivo. */
/** Scripts que se pueden ver y cambiar con bloques. */
const isScript = (t) => !!t.model && t.packKind === 'BP' && SCRIPT.test(t.rel) && !/\.d\.ts$/i.test(t.rel), blocksOn = (t) => isScript(t) && (t.blocks ??= localStorage.getItem('blocks') === '1');
const formOn = (t) => FORM.has(t.type) && (t.form ??= localStorage.getItem('form') === '1'), hasView = (t) => formOn(t) || blocksOn(t) || (PREVIEW.has(t.type) && !t.noPreview);
const VIEW = { rp_ui: ['Diseño', 'window'], rp_ui_design: ['Diseño', 'window'], bp_ui_design: ['Diseño', 'window'] };
const GRAPH = new Set(['rp_controller', 'bp_controller']);
/** Texto de un archivo. Los antiguos en windows-1252 se leen bien, pero solo para verlos. */
function decode(data) {
  const bom = data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf;
  try { return { bom, old: false, text: new TextDecoder('utf-8', { fatal: true }).decode(data) }; } catch { return { bom: false, old: true, text: new TextDecoder('windows-1252').decode(data) }; }
}
const EDITOR = {
  model: null, theme: 'funis', automaticLayout: true, fontSize: 14, fontFamily: 'Consolas, "Cascadia Mono", monospace', minimap: { enabled: true, maxColumn: 80 }, tabSize: 2, insertSpaces: true, detectIndentation: true, glyphMargin: true, lineNumbersMinChars: 4,
  quickSuggestions: { strings: true, other: true, comments: false }, suggest: { preview: true, showWords: false, snippetsPreventQuickSuggestions: false }, wordBasedSuggestions: 'off', bracketPairColorization: { enabled: true }, smoothScrolling: true, stickyScroll: { enabled: true }, fixedOverflowWidgets: true, scrollBeyondLastLine: false, padding: { top: 8 }, linkedEditing: true, 'semanticHighlighting.enabled': true, unicodeHighlight: { ambiguousCharacters: false },
};
const look = () => ({ wordWrap: edPrefs.wrap ? 'on' : 'off', fontSize: edPrefs.size });
/** Cada cuánto se mira si hay que guardar solo. Se guarda cuando pasa una vuelta entera sin cambios. */
const AUTO = 1500;
const within = (rel, base) => rel === base || rel.startsWith(base + '/');

export class Workspace {
  constructor(host) {
    this.tabs = []; this.active = null; this.closed = [];
    this.bar = h('div.tabs', { role: 'tablist' });
    this.actions = h('div.actions');
    this.text = h('div.text');
    this.preview = h('div.preview', { hidden: true });
    this.views = h('div.views', { hidden: true });
    this.empty = h('div.welcome', {}, h('p', {}, 'Abre un archivo del árbol de la izquierda.'), [['Ctrl + P', 'Ir a un archivo'], ['Ctrl + N', 'Nuevo archivo'], ['Ctrl + Shift + F', 'Buscar en el addon'], ['Ctrl + Espacio', 'Ver sugerencias'], ['F12', 'Ir a la definición'], ['F2', 'Cambiar un nombre en todo el addon'], ['Ctrl + S', 'Guardar']].map(([k, t]) => h('div.key', {}, h('kbd', {}, k), h('span', {}, t))));
    this.beside = h('div.beside', { hidden: true });
    this.main = h('div.main', { hidden: true }, this.text, this.beside, this.preview, this.views);
    host.append(h('div.tabbar', {}, this.bar, this.actions), this.main, this.empty);
    this.ed = this.createEditor(this.text);
    const map = () => this.ed.updateOptions({ minimap: { enabled: !lite.on, maxColumn: 80 } });
    map(); listen('lite', map);
    this.ed.onDidChangeCursorPosition(() => this.status());
    med.onDidChangeMarkers(() => this.status());
    this.refreshPreview = debounce(() => this.previewObj?.refresh(), 350);
    state.unsaved = (id, rel) => this.tabs.some((t) => t.dirty && t.id === id && (t.rel === rel || t.rel.startsWith(rel + '/')));
    listen('index', () => this.refreshPreview());
    setInterval(() => this.keepDrafts(), 3000); setInterval(() => this.autoSave(), AUTO);
    for (const e of ['pointerdown', 'pointerup', 'pointercancel']) addEventListener(e, () => { this.pressed = e === 'pointerdown'; }, true);
    listen('marks', () => this.paintMarks());
    listen('editorPrefs', () => { for (const x of [this.ed, this.ed2]) if (x) { x.updateOptions(look()); x.lens(); } this.remember(); });
    listen('open', (d) => this.open(d.id, d.rel, d).catch(fail));
    listen('openTypes', (d) => this.openTypes(d));
    listen('renamed', ({ id, from, to }) => this.renamed(id, from, to));
    listen('removed', ({ id, rel }) => { for (const t of [...this.tabs]) if (t.id === id && within(t.rel, rel)) this.drop(t); this.closed = this.closed.filter(([i, r]) => i !== id || !within(r, rel)); });
  }

  createEditor(host) {
    const ed = med.create(host, { ...EDITOR, ...look() });
    // Mensaje del peor problema al final de cada línea, si se eligió
    const notes = ed.createDecorationsCollection(), TAG = { 8: 'bad', 4: 'warn', 2: 'note' };
    ed.lens = () => {
      const m = ed.getModel(), by = new Map(); if (!m || !edPrefs.inline) { notes.clear(); return; }
      for (const x of med.getModelMarkers({ resource: m.uri })) if (TAG[x.severity] && x.startLineNumber <= m.getLineCount() && !(by.get(x.startLineNumber)?.severity >= x.severity)) by.set(x.startLineNumber, x);
      notes.set([...by].map(([l, x]) => { const c = m.getLineMaxColumn(l), s = x.message.split('\n')[0]; return { range: new monaco.Range(l, c, l, c), options: { showIfCollapsed: true, after: { content: '   ' + (s.length > 160 ? s.slice(0, 159) + '…' : s), inlineClassName: 'inlinemsg ' + TAG[x.severity], cursorStops: 3 } } }; }));
    };
    med.onDidChangeMarkers((l) => { const u = ed.getModel()?.uri.toString(); if (u && l.some((x) => x.toString() === u)) ed.lens(); }); ed.onDidChangeModel(() => ed.lens());
    ed.addAction({ id: 'fac.definition', label: 'Ir a la definición', keybindings: [KeyCode.F12], run: async () => { if (!(await goToRef(ed))) ed.trigger('kb', 'editor.action.revealDefinition'); } });
    ed.addAction({ id: 'fac.rename', label: 'Cambiar nombre en todo el addon', keybindings: [KeyCode.F2], precondition: 'editorLangId == javascript || editorLangId == typescript', contextMenuGroupId: '1_modification', run: () => renameSymbol(ed, (id, list) => this.editFiles(id, list)).catch(fail) });
    ed.onMouseDown((e) => { if (e.event.ctrlKey && e.target.position && ed.getModel()?.getLanguageId() === 'json') { ed.setPosition(e.target.position); goToRef(ed); } });
    breakGutter(ed);
    return ed;
  }
  /** Cambia varios archivos a la vez: quedan abiertos y sin guardar para poder revisarlos o deshacerlos. */
  async editFiles(id, list) {
    for (const f of list) {
      const t = await this.tabFor(id, f.rel);
      if (!t?.model || t.readOnly || t.model.getValue() !== f.text) throw new Error(`«${f.rel}» cambió mientras tanto; inténtalo de nuevo.`);
    }
    for (const f of list) {
      const m = this.find(id, f.rel).model, at = (n) => m.getPositionAt(n);
      m.pushStackElement();
      m.pushEditOperations([], f.edits.map((e) => { const a = at(e.start), b = at(e.start + e.length); return { range: new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column), text: e.text }; }), () => null);
      m.pushStackElement();
    }
    this.render();
  }

  // ---------- Editor de al lado ----------
  openBeside(t) {
    if (!t?.model) return;
    if (!this.ed2) {
      this.besideBar = h('div.besidebar'); this.besideText = h('div.text');
      this.beside.append(this.besideBar, this.besideText);
      this.beside.hidden = false;
      this.ed2 = this.createEditor(this.besideText);
      this.ed2.updateOptions({ minimap: { enabled: false } });
    }
    this.split = t;
    this.ed2.setModel(t.model);
    this.ed2.updateOptions({ readOnly: t.readOnly });
    this.render();
    this.ed2.focus();
  }
  closeBeside() { if (!this.split) return; this.split = null; this.ed2.setModel(null); this.render(); this.ed.focus(); }
  /** Pestaña donde se está escribiendo: la activa o la de al lado. */
  get focused() { return this.split && this.ed2.hasWidgetFocus() ? this.split : this.active; }
  async history(t) {
    const { historyDialog } = await import('./history.js');
    await historyDialog({ id: t.id, rel: t.rel, now: async () => (t.model ? t.model.getValue() : (await api('read', t.id, t.rel)).data), restore: async (data) => {
      const tab = this.find(t.id, t.rel);
      if (typeof data === 'string') { const x = tab ?? await this.tabFor(t.id, t.rel); this.activate(x); this.applyText(x, data.replace(/^\uFEFF/, '')); toast('Versión restaurada en el editor. Guarda para conservarla o deshaz con Ctrl+Z.'); return; }
      const now = await api('read', t.id, t.rel).catch((e) => { if (e.code === 'ENOENT') return { mtime: null }; throw e; });
      const r = await api('write', t.id, t.rel, data, now.mtime, true);
      if (r.conflict || r.exists) throw new Error('El archivo sigue cambiando; inténtalo de nuevo.');
      if (tab) await this.reload(tab);
      toast('Versión restaurada');
    } });
  }

  find(id, rel) { return this.tabs.find((t) => t.id === id && t.rel === rel); }
  get dirtyTabs() { return this.tabs.filter((t) => t.dirty); }

  /** Pestaña de un archivo; si no está abierto lo lee sin mostrarlo. */
  async tabFor(id, rel) {
    const t = this.find(id, rel);
    if (t) return t;
    const key = id + '/' + rel;
    this.opening ??= new Map();
    if (!this.opening.has(key)) this.opening.set(key, this.load(id, rel).finally(() => this.opening.delete(key)));
    return this.opening.get(key);
  }
  /** Archivo que edita el taller 3D sin salir de él: queda como pestaña, con su propio deshacer y guardado. */
  async linked(id, rel, owner) {
    const had = this.find(id, rel), t = await this.tabFor(id, rel);
    if (!t) return null;
    if (!had && t !== owner) t.by ??= owner; // la abrió el taller: se irá con su modelo
    if (t.by && !this.tabs.includes(t.by)) { if (!t.dirty) this.drop(t); return null; }
    if (t.kind === 'image' && !t.obj) { await this.createView(t); if (t.host) t.host.hidden = t !== this.active; }
    await t.obj?.ready;
    this.render();
    return t;
  }
  async open(id, rel, { line, find } = {}) {
    const t = await this.tabFor(id, rel);
    if (!t) return;
    t.by = null;
    // Las partículas se abren con la vista grande, salvo que se vaya a un punto del código o se prefiera verlo
    if (find || line) t.noCode = false; else if (isScript(t) && blocksOn(t)) t.noCode ??= true; else if (VISUAL[t.type]) t.noCode ??= !state[VISUAL[t.type]];
    this.activate(t);
    if (t.model && find) { const m = t.model.findMatches('"' + find + '"', false, false, true, null, false, 1)[0]; if (m) line = m.range.startLineNumber; }
    if (t.model && line) { this.ed.setPosition({ lineNumber: line, column: 1 }); this.ed.revealLineInCenter(line); }
    if (t.model) this.ed.focus();
  }

  async read(id, rel, max) {
    if (!id.startsWith('vanilla-')) return max ? api('read', id, rel, max) : api('read', id, rel);
    return { data: await lib(`vanilla/${id === 'vanilla-BP' ? 'behavior_pack' : 'resource_pack'}/${rel}`, 'bytes'), mtime: 0 };
  }

  /** Guardados que siguen en marcha tras cerrar su pestaña: volver a abrir el archivo los espera. */
  ending = new Map();
  async load(id, rel) {
    await this.ending.get(id + '/' + rel);
    const kind = viewKind(rel), vanilla = id.startsWith('vanilla-');
    const t = { id, rel, kind, vanilla, dirty: false, readOnly: vanilla, name: rel.split('/').pop(), packKind: vanilla ? id.slice(8) : packOf(id)?.kind };
    const { data, mtime, big } = await this.read(id, rel, kind === 'text' ? MAX_TEXT : undefined).catch((e) => { if (e.code !== 'TOOBIG') throw e; return { big: e.message, mtime: null }; });
    if (!vanilla && !packOf(id)) return null; // el proyecto se cerró mientras se leía
    t.mtime = mtime;
    if (big) { t.kind = 'binary'; t.big = big; t.readOnly = true; }
    else if (kind === 'text') {
      const d = decode(data);
      t.bom = d.bom; t.readOnly ||= d.old;
      if (d.old) toast(`«${t.name}» no está en UTF-8: se abre solo para lectura para no dañarlo.`);
      this.attach(t, d.text);
    }
    this.tabs.push(t);
    return t;
  }

  /** Crea el modelo de texto de una pestaña según su ruta actual. */
  attach(t, s) {
    const uri = uriOf(t.id, t.rel);
    scriptOpened(uri);
    const had = med.getModel(uri); // Monaco pudo crearlo antes con un texto que ya no es el actual
    if (had && had.getValue() !== s) had.setValue(s);
    t.model = had ?? med.createModel(s, languageOf(t.rel), uri);
    if (!had && !s.includes('\n')) t.model.setEOL(0); // una sola línea: sin nada que respetar, LF
    if (t.model.getLanguageId() !== languageOf(t.rel)) med.setModelLanguage(t.model, languageOf(t.rel)); // Monaco lo abrió como TypeScript para enseñar referencias
    scriptShown(t.model);
    t.savedVersion = t.model.getAlternativeVersionId();
    t.sub = t.model.onDidChangeContent(() => { this.setDirty(t, t.model.getAlternativeVersionId() !== t.savedVersion); if (t === this.active) this.refreshPreview(); emit('edited', t); });
    t.type = fileOf(uri)?.type ?? null;
  }
  // ---------- Borradores: lo que falta por guardar, por si el programa se cierra de golpe ----------
  versionOf(t) { return t.model ? t.model.getAlternativeVersionId() : t.obj?.undoStack ? t.obj.undoStack.length + '/' + (t.obj.redoStack?.length ?? 0) : null; }
  async keepDrafts() {
    if (this.drafting) return;
    this.drafting = true;
    try {
      for (const t of this.dirtyTabs) {
        const v = this.versionOf(t);
        if (t.vanilla || t.id === 'types' || v === null || t.draft === v || t.saving) continue;
        const { id, rel } = t, bytes = t.model ? new TextEncoder().encode((t.bom ? '\uFEFF' : '') + t.model.getValue()) : await t.obj.bytes();
        t.draft = v; t.drafted = rel;
        await api('draftSave', id, rel, bytes, t.mtime ?? null);
        if (!t.dirty || t.rel !== rel || !this.tabs.includes(t)) this.dropDraft(t, id, rel); // se guardó o se cerró mientras tanto
      }
    } catch { /* sin sitio en el disco: se intenta en la siguiente vuelta */ } finally { this.drafting = false; }
  }
  dropDraft(t, id = t.id, rel = t.drafted) { if (rel === undefined) return; t.draft = t.drafted = undefined; api('draftDrop', id, rel).catch(() => {}); }
  /** Ofrece lo que quedó sin guardar la última vez que se usó este proyecto. */
  async offerDrafts() {
    const l = await api('draftList');
    if (!l.length) return;
    const a = await dialog('Trabajo sin guardar', (close) => [h('p', {}, 'El programa se cerró sin guardar estos cambios:'), h('ul.drafts', {}, l.slice(0, 12).map((d) => h('li', {}, h('strong', {}, d.rel), ' ', h('small.dim', {}, new Date(d.time).toLocaleString()))), l.length > 12 && h('li', {}, `y ${l.length - 12} más`)), h('p.hint', {}, 'Los textos se abren sin guardar para que los revises. Las texturas y estructuras se guardan, y lo que había queda en el historial.'), h('footer', {}, button('Más tarde', () => close()), button('Descartar', () => close('no'), { cls: 'danger' }), button('Recuperar', () => close('yes'), { cls: 'primary' }))]);
    if (a === 'no') { for (const d of l) await api('draftDrop', d.id, d.rel); return; }
    if (a !== 'yes') return;
    const bad = [], changed = [];
    for (const d of l) try {
      const { data } = await api('draftRead', d.id, d.rel), now = await api('read', d.id, d.rel).catch((e) => { if (e.code === 'ENOENT') return { mtime: null }; throw e; });
      if (viewKind(d.rel) === 'text' && now.mtime !== null) {
        const t = await this.tabFor(d.id, d.rel);
        if (!t || t.readOnly) throw new Error('es de solo lectura');
        this.applyText(t, decode(data).text);
        if (d.mtime !== now.mtime) changed.push(t.name);
        if (!t.dirty) await api('draftDrop', d.id, d.rel);
      } else {
        const r = await api('write', d.id, d.rel, data, now.mtime, true);
        if (r.conflict || r.exists) throw new Error('el archivo está cambiando');
        await api('draftDrop', d.id, d.rel);
      }
      await this.open(d.id, d.rel);
    } catch (e) { bad.push(`«${d.rel}»: ${e.message}`); }
    if (bad.length) fail(new Error('No se pudo recuperar ' + bad.join(' · '))); else toast('Trabajo recuperado');
    if (changed.length) toast(`${changed.join(', ')}: el archivo cambió después. Revísalo antes de guardar.`, 'error', 9000);
  }

  /** Quita el modelo de una pestaña; el script sigue visible para los demás. */
  detach(t) {
    const m = t.model, u = m.uri, s = t.lost ? null : m.getValue();
    if (this.split === t) this.closeBeside();
    t.sub?.dispose();
    if (m.getLanguageId() === 'json') forget(m);
    m.dispose();
    if (t.id !== 'types') scriptClosed(u, s);
    // Se cerró sin guardar: para los demás scripts vuelve a valer lo que hay en el disco
    if (s === null) emit('discarded', { id: t.id, rel: t.rel });
  }

  openTypes({ uri, line }) {
    const u = typeof uri === 'string' ? Uri.parse(uri) : uri, key = u.toString();
    let t = this.tabs.find((x) => x.typesUri === key);
    if (!t) {
      const text = monaco.typescript.javascriptDefaults.getExtraLibs()[key]?.content ?? monaco.typescript.javascriptDefaults.getExtraLibs()[u.toString(true)]?.content;
      const model = med.getModel(u) ?? (text != null ? med.createModel(text, 'typescript', u) : null);
      if (!model) { toast('Esa definición no está cargada para la versión de tu manifest', 'error'); return; }
      t = { id: 'types', rel: u.path.replace('/node_modules/', ''), typesUri: key, kind: 'text', readOnly: true, vanilla: true, model, name: u.path.split('/').slice(-2).join('/'), dirty: false };
      this.tabs.push(t);
    }
    this.activate(t);
    if (line) { this.ed.setPosition({ lineNumber: line, column: 1 }); this.ed.revealLineInCenter(line); }
  }

  // ---------- Activación ----------
  activate(t) {
    const prev = this.active;
    if (prev?.model && prev !== t) prev.view = this.ed.saveViewState();
    if (prev !== t) this.closePreview();
    this.active = t;
    state.active = t;
    t && (t.used = Date.now());
    for (const x of this.tabs) if (x.host) x.host.hidden = x !== t;
    this.main.hidden = !t; this.empty.hidden = !!t;
    const text = !!t?.model;
    this.text.hidden = !text || (t.noCode && hasView(t)); this.views.hidden = text || !t;
    if (text && (prev !== t || this.ed.getModel() !== t.model)) {
      this.ed.setModel(t.model);
      if (t.view) this.ed.restoreViewState(t.view);
      this.ed.updateOptions({ readOnly: t.readOnly, readOnlyMessage: { value: t.vanilla ? 'Archivo de referencia: solo lectura' : 'Solo lectura' } });
    }
    if (!t) this.ed.setModel(null);
    if (t && !text && !t.obj) this.createView(t);
    if (text && hasView(t)) this.openPreview(t);
    this.render();
    emit('active', t);
  }

  async createView(t) {
    t.host?.remove();
    const host = t.host = h('div.viewer'), gone = () => !this.tabs.includes(t) || t.host !== host; // se cerró o se volvió a crear
    this.views.append(host);
    t.obj = { dispose() {} };
    try {
      if (t.kind === 'audio') {
        const { data } = await this.read(t.id, t.rel);
        if (gone()) return;
        const url = URL.createObjectURL(new Blob([data], { type: { ogg: 'audio/ogg', wav: 'audio/wav', mp3: 'audio/mpeg' }[t.rel.split('.').pop().toLowerCase()] }));
        t.host.append(h('div.audio', {}, icon('sound', 48), h('strong', {}, t.name), h('audio', { controls: true, src: url, onerror: () => t.host.append(h('p.error', {}, 'Este archivo de sonido no se puede reproducir.')) })));
        t.obj = { dispose: () => URL.revokeObjectURL(url) };
        return;
      }
      if (t.kind === 'binary') { t.host.append(h('p.empty', {}, t.big ? `${t.big}. Ábrelo con otro programa o divídelo en varios.` : 'Este tipo de archivo no se puede mostrar.'), !t.vanilla && button('Mostrar en el Explorador de Windows', () => api('reveal', t.id, t.rel).catch(fail))); return; }
      const [{ data, mtime }, mod] = await Promise.all([this.read(t.id, t.rel), t.kind === 'image' ? import('./image.js') : import('./structure.js')]);
      if (gone()) return;
      t.mtime = mtime;
      const opts = { id: t.id, rel: t.rel, bytes: data, readOnly: t.vanilla, onDirty: (d) => this.setDirty(t, d) };
      t.obj = t.kind === 'image' ? new mod.ImageEditor(t.host, opts) : new mod.StructureEditor(t.host, data, opts);
      this.limitViews();
    } catch (e) { host.replaceChildren(h('p.empty', {}, 'No se pudo abrir: ' + e.message)); }
  }
  /** El navegador admite pocos lienzos 3D a la vez: se cierran los más antiguos sin cambios. También las texturas que solo se miraron. */
  limitViews() {
    const seen = this.tabs.filter((x) => x.kind === 'image' && x.obj?.idle && x !== this.active).sort((a, b) => (a.used ?? 0) - (b.used ?? 0));
    while (seen.length > maxViews()) { const x = seen.shift(); x.obj.dispose(); x.obj = null; x.host.remove(); x.host = null; }
    const live = this.tabs.filter((x) => x.kind === 'structure' && x.obj && x !== this.active && !x.dirty).sort((a, b) => a.used - b.used);
    while (live.length >= maxViews()) { const x = live.shift(); x.obj.dispose(); x.obj = null; x.host.remove(); x.host = null; }
  }

  async openPreview(t) {
    if (this.previewTab === t) return;
    this.closePreview();
    this.previewTab = t;
    const job = this.previewJob = {}; // al apagarla y encenderla muy rápido solo vale la última
    this.preview.hidden = false;
    const note = h('p.note', { hidden: true }), body = h('div.previewbody');
    this.preview.replaceChildren(body, note);
    const form = formOn(t), blocks = blocksOn(t), visual = !form && VISUAL[t.type];
    this.preview.classList.toggle('big', !!visual || blocks);
    let Preview;
    try { Preview = blocks ? (await import('./blockeditor.js')).BlockEditor : form ? (await import('./jsonform.js')).JsonForm : t.type === 'rp_particle' ? (await import('./particles.js')).ParticlePreview : GRAPH.has(t.type) ? (await import('./controller.js')).ControllerEditor : /_ui_design$/.test(t.type) ? await uiEditor(t.model.getValue()) : t.type === 'rp_ui' ? (await import('./jsonuiview.js')).JsonUiView : visual ? (await import('./modeler.js')).Modeler : (await import('./preview.js')).Preview; } catch (e) { note.hidden = false; note.textContent = 'No se pudo iniciar la vista 3D: ' + e.message; return; }
    if (this.previewJob !== job) return;
    // Cambios hechos desde el panel visual: pasan por el editor, así que se pueden deshacer
    const apply = t.readOnly || t.vanilla || (blocks && isGenerated(t.model.getValue())) ? null : (text) => this.applyText(t, text);
    try { this.previewObj = new Preview(body, { type: t.type, model: t.model, getText: () => t.model.getValue(), onNote: (m) => { note.textContent = m ?? ''; note.hidden = !m; }, apply, history: { undo: () => t.model.undo(), redo: () => t.model.redo() }, file: { id: t.id, rel: t.rel, eol: t.model.getEOL(), tab: t.model.getOptions().indentSize, spaces: t.model.getOptions().insertSpaces, find: (s) => this.open(t.id, t.rel, { find: s }), show: (at) => { const p = t.model.getPositionAt(at); t.noCode = false; this.text.hidden = false; this.render(); this.ed.setPosition(p); this.ed.revealPositionInCenter(p); this.ed.focus(); } }, tab: t, docs: { open: (id, rel) => this.linked(id, rel, t), apply: (x, text) => this.applyText(x, text), saved: () => this.render(), has: (x) => this.tabs.includes(x), tabAt: (id, rel) => this.find(id, rel), tabOf: (o) => this.tabs.find((x) => x.obj === o) ?? null } }); } catch (e) { note.hidden = false; note.textContent = 'No se pudo iniciar la vista 3D: ' + e.message; }
  }
  /** Cambia el texto de una pestaña tocando solo lo que es distinto, como un paso que se puede deshacer. */
  applyText(t, text) {
    const old = t.model.getValue();
    if (text === old) return;
    let a = 0, b = 0;
    while (a < old.length && a < text.length && old[a] === text[a]) a++;
    while (b < old.length - a && b < text.length - a && old[old.length - 1 - b] === text[text.length - 1 - b]) b++;
    const from = t.model.getPositionAt(a), to = t.model.getPositionAt(old.length - b);
    t.model.pushStackElement();
    t.model.pushEditOperations([], [{ range: { startLineNumber: from.lineNumber, startColumn: from.column, endLineNumber: to.lineNumber, endColumn: to.column }, text: text.slice(a, text.length - b) }], () => null);
    t.model.pushStackElement(); t.visual = t.model.getAlternativeVersionId();
  }
  /** Archivos que se editan junto al activo (textura y animaciones de un modelo). */
  get companions() { return (this.previewTab === this.active && this.previewObj?.linked?.() || []).filter((t) => this.tabs.includes(t)); }
  closePreview() { this.previewObj?.dispose(); this.previewObj = this.previewTab = this.previewJob = null; this.preview.hidden = true; this.preview.replaceChildren(); }

  // ---------- Guardado ----------
  setDirty(t, d) {
    if (t.dirty === d) return;
    t.dirty = d;
    if (!d) this.dropDraft(t);
    this.tellDirty();
    this.render();
  }
  tellDirty() { if (!this.batch) api('setDirty', this.dirtyTabs.length > 0).catch(() => {}); }
  /** auto: lo pide el guardado automático; no da formato ni pregunta. */
  async save(t = this.focused, keep = false, auto = false) {
    if (t && t === this.active) for (const x of this.companions) if (x !== t && x.dirty && !(await this.save(x, false, auto))) return false;
    if (!t || t.readOnly || t.vanilla) return true;
    // Lo escrito mientras se guardaba se guarda a continuación
    while (t.saving) if (!(await t.saving)) return false;
    if (!t.dirty) return true;
    t.saving = this.saveNow(t, keep, auto).finally(() => { t.saving = null; });
    return t.saving;
  }
  async saveNow(t, keep, auto) {
    try {
      let bytes, version;
      if (!auto) await formatTab(t, [this.ed, this.ed2]);
      if (t.model) { version = t.model.getAlternativeVersionId(); bytes = new TextEncoder().encode((t.bom ? '\uFEFF' : '') + t.model.getValue()); } else { version = t.obj.undoStack.length; bytes = await t.obj.bytes(); }
      let r = await api('write', t.id, t.rel, bytes, t.mtime, keep);
      if ((r.conflict || r.exists) && this.batch) { this.batch.ask.push(t); return false; }
      if ((r.conflict || r.exists) && auto) { if (!t.external) { t.external = true; toast(`«${t.name}» cambió en el disco. Al guardar podrás elegir qué versión conservar.`); } return false; }
      if (r.conflict || r.exists) {
        const a = await dialog('El archivo cambió fuera del programa', (close) => [h('p', {}, `«${t.rel}» se modificó en el disco después de abrirlo.`), h('footer', {}, button('Cancelar', () => close()), button('Descartar lo mío y recargar', () => close('reload')), button('Guardar lo mío', () => close('mine'), { cls: 'primary' }))]);
        if (a === 'reload') { await this.reload(t); return true; }
        if (a !== 'mine') return false;
        const now = await api('read', t.id, t.rel).catch((e) => { if (e.code === 'ENOENT') return { mtime: null }; throw e; });
        r = await api('write', t.id, t.rel, bytes, now.mtime);
        if (r.conflict || r.exists) throw new Error('El archivo sigue cambiando; inténtalo de nuevo.');
      }
      t.mtime = r.mtime;
      if (t.model) { t.savedVersion = version; this.setDirty(t, t.model.getAlternativeVersionId() !== version); } else { t.obj.saved = version; t.obj.changed(); await t.obj.onSaved?.().catch(() => {}); }
      t.external = false; emit('saved', { id: t.id, rel: t.rel });
      if (!state.files.get(t.id)?.files.includes(t.rel)) if (this.batch) this.batch.lists.add(t.id); else { state.files.set(t.id, await api('list', t.id)); emit('files', t.id); }
      this.render();
      if (isSource(t.rel)) emitJs(t.id, t.rel).catch(fail);
      // De un diseño de interfaz salen los archivos que lee el juego
      if (/_ui_design$/.test(t.type)) if (this.batch) this.batch.ui = true; else await this.syncUi();
      return true;
    } catch (e) { if (this.batch) this.batch.bad.push(`«${t.name}»: ${e.message}`); else fail(new Error(`No se pudo guardar «${t.name}»: ${e.message}`)); return false; }
  }
  /** Guardado automático: lo que lleva una vuelta sin cambios, sin formato y sin preguntar nada. */
  async autoSave() {
    if (!edPrefs.auto || this.pressed || this.batch || this.autoing || document.querySelector('dialog[open]')) return;
    this.autoing = true;
    try { for (const t of this.dirtyTabs) { const v = this.versionOf(t); if (v === null || t.readOnly || t.vanilla || t.external || t.mtime == null || t.saving) continue; if (t.autoSeen !== v) { t.autoSeen = v; continue; } if (t.autoBad === v) continue; if (!(await this.save(t, false, true))) t.autoBad = v; } } finally { this.autoing = false; }
  }
  /** Guarda todo. Con muchos archivos lo hace por tandas: un fallo no detiene los demás y las preguntas quedan para el final. */
  async saveAll(list = this.dirtyTabs) {
    if (list.length < 4) { for (const t of list) if (!(await this.save(t))) return false; return true; }
    if (this.batch) return false;
    const b = this.batch = { ask: [], bad: [], lists: new Set(), ui: false }, todo = [...list];
    try { await Promise.all(Array.from({ length: 6 }, async () => { while (todo.length) await this.save(todo.shift()); })); } finally { this.batch = null; this.tellDirty(); this.render(); }
    for (const id of b.lists) { state.files.set(id, await api('list', id)); emit('files', id); }
    if (b.ui) await this.syncUi();
    if (b.bad.length) fail(new Error(`No se pudieron guardar ${b.bad.length} archivos. ${b.bad.slice(0, 3).join(' · ')}`));
    for (const t of b.ask) if (!(await this.save(t))) return false;
    return !b.bad.length;
  }
  async syncUi() { await (await import('./newui.js')).syncUi().catch((e) => fail(new Error(`El diseño se guardó, pero no los archivos del juego: ${e.message}`))); }
  /** Pregunta y guarda los archivos abiertos de un pack. */
  async askSave(id) { const l = this.tabs.filter((t) => t.id === id && t.dirty); if (!l.length) return true; return (await confirmBox('Cambios sin guardar', `Hay ${l.length} archivos abiertos sin guardar. Guárdalos para que entren en la versión.`, 'Guardar')) && this.saveAll(l); }
  /** Deja las pestañas como está el disco. */
  async discard(list) { for (const t of list) await this.reload(t).catch(() => this.drop(t)); }

  async reload(t) {
    if (t.model) {
      const { data, mtime } = await this.read(t.id, t.rel);
      if (!this.tabs.includes(t)) return;
      const { bom, old, text: s } = decode(data);
      t.mtime = mtime; t.bom = bom; t.readOnly = old;
      if (t === this.active) this.ed.updateOptions({ readOnly: old });
      if (s !== t.model.getValue()) { const v = t === this.active ? this.ed.saveViewState() : null; t.model.pushEditOperations([], [{ range: t.model.getFullModelRange(), text: s }], () => null); if (v) this.ed.restoreViewState(v); }
      t.savedVersion = t.model.getAlternativeVersionId();
      this.setDirty(t, false);
    } else { t.obj?.dispose(); t.obj = null; t.host?.remove(); t.host = null; this.setDirty(t, false); if (t === this.active) await this.createView(t); }
    t.external = false;
  }

  /** Cambios en el disco hechos por otros programas (o por Claude). */
  async external(id, rels, removed) {
    for (const t of [...this.tabs]) {
      if (t.id !== id || t.vanilla || !rels.includes(t.rel) || t.saving) continue;
      if (removed.includes(t.rel)) { if (!t.dirty) this.drop(t); else { t.mtime = null; toast(`«${t.name}» se borró del disco. Tus cambios siguen aquí.`); } continue; }
      try {
        const r = await api('read', id, t.rel);
        if (r.mtime === t.mtime || t.saving) continue;
        if (t.model && same(new TextEncoder().encode((t.bom ? '\uFEFF' : '') + t.model.getValue()), r.data)) { t.mtime = r.mtime; t.savedVersion = t.model.getAlternativeVersionId(); this.setDirty(t, false); continue; }
        if (!t.dirty) await this.reload(t); else if (!t.external) { t.external = true; toast(`«${t.name}» cambió en el disco. Al guardar podrás elegir qué versión conservar.`); }
      } catch { /* en uso; se comprobará al guardar */ }
    }
    if (this.previewObj) this.refreshPreview();
  }

  // ---------- Cierre ----------
  async askClose(list) {
    const d = list.filter((t) => t.dirty);
    if (!d.length) return true;
    const a = await dialog('Cambios sin guardar', (close) => [h('p', {}, d.length === 1 ? `«${d[0].rel}» tiene cambios sin guardar.` : `${d.length} archivos tienen cambios sin guardar.`), h('footer', {}, button('Cancelar', () => close()), button('No guardar', () => close('no'), { cls: 'danger' }), button('Guardar', () => close('yes'), { cls: 'primary' }))]);
    if (a === 'yes') { for (const t of d) if (!(await this.save(t))) return false; return true; }
    return a === 'no';
  }
  async close(list) { if (!(await this.askClose(list))) return false; for (const t of list) this.drop(t); return true; }
  drop(t) {
    if (!this.tabs.includes(t)) return;
    const k = t.id + '/' + t.rel, end = t.saving; if (end) { this.ending.set(k, end); end.finally(() => { if (this.ending.get(k) === end) this.ending.delete(k); }); }
    // La textura y las animaciones que abrió este modelo se cierran con él, salvo que tengan cambios o las use el que se está viendo
    const using = this.previewTab === t ? [] : this.companions;
    for (const x of this.tabs.filter((y) => y.by === t)) { x.by = null; if (using.includes(x)) x.by = this.previewTab; else if (!x.dirty && !x.saving && x !== this.active) { x.by = t; this.drop(x); } }
    const i = this.tabs.indexOf(t);
    this.tabs.splice(i, 1);
    if (t.id !== 'types' && !t.by) this.closed.push([t.id, t.rel]);
    if (t === this.active) this.activate(this.tabs[Math.min(i, this.tabs.length - 1)] ?? null);
    t.obj?.dispose(); t.host?.remove();
    t.lost = t.dirty;
    this.dropDraft(t);
    if (t.model) this.detach(t);
    this.tellDirty();
    this.render();
  }
  reopen() {
    for (let l; (l = this.closed.pop());) if (!this.find(...l) && (l[0].startsWith('vanilla-') || state.files.get(l[0])?.files.includes(l[1]))) { this.open(...l).catch(fail); return; }
  }
  dropAll() { for (const t of [...this.tabs]) this.drop(t); this.closed = []; }
  /** Al cambiar de nombre un archivo o una carpeta, sus pestañas siguen en su sitio, también con cambios sin guardar. */
  renamed(id, from, to) {
    const next = (rel) => to + rel.slice(from.length);
    this.closed = this.closed.map(([i, r]) => (i === id && within(r, from) ? [i, next(r)] : [i, r]));
    for (const t of [...this.tabs]) {
      if (t.id !== id || !within(t.rel, from)) continue;
      const rel = next(t.rel), was = t === this.active;
      if (!t.dirty && viewKind(rel) !== t.kind) { this.drop(t); if (was) this.open(id, rel).catch(fail); continue; }
      if (was && t.model) { t.view = this.ed.saveViewState(); this.closePreview(); this.ed.setModel(null); }
      const text = t.model?.getValue();
      if (t.model) this.detach(t);
      t.rel = rel; t.name = rel.split('/').pop();
      if (t.model) { this.attach(t, text); if (t.dirty) t.savedVersion = -1; } else if (t.kind === 'image' && t.obj) t.obj.tga = /\.tga$/i.test(rel);
      if (was) this.activate(t);
    }
    this.render();
  }

  // ---------- Barra y estado ----------
  // ---------- Pestañas de la última vez ----------
  /** Apunta qué pestañas hay abiertas en este proyecto. */
  remember() {
    const p = state.project; if (!p || this.restoring || this.ready !== p.id) return; // recién abierto todavía no hay nada que apuntar
    try {
      const all = JSON.parse(localStorage.getItem('tabs') ?? '{}'); delete all[p.id];
      if (edPrefs.tabs) all[p.id] = { l: this.tabs.filter((t) => t.id !== 'types' && !t.by).slice(-30).map((t) => [t.id, t.rel]), a: this.active ? [this.active.id, this.active.rel] : null };
      localStorage.setItem('tabs', JSON.stringify(Object.fromEntries(Object.entries(all).slice(-40))));
    } catch { /* sin sitio: no se recuerdan */ }
  }
  /** Vuelve a abrir las pestañas que había. Los archivos que ya no están se saltan. */
  async restore() {
    const p = state.project, begin = () => { this.ready = p.id; }; let s = null; try { s = JSON.parse(localStorage.getItem('tabs') ?? '{}')[p.id]; } catch { /* nada que abrir */ }
    if (!edPrefs.tabs || !s?.l?.length || this.tabs.length) { begin(); return; }
    this.restoring = true;
    try {
      const ok = ([id, rel]) => id.startsWith('vanilla-') || state.files.get(id)?.files.includes(rel);
      for (const x of s.l.filter(ok)) { if (state.project !== p) return; await this.tabFor(...x).catch(() => null); }
      if (state.project === p && !this.active) { const t = (s.a && this.find(...s.a)) ?? this.tabs.at(-1); if (t) { if (VISUAL[t.type]) t.noCode ??= !state[VISUAL[t.type]]; this.activate(t); } }
    } finally { this.restoring = false; if (state.project === p) begin(); this.render(); }
  }

  /** Señal de errores y advertencias en las pestañas, sin volver a crearlas. */
  paintMarks() { for (const [i, t] of this.tabs.entries()) { const el = this.bar.children[i], m = t.vanilla ? null : markOf(t.id, t.rel); if (!el) continue; el.classList.toggle('hasbad', !!m?.e); el.classList.toggle('haswarn', !!m && !m.e); el.querySelector('.markn')?.remove(); if (m) el.children[1].after(badge(m)); } }
  render() {
    if (this.batch) return;
    this.remember();
    this.bar.replaceChildren(...this.tabs.map((t) => h('div.tab', { role: 'tab', tabindex: 0, 'aria-selected': String(t === this.active), title: (t.vanilla ? 'Referencia · ' : t.packKind + '/') + t.rel, onclick: () => { t.by = null; this.activate(t); }, onkeydown: (e) => { if (e.key === 'Enter') { t.by = null; this.activate(t); } }, onauxclick: (e) => { if (e.button === 1) this.close([t]); }, oncontextmenu: (e) => { e.preventDefault(); menu(e.clientX, e.clientY, [t.model && { label: 'Abrir al lado', key: 'Ctrl+Shift+D', run: () => this.openBeside(t) }, !t.vanilla && { label: 'Historial de versiones…', run: () => this.history(t) }, (t.model || !t.vanilla) && '-', { label: 'Cerrar', run: () => this.close([t]) }, { label: 'Cerrar los demás', run: () => this.close(this.tabs.filter((x) => x !== t)) }, { label: 'Cerrar todos', run: () => this.close([...this.tabs]) }]); } },
      h('span.dot', { style: { background: fileColor(t.packKind, t.rel) } }), h('span', {}, t.name), t.packKind && this.tabs.some((x) => x !== t && x.name === t.name) && h('small', {}, t.packKind), t.dirty && h('span.mod', { title: 'Sin guardar', 'aria-label': 'Sin guardar' }), button('', (e) => { e.stopPropagation(); this.close([t]); }, { ic: 'close', cls: 'ghost', title: 'Cerrar (Ctrl+W)' }))));
    this.paintMarks();
    this.bar.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const t = this.active;
    this.beside.hidden = !this.split || !t?.model;
    if (this.split) this.besideBar.replaceChildren(h('span.dot', { style: { background: fileColor(this.split.packKind, this.split.rel) } }), h('span', { title: this.split.rel }, this.split.name), this.split.dirty ? h('span.mod', { title: 'Sin guardar' }) : '', h('span.grow'), button('', () => this.closeBeside(), { ic: 'close', cls: 'ghost', title: 'Cerrar el editor de al lado' }));
    this.actions.replaceChildren(...[
      t?.model && !this.text.hidden && ['json', 'javascript', 'typescript', 'markdown'].includes(t.model.getLanguageId()) && button('', () => { this.ed.focus(); this.ed.trigger('ui', 'editor.action.quickOutline'); }, { ic: 'list', cls: 'ghost', title: 'Ir a una parte del archivo (Ctrl+Shift+O)' }),
      t?.model && !this.text.hidden && button('', () => (this.split ? this.closeBeside() : this.openBeside(t)), { ic: 'split', cls: 'ghost', title: 'Editor de al lado (Ctrl+Shift+D)', 'aria-pressed': String(!!this.split) }),
      t && !t.vanilla && t.id !== 'types' && t.kind !== 'binary' && button('', () => this.history(t), { ic: 'history', cls: 'ghost', title: 'Historial de versiones' }),
      t?.model && !t.vanilla && FORM.has(t.type) && button('Formulario', () => { t.form = this.previewTab !== t || !formOn(t); localStorage.setItem('form', t.form ? '1' : '0'); t.noCode = false; this.text.hidden = false; this.closePreview(); if (hasView(t)) this.openPreview(t); this.render(); }, { ic: 'list', title: 'Rellenar con un formulario', 'aria-pressed': String(this.previewTab === t && formOn(t)) }),
      t && isScript(t) && button('Bloques', () => { t.blocks = !(this.previewTab === t && blocksOn(t)); localStorage.setItem('blocks', t.blocks ? '1' : '0'); t.noCode = t.blocks; this.closePreview(); this.text.hidden = t.noCode; if (t.blocks) this.openPreview(t); this.render(); }, { ic: 'blocks', title: 'Programar con bloques, sin escribir código', 'aria-pressed': String(this.previewTab === t && blocksOn(t)) }),
      t?.model && PREVIEW.has(t.type) && button(VIEW[t.type]?.[0] ?? (GRAPH.has(t.type) ? 'Diagrama' : 'Vista 3D'), () => { t.noPreview = this.previewTab === t && !formOn(t); if (FORM.has(t.type)) { t.form = false; localStorage.setItem('form', '0'); } t.noCode = false; this.text.hidden = false; this.closePreview(); if (!t.noPreview) this.openPreview(t); this.render(); }, { ic: VIEW[t.type]?.[1] ?? (GRAPH.has(t.type) ? 'graph' : 'cube'), 'aria-pressed': String(this.previewTab === t && !formOn(t)) }),
      t?.model && this.previewTab === t && button('Código', () => { t.noCode = !t.noCode; if (VISUAL[t.type]) state[VISUAL[t.type]] = !t.noCode; this.text.hidden = t.noCode; this.render(); }, { ic: 'code', 'aria-pressed': String(!t.noCode) }),
      t && !t.readOnly && !t.vanilla && ['text', 'image', 'structure'].includes(t.kind) && button('Guardar', () => this.save(), { ic: 'save', disabled: !t.dirty && !this.companions.some((x) => x.dirty), title: 'Guardar (Ctrl+S)' }),
    ].filter(Boolean));
    this.status();
  }
  status() {
    const t = this.active, s = $('#filestatus');
    if (!s) return;
    if (!t) { s.replaceChildren(); return; }
    const label = t.typesUri ? 'Definiciones de TypeScript' : t.type ? typeById(t.type)?.label : { image: 'Textura', structure: 'Estructura', audio: 'Sonido', binary: 'Archivo' }[t.kind] ?? { javascript: 'JavaScript', typescript: 'TypeScript', mcfunction: 'Función', lang: 'Idioma', json: 'JSON sin esquema conocido' }[t.model?.getLanguageId()] ?? 'Texto';
    const kids = [h('span', {}, label)];
    if (t.model && !t.vanilla) {
      const m = med.getModelMarkers({ resource: t.model.uri }), n = (v) => m.filter((x) => x.severity === v).length, e = n(8), w = n(4), i = n(2), p = this.ed.getPosition();
      kids.push(h('button.link', { title: 'Ir al siguiente problema (F8)', class: e ? 'bad' : w ? 'warn' : '', onclick: () => { this.ed.focus(); this.ed.trigger('ui', 'editor.action.marker.next'); } }, e || w || i ? tally(e, w, i).flatMap((x, k) => (k ? [' · ', h('span', {}, x)] : [h('span', {}, x)])) : 'Sin problemas'));
      // Sin esquemas no puede haber advertencias: hay que decirlo
      if (!state.vanilla.size && t.model.getLanguageId() === 'json') kids.push(h('button.link.warn.nolibs', { title: 'Sin los datos de Minecraft solo se ven los errores de escritura, no las advertencias', onclick: () => emit('needLibs') }, 'Avisos incompletos: faltan los datos de Minecraft'));
      if (p) kids.push(h('span', {}, `Lín. ${p.lineNumber}, col. ${p.column}`));
    }
    if (t.readOnly) kids.push(h('span', {}, 'Solo lectura'));
    s.replaceChildren(...kids);
  }
}
