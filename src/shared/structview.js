/** Lectura y revisión de estructuras: resumen, mapa en texto, fallos y espacio para las criaturas. */
import { AIR, get, label, passable, fullBlock, isWater, tooWide } from './structblock.js';
import { localPos } from './structops.js';

const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const short = (n) => String(n ?? '').replace(/^minecraft:/, '');
const one = (v) => String(v ?? '').replace(/\s*\n\s*/g, ' / ').slice(0, 80);
/** Recorre los bloques con datos. */
export function* dataBlocks(s) {
  const [, sy, sz] = s.size;
  for (const [k, d] of s.blockData ?? []) { const i = +k, z = i % sz, y = Math.floor(i / sz) % sy, x = Math.floor(i / sz / sy); yield { i, at: [x, y, z], be: get(d.v, 'block_entity_data'), block: s.palette[s.layers[0][i]] ?? null }; }
}
/** Lo importante de un bloque con datos, en una línea. mobs y tables: a qué se refiere. */
export function dataSummary(be) {
  const id = get(be, 'id'), out = [], mobs = [], tables = [], items = [];
  const lt = get(be, 'LootTable'); if (lt) { tables.push(lt); out.push(`botín ${lt}`); }
  const it = get(be, 'Items')?.items;
  if (it?.length && it[0] instanceof Map) { const l = [...it].filter((m) => get(m, 'Name')).map((m) => { items.push(get(m, 'Name')); return `${short(get(m, 'Name'))}×${get(m, 'Count') ?? 1}`; }); if (l.length) out.push(`${l.length} ítems: ${l.slice(0, 5).join(', ')}${l.length > 5 ? '…' : ''}`); }
  if (id === 'Vault') { const c = get(be, 'config'), t = get(c, 'loot_table'), key = get(get(c, 'key_item'), 'Name'); if (t) tables.push(t); if (key) items.push(key); out.push(`botín ${t ?? 'el del juego'}`, `llave ${short(key) || 'la del juego'}`, `radio ${get(c, 'activation_range') ?? 4}`); }
  if (id === 'TrialSpawner') for (const [k, name] of [['normal_config', ''], ['ominous_config', 'ominoso: ']]) {
    const c = get(be, k); if (!c) continue;
    const l = [...(get(c, 'spawn_potentials')?.items ?? [])].map((p) => get(get(get(p, 'data'), 'entity'), 'id')).filter(Boolean), t = [...(get(c, 'loot_tables_to_eject')?.items ?? [])].map((p) => get(p, 'data')).filter(Boolean);
    mobs.push(...l); tables.push(...t);
    if (!name || l.join() !== mobs[0]) out.push(`${name}genera ${l.map(short).join(', ') || 'nada'}, ${get(c, 'total_mobs') ?? 6} en total y ${get(c, 'simultaneous_mobs') ?? 2} a la vez, a ${get(c, 'spawn_range') ?? 4} bloques${name ? '' : `, jugador a ${get(be, 'required_player_range') ?? 14}`}`);
  }
  if (id === 'MobSpawner') { const m = get(be, 'EntityIdentifier'); if (m) mobs.push(m); out.push(`genera ${short(m) || 'nada'} ×${get(be, 'SpawnCount') ?? 4}, a ${get(be, 'SpawnRange') ?? 4} bloques, jugador a ${get(be, 'RequiredPlayerRange') ?? 16}`); }
  if (id === 'Sign' || id === 'HangingSign') { const a = get(get(be, 'FrontText'), 'Text'), b = get(get(be, 'BackText'), 'Text'); if (a) out.push(`«${one(a)}»`); if (b) out.push(`detrás «${one(b)}»`); }
  if (id === 'JigsawBlock') out.push(`${get(be, 'name')} → ${get(be, 'target')}, pool ${get(be, 'target_pool')}`);
  if (id === 'CommandBlock') out.push(`/${one(get(be, 'Command'))}`);
  return { id, text: out.join('; '), mobs: [...new Set(mobs)], tables: [...new Set(tables)], items: [...new Set(items)], range: id === 'TrialSpawner' ? get(get(be, 'normal_config'), 'spawn_range') ?? 4 : id === 'MobSpawner' ? get(be, 'SpawnRange') ?? 4 : null };
}
const PLAIN = new Set(['FlowerPot', 'Bed', 'Skull', 'Campfire', 'Banner', 'SporeBlossom', 'DaylightDetector', 'Bell', 'Comparator', 'Cauldron', 'Music', 'EnchantTable', 'Lodestone', 'PistonArm']);

/** Resumen de una estructura. */
export function structureInfo(s, { limit = 40, from = 0 } = {}) {
  const n = s.layers[0].length, count = new Map(), layers = Array.from({ length: s.size[1] }, () => [0, 0]), [, sy, sz] = s.size;
  let empty = 0, water = 0;
  for (let i = 0; i < n; i++) {
    const p = s.layers[0][i], w = s.layers[1]?.[i] ?? -1, y = Math.floor(i / sz) % sy;
    if (w >= 0) water++;
    if (p < 0) { empty++; continue; }
    const name = s.palette[p].name; count.set(name, (count.get(name) ?? 0) + 1); layers[y][AIR.has(name) ? 1 : 0]++;
  }
  const L = [`Tamaño ${s.size.join(' × ')} (x, y, z), ${n} casillas; origen ${[...(get(s.nbt.root, 'structure_world_origin')?.items ?? [0, 0, 0])].join(', ')}`, `Vacío de estructura: ${empty} casillas (al colocarla no cambian lo que hay). Con agua en la segunda capa: ${water}`];
  const l = [...count].sort((a, b) => b[1] - a[1]);
  L.push(`Bloques (${l.length} tipos): ${l.slice(0, limit).map(([k, v]) => `${short(k)} ${v}`).join(', ')}${l.length > limit ? `… y ${l.length - limit} tipos más` : ''}`);
  // Capas iguales de seguido se juntan
  const rows = []; layers.forEach(([b, a], y) => { const t = `${b} bloques, ${a} de aire`, r = rows.at(-1); if (r && r[2] === t) r[1] = y; else rows.push([y, y, t]); });
  L.push('Capas: ' + rows.slice(0, 64).map(([a, b, t]) => `y ${a === b ? a : `${a}–${b}`}: ${t}`).join('; ') + (rows.length > 64 ? '…' : ''));
  const data = [...dataBlocks(s)].filter((d) => d.be), plain = new Map(), more = [];
  for (const d of data) { const q = dataSummary(d.be); if (PLAIN.has(q.id) || !q.text) plain.set(q.id, (plain.get(q.id) ?? 0) + 1); else more.push(`- ${q.id} en ${d.at.join(', ')}: ${q.text}`); }
  if (data.length) L.push(`Bloques con datos: ${data.length}`, ...more.slice(from, from + limit), ...(more.length > from + limit ? [`… ${from + limit} de ${more.length}; sigue con from: ${from + limit}`] : []), ...(plain.size ? [`Sin nada destacable: ${[...plain].map(([k, v]) => `${k} ${v}`).join(', ')}`] : []));
  L.push(`Entidades: ${s.entities.length}`, ...s.entities.slice(from, from + limit).map((e, i) => `- ${from + i}: ${get(e, 'identifier')} en ${(localPos(s, e) ?? []).map((v) => +v.toFixed(2)).join(', ')}${get(e, 'CustomName') ? ` «${one(get(e, 'CustomName'))}»` : ''}`), ...(s.entities.length > from + limit ? [`… ${from + limit} de ${s.entities.length}; sigue con from: ${from + limit}`] : []));
  if (tooWide(s.size)) L.push('Mide más de 64 de ancho o de fondo: como pieza jigsaw no se genera, y el juego no avisa. Para eso, divídela. El alto no cuenta.');
  return L.join('\n');
}

const SIGNS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%&*+=<>?!/|^{}[]()áéíóúñçàèìòùäëïöüâêîôûßæøåþðÁÉÍÓÚÑÇÀÈÌÒÙÄËÏÖÜÂÊÎÔÛÆØÅ';
export const READ_CELLS = 24000;
/** Mapa en texto de una zona, capa por capa. axis: el eje que se corta. */
export function readStructure(s, { from, to, axis = 'y' } = {}) {
  const lo = from && to ? from.map((v, i) => Math.max(0, Math.min(v, to[i]))) : [0, 0, 0], hi = from && to ? from.map((v, i) => Math.min(s.size[i] - 1, Math.max(v, to[i]))) : s.size.map((v) => v - 1);
  if (lo.some((v, i) => !Number.isInteger(v) || v > hi[i])) throw new Error(`Esa zona no está dentro de la estructura, que mide ${s.size.join(' × ')}`);
  const k = { x: 0, y: 1, z: 2 }[axis];
  if (k === undefined) throw new Error('«axis» debe ser x, y o z');
  const cells = lo.reduce((a, v, i) => a * (hi[i] - v + 1), 1);
  if (cells > READ_CELLS) throw new Error(`Son ${cells} casillas y el máximo por lectura es ${READ_CELLS}. Pide menos capas o una zona con from y to`);
  // Vista desde arriba: columnas x, filas z. Cortes verticales: arriba lo más alto
  const [cols, rows] = k === 1 ? [0, 2] : k === 2 ? [0, 1] : [2, 1], sign = new Map(), wet = new Map(), out = [];
  const mark = (p, w) => { if (p < 0) return '_'; const b = s.palette[p]; if (AIR.has(b.name) && w < 0) return '.'; const id = p + '|' + w; if (!sign.has(id)) { sign.set(id, SIGNS[sign.size] ?? '¿'); wet.set(id, [p, w]); } return sign.get(id); };
  let prev = null, start = 0;
  const flush = (end) => { if (prev !== null) out.push(`${axis} = ${start === end ? start : `${start} a ${end} (iguales)`}`, prev); };
  for (let c = lo[k]; c <= hi[k]; c++) {
    const L = [];
    for (let j = 0; j <= hi[rows] - lo[rows]; j++) { const r = rows === 1 ? hi[1] - j : lo[rows] + j; let t = ''; for (let q = lo[cols]; q <= hi[cols]; q++) { const p = [0, 0, 0]; p[k] = c; p[cols] = q; p[rows] = r; const i = s.index(...p); t += mark(s.layers[0][i], s.layers[1]?.[i] ?? -1); } L.push(`${String(r).padStart(3)} ${t}`); }
    const t = L.join('\n'); if (t !== prev) { flush(c - 1); prev = t; start = c; }
  }
  flush(hi[k]);
  const name = 'xyz';
  return [`Columnas: ${name[cols]} de ${lo[cols]} a ${hi[cols]}. Filas: ${name[rows]}, con su número delante${rows === 1 ? ', lo más alto arriba' : ' (norte arriba)'}.`, 'Leyenda: . aire, _ vacío de estructura' + [...sign].map(([id, c]) => { const [p, w] = wet.get(id); return `\n${c} ${label(s.palette[p])}${w >= 0 ? ` + ${isWater(s.palette[w].name) ? 'agua' : label(s.palette[w])}` : ''}`; }).join(''), ...(sign.size > SIGNS.length ? ['¿ varios bloques: no quedan más letras, lee una zona menor'] : []), ...out].join('\n');
}

const GROUND = /_sapling$|_tulip$|(^|:)(poppy|dandelion|blue_orchid|allium|azure_bluet|oxeye_daisy|cornflower|lily_of_the_valley|short_grass|tall_grass|fern|large_fern|sunflower|lilac|rose_bush|peony|sweet_berry_bush|deadbush|wheat|carrots|potatoes|beetroot|crimson_roots|warped_roots|nether_sprouts|torchflower|brown_mushroom|red_mushroom|cactus|reeds|snow_layer|.*carpet|.*pressure_plate|.*rail|redstone_wire)$/;
const FALLS = /(^|:)(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|.*concrete_powder|(chipped_|damaged_)?anvil|dragon_egg)$/;
const BED = [[0, 1], [-1, 0], [0, -1], [1, 0]];
/** Problemas de una estructura. known: qué existe en el juego y el addon. Devuelve { level, message, at }. */
export function checkStructure(s, { blocks = null, own, known = null } = {}) {
  const out = [], [sx, sy, sz] = s.size, used = new Set(s.layers[0]), add = (level, message, at) => out.push({ level, message, at });
  const at = (x, y, z) => { const p = s.at(x, y, z); return p < 0 ? null : s.palette[p]; }, edge = (x, y, z) => !s.inside(x, y, z) || s.at(x, y, z) < 0;
  const bad = new Map();
  for (const p of used) {
    if (p < 0 || !blocks) continue;
    const b = s.palette[p], props = blocks.get(b.name);
    if (!props) { bad.set(p, b.name.startsWith('minecraft:') ? ['warning', `«${short(b.name)}» no está en la versión instalada de Minecraft. Si es un nombre antiguo, el juego lo convierte al cargarla`] : ['error', `No existe el bloque «${b.name}»: en el juego saldrá un bloque desconocido`]); continue; }
    const wrong = Object.entries(b.states).filter(([k, v]) => !props[k]?.some((x) => x === v || (typeof x === 'boolean' && +x === +v)));
    if (wrong.length) bad.set(p, [b.name.startsWith('minecraft:') ? 'info' : 'warning', `«${short(b.name)}» no tiene ${wrong.map(([k, v]) => `${k}=${v}`).join(', ')}`]);
  }
  const memo = s.palette.map((b) => ({ ground: GROUND.test(b.name), falls: FALLS.test(b.name), door: /_door$/.test(b.name), bed: /(^|:|_)bed$/.test(b.name) && 'head_piece_bit' in b.states }));
  for (let x = 0, i = 0; x < sx; x++) for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++, i++) {
    const p = s.layers[0][i]; if (p < 0) continue;
    if (bad.has(p)) add(...bad.get(p), [x, y, z]);
    const b = s.palette[p], m = memo[p], under = [x, y - 1, z];
    if (m.door) { const up = !!b.states.upper_block_bit, q = [x, y + (up ? -1 : 1), z], o = at(...q); if (s.inside(...q) && (o?.name !== b.name || !!o.states.upper_block_bit === up)) add('error', up ? 'Puerta a medias: falta la mitad de abajo' : 'Puerta a medias: falta la mitad de arriba', [x, y, z]); } else if (m.bed) { const d = BED[(b.states.direction ?? 0) & 3], h = b.states.head_piece_bit ? -1 : 1, q = [x + d[0] * h, y, z + d[1] * h], o = at(...q); if (s.inside(...q) && (o?.name !== b.name || !!o.states.head_piece_bit === !!b.states.head_piece_bit)) add('error', `Cama a medias: falta ${h > 0 ? 'la cabecera' : 'los pies'}`, [x, y, z]); } else if (m.ground && !edge(...under)) { const u = at(...under); if (AIR.has(u.name) || (isWater(u.name) && !/reeds/.test(b.name))) add('warning', `«${short(b.name)}» no tiene nada debajo: se romperá`, [x, y, z]); } else if (m.falls && !edge(...under)) { const u = at(...under); if (AIR.has(u.name) || isWater(u.name)) add('warning', `«${short(b.name)}» está en el aire: caerá al actualizarse`, [x, y, z]); }
  }
  for (const d of dataBlocks(s)) {
    if (!d.be) continue;
    const q = dataSummary(d.be);
    if (!d.block || AIR.has(d.block.name)) { add('warning', `Datos de ${q.id} sin su bloque`, d.at); continue; }
    if (!known) continue;
    for (const t of q.tables) if (!known.loot(t)) add('error', `${q.id}: no existe la tabla de botín «${t}»`, d.at);
    for (const m of q.mobs) if (!known.entity(m)) add('error', `${q.id}: no existe la entidad «${m}»`, d.at);
    for (const t of q.items) if (!known.item(t)) add('warning', `${q.id}: no existe el ítem «${t}»`, d.at);
  }
  if (known) for (const e of s.entities) { const id = get(e, 'identifier'); if (id && !known.entity(id)) add('error', `No existe la entidad «${id}»`, localPos(s, e)?.map(Math.floor)); }
  // Huecos grandes cerrados por todos lados
  const seen = new Uint8Array(s.layers[0].length), pass = s.palette.map((b) => passable(b, own) || /_door$|trapdoor$|fence_gate$/.test(b.name));
  for (let x = 0, i = 0; x < sx; x++) for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++, i++) {
    if (seen[i] || s.layers[0][i] < 0 || !pass[s.layers[0][i]]) continue;
    const q = [x, y, z]; let exit = false, n = 0; seen[i] = 1;
    for (let k = 0; k < q.length; k += 3) { n++; for (const [a, b, c] of N6) { const X = q[k] + a, Y = q[k + 1] + b, Z = q[k + 2] + c; if (edge(X, Y, Z)) { exit = true; continue; } const j = s.index(X, Y, Z); if (!seen[j] && pass[s.layers[0][j]]) { seen[j] = 1; q.push(X, Y, Z); } } }
    if (!exit && n >= 12) add('info', `Hueco cerrado sin salida, de ${n} casillas`, [x, y, z]);
  }
  if (tooWide(s.size)) add('warning', `Mide ${s.size.join(' × ')}: con más de 64 de ancho o de fondo no se genera como pieza jigsaw, y el juego no avisa`, null);
  return out;
}

/**
 * Espacio para una criatura de ese ancho y alto. exit: por dónde se sale; si no se dice, cualquier borde abierto.
 * loose: cuenta como paso lo que en la pieza es structure_void o no tiene bloque, porque ahí decide el mundo. maybe: solo sale así.
 * @returns {{cells:number, area:number, spawners:object[], exit:boolean, best:object}}
 */
export function mobSpace(s, { width, height, own, exit = null, from = null, list = false, loose = false }) {
  const [sx, sy, sz] = s.size, w = Math.max(1, Math.ceil(width - 1e-6)), h = Math.max(1, Math.ceil(height - 1e-6)), n = s.layers[0].length, open = new Uint8Array(n), stand = new Uint8Array(n);
  const pass = s.palette.map((b) => passable(b, own)), low = s.palette.map((b, i) => !pass[i] && !/lava|fire|cactus|magma/.test(b.name));
  const blank = s.palette.map((b) => b.name === 'minecraft:structure_void'); if (loose) blank.forEach((v, i) => { if (v) low[i] = true; });
  for (let i = 0; i < n; i++) open[i] = s.layers[0][i] >= 0 ? (pass[s.layers[0][i]] ? 1 : 0) : loose ? 1 : 0;
  /** ¿Cabe con su esquina noroeste en x, y, z? Fuera de la estructura no se cuenta. */
  const free = (x, y, z, up = h) => { if (x < 0 || z < 0 || y < 0 || x + w > sx || z + w > sz || y + up > sy) return false; for (let a = 0; a < w; a++) for (let b = 0; b < up; b++) for (let c = 0; c < w; c++) if (!open[s.index(x + a, y + b, z + c)]) return false; return true; };
  const firm = (x, y, z) => { if (!y) return true; for (let a = 0; a < w; a++) for (let c = 0; c < w; c++) { const p = s.at(x + a, y - 1, z + c); if (p < 0 || low[p]) return true; } return false; };
  let cells = 0, area = 0;
  for (let x = 0, i = 0; x < sx; x++) for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++, i++) { if (!open[i]) continue; if (y && !open[i - sz]) area++; if (free(x, y, z) && firm(x, y, z)) { stand[i] = 1; cells++; } }
  const walk = (starts) => {
    const seen = new Uint8Array(n), q = [];
    for (const i of starts) if (stand[i] && !seen[i]) { seen[i] = 1; q.push(i); }
    for (let k = 0; k < q.length; k++) {
      const i = q[k], z = i % sz, y = Math.floor(i / sz) % sy, x = Math.floor(i / sz / sy);
      for (const [a, c] of SIDES) for (const d of [0, 1, -1, -2, -3]) { const X = x + a, Y = y + d, Z = z + c; if (X < 0 || Z < 0 || Y < 0 || X >= sx || Y >= sy || Z >= sz) continue; const j = s.index(X, Y, Z); if (!stand[j]) continue; if (d === 1 ? !free(x, y, z, h + 1) : d < 0 && !free(X, Y, Z, h - d)) continue; if (!seen[j]) { seen[j] = 1; q.push(j); } break; }
    }
    return { seen, n: q.length, list: q };
  };
  const xyz = (i) => [Math.floor(i / sz / sy), Math.floor(i / sz) % sy, i % sz];
  /** Una casilla da a la salida si toca el borde o el vacío de estructura por un lado. */
  const leaves = (i) => { const [x, y, z] = xyz(i); if (exit) return x <= exit[0] && x + w > exit[0] && z <= exit[2] && z + w > exit[2] && Math.abs(y - exit[1]) <= 1; for (let a = 0; a < w; a++) for (const [X, Z] of [[x + a, z - 1], [x + a, z + w], [x - 1, z + a], [x + w, z + a]]) if (!s.inside(X, y, Z) || s.at(X, y, Z) < 0) return true; return false; };
  const spawners = [];
  for (const d of dataBlocks(s)) {
    const q = d.be && dataSummary(d.be); if (!q || q.range === null) continue;
    const spots = [], r = q.range;
    for (let x = Math.max(0, d.at[0] - r); x <= Math.min(sx - 1, d.at[0] + r); x++) for (let y = Math.max(0, d.at[1] - 1); y <= Math.min(sy - 1, d.at[1] + 1); y++) for (let z = Math.max(0, d.at[2] - r); z <= Math.min(sz - 1, d.at[2] + r); z++) { const i = s.index(x, y, z); if (stand[i]) spots.push(i); }
    const go = walk(spots), way = go.list.find(leaves);
    spawners.push({ at: d.at, kind: q.id, mobs: q.mobs, range: r, spots: spots.length, reach: go.n, exit: way === undefined ? null : xyz(way) });
  }
  let best = null; const done = new Uint8Array(n), ways = list ? new Uint8Array(n) : null;
  for (let i = 0; i < n; i++) if (stand[i] && !done[i]) { const g = walk([i]); for (const j of g.list) done[j] = 1; const exits = list || !best || g.n > best.n ? g.list.some(leaves) : false; if (list && exits) for (const j of g.list) ways[j] = 1; if (!best || g.n > best.n) best = { n: g.n, at: xyz(i), exit: exits }; }
  let point = null;
  if (from) { const i = s.inside(...from) ? s.index(...from) : -1, st = []; if (i >= 0) for (let a = 0; a < w; a++) for (let c = 0; c < w; c++) for (const b of [0, -1, 1]) if (s.inside(from[0] - a, from[1] + b, from[2] - c)) st.push(s.index(from[0] - a, from[1] + b, from[2] - c)); const g = walk(st); point = { fits: g.n > 0, reach: g.n, exit: g.list.some(leaves) }; }
  // Lo que no sale por lo que hay en la pieza, ¿saldría si el terreno del mundo pone el suelo?
  if (!loose && (s.layers[0].includes(-1) || blank.some(Boolean)) && (spawners.some((x) => x.spots && !x.exit) || (best && !best.exit) || (point?.fits && !point.exit))) { const q = mobSpace(s, { width, height, own, exit, from, loose: true }); spawners.forEach((x, i) => { if (!x.exit && q.spawners[i].exit) x.maybe = true; }); if (best && !best.exit && mobSpace(s, { width, height, own, exit, from: best.at, loose: true }).point.exit) best.maybe = true; if (point && !point.exit && q.point.exit) point.maybe = true; }
  return { w, h, cells, area, spawners, best, point, ...(list ? { spots: [...stand.keys()].filter((i) => stand[i]).map((i) => ({ at: xyz(i), out: ways[i] === 1 })) } : {}) };
}
/** Medidas de una criatura: la normal y la de cada grupo que la cambia. j: su JSON del behavior pack. */
export function mobSizes(j) {
  const e = j?.['minecraft:entity'] ?? {}, out = [], seen = new Set(), base = e.components?.['minecraft:collision_box'], scale = +e.components?.['minecraft:scale']?.value || 1;
  for (const [name, c] of [['', e.components], ...Object.entries(e.component_groups ?? {})]) { const q = c?.['minecraft:collision_box'], k = +c?.['minecraft:scale']?.value || (name ? null : scale); if (!q && !(name && k)) continue; const box = q ?? base ?? {}, width = +((box.width ?? 0.6) * (k ?? scale)).toFixed(3), height = +((box.height ?? 1.8) * (k ?? scale)).toFixed(3), key = width + 'x' + height; if (!seen.has(key)) { seen.add(key); out.push({ name, width, height }); } }
  return out.length ? out : [{ name: '', width: 0.6, height: 1.8, guess: true }];
}
export { fullBlock };
