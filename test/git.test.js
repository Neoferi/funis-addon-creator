import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createGit } from '../src/main/git.js';
import { riskyKeys, usesFilters, parseStatus, badBranch } from '../src/shared/gitparse.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fac-git-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));
let n = 0, dirty = false;
const kept = [];
/** Pack de prueba con su propia carpeta. */
function make(files) {
  const id = 'p' + ++n, root = path.join(tmp, id), put = (rel, v) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, v); };
  fs.mkdirSync(root);
  for (const [k, v] of Object.entries(files)) put(k, v);
  return { id, root, put, read: (rel) => fs.readFileSync(path.join(root, rel), 'utf8'), has: (rel) => fs.existsSync(path.join(root, rel)) };
}
const git = createGit({ dir: path.join(tmp, 'datos'), root: (id) => path.join(tmp, id), unsaved: () => dirty, keep: async (id, rel) => { const f = path.join(tmp, id, rel); if (!fs.existsSync(f)) return false; kept.push([id, rel, fs.readFileSync(f, 'utf8')]); return true; } });
const noGit = (await git.available()) ? false : 'Git no está instalado';
const states = (s) => Object.fromEntries(s.files.map((f) => [f.rel, f.state]));

test('git: crear, guardar versiones, ver cambios y volver atrás', { skip: noGit }, async () => {
  const p = make({ 'a.json': '{"v":1}\n', 'ñ carpeta/b.json': 'uno\r\ndos\r\n', 'texto [1].txt': 'x' });
  assert.equal((await git.status(p.id)).repo, false);
  await git.init(p.id);
  await assert.rejects(git.init(p.id), /ya tiene/);
  await git.setWho(p.id, 'Prueba', 'prueba@example.com');
  let s = await git.status(p.id);
  assert.deepEqual([s.branch, s.commit, s.who.name], ['main', null, 'Prueba']);
  assert.deepEqual(states(s), { '.gitignore': 'new', 'a.json': 'new', 'texto [1].txt': 'new', 'ñ carpeta/b.json': 'new' });
  assert.deepEqual(await git.log(p.id), []);
  // Solo entra lo elegido
  await git.commit(p.id, ['a.json', '.gitignore'], '-- primera\ncon dos líneas');
  assert.deepEqual(states(await git.status(p.id)), { 'texto [1].txt': 'new', 'ñ carpeta/b.json': 'new' });
  await git.commit(p.id, ['ñ carpeta/b.json', 'texto [1].txt'], 'segunda');
  assert.equal(p.read('ñ carpeta/b.json'), 'uno\r\ndos\r\n');
  p.put('a.json', '{"v":2}\n'); fs.rmSync(path.join(p.root, 'texto [1].txt')); p.put('nuevo.json', 'n');
  assert.deepEqual(states(await git.status(p.id)), { 'a.json': 'changed', 'nuevo.json': 'new', 'texto [1].txt': 'deleted' });
  assert.equal(Buffer.from(await git.file(p.id, 'a.json')).toString(), '{"v":1}\n');
  assert.equal(await git.file(p.id, 'nuevo.json'), null);
  await git.commit(p.id, ['a.json', 'nuevo.json', 'texto [1].txt'], 'tercera');
  const log = await git.log(p.id);
  assert.deepEqual(log.map((x) => x.message), ['tercera', 'segunda', '-- primera con dos líneas']);
  assert.equal(log[0].author, 'Prueba');
  assert.deepEqual((await git.changes(p.id, log[0].hash)).map((f) => f.state), ['changed', 'new', 'deleted']);
  assert.equal((await git.changes(p.id, log[2].hash)).length, 2);
  // Volver a la segunda: lo que cambia pasa antes al historial y las versiones siguen ahí
  p.put('a.json', '{"v":3}\n'); p.put('suelto.txt', 'mío'); kept.length = 0;
  const r = await git.restore(p.id, log[1].hash);
  assert.deepEqual([p.read('a.json'), p.read('texto [1].txt'), p.has('nuevo.json'), p.read('suelto.txt')], ['{"v":1}\n', 'x', false, 'mío']);
  assert.deepEqual(kept.map((x) => x[1] + '=' + x[2]).sort(), ['a.json={"v":3}\n', 'nuevo.json=n']);
  assert.deepEqual([r.files, r.kept, (await git.log(p.id)).length], [3, 2, 3]);
  await git.commit(p.id, (await git.status(p.id)).files.map((f) => f.rel), 'vuelta');
  assert.equal((await git.status(p.id)).files.length, 0);
  // Descartar un archivo
  p.put('a.json', 'mal'); p.put('otro.json', 'x');
  assert.equal(await git.discard(p.id, ['a.json', 'otro.json']), 1);
  assert.deepEqual([p.read('a.json'), p.has('otro.json')], ['{"v":1}\n', true]);
});

test('git: ramas, unión y choques', { skip: noGit }, async () => {
  const p = make({ 'a.txt': 'base\n', 'b.txt': 'base\n' });
  await git.init(p.id); await git.setWho(p.id, 'P', 'p@example.com');
  await assert.rejects(git.createBranch(p.id, 'x'), /primera versión/);
  const all = async (m) => git.commit(p.id, (await git.status(p.id)).files.map((f) => f.rel), m);
  await all('1');
  await git.createBranch(p.id, 'jefe/ñu');
  p.put('b.txt', 'rama\n'); await all('2');
  await git.switchBranch(p.id, 'main'); assert.equal(p.read('b.txt'), 'base\n');
  assert.deepEqual((await git.status(p.id)).branches, ['jefe/ñu', 'main']);
  // Un cambio que se perdería impide cambiar de rama
  p.put('b.txt', 'sin guardar\n'); await assert.rejects(git.switchBranch(p.id, 'jefe/ñu'), /se perderían/); assert.equal(p.read('b.txt'), 'sin guardar\n');
  await assert.rejects(git.merge(p.id, 'jefe/ñu'), /Guarda antes/);
  await git.discard(p.id, ['b.txt']);
  p.put('a.txt', 'main\n'); await all('3');
  assert.equal(await git.merge(p.id, 'jefe/ñu'), true);
  assert.deepEqual([p.read('a.txt'), p.read('b.txt')], ['main\n', 'rama\n']);
  await git.switchBranch(p.id, 'jefe/ñu'); p.put('a.txt', 'otro\n'); await all('4');
  await git.switchBranch(p.id, 'main');
  await assert.rejects(git.merge(p.id, 'jefe/ñu'), /a\.txt.*No se ha tocado nada/);
  assert.deepEqual([p.read('a.txt'), (await git.status(p.id)).files.length], ['main\n', 0]);
  dirty = true;
  await assert.rejects(git.switchBranch(p.id, 'jefe/ñu'), /sin guardar/); await assert.rejects(git.restore(p.id, 'a'.repeat(40)), /sin guardar/);
  dirty = false;
  for (const b of ['-f', '../x', 'a b', 'x.lock', '', 'a..b', 'HEAD', '@{-1}']) await assert.rejects(git.switchBranch(p.id, b), undefined, b);
  for (const b of ['--output=x', 'HEAD', 'main', null]) await assert.rejects(git.restore(p.id, b), /no válida/);
  for (const f of ['../fuera', '.git/config', 'x/.GIT/hooks/a', 'a\0b', '']) await assert.rejects(git.commit(p.id, [f], 'x'), /no válidos/);
});

test('git: un repositorio malicioso no ejecuta nada', { skip: noGit }, async () => {
  const p = make({ 'a.txt': 'uno\n' }), mark = path.join(tmp, 'EJECUTADO'), run = `echo mal > "${mark.replaceAll('\\', '/')}"`, cfg = path.join(p.root, '.git', 'config');
  await git.init(p.id); await git.setWho(p.id, 'P', 'p@example.com');
  // Hooks: ninguno se ejecuta en ninguna operación
  fs.mkdirSync(path.join(p.root, '.git', 'hooks'), { recursive: true });
  for (const k of ['pre-commit', 'commit-msg', 'prepare-commit-msg', 'post-commit', 'post-checkout', 'pre-merge-commit', 'post-merge', 'post-index-change', 'reference-transaction', 'fsmonitor-watchman']) fs.writeFileSync(path.join(p.root, '.git', 'hooks', k), `#!/bin/sh\n${run}\n`, { mode: 0o755 });
  await git.commit(p.id, ['a.txt'], '1'); await git.createBranch(p.id, 'r'); p.put('a.txt', 'dos\n'); await git.commit(p.id, ['a.txt'], '2');
  const log = await git.log(p.id);
  await git.switchBranch(p.id, 'main'); await git.merge(p.id, 'r'); await git.restore(p.id, log[1].hash); await git.discard(p.id, ['a.txt']); await git.status(p.id);
  assert.equal(fs.existsSync(mark), false);
  // Ajustes que lanzan programas: el repositorio ni se abre
  const good = fs.readFileSync(cfg, 'utf8');
  for (const bad of [`[core]\n\tfsmonitor = ${run}`, '[core]\n\thooksPath = x', `[filter "x"]\n\tclean = ${run}`, `[diff "x"]\n\ttextconv = ${run}`, `[diff]\n\texternal = ${run}`, `[merge "x"]\n\tdriver = ${run}`, '[include]\n\tpath = ../otro', '[core]\n\tworktree = ..', `[gpg]\n\tprogram = ${run}`, '[extensions]\n\tworktreeConfig = true', `[alias]\n\tstatus = !${run}`]) {
    fs.writeFileSync(cfg, good + '\n' + bad + '\n');
    for (const op of [() => git.status(p.id), () => git.log(p.id), () => git.commit(p.id, ['a.txt'], 'x'), () => git.file(p.id, 'a.txt')]) await assert.rejects(op(), { code: 'RISKY' }, bad);
  }
  fs.writeFileSync(cfg, good);
  // Filtros como Git LFS: se puede mirar, no escribir
  p.put('sub/.gitattributes', '*.png filter=lfs diff=lfs\n'); p.put('b.txt', 'x');
  assert.ok((await git.status(p.id)).files.length); await assert.rejects(git.commit(p.id, ['b.txt'], 'x'), /LFS/);
  fs.rmSync(path.join(p.root, 'sub'), { recursive: true });
  // Datos fuera del pack
  fs.writeFileSync(path.join(p.root, '.git', 'commondir'), '../..'); await assert.rejects(git.status(p.id), /otra carpeta/);
  const q = make({ '.git': 'gitdir: ../' + p.id + '/.git' }); await assert.rejects(git.status(q.id), /otra carpeta/);
  assert.equal(fs.existsSync(mark), false);
});

test('git: lectura de respuestas', () => {
  const s = parseStatus(['# branch.oid (initial)', '# branch.head main', '1 .M N... 100644 100644 100644 a b con espacio.json', 'u UU N... 1 2 3 4 a b c choque.json', '? nuevo.json', ''].join('\0'));
  assert.deepEqual(s, { branch: 'main', commit: null, files: [{ rel: 'choque.json', state: 'conflict' }, { rel: 'con espacio.json', state: 'changed' }, { rel: 'nuevo.json', state: 'new' }] });
  assert.deepEqual(riskyKeys('core.bare\0remote.origin.url\0remote.origin.uploadpack\0core.sshcommand\0'), ['remote.origin.uploadpack', 'core.sshcommand']);
  assert.ok(usesFilters('*.png  filter=lfs') && !usesFilters('# a filter=x\n* text=auto'));
  assert.equal(badBranch('fase-1/ñ'), null);
});
