// Herramientas para Claude y el asistente: avisos sin falsas alarmas y resúmenes cortos.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createJsonService } from '../src/shared/jsonservice.js';
import { groupProblems, printGroups, trimLists } from '../src/shared/report.js';
import { page, chunk, short, MAX_ANSWER } from '../src/main/toolkit.js';

const skip = !fs.existsSync('libs/schemas/known.json') && 'Faltan las librerías (npm run libs)';
const service = () => {
  const s = createJsonService({ base: 'mem://libs/', load: (p) => fs.promises.readFile('libs/schemas/' + p, 'utf8') });
  s.setKnown(JSON.parse(fs.readFileSync('libs/schemas/known.json', 'utf8')));
  let n = 0;
  return async (type, json) => (await s.validate({ uri: 'm' + ++n, type, version: 1, text: typeof json === 'string' ? json : JSON.stringify(json, null, 1) })).items.map((x) => x.message);
};
const id = { identifier: 'demo:x' };

test('features: vertical_search_range vale antes de la 1.26.50 y después se avisa del nombre nuevo', { skip }, async () => {
  const v = service(), f = (format_version, more) => v('bp_feature', { format_version, 'minecraft:snap_to_surface_feature': { description: id, feature_to_snap: 'demo:y', surface: 'floor', ...more } });
  assert.deepEqual(await f('1.13.0', { vertical_search_range: 6 }), []);
  assert.deepEqual(await f('1.26.40', { vertical_search_range: 6 }), []);
  assert.match((await f('1.26.50', { vertical_search_range: 6 })).join(), /search_range/);
  assert.deepEqual(await f('1.26.50', { search_range: 6 }), []);
  assert.match((await f('1.13.0', { vertical_serch_range: 6 })).join(), /vertical_serch_range/, 'un nombre mal escrito se sigue avisando');
});
test('features: places_feature en conditional_list, como lo documenta Mojang', { skip }, async () => {
  const v = service(), f = (x) => v('bp_feature', { format_version: '1.21.0', 'minecraft:conditional_list': { description: id, conditional_features: [x], early_out_scheme: 'condition_success' } });
  assert.deepEqual(await f({ places_feature: 'demo:y', condition: 'q.is_biome(1)' }), []);
  assert.match((await f({ place_feature: 'demo:y', condition: '1' })).join(), /place_feature/);
});
test('modelos antiguos: «geometry.nombre» como clave solo vale en su formato', { skip }, async () => {
  const v = service(), old = { 'geometry.roca': { texturewidth: 16, textureheight: 16, bones: [{ name: 'a', pivot: [0, 0, 0], cubes: [{ origin: [0, 0, 0], size: [1, 1, 1], uv: [0, 0] }] }] } };
  assert.deepEqual(await v('rp_model', { format_version: '1.8.0', ...old }), []);
  assert.deepEqual(await v('rp_model', { format_version: '1.10.0', ...old }), []);
  assert.match((await v('rp_model', { format_version: '1.12.0', ...old })).join(), /geometry\.roca/);
  assert.match((await v('rp_model', { format_version: '1.8.0', geometria: {} })).join(), /geometry/);
});
test('sounds.json: el archivo oficial no da avisos y un valor vacío sí', { skip }, async () => {
  const v = service();
  assert.deepEqual([...new Set(await v('rp_sounds', fs.readFileSync('libs/vanilla/resource_pack/sounds.json', 'utf8')))], []);
  assert.match((await v('rp_sounds', { entity_sounds: { entities: { 'demo:x': { events: {}, variants: { key: null } } } } })).join(), /string/);
  assert.equal((await v('rp_sounds', { block_sounds: { 'demo:x': { events: { romper: 'a' } } } })).length, 1, 'un evento inventado se avisa');
});

test('resumen: agrupa, separa por gravedad e ignora', () => {
  const l = [...Array.from({ length: 60 }, (_, i) => ({ file: `BP/a${i}.json`, line: i, severity: 'warning', message: 'La propiedad «x» no existe aquí.' })), { file: 'BP/b.json', line: 3, severity: 'error', message: 'Falta una coma.' }, { file: 'RP/c.json', line: 1, severity: 'info', message: 'Leve' }];
  const r = groupProblems(l, { level: 'warning' }), t = printGroups(r, { level: 'warning' });
  assert.deepEqual([r.counts, r.groups.length, r.groups[0].severity, r.groups[1].count], [{ error: 1, warning: 60, info: 1 }, 2, 'error', 60]);
  assert.match(t, /×60/); assert.match(t, /57 archivos más/); assert.match(t, /No se detallan: avisos leves/); assert.ok(t.length < 500);
  const q = groupProblems(l, { ignore: [{ message: 'la propiedad «X»', file: 'a5' }, { message: 'Falta una coma' }] });
  assert.deepEqual([q.ignored, q.counts.warning, q.counts.error], [12, 49, 0]);
});
test('listas largas de valores: se recortan sin tocar el resto', () => {
  const vals = Array.from({ length: 300 }, (_, i) => '`mob.sonido_' + i + '`');
  const t = trimLists(`Valores: ${vals.join(', ')}. Fin`);
  assert.ok(t.length < 300, String(t.length)); assert.match(t, /y 288 más/); assert.match(t, /Fin$/);
  assert.equal(trimLists('`a`, `b`, `c`'), '`a`, `b`, `c`');
  const s = performance.now(); trimLists("'a', ".repeat(50000)); assert.ok(performance.now() - s < 1500);
});
test('respuestas largas: por páginas, con el total y cómo seguir, y siempre con un tope', () => {
  const l = Array.from({ length: 950 }, (_, i) => 'archivo' + i), a = page(l, {}, 400, 1000);
  assert.equal(a.split('\n').length, 401); assert.match(a, /del 1 al 400 de 950; sigue con from: 400$/);
  // Siguiendo lo que dice cada página se recorre todo, sin repetir ni saltar nada
  const all = []; for (let from = 0, n = 0; from !== undefined && n < 9; n++) { const t = page(l, { from }, 400, 1000).split('\n'), end = t.at(-1).startsWith('…') ? t.pop() : ''; all.push(...t); from = /from: (\d+)/.exec(end)?.[1]; if (from) from = +from; }
  assert.deepEqual(all, l);
  assert.equal(page(l, { limit: 99999 }, 400, 1000).split('\n').length, 950, 'el máximo manda'); assert.equal(page([], {}), ''); assert.match(page(l, { from: 5000 }), /son 950/); assert.equal(page(['a', 'b'], {}), 'a\nb');
  const text = Array.from({ length: 5000 }, (_, i) => `línea ${i} ` + 'x'.repeat(30)).join('\n'); let got = [], at = 1;
  for (let n = 0; at && n < 20; n++) { const t = chunk(text, { from_line: at, lines: 9999 }); assert.ok(t.length <= MAX_ANSWER, String(t.length)); const m = /\n… del .*from_line: (\d+)$/.exec(t); got.push(m ? t.slice(0, m.index) : t); at = m && +m[1]; }
  assert.equal(got.join('\n'), text); assert.ok(chunk('x'.repeat(200000)).length <= MAX_ANSWER, 'también con una sola línea enorme'); assert.equal(chunk('a\nb'), 'a\nb'); assert.equal(chunk('a\nb\nc', { from_line: 2, lines: 1 }).split('\n')[0], 'b');
  assert.ok(short('y\n'.repeat(100000)).length <= MAX_ANSWER); assert.match(short('y'.repeat(100000)), /100000 letras/); assert.equal(short('hola'), 'hola');
});
