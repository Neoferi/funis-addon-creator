/** Junta los archivos de plantillas/ en src/shared/systemfiles.js. Se ejecuta al compilar; una prueba avisa si no está al día. */
import fs from 'node:fs';

export const TO = 'src/shared/systemfiles.js';
export function pack(root = 'plantillas') {
  const out = {}, walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const p = d + '/' + e.name; if (e.isDirectory()) walk(p); else if (p.endsWith('.js')) out[p.slice(root.length + 1)] = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n'); } };
  walk(root);
  return '/** Generado por scripts/plantillas.js a partir de plantillas/. No lo cambies a mano. */\nexport const SYSTEM_FILES = ' + JSON.stringify(out, null, 1) + ';\n';
}
if (process.argv[1]?.replaceAll('\\', '/').endsWith('scripts/plantillas.js')) fs.writeFileSync(TO, pack());
