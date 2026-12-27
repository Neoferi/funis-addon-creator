/** Instalador y actualizador reales, con un programa de mentira y siempre en la carpeta temporal. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import { compile, hasCsc } from '../scripts/csc.js';
import { writeZip } from '../src/main/archive.js';

const skip = !hasCsc(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'funis inst ñ-')), EXE = 'Funis Addon Creator.exe', at = (...p) => path.join(tmp, ...p);
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 }));
/** Programa que apunta cada arranque y, si es bueno, avisa de que abrió. */
const FAKE = (v, good) => `using System; using System.IO; static class P { static void Main(string[] a) { string d = AppDomain.CurrentDomain.BaseDirectory; File.AppendAllText(d + "data\\\\arranques.txt", "${v} " + string.Join(" ", a) + "\\n"); ${good ? 'try { File.Delete(d + "data\\\\ok"); } catch {}' : 'Environment.Exit(3);'} } }`;
const read = (...p) => fs.readFileSync(at(...p), 'utf8'), has = (...p) => fs.existsSync(at(...p));
async function program(v, good, extra) {
  const dir = at('v' + v), src = at(`v${v}.cs`); fs.mkdirSync(path.join(dir, 'resources'), { recursive: true }); fs.writeFileSync(src, FAKE(v, good));
  compile(path.join(dir, EXE), { source: src, icon: null, version: v }); compile(path.join(dir, 'Mantenimiento.exe'), { icon: null, version: v });
  fs.writeFileSync(path.join(dir, 'version.txt'), v); fs.writeFileSync(path.join(dir, 'resources/app.asar'), 'app ' + v); fs.writeFileSync(path.join(dir, extra), v);
  fs.writeFileSync(path.join(dir, 'archivos.txt'), [EXE, 'Mantenimiento.exe', 'version.txt', 'resources', extra, 'archivos.txt'].join('\n'));
  return dir;
}
async function setup(v, dir) { const files = fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile()); await writeZip(at(v + '.zip'), files.map((f) => ({ name: f.replaceAll('\\', '/'), data: () => fs.promises.readFile(path.join(dir, f)) }))); compile(at(`instalar-${v}.exe`), { zip: at(v + '.zip'), icon: null, version: v }); }
const run = (exe, ...args) => spawnSync(exe, ['/S', '/noreg', '/log=' + at('log.txt'), ...args], { windowsHide: true, timeout: 30000 }).status;
const until = async (f, ms = 15000) => { for (let t = 0; t < ms; t += 100) { try { if (f()) return true; } catch { /* todavía no */ } await new Promise((r) => setTimeout(r, 100)); } return false; };

test('instalador: instala, actualiza sin tocar data y desinstala', { skip, timeout: 60000 }, async () => {
  await setup('1.0.0', await program('1.0.0', true, 'viejo.dll')); await setup('2.0.0', await program('2.0.0', true, 'nuevo.dll'));
  const D = '/D=' + at('Mi carpeta');
  assert.equal(run(at('instalar-1.0.0.exe'), D), 0, has('log.txt') ? read('log.txt') : ''); assert.equal(read('Mi carpeta', 'version.txt'), '1.0.0');
  fs.mkdirSync(at('Mi carpeta/data')); fs.writeFileSync(at('Mi carpeta/data/settings.json'), 'mío'); fs.writeFileSync(at('Mi carpeta/nota.txt'), 'del usuario');
  assert.equal(run(at('instalar-2.0.0.exe'), D), 0); assert.equal(read('Mi carpeta', 'version.txt'), '2.0.0'); assert.ok(!has('Mi carpeta/viejo.dll') && has('Mi carpeta/nuevo.dll') && !has('Mi carpeta/.anterior') && !has('Mi carpeta/.nuevo')); assert.equal(read('Mi carpeta/data/settings.json'), 'mío');
  // Con un archivo del programa abierto no cambia nada
  const fd = fs.openSync(at('Mi carpeta/' + EXE), 'r'); assert.equal(run(at('instalar-1.0.0.exe'), D), 1); fs.closeSync(fd); assert.equal(read('Mi carpeta', 'version.txt'), '2.0.0');
  // Carpeta ajena
  fs.mkdirSync(at('ajena')); fs.writeFileSync(at('ajena/foto.png'), 'x'); assert.equal(run(at('instalar-1.0.0.exe'), '/D=' + at('ajena')), 1); assert.deepEqual(fs.readdirSync(at('ajena')), ['foto.png']);
  // Un cambio que se cortó a medias se arregla al volver a instalar
  fs.mkdirSync(at('Mi carpeta/.anterior')); fs.renameSync(at('Mi carpeta/' + EXE), at('Mi carpeta/.anterior/' + EXE)); assert.equal(run(at('instalar-2.0.0.exe'), D), 0); assert.ok(has('Mi carpeta/' + EXE) && !has('Mi carpeta/.anterior'));
  assert.equal(run(at('Mi carpeta/Mantenimiento.exe'), '/uninstall'), 0); assert.ok(await until(() => !has('Mi carpeta/' + EXE) && !has('Mi carpeta/archivos.txt'))); assert.deepEqual(fs.readdirSync(at('Mi carpeta')).sort(), ['data', 'nota.txt']); assert.equal(read('Mi carpeta/data/settings.json'), 'mío');
});

test('desinstalador: abierto con la ruta corta de Windows también se quita', { skip, timeout: 60000 }, async (t) => {
  if (!has('v1.0.0')) await program('1.0.0', true, 'viejo.dll'); if (!has('instalar-1.0.0.exe')) await setup('1.0.0', at('v1.0.0'));
  const dir = at('Carpeta con nombre largo'); assert.equal(run(at('instalar-1.0.0.exe'), '/D=' + dir), 0);
  // Así llega en equipos con un usuario de nombre largo: C:\Users\NOMBRE~1
  const short = spawnSync('cmd.exe', ['/d', '/s', '/c', `"for %I in ("${dir}") do @echo %~sI"`], { encoding: 'utf8', windowsHide: true, windowsVerbatimArguments: true }).stdout.trim();
  if (!short.includes('~') || !fs.existsSync(short)) return t.skip('el disco no crea nombres cortos');
  assert.equal(run(short + '\\Mantenimiento.exe', '/uninstall'), 0, read('log.txt')); assert.ok(await until(() => !fs.existsSync(dir)));
});

test('actualizador: cambia de versión y vuelve atrás si la nueva no arranca', { skip, timeout: 60000 }, async () => {
  if (!has('v1.0.0')) await program('1.0.0', true, 'viejo.dll'); if (!has('v2.0.0')) await program('2.0.0', true, 'nuevo.dll'); await program('3.0.0', false, 'rota.dll');
  fs.cpSync(at('v1.0.0'), at('app'), { recursive: true }); fs.mkdirSync(at('app/data')); fs.copyFileSync(at('v1.0.0/Mantenimiento.exe'), at('actualizar.exe'));
  const update = (v) => { fs.cpSync(at('v' + v), at('app/.nuevo'), { recursive: true }); const wait = spawn(process.execPath, ['-e', 'setTimeout(()=>{},700)'], { windowsHide: true }); return spawnSync(at('actualizar.exe'), ['/update', '/D=' + at('app'), '/pid=' + wait.pid, '/ok=' + at('app/data/ok'), '/log=' + at('log2.txt')], { windowsHide: true, timeout: 40000 }).status; };
  assert.equal(update('2.0.0'), 0, has('log2.txt') ? read('log2.txt') : ''); assert.equal(read('app/version.txt'), '2.0.0'); assert.ok(!has('app/viejo.dll') && !has('app/.anterior') && !has('app/.nuevo')); assert.match(read('app/data/arranques.txt'), /^2\.0\.0 --actualizado/);
  assert.equal(update('3.0.0'), 1); assert.ok(await until(() => /2\.0\.0 --actualizacion-fallida/.test(read('app/data/arranques.txt')))); assert.equal(read('app/version.txt'), '2.0.0'); assert.ok(has('app/nuevo.dll') && !has('app/rota.dll') && !has('app/.anterior') && !has('app/data/ok')); assert.match(read('app/data/arranques.txt'), /3\.0\.0 --actualizado/);
  // Una descarga incompleta no llega a ponerse
  fs.mkdirSync(at('app/.nuevo')); fs.writeFileSync(at('app/.nuevo/version.txt'), 'x'); const r = spawnSync(at('actualizar.exe'), ['/update', '/D=' + at('app'), '/pid=999999', '/ok=' + at('app/data/ok')], { windowsHide: true, timeout: 20000 }); assert.equal(r.status, 1); assert.equal(read('app/version.txt'), '2.0.0'); await until(() => !has('app/.nuevo'));
});
