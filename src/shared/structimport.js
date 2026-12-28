/** Construcciones de Java (.nbt, .schem y .litematic) convertidas en una estructura de Bedrock, con un informe de lo que cambia. */
import { T, Structure, readNbt } from './nbt.js';
import { get } from './structblock.js';
import { StructEditor } from './structops.js';
import { fromJava, colorOf, JAVA_ENTITY } from './javablocks.js';

const MAXN = 2e7, short = (n) => String(n).replace(/^minecraft:/, '');
const nums = (v) => (v?.items ? [...v.items] : v ? [...v] : []);
/** «minecraft:oak_stairs[facing=north]» a nombre y propiedades. */
function spec(s) { const m = /^([^[]+)(?:\[(.*)\])?$/.exec(String(s)); return { name: m?.[1] ?? 'minecraft:air', props: Object.fromEntries((m?.[2] ?? '').split(',').filter(Boolean).map((x) => x.split('='))) }; }
const state = (m) => ({ name: String(get(m, 'Name') ?? 'minecraft:air'), props: Object.fromEntries([...(get(m, 'Properties') ?? new Map())].map(([k, v]) => [k, String(v.v)])) });
const size3 = (s) => { if (s.length !== 3 || s.some((v) => !Number.isInteger(v) || v < 1) || s[0] * s[1] * s[2] > MAXN || Math.max(...s) > 512) throw new Error(`La construcción mide ${s.join(' × ')}: cada lado puede tener de 1 a 512 bloques`); return s; };

/** Cada lector devuelve { size, palette, cell(x,y,z) → índice o -1, tiles: [{at, nbt}], entities: [{at, id, nbt}] }. */
function vanilla(root) {
  const size = size3(nums(get(root, 'size'))), pal = get(root, 'palette')?.items ?? get(root, 'palettes')?.items?.[0]?.items;
  if (!pal) throw new Error('El archivo .nbt no tiene lista de bloques');
  const a = new Int32Array(size[0] * size[1] * size[2]).fill(-1), at = ([x, y, z]) => (x * size[1] + y) * size[2] + z, tiles = [];
  for (const b of get(root, 'blocks')?.items ?? []) { const p = nums(get(b, 'pos')), q = get(b, 'nbt'); if (p.length !== 3 || p.some((v, i) => v < 0 || v >= size[i])) continue; a[at(p)] = get(b, 'state') ?? -1; if (q) tiles.push({ at: p, nbt: q }); }
  return { size, palette: pal.map(state), cell: (...p) => a[at(p)], tiles, entities: (get(root, 'entities')?.items ?? []).map((e) => ({ at: nums(get(e, 'pos')), nbt: get(e, 'nbt') })) };
}
function sponge(root) {
  const r = get(root, 'Schematic') ?? root, box = get(r, 'Blocks') ?? r, u = (k) => (get(r, k) ?? 0) & 0xffff, size = size3([u('Width'), u('Height'), u('Length')]);
  const pal = get(box, 'Palette'), data = get(box, 'Data') ?? get(box, 'BlockData');
  if (!pal || !data) throw new Error('El archivo .schem no tiene bloques');
  const palette = []; for (const [k, v] of pal) palette[v.v] = spec(k);
  const n = size[0] * size[1] * size[2], a = new Int32Array(n).fill(-1);
  for (let i = 0, p = 0; i < n && p < data.length; i++) { let v = 0, s = 0, b; do { b = data[p++]; v |= (b & 127) << s; s += 7; } while (b & 128 && p < data.length && s < 35); a[i] = v; }
  const tile = (t) => { const d = get(t, 'Data'); return { at: nums(get(t, 'Pos')), nbt: d instanceof Map ? new Map([['id', t.get('Id')], ...d]) : new Map([['id', t.get('Id')], ...t]) }; };
  const o = nums(get(r, 'Offset')), ents = get(r, 'Entities')?.items ?? [];
  return { size, palette, cell: (x, y, z) => a[(y * size[2] + z) * size[0] + x], tiles: (get(box, 'BlockEntities') ?? get(r, 'TileEntities'))?.items.map(tile) ?? [], entities: ents.map((e) => { const p = nums(get(e, 'Pos')), rel = p.every((v, i) => v >= -1 && v <= size[i] + 1); return { at: rel ? p : p.map((v, i) => v - (o[i] ?? 0)), id: get(e, 'Id'), nbt: get(e, 'Data') ?? e }; }) };
}
function litematic(root) {
  const regs = [...(get(root, 'Regions') ?? [])].map(([name, r]) => {
    const v = (k) => ['x', 'y', 'z'].map((q) => get(get(r.v, k), q) ?? 0), s = v('Size'), p = v('Position'), size = s.map(Math.abs);
    return { name, size, lo: p.map((q, i) => q + (s[i] < 0 ? s[i] + 1 : 0)), pal: (get(r.v, 'BlockStatePalette')?.items ?? []).map(state), bits: get(r.v, 'BlockStates'), r: r.v };
  }).filter((g) => g.pal.length && g.bits);
  if (!regs.length) throw new Error('El archivo .litematic no tiene ninguna zona con bloques');
  const lo = [0, 1, 2].map((i) => Math.min(...regs.map((g) => g.lo[i]))), size = size3([0, 1, 2].map((i) => Math.max(...regs.map((g) => g.lo[i] + g.size[i])) - lo[i])), a = new Int32Array(size[0] * size[1] * size[2]).fill(-1), palette = [], tiles = [], entities = [];
  for (const g of regs) {
    const base = palette.length, w = Math.max(2, 32 - Math.clz32(g.pal.length - 1)), off = g.lo.map((v, i) => v - lo[i]), words = new Uint32Array(g.bits.length * 2), [sx, sy, sz] = g.size;
    palette.push(...g.pal);
    g.bits.forEach((v, i) => { words[i * 2] = Number(v & 0xffffffffn); words[i * 2 + 1] = Number((v >> 32n) & 0xffffffffn); });
    if (words.length * 32 < sx * sy * sz * w) throw new Error(`La zona «${g.name}» está incompleta`);
    let bit = 0; const mask = 2 ** w - 1;
    for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++, bit += w) {
      const i = bit >>> 5, s = bit & 31; let v = words[i] >>> s; if (s + w > 32) v |= words[i + 1] << (32 - s); v = (v & mask) >>> 0;
      // Donde dos zonas se pisan, el aire de una no borra lo de la otra
      const at = ((x + off[0]) * size[1] + y + off[1]) * size[2] + z + off[2], air = /(^|:)(air|cave_air|void_air)$/.test(g.pal[v]?.name ?? ''); if (v < g.pal.length && !(air && a[at] >= 0)) a[at] = base + v;
    }
    for (const t of get(g.r, 'TileEntities')?.items ?? []) tiles.push({ at: ['x', 'y', 'z'].map((k, i) => (get(t, k) ?? 0) + off[i]), nbt: t });
    for (const e of get(g.r, 'Entities')?.items ?? []) entities.push({ at: nums(get(e, 'Pos')).map((v, i) => v + off[i]), nbt: e });
  }
  return { size, palette, cell: (x, y, z) => a[(x * size[1] + y) * size[2] + z], tiles, entities };
}
/** Lee el archivo, ya descomprimido. */
export function readJava(bytes, ext) {
  const { root } = readNbt(bytes, { big: true });
  if (ext === 'litematic' || root.has('Regions')) return litematic(root);
  if (ext === 'schem' || root.has('Schematic') || root.has('BlockData')) return sponge(root);
  if (root.has('Blocks') && root.has('Data')) throw new Error('Es un .schematic antiguo, con bloques por número. Ábrelo en Java con una versión reciente de WorldEdit y guárdalo como .schem');
  if (!root.has('size')) throw new Error('El archivo no es una construcción de Java que se pueda leer');
  return vanilla(root);
}

/** Texto visible de un componente de Java: JSON o NBT. */
function plain(v) {
  if (v instanceof Map) return String(get(v, 'text') ?? '') + nums(get(v, 'extra')).map(plain).join('');
  if (v && typeof v === 'object' && !Array.isArray(v)) return String(v.text ?? (v.translate ? v.translate : '')) + (v.extra ?? []).map(plain).join('');
  if (Array.isArray(v)) return v.map(plain).join('');
  const s = String(v ?? '');
  if (/^\s*["{[]/.test(s)) try { return plain(JSON.parse(s)); } catch { /* texto normal */ }
  return s === 'null' ? '' : s;
}
const lines = (t) => nums(get(t, 'messages')).map(plain).join('\n').replace(/\n+$/, '');
const table = (id) => `loot_tables/${short(id)}.json`;

/** Convierte lo que guarda un bloque de Java en operaciones de set_block_data. lost: lo que no se pudo pasar. */
function tileOps(t, block, known, lost) {
  const n = t.nbt, id = short(get(n, 'id') ?? ''), name = short(block.name), out = {};
  const item = (i) => { const q = 'minecraft:' + short(get(i, 'id') ?? ''); if (known && !known.item(q)) { lost.add(`ítem ${short(q)}`); return null; } if (get(i, 'tag') || get(i, 'components')) lost.add('encantamientos y nombres de los ítems guardados'); return { item: q, count: Math.max(1, Math.min(64, get(i, 'count') ?? get(i, 'Count') ?? 1)), slot: get(i, 'Slot') ?? undefined }; };
  if (/chest|barrel|shulker_box|dispenser|dropper|hopper/.test(name) && !/ender/.test(name)) {
    const l = get(n, 'LootTable');
    if (l) { const p = table(l); if (!known || known.loot(p)) out.loot_table = p; else lost.add(`botín ${l}`); } else { const l2 = nums(get(n, 'Items')).map(item).filter(Boolean); if (l2.length) out.items = l2; }
  } else if (/sign$/.test(name)) {
    const f = get(n, 'front_text'), b = get(n, 'back_text');
    out.text = f ? lines(f) : [1, 2, 3, 4].map((i) => plain(get(n, 'Text' + i))).join('\n').replace(/\n+$/, '');
    if (b && lines(b)) out.back_text = lines(b);
  } else if (name === 'mob_spawner') {
    const e = get(get(get(n, 'SpawnData'), 'entity') ?? get(n, 'SpawnData'), 'id'), q = e && bedrockEntity(e);
    if (q && (!known || known.entity(q))) out.spawner = { entity: q, spawn_range: get(n, 'SpawnRange') ?? 4, player_range: get(n, 'RequiredPlayerRange') ?? 16, count: get(n, 'SpawnCount') ?? 4 }; else if (e) lost.add(`criatura del generador ${short(e)}`);
  } else if (name === 'jigsaw') out.data = Object.fromEntries(['name', 'target', 'joint', 'final_state'].filter((k) => get(n, k) !== undefined).map((k) => [k, String(get(n, k))]).concat([['target_pool', String(get(n, 'pool') ?? 'minecraft:empty')]]));
  else if (/command_block$/.test(name)) { const c = get(n, 'Command'); if (c) { out.data = { Command: String(c) }; lost.add('los comandos se copian tal cual: la sintaxis de Java es distinta, revísalos'); } } else if (/trial_spawner|vault|beacon|lectern|chiseled_bookshelf|decorated_pot|brewing_stand|furnace|smoker|campfire|jukebox|_shelf/.test(name) && n.size > 5) lost.add(`contenido o ajustes de ${name}`);
  if (/banner$/.test(name) && nums(get(n, 'patterns') ?? get(n, 'Patterns')).length) lost.add('dibujos de los estandartes');
  if (id === 'skull' && (get(n, 'profile') || get(n, 'SkullOwner'))) lost.add('caras de las cabezas de jugador');
  return Object.keys(out).length ? out : null;
}
const bedrockEntity = (id) => 'minecraft:' + (JAVA_ENTITY[short(id)] ?? short(id));

/**
 * @param {Uint8Array} bytes archivo ya descomprimido
 * @param {{ext?:string, blocks:Map, known?:object, own?:Function, unknown?:string, entities?:boolean}} o unknown: bloque que ocupa el sitio de lo que no existe («void» lo deja sin nada)
 * @returns {{structure:Structure, report:object}}
 */
export function importJava(bytes, { ext, blocks, known = null, own, unknown = 'void', entities = true } = {}) {
  if (!blocks) throw new Error('Hacen falta los datos de Minecraft para traducir los bloques. Descárgalos en Ajustes');
  const j = readJava(bytes, ext), s = Structure.create(j.size), e = new StructEditor(s, { blocks, known, own }), [sx, sy, sz] = j.size, missing = new Map(), guess = new Map(), review = new Map(), lost = new Set(), fill = e.spec(unknown), wet = e.spec('water');
  s.layers[0].fill(-1);
  const count = (m, k) => m.set(k, (m.get(k) ?? 0) + 1), full = (b) => short(b.name) + (Object.keys(b.props).length ? `[${Object.entries(b.props).map(([k, v]) => `${k}=${v}`).join(',')}]` : '');
  const map = j.palette.map((b) => { if (!b) return null; const r = fromJava(b.name, b.props, blocks); return r.missing ? { b, r } : { b, r, p: s.paletteIndex(r.name, r.states) }; });
  let done = 0;
  for (let x = 0, i = 0; x < sx; x++) for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++, i++) {
    const c = j.cell(x, y, z), m = c < 0 ? null : map[c];
    if (!m) continue;
    if (m.r.missing) { if (/structure_void$/.test(m.b.name)) continue; const k = short(m.b.name); if (!missing.has(k)) missing.set(k, { why: m.r.missing, n: 0, at: [x, y, z] }); missing.get(k).n++; s.layers[0][i] = fill; continue; }
    if (m.r.name === 'minecraft:structure_void') continue;
    s.layers[0][i] = m.p; if (m.r.wet) s.layers[1][i] = wet;
    done++; if (m.r.guess.length) count(guess, full(m.b)); if (m.r.review) count(review, short(m.b.name));
  }
  // Datos: cofres, carteles, generadores… Uno por uno, para que un dato raro no estropee los demás
  const have = new Map(j.tiles.filter((t) => t.at.length === 3).map((t) => [t.at.join(), t]));
  const put = (at, o) => { try { e.run({ op: 'set_block_data', at, ...o }); return true; } catch (err) { lost.add(err.message.replace(/^Operación \d+ \(\w+\): /, '').replace(/\. No se ha guardado nada\.$/, '')); return false; } };
  let tiles = 0;
  for (const t of have.values()) { if (!s.inside(...t.at)) continue; const b = e.at(...t.at); if (!b) continue; const o = tileOps(t, b, known, lost); if (o && put(t.at, o)) tiles++; }
  // Color de camas y estandartes, planta de las macetas, tipo y giro de cabezas: en Bedrock van en los datos del bloque
  const extra = (at, o) => { const [x, y, z] = at, k = String(s.index(x, y, z)); if (!s.blockData || s.blockData.has(k)) return; s.blockData.set(k, { t: T.Compound, v: new Map([['block_entity_data', { t: T.Compound, v: new Map([['id', { t: T.String, v: o.id }], ['isMovable', { t: T.Byte, v: 1 }], ...at.map((v, i) => ['xyz'[i], { t: T.Int, v }]), ...o.v]) }]]) }); };
  for (let x = 0; x < sx; x++) for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) {
    const c = j.cell(x, y, z), m = c < 0 ? null : map[c]; if (!m || m.r.missing) continue;
    const n = short(m.b.name), col = colorOf(m.b.name), p = m.b.props;
    if (col >= 0 && /_bed$/.test(n)) extra([x, y, z], { id: 'Bed', v: [['color', { t: T.Byte, v: col }]] });
    else if (col >= 0) extra([x, y, z], { id: 'Banner', v: [['Base', { t: T.Int, v: 15 - col }], ['Type', { t: T.Int, v: 0 }]] });
    else if (/(skull|_head)$/.test(n) && n !== 'piston_head') extra([x, y, z], { id: 'Skull', v: [['MouthMoving', { t: T.Byte, v: 0 }], ['MouthTickCount', { t: T.Int, v: 0 }], ['Rotation', { t: T.Float, v: turnOf(p.rotation) }], ['SkullType', { t: T.Byte, v: -1 }]] });
    else if (/shulker_box$/.test(n) && p.facing) { const d = s.blockData?.get(String(s.index(x, y, z))), f = { t: T.Byte, v: ['down', 'up', 'north', 'south', 'west', 'east'].indexOf(p.facing) }; if (d) get(d.v, 'block_entity_data').set('facing', f); else extra([x, y, z], { id: 'ShulkerBox', v: [['Findable', { t: T.Byte, v: 0 }], ['Items', { t: T.List, v: { t: T.Compound, items: [] } }], ['facing', f]] }); } else if (/^potted_/.test(n)) { const plant = fromJava(n.slice(7).replace(/^(flowering_)?azalea_bush$/, '$1azalea'), {}, blocks); if (plant.missing) lost.add(`planta de la maceta ${n.slice(7)}`); else extra([x, y, z], { id: 'FlowerPot', v: [['PlantBlock', { t: T.Compound, v: new Map([['name', { t: T.String, v: plant.name }], ['states', { t: T.Compound, v: new Map(Object.entries(plant.states).map(([k, v]) => [k, typeof v === 'boolean' ? { t: T.Byte, v: +v } : typeof v === 'number' ? { t: T.Int, v } : { t: T.String, v }])) }], ['version', { t: T.Int, v: s.palette[0].version }]]) }]] }); } else if (/^(trapped_)?chest$|copper_chest$/.test(n) && p.type === 'left') {
      // Cofre doble: cada mitad apunta a la otra
      const d = { north: [1, 0], south: [-1, 0], east: [0, 1], west: [0, -1] }[p.facing], q = d && [x + d[0], y, z + d[1]];
      if (q && s.inside(...q) && e.at(...q)?.name === e.at(x, y, z)?.name) for (const [a, b, lead] of [[[x, y, z], q, 1], [q, [x, y, z], 0]]) { const k = String(s.index(...a)); if (!s.blockData.has(k)) extra(a, { id: 'Chest', v: [['Findable', { t: T.Byte, v: 0 }], ['Items', { t: T.List, v: { t: T.Compound, items: [] } }]] }); const be = get(s.blockData.get(k).v, 'block_entity_data'); be.set('pairlead', { t: T.Byte, v: lead }); be.set('pairx', { t: T.Int, v: b[0] }); be.set('pairz', { t: T.Int, v: b[2] }); }
    }
  }
  const mobs = new Map(), gone = new Map();
  if (entities) for (const q of j.entities) {
    const raw = q.id ?? get(q.nbt, 'id'); if (!raw) continue;
    const id = String(raw).startsWith('minecraft:') || !String(raw).includes(':') ? bedrockEntity(raw) : String(raw), r = nums(get(q.nbt, 'Rotation'));
    if ((known && !known.entity(id)) || q.at.length !== 3 || /item_frame|text_display|block_display|item_display|interaction|marker/.test(id)) { count(gone, short(raw)); continue; }
    try { e.run({ op: 'add_entity', id, at: q.at, yaw: (r[0] ?? 0) % 360, pitch: Math.max(-90, Math.min(90, r[1] ?? 0)), ...(get(q.nbt, 'CustomName') ? { name: plain(get(q.nbt, 'CustomName')) } : {}) }); count(mobs, short(id)); } catch { count(gone, short(raw)); }
  }
  s.nbt.root.get('structure_world_origin').v.items = new Int32Array(3);
  return { structure: s, bytes: s.toBytes(), report: { size: j.size, blocks: done, kinds: new Set(j.palette.map((b) => b?.name)).size, tiles, missing: [...missing].map(([name, m]) => ({ name, ...m })).sort((a, b) => b.n - a.n), guess: [...guess], review: [...review], lost: [...lost], entities: [...mobs], lostEntities: [...gone] } };
}
/** Giro de una cabeza en el suelo: 16 pasos en Java, grados en Bedrock. */
const turnOf = (r) => { const y = ((+r || 0) * 22.5) % 360; return y > 180 ? y - 360 : y; };

/** Informe en líneas de texto. */
export function importText(r) {
  const l = [`Tamaño ${r.size.join(' × ')}. ${r.blocks} bloques convertidos, de ${r.kinds} tipos; ${r.tiles} con contenido o texto.`];
  if (r.missing.length) l.push('Sin equivalente en Bedrock:', ...r.missing.slice(0, 40).map((m) => `- ${m.name} ×${m.n}: ${m.why} (el primero en ${m.at.join(', ')})`), ...(r.missing.length > 40 ? [`… y ${r.missing.length - 40} tipos más`] : []));
  if (r.guess.length) l.push('Orientación supuesta, revísalos: ' + r.guess.slice(0, 20).map(([k, n]) => `${k} ×${n}`).join('; '));
  if (r.review.length) l.push('Conviene mirar en el juego cómo quedan: ' + r.review.slice(0, 20).map(([k, n]) => `${k} ×${n}`).join(', '));
  if (r.lost.length) l.push('No se ha podido pasar: ' + r.lost.slice(0, 20).join('; '));
  if (r.entities.length) l.push('Entidades: ' + r.entities.map(([k, n]) => `${k} ×${n}`).join(', ') + '. Solo se conservan su sitio, su giro y su nombre');
  if (r.lostEntities.length) l.push('Entidades que no se han pasado: ' + r.lostEntities.map(([k, n]) => `${k} ×${n}`).join(', '));
  return l.join('\n');
}
