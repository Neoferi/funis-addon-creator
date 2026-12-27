import { test } from 'node:test';
import assert from 'node:assert/strict';
import { indexFile, needsContent, mergeIndex, touched } from '../src/shared/indexer.js';
import { review, mentions } from '../src/shared/usage.js';

/** Revisa un addon escrito a mano: { 'BP/ruta': contenido }. */
async function check(files) {
  const packs = { BP: new Map(), RP: new Map() }, all = Object.entries(files).map(([p, v]) => [p.slice(0, 2), p.slice(3), typeof v === 'string' ? v : JSON.stringify(v)]);
  for (const [k, rel, text] of all) { const e = indexFile(k, rel, needsContent(rel) ? text : null); if (e.length) packs[k].set(rel, e); }
  const r = await review(Object.entries(packs), async (add) => { for (const [k, rel, text] of all) if (mentions(rel)) add(k, rel, text); });
  return { orphans: r.orphans.map((x) => x.name).sort(), repeated: r.repeated.map((x) => [x.name, x.rel, x.other]) };
}
const client = (id, o) => ({ 'minecraft:client_entity': { description: { identifier: id, ...o } } });
const geo = (...ids) => ({ 'minecraft:geometry': ids.map((identifier) => ({ description: { identifier }, bones: [] })) });

test('lo que se usa en cualquier sitio no aparece como sobrante', async () => {
  const r = await check({
    'RP/entity/a.json': client('demo:a', { textures: { default: 'textures/entity/A' }, geometry: { default: 'geometry.a' }, animations: { x: 'animation.a.idle' }, render_controllers: ['controller.render.a'] }),
    'RP/models/entity/a.geo.json': geo('geometry.a'), 'RP/textures/entity/a.png': '', 'RP/animations/a.json': { animations: { 'animation.a.idle': {} } }, 'RP/render_controllers/a.json': { render_controllers: { 'controller.render.a': {} } },
    'RP/textures/item_texture.json': { texture_data: { llave: { textures: 'textures/items/mi llave' } } }, 'RP/textures/items/mi llave.png': '', 'BP/items/llave.json': { 'minecraft:item': { description: { identifier: 'demo:llave' }, components: { 'minecraft:icon': 'llave' } } },
    'BP/loot_tables/a.json': {}, 'BP/functions/f.mcfunction': 'loot spawn ~~~ loot "a"', 'BP/loot_tables/cofre/b.json': {}, 'BP/structures/c.mcstructure': '\0\x08LootTable\x1floot_tables/cofre/b.json\x01',
    'RP/particles/p.json': { particle_effect: { description: { identifier: 'demo:p' } } }, 'BP/scripts/main.js': "dim.spawnParticle('demo:p', l); form.button('x', `textures/iconos/${n}`);", 'RP/textures/iconos/oro.png': '',
    'RP/textures/blocks/x.png': '', 'RP/textures/blocks/x_n.png': '', 'RP/textures/blocks/x.texture_set.json': { 'minecraft:texture_set': { color: 'x', normal: 'x_n' } },
    'RP/textures/ui/boton.png': '', 'RP/pack_icon.png': '', 'BP/functions/suelta.mcfunction': 'say hola',
  });
  assert.deepEqual(r, { orphans: [], repeated: [] });
});

test('se encuentra lo que nadie usa y lo que está dos veces', async () => {
  const r = await check({
    'RP/models/entity/a.geo.json': geo('geometry.sola'), 'RP/textures/items/vieja.png': '', 'RP/textures/textures_list.json': ['textures/items/vieja'], 'BP/loot_tables/nada.json': {},
    'BP/items/uno.json': { 'minecraft:item': { description: { identifier: 'demo:x' } } }, 'BP/items/dos.json': { 'minecraft:item': { description: { identifier: 'demo:x' } } }, 'RP/texts/en_US.lang': 'geometry.sola=1',
  });
  assert.deepEqual(r.orphans, ['geometry.sola', 'loot_tables/nada.json', 'textures/items/vieja']);
  assert.deepEqual(r.repeated, [['demo:x', 'items/uno.json', 'items/dos.json']]);
  // Un modelo que hereda de otro lo usa, también dentro del mismo archivo
  assert.deepEqual((await check({ 'RP/models/entity/v.json': { 'geometry.base': {}, 'geometry.hijo:geometry.base': {} } })).orphans, ['geometry.hijo']);
});

test('al guardar solo viajan las listas del índice que cambian', () => {
  const e = [['entity', 'demo:a'], ['family', 'mob']];
  assert.equal(touched(e, [['family', 'mob'], ['entity', 'demo:a']]).size, 0);
  assert.deepEqual([...touched(e, [['entity', 'demo:b'], ['family', 'mob']])], ['entity']);
  assert.deepEqual([...touched(undefined, [['item', 'demo:i']])], ['item']);
  const files = [['p', new Map([['a.json', e]])]];
  assert.deepEqual(mergeIndex(files, new Set(['entity', 'item'])), { entity: [['demo:a', ['p', 'a.json']]], item: [] });
  assert.deepEqual(Object.keys(mergeIndex(files)), ['entity', 'family']);
});
