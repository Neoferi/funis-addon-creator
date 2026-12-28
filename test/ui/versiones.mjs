/** Panel Versiones, «¿Dónde se usa?», guardado en grupo y reposo de las texturas, manejados como una persona. */
import { start, sandbox } from './lib.mjs'; import fs from 'node:fs'; import path from 'node:path';
const box = sandbox('versiones'), js = (o) => JSON.stringify(o, null, 2), put = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); }, png = fs.readFileSync(new URL('../../assets/icon.png', import.meta.url)), rd = (f) => fs.readFileSync(f, 'utf8');
for (let i = 0; i < 12; i++) { put(`${box.bp}functions/f${i}.mcfunction`, `say ${i}\n`); put(`${box.rp}textures/items/t${i}.png`, png); }
put(box.rp + 'textures/item_texture.json', js({ resource_pack_name: 'x', texture_name: 'atlas.items', texture_data: { llave: { textures: 'textures/items/t0' } } }));
const t = await start('versiones', { users: box.users }), { app, w } = t; let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FALLO ') + m); if (!c) bad++; }, pan = (s) => w.locator('.panel.git, .git').locator(s), toast = async (s) => { await w.locator('.toast', { hasText: s }).last().waitFor(); };
const open = async (q) => { await w.keyboard.press('Control+p'); await w.fill('dialog input', q); await w.waitForTimeout(120); await w.locator('dialog .pick button').first().click(); await w.waitForTimeout(250); };
await t.open('Demo');
await w.click('.rail [data-p=git]'); await w.click('.git >> text=Empezar a guardar versiones'); await toast('Listo. Elige los archivos');
ok((await pan('h4').first().textContent()) === 'Cambios (15)', 'lista los archivos del pack: ' + await pan('h4').first().textContent());
const save = async (m) => { await pan('textarea').fill(m); await pan('.btn.primary').click(); if (await w.waitForSelector('dialog input[type=email]', { timeout: 900 }).catch(() => null)) { await w.locator('dialog input').first().fill('Prueba'); await w.fill('dialog input[type=email]', 'prueba@example.com'); await w.click('dialog .btn.primary'); await toast('Ya puedes guardar'); await pan('.btn.primary').click(); } await w.waitForFunction(() => !document.querySelector('.git .gitrow'), null, { timeout: 8000 }); };
await save('Primera'); ok(await pan('.gitver').count() === 1, 'guarda la primera versión');
// Doce archivos sin guardar a la vez
for (let i = 0; i < 12; i++) { await open(`f${i}.mcfunction`); await w.locator('.monaco-editor').first().click(); await w.keyboard.press('Control+Home'); await w.keyboard.type('# nuevo\n'); }
ok(await w.locator('.tab .mod').count() === 12, 'doce pestañas con cambios');
await w.keyboard.press('Control+Shift+s'); await w.waitForFunction(() => !document.querySelector('.tab .mod'));
ok([...Array(12)].every((_, i) => rd(`${box.bp}functions/f${i}.mcfunction`).startsWith('# nuevo')), 'se guardan todas a la vez');
await w.waitForTimeout(2500); ok(await pan('.gitrow').count() === 12, 'el panel ve los doce cambios');
await pan('.gitfile').first().click(); await w.waitForSelector('dialog .monaco-diff-editor .view-line'); await w.waitForTimeout(600); ok((await w.locator('dialog .modified .view-lines').textContent()).includes('nuevo'), 'compara con la última versión'); await t.shot('versiones-diff'); await w.click('dialog footer .btn');
await save('Segunda'); ok(await pan('.gitver').count() === 2, 'guarda la segunda');
// Volver a la primera
await pan('.gitver').last().click(); await w.locator('dialog .btn', { hasText: 'Volver a esta versión' }).click(); await w.waitForTimeout(300); await w.locator('dialog .btn.primary').click(); await toast('archivos cambiados');
await w.waitForTimeout(900); ok(rd(box.bp + 'functions/f3.mcfunction') === 'say 3\n', 'el pack vuelve a la primera versión');
await open('f3.mcfunction'); await w.click('.actions [title="Historial de versiones"]'); await w.waitForSelector('dialog .versions button'); ok(await w.locator('dialog .versions button').count() >= 1, 'el reloj conserva lo que había antes de volver'); await w.click('dialog footer .btn');
await t.shot('versiones');
await pan('[title="Nueva rama"]').click(); await w.fill('dialog input', 'prueba-1'); await w.click('dialog .btn.primary'); await toast('Ahora estás en'); await w.waitForTimeout(1500); ok(await pan('select').nth(1).inputValue() === 'prueba-1', 'crea una rama y pasa a ella');
// Dónde se usa
await w.click('.rail [data-p=files]'); await open('t0.png'); await w.waitForTimeout(500); await w.locator('.sidebar .row, .sidebar [role=treeitem]').filter({ hasText: 't0.png' }).first().click({ button: 'right' }); await w.locator('.menu button', { hasText: 'Relaciones' }).click(); await w.waitForSelector('dialog .relcard');
ok(/item_texture\.json/.test(await w.locator('dialog .relbox section').last().innerHTML()), 'dice dónde se usa una textura'); await w.keyboard.press('Escape');
// Texturas en reposo
for (let i = 1; i < 12; i++) await open(`t${i}.png`);
const live = await w.evaluate(() => [...document.querySelectorAll('.viewer canvas.pixels')].filter((c) => c.width > 0).length); ok(live === 1, 'solo la textura visible ocupa lienzo: ' + live); ok(await w.locator('.viewer canvas.pixels').count() <= 8, 'las que solo se miraron se sueltan');
await open('t1.png'); await w.waitForTimeout(400); ok(await w.locator('.viewer:not([hidden]) canvas.pixels').evaluate((c) => c.width > 0 && c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data[3] > 0), 'al volver se dibuja otra vez');
ok(!t.errors.length, 'sin errores internos ' + t.errors.slice(0, 3).join(' | ')); const e = await t.toasts(); ok(!e.length, 'sin avisos de error ' + e.join(' | '));
console.log(bad ? bad + ' fallos' : 'Todo bien'); await app.evaluate(({ app: x }) => x.exit(0)).catch(() => {}); fs.rmSync(box.users, { recursive: true, force: true, maxRetries: 5 }); process.exit(bad ? 1 : 0);
