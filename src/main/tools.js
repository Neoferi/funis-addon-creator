/**
 * Herramientas para trabajar en el proyecto abierto. Las usan por igual el asistente integrado
 * y Claude cuando se conecta. Solo ven el proyecto abierto y no pueden borrar ni ejecutar nada.
 */
import path from 'node:path';
import fsp from 'node:fs/promises';
import { AsyncLocalStorage } from 'node:async_hooks';
import * as P from './packs.js';
import { inspect } from '../shared/geotools.js';
import { uvMap } from '../shared/uvmove.js';
import { hider, pieceName } from '../shared/visible.js';
import { carry, trampled } from '../shared/texedit.js';
import * as G from '../shared/geo.js';
import * as A from '../shared/anim.js';
import '../shared/animedit.js';
import '../shared/beziers.js';
import { paintOps, newImage, palette, silhouette, overlap, remap, resizeImage, blendPx, getPx, PAINT_OPS, MATERIALS } from '../shared/paint.js';
import { decodeImage, decodePng, encodePng } from '../shared/image.js';
import { linkAnimation, BASES } from '../shared/bases.js';
import { tryJsonc, parseJsonc } from '../shared/jsonc.js';
import { rewriteJson } from '../shared/jsonpatch.js';
import { GUIDES } from '../shared/guides.js';
import * as U from '../shared/ui.js';
import { groupProblems, printGroups, LEVELS } from '../shared/report.js';
import { S as s, N as n, B as b, ARR as arr, OBJ as obj, PACK, PATH, OPSLIST, COMPARE, HIDE, ONLY, FROM, TEST, page, chunk, short } from './toolkit.js';
import { unknownText, checkOps } from '../shared/opkeys.js';
import { diffText } from '../shared/bulk.js';
import { reach } from '../shared/animreach.js';
import { STRUCT_TOOLS, structRun } from './toolstruct.js';
import { FILE_TOOLS, fileRun } from './toolfiles.js';
import { MODEL_TOOLS, modelRun } from './toolmodel.js';
import { TEX_TOOLS, texRun } from './tooltex.js'; // también añade adjust, recolor y clean a edit_texture
import { SERVER_TOOLS, serverRun } from './toolserver.js';
import { LOOK_TOOLS, lookRun } from './toollook.js';
import { UI_TOOLS, uiRun } from './toolui.js';
import { CODE_TOOLS, codeRun } from './toolcode.js';
import { FORM_TEMPLATES, FORM_KINDS, isOfficial } from '../shared/uiforms.js';

const TEXT = /\.(json|js|ts|mcfunction|lang|material|txt|md|properties|mcmeta)$/i;
const BATCH = 60;
const VIEWS = ['front', 'back', 'left', 'right', 'top', 'bottom', 'three_quarter', 'three_quarter_back'];
const MODEL = s('Ruta del .geo.json en el RP'), TEX = s('Ruta de la textura .png en el RP');
const GEOID = s('Identificador, si el archivo tiene varios modelos');

export const TOOLS = [
  { name: 'project_info', description: 'Proyecto abierto: packs, manifests, archivo activo, prefijo que usa y versión de las librerías. Llámala primero.', input: obj({}) },
  { name: 'list_files', description: 'Lista los archivos de un pack, con filtro opcional.', input: obj({ pack: PACK, filter: s('Texto que debe contener la ruta'), limit: n('Cuántos; por defecto 400, hasta 1000'), from: FROM }, ['pack']) },
  { name: 'read_file', description: 'Lee un archivo de texto del proyecto. Para modelos usa model_info, que resume.', input: obj({ pack: PACK, path: PATH, from_line: n('Primera línea, si es largo'), lines: n('Cuántas líneas') }, ['pack', 'path']) },
  { name: 'search', description: 'Busca texto o una expresión regular en los archivos del proyecto.', input: obj({ query: s('Texto que se busca'), pack: PACK, regex: b('query es una expresión regular'), exact: b('Distinguir mayúsculas'), folder: s('Solo en esta carpeta. Ejemplo: scripts/'), context: n('Líneas de alrededor, hasta 10'), limit: n('Máximo de resultados; por defecto 100, hasta 500'), from: FROM }, ['query']) },
  { name: 'validate_file', description: 'Valida un JSON con los esquemas de Bedrock, sus referencias y su Molang. Con content valida ese texto sin guardarlo.', input: obj({ pack: PACK, path: PATH, content: s('Contenido opcional') }, ['pack', 'path']) },
  { name: 'check_project', description: 'Valida todos los JSON del proyecto (o los que contengan filter). Agrupa los avisos iguales con su número y los separa por gravedad. Si el addon es muy grande responde por partes y dice cómo seguir.', input: obj({ filter: s('Texto que debe contener la ruta'), severity: s('Hasta qué gravedad se detalla: error, warning (por defecto) o info', { enum: LEVELS }), ignore: arr(s('Texto del aviso'), 'Avisos que no quieres ver esta vez'), from: n('Archivo por el que seguir, si la respuesta anterior quedó a medias') }) },
  { name: 'ignore_problem', write: true, description: 'Deja de mostrar un aviso concreto en check_project para este proyecto, o vuelve a mostrarlo con remove. Úsala solo si el usuario confirma que el aviso no aplica. Sin message dice cuáles están ignorados.', input: obj({ message: s('Texto del aviso, o una parte'), file: s('Solo en las rutas que contengan este texto'), remove: b('Volver a mostrarlo'), dry_run: b('Solo decir cómo quedaría la lista') }) },
  { name: 'open_file', description: 'Muestra un archivo en el editor del usuario.', input: obj({ pack: PACK, path: PATH }, ['pack', 'path']) },
  { name: 'get_guide', description: 'Lee una guía de trabajo antes de empezar. Temas: ' + Object.entries(GUIDES).map(([k, g]) => `${k} (${g.title})`).join(', '), input: obj({ topic: s('Tema', { enum: Object.keys(GUIDES) }) }, ['topic']) },
  { name: 'search_docs', description: 'Busca en la documentación oficial instalada: componentes, API de scripts, Molang y comandos. La API de scripts se responde según la versión que pide el manifest y se marca lo que es más nuevo. Úsala en vez de fiarte de la memoria.', input: obj({ query: s('Componente, clase, consulta o comando') }, ['query']) },
  { name: 'list_vanilla', description: 'Lista archivos originales de Minecraft para tomarlos como ejemplo.', input: obj({ filter: s('Texto que debe contener la ruta. Ejemplo: entities/wolf'), limit: n('Cuántos; por defecto 200, hasta 1000'), from: FROM }, ['filter']) },
  { name: 'read_vanilla', description: 'Lee un archivo de texto original de Minecraft.', input: obj({ path: s('Ruta tal como la da list_vanilla'), from_line: n('Primera línea, si es largo'), lines: n('Cuántas líneas') }, ['path']) },
  { name: 'list_presets', description: 'Preajustes para crear entidades, ítems, bloques y archivos completos. Sin id da la lista corta; con id, el detalle y las opciones de ese.', input: obj({ id: s('Identificador del preajuste') }) },
  { name: 'create_from_preset', write: true, description: 'Crea de una vez todos los archivos de una entidad, ítem o bloque (comportamiento, recursos, textos, texturas y animaciones enlazadas). Es el mejor punto de partida: después se retoca. Bases de modelo: ' + Object.entries(BASES).map(([k, v]) => `${k} (${v.kind})`).join(', '), input: obj({ preset: s('Identificador que da list_presets, como e_blank, i_model o b_geometry'), id: s('Identificador en minúsculas, sin prefijo'), name: s('Nombre visible en el juego'), namespace: s('Prefijo; si falta se usa el del proyecto'), folder: s('Subcarpeta opcional'), options: { type: 'object', description: 'Opciones del preajuste: base, behavior, colors (lista de #RRGGBB), damage…', additionalProperties: true } }, ['preset', 'id']) },
  { name: 'write_files', write: true, description: 'Crea o reemplaza varios archivos de texto a la vez, hasta 100. Los revisa todos antes: si uno tiene un error, no se guarda ninguno. Se guarda copia de los originales.', input: obj({ files: arr(obj({ pack: PACK, path: PATH, content: s('Contenido completo') }, ['pack', 'path', 'content']), 'Archivos'), dry_run: b('Solo revisar y decir qué cambiaría') }, ['files']) },
  { name: 'write_file', write: true, description: 'Crea o reemplaza un archivo de texto. Se guarda copia del original. Devuelve los problemas que encuentre.', input: obj({ pack: PACK, path: PATH, content: s('Contenido completo') }, ['pack', 'path', 'content']) },
  { name: 'edit_file', write: true, description: 'Cambia partes de un archivo de texto. Cada «old» debe aparecer exactamente una vez.', input: obj({ pack: PACK, path: PATH, edits: arr(obj({ old: s('Texto actual exacto'), new: s('Texto nuevo') }, ['old', 'new']), 'Cambios en orden') }, ['pack', 'path', 'edits']) },
  { name: 'model_info', description: 'Resume un modelo: huesos, cubos con su número, medidas y problemas. Con uv enseña la textura con el sitio de cada pieza encima y su nombre, y dice qué caras se salen o se pisan.', input: obj({ path: MODEL, geometry: GEOID, cubes: b('Incluir el detalle de los cubos'), uv: b('Foto de la textura con las UV de todas las piezas y lista de caras fuera de la textura o encimadas, en vez del resumen'), bones: arr(s('Hueso'), 'Con uv, solo las piezas propias de estos huesos'), texture: s('Con uv, la textura. Sin ella se busca la que usa el modelo. Ejemplo: textures/entity/lobo.png') }, ['path']) },
  { name: 'edit_model', write: true, description: `Modela con operaciones; crea el archivo si no existe. 16 unidades = 1 bloque; frente en -Z, arriba +Y, izquierda de la criatura +X. Operaciones: ${Object.keys(G.OPS).join(', ')}. Formas para «shape»: ${G.SHAPES.join(', ')}. Lee get_guide modelado para los parámetros. Si pasas texture y cambia el reparto UV, la pintura se conserva.`, input: obj({ path: MODEL, geometry: GEOID, identifier: s('geometry.algo, solo al crear'), ops: OPSLIST('Operaciones en orden', 'modelo'), texture: TEX, animations: arr(s('Ruta del .animation.json en el RP'), 'Animaciones donde también se cambian los nombres de los huesos renombrados') }, ['path', 'ops']) },
  { name: 'edit_texture', write: true, description: `Pinta una textura; la crea si no existe. Con model pinta por huesos y caras. Operaciones: ${PAINT_OPS.join(', ')}. Materiales: ${Object.keys(MATERIALS).join(', ')}. Lee get_guide textura.`, input: obj({ path: TEX, model: MODEL, geometry: GEOID, width: n('Ancho. Si la textura ya existe debe ser el suyo; para cambiarlo usa la operación resize'), height: n('Alto, igual'), density: n('Píxeles por unidad al crear con modelo (1 a 4)'), ops: OPSLIST('Operaciones en orden', 'textura') }, ['path', 'ops']) },
  { name: 'edit_animation', write: true, description: `Crea o cambia animaciones con fotogramas clave. Operaciones: ${Object.keys(A.ANIM_OPS).join(', ')}. Movimientos para «preset»: ${Object.keys(A.PRESETS).join(', ')}. link la añade a la entidad. Lee get_guide animacion.`, input: obj({ path: s('Ruta del .animation.json en el RP'), model: MODEL, geometry: GEOID, ops: OPSLIST('Operaciones en orden; cada una lleva id: animation.algo', 'animacion'), link: obj({ entity: s('Ruta del .entity.json (o attachable) en el RP'), id: s('Identificador de la animación'), when: s('Condición Molang opcional, como query.is_on_fire') }, ['entity', 'id'], 'Enlazar la animación') }, ['path', 'ops']) },
  { name: 'render_model', description: 'Fotografía el modelo desde varios lados, o en varios momentos de una animación. Úsala siempre para revisar tu trabajo.', input: obj({ model: MODEL, geometry: GEOID, texture: TEX, views: arr(s('Vista', { enum: VIEWS }), 'Hasta 8 vistas'), animation: obj({ path: s('Ruta del .animation.json'), id: s('Identificador'), times: arr(n('Segundo'), 'Hasta 16 momentos') }, ['path', 'id', 'times']), hide: HIDE, only: ONLY, size: n('Lado de cada foto, de 128 a 768'), compare: COMPARE }, ['model']) },
  { name: 'view_image', description: 'Muestra una textura del proyecto ampliada.', input: obj({ path: TEX, compare: COMPARE }, ['path']) },
  { name: 'analyze_reference', description: 'Mide una imagen de referencia del usuario: colores reales, proporción y anchura de la silueta por alturas. area recorta una zona para medirla aparte.', input: obj({ index: n('Número de la imagen, desde 1'), path: s('O una imagen del RP. Ejemplo: textures/items/baston.png'), file: s('O el nombre de una imagen de la carpeta de referencias permitida'), area: arr(n('0 a 1'), 'Zona [x0, y0, x1, y1] en fracciones') }) },
  { name: 'compare_reference', description: 'Compara el modelo con una imagen de referencia: parecido de silueta y de colores, e imagen de las dos juntas. Úsala tras cada cambio importante.', input: obj({ index: n('Número de la imagen, desde 1'), path: s('O una imagen del RP'), file: s('O el nombre de una imagen de la carpeta de referencias permitida'), model: MODEL, geometry: GEOID, texture: TEX, view: s('Vista equivalente a la imagen', { enum: VIEWS }) }, ['model', 'view']) },
  { name: 'ui_info', description: 'Interfaces diseñadas en el proyecto (menús, tiendas, formularios, HUD). Con id devuelve su diseño completo.', input: obj({ id: s('Identificador de la interfaz') }) },
  { name: 'edit_ui', write: true, description: `Crea o cambia una interfaz de Minecraft y genera todo lo que necesita para funcionar en el juego (JSON UI, texturas y script). Al crearla indica template. Con los formularios oficiales de Minecraft, lo recomendado para menús, tiendas y formularios: ${Object.entries(FORM_TEMPLATES).map(([k, t]) => `${k} (${t.label})`).join(', ')}. De diseño libre, con JSON UI, para HUD o un aspecto propio: ${Object.entries(U.TEMPLATES).map(([k, t]) => `${k} (${t.label})`).join(', ')}. Operaciones: ${U.UI_OPS.join(', ')}. No escribas JSON UI a mano. Lee get_guide interfaz.`, input: obj({ id: s('Identificador en minúsculas, sin prefijo'), template: s('Plantilla, solo al crear', { enum: [...Object.keys(FORM_TEMPLATES), ...Object.keys(U.TEMPLATES)] }), title: s('Título, solo al crear'), ops: OPSLIST('Operaciones en orden', 'interfaz', 'formulario') }, ['id']) },
  { name: 'render_ui', description: 'Fotografía una interfaz como se verá en el juego y dice qué problemas tiene. Con reference la pone al lado de esa imagen del usuario. Úsala siempre para revisar tu trabajo.', input: obj({ id: s('Identificador de la interfaz'), screen: s('Pantalla', { enum: Object.keys(U.SCREENS) }), reference: n('Número de la imagen de referencia, desde 1'), long: b('Con textos y datos largos, para ver si algo se sale'), compare: COMPARE, locked: b('Como la ve quien no cumple las condiciones (formularios oficiales)') }, ['id']) },
  ...UI_TOOLS, ...STRUCT_TOOLS, ...FILE_TOOLS, ...LOOK_TOOLS, ...CODE_TOOLS, ...MODEL_TOOLS, ...TEX_TOOLS, ...SERVER_TOOLS,
];
/** Permisos aparte: apagados hasta que el usuario los enciende. */
export const DENIED = { trash: 'El usuario no ha permitido enviar archivos a la papelera. Puede activarlo él en el botón «Claude», arriba a la derecha: casilla «Permitir enviar archivos a la papelera de Windows».', server: 'El usuario no ha permitido usar el servidor de pruebas. Puede activarlo él en el botón «Claude», arriba a la derecha, apartado «Servidor de pruebas»: 1) «Elegir servidor» y su carpeta del servidor dedicado, 2) la casilla de la EULA de Minecraft, 3) «Permitir que Claude abra el servidor de pruebas». Nada de eso lo puedes hacer tú: pídeselo.' };
/** Con dry_run se ejecutan sobre una copia en memoria: todo lo que escriben pasa por save(). Las demás explican por su cuenta qué cambiarían. */
const SANDBOX = new Set(['edit_texture', 'edit_model', 'edit_animation', 'edit_ui', 'edit_file', 'write_file', 'copy_file', 'create_from_preset', 'pose_item', 'add_variant', 'make_pbr', 'image_to_model', 'make_icon']);
for (const t of TOOLS) if (SANDBOX.has(t.name)) t.input.properties.dry_run = b('Decir qué cambiaría, con foto si se ve, sin guardar nada');
const BY = new Map(TOOLS.map((t) => [t.name, t]));

/** Comprueba los datos contra el esquema. Devuelve el problema o null. */
export function checkInput(schema, v, at = '') {
  const name = at || 'datos';
  switch (schema.type) {
    case 'string': return typeof v !== 'string' ? `«${name}» debe ser texto` : schema.enum && !schema.enum.includes(v) ? `«${name}» debe ser: ${schema.enum.join(', ')}` : null;
    case 'number': return Number.isFinite(v) ? null : `«${name}» debe ser un número`;
    case 'boolean': return typeof v === 'boolean' ? null : `«${name}» debe ser true o false`;
    case 'array': { if (!Array.isArray(v)) return `«${name}» debe ser una lista`; for (const [i, x] of v.entries()) { const e = checkInput(schema.items, x, `${name}[${i}]`); if (e) return e; } return schema[TEST]?.(v) ?? null; }
    case 'object': {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return `«${name}» debe ser un objeto`;
      const own = schema.properties ?? {}, odd = schema.additionalProperties === true ? undefined : Object.keys(v).find((k) => !Object.hasOwn(own, k));
      if (odd !== undefined) return unknownText(odd, Object.keys(own), at || 'esta herramienta');
      for (const k of schema.required ?? []) if (v[k] === undefined || v[k] === null) return `Falta «${at ? at + '.' : ''}${k}»`;
      for (const [k, q] of Object.entries(schema.properties ?? {})) if (Object.hasOwn(v, k) && v[k] !== undefined && v[k] !== null) { const e = checkInput(q, v[k], at ? at + '.' + k : k); if (e) return e; }
      return null;
    }
    default: return null;
  }
}
export const labelOf = (name, a) => `${name} ${[a?.path, a?.model, a?.query, a?.preset && a.preset + ' ' + (a.id ?? ''), a?.topic, a?.filter, a?.id].find((x) => typeof x === 'string') ?? ''}`.trim().slice(0, 160);

/**
 * @param {object} d
 *  project() → { bp, rp, ids } abierto o null; files(id) → rutas; search(texto, ids); askUi(tipo, datos, ms); libs() → { dir, versions }
 */
export function createTools({ project, files, search, askUi, libs, ignored = { get: () => [], set() {} }, budget = 40000, host = {}, allowed = () => true }) {
  const need = () => project() ?? (() => { throw new Error('No hay ningún proyecto abierto en Funis Addon Creator'); })();
  const idOf = (pack) => need()[pack.toLowerCase()] ?? (() => { throw new Error(`El proyecto abierto no tiene ${pack}`); })();
  const real = (id, rel) => files(id).find((f) => f.toLowerCase() === rel.toLowerCase()) ?? rel;
  const rawOf = (d) => (d ? Buffer.from(d.data).toString('utf8') : null);
  const absent = (e) => { if (e.code === 'ENOENT') return null; throw e; };
  /** Con dry_run, lo que se escribiría: clave → { id, rel, before, data }. Lo siguiente que se lea en la misma llamada ya lo ve. */
  const trial = new AsyncLocalStorage(), keyOf = (id, rel) => id + '/' + rel.toLowerCase();
  const load = async (id, rel, max = 32 * 1024 * 1024) => { rel = real(id, P.checkRel(rel)); const t = trial.getStore()?.get(keyOf(id, rel)); return t ? { data: new Uint8Array(t.data), mtime: t.mtime } : P.readFile(id, rel, max); };
  const ext = (rel, re, what) => { if (!re.test(rel)) throw new Error(`La ruta debe terminar en ${what}`); return rel; };

  /** Único punto por el que se escribe: respeta lo que el usuario tiene sin guardar y permite deshacer. */
  async function save(ctx, id, rel, data, old, clean = false) {
    rel = real(id, P.checkRel(rel));
    if (!clean && await askUi('isDirty', { id, rel })) throw new Error(`El usuario tiene cambios sin guardar en «${rel}». Pídele que lo guarde o lo cierre.`);
    const bytes = typeof data === 'string' ? Buffer.from(data, 'utf8') : data, dry = trial.getStore();
    if (dry) { const k = keyOf(id, rel), was = dry.get(k); if (!old && !was && await P.statIn(id, rel)) throw new Error(`Ya existe «${rel}»`); dry.set(k, { id, rel, before: was ? was.before : old?.data ?? null, data: bytes, mtime: old?.mtime ?? 0 }); return rel; }
    // Cada cambio deja en el historial lo que había, aunque se guarde varias veces seguidas
    const r = await P.writeFile(id, rel, bytes, old ? old.mtime : null, true);
    if (r.mtime) host.touch?.(id, rel);
    if (r.conflict || r.exists) throw new Error(`«${rel}» cambió mientras se guardaba; vuelve a leerlo`);
    // La lista de archivos se renueva sola, pero tarda un poco: la siguiente herramienta ya debe ver este
    const known = files(id);
    if (!known.includes(rel)) known.push(rel);
    ctx.onWrite?.({ id, rel, before: old?.data ?? null, mtime: r.mtime });
    return rel;
  }
  const problems = async (id, rel, text) => { if (!/\.(json|material)$/i.test(rel)) return []; const r = await askUi('validate', { id, rel, text }).catch(() => null); return Array.isArray(r?.problems) ? r.problems.slice(0, 25) : null; };
  const report = (l) => (!l ? 'No se pudo validar: usa validate_file.' : l.length ? `Problemas encontrados:\n${l.map((x) => `- línea ${x.line}${x.severity === 'info' ? ' (aviso)' : ''}: ${x.message}`).join('\n')}` : 'Sin problemas.');

  const geoFile = async (rel, geometry) => {
    const id = idOf('RP'), old = await load(id, ext(rel, /\.json$/i, '.json')), json = G.upgrade(parseJsonc(Buffer.from(old.data).toString('utf8').replace(/^\uFEFF/, '')));
    return { id, old, json, g: G.pickGeo(json, geometry) };
  };
  const imageFile = async (rel) => { const id = idOf('RP'), old = await load(id, ext(rel, /\.(png|tga)$/i, '.png')); return { id, old, img: await decodeImage(old.data, rel) }; };
  const animFile = async (rel) => { const id = idOf('RP'), old = await load(id, ext(rel, /\.json$/i, '.json')); return { id, old, json: parseJsonc(Buffer.from(old.data).toString('utf8').replace(/^\uFEFF/, '')) }; };
  const shoot = (args) => askUi('snapshot', args, 60000);
  /** Archivos como estaban antes del último cambio o de todo el encargo, con su contenido. Sin compare, null. */
  async function pastOf(which) {
    if (!which) return null;
    const l = await host.past(which); if (!l.length) throw new Error('Todavía no hay cambios que comparar: haz la foto sin compare');
    return { past: await Promise.all(l.map(async (f) => ({ id: f.id, rel: f.rel, data: f.time === null ? null : await P.historyRead(f.id, f.rel, f.time) }))) };
  }
  const oldOf = (p, id, rel) => p?.past.find((f) => f.id === id && f.rel.toLowerCase() === rel.toLowerCase());
  /** Une la foto de antes y la de ahora. */
  const pair = async (before, after) => Buffer.from(await askUi('pair', { list: [{ image: before, label: 'Antes' }, { image: after, label: 'Ahora' }] }, 30000));
  const refOf = async (ctx, i) => { const r = ctx.refs?.[Math.round(i) - 1]; if (!r) throw new Error(ctx.refs?.length ? `Solo hay ${ctx.refs.length} imágenes de referencia` : 'El usuario no ha añadido imágenes de referencia'); r.img ??= await decodePng(r.png); return r; };
  /** Imagen de referencia: la número index, una del proyecto (path) o una de la carpeta permitida (file). */
  const refAny = async (ctx, a) => { const k = ['index', 'path', 'file'].filter((x) => a[x] !== undefined); if (k.length !== 1) throw new Error('Indica una sola imagen: index, path o file'); if (a.index !== undefined) return refOf(ctx, a.index); if (a.path !== undefined) return { img: (await imageFile(a.path)).img }; const png = await askUi('refimage', { data: await refFile(a.file, /\.(png|jpe?g|webp|tga)$/i, 20 * 1024 * 1024), name: a.file }, 30000); return { img: await decodePng(new Uint8Array(png)) }; };
  const guard = (g) => { const p = [...new Set([...G.check(g), ...inspect(g).filter((x) => x.level !== 'info').map((x) => x.text)])].slice(0, 12); return p.length ? 'Revisa: ' + p.join(' ') : 'Sin problemas de estructura.'; };

  const uvs = (g) => g.bones.map((x) => x.cubes?.map((c) => c.uv));
  /** Texturas del pack que usa un modelo: por su nombre o por quien lo dibuja. staleTextures: las que ya no le corresponden tras cambiar el reparto UV. */
  async function texturesOf(id, g) {
    const name = g.description.identifier, base = name.replace(/^geometry\./, '').toLowerCase(), found = new Set(files(id).filter((f) => /\.png$/i.test(f) && path.posix.basename(f, '.png').toLowerCase() === base));
    for (const rel of files(id).filter((f) => /^(entity|attachables)\/.+\.json$/i.test(f)).slice(0, 2000)) {
      const t = text8(await load(id, rel).catch(() => ({ data: [] }))); if (!t.includes(name)) continue;
      const j = tryJsonc(t), d = (j?.['minecraft:client_entity'] ?? j?.['minecraft:attachable'])?.description;
      if (Object.values(d?.geometry ?? {}).includes(name)) for (const x of Object.values(d.textures ?? {})) { const f = files(id).find((y) => y.toLowerCase() === String(x).toLowerCase() + '.png'); if (f) found.add(f); }
    }
    return found;
  }
  async function staleTextures(id, was, g, given) {
    const found = await texturesOf(id, g);
    if (given) found.delete(real(id, given));
    // Un modelo recién creado o una pieza nueva sobre sitio libre no estropea nada: solo importa si lo de antes se ha movido
    const old = uvs(was).flat().filter(Boolean), now = new Set(uvs(g).flat().map((x) => JSON.stringify(x))), moved = old.some((x) => !now.has(JSON.stringify(x))) || was.description.texture_width !== g.description.texture_width || was.description.texture_height !== g.description.texture_height;
    return found.size && moved ? ` Ojo: el reparto UV ha cambiado y ${[...found].slice(0, 5).join(', ')} ya no corresponde al modelo (ahora pide ${g.description.texture_width} × ${g.description.texture_height}). Deshaz y repite pasando texture para que la pintura se recoloque, o vuelve a pintarla.` : '';
  }
  /** ¿Cabe el modelo en sus límites visibles también cuando se mueve? */
  async function boundsNote(id, a, g) {
    const base = path.posix.basename(a.path).replace(/(\.geo)?\.json$/i, '').toLowerCase(), l = a.animations?.length ? a.animations : files(id).filter((f) => /^animations\/.+\.json$/i.test(f) && path.posix.basename(f).toLowerCase().startsWith(base)).slice(0, 5), out = [];
    for (const rel of l) { const j = (await animFile(rel).catch(() => null))?.json; for (const [k, x] of Object.entries(j?.animations ?? {}).slice(0, 40)) { const r = reach(g, x); if (r) out.push(`${k} (${r})`); } }
    return out.length ? ` Los límites visibles se quedan pequeños para sus animaciones: ${out.slice(0, 4).join(', ')}.` : '';
  }

  /** Operaciones por tandas: los move_uv seguidos con el mismo carry van juntos. at: número de la primera. */
  function uvRuns(ops) {
    const out = [];
    for (const [i, o] of ops.entries()) { const move = o?.op === 'move_uv', c = move ? o.carry : undefined, last = out.at(-1); if (last && last.move === move && last.carry === c) last.ops.push(o); else out.push({ move, carry: c, at: i, ops: [o] }); }
    return out.length ? out : [{ at: 0, ops }];
  }
  /** Reparto UV: la textura con el sitio de cada pieza, y las caras que se salen o se pisan. */
  async function uvInfo(a, ctx, id, g) {
    const rel = a.texture ?? [...await texturesOf(id, g)][0], img = rel ? (await imageFile(rel)).img : null, d = g.description, bones = a.bones?.length ? a.bones : undefined;
    if (bones) hider({ only: bones }).check([g]);
    const m = uvMap(g, { bones, k: img ? img.width / (+d.texture_width || 64) : 1 }); if (!m.pieces.length) throw new Error(bones ? 'Esos huesos no tienen piezas propias' : 'El modelo no tiene piezas');
    const list = (l, f) => (l.length ? l.slice(0, 60).map((x) => '- ' + f(x)).join('\n') + (l.length > 60 ? `\n… y ${l.length - 60} más` : '') : '- Ninguna'), r = ctx.vision ? await askUi('uvshot', { ...m, img }, 60000) : null;
    return { text: [`Reparto UV de ${m.pieces.length} piezas en ${m.w} × ${m.h}. ${rel ? `Textura: ${rel}${img.width !== m.w ? ` (${img.width} × ${img.height})` : ''}` : 'No se ha encontrado su textura: pásala en texture'}.`, r ? 'En la foto, en rojo lo que se sale y en naranja lo que se pisa.' : '', `Caras fuera de la textura:\n${list(m.outside, (x) => `${x.piece}: ${x.faces.join(', ')}`)}`, `Caras encimadas:\n${list(m.over, (x) => `${x.piece}: ${x.faces.join(', ')} con ${x.other}${x.same ? ' (el mismo sitio exacto: puede ser a propósito)' : ''}`)}`, r?.names.length ? `Números de la foto: ${r.names.map(([n, k]) => `${n} = ${k}`).join(', ')}` : ''].filter(Boolean).join('\n'), images: r ? [Buffer.from(r.image)] : [] };
  }

  // ---------- Interfaces ----------
  const text8 = (d) => Buffer.from(d.data).toString('utf8').replace(/^\uFEFF/, '');
  const uiRel = (id) => { if (!/^[a-z0-9_]{1,40}$/.test(id)) throw new Error('El identificador solo admite minúsculas, números y _'); return U.FOLDER + id + '.json'; };
  /** Los diseños van en el RP; sin él, en el BP. */
  const uiHome = () => (need().rp ? idOf('RP') : idOf('BP')), sizeOf = (d) => (d.items ?? d.elements).length, kindOf = (d) => (isOfficial(d) ? FORM_KINDS[d.kind] + ', formularios oficiales' : U.KINDS[d.kind]);
  const uiAll = async () => { const id = uiHome(); return Promise.all(files(id).filter(U.isDesign).map(async (rel) => { try { return U.parseDesign(text8(await load(id, rel))); } catch (e) { throw new Error(`«${rel}»: ${e.message}`); } })); };
  const uiReport = (l) => (l.length ? `Problemas encontrados:\n${l.map((x) => '- ' + x).join('\n')}` : 'Sin problemas.');

  async function editUi(a, ctx) {
    const c = need(), id = uiHome(), rel = uiRel(a.id), all = await uiAll(), old = await load(id, rel).catch(absent), made = old ? isOfficial(U.parseDesign(text8(old))) : a.template ? Object.hasOwn(FORM_TEMPLATES, a.template) : false, bad = checkOps(made ? 'formulario' : 'interfaz', a.ops ?? []);
    if (bad) throw new Error(bad);
    if (old && a.template) throw new Error('Esa interfaz ya existe. Para cambiar de plantilla usa la operación «template».');
    const ns = all[0]?.ns ?? (String((await askUi('active', {}))?.namespace ?? '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').slice(0, 40) || 'custom');
    const manifest = c.bp ? text8(await load(c.bp, 'manifest.json')) : '', set = old ? [U.parseDesign(text8(old))] : U.templateSet(a.template ?? 'blank', { ns, id: a.id, title: a.title, live: U.canLive(manifest) }), more = set.slice(1);
    const clash = more.find((x) => all.some((y) => y.id === x.id)); if (clash) throw new Error(`Ya existe la interfaz «${clash.id}», que esta plantilla también crea`);
    const d = U.uiOps(set[0], [...(old && a.title ? [{ op: 'screen', title: a.title }] : []), ...(a.ops ?? [])]);
    if (!c.rp && !isOfficial(d)) throw new Error('Las interfaces de diseño libre necesitan un resource pack');
    const meta = new Map(), at = { RP: c.rp, BP: c.bp };
    const read = async (pack, r) => { const f = at[pack] && await load(at[pack], r).catch(absent); if (!f) return null; meta.set(pack + r, f); return text8(f); };
    const { writes } = await U.buildUi([...all.filter((x) => x.id !== a.id), ...more, d], { read, exists: (pack, r) => files(at[pack] ?? '').some((f) => f.toLowerCase() === r.toLowerCase()), bp: !!c.bp });
    for (const w of writes) await save(ctx, at[w.pack], w.path, w.data, meta.get(w.pack + w.path));
    // El diseño se guarda el último: al verlo cambiar, la ventana comprueba que todo lo demás ya está
    for (const x of more) await save(ctx, id, uiRel(x.id), U.printDesign(x), null);
    await save(ctx, id, rel, U.printDesign(d), old);
    const r = await askUi('ui', { design: d }, 60000).catch(() => null);
    return `Guardado: ${rel} y ${writes.length} archivos del juego. ${sizeOf(d)} elementos: ${(d.items ?? d.elements).map((e) => e.id).join(', ')}.${more.length ? ` También se han creado ${more.map((x) => x.id).join(', ')}.` : ''} ${r ? uiReport(r.problems) : ''}${c.bp ? ` Para probarla: /scriptevent ${d.ns}:${d.id}` : ' El proyecto no tiene BP: falta el script que la abre.'}`;
  }
  const RUN = {
    async ui_info(a) {
      const all = await uiAll();
      if (!a.id) return all.map((d) => `${d.id}: ${d.title} (${kindOf(d)}, ${sizeOf(d)} elementos)`).join('\n') || 'Todavía no hay ninguna. Créala con edit_ui.';
      const d = all.find((x) => x.id === a.id);
      if (!d) throw new Error(`No existe la interfaz «${a.id}». Hay: ${all.map((x) => x.id).join(', ') || 'ninguna'}`);
      return d;
    },
    async edit_ui(a, ctx) {
      // La ventana regenera sola las interfaces al ver cambiar un diseño: sin turno, dos órdenes seguidas chocan con ella
      const turn = await askUi('uiTurn', {}, 60000).catch(() => null);
      try { return await editUi(a, ctx); } finally { if (turn) await askUi('uiTurn', { n: turn }).catch(() => {}); }
    },
    async render_ui(a, ctx) {
      const id = uiHome(), rel = uiRel(a.id), d = U.parseDesign(text8(await load(id, rel)));
      if (a.compare) {
        const was = oldOf(await pastOf(a.compare), id, rel), one = async (x) => { const r = await askUi('ui', { design: x, shot: true, screen: U.SCREENS[a.screen ?? 'pc'].slice(1, 3), long: a.long === true, locked: a.locked === true }, 60000); return { png: r.png, text: uiReport(r.problems) }; }, now = await one(d);
        ctx.onRender?.(rel);
        if (!was?.data) return { text: `${was ? 'Antes no existía esta interfaz.' : 'No ha cambiado.'} ${now.text}`, images: ctx.vision && now.png ? [now.png] : [] };
        const o = U.parseDesign(Buffer.from(was.data).toString('utf8').replace(/^\uFEFF/, '')), old = await one(o), ids = (x) => new Set((x.items ?? x.elements).map((e) => e.id)), A = ids(o), B = ids(d);
        return { text: `Elementos nuevos: ${[...B].filter((x) => !A.has(x)).slice(0, 30).join(', ') || 'ninguno'}. Quitados: ${[...A].filter((x) => !B.has(x)).slice(0, 30).join(', ') || 'ninguno'}. ${now.text}`, images: ctx.vision && now.png && old.png ? [await pair(old.png, now.png)] : [] };
      }
      const ref = a.reference === undefined || a.reference === null ? null : await refOf(ctx, a.reference);
      const r = await askUi('ui', { design: d, shot: true, screen: U.SCREENS[a.screen ?? 'pc'].slice(1, 3), long: a.long === true, locked: a.locked === true }, 60000);
      if (isOfficial(d) && ctx.vision && r.png) { ctx.onRender?.(rel); return { text: `Vista orientativa: los formularios oficiales los dibuja Minecraft y el aspecto final será otro. ${uiReport(r.problems)}`, images: [ref ? await encodePng(sideBySide(ref.img, await decodePng(r.png))) : r.png] }; }
      if (isOfficial(d)) return `Es una interfaz con formularios oficiales: su aspecto lo decide el juego. Contenido, de arriba abajo: ${d.items.map((e) => `${e.id} (${e.type})`).join(', ')}. ${uiReport(r.problems)}`;
      const [W, H] = d.size;
      ctx.onRender?.(rel);
      const text = `${d.kind === 'hud' ? 'Pantalla entera' : `Ventana de ${W} × ${H}`}. ${uiReport(r.problems)}`;
      if (!ctx.vision) return `${text} El modelo de IA no ve imágenes; estas son las cajas [x, y, ancho, alto]: ${JSON.stringify(Object.fromEntries(d.elements.map((e) => [e.id, U.rectOf(d, e).map(Math.round)])))}`;
      return { text: text + (ref ? ' A la izquierda la referencia; a la derecha tu interfaz.' : ''), images: [ref ? await encodePng(sideBySide(ref.img, await decodePng(r.png))) : r.png] };
    },
    async project_info() {
      const c = need(), info = async (x) => x && { folder: path.basename(P.packById(x).path), files: files(x).length, manifest: tryJsonc(Buffer.from((await P.readFile(x, 'manifest.json').catch(() => ({ data: [] }))).data).toString('utf8')) };
      const ui = await askUi('active', {});
      return { bp: await info(c.bp), rp: await info(c.rp), active: ui?.file ?? null, namespace: ui?.namespace, full_backup: (await host.lastBackup?.()) ?? 'ninguna: antes de cambios grandes usa backup_project', libraries: (await libs()).versions };
    },
    list_files(a) { const all = files(idOf(a.pack)).filter((f) => !a.filter || f.toLowerCase().includes(a.filter.toLowerCase())); return page(all, a, 400, 1000) || 'Ninguno'; },
    async read_file(a) {
      if (!TEXT.test(a.path)) throw new Error('Solo se pueden leer archivos de texto. Para imágenes usa view_image.');
      return chunk(Buffer.from((await load(idOf(a.pack), a.path, 4 * 1024 * 1024)).data).toString('utf8'), a);
    },
    async search(a) {
      const c = need(), r = await search({ query: a.query, regex: a.regex === true, exact: a.exact === true, folder: a.folder, context: a.context, skip: Math.max(0, Math.round(a.from ?? 0)), limit: Math.max(1, Math.min(500, Math.round(a.limit ?? 100))) }, a.pack ? [idOf(a.pack)] : [c.bp, c.rp].filter(Boolean)), at = (x) => `${x.id === c.bp ? 'BP' : 'RP'}/${x.rel}`;
      const end = Math.max(0, Math.round(a.from ?? 0)) + r.list.length; if (!r.list.length) return r.total ? `No hay más: son ${r.total}` : 'Sin resultados';
      return r.list.map((x) => (x.around ? `${at(x)}\n${x.around.map(([i, l]) => `${i === x.line ? '>' : ' '} ${i}: ${l}`).join('\n')}` : `${at(x)}:${x.line}: ${x.text}`)).join('\n') + (r.total > end ? `\n… ${end} de ${r.total}; sigue con from: ${end}, o acota con folder o pack` : '');
    },
    async validate_file(a) { const id = idOf(a.pack); return askUi('validate', { id, rel: P.checkRel(a.path), text: a.content ?? Buffer.from((await load(id, a.path)).data).toString('utf8') }); },
    async check_project(a) {
      const c = need(), found = [], q = a.filter?.toLowerCase(), level = a.severity ?? 'warning', end = Date.now() + budget, all = [c.bp, c.rp].filter(Boolean).flatMap((id) => files(id).filter((f) => /\.json$/i.test(f) && (!q || f.toLowerCase().includes(q))).map((rel) => ({ id, rel })));
      const first = Math.max(0, Math.round(a.from ?? 0)), unread = [];
      let i = first;
      for (; i < all.length && (i === first || Date.now() < end); i += BATCH) {
        const some = (await Promise.all(all.slice(i, i + BATCH).map(async (f) => { const d = await load(f.id, f.rel, 4 * 1024 * 1024).catch(() => null); if (!d) unread.push(f.rel); return d && { ...f, text: Buffer.from(d.data).toString('utf8') }; }))).filter(Boolean);
        const res = await askUi('validateMany', { files: some }, 60000);
        some.forEach((f, k) => { const file = `${f.id === c.bp ? 'BP' : 'RP'}/${f.rel}`; for (const x of res[k] ?? []) found.push({ file, line: x.line, severity: x.severity, message: x.message }); });
      }
      const done = Math.min(all.length, i), r = groupProblems(found, { level, ignore: [...ignored.get(), ...(a.ignore ?? []).map((message) => ({ message }))] });
      return [`${done - first} archivos revisados${first || done < all.length ? ` (del ${first + 1} al ${done}, de ${all.length})` : ''}. ${printGroups(r, { level })}`,
        unread.length && `No se pudieron leer ${unread.length}: ${unread.slice(0, 5).join(', ')}`,
        done < all.length && `Falta el resto: vuelve a llamar con from = ${done}.`].filter(Boolean).join('\n');
    },
    ignore_problem(a) {
      need();
      const list = ignored.get(), same = (r) => r.message === a.message && (r.file ?? '') === (a.file ?? ''), show = (l) => l.map((r) => `- ${r.message}${r.file ? ` (en ${r.file})` : ''}`).join('\n') || 'Ninguno';
      if (!a.message) return `Avisos ignorados en este proyecto:\n${show(list)}`;
      if (a.message.trim().length < 8) throw new Error('El texto es demasiado corto y ocultaría avisos que no quieres ocultar. Copia el aviso entero.');
      if (a.remove && !list.some(same)) throw new Error(`Ese aviso no está ignorado. Ignorados:\n${show(list)}`);
      if (!a.remove && list.length >= 200) throw new Error('Hay demasiados avisos ignorados; quita alguno antes');
      const next = list.filter((r) => !same(r));
      if (!a.remove) next.push({ message: a.message, ...(a.file ? { file: a.file } : {}) });
      if (a.dry_run) return `Prueba: no se ha cambiado nada. Quedarían ignorados:\n${show(next)}`;
      ignored.set(next);
      return `Avisos ignorados en este proyecto:\n${show(next)}`;
    },
    async open_file(a) { const id = idOf(a.pack); await load(id, a.path); return askUi('open', { id, rel: real(id, a.path) }); },
    get_guide: (a) => GUIDES[a.topic].text,
    search_docs: (a) => askUi('docs', { query: a.query }, 60000),
    async list_vanilla(a) { const l = (tryJsonc(await fsp.readFile(path.join((await libs()).dir, 'vanilla/index.json'), 'utf8')) ?? []).filter((f) => f.toLowerCase().includes(a.filter.toLowerCase())); return page(l, a, 200, 1000) || 'Ninguno'; },
    async read_vanilla(a) { const rel = P.checkRel(a.path); if (!TEXT.test(rel)) throw new Error('Solo se pueden leer archivos de texto'); const t = await fsp.readFile(path.join((await libs()).dir, 'vanilla', rel), 'utf8').catch(() => { throw new Error('Ese archivo no está entre los de Minecraft instalados; usa list_vanilla'); }); return chunk(t, a); },
    async list_presets(a) {
      const all = await askUi('presets', {});
      if (!a.id) return 'Pide el detalle de uno con id.\n' + Object.entries(Object.groupBy(all, (p) => p.group)).map(([g, l]) => `${g}: ${l.map((p) => `${p.id} (${p.label})`).join(', ')}`).join('\n');
      return all.find((p) => p.id === a.id) ?? (() => { throw new Error(`No existe el preajuste «${a.id}». Hay: ${all.map((p) => p.id).join(', ')}`); })();
    },
    async create_from_preset(a, ctx) { need(); const r = await askUi('create', a, 60000), dry = trial.getStore(); if (dry) { for (const w of r.written) dry.set(keyOf(w.id, w.rel), { id: w.id, rel: w.rel, before: w.before ?? null, data: w.data ?? new Uint8Array(), mtime: 0 }); return 'Se crearían estos archivos.'; } for (const w of r.written) ctx.onWrite?.({ ...w, before: w.before ?? null }); return `Creado:\n${r.written.map((w) => `${w.id === need().bp ? 'BP' : 'RP'}/${w.rel}`).join('\n')}`; },
    async write_files(a, ctx) {
      if (!a.files.length || a.files.length > 100) throw new Error('Son de 1 a 100 archivos');
      const list = [], seen = new Set();
      for (const f of a.files) { if (!TEXT.test(f.path)) throw new Error(`«${f.path}»: solo se pueden escribir archivos de texto. No se ha guardado nada.`); const id = idOf(f.pack), rel = real(id, P.checkRel(f.path)), key = id + '|' + rel.toLowerCase(); if (seen.has(key)) throw new Error(`«${rel}» está dos veces en la lista. No se ha guardado nada.`); seen.add(key); list.push({ id, rel, data: f.content, old: await load(id, rel).catch(absent), pack: f.pack }); }
      const res = await askUi('validateMany', { files: list.map((f) => ({ id: f.id, rel: f.rel, text: f.data })), batch: true }, 60000), show = (sev) => list.flatMap((f, i) => (res[i] ?? []).filter((x) => sev.includes(x.severity)).map((x) => `- ${f.pack}/${f.rel}, línea ${x.line}: ${x.message}`)), bad = show(['error']);
      if (bad.length) throw new Error(`No se ha guardado ninguno de los ${list.length} archivos. Corrige antes:\n${bad.slice(0, 30).join('\n')}`);
      const names = list.map((f) => `- ${f.pack}/${f.rel}${f.old ? ' (se reemplaza)' : ' (nuevo)'}`).join('\n');
      // Lo que va en el mismo envío cuenta como si ya estuviera: solo se avisa de lo que falta de verdad
      const left = list.flatMap((f, i) => (res[i] ?? []).map((x) => `- ${f.pack}/${f.rel}, línea ${x.line}${x.severity === 'info' ? ' (aviso)' : ''}: ${x.message}`)), tail = left.length ? `Avisos:\n${left.slice(0, 40).join('\n')}${left.length > 40 ? `\n… y ${left.length - 40} más` : ''}` : 'Sin problemas.';
      if (a.dry_run) return `Prueba: no se ha guardado nada. Ningún error. Se guardarían:\n${names}\n${tail}`;
      await kit.saveAll(ctx, list);
      return `Guardados los ${list.length}:\n${names}\n${tail}`;
    },
    async write_file(a, ctx) {
      if (!TEXT.test(a.path)) throw new Error('Solo se pueden escribir archivos de texto');
      const id = idOf(a.pack), old = await load(id, a.path).catch(absent), rel = await save(ctx, id, a.path, a.content, old);
      return `Guardado: ${rel}. ${report(await problems(id, rel, a.content))}`;
    },
    async edit_file(a, ctx) {
      if (!TEXT.test(a.path)) throw new Error('Solo se pueden escribir archivos de texto');
      const id = idOf(a.pack), old = await load(id, a.path), raw = Buffer.from(old.data).toString('utf8'), crlf = raw.includes('\r\n');
      let t = crlf ? raw.replaceAll('\r\n', '\n') : raw;
      a.edits.forEach((e, i) => { const q = e.old.replaceAll('\r\n', '\n'), k = q ? t.split(q).length - 1 : 0; if (k !== 1) throw new Error(`Cambio ${i + 1}: el texto ${k ? `aparece ${k} veces; añade más contexto` : 'no está en el archivo; vuelve a leerlo'}`); t = t.replace(q, () => e.new.replaceAll('\r\n', '\n')); });
      if (crlf) t = t.replaceAll('\n', '\r\n');
      const rel = await save(ctx, id, a.path, t, old);
      return `Guardado: ${rel}. ${report(await problems(id, rel, t))}`;
    },
    async model_info(a, ctx) {
      const { id, g, json } = await geoFile(a.path, a.geometry); if (a.uv) return uvInfo(a, ctx, id, g); if (a.bones || a.texture) throw new Error('bones y texture son para uv: true'); const d = G.describe(g, a.cubes ?? g.bones.length < 40); if (json['minecraft:geometry'].length > 1) d.geometries = json['minecraft:geometry'].map((x) => x.description.identifier); const l = inspect(g, { limit: 20 }).map((x) => `${x.kind}: ${x.text}`); if (l.length) d.warnings = l; return d; },
    async edit_model(a, ctx) {
      const id = idOf('RP');
      ext(a.path, /\.json$/i, '.geo.json');
      let f = await geoFile(a.path, a.geometry).catch(absent);
      if (!f) { const base = 'geometry.' + path.posix.basename(a.path).replace(/(\.geo)?\.json$/i, '').replace(/[^\w.-]/g, '_'), json = G.newGeo(a.identifier ?? base); if (!/^geometry\.[\w.-]+$/.test(a.identifier ?? base)) throw new Error('El identificador debe empezar por «geometry.»'); f = { id, old: null, json, g: G.pickGeo(json) }; }
      const before = structuredClone(f.g), log = [], t = a.texture ? await imageFile(a.texture).catch(absent) : null;
      if (a.ops.length > 2000) throw new Error('Demasiadas operaciones de una vez (máximo 2000)');
      let extra = '', skin = t?.img, stay = false, other = false; const over = new Map();
      // Los move_uv seguidos van juntos: así dos piezas pueden cambiarse el sitio sin pisarse el dibujo
      for (const x of uvRuns(a.ops)) {
        if (x.carry === true && !t) throw new Error(a.texture ? `carry necesita la textura y «${a.texture}» no existe` : 'carry: true necesita texture: la textura cuyo dibujo hay que llevar');
        const g0 = structuredClone(f.g); log.push(...G.applyOps(f.g, x.ops, x.at)); if (JSON.stringify(uvs(g0)) === JSON.stringify(uvs(f.g))) continue;
        if (x.carry === false) { stay = true; continue; } other = true; if (!skin) continue;
        if (!x.move) skin = remap(g0, skin, f.g); else { const now = carry(g0, skin, f.g); for (const p of trampled(g0, skin, now, f.g)) over.set(pieceName(p.bone, p.index), 1); skin = now; }
      }
      const shifted = a.ops.some((o) => o.op === 'move_uv');
      if (a.texture) {
        if (skin && skin !== t.img) { await save(ctx, id, a.texture, await encodePng(skin), t.old); extra = shifted ? ' El dibujo se ha movido con las piezas.' : ' La textura se ha recolocado con el modelo; las piezas nuevas están sin pintar.'; }
        if (over.size) extra += ` Ojo: el dibujo que has movido tapa el de ${[...over.keys()].slice(0, 20).join(', ')}. Si no lo querías, deshazlo o llévalo a un sitio libre.`;
      }
      if (stay) extra += ' Con carry: false el dibujo no se ha movido: esas piezas ven ahora otra zona de la textura.';
      if (other || before.description.texture_width !== f.g.description.texture_width || before.description.texture_height !== f.g.description.texture_height) extra += await staleTextures(id, before, f.g, a.texture);
      if (a.ops.some((o) => o.op === 'visible_bounds')) extra += await boundsNote(id, a, f.g);
      const names = Object.fromEntries(before.bones.length === f.g.bones.length ? before.bones.map((x, i) => [x.name, f.g.bones[i].name]).filter(([x, y]) => x !== y && !before.bones.some((z) => z.name === y)) : []);
      if (Object.keys(names).length) { if (!a.animations?.length) extra += ' Has cambiado nombres de huesos: las animaciones que los usan necesitan el mismo cambio (pásalas en animations).'; for (const p of a.animations ?? []) { const x = await animFile(p); if (A.renameBones(x.json, names)) { await save(ctx, id, p, rewriteJson(rawOf(x.old), x.json), x.old); extra += ` Nombres cambiados en ${p}.`; } } }
      const rel = await save(ctx, id, a.path, rewriteJson(rawOf(f.old), f.json), f.old), q = G.describe(f.g, false);
      return `Guardado: ${rel}. ${log.length ? log.join('; ') + '. ' : ''}${q.cubes} cubos, ${q.bones.length} huesos, medidas ${q.bounds ? q.bounds.size.join(' × ') : 'vacío'}, textura ${q.texture.join(' × ')}. ${guard(f.g)}${extra}`;
    },
    async edit_texture(a, ctx) {
      const id = idOf('RP'), g = a.model ? (await geoFile(a.model, a.geometry)).g : null;
      ext(a.path, /\.png$/i, '.png');
      const f = await imageFile(a.path).catch(absent), side = (v, d) => Math.max(1, Math.min(4096, Math.round(v ?? d))), k = Math.max(1, Math.min(4, Math.round(a.density ?? 1)));
      const ask = [a.width, a.height].some((v) => v !== undefined && v !== null) ? [side(a.width, f?.img.width ?? a.height), side(a.height, f?.img.height ?? a.width)] : null;
      if (f && ask && (ask[0] !== f.img.width || ask[1] !== f.img.height) && !a.ops.some((o) => o.op === 'resize')) throw new Error(`«${a.path}» ya existe y mide ${f.img.width} × ${f.img.height}, no ${ask.join(' × ')}. Para cambiar su tamaño añade {"op":"resize","width":${ask[0]},"height":${ask[1]},"mode":"scale"|"canvas"|"crop"}; si no, quita width y height. No se ha hecho nada.`);
      const img = f?.img ?? (ask ? newImage(...ask) : g ? newImage(side(g.description.texture_width * k), side(g.description.texture_height * k)) : newImage(16, 16));
      const had = f ? await host.layers?.(img, a.path).catch(() => 0) ?? 0 : 0;
      paintOps(img, g, a.ops);
      if (ask && (img.width !== ask[0] || img.height !== ask[1])) throw new Error(`Pides ${ask.join(' × ')} y las operaciones la dejan en ${img.width} × ${img.height}. No se ha hecho nada.`);
      const fit = g && Math.abs(img.width / g.description.texture_width - img.height / g.description.texture_height) > 0.001 ? ` Ojo: el modelo espera una textura de ${g.description.texture_width} × ${g.description.texture_height} o un múltiplo; con este tamaño el dibujo saldrá deformado.` : '';
      const rel = await save(ctx, id, a.path, await encodePng(img), f?.old);
      return { text: `Guardado: ${rel} (${img.width} × ${img.height}).${had > 1 ? ` Aviso para el usuario: esta textura tenía ${had} capas. Has pintado sobre la imagen ya unida y ahora se abre en una sola. Si deshace el cambio, vuelven.` : ''}${fit}`, images: ctx.vision ? [await zoom(img)] : [] };
    },
    async edit_animation(a, ctx) {
      const id = idOf('RP'), f = await animFile(ext(a.path, /\.json$/i, '.animation.json')).catch(absent), json = f?.json ?? A.newAnimations(), geo = a.model ? (await geoFile(a.model, a.geometry)).g : null, rig = geo ? geo.bones.map((x) => ({ name: x.name, parent: x.parent, pivot: x.pivot, rotation: x.rotation })) : null;
      if (!json.animations || typeof json.animations !== 'object') json.animations = {};
      const have = rig && new Set(rig.map((x) => x.name.toLowerCase()));
      for (const o of a.ops) if (have && o.bone !== undefined && !have.has(String(o.bone).toLowerCase())) throw new Error(`El modelo no tiene el hueso «${o.bone}». Huesos: ${rig.map((x) => x.name).join(', ')}`);
      const need = (o) => { throw new Error(`«${o.op}» necesita model para conocer los huesos`); };
      const ops = await Promise.all(a.ops.map(async (o) => {
        if (o.op === 'preset') return { ...o, rig: rig ?? need(o) };
        if (o.op === 'ik' || o.op === 'pin' || o.op === 'ground') return { ...o, geo: geo ?? need(o) };
        if (o.op !== 'retarget') return o;
        // La animación de origen puede estar en otro archivo y hecha para otro modelo
        const src = o.path ? (await animFile(o.path)).json.animations?.[o.from] ?? (() => { throw new Error(`No existe «${o.from}» en ${o.path}`); })() : o.from;
        return { ...o, geo: geo ?? need(o), from: src, source: o.source ? (await geoFile(o.source, o.source_geometry)).g : undefined };
      }));
      const log = ops.length ? A.animOps(json, ops) : [];
      const text = rewriteJson(rawOf(f?.old), json), rel = await save(ctx, id, a.path, text, f?.old);
      let linked = '';
      if (a.link) {
        if (!json.animations[a.link.id]) throw new Error(`Animación guardada, pero no enlazada: no existe «${a.link.id}» en el archivo`);
        const e = await load(id, a.link.entity), t = Buffer.from(e.data).toString('utf8').replace(/^\uFEFF/, '');
        const j = parseJsonc(t), key = linkAnimation(j, a.link.id, a.link.when);
        await save(ctx, id, a.link.entity, rewriteJson(rawOf(e), j), e); linked = ` Enlazada en ${a.link.entity} como «${key}».`;
      }
      return `Guardado: ${rel}. ${log.join('; ')} ${report(await problems(id, rel, text))}${linked}`;
    },
    async render_model(a, ctx) {
      const { g } = await geoFile(a.model, a.geometry), img = a.texture ? (await imageFile(a.texture)).img : null;
      const anim = a.animation ? (await animFile(a.animation.path)).json.animations?.[a.animation.id] ?? (() => { throw new Error('No existe esa animación en el archivo'); })() : null;
      const views = a.views?.length ? a.views : anim ? ['three_quarter'] : ['three_quarter', 'front', 'right', 'back'], hid = hider(a), skip = (x) => (hid ? [...hid.keys(x)] : undefined);
      hid?.check([g]);
      const png = await shoot({ g, img, skip: skip(g), views, anim, times: a.animation?.times, size: Math.max(128, Math.min(768, a.size ?? 384)) });
      ctx.onRender?.(a.model);
      const text = `Fotos: ${views.join(', ')}${anim ? ` en ${a.animation.times.join(', ')} s` : ''}. Medidas ${G.bounds(g)?.size.join(' × ')}.${hid ? ' ' + hid.text : ''}`, was = await pastOf(a.compare);
      if (was) {
        const id = idOf('RP'), json = (d) => tryJsonc(Buffer.from(d).toString('utf8').replace(/^\uFEFF/, '')), m = oldOf(was, id, a.model), t = a.texture && oldOf(was, id, a.texture), n = a.animation && oldOf(was, id, a.animation.path);
        if (!m && !t && !n) return { text: `${text} ${a.compare === 'task' ? 'El encargo' : 'El último cambio'} no ha tocado estos archivos: no hay nada que comparar.`, images: ctx.vision ? [png] : [] };
        if (m && !m.data) return { text: `${text} Antes no existía este modelo.`, images: ctx.vision ? [png] : [] };
        const og = m ? G.pickGeo(G.upgrade(json(m.data)), a.geometry) : g, oi = t ? (t.data ? await decodeImage(t.data, a.texture) : null) : img, oa = n ? (n.data ? json(n.data)?.animations?.[a.animation.id] : null) ?? null : anim;
        const old = await shoot({ g: og, img: oi, skip: skip(og), views, anim: oa, times: oa ? a.animation?.times : undefined, size: Math.max(128, Math.min(768, a.size ?? 384)) }), more = `${text} Antes medía ${G.bounds(og)?.size.join(' × ')}.${t && !t.data ? ' Antes no tenía esa textura.' : ''}${n && !oa ? ' Antes no existía esa animación: se ve en reposo.' : ''}`;
        return { text: more, images: ctx.vision ? [await pair(old, png)] : [] };
      }
      if (ctx.vision) return { text, images: [png] };
      // Sin visión: la silueta en números permite revisar proporciones y piezas sueltas
      const one = await decodePng(await shoot({ g, img, skip: skip(g), views: [a.views?.[0] ?? 'front'], size: 256, clear: true, labels: false }));
      return { text: `${text} El modelo de IA no ve imágenes; estas son las medidas de la vista ${a.views?.[0] ?? 'front'}: ${JSON.stringify(silhouette(one, 12))}`, images: [] };
    },
    async view_image(a, ctx) { const { id, img } = await imageFile(a.path), was = await pastOf(a.compare), old = oldOf(was, id, a.path); if (was) { const now = ctx.vision ? await zoom(img) : null; if (!old?.data) return { text: old ? 'Antes no existía esta textura.' : `${a.compare === 'task' ? 'El encargo' : 'El último cambio'} no ha tocado esta textura.`, images: now ? [now] : [] }; const o = await decodeImage(old.data, a.path); let n = 0; const same = o.width === img.width && o.height === img.height; if (same) for (let i = 0; i < img.data.length; i += 4) if (img.data[i] !== o.data[i] || img.data[i + 1] !== o.data[i + 1] || img.data[i + 2] !== o.data[i + 2] || img.data[i + 3] !== o.data[i + 3]) n++; return { text: same ? `Han cambiado ${n} de ${img.width * img.height} píxeles.` : `Antes ${o.width} × ${o.height}; ahora ${img.width} × ${img.height}.`, images: now ? [await pair(await zoom(o), now)] : [] }; } return { text: `${img.width} × ${img.height}. Colores: ${palette(img, 12).map((c) => `${c.color} ${c.percent}%`).join(', ')}`, images: ctx.vision ? [await zoom(img)] : [] }; },
    async analyze_reference(a, ctx) {
      const r = await refAny(ctx, a), area = a.area?.length === 4 ? a.area : [0, 0, 1, 1], q = crop(r.img, area);
      return { text: JSON.stringify({ image: a.index, label: r.label, colors: palette(q, 12), silhouette: silhouette(q, 20) }), images: ctx.vision ? [await zoom(q, 640)] : [] };
    },
    async compare_reference(a, ctx) {
      const r = await refAny(ctx, a), { g } = await geoFile(a.model, a.geometry), img = a.texture ? (await imageFile(a.texture)).img : null;
      const shot = await decodePng(await shoot({ g, img, views: [a.view], size: 512, clear: true, labels: false })), k = overlap(r.img, shot), x = silhouette(r.img, 12), y = silhouette(shot, 12);
      const pa = palette(r.img, 8), pb = palette(shot, 8), rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), far = img ? pa.filter((c) => !pb.some((d) => Math.hypot(...rgb(c.color).map((v, i) => v - rgb(d.color)[i])) < 60)) : [];
      ctx.onRender?.(a.model);
      return { text: JSON.stringify({ silhouette_match_percent: Math.round(k * 100), width_to_height: { reference: x?.width_to_height, model: y?.width_to_height }, reference_rows: x?.rows_top_to_bottom, model_rows: y?.rows_top_to_bottom, missing_colors: far.map((c) => c.color), note: 'La coincidencia compara solo contornos y supone la misma vista; el fondo de una foto puede alterarla. Mira también la imagen.' }), images: ctx.vision ? [await encodePng(sideBySide(r.img, shot))] : [] };
    },
  };

  /** Archivos de la carpeta que el usuario eligió para referencias: solo por nombre y sin salir de ella. */
  const refRoot = () => { const d = host.refDir(); if (!d) throw new Error('El usuario no ha elegido una carpeta de referencias. Puede hacerlo él en el botón «Claude», arriba a la derecha: apartado «Imágenes de referencia», botón «Elegir carpeta».'); return d; };
  const refFiles = async (re) => (await fsp.readdir(refRoot(), { withFileTypes: true }).catch(() => { throw new Error('La carpeta de referencias ya no está'); })).filter((x) => x.isFile() && re.test(x.name)).map((x) => x.name).slice(0, 200);
  async function refFile(name, re, max) {
    const dir = refRoot();
    if (/[\\/:]/.test(name) || name.startsWith('.') || !re.test(name)) throw new Error('Indica solo el nombre de un archivo válido de esa carpeta');
    const [root, p] = await Promise.all([fsp.realpath(dir), fsp.realpath(path.join(dir, name)).catch(() => { throw new Error(`No existe «${name}» en la carpeta de referencias`); })]);
    if (path.dirname(p) !== root) throw new Error('Ese archivo está fuera de la carpeta permitida');
    if ((await fsp.stat(p)).size > max) throw new Error(`El archivo pesa más de ${max >> 20} MB`);
    return fsp.readFile(p);
  }
  const kit = { pastOf, oldOf, refFiles, refFile, need, idOf, real, absent, load, ext, save, askUi, files, libs, text8, problems, report, search };
  Object.assign(RUN, uiRun(kit), structRun(kit), fileRun(kit, host), lookRun(kit, host), codeRun(kit, host), modelRun(kit), texRun(kit), serverRun(kit, host));

  // ---------- Prueba sin guardar ----------
  /** Foto de cómo quedaría, con lo que se escribiría puesto encima. */
  const VIEW4 = ['three_quarter', 'front', 'right', 'back'], first = (dry, re) => [...dry.values()].find((f) => re.test(f.rel));
  /** Una imagen pequeña ampliada sin suavizar, sobre fondo oscuro. */
  async function enlarged(data) { const i = await decodePng(new Uint8Array(data)), k = Math.max(1, Math.floor(256 / Math.max(i.width, i.height))), o = { width: i.width * k, height: i.height * k, data: new Uint8ClampedArray(i.width * k * i.height * k * 4) }; for (let y = 0; y < o.height; y++) for (let x = 0; x < o.width; x++) { const p = (Math.floor(y / k) * i.width + Math.floor(x / k)) * 4; o.data.set(i.data[p + 3] ? i.data.subarray(p, p + 4) : [40, 44, 54, 255], (y * o.width + x) * 4); } return encodePng(o); }
  async function modelShot(rel, geometry, tex, dry) {
    const { id, g } = await geoFile(rel, geometry), img = tex ? await imageFile(tex).then((f) => f.img, () => null) : null, now = await shoot({ g, img, views: VIEW4, size: 256 }), was = dry.get(keyOf(id, real(id, rel)));
    if (!was?.before) return now;
    const wt = tex && dry.get(keyOf(id, real(id, tex)));
    return pairOf(await shoot({ g: G.pickGeo(G.upgrade(parseJsonc(text8({ data: was.before }))), geometry), img: wt?.before ? await decodeImage(wt.before, tex) : img, views: VIEW4, size: 256 }), now);
  }
  const pairOf = async (a, z) => Buffer.from(await askUi('pair', { list: [{ image: a, label: 'Ahora' }, { image: z, label: 'Quedaría' }] }, 30000));
  const SHOW = {
    edit_model: (a, dry) => modelShot(a.path, a.geometry, a.texture, dry),
    make_icon: async (a, dry) => { const f = [...dry.values()].find((x) => /\.png$/i.test(x.rel)); return f && enlarged(f.data); },
    image_to_model: (a, dry) => modelShot(a.path, null, a.texture, dry),
    async edit_animation(a) { if (!a.model) return null; const { g } = await geoFile(a.model, a.geometry), id = a.ops.findLast((o) => typeof o.id === 'string')?.id, anim = (await animFile(a.path)).json.animations?.[id]; if (!anim) return null; const n = +anim.animation_length || A.lengthOf(anim) || 1; return shoot({ g, img: null, views: ['three_quarter'], anim, times: [0, 0.25, 0.5, 0.75, 1].map((k) => Math.round(k * n * 1000) / 1000), size: 256 }); },
    async edit_ui(a) { const d = U.parseDesign(text8(await load(uiHome(), uiRel(a.id)))); return (await askUi('ui', { design: d, shot: true, screen: U.SCREENS.pc.slice(1, 3) }, 60000))?.png; },
    async pose_item(a, dry) { const d = parseJsonc(text8(await load(idOf('RP'), a.attachable)))['minecraft:attachable'].description; return (await askUi('itemshot', { id: d.identifier, views: [a.first ? 'first' : 'third'], hand: a.slot === 'off_hand' ? 'off_hand' : 'main_hand', past: [...dry.values()].map((f) => ({ id: f.id, rel: f.rel, data: f.data })), dry: true }, 60000))?.image; },
    async add_variant(a, dry) { const f = first(dry, /\.png$/i); return f && zoom(await decodePng(f.data)); },
    async make_pbr(a, dry) { const f = first(dry, /\.png$/i); return f && zoom(await decodePng(f.data)); },
    async create_from_preset(a, dry) { const m = first(dry, /\.geo\.json$/i), t = first(dry, /^textures\/.+\.png$/i); return m?.data.length ? modelShot(m.rel, null, t?.rel, dry) : t?.data.length ? zoom(await decodePng(t.data)) : null; },
  };
  /** Ejecuta la herramienta sobre una copia en memoria y cuenta qué habría cambiado. */
  async function tryOut(name, a, ctx) {
    const dry = new Map();
    return trial.run(dry, async () => {
      const r = await RUN[name](a, { ...ctx, onWrite: undefined, onRender: undefined }), said = (typeof r === 'string' ? r : r?.text ?? '').replace(/^Guardado\b/, 'Se guardaría').replace(/^Copiado\b/, 'Se copiaría').replace(/^Variante (.+?) creada/, 'Se crearía la variante $1'), images = [...(r?.images ?? [])], c = need();
      const l = [...dry.values()].filter((f) => !f.before || !Buffer.from(f.before).equals(Buffer.from(f.data))), parts = [];
      let room = 160;
      for (const f of l) {
        const at = `- ${f.id === c.bp ? 'BP' : 'RP'}/${f.rel}: ${f.before ? 'cambia' : 'nuevo'}`;
        if (!f.before || !TEXT.test(f.rel) || room <= 0) { parts.push(`${at}${f.data.length ? `, ${(f.data.length / 1024).toFixed(1)} KB` : ''}`); continue; }
        const d = diffText(text8({ data: f.before }), text8(f), { context: 1, max: Math.min(room, 60) }); room -= d.text.split('\n').length; parts.push(`${at} (+${d.added} −${d.removed})\n${d.text}`);
      }
      if (ctx.vision && l.length && !images.length && SHOW[name]) { try { const s = await SHOW[name](a, dry); if (s) images.push(s); } catch (e) { parts.push(`No se pudo hacer la foto: ${e.message}`); } }
      return { text: `Prueba: no se ha guardado nada. ${l.length ? `Archivos que cambiarían (${l.length}):\n${parts.slice(0, 60).join('\n')}` : 'No cambiaría ningún archivo.'}${said ? `\n${said}` : ''}`, images };
    });
  }

  return {
    review: kit.review,
    /** @returns {Promise<{text:string, images:Uint8Array[]}>} */
    async call(name, args, ctx = {}) {
      const t = BY.get(name);
      if (!t) throw new Error('Herramienta desconocida: ' + name);
      const bad = checkInput(t.input, args ?? {});
      if (bad) throw new Error(bad);
      if (t.allow && !allowed(t.allow)) throw new Error(DENIED[t.allow]);
      try {
        const r = await (args?.dry_run === true && SANDBOX.has(name) ? tryOut(name, args, ctx) : RUN[name](args ?? {}, ctx));
        if (r && typeof r === 'object' && Array.isArray(r.images)) return { text: short(r.text), images: r.images.map((x) => new Uint8Array(x)) };
        return { text: short(typeof r === 'string' ? r : JSON.stringify(r, null, 1)), images: [] };
      } catch (e) { throw P.friendly(e); }
    },
  };
}

// ---------- Imágenes para enseñar ----------
function crop(img, [a, b0, c, d]) {
  const f = (v, m) => Math.round(Math.max(0, Math.min(1, +v || 0)) * m), x0 = f(a, img.width), y0 = f(b0, img.height), w = Math.max(1, f(c, img.width) - x0), h = Math.max(1, f(d, img.height) - y0);
  if (w === img.width && h === img.height) return img;
  const o = newImage(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o.data.set(getPx(img, Math.min(img.width - 1, x0 + x), Math.min(img.height - 1, y0 + y)), (y * w + x) * 4);
  return o;
}
/** Amplía sin suavizar, sobre un fondo a cuadros, para distinguir cada píxel. */
function zoom(img, max = 512) {
  const m = Math.max(img.width, img.height), k = m <= max ? Math.max(1, Math.floor(max / m)) : max / m, w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k)), top = resizeImage(img, w, h);
  return encodePng(onGrid(top));
}
function onGrid(img) { const o = newImage(img.width, img.height); for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) { const v = ((x >> 3) + (y >> 3)) & 1 ? 70 : 90; o.data.set([v, v, v, 255], (y * img.width + x) * 4); blendPx(o, x, y, getPx(img, x, y)); } return o; }
function sideBySide(a, b) {
  const H = 512, fit = (img) => { const k = Math.min(H / img.width, H / img.height); return resizeImage(img, Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k))); }, o = onGrid(newImage(H * 2, H));
  for (const [i, q] of [fit(a), fit(b)].entries()) { const dx = i * H + ((H - q.width) >> 1), dy = (H - q.height) >> 1; for (let y = 0; y < q.height; y++) for (let x = 0; x < q.width; x++) blendPx(o, x + dx, y + dy, getPx(q, x, y)); }
  return o;
}
