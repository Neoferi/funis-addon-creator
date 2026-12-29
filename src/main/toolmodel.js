/** Herramientas de modelado que usan la misma lógica que el taller 3D: imagen a modelo, objeto en la mano y .bbmodel. */
import { parseJsonc } from '../shared/jsonc.js';
import { rewriteJson } from '../shared/jsonpatch.js';
import { decodeImage, decodePng, encodePng } from '../shared/image.js';
import { makeIcon, styleOf } from '../shared/iconmaker.js';
import * as G from '../shared/geo.js';
import { extrude } from '../shared/geotools.js';
import { SLOTS, clipsOf, addHold, splitSlot, shiftPose } from '../shared/holdpose.js';
import { S as s, N as n, B as b, ARR as arr, OBJ as obj } from './toolkit.js';

const V3 = (d) => arr(n('Número'), d);
export const MODEL_TOOLS = [
  { name: 'image_to_model', write: true, description: 'Convierte una textura del RP en un modelo con grosor, juntando los píxeles visibles en pocos cubos. Crea un modelo nuevo que usa esa misma textura. Hasta 256 × 256 píxeles.', input: obj({ texture: s('Ruta de la textura en el RP'), path: s('Ruta del .geo.json que se crea'), identifier: s('geometry.algo; si falta sale del nombre'), depth: n('Grosor en unidades; por defecto 1'), scale: n('Unidades por píxel; por defecto 1'), bone: s('Nombre del hueso; por defecto item'), at: V3('Centro de abajo [x, y, z]; por defecto [0, 24, 0], el agarre de un objeto') }, ['texture', 'path']) },
  { name: 'make_icon', write: true, description: 'Dibuja el icono de un objeto a partir de su modelo: en diagonal, con pocos tonos y borde oscuro. Copia del addon cuántos tonos y qué borde usan sus iconos. Es un punto de partida: míralo y retócalo con edit_texture.', input: obj({ model: s('Ruta del .geo.json en el RP'), geometry: s('Identificador de geometría, si el archivo tiene varias'), texture: s('Ruta de su textura en el RP'), path: s('Ruta del PNG. Ejemplo: textures/items/baston.png'), size: n('16 o 32; por defecto 16'), view: s('Lado que se dibuja; por defecto front', { enum: ['front', 'back', 'left', 'right', 'top', 'three_quarter'] }), colors: n('Tonos, de 3 a 32; por defecto los de los iconos del addon'), outline: b('Con borde oscuro; por defecto como los iconos del addon'), diagonal: b('Lo largo va en diagonal; por defecto sí'), replace: b('Reemplaza un icono que ya existe') }, ['model', 'texture', 'path']) },
  { name: 'pose_item', write: true, description: 'Coloca un objeto en la mano (o una armadura puesta) moviendo su hueso en la animación de esa vista. Si la vista no tiene animación, la crea y la enlaza en el attachable. Los valores se suman a la postura actual; las expresiones y los fotogramas se respetan. Sin cambios, dice qué animación usa cada vista. Revísalo con render_item.', input: obj({ attachable: s('Ruta del attachable en el RP'), first: b('true: primera persona; false: tercera'), slot: s('Dónde va; por defecto main_hand', { enum: SLOTS }), bone: s('Hueso del modelo que se mueve'), position: V3('Cambio de posición [x, y, z] en unidades'), rotation: V3('Cambio de giro [x, y, z] en grados'), scale: V3('Por cuánto se multiplica [x, y, z]'), split: b('Con off_hand: darle su propia postura, en espejo, en vez de compartir la de la mano principal') }, ['attachable']) },
];

export function modelRun(kit) {
  const { idOf, load, ext, save, absent, askUi } = kit, text = (d) => Buffer.from(d.data).toString('utf8').replace(/^\uFEFF/, '');
  return {
    async image_to_model(a, ctx) {
      const id = idOf('RP'), t = await load(id, ext(a.texture, /\.(png|tga)$/i, '.png')), img = await decodeImage(t.data, a.texture), rel = ext(a.path, /\.json$/i, '.geo.json');
      if (await load(id, rel).catch(absent)) throw new Error('Ese modelo ya existe. Usa otra ruta.');
      const base = rel.split('/').pop().replace(/(\.geo)?\.json$/i, '').replace(/[^\w.-]/g, '_'), ident = a.identifier ?? 'geometry.' + base, bone = a.bone ?? 'item', at = a.at ?? [0, 24, 0];
      if (!/^geometry\.[\w.-]+$/.test(ident)) throw new Error('El identificador debe empezar por «geometry.»');
      if (at.length !== 3 || !at.every(Number.isFinite)) throw new Error('at necesita tres números');
      const cubes = extrude(img, { depth: a.depth ?? 1, scale: a.scale ?? 1, at }), json = G.newGeo(ident, img.width, img.height), g = G.pickGeo(json);
      G.applyOps(g, [{ op: 'add_bone', name: bone, pivot: at, cubes }, { op: 'visible_bounds' }]);
      const out = await save(ctx, id, rel, G.pretty(json));
      return `Guardado: ${out}. ${cubes.length} cubos en el hueso «${bone}», ${ident}, textura ${img.width} × ${img.height}. Enlázalo en un attachable, una entidad o un bloque para usarlo.`;
    },
    async make_icon(a, ctx) {
      const id = idOf('RP'), size = a.size ?? 16; if (![16, 32].includes(size)) throw new Error('size es 16 o 32'); if (a.colors !== undefined && !(a.colors >= 3 && a.colors <= 32)) throw new Error('colors va de 3 a 32');
      const rel = ext(a.path, /\.png$/i, '.png'), old = await load(id, rel).catch(absent); if (old && !a.replace) throw new Error('Ese icono ya existe. Usa otra ruta, o replace: true para cambiarlo.');
      const json = parseJsonc(text(await load(id, ext(a.model, /\.json$/i, '.geo.json')))), g = G.pickGeo(json, a.geometry), img = await decodeImage((await load(id, ext(a.texture, /\.(png|tga)$/i, '.png'))).data, a.texture);
      const own = kit.files(id).filter((f) => /^textures\/items\/.+\.png$/i.test(f) && f.toLowerCase() !== rel.toLowerCase()).slice(0, 60), icons = []; for (const f of own) { const i = await load(id, f, 1 << 20).then((d) => decodePng(d.data)).catch(() => null); if (i && i.width === i.height && i.width >= 8 && i.width <= 64) icons.push(i); if (icons.length >= 40) break; }
      const st = styleOf(icons), photo = await decodePng(new Uint8Array(await askUi('snapshot', { g, img, views: [a.view ?? 'front'], size: 512, clear: true, labels: false }, 60000)));
      const o = { size, colors: a.colors ?? st.colors, outline: a.outline ?? st.outline, dark: st.dark, diagonal: a.diagonal !== false }, icon = makeIcon(photo, o), png = await encodePng(icon), out = await save(ctx, id, rel, png, old), k = 256 / size, big = { width: 256, height: 256, data: new Uint8ClampedArray(256 * 256 * 4) };
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const i = (Math.floor(y / k) * size + Math.floor(x / k)) * 4; big.data.set(icon.data[i + 3] ? icon.data.subarray(i, i + 4) : [40, 44, 54, 255], (y * 256 + x) * 4); }
      return { text: `Guardado: ${out}. ${size} × ${size}, hasta ${o.colors} tonos${o.outline ? ' y borde oscuro' : ', sin borde'}${st.from ? `, según ${st.from} iconos del addon` : '; el addon no tiene otros iconos de los que copiar el estilo'}. Para usarlo añádelo a textures/item_texture.json y a minecraft:icon.`, images: ctx.vision ? [await encodePng(big)] : [] };
    },
    async pose_item(a, ctx) {
      const id = idOf('RP'), rel = ext(a.attachable, /\.json$/i, '.json'), old = await load(id, rel), att = parseJsonc(text(old)), slot = a.slot ?? 'main_hand', first = a.first === true;
      const delta = Object.fromEntries(['position', 'rotation', 'scale'].filter((k) => a[k]).map((k) => { if (a[k].length !== 3 || !a[k].every(Number.isFinite)) throw new Error(`${k} necesita tres números`); return [k, a[k]]; }));
      const say = () => [false, true].flatMap((f) => clipsOf(att, { first: f, slot }).filter((c) => c.on).map((c) => `${f ? 'Primera' : 'Tercera'} persona: ${c.id}${c.when ? ` (cuando ${c.when})` : ''}`)).join('\n') || 'Ninguna vista tiene postura propia.';
      if (!Object.keys(delta).length && !a.split) return say();
      if (!a.bone) throw new Error('Falta «bone»: el hueso del modelo que se mueve');
      const names = await askUi('names', { lists: ['animation'] }, 30000), at = new Map(names.animation.map(([k, ...f]) => [k, f])), open = new Map();
      const file = async (r) => { if (!open.has(r)) { const o = await load(id, r).catch(absent); open.set(r, { o, json: o ? parseJsonc(text(o)) : { format_version: '1.10.0', animations: {} } }); } return open.get(r); };
      const l = []; for (const c of clipsOf(att, { first, slot }).filter((x) => x.on)) { const f = at.get(c.id); if (f?.[0] === id) l.push({ ...c, rel: f[1], json: (await file(f[1])).json }); }
      const has = (c) => Object.keys(c.json.animations?.[c.id]?.bones ?? {}).some((x) => x.toLowerCase() === a.bone.toLowerCase());
      let c = l.find(has) ?? l[0], made = '';
      if (a.split) { if (slot === 'main_hand') throw new Error('split separa la mano secundaria: pasa slot «off_hand»'); if (!c) throw new Error('Esa vista no tiene postura que separar'); c = { ...c, id: splitSlot(att, c.json, { key: c.key, first, slot }) }; made = ' La mano secundaria ya tiene su propia postura.'; } else if (!c) {
        const known = [...at.values()].find((f) => f[0] === id && Object.values(att['minecraft:attachable'].description.animations ?? {}).some((x) => at.get(x) === f)), r = known?.[1] ?? `animations/${rel.split('/').pop().replace(/(\.attachable)?\.json$/i, '')}.animation.json`, f = await file(r);
        f.json.animations ??= {}; c = { id: addHold(att, f.json, { first, slot, bone: a.bone, both: slot === 'main_hand' }), rel: r, json: f.json }; made = ' Se creó la animación de esta vista.';
      }
      shiftPose(c.json, c.id, a.bone, delta);
      const f = open.get(c.rel); await save(ctx, id, c.rel, f.o ? rewriteJson(text(f.o), f.json) : G.pretty(f.json), f.o);
      if (made) await save(ctx, id, rel, rewriteJson(text(old), att), old);
      return `Guardado en «${c.id}» (${c.rel}).${made} Míralo con render_item.`;
    },
  };
}
