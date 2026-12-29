/** JSON y modelos enormes: la ventana avisa y no se para. */
import fs from 'node:fs'; import path from 'node:path'; import { start, sandbox } from './lib.mjs';
const box = sandbox('enormes'), res = [], said = {}; let bad = 0; const ok = (c, m) => { console.log((c ? 'ok    ' : 'FALLO ') + m); if (!c) bad++; };
const put = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); };
const row = '{"nombre":"elemento","valor":12345,"lista":[1,2,3,4,5]},\n', json = (mb) => '{"datos":[\n' + row.repeat(Math.round((mb * 1048576) / row.length)) + '{}]}\n';
put(box.bp + 'entities/cien.json', json(100)); put(box.bp + 'entities/quince.json', json(15)); put(box.bp + 'entities/siete.json', json(7));
const geo = (n) => JSON.stringify({ format_version: '1.12.0', 'minecraft:geometry': [{ description: { identifier: 'geometry.g' + n, texture_width: 64, texture_height: 64 }, bones: Array.from({ length: n / 20 }, (_, b) => ({ name: 'h' + b, pivot: [0, 0, 0], cubes: Array.from({ length: 20 }, (_, i) => ({ origin: [(b % 40) * 3, Math.floor(b / 40) * 3, i * 3], size: [2, 2, 2], uv: [0, 0] })) })) }] }, null, '\t');
put(box.rp + 'models/entity/cinco_mil.geo.json', geo(5000)); put(box.rp + 'models/entity/cuarenta_mil.geo.json', geo(40000));
const t = await start('enormes', { users: box.users }), { w } = t;
await w.evaluate(() => { window.__long = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long = Math.max(window.__long, Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] }); });
const stall = () => w.evaluate(() => { const v = window.__long; window.__long = 0; return v; });
await t.open('Demo'); await w.waitForTimeout(2500); console.log('abrir el proyecto con ellos dentro: parada', await stall(), 'ms');
const go = async (n) => { await w.keyboard.press('Control+p'); await w.waitForTimeout(250); await w.keyboard.type(n); await w.waitForTimeout(350); await stall(); const a = performance.now(); await w.keyboard.press('Enter'); await w.waitForTimeout(4000); return stall(); };
for (const n of process.argv[2]?.split(',') ?? ['cien', 'quince', 'siete', 'cinco_mil', 'cuarenta_mil']) { const s = await go(n + '.'); const text = await w.locator('.viewer:visible, .toast, .preview:visible .note:visible').allTextContents(); res.push([n, s]); said[n] = text.join(' | '); console.log(n, 'parada', s, 'ms', JSON.stringify(text.join(' | ').slice(0, 200))); await t.shot('enorme-' + n); }
console.log('RAM', await t.app.evaluate(({ app }) => Math.round(app.getAppMetrics().reduce((a, m) => a + m.memory.workingSetSize, 0) / 1024)), 'MB');
ok(res.find((r) => r[0] === 'cien')?.[1] <= 200, 'abrir un JSON de 100 MB no para la ventana más de 200 ms');
ok(/100 MB[\s\S]*10 MB/.test(said.cien), 'y lo dice');
ok(/40000 cubos/.test(said.cuarenta_mil), 'un modelo de 40.000 cubos avisa'); ok(res.find((r) => r[0] === 'cuarenta_mil')[1] <= 200, 'y no para la ventana');
ok(!t.errors.length, 'sin errores ' + t.errors.slice(0, 3).join(' | '));
await t.app.evaluate(({ app }) => app.exit(0)).catch(() => {}); fs.rmSync(box.users, { recursive: true, force: true, maxRetries: 5 }); process.exit(bad ? 1 : 0);
