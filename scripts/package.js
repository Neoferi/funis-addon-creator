/**
 * Crea la carpeta con el .exe en release/.
 * Con --public la deja en release/public y sin las librerías de Minecraft, que no se pueden redistribuir:
 * el programa las descarga de sus fuentes oficiales la primera vez.
 */
import { packager } from '@electron/packager';
import { flipFuses, FuseVersion, FuseV1Options as F } from '@electron/fuses';
import fs from 'node:fs';
import path from 'node:path';
import { compile } from './csc.js';
import { decodePng, encodePng } from '../src/shared/image.js';

const NAME = 'Funis Addon Creator';
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));

/** Icono de Windows con varios tamaños a partir del PNG. */
async function makeIco(src, dest) {
  const img = await decodePng(new Uint8Array(fs.readFileSync(src)));
  const out = [];
  for (const n of [16, 24, 32, 48, 64, 128, 256]) {
    const d = new Uint8ClampedArray(n * n * 4), sx = img.width / n, sy = img.height / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      // Promedio por área, con el color ponderado por su opacidad
      let r = 0, g = 0, b = 0, a = 0, w = 0;
      for (let v = Math.floor(y * sy); v < Math.max(Math.floor(y * sy) + 1, (y + 1) * sy); v++) for (let u = Math.floor(x * sx); u < Math.max(Math.floor(x * sx) + 1, (x + 1) * sx); u++) {
        const i = (Math.min(v, img.height - 1) * img.width + Math.min(u, img.width - 1)) * 4, al = img.data[i + 3];
        r += img.data[i] * al; g += img.data[i + 1] * al; b += img.data[i + 2] * al; a += al; w++;
      }
      if (a) d.set([r / a, g / a, b / a, a / w], (y * n + x) * 4);
    }
    out.push([n, Buffer.from(await encodePng({ width: n, height: n, data: d }))]);
  }
  const head = Buffer.alloc(6 + 16 * out.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(out.length, 4);
  let off = head.length;
  out.forEach(([n, p], i) => { const o = 6 + i * 16; head[o] = head[o + 1] = n & 255; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(p.length, o + 8); head.writeUInt32LE(off, o + 12); off += p.length; });
  fs.writeFileSync(dest, Buffer.concat([head, ...out.map((x) => x[1])]));
}

await makeIco('assets/icon.png', 'assets/icon.ico');
const PUBLIC = process.argv.includes('--public'), OUT = PUBLIC ? 'release/public' : 'release';
const KEEP = PUBLIC ? /^\/(dist|package\.json)(\/|$)/ : /^\/(dist|libs|package\.json)(\/|$)/;
const [dir] = await packager({
  dir: '.', out: OUT, name: NAME, platform: 'win32', arch: 'x64', overwrite: true, prune: false, quiet: true, icon: 'assets/icon.ico', asar: { unpack: '**/esbuild.{exe,LICENSE.md}' },
  electronVersion: JSON.parse(fs.readFileSync('node_modules/electron/package.json', 'utf8')).version,
  ignore: (f) => !!f && !KEEP.test(f), appVersion: pkg.version, appCopyright: 'Funis',
  win32metadata: { CompanyName: 'Funis', FileDescription: NAME, ProductName: NAME, OriginalFilename: NAME + '.exe', InternalName: NAME },
});
// Cierra las puertas de depuración de Electron y obliga a comprobar la integridad del programa
await flipFuses(path.join(dir, NAME + '.exe'), {
  version: FuseVersion.V1, [F.RunAsNode]: false, [F.EnableNodeOptionsEnvironmentVariable]: false, [F.EnableNodeCliInspectArguments]: false,
  [F.EnableEmbeddedAsarIntegrityValidation]: true, [F.OnlyLoadAppFromAsar]: true, [F.EnableCookieEncryption]: true, [F.GrantFileProtocolExtraPrivileges]: false,
});
for (const f of fs.readdirSync(path.join(dir, 'locales'))) if (!/^(es|es-419|en-US|it|ja|pt-BR|pt-PT|zh-CN|zh-TW)\.pak$/.test(f)) fs.rmSync(path.join(dir, 'locales', f));
fs.copyFileSync('docs/MANUAL.md', path.join(dir, 'LEEME.md'));
fs.copyFileSync('dist/LICENCIAS.txt', path.join(dir, 'LICENCIAS.txt'));
// Actualiza y desinstala. La lista dice qué es del programa: lo demás no se toca nunca
compile(path.join(dir, 'Mantenimiento.exe'), { version: pkg.version });
fs.writeFileSync(path.join(dir, 'archivos.txt'), [...fs.readdirSync(dir), 'archivos.txt'].join('\n') + '\n');
const final = path.join(OUT, NAME);
if (fs.existsSync(path.join(final, 'data'))) throw new Error('release/ ya contiene una copia usada (carpeta data). Muévela antes de generar otra.');
fs.rmSync(final, { recursive: true, force: true });
fs.renameSync(dir, final);
let size = 0, longest = '';
for (const f of fs.readdirSync(final, { recursive: true, withFileTypes: true })) if (f.isFile()) { const p = path.join(f.parentPath, f.name); size += fs.statSync(p).size; if (p.length > longest.length) longest = p; }
console.log(final, (size / 1e6).toFixed(0) + ' MB', 'ruta más larga:', path.resolve(longest).length);
