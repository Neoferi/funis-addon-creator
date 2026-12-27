/** Abre y cierra muchas veces vistas 3D, partículas y pestañas: la memoria y los lienzos 3D tienen que volver a su sitio. */
import fs from 'node:fs'; import { start, sandbox } from './lib.mjs'; import { synthetic } from '../sintetico.js'; import path from 'node:path';
const TURNS = +(process.argv[2] ?? 14), box = sandbox('memoria'); let bad = 0; const ok = (c, m) => { console.log((c ? 'ok    ' : 'FALLO ') + m); if (!c) bad++; };
const { BP, RP } = await synthetic(24); for (const [dir, files] of [[box.bp, BP], [box.rp, RP]]) for (const [f, d] of files) { fs.mkdirSync(path.dirname(dir + f), { recursive: true }); fs.writeFileSync(dir + f, d); }
const t = await start('memoria', { users: box.users }), { app, w } = t, cdp = await w.context().newCDPSession(w);
await cdp.send('Performance.enable');
await w.evaluate(() => {
  // Cada lienzo 3D que se crea, sin impedir que se libere
  const made = window.__gl = [], real = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (k, ...a) { const c = real.call(this, k, ...a); if (c && /webgl/.test(k) && !made.some((x) => x.deref() === c)) { made.push(new WeakRef(c)); window.__made = (window.__made ?? 0) + 1; } return c; };
  window.__long = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] });
});
await t.open('Demo');
const file = async (q, sel) => { await w.keyboard.press('Control+p'); await w.fill('dialog input', q); await w.locator('dialog .pick button').first().waitFor(); await w.waitForTimeout(60); await w.locator('dialog .pick button').first().click(); if (sel) await w.locator(sel).first().waitFor(); /* waitForSelector guardaría el elemento y parecería una fuga */ await w.waitForTimeout(150); };
const closeAll = async () => { for (let i = 0; i < 40 && await w.locator('.tab').count(); i++) { await w.keyboard.press('Control+w'); await w.waitForTimeout(40); } };
const measure = async () => {
  for (let i = 0; i < 3; i++) { await cdp.send('HeapProfiler.collectGarbage'); await w.waitForTimeout(120); }
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
  return { MB: +(m.JSHeapUsedSize / 2 ** 20).toFixed(1), nodos: m.Nodes, oyentes: m.JSEventListeners, lienzos: await w.evaluate(() => window.__gl.filter((r) => { const c = r.deref(); return c && !c.isContextLost(); }).length), creados: await w.evaluate(() => window.__made ?? 0), pestañas: await w.locator('.tab').count() };
};
/** Una vuelta: modelo, pintar, partícula, textura, texto y cerrar todo. */
const turn = async (i) => {
  await file(`ser_${i % 8}.geo`, 'canvas.view3d:visible'); await w.click('.modes .tool:has-text("Pintar")'); await w.waitForTimeout(120); await w.click('.modes .tool:has-text("Animar")'); await w.waitForTimeout(120); await w.click('.modes .tool:has-text("Modelar")');
  await file(`polvo_${i % 3}.json`, '.particlebox canvas.view3d'); await w.waitForTimeout(250); await file(`ser_${i % 8}.png`, 'canvas.pixels:visible'); await file(`entities ser_${i % 8}.json`, '.monaco-editor:visible'); await closeAll();
};
await file('ser_1.geo', 'canvas.view3d:visible'); await w.waitForTimeout(500); const open = await w.locator('.tab').count(); await w.keyboard.press('Control+w'); await w.waitForTimeout(600); ok(open === 3 && await w.locator('.tab').count() === 0, `al cerrar un modelo se cierran la textura y las animaciones que abrió (${open} → ${await w.locator('.tab').count()})`);
for (let i = 0; i < 4; i++) await turn(i); // las primeras vueltas cargan código que se queda
const a = await measure(); await w.evaluate(() => { window.__long = []; });
const half = Math.ceil(TURNS / 2); for (let i = 0; i < half; i++) await turn(i); const b = await measure(); for (let i = half; i < TURNS; i++) await turn(i); const c = await measure();
const long = await w.evaluate(() => window.__long);
console.log(JSON.stringify({ antes: a, mitad: b, despues: c, bloqueos: { cuantos: long.length, peor: Math.max(0, ...long) } }));
ok(c.creados - a.creados >= TURNS, `se crearon ${c.creados - a.creados} vistas 3D en ${TURNS} vueltas`); ok(c.lienzos <= 1, `al cerrar no quedan lienzos 3D vivos (${c.lienzos})`);
ok(c.pestañas === 0, 'no quedan pestañas'); const grow = (k) => (c[k] - b[k]) / (TURNS - half);
ok(grow('MB') < 0.6, `la memoria no crece con cada vuelta (${grow('MB').toFixed(2)} MB por vuelta)`); ok(grow('nodos') < 40, `ni los elementos de la página (${grow('nodos').toFixed(0)} por vuelta)`); ok(grow('oyentes') < 15, `ni los avisos registrados (${grow('oyentes').toFixed(0)} por vuelta)`);
ok(Math.max(0, ...long) < 700, `la ventana nunca se queda parada mucho rato (${Math.max(0, ...long)} ms)`);
ok(!t.errors.length, 'sin errores internos ' + t.errors.slice(0, 3).join(' | ')); const e = await t.toasts(); ok(!e.length, 'sin avisos de error ' + e.join(' | '));
console.log(bad ? bad + ' fallos' : 'Todo bien'); await app.evaluate(({ app: x }) => x.exit(0)).catch(() => {}); fs.rmSync(box.users, { recursive: true, force: true, maxRetries: 5 }); process.exit(bad ? 1 : 0);
