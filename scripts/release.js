/**
 * Con release/public ya hecho (y firmado, si hay certificado) crea en release/salida:
 *   Funis-Addon-Creator-X.Y.Z-windows.zip     portable
 *   Funis-Addon-Creator-X.Y.Z-instalar.exe    instalador opcional
 * Con --sums escribe SHA256SUMS.txt. Va al final, porque firmar cambia los archivos.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { writeZip } from '../src/main/archive.js';
import { compile } from './csc.js';

const NAME = 'Funis Addon Creator', { version } = JSON.parse(fs.readFileSync('package.json', 'utf8')), OUT = 'release/salida', src = path.join('release/public', NAME), base = `Funis-Addon-Creator-${version}`;
if (process.argv.includes('--sums')) {
  const l = fs.readdirSync(OUT).filter((f) => f.startsWith(base)).sort();
  if (l.length !== 2) throw new Error('Faltan archivos en ' + OUT);
  fs.writeFileSync(path.join(OUT, 'SHA256SUMS.txt'), l.map((f) => `${crypto.createHash('sha256').update(fs.readFileSync(path.join(OUT, f))).digest('hex')}  ${f}\n`).join(''));
  console.log(fs.readFileSync(path.join(OUT, 'SHA256SUMS.txt'), 'utf8').trim());
} else {
  if (!fs.existsSync(path.join(src, 'archivos.txt'))) throw new Error('Primero: npm run package:public');
  if (['data', 'libs'].some((x) => fs.existsSync(path.join(src, x)))) throw new Error('La copia pública lleva datos que no se pueden publicar');
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  const files = fs.readdirSync(src, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name)).sort(), rel = (f) => path.relative(src, f).replaceAll('\\', '/');
  const entries = (dir) => files.map((f) => ({ name: dir + rel(f), data: () => fs.promises.readFile(f) })), inner = path.join(OUT, 'programa.tmp.zip');
  await Promise.all([writeZip(path.join(OUT, base + '-windows.zip'), entries(NAME + '/')), writeZip(inner, entries(''))]);
  try { compile(path.join(OUT, base + '-instalar.exe'), { zip: inner, version }); } finally { fs.rmSync(inner, { force: true }); }
  for (const f of fs.readdirSync(OUT)) console.log(f, (fs.statSync(path.join(OUT, f)).size / 1e6).toFixed(1) + ' MB');
}
