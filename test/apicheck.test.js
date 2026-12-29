/** Permisos de los «before events», orden de carga, versiones de la API y trabajo repetido. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { privilegeCheck, explainVersion, workload, sinceOf } from '../src/shared/apicheck.js';
import { history, readTypes } from '../scripts/apihistory.js';

const lines = (code, v = '2.4.0') => privilegeCheck(code, v).map((x) => x.line);
test('en un before event no se cambia el mundo', () => {
  assert.deepEqual(lines("import { world, system } from '@minecraft/server';\nworld.beforeEvents.playerBreakBlock.subscribe((ev) => {\n\tev.cancel = true;\n\tev.player.runCommand('say a');\n\tev.block.setType('x:y');\n\tev.player.nameTag = 'a';\n\tsystem.run(() => ev.player.teleport(ev.player.location));\n});"), [4, 5, 6]);
  assert.deepEqual(lines("world.beforeEvents.itemUse.subscribe(({ source, itemStack }) => {\n  const inv = source.getComponent('inventory').container;\n  inv.setItem(0);\n  const list = []; list.push(1); list.at(0);\n  const mio = { setItem() {} }; mio.setItem(1);\n  source.sendMessage('hola');\n  for (const e of source.dimension.getEntities()) e.kill();\n});"), [3, 7]);
  assert.deepEqual(lines("function borrar(p) {\n  p.addTag('a');\n}\nworld.beforeEvents.chatSend.subscribe((ev) => { borrar(ev.sender); });"), [2], 'también en la función que se llama');
  assert.deepEqual(lines("const f = (ev) => {\n  menu.show(ev.player);\n};\nworld.beforeEvents.playerInteractWithBlock.subscribe(f);"), [2]);
  assert.deepEqual(lines("world.afterEvents.itemUse.subscribe(({ source }) => { source.runCommand('say a'); });\nworld.beforeEvents.itemUse.subscribe(async ({ source }) => { await null; source.runCommand('a'); });\nworld.beforeEvents.itemUse.subscribe(({ source }) => { system.runTimeout(() => source.kill(), 2); });"), [], 'después o en otro tick sí se puede');
});
test('comandos propios y lo que aún no existe al cargar', () => {
  assert.deepEqual(lines("system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {\n  customCommandRegistry.registerCommand({ name: 'a:b' }, (origin) => {\n    origin.sourceEntity.addEffect('speed', 20);\n    system.run(() => origin.sourceEntity.kill());\n  });\n  world.getDimension('overworld');\n});"), [3, 6]);
  assert.deepEqual(lines("const d = world.getDimension('overworld');\nworld.scoreboard.addObjective('a');\nworld.afterEvents.worldLoad.subscribe(() => { world.getDimension('nether'); });\nfunction luego() { world.getAllPlayers(); }\nsystem.runInterval(() => world.getAllPlayers());"), [1, 2]);
  assert.deepEqual(lines("const d = world.getDimension('overworld');", '1.19.0'), [], 'en la 1.x sí se podía'); assert.deepEqual(lines('esto no ( es código'), []);
});
test('explica en qué versión apareció, se quitó o si es beta', () => {
  const w = (server, ui) => ({ server, ui }), t = (n, c) => `Property '${n}' does not exist on type '${c}'.`;
  assert.match(explainVersion(t('runCommandAsync', 'Player'), w('2.1.0')) ?? explainVersion(t('runCommandAsync', 'Entity'), w('2.1.0')), /se quitó en @minecraft\/server 2\.0\.0: usa runCommand/);
  assert.match(explainVersion(t('creative', 'typeof GameMode'), w('2.1.0')), /GameMode\.Creative/); assert.match(explainVersion(t('isChunkLoaded', 'Dimension'), w('2.1.0')), /existe desde @minecraft\/server 2\.\d\.0 \(Minecraft 1\.21\.\d+\) y el manifest pide la 2\.1\.0/);
  assert.match(explainVersion("Module '\"@minecraft/server-ui\"' has no exported member 'CustomForm'.", w('2.1.0', '2.0.0')), /@minecraft\/server-ui 2\.1\.0/); assert.match(explainVersion(t('chatSend', 'WorldBeforeEvents'), w('2.12.0')) ?? '', /beta/); assert.equal(explainVersion(t('nadaDeNada', 'Player'), w('2.1.0')), null); assert.equal(explainVersion(t('isChunkLoaded', 'Dimension'), w('2.12.0')), null); assert.ok(sinceOf('CustomCommandRegistry'));
});
test('una función heredada se explica igual', () => assert.match(explainVersion("Property 'runCommandAsync' does not exist on type 'Player'.", { server: '2.1.0' }), /usa runCommand/));
test('trabajo repetido: cuenta tareas y sucesos que se oyen en muchos sitios', () => {
  const w = workload([['a.js', "const CADA = 10;\nsystem.runInterval(f);\nsystem.runInterval(f, CADA);\nsystem.runInterval(f, 20);\nsystem.runInterval(f, otra);"], ['b.js', 'world.afterEvents.itemUse.subscribe(f);\n'.repeat(6)], ['c.js', 'world.afterEvents.worldLoad.subscribe(f);\n'.repeat(9)]]);
  assert.deepEqual(w.tasks.map((t) => t.every), [1, 10, 20, null]); assert.match(w.text, /repetidas: 4\. Ejecuciones por segundo: 23\./); assert.equal(w.problems.length, 1); assert.match(w.problems[0].message, /itemUse» se escucha en 6 sitios/); assert.match(workload([['x.js', '']]).text, /Sin tareas/);
});
test('la historia de la API se calcula bien', () => {
  const v = (body) => readTypes(`export class A {\n    /**\n     * @privilege no-restricted-execution - x\n     */\n    a(): void;\n${body}}\n`), h = history({ '1.0.0': v('') }, null);
  assert.deepEqual(h.deny, ['a']); const g = history({ '1.0.0': v('    b: string;\n'), '2.0.0': v('    c?(): void;\n') }, v('    d(): void;\n')); assert.deepEqual([g.since, g.gone, g.beta], [{ '2.0.0': ['A.c'] }, { '2.0.0': ['A.b'] }, ['A.d']]);
});
