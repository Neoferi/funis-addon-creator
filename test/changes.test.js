// Encargos: lo que Claude cambia en varias llamadas se deshace de una vez, sin pisar lo que el usuario editó.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as P from '../src/main/packs.js';
import { createChanges } from '../src/main/changes.js';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fac-encargo-')), bp = path.join(root, 'Users/Shared/games/com.mojang/development_behavior_packs/Demo BP');
fs.mkdirSync(path.join(bp, 'functions'), { recursive: true });
fs.writeFileSync(path.join(bp, 'manifest.json'), JSON.stringify({ format_version: 2, header: { name: 'Demo BP', description: 'x', uuid: 'a1111111-1111-4111-8111-111111111111', version: [1, 0, 0], min_engine_version: [1, 21, 100] }, modules: [{ type: 'data', uuid: 'a2222222-1111-4111-8111-111111111111', version: [1, 0, 0] }] }));
P.configurePacks({ usersDir: path.join(root, 'Users'), backupDir: path.join(root, 'copias') });
const id = (await P.scanPacks()).projects[0].bp.id, file = path.join(root, 'cambios.json');
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

const at = (f) => path.join(bp, 'functions', f + '.mcfunction'), read = (f) => (fs.existsSync(at(f)) ? fs.readFileSync(at(f), 'utf8') : null);
const make = () => createChanges({ file, trash: async (i, rel) => { const note = await P.keepAll(i, rel); fs.rmSync(path.join(bp, rel)); note(); }, ids: () => [id], dirty: async () => [] });
/** Lo que hace una herramienta: leer y guardar con la fecha que vio. */
const write = async (f, text) => { const rel = `functions/${f}.mcfunction`, old = await P.readFile(id, rel).catch(() => null), r = await P.writeFile(id, rel, Buffer.from(text), old?.mtime ?? null); assert.ok(r.mtime); };
const begin = () => { fs.rmSync(file, { force: true }); for (const f of ['a', 'b', 'c', 'z']) fs.rmSync(at(f), { force: true }); fs.writeFileSync(at('a'), 'say uno'); fs.writeFileSync(at('b'), 'say be'); return make(); };

test('un encargo de varias llamadas se deshace en un paso y se puede rehacer', async () => {
  const c = begin(); c.startTask('s1', 'Jefe de hielo');
  await c.runTask('s1', 'Claude: write_file', () => write('a', 'say dos')); await c.runTask('s1', 'Claude: write_file', () => write('b', 'say cambiado')); await c.runTask('s1', 'Claude: edit_file', () => write('a', 'say tres')); await c.runTask('s1', 'Claude: write_file', () => write('c', 'say nuevo'));
  const l = await c.list(); assert.equal(l.length, 4); assert.ok(l.every((g) => g.task.label === 'Jefe de hielo' && g.task.n === l[0].task.n));
  const r = await c.undo(l[2].n, 'task', 'Deshacer: Claude: Jefe de hielo');
  assert.deepEqual([read('a'), read('b'), read('c'), r.done, r.left], ['say uno', 'say be', null, 3, []]);
  const again = await c.list(); assert.ok(again.slice(1).every((g) => g.undone)); assert.equal(again[0].undone, false);
  await c.undo(again[0].n, false, 'Rehacer'); assert.deepEqual([read('a'), read('b'), read('c')], ['say tres', 'say cambiado', 'say nuevo']);
});

test('lo que el usuario editó después no se toca y se dice cuál es', async () => {
  const c = begin(); c.startTask('s1', 'Uno');
  await c.runTask('s1', 'Claude: write_file', () => write('a', 'say dos')); await c.runTask('s1', 'Claude: write_file', () => write('b', 'say cambiado'));
  fs.writeFileSync(at('b'), 'say mío');
  const r = await c.undo((await c.list())[0].n, 'task', 'x'); assert.deepEqual([read('a'), read('b')], ['say uno', 'say mío']); assert.match(JSON.stringify(r.left), /functions\/b\.mcfunction.*se cambió después/);
});

test('lo que el usuario editó entre dos llamadas vuelve a quedar como él lo dejó', async () => {
  const c = begin(); c.startTask('s1', 'Uno'); await c.runTask('s1', 'Claude: write_file', () => write('a', 'say dos'));
  fs.writeFileSync(at('a'), 'say mío'); await c.runTask('s1', 'Claude: edit_file', () => write('a', 'say mío y de Claude'));
  await c.undo((await c.list())[0].n, 'task', 'x'); assert.equal(read('a'), 'say mío');
});

test('cada conexión y cada petición llevan su propio encargo', async () => {
  const c = begin(); c.startTask('s1', 'Uno'); await c.runTask('s1', 'Claude: write_file', () => write('a', 'say dos'));
  await c.runTask('s2', 'Claude: write_file', () => write('b', 'say de otra conexión')); c.startTask('s1', 'Dos'); await c.runTask('s1', 'Claude: write_file', () => write('c', 'say nuevo'));
  const l = await c.list(); assert.equal(new Set(l.map((g) => g.task.n)).size, 3);
  await c.undo(l[2].n, 'task', 'x'); assert.deepEqual([read('a'), read('b'), read('c')], ['say uno', 'say de otra conexión', 'say nuevo']);
});

test('el encargo se conserva al reabrir el programa y sabe cómo estaba todo antes', async () => {
  const c = begin(); c.startTask('s1', 'Uno'); await c.runTask('s1', 'Claude: write_file', () => write('a', 'say dos')); await c.runTask('s1', 'Claude: write_file', () => write('a', 'say tres')); await c.runTask('s1', 'Claude: write_file', () => write('c', 'say nuevo'));
  const d = make(), text = async (which) => Object.fromEntries(await Promise.all((await d.past(which)).map(async (o) => [o.rel.slice(10, 11), o.time === null ? null : Buffer.from(await P.historyRead(o.id, o.rel, o.time)).toString()])));
  assert.deepEqual(await text('task'), { a: 'say uno', c: null }); assert.deepEqual(await text('previous'), { c: null });
  await d.undo((await d.list())[0].n, 'task', 'x'); assert.deepEqual([read('a'), read('c')], ['say uno', null]); assert.deepEqual(await d.past('task'), [], 'lo deshecho ya no cuenta');
});
