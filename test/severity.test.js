// Gravedad de los avisos: rojo lo que no se puede leer, amarillo lo que está mal seguro, azul lo dudoso.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createJsonService } from '../src/shared/jsonservice.js';
import { judgeRef, prefixesOf, couldOwn } from '../src/shared/refs.js';
import { cleanEditor, DEFAULTS } from '../src/shared/editorprefs.js';
import { jsonType } from '../src/shared/filetypes.js';
const here = (f) => new URL('../libs/' + f, import.meta.url), libs = fs.existsSync(here('schemas/known.json'));
const s = createJsonService({ base: 'mem://libs/', load: (p) => fs.promises.readFile(here('schemas/' + p), 'utf8') }); let n = 0;
const run = async (kind, rel, o) => { const uri = 's' + n++, r = await s.validate({ uri, type: jsonType(kind, rel)?.id, version: 1, text: typeof o === 'string' ? o : JSON.stringify(o) }); s.close({ uri }); return r; };
const index = new Map(Object.entries({ entity: ['demo:lobo'], item: ['demo:llave'], block: ['demo:roca'] }).map(([k, l]) => [k, new Map(l.map((x) => [x, 1]))]));
const world = { has: (l, v) => !!index.get(l)?.has(v), own: prefixesOf(index), packs: { BP: true, RP: true }, vanilla: true };
const j = (value, lists, more = {}, w = {}) => judgeRef({ value, lists: lists.split(' '), ...more }, { ...world, ...w });

test('referencias: amarillo si es seguro, azul si puede venir de otro pack', () => {
  assert.equal(j('grupo', '', { lists: [], local: true }), 'warning'); assert.equal(j('demo:fantasma', 'entity', { quiet: true }), 'warning'); assert.equal(j('Demo:Fantasma', 'entity'), 'warning');
  assert.equal(j('otro:fantasma', 'entity', { quiet: true }), null); assert.equal(j('otro:fantasma', 'entity'), 'info'); assert.equal(j('textures/entity/x', 'texture'), 'info'); assert.equal(j('geometry.demo.x', 'geometry'), 'info'); assert.equal(j('loot_tables/x.json', 'lootTable'), 'info');
});
test('referencias: lo que no es un fallo no se señala', () => {
  assert.equal(j('demo:roca', 'item', { quiet: true }), null, 'un bloque también es un objeto'); assert.equal(j('demo:lobo_spawn_egg', 'item', { quiet: true }), null, 'el huevo de una criatura');
  assert.equal(j('demo:x', 'entity', { quiet: true }, { packs: { RP: true } }), null, 'sin el pack de comportamiento no se sabe'); assert.equal(j('demo:x', 'entity', {}, { packs: { RP: true } }), 'info');
  assert.equal(j('textures/x', 'texture', {}, { vanilla: false }), null, 'sin los datos de Minecraft no se adivina'); assert.ok(!prefixesOf(new Map([['entity', new Map([['minecraft:cow', 1]])]])).has('minecraft'));
  assert.equal(couldOwn({ lists: ['family'] }, 'demo:x'), false); assert.equal(couldOwn({ lists: ['entity'] }, 'demo:x<demo:y>'), false);
});
test('preferencias: lo que no vale se ignora', () => { assert.deepEqual(cleanEditor({ size: 999, wrap: 'sí', auto: true, otra: 1 }), { ...DEFAULTS, auto: true }); assert.equal(DEFAULTS.formatJson, true); assert.equal(DEFAULTS.formatJs, false); assert.equal(DEFAULTS.auto, false); });
test('rojo solo la sintaxis; amarillo componente, tipo y propiedad; azul los esquemas incompletos', { skip: !libs }, async () => {
  s.setKnown(JSON.parse(fs.readFileSync(here('schemas/known.json'), 'utf8')));
  const ent = (c, d = { identifier: 'a:b' }) => ({ format_version: '1.21.0', 'minecraft:entity': { description: d, components: c } }), sev = (r) => [...new Set(r.items.map((x) => x.severity))];
  assert.deepEqual(sev(await run('BP', 'entities/a.json', '{"format_version":"1.21.0","minecraft:entity":{"description":{"identifier":"a:b"},"components":{}}')), ['error']);
  for (const o of [ent({ 'minecraft:helth': { value: 1 } }), ent({ 'minecraft:health': { value: 'x' } }), ent({ 'minecraft:health': { value: 1, valor: 2 } }), { format_version: '1.21.0' }]) assert.deepEqual(sev(await run('BP', 'entities/a.json', o)), ['warning'], JSON.stringify(o));
  assert.deepEqual(sev(await run('RP', 'sounds.json', { nada_de_esto: 1 })).filter((x) => x !== 'info'), []);
});
// Mojang dejó en sus archivos estos usos de grupos que no define en ningún sitio: son avisos ciertos, no falsas alarmas
const LEFT = new Set(['armadillo minecraft:scanning', 'bee collect_nectar', 'breeze minecraft:playing_idle_ground_sound', 'ocelot minecraft:ocelot_leashed', 'salmon adult', 'tropicalfish adult', 'zombie minecraft:on_foot', 'zombie_nautilus minecraft:zombie_nautilus_tame_unmounted']);
test('nombres internos de los archivos oficiales: ninguna falsa alarma', { skip: !libs }, async () => {
  const bad = []; let c = 0;
  for (const [kind, dir] of [['BP', 'vanilla/behavior_pack/'], ['RP', 'vanilla/resource_pack/']]) for (const f of fs.readdirSync(here(dir), { recursive: true }).map((x) => String(x).replaceAll('\\', '/')).filter((x) => /^(entit|attach|animation_con).*\.json$/.test(x))) { c++; for (const r of (await run(kind, f, fs.readFileSync(here(dir + f), 'utf8').replace(/^\uFEFF/, ''))).refs) { const k = `${f.split('/').pop().slice(0, -5)} ${r.value}`; if (r.local && !r.quiet && !LEFT.has(k)) bad.push(k); } }
  assert.ok(c > 300, 'solo ' + c); assert.deepEqual(bad, []);
});
