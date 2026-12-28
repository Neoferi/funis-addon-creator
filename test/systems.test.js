/** Sistemas de juego: se instalan sin pisar nada, cumplen los tipos oficiales y funcionan en un juego simulado. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { SYSTEMS, planSystems, filesOf, installed, MIN, NeedsVersion } from '../src/shared/systems.js';
import { SYSTEM_FILES } from '../src/shared/systemfiles.js';
import { pack } from '../scripts/plantillas.js';
import { perfCheck } from '../src/shared/perf.js';
import { checkAll } from '../src/shared/scripts.js';
import { tryJsonc } from '../src/shared/jsonc.js';
import { game } from './juego.js';

const manifest = (o = {}) => JSON.stringify({ format_version: 2, header: { name: 'x', uuid: 'a', version: [1, 0, 0], min_engine_version: o.min ?? [1, 21, 100] }, modules: [{ type: 'data', uuid: 'b', version: [1, 0, 0] }, ...(o.entry ? [{ type: 'script', uuid: 'c', version: [1, 0, 0], entry: o.entry }] : [])], ...(o.server && { dependencies: [{ module_name: '@minecraft/server', version: o.server }] }) }, null, 2) + '\n';
const disk = (files) => { const m = new Map(Object.entries(files)), io = { read: async (r) => m.get(r) ?? null, has: (r) => m.has(r), uuid: () => 'u-u-i-d' }; return { m, io, add: async (o) => { const p = await planSystems(o, io); for (const w of p.writes) { assert.equal(m.has(w.path), w.old, w.path); m.set(w.path, w.data); } return p; } }; };
const ALL = SYSTEMS.map((s) => s.id);
/** Todos los sistemas pedidos, cargados y arrancados. */
async function play(ids, options) {
  const d = disk({ 'manifest.json': manifest() }); await d.add({ ids, ns: 'demo', options });
  const g = game(), get = g.load(Object.fromEntries([...d.m].filter(([k]) => k.endsWith('.js')))); get('scripts/main.js'); g.start(); g.pass(2);
  return { g, get: (id) => get(`scripts/sistemas/${id}/index.js`), cfg: (id) => get(`scripts/sistemas/${id}/ajustes.js`), ana: g.join('Ana'), beto: g.join('Beto', { x: 3, y: 64, z: 0 }) };
}

test('las plantillas empaquetadas están al día', () => assert.equal(fs.readFileSync('src/shared/systemfiles.js', 'utf8').replace(/\r\n/g, '\n'), pack()));

test('se instalan todos, sin restos del prefijo de ejemplo, y no se instalan dos veces', async () => {
  const d = disk({ 'manifest.json': manifest({ entry: 'scripts/main.js', server: '2.1.0' }), 'scripts/main.js': "// lo mío\nimport { world } from '@minecraft/server';\n\nworld.sendMessage('hola');\n" }), p = await d.add({ ids: ALL, ns: 'demo' });
  for (const [k, v] of d.m) if (k.startsWith('scripts/sistemas')) assert.doesNotMatch(v, /\baddon[:_]/, k);
  const main = d.m.get('scripts/main.js'); assert.match(main, /^\/\/ lo mío\nimport \{ world \} from '@minecraft\/server';\nimport '\.\/sistemas\//); assert.match(main, /enlaces\.js';\n\nworld\.sendMessage\('hola'\);\n$/); assert.equal(main.match(/^import '/gm).length, ALL.length + 1);
  assert.equal(p.writes.some((w) => w.path === 'manifest.json'), false); assert.ok(p.notes.some((n) => /demo:jefe/.test(n)));
  assert.deepEqual(installed(d.io.has), ALL); await assert.rejects(d.add({ ids: ['jefes'], ns: 'demo' }), /Ya está en el addon: jefes/); await assert.rejects(d.add({ ids: ['nada'], ns: 'demo' }), /No existe el sistema/); await assert.rejects(d.add({ ids: ['jefes'], ns: 'minecraft' }), /prefijo/);
});
test('sin permiso no se sube la versión; con él, sí', async () => {
  const old = { 'manifest.json': manifest({ min: [1, 21, 60], entry: 'scripts/main.js', server: '1.17.0' }), 'scripts/main.js': '' };
  await assert.rejects(disk(old).add({ ids: ['economia'], ns: 'demo' }), NeedsVersion);
  const d = disk(old), p = await d.add({ ids: ['economia'], ns: 'demo', upgrade: true }), m = tryJsonc(d.m.get('manifest.json'));
  assert.equal(m.dependencies[0].version, MIN); assert.deepEqual(m.header.min_engine_version, [1, 21, 100]); assert.match(p.notes[0], /pasa a pedir/);
  const none = disk({ 'manifest.json': manifest({ min: [1, 21, 0] }) }); await assert.rejects(none.add({ ids: ['economia'], ns: 'demo' }), NeedsVersion); assert.equal(none.m.size, 1);
  const beta = disk({ 'manifest.json': manifest({ entry: 'scripts/main.js', server: '2.13.0-beta' }), 'scripts/main.js': '' }); await beta.add({ ids: ['economia'], ns: 'demo' }); assert.equal(tryJsonc(beta.m.get('manifest.json')).dependencies[0].version, '2.13.0-beta');
});
test('con TypeScript se cambia el .ts, y un sistema añadido después se une al que ya estaba', async () => {
  const d = disk({ 'manifest.json': manifest({ entry: 'scripts/main.js', server: '2.4.0' }), 'scripts/main.ts': 'const a: number = 1;\r\n', 'scripts/main.js': 'const a = 1;\n' }); await d.add({ ids: ['misiones'], ns: 'demo' });
  assert.equal(d.m.get('scripts/main.js'), 'const a = 1;\n'); assert.equal(d.m.get('scripts/main.ts'), "import './sistemas/misiones/index.js';\r\nconst a: number = 1;\r\n"); assert.equal(d.m.has('scripts/sistemas/enlaces.js'), false);
  await d.add({ ids: ['economia'], ns: 'demo', options: { economia: { inicial: 7 } } }); assert.match(d.m.get('scripts/sistemas/enlaces.js'), /alPagar\(dar\)/); assert.match(d.m.get('scripts/main.ts'), /misiones\/index\.js';\r\nimport '\.\/sistemas\/economia\/index\.js';\r\nimport '\.\/sistemas\/enlaces\.js';/); assert.match(d.m.get('scripts/sistemas/economia/ajustes.js'), /inicial: 7,/);
});
test('las opciones no pueden meter código', () => {
  const t = filesOf('jefes', 'demo', { criatura: "x:y', a: b(), c: '", nombre: 'El\\ "Rey"\n' })['scripts/sistemas/jefes/ajustes.js']; assert.doesNotThrow(() => new Function(t.replaceAll('export ', ''))); assert.match(t, /criatura: 'x:y\\', a: b\(\), c: \\''/);
  assert.match(filesOf('mazmorras', 'demo', { salas: 99, final: 'demo:rey' })['scripts/sistemas/mazmorras/ajustes.js'], /salas: 10,[\s\S]*final: 'demo:rey'/); assert.match(filesOf('economia', 'demo', { inicial: 'hola' })['scripts/sistemas/economia/ajustes.js'], /inicial: 0,/);
});
test('el análisis del propio programa no encuentra nada', async () => {
  const d = disk({ 'manifest.json': manifest() }); await d.add({ ids: ALL, ns: 'demo' }); const src = new Map([...d.m].filter(([k]) => k.endsWith('.js')));
  assert.deepEqual(checkAll(src, tryJsonc(d.m.get('manifest.json')), (r) => d.m.has(r)), []); for (const [k, v] of src) assert.deepEqual(perfCheck(v), [], k);
});

const TS = 'node_modules/monaco-editor/esm/vs/languages/features/typescript/lib/';
test('cumplen los tipos oficiales en modo estricto', { skip: !fs.existsSync('libs/types/index.json') }, async () => {
  const m = await import(pathToFileURL(fs.realpathSync(TS + 'typescriptServices.js')).href), ts = m.typescript ?? m.default ?? m, { libFileMap: libs } = await import(pathToFileURL(fs.realpathSync(TS + 'lib.js')).href), info = JSON.parse(fs.readFileSync('libs/types/index.json', 'utf8'));
  const files = { '/console.d.ts': 'declare const console: { log(...a: any[]): void; warn(...a: any[]): void; error(...a: any[]): void };' }; for (const [k, v] of Object.entries(SYSTEM_FILES)) files['/s/' + k] = v;
  for (const n of ['server', 'common']) files[`/node_modules/@minecraft/${n}/index.d.ts`] = fs.readFileSync(`libs/types/${n}/${info.tags[n].latest}/index.d.ts`, 'utf8');
  const get = (n) => files[n] ?? libs[n.replace(/^\//, '')], names = Object.keys(files).filter((n) => !n.includes('node_modules'));
  const s = ts.createLanguageService({ getScriptFileNames: () => names, getScriptVersion: () => '1', getScriptSnapshot: (n) => (get(n) === undefined ? undefined : ts.ScriptSnapshot.fromString(get(n))), getCurrentDirectory: () => '/', getCompilationSettings: () => ({ allowJs: true, checkJs: true, strict: true, noEmit: true, target: 9, module: 99, moduleResolution: 100, lib: ['lib.es2023.d.ts'], types: [], skipLibCheck: true }), getDefaultLibFileName: () => 'lib.es2023.d.ts', fileExists: (n) => get(n) !== undefined, readFile: get, directoryExists: () => true, getDirectories: () => [] });
  const bad = names.flatMap((f) => [...s.getSyntacticDiagnostics(f), ...s.getSemanticDiagnostics(f)].map((d) => `${f}:${d.file?.getLineAndCharacterOfPosition(d.start).line + 1} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`)); assert.deepEqual(bad, []);
});

test('economía: no se gasta lo que no se tiene y se conserva al volver', async () => {
  const { g, get, ana, beto } = await play(['economia']), E = get('economia');
  assert.equal(E.saldo(ana), 100); assert.equal(E.cobrar(ana, 101), false); assert.equal(E.saldo(ana), 100); for (const n of [-5, 0, 1.5, NaN, Infinity]) { assert.equal(E.cobrar(ana, n), false); assert.equal(E.dar(ana, n), 0); }
  g.cmd(ana, 'demo:pagar', [beto], 60); assert.deepEqual([E.saldo(ana), E.saldo(beto)], [40, 160]); g.cmd(ana, 'demo:pagar', [beto], -60); g.cmd(ana, 'demo:pagar', [ana], 10); g.cmd(ana, 'demo:pagar', [beto], 41); assert.deepEqual([E.saldo(ana), E.saldo(beto)], [40, 160]);
  g.kill(g.mob('minecraft:zombie', { x: 1, y: 64, z: 1 }), ana); assert.equal(E.saldo(ana), 45); g.leave(ana); assert.equal(E.saldo(g.rejoin(ana)), 45); assert.equal(g.commands.get('demo:dar_dinero')[0].permissionLevel, 'GameDirectors'); assert.deepEqual(g.log, []);
});
test('guardado: convierte los datos antiguos y aparta una copia de los rotos', async () => {
  const { g, get } = await play(['guardado']), { ficha } = get('guardado'), p = g.join('Eva');
  p.setDynamicProperty('demo:ficha', JSON.stringify({ v: 1, d: { visitas: 4, kills: 9 } })); assert.deepEqual(ficha.leer(p), { visitas: 4, muertes: 0, victorias: 9 });
  p.setDynamicProperty('demo:ficha', '{roto'); assert.equal(ficha.leer(p).victorias, 0); assert.equal(p.getDynamicProperty('demo:ficha_copia'), '{roto'); p.setDynamicProperty('demo:ficha', JSON.stringify({ v: 99, d: {} })); ficha.leer(p); assert.match(g.log.at(-1), /versión más nueva/);
  assert.throws(() => ficha.guardar(p, { visitas: 'x'.repeat(33000) }), /32767/);
});
test('misiones: progreso, premio una sola vez, requisitos y entrega de objetos', async () => {
  const { g, get, ana } = await play(['misiones', 'economia']), Q = get('misiones'), E = get('economia');
  assert.equal(Q.aceptar(ana, 'lenador'), 'Te falta hacer otra antes'); g.cmd(ana, 'demo:mision', 'primeros_pasos'); for (let i = 0; i < 3; i++) g.kill(g.mob('minecraft:zombie', { x: 1, y: 64, z: 1 }), ana);
  const antes = E.saldo(ana); assert.equal(Q.entregar(ana, 'primeros_pasos'), null); assert.equal(E.saldo(ana), antes + 25); assert.equal(ana.level, 1); assert.equal(Q.entregar(ana, 'primeros_pasos'), 'No tienes esa misión'); assert.equal(E.saldo(ana), antes + 25); assert.equal(Q.aceptar(ana, 'primeros_pasos'), 'Ya la hiciste');
  assert.equal(Q.aceptar(ana, 'lenador'), null); g.give(ana, 'minecraft:oak_log', 10); assert.match(Q.entregar(ana, 'lenador'), /10 de 16/); g.give(ana, 'minecraft:oak_log', 10); g.leave(ana); const otra = g.rejoin(ana); assert.equal(Q.entregar(otra, 'lenador'), null); assert.deepEqual([otra.bag.count('minecraft:oak_log'), otra.bag.count('minecraft:iron_axe')], [4, 1]);
  g.cmd(otra, 'demo:misiones'); assert.match(otra.chat.at(-1), /✔ primeros_pasos/); assert.deepEqual(g.log, []);
});
test('habilidades: energía, espera, a quién daña y limpieza al salir', async () => {
  const { g, get, cfg, ana, beto } = await play(['habilidades']), H = get('habilidades'), z = g.mob('minecraft:zombie', { x: 0, y: 64, z: 3 }), v = g.mob('minecraft:villager_v2', { x: 1, y: 64, z: 2 }); g.pass(1);
  g.use(ana, 'minecraft:blaze_rod'); assert.equal(z.hurt, 6); assert.ok(z.push); assert.equal(v.hurt, undefined); assert.equal(beto.hurt, undefined); assert.equal(H.cuanta(ana), 60); g.use(ana, 'minecraft:blaze_rod'); assert.equal(z.hurt, 6); assert.match(ana.bar.at(-1), /faltan 6 s/);
  g.use(ana, 'minecraft:echo_shard'); assert.equal(z.hurt, 14); g.use(ana, 'minecraft:ghast_tear'); assert.match(ana.bar.at(-1), /energía/); g.pass(400); assert.equal(H.cuanta(ana), cfg('habilidades').ENERGIA.maxima); beto.hp = 5; g.use(ana, 'minecraft:ghast_tear'); assert.equal(beto.hp, 11); g.leave(ana); g.pass(20); assert.deepEqual(g.log, []);
});
test('armas: área, robo de vida, munición y pared', async () => {
  const { g, ana, beto } = await play(['armas']), a = g.mob('minecraft:zombie', { x: 0, y: 64, z: 2 }), b = g.mob('minecraft:zombie', { x: 1, y: 64, z: 2 }); ana.hp = 10; ana.bag.slots[0] = new g.api.ItemStack('minecraft:golden_sword');
  g.hit(ana, a); assert.equal(b.hurt, 2); assert.equal(a.hurt, undefined); assert.equal(beto.hurt, undefined); assert.equal(ana.hp, 11);
  g.use(ana, 'minecraft:spyglass'); assert.match(ana.bar.at(-1), /Sin munición/); g.give(ana, 'minecraft:amethyst_shard', 2); g.use(ana, 'minecraft:spyglass'); assert.equal(a.hurt, 7); g.use(ana, 'minecraft:spyglass'); assert.equal(a.hurt, 7); assert.equal(ana.bag.count('minecraft:amethyst_shard'), 1);
  g.pass(30); ana.dimension.getBlockFromRay = () => ({ block: { location: { x: 0, y: 65, z: 1 } }, faceLocation: { x: 0, y: 0.6, z: 0 } }); g.use(ana, 'minecraft:spyglass'); assert.equal(a.hurt, 7); assert.deepEqual(g.log, []);
});
test('mascotas: siguen a su dueño, suben de nivel y no se quedan sueltas', async () => {
  const { g, get, cfg, ana } = await play(['mascotas'], { mascotas: { criatura: 'demo:gato', objeto: 'demo:silbato' } }), M = get('mascotas'), tipo = cfg('mascotas').MASCOTAS[0], pets = () => [...g.entities.values()].filter((e) => e.typeId === 'demo:gato');
  g.use(ana, 'demo:silbato'); assert.equal(pets().length, 0); ana.isSneaking = true; g.use(ana, 'demo:silbato'); assert.equal(pets().length, 1); const p = pets()[0]; ana.location = { x: 100, y: 64, z: 0 }; g.pass(20); assert.equal(p.location.x, 100); g.kill(g.mob('minecraft:zombie', { x: 1, y: 64, z: 1 }), p); g.kill(g.mob('minecraft:zombie', { x: 1, y: 64, z: 1 }), p); assert.equal(M.nivelDe(ana, tipo).nivel, 2);
  g.unload(p); g.pass(20); assert.equal(pets().length, 1); g.reload(p); g.pass(2); assert.equal(pets().length, 1, 'la repetida se quita'); g.leave(ana); g.pass(20); assert.equal(pets().length, 0); const o = g.rejoin(ana); o.isSneaking = true; g.use(o, 'demo:silbato'); assert.match(pets()[0].nameTag, /nv\. 2/); g.kill(pets()[0]); g.use(o, 'demo:silbato'); assert.equal(pets().length, 0); assert.match(o.bar.at(-1), /Descansa/); assert.deepEqual(g.log, []);
});
test('oleadas: se gana, se pierde si no queda nadie y no deja criaturas', async () => {
  const { g, ana, beto } = await play(['oleadas']), mobs = () => [...g.entities.values()].filter((e) => e.tags.has('demo_oleada')); g.cmd(ana, 'demo:oleadas'); g.cmd(ana, 'demo:oleadas'); assert.match(ana.chat.at(-1), /Ya hay una/);
  for (let i = 0; i < 200 && !ana.titles.some(([t]) => /Superado/.test(t)); i++) { g.pass(20); for (const e of mobs()) g.kill(e, ana); } assert.match(ana.titles.at(-1)[0], /Superado/); assert.equal(ana.level, 5); assert.ok(g.ran.some((c) => c.startsWith('loot spawn')));
  ana.titles.length = 0; g.cmd(ana, 'demo:oleadas'); g.pass(120); const uno = mobs()[0]; assert.ok(uno); g.leave(ana); g.leave(beto); g.pass(20 * 25); assert.equal(mobs().length, 0); g.reload(uno); assert.equal(uno.isValid, false, 'un resto se borra al cargar'); assert.deepEqual(g.log, []);
});
test('jefes: fases guardadas, ataques avisados, ayudantes limitados y limpieza', async () => {
  const { g, ana, cfg } = await play(['jefes']), J = g.mob('demo:jefe', { x: 2, y: 64, z: 2 }); g.pass(20); assert.match(ana.bar.at(-1), /Guardián/); assert.equal(J.getDynamicProperty('demo:fase'), 0);
  J.hp = 100; g.pass(10); assert.equal(J.getDynamicProperty('demo:fase'), 1); assert.ok(ana.titles.some((t) => /enfada/.test(t[1]))); g.unload(J); g.pass(10); const t = ana.titles.length; g.reload(J); g.pass(10); assert.equal(ana.titles.length, t, 'al volver sigue en la misma fase');
  cfg('jefes').JEFES[0].fases[1].ataques = [{ tipo: 'invocar', criatura: 'minecraft:zombie', cantidad: 3 }]; g.pass(20 * 60); const z = () => [...g.entities.values()].filter((e) => e.typeId === 'minecraft:zombie').length; assert.equal(z(), 9);
  J.hp = 10; ana.hp = 20; g.pass(20 * 10); assert.ok(ana.hurt > 0); g.kill(J, ana); g.pass(2); assert.equal(z(), 0); assert.equal(ana.level, 10); assert.ok(g.ran.some((c) => /loot spawn/.test(c))); assert.deepEqual(g.log, []);
});
test('mazmorras: el plano une todas las salas y con la misma semilla no cambia', async () => {
  const { plano } = await import('../plantillas/mazmorras/plano.js');
  for (let s = 1; s < 200; s++) {
    const l = plano(8, s), at = new Map(l.map((r) => [`${r.x},${r.z}`, r])), seen = new Set(['0,0']), go = [at.get('0,0')], step = { norte: [0, -1, 'sur'], sur: [0, 1, 'norte'], este: [1, 0, 'oeste'], oeste: [-1, 0, 'este'] };
    while (go.length) { const r = go.pop(); for (const p of r.puertas) { const [dx, dz, back] = step[p], k = `${r.x + dx},${r.z + dz}`; assert.ok(at.get(k)?.puertas.includes(back), 'cada puerta da a otra'); if (!seen.has(k)) { seen.add(k); go.push(at.get(k)); } } }
    assert.equal(seen.size, 8); assert.equal(l.filter((r) => r.tipo === 'final').length, 1); assert.equal(l[0].tipo, 'entrada'); assert.deepEqual(plano(8, s), l);
  }
});
test('mazmorras: construye, llena las salas, devuelve a cada uno y lo borra todo', async () => {
  const { g, get, ana, beto } = await play(['mazmorras']), M = get('mazmorras'), solid = () => [...g.blocks.values()].filter((b) => b !== 'minecraft:air').length; assert.equal(M.abrir([ana, beto], 5), null); assert.match(M.abrir([ana], 5), /Ya hay/); g.pass(200);
  assert.ok(solid() > 5000); assert.ok(ana.location.y > 199 && beto.location.y > 199); const { plano } = await import('../plantillas/mazmorras/plano.js'), end = plano(8, 5).find((r) => r.tipo === 'final'), at = { x: end.x * 15 + 7.5, y: 201, z: end.z * 15 + 7.5 }; ana.location = at; g.pass(10); const boss = [...g.entities.values()].find((e) => e.typeId === 'demo:jefe'); assert.ok(boss);
  g.kill(boss, ana); assert.match(ana.chat.at(-1), /superada/); g.pass(400); assert.deepEqual([ana.location, beto.location], [{ x: 0, y: 64, z: 0 }, { x: 3, y: 64, z: 0 }]); assert.equal(solid(), 0); assert.equal(g.ran.filter((c) => c.startsWith('tickingarea add')).length, g.ran.filter((c) => c.startsWith('tickingarea remove')).length); assert.equal([...g.entities.values()].filter((e) => e.tags.has('demo_mazmorra')).length, 0);
  M.abrir([ana], 9); g.pass(200); g.leave(ana); g.pass(20); const o = g.rejoin(ana); assert.equal(o.location.y, 64, 'quien se desconecta dentro vuelve a su sitio'); g.pass(200); assert.equal(solid(), 0); assert.deepEqual(g.log, []);
});
test('componentes: usan los datos del JSON y aguantan que falten', async () => {
  const { g, ana } = await play(['componentes']), i = (n) => g.itemC.get('demo:' + n), b = (n) => g.blockC.get('demo:' + n);
  i('efecto_al_comer').onConsume({ source: ana }, { params: { efecto: 'speed', segundos: 3, nivel: 2 } }); assert.deepEqual(ana.effects.at(-1), ['speed', 60, { amplifier: 2 }]); i('usos').onUse({ source: ana }, { params: { comando: 'say a', espera: 5 } }); i('usos').onUse({ source: ana }, { params: { comando: 'say a', espera: 5 } }); assert.equal(g.ran.filter((c) => c === 'say a').length, 1); i('usos').onUse({ source: ana }, { params: undefined });
  b('trampolin').onStepOn({ entity: ana }, { params: {} }); assert.equal(ana.push[1], 1); b('trampolin').onStepOn({ entity: undefined }, { params: {} }); b('pulsar').onPlayerInteract({ player: ana }, { params: { comando: 'say b' } }); assert.ok(g.ran.includes('say b')); assert.deepEqual(g.log, []);
});
test('todos a la vez: sin errores, sin comandos repetidos y sin recorrer el mundo entero', async () => {
  const { g } = await play(ALL); for (const d of ['overworld']) { const old = g.dim(d).getEntities.bind(g.dim(d)); g.dim(d).getEntities = (o) => { assert.ok(o?.maxDistance, 'búsqueda sin acotar'); return old(o); }; } g.pass(400); assert.deepEqual(g.log, []); assert.ok(g.commands.size >= 9);
});
