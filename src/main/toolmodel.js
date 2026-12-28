/** Herramientas de modelado que usan la misma lógica que el taller 3D: imagen a modelo, objeto en la mano y .bbmodel. */
import { parseJsonc } from '../shared/jsonc.js';
import { rewriteJson } from '../shared/jsonpatch.js';
import { decodeImage } from '../shared/image.js';
import * as G from '../shared/geo.js';
import { extrude } from '../shared/geotools.js';
import { SLOTS, clipsOf, addHold, splitSlot, shiftPose } from '../shared/holdpose.js';
import { S as s, N as n, B as b, ARR as arr, OBJ as obj } from './toolkit.js';

const V3 = (d) => arr(n('Número'), d);
export const MODEL_TOOLS = [
  { name: 'image_to_model', write: true, description: 'Convierte una textura del RP en un modelo con grosor, juntando los píxeles visibles en pocos cubos. Crea un modelo nuevo que usa esa misma textura. Hasta 256 × 256 píxeles.', input: obj({ texture: s('Ruta de la textura en el RP'), path: s('Ruta del .geo.json que se crea'), identifier: s('geometry.algo; si falta sale del nombre'), depth: n('Grosor en unidades; por defecto 1'), scale: n('Unidades por píxel; por defecto 1'), bone: s('Nombre del hueso; por defecto item'), at: V3('Centro de abajo [x, y, z]; por defecto [0, 24, 0], el agarre de un objeto') }, ['texture', 'path']) },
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
