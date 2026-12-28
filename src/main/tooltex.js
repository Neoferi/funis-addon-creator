/** Herramientas de textura con la misma lógica que el taller 3D: variantes de una criatura y mapas PBR. */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { parseJsonc } from '../shared/jsonc.js';
import { rewriteJson } from '../shared/jsonpatch.js';
import { decodeImage, encodePng, encodeGray } from '../shared/image.js';
import { newImage, regions } from '../shared/paint.js';
import * as G from '../shared/geo.js';
import * as T from '../shared/texedit.js';
import * as V from '../shared/variants.js';
import { S as s, N as n, B as b, ARR as arr, OBJ as obj } from './toolkit.js';

const SURF = Object.keys(T.SURFACES), noExt = (p) => p.replace(/\.(png|tga)$/i, ''), leaf = (p) => p.split('/').pop();
export const TEX_TOOLS = [
  { name: 'add_variant', write: true, description: 'Da a una criatura otra textura que el juego elige con query.variant: copia la textura actual, la añade a la entidad de cliente y a su controlador de renderizado y, con spawn, cada criatura aparece con una al azar. Después pinta la copia con edit_texture. No repite una variante que ya existe.', input: obj({ entity: s('Entidad de cliente en el RP. Ejemplo: entity/ogro.entity.json'), name: s('Nombre de la variante: minúsculas, números y _'), from: s('Textura de partida, si no es la primera de la entidad'), spawn: s('Entidad del BP que elegirá variante al aparecer. Ejemplo: entities/ogro.json') }, ['entity', 'name']) },
  { name: 'make_pbr', write: true, description: `Mapas para Vibrant Visuals: crea o cambia el texture_set de una textura con su mapa de metal, brillo propio y rugosidad (MER) y su relieve. Sin parts, la superficie va a toda la textura. Superficies: ${SURF.join(', ')}. No cambia la textura de color ni el manifest: avisa si falta la capacidad «pbr» o la versión mínima.`, input: obj({ texture: s('Textura de color en el RP'), surface: s('Superficie general', { enum: SURF }), relief: s('Relieve sacado del dibujo. heightmap solo sirve para bloques', { enum: ['normal', 'heightmap', 'none'] }), strength: n('Fuerza del relieve, de 0.25 a 4'), invert: b('Lo oscuro sobresale'), model: s('Ruta del .geo.json, para usar parts y separar el relieve de cada cara'), geometry: s('Identificador, si el archivo tiene varios modelos'), parts: arr(obj({ bones: arr(s('Hueso'), 'Huesos'), surface: s('Superficie', { enum: SURF }) }, ['bones', 'surface']), 'Superficie de huesos concretos') }, ['texture']) },
];

export function texRun(kit) {
  const { idOf, load, ext, save, absent, askUi, libs } = kit, text = (d) => Buffer.from(d.data).toString('utf8').replace(/^\uFEFF/, '');
  return {
    async add_variant(a, ctx) {
      const id = idOf('RP'), rel = ext(a.entity, /\.json$/i, '.json'), old = await load(id, rel), client = parseJsonc(text(old)), d = client['minecraft:client_entity']?.description; if (!d) throw new Error('Ese archivo no es una entidad de cliente');
      if (!/^[a-z0-9_]+$/.test(a.name)) throw new Error('name solo admite minúsculas sin acentos, números y _');
      const from = noExt(a.from ?? Object.values(d.textures ?? {})[0] ?? ''), src = await load(id, from + '.png').catch(absent); if (!src) throw new Error(`No existe «${from}.png» en el resource pack`);
      const to = `${from}_${a.name}`; if (await load(id, to + '.png').catch(absent)) throw new Error(`Ya existe «${to}.png»`);
      const rc = V.controllersOf(d)[0]?.id, at = new Map((await askUi('names', { lists: ['renderController'] }, 30000)).renderController.map(([k, ...f]) => [k, f])), f = at.get(rc), mine = f?.[0] === id, theirs = f && !mine ? parseJsonc(await fsp.readFile(path.join((await libs()).dir, 'vanilla/resource_pack', f[1]), 'utf8')) : null, of = mine ? await load(id, f[1]) : null, own = of && parseJsonc(text(of));
      const sf = a.spawn ? await load(idOf('BP'), ext(a.spawn, /\.json$/i, '.json')) : null, r = V.addSkin(client, (own ?? theirs)?.render_controllers?.[rc] ?? null, own, { name: a.name, path: to }), file = of ? f[1] : `render_controllers/${leaf(rel).replace(/(\.entity)?\.json$/i, '')}_variantes.render_controllers.json`;
      const server = sf && V.spawnSkins(parseJsonc(text(sf)), r.skins); // si algo no vale, falla antes de escribir
      if (!of && await load(id, file).catch(absent)) throw new Error(`Ya existe «${file}»`);
      await save(ctx, id, to + '.png', src.data); await save(ctx, id, file, of ? rewriteJson(text(of), r.controllers) : G.pretty(r.controllers), of); await save(ctx, id, rel, rewriteJson(text(old), r.client), old);
      if (sf) await save(ctx, idOf('BP'), a.spawn, rewriteJson(text(sf), server), sf);
      return `Variante «${a.name}» creada: ${to}.png, copia de ${from}.png. Hay ${r.skins} texturas y se elige con ${r.query}.${sf ? ' Cada criatura aparece con una al azar.' : ' Falta quien la elija: pasa spawn, o pon minecraft:variant en la entidad del behavior pack.'}`;
    },
    async make_pbr(a, ctx) {
      const id = idOf('RP'), rel = ext(a.texture, /\.(png|tga)$/i, '.png'), src = await load(id, rel), img = await decodeImage(src.data, rel), base = noExt(rel), dir = base.slice(0, -leaf(base).length), name = leaf(base), set = base + '.texture_set.json';
      if (a.parts?.length && !a.model) throw new Error('parts necesita model');
      const gf = a.model ? parseJsonc(text(await load(id, a.model))) : null, g = gf && G.pickGeo(gf, a.geometry), block = /^textures\/blocks\//i.test(rel);
      const os = await load(id, set).catch(absent), json = os ? parseJsonc(text(os)) : null, q = json?.['minecraft:texture_set'], had = q?.metalness_emissive_roughness; if (os && !q) throw new Error('El texture_set que hay no se entiende'); if (q && (q.metalness_emissive_roughness_subsurface !== undefined || (had !== undefined && (typeof had !== 'string' || had.startsWith('#'))))) throw new Error('El texture_set que hay usa valores fijos o MERS. Cámbialo a mano.');
      const relief = a.relief ?? (q ? 'none' : block ? 'heightmap' : 'normal'); if (relief === 'heightmap' && !block) throw new Error('heightmap solo sirve para texturas de bloque; usa normal'); if (q && relief !== 'none' && q[relief === 'normal' ? 'heightmap' : 'normal'] !== undefined) throw new Error('Un texture_set lleva normales o alturas, no las dos');
      const mn = had ?? name + '_mer', mp = `${dir}${mn}.png`, om = await load(id, mp).catch(absent); if (om && !had) throw new Error(`Ya existe «${mp}» y no lo usa este texture_set`);
      let mer = om ? await decodeImage(om.data, mp) : T.setMer(newImage(img.width, img.height), T.SURFACES[a.surface ?? 'matte']); if (om && a.surface) mer = T.setMer(mer, T.SURFACES[a.surface]);
      for (const p of a.parts ?? []) { if (mer.width !== img.width || mer.height !== img.height) throw new Error('El MER tiene otro tamaño que la textura'); const m = new Uint8Array(img.width * img.height); for (const z of regions(g, img, { bones: p.bones })) for (let y = 0; y < z.h; y++) for (let x = 0; x < z.w; x++) { const [u, v] = z.at(x, y); if (u >= 0 && v >= 0 && u < img.width && v < img.height) m[v * img.width + u] = 1; } mer = T.setMer(mer, T.SURFACES[p.surface], m); }
      const names = { color: name, mer: mn }, k = Math.min(4, Math.max(0.25, a.strength ?? 1)); let rp = null, data = null, or = null;
      if (relief !== 'none') { const high = T.heightFrom(img, { invert: a.invert === true }); names[relief] = q?.[relief] ?? `${name}_${relief}`; if (typeof names[relief] !== 'string' || names[relief].startsWith('#')) throw new Error('El relieve del texture_set es un valor fijo. Cámbialo a mano.'); rp = `${dir}${names[relief]}.png`; or = await load(id, rp).catch(absent); if (or && !q?.[relief]) throw new Error(`Ya existe «${rp}» y no lo usa este texture_set`); data = relief === 'normal' ? await encodePng(T.normalFrom(high, img.width, img.height, { strength: k, zone: g ? T.zoneMap(g, img) : null, wrap: block })) : await encodeGray({ width: img.width, height: img.height, data: high.map((v) => 127.5 + (v - 127.5) * Math.min(1, k / 2)) }); }
      const next = json ? { ...json, 'minecraft:texture_set': { ...q, metalness_emissive_roughness: mn, ...(rp && { [relief]: names[relief] }) } } : T.textureSet(names);
      await save(ctx, id, mp, await encodePng(mer), om); if (rp) await save(ctx, id, rp, data, or); await save(ctx, id, set, json ? rewriteJson(text(os), next) : G.pretty(next), os);
      const mf = parseJsonc(text(await load(id, 'manifest.json'))), v = mf.header?.min_engine_version, low = Array.isArray(v) && [1, 21, 120].reduce((r, x, i) => r || Math.sign(v[i] - x), 0) < 0;
      return `Guardado: ${set}, ${mp}${rp ? `, ${rp}` : ''}.${mf.capabilities?.includes?.('pbr') ? '' : ' Falta "capabilities": ["pbr"] en el manifest del RP: sin eso el juego no usa los mapas. Pregunta al usuario antes de añadirlo.'}${low ? ` El manifest pide ${v.join('.')}; Microsoft pide 1.21.120 para Vibrant Visuals. Subirlo es decisión del usuario.` : ''}${relief === 'normal' ? ' La documentación no dice hacia dónde apunta el verde de las normales: hay que verlo en el juego.' : ''}`;
    },
  };
}
