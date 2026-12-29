/** Avisos de licencia de lo que va dentro del programa. Se escriben al compilar, a partir de lo que esbuild ha incluido de verdad. */
import fs from 'node:fs';

/** Licencias con las que se puede repartir un programa cerrado conservando el aviso. */
export const ALLOWED = new Set(['MIT', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'ISC', 'Unlicense', 'BlueOak-1.0.0', '(MPL-2.0 OR Apache-2.0)']);
const read = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n').trim();

/** Paquetes que aparecen en el resultado de una o varias compilaciones. */
export function packagesIn(metafiles) {
  const l = new Set();
  for (const m of metafiles) for (const o of Object.values(m.outputs)) for (const f of Object.keys(o.inputs)) { const x = /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(f.replaceAll('\\', '/')); if (x) l.add(x[1]); }
  return [...l].sort();
}
export const packageInfo = (name, root = '.') => { const p = JSON.parse(fs.readFileSync(`${root}/node_modules/${name}/package.json`, 'utf8')); return { name, version: p.version, license: p.license, author: typeof p.author === 'string' ? p.author : p.author?.name ?? '', home: p.homepage ?? '' }; };

/** Texto con el nombre, la versión y la licencia completa de cada paquete. Falla si uno no está en docs/TERCEROS.md. */
export function notices(names, root = '.') {
  const listed = read(`${root}/docs/TERCEROS.md`), out = ['Funis Addon Creator incluye estos componentes de otros autores. Cada uno conserva su licencia.\nElectron y Chromium llevan las suyas en LICENSE y LICENSES.chromium.html.'];
  for (const n of names) {
    const p = packageInfo(n, root), dir = `${root}/node_modules/${n}`;
    if (!listed.includes('`' + n + '`')) throw new Error(`«${n}» va dentro del programa y no está en docs/TERCEROS.md`);
    if (!ALLOWED.has(p.license)) throw new Error(`«${n}» tiene la licencia «${p.license}», que no está entre las admitidas`);
    const files = fs.readdirSync(dir).filter((f) => /^(licen[sc]e|notice|third-?party-?notices)[\w.-]*$/i.test(f)).sort();
    const text = files.length ? files.map((f) => read(`${dir}/${f}`)).join('\n\n') : `Licencia ${p.license}${p.author ? `. Autor: ${p.author}` : ''}. El paquete no trae el texto; está en https://spdx.org/licenses/${p.license}.html`;
    out.push(`${n} ${p.version} (${p.license})\n${p.home}\n\n${text}`.replace(/\n\n\n+/g, '\n\n'));
  }
  return out.join('\n\n' + '='.repeat(78) + '\n\n') + '\n';
}
