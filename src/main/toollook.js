/** Herramientas para ver y revisar: fotos como en el juego, criatura completa, scripts, mundo, botín, registro y referencias. */
import path from 'node:path';
import fsp from 'node:fs/promises';
import * as P from './packs.js';
import { parseJsonc, tryJsonc } from '../shared/jsonc.js';
import { Structure, readNbt } from '../shared/nbt.js';
import { get } from '../shared/structblock.js';
import { dataBlocks } from '../shared/structview.js';
import { decodeImage, encodePng } from '../shared/image.js';
import { simulateLoot, lootItems } from '../shared/loot.js';
import { checkWorld, WORLDGEN, pieceKey } from '../shared/worldcheck.js';
import { checkEntity, printEntity } from '../shared/entitycheck.js';
import { PARTICLE_OPS, editParticle, newParticle } from '../shared/particleops.js';
import { cleanFx, drawFx, FX_PRESETS, FX_SHAPES, HOWS, MAX_LAYERS, MOVES, seam } from '../shared/fxtex.js';
import { uvFor } from '../shared/particletex.js';
import { SCENES } from '../shared/partscene.js';
import { groupProblems, printGroups } from '../shared/report.js';
import { parseLog, refIndex, refsIn } from '../shared/gamelog.js';
import { COMMON } from '../shared/materials.js';
import { diffText } from '../shared/bulk.js';
import { S as s, N as n, B as b, ARR as arr, OBJ as obj, PATH, OPSLIST, COMPARE, HIDE, ONLY } from './toolkit.js';

const VIEWS = ['front', 'back', 'left', 'right', 'top', 'bottom', 'three_quarter', 'three_quarter_back'], SIZE = n('Lado de cada foto, de 128 a 768'), MAP = (d) => ({ type: 'object', description: d, additionalProperties: true }), ENV = s('Ambiente', { enum: ['day', 'sunset', 'night', 'cave', 'studio'] }), TIMES = arr(n('Segundo'), 'Momentos, hasta 12');
const LEVEL = s('Hasta qué gravedad detallar; por defecto warning', { enum: ['error', 'warning', 'info'] });
const POSES = ['idle', 'use', 'bow', 'block', 'attack', 'sneak', 'walk'];
export const LOOK_TOOLS = [
  { name: 'render_item', description: 'Fotografía un objeto como en el juego: primera y tercera persona con el attachable y las posturas del jugador de Minecraft, en el suelo e icono. Sin pose, la tercera persona sale quieto, andando y golpeando, y avisa si la punta queda hacia atrás. Con player_animation enseña una animación del jugador encima de la postura, en varios momentos.', input: obj({ id: s('Identificador del objeto'), views: arr(s('Vista', { enum: ['first', 'third', 'ground', 'icon'] }), 'Por defecto las cuatro'), hand: s('Mano', { enum: ['main_hand', 'off_hand'] }), pose: s('Postura: use mientras se usa, bow tensando un arco, block cubriéndose con el escudo', { enum: POSES }), base: s('Lo mismo que pose, para la postura que hay debajo de player_animation', { enum: POSES }), player_animation: s('Animación del jugador del RP, como animation.miaddon.lanzar'), times: arr(n('Segundo'), 'Momentos de la animación o de la postura, hasta 12'), look: obj({ x: n('Grados hacia abajo'), y: n('Grados hacia un lado') }, [], 'Hacia dónde mira el jugador'), charge: n('Con bow, tensión de 0 a 1'), angles: arr(s('Ángulo', { enum: VIEWS }), 'Desde dónde ver la tercera persona, hasta 4'), time: n('Segundo de la animación'), queries: MAP('Consultas Molang a la fuerza. Ejemplo: {"is_sneaking": 1}'), hide: { ...HIDE, description: HIDE.description + ' Son del modelo del objeto, no del jugador.' }, only: ONLY, env: ENV, size: SIZE, compare: COMPARE }, ['id']) },
  { name: 'render_entity', description: 'Fotografía una criatura como la dibuja el juego: controlador de renderizado, capas, materiales, texturas y animaciones activas según su estado, variante y propiedades. Dice qué capas y animaciones están activas.', input: obj({ id: s('Identificador de la criatura'), views: arr(s('Vista', { enum: VIEWS }), 'Hasta 8'), times: TIMES, moving: b('Caminando'), groups: arr(s('Grupo'), 'Grupos de componentes activos (variante, cría, escala)'), properties: MAP('Propiedades de la entidad. Ejemplo: {"miaddon:enfadado": true}'), queries: MAP('Consultas Molang a la fuerza. Ejemplo: {"is_angry": 1, "variant": 2}'), animations: arr(s('Nombre corto o identificador'), 'Solo estas animaciones, en vez de scripts.animate'), hurt: b('Recibiendo daño'), on_fire: b('En llamas'), distance: n('A cuántos bloques está la cámara, para query.distance_from_camera. Sin él, los de la propia foto. La foto se acerca con zum'), hide: HIDE, only: ONLY, env: ENV, size: SIZE, compare: COMPARE }, ['id']) },
  { name: 'render_particle', description: 'Fotografía una partícula en varios momentos y dice cuántas hay, cuánto ocupan y lo que cuestan en un móvil. Con ops enseña, al lado de como está, cómo quedaría un cambio sin guardarlo.', input: obj({ path: s('Ruta en el RP. Ejemplo: particles/chispa.json'), id: s('O su identificador, también de Minecraft'), times: TIMES, ops: OPSLIST('Cambios de prueba, como en edit_particle', 'particula'), variables: MAP('Variables que da un script. Ejemplo: {"fuerza": 2, "color": {"r": 1, "g": 0.5, "b": 0}}; lo segundo es lo que da setColorRGB("variable.color", …)'), queries: MAP('Consultas Molang'), moving: b('El emisor se mueve'), ground: b('Con suelo; por defecto sí'), scene: s('Bloques con los que choca', { enum: SCENES.map(([k]) => k) }), light: n('Luz del sitio, de 0 a 15'), background: s('Fondo', { enum: ['dark', 'sky', 'light', 'block', 'all'] }), size: SIZE, compare: COMPARE }) },
  { name: 'render_effect', description: 'Fotografía un efecto completo: varias partículas a la vez, cada una con su sitio, momento y variables, en varios momentos y sobre fondo oscuro, cielo de día y bloque. Da el coste total. Con item o entity pone un jugador o una criatura como medida, en el centro y mirando hacia -Z.', input: obj({ effects: arr(obj({ id: s('Identificador, también de Minecraft'), path: s('O su ruta en el RP'), variables: MAP('Variables que da el script. Ejemplo: {"color": {"r": 1, "g": 0.5, "b": 0}}'), at: arr(n('Bloques'), 'Sitio [x, y, z]; por defecto [0, 1, 0]'), start: n('Segundo en que se lanza'), every: n('Se vuelve a lanzar cada tantos segundos'), until: n('Hasta qué segundo se repite') }), 'Partículas del efecto, hasta 24'), times: TIMES, backgrounds: arr(s('Fondo', { enum: ['dark', 'sky', 'light', 'block'] }), 'Fondos; por defecto oscuro, cielo y bloque'), item: s('Jugador con este objeto como medida'), pose: s('Postura del jugador', { enum: POSES }), player_animation: s('Animación del jugador que se ve a la vez'), entity: s('O esta criatura como medida'), view: s('Desde dónde', { enum: ['three_quarter', 'three_quarter_back', 'front', 'back', 'left', 'right', 'top'] }), light: n('Luz del sitio, de 0 a 15'), ground: b('Con suelo; por defecto sí'), size: SIZE }, ['effects']) },
  { name: 'edit_particle', write: true, description: `Crea o cambia una partícula con operaciones en orden; si una falla no se guarda nada. Operaciones: ${Object.keys(PARTICLE_OPS).join(', ')}. Lee get_guide particula para los parámetros. Revísala con render_particle.`, input: obj({ path: s('Ruta en el RP. Ejemplo: particles/chispa.json'), id: s('Identificador, al crearla'), ops: OPSLIST('Operaciones {op, …}', 'particula'), dry_run: b('Solo decir qué cambiaría') }, ['path', 'ops']) },
  { name: 'create_particle_texture', write: true, description: `Dibuja una textura de partícula por capas (formas, ruido y máscaras), también animada en bucle sin salto, y la guarda en PNG. Parte de un preajuste (${FX_PRESETS.map((p) => p.id).join(', ')}) y cambia lo que quieras. Con particle, la partícula la usa ya con sus fotogramas. seeds enseña variaciones sin guardar.`, input: obj({ path: s('Ruta en el RP. Ejemplo: textures/particle/fuego.png'), preset: s('Preajuste', { enum: FX_PRESETS.map((p) => p.id) }), size: n('Lado de un fotograma: 16, 32, 64 o 128'), frames: n('Fotogramas, de 1 a 32'), fps: n('Fotogramas por segundo'), loop: b('En bucle sin salto; por defecto lo del preajuste'), levels: n('Tonos para estilo píxel; 0, suave'), seed: n('Semilla'), layers: arr(MAP('Capa'), `Capas de abajo arriba, hasta ${MAX_LAYERS}; sustituyen a las del preajuste. shape: ${FX_SHAPES.map(([k]) => k).join('|')}; how: ${HOWS.map(([k]) => k).join('|')}; move: ${MOVES.map(([k]) => k).join('|')}; inner y outer (#RRGGBB), scale, tall, x, y (−1 a 1), turn, thick, soft, noise, grain, opacity, times, phase, seed`), particle: s('Partícula que la usará. Ejemplo: particles/fuego.json'), replace: b('Cambiar una textura que ya existe'), seeds: arr(n('Semilla'), 'Solo enseñar estas variaciones, hasta 8'), dry_run: b('Enseñarla sin guardar') }) },
  { name: 'check_entity', description: 'Revisa una criatura de punta a punta: BP, RP, modelo, texturas, materiales, animaciones, sonidos, botín, aparición, huevo y nombres en cada idioma.', input: obj({ id: s('Identificador de la criatura') }, ['id']) },
  { name: 'check_scripts', description: 'Revisa los scripts: sintaxis, tipos según la versión del manifest, importaciones, funciones que aún no existen, se quitaron o son beta, permisos de los before events y trabajo en cada tick.', input: obj({ path: s('Solo este script'), severity: LEVEL }) },
  { name: 'check_worldgen', description: 'Revisa la generación de mundo: features, reglas, jigsaw, pools, conjuntos, biomas y dimensiones. Encuentra referencias rotas, círculos, etiquetas de bioma que no existen y piezas de más de 64 bloques de ancho o de fondo.', input: obj({ filter: s('Solo archivos cuya ruta contenga este texto'), severity: LEVEL }) },
  { name: 'simulate_loot', description: 'Tira muchas veces una tabla de botín y da la probabilidad y la cantidad media de cada objeto.', input: obj({ path: s('Ruta en el BP. Ejemplo: loot_tables/entities/trol.json'), entity: s('O una criatura: usa su minecraft:loot'), rolls: n('Tiradas; por defecto 10000, hasta 200000'), looting: n('Nivel de Botín, de 0 a 3'), player: b('La mató un jugador; por defecto sí'), difficulty: s('Dificultad', { enum: ['easy', 'normal', 'hard'] }), luck: n('Suerte') }) },
  { name: 'read_game_log', description: 'Lee los errores del último registro de contenido de Minecraft, agrupados por archivo del addon. Hace falta tener el registro activado en Minecraft.', input: obj({ severity: s('Hasta qué gravedad; por defecto warning', { enum: ['error', 'warning', 'info'] }), filter: s('Solo mensajes con este texto'), limit: n('Cuántos mensajes distintos; por defecto 40') }) },
  { name: 'add_reference', description: 'Carga una imagen de referencia de la carpeta que el usuario haya permitido. Sin file, lista las que hay. Después se usa con analyze_reference y compare_reference.', input: obj({ file: s('Nombre de la imagen dentro de esa carpeta'), label: s('Qué enseña. Ejemplo: Frente') }) },
];

/** Fotogramas en fila, sobre fondo oscuro y ampliados. */
async function film(list) {
  const cols = Math.min(8, list.length), rows = Math.ceil(list.length / cols), k = Math.max(1, Math.floor(96 / list[0][0].fw)), z = list[0][0].fw * k, w = cols * (z + 4), out = { width: w, height: rows * (z + 4), data: new Uint8ClampedArray(w * rows * (z + 4) * 4) };
  for (let i = 0; i < out.data.length; i += 4) out.data.set([24, 28, 36, 255], i);
  list.forEach(([t, f], n) => { const X = (n % cols) * (z + 4) + 2, Y = Math.floor(n / cols) * (z + 4) + 2; for (let y = 0; y < z; y++) for (let x = 0; x < z; x++) { const s = ((f * t.fh + Math.floor(y / k)) * t.fw + Math.floor(x / k)) * 4, d = ((Y + y) * w + X + x) * 4, a = t.data[s + 3] / 255; for (let c = 0; c < 3; c++) out.data[d + c] = out.data[d + c] * (1 - a) + t.data[s + c] * a; } });
  return encodePng(out);
}
export function lookRun(kit, host) {
  const { need, idOf, real, load, ext, save, absent, askUi, files, libs, text8, problems } = kit;
  const shot = async (type, args, ctx) => { const r = await askUi(type, args, 90000); return { text: r.text, images: ctx.vision ? [Buffer.from(r.image)] : [] }; };
  const names = async (lists) => { const l = await askUi('names', { lists }, 30000); return Object.fromEntries(lists.map((k) => [k, new Map(l[k].map(([id, ...f]) => [id, f]))])); };
  const libFile = async (rel) => fsp.readFile(path.join((await libs()).dir, rel));
  const fileOf = ([pack, rel]) => (pack.startsWith('vanilla') ? libFile(`vanilla/${pack === 'vanilla-BP' ? 'behavior' : 'resource'}_pack/${rel}`) : load(pack, rel).then((d) => d.data));
  const jsonOf = async (f) => tryJsonc(Buffer.from(await fileOf(f).catch(() => '')).toString('utf8').replace(/^\uFEFF/, ''));
  const pool = async (l, k, f) => { const todo = [...l.entries()], out = []; await Promise.all(Array.from({ length: k }, async () => { for (let x; (x = todo.shift());) out[x[0]] = await f(x[1]); })); return out; };
  const print = (l, severity) => printGroups(groupProblems(l, { ignore: host.ignored?.() ?? [], level: severity ?? 'warning' }), { level: severity ?? 'warning' });
  let bio = null, mat = null;
  /** Materiales que usan las criaturas y los objetos de Minecraft: los suyos no vienen en las librerías. */
  async function vanillaMaterials() {
    const { dir } = await libs();
    if (mat?.dir === dir) return mat.set;
    const set = new Set(), links = new Set();
    for (const sub of ['entity', 'attachables']) { const base = path.join(dir, 'vanilla/resource_pack', sub); await pool(await fsp.readdir(base).catch(() => []), 12, async (f) => { const j = tryJsonc(await fsp.readFile(path.join(base, f), 'utf8').catch(() => '')), d = (j?.['minecraft:client_entity'] ?? j?.['minecraft:attachable'])?.description; for (const m of Object.values(d?.materials ?? {})) set.add(String(m).toLowerCase()); for (const x of [d?.animations, ...[].concat(d?.animation_controllers ?? [])]) for (const m of typeof x === 'string' ? [x] : Object.values(x ?? {})) links.add(String(m).toLowerCase()); }); }
    return (mat = { dir, set, links }).set;
  }
  /** Etiquetas y biomas de Minecraft. */
  async function vanillaBiomes() {
    const { dir } = await libs();
    if (bio?.dir === dir) return bio;
    const tags = new Set(), base = path.join(dir, 'vanilla/behavior_pack/biomes'), ids = new Set(((tryJsonc(await fsp.readFile(path.join(dir, 'vanilla/metadata/vanilladata_modules/mojang-biomes.json'), 'utf8').catch(() => '')))?.data_items ?? []).map((x) => x.name));
    await pool(await fsp.readdir(base).catch(() => []), 12, async (f) => { const j = tryJsonc(await fsp.readFile(path.join(base, f), 'utf8').catch(() => ''))?.['minecraft:biome']; if (j?.description?.identifier) ids.add(j.description.identifier); for (const t of j?.components?.['minecraft:tags']?.tags ?? []) tags.add(t); });
    const feats = new Set(((tryJsonc(await fsp.readFile(path.join(dir, 'vanilla/metadata/vanilladata_modules/mojang-features.json'), 'utf8').catch(() => '')))?.data_items ?? []).map((x) => x.name)), blocks = new Set(((tryJsonc(await fsp.readFile(path.join(dir, 'vanilla/metadata/vanilladata_modules/mojang-blocks.json'), 'utf8').catch(() => '')))?.data_items ?? []).map((x) => x.name));
    return (bio = { dir, tags, ids, feats, blocks });
  }
  const tablesOf = async () => { const id = idOf('BP'), l = files(id).filter((f) => /^loot_tables\/.+\.json$/i.test(f)), m = new Map(); await pool(l, 24, async (rel) => { const j = tryJsonc(text8(await load(id, rel).catch(() => ({ data: [] })))); if (j) m.set(rel.toLowerCase(), j); }); return m; };

  /** Revisión completa de una criatura. */
  async function entityList(id) {
    const a = { id }, c = need(), L = await names(['entity', 'clientEntity', 'geometry', 'texture', 'material', 'animation', 'animationController', 'renderController', 'particle', 'sound', 'lootTable', 'tradeTable', 'itemTexture']), sv = L.entity.get(a.id), cl = L.clientEntity.get(a.id);
    if (!sv && !cl) throw new Error(`No existe «${a.id}». Hay: ${[...L.entity].filter(([, f]) => f[0] === c.bp).map(([k]) => k).slice(0, 40).join(', ') || 'ninguna criatura en el addon'}`);
    const mats = await vanillaMaterials(), low = new Map(Object.entries(L).map(([k, m]) => [k, new Set([...m.keys()].map((x) => x.toLowerCase()))])), has = (list, x) => low.get(list).has(String(x).toLowerCase()) || (list === 'material' && (!mats.size || COMMON.test(String(x).toLowerCase()) || mats.has(String(x).toLowerCase()))) || (list === 'lootTable' && low.get(list).has(String(x).toLowerCase() + '.json'));
    const rules = c.bp ? files(c.bp).filter((f) => /^spawn_rules\/.+\.json$/i.test(f)) : [], langs = c.rp ? files(c.rp).filter((f) => /^texts\/[a-z]{2}_[A-Z]{2}\.lang$/i.test(f)) : [];
    const spawn = (await pool(rules, 24, (r) => jsonOf([c.bp, r]))).filter((j) => j?.['minecraft:spawn_rules']?.description?.identifier === a.id);
    const l = await checkEntity(a.id, {
      server: sv && await jsonOf(sv), client: cl && await jsonOf(cl), has, game: (x) => mat.links.has(x.toLowerCase()), spawn, sounds: c.rp && files(c.rp).includes('sounds.json') ? await jsonOf([c.rp, 'sounds.json']) : null,
      json: async (list, x) => { const f = L[list].get(x), j = f && await jsonOf(f); if (!j) return null; if (list === 'geometry') { const g = j['minecraft:geometry']?.find((q) => q?.description?.identifier === x); return g ? { bones: g.bones, tw: +g.description.texture_width, th: +g.description.texture_height } : { bones: Object.entries(j).filter(([k]) => k.startsWith('geometry.')).flatMap(([, v]) => v?.bones ?? []) }; } return j.animations?.[x] ?? null; },
      image: async (t) => { const f = L.texture.get(t.replace(/\.(png|tga)$/i, '')); return f ? fileOf(f).then((d) => decodeImage(d, f[1])).catch(() => null) : null; },
      langs: await pool(langs, 8, async (rel) => ({ rel, keys: new Set(text8(await load(c.rp, rel)).split(/\r?\n/).filter((x) => x.includes('=') && x[0] !== '#').map((x) => x.slice(0, x.indexOf('=')))) })),
    });
    return { files: [sv, cl].filter(Boolean), list: l };
  }
  /** Revisión de la generación del mundo; null si el addon no la cambia. */
  async function worldList(filter) {
    const id = idOf('BP'), all = files(id), rels = all.filter((f) => WORLDGEN.test(f)), bad = [];
    if (!rels.length) return null;
    const docs = (await pool(rels, 24, async (rel) => { const text = text8(await load(id, rel).catch(() => ({ data: [] }))), json = tryJsonc(text); if (!json || typeof json !== 'object') { bad.push({ rel, line: 1, severity: 'error', message: 'El JSON tiene errores: el juego no lo cargará.' }); return null; } return { rel, text, json }; })).filter(Boolean);
    const pieces = new Map(all.filter((f) => /^structures\/.+\.mcstructure$/i.test(f)).map((rel) => [pieceKey(rel), { rel, size: [0, 0, 0], jigsaws: [] }])), want = new Set();
    (function go(o) { if (Array.isArray(o)) o.forEach(go); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) if ((k === 'location' || k === 'structure_name') && typeof v === 'string') want.add(pieceKey(v)); else go(v); })(docs.map((d) => d.json));
    await pool([...want].map((k) => pieces.get(k)).filter(Boolean), 8, async (p) => { try { const st = new Structure(readNbt((await load(id, p.rel, 64 * 1024 * 1024)).data)); p.size = [...st.size]; for (const d of dataBlocks(st)) if (get(d.be, 'id') === 'JigsawBlock') p.jigsaws.push({ at: d.at, name: get(d.be, 'name'), target: get(d.be, 'target'), pool: get(d.be, 'target_pool'), final: get(d.be, 'final_state') }); } catch (e) { bad.push({ rel: p.rel, line: 1, severity: 'error', message: 'No se puede leer como estructura: ' + e.message }); } });
    const v = await vanillaBiomes(), own = await names(['block']), q = filter?.toLowerCase(), l = [...bad, ...checkWorld(docs, { pieces, tags: v.tags, biomes: v.ids, features: v.feats, blocks: v.blocks.size ? new Set([...v.blocks, ...own.block.keys()]) : new Set() })].filter((x) => !q || x.rel.toLowerCase().includes(q)).map((x) => ({ ...x, file: x.rel }));
    const n0 = Map.groupBy(docs, (d) => d.rel.split('/').slice(0, d.rel.startsWith('worldgen/') ? 2 : 1).join('/'));
    return { kinds: [...n0].map(([k, x]) => [k, x.length]), pieces: want.size, list: l };
  }
  /** Propiedades que declara cada criatura del BP, para poder leerlas en el servidor. */
  kit.entityProps = async () => { const c = need(), out = {}; for (const j of await pool(files(c.bp).filter((f) => /^entities\/.+\.json$/i.test(f)).slice(0, 600), 24, (r) => jsonOf([c.bp, r]).catch(() => null))) { const d = j?.['minecraft:entity']?.description, k = Object.keys(d?.properties ?? {}); if (k.length) out[d.identifier] = k.slice(0, 32); } return out; };
  kit.review = { entity: entityList, worldgen: () => worldList() };

  return {
    render_item: async (a, ctx) => shot('itemshot', { ...a, ...(await kit.pastOf(a.compare)) }, ctx),
    render_entity: async (a, ctx) => shot('entityshot', { ...a, ...(await kit.pastOf(a.compare)) }, ctx),
    async render_effect(a, ctx) {
      if (!a.effects.length) throw new Error('effects está vacío: pon al menos una partícula');
      if (a.item && a.entity) throw new Error('Usa item o entity, no los dos'); if (a.entity && (a.pose || a.player_animation)) throw new Error('pose y player_animation son del jugador: no van con entity');
      const effects = []; for (const [i, e] of a.effects.entries()) { if (!e.path === !e.id) throw new Error(`Efecto ${i + 1}: indica path o id`); if (e.at && (e.at.length !== 3 || !e.at.every(Number.isFinite))) throw new Error(`Efecto ${i + 1}: at son tres números`); const json = e.path ? parseJsonc(text8(await load(idOf('RP'), ext(e.path, /\.json$/i, '.json')))) : undefined; effects.push({ ...e, id: e.id ?? json?.particle_effect?.description?.identifier ?? e.path, json }); }
      return shot('effectshot', { ...a, effects }, ctx);
    },
    async render_particle(a, ctx) {
      if (!a.path === !a.id) throw new Error('Indica path o id');
      if (a.ops && a.compare) throw new Error('Usa ops o compare, no los dos');
      let json = null, more = await kit.pastOf(a.compare);
      if (a.path || a.ops) { let text; if (a.path) text = text8(await load(idOf('RP'), ext(a.path, /\.json$/i, '.json'))); else { const f = (await names(['particle'])).particle.get(a.id); if (!f) throw new Error(`No existe la partícula «${a.id}»`); text = Buffer.from(await fileOf(f)).toString('utf8'); } json = parseJsonc(a.ops ? editParticle(text, a.ops).text : text);
        if (a.ops) more = { past: [], first: { json: parseJsonc(text) }, labels: ['Ahora', 'Con los cambios'] };
        const old = a.path && more?.past.find((f) => f.id === idOf('RP') && f.rel.toLowerCase() === a.path.toLowerCase()); if (old) more.first = { json: old.data ? tryJsonc(Buffer.from(old.data).toString('utf8').replace(/^\uFEFF/, '')) ?? {} : {} }; }
      return shot('particleshot', { ...a, ops: undefined, json, ...more }, ctx);
    },
    async edit_particle(a, ctx) {
      const id = idOf('RP'), rel = ext(a.path, /\.json$/i, '.json');
      if (!/^particles\//i.test(rel)) throw new Error('Las partículas van en particles/');
      const old = await load(id, rel).catch(absent);
      if (!old && !/^[\w.-]+:[\w./-]+$/.test(a.id ?? '')) throw new Error('Esa partícula no existe. Para crearla indica id, por ejemplo miaddon:chispa');
      const before = old ? text8(old) : newParticle(a.id), r = editParticle(before, a.ops), d = diffText(old ? before : '', r.text, { max: 60 });
      if (a.dry_run) return `Prueba: no se ha guardado nada. ${r.log.join('; ')}\n${d.text}`;
      const done = await save(ctx, id, rel, r.text, old), l = (await problems(id, done, r.text)) ?? [];
      return `${old ? 'Guardado' : 'Creada'}: ${done}. ${r.log.join('; ')} (+${d.added} −${d.removed} líneas)\n${l.length ? `Problemas encontrados:\n${l.slice(0, 12).map((x) => `- línea ${x.line}: ${x.message}`).join('\n')}` : 'Sin problemas de validación. Míralo con render_particle.'}`;
    },
    async create_particle_texture(a, ctx) {
      const base = a.preset ? FX_PRESETS.find((p) => p.id === a.preset)?.o : {}; if (!base) throw new Error(`No existe el preajuste «${a.preset}». Hay: ${FX_PRESETS.map((p) => p.id).join(', ')}`);
      if (!a.preset && !a.layers?.length) throw new Error('Indica preset o layers');
      for (const [i, l] of (a.layers ?? []).entries()) for (const [k, list] of [['shape', FX_SHAPES], ['how', HOWS], ['move', MOVES]]) if (l?.[k] !== undefined && !list.some(([v]) => v === l[k])) throw new Error(`Capa ${i + 1}: ${k} «${l[k]}» no existe. Hay: ${list.map(([v]) => v).join(', ')}`);
      if (a.layers?.length > MAX_LAYERS) throw new Error(`Hasta ${MAX_LAYERS} capas`);
      const o = cleanFx({ ...base, ...Object.fromEntries(['size', 'frames', 'fps', 'loop', 'levels', 'seed', 'layers'].filter((k) => a[k] !== undefined).map((k) => [k, a[k]])) });
      if (a.seeds?.length) { const l = a.seeds.slice(0, 8).map((seed) => drawFx({ ...o, seed, frames: 1 })); return { text: `Variaciones de las semillas ${a.seeds.slice(0, 8).join(', ')}, de izquierda a derecha. No se ha guardado nada.`, images: ctx.vision ? [await film(l.map((t) => [t, 0]))] : [] }; }
      const t = drawFx(o), end = seam(t), images = ctx.vision ? [await film(Array.from({ length: Math.min(16, t.frames) }, (_, i) => [t, Math.floor((i * t.frames) / Math.min(16, t.frames))]))] : [], uv = uvFor(t, o.fps);
      let clear = 0; for (let i = 3; i < t.data.length; i += 4) if (!t.data[i]) clear++;
      const about = `${t.width} × ${t.height}, ${t.frames} fotogramas${t.loop ? ` en bucle (del último al primero cambia ${end.end.toFixed(1)}, entre seguidos hasta ${end.step.toFixed(1)})` : ''}, ${Math.round((clear * 100) / (t.width * t.height))} % vacío`;
      if (a.dry_run) return { text: `Prueba: no se ha guardado nada. ${about}`, images };
      if (!a.path) throw new Error('Falta path');
      const id = idOf('RP'), rel = ext(a.path, /\.png$/i, '.png'); if (!/^textures\/.+/i.test(rel)) throw new Error('Las texturas van en textures/');
      const old = await load(id, rel).catch(absent); if (old && !a.replace) throw new Error(`Ya existe «${rel}». Con replace: true se cambia`);
      // La partícula se comprueba antes de escribir la textura
      const pr = a.particle ? ext(a.particle, /\.json$/i, '.json') : null, po = pr ? await load(id, pr) : null, name = rel.replace(/\.png$/i, ''), ptext = po && text8(po);
      const next = po && editParticle(ptext, [{ op: 'texture', path: name }, { op: 'component', name: 'particle_appearance_billboard', value: { size: [0.25, 0.25], facing_camera_mode: 'lookat_xyz', ...parseJsonc(ptext).particle_effect?.components?.['minecraft:particle_appearance_billboard'], uv } }]);
      const done = await save(ctx, id, rel, await encodePng(t), old); if (next) await save(ctx, id, pr, next.text, po);
      return { text: `Guardado: ${done}. ${about}.${next ? ` ${pr} ya la usa.` : ` Para usarla: operación texture {path: "${name}"} y uv ${JSON.stringify(uv)}`}`, images };
    },
    async check_entity(a) { const { files: f, list } = await entityList(a.id); return `${f.map((x) => x[1]).join(' y ')}\n${printEntity(a.id, list)}`; },
    async check_scripts(a) {
      const id = idOf('BP'), rel = a.path && real(id, P.checkRel(a.path)); if (rel && !files(id).includes(rel)) throw new Error(`No existe «${a.path}»`);
      const r = await askUi('scripts', { rel }, 120000);
      if (!r.scripts) return 'Este addon no tiene scripts.';
      return `${r.scripts} scripts. ${r.work} ${r.modules.length ? `Módulos del manifest: ${r.modules.map(([m, v]) => `${m} ${v}${/beta/.test(v) ? ' (beta: hace falta activar «API beta» en el mundo y puede romperse con cada versión)' : ''}`).join(', ')}` : 'El manifest no pide ningún módulo de scripts.'}\n${r.list.length ? print(r.list.map((x) => ({ ...x, file: x.rel })), a.severity) : 'Sin problemas.'}`;
    },
    async check_worldgen(a) {
      const r = await worldList(a.filter); if (!r) return 'Este addon no cambia la generación del mundo.';
      return `Revisado: ${r.kinds.map(([k, n]) => `${n} de ${k}`).join(', ')} y ${r.pieces} piezas.\n${r.list.length ? print(r.list, a.severity) : 'Sin problemas.'}`;
    },
    async simulate_loot(a) {
      if (!a.path === !a.entity) throw new Error('Indica path o entity');
      const T = await tablesOf(); let list = [a.path];
      if (a.entity) { const f = (await names(['entity'])).entity.get(a.entity), e = f && (await jsonOf(f))?.['minecraft:entity']; if (!e) throw new Error(`No existe la criatura «${a.entity}»`); list = [...new Set([e.components, ...Object.values(e.component_groups ?? {})].flatMap((c) => [].concat(c?.['minecraft:loot'] ?? []).map((x) => x.table)).filter((x) => typeof x === 'string'))]; if (!list.length) return `«${a.entity}» no tiene «minecraft:loot»: no suelta nada.`; }
      const key = (p) => p.toLowerCase().replace(/(\.json)?$/, '.json');
      // Las tablas de Minecraft que se nombren se leen también
      const pull = async (k, d = 0) => { k = key(k); if (!T.has(k) && d < 8) { const j = tryJsonc(await libFile('vanilla/behavior_pack/' + P.checkRel(k)).then(String).catch(() => '')); if (j) T.set(k, j); } if (d < 8) for (const m of JSON.stringify(T.get(k) ?? '').matchAll(/"(loot_tables\/[^"]+)"/g)) if (!T.has(key(m[1]))) await pull(m[1], d + 1); };
      const out = [], rolls = Math.max(1, Math.min(200000, Math.round(a.rolls ?? 10000)));
      for (const p of list) {
        await pull(p); if (!T.has(key(p))) throw new Error(`No existe la tabla «${p}»`);
        const r = simulateLoot(p, T, { rolls, looting: a.looting, player: a.player, difficulty: a.difficulty, luck: a.luck }), pc = (x) => (x * 100).toFixed(x < 0.01 ? 2 : 1) + ' %', miss = lootItems(T.get(key(p))).filter((x) => !r.items.some((i) => i.name === x || i.name.startsWith(x + ':')));
        out.push(`${p}, ${rolls} tiradas${a.looting ? `, Botín ${a.looting}` : ''}${a.player === false ? ', sin jugador' : ''}. Vacía el ${pc(r.empty)}.\n${r.items.slice(0, 60).map((i) => `- ${i.name}: ${pc(i.chance)}, media ${i.average.toFixed(2)}, cuando sale ${i.min === i.max ? i.min : `${i.min}–${i.max}`}`).join('\n') || 'No sale nada nunca.'}${r.items.length > 60 ? `\n… y ${r.items.length - 60} más` : ''}${miss.length ? `\nNo han salido: ${miss.slice(0, 20).join(', ')}` : ''}${r.notes.length ? '\n' + r.notes.join('\n') : ''}`);
      }
      return out.join('\n\n');
    },
    async read_game_log(a) {
      const f = await host.log();
      if (!f) return 'Minecraft no ha escrito ningún registro. El usuario debe activar «Registro de contenido» en Ajustes, Creador, y entrar en un mundo.';
      const order = ['error', 'warning', 'info'], max = order.indexOf(a.severity ?? 'warning'), q = a.filter?.toLowerCase(), c = need(), index = refIndex([c.bp, c.rp].filter(Boolean).map((id) => ({ id, kind: id === c.bp ? 'BP' : 'RP', folder: path.basename(P.packById(id).path), files: files(id) }))), G = new Map(), all = parseLog(f.text.split(/\r?\n/)).filter((e) => order.indexOf(e.level) >= 0 && order.indexOf(e.level) <= max && (!q || e.text.toLowerCase().includes(q)));
      let foreign = 0;
      for (const e of all) { const refs = refsIn(e.text, index), k = refs[0] ? `${refs[0].id === c.bp ? 'BP' : 'RP'}/${refs[0].rel}` : ''; if (!k) foreign++; const g = G.get(k) ?? G.set(k, new Map()).get(k), t = e.text.replace(/\s+/g, ' ').slice(0, 260), x = g.get(t); if (x) x.n++; else g.set(t, { n: 1, level: e.level, area: e.area, line: refs[0]?.line }); }
      let room = Math.max(1, Math.min(200, Math.round(a.limit ?? 40))); const out = [];
      for (const [k, g] of [...G].sort((x, y) => !x[0] - !y[0] || y[1].size - x[1].size)) { if (room <= 0) break; out.push(k || 'Sin archivo reconocido de este addon'); for (const [t, x] of [...g].slice(0, room)) { out.push(`  [${{ error: 'Error', warning: 'Advertencia', info: 'Aviso' }[x.level]}] ${x.n > 1 ? `×${x.n} ` : ''}${x.line ? `línea ${x.line}: ` : ''}${t}`); room--; } }
      const total = [...G.values()].reduce((x, y) => x + y.size, 0);
      return `${f.name}, última escritura ${new Date(f.time).toLocaleString('es')}${f.cut ? '. Es muy grande: solo se ha leído el final' : ''}. ${all.length} mensajes, ${total} distintos${foreign ? `; ${foreign} no son de archivos de este addon o no lo dicen` : ''}.\n${out.join('\n') || 'Sin errores.'}`;
    },
    async add_reference(a, ctx) {
      const IMG = /\.(png|jpe?g|webp|bmp|gif|tga)$/i;
      if (!a.file) { const l = await kit.refFiles(IMG); return l.length ? `${l.length} imágenes:\n${l.slice(0, 100).join('\n')}` : 'La carpeta de referencias no tiene imágenes.'; }
      const data = await kit.refFile(a.file, IMG, 40 * 1024 * 1024);
      const png = Buffer.from(await askUi('refimage', { data, name: a.file }, 30000)), i = host.addRef(png, String(a.label ?? a.file).slice(0, 80));
      return { text: `Referencia ${i}: ${a.file}. Mídela con analyze_reference (index: ${i}).`, images: ctx.vision ? [png] : [] };
    },
  };
}
