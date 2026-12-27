process.env.FAC_NO_LIBS = '1';
const { start, sandbox } = await import('./lib.mjs');
const t = await start('first', { users: sandbox('first').users }), { w } = t, t0 = Date.now();
await w.waitForSelector('text=Un último paso'); await t.shot('first-1'); await w.click('dialog >> text=Descargar');
await w.waitForTimeout(3000); await t.shot('first-2');
await w.waitForSelector('text=Todo listo', { timeout: 95000 }).then(() => console.log('descargado en', (Date.now() - t0) / 1000), async () => { console.log('NO TERMINÓ', await w.locator('dialog').innerText()); });
if (!(await w.locator('dialog').count())) { await t.open('Demo'); await w.click('.rail [data-p=models]'); await w.waitForTimeout(800); console.log((await w.locator('.panel:not([hidden])').innerText()).split('\n').slice(0, 6).join(' / ')); await w.click('.rail [data-p=ui]'); }
console.log(t.errors, await t.toasts()); await t.app.evaluate(({ app }) => app.exit(0)).catch(() => {});
