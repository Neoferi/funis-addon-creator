/**
 * Versiones nuevas del programa, desde las publicaciones de GitHub.
 *
 * Nada se cambia con el programa abierto: aquí solo se descarga, se comprueba y se deja en «.nuevo».
 * El cambio lo hace Mantenimiento.exe cuando el programa se cierra, y vuelve atrás si la nueva no arranca.
 *
 * Qué se comprueba: tamaño y SHA-256 que publica GitHub, que dentro esté todo, que el .exe sea de la
 * versión anunciada y su firma. Si la copia actual está firmada, la nueva tiene que estarlo por el mismo autor.
 */
import crypto from 'node:crypto';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { extractZip } from './archive.js';
import { compare } from '../shared/apiversion.js';

export const REPO = 'Neoferi/funis-addon-creator';
const EXE = 'Funis Addon Creator.exe', MAINT = 'Mantenimiento.exe', LIST = 'archivos.txt', NEW = '.nuevo', MAX = 600 * 1024 * 1024, KEEP = 3;
const ZIP = /^Funis-Addon-Creator-\d+\.\d+\.\d+-windows\.zip$/, HOSTS = /^(github\.com|([a-z0-9-]+\.)*githubusercontent\.com)$/;

/** Firma y versión de un .exe, según Windows. La ruta va por variable de entorno, nunca dentro de la orden. */
export function inspect(file) {
  const cmd = '$ErrorActionPreference="Stop";[Console]::OutputEncoding=[Text.Encoding]::UTF8;Import-Module "$PSHOME\\Modules\\Microsoft.PowerShell.Security";$s=Get-AuthenticodeSignature -LiteralPath $env:FAC_FILE;@{status=[string]$s.Status;subject=[string]$s.SignerCertificate.Subject;version=[string](Get-Item -LiteralPath $env:FAC_FILE).VersionInfo.ProductVersion}|ConvertTo-Json -Compress';
  return new Promise((resolve, reject) => {
    execFile(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32\\WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', cmd], { env: { ...process.env, FAC_FILE: file }, windowsHide: true, timeout: 60000 }, (e, out) => {
      try { if (e) throw e; resolve(JSON.parse(out)); } catch { reject(new Error('Windows no pudo comprobar la firma del programa')); }
    });
  });
}

/** Decide si la versión nueva es de fiar. @returns {'' | string} motivo por el que no */
export function distrust(mine, next, version) {
  if (next.version.replace(/^(\d+\.\d+\.\d+)\.0$/, '$1') !== version) return 'El programa descargado no es de la versión anunciada';
  if (mine.status === 'Valid' ? next.status !== 'Valid' || next.subject !== mine.subject : !['Valid', 'NotSigned'].includes(next.status)) return 'La firma de la versión nueva no es del mismo autor. No se ha instalado.';
  return '';
}

/** fs: el de verdad (original-fs), porque el de Electron trata los .asar como carpetas. */
export function createAppUpdate({ fetch, fs, version, appDir, dataDir, look = inspect }) {
  const fsp = fs.promises, stage = path.join(appDir, NEW), temp = path.join(dataDir, 'temp'), saved = path.join(dataDir, 'antes-de-actualizar');
  let found = null, ready = null;

  /** Se puede actualizar solo si se escribe en la carpeta del programa y está el que hace el cambio. */
  async function possible() {
    try {
      await fsp.access(path.join(appDir, MAINT)); await fsp.access(path.join(appDir, LIST));
      const t = path.join(appDir, '.w' + process.pid); await fsp.writeFile(t, ''); await fsp.rm(t);
      return true;
    } catch { return false; }
  }

  async function check() {
    let res;
    try { res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { 'User-Agent': 'bedrock-addon-editor', Accept: 'application/vnd.github+json' }, credentials: 'omit', signal: AbortSignal.timeout(20000) }); } catch { throw new Error('No hay conexión con github.com'); }
    if (!res.ok) throw new Error('GitHub no respondió bien: ' + res.status);
    const r = await res.json(), v = /^v?(\d+\.\d+\.\d+)$/.exec(r.tag_name ?? '')?.[1];
    found = null;
    if (!v || r.draft || r.prerelease || compare(v, version) <= 0) return { current: version, version: null };
    const a = (r.assets ?? []).find((x) => ZIP.test(x.name) && x.name.includes(`-${v}-`)), sha = /^sha256:([0-9a-f]{64})$/.exec(a?.digest ?? '')?.[1];
    if (a && sha && a.size > 0 && a.size <= MAX) found = { version: v, url: a.browser_download_url, size: a.size, sha };
    return { current: version, version: v, notes: String(r.body ?? '').slice(0, 6000), size: a?.size ?? 0, auto: !!found && await possible() };
  }

  /** Descarga y comprueba. Al terminar, la versión nueva espera en «.nuevo». */
  async function download(onProgress = () => {}) {
    if (!found) throw new Error('Primero busca si hay una versión nueva');
    if (!await possible()) throw new Error('No se puede escribir en la carpeta del programa');
    const want = found, file = path.join(temp, 'version-nueva.zip');
    ready = null;
    await fsp.mkdir(temp, { recursive: true });
    try {
      if (new URL(want.url).protocol !== 'https:' || new URL(want.url).hostname !== 'github.com') throw new Error('Dirección de descarga no permitida');
      const res = await fetch(want.url, { headers: { 'User-Agent': 'bedrock-addon-editor' }, credentials: 'omit', signal: AbortSignal.timeout(30 * 60000) });
      if (!res.ok || (res.url && !HOSTS.test(new URL(res.url).hostname))) throw new Error('GitHub no respondió bien: ' + res.status);
      const hash = crypto.createHash('sha256'), out = await fsp.open(file, 'w');
      let n = 0;
      try { for await (const c of res.body) { n += c.length; if (n > want.size) throw new Error('La descarga no tiene el tamaño anunciado'); hash.update(c); await out.write(c); onProgress('Descargando…', (n / want.size) * 0.7); } } finally { await out.close(); }
      if (n !== want.size || hash.digest('hex') !== want.sha) throw new Error('La descarga llegó dañada. Vuelve a intentarlo.');
      await fsp.rm(stage, { recursive: true, force: true });
      const src = await fsp.open(file, 'r');
      try {
        await extractZip({ size: want.size, read: async (o, l) => { const b = Buffer.alloc(l); await src.read(b, 0, l, o); return b; } }, () => true, async (name, data) => {
          // Dentro del ZIP todo está en una carpeta con el nombre del programa
          const rel = name.split('/').slice(1).join('/');
          if (!rel || /^data(\/|$)/i.test(rel)) return;
          const to = path.join(stage, rel); await fsp.mkdir(path.dirname(to), { recursive: true }); await fsp.writeFile(to, data);
        }, (f) => onProgress('Preparando…', 0.7 + f * 0.25), { entry: MAX, total: MAX * 2 });
      } finally { await src.close(); }
      onProgress('Comprobando…', 0.96);
      const top = new Set(await fsp.readdir(stage)), list = (await fsp.readFile(path.join(stage, LIST), 'utf8').catch(() => '')).split(/\r?\n/).filter(Boolean);
      if (![EXE, MAINT, LIST].every((x) => list.includes(x)) || list.some((x) => !top.has(x))) throw new Error('La versión nueva está incompleta');
      const [mine, next, tool] = await Promise.all([look(path.join(appDir, EXE)), look(path.join(stage, EXE)), look(path.join(stage, MAINT))]), bad = distrust(mine, next, want.version) || distrust(mine, tool, want.version);
      if (bad) throw new Error(bad);
      ready = want.version;
      return { version: want.version, signed: next.status === 'Valid' };
    } catch (e) {
      await fsp.rm(stage, { recursive: true, force: true }).catch(() => {});
      throw e.name === 'TimeoutError' ? new Error('El servidor tardó demasiado en responder') : e;
    } finally { await fsp.rm(file, { force: true }).catch(() => {}); }
  }

  /** Copia los ajustes y el proyecto abierto. Si no puede, no se actualiza. packs: [nombre, carpeta][] */
  async function backup(packs) {
    const base = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19), dir = path.join(saved, `${base}-${version}`);
    try {
      await fsp.mkdir(dir, { recursive: true });
      await fsp.copyFile(path.join(dataDir, 'settings.json'), path.join(dir, 'settings.json')).catch((e) => { if (e.code !== 'ENOENT') throw e; });
      for (const [name, from] of packs) await fsp.cp(from, path.join(dir, name), { recursive: true, errorOnExist: true, force: false });
    } catch (e) { await fsp.rm(dir, { recursive: true, force: true }).catch(() => {}); throw new Error('No se pudo guardar la copia de seguridad, así que no se actualiza: ' + e.message); }
    for (const old of (await fsp.readdir(saved)).sort().slice(0, -KEEP)) await fsp.rm(path.join(saved, old), { recursive: true, force: true }).catch(() => {});
    return dir;
  }

  /** Prepara el cambio. @returns la orden que hay que abrir justo antes de cerrar el programa */
  async function apply(packs) {
    if (!ready) throw new Error('Primero descarga la versión nueva');
    const copy = await backup(packs), tool = path.join(temp, 'actualizar.exe');
    // Se usa el de la versión instalada, copiado fuera: no puede cambiar el archivo desde el que corre
    await fsp.mkdir(temp, { recursive: true });
    await fsp.copyFile(path.join(appDir, MAINT), tool);
    return { tool, args: ['/update', '/D=' + appDir, '/pid=' + process.pid, '/ok=' + okFile, '/log=' + path.join(dataDir, 'actualizacion.log')], copy };
  }

  const okFile = path.join(dataDir, 'actualizando');
  /** La ventana ya está lista: avisa a Mantenimiento.exe de que la versión nueva funciona. */
  async function started(argv) {
    const state = argv.includes('--actualizado') ? 'ok' : argv.includes('--actualizacion-fallida') ? 'failed' : null;
    if (state) { await fsp.rm(okFile, { force: true }).catch(() => {}); setTimeout(() => fsp.rm(path.join(temp, 'actualizar.exe'), { force: true }).catch(() => {}), 15000).unref(); }
    return state;
  }
  return { check, download, apply, started };
}
