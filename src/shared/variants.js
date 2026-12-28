/** Variantes de una criatura: varias texturas para el mismo modelo, elegidas con query.variant. */
const bad = (m) => { throw new Error(m); }, clone = (x) => structuredClone(x);
export const GROUP = 'variante_';
const clientOf = (j) => (j?.['minecraft:client_entity'] ?? bad('Ese archivo no es una entidad de cliente')).description;
/** Los controladores que usa una entidad: [{ id, i }]. Pueden llevar una condición. */
export const controllersOf = (d) => (d.render_controllers ?? []).map((x, i) => ({ i, id: typeof x === 'string' ? x : Object.keys(x ?? {})[0] })).filter((x) => x.id);
const ARR = /^Array\.([\w.]+)\s*\[(.+)\]$/i, find = (o, k) => Object.keys(o ?? {}).find((x) => x.toLowerCase() === k.toLowerCase());
/** La lista de texturas que ya elige una variante, o null. */
export function skinsOf(def) { for (const t of def?.textures ?? []) { const m = ARR.exec(String(t).trim()); if (!m) continue; const l = def.arrays?.textures, k = find(l, 'Array.' + m[1]) ?? find(l, m[1]); if (k) return { key: k, query: m[2].trim(), list: l[k] }; } return null; }

/**
 * Añade una textura como variante. client: entidad de cliente; def: controlador que usa ahora (del addon o de Minecraft);
 * own: el archivo del addon que lo contiene, o null si hay que crear uno.
 * Devuelve { client, controllers, id, skins } con copias ya cambiadas.
 */
export function addSkin(client, def, own, { name, path }) {
  const c = clone(client), d = clientOf(c); d.textures ??= {};
  if (!/^[a-z0-9_]+$/i.test(name)) bad('El nombre de la variante solo admite letras sin acentos, números y _');
  if (find(d.textures, name)) bad(`La entidad ya tiene una textura llamada «${name}»`);
  const base = Object.keys(d.textures)[0] ?? bad('La entidad todavía no tiene ninguna textura');
  const rc = controllersOf(d)[0] ?? bad('La entidad no tiene controlador de renderizado');
  d.textures[name] = path;
  const mine = own?.render_controllers?.[rc.id], found = skinsOf(mine);
  if (found) { const j = clone(own); skinsOf(j.render_controllers[rc.id]).list.push('Texture.' + name); return { client: c, controllers: j, id: rc.id, skins: found.list.length + 1, query: found.query }; }
  if (skinsOf(def) && !mine) { const s = skinsOf(def); if (!/variant/i.test(s.query)) bad('Ese controlador ya elige la textura de otra forma. Añádela a mano.'); }
  const id = mine ? rc.id : `controller.render.${String(d.identifier).replace(/^[^:]*:/, '').replace(/\W/g, '_')}_variantes`, j = own && mine ? clone(own) : { format_version: '1.8.0', render_controllers: {} };
  const n = clone(def ?? { geometry: 'Geometry.default', materials: [{ '*': 'Material.default' }], textures: ['Texture.' + base] }), old = skinsOf(n);
  if (old) old.list.push('Texture.' + name); else { n.arrays = { ...n.arrays, textures: { ...n.arrays?.textures, 'Array.variantes': [String(n.textures?.[0] ?? 'Texture.' + base), 'Texture.' + name] } }; n.textures = ['Array.variantes[query.variant]', ...(n.textures ?? []).slice(1)]; }
  j.render_controllers[id] = n;
  if (id !== rc.id) { const x = d.render_controllers[rc.i]; d.render_controllers[rc.i] = typeof x === 'string' ? id : { [id]: Object.values(x)[0] }; }
  return { client: c, controllers: j, id, skins: skinsOf(n).list.length, query: skinsOf(n).query };
}
/** Hace que cada criatura aparezca con una variante al azar, sin quitar lo que ya hacía al aparecer. */
export function spawnSkins(server, count) {
  const s = clone(server), e = s?.['minecraft:entity'] ?? bad('Ese archivo no es una entidad'); e.component_groups ??= {}; e.events ??= {};
  for (let i = 0; i < count; i++) e.component_groups[GROUP + i] = { ...e.component_groups[GROUP + i], 'minecraft:variant': { value: i } };
  const pick = { randomize: Array.from({ length: count }, (_, i) => ({ weight: 1, add: { component_groups: [GROUP + i] } })) }, ours = (x) => !!x?.randomize?.length && x.randomize.every((r) => r.add?.component_groups?.[0]?.startsWith(GROUP)), k = 'minecraft:entity_spawned', was = e.events[k];
  const weigh = (x) => { for (const [i, r] of x.randomize.entries()) if (Number.isFinite(r.weight) && pick.randomize[i]) pick.randomize[i].weight = r.weight; return pick; };
  if (!was || !Object.keys(was).length) e.events[k] = pick; else if (ours(was)) e.events[k] = weigh(was); else if (Array.isArray(was.sequence)) { const i = was.sequence.findIndex(ours); if (i >= 0) was.sequence[i] = weigh(was.sequence[i]); else was.sequence.push(pick); } else e.events[k] = { sequence: [was, pick] };
  return s;
}
