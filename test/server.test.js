import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { levelDat, properties, helperPack, parseConsole, report } from '../src/shared/servertest.js';
import { readNbt, toPlain, T } from '../src/shared/nbt.js';

test('el mundo de prueba es plano y activa los experimentos pedidos', () => {
  const b = levelDat({ experiments: ['gametest', 'otro'] }), dv = new DataView(b.buffer), p = toPlain(T.Compound, readNbt(b.subarray(8)).root);
  assert.equal(dv.getInt32(4, true), b.length - 8);
  assert.deepEqual([p.Generator, p.experiments], [2, { gametest: 1, otro: 1, experiments_ever_used: 1, saved_with_toggled_experiments: 1 }]);
  assert.equal(JSON.parse(p.FlatWorldLayers).block_layers.length, 3);
  assert.match(properties({ port: 5, port6: 6 }), /server-port=5\n[\s\S]*allow-list=true|allow-list=true[\s\S]*server-port=5\n/);
});
test('el pack que mide es JavaScript válido, con y sin jugador y con prueba propia', () => {
  const plan = { mob: 'x:t', count: 1, distance: 5, seconds: 2, commands: ['say "hola" ` ${1}'], player: true, natural: false, time: 'day', reach: 3 };
  for (const p of [plan, { ...plan, player: false }, { ...plan, script: 'export default async () => {};' }]) {
    const f = helperPack(p, ['a', 'b']), js = f.get('scripts/main.js');
    execFileSync(process.execPath, ['--input-type=module', '--check'], { input: js });
    assert.equal(js.includes('server-gametest'), p.player); assert.equal(f.has('scripts/prueba.js'), !!p.script);
    assert.equal(JSON.parse(f.get('manifest.json')).dependencies.length, p.player ? 2 : 1); assert.ok(js.includes('${JSON.stringify('), 'sus textos llegan enteros');
  }
});
test('la consola se lee por líneas y el informe no inventa', () => {
  const c = parseConsole(['[2026-10-27 19:17:01:763 INFO] Version: 1.26.71.1', '[2026-10-27 19:17:01:763 INFO] Server started.', '[2026-10-27 19:17:01:763 ERROR] [Scripting] [Mi pack] ReferenceError: x', '    at main.js:3', '[2026-10-27 19:17:01:763 WARN] [Scripting] [FUNIS] {"kind":"done","mob":{"asked":1,"made":0,"why":"Error: no"}}', 'ruido']);
  assert.equal(c.started, true); assert.equal(c.version, '1.26.71.1'); assert.match(c.log.find((x) => x.level === 'error').text, /main\.js:3/); assert.equal(c.marks.length, 1);
  const t = report({ mob: 'x:t', seconds: 1 }, c); assert.match(t, /x:t: no apareció\. Error: no/); assert.match(t, /Errores al cargar/); assert.doesNotMatch(t, /Llegó al jugador/);
  assert.match(report({}, parseConsole([])), /no llegó a arrancar/); assert.match(report({}, parseConsole(['[2026-10-27 19:17:01:763 INFO] Server started.'])), /no respondió/);
});
test('check_scripts avisa de isTamed: el componente desaparece al domar', async () => {
  const { checkScript } = await import('../src/shared/scripts.js'), run = (t) => checkScript('scripts/a.js', t, { dependencies: [] }, () => true).filter((p) => /domesticado/.test(p.message));
  assert.equal(run("if (e.getComponent('minecraft:tameable')?.isTamed) return;").length, 1); assert.equal(run("const m = e.getComponent('minecraft:is_tamed') || e.getComponent('minecraft:tameable')?.isTamed;").length, 0); assert.equal(run("// e.getComponent('tameable').isTamed").length, 0);
});
test('los pasos del jugador simulado se cuentan en palabras', () => {
  const plan = { mob: undefined, natural: false }, L = (o) => ({ marks: o, log: [], started: true, version: '1' }), t = report(plan, L([{ kind: 'did', n: 1, what: 'give a:b', why: '' }, { kind: 'did', n: 2, what: 'hit', why: 'no alcanzó a nadie' }, { kind: 'steps', total: 2, lost: [{ name: 'minecraft:wolf', tamed: true, lost: 4, hits: 1, dead: false }], rows: [{ name: 'minecraft:player', player: true, at: [0, 0, 0], health: 20, props: {} }, { name: 'a:bola', new: true, at: [1, 1, 1], props: { 'a:fase': 2 } }] }, { kind: 'spawners', trial: 1, mob: 0 }, { kind: 'done' }]));
  for (const re of [/Paso 1, give a:b: hecho/, /Paso 2, hit: no alcanzó/, /minecraft:wolf \(domesticado\): 4 en 1 golpes/, /daño a 1 mascota/, /a:bola \(apareció durante los pasos\).*a:fase=2/, /Quedan 1 entidades/, /getMovementVector/, /trial_spawner: colocado así se queda esperando/, /domobspawning está apagado/]) assert.match(t, re);
});
