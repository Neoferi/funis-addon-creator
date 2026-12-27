/**
 * Prueba los lectores con tus archivos reales (solo lectura).
 * Uso: node test/corpus.js [parte] [total]
 * Con FAC_USERS_DIR se usa otra carpeta, por ejemplo una copia.
 */
import fs from 'node:fs';
import path from 'node:path';
import { readNbt, writeNbt, Structure } from '../src/shared/nbt.js';
import { decodeImage, encodePng, decodePng, encodeTga, decodeTga } from '../src/shared/image.js';
import { parseJsonc } from '../src/shared/jsonc.js';
import { validate } from '../src/shared/molang.js';

const [part = 0, total = 1] = process.argv.slice(2).map(Number);
const users = process.env.FAC_USERS_DIR ?? path.join(process.env.APPDATA, 'Minecraft Bedrock', 'Users');
const files = [];
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else files.push(p); } };
for (const u of fs.readdirSync(users)) for (const k of ['behavior', 'resource']) { const d = path.join(users, u, 'games/com.mojang', `development_${k}_packs`); if (fs.existsSync(d)) walk(d); }

const n = { nbt: 0, img: 0, json: 0, molang: 0 }, bad = [];
const same = (a, b) => Buffer.compare(Buffer.from(a.buffer, a.byteOffset, a.byteLength), Buffer.from(b.buffer, b.byteOffset, b.byteLength)) === 0;
const known = new Map();
const q = JSON.parse(fs.readFileSync('libs/vanilla/metadata/molang_modules/mojang-molang-queries.json', 'utf8'));
for (const x of [...q.queries, ...q.math_functions]) known.set(x.name.toLowerCase(), x);
const looksMolang = /(^|[^\w.])(q|query|v|variable|math)\.\w/i;
const strings = (o, f) => { if (typeof o === 'string') f(o); else if (o && typeof o === 'object') for (const v of Object.values(o)) strings(v, f); };

for (const [i, f] of files.entries()) {
  if (i % total !== part) continue;
  try {
    if (f.endsWith('.mcstructure')) {
      const b = new Uint8Array(fs.readFileSync(f));
      const nbt = readNbt(b);
      if (!same(writeNbt(nbt), b)) throw new Error('ida y vuelta distinta');
      const s = new Structure(nbt);
      if (!same(s.toBytes(), b)) throw new Error('Structure cambia bytes');
      n.nbt++;
    } else if (/\.(png|tga)$/i.test(f)) {
      const im = await decodeImage(new Uint8Array(fs.readFileSync(f)), f);
      if (!same((await decodePng(await encodePng(im))).data, im.data)) throw new Error('PNG con pérdida');
      if (!same(decodeTga(encodeTga(im)).data, im.data)) throw new Error('TGA con pérdida');
      n.img++;
    } else if (f.endsWith('.json')) {
      const j = parseJsonc(fs.readFileSync(f, 'utf8'));
      n.json++;
      if (/[\\/](animations|animation_controllers|render_controllers|entity|attachables|particles)[\\/]/.test(f)) strings(j, (s) => {
        if (!looksMolang.test(s) || /^[/@]/.test(s)) return;
        n.molang++;
        for (const e of validate(s, known)) bad.push(['molang', e.message + '  <<' + s.slice(0, 90)]);
      });
    }
  } catch (e) { bad.push([path.extname(f), e.message + '  ' + f.split('_packs')[1]]); }
}
console.log(n, 'problemas', bad.length);
const seen = new Map();
for (const [k, m] of bad) seen.set(k + ' ' + m.slice(0, 170), (seen.get(k + ' ' + m.slice(0, 170)) ?? 0) + 1);
[...seen].sort((a, b) => b[1] - a[1]).slice(0, 14).forEach(([m, c]) => console.log(c + 'x', m));
