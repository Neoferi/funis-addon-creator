// Descarga las librerías que se incluyen con la app para que funcione sin conexión desde el primer uso.
import path from 'node:path';
import { createLibs } from '../src/main/libs.js';

const libs = createLibs({ fetch, dir: path.resolve('libs') });
let last = '';
const t = Date.now();
const wanted = (process.argv[2] ?? '').split(',').filter(Boolean).map((x) => { const [name, version] = x.split('@'); return { name, version }; });
const meta = await libs.update(wanted, (m, f) => { if (m !== last) { last = m; console.log(`${Math.round(f * 100)}% ${m}`); } });
console.log(meta.versions, `${((Date.now() - t) / 1000).toFixed(1)} s`);
