import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { IPC, EVENTS } from '../src/shared/ipc.js';

test('la ventana y el sistema comparten una sola lista de funciones', () => {
  const read = (d) => fs.readdirSync(new URL(d, import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(new URL(d + f, import.meta.url), 'utf8')).join('\n');
  const main = read('../src/main/'), ui = read('../src/renderer/'), names = (s, re) => [...new Set([...s.matchAll(re)].map((m) => m[1]))].sort();
  assert.deepEqual(names(main, /(?<![.\w])handle\('(\w+)'/g), Object.keys(IPC).sort());
  assert.deepEqual(names(ui, /\bapi\('(\w+)'/g).filter((n) => !Object.hasOwn(IPC, n)), []);
  assert.deepEqual(names(main, /\bsend\('(\w+)'/g).filter((n) => !EVENTS.includes(n)), []);
  const src = fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8'), types = src.slice(src.indexOf('const T = {'), src.indexOf('function handle('));
  for (const [n, t] of Object.entries(IPC)) for (const c of t) assert.match(types, new RegExp('\\b' + c + ': '), n + ': ' + c);
});
