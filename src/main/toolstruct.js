/** Herramientas de estructuras (.mcstructure): leer, editar, dibujar y revisar. */
import path from 'node:path';
import fsp from 'node:fs/promises';
import * as P from './packs.js';
import { Structure, readNbt } from '../shared/nbt.js';
import { tryJsonc } from '../shared/jsonc.js';
import { editStructure, OPS } from '../shared/structops.js';
import { structureInfo, readStructure, checkStructure, mobSpace } from '../shared/structview.js';
import { groupProblems, printGroups } from '../shared/report.js';
import { S as s, N as n, B as b, ARR as arr, OBJ as obj, OPSLIST } from './toolkit.js';

const FILE = s('Ruta del .mcstructure en el BP. Ejemplo: structures/miaddon/cueva.mcstructure'), POS = (d) => arr(n('Coordenada'), d + ' [x, y, z]');
export const SHOTS = ['northeast', 'northwest', 'southeast', 'southwest', 'top', 'bottom', 'north', 'south', 'east', 'west'];
export const STRUCT_TOOLS = [
  { name: 'structure_info', description: 'Resumen de una estructura: tamaño, origen, bloques por tipo, capas, entidades y bloques con datos (cofres, vaults, generadores, carteles) con su posición. Empieza por aquí.', input: obj({ path: FILE, limit: n('Cuántos elementos detallar por lista; por defecto 40') }, ['path']) },
  { name: 'read_structure', description: 'Mapa en texto de una zona de una estructura, capa por capa y con leyenda de bloques y estados. Distingue aire, vacío de estructura y agua. Pide pocas capas cada vez.', input: obj({ path: FILE, from: POS('Primera esquina'), to: POS('Segunda esquina'), axis: s('Eje que se corta: y (vista desde arriba, por defecto), x o z', { enum: ['x', 'y', 'z'] }) }, ['path']) },
  { name: 'edit_structure', write: true, description: `Crea o cambia una estructura con operaciones en orden; si una falla no se guarda nada. Operaciones: ${Object.keys(OPS).join(', ')}. Todas admiten mask: {only, protect}. Lee get_guide estructura para los parámetros. dry_run dice qué cambiaría sin guardar.`, input: obj({ path: FILE, ops: OPSLIST('Operaciones en orden'), size: POS('Tamaño, solo al crear una nueva'), save_as: s('Guardar el resultado en otra ruta y dejar la original como está'), dry_run: b('Solo comprobar') }, ['path', 'ops']) },
  { name: 'render_structure', description: 'Fotografía una estructura. Para ver una cueva por dentro usa cut (dibuja solo esa caja) o inside. Con compare la pone al lado de otra o de su versión anterior; con ops enseña cómo quedaría sin guardar.', input: obj({ path: FILE, views: arr(s('Desde dónde se mira', { enum: SHOTS }), 'Hasta 6 vistas'), cut: obj({ from: POS('Esquina'), to: POS('Esquina') }, ['from', 'to'], 'Dibuja solo esta zona'), inside: obj({ at: POS('Dónde está la cámara'), look: POS('Hacia qué punto mira') }, ['at', 'look'], 'Vista interior desde un punto'), compare: s('Ruta de otra estructura, o «previous» para la última copia guardada'), ops: OPSLIST('Operaciones de edit_structure que se prueban sin guardar'), size: n('Píxeles por vista, de 256 a 1024') }, ['path']) },
  { name: 'check_structure', description: 'Busca fallos en una estructura: puertas y camas a medias, plantas sin apoyo, arena en el aire, bloques o estados que no existen, datos sin bloque, botines o criaturas que no existen y huecos sin salida.', input: obj({ path: FILE, severity: s('Hasta qué gravedad se detalla', { enum: ['error', 'warning', 'info'] }) }, ['path']) },
  { name: 'check_mob_space', description: 'Dice dónde cabe una criatura en una estructura, si cabe alrededor de cada generador y si desde ahí puede llegar a la salida. Lee su collision_box.', input: obj({ path: FILE, mob: s('Identificador de la criatura. Ejemplo: miaddon:trol'), width: n('Ancho, si no se da mob'), height: n('Alto, si no se da mob'), exit: POS('Casilla de la salida; sin ella vale cualquier borde abierto'), from: POS('Comprobar también desde esta casilla') }, ['path']) },
];

/** Estados que añade un bloque del addon con sus «traits». */
const TRAITS = { 'minecraft:cardinal_direction': ['south', 'north', 'east', 'west'], 'minecraft:facing_direction': ['down', 'up', 'north', 'south', 'west', 'east'], 'minecraft:block_face': ['down', 'up', 'north', 'south', 'west', 'east'], 'minecraft:vertical_half': ['bottom', 'top'], 'minecraft:corner_and_cardinal_direction': [] };
export function ownBlock(j) {
  const d = j?.['minecraft:block']?.description ?? {}, st = {}, c = j?.['minecraft:block']?.components ?? {};
  for (const [k, v] of Object.entries({ ...d.properties, ...d.states })) st[k] = Array.isArray(v) ? v : Number.isInteger(v?.values?.min) && Number.isInteger(v.values.max) ? Array.from({ length: Math.min(256, v.values.max - v.values.min + 1) }, (_, i) => v.values.min + i) : [];
  for (const t of Object.values(d.traits ?? {})) for (const k of t?.enabled_states ?? []) { if (k === 'minecraft:cardinal_connections') for (const q of ['north', 'east', 'south', 'west']) st['minecraft:connection_' + q] = [false, true]; else if (TRAITS[k]) st[k] = TRAITS[k]; }
  for (const k of Object.keys(st)) if (!st[k].length) delete st[k];
  return { id: d.identifier, states: st, open: c['minecraft:collision_box'] === false };
}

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

  return {
    async structure_info(a) { return structureInfo((await open(a.path)).st, { limit: Math.max(1, Math.min(400, Math.round(a.limit ?? 40))) }); },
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
      if (a.compare === 'previous') { const h = await P.history(f.id, kit.real(f.id, a.path)); if (!h.length) throw new Error('No hay copias anteriores de esta estructura'); list.unshift({ data: await P.historyRead(f.id, kit.real(f.id, a.path), h[0].time), label: 'Antes' }); } else if (a.compare) list.push({ data: (await open(a.compare)).old.data, label: path.posix.basename(a.compare) });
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
        const j = tryJsonc(f[0].startsWith('vanilla') ? await fsp.readFile(path.join((await libs()).dir, 'vanilla/behavior_pack', f[1]), 'utf8') : text8(await load(f[0], f[1])))?.['minecraft:entity'] ?? {}, seen = new Set(), base = j.components?.['minecraft:collision_box'], scale = +j.components?.['minecraft:scale']?.value || 1;
        for (const [name, c] of [['', j.components], ...Object.entries(j.component_groups ?? {})]) { const q = c?.['minecraft:collision_box'], k = +c?.['minecraft:scale']?.value || (name ? null : scale); if (!q && !(name && k)) continue; const box = q ?? base ?? {}, width = +((box.width ?? 0.6) * (k ?? scale)).toFixed(3), height = +((box.height ?? 1.8) * (k ?? scale)).toFixed(3), key = width + 'x' + height; if (!seen.has(key)) { seen.add(key); sizes.push({ name, width, height }); } }
        if (!sizes.length) sizes.push({ name: '', width: 0.6, height: 1.8, guess: true });
      } else { if (!(a.width > 0 && a.height > 0)) throw new Error('Indica mob, o width y height'); sizes.push({ name: '', width: a.width, height: a.height }); }
      const pos = (v, k) => { if (v && (v.length !== 3 || !v.every(Number.isInteger))) throw new Error(`«${k}» debe ser [x, y, z] con números enteros`); return v ?? null; };
      return sizes.slice(0, 6).map((q) => {
        const r = mobSpace(st, { width: q.width, height: q.height, own: w.own, exit: pos(a.exit, 'exit'), from: pos(a.from, 'from') });
        const L = [`${a.mob ?? 'Criatura'}${q.name ? `, grupo «${q.name}»` : ''}: ${q.width} × ${q.height}${q.guess ? ' (no tiene collision_box; se usa la medida normal)' : ''}. Necesita ${r.w} de ancho y ${r.h} de alto libres.`, `Cabe en ${r.cells} posiciones, de ${r.area} casillas de suelo libres.`];
        if (r.best) L.push(`La zona más amplia tiene ${r.best.n} posiciones, empieza en ${r.best.at.join(', ')} y ${r.best.exit ? 'llega a la salida' : 'no llega a ninguna salida'}.`);
        for (const x of r.spawners) L.push(`- ${x.kind} en ${x.at.join(', ')} (genera ${x.mobs.join(', ') || 'nada'}, a ${x.range} bloques): ${x.spots ? `cabe en ${x.spots} posiciones y ${x.exit ? `puede salir por ${x.exit.join(', ')}` : 'no puede llegar a la salida'}` : 'NO cabe a su alrededor: no aparecerá'}`);
        if (r.point) L.push(`Desde ${a.from.join(', ')}: ${r.point.fits ? `cabe y ${r.point.exit ? 'llega a la salida' : 'no llega a la salida'}` : 'no cabe'}.`);
        return L.join('\n');
      }).join('\n\n');
    },
  };
}
