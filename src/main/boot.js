/** Lo primero que se ejecuta: carpeta de datos e idioma, antes de que otros módulos preparen sus textos. */
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { readSafe } from './drafts.js';

export const dev = !app.isPackaged;
export const LANGS = ['es', 'en', 'it', 'zh', 'ja', 'pt'];

/** Junto al .exe si se puede escribir; si no, en AppData. */
function pickDataDir() {
  if (dev) return process.env.FAC_DATA_DIR ?? path.join(app.getAppPath(), 'data');
  const portable = path.join(path.dirname(process.execPath), 'data');
  try {
    fs.mkdirSync(portable, { recursive: true });
    const t = path.join(portable, '.w' + process.pid);
    fs.writeFileSync(t, '');
    fs.rmSync(t);
    return portable;
  } catch { return path.join(app.getPath('appData'), 'Funis Addon Creator'); }
}
export const dataDir = pickDataDir();
fs.mkdirSync(dataDir, { recursive: true });

function pickLang() {
  try { const l = readSafe(path.join(dataDir, 'settings.json')).lang; if (LANGS.includes(l)) return l; } catch { /* primer arranque */ }
  const sys = Intl.DateTimeFormat().resolvedOptions().locale.slice(0, 2);
  return LANGS.includes(sys) ? sys : 'en';
}
export const lang = pickLang();
if (lang !== 'es') try { globalThis.__texts = JSON.parse(fs.readFileSync(path.join(__dirname, 'ui/i18n', lang + '.json'), 'utf8')); } catch (e) { console.error('i18n', e.message); }
