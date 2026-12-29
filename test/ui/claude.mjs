// Claude por MCP: avisos agrupados, documentación según el addon y miles de archivos cambiados por otro programa.
import { start, sandbox, mcp } from './lib.mjs';
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const box = sandbox('claude'), PORT = 47931, bad = [], ok = (c, m, x = '') => { console.log(c ? '✔' : '✖', m, x); if (!c) bad.push(m); };
const js = (o) => JSON.stringify(o, null, 2), put = (f, o) => { fs.mkdirSync(path.dirname(box.bp + f), { recursive: true }); fs.writeFileSync(box.bp + f, js(o)); };
const m = JSON.parse(fs.readFileSync(box.bp + 'manifest.json')); m.dependencies = [{ module_name: '@minecraft/server', version: '2.0.0' }]; fs.writeFileSync(box.bp + 'manifest.json', js(m));
for (let i = 0; i < 40; i++) put(`items/malo_${i}.json`, { format_version: '1.21.40', 'minecraft:item': { description: { identifier: 'demo:malo_' + i, inventada: 1 }, components: {} } });
const mob = (id) => ({ format_version: '1.21.40', 'minecraft:entity': { description: { identifier: id, is_spawnable: true, is_summonable: true }, components: {} } });
put('entities/vieja.json', mob('demo:vieja')); fs.writeFileSync(box.users + '/nueva.json', js(mob('demo:nueva')));
const t = await start('claude', { users: box.users, claude: PORT }), { w } = t, call = mcp(PORT);
const until = async (f, ms = 20000) => { const a = Date.now(); while (Date.now() - a < ms) { if (await f()) return Date.now() - a; await new Promise((r) => setTimeout(r, 200)); } return -1; };
try {
  ok((await call('project_info')).error, 'sin proyecto abierto lo dice');
  await t.open('Demo');
  let r = await call('check_project'); ok(/×40/.test(r.text) && r.text.length < 1200, 'check_project agrupa los 40 iguales', r.ms + ' ms'); if (!/×40/.test(r.text)) console.log(r.text);
  const msg = /\] ×40 (.+)/.exec(r.text)?.[1] ?? 'desconocido!';
  r = await call('ignore_problem', { message: msg }); ok(!r.error, 'ignorar un aviso'); r = await call('check_project'); ok(/40 ignorados/.test(r.text) && !/×40/.test(r.text), 'ya no sale y dice cuántos oculta');
  await call('ignore_problem', { message: msg, remove: true }); ok(/×40/.test((await call('check_project')).text), 'se puede volver a mostrar'); ok((await call('ignore_problem', { message: 'x' })).error, 'no deja ocultarlo todo con un texto corto');
  r = await call('list_presets'); const full = await call('list_presets', { id: 'e_blank' }); ok(r.text.length < 4000 && /e_blank/.test(r.text) && /description/.test(full.text), 'list_presets corto y con detalle', r.text.length + ' letras'); ok((await call('list_presets', { id: 'nada' })).error, 'preajuste inexistente');
  r = await call('search_docs', { query: 'playSound' }); ok(r.text.length < 16000 && /2\.0\.0/.test(r.text), 'search_docs avisa de la versión del addon', r.text.length + ' letras');
  // Estructuras: crear, no guardar en prueba, 64³ dibujada, comparar y medir
  const E = 'structures/demo/sala.mcstructure', S3 = [64, 64, 64], cave = [{ op: 'fill', from: [0, 0, 0], to: [63, 63, 63], block: ['stone', 'andesite'] }, { op: 'carve', from: [6, 6, 6], to: [57, 30, 57], seed: 3 }, { op: 'scatter', on: 'floor', blocks: ['short_grass', 'moss_carpet'], density: 0.2 }];
  r = await call('edit_structure', { path: E, size: S3, ops: cave, dry_run: true }); ok(!r.error && !fs.existsSync(box.bp + E), 'edit_structure en prueba no guarda', r.ms + ' ms'); if (r.error) console.log(r.text);
  r = await call('edit_structure', { path: E, size: S3, ops: cave }); ok(!r.error && fs.existsSync(box.bp + E) && r.ms < 8000, 'crea una estructura de 64³', r.ms + ' ms');
  r = await call('edit_structure', { path: E, ops: [{ op: 'set', at: [1, 1, 1], block: 'no_existe' }] }); ok(r.error && /No se ha guardado nada/.test(r.text), 'un bloque que no existe se rechaza');
  r = await call('edit_structure', { path: E, ops: [{ op: 'set', at: [30, 40, 30], block: 'glowstone' }] }); ok(!r.error, 'la cambia', r.text.split('\n')[1]);
  r = await call('render_structure', { path: E, views: ['southeast', 'top'], cut: { from: [0, 0, 0], to: [63, 18, 63] }, compare: 'previous' }); ok(r.images?.length === 1 && r.ms < 15000, 'la dibuja y compara', r.ms + ' ms');
  for (const [n, a] of [['structure_info', {}], ['read_structure', { from: [0, 8, 0], to: [63, 9, 63] }], ['check_structure', {}], ['check_mob_space', { width: 1.8, height: 3.2 }]]) { r = await call(n, { path: E, ...a }); ok(!r.error && r.text.length > 10, n, r.ms + ' ms'); if (r.error) console.log(r.text); }
  // Otro programa cambia 3.000 archivos a la vez, con uno de ellos abierto en el editor
  await call('open_file', { pack: 'BP', path: 'items/llave.json' }); await w.waitForTimeout(500);
  execFileSync(process.execPath, ['-e', `const fs=require('fs'),b=process.argv[1];fs.mkdirSync(b+'items/masa',{recursive:true});for(let i=0;i<3000;i++)fs.writeFileSync(b+'items/masa/n'+i+'.json',JSON.stringify({format_version:'1.21.40','minecraft:item':{description:{identifier:'demo:masa_'+i},components:{}}}));const f=b+'items/llave.json';fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace('"llave"','"cambiada_fuera"'));for(let i=0;i<40;i++)fs.unlinkSync(b+'items/malo_'+i+'.json');fs.unlinkSync(b+'entities/vieja.json');fs.copyFileSync(process.argv[2],b+'entities/nueva.json')`, box.bp, box.users + '/nueva.json'], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
  let ms = await until(async () => /masa\/n2999/.test((await call('list_files', { pack: 'BP', filter: 'n2999' })).text) && /Ninguno/.test((await call('list_files', { pack: 'BP', filter: 'malo_' })).text)); ok(ms >= 0, 'la lista ve lo nuevo y lo borrado', ms + ' ms');
  ms = await until(async () => /cambiada_fuera/.test(await w.evaluate(() => document.querySelector('.monaco-editor .view-lines')?.innerText ?? ''))); ok(ms >= 0, 'el editor abierto se actualiza', ms + ' ms');
  const spawn = (id) => js({ format_version: '1.8.0', 'minecraft:spawn_rules': { description: { identifier: id, population_control: 'animal' }, conditions: [] } }), known = async (id) => !(await call('validate_file', { pack: 'BP', path: 'spawn_rules/x.json', content: spawn(id) })).text.includes(id);
  ms = await until(async () => await known('demo:nueva') && !(await known('demo:vieja'))); ok(ms >= 0, 'el índice conoce los identificadores nuevos y olvida los borrados', ms + ' ms');
  r = await call('check_project'); ok(/3\d{3} archivos revisados/.test(r.text) && !/×40/.test(r.text), 'revisa los 3.000 archivos', r.ms + ' ms'); if (!/3\d{3} archivos/.test(r.text)) console.log(r.text);
} catch (e) { bad.push(e.message); console.log('FALLO', e.message.split('\n').slice(0, 4).join(' | ')); await t.shot('claude-fallo'); }
if (t.errors.length) { bad.push('errores'); console.log(t.errors); }
console.log(bad.length ? 'FALLA: ' + bad.join('; ') : 'Todo bien'); await t.app.evaluate(({ app }) => app.exit(0)).catch(() => {}); process.exitCode = bad.length ? 1 : 0;
