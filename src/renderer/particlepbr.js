/** Partículas: valores de brillo y metal del texture_set de su textura. */
import { h, api, button, state, fail, toast } from './core.js';
import { textureFile } from './assets.js';
import { refresh } from './explorer.js';
import { tryJsonc } from '../shared/jsonc.js';
import { textureSet } from '../shared/texedit.js';

const dec = new TextDecoder(), enc = new TextEncoder(), KEYS = ['Metal', 'Brillo propio', 'Rugosidad', 'Luz que atraviesa'];
export function pbrBox(panel) {
  const box = h('div.foldbody.pbrbox', {}, h('p.hint', {}, 'Cargando…')), rp = state.project?.rp, name = panel.json?.particle_effect?.description?.basic_render_parameters?.texture ?? '', own = textureFile(name);
  if (!rp || !own || own[0] !== rp.id) { box.replaceChildren(h('p.hint', {}, 'Hace falta una textura propia del addon.')); return box; }
  const rel = own[1].replace(/\.(png|tga)$/i, '') + '.texture_set.json', base = rel.split('/').pop().replace('.texture_set.json', '');
  const write = async (json, old) => { if (state.unsaved?.(rp.id, rel)) throw new Error('Guarda antes los cambios de ese archivo'); const r = await api('write', rp.id, rel, enc.encode(JSON.stringify(json, null, '\t')), old); if (r.exists || r.conflict) throw new Error('Ese archivo cambió mientras se guardaba'); };
  const draw = async () => {
    const has = (state.files.get(rp.id)?.files ?? []).includes(rel), file = has ? await api('read', rp.id, rel) : null, json = file && tryJsonc(dec.decode(file.data)), q = json?.['minecraft:texture_set']; if (panel.dead) return;
    if (!has) { box.replaceChildren(h('p.hint', {}, 'Con Vibrant Visuals la partícula puede brillar o parecer de metal. Se guarda en un archivo aparte y el juego lo ignora sin Vibrant Visuals. Aquí no se ve el resultado: compruébalo en el juego.'), button('Añadir', async () => { try { await write(textureSet({ color: base, mer: [0, 0, 255] }), null); await refresh(rp.id); await draw(); } catch (e) { fail(e); } }, { ic: 'plus', cls: 'small', disabled: !panel.view.apply })); return; }
    const key = q?.metalness_emissive_roughness_subsurface !== undefined ? 'metalness_emissive_roughness_subsurface' : 'metalness_emissive_roughness', v = q?.[key], four = key.endsWith('subsurface');
    const now = Array.isArray(v) ? v.map(Number) : typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)) : v === undefined ? [0, 0, 255] : null;
    if (!q || !now) { box.replaceChildren(h('p.hint', {}, 'Los valores salen de otra imagen. Ábrela para cambiarlos.')); return; }
    const save = async () => { try { await write({ ...json, 'minecraft:texture_set': { ...q, [key]: now } }, file.mtime ?? file.token ?? null); toast('Guardado'); await draw(); } catch (e) { fail(e); await draw(); } };
    box.replaceChildren(...now.map((n, i) => { const out = h('small.dim', {}, n); return h('label.field', {}, KEYS[i], h('div.row', {}, h('input.grow', { type: 'range', min: 0, max: 255, value: n, disabled: !panel.view.apply, 'aria-label': KEYS[i], oninput: (e) => { now[i] = +e.target.value; out.textContent = e.target.value; }, onchange: save }), out)); }), four || h('p.hint', {}, 'Aquí no se ve el resultado: compruébalo en el juego con Vibrant Visuals.'));
  };
  draw().catch(fail); return box;
}
