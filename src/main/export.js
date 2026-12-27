/**
 * Crea el addon terminado: .mcaddon, .mcpack, o instalado en un mundo o en un servidor dedicado.
 *
 * - Nunca cambia los packs del usuario: se leen y el resultado se escribe en otro sitio.
 * - Los scripts se unen con esbuild sobre una copia temporal; ningún código del addon se ejecuta.
 * - Lo escrito se vuelve a abrir y se compara antes de darlo por bueno.
 * - Un mundo se copia entero antes de tocarlo.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { writeZip, readZipDirectory, extractZip, safeEntryName } from './archive.js';
import { tryJsonc } from '../shared/jsonc.js';
import { PROFILES, left, squeeze, checkManifests, activate } from '../shared/build.js';
import { isGenerated, entryOf, imports, blank, SCRIPT } from '../shared/scripts.js';
import { modulesOf } from '../shared/apiversion.js';

const KEEP = 5; // copias que se guardan de cada mundo
const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
const text = (b) => Buffer.from(b).toString('utf8').replace(/^\uFEFF/, '');
const exists = (p) => fs.existsSync(p);

/** @param {{ exe: string, sha: string, temp: string, copies: string }} o exe: esbuild · sha: su huella al compilar el programa */
export function createExporter({ exe, sha, temp, copies }) {
  let checked = false;
  async function esbuild(args, cwd) {
    if (!checked && sha) { if (crypto.createHash('sha256').update(await fsp.readFile(exe)).digest('hex') !== sha) throw new Error('El programa que une los scripts no es el original. Vuelve a descargar Funis Addon Creator.'); checked = true; }
    return new Promise((ok, bad) => execFile(exe, args, { cwd, windowsHide: true, timeout: 60000, maxBuffer: 8e6, env: { SystemRoot: process.env.SystemRoot, TEMP: temp, TMP: temp } }, (e, _out, err) => {
      if (!e) return ok();
      const m = /\[ERROR\] (.+?)\r?\n\s*\r?\n\s+(\S[^\r\n]*?):(\d+):\d+:/.exec(err);
      bad(new Error(m ? `${m[2].replaceAll('\\', '/')}, línea ${m[3]}: ${m[1]}` : e.killed ? 'Unir los scripts tardó demasiado' : (/\[ERROR\] (.+)/.exec(err)?.[1] ?? e.message).slice(0, 400)));
    }));
  }

  /** Convierte y, en producción, une los scripts. @returns Map(ruta -> datos) con los .js que van en el pack */
  async function scripts(files, manifest, profile, notes) {
    const out = new Map([...files].filter(([r]) => SCRIPT.test(r) && /\.js$/i.test(r))), ts = [...files.keys()].filter((r) => SCRIPT.test(r) && /\.ts$/i.test(r) && !/\.d\.ts$/i.test(r));
    if (!out.size && !ts.length) return out;
    // Los .js que salieron de un .ts se vuelven a generar: así nunca se publica uno atrasado
    for (const r of ts) { const js = r.replace(/\.ts$/i, '.js'); if (out.has(js) && isGenerated(text(out.get(js)))) out.delete(js); }
    const own = ts.filter((r) => !out.has(r.replace(/\.ts$/i, '.js'))), entry = entryOf(manifest);
    const dir = path.join(temp, 'exportar-' + crypto.randomBytes(6).toString('hex'));
    try {
      for (const [r, d] of [...[...files].filter(([r]) => /^scripts\/.+\.json$/i.test(r)), ...out, ...own.map((r) => [r, files.get(r)])]) { const p = path.join(dir, 'in', r); await fsp.mkdir(path.dirname(p), { recursive: true }); await fsp.writeFile(p, d); }
      await fsp.writeFile(path.join(dir, 'in', 'tsconfig.json'), '{}'); // no se busca ninguna configuración fuera de la copia
      const cwd = path.join(dir, 'in'), base = ['--format=esm', '--target=es2022', '--charset=utf8', '--log-limit=1', '--log-override:unsupported-dynamic-import=silent'];
      const all = [...out.values()].map(text).concat(own.map((r) => text(files.get(r))));
      const start = entry && [entry, entry.replace(/\.js$/i, '.ts')].find((r) => out.has(r) || own.includes(r));
      const loose = all.some((t) => /\bimport\s*\(\s*(?!['"])/.test(blank(t)));
      if (profile === 'produccion' && start && loose) notes.push({ severity: 'warning', message: 'Los scripts no se han unido: alguno decide sobre la marcha qué archivo importar.' });
      if (profile === 'produccion' && start && !loose) {
        const known = Object.keys(modulesOf(manifest)).map((m) => '--external:@minecraft/' + m), dest = path.join(dir, 'out.js');
        await esbuild([start, '--bundle', '--minify', '--keep-names', '--legal-comments=eof', ...known, ...base, '--outfile=' + dest], cwd);
        return new Map([[entry, await fsp.readFile(dest)]]);
      }
      if (own.length) {
        await esbuild([...own, ...base, '--outbase=.', '--outdir=../out'], cwd);
        for (const r of own) { const js = r.replace(/\.ts$/i, '.js'); out.set(js, await fsp.readFile(path.join(dir, 'out', js))); }
      }
      for (const [r, d] of out) for (const i of imports(text(d))) if (/\.ts$/i.test(i.from)) notes.push({ severity: 'error', message: `${r}: importa «${i.from}» y el juego no lee archivos .ts.` });
      return out;
    } finally { await fsp.rm(dir, { recursive: true, force: true }).catch(() => {}); }
  }

  /** Lee un pack y prepara lo que llevará. pack: { name, kind, path, files } */
  async function prepare(pack, profile) {
    const notes = [], raw = new Map(), out = new Map(), skipped = [];
    for (const rel of pack.files) {
      if (SCRIPT.test(rel) || /^scripts\/.+\.json$/i.test(rel)) { if (!left(rel, profile) || /\.ts$/i.test(rel)) raw.set(rel, await fsp.readFile(path.join(pack.path, rel))); else skipped.push(rel); continue; }
      if (left(rel, profile)) { skipped.push(rel); continue; }
      if (!safeEntryName(rel)) { notes.push({ severity: 'error', message: `${pack.name}: el nombre «${rel}» no se puede usar en un paquete.` }); continue; }
      out.set(rel, path.join(pack.path, rel));
    }
    const manifest = tryJsonc(text(await fsp.readFile(path.join(pack.path, 'manifest.json')).catch(() => '')));
    if (pack.kind === 'BP' && raw.size) {
      const js = await scripts(raw, manifest, profile, notes).catch((e) => { notes.push({ severity: 'error', message: `${pack.name}: ${e.message}` }); return new Map(); });
      for (const [r, d] of js) out.set(r, d);
      for (const r of raw.keys()) if (!js.has(r)) skipped.push(r);
    } else for (const [r, d] of raw) out.set(r, d);
    for (const [rel, d] of out) if (/\.json$/i.test(rel)) {
      const b = typeof d === 'string' ? await fsp.readFile(d) : d;
      try { const s = squeeze(new TextDecoder('utf-8', { fatal: true }).decode(b)); if (profile === 'produccion') out.set(rel, Buffer.from(s)); } catch (e) { notes.push({ severity: 'error', message: `${pack.name}: «${rel}» no se puede leer: ${e instanceof TypeError ? 'no está en UTF-8' : e.message}` }); }
    }
    // En Windows son el mismo archivo; en otros sistemas, dos. El juego solo leería uno.
    const seen = new Map();
    for (const rel of out.keys()) { const k = rel.toLowerCase(); if (seen.has(k)) notes.push({ severity: 'error', message: `${pack.name}: «${seen.get(k)}» y «${rel}» solo se distinguen en las mayúsculas. Cambia el nombre de uno.` }); else seen.set(k, rel); }
    return { ...pack, manifest, out, notes, skipped };
  }

  async function build(packs, profile) {
    if (!Object.hasOwn(PROFILES, profile)) throw new Error('Perfil desconocido');
    if (!packs.length) throw new Error('No hay ningún pack que exportar');
    await fsp.mkdir(temp, { recursive: true });
    // Restos de una exportación que se cortó
    for (const d of await fsp.readdir(temp)) if (/^exportar-[0-9a-f]{12}$/.test(d)) { const p = path.join(temp, d), st = await fsp.stat(p).catch(() => null); if (st && Date.now() - st.mtimeMs > 3600000) await fsp.rm(p, { recursive: true, force: true }).catch(() => {}); }
    const ready = [];
    for (const p of packs) ready.push(await prepare(p, profile));
    // Los nombres de carpeta dentro del paquete no se pueden repetir
    const used = new Set();
    for (const p of ready) { let n = p.name; while (used.has(n.toLowerCase())) n += ' ' + p.kind; used.add(n.toLowerCase()); p.folder = n; }
    const problems = [...ready.flatMap((p) => p.notes), ...checkManifests(ready.map((p) => { const s = new Set([...p.out.keys(), ...p.files]); return { name: p.name, manifest: p.manifest, has: (r) => s.has(r) }; }))];
    return { packs: ready, problems, bad: problems.some((p) => p.severity === 'error'), files: ready.reduce((a, p) => a + p.out.size, 0), skipped: ready.reduce((a, p) => a + p.skipped.length, 0) };
  }

  /** Escribe un ZIP junto a su destino, lo vuelve a abrir, compara cada archivo y solo entonces lo pone en su sitio. */
  async function zipTo(dest, entries) {
    const tmp = dest + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
    try {
      const sums = await writeZip(tmp, entries), f = await fsp.open(tmp, 'r');
      try {
        const size = (await f.stat()).size, src = { size, read: async (o, n) => { const b = Buffer.alloc(n); await f.read(b, 0, n, o); return b; } }, dir = await readZipDirectory(src);
        let n = 0;
        await extractZip(src, () => true, async () => { n++; });
        if (n !== entries.length || dir.entries.some((e) => sums.get(e.name) !== e.crc)) throw new Error('El paquete no se escribió bien');
      } finally { await f.close(); }
      await fsp.rename(tmp, dest);
      return (await fsp.stat(dest)).size;
    } finally { await fsp.rm(tmp, { force: true }).catch(() => {}); }
  }
  const entriesOf = (p, prefix) => [...p.out].sort(([a], [b]) => (a < b ? -1 : 1)).map(([rel, d]) => ({ name: prefix + rel, data: typeof d === 'string' ? () => fsp.readFile(d) : d }));

  /** Un .mcaddon con todos los packs. */
  const addon = (b, dest) => zipTo(dest, b.packs.flatMap((p) => entriesOf(p, p.folder + '/')));
  /** Un .mcpack por pack, en una carpeta. */
  async function mcpacks(b, dir) {
    const out = [];
    for (const p of b.packs) { const f = path.join(dir, p.folder + '.mcpack'); out.push({ path: f, bytes: await zipTo(f, entriesOf(p, '')) }); }
    return out;
  }

  /** Copia un mundo entero. Si el juego lo tiene abierto, falla aquí y no se toca nada. */
  async function copyWorld(world, label) {
    const name = (label || path.basename(world)).replace(/[<>:"/\\|?*\0-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0, 60) + '~' + crypto.createHash('sha1').update(world.toLowerCase()).digest('hex').slice(0, 6), dest = path.join(copies, name, stamp());
    // LevelDB mantiene este archivo bloqueado mientras el mundo está abierto
    const lock = path.join(world, 'db', 'LOCK');
    if (exists(lock)) { try { await (await fsp.open(lock, 'r+')).close(); } catch { throw new Error('El mundo está abierto. Sal de él (o para el servidor) y vuelve a intentarlo.'); } }
    try { await fsp.cp(world, dest, { recursive: true, errorOnExist: true, force: false }); } catch (e) {
      await fsp.rm(dest, { recursive: true, force: true }).catch(() => {});
      throw new Error(['EBUSY', 'EPERM', 'EACCES'].includes(e.code) ? 'El mundo está abierto. Sal de él (o para el servidor) y vuelve a intentarlo.' : 'No se pudo copiar el mundo, así que no se ha tocado: ' + e.message);
    }
    const old = (await fsp.readdir(path.join(copies, name))).filter((d) => /^\d{4}(-\d\d){5}$/.test(d)).sort().slice(0, -KEEP);
    for (const d of old) await fsp.rm(path.join(copies, name, d), { recursive: true, force: true }).catch(() => {});
    return dest;
  }

  /** Instala los packs dentro de un mundo y los activa. */
  async function install(b, world, label) {
    if (b.packs.some((p) => !['BP', 'RP'].includes(p.kind))) b = { ...b, packs: b.packs.filter((p) => ['BP', 'RP'].includes(p.kind)) };
    const isNew = !exists(world), copy = isNew ? null : await copyWorld(world, label), jobs = [];
    try {
      for (const p of b.packs) {
        const base = path.join(world, p.kind === 'BP' ? 'behavior_packs' : 'resource_packs'), id = p.manifest.header.uuid.toLowerCase(), stage = path.join(base, '.funis-' + crypto.randomBytes(4).toString('hex'));
        const job = { p, base, stage, old: [] };
        jobs.push(job);
        for (const d of await fsp.readdir(base).catch(() => [])) { const m = tryJsonc(text(await fsp.readFile(path.join(base, d, 'manifest.json')).catch(() => ''))); if (m?.header?.uuid?.toLowerCase?.() === id) job.old.push(path.join(base, d)); }
        for (const [rel, d] of p.out) { const f = path.join(stage, rel); await fsp.mkdir(path.dirname(f), { recursive: true }); if (typeof d === 'string') await fsp.copyFile(d, f); else await fsp.writeFile(f, d); }
      }
    } catch (e) { for (const j of jobs) await fsp.rm(j.stage, { recursive: true, force: true }).catch(() => {}); throw e; }
    try {
      for (const j of jobs) {
        for (const d of j.old) await fsp.rm(d, { recursive: true, force: true });
        let name = j.p.folder, i = 2;
        while (exists(path.join(j.base, name))) name = `${j.p.folder} ${i++}`;
        await fsp.rename(j.stage, path.join(j.base, name));
      }
      for (const [kind, f] of [['BP', 'world_behavior_packs.json'], ['RP', 'world_resource_packs.json']]) {
        let list = tryJsonc(text(await fsp.readFile(path.join(world, f)).catch(() => '')));
        const mine = b.packs.filter((p) => p.kind === kind);
        if (!mine.length) continue;
        for (const p of mine) list = activate(list, p.manifest.header.uuid, p.manifest.header.version);
        const tmp = path.join(world, f + '.tmp');
        await fsp.writeFile(tmp, JSON.stringify(list, null, 2));
        await fsp.rename(tmp, path.join(world, f));
      }
    } catch (e) { throw new Error(`No se terminó de instalar: ${e.message}. ${copy ? `Tienes el mundo como estaba en «${copy}».` : ''}`); } finally { for (const j of jobs) await fsp.rm(j.stage, { recursive: true, force: true }).catch(() => {}); }
    return { path: world, copy };
  }

  /** Mundo que usa un servidor dedicado. */
  async function serverWorld(dir) {
    if (!exists(path.join(dir, 'server.properties'))) throw new Error('Esa carpeta no es de un servidor dedicado: falta «server.properties»');
    const name = /^\s*level-name\s*=\s*(.+?)\s*$/m.exec(await fsp.readFile(path.join(dir, 'server.properties'), 'utf8'))?.[1] ?? 'Bedrock level';
    if (!safeEntryName(name) || name.includes('/')) throw new Error('El nombre del mundo del servidor no es válido');
    return path.join(dir, 'worlds', name);
  }

  return { build, addon, mcpacks, install, serverWorld };
}
