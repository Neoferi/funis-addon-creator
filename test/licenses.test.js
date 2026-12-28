import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ALLOWED, notices, packageInfo, packagesIn } from '../scripts/licenses.js';

const doc = fs.readFileSync('docs/TERCEROS.md', 'utf8'), pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')), lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8')).packages;
const row = (n) => doc.split('\n').find((l) => l.startsWith(`| \`${n}\` |`));

test('cada dependencia está en docs/TERCEROS.md con su licencia', () => {
  for (const n of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.overrides })) {
    assert.ok(row(n), `Falta «${n}» en docs/TERCEROS.md`);
    for (const l of packageInfo(n).license.replace(/[()]/g, '').split(' OR ')) assert.ok(row(n).includes(l), `${n}: ${l}`);
  }
});
test('ningún paquete instalado tiene una licencia que no se admita', () => {
  for (const [k, v] of Object.entries(lock)) if (k) assert.ok(ALLOWED.has(v.license), `${k}: ${v.license}`);
});
test('los avisos llevan el texto de cada licencia y rechazan lo que no está apuntado', () => {
  const t = notices(['three', 'dompurify', '@vscode/l10n']);
  assert.match(t, /three 0\.\d+\.\d+ \(MIT\)[\s\S]*Permission is hereby granted/); assert.match(t, /Apache License/); assert.match(t, /@vscode\/l10n/);
  assert.throws(() => notices(['undici']), /no está en docs\/TERCEROS\.md/);
  assert.deepEqual(packagesIn([{ outputs: { a: { inputs: { 'node_modules/@a/b/x.js': {}, 'node_modules\\c\\y.js': {}, 'src/z.js': {} } } } }]), ['@a/b', 'c']);
});
