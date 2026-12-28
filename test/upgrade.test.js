/** Actualizar un addon a una versión nueva: cambios seguros, avisos y nada tocado fuera de lugar. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { planUpgrade, mask, upgradeText } from '../src/shared/upgrade.js';
import { targets } from '../src/shared/project.js';

const T = (v) => targets().find((t) => t.v === v), man = (server = '1.19.0', ui = '1.3.0') => JSON.stringify({ header: { min_engine_version: [1, 21, 80] }, dependencies: [{ module_name: '@minecraft/server', version: server }, { module_name: '@minecraft/server-ui', version: ui }] }, null, 2);
const plan = (files, o = {}) => planUpgrade({ manifest: man(o.server, o.ui), scripts: new Map(Object.entries(files)), target: T(o.to ?? '1.21.100'), ...o.more });
const run = (code, o) => { const p = plan({ 'scripts/main.js': code }, o); return p.build(p.parts.map((x) => x.id)).find((x) => x.path === 'scripts/main.js')?.data ?? code; };
const S = "import { world, GameMode } from '@minecraft/server';\n";

test('mask conserva la longitud y el código de las plantillas', () => {
  const s = "a('x)'); // b(\nc(`t${d({ e: '}' })}z`); /* f( */ g"; const m = mask(s); assert.equal(m.length, s.length); assert.match(m, /^a\(' {2}'\);\s+\nc\(` \$\{d\(\{ e: ' ' \}\)\} `\);\s+g$/);
});
test('cambia los nombres antiguos y no toca textos ni comentarios', () => {
  assert.equal(run(S + "// runCommandAsync(\nconst t = '.runCommandAsync(';\nawait p.runCommandAsync(`say ${a}`);\np.runCommandAsync('x').then(f);"), S + "// runCommandAsync(\nconst t = '.runCommandAsync(';\nawait p.runCommand(`say ${a}`);\np.runCommandAsync('x').then(f);");
  assert.equal(run(S + "if (p.getGameMode() === 'creative' || p.getGameMode() === GameMode.creative) other.creative;"), S + "if (p.getGameMode() === 'Creative' || p.getGameMode() === GameMode.Creative) other.creative;");
  assert.equal(run('if (e?.isValid()) e.kill();'), 'if (e?.isValid) e.kill();'); assert.equal(run('class A { isValid() { return 1; } }\nnew A().isValid();'), 'class A { isValid() { return 1; } }\nnew A().isValid();', 'si el addon tiene una propia no se toca');
  assert.equal(run('e.applyKnockback(d.x, a + b, f(1, 2), 0.4);'), 'e.applyKnockback({ x: d.x * (f(1, 2)), z: (a + b) * (f(1, 2)) }, 0.4);'); assert.equal(run('e.applyKnockback({ x: 1, z: 1 }, 2);'), 'e.applyKnockback({ x: 1, z: 1 }, 2);');
});
test('importaciones: añade system y quita lo que ya no existe', () => {
  assert.equal(run("import {world} from '@minecraft/server';\nworld.beforeEvents.worldInitialize.subscribe((e) => {});"), "import { system, world} from '@minecraft/server';\nsystem.beforeEvents.startup.subscribe((e) => {});");
  assert.equal(run("import { world, MinecraftDimensionTypes } from '@minecraft/server';\nworld.getDimension(MinecraftDimensionTypes.theEnd);"), "import { world } from '@minecraft/server';\nworld.getDimension('minecraft:the_end');");
  assert.equal(run("import { MinecraftDimensionTypes } from '@minecraft/server';\nx(MinecraftDimensionTypes.nether);"), "x('minecraft:nether');"); assert.equal(run("import * as mc from '@minecraft/server';\nmc.world.beforeEvents.worldInitialize.subscribe(f);\nmc.GameMode.survival;"), "import * as mc from '@minecraft/server';\nmc.system.beforeEvents.startup.subscribe(f);\nmc.GameMode.Survival;");
});
test('formularios de server-ui 2', () => {
  const i = "import { ModalFormData } from '@minecraft/server-ui';\n"; assert.equal(run(i + "f.textField('a', 'b', 'c').toggle('t', true).slider('s', 0, 10, 1, 5).dropdown('d', ['x', 'y'], 1).toggle('z').textField('a', 'b', { defaultValue: 'c' });"), i + "f.textField('a', 'b', { defaultValue: 'c' }).toggle('t', { defaultValue: true }).slider('s', 0, 10, { valueStep: 1, defaultValue: 5 }).dropdown('d', ['x', 'y'], { defaultValueIndex: 1 }).toggle('z').textField('a', 'b', { defaultValue: 'c' });");
});
test('por partes, con lo que queda a mano, y sin repetir nada en un addon ya actualizado', () => {
  const p = plan({ 'scripts/a.js': S + "world.getDimension('overworld');\nworld.afterEvents.itemUseOn.subscribe(f);\ne.isValid();\n", 'scripts/b.ts': 'e.isValid();' }); assert.deepEqual(p.parts.map((x) => [x.id, x.count, x.files.length]), [['manifest', 1, 1], ['valid', 2, 2]]);
  assert.deepEqual(p.build(['manifest']).map((x) => x.path), ['manifest.json']); assert.match(p.build(['manifest'])[0].data, /"2\.1\.0"[\s\S]*"2\.0\.0"/); assert.deepEqual(p.manual(['manifest', 'valid']).map((x) => [x.rel, x.line]), [['scripts/a.js', 2], ['scripts/a.js', 3]]); assert.ok(p.manual(['manifest']).some((x) => /isValid/.test(x.message))); assert.match(upgradeText(p, ['manifest'], p.manual(['manifest'])), /\[x\] manifest[\s\S]*\[ \] valid[\s\S]*A mano/);
  assert.deepEqual(plan({ 'scripts/a.js': 'e.isValid(); p.runCommandAsync("a");' }, { server: '2.1.0', ui: '2.0.0', to: '1.21.130' }).parts.map((x) => x.id), ['manifest']); assert.throws(() => plan({}, { server: '2.4.0', ui: '2.0.0' }), /más nueva/);
});
test('manifest de recursos y componentes propios de los bloques', () => {
  const block = '{\n\t"format_version": "1.21.40", // mío\n\t"minecraft:block": {\n\t\t"description": { "identifier": "a:b" },\n\t\t"components": { "minecraft:custom_components": ["a:x", "a:y"], "minecraft:friction": 0.4 }\n\t}\n}\n';
  const p = planUpgrade({ manifest: man(), rpManifest: man(), scripts: new Map(), target: T('1.21.100'), blocks: new Map([['blocks/b.json', block], ['blocks/c.json', '{}']]) }); assert.deepEqual(p.parts.map((x) => [x.id, x.on]), [['manifest', true], ['components', false]]);
  const b = p.build(['manifest', 'components']); assert.deepEqual(b.map((x) => x.pack + '/' + x.path), ['BP/manifest.json', 'RP/manifest.json', 'BP/blocks/b.json']); assert.match(b[2].data, /"format_version": "1\.21\.90", \/\/ mío/); assert.match(b[2].data, /"a:x": \{\}[\s\S]*"a:y": \{\}[\s\S]*friction/); assert.doesNotMatch(b[2].data, /custom_components/);
});
