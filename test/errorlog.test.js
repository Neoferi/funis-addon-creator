import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scrub, frames } from '../src/shared/scrub.js';
import { createErrorLog } from '../src/main/errorlog.js';

const SECRET = ['Pepa Ruiz', 'PC-DE-PEPA', 'FuniLandMobs Addon', 'clave-corta-9'];
const BAD = ['Pepa', 'Ruiz', 'PEPA', 'FuniLand', 'Troll', 'troll', 'secreto', 'pepa', 'ejemplo.com', 'Documentos', '192.168', 'clave-corta', 'sk-ant', 'eyJhb'];
const cases = [
  "ENOENT: no such file or directory, open 'C:\\Users\\Pepa Ruiz\\Documentos\\FuniLandMobs Addon BP\\entities\\troll.json'",
  'EBUSY: resource busy or locked, rename C:\\Users\\Pepa Ruiz\\mis cosas\\troll.json.1a2b3c4d.tmp',
  '«entities/troll secreto.json» cambió mientras se guardaba; vuelve a leerlo', 'No existe funiland:troll en entities/troll.json',
  'La carpeta \\\\PC-DE-PEPA\\compartida\\Troll no responde', 'file:///C:/Users/Pepa%20Ruiz/x.js falló', 'fetch failed https://ejemplo.com/pepa?key=secreto',
  'Escribe a pepa.ruiz@ejemplo.com', 'Authorization: Bearer abc.def', 'clave sk-ant-api03-AbCdEf0123456789AbCdEf0123456789', 'token eyJhbGciOiJIUzI1NiJ9abc123def456', 'conectado a 192.168.1.20', 'la clave es clave-corta-9',
  'geometry.troll no existe', 'textures/entity/troll', 'troll.geo.json tiene 3 errores', 'mundo “Casa de Troll” abierto', "Unexpected token 't', \"troll: 3\" is not valid JSON",
];

test('el registro no deja pasar rutas, nombres ni claves', () => {
  for (const c of cases) { const t = scrub(c, SECRET); for (const b of BAD) assert.ok(!t.includes(b), `${c}\n→ ${t}`); }
});
test('conserva lo que sirve para arreglar el fallo', () => {
  assert.equal(scrub("Cannot read properties of undefined (reading 'bones')"), "Cannot read properties of undefined (reading 'bones')");
  assert.match(scrub(cases[0], SECRET), /^ENOENT: no such file or directory, open .*\.json/);
  assert.equal(scrub('this.view.draw is not a function'), 'this.view.draw is not a function');
  assert.deepEqual(frames('TypeError: x\n    at Modeler.build (app://funis/c-5ZZIKT2D.js:12:345)\n    at async C:\\Users\\Pepa\\Funis\\resources\\app.asar\\dist\\main.cjs:3:9\n    at C:\\Users\\Pepa\\otro.js:1:1\n    at node:fs:1:1'), ['Modeler.build c-5ZZIKT2D.js:12:345', 'main.cjs:3:9']);
});
test('agrupa repetidos, tiene un máximo, se guarda y se vacía', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'funis-errores-')), file = path.join(dir, 'errores.json'), make = () => createErrorLog({ file, about: () => ['Funis 1'], secret: () => SECRET });
  try {
    const l = make(), e = Object.assign(new TypeError(cases[0]), { code: 'ENOENT' });
    for (let i = 0; i < 5; i++) l.add('guardar «troll.json»', e);
    assert.equal(l.count, 1); assert.match(l.text(), /5 veces[\s\S]*TypeError ENOENT/);
    l.add('leer', new SyntaxError('Unexpected token t in "troll secreto"')); l.add('raro', null); l.add('raro', { message: { toString() { throw new Error('x'); } } });
    l.flush(); const raw = fs.readFileSync(file, 'utf8'); for (const b of [...BAD, os.userInfo().username]) assert.ok(!raw.includes(b) && !l.text().includes(b), b);
    assert.equal(make().count, l.count, 'sigue al volver a abrir');
    for (let i = 0; i < 300; i++) l.add('muchos' + 'abcdefghij'[i % 10] + 'klmnopqrst'[Math.floor(i / 10) % 10] + 'uvw'[Math.floor(i / 100)], new Error('x')); assert.equal(l.count, 100);
    l.clear(); assert.equal(l.count, 0); assert.match(l.text(), /Sin errores/); assert.equal(make().count, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
