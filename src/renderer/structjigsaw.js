/** Edificio jigsaw armado con todas sus piezas, para verlo antes de entrar en el juego. */
import { h, button, toast, dialog, state, api, fail } from './core.js';
import { Scene3D, THREE } from './scene.js';
import { BlockWorld, CHUNK } from './blocks.js';
import { jsonAt } from './assets.js';
import { Structure, readNbt, blockKey } from '../shared/nbt.js';
import { assemble, pieceClip, jigsawSources, poolPieces, joinPieces } from '../shared/jigsaw.js';
import { pieceKey } from '../shared/worldcheck.js';

const readPiece = new Map();
/** Lee pools y estructuras jigsaw del addon abierto. */
async function sources() {
  const bp = state.project?.bp; if (!bp) throw new Error('Abre un proyecto con behavior pack');
  const files = state.files.get(bp.id)?.files ?? [], pieces = new Map(files.filter((f) => /^structures\/.+\.mcstructure$/i.test(f)).map((f) => [pieceKey(f), f]));
  const docs = await Promise.all(files.filter((f) => /^worldgen\/(template_pools|structures)\/.+\.json$/i.test(f)).map((f) => jsonAt([bp.id, f]).catch(() => null)));
  return { bp, pieces, ...jigsawSources(docs) };
}
/** Carga todas las piezas a las que se puede llegar. */
async function loadPieces(src) {
  const out = new Map(), want = poolPieces(src.pools);
  await Promise.all(want.filter((k) => src.pieces.has(k)).map(async (k) => { const r = await api('read', src.bp.id, src.pieces.get(k)), id = k + '|' + r.mtime; if (!readPiece.has(id)) readPiece.set(id, new Structure(readNbt(r.data))); out.set(k, readPiece.get(id)); }));
  return out;
}

export async function openJigsaw(which = null) {
  readPiece.clear();
  const src = await sources();
  if (!src.pools.size) { toast('Este addon no tiene pools de piezas en worldgen/template_pools.'); return; }
  const files = await loadPieces(src), { opts } = src;
  let cur = opts.find((o) => o.id === which) ?? opts[0], seed = 1, last = null, view = null, world = null, group = null, busy = 0;
  const depth = h('input', { type: 'number', min: 0, max: 20 }), far = h('input', { type: 'number', min: 1, max: 128 }), sd = h('input', { type: 'number', min: 1, value: seed }), info = h('div.jiginfo'), stage = h('div.stage'), color = h('input', { type: 'checkbox', checked: true, onchange: () => draw().catch(fail) });
  const load = () => { depth.value = cur.depth ?? 7; far.value = cur.far ?? 80; };
  const draw = async (fit = false) => {
    const mine = ++busy, r = (last = assemble({ start: cur.start, startName: cur.startName, depth: +depth.value, distance: +far.value, seed: +sd.value || 1, pools: src.pools, piece: (k) => files.get(k) ?? null }));
    const clips = r.placed.map((p) => pieceClip(files.get(p.key), p.turn)), pals = clips.map((c) => c.blocks.map((b) => ({ name: b.name, states: b.states, key: blockKey(b.name, b.states) })));
    for (const p of pals) await world.prepare(p);
    if (mine !== busy || view.dead) return;
    if (group) { view.scene.remove(group); group.traverse((o) => { o.geometry?.dispose(); if (o.isLineSegments) o.material.dispose(); }); }
    group = new THREE.Group(); view.scene.add(group);
    const hue = new Map([...new Set(r.placed.map((p) => p.key))].map((k, i) => [k, new THREE.Color().setHSL((i * 0.381) % 1, 0.75, 0.6)]));
    clips.forEach((c, i) => {
      const [sx, sy, sz] = c.size, g = new THREE.Group(), at = (x, y, z, l) => (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz ? -1 : c.layers[l ? 1 : 0][(x * sy + y) * sz + z]);
      for (let x = 0; x < sx; x += CHUNK) for (let y = 0; y < sy; y += CHUNK) for (let z = 0; z < sz; z += CHUNK) { const m = world.mesh(pals[i], at, [x, y, z], [Math.min(x + CHUNK, sx), Math.min(y + CHUNK, sy), Math.min(z + CHUNK, sz)]); if (m) g.add(m); }
      if (color.checked) { const l = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(sx, sy, sz)), new THREE.LineBasicMaterial({ color: hue.get(r.placed[i].key) })); l.position.set(sx / 2, sy / 2, sz / 2); g.add(l); }
      g.position.set(...r.placed[i].at); group.add(g);
    });
    const n = [...Map.groupBy(r.placed, (p) => p.key)].sort((a, b) => b[1].length - a[1].length);
    info.replaceChildren(...[h('strong', {}, `${r.placed.length} piezas · ${r.hi.map((v, i) => v - r.lo[i] + 1).join(' × ')}`), ...n.map(([k, l]) => h('div.row', {}, h('i.swatch', { style: { background: '#' + hue.get(k).getHexString() } }), h('span.grow', {}, k), h('span.dim', {}, '×' + l.length))),
      r.problems.length ? h('div.card', {}, h('strong', {}, 'Problemas'), r.problems.map((x) => h('p.error', {}, x))) : null,
      r.open.length ? h('details.fold', {}, h('summary', {}, `Salidas sin cerrar: ${r.open.length}`), h('div.foldbody', {}, r.open.slice(0, 60).map((x) => h('p.hint', {}, `${x.at.join(', ')} · ${x.pool}: ${x.why}`)))) : h('p.hint', {}, 'Todas las salidas quedan cerradas.'),
      r.loose?.length ? h('p.hint', {}, `Conectores sin usar y sin pool: ${r.loose.length}. Ahí no se coloca nada: si son puertas, quedarán abiertas.`) : null].filter(Boolean));
    if (fit || !view.touched) { const b = new THREE.Box3(new THREE.Vector3(...r.lo), new THREE.Vector3(...r.hi.map((v) => v + 1))); view.fit(b, [1, 0.9, 1.3]); view.touched = false; }
    view.draw();
  };
  const again = () => draw().catch(fail);
  await dialog('Edificio jigsaw', () => {
    load();
    queueMicrotask(() => { view = new Scene3D(stage); world = new BlockWorld(); draw(true).catch((e) => { info.replaceChildren(h('p.error', {}, e.message)); }); });
    return h('div.jigsaw', {}, stage, h('div.side.wide', {},
      h('label.field', {}, 'Qué armar', h('select', { onchange: (e) => { cur = opts[e.target.selectedIndex]; load(); draw(true).catch(fail); } }, opts.map((o) => h('option', { selected: o === cur }, o.pool ? `Pool ${o.id}` : o.id)))),
      h('div.row', {}, h('label.field', {}, 'Semilla', sd), button('Otra', () => { sd.value = (Math.random() * 99999) | 0; again(); }, { ic: 'refresh', cls: 'small' })),
      h('div.row', {}, h('label.field', {}, 'Profundidad', depth), h('label.field', {}, 'Distancia', far)), button('Armar', again, { cls: 'primary small' }), h('label.check', {}, color, 'Marcar cada pieza'), info,
      h('p.hint', {}, 'Sigue las reglas del juego, pero con la misma semilla Minecraft hace otro reparto. No cuenta el terreno ni los procesadores.'),
      button('Guardar como estructura', () => saveWhole(src, last, files, cur).catch(fail), { ic: 'save', cls: 'small' })));
  }, { wide: 'jigsawbox' });
  busy = -1; world?.dispose(); view?.dispose();
}
/** Une todas las piezas en un solo archivo, para retocarlo o copiarlo. */
async function saveWhole(src, r, files, cur) {
  if (!r?.placed.length) return;
  const s = joinPieces(r, files);
  const base = 'structures/' + cur.id.replace(':', '/') + '_completa'; let rel = base + '.mcstructure'; const have = new Set((state.files.get(src.bp.id)?.files ?? []).map((f) => f.toLowerCase())); for (let i = 2; have.has(rel.toLowerCase()); i++) rel = `${base}_${i}.mcstructure`;
  await api('write', src.bp.id, rel, s.toBytes(), null); toast(`Guardada en ${rel}`);
}
