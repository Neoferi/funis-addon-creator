// server_test con un servidor de mentira: permisos, copia, mundo desechable, resultados y cierre.
import { start, sandbox, mcp, S, R } from './lib.mjs';
import fs from 'node:fs'; import path from 'node:path';
process.env.FAC_FAKE_SERVER = R + 'test/ui/lib-servidor.mjs';
const box = sandbox('servidor'), PORT = 47937, bad = [], ok = (c, m, x = '') => { console.log(c ? '✔' : '✖', m, x); if (!c) bad.push(m); };
const srv = S + 'servidor-falso/', put = (f, d) => { fs.mkdirSync(path.dirname(srv + f), { recursive: true }); fs.writeFileSync(srv + f, d); };
fs.rmSync(srv, { recursive: true, force: true }); put('bedrock_server.exe', 'x'); for (const d of ['behavior_packs', 'resource_packs', 'definitions']) put(d + '/a.json', '{}'); put('worlds/Mundo real/level.dat', 'real'); put('server.properties', 'level-name=Mundo real\n');
const all = (d) => fs.readdirSync(d, { recursive: true }).sort().join('|'), before = all(srv), addon = all(box.bp) + all(box.rp);
const t = await start('servidor', { users: box.users, claude: PORT }), { w } = t, call = mcp(PORT);
const good = async (a, re, m) => { const r = await call('server_test', a); ok(!r.error && re.test(r.text), m, r.ms + ' ms'); if (r.error || !re.test(r.text)) console.log(r.text.slice(0, 1200)); return r; }, no = async (a, re, m) => { const r = await call('server_test', a); ok(r.error && re.test(r.text), m); if (!r.error || !re.test(r.text)) console.log(r.text.slice(0, 700)); };
const copy = S + 'data-servidor/temp/servidor/copia/';
try {
  await t.open('Demo'); ok((await call.list()).some((x) => x.name === 'server_test'), 'está en la lista aunque no tenga permiso'); await no({}, /«Elegir servidor»[\s\S]*EULA[\s\S]*«Permitir que Claude abra el servidor de pruebas»/, 'apagado por defecto, y dice qué botones faltan');
  await w.locator('button[aria-label="Claude"], button:has-text("Claude")').first().click(); const allow = w.locator('[data-k=server]'), eula = w.locator('[data-k=eula]');
  ok(await allow.isDisabled() && !(await eula.isChecked()), 'sin carpeta ni EULA no se puede permitir');
  const pick = (d) => t.app.evaluate(({ dialog }, x) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [x] }); }, d);
  await pick(box.bp); await w.locator('button:has-text("Elegir servidor")').click(); await w.locator('.toast.error', { hasText: 'bedrock_server.exe' }).waitFor(); ok(true, 'rechaza una carpeta que no es un servidor');
  await pick(srv.slice(0, -1)); await w.locator('button:has-text("Elegir servidor")').click(); await w.locator('button:has-text("Quitar servidor")').waitFor(); ok(await allow.isDisabled(), 'falta la EULA'); await eula.check(); await w.waitForFunction(() => !document.querySelector('[data-k=server]').disabled); await allow.check(); await w.waitForTimeout(300);
  const r = await good({ mob: 'demo:trol', count: 2, seconds: 1, commands: ['/say hola', 'nohay'], script: 'export default async () => {};' }, /2 de 2 aparecieron[\s\S]*Llegó al jugador a los 4\.5 s[\s\S]*9 en total[\s\S]*Tiempo entre ticks[\s\S]*\/say hola: funcionó[\s\S]*\/nohay: no hizo nada[\s\S]*1 de 1 bien[\s\S]*Errores al cargar y durante la prueba: 2\n- ×2 \[Json\]/, 'mide y agrupa los errores');
  ok(/1\.26\.71\.1/.test(r.text), 'dice la versión'); ok(!fs.existsSync(copy + 'worlds'), 'borra el mundo de prueba'); ok(fs.existsSync(copy + 'bedrock_server.exe') && !fs.existsSync(copy + 'worlds/Mundo real'), 'trabaja en una copia sin los mundos del usuario');
  await good({ seconds: 1, steps: [{ do: 'give', item: 'demo:baston' }, { do: 'use', mob: 'demo:trol', seconds: 0.1 }] }, /Paso 1, give demo:baston: hecho[\s\S]*Vida perdida[\s\S]*getMovementVector/, 'pasos del jugador simulado');
  await no({ steps: [{ do: 'volar' }] }, /volar|do/, 'un paso que no existe'); await no({ steps: [{ do: 'give', item: 'demo:x', at: [0, 0, 0] }] }, /no usa «at»/, 'un campo que ese paso no usa'); await no({ steps: [{ do: 'look' }] }, /pon at o mob/, 'mirar sin decir a dónde');
  await good({ mob: 'demo:muere', seconds: 1 }, /no llegó a arrancar[\s\S]*Últimas líneas/, 'si el servidor se cierra solo, lo dice'); await no({ mob: 'demo:x', seconds: 1, commands: ['a\nstop'] }, /una línea/, 'órdenes de una línea'); await no({ mob: 'mal' }, /identificador/, 'identificador mal escrito');
  const [a, b] = await Promise.all([call('server_test', { mob: 'demo:sordo', seconds: 1 }), new Promise((x) => setTimeout(x, 400)).then(() => call('server_test', { seconds: 1 }))]); ok(/se cerró a la fuerza/.test(a.text), 'si no obedece a «stop», cierra el suyo', a.ms + ' ms'); ok(b.error && /Ya hay una prueba/.test(b.text), 'una sola a la vez');
  await eula.uncheck(); await w.waitForFunction(() => document.querySelector('[data-k=server]').disabled); await no({}, /no ha permitido/, 'sin EULA se apaga');
  ok(all(srv) === before && fs.readFileSync(srv + 'worlds/Mundo real/level.dat', 'utf8') === 'real', 'la carpeta del servidor sigue igual'); ok(all(box.bp) + all(box.rp) === addon, 'el addon sigue igual');
} catch (e) { ok(false, 'sin cortes', e.stack.slice(0, 700)); }
ok(!t.errors.length, 'sin errores en la ventana', t.errors.slice(0, 4).join('\n')); await t.app.evaluate(({ app }) => app.exit(0)).catch(() => {});
console.log(bad.length ? `FALLAN ${bad.length}` : 'Todo bien'); process.exit(bad.length ? 1 : 0);
