/** Fase 5: addon grande, paquete terminado de principio a fin, casos límite de Windows y cierres de golpe. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { typescript as ts } from '../node_modules/monaco-editor/esm/vs/languages/features/typescript/lib/typescriptServices.js';
import { synthetic, onDisk, startWorker, ORPHANS, UUID } from './sintetico.js';
import * as U from '../src/shared/ui.js';
import * as F from '../src/shared/uiforms.js';
import * as P from '../src/main/packs.js';
import { createExporter } from '../src/main/export.js';
import { createDrafts, readSafe, writeSafe } from '../src/main/drafts.js';
import { bufferSource, extractZip } from '../src/main/archive.js';
import { checkChains, chained } from '../src/shared/chains.js';
import { createJsonService } from '../src/shared/jsonservice.js';
import { jsonType } from '../src/shared/filetypes.js';
import { testScript, testManifest, arena, ARENA } from '../src/shared/gametest.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'funis-solid-')), js = (o) => JSON.stringify(o, null, 2);
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));
const exe = path.resolve('node_modules/@esbuild/win32-x64/esbuild.exe'), skip = !fs.existsSync(exe) && 'Falta esbuild para Windows';
const exporter = () => createExporter({ exe, sha: null, temp: path.join(tmp, 'temp'), copies: path.join(tmp, 'mundos') });
const unzip = async (f) => { const m = new Map(); await extractZip(bufferSource(fs.readFileSync(f)), () => true, async (n, d) => { m.set(n, d); }); return m; };
const code = (name, text) => ts.createSourceFile(name, text, 99, true, 1).parseDiagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, ' '));

test('addon grande: índice, usos, sobrantes y guardado', async () => {
  const packs = onDisk(path.join(tmp, 'grande'), await synthetic(24)), total = packs.reduce((a, p) => a + p.files.length, 0), w = await startWorker();
  try {
    assert.ok(total >= 300, total + ' archivos');
    const index = await w.call('open', { packs });
    assert.deepEqual(['entity', 'item', 'block', 'feature', 'featureRule', 'geometry', 'clientEntity', 'attachable'].map((l) => index[l].length), [24, 24, 24, 24, 24, 25, 24, 24]);
    const r = await w.call('review', { packs });
    assert.deepEqual(r.orphans.map((x) => x.name).sort(), ORPHANS); assert.deepEqual(r.repeated, []); assert.deepEqual(r.chains.problems, []); assert.deepEqual(r.chains.missing, []);
    const { users } = await w.call('relations', { packs, id: 'RP', rel: 'models/entity/ser_7.geo.json' });
    assert.deepEqual(users.map((u) => u.rel), ['attachables/objeto_7.json', 'entity/ser_7.entity.json']);
    const mob = await w.call('relations', { packs, name: (await w.call('defs', { id: 'BP', rels: ['entities/ser_7.json'] })).find(([l]) => l === 'entity')[1] });
    assert.deepEqual(mob.self.map((x) => x.rel).sort(), ['entities/ser_7.json', 'entity/ser_7.entity.json']); assert.ok(mob.uses.some((x) => x.rel === 'models/entity/ser_7.geo.json') && mob.uses.every((x) => !/ser_8/.test(x.rel)));
    assert.ok((await w.call('search', { packs, query: 'ser_23', limit: 500 })).length > 5);
    assert.equal(await w.call('change', { id: 'BP', rels: ['entities/ser_1.json'], files: packs[0].files }), null, 'guardar sin cambiar nombres no manda nada a la ventana');
  } finally { await w.stop(); }
});

test('addon grande: cumple los esquemas oficiales', { skip: !fs.existsSync('libs/schemas/known.json') && 'Faltan las librerías (npm run libs)' }, async () => {
  const base = new URL('../libs/schemas/', import.meta.url), s = createJsonService({ base: 'app://funis/libs/schemas/', load: async (p) => fs.readFileSync(new URL(p, base), 'utf8') }), a = await synthetic(1), bad = [];
  s.setKnown(JSON.parse(fs.readFileSync(new URL('known.json', base), 'utf8')));
  let n = 0;
  for (const [kind, files] of Object.entries(a)) for (const [rel, text] of files) { const type = /\.json$/.test(rel) && jsonType(kind, rel); if (type) for (const m of (await s.validate({ uri: 's' + ++n, version: 1, type: type.id, text })).items) bad.push(`${kind}/${rel}: ${m.message}`); }
  assert.deepEqual(bad, []); assert.ok(n > 15);
});

/** Añade a un addon sus interfaces: una antigua con JSON UI y todas las oficiales. */
async function withUi(a) {
  const io = { read: async (p, r) => { const v = a[p].get(r); return v === undefined ? null : typeof v === 'string' ? v : ''; }, exists: (p, r) => a[p].has(r) }, ns = 'demo';
  const legacy = Object.keys(U.TEMPLATES).filter((k) => !F.isOfficial(U.fromTemplate(k, { ns, id: k }))).slice(0, 2), forms = Object.keys(F.FORM_TEMPLATES).filter((k) => !U.fromTemplate(k, { ns, id: k }).target.includes('custom'));
  const list = [...legacy, ...forms].map((k) => U.fromTemplate(k, { ns, id: k }));
  for (const w of (await U.buildUi(list, io)).writes) a[w.pack].set(w.path, w.data);
  for (const d of list) a[F.isOfficial(d) ? 'BP' : 'RP'].set(`funis_ui/${d.id}.json`, U.printDesign(d));
  return list;
}

test('paquete terminado: interfaces, scripts, modelos, botín y mundo', { skip }, async () => {
  const a = await synthetic(3), designs = await withUi(a);
  assert.ok(['menu', 'form', 'message'].every((k) => designs.some((d) => F.isOfficial(d) && d.kind === k)) && designs.some((d) => !F.isOfficial(d)), 'hay de todas las clases');
  // Restos de trabajo que no deben salir
  a.BP.set('entities/ser_0.json.0a1b2c3d.tmp', 'x'); a.BP.set('.git/config', 'x'); a.BP.set('scripts/tsconfig.json', '{}'); a.RP.set('textures/entity/ser_0.psd', 'x'); a.RP.set('models/ser.bbmodel', '{}');
  const packs = onDisk(path.join(tmp, 'Mi añadido ñ'), a, 'Año Ñandú'), before = new Map(packs.flatMap((p) => p.files.map((f) => [path.join(p.path, f), fs.readFileSync(path.join(p.path, f))]))), x = exporter();
  for (const profile of ['desarrollo', 'produccion']) {
    const b = await x.build(packs, profile), dest = path.join(tmp, `Año ${profile}.mcaddon`);
    assert.deepEqual(b.problems.filter((p) => p.severity === 'error'), []); await x.addon(b, dest);
    const z = await unzip(dest), names = [...z.keys()], own = (k) => new Map(names.filter((n) => n.startsWith(`Año Ñandú ${k}/`)).map((n) => [n.slice(`Año Ñandú ${k}/`.length), z.get(n)])), BP = own('BP'), RP = own('RP');
    assert.equal(BP.size + RP.size, z.size, 'solo hay dos carpetas'); assert.ok(BP.has('manifest.json') && RP.has('manifest.json') && BP.has('pack_icon.png'));
    assert.deepEqual(names.filter((n) => /\.(tmp|ts|psd|bbmodel|map|bak)$|\/\.git|funis_ui\/|tsconfig/.test(n)), [], 'sin restos de trabajo');
    assert.equal(new Set(names.map((n) => n.toLowerCase())).size, names.length);
    // Todos los JSON son JSON de verdad, sin comentarios si es para publicar
    for (const [n, d] of z) if (n.endsWith('.json')) { const t = d.toString('utf8'); assert.ok(profile === 'desarrollo' || JSON.parse(t), n); }
    // Manifests
    const M = [BP, RP].map((p) => JSON.parse(p.get('manifest.json'))), ids = M.flatMap((m) => [m.header.uuid, ...m.modules.map((y) => y.uuid)]);
    assert.equal(new Set(ids).size, ids.length); assert.ok(ids.every((u) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(u)));
    assert.deepEqual(M[0].dependencies.find((d) => d.uuid), { uuid: UUID.rp, version: M[1].header.version }); assert.deepEqual(M[0].dependencies.filter((d) => d.module_name).map((d) => d.module_name).sort(), ['@minecraft/server', '@minecraft/server-ui']);
    assert.ok(M.every((m) => m.format_version === 2 && m.header.version.length === 3 && m.header.min_engine_version.length === 3));
    // Scripts: se leen, y solo piden módulos del juego o archivos que están
    const scripts = [...BP].filter(([n]) => n.startsWith('scripts/')), entry = M[0].modules.find((m) => m.type === 'script').entry;
    assert.ok(BP.has(entry)); if (profile === 'produccion') assert.deepEqual(scripts.map(([n]) => n), [entry]);
    for (const [n, d] of scripts) {
      const t = d.toString('utf8'); assert.deepEqual(code(n, t), [], n);
      for (const [, , from] of t.matchAll(/\b(from|import)\s*["']([^"']+)["']/g)) assert.ok(/^@minecraft\/(server|server-ui)$/.test(from) || [from, from + '.js'].some((q) => BP.has(path.posix.join(path.posix.dirname(n), q))), `${n} importa ${from}`);
    }
    const all = scripts.map(([, d]) => d.toString('utf8')).join('\n');
    assert.ok(/ActionFormData/.test(all) && /ModalFormData/.test(all) && /MessageFormData/.test(all)); if (profile === 'produccion') assert.ok(!/SOBRANTE_DE_CODIGO|COMENTARIO_INTERNO|sourceMappingURL/.test(all));
    // Interfaz antigua: todo lo que nombra _ui_defs está, igual que sus texturas
    const defs = JSON.parse(RP.get('ui/_ui_defs.json')).ui_defs; assert.ok(defs.length); for (const f of defs) { assert.ok(RP.has(f), f); for (const [, t] of RP.get(f).toString().matchAll(/"(textures\/ui\/fui_[^"]+)"/g)) assert.ok(RP.has(t + '.png'), t); }
    // Entidad, controladores, attachables, botín encadenado y generación del mundo
    const linked = [['BP', BP], ['RP', RP]].flatMap(([kind, m]) => [...m].filter(([rel]) => chained(kind, rel)).map(([rel, d]) => ({ id: kind, kind, rel, text: d.toString('utf8') })));
    assert.deepEqual(checkChains(linked), { problems: [], missing: [] }); assert.ok(['loot_tables', 'features', 'feature_rules', 'render_controllers', 'animation_controllers', 'attachables'].every((d) => linked.some((f) => f.rel.startsWith(d + '/'))));
  }
  for (const [f, d] of before) assert.ok(fs.readFileSync(f).equals(d), 'el original no cambia: ' + f); assert.deepEqual(fs.readdirSync(path.join(tmp, 'temp')), []);
});

test('pack de GameTest: listo para un mundo o un servidor', { skip }, async () => {
  const uuids = ['c0000001', 'c0000002', 'c0000003'].map((n) => n + '-1111-4111-8111-111111111111'), a = { BP: new Map([['manifest.json', testManifest({ name: 'Año', uuids, engine: [1, 26, 70], server: '2.13.0-beta', dependsOn: { uuid: UUID.bp, version: [1, 2, 3] } })], ['scripts/main.js', testScript({ ns: 'demo_pruebas', name: 'Año', entities: ['demo:ser_0'], items: ['demo:objeto_0'], blocks: ['demo:bloque_0'] })], [`structures/demo_pruebas/${ARENA}.mcstructure`, Buffer.from(arena())]]) };
  const packs = onDisk(path.join(tmp, 'gt'), a, 'Pruebas'), x = exporter(), b = await x.build(packs, 'desarrollo'); assert.equal(b.bad, false, js(b.problems)); assert.ok(b.problems.some((p) => /API beta/.test(p.message)));
  const server = path.join(tmp, 'bds'); fs.mkdirSync(server); fs.writeFileSync(path.join(server, 'server.properties'), 'level-name=Pruebas\n'); const world = await x.serverWorld(server); await x.install(b, world, 'Pruebas');
  assert.ok(fs.existsSync(path.join(world, 'behavior_packs/Pruebas BP/structures/demo_pruebas', ARENA + '.mcstructure'))); assert.equal(JSON.parse(fs.readFileSync(path.join(world, 'world_behavior_packs.json')))[0].pack_id, uuids[0]);
});

/** Carpeta Users de prueba con un behavior pack. */
async function project(users, folder, files) {
  const dir = path.join(users, 'u', 'games', 'com.mojang', 'development_behavior_packs', folder);
  for (const [f, d] of Object.entries({ 'manifest.json': js({ format_version: 2, header: { name: folder, uuid: UUID.bp, version: [1, 0, 0], min_engine_version: [1, 21, 0] }, modules: [{ type: 'data', uuid: UUID.data, version: [1, 0, 0] }] }), ...files })) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), d); }
  P.configurePacks({ usersDir: users, backupDir: path.join(tmp, 'copias') });
  const p = (await P.scanPacks()).projects.find((x) => x.bp?.folder === folder); assert.ok(p, 'se encuentra ' + folder);
  return { dir, id: p.bp.id };
}

test('Windows: rutas cortas, espacios, acentos y nombres raros', async () => {
  const roots = [path.join(tmp, 'F'), path.join(tmp, 'Mis añadidos (copia) #1 & más'), path.join(tmp, 'España 日本 %TEMP%')];
  // Nombre corto de Windows (C:\Users\ADMINI~1…), si el disco los crea
  try { const s = execFileSync('cmd', ['/d', '/s', '/c', `for %I in ("${roots[1]}") do @echo %~sI`], { encoding: 'utf8', windowsVerbatimArguments: true }).trim(); fs.mkdirSync(roots[1], { recursive: true }); if (s && s !== roots[1] && /~\d/.test(s) && fs.existsSync(s)) roots.push(s); } catch { /* sin nombres cortos */ }
  for (const users of roots) {
    const { id, dir } = await project(users, 'Ñandú Año BP', { 'items/ñu café.json': '{"a":1}' }), rel = 'items/ñu café.json', { data, mtime } = await P.readFile(id, rel);
    assert.equal(Buffer.from(data).toString(), '{"a":1}'); assert.ok((await P.writeFile(id, rel, '{"a":2}', mtime)).mtime); assert.equal(fs.readFileSync(path.join(dir, rel), 'utf8'), '{"a":2}'); assert.equal((await P.history(id, rel)).length >= 1, true);
    assert.deepEqual((await P.listFiles(id)).files.sort(), ['items/ñu café.json', 'manifest.json']);
  }
});

test('Windows: mayúsculas, solo lectura y archivo ocupado', async () => {
  const { id, dir } = await project(path.join(tmp, 'may'), 'M BP', { 'items/Llave.json': '{}' }), f = path.join(dir, 'items/Llave.json'), { mtime } = await P.readFile(id, 'items/Llave.json');
  assert.deepEqual(await P.writeFile(id, 'items/llave.json', '{"pisado":1}', null), { exists: true }, 'no se pisa un nombre que solo cambia en mayúsculas'); assert.equal(fs.readFileSync(f, 'utf8'), '{}');
  await assert.rejects(P.copyPath(id, 'items/Llave.json', id, 'items/LLAVE.json')); await P.renamePath(id, 'items/Llave.json', 'items/llave.json'); assert.deepEqual(fs.readdirSync(path.join(dir, 'items')), ['llave.json']);
  fs.chmodSync(path.join(dir, 'items/llave.json'), 0o444); await assert.rejects(P.writeFile(id, 'items/llave.json', 'x', mtime), /solo lectura/); assert.equal(fs.readFileSync(path.join(dir, 'items/llave.json'), 'utf8'), '{}'); assert.ok(!fs.readdirSync(path.join(dir, 'items')).some((n) => n.endsWith('.tmp'))); fs.chmodSync(path.join(dir, 'items/llave.json'), 0o666);
});

test('Windows: dos archivos que solo se distinguen en las mayúsculas no se exportan', { skip }, async () => {
  const [p] = onDisk(path.join(tmp, 'dup'), { RP: (await synthetic(1)).RP }), x = exporter();
  p.files.push('textures/entity/SER_0.png'); // así llega la lista desde una carpeta que distingue mayúsculas
  const b = await x.build([p], 'desarrollo'); assert.ok(b.bad); assert.match(js(b.problems), /solo se distinguen en las mayúsculas/);
});

test('JSON con comentarios, incompleto o de otra codificación', { skip }, async () => {
  const { id, dir } = await project(path.join(tmp, 'mal'), 'Mal BP', { 'items/bien.json': '\uFEFF{ // nota\r\n "a": 1.0, /* b */ }\r\n', 'items/roto.json': '{"a": ', 'items/latin.json': Buffer.from([0x7b, 0x22, 0xf1, 0x22, 0x3a, 0x31, 0x7d]), 'items/vacio.json': '' });
  const { files } = await P.listFiles(id), w = await startWorker(), pack = { id, root: dir, kind: 'BP', files };
  try { assert.ok(await w.call('open', { packs: [pack] })); await w.call('review', { packs: [pack] }); } finally { await w.stop(); }
  const b = await exporter().build([{ name: 'Mal BP', kind: 'BP', path: dir, files }], 'produccion'), t = js(b.problems); assert.ok(b.bad); for (const f of ['roto', 'latin', 'vacio']) assert.match(t, new RegExp(f)); assert.ok(!/bien\.json/.test(t));
});

test('guardar: si el disco falla a mitad, el archivo de antes sigue entero', async () => {
  const { id, dir } = await project(path.join(tmp, 'corte'), 'C BP', { 'a.json': '{"antes":1}' }), { mtime } = await P.readFile(id, 'a.json');
  await assert.rejects(P.writeFile(id, 'a.json', { mal: true }, mtime)); assert.equal(fs.readFileSync(path.join(dir, 'a.json'), 'utf8'), '{"antes":1}'); assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), []);
  // Restos de un cierre de golpe: salen del addon y quedan en el historial. Los recientes y los ajenos no se tocan
  const old = new Date(Date.now() - 3600e3), put = (f, d, t) => { fs.writeFileSync(path.join(dir, f), d); if (t) fs.utimesSync(path.join(dir, f), t, t); };
  put('a.json.0a1b2c3d.tmp', '{"a medias', old); put('a.json.0a1b2c3e.tmp', '', old); put('a.json.0a1b2c3f.tmp', 'reciente'); put('mio.tmp', 'ajeno', old);
  const temps = []; assert.deepEqual((await P.listFiles(id, temps)).files.sort(), ['a.json', 'manifest.json', 'mio.tmp']); assert.equal(await P.rescue(id, temps), 2);
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')).sort(), ['a.json.0a1b2c3f.tmp', 'mio.tmp']); const h = (await P.history(id, 'a.json')).find((v) => v.size === 10); assert.equal(Buffer.from(await P.historyRead(id, 'a.json', h.time)).toString(), '{"a medias');
});

test('borradores: se guardan enteros, en orden y sin salir de su carpeta', async () => {
  const dir = path.join(tmp, 'borradores'), d = createDrafts(dir), id = 'a'.repeat(16);
  await Promise.all([d.save(id, 'items/ñu.json', Buffer.from('uno\ndos'), 5), d.save(id, 'items/ñu.json', Buffer.from('tres\n\n'), 6)]);
  assert.deepEqual((await d.list([id])).map((x) => [x.rel, x.mtime, x.size]), [['items/ñu.json', 6, 6]]); assert.equal(Buffer.from((await d.read(id, 'items/ñu.json')).data).toString(), 'tres\n\n');
  const f = path.join(dir, id, fs.readdirSync(path.join(dir, id))[0]); fs.truncateSync(f, fs.statSync(f).size - 2); assert.deepEqual(await d.list([id]), [], 'uno a medias no se ofrece');
  await Promise.all([d.save(id, 'b', Buffer.from('x'), null), d.drop(id, 'b')]); assert.deepEqual(await d.list([id]), []); assert.throws(() => d.save('../x', 'a', Buffer.alloc(1), null)); d.clear([id]); assert.ok(!fs.existsSync(path.join(dir, id)));
});

test('ajustes: uno dañado se recupera de la copia', () => {
  const f = path.join(tmp, 'settings.json'); assert.equal(readSafe(f), null); writeSafe(f, { a: 1 }); writeSafe(f, { a: 2 }); assert.deepEqual(readSafe(f), { a: 2 });
  fs.writeFileSync(f, '\0\0\0\0'); assert.deepEqual(readSafe(f), { a: 1 }); writeSafe(f, { a: 3 }); assert.deepEqual([readSafe(f), JSON.parse(fs.readFileSync(f + '.bak', 'utf8'))], [{ a: 3 }, { a: 1 }], 'el dañado no pisa la copia buena');
  fs.rmSync(f); assert.equal(readSafe(f), null, 'borrarlos a propósito los deja como nuevos');
});
