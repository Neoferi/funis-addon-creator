/** Qué bloques, entidades, ítems y botines existen, para revisar lo que se edita en una estructura. */
import { idx, lib, state, listen } from './core.js';
import { jsonAt, jsonOf } from './assets.js';
import { ownBlock } from '../shared/ownblock.js';

let made = null;
listen('index', () => { made = null; }); listen('projectClosed', () => { made = null; });

/** @returns {Promise<{blocks:Map|null, own:Function, known:object}>} */
export function structWorld() {
  return (made ??= (async () => {
    const d = await lib('vanilla/metadata/vanilladata_modules/mojang-blocks.json').catch(() => null);
    const vals = new Map((d?.block_properties ?? []).map((p) => [p.name, p.values.map((v) => v.value)])), blocks = d && new Map(d.data_items.map((x) => [x.name, Object.fromEntries((x.properties ?? []).map((p) => [p.name, vals.get(p.name) ?? []]))])), open = new Map();
    await Promise.all([...(state.index.get('block') ?? [])].map(async ([id, f]) => { const o = ownBlock(await jsonAt(f).catch(() => null)); blocks?.set(id, o.states); open.set(id, o.open); }));
    const set = (k) => new Set(idx(k)), [en, it, lt] = ['entity', 'item', 'lootTable'].map(set), low = new Set([...lt].map((x) => x.toLowerCase()));
    return { blocks, own: (n) => open.get(n), known: { entity: (i) => !en.size || en.has(i), item: (i) => !it.size || it.has(i) || !!blocks?.has(i), loot: (p) => low.has(p.toLowerCase()) } };
  })());
}
/** Los datos del juego más lo que ya usa esta estructura: un bloque antiguo se puede seguir copiando y colocando. */
export function lenient(blocks, palette) {
  if (!blocks) return null;
  const out = new Map(blocks);
  for (const b of palette) {
    const p = out.get(b.name), add = Object.entries(b.states).filter(([k, v]) => !p?.[k]?.some((x) => x === v || (typeof x === 'boolean' && +x === v)));
    if (!p || add.length) { const q = { ...p }; for (const [k, v] of add) q[k] = [...(q[k] ?? []), v]; out.set(b.name, q); }
  }
  return out;
}
export const mobJson = (id) => jsonOf('entity', id);
