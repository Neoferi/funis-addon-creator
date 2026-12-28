/**
 * Mide arranque, memoria y tiempos con un addon artificial grande.
 * node test/ui/rendimiento.mjs [archivos=5000] [freno=1] [ligero]   freno 4: procesador cuatro veces más lento
 * No tiene aprobado ni suspenso: sirve para comparar antes y después de un cambio.
 */
import { start, sandbox } from './lib.mjs'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const TOTAL = +(process.argv[2] ?? 5000), SLOW = +(process.argv[3] ?? 1), id = `perf-${TOTAL}-${SLOW}-${process.argv[4] ?? ""}`, box = sandbox(id), js = (o) => JSON.stringify(o, null, 2);
const png = fs.readFileSync(new URL('../../assets/icon.png', import.meta.url)), N = Math.floor(TOTAL / 5), out = {};
const put = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); };
for (let i = 0; i < N; i++) {
  const n = `criatura_${i}`, ident = 'demo:' + n;
  put(`${box.bp}entities/${n}.json`, js({ format_version: '1.21.40', 'minecraft:entity': { description: { identifier: ident, is_spawnable: true, is_summonable: true }, components: { 'minecraft:health': { value: 20, max: 20 }, 'minecraft:type_family': { family: [n, 'mob'] }, 'minecraft:loot': { table: `loot_tables/${n}.json` }, 'minecraft:physics': {} }, events: { [`demo:evento_${i}`]: {} } } }));
  put(`${box.bp}loot_tables/${n}.json`, js({ pools: [{ rolls: 1, entries: [{ type: 'item', name: 'minecraft:bone', weight: 1 }] }] }));
  put(`${box.rp}entity/${n}.json`, js({ format_version: '1.10.0', 'minecraft:client_entity': { description: { identifier: ident, materials: { default: 'entity_alphatest' }, textures: { default: `textures/entity/${n}` }, geometry: { default: `geometry.${n}` }, render_controllers: ['controller.render.default'] } } }));
  put(`${box.rp}models/entity/${n}.geo.json`, js({ format_version: '1.12.0', 'minecraft:geometry': [{ description: { identifier: `geometry.${n}`, texture_width: 64, texture_height: 64 }, bones: Array.from({ length: 6 }, (_, b) => ({ name: 'hueso' + b, pivot: [0, b, 0], cubes: Array.from({ length: 4 }, (_, c) => ({ origin: [c, b, 0], size: [1, 1, 1], uv: [0, 0] })) })) }] }));
  put(`${box.rp}textures/entity/${n}.png`, i < 50 ? png : png.subarray(0, 64));
}
// Modelos grandes: huesos de 25 cubos, repartidos sin pisarse
for (const n of [300, 1000]) put(`${box.rp}models/entity/grande_${n}.geo.json`, js({ format_version: '1.12.0', 'minecraft:geometry': [{ description: { identifier: 'geometry.grande_' + n, texture_width: 256, texture_height: 256 }, bones: Array.from({ length: n / 25 }, (_, b) => ({ name: 'pieza' + b, pivot: [0, b, 0], cubes: Array.from({ length: 25 }, (_, c) => ({ origin: [(c % 5) * 3, b * 3, Math.floor(c / 5) * 3], size: [2, 2, 2], uv: [(c * 8) % 240, (b * 4) % 240] })) })) }] }));
const t0 = performance.now(), t = await start(id, { users: box.users }), { app, w } = t, since = (x) => Math.round(performance.now() - x);
out['arranque ms'] = since(t0);
if (SLOW > 1) await (await w.context().newCDPSession(w)).send('Emulation.setCPUThrottlingRate', { rate: SLOW });
const ram = async (k) => { await w.waitForTimeout(1500); const m = await app.evaluate(({ app: a }) => a.getAppMetrics().map((p) => [p.type, Math.round((p.memory.privateBytes ?? p.memory.workingSetSize) / 1024)])); out['RAM ' + k] = m.reduce((a, [, v]) => a + v, 0) + ' MB (' + m.map(([a, v]) => a + ' ' + v).join(', ') + ')'; };
if (process.argv[4] === 'ligero') await w.locator('.status button', { hasText: 'Modo ligero' }).click();
await ram('inicio');
await w.evaluate(() => { window.__long = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long = Math.max(window.__long, Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] }); window.__idx = 0; window.funis.on?.('index', () => { window.__idx = performance.now(); }); });
const stall = async (k) => { out['bloqueo máx. ' + k + ' ms'] = await w.evaluate(() => { const v = window.__long; window.__long = 0; return v; }); };
let a = performance.now(); await t.open('Demo'); out['abrir proyecto ms'] = since(a) - 700; await w.waitForTimeout(1500); await stall('abrir'); await ram('proyecto');
const file = async (q) => { await w.keyboard.press('Control+p'); await w.fill('dialog input', q); await w.waitForTimeout(100); await w.locator('dialog .pick button').first().click(); };
a = performance.now(); await file('criatura_7.geo'); await w.waitForSelector('canvas.view3d', { timeout: 40000 }); out['abrir modelo 3D ms'] = since(a); await ram('modelo 3D');
await file('entities criatura_3.json'); await w.waitForTimeout(1200); await stall('visores');
// Guardar un archivo: hasta que la ventana recibe el índice nuevo
await w.locator('.monaco-editor').first().click(); await w.keyboard.press('Control+End'); await w.keyboard.type(' '); await w.waitForTimeout(500); await w.evaluate(() => { window.__long = 0; });
a = performance.now(); await w.keyboard.press('Control+s'); await w.waitForFunction(() => !document.querySelector('.tab .mod')); out['guardar ms'] = since(a); await w.waitForTimeout(1500); await stall('guardar');
// Se mide dentro de la ventana: desde fuera solo se mira cada medio segundo
await w.evaluate(() => { window.__rev = 0; const t = performance.now(), look = () => { if (document.querySelector('.panel:not([hidden]) .sum')) window.__rev = Math.round(performance.now() - t); else setTimeout(look, 5); }; look(); });
await w.click('.rail [data-p=problems]'); await w.waitForFunction(() => window.__rev, null, { timeout: 70000 }).then(async () => { out['revisar todo ms'] = await w.evaluate(() => window.__rev); }, () => { out['revisar todo ms'] = 'más de 70 s'; });
await stall('revisar');
for (const n of [300, 1000]) {
  await w.evaluate(() => { window.__long = 0; }); a = performance.now(); await file(`grande_${n}.geo`); await w.waitForFunction((x) => [...document.querySelectorAll('.outliner .obj')].some((e) => e.offsetParent && e.textContent.includes('pieza' + x)), n / 25 - 1, { timeout: 40000 }); out[`abrir modelo de ${n} cubos ms`] = since(a); await w.waitForTimeout(1200); await stall('modelo ' + n);
  await w.locator('.outliner:visible .obj', { hasText: 'pieza3' }).first().click(); await w.waitForTimeout(400); await w.evaluate(() => { window.__long = 0; });
  a = performance.now(); for (let i = 0; i < 5; i++) await w.keyboard.press('Control+d'); out[`duplicar 5 huesos, ${n} cubos ms`] = since(a); await w.waitForTimeout(500); await stall('editar ' + n);
} await ram('final');
console.log(js({ equipo: `${os.cpus()[0].model.trim()} · ${os.cpus().length} hilos · ${Math.round(os.totalmem() / 2 ** 30)} GB`, archivos: N * 5, freno: SLOW, ligero: process.argv[4] === 'ligero', ...out, errores: t.errors.slice(0, 5) }));
await app.evaluate(({ app: x }) => x.exit(0)).catch(() => {}); fs.rmSync(box.users, { recursive: true, force: true });
