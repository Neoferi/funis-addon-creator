/** Rellenar archivos con el formulario: campos enlazados, deshacer y código siempre al día. */
import fs from 'node:fs';
import path from 'node:path';
import { start, sandbox } from './lib.mjs';
const box = sandbox('formulario'), fails = []; let t;
const ok = (c, m, x = '') => { console.log(c ? '✔' : '✖', m, c ? '' : x); if (!c) fails.push(m); }, put = (r, f, d) => { const p = path.join(r, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof d === 'string' ? d : JSON.stringify(d, null, 2)); };
put(box.bp, 'entities/trol.json', `{
  // la criatura del puente
  "format_version": "1.21.40",
  "minecraft:entity": {
    "description": { "identifier": "demo:trol", "is_summonable": true, "is_spawnable": true },
    "component_groups": { "demo:furioso": { "minecraft:variant": { "value": 1 } } },
    "components": {
      "minecraft:health": { "value": 20, "max": 20.0 }, // vida
      "minecraft:collision_box": { "width": 0.8, "height": 1.8 },
      "minecraft:physics": {}
    },
    "events": { "demo:enfadar": { "add": { "component_groups": ["demo:furioso"] } } }
  }
}
`);
put(box.bp, 'recipes/pan.json', { format_version: '1.21.0', 'minecraft:recipe_shaped': { description: { identifier: 'demo:pan' }, tags: ['crafting_table'], pattern: ['###'], key: { '#': { item: 'minecraft:wheat' } }, unlock: [{ item: 'minecraft:wheat' }], result: { item: 'minecraft:bread' } } });
try {
  t = await start('formulario', { users: box.users, format: false }); const { w } = t;
  await t.open('Demo');
  const open = async (f) => { await w.keyboard.press('Control+p'); await w.keyboard.type(f); await w.keyboard.press('Enter'); await w.locator('.tab[aria-selected=true]', { hasText: f.split('/').pop() }).waitFor(); }, code = () => w.evaluate(() => window.monacoText?.() ?? ''), disk = (f) => fs.readFileSync(path.join(box.bp, f), 'utf8'), save = async () => { await w.keyboard.press('Control+s'); await w.waitForTimeout(500); await w.waitForFunction(() => !document.querySelector('.tab[aria-selected=true] .mod')); };
  const row = (...p) => w.locator(`[data-at=${JSON.stringify(JSON.stringify(p))}]`), E = 'minecraft:entity', C = [E, 'components'];
  await open('entities/trol.json'); await w.getByRole('button', { name: 'Formulario' }).click(); await row(...C, 'minecraft:health').waitFor();
  ok(await w.locator('.jsonform').isVisible() && await w.locator('.monaco-editor').first().isVisible(), 'formulario y código a la vez');
  await row(...C, 'minecraft:health').locator('.jftoggle').first().click(); const hp = row(...C, 'minecraft:health', 'value').locator('input[type=number]'); await hp.waitFor(); await hp.fill('80'); await hp.press('Tab'); await save();
  ok(/"value": 80, "max": 20\.0 \}, \/\/ vida/.test(disk('entities/trol.json')) && /la criatura del puente/.test(disk('entities/trol.json')), 'cambia solo el número y respeta los comentarios', disk('entities/trol.json').slice(0, 700));
  // Añadir un componente buscándolo, con su referencia enlazada
  await row(...C).locator('> .jfgroup > .jfadd').click(); await w.locator('.jfpicker input').fill('loot'); await t.shot('formulario-buscar'); await w.locator('.jfpick button').filter({ has: w.locator('strong', { hasText: /^loot$/ }) }).click();
  const loot = row(...C, 'minecraft:loot', 'table').locator('input[data-role=main]'); await loot.waitFor(); await loot.fill('loot_tables/mobs/trol.json'); await loot.press('Tab');
  await row(...C, 'minecraft:loot', 'table').getByRole('button', { name: 'Crear' }).click(); await row(...C, 'minecraft:loot', 'table').getByRole('button', { name: 'Abrir' }).waitFor({ timeout: 15000 }); ok(fs.existsSync(path.join(box.bp, 'loot_tables/mobs/trol.json')), 'crea la tabla de botín que faltaba');
  await t.shot('formulario'); await save(); ok(/"minecraft:loot": \{\s*"table": "loot_tables\/mobs\/trol\.json"/.test(disk('entities/trol.json')), 'y queda escrita', disk('entities/trol.json').slice(300, 900));
  // Casillas, deshacer y quitar
  await row(E, 'description', 'is_spawnable').locator('input[type=checkbox]').click(); await w.locator('.view-lines').first().click(); await w.keyboard.press('Control+z'); await w.waitForFunction((s) => document.querySelector(s)?.checked, `[data-at=${JSON.stringify(JSON.stringify([E, 'description', 'is_spawnable']))}] input`); ok(true, 'deshacer en el código cambia el formulario');
  await row(...C, 'minecraft:physics').getByRole('button', { name: 'Quitar' }).click(); await row(...C, 'minecraft:physics').waitFor({ state: 'detached' }); await save(); ok(!/minecraft:physics/.test(disk('entities/trol.json')), 'quitar un componente');
  // Un nombre del propio archivo y renombrarlo
  await row(E, 'component_groups').locator('.jftoggle').click(); await row(E, 'component_groups', 'demo:furioso').getByRole('button', { name: 'Cambiar el nombre' }).click(); await w.locator('.modal input').fill('demo:rabioso'); await w.keyboard.press('Enter'); await row(E, 'component_groups', 'demo:rabioso').waitFor(); ok(true, 'cambiar el nombre de un grupo');
  // Un código roto no se pierde: el formulario espera
  await w.locator('.view-lines').first().click(); await w.keyboard.press('Control+End'); await w.keyboard.type('{'); await w.locator('.preview .note', { hasText: 'El código tiene un error' }).waitFor(); await w.keyboard.press('Control+z'); await w.waitForFunction(() => !document.querySelector('.jsonform')?.inert); ok(true, 'con el código roto espera y luego sigue');
  await save();
  // La preferencia se recuerda en otros archivos, también donde no había vista al lado
  await open('recipes/pan.json'); const R = 'minecraft:recipe_shaped'; await row(R, 'result').waitFor(); await row(R, 'result').locator('.jftoggle').click(); const it = row(R, 'result', 'item').locator('input[data-role=main]'); await it.waitFor(); await it.fill('demo:trol_pan'); await it.press('Tab'); await row(R, 'result', 'item').getByRole('button', { name: 'Crear' }).click(); await row(R, 'result', 'item').getByRole('button', { name: 'Abrir' }).click(); await w.locator('.tab', { hasText: 'trol_pan.json' }).waitFor(); ok(fs.existsSync(path.join(box.bp, 'items/trol_pan.json')), 'la receta crea y abre su objeto');
  await w.getByRole('button', { name: 'Formulario' }).click(); await w.locator('.jsonform').waitFor({ state: 'detached' }); ok(true, 'y se apaga');
  await w.keyboard.press('Control+Shift+S'); await w.waitForTimeout(600);
  if (t.errors.length) fails.push('consola: ' + t.errors.join(' | '));
} catch (e) { fails.push('EXCEPCIÓN ' + e.stack); await t?.shot('formulario-error').catch(() => {}); }
await t?.app.close();
console.log(fails.length ? 'FALLOS:\n' + fails.join('\n') : 'TODO BIEN'); process.exit(fails.length ? 1 : 0);
