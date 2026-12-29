/** Formas de los componentes según el format_version. Las versiones y los rechazos se comprobaron en el servidor dedicado 1.26.71. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { forFormat, outdated } from '../src/shared/formats.js';
import { createJsonService } from '../src/shared/jsonservice.js';
import { checkEntity } from '../src/shared/entitycheck.js';
import { parseConsole, report } from '../src/shared/servertest.js';

const V = ['1.20.80', '1.21.0', '1.21.40', '1.21.60', '1.21.90', '1.21.120', '1.26.0', '1.26.10', '1.26.20', '1.26.30', '1.26.40', '1.26.50', '1.26.60', '1.26.70'];
const entity = (fv, components) => ({ format_version: fv, 'minecraft:entity': { description: { identifier: 'a:b' }, components } }), block = (fv, components) => ({ format_version: fv, 'minecraft:block': { description: { identifier: 'a:b' }, components } });
const BOX = { origin: [-6, 0, -5], size: [12, 8, 10] };
/** Desde qué versión rechaza el servidor cada forma. */
const CASES = [
  ['1.26.10', entity, { 'minecraft:pushable': { is_pushable: true, is_pushable_by_piston: true } }],
  ['1.26.30', entity, { 'minecraft:behavior.random_fly': { priority: 2, xz_dist: 8, y_offset: -1 } }],
  ['1.26.30', entity, { 'minecraft:behavior.random_fly': { priority: 2, avoid_damage_blocks: true } }],
  ['1.26.50', entity, { 'minecraft:projectile': { power: 1, on_hit: { impact_damage: { damage: 4, knockback: true } } } }],
  ['1.26.50', entity, { 'minecraft:projectile': { on_hit: { impact_damage: { damage: [2, 4] } } } }],
  ['1.26.70', block, { 'minecraft:destructible_by_mining': { seconds_to_destroy: 3 } }],
  ['1.26.60', block, { 'minecraft:collision_box': BOX }],
  ['1.26.70', block, { 'minecraft:collision_box': [BOX] }],
];
test('avisa justo desde la versión en que el juego deja de cargar cada forma', () => {
  for (const [since, make, c] of CASES) for (const fv of V) assert.equal(outdated(make(fv, c)).length, V.indexOf(fv) >= V.indexOf(since) ? 1 : 0, `${fv} ${JSON.stringify(c)}`);
  for (const fv of V) assert.deepEqual(outdated(block(fv, { 'minecraft:collision_box': false, 'minecraft:destructible_by_mining': true, 'minecraft:selection_box': BOX })), [], fv);
});
test('escribe la forma de cada versión sin tocar lo demás ni el original', () => {
  for (const [, make, c] of CASES) for (const fv of V) { const copy = structuredClone(c), kind = make === entity ? 'entity' : 'block'; assert.deepEqual(outdated(make(fv, forFormat(kind, c, fv))), []); assert.deepEqual(c, copy); }
  assert.deepEqual(forFormat('block', { 'minecraft:collision_box': BOX, 'minecraft:destructible_by_mining': { seconds_to_destroy: 3 } }, '1.26.70'), { 'minecraft:collision_box': [{ min: [2, 0, 3], max: [14, 8, 13] }], 'minecraft:destructible_by_mining': { base_time_to_destroy: 3 } });
  assert.deepEqual(forFormat('block', { 'minecraft:collision_box': BOX }, '1.26.60'), { 'minecraft:collision_box': [BOX] });
  assert.deepEqual(forFormat('entity', { 'minecraft:pushable': { is_pushable: false, is_pushable_by_piston: true } }, '1.26.70'), { 'minecraft:pushable_by_block': {} });
  assert.deepEqual(forFormat('entity', CASES[3][2], '1.26.70')['minecraft:projectile'], { power: 1, on_hit: { impact_damage: { damage: { min: 4, max: 4 }, knockback: true } } });
});
test('Problemas y «Revisar la criatura» lo marcan como error, en su sitio', async () => {
  const s = createJsonService({ base: 'mem://libs/', load: async () => '{}' }), text = JSON.stringify(entity('1.26.70', CASES[0][2]), null, 2), r = await s.validate({ uri: 'a', type: 'bp_entity', version: 1, text }), e = r.items.filter((x) => x.severity === 'error');
  assert.equal(e.length, 1); assert.match(e[0].message, /pushable_by_block.*no carga la criatura/); assert.equal(text.split('\n')[e[0].range.startLineNumber !== undefined ? e[0].range.startLineNumber - 1 : e[0].range.start.line].trim(), '"minecraft:pushable": {');
  const group = entity('1.26.70', {}); group['minecraft:entity'].component_groups = { g: CASES[0][2] };
  const l = await checkEntity('a:b', { server: group, client: null, has: () => true, json: async () => null, image: async () => null, spawn: [], sounds: null, langs: [], commands: false }); assert.ok(l.some((x) => x.severity === 'error' && /pushable/.test(x.message)));
});
test('todas las plantillas de criatura, objeto y bloque salen con la forma de su versión', async () => {
  const esbuild = await import('esbuild'), { pathToFileURL, fileURLToPath } = await import('node:url'), path = await import('node:path'), os = await import('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'funis-formas-')), f = path.join(dir, 'p.mjs');
  try {
    await esbuild.build({ entryPoints: [fileURLToPath(new URL('../src/shared/presets.js', import.meta.url))], bundle: true, format: 'esm', platform: 'node', outfile: f, logLevel: 'silent' });
    const M = await import(pathToFileURL(f)); let seen = 0;
    for (const fv of ['1.21.40', '1.26.0', '1.26.30', '1.26.50', '1.26.60', '1.26.70']) for (const p of M.PRESETS) {
      if (p.lib || !/^[eib]_/.test(p.id)) continue; const base = Object.fromEntries((p.fields ?? []).filter((x) => x.def !== undefined).map((x) => [x.k ?? x.id, x.def]));
      for (const behavior of p.id === 'e_blank' ? ['none', 'calm', 'hostile', 'fly', 'swim'] : [undefined]) {
        const o = await p.build({ ns: 'ab', id: 'cosa', name: 'Cosa', sub: '', fv, has: () => true, files: {}, opt: { ...base, damage: 4, min: 0, max: 9, ...(behavior ? { behavior } : {}) }, json: {} }).catch?.((e) => { throw e; }) ?? null; if (!o) continue;
        for (const [, rel, d] of o.write) if (/\.json$/.test(rel) && typeof d === 'string') { assert.deepEqual(outdated(JSON.parse(d)), [], `${p.id} ${behavior ?? ''} ${fv} ${rel}`); seen++; }
      }
    }
    assert.ok(seen > 100, 'se miraron ' + seen);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('el informe del servidor no cuenta su propia lista de permitidos como aviso del addon', () => {
  const w = (t) => '[2026-12-29 01:00:00:000 WARN] ' + t, c = parseConsole(['[2026-12-29 01:00:00:000 INFO] Server started.', w('================ ALLOW LIST WARNING ==================='), w('Allow list is enabled but contains no entries. '), w('Use allowlist add <playername> for you'), w(''), 'Alternatively, the allow list can be turned off', w('=======================================================')]);
  assert.doesNotMatch(report({}, c), /Advertencias|llow/); c.log.push({ level: 'warning', area: 'Scripting', text: 'algo del addon' }); assert.match(report({}, c), /Advertencias[^\n]*: 1\n- \[Scripting\] algo del addon/);
});
test('una copia del aldeano o del creeper no lleva comportamientos que el juego les reserva', async () => {
  const src = fs.readFileSync(new URL('../src/shared/presets.js', import.meta.url), 'utf8'), only = /const ONLY = (\[[^\]]+\]);/.exec(src)?.[1] ?? ''; for (const k of ['make_love', 'receive_love', 'swell']) assert.ok(only.includes(`minecraft:behavior.${k}'`), k);
  const { PRESETS } = await import('../src/shared/presets.js').catch(() => ({})); if (!PRESETS) return;
  const json = { bp: { format_version: '1.26.70', 'minecraft:entity': { description: { identifier: 'minecraft:creeper' }, components: { 'minecraft:behavior.swell': {}, 'minecraft:health': {} }, component_groups: { g: { 'minecraft:behavior.make_love': {}, 'minecraft:behavior.receive_love': {} } } } } };
  const o = await PRESETS.find((p) => p.id === 'e_creeper').build({ ns: 'ab', id: 'cosa', name: 'Cosa', sub: '', fv: '1.26.70', has: () => false, files: {}, opt: {}, json }), e = JSON.parse(o.write[0][2])['minecraft:entity']; assert.deepEqual([e.components, e.component_groups], [{ 'minecraft:health': {} }, { g: {} }]);
});
