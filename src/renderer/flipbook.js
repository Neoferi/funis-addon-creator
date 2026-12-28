/** Texturas de bloque animadas, desde el editor de imágenes: preparar la tira y darla de alta en el juego. */
import { h, api, button, state, packOf, strictText, readText, toast, fail } from './core.js';
import { refresh } from './explorer.js';
import { tryJsonc } from '../shared/jsonc.js';
import { tilesOf, flipOf, setFlip, dropFlip, addTile, strip } from '../shared/flipbook.js';

const FLIP = 'textures/flipbook_textures.json', TERRAIN = 'textures/terrain_texture.json', enc = new TextEncoder();
const real = (id, rel) => state.files.get(id)?.files.find((f) => f.toLowerCase() === rel);
const textOf = async (id, rel) => { const f = real(id, rel); return f ? readText(id, f) : ''; };

/** Cambia un archivo del pack a partir de lo que dice ahora. Si no existe, se crea. */
async function edit(id, rel, fn) {
  const f = real(id, rel) ?? rel, own = !!real(id, rel);
  if (state.unsaved(id, f)) throw new Error(`Guarda antes «${f}»: hay que añadirle datos`);
  const now = own ? await api('read', id, f) : { data: new Uint8Array(), mtime: null }, all = strictText(now.data);
  if (all === null) throw new Error(`«${f}» no está en UTF-8: conviértelo antes de añadirle datos`);
  const bom = all.startsWith('\uFEFF') ? '\uFEFF' : '', next = fn(all.slice(bom.length));
  if (next === all.slice(bom.length)) return;
  const w = await api('write', id, f, enc.encode(bom + next), now.mtime);
  if (w.conflict || w.exists) throw new Error(`«${f}» cambió mientras se escribía. Vuelve a intentarlo.`);
}

export function flipbookBox(ed) {
  const box = h('div.flipbook'), path = ed.rel.replace(/\.(png|tga)$/i, ''), rp = packOf(ed.id)?.kind === 'RP' && !packOf(ed.id)?.vanilla;
  if (!rp || !/^textures\//i.test(ed.rel) || !/^textures\/blocks?\//i.test(ed.rel)) return box;
  const { width: w, height: hh } = ed.img, n = hh / w, frames = Number.isInteger(n) && n >= 2 ? n : 0;
  async function draw() {
    const [terrain, flip] = await Promise.all([textOf(ed.id, TERRAIN), textOf(ed.id, FLIP)]), now = flipOf(flip, path), tiles = tilesOf(tryJsonc(terrain), path);
    if (ed.dead) return;
    const kids = [h('h3', {}, 'Bloque animado')];
    if (!frames) {
      const many = h('input', { type: 'number', min: 2, max: 64, value: 4, 'aria-label': 'Fotogramas' });
      kids.push(h('div.row', {}, many, button('Crear fotogramas', () => { const k = Math.min(64, Math.max(2, Math.trunc(+many.value) || 4)); if (w * k > 16384) { toast('Salen demasiados fotogramas para una sola textura: elige un tamaño menor', 'error'); return; } ed.each((img) => strip(img, k)); }, { cls: 'small', disabled: w !== hh })), h('p.hint', {}, w === hh ? 'Repite el dibujo hacia abajo. Después cambia cada fotograma y anímalo en el juego.' : 'Para animarla, la textura tiene que ser cuadrada.'));
    } else {
      const ticks = h('input', { type: 'number', min: 1, max: 1200, step: 1, value: now?.ticks_per_frame ?? 2, 'aria-label': 'Duración de cada fotograma' }), blend = h('input', { type: 'checkbox', checked: now ? now.blend_frames !== false : true });
      const tile = tiles.length > 1 && !now && h('select', { 'aria-label': 'Nombre del bloque' }, tiles.map((t, i) => h('option', { value: i }, t.tile + (t.index !== undefined ? ` [${t.index}]` : '') + (t.variant !== undefined ? ` (${t.variant})` : ''))));
      const go = (fn, msg) => async (e) => { const b = e.currentTarget; b.disabled = true; try { await fn(); await refresh(ed.id); toast(msg); } catch (x) { fail(x); } if (!ed.dead) ed.panel(); };
      const save = go(async () => {
        let t = tiles[tile ? +tile.value : 0];
        if (!t && !now) { let name; await edit(ed.id, TERRAIN, (s) => { const r = addTile(s, path, path.split('/').pop().toLowerCase()); name = r.tile; return r.text; }); t = { tile: name }; }
        await edit(ed.id, FLIP, (s) => setFlip(s, path, { ticks: +ticks.value, blend: blend.checked, tile: t }));
        ed.fps = Math.min(30, Math.max(1, Math.round(20 / (+ticks.value || 2))));
      }, now ? 'Animación cambiada' : 'Animación añadida. En el juego se verá en los bloques que usan esta textura.');
      kids.push(tile && h('label.field', {}, 'Nombre del bloque', tile), h('label.field', {}, 'Duración de cada fotograma', h('div.row', {}, ticks, h('small.dim', {}, '20 = un segundo'))), h('label.check', {}, blend, h('span', {}, 'Mezclar un fotograma con el siguiente')),
        now ? h('div.row.wrap', {}, button('Guardar cambios', save, { cls: 'small primary' }), button('Quitar animación', go(() => edit(ed.id, FLIP, (s) => dropFlip(s, path)), 'La textura ya no está animada'), { cls: 'small' })) : h('div.row', {}, button('Animar en el juego', save, { cls: 'small primary' })),
        now ? h('p.hint', {}, `Animada como «${now.atlas_tile}».`) : h('p.hint', {}, 'Se apunta en textures/flipbook_textures.json.'));
    }
    box.replaceChildren(...kids.filter(Boolean));
  }
  draw().catch(fail);
  return box;
}
