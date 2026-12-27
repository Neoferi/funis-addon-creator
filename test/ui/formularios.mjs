/** Interfaces con formularios oficiales, manejadas como una persona: crear, editar, avisos y copia desde JSON UI. */
import { start, sandbox } from './lib.mjs'; import fs from 'node:fs';
const box = sandbox('formularios'), t = await start('formularios', { users: box.users }), { app, w } = t; let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FALLO ') + m); if (!c) bad++; }, rd = (f) => fs.readFileSync(f, 'utf8'), has = (f) => fs.existsSync(f), wait = (n) => w.waitForTimeout(n);
const make = async (tpl, name, free) => { await w.click('.rail [data-p=ui], .rail [title=Interfaces]'); await w.click('.panelhead [title="Nueva interfaz"]'); if (free) await w.locator('dialog .seg button').nth(1).click(); await w.locator('dialog .basecard', { hasText: tpl }).first().click(); await w.locator('dialog input').first().fill(name); await w.click('dialog .btn.primary'); await w.waitForSelector('.designer'); await wait(700); };
await t.open('Demo');
await make('Tienda', 'mi tienda');
const file = box.rp + 'funis_ui/mi_tienda.json', js = box.bp + 'scripts/funis_ui.js';
ok(await w.locator('.fwin .fbtn').count() === 4, 'la vista muestra los cuatro botones');
ok(has(js) && /ActionFormData/.test(rd(js)) && !has(box.rp + 'ui'), 'genera el script y nada de JSON UI');
await t.shot('oficial-tienda');
// Añadir, editar y ordenar
await w.locator('.uipalette button', { hasText: 'Botón' }).click(); await w.locator('.designer .side [data-k="Texto"]').fill('Prueba §cnueva'); await w.locator('.designer .side [data-k="Texto"]').press('Tab');
await w.locator('.designer .side [data-k="Acción"]').selectOption('command'); await w.locator('.designer .side [data-k="Comando"]').fill('say hola'); await w.locator('.designer .side [data-k="Comando"]').press('Tab');
await w.locator('.designer .side [data-k="Preguntar antes"]').fill('¿Seguro?'); await w.locator('.designer .side [data-k="Preguntar antes"]').press('Tab');
await w.keyboard.press('Control+s'); await wait(900);
const d = JSON.parse(rd(file)), b = d.items.at(-1);
ok(b.text === 'Prueba §cnueva' && b.action.command === 'say hola' && b.confirm === '¿Seguro?', 'guarda el botón nuevo con su acción y su pregunta');
ok(/say hola/.test(rd(js)) && /confirm/.test(rd(js)), 'el script se actualiza al guardar');
await w.locator('.uilayer').last().locator('[title^="Subir"]').click(); await w.locator('.tools [title^="Deshacer"]').click(); await wait(200);
ok((await w.locator('.uilayer').last().textContent()).includes('Prueba'), 'deshacer devuelve el orden');
await w.click('.tools >> text=Probar'); await w.locator('.fwin .fbtn').last().click(); await wait(200); ok((await w.locator('.toast').allTextContents()).join().includes('say hola'), 'probar dice qué haría');
await w.click('.tools >> text=Probar');
// Formulario con reglas
await make('Formulario', 'registro'); await w.locator('.uilayer button', { hasText: 'Nombre' }).first().click(); ok(await w.locator('.side [data-k="Letras mínimas"]').inputValue() === '3', 'muestra las reglas del campo'); await t.shot('oficial-formulario');
// JSON UI y su copia
await make('Tienda', 'vieja', true); ok(has(box.rp + 'ui/server_form.json'), 'el diseño libre sigue generando JSON UI'); await t.shot('libre-tienda');
await w.click('.designer .side >> text=Copiar a formularios oficiales'); await w.waitForSelector('dialog .uireview'); await t.shot('convertir'); await w.click('dialog .btn.primary'); await wait(1200);
const c = JSON.parse(rd(box.rp + 'funis_ui/vieja_oficial.json')); ok(c.target === 'forms' && c.items.filter((e) => e.action?.type === 'buy').length === 6 && has(box.rp + 'funis_ui/vieja.json'), 'la copia conserva las seis compras y el original');
// Avisos
await w.click('.rail [data-p=problems]'); await w.waitForFunction(() => /Volver a revisar/.test(document.body.textContent) && !document.querySelector('.panel progress'), null, { timeout: 30000 }); await wait(500);
const probs = (await w.locator('.hit.prob').allTextContents()).filter((x) => /JSON UI/.test(x)); ok(probs.length === 1, 'un solo aviso por el menú con JSON UI: ' + probs.length);
ok(await w.locator('.hit.prob.error').count() === 0, 'sin errores en el addon: ' + (await w.locator('.hit.prob.error').allTextContents()).join(' | '));
// El script generado convive con el de siempre
ok(rd(box.bp + 'scripts/main.js').startsWith('import "./funis_ui.js"'), 'main.js carga las interfaces');
ok(!t.errors.length, 'sin errores internos ' + t.errors.slice(0, 3).join(' | ')); const e = await t.toasts(); ok(!e.length, 'sin avisos de error ' + e.join(' | '));
console.log(bad ? bad + ' fallos' : 'Todo bien'); await app.evaluate(({ app: x }) => x.exit(0)).catch(() => {}); fs.rmSync(box.users, { recursive: true, force: true, maxRetries: 5 }); process.exit(bad ? 1 : 0);
