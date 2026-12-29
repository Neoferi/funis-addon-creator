/** Proceso principal: ventana, protocolo interno app://, IPC y seguridad. */
import { dataDir, dev, lang, LANGS } from './boot.js';
import { app, BrowserWindow, ipcMain, net, protocol, session, shell, safeStorage, Menu, clipboard, dialog } from 'electron';
import { Worker } from 'node:worker_threads';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import * as P from './packs.js';
import { createChanges } from './changes.js';
import { createErrorLog } from './errorlog.js';
import os from 'node:os';
import { createLibs, MODULES } from './libs.js';
import { createClaudeServer } from './claude.js';
import { createTools } from './tools.js';
import { createAssistant, checkUrl, PROVIDERS, EFFORTS } from './ai.js';
import { createPlugins } from './plugins.js';
import { createDebugger } from './debugger.js';
import { createGameLog } from './gamelog.js';
import { cleanKeys, cleanLook } from '../shared/shortcuts.js';
import { isPng } from '../shared/image.js';
import { tryJsonc } from '../shared/jsonc.js';
import { targets, checkProject } from '../shared/project.js';
import { IPC } from '../shared/ipc.js';
import { createGit } from './git.js';
import { createExporter } from './export.js';
import { createServerTester } from './bds.js';
import { writeZip, readZipDirectory } from './archive.js';
import { createDrafts, readSafe, writeSafe } from './drafts.js';
import { createLayers } from './layers.js';
import { printOf, flatMark, unpackLayers } from '../shared/layers.js';
import { createAppUpdate } from './appupdate.js';
import { spawn } from 'node:child_process';
import realFs from 'original-fs';
import { PROFILES } from '../shared/build.js';
import { indexFile } from '../shared/indexer.js';
import { arena, testScript, testManifest, ARENA } from '../shared/gametest.js';

const DIST = __dirname;
let dirty = false;
const ORIGIN = 'app://funis';

app.setPath('userData', path.join(dataDir, 'app'));

// ---------- Registro de errores: solo en este equipo ----------
const errors = createErrorLog({
  file: path.join(dataDir, 'errores.json'),
  about: () => [`Funis Addon Creator ${app.getVersion()}`, `Electron ${process.versions.electron} · Windows ${os.release()} · ${lang}${software ? ' · dibujo por software' : ''}`],
  secret: () => [secrets.token, ...secrets.ai.values(), ...P.allPacks().flatMap((p) => [p.path, path.basename(p.path), p.user])],
});
/** Un fallo del programa o del disco, no un aviso normal como «ya existe ese archivo». */
const unexpected = (e) => !(e instanceof Error) || ['TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'AssertionError'].includes(e.name) || (!!e.syscall && e.code !== 'ENOENT');
process.on('uncaughtExceptionMonitor', (e) => { errors.add('programa', e); errors.flush(); });
process.on('unhandledRejection', (e) => errors.add('programa', e));

// Si la tarjeta gráfica no arranca (por ejemplo, con el programa en una ruta demasiado larga),
// se reinicia una vez con dibujo por software para que los visores 3D sigan funcionando.
const SOFT = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const software = process.argv.includes(SOFT[0]);
app.on('child-process-gone', (_e, d) => {
  if (d.reason !== 'clean-exit' && d.reason !== 'killed') errors.add('proceso ' + d.type, { message: `${d.reason} (${d.exitCode})` });
  if (d.type !== 'GPU' || d.reason === 'clean-exit' || software || dirty || process.uptime() > 15) return;
  app.releaseSingleInstanceLock();
  app.relaunch({ args: [...process.argv.slice(1), ...SOFT] });
  app.exit(0);
});

if (!app.requestSingleInstanceLock()) app.exit(0); // ya está abierto: el otro muestra su ventana
app.enableSandbox();
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } }]);

// ---------- Ajustes ----------
const settingsFile = path.join(dataDir, 'settings.json');
const DEFAULTS = { usersDir: '', autoCheck: true, appCheck: false, claudeOn: false, claudeWrite: false, claudePort: 47821, claudeToken: '', recent: [], exportDir: '', bdsDir: '', lang: 'es', ai: {}, aiKeys: {}, plugins: {}, ignored: {}, allow: {}, refDir: '', testServer: '', mcEula: false, keys: {}, look: { zoom: 100, contrast: 'auto' } };
let settings = { ...DEFAULTS };
try {
  const s = readSafe(settingsFile) ?? {};
  for (const k of Object.keys(DEFAULTS)) if (typeof s[k] === typeof DEFAULTS[k] && s[k] !== null && Array.isArray(s[k]) === Array.isArray(DEFAULTS[k])) settings[k] = s[k];
  settings.recent = Array.isArray(settings.recent) ? settings.recent.filter((x) => typeof x === 'string').slice(0, 12) : [];
  if (!Number.isInteger(settings.claudePort) || settings.claudePort < 1024 || settings.claudePort > 65535) settings.claudePort = DEFAULTS.claudePort;
} catch { /* primer arranque */ }
settings.lang = lang; settings.keys = cleanKeys(settings.keys); settings.look = cleanLook(settings.look);
/** Si el disco está lleno o el archivo ocupado, los ajustes siguen valiendo en esta sesión. */
function saveSettings() {
  try { writeSafe(settingsFile, settings); } catch (e) { console.error('No se guardaron los ajustes:', e.code); }
}

// ---------- Claves cifradas por Windows ----------
/** Claves ya descifradas, solo en memoria. En el disco están cifradas. */
const secrets = { token: '', ai: new Map() };
const lock = async (t) => (await safeStorage.encryptStringAsync(t)).toString('base64');
/** Descifra al arrancar lo que haya guardado, también lo que cifraron versiones anteriores. Lo de otro equipo se ignora. */
async function unlockSecrets() {
  const open = async (b64, again) => {
    const r = await safeStorage.decryptStringAsync(Buffer.from(b64, 'base64'));
    if (r.shouldReEncrypt) await lock(r.result).then(again).catch(() => {});
    return r.result;
  };
  const t = settings.claudeToken;
  if (typeof t === 'string' && t) try { secrets.token = t.startsWith('e:') ? await open(t.slice(2), (b) => { settings.claudeToken = 'e:' + b; saveSettings(); }) : Buffer.from(t.slice(2), 'base64').toString('utf8'); } catch { /* se generará una nueva */ }
  for (const [k, v] of Object.entries(settings.aiKeys)) if (typeof v === 'string' && v) try { secrets.ai.set(k, await open(v, (b) => { settings.aiKeys[k] = b; saveSettings(); })); } catch { /* clave de otro equipo */ }
}
async function claudeToken(reset = false) {
  if (!reset && secrets.token.length >= 40) return secrets.token;
  const t = crypto.randomBytes(32).toString('base64url');
  settings.claudeToken = await safeStorage.isAsyncEncryptionAvailable() ? 'e:' + await lock(t) : 'p:' + Buffer.from(t).toString('base64');
  secrets.token = t;
  saveSettings();
  return t;
}

const defaultUsers = path.join(app.getPath('appData'), 'Minecraft Bedrock', 'Users');
P.configurePacks({ usersDir: (dev && process.env.FAC_USERS_DIR) || settings.usersDir || defaultUsers, backupDir: path.join(dataDir, 'backups') });

const drafts = createDrafts(path.join(dataDir, 'borradores')), layers = createLayers(path.join(dataDir, 'capas'));
const libs = createLibs({
  fetch: (u, o) => net.fetch(u, o),
  dir: path.join(dataDir, 'libs'),
  bundled: dev && process.env.FAC_NO_LIBS ? null : path.join(app.getAppPath(), 'libs'),
});

const appUpdate = createAppUpdate({ fetch: (u, o) => net.fetch(u, o), fs: realFs, version: app.getVersion(), appDir: (dev && process.env.FAC_APP_DIR) || path.dirname(process.execPath), dataDir });

// ---------- Hilo de trabajo ----------
let worker, seq = 0, crashed = 0;
const waiting = new Map();
function startWorker() {
  worker = new Worker(path.join(DIST, 'worker.cjs'), { workerData: { texts: globalThis.__texts } });
  worker.on('message', ({ seq: s, result, error }) => {
    const w = waiting.get(s);
    waiting.delete(s);
    if (error) w?.reject(new Error(error)); else w?.resolve(result);
  });
  worker.on('error', (e) => { errors.add('hilo de trabajo', e); for (const w of waiting.values()) w.reject(e); waiting.clear(); startWorker(); if (current && Date.now() - crashed > 30000) openIndex(); crashed = Date.now(); });
}
const work = (op, args) => new Promise((resolve, reject) => { waiting.set(++seq, { resolve, reject }); worker.postMessage({ seq, op, args }); });

// ---------- Ventana ----------
let win = null;
const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };

const CSP = "default-src 'none'; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src blob:; font-src 'self' data:; connect-src 'self' blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.ttf': 'font/ttf', '.ts': 'text/plain; charset=utf-8', '.tga': 'application/octet-stream' };

let libsDir = '';
async function refreshLibs() { const a = await libs.activeDir(); libsDir = a.dir; return a.meta; }

async function serve(req) {
  const url = new URL(req.url);
  const headers = { 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' };
  if (url.host !== 'funis' || req.method !== 'GET') return new Response('', { status: 403 });
  let rel;
  try { rel = decodeURIComponent(url.pathname.slice(1)) || 'index.html'; P.checkRel(rel); } catch { return new Response('', { status: 400 }); }
  const isLib = rel.startsWith('libs/');
  const file = isLib ? path.join(libsDir, rel.slice(5)) : path.join(DIST, 'ui', rel);
  const type = MIME[path.extname(file).toLowerCase()];
  if (!type) return new Response('', { status: 404 });
  try { return new Response(await fsp.readFile(file), { headers: { ...headers, 'Content-Type': type } }); } catch { return new Response('', { status: 404, headers }); }
}

const EXTERNAL = new Set(['www.minecraft.net', 'learn.microsoft.com', 'wiki.bedrock.dev', 'bedrock.dev', 'www.npmjs.com', 'github.com', 'jaylydev.github.io', 'ollama.com', 'lmstudio.ai', 'platform.claude.com', 'platform.openai.com', 'aistudio.google.com', 'openrouter.ai', 'git-scm.com']);
function openExternal(u) {
  try { const x = new URL(u); if (x.protocol === 'https:' && EXTERNAL.has(x.hostname)) shell.openExternal(x.href); } catch { /* enlace no válido */ }
}

app.on('web-contents-created', (_e, wc) => {
  wc.on('will-navigate', (e) => e.preventDefault());
  wc.on('will-frame-navigate', (e) => e.preventDefault());
  wc.on('will-redirect', (e) => e.preventDefault());
  wc.on('will-attach-webview', (e) => e.preventDefault());
  wc.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
});

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 980, minHeight: 620, show: false, backgroundColor: '#15181d', title: 'Funis Addon Creator',
    icon: path.join(DIST, 'ui', 'icon.png'),
    webPreferences: { preload: path.join(DIST, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, spellcheck: false, devTools: dev, additionalArguments: ['--fac-lang=' + lang] },
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.on('close', (e) => {
    if (!dirty) return;
    const r = dialog.showMessageBoxSync(win, { type: 'warning', buttons: ['Volver al editor', 'Salir sin guardar'], defaultId: 0, cancelId: 0, title: 'Cambios sin guardar', message: 'Hay archivos con cambios sin guardar.' });
    if (r === 0) e.preventDefault(); else try { drafts.clear(current?.ids ?? []); } catch { /* se ofrecerán la próxima vez */ }
  });
  win.on('closed', () => { win = null; });
  // Si el proceso de la ventana se cae, se vuelve a cargar en lugar de dejarla en blanco
  win.webContents.on('render-process-gone', async (_e, d) => {
    if (d.reason === 'clean-exit') return;
    errors.add('ventana', { message: `${d.reason} (${d.exitCode})` });
    dirty = false;
    closeProject();
    for (const a of asks.values()) a.reject(new Error('La ventana se cerró'));
    asks.clear();
    const r = await dialog.showMessageBox(win, { type: 'error', buttons: ['Volver a abrir', 'Salir'], defaultId: 0, cancelId: 1, title: 'Funis Addon Creator', message: 'La ventana dejó de funcionar' + (d.reason === 'oom' ? ' por falta de memoria.' : '.'), detail: 'Lo que ya estaba guardado no se ha perdido. Al abrir otra vez el proyecto podrás recuperar lo demás.' });
    if (!win) return;
    if (r.response === 0) win.loadURL(ORIGIN + '/index.html'); else app.exit(0);
  });
  win.webContents.on('did-finish-load', () => win?.webContents.setZoomFactor(settings.look.zoom / 100));
  win.loadURL(ORIGIN + '/index.html');
}

// ---------- Proyecto abierto ----------
let current = null; // { bp, rp, ids }
let watchers = [];
let visit = 0; // cambia al abrir o cerrar un proyecto: lo que llegue de uno anterior se descarta
const fileCache = new Map();

function closeWatchers() { watchers.forEach((w) => w.close()); watchers = []; }
function closeProject() { visit++; debug.stop().catch(() => {}); gamelog.stop(); assistant.clear(); closeWatchers(); fileCache.clear(); current = null; }
/** Lee todo el addon. Siempre avisa a la interfaz, aunque falle, para que no se quede esperando. */
function openIndex() {
  const n = visit;
  work('open', { packs: current.ids.map((id) => ({ id, root: P.packById(id).path, kind: P.packById(id).kind, files: fileCache.get(id) ?? [] })) })
    .catch(() => ({})).then((index) => { if (n === visit) send('index', index); });
}
function watch(id, tries = 0) {
  const n = visit, root = P.packById(id).path;
  let pending = new Set(), all = false, since = 0, timer = null, chain = Promise.resolve();
  const flush = async () => {
    const rels = [...pending], full = all;
    pending = new Set(); all = false; since = 0;
    if (n !== visit) return;
    try {
      const l = await P.listFiles(id);
      if (n !== visit) return;
      const before = fileCache.get(id) ?? [], set = new Set(l.files), dirs = new Set(l.dirs);
      fileCache.set(id, l.files);
      const moved = rels.filter((r) => dirs.has(r)).map((r) => r + '/');
      const list = full ? l.files : [...new Set(rels.filter((r) => set.has(r)).concat(moved.length ? l.files.filter((x) => moved.some((r) => x.startsWith(r))) : []))];
      const removed = [...new Set(before.filter((x) => !set.has(x)).concat(rels.filter((r) => !set.has(r) && !dirs.has(r))))];
      const index = await work('change', { id, rels: list, files: l.files }).catch(() => null);
      if (n === visit) send('changed', { id, rels: list.concat(removed), files: l, index, removed });
      for (const r of list.concat(removed)) fresh.delete(id + '/' + r);
    } catch { if (n === visit && !fs.existsSync(root)) send('gone', { id }); }
  };
  const later = () => {
    since ||= Date.now();
    clearTimeout(timer);
    // Con cambios continuos se actualiza al menos cada 2 segundos
    timer = setTimeout(() => { chain = chain.then(flush); }, Date.now() - since > 2000 ? 0 : 350);
  };
  try {
    const w = fs.watch(root, { recursive: true }, (_t, f) => {
      if (f && /\.tmp$|^\.git([\\/]|$)/.test(f)) return;
      // Sin nombre: hubo tantos cambios que Windows perdió la cuenta, así que se revisa todo
      if (f) pending.add(String(f).replace(/\\/g, '/')); else all = true;
      later();
    });
    w.on('error', () => {
      w.close();
      watchers = watchers.filter((x) => x !== w);
      if (n !== visit) return;
      if (!fs.existsSync(root)) send('gone', { id }); else if (tries < 5) setTimeout(() => { if (n === visit) watch(id, tries + 1); }, 1000);
    });
    watchers.push(w);
  } catch { /* sin vigilancia: se nota al volver a abrir el proyecto */ }
}

async function openProject({ bp, rp, sp, wt }) {
  const ids = [bp, rp, sp, wt].filter(Boolean);
  if (!ids.length) throw new Error('El proyecto no tiene packs');
  closeProject();
  const n = visit, res = {};
  await Promise.all(ids.map(async (id) => { const temps = []; res[id] = await P.listFiles(id, temps); await P.rescue(id, temps); }));
  if (n !== visit) throw Object.assign(new Error('Se abrió otro proyecto'), { code: 'STALE' });
  for (const id of ids) fileCache.set(id, res[id].files);
  current = { bp: bp ?? null, rp: rp ?? null, ids };
  settings.recent = [ids[0], ...settings.recent.filter((x) => x !== ids[0])].slice(0, 12);
  saveSettings();
  openIndex();
  ids.forEach((id) => watch(id));
  return res;
}

const searchArgs = (query, ids, o = {}) => ({ query, limit: 500, exact: o.exact === true, word: o.word === true, count: o.count === true, packs: ids.map((id) => ({ id, root: P.packById(id).path, files: fileCache.get(id) ?? [] })) });

/** Versiones exactas de la API que declaran los manifests, para tener sus .d.ts. */
async function wantedTypes() {
  const out = new Map();
  for (const p of P.allPacks()) {
    if (p.kind !== 'BP') continue;
    const m = tryJsonc(await fsp.readFile(path.join(p.path, 'manifest.json'), 'utf8').catch(() => ''));
    for (const d of Array.isArray(m?.dependencies) ? m.dependencies : []) {
      const name = /^@minecraft\/([a-z-]+)$/.exec(d?.module_name ?? '')?.[1];
      const version = [].concat(d?.version ?? '').join('.');
      if (name && MODULES.includes(name) && /^\d+\.\d+\.\d+(-beta)?$/.test(version)) out.set(name + version, { name, version });
    }
  }
  return [...out.values()].slice(0, 60);
}

// ---------- Claude ----------
const asks = new Map();
let askSeq = 0;
const askUi = (type, args, ms = 20000) => new Promise((resolve, reject) => {
  const n = ++askSeq;
  const t = setTimeout(() => { asks.delete(n); reject(new Error('La ventana no respondió a tiempo')); }, ms);
  asks.set(n, { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
  send('ask', { n, type, args });
});
/** Lo que acaban de guardar las herramientas y el índice todavía no conoce. */
const fresh = new Map();
async function settle(but) { const busy = () => fresh.size > +fresh.has(but); for (let i = 0; i < 160 && busy(); i++) { for (const [k, t] of fresh) if (Date.now() - t > 7000) fresh.delete(k); if (busy()) await new Promise((r) => setTimeout(r, 50)); } }
const tools = createTools({
  project: () => current, files: (id) => fileCache.get(id) ?? [], askUi: async (type, ...a) => { if (['names', 'entityshot', 'itemshot', 'particleshot', 'effectshot', 'validateMany', 'scripts'].includes(type)) await settle(); else if (type === 'validate') await settle(`${a[0]?.id}/${a[0]?.rel}`); return type === 'create' ? recent.lend(() => askUi(type, ...a)) : askUi(type, ...a); },
  search: (o, ids) => work('find', { ...o, packs: searchArgs('', ids).packs }),
  allowed: (k) => settings.allow?.[k] === true,
  host: {
    layers: async (img, rel) => { const k = await printOf(img), b = await layers.read(k); return b && !await layers.read(await flatMark(rel, k)) ? unpackLayers(b)?.layers.length ?? 0 : 0; },
    past: (which) => recent.past(which), createProject: (o) => createProject(o), users: async () => (await P.scanPacks()).users,
    projects: async () => (await P.scanPacks()).projects, trash: (id, rel) => trashIn(id, rel), git: { available: () => git.available(), status: (id) => git.status(id), log: (id) => git.log(id), changes: (id, h) => git.changes(id, h), file: (...a) => git.file(...a), commit: (...a) => git.commit(...a), restore: (id, h) => git.restore(id, h) },
    touch: (id, rel) => fresh.set(id + '/' + rel, Date.now()), log: () => gamelog.recent(),
    serverTest: async (plan, o) => { if (!settings.mcEula) throw new Error('El usuario no ha aceptado la EULA de Minecraft. Puede hacerlo en el botón Claude de la aplicación.'); return bds.run(settings.testServer, await packList(), plan, o); }, refDir: () => settings.refDir || null, addRef: (png, label) => assistant.addRef(png, label),
    ignored: () => (current && Array.isArray(settings.ignored[current.ids[0]]) ? settings.ignored[current.ids[0]] : []),
    defs: async (id, rels) => { await settle(); return work('defs', { id, rels }); }, relations: async (o) => { await settle(); return work('relations', { ...o, packs: searchArgs('', current?.ids ?? []).packs }); }, whereDefined: async (name) => { await settle(); return work('defined', { name }); }, usages: (names, own, max) => work('usages', { names, own, max, packs: searchArgs('', current?.ids ?? []).packs }),
    targets: async () => targets(await refreshLibs(), tryJsonc(await fsp.readFile(path.join(libsDir, 'types/index.json'), 'utf8').catch(() => ''))),
    find: async (o, ids) => (await work('find', { ...o, packs: searchArgs('', ids).packs })).list, replace: (text, list) => work('replace', { text, list }), backup: () => backupProject(), lastBackup: async () => { const l = await backupList(); return l.length ? new Date(l[0].time).toLocaleString('es') : null; },
  },
  libs: async () => ({ dir: libsDir, versions: (await libs.activeDir()).meta?.versions }),
  ignored: {
    get: () => { const l = current && Object.hasOwn(settings.ignored, current.ids[0]) ? settings.ignored[current.ids[0]] : []; return Array.isArray(l) ? l.filter((r) => typeof r?.message === 'string' && r.message) : []; },
    set: (l) => { if (l.length) settings.ignored[current.ids[0]] = l; else delete settings.ignored[current.ids[0]]; saveSettings(); },
  },
});

async function createProject(o) {
  const bad = checkProject(o);
  if (bad) throw new Error(bad.message);
  const meta = await refreshLibs(), types = tryJsonc(await fsp.readFile(path.join(libsDir, 'types/index.json'), 'utf8').catch(() => ''));
  const api = targets(meta, types).find((t) => t.v === o.target);
  if (!api) throw new Error('Versión del juego desconocida');
  const own = o.icon instanceof Uint8Array ? o.icon : null;
  if (own && (own.length > 2 * 1024 * 1024 || Buffer.from(own.subarray(0, 8)).toString('hex') !== '89504e470d0a1a0a')) throw new Error('El icono no es un PNG válido');
  return P.createProject(o, { api, version: app.getVersion(), icon: own ?? await fsp.readFile(path.join(DIST, 'ui', 'icon.png')), lib: (rel) => fsp.readFile(path.join(libsDir, rel)).catch(() => null) });
}

// ---------- Copia completa del proyecto, fuera de la carpeta de Minecraft ----------
const BACKUPS = path.join(dataDir, 'copias'), KEEP_BACKUPS = 10;
const backupTag = () => { const id = current?.ids[0]; return id ? `${path.basename(P.packById(id).path).replace(/[^\p{L}\p{N} _-]+/gu, '_').slice(0, 60)}~${id.slice(0, 6)}~` : null; };
async function backupList() {
  const tag = backupTag(), out = [];
  if (tag) for (const n of await fsp.readdir(BACKUPS).catch(() => [])) if (n.startsWith(tag) && n.endsWith('.zip')) { const st = await fsp.stat(path.join(BACKUPS, n)).catch(() => null); if (st?.isFile()) out.push({ file: path.join(BACKUPS, n), time: st.mtimeMs, size: st.size }); }
  return out.sort((a, b) => b.time - a.time);
}
async function backupProject() {
  if (!current) throw new Error('No hay ningún proyecto abierto');
  const tag = backupTag(), entries = [], file = path.join(BACKUPS, tag + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.zip'), tmp = file + '.tmp';
  for (const id of current.ids) { const p = P.packById(id); for (const rel of (await P.listFiles(id)).files) entries.push({ name: `${path.basename(p.path)}/${rel}`, data: async () => (await P.readFile(id, rel)).data }); }
  await fsp.mkdir(BACKUPS, { recursive: true });
  try {
    await writeZip(tmp, entries);
    // Se vuelve a abrir antes de darla por buena
    const fd = await fsp.open(tmp, 'r');
    try { const size = (await fd.stat()).size, dir = await readZipDirectory({ size, read: async (o, l) => { const b = Buffer.alloc(l), r = await fd.read(b, 0, l, o); return b.subarray(0, r.bytesRead); } }); if (dir.entries.length !== entries.length) throw new Error('La copia no salió completa'); } finally { await fd.close(); }
    await fsp.rename(tmp, file);
  } catch (e) { await fsp.rm(tmp, { force: true }).catch(() => {}); throw e; }
  for (const old of (await backupList()).slice(KEEP_BACKUPS)) await fsp.rm(old.file, { force: true }).catch(() => {});
  return { file, files: entries.length, size: (await fsp.stat(file)).size, keep: KEEP_BACKUPS };
}

const claude = createClaudeServer({
  version: app.getVersion(),
  canWrite: () => settings.claudeWrite,
  onEvent: (e) => send('claude', { ...e, time: Date.now() }),
  canAsk: () => !!settings.ai.fromClaude && assistant.ready(),
  onSession: (who) => recent.startTask(who),
  call: async (tool, a, who) => (tool === 'start_task' ? (recent.startTask(who, a.title), { text: `Encargo «${a.title.trim().slice(0, 120)}» empezado. Lo que cambies desde ahora se podrá deshacer junto.`, images: [] }) : tool === 'ask_assistant' ? { text: await recent.run(`Asistente: ${a.task}`, () => assistant.run(a.task, { auto: true, from: 'claude' })), images: [] } : recent.runTask(who, `Claude: ${tool}`, () => tools.call(tool, a, { vision: true, refs: assistant.refs })).catch((e) => { if (unexpected(e)) errors.add('herramienta ' + tool, e); throw e; })),
});

// ---------- Asistente ----------
const VISION = { claude: true, openai: true, gemini: true };
function aiConfig() {
  const a = settings.ai, provider = Object.hasOwn(PROVIDERS, a.provider ?? '') ? a.provider : '', p = (provider && a.per?.[provider]) || {}, str = (v) => (typeof v === 'string' ? v : '');
  return { provider, url: provider === 'custom' ? str(p.url) : PROVIDERS[provider]?.url ?? '', model: str(p.model) || (PROVIDERS[provider]?.models?.[0] ?? ''), effort: EFFORTS.includes(p.effort) ? p.effort : 'medium', vision: typeof p.vision === 'boolean' ? p.vision : !!VISION[provider], auto: a.auto === true, lang: settings.lang };
}
function aiKey(provider = aiConfig().provider) {
  return secrets.ai.get(provider) ?? '';
}
const assistant = createAssistant({
  fetch: (u, o) => net.fetch(u, o), tools, config: aiConfig, key: () => aiKey(), hasProject: () => !!current,
  emit: (e) => send('ai', e),
  async undoFile(w) {
    if (!current?.ids.includes(w.id)) return 'ya no está abierto ese proyecto';
    if (await askUi('isDirty', { id: w.id, rel: w.rel })) return 'tiene cambios tuyos sin guardar';
    const p = await P.resolveIn(w.id, w.rel), st = await fsp.stat(p).catch(() => null);
    if (!st && !w.before) return null; // ya no está, que es lo que se buscaba
    if (!st || Math.abs(st.mtimeMs - w.mtime) > 1) return 'cambió después';
    if (w.before) { const r = await P.writeFile(w.id, w.rel, w.before, st.mtimeMs); return r.conflict ? 'cambió después' : null; }
    await toTrash(p);
    return null;
  },
});
const aiState = () => ({ ...aiConfig(), fromClaude: !!settings.ai.fromClaude, ready: assistant.ready(), busy: assistant.busy, keys: Object.fromEntries(Object.keys(PROVIDERS).map((k) => [k, !!aiKey(k)])), models: PROVIDERS[aiConfig().provider]?.models ?? [] });
function setAi(o) {
  const a = settings.ai = { ...settings.ai };
  if (typeof o.auto === 'boolean') a.auto = o.auto;
  if (typeof o.fromClaude === 'boolean') a.fromClaude = o.fromClaude;
  if (Object.hasOwn(PROVIDERS, String(o.provider))) a.provider = o.provider;
  const k = a.provider, p = { ...a.per?.[k] };
  if (k) {
    if (typeof o.model === 'string') p.model = o.model.trim().slice(0, 200);
    if (EFFORTS.includes(o.effort)) p.effort = o.effort;
    if (typeof o.vision === 'boolean') p.vision = o.vision;
    if (k === 'custom' && typeof o.url === 'string' && o.url.trim() !== (p.url ?? '')) {
      const bad = checkUrl(o.url.trim());
      if (bad) throw new Error(bad);
      p.url = o.url.trim(); delete settings.aiKeys.custom; secrets.ai.delete('custom'); // la clave era para la otra dirección
    }
    a.per = { ...a.per, [k]: p };
  }
  saveSettings();
  return aiState();
}
async function setAiKey(provider, key) {
  if (!Object.hasOwn(PROVIDERS, provider)) throw new Error('IA desconocida');
  if (!key) { delete settings.aiKeys[provider]; secrets.ai.delete(provider); }
  else {
    if (!await safeStorage.isAsyncEncryptionAvailable()) throw new Error('Windows no permite guardar la clave cifrada en este equipo');
    if (!/^[\x21-\x7e]{8,1000}$/.test(key.trim())) throw new Error('Esa clave no parece completa');
    settings.aiKeys[provider] = await lock(key.trim());
    secrets.ai.set(provider, key.trim());
  }
  saveSettings();
  return aiState();
}
function aiSend(text, list) {
  if (!text.trim()) throw new Error('Escribe qué quieres hacer');
  if (!Array.isArray(list) || list.length > 8) throw new Error('Como máximo 8 imágenes cada vez');
  return recent.run(`Asistente: ${text.trim()}`, () => assistant.run(text.trim(), { newRefs: list.map((r) => { if (!(r?.png instanceof Uint8Array) || r.png.length > 12 * 1024 * 1024 || !isPng(r.png)) throw new Error('Una de las imágenes no es válida'); return { label: String(r.label ?? '').slice(0, 60), png: r.png }; }) }));
}
const plugins = createPlugins({
  dir: path.join(dataDir, 'complementos'), tools: { ...tools, call: (name, ...a) => recent.run(`Complemento: ${name}`, () => tools.call(name, ...a)) }, enabled: () => settings.plugins, setEnabled: (v) => { settings.plugins = v; saveSettings(); },
  trash: toTrash, open: (p) => shell.openPath(p),
});

const git = createGit({ dir: path.join(dataDir, 'git'), root: (id) => P.packById(id).real, keep: P.keepCopy, note: P.noteAll, unsaved: () => dirty });

// Dentro del paquete, los .exe quedan fuera del archivo .asar para que Windows pueda abrirlos
const exporter = createExporter({ exe: path.join(DIST.replace(/app\.asar(?=[\\/]|$)/, 'app.asar.unpacked'), 'esbuild.exe'), sha: __ESBUILD_SHA__, temp: path.join(dataDir, 'temp'), copies: path.join(dataDir, 'mundos') });
const bds = createServerTester({ root: path.join(dataDir, 'temp'), exporter, ...(dev && process.env.FAC_FAKE_SERVER ? { launch: (_exe, cwd) => spawn(process.execPath, [process.env.FAC_FAKE_SERVER], { cwd, windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } }) } : {}) });
/** Packs del proyecto abierto, como los pide el exportador. */
const packList = () => Promise.all(current.ids.map((id) => P.packById(id)).filter((p) => p.kind !== 'WT').map(async (p) => ({ name: path.basename(p.path), kind: p.kind, path: p.path, files: (await P.listFiles(p.id)).files })));
let lastExport = '', exporting = false;
async function exportAddon({ profile, to, world }) {
  if (!Object.hasOwn(PROFILES, profile) || !['mcaddon', 'mcpack', 'world', 'bds'].includes(to)) throw new Error('Argumentos no válidos');
  if (!current) throw new Error('No hay ningún proyecto abierto');
  if (exporting) throw new Error('Ya se está exportando');
  exporting = true;
  try {
    const target = to === 'world' ? P.worldDir(String(world)) : null;
    if (to === 'world' && !target) throw new Error('El mundo elegido ya no existe');
    // La plantilla de mundo no va dentro de un .mcaddon
    const list = await packList();
    const b = await exporter.build(list, profile), res = { problems: b.problems, bad: b.bad, files: b.files, skipped: b.skipped };
    if (b.bad) return res;
    const start = settings.exportDir && fs.existsSync(settings.exportDir) ? settings.exportDir : app.getPath('documents'), auto = dev && process.env.FAC_EXPORT_DIR, name = path.basename(list[0].path).replace(/[\s_-]*(BP|RP)$/i, '') || 'addon';
    const folder = async (title, defaultPath) => { if (auto) return auto; const r = await dialog.showOpenDialog(win, { title, defaultPath, properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; };
    if (to === 'mcaddon') {
      const r = auto ? { filePath: path.join(auto, name + '.mcaddon') } : await dialog.showSaveDialog(win, { title: 'Exportar addon', defaultPath: path.join(start, name + '.mcaddon'), filters: [{ name: 'Addon de Minecraft', extensions: ['mcaddon'] }] });
      if (r.canceled || !r.filePath) return { ...res, canceled: true };
      res.bytes = await exporter.addon(b, r.filePath); res.path = r.filePath; settings.exportDir = path.dirname(r.filePath);
    } else if (to === 'mcpack') {
      const dir = await folder('Carpeta para los .mcpack', start);
      if (!dir) return { ...res, canceled: true };
      const l = await exporter.mcpacks(b, dir);
      res.bytes = l.reduce((a, x) => a + x.bytes, 0); res.path = l[0].path; settings.exportDir = dir;
    } else {
      let dir = target;
      if (to === 'bds') { const s = await folder('Carpeta del servidor dedicado', settings.bdsDir || start); if (!s) return { ...res, canceled: true }; dir = await exporter.serverWorld(s); settings.bdsDir = s; }
      Object.assign(res, await exporter.install(b, dir));
    }
    lastExport = res.path; saveSettings();
    return res;
  } finally { exporting = false; }
}
/** Pack aparte con pruebas de GameTest para el addon abierto. */
async function createTests() {
  if (!current?.bp) throw new Error('Este proyecto no tiene behavior pack');
  const bp = P.packById(current.bp), base = path.basename(bp.path).replace(/[\s_-]*BP$/i, '') || path.basename(bp.path), ids = { entity: [], item: [], block: [] };
  for (const rel of (await P.listFiles(bp.id)).files) if (/^(entities|items|blocks)\/.+\.json$/i.test(rel)) for (const [l, id] of indexFile('BP', rel, (await fsp.readFile(path.join(bp.path, rel), 'utf8').catch(() => '')).replace(/^\uFEFF/, ''))) if (ids[l] && !id.startsWith('minecraft:')) ids[l].push(id);
  const m = tryJsonc(await fsp.readFile(path.join(bp.path, 'manifest.json'), 'utf8').catch(() => '')), t = targets(await refreshLibs(), tryJsonc(await fsp.readFile(path.join(libsDir, 'types/index.json'), 'utf8').catch(() => '')))[0], first = [...ids.entity, ...ids.item, ...ids.block][0];
  const tag = (first ? first.split(':')[0] : base.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'addon').slice(0, 24) + '_pruebas', uuids = [1, 2, 3].map(() => crypto.randomUUID());
  const folder = await P.createBeside(bp.id, `${base} Pruebas BP`, [
    ['manifest.json', testManifest({ name: base, uuids, engine: t.v.split('.').map(Number), server: t.serverBeta, dependsOn: m?.header?.uuid ? { uuid: m.header.uuid, version: m.header.version } : null })],
    ['scripts/main.js', testScript({ ns: tag, name: base, entities: ids.entity, items: ids.item, blocks: ids.block })], [`structures/${tag}/${ARENA}.mcstructure`, arena()],
  ]);
  return { folder, tag };
}

const debug = createDebugger({ emit: (e) => send('debug', e) });
// Los registros están junto a la carpeta Users; si se eligió otra, también se mira la habitual
const gamelog = createGameLog({ emit: (e) => send('gamelog', e), dirs: () => [...new Set([P.getUsersDir(), ...(dev && process.env.FAC_USERS_DIR ? [] : [defaultUsers])].map((d) => path.join(path.dirname(d), 'logs')))] });

const claudeState = () => ({
  on: claude.running, write: settings.claudeWrite, allow: { trash: settings.allow?.trash === true, server: settings.allow?.server === true }, refDir: settings.refDir || null, server: settings.testServer || null, eula: settings.mcEula === true, port: claude.port || settings.claudePort,
  command: claude.running ? `claude mcp add --transport http --scope user funis-addon-creator http://127.0.0.1:${claude.port}/mcp --header "Authorization: Bearer ${secrets.token}"` : '',
});

// ---------- IPC: cada mensaje comprueba quién lo envía y el tipo de sus argumentos ----------
/** A la papelera. Si otra limpieza se adelantó y el archivo ya no está, no es un fallo. */
async function toTrash(p) { try { await shell.trashItem(p); } catch (e) { if (fs.existsSync(p)) throw e; } }
async function trashIn(id, rel) {
  const p = await P.resolveIn(id, rel);
  if (!fs.existsSync(p)) throw new Error('«' + rel + '» ya no está en el disco');
  const note = await P.keepAll(id, rel);
  await toTrash(p).catch(() => { throw new Error('Windows no pudo enviar «' + rel + '» a la papelera: puede estar en uso por otro programa'); });
  note();
}
/** Todo lo que se escribe en una sola acción, para deshacerlo de una vez. */
const recent = createChanges({ file: path.join(dataDir, 'cambios.json'), trash: trashIn, ids: () => current?.ids ?? [], dirty: () => askUi('dirtyList', {}) });
const T = {
  t: (v) => typeof v === 'string' && v.length < 200000,
  s: (v) => typeof v === 'string' && v.length < 4096, S: (v) => v === null || v === undefined || (typeof v === 'string' && v.length < 4096),
  b: (v) => typeof v === 'boolean', o: (v) => v && typeof v === 'object', N: (v) => v === null || Number.isFinite(v),
  n: (v) => typeof v === 'number', d: (v) => (v instanceof Uint8Array || typeof v === 'string') && v.length <= P.MAX_READ, x: () => true,
};
function handle(name, fn) {
  const types = IPC[name];
  if (types === undefined) throw new Error('Función sin declarar en shared/ipc.js: ' + name);
  ipcMain.handle(name, async (ev, ...args) => {
    const f = ev.senderFrame;
    if (!win || ev.sender !== win.webContents || !f || f !== win.webContents.mainFrame || !f.url.startsWith(ORIGIN + '/')) throw new Error('Origen no permitido');
    if (args.length > types.length || [...types].some((t, i) => !T[t](args[i]))) throw new Error('Argumentos no válidos');
    try { return { ok: await fn(...args) }; } catch (x) { if (unexpected(x)) errors.add('petición ' + name, x); const e = P.friendly(x); return { error: e.message || 'Error desconocido', code: e.code }; }
  });
}

function registerIpc() {
  handle('scan', async () => ({ ...(await P.scanPacks()), recent: settings.recent }));
  handle('openProject', (bp, rp, sp, wt) => openProject({ bp, rp, sp, wt }));
  handle('closeProject', () => closeProject());
  handle('list', async (id) => { const l = await P.listFiles(id); fileCache.set(id, l.files); return l; });
  handle('read', (id, rel, max) => P.readFile(id, rel, Number.isFinite(max) ? Math.min(max, P.MAX_READ) : P.MAX_READ));
  handle('write', (id, rel, data, expected, keep) => P.writeFile(id, rel, data, expected, keep === true));
  handle('draftSave', (id, rel, data, mtime) => { P.packById(id); P.checkRel(rel); return drafts.save(id, rel, data, mtime); });
  handle('draftDrop', (id, rel) => drafts.drop(id, rel));
  handle('draftList', () => drafts.list(current?.ids ?? []));
  handle('draftRead', (id, rel) => drafts.read(id, rel));
  handle('layersSave', (key, data) => layers.save(key, data));
  handle('layersRead', (key) => layers.read(key));
  handle('history', (id, rel) => P.history(id, rel));
  handle('historyRead', (id, rel, time) => P.historyRead(id, rel, time));
  handle('mkdir', (id, rel) => P.makeDir(id, rel));
  handle('rename', (id, a, b, toId) => P.renamePath(id, a, b, toId ?? id));
  handle('copy', (id, a, toId, b) => P.copyPath(id, a, toId, b));
  handle('trash', trashIn);
  handle('changeBegin', (label) => recent.begin(label));
  handle('changeEnd', (n) => recent.end(n));
  handle('changeList', () => recent.list());
  handle('changeUndo', (n, later, label) => { if (typeof later !== 'boolean' && later !== 'task') throw new Error('Argumentos no válidos'); if (assistant.busy) throw new Error('Detén antes al asistente'); return recent.undo(n, later, label); });
  handle('reveal', async (id, rel) => shell.showItemInFolder(await P.resolveIn(id, rel, { allowEmpty: true })));
  handle('createProject', createProject);
  handle('checkEntity', async (id) => { await settle(); return tools.review.entity(String(id)); });
  handle('checkWorldgen', async () => { await settle(); return tools.review.worldgen(); });
  handle('worlds', () => P.listWorlds());
  handle('search', (q, o) => work('search', searchArgs(q, current?.ids ?? [], { exact: o?.exact, word: o?.word })));
  handle('searchFiles', (q, o) => work('search', searchArgs(q, current?.ids ?? [], { exact: o.exact, word: o.word, count: true })));
  handle('review', () => work('review', { packs: searchArgs('', current?.ids ?? []).packs }));
  handle('relations', async (o) => { if (!current || (o.rel !== undefined && !current.ids.includes(o.id))) throw new Error('Argumentos no válidos'); await settle(); return work('relations', { id: o.id, rel: o.rel === undefined ? undefined : String(o.rel), name: o.name === undefined ? undefined : String(o.name).slice(0, 300), packs: searchArgs('', current.ids).packs }); });
  handle('renameId', async (from, to) => (await tools.call('rename_id', { from, to }, {})).text);
  handle('appStarted', () => appUpdate.started(process.argv));
  handle('appCheck', () => appUpdate.check());
  handle('appDownload', () => appUpdate.download((message, fraction) => send('appProgress', { message, fraction })));
  handle('appApply', async () => {
    if (dirty) throw new Error('Guarda antes los archivos abiertos.');
    const { tool, args } = await appUpdate.apply((current?.ids ?? []).map((id) => { const p = P.packById(id); return [path.basename(p.path), p.path]; }));
    const c = spawn(tool, args, { detached: true, stdio: 'ignore', windowsHide: true, cwd: dataDir });
    await new Promise((resolve, reject) => { c.once('spawn', resolve); c.once('error', () => reject(new Error('Windows no dejó abrir el programa que actualiza'))); });
    c.unref();
    setTimeout(() => app.quit(), 200);
  });
  handle('setAppCheck', (v) => { settings.appCheck = v; saveSettings(); });
  handle('exportAddon', (o) => exportAddon(o));
  handle('exportReveal', () => { if (lastExport) shell.showItemInFolder(lastExport); });
  handle('testsCreate', () => createTests());
  handle('apiTargets', async () => targets(await refreshLibs(), tryJsonc(await fsp.readFile(path.join(libsDir, 'types/index.json'), 'utf8').catch(() => ''))));
  handle('components', (v, get) => libs.components(v, get));
  handle('gitAvailable', () => git.available());
  handle('gitStatus', (id) => git.status(id));
  handle('gitLog', (id) => git.log(id));
  handle('gitChanges', (id, hash) => git.changes(id, hash));
  handle('gitFile', (id, rel, hash, parent) => git.file(id, rel, hash, parent === true));
  handle('gitInit', (id) => git.init(id));
  handle('gitWho', (id, name, email) => git.setWho(id, name, email));
  handle('gitCommit', (id, rels, message) => git.commit(id, rels, message));
  handle('gitBranch', (id, op, name) => { const f = { create: git.createBranch, switch: git.switchBranch, merge: git.merge }; if (!Object.hasOwn(f, op)) throw new Error('Argumentos no válidos'); return f[op](id, name); });
  handle('gitRestore', (id, hash) => recent.run('Volver a una versión', () => git.restore(id, hash)));
  handle('gitDiscard', (id, rels) => recent.run('Descartar cambios', () => git.discard(id, rels)));
  handle('debugStart', (mode, port) => debug.start(mode, port));
  handle('debugStop', () => debug.stop());
  handle('debugBegin', (uuid, pass) => debug.begin(uuid, pass));
  handle('debugBreaks', (list, errors) => debug.breakpoints(list, errors));
  handle('debugCommand', (c, args) => debug.command(c, args));
  handle('logStart', () => gamelog.start());
  handle('logStop', () => gamelog.stop());
  handle('logReveal', async () => { const p = await gamelog.folder(); if (!p) throw new Error('Todavía no hay ningún registro del juego'); shell.showItemInFolder(p); });
  handle('libsInfo', () => refreshLibs());
  handle('libsCheck', async () => libs.check(await wantedTypes()));
  handle('libsUpdate', async () => { const m = await libs.update(await wantedTypes(), (message, fraction) => send('progress', { message, fraction })); await refreshLibs(); return m; });
  handle('external', (u) => openExternal(u));
  handle('setDirty', (v) => { dirty = v; });
  handle('getSettings', () => ({ autoCheck: settings.autoCheck, appCheck: settings.appCheck, usersDir: P.getUsersDir(), version: app.getVersion(), dataDir, software, keys: settings.keys, look: settings.look }));
  handle('setPrefs', (v) => { settings.keys = cleanKeys(v.keys); settings.look = cleanLook(v.look); win?.webContents.setZoomFactor(settings.look.zoom / 100); saveSettings(); });
  handle('setLang', (l) => {
    if (!LANGS.includes(l)) throw new Error('Argumentos no válidos');
    if (assistant.busy) throw new Error('Espera a que el asistente termine o detenlo antes de cambiar de idioma');
    settings.lang = l; dirty = false; saveSettings();
    app.releaseSingleInstanceLock(); app.relaunch(); setTimeout(() => app.exit(0), 100);
  });
  handle('setAutoCheck', (v) => { settings.autoCheck = v; saveSettings(); });
  handle('chooseUsersDir', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Carpeta Users de Minecraft Bedrock', properties: ['openDirectory'], defaultPath: P.getUsersDir() });
    if (r.canceled) return false;
    settings.usersDir = r.filePaths[0];
    saveSettings();
    P.configurePacks({ usersDir: settings.usersDir, backupDir: path.join(dataDir, 'backups') });
    return true;
  });
  handle('claudeState', () => claudeState());
  handle('claudeToggle', async (on) => {
    if (on) await claude.start(await claudeToken(), settings.claudePort); else await claude.stop();
    settings.claudeOn = on;
    saveSettings();
    return claudeState();
  });
  handle('claudeWrite', (v) => { settings.claudeWrite = v; saveSettings(); return claudeState(); });
  handle('claudeAllow', (k, v) => { if (!['trash', 'server'].includes(k)) throw new Error('Argumentos no válidos'); if (k === 'server' && v && !(settings.testServer && settings.mcEula)) throw new Error('Primero elige la carpeta del servidor y acepta la EULA'); settings.allow = { ...settings.allow, [k]: v }; saveSettings(); return claudeState(); });
  handle('claudeServerDir', async (on) => {
    if (!on) { delete settings.testServer; settings.allow = { ...settings.allow, server: false }; } else { const r = await dialog.showOpenDialog(win, { title: 'Carpeta del servidor dedicado', defaultPath: settings.testServer || settings.bdsDir || undefined, properties: ['openDirectory'] }); if (r.canceled) return claudeState(); await bds.check(r.filePaths[0]); settings.testServer = r.filePaths[0]; }
    saveSettings(); return claudeState();
  });
  handle('claudeEula', (v) => { settings.mcEula = v; if (!v) settings.allow = { ...settings.allow, server: false }; saveSettings(); return claudeState(); });
  handle('claudeRefDir', async (on) => { if (!on) delete settings.refDir; else { const r = await dialog.showOpenDialog(win, { title: 'Carpeta de imágenes de referencia', properties: ['openDirectory'] }); if (r.canceled) return claudeState(); settings.refDir = r.filePaths[0]; } saveSettings(); return claudeState(); });
  handle('backupNow', () => backupProject());
  handle('backupList', async () => (await backupList()).map(({ time, size }) => ({ time, size })));
  handle('backupReveal', async () => { const l = await backupList(); if (!l.length) throw new Error('Todavía no hay ninguna copia'); shell.showItemInFolder(l[0].file); });
  handle('claudeResetKey', async () => {
    const was = claude.running;
    await claude.stop();
    const t = await claudeToken(true);
    if (was) await claude.start(t, settings.claudePort);
    return claudeState();
  });
  handle('errorAdd', (where, e) => errors.add('ventana: ' + where, { name: e.name, message: e.message, stack: e.stack, code: e.code }));
  handle('errorList', () => ({ count: errors.count, text: errors.text() }));
  handle('errorCopy', () => { clipboard.writeText(errors.text()); });
  handle('errorClear', () => errors.clear());
  handle('claudeCopy', () => { clipboard.writeText(claudeState().command); });
  handle('aiState', () => aiState());
  handle('aiConfig', (o) => setAi(o));
  handle('aiKey', (p, k) => setAiKey(p, k));
  handle('aiModels', () => assistant.models());
  handle('aiSend', (text, refs) => aiSend(text, refs));
  handle('aiStop', () => assistant.stop());
  handle('aiApprove', (n, v) => assistant.answer(n, v));
  handle('aiClear', () => assistant.clear());
  handle('aiUndo', () => assistant.undo());
  handle('plugins', () => plugins.list());
  handle('pluginInstall', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Elegir complemento', properties: ['openFile'], filters: [{ name: 'Complemento', extensions: ['js'] }] });
    return r.canceled ? null : plugins.install(r.filePaths[0]);
  });
  handle('pluginCreate', (text) => plugins.create(text));
  handle('pluginEnable', (id, on, hash) => plugins.enable(id, on, hash));
  handle('pluginCode', (id) => plugins.code(id));
  handle('pluginRemove', (id) => plugins.remove(id));
  handle('pluginFolder', () => plugins.folder());
  handle('pluginTool', (id, name, args) => plugins.tool(id, name, args));
  handle('answer', (n, value, error) => { const a = asks.get(n); asks.delete(n); if (error) a?.reject(new Error(error)); else a?.resolve(value); });
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { errors.flush(); closeWatchers(); bds.stop(); claude.stop(); debug.stop().catch(() => {}); gamelog.stop(); });

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler((_w, p) => p === 'clipboard-sanitized-write');
  // La interfaz no puede salir a internet: solo app://, blob: y data:.
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !!d.webContentsId && !/^(app|blob|data|devtools):/.test(d.url) }));
  protocol.handle('app', serve);
  startWorker();
  registerIpc();
  await Promise.all([libs.recover().then(refreshLibs), unlockSecrets()]);
  if (settings.claudeOn) await claude.start(await claudeToken(), settings.claudePort).catch(() => {});
  createWindow();
  drafts.prune().catch(() => {}); layers.prune().catch(() => {}); P.pruneBackups().catch(() => {});
});
