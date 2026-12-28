// Lista oficial de seguridad de Electron (electronjs.org/docs/latest/tutorial/security) y de MCP, punto por punto.
// Lo que solo se ve con la ventana abierta se comprueba en test/ui/seguridad.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { createClaudeServer } from '../src/main/claude.js';

const src = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), main = src('src/main/main.js'), preload = src('src/main/preload.js'), pack = src('scripts/package.js');
const code = ['src/main', 'src/renderer'].flatMap((d) => fs.readdirSync(new URL(`../${d}/`, import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => src(`${d}/${f}`))).join('\n');

test('Electron 1 y 18: la ventana solo carga app://, nunca http ni file', () => { assert.match(main, /const ORIGIN = 'app:\/\/funis'/); assert.ok([...main.matchAll(/\.loadURL\(([^)]*)\)/g)].every((m) => m[1].startsWith('ORIGIN'))); assert.doesNotMatch(main, /\.loadFile\(/); });
test('Electron 2, 3, 4 y 6: sin Node en la ventana, aislada, en caja de arena y con webSecurity', () => { for (const x of ['contextIsolation: true', 'sandbox: true', 'nodeIntegration: false', 'webSecurity: true']) assert.ok(main.includes(x), x); assert.match(main, /app\.enableSandbox\(\)/); assert.equal(main.match(/new BrowserWindow\(/g).length, 1); });
test('Electron 5: ningún permiso del sistema, salvo escribir texto en el portapapeles', () => { assert.match(main, /setPermissionRequestHandler\(\(_w, _p, cb\) => cb\(false\)\)/); assert.match(main, /setPermissionCheckHandler\(\(_w, p\) => p === 'clipboard-sanitized-write'\)/); });
test('Electron 7: política de contenido estricta en cada respuesta', () => { const csp = /const CSP = "([^"]+)"/.exec(main)[1]; assert.match(csp, /default-src 'none'/); assert.match(csp, /script-src 'self'(;|$)/); assert.doesNotMatch(csp, /unsafe-eval|https?:|\*/); assert.match(main, /'Content-Security-Policy': CSP/); });
test('Electron 8, 9, 10, 11 y 12: sin contenido inseguro, funciones experimentales ni webview', () => { assert.doesNotMatch(code, /allowRunningInsecureContent|experimentalFeatures|enableBlinkFeatures|allowpopups|webviewTag|<webview/); assert.match(main, /will-attach-webview', \(e\) => e\.preventDefault\(\)/); });
test('Electron 13 y 14: no se navega ni se abren ventanas', () => { for (const e of ['will-navigate', 'will-frame-navigate', 'will-redirect']) assert.ok(main.includes(`wc.on('${e}', (e) => e.preventDefault())`), e); assert.match(main, /setWindowOpenHandler\([\s\S]{0,80}action: 'deny'/); });
test('Electron 15: solo se abren direcciones https de una lista cerrada', () => { assert.equal(code.match(/shell\.openExternal\(/g).length, 1); assert.match(main, /x\.protocol === 'https:' && EXTERNAL\.has\(x\.hostname\)\) shell\.openExternal/); });
test('Electron 16: versión de Electron actual', () => { const v = +JSON.parse(src('node_modules/electron/package.json')).version.split('.')[0]; assert.ok(v >= 45, 'Electron ' + v); });
test('Electron 17: cada petición comprueba ventana, marco y origen', () => { assert.match(main, /ev\.sender !== win\.webContents \|\| !f \|\| f !== win\.webContents\.mainFrame \|\| !f\.url\.startsWith\(ORIGIN \+ '\/'\)/); assert.equal(main.match(/ipcMain\.(handle|on)\(/g).length, 1); });
test('Electron 19: puertas de depuración cerradas en el programa que se reparte', () => { for (const x of ['RunAsNode]: false', 'EnableNodeOptionsEnvironmentVariable]: false', 'EnableNodeCliInspectArguments]: false', 'EnableEmbeddedAsarIntegrityValidation]: true', 'OnlyLoadAppFromAsar]: true', 'GrantFileProtocolExtraPrivileges]: false']) assert.ok(pack.includes(x), x); assert.match(main, /devTools: dev/); });
test('Electron 20: el puente no entrega ipcRenderer ni sus eventos', () => { assert.match(preload, /Object\.hasOwn\(IPC, name\) \? ipcRenderer\.invoke/); assert.match(preload, /EVENTS\.includes\(name\)\) ipcRenderer\.on\(name, \(_e, data\) => fn\(data\)\)/); assert.equal(preload.match(/exposeInMainWorld/g).length, 1); });

const TOKEN = 'x'.repeat(43);
const ask = (port, { headers = {}, method = 'POST', path = '/mcp', body = { jsonrpc: '2.0', id: 1, method: 'ping' } } = {}) => new Promise((done, bad) => {
  const r = http.request({ host: '127.0.0.1', port, method, path, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + TOKEN, ...headers } }, (res) => { let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => done({ code: res.statusCode, json: t ? JSON.parse(t) : null })); });
  r.on('error', bad); r.end(method === 'POST' ? JSON.stringify(body) : undefined);
});
const server = async (o, fn) => { const s = createClaudeServer({ version: '1', call: async () => ({ text: 'ok', images: [] }), canWrite: () => false, onEvent() {}, ...o }), port = await s.start(TOKEN, 0); try { await fn(port, s); } finally { await s.stop(); } };
const tool = (name, args = {}) => ({ body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } } });

test('MCP: solo en 127.0.0.1, con Origin, Host y clave comprobados', () => server({}, async (port) => {
  assert.match(src('src/main/claude.js'), /s\.listen\(p, '127\.0\.0\.1'/);
  assert.equal((await ask(port)).code, 200);
  for (const o of ['https://malo.example', 'null', `http://127.0.0.1:${port}`]) assert.equal((await ask(port, { headers: { Origin: o } })).code, 403, o);
  assert.equal((await ask(port, { headers: { Host: 'malo.example' } })).code, 403);
  for (const a of ['', 'Bearer ', 'Bearer ' + 'y'.repeat(43), TOKEN]) assert.equal((await ask(port, { headers: { Authorization: a } })).code, 401, a);
  assert.equal((await ask(port, { method: 'GET' })).code, 405); assert.equal((await ask(port, { headers: { 'Content-Type': 'text/plain' } })).code, 415);
}));
test('MCP: una versión de protocolo no válida recibe 400; sin cabecera se admite', () => server({}, async (port) => {
  for (const v of ['2025-11-25', '2025-06-18', '2025-03-26']) assert.equal((await ask(port, { headers: { 'MCP-Protocol-Version': v } })).code, 200, v);
  for (const v of ['1999-01-01', 'x', '']) assert.equal((await ask(port, { headers: { 'MCP-Protocol-Version': v } })).code, 400, v);
}));
test('MCP: datos comprobados y permisos aparte', () => server({}, async (port) => {
  const text = async (...a) => { const r = await ask(port, tool(...a)); return [r.json.result?.isError ?? !!r.json.error, r.json.result?.content[0].text ?? r.json.error.message]; };
  assert.equal((await text('no_existe'))[0], true); assert.match((await text('read_file', { pack: 'XX', path: 'a' }))[1], /pack/); assert.match((await text('write_file', { pack: 'BP', path: 'a.json', content: '' }))[1], /no ha permitido editar/);
}));
test('MCP: hay un máximo de llamadas a la vez y por minuto', async () => {
  let free; const gate = new Promise((r) => { free = r; });
  await server({ call: async () => { await gate; return { text: 'ok', images: [] }; } }, async (port) => {
    const l = Array.from({ length: 18 }, () => ask(port, tool('project_info'))); await new Promise((r) => setTimeout(r, 300)); free();
    const out = await Promise.all(l); assert.equal(out.filter((r) => /a la vez/.test(r.json.result.content[0].text)).length, 2);
  });
  await server({}, async (port) => { let last; for (let i = 0; i < 601; i++) last = await ask(port, tool('project_info')); assert.match(last.json.result.content[0].text, /en un minuto/); });
});
