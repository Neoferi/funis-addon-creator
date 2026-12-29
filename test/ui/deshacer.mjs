// Cambios recientes: deshacer de una vez lo que cambió varios archivos, desde la ventana y por Claude.
import { start, sandbox, mcp, S } from './lib.mjs';
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto';
const box = sandbox('deshacer'), PORT = 47941, bad = [], ok = (c, m, x = '') => { console.log(c ? '✔' : '✖', m, x); if (!c) bad.push(m); };
const N = 50, put = (f, t) => { fs.mkdirSync(path.dirname(box.bp + f), { recursive: true }); fs.writeFileSync(box.bp + f, t); };
for (let i = 0; i < N; i++) put(`functions/f${i}.mcfunction`, `# función ${i}\r\nsay hola mundo ${i}\r\n`);
const all = (d = box.bp) => new Map(fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => { const p = path.join(e.parentPath, e.name); return [path.relative(d, p).split(path.sep).join('/'), createHash('sha1').update(fs.readFileSync(p)).digest('hex')]; }));
const same = (a, b, skip = []) => [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k) && !skip.includes(k));
const t = await start('deshacer', { users: box.users, claude: PORT }), { w } = t, call = mcp(PORT);
await t.app.evaluate(({ shell }) => { shell.trashItem = async (p) => process.getBuiltinModule('fs').rmSync(p, { recursive: true }); });
const open = async () => { await w.locator('button[title="Cambios recientes"]').click(); await w.locator('.recent .fold, .recent .empty').first().waitFor(); };
const shut = () => w.locator('dialog[open] footer button', { hasText: 'Cerrar' }).last().click();
const undoFirst = async () => { const l = w.locator('.recent > .fold'), n = await l.count(); await l.first().locator('summary button').click(); for (let i = 0; i < 100 && (await l.count()) <= n; i++) await w.waitForTimeout(100); };
try {
  await t.open('Demo'); await w.locator('button[title="Cambios recientes"]').waitFor();
  const zero = all();
  let r = await call('edit_files', { pack: 'BP', folder: 'functions/', text: [{ find: 'hola', replace: 'adiós' }] });
  ok(!r.error, 'Claude cambia 50 archivos', r.text.split('\n')[0]); const one = all(); ok(same(zero, one).length === N, 'los 50 son distintos', same(zero, one).length);
  await open(); ok(/50/.test(await w.locator('.recent .fold').first().textContent()), 'una sola línea con 50 archivos'); const ms = Date.now(); await undoFirst(); ok(!same(zero, all()).length, '«Deshacer» los deja idénticos', Date.now() - ms + ' ms');
  await undoFirst(); ok(!same(one, all()).length, 'deshacer lo deshecho los vuelve a cambiar');
  // Dos editados después: no se tocan y se dicen
  put('functions/f7.mcfunction', 'say mío\n'); put('functions/f9.mcfunction', 'say mío también\n'); const mine = all();
  await undoFirst(); const now = all(); ok(!same(zero, now, ['functions/f7.mcfunction', 'functions/f9.mcfunction']).length && !same(mine, now).filter((x) => /f[79]\./.test(x)).length, 'respeta los editados después');
  ok(/f7\.mcfunction[\s\S]*f9|f9\.mcfunction[\s\S]*f7/.test(await w.locator('.recent .notice').textContent()), 'y dice cuáles son'); await shut();
  // Un encargo de varias llamadas: una sola línea y un solo «Deshacer», que respeta lo editado después
  await call('start_task', { title: 'Tres cosas' }); const cero = all();
  for (const [n, a] of [['write_file', { path: 'functions/t/uno.mcfunction', content: 'say uno\n' }], ['write_file', { path: 'functions/t/dos.mcfunction', content: 'say dos\n' }], ['edit_file', { path: 'functions/f20.mcfunction', edits: [{ old: 'hola', new: 'eh' }] }]]) { r = await call(n, { pack: 'BP', ...a }); if (r.error) console.log(r.text); }
  put('functions/t/dos.mcfunction', 'say lo cambié yo\n'); const hecho = all();
  await open(); const T = w.locator('.recent > .task').first(); ok(/Tres cosas/.test(await T.locator('summary').first().textContent()) && await T.locator('.fold').count() === 3, 'el encargo es una línea con sus 3 cambios dentro');
  const antes = await w.locator('.recent > .fold').count(); await T.getByRole('button', { name: 'Deshacer el encargo' }).click(); await w.locator('.recent .notice').waitFor();
  ok(!same(cero, all(), ['functions/t/dos.mcfunction']).length && fs.readFileSync(box.bp + 'functions/t/dos.mcfunction', 'utf8') === 'say lo cambié yo\n', 'se deshace entero de una vez y conserva lo que edité después', same(cero, all()).join());
  ok(/dos\.mcfunction/.test(await w.locator('.recent .notice').textContent()) && await w.locator('.recent > .fold').count() === antes + 1, 'dice qué no tocó');
  await undoFirst(); ok(!same(hecho, all()).length, 'y se puede rehacer', same(hecho, all()).join()); await shut();
  // Crear, mover y varias acciones a la vez
  await call('start_task', { title: 'Otra' }); const base = all(); r = await call('write_file', { pack: 'BP', path: 'functions/n/uno.mcfunction', content: 'say uno\n' }); r = await call('edit_file', { pack: 'BP', path: 'functions/n/uno.mcfunction', edits: [{ old: 'uno', new: 'dos' }] }); if (r.error) console.log(r.text);
  r = await call('move_file', { pack: 'BP', path: 'functions/f1.mcfunction', to: 'functions/m/f1.mcfunction', force: true }); ok(!r.error, 'crear, editar y mover', r.text.split('\n')[0]);
  await open(); const O = w.locator('.recent > .task').first(); await O.locator('summary').first().click({ position: { x: 5, y: 8 } }); const f = O.locator('.fold').nth(2); await f.locator('summary').click({ position: { x: 5, y: 8 } }); await f.locator('button', { hasText: 'Deshacer desde aquí' }).click(); await w.locator('dialog[open]').last().locator('button', { hasText: 'Deshacer' }).last().click(); await w.waitForTimeout(1500);
  ok(!same(base, all()).length, '«Deshacer desde aquí» deshace las tres', same(base, all()).join()); await shut();
  // Papelera y copia desde el explorador: el registro sigue al reabrir el programa
  ok(JSON.parse(fs.readFileSync(S + 'data-deshacer/cambios.json', 'utf8')).length > 5, 'el registro se guarda en el disco');
  await open(); await w.screenshot({ path: S + 'shots/deshacer.png' }).catch(() => {}); await shut();
  ok(!t.errors.length, 'sin errores en la ventana', t.errors.join(' | '));
} catch (e) { await t.shot('deshacer-fallo').catch(() => {}); console.log(await t.toasts().catch(() => ''), t.errors.slice(0, 4).join(' | ')); bad.push(e.message); console.log('✖', e.message); } finally { await t.app.close(); }
console.log(bad.length ? 'FALLOS: ' + bad.join(' | ') : 'TODO BIEN'); process.exit(bad.length ? 1 : 0);
