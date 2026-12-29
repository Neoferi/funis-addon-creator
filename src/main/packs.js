/**
 * Detección de packs y acceso a sus archivos.
 *
 * Regla de seguridad: la interfaz NUNCA envía rutas absolutas. Solo conoce el id
 * de cada pack y una ruta relativa; aquí se comprueba que el resultado siga dentro
 * de ese pack, también después de resolver enlaces simbólicos.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseJsonc, tryJsonc } from '../shared/jsonc.js';
import { PACKS, FILES, EXTRA, EXPERIMENTS, checkProject } from '../shared/project.js';
import { readNbt, writeNbt, T } from '../shared/nbt.js';

export const MAX_READ = 128 * 1024 * 1024;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

/** @type {Map<string, {id:string,path:string,real:string,kind:'BP'|'RP'|'SP'|'WT',user:string}>} */
let packs = new Map();
let usersDir = '';
let backupDir = '';
const backedUp = new Map(); // archivo -> hora de su última copia

export function configurePacks(opts) { usersDir = opts.usersDir; backupDir = opts.backupDir; }
export const getUsersDir = () => usersDir;
export const packById = (id) => {
  const p = packs.get(id);
  if (!p) throw new Error('Pack desconocido');
  return p;
};
export const allPacks = () => [...packs.values()];

/** Mensajes claros para los errores de Windows más habituales. Conserva el código para quien lo necesite. */
const FRIENDLY = {
  ENOENT: 'Ese archivo o carpeta ya no está en el disco', EBUSY: 'Otro programa lo está usando; ciérralo e inténtalo de nuevo', EPERM: 'Windows no deja cambiarlo: puede estar en uso por otro programa o ser de solo lectura',
  EACCES: 'Windows no deja cambiarlo: puede estar en uso por otro programa o ser de solo lectura', ENOSPC: 'No queda espacio en el disco', EEXIST: 'Ya existe un archivo o carpeta con ese nombre', ENOTEMPTY: 'La carpeta no está vacía',
  EMFILE: 'Hay demasiados archivos abiertos; inténtalo de nuevo', ENAMETOOLONG: 'La ruta es demasiado larga', EROFS: 'El disco es de solo lectura', EISDIR: 'Es una carpeta, no un archivo', ENOTDIR: 'Una parte de la ruta es un archivo, no una carpeta', EIO: 'El disco no respondió', ENODEV: 'El disco ya no está conectado', UNKNOWN: 'Windows no pudo leer o escribir el archivo',
};
export const friendly = (e) => (e?.syscall && FRIENDLY[e.code] ? Object.assign(new Error(FRIENDLY[e.code]), { code: e.code }) : e);

const HELD = new Set(['EPERM', 'EBUSY', 'EACCES']);
/** Renombra; si un antivirus, OneDrive o el juego retienen el archivo un momento, lo reintenta (unos 2 s). */
async function move(a, b) {
  for (let i = 0; ; i++) {
    try { return await fsp.rename(a, b); } catch (e) {
      if (!HELD.has(e.code) || i > 4) throw e;
      await new Promise((r) => setTimeout(r, 60 * 2 ** i));
    }
  }
}

const idFor = (p) => crypto.createHash('sha1').update(p.toLowerCase()).digest('hex').slice(0, 16);

export function checkRel(rel, allowEmpty = false) {
  if (typeof rel !== 'string' || rel.length > 1000) throw new Error('Ruta no válida');
  if (rel === '' && allowEmpty) return rel;
  const parts = rel.split('/');
  for (const s of parts) {
    if (!s || s === '.' || s === '..' || /[\0-\x1f<>:"|?*\\]/.test(s) || /[. ]$/.test(s) || RESERVED.test(s)) {
      throw new Error('Nombre o ruta no permitida: ' + rel);
    }
  }
  return rel;
}

const inside = (root, p) => {
  const r = path.relative(root, p);
  return r === '' || (!r.startsWith('..' + path.sep) && r !== '..' && !path.isAbsolute(r));
};

/** Convierte (pack, ruta relativa) en ruta real verificada. */
export async function resolveIn(id, rel, { allowEmpty = false } = {}) {
  const pack = packById(id);
  checkRel(rel, allowEmpty);
  if (!fs.existsSync(pack.path)) throw Object.assign(new Error(`La carpeta «${path.basename(pack.path)}» ya no está en el disco`), { code: 'GONE' });
  const full = path.join(pack.path, rel);
  if (!inside(pack.path, full)) throw new Error('Ruta fuera del pack');
  // El primer antepasado que exista no puede llevar fuera del pack mediante enlaces.
  let probe = full;
  for (;;) {
    let real;
    try { real = await fsp.realpath(probe); } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      const up = path.dirname(probe);
      if (up === probe) throw e;
      probe = up;
      continue;
    }
    if (!inside(pack.real, real)) throw new Error('La ruta apunta fuera del pack');
    return full;
  }
}

const readManifest = async (dir) => {
  try {
    const st = await fsp.stat(path.join(dir, 'manifest.json'));
    if (st.size > 1024 * 1024) return null;
    return parseJsonc(await fsp.readFile(path.join(dir, 'manifest.json'), 'utf8'));
  } catch { return null; }
};

async function langName(dir, key) {
  for (const l of ['es_MX', 'es_ES', 'en_US']) {
    try {
      const t = await fsp.readFile(path.join(dir, 'texts', l + '.lang'), 'utf8');
      const m = t.split(/\r?\n/).find((x) => x.replace(/^\uFEFF/, '').startsWith(key + '='));
      if (m) return m.slice(m.indexOf('=') + 1).replace(/\s*#+.*$/, '').trim();
    } catch { /* idioma no disponible */ }
  }
  return null;
}

const text = (v) => (typeof v === 'string' ? v : '');

async function describe(dir, kind, user, into) {
  const real = await fsp.realpath(dir);
  const id = idFor(dir);
  const m = await readManifest(dir);
  const h = m?.header ?? {};
  let name = text(h.name) || path.basename(dir);
  let description = text(h.description);
  if (/^[\w.]+$/.test(name) && name.includes('.')) name = (await langName(dir, name)) ?? name;
  if (/^[\w.]+$/.test(description) && description.includes('.')) description = (await langName(dir, description)) ?? '';
  const deps = Array.isArray(m?.dependencies) ? m.dependencies : [];
  const clean = (s) => s.replace(/§./g, '').trim();
  into.set(id, { id, path: dir, real, kind, user });
  return {
    id, kind, user, folder: path.basename(dir), name: clean(name) || path.basename(dir), description: clean(description),
    uuid: text(h.uuid).toLowerCase(), version: Array.isArray(h.version) ? h.version.join('.') : text(h.version),
    minEngine: Array.isArray(h.min_engine_version) ? h.min_engine_version.join('.') : text(h.min_engine_version),
    deps: deps.map((d) => text(d?.uuid).toLowerCase()).filter(Boolean),
    modules: deps.filter((d) => typeof d?.module_name === 'string').map((d) => ({ name: d.module_name, version: Array.isArray(d.version) ? d.version.join('.') : text(d.version) })),
    hasManifest: !!m, hasIcon: fs.existsSync(path.join(dir, 'pack_icon.png')),
    mtime: (await fsp.stat(dir)).mtimeMs,
  };
}

const DEV = Object.fromEntries(PACKS.map((p) => [p.dir, p.id]));

/** Busca los packs de desarrollo y las plantillas de mundo dentro de Users y los agrupa en proyectos. */
let scans = 0;
export async function scanPacks() {
  // Se prepara aparte: mientras tanto el proyecto abierto sigue funcionando
  const found = new Map(), n = ++scans;
  const done = () => { if (n === scans) packs = found; };
  let users = [];
  try { users = (await fsp.readdir(usersDir, { withFileTypes: true })).filter((d) => d.isDirectory() || d.isSymbolicLink()).map((d) => d.name); }
  catch { done(); return { usersDir, users: [], projects: [] }; }
  const list = [];
  await Promise.all(users.flatMap((user) => Object.entries(DEV).map(async ([folder, kind]) => {
    const base = path.join(usersDir, user, 'games', 'com.mojang', folder);
    let dirs;
    try { dirs = await fsp.readdir(base, { withFileTypes: true }); } catch { return; }
    await Promise.all(dirs.map(async (d) => {
      if (!d.isDirectory() && !d.isSymbolicLink()) return;
      try { list.push(await describe(path.join(base, d.name), kind, user, found)); } catch { /* carpeta ilegible */ }
    }));
  })));
  done();
  return { usersDir, users, projects: pair(list) };
}

/** Nombre sin las palabras que solo distinguen un pack de otro: «mi_addon_bp» y «MiAddonRP» se quedan en lo común. */
const stem = (s) => s.replace(/(\p{Ll}|\d)(BP|RP)$/u, '$1 $2').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((x) => x && !/^(bp|rp|behaviou?rs?|resources?|packs?)$/.test(x)).join(' ');

/** Empareja primero por dependencia UUID (si además es inequívoca) y luego por nombre de carpeta. */
export function pair(list) {
  const projects = [];
  const byUser = Map.groupBy(list, (p) => p.user);
  for (const [user, items] of byUser) {
    const bps = items.filter((p) => p.kind === 'BP').sort((a, b) => a.folder.localeCompare(b.folder));
    const rps = items.filter((p) => p.kind === 'RP').sort((a, b) => a.folder.localeCompare(b.folder));
    const used = new Set();
    const match = new Map();
    const tests = [
      (b, r) => stem(b.folder) === stem(r.folder) && b.uuid && r.uuid && (b.deps.includes(r.uuid) || r.deps.includes(b.uuid)),
      (b, r) => stem(b.folder) === stem(r.folder),
      (b, r) => b.uuid && r.uuid && (b.deps.includes(r.uuid) || r.deps.includes(b.uuid)),
    ];
    for (const t of tests) for (const b of bps) {
      if (match.has(b)) continue;
      const r = rps.find((x) => !used.has(x) && t(b, x));
      if (r) { match.set(b, r); used.add(r); }
    }
    for (const b of bps) projects.push(project(user, b, match.get(b)));
    for (const r of rps) if (!used.has(r)) projects.push(project(user, null, r));
    // Skins y plantillas se unen al proyecto del mismo nombre
    for (const x of items) {
      if (x.kind !== 'SP' && x.kind !== 'WT') continue;
      const k = x.kind.toLowerCase(), name = base(x.folder), s = stem(name);
      const p = projects.find((y) => y.user === user && !y[k] && (base(y.name) === name || (s && stem(y.name) === s)));
      if (p) p[k] = x; else projects.push(project(user, null, null, { [k]: x }));
    }
  }
  return projects.sort((a, b) => b.mtime - a.mtime);
}

const base = (folder) => folder.replace(/[\s_-]*(BP|RP|SP|WT)$/i, '') || folder;
const project = (user, bp, rp, extra) => {
  const main = bp ?? rp ?? extra.sp ?? extra.wt;
  return { id: main.id, user, bp: bp ?? null, rp: rp ?? null, sp: null, wt: null, ...extra, name: base(main.folder), mtime: Math.max(bp?.mtime ?? 0, rp?.mtime ?? 0, main.mtime ?? 0) };
};

const TEMP = /\.[0-9a-f]{8}\.tmp$/;
/** Lista plana de archivos y carpetas de un pack. temps: recibe los restos de un guardado interrumpido. */
export async function listFiles(id, temps = null) {
  const root = packById(id).path;
  const files = [], dirs = [];
  const walk = async (rel) => {
    let ents;
    // Una subcarpeta que se borra en este momento o sin permiso no impide ver las demás
    try { ents = await fsp.readdir(path.join(root, rel), { withFileTypes: true }); } catch (e) { if (rel) return; throw e; }
    await Promise.all(ents.map(async (d) => {
      const r = rel ? rel + '/' + d.name : d.name;
      if (d.isDirectory()) {
        if (d.name === '.git' || d.name === 'node_modules') return;
        dirs.push(r);
        await walk(r);
      } else if (d.isFile()) { if (!TEMP.test(d.name)) files.push(r); else temps?.push(r); }
    }));
  };
  await walk('');
  return { files, dirs };
}

export async function readFile(id, rel, max = MAX_READ) {
  const p = await resolveIn(id, rel);
  const st = await fsp.stat(p);
  if (!st.isFile()) throw new Error('No es un archivo');
  if (st.size > max) throw Object.assign(new Error(`El archivo ocupa ${Math.round(st.size / 1048576)} MB y aquí se admiten hasta ${Math.round(max / 1048576)} MB`), { code: 'TOOBIG' });
  return { data: new Uint8Array(await fsp.readFile(p)), mtime: st.mtimeMs };
}

/** Quien quiera saber lo que se escribe: changes.js, para deshacer varios archivos de una vez. */
let tracker = null;
export const setTracker = (t) => { tracker = t; };

const AGAIN = 3 * 60000, SMALL = 4 * 1024 * 1024;
/**
 * Copia de lo que había antes de guardar: la primera vez de cada sesión y luego como mucho cada 3 minutos,
 * para que el historial tenga pasos intermedios sin llenar el disco. Los archivos grandes solo la primera vez.
 */
async function backup(id, rel, full, size, force) {
  const key = id + '|' + rel.toLowerCase(), last = backedUp.get(key), now = Math.max(Date.now(), (last ?? 0) + 1);
  if (last && !force && (size > SMALL || now - last < AGAIN)) return null;
  const dest = path.join(backupDir, new Date(now).toISOString().slice(0, 10), path.basename(packById(id).path) + '~' + id.slice(0, 6), rel + '.' + now + '.bak');
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  // Con otro nombre hasta que está entera: una copia cortada no debe parecer una versión buena
  try { await fsp.copyFile(full, dest + '.tmp'); await move(dest + '.tmp', dest); } catch (e) { await fsp.rm(dest + '.tmp', { force: true }).catch(() => {}); throw e; }
  backedUp.set(key, now);
  return now;
}
/** Guarda en el historial lo que hay ahora en un archivo. Devuelve su versión, o falso si no existe. */
export async function keepCopy(id, rel) {
  const p = await resolveIn(id, rel), st = await fsp.stat(p).catch(() => null);
  if (!st?.isFile()) return false;
  return backup(id, rel, p, st.size, true);
}
/** Antes de quitar un archivo o una carpeta en una acción que se puede deshacer: guarda lo que hay. Hasta 300 MB. */
export async function keepAll(id, rel) {
  if (!tracker?.active()) return () => {};
  const top = await resolveIn(id, rel), l = [];
  let room = 300 * 1024 * 1024;
  for (const f of await filesUnder(top)) { room -= f.size; if (room < 0) return () => {}; l.push(rel + f.rel); }
  const kept = [];
  for (const f of l) { const time = await keepCopy(id, f); if (time) kept.push([f, time]); }
  return () => { for (const [f, time] of kept) tracker.gone(id, f, time); };
}
/** Anota lo que cambió otro programa, como Git. before: archivo → versión guardada, o falso si no existía. */
export async function noteAll(id, before) {
  if (!tracker?.active()) return;
  for (const [rel, time] of before) {
    const p = await resolveIn(id, rel), st = await fsp.stat(p).catch(() => null);
    if (st?.isFile()) tracker.wrote({ id, rel, time: time || null, old: null, data: await fsp.readFile(p), mtime: st.mtimeMs }); else if (time) tracker.gone(id, rel, time);
  }
}
/** Archivos de una carpeta, o el propio archivo, con su ruta desde ella. */
async function filesUnder(p) {
  const st = await fsp.lstat(p).catch(() => null);
  if (!st || st.isSymbolicLink()) return [];
  if (st.isFile()) return [{ rel: '', full: p, size: st.size }];
  const out = [];
  for (const e of await fsp.readdir(p, { withFileTypes: true, recursive: true })) if (e.isFile()) { const full = path.join(e.parentPath, e.name); out.push({ rel: '/' + path.relative(p, full).split(path.sep).join('/'), full, size: (await fsp.stat(full)).size }); }
  return out;
}
export async function statIn(id, rel) { const st = await fsp.stat(await resolveIn(id, rel)).catch(() => null); return st && { dir: st.isDirectory(), mtime: st.mtimeMs }; }
/**
 * Un cierre de golpe a mitad de un guardado puede dejar un «x.json.1a2b3c4d.tmp». El original sigue entero,
 * así que ese resto se quita del addon, pero antes se guarda en el historial del archivo por si era lo último escrito.
 */
export async function rescue(id, temps, age = 60000) {
  let n = 0;
  for (const rel of temps) try {
    const p = await resolveIn(id, rel), st = await fsp.stat(p);
    if (!TEMP.test(rel) || !st.isFile() || Date.now() - st.mtimeMs < age) continue;
    if (st.size) {
      const dest = path.join(backupDir, new Date().toISOString().slice(0, 10), path.basename(packById(id).path) + '~' + id.slice(0, 6), rel.replace(TEMP, '') + '.' + Math.round(st.mtimeMs) + '.bak');
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      await fsp.copyFile(p, dest);
    }
    await fsp.rm(p, { force: true });
    n++;
  } catch { /* en uso o de solo lectura: se intenta la próxima vez */ }
  return n;
}
/** Carpetas donde puede haber copias de un pack: la suya y la de versiones anteriores del programa. */
async function backupDirs(id) {
  const name = path.basename(packById(id).path), days = (await fsp.readdir(backupDir).catch(() => [])).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d));
  return days.flatMap((d) => [name + '~' + id.slice(0, 6), name].map((n) => path.join(backupDir, d, n)));
}
/** Versiones guardadas de un archivo, de la más reciente a la más antigua. */
export async function history(id, rel) {
  checkRel(rel);
  const out = [], base = path.basename(rel).toLowerCase() + '.';
  for (const d of await backupDirs(id)) {
    const dir = path.join(d, path.dirname(rel));
    for (const n of await fsp.readdir(dir).catch(() => [])) {
      const t = n.toLowerCase().startsWith(base) && /^(\d{12,15})\.bak$/.exec(n.slice(base.length))?.[1];
      const st = t ? await fsp.stat(path.join(dir, n)).catch(() => null) : null;
      if (st?.isFile()) out.push({ time: +t, size: st.size });
    }
  }
  return out.sort((a, b) => b.time - a.time).slice(0, 300);
}
export async function historyRead(id, rel, time) {
  checkRel(rel);
  if (!Number.isInteger(time)) throw new Error('Versión no válida');
  for (const d of await backupDirs(id)) {
    const p = path.join(d, rel + '.' + time + '.bak'), st = await fsp.lstat(p).catch(() => null);
    if (st?.isFile() && st.size <= MAX_READ) return new Uint8Array(await fsp.readFile(p));
  }
  throw new Error('Esa versión ya no está guardada');
}

export async function pruneBackups(days = 14) {
  let list;
  try { list = await fsp.readdir(backupDir); } catch { return; }
  const limit = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  for (const d of list) if (/^\d{4}-\d\d-\d\d$/.test(d) && d < limit) await fsp.rm(path.join(backupDir, d), { recursive: true, force: true }).catch(() => {});
}

/**
 * Guarda de forma atómica (archivo temporal + rename).
 * @param {boolean} keep guarda siempre una copia de lo que había (reemplazos y restauraciones)
 * @param {number|null} expected mtime que conocía el editor; si el disco cambió se devuelve conflicto.
 */
export async function writeFile(id, rel, data, expected, keep = false) {
  if (expected !== null && typeof expected !== 'number') throw new Error('Falta la fecha del archivo que se va a guardar');
  const p = await resolveIn(id, rel);
  const st = await fsp.stat(p).catch((e) => { if (e.code === 'ENOENT') return null; throw e; });
  if (st && !st.isFile()) throw new Error('No es un archivo');
  if (expected === null && st) return { exists: true };
  let time = null;
  if (st) {
    if (Math.abs(st.mtimeMs - expected) > 1) return { conflict: true };
    if (!(st.mode & 0o200)) throw Object.assign(new Error('El archivo está marcado como de solo lectura en Windows'), { code: 'READONLY' });
    time = await backup(id, rel, p, st.size, keep || !!tracker?.wants(id, rel, st.mtimeMs));
  }
  await fsp.mkdir(path.dirname(p), { recursive: true });
  const tmp = p + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
  try {
    await fsp.writeFile(tmp, data, { flag: 'wx', flush: true }); // en el disco de verdad antes de sustituir
    await move(tmp, p);
  } catch (e) { await fsp.rm(tmp, { force: true }).catch(() => {}); throw e; }
  const mtime = (await fsp.stat(p)).mtimeMs;
  tracker?.wrote({ id, rel, time, old: st?.mtimeMs ?? null, data, mtime });
  return { mtime };
}

export async function makeDir(id, rel) { await fsp.mkdir(await resolveIn(id, rel), { recursive: true }); }

/** Comprueba origen y destino de copiar o mover; nunca se sobrescribe nada. */
async function pairOf(id, from, toId, to) {
  const a = await resolveIn(id, from), b = await resolveIn(toId, to);
  if (a !== b && inside(a, b) && a.toLowerCase() !== b.toLowerCase()) throw new Error('Una carpeta no se puede poner dentro de sí misma');
  return [a, b];
}

/** Copia un archivo o carpeta, sin seguir enlaces que puedan salir del pack. */
export async function copyPath(id, from, toId, to) {
  const [a, b] = await pairOf(id, from, toId, to);
  if (fs.existsSync(b)) throw new Error('Ya existe «' + to + '»');
  await fsp.mkdir(path.dirname(b), { recursive: true });
  await fsp.cp(a, b, { recursive: true, force: false, errorOnExist: true, filter: async (s) => !(await fsp.lstat(s)).isSymbolicLink() });
  if (tracker?.active()) for (const f of await filesUnder(b)) tracker.wrote({ id: toId, rel: to + f.rel, time: null, old: null, data: await fsp.readFile(f.full), mtime: (await fsp.stat(f.full)).mtimeMs });
}

export async function renamePath(id, from, to, toId = id) {
  const [a, b] = await pairOf(id, from, toId, to);
  const caseOnly = a.toLowerCase() === b.toLowerCase();
  if (!caseOnly && fs.existsSync(b)) throw new Error('Ya existe un archivo con ese nombre');
  await fsp.mkdir(path.dirname(b), { recursive: true });
  try { await move(a, b); } catch (e) {
    if (e.code !== 'EXDEV') throw e;
    // Packs enlazados que están en otro disco: se copia y, solo si la copia terminó, se quita el original
    await fsp.cp(a, b, { recursive: true, force: false, errorOnExist: true });
    await fsp.rm(a, { recursive: true, force: true });
  }
  tracker?.moved(id, from, toId, to);
}

// ---------- Mundos (para las plantillas) ----------
const worlds = new Map(); // id -> carpeta
/** Mundos guardados de todos los usuarios, del más reciente al más antiguo. Solo se leen. */
export async function listWorlds() {
  worlds.clear();
  const out = [];
  for (const user of await fsp.readdir(usersDir).catch(() => [])) {
    const base = path.join(usersDir, user, 'games', 'com.mojang', 'minecraftWorlds');
    for (const d of await fsp.readdir(base, { withFileTypes: true }).catch(() => [])) {
      const dir = path.join(base, d.name);
      try {
        const st = d.isDirectory() && await fsp.stat(path.join(dir, 'level.dat'));
        if (!st) continue;
        const name = (await fsp.readFile(path.join(dir, 'levelname.txt'), 'utf8').catch(() => '')).replace(/^\uFEFF/, '').replace(/§./g, '').trim().slice(0, 100);
        const id = idFor(dir);
        worlds.set(id, dir);
        out.push({ id, name: name || d.name, mtime: st.mtimeMs });
      } catch { /* mundo ilegible */ }
    }
  }
  return out.sort((a, b) => b.mtime - a.mtime);
}

/** Carpeta de un mundo de la última lista. */
export const worldDir = (id) => worlds.get(id) ?? null;

/** Marca experimentos en un level.dat (cabecera de 8 bytes + NBT) sin tocar el resto. */
export function setExperiments(bytes, names, education) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), nbt = readNbt(bytes.subarray(8));
  const on = { t: T.Byte, v: 1 };
  if (names.length) {
    if (nbt.root.get('experiments')?.t !== T.Compound) nbt.root.set('experiments', { t: T.Compound, v: new Map() });
    for (const n of [...names, 'experiments_ever_used', 'saved_with_toggled_experiments']) nbt.root.get('experiments').v.set(n, on);
  }
  if (education) nbt.root.set('educationFeaturesEnabled', on);
  const body = writeNbt(nbt), out = new Uint8Array(8 + body.length), o = new DataView(out.buffer);
  o.setInt32(0, dv.getInt32(0, true), true); o.setInt32(4, body.length, true);
  out.set(body, 8);
  return out;
}

/** Crea una carpeta de pack nueva junto a otro. Nunca escribe en una que ya exista. files: [ruta, datos][] */
export async function createBeside(id, name, files) {
  checkRel(name);
  const dir = path.join(path.dirname(packById(id).path), name);
  try { await fsp.mkdir(dir); } catch (e) { if (e.code === 'EEXIST') throw new Error(`Ya existe «${name}»`); throw e; }
  try { for (const [rel, data] of files) { checkRel(rel); const p = path.join(dir, rel); await fsp.mkdir(path.dirname(p), { recursive: true }); await fsp.writeFile(p, data, { flag: 'wx' }); } } catch (e) { await fsp.rm(dir, { recursive: true, force: true }).catch(() => {}); throw e; }
  return name;
}

const js = (o) => JSON.stringify(o, null, 2) + '\n';

/**
 * Crea un proyecto nuevo en las carpetas de desarrollo del usuario elegido.
 * Nunca escribe en una carpeta que ya exista; si algo falla retira solo lo que acaba de crear.
 * @param {(rel:string)=>Promise<Uint8Array|null>} lib lee un archivo de las librerías instaladas
 * @returns {Promise<string>} id del pack principal
 */
export async function createProject(o, { icon, lib, api, version }) {
  const bad = checkProject(o);
  if (bad) throw new Error(bad.message);
  checkRel(o.name); checkRel(o.user);
  if (o.user.includes('/')) throw new Error('Usuario no válido');
  const root = path.join(usersDir, o.user, 'games', 'com.mojang');
  if (!fs.existsSync(root)) throw new Error('No existe la carpeta com.mojang de ese usuario');
  const list = PACKS.filter((p) => o.packs.includes(p.id));
  const dirOf = Object.fromEntries(list.map((p) => [p.id, path.join(root, p.dir, `${o.name} ${p.suffix}`)]));
  for (const d of Object.values(dirOf)) if (fs.existsSync(d)) throw new Error('Ya existe un pack con ese nombre: ' + path.basename(d));
  const src = o.packs.includes('WT') && o.world ? worlds.get(o.world) : null;
  if (o.world && o.packs.includes('WT') && !src) throw new Error('El mundo elegido ya no existe');

  const exp = new Set(o.experiments), uuid = Object.fromEntries(list.map((p) => [p.id, crypto.randomUUID()]));
  if (o.bds) exp.add('beta'); // server-net y server-admin solo existen en beta
  const files = new Map();
  const put = (kind, rel, data) => { if (dirOf[kind]) files.set(kind + '/' + rel, [dirOf[kind], rel, data]); };
  const scripts = o.packs.includes('BP') && (o.files.includes('main') || o.bds);

  for (const p of list) {
    const title = `${o.name}${list.length > 1 && p.id !== 'WT' ? ' ' + p.suffix : ''}`;
    const m = {
      format_version: 2,
      header: { name: o.direct ? title : 'pack.name', description: o.direct ? o.description : 'pack.description', uuid: uuid[p.id], version: [1, 0, 0] },
      modules: [{ type: p.module, uuid: crypto.randomUUID(), version: [1, 0, 0] }],
    };
    const engine = o.target.split('.').map(Number);
    if (p.id === 'WT') Object.assign(m.header, { lock_template_options: true, base_game_version: engine }); else if (p.id !== 'SP') m.header.min_engine_version = engine;
    const deps = [];
    if (p.id === 'BP' && o.rpInBp && uuid.RP) deps.push({ uuid: uuid.RP, version: [1, 0, 0] });
    if (p.id === 'RP' && o.bpInRp && uuid.BP) deps.push({ uuid: uuid.BP, version: [1, 0, 0] });
    if (p.id === 'BP' && scripts) {
      m.modules.push({ type: 'script', language: 'javascript', uuid: crypto.randomUUID(), version: [1, 0, 0], entry: 'scripts/main.js' });
      const b = exp.has('beta');
      deps.push({ module_name: '@minecraft/server', version: b ? api.serverBeta : api.server }, { module_name: '@minecraft/server-ui', version: b ? api.uiBeta : api.ui });
      if (o.bds) deps.push({ module_name: '@minecraft/server-net', version: '1.0.0-beta' }, { module_name: '@minecraft/server-admin', version: '1.0.0-beta' });
    }
    if (deps.length) m.dependencies = deps;
    if (p.id === 'BP' && exp.has('education')) m.capabilities = ['chemistry'];
    if (p.id === 'RP' && exp.has('deferred')) m.capabilities = ['pbr'];
    m.metadata = { ...(o.author.trim() && { authors: [o.author.trim()] }), generated_with: { funis_addon_creator: [version] } };
    put(p.id, 'manifest.json', js(m));
    put(p.id, 'pack_icon.png', icon);
    const one = (s) => s.replace(/\s+/g, ' ').trim();
    const lang = (o.direct ? [] : [`pack.name=${one(title)}`, `pack.description=${one(o.description)}`]).concat(p.id === 'SP' ? [`skinpack.${o.namespace}=${one(o.name)}`] : []).join('\n') + '\n';
    put(p.id, 'texts/languages.json', js(['en_US', 'es_MX']));
    for (const l of ['en_US', 'es_MX']) put(p.id, `texts/${l}.lang`, lang.trim() ? lang : '');
  }
  put('SP', 'skins.json', js({ serialize_name: o.namespace, localization_name: o.namespace, skins: [] }));
  const chosen = FILES.filter((f) => o.files.includes(f.id) || (f.id === 'main' && scripts)).concat(...[...exp].map((e) => EXTRA[e] ?? []));
  for (const f of chosen) {
    if (!dirOf[f.pack]) continue;
    const data = f.lib ? await lib(f.lib) : f.body(o);
    if (data == null) { if (f.optional) continue; throw new Error(`Falta «${f.path}» en las librerías: actualízalas e inténtalo de nuevo`); }
    put(f.pack, f.path.replace('{ns}', o.namespace), data);
  }

  const made = [];
  try {
    for (const d of Object.values(dirOf)) { await fsp.mkdir(path.dirname(d), { recursive: true }); await fsp.mkdir(d); made.push(d); }
    if (dirOf.WT) {
      const wt = dirOf.WT, links = {};
      if (src) {
        await fsp.cp(src, wt, { recursive: true, filter: async (s) => !/(^|[\\/])(LOCK|level\.dat_old|world_\w+_pack_history\.json)$/.test(s) && !(await fsp.lstat(s)).isSymbolicLink() });
        const keys = EXPERIMENTS.filter((e) => e.key && exp.has(e.id)).map((e) => e.key), dat = path.join(wt, 'level.dat');
        if (keys.length || exp.has('education')) await fsp.writeFile(dat, setExperiments(new Uint8Array(await fsp.readFile(dat)), keys, exp.has('education')));
      }
      // El mundo activa los packs del proyecto y conserva los que ya usaba
      for (const [kind, f] of [['BP', 'world_behavior_packs.json'], ['RP', 'world_resource_packs.json']]) {
        const old = tryJsonc(await fsp.readFile(path.join(wt, f), 'utf8').catch(() => ''));
        links[kind] = [...(uuid[kind] ? [{ pack_id: uuid[kind], version: [1, 0, 0] }] : []), ...(Array.isArray(old) ? old : [])];
        put('WT', f, js(links[kind]));
      }
    }
    for (const [dir, rel, data] of files.values()) {
      const p = path.join(dir, rel);
      await fsp.mkdir(path.dirname(p), { recursive: true });
      await fsp.writeFile(p, data);
    }
  } catch (e) {
    for (const d of made) await fsp.rm(d, { recursive: true, force: true }).catch(() => {});
    throw new Error('No se creó el proyecto: ' + friendly(e).message);
  }
  return idFor(dirOf[list[0].id]);
}
