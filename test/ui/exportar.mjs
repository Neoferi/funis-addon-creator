/** Exportar, instalar en un mundo, pruebas automáticas, versión de la API y avisos nuevos, como los usa una persona. */
import fs from 'node:fs'; import path from 'node:path'; import { start, sandbox, S } from './lib.mjs';
const box = sandbox('exportar'), out = S + 'salida-exportar', world = box.users + '/Shared/games/com.mojang/minecraftWorlds/abc'; let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FALLO ') + m); if (!c) bad++; }, put = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof d === 'string' ? d : JSON.stringify(d, null, 2)); };
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true }); process.env.FAC_EXPORT_DIR = out.replaceAll('/', path.sep);
const m = JSON.parse(fs.readFileSync(box.bp + 'manifest.json')); m.modules.push({ type: 'script', language: 'javascript', uuid: 'a3333333-1111-4111-8111-111111111111', version: [1, 0, 0], entry: 'scripts/main.js' }); m.dependencies = [{ module_name: '@minecraft/server', version: '2.1.0' }, { module_name: '@minecraft/server-ui', version: '2.0.0' }]; put(box.bp + 'manifest.json', m);
put(box.bp + 'scripts/main.js', 'import { world, system } from "@minecraft/server";\nsystem.runInterval(() => { world.getDimension("overworld").runCommand("say a"); }, 1);\n');
put(box.bp + 'loot_tables/a.json', { pools: [{ rolls: 1, entries: [{ type: 'loot_table', name: 'loot_tables/a.json' }, { type: 'loot_table', name: 'loot_tables/nada.json' }, { type: 'loot_table', name: 'loot_tables/entities/zombie.json' }] }] });
put(world + '/level.dat', 'x'); put(world + '/levelname.txt', 'Mundo de prueba'); put(world + '/world_behavior_packs.json', []);
const t = await start('exportar', { users: box.users }), { app, w } = t, wait = (n) => w.waitForTimeout(n);
await t.open('Demo');
// Avisos
await w.click('.rail [data-p=problems]'); await w.waitForFunction(() => /Volver a revisar/.test(document.body.textContent) && !document.querySelector('.panel progress'), null, { timeout: 30000 }); await wait(400);
const probs = (await w.locator('.hit.prob').allTextContents()).join('\n');
ok(/comando en cada tick/.test(probs), 'avisa del comando en cada tick'); ok(/llaman en círculo/.test(probs), 'avisa del círculo de botín'); ok(/nada\.json/.test(probs) && !/zombie/.test(probs), 'avisa de la tabla que falta y no de la del juego'); await t.shot('exp-problemas');
// Exportar
await w.click('header.top >> text=Exportar'); await w.waitForSelector('.export'); await t.shot('exp-dialogo'); await w.click('.export footer .primary'); await w.waitForSelector('.export .done, .export .error', { timeout: 20000 });
ok(await w.locator('.export .done').count() === 1 && fs.existsSync(out + '/Demo.mcaddon'), 'crea el .mcaddon: ' + (await w.locator('.export [role=status]').innerText()).replace(/\s+/g, ' ')); await t.shot('exp-listo');
await w.click('.exportto >> text=Un mundo'); await w.locator('.export select').selectOption({ index: 1 }); await w.click('.export footer .primary'); await w.waitForSelector('.export .done, .export .error', { timeout: 20000 });
ok(fs.existsSync(world + '/behavior_packs/Demo BP/manifest.json') && JSON.parse(fs.readFileSync(world + '/world_resource_packs.json')).length === 1, 'instala los dos packs en el mundo'); ok(/Copia del mundo/.test(await w.locator('.export').innerText()), 'dice dónde está la copia');
await w.click('.export footer >> text=Crear pruebas'); await w.click('dialog >> text=Crear el pack'); await w.waitForSelector('.toast >> text=gametest runset');
const tests = box.bp.replace('Demo BP/', 'Demo Pruebas BP/'); ok(/demo:llave/.test(fs.readFileSync(tests + 'scripts/main.js', 'utf8')) && fs.existsSync(tests + 'structures/demo_pruebas/plataforma.mcstructure'), 'crea el pack de pruebas con los objetos del addon');
// Versión de la API
await w.click('footer.status >> text=@minecraft/server'); await w.locator('dialog select').selectOption('1.26.0'); await wait(150); ok(/dice que funciona desde/.test(await w.locator('dialog').innerText()), 'avisa de que el juego mínimo es más antiguo'); await t.shot('exp-version');
await w.locator('dialog input[type=checkbox]').nth(1).check(); ok(!/dice que funciona desde/.test(await w.locator('dialog').innerText()), 'el aviso se va al subir el juego mínimo'); await w.click('dialog footer .primary'); await wait(500);
ok(JSON.parse(fs.readFileSync(box.bp + 'manifest.json')).dependencies[0].version === '2.1.0', 'no toca el disco hasta guardar'); await w.keyboard.press('Control+s'); await wait(1200);
const n = JSON.parse(fs.readFileSync(box.bp + 'manifest.json')); ok(n.dependencies[0].version === '2.5.0' && n.dependencies[1].version === '2.0.0' && n.header.min_engine_version.join('.') === '1.26.0', 'cambia manifest y juego mínimo'); ok(/2\.5\.0/.test(await w.locator('footer.status').innerText()), 'la barra enseña la versión nueva');
// Un JSON roto no se publica
put(box.bp + 'items/roto.json', '{'); await wait(800); fs.rmSync(out + '/Demo.mcaddon'); await w.click('header.top >> text=Exportar'); await w.click('.export footer .primary'); await w.waitForSelector('.export .error', { timeout: 20000 }); ok(/roto\.json/.test(await w.locator('.export').innerText()) && !fs.existsSync(out + '/Demo.mcaddon'), 'un archivo roto se explica y no crea nada'); await w.keyboard.press('Escape');
ok(!t.errors.length, 'sin errores internos ' + t.errors.slice(0, 3).join(' | ')); const e = await t.toasts(); ok(!e.length, 'sin avisos de error ' + e.join(' | '));
console.log(bad ? bad + ' fallos' : 'Todo bien'); await app.evaluate(({ app: x }) => x.exit(0)).catch(() => {}); for (const d of [box.users, out]) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 }); process.exit(bad ? 1 : 0);
