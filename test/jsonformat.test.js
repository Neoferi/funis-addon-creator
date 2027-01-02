// Formato del JSON al guardar: solo cambian espacios y saltos de línea.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse } from 'jsonc-parser';
import { formatJson, formatEdits, applyEdits, moveOffset } from '../src/shared/jsonformat.js';
import { pretty } from '../src/shared/geo.js';
const bare = (s) => { let o = '', q = false; for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { o += c; if (c === '\\') o += s[++i]; else if (c === '"') q = false; } else if (c === '"') { q = true; o += c; } else if (!/\s/.test(c)) o += c; } return o; };
/** Formatea, comprueba que no se pierde nada y que la segunda vez no cambia. */
const f = (s) => { const r = formatJson(s); assert.equal(bare(r), bare(s), 'solo cambian los espacios'); assert.equal(formatJson(r), r, 'la segunda vez no cambia nada'); assert.deepEqual(parse(r), parse(s)); return r; };

test('el ejemplo del encargo', () => {
  const s = `{"format_version":"1.21.0","minecraft:entity":{"description":{"identifier":"a:b"},
"components":{"minecraft:type_family":{"family":["mob","monster"]},
      "minecraft:collision_box":{"width":0.6,"height":1.8}}}}`;
  assert.equal(f(s), `{
  "format_version": "1.21.0",
  "minecraft:entity": {
    "description": {
      "identifier": "a:b"
    },
    "components": {
      "minecraft:type_family": {
        "family": ["mob", "monster"]
      },
      "minecraft:collision_box": {
        "width": 0.6,
        "height": 1.8
      }
    }
  }
}`);
});
test('comentarios, comas finales y números tal como están', () => {
  assert.equal(f('{"a":1.0,// uno\n"b":[1,2,],/* dos */"c":1e3,\n// tres\n"d":{},}'), '{\n  "a": 1.0, // uno\n  "b": [1, 2,],\n  /* dos */ "c": 1e3,\n  // tres\n  "d": {},\n}');
  assert.equal(f('[1, // x\n2]'), '[\n  1, // x\n  2\n]', 'una lista con comentarios no se junta');
  assert.equal(f('// hola\n{"a":[ ]}\n// fin\n'), '// hola\n{\n  "a": []\n}\n// fin\n');
  for (const s of ['{"a"/*x*/:/*y*/1/*z*/,"b":2}', '{/*x*/}', '[/*x*/1]', '{"a":1//x\n,"b":2}', '{"a":1,//x\n//y\n"b":2//z\n}', '{"a":[1,2/*q*/]}', '/* a\n   b */{"a":1}', '{"a":1}//x', '{"a":1,\n/*x*/\n\n/*y*/"b":1}']) f(s);
});
test('CRLF, tabuladores y espacios del archivo', () => {
  const r = f('{\r\n"a":{"b":[1,2]}\r\n}\r\n'); assert.equal(r, '{\r\n  "a": {\r\n    "b": [1, 2]\r\n  }\r\n}\r\n');
  assert.equal(f('{\n\t"a": {"b":1}\n}'), '{\n\t"a": {\n\t\t"b": 1\n\t}\n}'); assert.equal(f('{\n    "a": {"b":1}\n}'), '{\n    "a": {\n        "b": 1\n    }\n}');
});
test('corchetes y barras dentro de textos', () => { assert.equal(f('{"a":"[1, 2] {x} // no","b":["q.a[0]","/*"]}'), '{\n  "a": "[1, 2] {x} // no",\n  "b": ["q.a[0]", "/*"]\n}'); });
test('una línea en blanco puesta a propósito se respeta', () => { assert.equal(f('{\n\n  "a": 1,\n\n\n\n  "b": 2\n\n}'), '{\n  "a": 1,\n\n  "b": 2\n}'); });
test('un JSON roto no se toca', () => { for (const s of ['{"a":1 "b":2}', '{"a":[1,2}', '{"a":"b}', '{"a":1} x', '{"a":1,,}', '{"a":"\\x"}', '', '  ', '{"a": /* sin cerrar', '{a:1}']) { assert.equal(formatEdits(s), null, s); assert.equal(formatJson(s), s); } });
test('listas: cortas en una línea; con objetos, otras listas o muy largas, abiertas', () => {
  assert.equal(f('{"a":[[0,1],[2,3]],"b":[{"c":1}],"d":[true,false]}'), '{\n  "a": [\n    [0, 1],\n    [2, 3]\n  ],\n  "b": [\n    {\n      "c": 1\n    }\n  ],\n  "d": [\n    true,\n    false\n  ]\n}');
  assert.ok(f(JSON.stringify({ a: Array(300).fill(123) })).split('\n').length > 300);
});
test('un modelo queda como lo guarda el taller 3D', () => {
  const g = { format_version: '1.12.0', 'minecraft:geometry': [{ description: { identifier: 'geometry.a', texture_width: 16, visible_bounds_offset: [0, 1.5, 0] }, bones: [{ name: 'a', pivot: [0, 0, 0], cubes: [{ origin: [-1.25, 0, 2], size: [1, 2, 3], uv: { north: { uv: [0, 0], uv_size: [1, 2] } } }] }] }] }, r = f(JSON.stringify(g));
  for (const k of ['"origin": [-1.25, 0, 2]', '"size": [1, 2, 3]', '"pivot": [0, 0, 0]', '"uv": [0, 0]']) assert.ok(r.includes(k), k);
  for (const tab of ['\t', '  ', '    ']) assert.equal(formatJson(pretty(g, tab)), pretty(g, tab), 'no cambia lo que ya guardó el taller');
});
test('las posiciones siguen a su texto', () => { const s = '{"a":1,"b":[1,\n2],"c":"x"}', e = formatEdits(s), r = applyEdits(s, e); for (const k of ['"a"', '"b"', '2]', '"c"', '"x"']) assert.equal(moveOffset(e, s.indexOf(k)), r.indexOf(k), k); });
test('archivos oficiales: datos idénticos y segunda vez igual', { skip: !fs.existsSync(new URL('../libs/vanilla/', import.meta.url)) }, () => {
  let n = 0; for (const d of ['behavior_pack/entities', 'resource_pack/models/entity', 'resource_pack/particles', 'resource_pack/animations']) { const dir = new URL(`../libs/vanilla/${d}/`, import.meta.url); for (const x of fs.readdirSync(dir).filter((y) => y.endsWith('.json')).slice(0, 60)) { const s = fs.readFileSync(new URL(x, dir), 'utf8').replace(/^\uFEFF/, ''); if (formatEdits(s)) { f(s); n++; } } }
  assert.ok(n > 150, 'solo ' + n);
});
test('un archivo grande tarda poco', () => { const s = JSON.stringify({ a: Array.from({ length: 12000 }, (_, i) => ({ n: 'x' + i, v: [i, 1, 2], o: { p: true, q: null } })) }), t = performance.now(); formatEdits(s); assert.ok(performance.now() - t < 1500); });
