/**
 * Sesión larga: trabaja como una persona (y como Claude) durante horas y vigila la memoria de todo el programa.
 * node test/ui/sesion.mjs [minutos=120]   Aprobado: la segunda mitad no gasta más de un 10 % que la primera.
 */
import fs from 'node:fs'; import path from 'node:path'; import { start, sandbox, mcp, S } from './lib.mjs'; import { synthetic } from '../sintetico.js';
const MIN = +(process.argv[2] ?? 120), box = sandbox('sesion'); let bad = 0; const ok = (c, m) => { console.log((c ? 'ok    ' : 'FALLO ') + m); if (!c) bad++; };
const { BP, RP } = await synthetic(60); for (const [dir, files] of [[box.bp, BP], [box.rp, RP]]) for (const [f, d] of files) { fs.mkdirSync(path.dirname(dir + f), { recursive: true }); fs.writeFileSync(dir + f, d); }
const t = await start('sesion', { users: box.users, claude: 47391 }), { app, w } = t, claude = mcp(47391), cdp = await w.context().newCDPSession(w), wait = (n) => w.waitForTimeout(n);
await cdp.send('Performance.enable'); await t.open('Demo');
await w.evaluate(() => { window.__worst = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__worst = Math.max(window.__worst, e.duration); }).observe({ entryTypes: ['longtask'] }); });
const file = async (q, sel) => { await w.keyboard.press('Control+p'); await w.fill('dialog input', q); await w.locator('dialog .pick button').first().waitFor(); await wait(80); await w.locator('dialog .pick button').first().click(); await w.locator(sel).first().waitFor(); await wait(300); };
const closeAll = async () => { for (let i = 0; i < 40 && await w.locator('.tab').count(); i++) { await w.keyboard.press('Control+w'); await wait(60); const no = w.locator('dialog button', { hasText: /No guardar|Descartar/ }); if (await no.count()) await no.first().click(); } };
const measure = async () => {
  for (let i = 0; i < 2; i++) { await cdp.send('HeapProfiler.collectGarbage'); await wait(150); }
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value])), l = await app.evaluate(({ app: a }) => a.getAppMetrics().map((p) => [p.type, p.memory.privateBytes ?? p.memory.workingSetSize]));
  return { total: Math.round(l.reduce((a, x) => a + x[1], 0) / 1024), main: Math.round(l.find((x) => x[0] === 'Browser')[1] / 1024), js: Math.round(m.JSHeapUsedSize / 2 ** 20), nodos: m.Nodes, oyentes: m.JSEventListeners };
};
const steps = [
  async (i) => { await file(`ser_${i % 20}.geo`, 'canvas.view3d:visible'); for (const m of ['Pintar', 'Animar', 'Modelar']) { await w.click(`.modes .tool:has-text("${m}")`); await wait(200); } },
  async (i) => { await file(`entities ser_${i % 20}.json`, '.monaco-editor:visible'); await w.locator('.monaco-editor:visible').first().click(); await w.keyboard.press('Control+End'); await w.keyboard.type(' '); await w.keyboard.press('Control+s'); await wait(400); await w.keyboard.press('Control+z'); await w.keyboard.press('Control+s'); await wait(300); },
  async (i) => { await file(`polvo_${i % 3}.json`, '.particlebox canvas.view3d'); await wait(900); }, async (i) => { await file(`ser_${i % 20}.png`, 'canvas.pixels:visible'); }, closeAll,
  async (i) => { const r = await claude('write_file', { pack: 'BP', path: 'functions/sesion.mcfunction', content: `say ${i}\n`, overwrite: true }); if (r.error) throw new Error(r.text); },
  async (i) => { const r = await claude('render_model', { model: `models/entity/ser_${i % 20}.geo.json` }); if (r.error) throw new Error(r.text); }, async () => { const r = await claude('check_project'); if (r.error) throw new Error(r.text); }, async (i) => { await claude('search', { query: `ser_${i % 20}` }); },
];
const t0 = Date.now(), end = t0 + MIN * 60000, list = []; let i = 0, next = t0 + Math.min(3, MIN / 10) * 60000; // los primeros minutos cargan código que se queda
while (Date.now() < end) {
  for (const f of steps) await f(i);
  i++;
  if (Date.now() >= next) { await closeAll(); const m = await measure(); list.push({ min: +((Date.now() - t0) / 60000).toFixed(1), vueltas: i, ...m }); if (list.length % 10 === 1 || MIN < 10) console.log(JSON.stringify(list.at(-1))); next = Date.now() + Math.min(1, MIN / 20) * 60000; fs.writeFileSync(S + 'sesion.json', JSON.stringify(list)); }
}
const half = MIN / 2, mean = (k, l) => l.reduce((a, x) => a + x[k], 0) / l.length, a = list.filter((x) => x.min < half), b = list.filter((x) => x.min >= half);
for (const [k, n] of [['total', 'memoria de todo el programa (MB)'], ['main', 'proceso principal (MB)'], ['js', 'memoria de la ventana (MB)'], ['nodos', 'elementos de la página'], ['oyentes', 'avisos registrados']]) { const x = mean(k, a), y = mean(k, b); ok(y <= x * 1.1, `${n}: ${x.toFixed(0)} en la primera mitad, ${y.toFixed(0)} en la segunda (${((y / x - 1) * 100).toFixed(1)} %)`); }
console.log(`${i} vueltas en ${MIN} min; peor parón de la ventana ${Math.round(await w.evaluate(() => window.__worst))} ms`);
ok(!t.errors.length, 'sin errores internos ' + t.errors.slice(0, 3).join(' | ')); const e = await t.toasts(); ok(!e.length, 'sin avisos de error ' + e.slice(0, 3).join(' | '));
console.log(bad ? bad + ' fallos' : 'Todo bien'); await app.evaluate(({ app: x }) => x.exit(0)).catch(() => {}); fs.rmSync(box.users, { recursive: true, force: true, maxRetries: 5 }); process.exit(bad ? 1 : 0);
