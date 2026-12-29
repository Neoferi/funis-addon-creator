/** Idiomas y complementos. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import esbuild from 'esbuild';
import { LANGS, readTexts, literals, wrap } from '../scripts/texts.js';
import { createPlugins, readHeader } from '../src/main/plugins.js';
import { parseJsonc } from '../src/shared/jsonc.js';

const texts = readTexts('.');

test('idiomas: todas las traducciones están completas', () => {
  assert.ok(texts.size > 1500);
  for (const [es, l] of texts) l.forEach((s, i) => assert.ok(s.trim(), `${LANGS[i]}: ${es}`));
});
test('idiomas: el cambio de textos respeta el código', () => {
  const known = new Map([['Hola {0}', []], ['uno', []], ['a "b" {0} y {1}', []]]);
  assert.equal(wrap("x('uno', { 'uno': 1 }, `Hola ${y ? 'uno' : 'dos'}`)", known), 'x(__t("uno"), { \'uno\': 1 }, __t("Hola {0}",(y ? __t("uno") : \'dos\')))');
  assert.equal(wrap("import 'uno';\nconst a = `a \"b\" ${1} y ${2}`;", known), "import 'uno';\nconst a = __t(\"a \\\"b\\\" {0} y {1}\",(1),(2));");
  for (const d of ['main', 'renderer', 'shared']) for (const f of fs.readdirSync('src/' + d).filter((x) => x.endsWith('.js'))) literals(wrap(fs.readFileSync(`src/${d}/${f}`, 'utf8'), texts));
});
test('idiomas: los archivos que se generan son iguales en todos', async () => {
  const own = path.resolve('src') + path.sep;
  const r = await esbuild.build({
    stdin: { contents: "export * from './src/shared/presets.js'; export * from './src/shared/bases.js'; export { FILES, EXTRA } from './src/shared/project.js'; export { TEMPLATES } from './src/shared/filetypes.js';", resolveDir: '.' },
    inject: ['src/shared/i18n.js'], bundle: true, write: false, format: 'iife', globalName: 'M', logLevel: 'silent',
    plugins: [{ name: 't', setup(b) { b.onLoad({ filter: /\.js$/ }, (a) => (a.path.startsWith(own) && !a.path.endsWith('i18n.js') ? { contents: wrap(fs.readFileSync(a.path, 'utf8'), texts), loader: 'js' } : null)); } }],
  });
  const make = async (i) => {
    const ctx = vm.createContext({ console, structuredClone, TextEncoder, TextDecoder, crypto: globalThis.crypto, CompressionStream, DecompressionStream, Blob, Response, ReadableStream, __texts: i < 0 ? undefined : Object.fromEntries([...texts].map(([es, x]) => [es, x[i]])) }), M = vm.runInContext(r.outputFiles[0].text + ';M', ctx), out = {};
    for (const p of M.PRESETS) {
      const json = Object.fromEntries(Object.entries(p.lib ?? {}).map(([k, f]) => [k, parseJsonc(fs.readFileSync('libs/' + f, 'utf8'))])), opt = Object.fromEntries(p.fields.filter((f) => 'value' in f).map((f) => [f.key, f.value]));
      const o = M.plan(await p.build({ ns: 'ab', id: 'cosa', name: 'Cosa', sub: '', fv: '1.21.0', has: () => true, files: {}, opt, json }));
      for (const w of o.write) out[p.id + ' ' + w.pack + ' ' + w.path] = typeof w.data === 'string' ? w.data : w.data?.length ?? 0;
    }
    for (const k of Object.keys(M.BASES)) out['base ' + k] = JSON.stringify(M.buildBase(k, { id: 'cosa' }).geo ?? null);
    for (const t of M.TEMPLATES) out['tpl ' + t.id] = JSON.stringify([t.path, t.body]);
    for (const k of Object.keys(out)) if (/dialogue|rp_ui/.test(k)) delete out[k]; // llevan textos de muestra («Hola», «Aceptar»), que sí se traducen
    return out;
  };
  const es = await make(-1);
  assert.ok(Object.keys(es).length > 80);
  for (let i = 0; i < LANGS.length; i++) { const o = await make(i); for (const k of new Set([...Object.keys(es), ...Object.keys(o)])) assert.equal(o[k], es[k], LANGS[i] + ' · ' + k); }
});

const HEAD = (o = {}) => `/* @complemento ${JSON.stringify({ id: 'uno', name: 'Uno', permissions: ['read'], ...o })} */\n`;
test('complementos: la cabecera se lee sin ejecutar nada', () => {
  assert.deepEqual(readHeader(HEAD({ permissions: ['read', 'write', 'todo'] })).permissions, ['read', 'write']);
  for (const bad of ['', 'Plugin.register()', '/* @complemento {mal} */', HEAD({ id: '../x' }), HEAD({ id: '__proto__!' }), HEAD({ name: '' }), HEAD({ id: 5 })]) assert.throws(() => readHeader(bad), Error, bad);
});
test('complementos: apagados hasta aceptarlos, y solo con sus permisos', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fac-pl-')), calls = [];
  let on = {};
  const p = createPlugins({ dir, enabled: () => on, setEnabled: (e) => { on = e; }, trash: async (f) => fs.rmSync(f), open: async () => {}, tools: { call: async (n) => { calls.push(n); return { text: 'ok', images: [] }; } } });
  await p.create(HEAD());
  await assert.rejects(p.create(HEAD()), /Ya existe/);
  await assert.rejects(p.code('uno'), /apagado/);
  await assert.rejects(p.tool('uno', 'project_info', {}), /apagado/);
  await assert.rejects(p.enable('uno', true, 'otra'), /cambiado/);
  await p.enable('uno', true, (await p.list())[0].hash);
  await p.tool('uno', 'project_info', {});
  await assert.rejects(p.tool('uno', 'write_file', {}), /permiso/);
  await assert.rejects(p.tool('uno', 'ask_assistant', {}), /desconocida/);
  assert.deepEqual(calls, ['project_info']);
  fs.appendFileSync(path.join(dir, 'uno.js'), '// cambio');
  assert.deepEqual([(await p.list())[0].on, (await p.list())[0].changed], [false, true]);
  await assert.rejects(p.code('uno'), /apagado/);
  for (const id of ['../uno', 'uno.js', '', 'constructor']) await assert.rejects(async () => p.code(id));
  await p.remove('uno');
  assert.deepEqual([await p.list(), on], [[], {}]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('en un proyecto nuevo manda el prefijo elegido al crearlo', async () => {
  const { ownPrefix, FILES } = await import('../src/shared/project.js');
  assert.equal(ownPrefix({ resource_pack_name: 'cripta' }), 'cripta'); for (const n of ['vanilla', 'minecraft', 'Mi Addon', '', undefined, 3]) assert.equal(ownPrefix({ resource_pack_name: n }), null);
  assert.equal(ownPrefix(null), null); const atlas = FILES.find((x) => x.id === 'item_texture'); assert.equal(ownPrefix(JSON.parse(atlas.body({ namespace: 'cripta', name: 'Cripta' }))), 'cripta');
});
test('clear en una imagen sin modelo la vacía entera o solo una zona', async () => {
  const { paintOps } = await import('../src/shared/paint.js'); const img = { width: 4, height: 4, data: new Uint8ClampedArray(64).fill(255) };
  paintOps(img, null, [{ op: 'clear', x: 1, y: 1, w: 2, h: 2 }]); assert.equal(img.data.filter((v, i) => i % 4 === 3 && v === 0).length, 4); paintOps(img, null, [{ op: 'clear' }]); assert.ok(img.data.every((v, i) => i % 4 !== 3 || v === 0));
});
