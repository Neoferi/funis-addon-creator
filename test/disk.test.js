// Fallos del disco al guardar: lleno, archivo ocupado por otro programa y corte de golpe. El original debe seguir idéntico.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import * as P from '../src/main/packs.js';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'funis-disco-')), pack = path.join(root, 'Users/Shared/games/com.mojang/development_behavior_packs/Disco BP');
fs.mkdirSync(path.join(pack, 'entities'), { recursive: true });
fs.writeFileSync(path.join(pack, 'manifest.json'), JSON.stringify({ format_version: 2, header: { name: 'Disco', uuid: 'a1111111-1111-4111-8111-111111111111', version: [1, 0, 0] }, modules: [{ type: 'data', uuid: 'a2222222-1111-4111-8111-111111111111', version: [1, 0, 0] }] }));
const REL = 'entities/a.json', FILE = path.join(pack, REL), OLD = Buffer.from('{"viejo":true}\n'.repeat(5000)), NEW = Buffer.from('{"nuevo":true}\n'.repeat(5000)), backups = path.join(root, 'backups');
P.configurePacks({ usersDir: path.join(root, 'Users'), backupDir: backups });
const project = (await P.scanPacks()).projects[0], id = project.bp.id ?? project.bp, reset = () => { fs.writeFileSync(FILE, OLD); return fs.statSync(FILE).mtimeMs; };
const temps = () => fs.readdirSync(root, { recursive: true }).map(String).filter((f) => f.endsWith('.tmp'));
test.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));

test('disco lleno a mitad de escribir: el original queda igual, sin restos y con un mensaje claro', async (t) => {
  const mtime = reset(), real = fsp.writeFile;
  t.mock.method(fsp, 'writeFile', async (f, d, o) => { await real(f, d.subarray(0, 1000), o); throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC', syscall: 'write' }); });
  await assert.rejects(P.writeFile(id, REL, NEW, mtime, true), (e) => P.friendly(e).message === 'No queda espacio en el disco');
  assert.deepEqual(fs.readFileSync(FILE), OLD); assert.equal(fs.statSync(FILE).mtimeMs, mtime); assert.deepEqual(temps(), []);
});
test('disco lleno al copiar al historial: no se guarda, y la copia a medias no aparece como versión', async (t) => {
  const mtime = reset(), before = (await P.history(id, REL)).length;
  t.mock.method(fsp, 'copyFile', async (a, b) => { fs.writeFileSync(b, OLD.subarray(0, 700)); throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC', syscall: 'copyfile' }); });
  await assert.rejects(P.writeFile(id, REL, NEW, mtime, true), { code: 'ENOSPC' });
  assert.deepEqual(fs.readFileSync(FILE), OLD); assert.equal((await P.history(id, REL)).length, before); assert.deepEqual(temps(), []);
});
for (const [share, what] of [['None', 'cerrado del todo'], ['Read', 'que se puede leer pero no sustituir']]) test(`archivo ocupado por otro programa, ${what}`, { skip: process.platform !== 'win32' }, async () => {
  const mtime = reset(), p = spawn('powershell.exe', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${FILE.replaceAll("'", "''")}','Open','Read','${share}'); 'listo'; [void][Console]::In.ReadLine(); $f.Close()`], { windowsHide: true });
  await new Promise((r) => p.stdout.once('data', r));
  try { await assert.rejects(P.writeFile(id, REL, NEW, mtime, true), (e) => /usando|en uso/.test(P.friendly(e).message)); } finally { p.stdin.write('\n'); await new Promise((r) => p.once('close', r)); }
  assert.deepEqual(fs.readFileSync(FILE), OLD); assert.deepEqual(temps(), []);
  assert.ok((await P.writeFile(id, REL, NEW, mtime)).mtime, 'al soltarlo se guarda'); assert.deepEqual(fs.readFileSync(FILE), NEW);
});
test('el programa se corta de golpe a mitad de guardar: queda una versión entera y el resto se rescata', async () => {
  const code = `import * as P from ${JSON.stringify(new URL('../src/main/packs.js', import.meta.url).href)};
    P.configurePacks({ usersDir: ${JSON.stringify(path.join(root, 'Users'))}, backupDir: ${JSON.stringify(backups)} }); const p = (await P.scanPacks()).projects[0], id = p.bp.id ?? p.bp;
    const big = (c) => Buffer.alloc(6e6, c); let m = (await P.readFile(id, ${JSON.stringify(REL)})).mtime; console.log('listo'); for (let i = 0; ; i++) m = (await P.writeFile(id, ${JSON.stringify(REL)}, big(i % 2 ? 'a' : 'b'), m)).mtime;`;
  let left = 0;
  // Cada corte cae en un momento distinto del guardado
  for (let i = 0; i < 5; i++) {
    const p = spawn(process.execPath, ['--input-type=module', '-e', code], { windowsHide: true });
    await new Promise((r) => p.stdout.once('data', r)); await new Promise((r) => setTimeout(r, 35 + i * 23)); p.kill('SIGKILL'); await new Promise((r) => p.once('close', r));
    const d = fs.readFileSync(FILE); assert.ok(d.equals(NEW) || d.equals(OLD) || (d.length === 6e6 && d.every((x) => x === d[0])), 'archivo a medias'); left += temps().length;
  }
  const l = fs.readdirSync(path.join(pack, 'entities')).filter((f) => f.endsWith('.tmp')).map((f) => 'entities/' + f);
  await P.rescue(id, l, -1); assert.deepEqual(fs.readdirSync(path.join(pack, 'entities')), ['a.json']);
  console.log(`# restos tras los cortes: ${left}`);
});
