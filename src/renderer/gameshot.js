/** Fotos como las dibuja el juego: criaturas con su controlador de renderizado, objetos en la mano y partículas. */
import { h, state, lib, readText } from './core.js';
import { Scene3D, THREE, makeTexture, missingTexture } from './scene.js';
import { Preview } from './preview.js';
import { Stage } from './material.js';
import { pixelGeometry } from './model.js';
import { DIRS } from './snapshot.js';
import { jsonOf, locate, texture } from './assets.js';
import { Batch, givenVars } from './particles.js';
import { ParticleSystem, compileEffect, childEffects } from '../shared/particles.js';
import { tryJsonc } from '../shared/jsonc.js';

const TITLES = { front: 'Frente', back: 'Atrás', left: 'Lado izquierdo de la pantalla', right: 'Lado derecho', top: 'Arriba', bottom: 'Abajo', three_quarter: 'Tres cuartos', three_quarter_back: 'Tres cuartos, atrás', first: 'Primera persona', third: 'Tercera persona', ground: 'En el suelo', icon: 'Icono' };
const clampSize = (v) => Math.max(128, Math.min(768, Math.round(+v || 400)));

/** Hoja con varias fotos. shots: { title, draw(ctx, x, y, size) } */
async function sheet(shots, size) {
  const n = shots.length, cols = Math.min(n, n > 4 ? Math.ceil(Math.sqrt(n * 1.4)) : n > 2 ? 2 : n), out = h('canvas', { width: cols * size, height: Math.ceil(n / cols) * size }), x = out.getContext('2d');
  x.fillStyle = '#141820'; x.fillRect(0, 0, out.width, out.height);
  for (const [i, s] of shots.entries()) {
    const X = (i % cols) * size, Y = Math.floor(i / cols) * size;
    await s.draw(x, X, Y, size);
    x.font = `${Math.max(12, size / 28)}px sans-serif`; x.lineWidth = 3; x.strokeStyle = '#141820'; x.fillStyle = '#ffffff'; x.strokeText(s.title, X + 8, Y + Math.max(18, size / 20)); x.fillText(s.title, X + 8, Y + Math.max(18, size / 20)); x.lineWidth = 1; x.strokeRect(X + 0.5, Y + 0.5, size - 1, size - 1);
  }
  const b = await new Promise((y) => out.toBlob(y, 'image/png'));
  if (!b) throw new Error('No se pudo crear la imagen');
  return new Uint8Array(await b.arrayBuffer());
}
/** Escena que no se ve en pantalla ni dibuja sola. */
function hidden(size) {
  const v = new Scene3D(h('div'));
  v.renderer.setPixelRatio(1); v.resize({ clientWidth: size, clientHeight: size }); v.draw = () => {}; v.play = () => {};
  return v;
}
const shoot = (view, cam, x, X, Y) => { view.scene.updateMatrixWorld(true); view.renderer.render(view.scene, cam); x.drawImage(view.canvas, X, Y); };
function camera(box, v) {
  const c = box.getCenter(new THREE.Vector3()), q = box.getSize(new THREE.Vector3()), R = Math.max(0.2, q.length() / 2), dir = new THREE.Vector3(...DIRS[v]).normalize(), cam = new THREE.PerspectiveCamera(30, 1, R / 50, R * 60 + 100);
  cam.position.copy(c).addScaledVector(dir, (R / Math.sin(Math.PI / 12)) * 1.02); if (cam.position.y < 0.05 && v !== 'bottom') cam.position.y = 0.05; cam.lookAt(c); cam.updateMatrixWorld(true);
  return cam;
}
const visibleBox = (root) => { const b = new THREE.Box3(); root.updateMatrixWorld(true); root.traverseVisible((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } }); return b; };
const lower = (o) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k.toLowerCase(), typeof v === 'boolean' ? +v : v]));

/** Avanza la vista hasta un momento, a pasos de un tick, y espera a que cambien texturas o modelos. */
async function advance(p, to) {
  while (p.queries.life_time < to - 1e-6) { p.tick(Math.min(0.05, to - p.queries.life_time)); if (p.again || p.wait) await settle(p); }
  p.tick(0); await settle(p);
}
async function settle(p) {
  for (let i = 0; i < 4 && (p.again || p.wait); i++) { if (p.again) { p.again = false; await p.refresh(true); p.onSwap?.(); p.tick(0); } if (p.wait) { const w = p.wait; p.wait = null; await w; } }
}
const still = (view, type, json, opt) => { const notes = []; const p = new Preview(h('div'), { type, getText: () => JSON.stringify(json), onNote: (m) => { if (m) notes.push(m); }, still: { view, vars: new Map(), ...opt } }); p.notes = notes; return p; };

// ---------- Criaturas ----------
const FROM = { 'minecraft:variant': 'variant', 'minecraft:mark_variant': 'mark_variant', 'minecraft:skin_id': 'skin_id', 'minecraft:color': 'color', 'minecraft:color2': 'color2' };
const FLAGS = { 'minecraft:is_baby': 'is_baby', 'minecraft:is_tamed': 'is_tamed', 'minecraft:is_saddled': 'is_saddled', 'minecraft:is_charged': 'is_charged', 'minecraft:is_ignited': 'is_ignited', 'minecraft:is_sheared': 'is_sheared', 'minecraft:is_stunned': 'is_stunned', 'minecraft:is_chested': 'is_chested', 'minecraft:is_illager_captain': 'is_illager_captain', 'minecraft:is_shaking': 'is_shaking' };
export async function entityShot(a) {
  const client = await jsonOf('clientEntity', a.id), server = await jsonOf('entity', a.id), S = server?.['minecraft:entity'];
  if (!client) throw new Error(`No hay entidad de cliente para «${a.id}» en el resource pack`);
  const groups = a.groups ?? []; for (const g of groups) if (!S?.component_groups?.[g]) throw new Error(`«${a.id}» no tiene el grupo «${g}». Tiene: ${Object.keys(S?.component_groups ?? {}).slice(0, 30).join(', ') || 'ninguno'}`);
  const comps = Object.assign({}, S?.components, ...groups.map((g) => S.component_groups[g])), props = {}, q = {};
  for (const [k, p] of Object.entries(S?.description?.properties ?? {})) { const d = Array.isArray(p?.default) ? p.default[0] : p?.default; props[k] = typeof d === 'boolean' ? +d : typeof d === 'string' && p.type !== 'enum' ? 0 : d ?? (Array.isArray(p?.values) ? p.values[0] : Array.isArray(p?.range) ? p.range[0] : 0); }
  for (const [k, v] of Object.entries(a.properties ?? {})) { if (!(k in props)) throw new Error(`«${a.id}» no tiene la propiedad «${k}». Tiene: ${Object.keys(props).join(', ') || 'ninguna'}`); props[k] = typeof v === 'boolean' ? +v : v; }
  for (const [k, n] of Object.entries(FROM)) if (Number.isFinite(comps[k]?.value)) q[n] = comps[k].value;
  for (const [k, n] of Object.entries(FLAGS)) if (comps[k]) q[n] = 1;
  if (a.moving) Object.assign(q, { modified_move_speed: 1, ground_speed: 4, is_moving: 1, position_delta: (i) => (i === 2 ? -0.2 : 0) });
  Object.assign(q, lower(a.queries), { property: (k) => props[k] ?? 0, has_property: (k) => +(k in props) });
  const size = clampSize(a.size), view = hidden(size), merged = S ? { ...server, 'minecraft:entity': { ...S, components: comps } } : null, p = still(view, 'bp_entity', client, { scene: { env: a.env ?? 'day' } });
  p.server = () => p.entity(client, merged); Object.assign(p.extra, q); p.hurt = !!a.hurt;
  if (a.on_fire) { p.fire = true; p.extra.is_on_fire = 1; }
  try {
    await p.refresh(true);
    if (!p.data?.parts?.length) throw new Error(p.notes.join(' ') || 'No hay nada que dibujar');
    if (a.animations?.length) { const known = [...p.data.defs]; p.auto = false; for (const n of a.animations) { const k = known.find(([k, d]) => k === n.toLowerCase() || d.id === n)?.[0]; if (!k) throw new Error(`«${a.id}» no usa la animación «${n}». Usa: ${known.map(([k]) => k).join(', ') || 'ninguna'}`); p.manual.add(k); } }
    await p.dress(); await p.ground;
    const times = (a.times?.length ? a.times : [a.moving || a.animations?.length ? 0.5 : 0]).slice(0, 12).map((t) => Math.max(0, Math.min(60, +t || 0))).sort((x, y) => x - y), views = (a.views?.length ? a.views : times.length > 1 ? ['three_quarter'] : ['three_quarter', 'front', 'right', 'back']).slice(0, 8), shots = [], info = [], canvases = [];
    // El encuadre es el mismo para todos los momentos: primero se dibujan y luego se montan
    const all = new THREE.Box3(), frames = [];
    for (const t of times) { await advance(p, t); all.union(visibleBox(p.root)); frames.push(t); info.push(describe(p, t)); if (times.length === 1) break; }
    if (all.isEmpty()) throw new Error('A esa hora no se ve ninguna parte del modelo. ' + info[0]);
    if (p.flames) all.union(visibleBox(p.helpers));
    if (times.length > 1) { p.queries.life_time = 0; p.queries.modified_distance_moved = 0; p.still.vars.clear(); p.still.ready = false; p.clips = null; p.again = true; await settle(p); }
    for (const t of frames) { if (times.length > 1) await advance(p, t); for (const v of views) { const c = h('canvas', { width: size, height: size }), cam = camera(all, v); if (p.flames) { const f = p.flames.position; p.flames.rotation.y = Math.atan2(cam.position.x - f.x, cam.position.z - f.z); } shoot(view, cam, c.getContext('2d'), 0, 0); canvases.push(c); shots.push({ title: (times.length > 1 ? t.toFixed(2) + ' s · ' : '') + TITLES[v], draw: (x, X, Y) => x.drawImage(c, X, Y) }); if (shots.length >= 24) break; } }
    const s = all.getSize(new THREE.Vector3()), hit = p.data.hit;
    return { image: await sheet(shots, size), text: [`Tamaño visible: ${s.x.toFixed(2)} × ${s.y.toFixed(2)} × ${s.z.toFixed(2)} bloques${hit ? `; caja de colisión ${hit.w} × ${hit.h}` : ''}${p.data.base !== 1 ? `; minecraft:scale ${p.data.base}` : ''}`, ...info, Object.keys(props).length ? `Propiedades: ${Object.entries(props).slice(0, 20).map(([k, v]) => `${k}=${v}`).join(', ')}` : '', ...new Set(p.notes)].filter(Boolean).join('\n') };
  } finally { p.dispose(); }
}
/** Qué se está dibujando y qué animaciones pesan en este momento. */
function describe(p, t) {
  const layers = p.models.map((m) => { const hiddenBones = [...m.bones].filter(([, b]) => b.node.children.some((c) => c.isMesh) && !b.node.children.some((c) => c.isMesh && c.visible)).map(([n]) => n); return `${m.part.name ?? 'sin controlador'}${m.group.visible ? '' : ' (apagada)'}: ${m.geo.id}, ${(m.part.look?.().slice(1).map((k) => p.data.textures.get(k)).filter(Boolean) ?? m.part.tex).join(' + ') || 'sin textura'}${m.part.kinds?.length ? `, ${[...new Set(m.part.kinds.map(([, k]) => ({ cut: 'opaco o recortado', blend: 'translúcido' })[k.mode] ?? k.mode))].join('/')}${m.part.kinds.some(([, k]) => k.emissive) ? ' con brillo' : ''}` : ''}${hiddenBones.length ? `, huesos ocultos: ${hiddenBones.slice(0, 12).join(', ')}` : ''}`; });
  const live = (p.auto ? p.data.animate.map(([k, c]) => [k, +c(p.ctx) || 0]) : [...p.manual].map((k) => [k, 1])).filter(([, w]) => w).map(([k, w]) => { const c = p.clips.get(k); return !c ? `${k} (no existe)` : c.name ? `${k} en estado «${c.name}» (${c.items.filter((i) => +i.weight(p.ctx)).length} animaciones)` : `${k}${w !== 1 ? ' ×' + w.toFixed(2) : ''}`; });
  return `${t.toFixed(2)} s\n${layers.map((x) => '- Capa ' + x).join('\n')}\n- Animaciones activas: ${live.join(', ') || 'ninguna'}`;
}

// ---------- Objetos ----------
/** Textura del icono de un objeto. */
async function iconOf(id) {
  const j = await jsonOf('item', id), c = j?.['minecraft:item']?.components ?? {}, i = c['minecraft:icon'], key = (typeof i === 'string' ? i : i?.texture ?? i?.textures?.default) ?? (id.startsWith('minecraft:') ? id.slice(10) : null);
  if (!key) return { item: j, why: j ? 'El objeto no tiene «minecraft:icon».' : `No existe el objeto «${id}» en el addon.` };
  const rp = state.project?.rp, own = rp && state.files.get(rp.id)?.files.includes('textures/item_texture.json') ? tryJsonc(await readText(rp.id, 'textures/item_texture.json').catch(() => '')) : null, van = await lib('vanilla/resource_pack/textures/item_texture.json').catch(() => null), e = own?.texture_data?.[key] ?? van?.texture_data?.[key], t = [].concat(e?.textures ?? [])[0], path = typeof t === 'string' ? t : t?.path;
  if (!path) {
    // Los objetos de Minecraft no siempre se llaman igual que su textura
    if (id.startsWith('minecraft:')) for (const p of [key, key + '_standby', key.replace(/^golden_/, 'gold_').replace(/^wooden_/, 'wood_')]) { const img = await texture('textures/items/' + p); if (img) return { item: j, key, path: 'textures/items/' + p, img, why: '' }; }
    return { item: j, key, why: `«${key}» no está en textures/item_texture.json.` };
  }
  const img = await texture(path);
  return { item: j, key, path, img, why: img ? '' : `No se encontró la textura «${path}».` };
}
/** Dibujo con grosor, como el juego muestra los objetos sin modelo. Ocupa de 0 a 1 y se centra. */
function sprite(img) {
  const m = new THREE.Mesh(pixelGeometry(img), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false })), box = new THREE.Group();
  m.position.set(-0.5, -0.5, -0.5); box.add(m); return box;
}
const M = () => new THREE.Matrix4(), move = (x, y, z) => M().makeTranslation(x, y, z), turn = (x, y, z) => M().makeRotationFromEuler(new THREE.Euler(...[x, y, z].map((v) => (v * Math.PI) / 180), 'XYZ')), grow = (s) => M().makeScale(s, s, s);
const chain = (...l) => l.reduce((a, b) => a.multiply(b), M());
/** Cómo se coloca en la mano un objeto sin modelo: herramienta (hand_equipped) u objeto corriente. */
const show = (off, tool, first) => { const k = off ? -1 : 1, [r, t, s] = first ? [[0, -90 * k, 25 * k], [1.13 * k, 3.2, 1.13], 0.68] : tool ? [[0, -90 * k, 55 * k], [0, 4, 0.5], 0.85] : [[0, 0, 0], [0, 3, 1], 0.55]; return chain(move(...t.map((v) => v / 16)), turn(...r), grow(s)); };
const place = (o, m) => { o.matrixAutoUpdate = false; o.matrix.copy(m); };

export async function itemShot(a) {
  const id = a.id, hand = a.hand === 'off_hand' ? 'off_hand' : 'main_hand', off = hand === 'off_hand', pose = a.pose ?? 'idle', size = clampSize(a.size), views = (a.views?.length ? a.views : ['first', 'third', 'ground', 'icon']).slice(0, 8), notes = [], ic = await iconOf(id), worn = locate('attachable', id) ? await jsonOf('attachable', id) : null, comps = ic.item?.['minecraft:item']?.components ?? {};
  if (!worn && !ic.img) throw new Error(ic.why);
  if (ic.why) notes.push(ic.why);
  const tool = comps['minecraft:hand_equipped'] === true || comps['minecraft:hand_equipped']?.value === true || (id.startsWith('minecraft:') && /sword|pickaxe|_axe|shovel|hoe|stick|rod|mace|trident/.test(id)), name = id.split(':').at(-1), shots = [];
  // El juego solo da estas posturas por el nombre del objeto; se finge para poder verla
  const as = pose === 'bow' ? 'bow' : pose === 'block' ? 'shield' : name;
  if (as !== name) notes.push(`En el juego la postura del brazo solo sale con minecraft:${as}. Con «${id}» el jugador no la hace, salvo que el addon cambie las animaciones del jugador.`);
  const ticks = pose === 'bow' ? Math.round(20 * Math.max(0.05, Math.min(1, a.charge ?? 1))) : pose === 'use' ? 16 : 0, MAX = 72000;
  const held = (hd, fake) => { const mine = (hd === 'off_hand' || hd === 1) === off; return mine ? (fake ? as : name) : ''; };
  const queries = (fake) => ({ get_equipped_item_name: (x) => held(x, fake), is_item_equipped: (x) => +!!held(x), is_item_name_any: (slot, ...ids) => +(/off/.test(slot) === off && ids.some((x) => x === id || x === 'minecraft:' + (fake ? as : name))), blocking: +(pose === 'block'), main_hand_item_max_duration: MAX, main_hand_item_use_duration: ticks ? MAX - ticks : 0, item_remaining_use_duration: () => (ticks ? 1 - ticks / 20 : 0), item_max_use_duration: () => MAX, item_in_use_duration: ticks / 20, is_using_item: +(ticks > 0), get_animation_frame: ticks < 1 ? 0 : ticks >= 18 ? 3 : ticks >= 13 ? 2 : 1, frame_alpha: 1, is_sneaking: +(pose === 'sneak'), item_is_charged: 0, base_swing_duration: 0.3, target_x_rotation: 0, target_y_rotation: 0, position_delta: () => 0, head_x_rotation: () => 0, head_y_rotation: () => 0, ...lower(a.queries) });
  const person = async (first) => {
    const view = hidden(size), playerJson = await jsonOf('clientEntity', 'minecraft:player');
    if (!playerJson) throw new Error('Faltan los datos de Minecraft. Descárgalos desde la pantalla de inicio');
    const vars = new Map(Object.entries({ is_first_person: +first, attack_time: pose === 'attack' ? 0.4 : 0, player_arm_height: 1, short_arm_offset_right: 0, short_arm_offset_left: 0, is_holding_right: +!off, is_holding_left: +off, gliding_speed_value: 1, item_use_normalized: ticks ? 0.999 : 0, is_sneaking: +(pose === 'sneak') }).map(([k, v]) => ['variable.' + k, v]));
    vars.set('context.player_offhand_arm_height', 1);
    const pl = still(view, 'rp_entity', playerJson, { vars, first, scene: { env: first ? 'studio' : a.env ?? 'day', hand } }), at = worn && still(view, 'rp_attachable', worn, { first, scene: { env: first ? 'studio' : a.env ?? 'day', hand } });
    Object.assign(pl.extra, queries(true)); if (pose === 'walk') Object.assign(pl.extra, { modified_move_speed: 1, ground_speed: 4, is_moving: 1 });
    try {
      await pl.refresh(true); pl.ctx.withThis = true;
      pl.tick(0); await settle(pl);
      const body = pl.models.find((m) => m.group.visible) ?? pl.models[0], pivots = (b, i) => { const g = body.geo.bones.find((x) => x.name.toLowerCase() === String(b).toLowerCase()); return g?.pivot?.[i] ?? 0; }; pl.extra.get_default_bone_pivot = pivots;
      const join = () => {
        at.hold(body, false);
        const got = new Set((at.held ?? []).map((x) => x.b));
        // Los modelos antiguos se unen por nombre: su hueso sigue al del jugador que se llama igual
        for (const m of at.models) for (const [n, b] of m.bones) { const to = !got.has(b) && body.bones.get(n); if (!to) continue; at.held = [...at.held ?? [], { b, m, parent: b.node.parent, base: b.base }]; b.base = [0, 0, 0]; b.rot = [0, 0, 0]; to.node.add(b.node); got.add(b); }
        if (!got.size) notes.push('El modelo no se une a ningún hueso del jugador: en el juego saldría a sus pies. Pon «binding» en su hueso principal o llámalo como un hueso del jugador (rightItem).');
      };
      if (at) { Object.assign(at.extra, queries(false), { get_default_bone_pivot: pivots }); await at.refresh(true); if (at.data) { join(); at.onSwap = join; at.root.visible = false; } notes.push(...at.notes); }
      const T = a.time ?? 0.5; if (at?.data) await advance(at, T); await advance(pl, T);
      if (at?.data) { at.tick(0); for (const x of at.held ?? []) x.b.node.visible = x.m.group.visible; }
      await pl.ground; pl.root.updateMatrixWorld(true);
      const spr = !at && ic.img && sprite(ic.img);
      if (!first) {
        if (spr) { const arm = body.bones.get(off ? 'leftarm' : 'rightarm'), k = off ? -1 : 1; place(spr, chain(grow(16), M().makeScale(-1, -1, 1), turn(-90, 0, 0), turn(0, 180, 0), move(k / 16, 0.125, -0.625), show(off, tool, false))); arm.node.add(spr); }
        const box = visibleBox(pl.root), list = (a.angles?.length ? a.angles : ['three_quarter']).slice(0, 4);
        return list.map((v) => { const c = h('canvas', { width: size, height: size }); shoot(view, camera(box, v), c.getContext('2d'), 0, 0); return [TITLES.third + (list.length > 1 ? ' · ' + TITLES[v] : ''), c]; });
      }
      const W = 16 / 9, cam = new THREE.PerspectiveCamera(70, W, 0.01, 200), eye = 1.62; cam.position.set(0, eye, 0); cam.lookAt(0, eye, 10); cam.updateMatrixWorld(true);
      if (spr) { const k = off ? -1 : 1, rig = new THREE.Group(); place(rig, cam.matrixWorld.clone()); place(spr, chain(move(0.56 * k, -0.52, -0.72), show(off, tool, true))); rig.add(spr); view.scene.add(rig); for (const m of pl.models) m.group.visible = false; }
      pl.world.grid.visible = false; if (at) at.world.grid.visible = false; view.scene.background = new THREE.Color(0x86a9d8);
      // Con la forma de una pantalla normal: en un cuadrado la mano quedaría fuera
      const c = h('canvas', { width: size, height: size }), high = Math.round(size / W); view.resize({ clientWidth: size, clientHeight: high }); cam.aspect = W; cam.updateProjectionMatrix(); const x = c.getContext('2d'); x.fillStyle = '#141820'; x.fillRect(0, 0, size, size); shoot(view, cam, x, 0, Math.round((size - high) / 2));
      return [[TITLES.first, c]];
    } finally { if (at) { at.release(); at.fx.dispose?.(); at.data?.blocks?.dispose(); } pl.dispose(); }
  };
  for (const v of views) {
    if (v === 'first' || v === 'third') for (const [t, c] of await person(v === 'first')) shots.push({ title: t, draw: (x, X, Y) => x.drawImage(c, X, Y) });
    else if (!ic.img) notes.push(`Sin icono no se puede dibujar «${TITLES[v] ?? v}».`);
    else if (v === 'icon') shots.push({ title: TITLES.icon, draw: async (x, X, Y, s) => { x.fillStyle = '#8b8b8b'; x.fillRect(X, Y, s, s); x.imageSmoothingEnabled = false; const k = Math.floor((s * 0.7) / ic.img.width) || 1, w = ic.img.width * k, b = await createImageBitmap(new ImageData(new Uint8ClampedArray(ic.img.data), ic.img.width, ic.img.height)); x.drawImage(b, X + (s - w) / 2, Y + (s - ic.img.height * k) / 2, w, ic.img.height * k); b.close(); } });
    else if (v === 'ground') { const view = hidden(size), world = new Stage(view), spr = sprite(ic.img), c = h('canvas', { width: size, height: size }); try { await world.set(a.env ?? 'day', 0.6, 0.2); spr.scale.setScalar(0.5); spr.position.set(0, 0.32, 0); spr.rotation.y = 0.6; view.scene.add(spr); shoot(view, camera(new THREE.Box3(new THREE.Vector3(-0.4, 0, -0.4), new THREE.Vector3(0.4, 0.7, 0.4)), 'three_quarter'), c.getContext('2d'), 0, 0); } finally { world.dispose(); view.dispose(); } shots.push({ title: TITLES.ground, draw: (x, X, Y) => x.drawImage(c, X, Y) }); } else throw new Error(`Vista desconocida: ${v}. Usa first, third, ground o icon`);
  }
  if (!shots.length) throw new Error(notes.join(' ') || 'No hay nada que dibujar');
  if (!worn && views.some((v) => v === 'first' || v === 'third')) notes.push('Sin attachable: el juego coloca el dibujo en la mano a su manera; la posición de aquí es aproximada.');
  return { image: await sheet(shots, size), text: [`${worn ? 'Con attachable' : 'Sin attachable: se ve el icono con grosor'}; icono: ${ic.path ?? 'ninguno'}; ${tool ? 'se sujeta como herramienta' : 'se sujeta como objeto corriente'}; mano ${off ? 'secundaria' : 'principal'}; postura ${pose}`, ...new Set(notes)].join('\n') };
}

// ---------- Partículas ----------
export async function particleShot(a) {
  const json = a.json ?? await jsonOf('particle', a.id), fx = json && compileEffect(json);
  if (!fx) throw new Error(a.json ? 'El archivo no tiene «particle_effect»' : `No existe la partícula «${a.id}»`);
  const kids = new Map([[fx.id, fx]]), notes = [], load = async (j, d) => { for (const id of childEffects(j)) { if (kids.has(id) || d > 4) continue; const c = await jsonOf('particle', id), f = c && compileEffect(c); if (f) { kids.set(id, f); await load(c, d + 1); } else notes.push(`No se encontró la partícula «${id}» que lanza un evento.`); } };
  await load(json, 0);
  const given = givenVars(json), size = clampSize(a.size), times = (a.times?.length ? a.times : [0.1, 0.5, 1, 2]).slice(0, 12).map((t) => Math.max(0, Math.min(30, +t || 0))).sort((x, y) => x - y), values = lower(a.variables), view = hidden(size), batches = new Map(), imgs = new Map();
  for (const f of kids.values()) { const atlas = f.texture?.startsWith('atlas.'), img = f.texture ? await texture(atlas ? 'textures/blocks/dirt' : f.texture) : null; imgs.set(f, img ?? missingTexture()); if (!img) notes.push(f.texture ? `No se encontró la textura «${f.texture}».` : `«${f.id}» no tiene textura.`); if (atlas) notes.push('El juego pone aquí la textura del bloque; se muestra tierra.'); }
  if (!fx.billboard) notes.push('Sin «particle_appearance_billboard» no se ve nada.'); if (!fx.plife) notes.push('Sin «particle_lifetime_expression» desaparecen al instante.'); if (fx.rate.type === 'manual') notes.push('Ritmo manual: el juego decide cuándo salen; aquí se simulan 8 por segundo.');
  const missing = given.vars.filter((k) => !(k in values)); if (missing.length) notes.push(`Variables que debe dar un script o una animación (aquí valen 1): ${missing.join(', ')}.`);
  const make = () => { const s = new ParticleSystem((id) => kids.get(id) ?? null); s.given = new Map(given.vars.map((k) => ['variable.' + k, +(values[k] ?? 1)])); Object.assign(s, { origin: [0, a.height ?? (fx.collision ? 1 : 0), 0], ground: a.ground !== false, repeat: true, path: a.moving ? 'line' : 'still' }); Object.assign(s.queries, lower(a.queries)); s.setEffect(fx); return s; };
  try {
    // Una misma pasada: se guarda cada momento y después se encuadran todos igual
    const s = make(), frames = [], box = new THREE.Box3(); let t = 0; const far = [];
    for (const to of times) { while (t < to - 1e-6) { const d = Math.min(1 / 30, to - t); s.advance(d); t += d; } s.prepare(); const lists = new Map(); for (const e of s.emitters) { if (!e.fx.billboard) continue; const l = lists.get(e.fx) ?? lists.set(e.fx, []).get(e.fx); for (const p of e.particles) l.push({ p: { ...p, size: [...p.size], color: [...p.color], uv: [...p.uv], rot: p.rot, dir: [...p.dir ?? [0, 1, 0]] }, pos: [...e.world(p)] }); } frames.push([to, lists, s.count]); for (const l of lists.values()) for (const { p, pos } of l) far.push([pos, Math.min(4, Math.max(...p.size.map(Math.abs)))]); }
    const R = far.map(([p]) => Math.hypot(...p.map((v, i) => v - s.origin[i]))).sort((x, y) => x - y)[Math.floor(far.length * 0.95)] ?? 0;
    box.expandByPoint(new THREE.Vector3(...s.origin)); for (const [p, r] of far) if (Math.hypot(...p.map((v, i) => v - s.origin[i])) <= Math.min(24, R + 0.01)) { box.expandByPoint(new THREE.Vector3(...p).addScalar(r)); box.expandByPoint(new THREE.Vector3(...p).addScalar(-r)); }
    if (box.getSize(new THREE.Vector3()).length() < 0.8) box.expandByScalar(0.4);
    view.renderer.setClearColor({ dark: 0x101318, sky: 0x78a7ff, light: 0xe8ebf0 }[a.background] ?? 0x101318); if (a.ground !== false) view.scene.add(new THREE.GridHelper(16, 16, 0x4a5568, 0x2a313d));
    const cam = camera(box, 'three_quarter'), m = cam.matrixWorld.elements, eye = { right: [m[0], m[1], m[2]], up: [m[4], m[5], m[6]], back: [m[8], m[9], m[10]], pos: [m[12], m[13], m[14]] }, shots = [];
    for (const [to, lists, n] of frames) { for (const f of lists.keys()) if (!batches.has(f)) { const b = new Batch(f); b.mesh.material.map = makeTexture(imgs.get(f)); batches.set(f, b); view.scene.add(b.mesh); } for (const [f, b] of batches) b.update(lists.get(f) ?? [], eye); const c = h('canvas', { width: size, height: size }); shoot(view, cam, c.getContext('2d'), 0, 0); shots.push({ title: `${to.toFixed(2)} s · ${n}`, draw: (x, X, Y) => x.drawImage(c, X, Y) }); }
    const q = box.getSize(new THREE.Vector3());
    return { image: await sheet(shots, size), text: [`${fx.id}: ${frames.map(([to, , n]) => `${n} partículas a los ${to} s`).join(', ')}. Ocupa ${q.x.toFixed(1)} × ${q.y.toFixed(1)} × ${q.z.toFixed(1)} bloques. Material ${fx.material}, textura ${fx.texture}.`, ...new Set(notes)].join('\n') };
  } finally { for (const b of batches.values()) b.dispose(); view.dispose(); }
}
