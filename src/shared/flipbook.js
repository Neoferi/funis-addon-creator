/** Texturas de bloque animadas: qué dice flipbook_textures.json y cómo cambiarlo sin tocar el resto. */
import { modify, applyEdits } from 'jsonc-parser';
import { tryJsonc } from './jsonc.js';

const clean = (p) => String(p ?? '').replace(/\\/g, '/').replace(/\.(png|tga)$/i, '');
const pathOf = (t) => clean(typeof t === 'string' ? t : t?.path);
const fmt = (text) => ({ formattingOptions: { insertSpaces: !/^\t/m.test(text), tabSize: /^( +)\S/m.exec(text)?.[1].length ?? 2, eol: text.includes('\r\n') ? '\r\n' : '\n' } });
const put = (text, at, value, more) => applyEdits(text, modify(text, at, value, { ...fmt(text), ...more }));

/** Nombres de terrain_texture que usan una imagen: { tile, index?, variant? }. */
export function tilesOf(terrain, path) {
  const out = [], want = clean(path);
  for (const [tile, x] of Object.entries(terrain?.texture_data ?? {})) {
    const t = x?.textures, l = Array.isArray(t) ? t : [t];
    l.forEach((q, i) => {
      const index = Array.isArray(t) ? { index: i } : {};
      if (pathOf(q) === want) out.push({ tile, ...index });
      if (Array.isArray(q?.variations)) q.variations.forEach((v, k) => { if (pathOf(v) === want) out.push({ tile, ...index, variant: k }); });
    });
  }
  return out;
}
const list = (text) => { const l = tryJsonc(text); if (!Array.isArray(l)) throw new Error('«textures/flipbook_textures.json» tiene errores. Corrígelo antes de añadirle datos.'); return l; };
/** Lo que dice el archivo de una imagen, o null. */
export function flipOf(text, path) { const l = tryJsonc(text); return (Array.isArray(l) && l.find((x) => clean(x?.flipbook_texture) === clean(path))) || null; }

/** Anima una imagen, o cambia su velocidad si ya lo estaba. */
export function setFlip(text, path, { ticks = 2, blend = true, tile }) {
  text = text.trim() ? text : '[]\n';
  const l = list(text), i = l.findIndex((x) => clean(x?.flipbook_texture) === clean(path)), t = Math.min(1200, Math.max(1, Math.round(ticks) || 1));
  if (i < 0) return put(text, [l.length], { flipbook_texture: clean(path), atlas_tile: tile.tile, ...(tile.index !== undefined ? { atlas_index: tile.index } : {}), ...(tile.variant !== undefined ? { atlas_tile_variant: tile.variant } : {}), ticks_per_frame: t, ...(blend ? {} : { blend_frames: false }) }, { isArrayInsertion: true });
  text = put(text, [i, 'ticks_per_frame'], t);
  return (l[i].blend_frames ?? true) === blend ? text : put(text, [i, 'blend_frames'], blend);
}
export function dropFlip(text, path) { const i = list(text).findIndex((x) => clean(x?.flipbook_texture) === clean(path)); return i < 0 ? text : put(text, [i], undefined); }
/** Da un nombre de bloque a una imagen que no lo tenía. Devuelve { text, tile }. */
export function addTile(text, path, name) {
  text = text.trim() ? text : '{\n\t"resource_pack_name": "addon",\n\t"texture_name": "atlas.terrain",\n\t"padding": 8,\n\t"num_mip_levels": 4,\n\t"texture_data": {}\n}\n';
  const j = tryJsonc(text);
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('«textures/terrain_texture.json» tiene errores. Corrígelo antes de añadirle datos.');
  let tile = name;
  for (let i = 2; j.texture_data?.[tile]; i++) tile = `${name}_${i}`;
  return { text: put(text, ['texture_data', tile], { textures: clean(path) }), tile };
}
/** Repite una imagen hacia abajo para empezar una tira de n fotogramas. */
export function strip({ width, height, data }, n) { const out = new Uint8ClampedArray(data.length * n); for (let i = 0; i < n; i++) out.set(data, data.length * i); return { width, height: height * n, data: out }; }
