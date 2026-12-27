/**
 * Mide las tareas pesadas con un addon artificial, sin abrir ventanas.
 *
 *   npm run bench                 addon de unas 400 piezas
 *   npm run bench -- 200          200 criaturas (unos 3000 archivos)
 *   npm run bench -- 24 --json    solo los datos, para comparar dos versiones
 *
 * «Bloqueo» es lo máximo que el hilo principal estuvo sin atender a la ventana durante cada tarea.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { synthetic, onDisk, startWorker } from '../test/sintetico.js';
import { createExporter } from '../src/main/export.js';
import * as P from '../src/main/packs.js';

const args = process.argv.slice(2), only = args.includes('--json'), n = Math.min(2000, Math.max(1, parseInt(args.find((a) => /^\d+$/.test(a)) ?? '24', 10)));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'funis-bench-')), rows = [];
/** Repite una tarea y se queda con el tiempo del medio. */
async function measure(name, times, fn) {
  const h = monitorEventLoopDelay({ resolution: 5 }), all = [];
  let last;
  h.enable();
  for (let i = 0; i < times; i++) { const t = performance.now(); last = await fn(i); all.push(performance.now() - t); }
  h.disable();
  rows.push({ tarea: name, ms: +all.sort((a, b) => a - b)[all.length >> 1].toFixed(1), peor: +all.at(-1).toFixed(1), bloqueo: +(h.max / 1e6).toFixed(0) });
  return last;
}
try {
  const com = path.join(tmp, 'Users', 'u', 'games', 'com.mojang'), addon = await synthetic(n);
  for (const [k, dir] of [['BP', 'development_behavior_packs'], ['RP', 'development_resource_packs']]) onDisk(path.join(com, dir), { [k]: addon[k] });
  P.configurePacks({ usersDir: path.join(tmp, 'Users'), backupDir: path.join(tmp, 'copias') });
  const { projects: [pr] } = await measure('Buscar proyectos', 5, () => P.scanPacks());
  const ids = [pr.bp.id, pr.rp.id], lists = await measure('Listar archivos', 5, () => Promise.all(ids.map((i) => P.listFiles(i))));
  const packs = ids.map((id, i) => ({ id, root: P.packById(id).path, kind: P.packById(id).kind, files: lists[i].files })), total = packs.reduce((a, p) => a + p.files.length, 0), w = await startWorker();
  await measure('Indexar todo', 5, () => w.call('open', { packs }));
  await measure('Buscar un texto', 5, () => w.call('search', { packs, query: 'ser_1', limit: 500 }));
  await measure('¿Dónde se usa?', 5, () => w.call('uses', { packs, names: [{ list: 'geometry', name: 'geometry.ser_1', id: ids[1], rel: 'models/entity/ser_1.geo.json' }] }));
  const r = await measure('Revisar sobrantes y cadenas', 5, () => w.call('review', { packs }));
  const rel = 'entities/ser_1.json';
  await measure('Guardar un archivo', 15, async (i) => { const { data, mtime } = await P.readFile(ids[0], rel); const res = await P.writeFile(ids[0], rel, Buffer.concat([data, Buffer.from(i % 2 ? '\n' : ' ')]), mtime); if (!res.mtime) throw new Error('No se guardó'); });
  await measure('Actualizar el índice al guardar', 15, () => w.call('change', { id: ids[0], rels: [rel], files: packs[0].files }));
  await w.stop();
  const exe = path.resolve('node_modules/@esbuild/win32-x64/esbuild.exe'), sizes = {};
  if (fs.existsSync(exe)) {
    const x = createExporter({ exe, sha: null, temp: path.join(tmp, 'temp'), copies: path.join(tmp, 'mundos') }), list = packs.map((p) => ({ name: path.basename(p.root), kind: p.kind, path: p.root, files: p.files }));
    for (const profile of ['desarrollo', 'produccion']) sizes[profile] = await measure(`Exportar .mcaddon (${profile})`, 3, async () => { const b = await x.build(list, profile); if (b.bad) throw new Error(JSON.stringify(b.problems)); return x.addon(b, path.join(tmp, profile + '.mcaddon')); });
  }
  const out = { equipo: `${os.cpus()[0].model.trim()} · ${os.cpus().length} hilos · ${Math.round(os.totalmem() / 2 ** 30)} GB`, criaturas: n, archivos: total, sobrantes: r.orphans.length, tareas: rows, tamaños: sizes };
  if (only) console.log(JSON.stringify(out, null, 2)); else {
    console.log(`${out.equipo}\n${total} archivos (${n} criaturas) · ${r.orphans.length} sobrantes plantados\n`);
    console.table(rows.map(({ tarea, ms, peor, bloqueo }) => ({ Tarea: tarea, 'Normal (ms)': ms, 'Peor (ms)': peor, 'Bloqueo (ms)': bloqueo })));
    for (const [k, v] of Object.entries(sizes)) console.log(`${k}: ${(v / 1024).toFixed(0)} KB`);
  }
} finally { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); }
