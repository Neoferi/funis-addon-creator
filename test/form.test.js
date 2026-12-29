/** Formularios sacados de los esquemas: campos, tipos y valores con los que empiezan. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, starter, level, childSchemas, FORM } from '../src/shared/formschema.js';
import { createJsonService } from '../src/shared/jsonservice.js';
import { TEMPLATES, TYPES, typeById } from '../src/shared/filetypes.js';
import { MOVED } from '../src/shared/schemafix.js';
import { tryJsonc } from '../src/shared/jsonc.js';

test('todos los esquemas de la lista existen: si las librerías los mueven, hay que enterarse', { skip: !fs.existsSync('libs/schemas/bc') }, () => { for (const t of TYPES) for (const k of ['bc', 'ms']) if (t[k]) assert.ok(fs.existsSync(`libs/schemas/${k}/${t[k]}`) || (MOVED[`${k}/${t[k]}`] && fs.existsSync('libs/schemas/' + MOVED[`${k}/${t[k]}`])), `${t.id}: ${k}/${t[k]}`); });
test('describe junta las alternativas y no se pierde con esquemas que se nombran a sí mismos', () => {
  const s = { oneOf: [{ type: 'integer', minimum: 0 }, { type: 'object', properties: { a: { type: 'string' } }, required: ['a'] }], title: 'Daño', description: 'x' }; s.oneOf.push(s);
  assert.deepEqual(describe([s]).types, ['number', 'object']); assert.equal(describe([s]).title, 'Daño'); assert.equal(describe([s]).whole, true); assert.deepEqual(describe([{ enum: ['a', 'b'] }]), { types: ['string'], options: ['a', 'b'], only: true, whole: false, title: undefined, doc: '' }); assert.equal(describe([{ anyOf: [{ type: 'string' }, { enum: ['a'] }] }]).only, false);
});
test('starter rellena lo obligatorio', () => {
  assert.deepEqual(starter([{ type: 'object', properties: { t: { type: 'string', enum: ['z', 'y'] }, n: { type: 'number', minimum: 2 }, l: { type: 'array', minItems: 1, items: { type: 'boolean' } }, x: {} }, required: ['t', 'n', 'l'] }]), { t: 'z', n: 2, l: [true] }); assert.equal(starter([{ default: 5, type: 'number' }]), 5); const r = { type: 'object', properties: {}, required: ['me'] }; r.properties.me = r; assert.doesNotThrow(() => starter([r]));
});
test('level separa lo que hay de lo que se puede añadir', () => {
  const s = [{ type: 'object', properties: { a: { type: 'number' }, b: { type: 'string', description: 'be' } }, required: ['b'], patternProperties: { '^x_': { type: 'boolean' } } }], l = level({ a: 1, x_1: true, raro: null }, s, '/', 'bp_item'); assert.deepEqual(l.fields.map((f) => [f.key, f.now, f.known]), [['a', 'number', true], ['x_1', 'boolean', true], ['raro', 'null', false]]); assert.deepEqual(l.add.map((x) => [x.key, x.need, x.doc]), [['b', true, 'be']]); assert.equal(l.free, true);
  const k = level(['a', 'b'], [{ type: 'array', items: { type: 'string' } }], '/minecraft:entity/components/minecraft:type_family/family', 'bp_entity'); assert.deepEqual(k.fields.map((f) => f.value), ['a', 'b']); assert.deepEqual(k.item.lists, ['family']); assert.equal(childSchemas([{ items: [{ type: 'number' }], additionalItems: { type: 'string' } }], 1)[0].type, 'string');
});
test('con los esquemas de verdad: criatura, y todas las plantillas tienen campos', { skip: !fs.existsSync('libs/schemas/bc') }, async () => {
  const base = 'app://x/', sv = createJsonService({ base, load: async (p) => fs.readFileSync('libs/schemas/' + p, 'utf8') }), ask = (type, text, paths) => sv.form({ uri: type, version: Math.random(), type, text, paths });
  const mob = JSON.stringify({ format_version: '1.21.40', 'minecraft:entity': { description: { identifier: 'a:b' }, components: { 'minecraft:health': { value: 20 }, 'minecraft:loot': { table: 'loot_tables/a.json' } } } }), E = 'minecraft:entity', { levels: [root, comps, health, loot, no] } = await ask('bp_entity', mob, [[], [E, 'components'], [E, 'components', 'minecraft:health'], [E, 'components', 'minecraft:loot'], ['nada']]);
  assert.deepEqual(root.fields.map((f) => f.key), ['format_version', E]); assert.ok(comps.add.length > 300 && comps.add.some((x) => x.key === 'minecraft:physics' && x.doc)); assert.deepEqual(health.fields[0].types.slice(0, 2), ['number', 'object']); assert.equal(health.fields[0].value, 20); assert.deepEqual(loot.fields[0].lists, ['lootTable']); assert.equal(no, null);
  assert.equal(typeof (await sv.formNew({ uri: 'n', version: 1, type: 'bp_entity', text: mob, path: [E, 'components'], key: 'minecraft:loot' })).value.table, 'string');
  for (const t of TEMPLATES) if (FORM.has(t.id) && typeof t.body === 'string') { const text = t.body.replaceAll('{ns}', 'a').replaceAll('{id}', 'b').replaceAll('{fv}', '1.21.100').replaceAll('{name}', 'B'), j = tryJsonc(text), k = Object.keys(j).find((x) => typeof j[x] === 'object'), r = await ask(t.id, text, [[], [k]]); assert.ok(r.levels[0].fields.length, t.id); assert.ok(r.levels[1].fields.some((f) => f.known) || r.levels[1].add?.length, `${t.id} ${typeById(t.id).label}`); }
  assert.deepEqual(await ask('bp_entity', '{ roto', [[]]), { bad: true });
});
test('renameKey cambia solo el nombre', async () => {
  const { renameKey } = await import('../src/shared/jsonpatch.js'); assert.equal(renameKey('{ "a": { /* x */ "b": 1.0 }, "c": 2 }', ['a', 'b'], 'z"'), '{ "a": { /* x */ "z\\"": 1.0 }, "c": 2 }'); assert.throws(() => renameKey('{"a":1}', ['b'], 'c'), /inesperada/);
});
test('starter con el tipo que se pide', () => {
  const s = [{ oneOf: [{ type: 'number', default: 5 }, { type: 'object', properties: { min: { type: 'number', minimum: 1 } }, required: ['min'] }, { type: 'string' }] }]; assert.equal(starter(s, 0, 'number'), 5); assert.deepEqual(starter(s, 0, 'object'), { min: 1 }); assert.equal(starter(s, 0, 'string'), ''); assert.deepEqual(starter(s, 0, 'array'), []);
});
