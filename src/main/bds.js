/**
 * Servidor dedicado de pruebas.
 *
 * - Trabaja en una copia propia del servidor: la carpeta del usuario solo se lee, y sus mundos ni se copian.
 * - El mundo es nuevo en cada prueba y se borra al terminar.
 * - Solo cierra el proceso que abrió él mismo.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import dgram from 'node:dgram';
import { spawn } from 'node:child_process';
import { levelDat, properties, helperPack, parseConsole, report } from '../shared/servertest.js';
import { tryJsonc } from '../shared/jsonc.js';
import { activate } from '../shared/build.js';

const EXE = 'bedrock_server.exe', NEED = ['behavior_packs', 'resource_packs', 'definitions'], TAKE = [EXE, ...NEED, 'config', 'data', 'packetlimitconfig.json', 'profanity_filter.wlist'], WORLD = 'prueba', MAX_LOG = 20000;
const START = 90000, STOP = 15000;
/** Dos puertos UDP libres que da el sistema. */
async function ports() {
  const open = () => new Promise((ok, bad) => { const k = dgram.createSocket('udp4'); k.once('error', bad); k.bind(0, '0.0.0.0', () => ok(k)); }), a = await open(), b = await open(), out = [a.address().port, b.address().port];
  await Promise.all([a, b].map((k) => new Promise((ok) => k.close(ok))));
  return out;
}
/** @param {{root:string, exporter:object, launch?:(exe:string,cwd:string)=>import('node:child_process').ChildProcess, times?:object}} o */
export function createServerTester({ root, exporter, launch, times = {} }) {
  const home = path.join(root, 'servidor'), copy = path.join(home, 'copia'), mark = path.join(home, 'copia.json');
  let busy = false, child = null;
  async function check(dir) {
    if (!dir) throw new Error('El usuario no ha indicado la carpeta del servidor dedicado. Puede hacerlo en el botón Claude de la aplicación.');
    for (const f of [EXE, ...NEED]) if (!fs.existsSync(path.join(dir, f))) throw new Error(`Esa carpeta no es un servidor dedicado de Minecraft para Windows: falta «${f}»`);
  }
  const sign = async (dir) => { const st = await fsp.stat(path.join(dir, EXE)); return `${path.resolve(dir).toLowerCase()}|${st.size}|${Math.round(st.mtimeMs)}`; };
  async function prepare(dir) {
    const sum = await sign(dir);
    if (tryJsonc(await fsp.readFile(mark, 'utf8').catch(() => ''))?.sum === sum && fs.existsSync(path.join(copy, EXE))) return;
    await fsp.rm(mark, { force: true }); await fsp.rm(copy, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); await fsp.mkdir(copy, { recursive: true });
    for (const n of await fsp.readdir(dir)) if (TAKE.includes(n) || /\.dll$/i.test(n)) await fsp.cp(path.join(dir, n), path.join(copy, n), { recursive: true });
    await fsp.writeFile(mark, JSON.stringify({ sum }));
  }
  const wipe = () => fsp.rm(path.join(copy, 'worlds'), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  async function run(dir, packs, plan, { experiments = [], difficulty }) {
    if (busy) throw new Error('Ya hay una prueba en marcha en el servidor: espera a que termine');
    busy = true;
    const t0 = Date.now(), lines = []; let rest = '', wake = () => {}, exit = null;
    try {
      await check(dir);
      const b = await exporter.build(packs, 'desarrollo');
      if (b.bad) throw new Error('El addon tiene errores que impiden probarlo:\n' + b.problems.filter((p) => p.severity === 'error').slice(0, 10).map((p) => '- ' + p.message).join('\n'));
      await prepare(dir); await wipe();
      const world = path.join(copy, 'worlds', WORLD), [port, port6] = await ports();
      await exporter.install(b, world);
      const ids = [crypto.randomUUID(), crypto.randomUUID()], mine = path.join(world, 'behavior_packs', 'funis_medidor'), list = path.join(world, 'world_behavior_packs.json');
      for (const [rel, d] of helperPack(plan, ids)) { const f = path.join(mine, rel); await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp.writeFile(f, d); }
      await fsp.writeFile(list, JSON.stringify(activate(tryJsonc(await fsp.readFile(list, 'utf8').catch(() => '[]')), ids[0], [1, 0, 0]), null, 2));
      await fsp.writeFile(path.join(world, 'levelname.txt'), WORLD); await fsp.writeFile(path.join(world, 'level.dat'), levelDat({ name: WORLD, experiments: ['gametest', ...experiments] }));
      await fsp.writeFile(path.join(copy, 'server.properties'), properties({ port, port6, world: WORLD, difficulty })); await fsp.writeFile(path.join(copy, 'allowlist.json'), '[]'); await fsp.writeFile(path.join(copy, 'permissions.json'), '[]');
      child = (launch ?? ((exe, cwd) => spawn(exe, [], { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: { SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP, USERPROFILE: process.env.USERPROFILE, APPDATA: process.env.APPDATA, LOCALAPPDATA: process.env.LOCALAPPDATA } })))(path.join(copy, EXE), copy);
      const me = child; let gone = null;
      me.once('exit', (code) => { gone = { code }; wake(); }); me.once('error', (e) => { gone = { error: e }; wake(); }); me.stdin.on('error', () => {});
      const eat = (d) => { rest += d.toString('utf8'); const l = rest.split(/\r?\n/); rest = l.pop().slice(-20000); lines.push(...l); if (lines.length > MAX_LOG) lines.splice(MAX_LOG / 2, lines.length - MAX_LOG); wake(); };
      me.stdout.on('data', eat); me.stderr.on('data', eat);
      const until = (ok, ms) => new Promise((done) => { const end = setTimeout(() => { wake = () => {}; done(false); }, ms); wake = () => { if (ok() || gone) { clearTimeout(end); wake = () => {}; done(ok()); } }; wake(); });
      const started = await until(() => lines.some((l) => /Server started\./.test(l)), times.start ?? START);
      if (started) await until(() => lines.some((l) => l.includes('"kind":"done"')), (plan.seconds + 60 + (plan.steps ?? []).reduce((t, x) => t + (x.seconds ?? 0) + 1, 0)) * 1000 * (times.scale ?? 1));
      if (!gone) { me.stdin.write('stop\n'); await until(() => false, times.stop ?? STOP); if (!gone) { exit = 'forced'; me.kill(); await until(() => false, 5000); } }
      if (gone?.error) throw new Error('Windows no pudo abrir el servidor: ' + gone.error.message);
      const c = parseConsole(lines), text = report(plan, c, { seconds: (Date.now() - t0) / 1000, exit });
      return c.started ? text : `${text}\nÚltimas líneas:\n${lines.slice(-15).join('\n')}`;
    } finally { if (child && child.exitCode === null) child.kill(); child = null; await wipe().catch(() => {}); busy = false; }
  }
  return { check, run, stop() { if (child && child.exitCode === null) child.kill(); } };
}
