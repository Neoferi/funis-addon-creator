/** Arranque, inicio, proyecto, librerías y conexión con Claude. */
import { h, $, api, on, emit, listen, button, icon, state, packs, packOf, setIndex, indexing, indexReady, clearLibs, lib, toast, fail, dialog, confirmBox, readText, fillWith, lite } from './core.js';
import { loadLibData, startJson, loadTypes, loadScripts, scriptsChanged, validateText, definedIn, fieldsOf, pickVersion, projectModules } from './lang.js';
import { searchPanel } from './search.js';
import { problemsPanel } from './problems.js';
import { gamePanel } from './debug.js';
import { Explorer, newFile, namespace } from './explorer.js';
import { Workspace } from './workspace.js';
import { docsPanel, clearDocs, searchDocs } from './docs.js';
import { assistantPanel } from './assistant.js';
import { modelList } from './newmodel.js';
import { pluginPanel } from './plugins.js';
import { clearVanilla } from './assets.js';
import { tryJsonc } from '../shared/jsonc.js';
import { newProject } from './newproject.js';
import { ownPrefix } from '../shared/project.js';
import { particleList } from './newparticle.js';
import { uiList, askUi, uiTurn } from './newui.js';
import { gitPanel } from './git.js';
import { exportDialog, versionDialog } from './exporter.js';
import { recentDialog } from './recent.js';
import { updateDialog, updateBoot } from './appupdate.js';
import { setPrefs } from './keys.js';
import { prefsDialog, zoomBy } from './prefs.js';
import { helpDialog, coach } from './help.js';

const settings = await api('getSettings');
lite.start(settings.software); setPrefs(settings);
let projects = [], users = [], recent = [], libStatus = 'idle', changes = [], claude = await api('claudeState');
const log = [];

// ---------- Armazón ----------
const homeBtn = button('Proyectos', () => goHome(), { ic: 'back', cls: 'ghost', hidden: true });
const title = h('span.title', {}, 'Funis Addon Creator');
const exportBtn = button('Exportar', () => exportDialog(async () => { const l = ws.dirtyTabs; return !l.length || ((await confirmBox('Cambios sin guardar', `Hay ${l.length} archivos abiertos sin guardar. Guárdalos para que entren en el addon exportado.`, 'Guardar')) && ws.saveAll()); }).catch(fail), { ic: 'cube', cls: 'ghost', hidden: true });
let newApp = null;
const appBtn = h('button.link.appversion', { type: 'button', title: 'Versión del programa', onclick: () => updateDialog({ settings, isDirty: () => ws.dirtyTabs.length > 0, found: newApp }).catch(fail) }, `v${settings.version}`);
const recentBtn = button('', () => recentDialog(), { ic: 'undo', cls: 'ghost', title: 'Cambios recientes', hidden: true });
const libBtn = button('Librerías', () => libsDialog(), { ic: 'book', cls: 'ghost' });
const claudeBtn = button('Claude', () => claudeDialog(), { ic: 'power', cls: 'ghost' });
/** Nombres guardados con las librerías -> nombre que se muestra. */
const LIB_NAMES = { 'Esquemas de Microsoft': 'Esquemas de Microsoft', 'Esquemas de validación': 'Esquemas de validación' };
const LANGS = [['es', 'Español'], ['en', 'English'], ['it', 'Italiano'], ['zh', '中文'], ['ja', '日本語'], ['pt', 'Português']];
const langSel = h('select.lang', { 'aria-label': 'Idioma', title: 'Idioma', onchange: async () => {
  const l = langSel.value;
  langSel.value = window.funis.lang;
  if (!(await confirmBox('Cambiar idioma', 'El programa se reiniciará para cambiar de idioma.', 'Reiniciar ahora')) || !(await ws.close([...ws.tabs]))) return;
  await api('setLang', l);
} }, LANGS.map(([v, t]) => h('option', { value: v, selected: v === window.funis.lang, lang: v }, t)));
const prefsBtn = button('', () => prefsDialog(), { ic: 'gear', cls: 'ghost', title: 'Ajustes (Ctrl+,)' });
const helpBtn = button('', () => help(), { ic: 'help', cls: 'ghost', title: 'Ayuda (F1)' });
const home = h('main.home'), work = h('main.work', { hidden: true });
$('#app').append(h('header.top', {}, h('img', { src: './icon.png', alt: '', width: 28, height: 28 }), title, homeBtn, h('span.grow'), appBtn, langSel, recentBtn, exportBtn, libBtn, claudeBtn, helpBtn, prefsBtn), home, work);

const side = h('aside.sidebar'), area = h('section.area');
const panels = { files: h('div.panel'), search: h('div.panel', { hidden: true }), problems: h('div.panel', { hidden: true }), git: h('div.panel', { hidden: true }), game: h('div.panel', { hidden: true }), ai: h('div.panel.ai', { hidden: true }), models: h('div.panel', { hidden: true }), particles: h('div.panel', { hidden: true }), ui: h('div.panel', { hidden: true }), docs: h('div.panel', { hidden: true }), plugins: h('div.panel', { hidden: true }) };
const rail = h('nav.rail', {}, [['files', 'folder', 'Archivos'], ['ai', 'chat', 'Asistente'], ['search', 'search', 'Buscar'], ['problems', 'warn', 'Problemas'], ['git', 'branch', 'Versiones'], ['game', 'bug', 'Juego'], ['models', 'model', 'Modelos 3D'], ['particles', 'spark', 'Partículas'], ['ui', 'window', 'Interfaces'], ['docs', 'book', 'Docs'], ['plugins', 'plug', 'Extras']].map(([id, ic, label]) => h('button', { data: { p: id }, 'aria-pressed': String(id === 'files'), onclick: () => showPanel(id), title: label }, icon(ic, 20), h('span', {}, label))));
side.append(...Object.values(panels));
const grip = h('div.grip', { role: 'separator', 'aria-label': 'Ancho del panel', onpointerdown: (e) => { grip.setPointerCapture(e.pointerId); const move = (x) => side.style.setProperty('width', Math.min(640, Math.max(200, x.clientX - 64)) + 'px'); grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', () => grip.removeEventListener('pointermove', move), { once: true }); } });
const apiStatus = h('button.link', { type: 'button', title: 'Cambiar la versión de la API de scripts', onclick: () => versionDialog(async (id, rel, text, before) => { await ws.editFiles(id, [{ rel, text: before, edits: [{ start: 0, length: before.length, text }] }]); await ws.open(id, rel); toast('Revisa el manifest y guárdalo para aplicar el cambio'); }) });
const liteBtn = h('button.link', { type: 'button', title: 'Menos calidad en las vistas 3D y animaciones a 30 fotogramas para equipos modestos. Se aplica a las vistas que abras a partir de ahora.', onclick: () => { lite.set(!lite.on); liteBadge(); } });
function liteBadge() { liteBtn.textContent = lite.on ? 'Modo ligero: sí' : 'Modo ligero: no'; liteBtn.setAttribute('aria-pressed', String(lite.on)); }
liteBadge();
work.append(rail, side, grip, area);
$('#app').append(h('footer.status', {}, h('div#filestatus'), h('span.grow'), liteBtn, apiStatus));
const explorer = new Explorer(panels.files), ws = new Workspace(area), docs = docsPanel(panels.docs), particles = particleList(panels.particles), models = modelList(panels.models), interfaces = uiList(panels.ui), assistant = assistantPanel(panels.ai), plugins = pluginPanel(panels.plugins);
const search = searchPanel(panels.search, ws), game = gamePanel(panels.game), git = gitPanel(panels.git, ws);
const problems = problemsPanel(panels.problems, { textOf: (id, rel) => { const t = ws.find(id, rel); return t?.model && t.dirty ? t.model.getValue() : null; }, onCount: (n) => { const b = rail.querySelector('[data-p=problems]'); b.classList.toggle('count', n > 0); b.dataset.n = n > 99 ? '99+' : n; } });
state.toLine = (id, rel, line) => ws.open(id, rel, { line });
state.showDebug = () => { showPanel('game'); game.set('debug'); };
state.modeler = () => (ws.previewObj?.edit && ws.previewObj.g ? ws.previewObj : null);

function showPanel(id) {
  for (const [k, p] of Object.entries(panels)) p.hidden = k !== id;
  for (const b of rail.children) b.setAttribute('aria-pressed', String(b.dataset.p === id));
  if (id === 'docs') { docs.show(); docs.focus(); }
  if (id === 'search') search.focus();
  if (id === 'problems') problems.show();
  if (id === 'git') git.show();
  if (id === 'game') { if (side.offsetWidth < 340) side.style.width = '380px'; game.show(); } else game.hide();
  if (id === 'particles') particles.show();
  if (id === 'models') models.show();
  if (id === 'ui') interfaces.show();
  if (id === 'plugins') plugins.show();
  if (id === 'ai') { if (side.offsetWidth < 380) side.style.width = '420px'; assistant.show(); }
}

// ---------- Ayuda ----------
/** Abre lo que piden la ayuda y la guía. */
async function goTo(to, entity) {
  if (to === 'prefs') return prefsDialog();
  if (to === 'guide') { if (!state.project?.bp) await createNew(); if (state.project?.bp) guide.start(); return; }
  if (!state.project) { toast('Abre o crea un proyecto primero'); return; }
  if (to === 'recent') return recentDialog();
  if (to === 'new') return newFile();
  if (to === 'new_entity') return newFile(state.project.bp?.id, '', 'e_blank');
  if (to === 'check') { showPanel('problems'); await problems.check(); return; }
  if (to === 'behavior') { if (entity) await ws.open(state.project.bp.id, entity); else showPanel('files'); return; }
  if (to === 'paint') { const rel = entity && (await modelOfEntity(entity)); if (rel) await ws.open(state.project.rp.id, rel); else showPanel('models'); return; }
  showPanel(to);
}
/** El modelo que usa una criatura del addon, por su identificador. */
async function modelOfEntity(rel) {
  await indexReady(); const id = tryJsonc(await readText(state.project.bp.id, rel).catch(() => ''))?.['minecraft:entity']?.description?.identifier, rp = state.project.rp?.id; if (!id || !rp) return null;
  for (const f of state.files.get(rp)?.files ?? []) { if (!/^entity\/.+\.json$/.test(f)) continue; const d = tryJsonc(await readText(rp, f).catch(() => ''))?.['minecraft:client_entity']?.description; if (d?.identifier !== id) continue; const at = state.index.get('geometry')?.get(Object.values(d.geometry ?? {})[0]); if (Array.isArray(at) && at[0] === rp) return at[1]; }
  return null;
}
const guide = coach((to, entity) => goTo(to, entity).catch(fail));
function help() { const host = [...document.querySelectorAll('[data-keys]')].find((x) => x.offsetParent), panel = rail.querySelector('[aria-pressed=true]')?.dataset.p; return helpDialog(!state.project ? 'home' : host?.dataset.keys.split(' ').pop() ?? (ws.focused && panel === 'files' ? 'code' : panel), goTo); }

// ---------- Inicio ----------
const iconCache = new Map();
async function packIcon(p) {
  if (!p?.hasIcon) return null;
  if (!iconCache.has(p.id)) iconCache.set(p.id, api('read', p.id, 'pack_icon.png').then((r) => URL.createObjectURL(new Blob([r.data]))).catch(() => null));
  return iconCache.get(p.id);
}
let homeFilter = '', homeUser = '';
const parts = (p) => [p.bp, p.rp, p.sp, p.wt].filter(Boolean);
const lazy = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { lazy.unobserve(e.target); packIcon(e.target.pack).then((u) => { if (u) e.target.src = u; }); } });
function renderHome() {
  const w = homeFilter.toLowerCase().split(/\s+/).filter(Boolean);
  const list = projects.filter((p) => (!homeUser || p.user === homeUser) && w.every((x) => [p.name, ...parts(p).flatMap((x) => [x.folder, x.name])].join(' ').toLowerCase().includes(x)));
  const at = (p) => { const i = recent.findIndex((r) => parts(p).some((x) => x.id === r)); return i < 0 ? 99 : i; };
  list.sort((a, b) => at(a) - at(b) || b.mtime - a.mtime);
  home.querySelector('.cards').replaceChildren(...list.map((p) => {
    const img = h('img', { alt: '', src: './icon.png', width: 64, height: 64 });
    const main = parts(p)[0];
    img.pack = parts(p).find((x) => x.hasIcon);
    lazy.observe(img);
    return h('button.cardp', { onclick: () => openProject(p) }, img, h('div', {}, h('strong', {}, p.name), h('p', {}, main.description || main.name), h('div.chips', {}, p.bp && h('span.chip.bp', {}, 'BP ' + (p.bp.version || '?')), p.rp && h('span.chip.rp', {}, 'RP ' + (p.rp.version || '?')), p.sp && h('span.chip.sp', {}, 'Skins'), p.wt && h('span.chip.wt', {}, 'Mundo'), at(p) < 99 && h('span.chip', {}, 'Reciente'))));
  }), ...(list.length ? [] : [h('p.empty', {}, projects.length ? 'Ningún proyecto coincide.' : 'No se encontraron packs de desarrollo. Crea un proyecto o elige otra carpeta Users.')]));
}
function buildHome(dir) {
  const many = users.filter((u) => projects.some((p) => p.user === u));
  fillWith(home, h('div.homehead', {}, h('div', {}, h('h1', {}, 'Tus addons'), h('p.dim', { title: dir }, dir)), h('span.grow'), button('Cambiar carpeta', async () => { if (await api('chooseUsersDir')) await scan(); }, { ic: 'folder' }), button('', () => scan(), { ic: 'refresh', title: 'Volver a buscar' }), button('Nuevo proyecto', () => createNew(), { ic: 'plus', cls: 'primary' })),
    h('div.homefilter', {}, h('input', { type: 'search', placeholder: 'Buscar proyecto', value: homeFilter, 'aria-label': 'Buscar proyecto', oninput: (e) => { homeFilter = e.target.value; renderHome(); } }), many.length > 1 && h('select', { 'aria-label': 'Usuario', onchange: (e) => { homeUser = e.target.value; renderHome(); } }, h('option', { value: '' }, 'Todos los usuarios'), many.map((u) => h('option', { value: u, selected: u === homeUser }, u)))),
    !projects.length && h('section.firsttime', {}, h('div.grow', {}, h('h2', {}, '¿Tu primera vez?'), h('p', {}, 'Haz una criatura desde cero en unos minutos. La guía te dice qué pulsar y comprueba cada paso.')), button('Empezar la guía', () => goTo('guide').catch(fail), { ic: 'play', cls: 'primary' })),
    h('div.cards'));
  renderHome();
}
async function scan() { const r = await api('scan'); ({ projects, users, recent } = r); for (const u of iconCache.values()) u.then((x) => x && URL.revokeObjectURL(x)); iconCache.clear(); buildHome(r.usersDir); }

async function createNew() {
  if (!users.length) { toast('No se encontró ninguna carpeta de usuario de Minecraft', 'error'); return; }
  try {
    const id = await newProject({ users, user: projects[0]?.user ?? (users.includes('Shared') ? 'Shared' : users[0]) });
    if (!id) return;
    await scan();
    const p = projects.find((x) => parts(x).some((y) => y.id === id));
    if (p) await openProject(p);
  } catch (e) { fail(e); }
}

// ---------- Proyecto ----------
let opening = 0;
async function openProject(p) {
  const n = ++opening; // con dos clics seguidos manda el último
  try {
    title.textContent = p.name;
    const files = await api('openProject', p.bp?.id ?? null, p.rp?.id ?? null, p.sp?.id ?? null, p.wt?.id ?? null);
    if (n !== opening) return;
    state.project = p; state.ns = null;
    state.files = new Map(Object.entries(files));
    // Nada de esperas entre recibir los archivos y esto: el índice llega enseguida y se perdería
    setIndex('index', {});
    indexing(true);
    state.nsReady = chosenPrefix(p).then((ns) => { if (n === opening) state.ns = ns; }, () => {});
    home.hidden = true; work.hidden = false; homeBtn.hidden = exportBtn.hidden = recentBtn.hidden = false;
    explorer.reset(); search.clear();
    showPanel('files');
    ws.render(); guide.resume();
    await syncApi();
    state.scriptsReady = loadScripts().catch(() => {});
    await ws.restore();
    if (n === opening) ws.offerDrafts().catch(fail);
  } catch (e) { if (n !== opening) return; if (!state.project) title.textContent = 'Funis Addon Creator'; fail(e); }
}
/** En un proyecto sin nada propio manda el prefijo que se eligió al crearlo. */
async function chosenPrefix(p) {
  for (const f of ['textures/item_texture.json', 'textures/terrain_texture.json']) if (state.files.get(p.rp?.id)?.files.includes(f)) { const ns = ownPrefix(tryJsonc(await readText(p.rp.id, f).catch(() => ''))); if (ns) return ns; }
  return null;
}
async function goHome() {
  ws.remember(); ws.restoring = true; // cerrar el proyecto no es cerrar sus pestañas
  try { if (!(await ws.close([...ws.tabs]))) return; ws.dropAll(); ws.ready = null; } finally { ws.restoring = false; if (ws.tabs.length) ws.render(); }
  opening++;
  state.project = null; state.files = new Map(); state.active = null;
  setIndex('index', {});
  indexing(false);
  projectModules.manifest = null;
  emit('projectClosed'); game.hide();
  loadScripts().catch(() => {}); // sin proyecto solo retira los scripts anteriores
  work.hidden = true; home.hidden = false; homeBtn.hidden = exportBtn.hidden = recentBtn.hidden = true;
  title.textContent = 'Funis Addon Creator';
  apiStatus.textContent = '';
  await api('closeProject');
  await scan();
}
/** Carga los tipos de la versión de API que pide el manifest abierto. */
async function syncApi() {
  const p = state.project, bp = p?.bp;
  const m = bp ? tryJsonc(await readText(bp.id, 'manifest.json').catch(() => '')) : null;
  const mods = (Array.isArray(m?.dependencies) ? m.dependencies : []).filter((d) => typeof d?.module_name === 'string' && d.version).map((d) => ({ name: d.module_name, version: [].concat(d.version).join('.') }));
  if (state.project !== p) return;
  projectModules.manifest = m ?? null;
  emit('manifest');
  try {
    const used = await loadTypes(mods);
    if (state.project !== p || !used) return;
    const srv = mods.find((x) => x.name === '@minecraft/server');
    apiStatus.textContent = srv ? `@minecraft/server ${srv.version}${used.server !== srv.version ? ` (tipos ${used.server})` : ''}` : '';
  } catch (e) { if (state.project === p) apiStatus.textContent = 'Sin tipos de la API: ' + e.message; }
}

on('index', (data) => { if (state.project) { setIndex('index', data); indexing(false); } });
on('changed', async ({ id, rels, files, index, removed }) => {
  if (!packOf(id)) return;
  state.files.set(id, files);
  if (index) setIndex('index', index, true);
  emit('fsChange', { id, rels });
  explorer.update(id);
  await ws.external(id, rels, removed);
  // Quien revisa los scripts espera a que se hayan vuelto a leer
  state.scriptsReady = Promise.all([state.scriptsReady, scriptsChanged(id, rels, removed).catch(() => {}), id === state.project?.bp?.id && rels.includes('manifest.json') ? syncApi() : null]);
});
listen('askAi', (text) => { showPanel('ai'); assistant.fill(text); });
on('gone', ({ id }) => { const p = packOf(id); if (p) toast(`La carpeta «${p.folder}» ya no está en el disco. Vuelve a «Proyectos» para actualizar la lista.`, 'error', 8000); });
listen('files', (id) => explorer.update(id));
listen('discarded', ({ id, rel }) => scriptsChanged(id, [rel], []).catch(() => {}));
listen('history', (r) => ws.history(ws.find(r.id, r.rel) ?? r).catch(fail));
listen('active', (t) => { if (t && !t.vanilla) explorer.reveal(t.id, t.rel); else explorer.render(); });

// ---------- Ir a archivo ----------
async function quickOpen() {
  if (!state.project) return;
  const every = () => packs().flatMap((p) => (state.files.get(p.id)?.files ?? []).map((rel) => ({ id: p.id, rel, kind: p.kind, low: rel.toLowerCase() })));
  let all = every(), off = [];
  const r = await dialog('Ir a archivo', (close) => {
    const list = h('div.pick', { role: 'listbox' });
    let hits = [], sel = 0, asked = '';
    const mark = () => [...list.children].forEach((b, i) => { b.setAttribute('aria-selected', String(i === sel)); if (i === sel) b.scrollIntoView({ block: 'nearest' }); });
    const show = (q) => {
      asked = q;
      const w = q.toLowerCase().split(/[\s/]+/).filter(Boolean);
      hits = all.filter((f) => w.every((x) => f.low.includes(x))).map((f) => { const n = f.low.split('/').pop(); return [(w[0] && n.startsWith(w[0]) ? -40 : w[0] && n.includes(w[0]) ? -20 : 0) + f.rel.length / 10, f]; }).sort((a, b) => a[0] - b[0]).slice(0, 100).map((x) => x[1]);
      sel = 0;
      list.replaceChildren(...hits.map((f) => h('button', { role: 'option', onclick: () => close(f) }, h('span', {}, f.rel.split('/').pop()), h('small', {}, f.kind + '/' + f.rel.split('/').slice(0, -1).join('/')))));
      mark();
    };
    show('');
    // Un archivo recién creado aparece sin tener que cerrar y volver a abrir
    off = ['files', 'fsChange'].map((e) => listen(e, () => { const keep = hits[sel]; all = every(); show(asked); const i = hits.findIndex((f) => f.id === keep?.id && f.rel === keep.rel); if (i > 0) { sel = i; mark(); } }));
    return [h('input', { autofocus: true, placeholder: 'Nombre del archivo', spellcheck: false, oninput: (e) => show(e.target.value), onkeydown: (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, Math.min(hits.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1))); mark(); } else if (e.key === 'Enter') { e.preventDefault(); if (hits[sel]) close(hits[sel]); } } }), list];
  }, { wide: true });
  off.forEach((f) => f());
  if (r) emit('open', r);
}

// ---------- Librerías ----------
function libBadge() { libBtn.classList.toggle('alert', changes.length > 0); libBtn.title = changes.length ? `${changes.length} actualizaciones disponibles` : 'Librerías de Bedrock'; }
async function checkLibs() { const r = await api('libsCheck'); changes = r.changes; libBadge(); return r; }
let progressEl = null;
on('progress', ({ message, fraction }) => { if (progressEl) { progressEl.querySelector('p').textContent = message; progressEl.querySelector('progress').value = fraction ?? 0; } });
async function applyLibs() {
  clearLibs(); clearVanilla(); clearDocs();
  setIndex('vanilla', await loadLibData());
  if (state.project) await syncApi();
}
async function updateLibs(refresh) {
  if (libStatus === 'busy') return;
  libStatus = 'busy'; refresh();
  try { await api('libsUpdate'); await applyLibs(); changes = []; libBadge(); toast('Librerías actualizadas'); } catch (e) { fail(new Error('No se actualizó nada: ' + e.message)); } finally { libStatus = 'idle'; refresh(); }
}
/** La descarga pública no trae las librerías de Minecraft: se piden a sus fuentes oficiales al abrirla. */
async function firstLibs() {
  await dialog('Un último paso', (close) => {
    const box = h('div');
    const draw = (error) => {
      const busy = libStatus === 'busy';
      progressEl = busy ? h('div.progress', {}, h('p', {}, 'Conectando…'), h('progress', { max: 1, value: 0 })) : null;
      fillWith(box, h('p', {}, 'Para ayudarte mientras editas, el programa necesita los datos y las texturas de Minecraft. Se descargan una sola vez desde Mojang, Microsoft y Blockception.'), h('p.hint', {}, 'Hace falta internet y puede tardar un par de minutos. Sin ellos podrás abrir tus addons, pero sin sugerencias, revisiones ni modelos de Minecraft.'), error && h('p.error', { role: 'alert' }, error), progressEl,
        h('footer', {}, button('Ahora no', () => close(), { disabled: busy }), button('Descargar', async () => { libStatus = 'busy'; draw(); let bad = ''; try { await api('libsUpdate'); await applyLibs(); } catch (e) { bad = 'No se pudo descargar: ' + e.message; } finally { libStatus = 'idle'; } if (bad) draw(bad); else { close(); toast('Todo listo'); } }, { ic: 'download', cls: 'primary', disabled: busy })));
    };
    draw();
    return box;
  });
  progressEl = null;
}
async function libsDialog() {
  const meta = await api('libsInfo');
  if (!meta) return firstLibs();
  await dialog('Librerías de Bedrock', () => {
    const box = h('div');
    let info = '', current = meta;
    const refresh = async () => {
      current = await api('libsInfo').catch(() => current);
      progressEl = libStatus === 'busy' ? h('div.progress', {}, h('p', {}, 'Conectando…'), h('progress', { max: 1, value: 0 })) : null;
      const row = new Map(changes.map((c) => [c.name, c]));
      box.replaceChildren(...[
        h('p', {}, `Instaladas el ${new Date(current.date).toLocaleDateString(window.funis.lang, { dateStyle: 'long' })}. Incluyen la API de scripts, componentes, esquemas, Molang, comandos y los packs vanilla de referencia.`),
        h('table', {}, Object.entries(current.versions).map(([k, v]) => h('tr', {}, h('td', {}, LIB_NAMES[k] ?? k), h('td', {}, v), h('td', {}, row.has(k) ? h('span.new', {}, '→ ' + row.get(k).to) : '')))),
        changes.filter((c) => !current.versions[c.name] ).map((c) => h('p.new', {}, `Nuevo: ${LIB_NAMES[c.name] ?? c.name} ${c.to}`)),
        info && h('p', { role: 'status' }, info), progressEl,
        h('label.check', {}, h('input', { type: 'checkbox', checked: settings.autoCheck, onchange: (e) => { settings.autoCheck = e.target.checked; api('setAutoCheck', settings.autoCheck).catch(fail); } }), h('span', {}, 'Buscar actualizaciones al iniciar')),
        h('footer', {}, button('Buscar actualizaciones', async (e) => { e.currentTarget.disabled = true; info = 'Consultando a Microsoft y Mojang…'; refresh(); try { await checkLibs(); info = changes.length ? `${changes.length} actualizaciones disponibles.` : 'Ya tienes lo más reciente.'; } catch (x) { info = 'No se pudo consultar: ' + x.message; } refresh(); }, { ic: 'refresh', disabled: libStatus === 'busy' }), button(changes.length ? 'Actualizar librerías' : 'Volver a descargar', () => updateLibs(refresh), { ic: 'download', cls: changes.length ? 'primary' : '', disabled: libStatus === 'busy' })),
      ].flat().filter(Boolean));
    };
    refresh();
    return box;
  }, { wide: true });
  progressEl = null;
}

// ---------- Claude ----------
function claudeBadge() { claudeBtn.classList.toggle('on', claude.on); claudeBtn.title = claude.on ? 'Conexión con Claude encendida' : 'Conexión con Claude apagada'; claudeBtn.setAttribute('aria-pressed', String(claude.on)); }
let claudeRefresh = null;
on('claude', (e) => { log.unshift(e); log.length = Math.min(log.length, 100); claudeRefresh?.(); });
async function claudeDialog() {
  await dialog('Conexión con Claude', () => {
    const box = h('div');
    const set = (name, ...a) => async () => { try { claude = await api(name, ...a); claudeBadge(); } catch (e) { fail(e); } claudeRefresh?.(); };
    claudeRefresh = () => {
      box.replaceChildren(...[
        h('div.power', { class: claude.on ? 'on' : '' }, h('button.switch', { role: 'switch', 'aria-checked': String(claude.on), 'aria-label': 'Conexión con Claude', onclick: set('claudeToggle', !claude.on) }, icon('power', 30)), h('div', {}, h('strong', {}, claude.on ? 'Encendida' : 'Apagada'), h('p.dim', {}, claude.on ? `Claude puede entrar desde este equipo (puerto ${claude.port}).` : 'Nadie puede conectarse al programa.'))),
        h('label.check', {}, h('input', { type: 'checkbox', checked: claude.write, onchange: (e) => set('claudeWrite', e.target.checked)() }), h('span', {}, 'Permitir que Claude edite archivos')),
        h('p.hint', {}, claude.write ? 'Claude puede crear y modificar archivos, modelos, texturas y animaciones del proyecto abierto. Se guarda una copia del original.' : 'Ahora solo puede leer, buscar, validar y abrir archivos del proyecto abierto.'),
        h('label.check', {}, h('input', { type: 'checkbox', checked: claude.allow.trash, disabled: !claude.write, data: { k: 'trash' }, onchange: (e) => set('claudeAllow', 'trash', e.target.checked)() }), h('span', {}, 'Permitir enviar archivos a la papelera de Windows')),
        h('h3', {}, 'Servidor de pruebas'), h('p.hint', {}, claude.server ? `Usa una copia de: ${claude.server}. Tus mundos no se tocan.` : 'Para probar el addon en un servidor dedicado de Minecraft. Descárgalo tú de minecraft.net y elige su carpeta. Se trabaja en una copia y con un mundo desechable.'),
        h('div.row', {}, button('Elegir servidor', set('claudeServerDir', true)), claude.server && button('Quitar servidor', set('claudeServerDir', false)), button('Leer la EULA', () => api('external', 'https://www.minecraft.net/eula').catch(fail))),
        h('label.check', {}, h('input', { type: 'checkbox', checked: claude.eula, data: { k: 'eula' }, onchange: (e) => set('claudeEula', e.target.checked)() }), h('span', {}, 'He leído y acepto la EULA de Minecraft')),
        h('label.check', {}, h('input', { type: 'checkbox', checked: claude.allow.server, disabled: !claude.server || !claude.eula, data: { k: 'server' }, onchange: (e) => set('claudeAllow', 'server', e.target.checked)() }), h('span', {}, 'Permitir que Claude abra el servidor de pruebas')),
        h('h3', {}, 'Imágenes de referencia'), h('p.hint', {}, claude.refDir ? `Claude y el asistente pueden cargar imágenes de: ${claude.refDir}` : 'Elige una carpeta si quieres que Claude y el asistente carguen imágenes de ella. Solo podrán ver las imágenes de esa carpeta.'),
        h('div.row', {}, button('Elegir carpeta', set('claudeRefDir', true)), claude.refDir && button('Quitar permiso', set('claudeRefDir', false))),
        state.project && h('h3', {}, 'Copia completa'), state.project && h('div.row', {}, button('Hacer copia completa del proyecto', async (e) => { const b = e.currentTarget; b.disabled = true; try { const r = await api('backupNow'); toast(`Copia hecha: ${r.files} archivos`); } catch (x) { fail(x); } b.disabled = false; claudeRefresh?.(); }), button('Ver copias', () => api('backupReveal').catch(fail))),
        claude.on && h('h3', {}, 'Conectar Claude Code'), claude.on && h('p', {}, 'Ejecuta este comando una vez en una terminal. Contiene tu clave: no lo compartas.'),
        claude.on && h('div.row', {}, button('Copiar comando', () => api('claudeCopy').then(() => toast('Comando copiado')).catch(fail), { cls: 'primary' }), button('Cambiar clave', async () => { if (await confirmBox('Cambiar clave', 'La clave actual dejará de funcionar y tendrás que volver a ejecutar el comando.', 'Cambiar clave')) set('claudeResetKey')(); })),
        h('h3', {}, 'Actividad'), log.length ? h('ul.log', {}, log.slice(0, 30).map((e) => h('li', {}, h('time', {}, new Date(e.time).toLocaleTimeString(window.funis.lang)), ' ', e.type === 'connect' ? `Conectado: ${e.client}` : e.label + (e.ok ? '' : ' · no permitido o con error')))) : h('p.dim', {}, 'Sin actividad en esta sesión.'),
      ].flat().filter(Boolean));
    };
    claudeRefresh();
    return box;
  });
  claudeRefresh = null;
}
on('ask', async ({ n, type, args }) => {
  try {
    let v = null;
    if (type === 'active') { await indexReady(); v = { namespace: namespace(), file: ws.active && !ws.active.vanilla ? { pack: ws.active.packKind, path: ws.active.rel, unsaved: ws.active.dirty } : null }; }
    else if (type === 'validate') v = await validateText(args.id, args.rel, args.text); else if (type === 'fields') { await indexReady(); v = await fieldsOf(args.id, args.rel, args.text, args.at, args.add); }
    else if (type === 'validateMany') { await indexReady(); const also = args.batch ? definedIn(args.files) : null; v = await Promise.all(args.files.map((f) => validateText(f.id, f.rel, f.text, also).then((r) => r.problems ?? [], () => []))); }
    else if (type === 'open') { await ws.open(args.id, args.rel); v = 'Abierto: ' + args.rel; } else if (type === 'isDirty') v = !!ws.find(args.id, args.rel)?.dirty;
    else if (type === 'docs') v = await searchDocs(args.query);
    else if (type === 'ui') v = await askUi(args); else if (type === 'uiTurn') v = await uiTurn(args);
    else if (type === 'presets') v = (await import('./newfile.js')).listPresets();
    else if (type === 'create') { const r = await (await import('./newfile.js')).createPreset(args); v = { written: r.written }; } else if (type === 'snapshot') v = await (await import('./snapshot.js')).snapshot(args);
    else if (type === 'dirtyList') v = ws.dirtyTabs.map((x) => ({ id: x.id, rel: x.rel }));
    else if (type === 'confirm') v = await confirmBox('Volver a una versión', `Claude o el asistente pide dejar el pack ${args.pack} como estaba en «${args.message}» (${new Date(args.time).toLocaleString(window.funis.lang)}). Lo de ahora queda en el historial de cada archivo.`, 'Volver a esa versión', true) === true;
    else if (type === 'openProject') { const p = (await api('scan')).projects.find((x) => x.id === args.id); if (!p) throw new Error('Ese proyecto ya no está'); if (ws.dirtyTabs.length || !(await ws.close([...ws.tabs]))) throw new Error('El usuario tiene cambios sin guardar'); await scan(); await openProject(p); if (state.project?.id !== p.id) throw new Error('No se pudo abrir el proyecto'); await indexReady(); v = true; }
    else if (type === 'itemshot' || type === 'entityshot' || type === 'particleshot' || type === 'effectshot') { await indexReady(); const g = await import('./gameshot.js'); const shot = { itemshot: g.itemShot, entityshot: g.entityShot, particleshot: g.particleShot, effectshot: g.effectShot }[type]; v = args.past ? await g.beforeAfter(shot, args) : await shot(args); }
    else if (type === 'uvshot') v = await (await import('./uvshot.js')).uvSheet(args);
    else if (type === 'pair') v = await (await import('./gameshot.js')).pair(args.list);
    else if (type === 'scripts') { await indexReady(); await new Promise((y) => setTimeout(y, 60)); await state.scriptsReady; v = await (await import('./scriptcheck.js')).checkScripts(args.rel); }
    else if (type === 'refimage') { const { shrink } = await import('./assistant.js'), tga = /\.tga$/i.test(args.name); v = await shrink(tga ? new Blob([await (await import('../shared/image.js')).encodePng(await (await import('../shared/image.js')).decodeImage(args.data, args.name))], { type: 'image/png' }) : new Blob([args.data])); }
    else if (type === 'structshot') v = await (await import('./structshot.js')).structshot(args);
    else if (type === 'names') { await indexReady(); v = Object.fromEntries(args.lists.map((k) => [k, [...new Map([...(state.vanilla.get(k) ?? []), ...(state.index.get(k) ?? [])])].map(([id, f]) => [id, ...(Array.isArray(f) ? f : [])])])); }
    await api('answer', n, v);
  } catch (e) { await api('answer', n, null, e.message).catch(() => {}); }
});

// ---------- Teclado ----------
// Estos valen también en la pantalla de inicio
addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]') && !/^[+-]$/.test(e.key)) return;
  const run = e.key === 'F1' ? () => help() : (e.ctrlKey || e.metaKey) && !e.altKey ? { ',': () => prefsDialog(), '+': () => zoomBy(1), '-': () => zoomBy(-1) }[e.key] : null;
  if (!run) return;
  e.preventDefault(); e.stopPropagation(); Promise.resolve(run()).catch(fail);
}, true);
addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || !state.project || document.querySelector('dialog[open]')) return;
  const k = e.key.toLowerCase();
  // Un campo del panel visual a medio escribir se aplica antes de guardar
  const field = document.activeElement;
  if (k === 's' && field?.matches('.side input')) { field.blur(); field.isConnected && field.focus(); }
  const run = { s: () => (e.shiftKey ? ws.saveAll() : ws.save()), p: quickOpen, n: () => newFile(), w: () => ws.focused && ws.close([ws.focused]), t: () => e.shiftKey && ws.reopen(), f: e.shiftKey ? () => { const x = ws.active?.model && ws.ed.hasTextFocus() ? ws.active.model.getValueInRange(ws.ed.getSelection()) : ''; showPanel('search'); if (x && !x.includes('\n')) search.fill(x); } : null, d: e.shiftKey ? () => (ws.split ? ws.closeBeside() : ws.openBeside(ws.active)) : null, m: e.shiftKey ? () => showPanel('problems') : null, tab: () => { const l = ws.tabs; if (l.length > 1) ws.activate(l[(l.indexOf(ws.active) + (e.shiftKey ? l.length - 1 : 1)) % l.length]); } }[k];
  if (!run) return;
  e.preventDefault(); e.stopPropagation();
  Promise.resolve(run()).catch(fail);
}, true);
addEventListener('keydown', (e) => { if (game.key(e)) { e.preventDefault(); e.stopPropagation(); } }, true);
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => e.preventDefault());

// ---------- Inicio ----------
claudeBadge();
document.body.classList.add('ready');
const noLibs = !(await api('libsInfo').catch(() => true)); if (noLibs) startJson();
listen('needLibs', () => libsDialog().catch(fail)); listen('index', () => ws.status());
await Promise.all([scan().catch(fail), !noLibs && loadLibData().then((v) => setIndex('vanilla', v)).catch((e) => fail(new Error('No se pudieron cargar las librerías: ' + e.message)))]);
plugins.boot().catch(fail);
if (settings.software) toast('La tarjeta gráfica no respondió y los visores 3D van más lentos. Suele arreglarse moviendo el programa a una carpeta con ruta corta, como C:\\Funis.', 'info', 12000);
updateBoot(settings, (r) => { newApp = r; appBtn.classList.add('new'); toast(`Hay una versión nueva del programa: ${r.version}`, 'info', 9000); }).catch(fail);
if (noLibs) firstLibs().catch(fail);
else if (settings.autoCheck) checkLibs().then(() => { if (changes.length) toast('Hay actualizaciones de las librerías de Bedrock'); }).catch(() => {});
export { pickVersion };
