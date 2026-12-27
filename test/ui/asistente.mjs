// El asistente crea, revisa y deshace una interfaz con una imagen de referencia. El modelo es un servidor de mentira local.
import { start, sandbox, S, R } from './lib.mjs';
import http from 'node:http'; import fs from 'node:fs';
const seen = [], turns = [
  ['get_guide', { topic: 'interfaz' }], ['analyze_reference', { index: 1 }],
  ['edit_ui', { id: 'banco', template: 'shop', title: 'Banco', ops: [{ op: 'screen', open: { items: ['minecraft:clock'] } }, { op: 'add', type: 'button', id: 'premio', text: 'Premio', x: 10, y: 160, w: 60, h: 20, action: { type: 'command', command: 'give @s diamond' } }] }],
  ['edit_ui', { id: 'banco', ops: [{ op: 'set', id: 'no_existe', x: 1 }] }],
  ['edit_ui', { id: 'banco', ops: [{ op: 'remove', ids: ['premio'] }] }], ['ui_info', { id: 'banco' }], ['ui_info', {}], ['render_ui', { id: 'banco', reference: 1 }], 'He creado el banco.'];
const srv = http.createServer((q, r) => { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => { seen.push(JSON.parse(b || '{}')); const t = turns[Math.min(seen.length, turns.length) - 1], out = (l) => { r.writeHead(200, { 'Content-Type': 'text/event-stream' }); for (const x of l) r.write('data: ' + JSON.stringify(x) + '\n\n'); r.end('data: [DONE]\n\n'); }; if (typeof t === 'string') out([{ choices: [{ delta: { content: t }, finish_reason: 'stop' }] }]); else out([{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c' + seen.length, function: { name: t[0], arguments: JSON.stringify(t[1]) } }] }, finish_reason: 'tool_calls' }] }]); }); });
await new Promise((y) => srv.listen(0, '127.0.0.1', y));
const box = sandbox('ai1' + (process.argv[2] ?? '')), t = await start('ai1' + (process.argv[2] ?? ''), { users: box.users }), { w } = t;
try {
  await t.open('Demo');
  await w.click('.rail [data-p=ui]'); await w.click('.panel:not([hidden]) >> text=Crear con el asistente');
  console.log('texto preparado:', await w.locator('textarea[aria-label="Mensaje para el asistente"]').inputValue());
  await w.click('.panel:not([hidden]) button.aimodel'); await w.waitForSelector('.aisettings select'); await w.locator('.aisettings select').first().selectOption('custom');
  await w.locator('.aisettings label:has-text("Dirección") input').fill(`http://127.0.0.1:${srv.address().port}/v1`); await w.locator('.aisettings label:has-text("Dirección") input').blur(); await w.waitForTimeout(300);
  await w.locator('.aisettings input[list=aimodels]').fill('prueba'); await w.locator('.aisettings input[list=aimodels]').blur(); await w.waitForTimeout(300);
  for (const c of await w.locator('.aisettings input[type=checkbox]').all()) if (!await c.isChecked()) await c.check();
  await t.shot('ai-ajustes'); await w.keyboard.press('Escape');
  await w.locator('.panel:not([hidden]) input[type=file]').setInputFiles(R + 'docs/img/interfaces.png'); await w.waitForSelector('.refs figure');
  await w.fill('textarea[aria-label="Mensaje para el asistente"]', 'Haz un banco como la imagen'); await w.keyboard.press('Enter');
  await w.waitForSelector('text=archivos creados', { timeout: 25000 }); console.log('texto final:', await w.locator('.msg.ai').allTextContents()); await w.waitForTimeout(800); await t.shot('ai-hecho');
  for (const s of seen.slice(1)) { const m = s.messages.filter((x) => x.role === 'tool').at(-1); if (m) console.log('>', (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)).slice(0, 330).replaceAll('\n', ' ')); }
  const last = JSON.stringify(seen.at(-1).messages); console.log('peticiones', seen.length, 'imagen devuelta al modelo:', (last.match(/data:image\/png/g) ?? []).length >= 1);
  const ls = (d) => fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).map(String).filter((f) => /\.\w+$/.test(f)) : [];
  console.log('RP', ls(box.rp).join(' ')); console.log('BP', ls(box.bp).join(' '));
  await w.click('text=Deshacer cambios'); await w.waitForSelector('text=/Cambios deshechos|Se deshicieron/', { timeout: 30000 }); console.log(await w.locator('.notice').last().innerText()); await w.waitForTimeout(2500); console.log('tras deshacer RP', ls(box.rp).join(' '), '| BP', ls(box.bp).join(' ')); await t.shot('ai-deshecho');
} catch (e) { console.log('FALLO', e.message.split('\n').slice(0, 5).join(' | ')); await t.shot('ai-fallo'); }
console.log('errores', t.errors, await t.toasts()); srv.closeAllConnections(); srv.close(); await t.app.evaluate(({ app }) => app.exit(0)).catch(() => {});
