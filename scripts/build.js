/** Compila el programa en dist/. */
import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { readTexts, wrap, LANGS as IDIOMAS } from './texts.js';
import { notices, packagesIn } from './licenses.js';
import { pack } from './plantillas.js';

const require = createRequire(import.meta.url);
const min = !process.argv.includes('--dev');
// Se compila aparte y se cambia al final: si algo falla, sigue sirviendo la versión anterior
const OUT = 'dist.tmp';
fs.rmSync(OUT, { recursive: true, force: true });

const LANGS = new Set(['typescript', 'javascript', 'markdown']);
/** Monaco: deja fuera lenguajes que no se usan y cambia su copia de DOMPurify por la versión corregida de npm. */
const slimMonaco = {
  name: 'slim-monaco',
  setup(b) {
    const purify = require.resolve('dompurify').replace(/purify\.cjs\.js$/, 'purify.es.mjs');
    b.onResolve({ filter: /dompurify\/dompurify\.js$|^\.\/dompurify\.js$/ }, () => ({ path: purify }));
    b.onResolve({ filter: /languages\/definitions\/[\w-]+\/register\.js$/ }, (a) => (LANGS.has(/definitions\/([\w-]+)\//.exec(a.path)[1]) ? null : { path: a.path, namespace: 'empty', sideEffects: false }));
    b.onResolve({ filter: /features\/(css|html|json)\/register\.js$|language\/(css|html|json)\/monaco\.contribution\.js$|monaco-lsp-client/ }, (a) => ({ path: a.path, namespace: 'empty', sideEffects: false }));
    b.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: 'export {};' }));
  },
};
// esbuild une los scripts de los addons. Va junto al programa con su huella: si alguien lo cambia, no se usa
const tool = 'node_modules/@esbuild/win32-x64/esbuild.exe', sha = fs.existsSync(tool) ? createHash('sha256').update(fs.readFileSync(tool)).digest('hex') : '';
// Las plantillas de sistemas viajan dentro del programa
fs.writeFileSync('src/shared/systemfiles.js', pack());
const texts = readTexts('.'), own = path.resolve('src') + path.sep;
/** Los textos del programa pasan por el traductor. Las guías y herramientas de la IA se quedan en español. */
const translate = { name: 'translate', setup(b) { b.onLoad({ filter: /\.js$/ }, (a) => (a.path.startsWith(own) && !/[\\/](guides|tools|toolcode|i18n|start)\.js$/.test(a.path) ? { contents: wrap(fs.readFileSync(a.path, 'utf8'), texts), loader: 'js' } : null)); } };
const common = { inject: ['src/shared/i18n.js'], plugins: [translate], bundle: true, minify: min, legalComments: 'none', logLevel: 'warning', metafile: true, define: { 'process.env.NODE_ENV': '"production"' } };
const node = { ...common, platform: 'node', format: 'cjs', target: 'node22', external: ['electron', 'original-fs'] };
node.define = { ...common.define, __ESBUILD_SHA__: JSON.stringify(sha) };

const [ui, workers, back] = await Promise.all([
  esbuild.build({ ...common, entryPoints: { app: 'src/renderer/app.js', start: 'src/renderer/start.js' }, outdir: OUT + '/ui', format: 'esm', splitting: true, chunkNames: 'c-[hash]', target: 'chrome140', loader: { '.ttf': 'file' }, assetNames: '[name]', plugins: [slimMonaco, translate], external: ['./app.js'] }),
  esbuild.build({ ...common, entryPoints: { 'json.worker': 'src/renderer/json.worker.js', 'editor.worker': 'node_modules/monaco-editor/esm/vs/editor/editor.worker.js', 'ts.worker': 'node_modules/monaco-editor/esm/vs/language/typescript/ts.worker.js' }, outdir: OUT + '/ui', format: 'iife', target: 'chrome140' }),
  esbuild.build({ ...node, entryPoints: { main: 'src/main/main.js', worker: 'src/main/worker.js', preload: 'src/main/preload.js' }, outdir: OUT, outExtension: { '.js': '.cjs' } }),
]);
for (const [a, b] of [['src/renderer/index.html', 'index.html'], ['src/renderer/style.css', 'style.css'], ['assets/icon.png', 'icon.png']]) fs.copyFileSync(a, path.join(OUT + '/ui', b));

if (sha) { fs.copyFileSync(tool, OUT + '/esbuild.exe'); fs.copyFileSync('node_modules/esbuild/LICENSE.md', OUT + '/esbuild.LICENSE.md'); }

fs.writeFileSync(OUT + '/LICENCIAS.txt', notices([...new Set([...packagesIn([ui.metafile, workers.metafile, back.metafile]), 'esbuild'])].sort()));

fs.mkdirSync(OUT + '/ui/i18n');
IDIOMAS.forEach((l, i) => {
  const t = JSON.stringify(Object.fromEntries([...texts].map(([es, x]) => [es, x[i]])));
  fs.writeFileSync(`${OUT}/ui/i18n/${l}.json`, t);
  fs.writeFileSync(`${OUT}/ui/i18n/${l}.js`, 'globalThis.__texts=' + t.replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029') + ';');
});
for (const [l, f] of [['es', 'es'], ['it', 'it'], ['zh', 'zh-cn'], ['ja', 'ja']]) fs.copyFileSync(`node_modules/monaco-editor/esm/vs/nls/lang/${f}.js`, `${OUT}/ui/i18n/monaco-${l}.js`);

{ // Monaco no trae el portugués: se completan sus menús y su búsqueda a partir de la lista en español
  const list = JSON.parse(/_VSCODE_NLS_MESSAGES=(\[[\s\S]*?\]);\s*globalThis/.exec(fs.readFileSync('node_modules/monaco-editor/esm/vs/nls/lang/es.js', 'utf8'))[1]), pt = JSON.parse(fs.readFileSync('src/i18n/monaco-pt.json', 'utf8'));
  fs.writeFileSync(OUT + '/ui/i18n/monaco-pt.js', `globalThis._VSCODE_NLS_MESSAGES=${JSON.stringify(list.map((m) => pt[m] ?? null))};globalThis._VSCODE_NLS_LANGUAGE="pt-br";`);
}

const inputs = Object.keys(ui.metafile.inputs);
if (inputs.some((f) => /vs\/base\/browser\/dompurify/.test(f))) throw new Error('Monaco sigue usando su copia antigua de DOMPurify');
if (!inputs.some((f) => /node_modules\/dompurify/.test(f))) throw new Error('Falta DOMPurify en la compilación');
for (const f of fs.readdirSync(OUT + '/ui').filter((x) => fs.statSync(OUT + '/ui/' + x).size > 3e5)) console.log(f, (fs.statSync(OUT + '/ui/' + f).size / 1e6).toFixed(2) + ' MB');
fs.rmSync('dist', { recursive: true, force: true });
fs.renameSync(OUT, 'dist');
