/**
 * Textos de la interfaz que parecen español y no tienen traducción.
 * node scripts/untranslated.js [archivo.js …]   sin archivos, todo src
 */
import fs from 'node:fs';
import path from 'node:path';
import * as acorn from 'acorn';
import { readTexts } from './texts.js';

const texts = readTexts('.'), SKIP = /[\\/](guides|tools|toolcode|apihistory|systemfiles|i18n|start|snippets)\.js$/;
const all = process.argv.length > 2 ? process.argv.slice(2) : fs.readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => path.join('src', f));
const spanish = (s) => /[áéíóúñ¿¡«»…]|^[A-ZÁÉÍÓÚ][a-záéíóúñ]+( [a-záéíóúñ«(]|$)/.test(s) && !/^[\w./:#-]+\.\w+$/.test(s) && s.trim().length > 2;
let n = 0;
for (const f of all.filter((x) => !SKIP.test(x))) {
  const src = fs.readFileSync(f, 'utf8');
  const walk = (o, up) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { for (const x of o) walk(x, up); return; }
    let s = null;
    if (o.type === 'Literal' && typeof o.value === 'string' && !(up?.type === 'Property' && up.key === o) && up?.type !== 'ImportDeclaration' && up?.type !== 'BinaryExpression') s = o.value;
    if (o.type === 'TemplateLiteral') s = o.quasis.map((q, i) => (i ? `{${i - 1}}` : '') + q.value.cooked).join('');
    if (s && spanish(s) && !texts.has(s)) { n++; console.log(`${f}:${src.slice(0, o.start).split('\n').length}: ${s.slice(0, 160)}`); }
    for (const [k, v] of Object.entries(o)) if (k !== 'type') walk(v, o.type ? o : up);
  };
  walk(acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module' }).body, null);
}
console.log(n ? `${n} sin traducir` : 'Todo traducido');
