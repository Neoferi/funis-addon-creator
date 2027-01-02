import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
/** Abre el programa y lo maneja como una persona, siempre con proyectos de prueba en la carpeta temporal. */
export const S = path.join(process.env.FUNIS_PRUEBAS || path.join(os.tmpdir(), 'funis-pruebas')).replaceAll('\\', '/') + '/', R = fileURLToPath(new URL('../../', import.meta.url)).replaceAll('\\', '/');
const { _electron } = createRequire(R)('playwright-core');
export async function start(name, { users = S + 'Users', lang = 'es', size = [1500, 940], keep = false, claude = 0, format = true } = {}) {
  const data = S + 'data-' + name;
  if (!keep) fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data, { recursive: true });
  if (!keep) fs.writeFileSync(data + '/settings.json', JSON.stringify({ lang, autoCheck: false, ...(claude ? { claudeOn: true, claudeWrite: true, claudePort: claude, claudeToken: 'p:' + Buffer.from(TOKEN).toString('base64') } : {}) }));
  const env = { ...process.env, FAC_USERS_DIR: users, FAC_DATA_DIR: data }; delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({ executablePath: createRequire(R)('electron'), args: [R], env }), w = await app.firstWindow(), errors = [];
  w.on('pageerror', (e) => errors.push('pageerror ' + e.message)); w.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text().slice(0, 300)); });
  await app.evaluate(({ BrowserWindow }, [a, b]) => { const x = BrowserWindow.getAllWindows()[0]; x.unmaximize(); x.setSize(a, b); }, size);
  await w.waitForSelector('body.ready'); await w.waitForSelector('.cardp, .empty');
  // Para comparar archivos byte a byte: se ve qué cambia la herramienta, sin el formato al guardar
  if (!format) { await w.evaluate(() => localStorage.setItem('editor', JSON.stringify({ formatJson: false, formatJs: false }))); await w.reload(); await w.waitForSelector('body.ready'); await w.waitForSelector('.cardp, .empty'); }
  w.setDefaultTimeout(12000);
  /** Guarda y espera a que el programa diga que ha terminado: la pestaña deja de estar pendiente. Sin adivinar cuánto tarda. */
  const save = async () => { await w.keyboard.press('Control+s'); await w.waitForFunction(() => !document.querySelector('.tab .mod')); };
  /** Lo que hace falta para investigar un fallo suelto: foto, mensajes y copia de los archivos. No borra lo de otras veces. */
  const keepFail = async (why, copy = []) => {
    const d = `${S}fallos/${name}-${new Date().toISOString().replace(/[:.]/g, '-')}/`; fs.mkdirSync(d, { recursive: true }); await w.screenshot({ path: d + 'ventana.png' }).catch(() => {});
    const tabs = await w.locator('.tab').evaluateAll((l) => l.map((x) => (x.querySelector('.mod') ? 'sin guardar ' : '') + x.textContent)).catch(() => []), toasts = await w.locator('.toast').allTextContents().catch(() => []);
    fs.writeFileSync(d + 'informe.json', JSON.stringify({ why, at: Date.now(), tabs, toasts, errors, files: copy.map((f) => { const s = fs.statSync(f, { throwIfNoEntry: false }); return { f, size: s?.size, mtime: s?.mtimeMs }; }) }, null, 1)); copy.forEach((f, i) => { if (fs.existsSync(f)) fs.copyFileSync(f, `${d}${i}-${path.basename(f)}`); }); if (fs.existsSync(data + '/errores.json')) fs.copyFileSync(data + '/errores.json', d + 'errores.json');
    console.log('  Pruebas del fallo en ' + d);
  };
  return { app, w, errors, data, save, keepFail, shot: (n) => w.screenshot({ path: S + 'shots/' + n + '.png' }), toasts: () => w.locator('.toast.error').allTextContents(),
    async open(n) { await w.locator('.homefilter input').fill(n); await w.locator('.cardp', { hasText: n }).first().click(); await w.waitForSelector('main.work:not([hidden])'); await w.waitForTimeout(700); } };
}
fs.mkdirSync(S + 'shots', { recursive: true });
/** Llama a una herramienta como lo hace Claude: por HTTP y con clave. Devuelve { text, images, error, ms }. */
export const TOKEN = 'clave-solo-para-estas-pruebas-'.repeat(2);
export const mcp = (port) => Object.assign(async (name, args = {}) => {
  const t = performance.now(), r = await fetch(`http://127.0.0.1:${port}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + TOKEN }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const j = await r.json(), c = j.result?.content ?? [];
  return { text: c.filter((x) => x.type === 'text').map((x) => x.text).join('\n') || JSON.stringify(j.error ?? r.status), images: c.filter((x) => x.type === 'image').map((x) => Buffer.from(x.data, 'base64')), error: !!(j.error || j.result?.isError), ms: Math.round(performance.now() - t) };
}, { list: async () => (await (await fetch(`http://127.0.0.1:${port}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + TOKEN }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) })).json()).result.tools });
/** Proyecto pequeño, creado a mano en una carpeta Users aparte. */
export function sandbox(name) {
  const users = S + 'U-' + name, root = users + '/Shared/games/com.mojang/', js = (o) => JSON.stringify(o, null, 2);
  fs.rmSync(users, { recursive: true, force: true });
  const mk = (k, f, d) => { const p = root + k + '/' + f; fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, d); };
  const m = (t, u) => js({ format_version: 2, header: { name: 'Demo ' + t, description: 'x', uuid: u + '1111111-1111-4111-8111-111111111111', version: [1, 0, 0], min_engine_version: [1, 21, 100] }, modules: [{ type: t === 'BP' ? 'data' : 'resources', uuid: u + '2222222-1111-4111-8111-111111111111', version: [1, 0, 0] }] });
  mk('development_behavior_packs/Demo BP', 'manifest.json', m('BP', 'a')); mk('development_resource_packs/Demo RP', 'manifest.json', m('RP', 'b'));
  mk('development_behavior_packs/Demo BP', 'items/llave.json', js({ format_version: '1.21.40', 'minecraft:item': { description: { identifier: 'demo:llave' }, components: { 'minecraft:icon': 'llave' } } }));
  return { users, bp: root + 'development_behavior_packs/Demo BP/', rp: root + 'development_resource_packs/Demo RP/' };
}
