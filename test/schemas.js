/**
 * Valida una muestra de tus archivos reales por tipo, para detectar falsos positivos.
 * Uso: node test/schemas.js [máximo por tipo]
 * Con FAC_USERS_DIR se usa otra carpeta, por ejemplo una copia.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createJsonService } from '../src/shared/jsonservice.js';
import { jsonType } from '../src/shared/filetypes.js';

const max = Number(process.argv[2] ?? 40), only = process.argv[3];
const service = createJsonService({ base: 'mem://libs/', load: (p) => fs.promises.readFile('libs/schemas/' + p, 'utf8') });
const q = JSON.parse(fs.readFileSync('libs/vanilla/metadata/molang_modules/mojang-molang-queries.json', 'utf8'));
service.setKnown(JSON.parse(fs.readFileSync('libs/schemas/known.json', 'utf8')));
service.setMolang([...q.queries, ...q.math_functions].map((x) => [x.name.toLowerCase(), x]));

const root = path.join(process.env.FAC_USERS_DIR ?? path.join(process.env.APPDATA, 'Minecraft Bedrock/Users'), 'Shared/games/com.mojang');
const byType = new Map();
for (const [kind, folder] of [['BP', 'development_behavior_packs'], ['RP', 'development_resource_packs']]) {
  for (const pack of fs.readdirSync(path.join(root, folder))) {
    const base = path.join(root, folder, pack);
    for (const f of fs.readdirSync(base, { recursive: true })) {
      if (!/\.json$/.test(f)) continue;
      const t = jsonType(kind, f.replaceAll('\\', '/'))?.id ?? 'SIN TIPO ' + kind;
      if (!byType.has(t)) byType.set(t, []);
      byType.get(t).push(path.join(base, f));
    }
  }
}
for (const [t, all] of [...byType].sort((a, b) => b[1].length - a[1].length)) {
  if (only && t !== only) continue;
  if (t.startsWith('SIN')) { console.log(t, all.length, [...new Set(all.map((f) => f.split('_packs')[1].split(path.sep).slice(2, 4).join('/')))].slice(0, 12).join(' ')); continue; }
  const step = Math.max(1, all.length / max);
  const list = Array.from({ length: Math.min(max, all.length) }, (_, i) => all[Math.floor(i * step)]);
  const msgs = new Map();
  let bad = 0, ms = 0;
  for (const f of list) {
    const s = performance.now();
    const r = await service.validate({ uri: f, type: t, version: 1, text: fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '') });
    ms = Math.max(ms, performance.now() - s);
    service.close({ uri: f });
    r.items = r.items.filter((x) => x.severity !== 'info');
    if (r.items.length) bad++;
    for (const m of r.items) { const k = m.message.replace(/\s+/g, ' ').slice(0, only ? 220 : 90) + (only ? '  @' + path.basename(f) + ':' + (m.range.start.line + 1) : ''); msgs.set(k, (msgs.get(k) ?? 0) + 1); }
  }
  console.log(`${t}: ${bad}/${list.length} con avisos, máx ${ms.toFixed(0)} ms`);
  [...msgs].sort((a, b) => b[1] - a[1]).slice(0, only ? 25 : 3).forEach(([m, n]) => console.log(`     ${n}x ${m}`));
}
