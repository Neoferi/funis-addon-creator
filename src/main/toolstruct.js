/** Herramientas de estructuras (.mcstructure): leer, editar, dibujar y revisar. */
import path from 'node:path';
import fsp from 'node:fs/promises';
import * as P from './packs.js';
import { Structure, readNbt } from '../shared/nbt.js';
import { tryJsonc } from '../shared/jsonc.js';
import { editStructure, OPS } from '../shared/structops.js';
import { structureInfo, readStructure, checkStructure, mobSpace, mobSizes } from '../shared/structview.js';
import { groupProblems, printGroups } from '../shared/report.js';
import { ownBlock } from '../shared/ownblock.js';
import { importJava, importText } from '../shared/structimport.js';
import { assemble, jigsawSources, poolPieces, joinPieces } from '../shared/jigsaw.js';
import { pieceKey } from '../shared/worldcheck.js';
import { gunzipSync } from 'node:zlib';
import { S as s, N as n, B as b, ARR as arr, OBJ as obj, OPSLIST, FROM } from './toolkit.js';

/** El paso existe solo si el terreno del mundo pone el suelo o el hueco. */
const WORLD_WAY = 'depende del terreno: por ahí la pieza lleva structure_void o casillas sin bloque, y el suelo lo pone el mundo';
const FILE = s('Ruta del .mcstructure en el BP. Ejemplo: structures/miaddon/cueva.mcstructure'), POS = (d) => arr(n('Coordenada'), d + ' [x, y, z]');
export const SHOTS = ['northeast', 'northwest', 'southeast', 'southwest', 'top', 'bottom', 'north', 'south', 'east', 'west'];
export const STRUCT_TOOLS = [
  { name: 'structure_info', description: 'Resumen de una estructura: tamaño, origen, bloques por tipo, capas, entidades y bloques con datos (cofres, vaults, generadores, carteles) con su posición. Empieza por aquí.', input: obj({ path: FILE, limit: n('Cuántos elementos detallar por lista; por defecto 40'), from: FROM }, ['path']) },
  { name: 'read_structure', description: 'Mapa en texto de una zona de una estructura, capa por capa y con leyenda de bloques y estados. Distingue aire, vacío de estructura y agua. Pide pocas capas cada vez.', input: obj({ path: FILE, from: POS('Primera esquina'), to: POS('Segunda esquina'), axis: s('Eje que se corta: y (vista desde arriba, por defecto), x o z', { enum: ['x', 'y', 'z'] }) }, ['path']) },
  { name: 'edit_structure', write: true, description: `Crea o cambia una estructura con operaciones en orden; si una falla no se guarda nada. Operaciones: ${Object.keys(OPS).join(', ')}. Todas admiten mask: {only, protect}. Lee get_guide estructura para los parámetros. dry_run dice qué cambiaría sin guardar.`, input: obj({ path: FILE, ops: OPSLIST('Operaciones en orden', 'estructura'), size: POS('Tamaño, solo al crear una nueva'), save_as: s('Guardar el resultado en otra ruta y dejar la original como está'), dry_run: b('Solo comprobar') }, ['path', 'ops']) },
  { name: 'render_structure', description: 'Fotografía una estructura. Para ver una cueva por dentro usa cut (dibuja solo esa caja) o inside. Con compare la pone al lado de otra o de su versión anterior; con ops enseña cómo quedaría sin guardar.', input: obj({ path: FILE, views: arr(s('Desde dónde se mira', { enum: SHOTS }), 'Hasta 6 vistas'), cut: obj({ from: POS('Esquina'), to: POS('Esquina') }, ['from', 'to'], 'Dibuja solo esta zona'), inside: obj({ at: POS('Dónde está la cámara'), look: POS('Hacia qué punto mira') }, ['at', 'look'], 'Vista interior desde un punto'), compare: s('Ruta de otra estructura, «previous» para la última copia guardada o «task» para como estaba antes del encargo'), ops: OPSLIST('Operaciones de edit_structure que se prueban sin guardar', 'estructura'), size: n('Píxeles por vista, de 256 a 1024') }, ['path']) },
  { name: 'check_structure', description: 'Busca fallos en una estructura: puertas y camas a medias, plantas sin apoyo, arena en el aire, bloques o estados que no existen, datos sin bloque, botines o criaturas que no existen y huecos sin salida.', input: obj({ path: FILE, severity: s('Hasta qué gravedad se detalla', { enum: ['error', 'warning', 'info'] }) }, ['path']) },
  { name: 'import_structure', write: true, description: 'Convierte una construcción de Java (.nbt, .schem o .litematic) en una estructura de Bedrock y dice qué bloques no tienen equivalente, qué se ha supuesto y qué conviene mirar. El archivo se toma de la carpeta de referencias que eligió el usuario. Sin file, lista las que hay.', input: obj({ file: s('Nombre del archivo. Ejemplo: castillo.schem'), path: s('Dónde guardarla en el BP. Ejemplo: structures/miaddon/castillo.mcstructure'), unknown: s('Bloque que ocupa el sitio de lo que no existe; por defecto void, que no deja nada'), entities: b('Pasar también las entidades; por defecto sí'), dry_run: b('Solo el informe, sin guardar') }) },
  { name: 'assemble_jigsaw', write: true, description: 'Arma un edificio jigsaw completo con sus pools y conexiones, y lo fotografía: piezas usadas, tamaño, problemas y salidas sin cerrar. El reparto depende de la semilla y no es el mismo que hará Minecraft. Sin id, lista lo que se puede armar. save_as lo guarda como una sola estructura.', input: obj({ id: s('Estructura jigsaw o pool de inicio'), seed: n('Semilla; por defecto 1'), depth: n('Profundidad máxima'), distance: n('Distancia máxima desde el centro'), views: arr(s('Desde dónde se mira', { enum: SHOTS }), 'Hasta 6 vistas'), save_as: s('Ruta .mcstructure donde guardarlo unido'), dry_run: b('Con save_as, no guarda') }) },
  { name: 'check_mob_space', description: 'Dice dónde cabe una criatura en una estructura, si cabe alrededor de cada generador y si desde ahí puede llegar a la salida. Lee su collision_box.', input: obj({ path: FILE, mob: s('Identificador de la criatura. Ejemplo: miaddon:trol'), width: n('Ancho, si no se da mob'), height: n('Alto, si no se da mob'), exit: POS('Casilla de la salida; sin ella vale cualquier borde abierto'), from: POS('Comprobar también desde esta casilla') }, ['path']) },
];

export function structRun(kit) {
  const { need, idOf, load, ext, save, absent, askUi, libs, text8 } = kit;
  let vanilla = null; // { dir, blocks, items, entities }
  async function game() {
    const { dir } = await libs();
    if (vanilla?.dir === dir) return vanilla;
    const read = async (k) => tryJsonc(await fsp.readFile(path.join(dir, `vanilla/metadata/vanilladata_modules/mojang-${k}.json`), 'utf8').catch(() => '')), [bl, it, en] = await Promise.all(['blocks', 'items', 'entities'].map(read)), names = (j) => (j?.data_items ? new Set(j.data_items.map((x) => x.name)) : null);
    const vals = new Map((bl?.block_properties ?? []).map((p) => [p.name, p.values.map((v) => v.value)]));
    vanilla = { dir, blocks: bl?.data_items ? new Map(bl.data_items.map((x) => [x.name, Object.fromEntries((x.properties ?? []).map((p) => [p.name, vals.get(p.name) ?? []]))])) : null, items: names(it), entities: names(en) };
    return vanilla;
  }
  /** Qué existe en el juego y en el addon. */
  async function world() {
    const g = await game(), c = need(), l = await askUi('names', { lists: ['entity', 'item', 'block', 'lootTable'] }, 30000), blocks = g.blocks && new Map(g.blocks), open = new Map(), has = (k) => new Set(l[k].map((x) => x[0])), [en, it, lt] = ['entity', 'item', 'lootTable'].map(has);
    await Promise.all(l.block.filter(([, id]) => id === c.bp).map(async ([, id, rel]) => { const o = ownBlock(tryJsonc(text8(await load(id, rel).catch(() => ({ data: [] }))))); if (!o.id) return; blocks?.set(o.id, o.states); open.set(o.id, o.open); }));
    const known = { entity: (i) => en.has(i) || !g.entities || g.entities.has(i), item: (i) => it.has(i) || blocks?.has(i) || !g.items || g.items.has(i), loot: (p) => lt.has(p) || [...lt].some((x) => x.toLowerCase() === p.toLowerCase()) };
    return { blocks, known, own: (x) => open.get(x), where: new Map(l.entity.map(([id, ...f]) => [id, f])) };
  }
  const open = async (rel) => { const id = idOf('BP'), old = await load(id, ext(rel, /\.mcstructure$/i, '.mcstructure')); let st; try { st = new Structure(readNbt(old.data)); } catch (e) { throw new Error(`«${rel}» no se puede leer como estructura: ${e.message}`); } return { id, old, st }; };
  const joined = async (ops) => new Map(await Promise.all([...new Set(ops.filter((o) => o?.op === 'join').map((o) => String(o.path)))].map(async (p) => [p, (await open(p)).st])));
  const list = (l) => groupProblems(l.map((x) => ({ file: x.at ? x.at.join(', ') : 'toda', line: 0, severity: x.level, message: x.message })), { level: 'info' });
  const fresh = (after, before) => { const had = new Map(); for (const x of before) had.set(x.message, (had.get(x.message) ?? 0) + 1); return after.filter((x) => { const k = had.get(x.message) ?? 0; if (k) had.set(x.message, k - 1); return !k; }); };
  const where = (l) => { const g = Map.groupBy(l, (x) => x.message); return [...g].slice(0, 12).map(([m, q]) => `- ${m}${q.length > 1 ? ` (×${q.length})` : ''}: ${q.filter((x) => x.at).slice(0, 4).map((x) => x.at.join(',')).join(' · ')}${q.length > 4 ? '…' : ''}`).join('\n') + (g.size > 12 ? `\n… y ${g.size - 12} más` : ''); };
  async function apply(a) {
    const w = await world(), f = a.path && await open(a.path).catch(absent);
    if (!f && !a.size) throw new Error(`No existe «${a.path}». Para crearla indica size: [ancho, alto, largo]`);
    if (f && a.size) throw new Error('Esa estructura ya existe. Para cambiar su tamaño usa la operación resize');
    const r = editStructure(f?.old.data ?? null, a.ops, { ...w, size: a.size, files: await joined(a.ops) });
    return { w, f, r };
  }

  const JAVA = /\.(nbt|schem|schematic|litematic)$/i;
  return {
    async import_structure(a, ctx) {
      if (!a.file) { const l = await kit.refFiles(JAVA); return l.length ? l.join('\n') : 'La carpeta de referencias no tiene ningún .nbt, .schem ni .litematic.'; }
      const to = a.path && ext(a.path, /\.mcstructure$/i, '.mcstructure'), id = idOf('BP');
      if (!a.dry_run) { if (!to || !/^structures\//i.test(to)) throw new Error('Indica path dentro de structures/. Ejemplo: structures/miaddon/castillo.mcstructure'); if (await load(id, to).catch(absent)) throw new Error(`Ya existe «${to}». Elige otro nombre`); }
      const raw = await kit.refFile(a.file, JAVA, 64 * 1024 * 1024);
      let data = raw; if (raw[0] === 31 && raw[1] === 139) try { data = gunzipSync(raw, { maxOutputLength: 512 * 1024 * 1024 }); } catch { throw new Error('El archivo está dañado o es demasiado grande al descomprimirlo'); }
      const w = await world(), r = importJava(new Uint8Array(data), { ext: a.file.split('.').pop().toLowerCase(), blocks: w.blocks, known: w.known, own: w.own, unknown: a.unknown ?? 'void', entities: a.entities !== false });
      if (!a.dry_run) await save(ctx, id, to, Buffer.from(r.bytes), null);
      return `${a.dry_run ? 'Prueba: no se ha guardado nada.' : `Guardado: ${to}.`}\n${importText(r.report)}`;
    },
    async assemble_jigsaw(a, ctx) {
      const id = idOf('BP'), all = kit.files(id), docs = (await Promise.all(all.filter((f) => /^worldgen\/(template_pools|structures)\/.+\.json$/i.test(f)).map(async (rel) => tryJsonc(text8(await load(id, rel)))))).filter(Boolean), src = jigsawSources(docs);
      if (!a.id) return src.opts.length ? src.opts.map((o) => `${o.id}${o.pool ? ' (pool)' : ` (empieza en ${o.start})`}`).join('\n') : 'Este addon no tiene pools ni estructuras jigsaw.';
      const o = src.opts.find((x) => x.id === a.id); if (!o) throw new Error(`No existe «${a.id}». Sin id verás la lista`);
      const to = a.save_as && ext(a.save_as, /\.mcstructure$/i, '.mcstructure');
      if (to) { if (!/^structures\//i.test(to)) throw new Error('Las estructuras van dentro de la carpeta structures/ del BP'); if (await load(id, to).catch(absent)) throw new Error(`Ya existe «${to}». Elige otro nombre`); }
      const at = new Map(all.filter((f) => /^structures\/.+\.mcstructure$/i.test(f)).map((f) => [pieceKey(f), f])), files = new Map(await Promise.all(poolPieces(src.pools).filter((k) => at.has(k)).map(async (k) => [k, (await open(at.get(k))).st])));
      const r = assemble({ start: o.start, startName: o.startName, depth: a.depth ?? o.depth ?? 7, distance: a.distance ?? o.far ?? 80, seed: Math.round(a.seed ?? 1), pools: src.pools, piece: (k) => files.get(k) ?? null });
      const by = [...Map.groupBy(r.placed, (p) => p.key)].sort((x, y) => y[1].length - x[1].length), L = [`${r.placed.length} piezas, ${r.placed.length ? r.hi.map((v, i) => v - r.lo[i] + 1).join(' × ') : 'vacío'}.`, ...by.slice(0, 40).map(([k, l]) => `- ${k} ×${l.length}`)];
      if (r.problems.length) L.push('Problemas:', ...r.problems.slice(0, 20).map((x) => '- ' + x));
      L.push(r.open.length ? `Salidas sin cerrar: ${r.open.length}. ${r.open.slice(0, 8).map((x) => `${x.at.join(',')} (${x.pool}: ${x.why})`).join('; ')}` : 'Todas las salidas con pool quedan cerradas.', ...(r.loose?.length ? [`Conectores sin usar y sin pool: ${r.loose.length} (${r.loose.slice(0, 8).map((x) => x.join(',')).join('; ')}). Ahí no se coloca nada: si son puertas, quedarán abiertas. Ponles un target_pool.`] : []), 'No cuenta el terreno ni los procesadores, y Minecraft hará otro reparto con la misma semilla.');
      if (!r.placed.length) return L.join('\n');
      const whole = joinPieces(r, files).toBytes(); let images = [];
      if (to && !a.dry_run) { await save(ctx, id, to, Buffer.from(whole), null); L.unshift(`Guardado: ${to}.`); }
      if (ctx.vision) { images = [(await askUi('structshot', { list: [{ data: whole, label: '' }], views: a.views?.length ? a.views.slice(0, 6) : ['southeast', 'northwest'], cut: null, inside: null, size: 512 }, 90000)).data]; }
      return { text: L.join('\n'), images };
    },
    async structure_info(a) { return structureInfo((await open(a.path)).st, { limit: Math.max(1, Math.min(400, Math.round(a.limit ?? 40))), from: Math.max(0, Math.round(a.from ?? 0)) }); },
    async read_structure(a) { return readStructure((await open(a.path)).st, a); },
    async edit_structure(a, ctx) {
      const { w, f, r } = await apply(a), id = idOf('BP'), to = a.save_as ? ext(a.save_as, /\.mcstructure$/i, '.mcstructure') : a.path;
      if (!/^structures\//i.test(to)) throw new Error('Las estructuras van dentro de la carpeta structures/ del BP');
      const bad = fresh(checkStructure(r.structure, w), f ? checkStructure(f.st, w) : []).filter((x) => x.level !== 'info' || /salida/.test(x.message));
      const old = a.save_as ? await load(id, to).catch(absent) : f?.old ?? null;
      if (a.save_as && old) throw new Error(`Ya existe «${to}». Elige otro nombre`);
      const same = old && Buffer.compare(Buffer.from(old.data), Buffer.from(r.bytes)) === 0;
      if (!a.dry_run && !same) await save(ctx, id, to, Buffer.from(r.bytes), old);
      return [a.dry_run ? `Prueba: no se ha guardado nada en «${to}».` : same ? 'Las operaciones no cambian nada: el archivo sigue igual.' : `Guardado: ${to}, ${r.structure.size.join(' × ')}.`, ...r.log.map((x) => '- ' + x), ...r.notes.map((x) => 'Nota: ' + x), bad.length ? `Problemas nuevos:\n${where(bad)}` : 'Sin problemas nuevos.'].join('\n');
    },
    async render_structure(a, ctx) {
      if (!ctx.vision) throw new Error('El modelo de IA no ve imágenes: usa read_structure, que da el mapa en texto');
      const f = await open(a.path).catch((e) => { if (a.ops && a.size) return null; throw e; }), list = [];
      if (a.ops) { list.push({ data: f.old.data, label: 'Ahora' }, { data: (await apply({ path: a.path, ops: a.ops })).r.bytes, label: 'Con los cambios' }); } else list.push({ data: f.old.data, label: a.compare ? 'Ahora' : '' });
      if (a.compare === 'previous') { const h = await P.history(f.id, kit.real(f.id, a.path)); if (!h.length) throw new Error('No hay copias anteriores de esta estructura'); list.unshift({ data: await P.historyRead(f.id, kit.real(f.id, a.path), h[0].time), label: 'Antes' }); } else if (a.compare === 'task') { const was = kit.oldOf(await kit.pastOf('task'), f.id, a.path); if (!was) throw new Error('El encargo no ha tocado esta estructura'); if (!was.data) throw new Error('Antes del encargo no existía esta estructura'); list.unshift({ data: was.data, label: 'Antes' }); } else if (a.compare) list.push({ data: (await open(a.compare)).old.data, label: path.posix.basename(a.compare) });
      const png = await askUi('structshot', { list, views: a.inside ? [] : a.views?.length ? a.views.slice(0, 6) : ['southeast', 'northwest'], cut: a.cut ?? null, inside: a.inside ?? null, size: Math.max(256, Math.min(1024, Math.round(a.size ?? 512))) }, 90000);
      ctx.onRender?.(a.path);
      return { text: `${a.inside ? 'Vista interior' : `Vistas desde: ${(a.views?.length ? a.views.slice(0, 6) : ['southeast', 'northwest']).join(', ')}`}${list.length > 1 ? `. En filas: ${list.map((x) => x.label).join(', ')}` : ''}. Las cajas de color son entidades. La luz es uniforme: no es la del juego.${png.notes?.length ? ' ' + png.notes.slice(0, 5).join(' ') : ''}`, images: [png.data] };
    },
    async check_structure(a) {
      const { st } = await open(a.path), l = checkStructure(st, await world()), level = a.severity ?? 'info';
      return l.length ? printGroups(list(l), { level, places: 6 }) : 'Sin problemas.';
    },
    async check_mob_space(a) {
      const { st } = await open(a.path), w = await world(), sizes = [];
      if (a.mob) {
        const id = a.mob.includes(':') ? a.mob : 'minecraft:' + a.mob, f = w.where.get(id);
        if (!f?.length) throw new Error(`No se encontró la entidad «${id}». Indica width y height`);
        sizes.push(...mobSizes(tryJsonc(f[0].startsWith('vanilla') ? await fsp.readFile(path.join((await libs()).dir, 'vanilla/behavior_pack', f[1]), 'utf8') : text8(await load(f[0], f[1])))));
      } else { if (!(a.width > 0 && a.height > 0)) throw new Error('Indica mob, o width y height'); sizes.push({ name: '', width: a.width, height: a.height }); }
      const pos = (v, k) => { if (v && (v.length !== 3 || !v.every(Number.isInteger))) throw new Error(`«${k}» debe ser [x, y, z] con números enteros`); return v ?? null; };
      return sizes.slice(0, 6).map((q) => {
        const r = mobSpace(st, { width: q.width, height: q.height, own: w.own, exit: pos(a.exit, 'exit'), from: pos(a.from, 'from') });
        const L = [`${a.mob ?? 'Criatura'}${q.name ? `, grupo «${q.name}»` : ''}: ${q.width} × ${q.height}${q.guess ? ' (no tiene collision_box; se usa la medida normal)' : ''}. Necesita ${r.w} de ancho y ${r.h} de alto libres.`, `Cabe en ${r.cells} posiciones, de ${r.area} casillas de suelo libres.`];
        if (r.best) L.push(`La zona más amplia tiene ${r.best.n} posiciones, empieza en ${r.best.at.join(', ')} y ${r.best.exit ? 'llega a la salida' : r.best.maybe ? WORLD_WAY : 'no llega a ninguna salida'}.`);
        for (const x of r.spawners) L.push(`- ${x.kind} en ${x.at.join(', ')} (genera ${x.mobs.join(', ') || 'nada'}, a ${x.range} bloques): ${x.spots ? `cabe en ${x.spots} posiciones y ${x.exit ? `puede salir por ${x.exit.join(', ')}` : x.maybe ? WORLD_WAY : 'no hay paso hasta la salida'}` : 'NO cabe a su alrededor: no aparecerá'}`);
        if (r.point) L.push(`Desde ${a.from.join(', ')}: ${r.point.fits ? `cabe y ${r.point.exit ? 'llega a la salida' : r.point.maybe ? WORLD_WAY : 'no hay paso hasta la salida'}` : 'no cabe'}.`);
        return L.join('\n');
      }).join('\n\n');
    },
  };
}
