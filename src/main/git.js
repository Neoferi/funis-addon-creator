/**
 * Única puerta a git.exe. Un repositorio ajeno puede traer órdenes que git ejecuta solo (hooks, filtros,
 * programas de comparación…), así que:
 *  - la ventana solo pide operaciones conocidas, nunca argumentos de git;
 *  - se ignoran los ajustes globales y se anulan los hooks;
 *  - si el repositorio tiene algún ajuste fuera de una lista inofensiva, no se usa;
 *  - no hay red: ni push, ni pull, ni descargas.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { riskyKeys, usesFilters, parseStatus, parseLog, parseNames, HASH, badBranch } from '../shared/gitparse.js';

const MAX = 128 * 1024 * 1024;
const IGNORE = '# Archivos que no forman parte del addon\nnode_modules/\n*.tmp\ndesktop.ini\nThumbs.db\n.DS_Store\n';

/** git.exe por ruta completa: nunca uno que venga dentro del addon. */
function findGit() {
  const env = process.env, own = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')].filter(Boolean).map((d) => path.join(d, 'Git', 'cmd'));
  const name = process.platform === 'win32' ? 'git.exe' : 'git';
  return [...own, ...(env.PATH ?? env.Path ?? '').split(path.delimiter)].filter((d) => path.isAbsolute(d)).map((d) => path.join(d, name)).find((f) => fs.existsSync(f)) ?? null;
}

/**
 * @param {{ dir: string, root: (id) => string, keep: (id, rel) => Promise, busy?: () => boolean }} o
 * dir: carpeta propia del programa. keep: guarda la versión actual de un archivo en el historial.
 */
export function createGit({ dir, root, keep, note = async () => {}, unsaved = () => false }) {
  let exe, global = null;
  const queues = new Map(), hooks = path.join(dir, 'vacia'), empty = path.join(dir, 'sin-ajustes');

  function spawn(args, { cwd, input, env = {}, ok = [0], raw = false }) {
    const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|SSH_ASKPASS|EDITOR$|VISUAL$|PAGER$)/i.test(k)));
    return new Promise((resolve, reject) => {
      const p = execFile(exe, args, { cwd, windowsHide: true, maxBuffer: MAX, timeout: 60000, encoding: 'buffer', env: { ...clean, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0', ...env } }, (e, out, err) => {
        const code = e ? e.code : 0;
        if (!ok.includes(code)) { reject(explain(err?.toString('utf8') ?? '', e)); return; }
        resolve(raw ? out : out.toString('utf8'));
      });
      p.stdin.on('error', () => {}); // git terminó sin leerlo todo: ya lo cuenta su código de salida
      p.stdin.end(input ?? '');
    });
  }
  function explain(text, e) {
    if (e?.killed) return new Error('Git tardó demasiado en contestar');
    if (/index\.lock/.test(text)) return new Error('Otro programa está usando este repositorio. Espera a que termine e inténtalo de nuevo.');
    if (/would be overwritten|local changes/.test(text)) return new Error('Hay cambios sin guardar en una versión que se perderían. Guárdalos en una versión primero.');
    if (/already exists/.test(text)) return new Error('Ya existe una rama con ese nombre');
    if (/Permission denied|unable to (unlink|create|write)|Invalid argument/i.test(text)) return new Error('Windows no dejó cambiar un archivo: puede estar abierto en otro programa');
    return new Error('Git no pudo hacerlo: ' + (text.split('\n').find((l) => /^(fatal|error):/.test(l)) ?? text.trim().split('\n').pop() ?? '').replace(/^(fatal|error): /, '').slice(0, 300));
  }
  /** Nombre, correo y saltos de línea del usuario: son lo único que se toma de sus ajustes. */
  async function ready() {
    if (exe === undefined) exe = findGit();
    if (!exe) throw Object.assign(new Error('Git no está instalado en este equipo'), { code: 'NOGIT' });
    await fsp.mkdir(hooks, { recursive: true });
    await fsp.writeFile(empty, '');
    if (!global) {
      const get = async (k) => (await spawn(['config', '--get', k], { cwd: hooks, env: { GIT_CEILING_DIRECTORIES: dir }, ok: [0, 1] }).catch(() => '')).trim();
      const [name, email, crlf, ignore] = await Promise.all(['user.name', 'user.email', 'core.autocrlf', 'core.excludesfile'].map(get));
      global = { name, email, crlf: /^(true|false|input)$/.test(crlf) ? crlf : 'false', ignore };
    }
  }
  const ENV = () => ({ GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: empty, GIT_ATTR_NOSYSTEM: '1', GIT_LITERAL_PATHSPECS: '1', GIT_NO_LAZY_FETCH: '1', GIT_NO_REPLACE_OBJECTS: '1', GIT_ALLOW_PROTOCOL: 'none', GIT_OPTIONAL_LOCKS: '0', GIT_EDITOR: 'true' });
  const has = (p) => fsp.lstat(p).then((s) => s, () => null);

  /** Comprueba el repositorio antes de cada operación. Devuelve cómo llamar a git en él, o null si no hay repositorio. */
  async function open(id) {
    await ready();
    const top = root(id), git = path.join(top, '.git'), st = await has(git);
    if (!st) return null;
    if (!st.isDirectory() || st.isSymbolicLink() || await has(path.join(git, 'commondir'))) throw new Error('Este repositorio guarda sus datos en otra carpeta y no se puede usar desde aquí');
    const file = path.join(git, 'config');
    if (!(await has(file))?.isFile()) throw new Error('El repositorio está dañado: le falta su configuración');
    const risky = riskyKeys(await spawn(['config', '--file', file, '--no-includes', '--list', '--name-only', '-z'], { cwd: hooks, env: ENV() }));
    if (risky.length) throw Object.assign(new Error(`Este repositorio tiene ajustes que podrían ejecutar programas (${risky.slice(0, 4).join(', ')}). Por seguridad no se abre aquí.`), { code: 'RISKY' });
    const local = await fsp.readFile(file, 'utf8');
    const set = { 'core.hooksPath': hooks, 'core.fsmonitor': 'false', 'core.pager': '', 'core.symlinks': 'false', 'core.protectNTFS': 'true', 'core.longpaths': 'true', 'core.quotepath': 'false', 'commit.gpgSign': 'false', 'gc.auto': '0', 'maintenance.auto': 'false', 'submodule.recurse': 'false', 'protocol.allow': 'never', 'log.showSignature': 'false', ...(!/autocrlf/i.test(local) && { 'core.autocrlf': global.crlf }), ...(global.ignore && { 'core.excludesFile': global.ignore }) };
    const base = ['--git-dir=' + git, '--work-tree=' + top, ...Object.entries(set).flatMap(([k, v]) => ['-c', `${k}=${v}`])];
    const run = (args, o = {}) => spawn([...base, ...args], { cwd: top, ...o, env: { ...ENV(), ...o.env } });
    const who = async () => {
      const [name, email] = await Promise.all(['user.name', 'user.email'].map((k) => run(['config', '--local', '--get', k], { ok: [0, 1] }).then((x) => x.trim())));
      return { name: name || global.name, email: email || global.email };
    };
    return { top, git, run, who };
  }
  async function need(id) { const r = await open(id); if (!r) throw new Error('Este pack todavía no tiene repositorio'); return r; }
  /** Las operaciones que escriben: sin nada a medias y sin filtros (Git LFS guardaría o sacaría datos equivocados). */
  async function needWrite(id) {
    const r = await need(id);
    for (const f of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply', 'BISECT_LOG']) if (await has(path.join(r.git, f))) throw new Error('Hay una operación de Git a medias en este repositorio. Termínala con el programa donde la empezaste.');
    const list = (await r.run(['ls-files', '-z', '--cached', '--others', '--exclude-standard'])).split('\0').filter((f) => /(^|\/)\.gitattributes$/.test(f)).map((f) => path.join(r.top, f));
    for (const f of [...list, path.join(r.git, 'info', 'attributes')]) if (usesFilters(await fsp.readFile(f, 'utf8').catch(() => ''))) throw new Error('Este repositorio usa Git LFS u otro filtro. Aquí solo se puede consultar.');
    return r;
  }
  /** Una operación cada vez en cada pack. */
  const queued = (fn) => (id, ...a) => { const p = (queues.get(id) ?? Promise.resolve()).catch(() => {}).then(() => fn(id, ...a)); queues.set(id, p); return p; };
  const pack = (r, args, rels, o) => r.run([...args, '--pathspec-from-file=-', '--pathspec-file-nul'], { ...o, input: rels.join('\0') });
  const list = (rels) => { if (!Array.isArray(rels) || !rels.length || rels.length > 50000 || rels.some((x) => typeof x !== 'string' || !x || x.length > 1000 || x.includes('\0') || /(^|[\\/])(\.git|\.\.)([\\/]|$)/i.test(x))) throw new Error('Archivos no válidos'); return rels; };
  const hash = (h) => { if (!HASH.test(h ?? '')) throw new Error('Versión no válida'); return h; };
  const branch = (n) => { const bad = badBranch(n); if (bad) throw new Error(bad); return n; };
  const saved = () => { if (unsaved()) throw new Error('Guarda primero los archivos que tienes sin guardar'); };
  const state = async (r) => parseStatus(await r.run(['status', '--porcelain=v2', '-z', '--branch', '--untracked-files=all', '--ignore-submodules=all', '--no-renames']));

  /** Pasa los archivos que van a cambiar al historial del reloj. */
  async function protect(id, r, target) {
    const tree = new Set((await r.run(['ls-tree', '-r', '-z', '--name-only', target])).split('\0').filter(Boolean)), s = await state(r);
    const differ = (await r.run(['diff', '--name-only', '-z', '--no-renames', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all', target])).split('\0').filter(Boolean);
    const all = [...new Set([...differ, ...s.files.filter((f) => f.state === 'new' && tree.has(f.rel)).map((f) => f.rel)])];
    // Un archivo ignorado por git también se reemplazaría si está en la versión de destino
    const known = new Set((await r.run(['ls-files', '-z'])).split('\0'));
    for (const f of tree) if (!known.has(f) && !all.includes(f) && fs.existsSync(path.join(r.top, f))) all.push(f);
    const before = new Map();
    for (const f of all) before.set(f, await keep(id, f));
    return { all, before, kept: [...before.values()].filter(Boolean).length };
  }

  return {
    available: async () => { try { await ready(); return true; } catch (e) { if (e.code === 'NOGIT') return false; throw e; } },
    /** Estado de un pack: { repo, branch, commit, files, branches, who }. */
    status: queued(async (id) => {
      const r = await open(id);
      if (!r) return { repo: false, who: { name: global.name, email: global.email } };
      const s = await state(r), branches = (await r.run(['for-each-ref', '--format=%(refname:lstrip=2)', 'refs/heads'])).split('\n').filter(Boolean);
      return { repo: true, ...s, branches, who: await r.who() };
    }),
    log: queued(async (id) => { const r = await need(id); return (await state(r)).commit ? parseLog(await r.run(['log', '-z', '-n', '200', '--format=%H%n%at%n%an%n%s'])) : []; }),
    /** Archivos que cambió una versión. */
    changes: queued(async (id, h) => parseNames(await (await need(id)).run(['diff-tree', '-r', '-m', '--first-parent', '--root', '--no-commit-id', '--name-status', '-z', '--no-renames', '--no-ext-diff', hash(h)]))),
    /** Contenido de un archivo en una versión, o null si no estaba. h vacío: la última; parent: la anterior a h. */
    file: queued(async (id, rel, h, parent) => {
      const r = await need(id), at = `${h ? hash(h) : 'HEAD'}${parent ? '^' : ''}:${list([rel])[0]}`;
      const type = await r.run(['cat-file', '-t', at], { ok: [0, 128] }).catch(() => '');
      return type.trim() === 'blob' ? new Uint8Array(await r.run(['cat-file', 'blob', at], { raw: true })) : null;
    }),
    init: queued(async (id) => {
      if (await open(id)) throw new Error('Este pack ya tiene repositorio');
      const top = root(id);
      await spawn(['init', '--quiet', '--template=' + hooks, '--initial-branch=main', top], { cwd: hooks, env: ENV() });
      // Los archivos vuelven byte a byte como estaban, sin cambiar los saltos de línea
      await spawn(['config', '--file', path.join(top, '.git', 'config'), 'core.autocrlf', 'false'], { cwd: hooks, env: ENV() });
      const f = path.join(top, '.gitignore');
      if (!fs.existsSync(f)) await fsp.writeFile(f, IGNORE, { flag: 'wx' });
    }),
    setWho: queued(async (id, name, email) => {
      const r = await need(id);
      if (![name, email].every((x) => typeof x === 'string' && x.trim() && x.length < 200 && !/[\0-\x1f<>]/.test(x))) throw new Error('Escribe un nombre y un correo');
      await r.run(['config', '--local', 'user.name', name.trim()]); await r.run(['config', '--local', 'user.email', email.trim()]);
    }),
    /** Guarda una versión solo con los archivos elegidos. */
    commit: queued(async (id, rels, message) => {
      if (typeof message !== 'string' || !message.trim() || message.length > 5000 || message.includes('\0')) throw new Error('Escribe qué cambiaste');
      const r = await needWrite(id), who = await r.who(), now = new Set((await state(r)).files.map((f) => f.rel)), l = list(rels).filter((x) => now.has(x));
      if (!l.length) throw new Error('Esos archivos ya no tienen cambios');
      if (!who.name || !who.email) throw Object.assign(new Error('Falta tu nombre para firmar las versiones'), { code: 'WHO' });
      const known = new Set((await r.run(['ls-files', '-z'])).split('\0')), here = l.filter((f) => known.has(f) || fs.existsSync(path.join(r.top, f)));
      if (here.length) await pack(r, ['add', '--all', '--force'], here); // los ya retirados al volver atrás no hay que añadirlos
      await pack(r, ['commit', '--quiet', '--no-verify', '--only', '--message=' + message.trim()], l, { env: { GIT_AUTHOR_NAME: who.name, GIT_AUTHOR_EMAIL: who.email, GIT_COMMITTER_NAME: who.name, GIT_COMMITTER_EMAIL: who.email } });
      return (await r.run(['rev-parse', 'HEAD'])).trim();
    }),
    createBranch: queued(async (id, name) => { const r = await needWrite(id); if (!(await state(r)).commit) throw new Error('Guarda antes una primera versión'); await r.run(['switch', '--quiet', '--create', branch(name)]); }),
    switchBranch: queued(async (id, name) => { saved(); const r = await needWrite(id); await r.run(['switch', '--quiet', '--no-guess', '--no-overwrite-ignore', branch(name)]); }),
    /** Une otra rama a la actual. Si hay choques lo deja todo como estaba. */
    merge: queued(async (id, name) => {
      saved();
      const r = await needWrite(id), who = await r.who();
      if ((await state(r)).files.some((f) => f.state !== 'new')) throw new Error('Guarda antes una versión con tus cambios');
      if (!who.name || !who.email) throw Object.assign(new Error('Falta tu nombre para firmar las versiones'), { code: 'WHO' });
      const before = (await r.run(['rev-parse', 'HEAD'])).trim();
      try { await r.run(['merge', '--quiet', '--no-verify', '--no-edit', '--no-overwrite-ignore', '--no-autostash', 'refs/heads/' + branch(name)], { env: { GIT_AUTHOR_NAME: who.name, GIT_AUTHOR_EMAIL: who.email, GIT_COMMITTER_NAME: who.name, GIT_COMMITTER_EMAIL: who.email } }); } catch (e) {
        if (!(await has(path.join(r.git, 'MERGE_HEAD')))) throw e;
        const bad = (await state(r)).files.filter((f) => f.state === 'conflict').map((f) => f.rel);
        await r.run(['merge', '--abort']);
        throw new Error(`Las dos ramas cambiaron lo mismo en: ${bad.slice(0, 5).join(', ')}. No se ha tocado nada.`);
      }
      return (await r.run(['rev-parse', 'HEAD'])).trim() !== before;
    }),
    /** Deja el pack como estaba en una versión, sin borrar ninguna versión. Lo de ahora queda en el historial. */
    restore: queued(async (id, h) => {
      saved();
      const r = await needWrite(id), { all, before, kept } = await protect(id, r, hash(h));
      if (all.length) await r.run(['restore', '--quiet', '--source=' + h, '--staged', '--worktree', '--', '.']);
      await note(id, before);
      return { files: all.length, kept };
    }),
    /** Descarta los cambios de unos archivos. Los nuevos no se tocan: no hay versión a la que volver. */
    discard: queued(async (id, rels) => {
      saved();
      const r = await needWrite(id), s = await state(r), old = new Set(s.files.filter((f) => f.state !== 'new').map((f) => f.rel)), l = list(rels).filter((x) => old.has(x));
      if (!l.length) throw new Error('Esos archivos no tienen una versión anterior');
      const before = new Map();
      for (const f of l) before.set(f, await keep(id, f));
      await pack(r, ['restore', '--quiet', '--source=HEAD', '--staged', '--worktree'], l);
      await note(id, before);
      return l.length;
    }),
  };
}
