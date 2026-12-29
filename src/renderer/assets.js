/** Resuelve texturas, modelos y JSON buscando primero en el addon y después en vanilla. */
import { api, state, lib, listen, emit, readText } from './core.js';
import { decodeImage } from '../shared/image.js';
import { parseJsonc, tryJsonc } from '../shared/jsonc.js';
import { bindsFrom } from '../shared/geo.js';
import { materialOf, readMaterials } from '../shared/materials.js';

const images = new Map(), jsons = new Map();
listen('fsChange', ({ id, rels }) => { for (const r of rels) { images.delete(id + '/' + r); jsons.delete(id + '/' + r); } });
listen('projectClosed', () => { images.clear(); jsons.clear(); });
export const clearVanilla = () => { for (const m of [images, jsons]) for (const k of m.keys()) if (k.startsWith('vanilla')) m.delete(k); };

const root = (id) => 'vanilla/' + (id === 'vanilla-BP' ? 'behavior_pack/' : 'resource_pack/');

/** Archivos abiertos con cambios sin guardar que una vista quiere ver ya: clave → función que da el JSON. */
export const live = new Map();
/** Archivos como estaban antes, solo mientras se hace una foto de «antes»: pack/ruta en minúsculas → contenido, o null si no existía. */
let past = null, turn = Promise.resolve();
const before = (id, rel) => past?.get((id + '/' + rel).toLowerCase());
/** Hace algo viendo unos archivos como estaban. De uno en uno; al acabar, las vistas abiertas se repasan por si leyeron algo antiguo. */
export function withPast(list, fn) {
  const go = turn.then(async () => {
    past = new Map(list.map((f) => [(f.id + '/' + f.rel).toLowerCase(), f.data]));
    try { return await fn(); } finally { past = null; for (const [id, l] of Map.groupBy(list, (f) => f.id)) emit('fsChange', { id, rels: l.map((f) => f.rel) }); }
  });
  turn = go.catch(() => {});
  return go;
}
/** Texto de un archivo del addon, como está o como estaba. */
export async function textAt(id, rel) { const old = before(id, rel); if (old === null) throw Object.assign(new Error('No existía'), { code: 'ENOENT' }); return old ? new TextDecoder().decode(old) : readText(id, rel); }
/** Lee un JSON por [pack, ruta]; admite archivos vanilla. */
export function jsonAt([id, rel]) {
  if (before(id, rel) !== undefined) return textAt(id, rel).then(parseJsonc);
  const key = id + '/' + rel, now = live.get(key)?.();
  if (now) return Promise.resolve(now);
  if (!jsons.has(key)) {
    const p = (id.startsWith('vanilla') ? lib(root(id) + rel, 'text') : readText(id, rel)).then(parseJsonc);
    jsons.set(key, p);
    p.catch(() => jsons.delete(key));
  }
  return jsons.get(key);
}
/** Lo creado en una pestaña y aún sin guardar, que el índice no conoce: «lista/identificador» → [pack, ruta]. */
export const fresh = new Map();
export const locate = (list, id) => fresh.get(list + '/' + id) ?? state.index.get(list)?.get(id) ?? state.vanilla.get(list)?.get(id) ?? null;
export async function jsonOf(list, id) { const f = locate(list, id); return f ? jsonAt(f).catch(() => null) : null; }

/** Materiales propios del addon (carpeta materials). */
export async function ownMaterials() {
  const rp = state.project?.rp, list = rp ? (state.files.get(rp.id)?.files ?? []).filter((f) => /^materials\/[^/]+\.material$/i.test(f)).slice(0, 40) : [];
  return readMaterials(await Promise.all(list.map((f) => jsonAt([rp.id, f]).catch(() => null))));
}
/** Material que brilla según el alfa (entity_emissive_alpha) de quien dibuja un modelo, o null. */
export async function glowOf(geometry) {
  if (!state.project?.rp) return null;
  let own = null;
  for (const list of ['clientEntity', 'attachable']) {
    const ids = [...state.index.get(list)?.keys() ?? []];
    for (let i = 0; i < ids.length; i += 32) for (const j of await Promise.all(ids.slice(i, i + 32).map((x) => jsonOf(list, x)))) {
      const d = (j?.['minecraft:client_entity'] ?? j?.['minecraft:attachable'])?.description; if (!Object.values(d?.geometry ?? {}).includes(geometry)) continue;
      own ??= await ownMaterials(); for (const m of Object.values(d.materials ?? {})) { const k = materialOf(m, own); if (k.emissive === 'alpha') return k; }
    }
  }
  return null;
}

/** Archivo de una textura a partir de su ruta sin extensión. */
export function textureFile(path) {
  if (typeof path !== 'string') return null;
  const p = path.replace(/\.(png|tga|jpg|jpeg)$/i, '');
  return locate('texture', p) ?? locate('texture', p.toLowerCase());
}
/** @returns {Promise<{width,height,data}|null>} */
export function texture(path) {
  const f = textureFile(path);
  if (!f) return Promise.resolve(null);
  const key = f.join('/'), old = before(...f);
  if (old !== undefined) return old ? decodeImage(old, f[1]).catch(() => null) : Promise.resolve(null);
  if (!images.has(key)) images.set(key, (f[0].startsWith('vanilla') ? lib(root(f[0]) + f[1], 'bytes') : api('read', ...f).then((r) => r.data)).then((b) => decodeImage(b, f[1])).catch(() => null));
  return images.get(key);
}

/** Descarta huesos y cubos mal escritos para que lo demás se pueda ver. */
const bonesOf = (l) => (Array.isArray(l) ? l : []).filter((b) => typeof b?.name === 'string').map((b) => (b.cubes === undefined ? b : { ...b, cubes: (Array.isArray(b.cubes) ? b.cubes : []).filter((c) => c && typeof c === 'object') }));
/** Unifica los formatos 1.8 y 1.12 de geometría. */
export function geometriesIn(j) {
  const out = new Map();
  if (Array.isArray(j?.['minecraft:geometry'])) for (const g of j['minecraft:geometry']) {
    const d = g?.description ?? {};
    if (typeof d.identifier === 'string') out.set(d.identifier, { id: d.identifier, tw: +d.texture_width || 64, th: +d.texture_height || 64, bones: bonesOf(g.bones), parent: null, loose: !bindsFrom(j.format_version) });
  }
  for (const [k, g] of Object.entries(j ?? {})) {
    if (!k.startsWith('geometry.') || !g || typeof g !== 'object') continue;
    const [id, parent] = k.split(':');
    out.set(id, { id, tw: +g.texturewidth || (parent ? 0 : 64), th: +g.textureheight || (parent ? 0 : 64), bones: bonesOf(g.bones), parent: parent ?? null, loose: true });
  }
  return out;
}

export async function geometry(id, depth = 0) {
  if (typeof id !== 'string') return null;
  const j = await jsonOf('geometry', id);
  const g = j && geometriesIn(j).get(id);
  return g ? inherit(g, depth) : null;
}
export async function inherit(g, depth = 0) {
  if (!g.parent || depth > 8) return { ...g, tw: g.tw || 64, th: g.th || 64 };
  const p = await geometry(g.parent, depth + 1);
  if (!p) return { ...g, tw: g.tw || 64, th: g.th || 64 };
  const bones = new Map(p.bones.map((b) => [b.name, b]));
  for (const b of g.bones) {
    const o = bones.get(b.name);
    bones.set(b.name, o ? { ...o, ...b, cubes: b.reset ? b.cubes : b.cubes ?? o.cubes } : b);
  }
  return { id: g.id, tw: g.tw || p.tw, th: g.th || p.th, bones: [...bones.values()], parent: null, loose: g.loose };
}

/** Mapas de texturas de bloques: addon sobre vanilla. */
export async function terrain() {
  const [vt, vb, vf] = await Promise.all([lib('vanilla/resource_pack/textures/terrain_texture.json'), lib('vanilla/resource_pack/blocks.json'), lib('vanilla/resource_pack/textures/flipbook_textures.json').catch(() => [])]);
  const rp = state.project?.rp;
  const has = (f) => rp && state.files.get(rp.id)?.files.includes(f);
  const own = async (f) => (has(f) ? tryJsonc(await readText(rp.id, f).catch(() => '')) : null);
  const [t, b, f] = await Promise.all([own('textures/terrain_texture.json'), own('blocks.json'), own('textures/flipbook_textures.json')]);
  // Texturas animadas: en las vistas se usa un solo fotograma
  const flip = new Set([vf, f].flatMap((x) => (Array.isArray(x) ? x : [])).map((x) => x?.flipbook_texture).filter((x) => typeof x === 'string'));
  return { textures: { ...vt.texture_data, ...t?.texture_data }, blocks: { ...vb, ...b }, flip };
}
