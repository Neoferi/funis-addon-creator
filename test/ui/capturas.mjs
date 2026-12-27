import { start, sandbox, S, R } from './lib.mjs'; import fs from 'node:fs';
const D = R + 'docs/img/'; fs.mkdirSync(D, { recursive: true });
const box = sandbox('pics');
for (const p of [box.bp, box.rp]) { const f = p + 'manifest.json'; fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/"Demo (.)P"/, '"Mi Aventura $1P"').replace('"description": "x"', '"description": "Un addon de ejemplo"')); }
const t = await start('pics', { users: box.users, size: [1440, 860] }), { w } = t;
const pic = async (n) => { await w.mouse.move(5, 850); await w.waitForTimeout(250); await w.screenshot({ path: D + n + '.png', scale: 'css' }); console.log(n, Math.round(fs.statSync(D + n + '.png').size / 1024) + ' KB'); };
const name = await w.locator('.cardp strong').first().innerText(); console.log(name);
await w.evaluate(() => { const walk = document.createTreeWalker(document.body, 4); let x; while ((x = walk.nextNode())) if (/scratchpad|AppData/.test(x.data)) x.data = '%APPDATA%\\Minecraft Bedrock\\Users'; }); await pic('inicio');
await w.locator('.cardp').first().click(); await w.waitForSelector('main.work:not([hidden])'); await w.waitForTimeout(600);
const mk = async (i, title) => { await w.click('.rail [data-p=ui]'); await w.click('.panel:not([hidden]) .panelhead button.primary'); await w.locator('.uicards .basecard').nth(i).click(); await w.waitForTimeout(900); if (i === 0) await pic('plantillas'); await w.locator('dialog .formgrid input').first().fill(title); await w.click('dialog button[type=submit]'); await w.waitForSelector('dialog', { state: 'detached' }); await w.waitForTimeout(1300); };
await mk(0, 'Menu principal'); await mk(2, 'Guardian del bosque'); await mk(7, 'Vida y monedas'); await mk(1, 'Tienda del pueblo');
await w.click('.uilayer button:has-text("Diamante")'); await w.waitForTimeout(300); await pic('interfaces');
await w.click('.rail [data-p=models]'); await w.click('.panel:not([hidden]) >> text=Nuevo'); await w.waitForSelector('dialog .basecard'); await w.waitForTimeout(900); await w.locator('dialog .basecard').nth(4).click(); await w.locator('dialog label:has-text("Identificador") input').nth(1).fill('dragon_rojo'); await w.locator('dialog button.primary').last().click(); await w.waitForSelector('dialog', { state: 'detached' }); await w.waitForTimeout(2200); await pic('modelos');
await w.click('.rail [data-p=particles]'); await w.click('.panel:not([hidden]) .panelhead >> text=Nueva'); await w.waitForSelector('dialog'); await w.locator('dialog .basecard, dialog .presets button').nth(1).click(); await w.locator('dialog label:has-text("Nombre") input').first().fill('fogata'); await w.click('dialog button[type=submit]'); await w.waitForSelector('dialog', { state: 'detached' }); await w.waitForTimeout(2500); await pic('particulas');
await w.click('.rail [data-p=files]'); await w.keyboard.press('Control+p'); await w.fill('dialog input', 'entities dragon_rojo'); await w.waitForTimeout(100); await w.locator('dialog .pick button').first().click(); await w.waitForTimeout(1200); await pic('codigo');
await w.click('.rail [data-p=ai]'); await w.waitForTimeout(400); await w.keyboard.press('Escape'); await pic('asistente');
console.log(t.errors); await t.app.evaluate(({ app }) => app.exit(0)).catch(() => {});
