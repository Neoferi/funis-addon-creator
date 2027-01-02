/** Fotos como las dibuja el juego: criaturas con su controlador de renderizado, objetos en la mano y partículas. */
import { h, state, lib } from './core.js';
import { Scene3D, THREE, makeTexture, missingTexture } from './scene.js';
import { still, settle, advance, lower, varsOf, dressPlayer, worstBack, backwards, backText, POINTING, SWING } from './heldscene.js';
import { Stage } from './material.js';
import { pixelGeometry } from './model.js';
import { DIRS } from './snapshot.js';
import { Clip } from './model.js';
import { jsonOf, locate, texture, textAt, withPast } from './assets.js';
import { Batch, givenVars } from './particles.js';
import { ParticleSystem, compileEffect, childEffects } from '../shared/particles.js';
import { particleCost } from '../shared/particlecost.js';
import { blocksOf, brightness } from '../shared/partscene.js';
import { tryJsonc } from '../shared/jsonc.js';
import { hider } from '../shared/visible.js';

const TITLES = { front: 'Frente', back: 'Atrás', left: 'Lado izquierdo de la pantalla', right: 'Lado derecho', top: 'Arriba', bottom: 'Abajo', three_quarter: 'Tres cuartos', three_quarter_back: 'Tres cuartos, atrás', first: 'Primera persona', third: 'Tercera persona', ground: 'En el suelo', icon: 'Icono' };
const clampSize = (v) => Math.max(128, Math.min(768, Math.round(+v || 400)));

/** Hoja con varias fotos. shots: { title, draw(ctx, x, y, size) } */
async function sheet(shots, size, across = 0) {
  const n = shots.length, cols = across || Math.min(n, n > 4 ? Math.ceil(Math.sqrt(n * 1.4)) : n > 2 ? 2 : n), out = h('canvas', { width: cols * size, height: Math.ceil(n / cols) * size }), x = out.getContext('2d');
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
/** far: a cuántos bloques se pone. Entonces se acerca con el zum, para que el modelo llene la foto igual. */
function camera(box, v, far = 0) {
  const c = box.getCenter(new THREE.Vector3()), q = box.getSize(new THREE.Vector3()), R = Math.max(0.2, q.length() / 2), dir = new THREE.Vector3(...DIRS[v]).normalize(), D = far ? Math.max(far, R * 1.1) : (R / Math.sin(Math.PI / 12)) * 1.02, cam = new THREE.PerspectiveCamera(far ? (Math.asin((R * 1.02) / Math.max(D, R * 1.1)) * 360) / Math.PI : 30, 1, far ? Math.max(R / 50, (D - R) / 2) : R / 50, D + R * 60 + 100);
  cam.position.copy(c).addScaledVector(dir, D); if (cam.position.y < 0.05 && v !== 'bottom') cam.position.y = 0.05; cam.lookAt(c); cam.updateMatrixWorld(true);
  return cam;
}
const visibleBox = (root) => { const b = new THREE.Box3(); root.updateMatrixWorld(true); root.traverseVisible((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } }); return b; };

/** Une varias fotos con su nombre encima: las anchas, una debajo de otra; las demás, lado a lado. @param {{image:Uint8Array,label:string}[]} list */
export async function pair(list) {
  const l = await Promise.all(list.map(async (x) => ({ label: x.label, b: await createImageBitmap(new Blob([x.image], { type: 'image/png' })) }))), down = l[0].b.width > l[0].b.height * 1.2, H = 26, gap = 6, sum = (k) => l.reduce((a, x) => a + x.b[k], 0), top = (k) => Math.max(...l.map((x) => x.b[k]));
  const out = h('canvas', { width: down ? top('width') : sum('width') + gap * (l.length - 1), height: down ? sum('height') + H * l.length : top('height') + H }), x = out.getContext('2d'); let at = 0;
  x.fillStyle = '#0b0e14'; x.fillRect(0, 0, out.width, out.height); x.font = 'bold 15px sans-serif'; x.textBaseline = 'middle';
  for (const { label, b } of l) { const X = down ? 0 : at, Y = down ? at : 0; x.fillStyle = '#ffd866'; x.fillText(label, X + 8, Y + H / 2); x.drawImage(b, X, Y + H); at += down ? b.height + H : b.width + gap; b.close(); }
  const b = await new Promise((y) => out.toBlob(y, 'image/png')); if (!b) throw new Error('No se pudo crear la imagen');
  return new Uint8Array(await b.arrayBuffer());
}
/** La misma foto antes y ahora. past: archivos como estaban; first: datos que solo cambian en la de antes. */
export async function beforeAfter(shot, { past, first, labels = ['Antes', 'Ahora'], ...a }) {
  // Prueba sin guardar: «past» es como quedaría, así que va detrás
  if (a.dry) { const { dry, ...q } = a, now = await shot(q), next = await withPast(past, () => shot(q)); return { image: await pair([{ image: now.image, label: 'Ahora' }, { image: next.image, label: 'Quedaría' }]), text: next.text }; }
  let old = null, why = '';
  try { old = await withPast(past, () => shot({ ...a, ...first, loose: true })); } catch (e) { why = e.message; }
  const now = await shot(a);
  if (!old) return { ...now, text: `Antes no se podía dibujar: ${why}\n${now.text}` };
  return { image: await pair([{ image: old.image, label: labels[0] }, { image: now.image, label: labels[1] }]), text: old.text === now.text ? now.text : `${labels[0]}: ${old.text}\n${labels[1]}: ${now.text}` };
}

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
  // La distancia es la de la cámara de cada foto; se apunta si alguien la pregunta. Lo que se ponga en queries manda
  if (a.distance !== undefined && !(a.distance > 0 && a.distance <= 512)) throw new Error('distance va de más de 0 a 512 bloques');
  let dist = a.distance ?? 5, asks = false; q.distance_from_camera = () => { asks = true; return dist; };
  Object.assign(q, lower(a.queries), { property: (k) => props[k] ?? 0, has_property: (k) => +(k in props) });
  const hid = hider(a), size = clampSize(a.size), view = hidden(size), merged = S ? { ...server, 'minecraft:entity': { ...S, components: comps } } : null, p = still(view, 'bp_entity', client, { hider: hid, scene: { env: a.env ?? 'day' } });
  p.server = () => p.entity(client, merged); Object.assign(p.extra, q); p.hurt = !!a.hurt;
  if (a.on_fire) { p.fire = true; p.extra.is_on_fire = 1; }
  try {
    await p.refresh(true);
    if (!p.data?.parts?.length) throw new Error(p.notes.join(' ') || 'No hay nada que dibujar');
    if (!a.loose) hid?.check(p.data.parts.map((x) => x.geo));
    if (a.animations?.length) { const known = [...p.data.defs]; p.auto = false; for (const n of a.animations) { const k = known.find(([k, d]) => k === n.toLowerCase() || d.id === n)?.[0]; if (!k) throw new Error(`«${a.id}» no usa la animación «${n}». Usa: ${known.map(([k]) => k).join(', ') || 'ninguna'}`); p.manual.add(k); } }
    await p.dress(); await p.ground;
    const times = (a.times?.length ? a.times : [a.moving || a.animations?.length ? 0.5 : 0]).slice(0, 12).map((t) => Math.max(0, Math.min(60, +t || 0))).sort((x, y) => x - y), views = (a.views?.length ? a.views : times.length > 1 ? ['three_quarter'] : ['three_quarter', 'front', 'right', 'back']).slice(0, 8), shots = [], info = [], canvases = [];
    // El encuadre es el mismo para todos los momentos: primero se dibujan y luego se montan
    const all = new THREE.Box3(), frames = [], from = new Set();
    /** Pone la distancia de una cámara y vuelve a mirar lo que depende de ella. */
    const stand = async (cam) => { const d = a.distance ?? cam.position.length(); from.add(d.toFixed(1)); if (!asks || Math.abs(d - dist) < 1e-6) return; dist = d; p.tick(0); await settle(p); p.root.updateMatrixWorld(true); };
    for (const t of times) { await advance(p, t); if (asks) { const b = visibleBox(p.root); await stand(camera(b.isEmpty() ? new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1)) : b, views[0], a.distance)); from.clear(); } all.union(visibleBox(p.root)); frames.push(t); info.push(describe(p, t)); if (times.length === 1) break; }
    if (all.isEmpty()) throw new Error(hid ? 'Con eso oculto no queda ninguna pieza a la vista. ' + info[0] : 'A esa hora no se ve ninguna parte del modelo. ' + info[0]);
    if (p.flames) all.union(visibleBox(p.helpers));
    if (times.length > 1) { p.queries.life_time = 0; p.queries.modified_distance_moved = 0; p.still.vars.clear(); p.still.ready = false; p.clips = null; p.again = true; await settle(p); }
    if (a.distance && view.scene.fog) { view.scene.fog.near += a.distance; view.scene.fog.far += a.distance; }
    for (const t of frames) { if (times.length > 1) await advance(p, t); for (const v of views) { const c = h('canvas', { width: size, height: size }), cam = camera(all, v, a.distance); await stand(cam); if (p.flames) { const f = p.flames.position; p.flames.rotation.y = Math.atan2(cam.position.x - f.x, cam.position.z - f.z); } shoot(view, cam, c.getContext('2d'), 0, 0); canvases.push(c); shots.push({ title: (times.length > 1 ? t.toFixed(2) + ' s · ' : '') + TITLES[v], draw: (x, X, Y) => x.drawImage(c, X, Y) }); if (shots.length >= 24) break; } }
    const s = all.getSize(new THREE.Vector3()), hit = p.data.hit;
    return { image: await sheet(shots, size), text: [`Tamaño visible: ${s.x.toFixed(2)} × ${s.y.toFixed(2)} × ${s.z.toFixed(2)} bloques${hit ? `; caja de colisión ${hit.w} × ${hit.h}` : ''}${p.data.base !== 1 ? `; minecraft:scale ${p.data.base}` : ''}`, hid?.text, asks || a.distance ? `Distancia de la cámara (query.distance_from_camera): ${[...from].join(', ')} bloques${a.distance ? ', la pedida; la foto se acerca con zum' : ', la de la foto. Con distance se prueba otra'}.${asks ? '' : ' Esta criatura no la usa o está puesta en queries.'}` : '', ...info, Object.keys(props).length ? `Propiedades: ${Object.entries(props).slice(0, 20).map(([k, v]) => `${k}=${v}`).join(', ')}` : '', ...new Set(p.notes)].filter(Boolean).join('\n') };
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
  const rp = state.project?.rp, own = rp && state.files.get(rp.id)?.files.includes('textures/item_texture.json') ? tryJsonc(await textAt(rp.id, 'textures/item_texture.json').catch(() => '')) : null, van = await lib('vanilla/resource_pack/textures/item_texture.json').catch(() => null), e = own?.texture_data?.[key] ?? van?.texture_data?.[key], t = [].concat(e?.textures ?? [])[0], path = typeof t === 'string' ? t : t?.path;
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

/** Animación del jugador del resource pack (o de Minecraft), por identificador. */
async function playerAnim(id) {
  const j = await jsonOf('animation', id), def = j?.animations?.[id];
  if (!def) throw new Error(`No existe la animación «${id}». Debe estar en animations/ del resource pack`);
  return def;
}
export async function itemShot(a) {
  const id = a.id, hand = a.hand === 'off_hand' ? 'off_hand' : 'main_hand', off = hand === 'off_hand', anim = a.player_animation ? await playerAnim(a.player_animation) : null, pose = a.pose ?? a.base ?? 'idle', size = clampSize(a.size), views = (a.views?.length ? a.views : ['first', 'third', 'ground', 'icon']).slice(0, 8), notes = [], ic = await iconOf(id), worn = locate('attachable', id) ? await jsonOf('attachable', id) : null, comps = ic.item?.['minecraft:item']?.components ?? {};
  if (a.pose && a.base && a.pose !== a.base) throw new Error('pose y base son lo mismo: pon solo una');
  if ((a.times?.length || a.look) && !views.some((v) => v === 'first' || v === 'third')) throw new Error('times y look son para las vistas first y third');
  const hid = hider(a); if (hid && !worn) throw new Error(`«${id}» no tiene attachable: no hay modelo del que ocultar piezas`); if (hid && !views.some((v) => v === 'first' || v === 'third')) throw new Error('hide y only son para las vistas first y third');
  if (!worn && !ic.img) throw new Error(ic.why);
  const long = anim && (+anim.animation_length || new Clip(anim).length || 1), when = (a.times?.length ? a.times : anim ? [a.time ?? null].filter((x) => x !== null) : []).slice(0, 12).map((x) => Math.max(0, Math.min(60, +x || 0))).sort((x, y) => x - y);
  if (anim && !when.length) when.push(...[0, 0.25, 0.5, 0.75, 1].map((k) => Math.round(k * long * 100) / 100));
  const said = new Map(), say = (label, g) => { if (g !== null && !hid && !(said.get(label) >= g)) said.set(label, g); }, NAME = Object.fromEntries(POINTING);
  if (ic.why) notes.push(ic.why);
  const tool = comps['minecraft:hand_equipped'] === true || comps['minecraft:hand_equipped']?.value === true || (id.startsWith('minecraft:') && /sword|pickaxe|_axe|shovel|hoe|stick|rod|mace|trident/.test(id)), name = id.split(':').at(-1), shots = [];
  const person = async (first, pose, multi = false) => {
    const view = hidden(size), on = await dressPlayer({ view, id, worn, hider: hid, first, hand, pose, charge: a.charge, env: first ? 'studio' : a.env ?? 'day', queries: a.queries, look: a.look, anim, time: anim || when.length ? undefined : a.time, notes }), { pl, at, body } = on, out = [];
    /** Cada momento pedido, sobre la misma postura. Sin momentos, una sola foto. */
    const each = async (draw) => { if (!when.length) { await draw(''); return; } let t = 0; for (const to of when) { if (anim) await on.seek(to); else { if (pose === 'attack') pl.ctx.vars.set('variable.attack_time', to < SWING ? to / SWING : 0); if (to === when[0]) t = to; if (to > t) { if (at?.data) await advance(at, at.queries.life_time + to - t); await advance(pl, pl.queries.life_time + to - t); t = to; } else pl.tick(0); pl.root.updateMatrixWorld(true); } if (!first) say(`${anim ? 'Con la animación' : NAME[pose] ?? pose} en ${to} s`, backwards(on)); await draw(` · ${to} s`); } };
    try {
      if (hid && at?.data?.parts && !a.loose) hid.check(at.data.parts.map((x) => x.geo));
      const spr = !at && ic.img && sprite(ic.img);
      if (!first) {
        if (spr) { const arm = body.bones.get(off ? 'leftarm' : 'rightarm'), k = off ? -1 : 1; place(spr, chain(grow(16), M().makeScale(-1, -1, 1), turn(-90, 0, 0), turn(0, 180, 0), move(k / 16, 0.125, -0.625), show(off, tool, false))); arm.node.add(spr); }
        const list = (a.angles?.length ? a.angles : ['three_quarter']).slice(0, 4); if (at && !anim && !when.length && NAME[pose]) say(NAME[pose], await worstBack(on, pose));
        // Todos los momentos con el mismo encuadre, para que se puedan comparar
        const box = new THREE.Box3(); if (when.length) { const keep = [...said]; await each(async () => box.union(visibleBox(pl.root))); said.clear(); for (const x of keep) said.set(...x); if (anim) await on.seek(0); } else box.copy(visibleBox(pl.root));
        await each(async (t) => { for (const v of list) { const c = h('canvas', { width: size, height: size }); shoot(view, camera(box, v), c.getContext('2d'), 0, 0); out.push([(multi ? NAME[pose] : TITLES.third) + t + (list.length > 1 ? ' · ' + TITLES[v] : ''), c]); } });
        return out;
      }
      const W = 16 / 9, cam = new THREE.PerspectiveCamera(70, W, 0.01, 200), eye = 1.62; cam.position.set(0, eye, 0); cam.lookAt(0, eye, 10); cam.updateMatrixWorld(true);
      if (spr) { const k = off ? -1 : 1, rig = new THREE.Group(); place(rig, cam.matrixWorld.clone()); place(spr, chain(move(0.56 * k, -0.52, -0.72), show(off, tool, true))); rig.add(spr); view.scene.add(rig); for (const m of pl.models) m.group.visible = false; }
      pl.world.grid.visible = false; if (at) at.world.grid.visible = false; view.scene.background = new THREE.Color(0x86a9d8);
      // Con la forma de una pantalla normal: en un cuadrado la mano quedaría fuera
      const high = Math.round(size / W); view.resize({ clientWidth: size, clientHeight: high }); cam.aspect = W; cam.updateProjectionMatrix();
      await each(async (t) => { const c = h('canvas', { width: size, height: size }), x = c.getContext('2d'); x.fillStyle = '#141820'; x.fillRect(0, 0, size, size); shoot(view, cam, x, 0, Math.round((size - high) / 2)); out.push([TITLES.first + t, c]); });
      return out;
    } finally { on.dispose(); }
  };
  // Sin pedir postura, la tercera persona enseña las tres en las que un objeto mal puesto se nota
  const three = !a.pose && !a.base && !anim && !when.length;
  for (const v of views) {
    if (v === 'first' || v === 'third') for (const p of v === 'third' && three ? POINTING.map((x) => x[0]) : [pose]) for (const [t, c] of await person(v === 'first', p, v === 'third' && three)) shots.push({ title: t, draw: (x, X, Y) => x.drawImage(c, X, Y) });
    else if (!ic.img) notes.push(`Sin icono no se puede dibujar «${TITLES[v] ?? v}».`);
    else if (v === 'icon') shots.push({ title: TITLES.icon, draw: async (x, X, Y, s) => { x.fillStyle = '#8b8b8b'; x.fillRect(X, Y, s, s); x.imageSmoothingEnabled = false; const k = Math.floor((s * 0.7) / ic.img.width) || 1, w = ic.img.width * k, b = await createImageBitmap(new ImageData(new Uint8ClampedArray(ic.img.data), ic.img.width, ic.img.height)); x.drawImage(b, X + (s - w) / 2, Y + (s - ic.img.height * k) / 2, w, ic.img.height * k); b.close(); } });
    else if (v === 'ground') { const view = hidden(size), world = new Stage(view), spr = sprite(ic.img), c = h('canvas', { width: size, height: size }); try { await world.set(a.env ?? 'day', 0.6, 0.2); spr.scale.setScalar(0.5); spr.position.set(0, 0.32, 0); spr.rotation.y = 0.6; view.scene.add(spr); shoot(view, camera(new THREE.Box3(new THREE.Vector3(-0.4, 0, -0.4), new THREE.Vector3(0.4, 0.7, 0.4)), 'three_quarter'), c.getContext('2d'), 0, 0); } finally { world.dispose(); view.dispose(); } shots.push({ title: TITLES.ground, draw: (x, X, Y) => x.drawImage(c, X, Y) }); } else throw new Error(`Vista desconocida: ${v}. Usa first, third, ground o icon`);
  }
  if (worn && !three && !anim && views.includes('third') && !NAME[pose]) notes.push('La postura pedida no se revisa por si apunta hacia atrás: se mira en idle, walk y attack.');
  if (anim) notes.push(`Animación del jugador «${a.player_animation}» (${long} s) encima de la postura «${pose}», como hace el juego: sus giros se suman. Para sustituir la postura usa (objetivo - this) * mezcla.`);
  if (pose === 'attack' && when.some((t) => t >= SWING)) notes.push(`El golpe del juego dura ${String(SWING).replace('.', ',')} s: después el brazo vuelve al reposo.`);
  for (const [k, g] of said) notes.unshift('Aviso: ' + backText(k, g));
  if (!shots.length) throw new Error(notes.join(' ') || 'No hay nada que dibujar');
  if (hid) notes.unshift(hid.text + ' Con piezas ocultas no se revisa si la punta queda hacia atrás.');
  if (!worn && views.some((v) => v === 'first' || v === 'third')) notes.push('Sin attachable: el juego coloca el dibujo en la mano a su manera; la posición de aquí es aproximada.');
  return { image: await sheet(shots, size), text: [`${worn ? 'Con attachable' : 'Sin attachable: se ve el icono con grosor'}; icono: ${ic.path ?? 'ninguno'}; ${tool ? 'se sujeta como herramienta' : 'se sujeta como objeto corriente'}; mano ${off ? 'secundaria' : 'principal'}; postura ${three && views.includes('third') ? 'quieto, andando y golpeando' : pose}`, ...new Set(notes)].join('\n') };
}

// ---------- Partículas ----------
/** Fondos sobre los que se mira un efecto: lo que suma luz casi no se ve contra el cielo de día. */
const BACKS = ['dark', 'sky', 'block'], BACK_NAME = { dark: 'oscuro', sky: 'cielo de día', light: 'claro', block: 'bloque' };
/** Pone el fondo de la escena. «block» es una pared de piedra que llena la foto. */
async function backdrop(view) {
  const img = await texture('textures/blocks/stone'), map = img ? makeTexture({ width: img.width, height: img.width, data: img.data.slice(0, img.width * img.width * 4) }) : null; if (map) map.repeat.set(6, 6);
  const plain = { dark: 0x101318, sky: 0x78a7ff, light: 0xe8ebf0, block: 0x7d7d7d };
  return (view.wall = { set: (n) => { view.scene.background = n === 'block' && map ? map : null; view.renderer.setClearColor(plain[n] ?? plain.dark, 1); }, dispose: () => map?.dispose() });
}
/** Un efecto y los que lanzan sus eventos, con sus texturas. */
async function family(json, name, kids, imgs, notes) {
  const fx = json && compileEffect(json); if (!fx) throw new Error(`No existe la partícula «${name}»`);
  const own = new Map([[fx.id, fx]]), load = async (j, d) => { for (const id of childEffects(j)) { if (own.has(id) || d > 4) continue; const c = await jsonOf('particle', id), f = c && compileEffect(c); if (f) { own.set(id, f); await load(c, d + 1); } else notes.push(`No se encontró la partícula «${id}» que lanza un evento.`); } };
  await load(json, 0);
  for (const f of own.values()) { kids.add(f); if (imgs.has(f.texture)) continue; const atlas = f.texture?.startsWith('atlas.'), img = f.texture ? await texture(atlas ? 'textures/blocks/dirt' : f.texture) : null; imgs.set(f.texture, img ?? missingTexture()); if (!img) notes.push(f.texture ? `No se encontró la textura «${f.texture}».` : `«${f.id}» no tiene textura.`); }
  if (fx.rate.type === 'manual') notes.push(`«${fx.id}» tiene ritmo manual: se simulan 8 por segundo.`);
  return { fx, own, vars: givenVars(json).vars };
}
/**
 * Varias partículas a la vez, cada una con su sitio, su momento y sus variables, junto a una criatura o un jugador como medida.
 * a: { effects: [{ id, json, variables, at, start, every, until }], times, backgrounds, entity, item, pose, player_animation, size, view, light, ground }.
 */
export async function effectShot(a) {
  const list = a.effects.slice(0, 24), size = clampSize(a.size), notes = [], kids = new Set(), imgs = new Map(), fams = [], num = (v, d) => (Number.isFinite(+v) && v !== null ? +v : d);
  for (const e of list) { fams.push(await family(e.json ?? await jsonOf('particle', e.id), e.id, kids, imgs, notes)); const miss = fams.at(-1).vars.filter((k) => !(k in varsOf(e.variables))); if (miss.length) notes.push(`«${e.id}»: falta dar ${miss.join(', ')}; aquí valen 1.`); const odd = Object.keys(varsOf(e.variables)).filter((k) => !fams.at(-1).vars.includes(k)); if (odd.length) notes.push(`«${e.id}» no usa ${odd.join(', ')}: no cambia nada.`); if (e.until !== undefined && !e.every) notes.push(`«${e.id}»: until solo cuenta con every, porque un efecto lanzado no se puede parar.`); }
  const starts = list.map((e) => { const s = Math.max(0, num(e.start, 0)), ev = num(e.every, 0); if (!(ev > 0)) return [s]; const end = num(e.until, s + 1), l = []; for (let t = s; t <= end + 1e-6 && l.length < 60; t += Math.max(0.05, ev)) l.push(+t.toFixed(3)); return l.length ? l : [s]; });
  const def = Math.max(...starts.flat()), times = (a.times?.length ? a.times : [0.1, 0.35, 0.7, 1.2].map((t) => +(t * Math.max(1, def + 0.6)).toFixed(2))).slice(0, 8).map((t) => Math.max(0, Math.min(30, +t || 0))).sort((x, y) => x - y);
  const backs = (a.backgrounds?.length ? a.backgrounds : BACKS).slice(0, 4), view = hidden(size), batches = new Map();
  const mount = () => list.flatMap((e, i) => starts[i].map((at) => { const s = new ParticleSystem((id) => fams[i].own.get(id) ?? null), v = varsOf(e.variables); s.given = new Map(fams[i].vars.map((k) => ['variable.' + k, +(v[k] ?? 1)])); Object.assign(s, { origin: (e.at ?? [0, 1, 0]).map(Number), ground: a.ground !== false, repeat: false, path: 'still' }); s.setEffect(fams[i].fx); return { sys: s, at }; }));
  let who = null, on = null, wall;
  try {
    // Quien sirve de medida, en el centro y mirando hacia -Z
    if (a.item || a.player_animation) { const id = a.item ?? 'minecraft:air', worn = a.item ? await jsonOf('attachable', id) : null, anim = a.player_animation ? await playerAnim(a.player_animation) : null; on = await dressPlayer({ view, id, worn, first: false, hand: 'main_hand', pose: a.pose ?? 'idle', env: 'studio', anim, notes }); who = on.pl.root; if (a.item && !worn) notes.push(`«${id}» no tiene attachable: el jugador sale con la mano vacía.`); }
    else if (a.entity) { const client = await jsonOf('clientEntity', a.entity); if (!client) throw new Error(`No hay entidad de cliente para «${a.entity}»`); const p = still(view, 'bp_entity', client, { scene: { env: 'studio' } }); on = { dispose: () => p.dispose() }; await p.refresh(true); await p.dress(); await p.ground; await settle(p); who = p.root; }
    wall = await backdrop(view); const run = mount(), frames = [], far = [], box = who ? visibleBox(who) : new THREE.Box3(); let t = 0;
    for (const to of times) {
      while (t < to - 1e-6) { const d = Math.min(1 / 30, to - t); for (const x of run) if (t + d > x.at) x.sys.advance(Math.min(d, t + d - x.at)); t += d; }
      const lists = new Map(); let n = 0;
      for (const x of run) { if (x.at > to) continue; x.sys.prepare(); n += x.sys.count; for (const e of x.sys.emitters) { if (!e.fx.billboard) continue; const l = lists.get(e.fx) ?? lists.set(e.fx, []).get(e.fx); for (const p of e.particles) { const pos = [...e.world(p)]; l.push({ p: { ...p, size: [...p.size], color: [...p.color], uv: [...p.uv], rot: p.rot, dir: [...e.facing(p)] }, pos }); far.push([pos, Math.min(4, Math.max(...p.size.map(Math.abs))), x.sys.origin]); } } }
      frames.push([to, lists, n]);
    }
    for (const x of run) box.expandByPoint(new THREE.Vector3(...x.sys.origin));
    const away = ([p, , o]) => Math.hypot(...p.map((v, i) => v - o[i])), R = far.map(away).sort((x, y) => x - y)[Math.floor(far.length * 0.95)] ?? 0;
    for (const f of far) if (away(f) <= Math.min(24, R + 0.01)) { box.expandByPoint(new THREE.Vector3(...f[0]).addScalar(f[1])); box.expandByPoint(new THREE.Vector3(...f[0]).addScalar(-f[1])); }
    if (box.getSize(new THREE.Vector3()).length() < 0.8) box.expandByScalar(0.4);
    if (a.ground !== false) view.scene.add(new THREE.GridHelper(16, 16, 0x4a5568, 0x2a313d));
    const cam = camera(box, DIRS[a.view] ? a.view : 'three_quarter'), m = cam.matrixWorld.elements, eye = { right: [m[0], m[1], m[2]], up: [m[4], m[5], m[6]], back: [m[8], m[9], m[10]], pos: [m[12], m[13], m[14]] }, k = brightness(a.light ?? 15), shots = [];
    for (const f of kids) { const b = new Batch(f); b.mesh.material.map = makeTexture(imgs.get(f.texture)); batches.set(f, b); view.scene.add(b.mesh); }
    for (const back of backs) for (const [to, lists, n] of frames) { if (shots.length >= 24) break; wall.set(back); if (on?.pl?.overlay) await on.seek(to); for (const [f, b] of batches) b.update(lists.get(f) ?? [], eye, [k, k, k]); const c = h('canvas', { width: size, height: size }); shoot(view, cam, c.getContext('2d'), 0, 0); shots.push({ title: `${to.toFixed(2)} s · ${n} · ${BACK_NAME[back]}`, draw: (x, X, Y) => x.drawImage(c, X, Y) }); }
    const q = box.getSize(new THREE.Vector3()), cost = particleCost(null, { systems: mount(), images: imgs, seconds: Math.max(4, def + 3) });
    return { image: await sheet(shots, size, frames.length), text: [`${list.length} efectos, ${run.length} lanzamientos: ${frames.map(([to, , n]) => `${n} partículas a los ${to} s`).join(', ')}. Todo ocupa ${q.x.toFixed(1)} × ${q.y.toFixed(1)} × ${q.z.toFixed(1)} bloques.`, `Coste total: hasta ${cost.count} partículas y ${cost.emitters} emisores a la vez; de cerca lo transparente cubre la pantalla ${cost.layers} veces.`, ...cost.notes.map((x) => (x.level === 'warn' ? 'Aviso para móviles: ' : 'Aviso: ') + x.message), ...new Set(notes)].join('\n') };
  } finally { wall?.dispose(); for (const b of batches.values()) b.dispose(); if (on) on.dispose(); view.dispose(); }
}
export async function particleShot(a) {
  const json = a.json ?? await jsonOf('particle', a.id), fx = json && compileEffect(json);
  if (!fx) throw new Error(a.json ? 'El archivo no tiene «particle_effect»' : `No existe la partícula «${a.id}»`);
  const kids = new Map([[fx.id, fx]]), notes = [], load = async (j, d) => { for (const id of childEffects(j)) { if (kids.has(id) || d > 4) continue; const c = await jsonOf('particle', id), f = c && compileEffect(c); if (f) { kids.set(id, f); await load(c, d + 1); } else notes.push(`No se encontró la partícula «${id}» que lanza un evento.`); } };
  await load(json, 0);
  const given = givenVars(json), size = clampSize(a.size), times = (a.times?.length ? a.times : [0.1, 0.5, 1, 2]).slice(0, 12).map((t) => Math.max(0, Math.min(30, +t || 0))).sort((x, y) => x - y), values = varsOf(a.variables), view = hidden(size), batches = new Map(), imgs = new Map();
  for (const f of kids.values()) { const atlas = f.texture?.startsWith('atlas.'), img = f.texture ? await texture(atlas ? 'textures/blocks/dirt' : f.texture) : null; imgs.set(f, img ?? missingTexture()); if (!img) notes.push(f.texture ? `No se encontró la textura «${f.texture}».` : `«${f.id}» no tiene textura.`); if (atlas) notes.push('El juego pone aquí la textura del bloque; se muestra tierra.'); }
  if (!fx.billboard) notes.push('Sin «particle_appearance_billboard» no se ve nada.'); if (!fx.plife) notes.push('Sin «particle_lifetime_expression» desaparecen al instante.'); if (fx.rate.type === 'manual') notes.push('Ritmo manual: el juego decide cuándo salen; aquí se simulan 8 por segundo.');
  const missing = given.vars.filter((k) => !(k in values)); if (missing.length) notes.push(`Variables que debe dar un script o una animación (aquí valen 1): ${missing.join(', ')}.`); const odd = Object.keys(values).filter((k) => !given.vars.includes(k)); if (odd.length) notes.push(`El efecto no usa ${odd.join(', ')}: no cambia nada.`);
  const make = () => { const s = new ParticleSystem((id) => kids.get(id) ?? null); s.given = new Map(given.vars.map((k) => ['variable.' + k, +(values[k] ?? 1)])); Object.assign(s, { origin: [0, a.height ?? (fx.collision ? 1 : 0), 0], ground: a.ground !== false, repeat: true, path: a.moving ? 'line' : 'still' }); Object.assign(s.queries, lower(a.queries)); s.blocks = blocksOf(a.scene); s.setEffect(fx); return s; };
  try {
    // Una misma pasada: se guarda cada momento y después se encuadran todos igual
    const s = make(), frames = [], box = new THREE.Box3(); let t = 0; const far = [];
    for (const to of times) { while (t < to - 1e-6) { const d = Math.min(1 / 30, to - t); s.advance(d); t += d; } s.prepare(); const lists = new Map(); for (const e of s.emitters) { if (!e.fx.billboard) continue; const l = lists.get(e.fx) ?? lists.set(e.fx, []).get(e.fx); for (const p of e.particles) l.push({ p: { ...p, size: [...p.size], color: [...p.color], uv: [...p.uv], rot: p.rot, dir: [...e.facing(p)] }, pos: [...e.world(p)] }); } frames.push([to, lists, s.count]); for (const l of lists.values()) for (const { p, pos } of l) far.push([pos, Math.min(4, Math.max(...p.size.map(Math.abs)))]); }
    const R = far.map(([p]) => Math.hypot(...p.map((v, i) => v - s.origin[i]))).sort((x, y) => x - y)[Math.floor(far.length * 0.95)] ?? 0;
    box.expandByPoint(new THREE.Vector3(...s.origin)); for (const [p, r] of far) if (Math.hypot(...p.map((v, i) => v - s.origin[i])) <= Math.min(24, R + 0.01)) { box.expandByPoint(new THREE.Vector3(...p).addScalar(r)); box.expandByPoint(new THREE.Vector3(...p).addScalar(-r)); }
    if (box.getSize(new THREE.Vector3()).length() < 0.8) box.expandByScalar(0.4);
    const backs = a.background === 'all' ? BACKS : [a.background ?? 'dark'], wall = await backdrop(view); if (a.ground !== false) view.scene.add(new THREE.GridHelper(16, 16, 0x4a5568, 0x2a313d));
    const cam = camera(box, 'three_quarter'), m = cam.matrixWorld.elements, eye = { right: [m[0], m[1], m[2]], up: [m[4], m[5], m[6]], back: [m[8], m[9], m[10]], pos: [m[12], m[13], m[14]] }, shots = [], l = brightness(a.light ?? 15), shade = [l, l, l];
    for (const b of blocksOf(a.scene)) { const d = b.max.map((v, i) => v - b.min[i]), g = new THREE.BoxGeometry(...d), c = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: 0x8a93a3 })); c.position.set(...b.min.map((v, i) => v + d[i] / 2)); view.scene.add(c); }
    for (const back of backs) for (const [to, lists, n] of frames) { if (shots.length >= 24) break; wall.set(back); for (const f of lists.keys()) if (!batches.has(f)) { const b = new Batch(f); b.mesh.material.map = makeTexture(imgs.get(f)); batches.set(f, b); view.scene.add(b.mesh); } for (const [f, b] of batches) b.update(lists.get(f) ?? [], eye, shade); const c = h('canvas', { width: size, height: size }); shoot(view, cam, c.getContext('2d'), 0, 0); shots.push({ title: `${to.toFixed(2)} s · ${n}${backs.length > 1 ? ' · ' + BACK_NAME[back] : ''}`, draw: (x, X, Y) => x.drawImage(c, X, Y) }); }
    const q = box.getSize(new THREE.Vector3()), cost = particleCost(json, { resolve: (id) => kids.get(id) ?? null, images: new Map([...kids.values()].map((f) => [f.texture, imgs.get(f)])), given: s.given });
    notes.push(`Coste: hasta ${cost.count} a la vez; de cerca lo transparente cubre la pantalla ${cost.layers} veces.`, ...cost.notes.map((x) => (x.level === 'warn' ? 'Aviso para móviles: ' : '') + x.message));
    return { image: await sheet(shots, size, backs.length > 1 ? frames.length : 0), text: [`${fx.id}: ${frames.map(([to, , n]) => `${n} partículas a los ${to} s`).join(', ')}. Ocupa ${q.x.toFixed(1)} × ${q.y.toFixed(1)} × ${q.z.toFixed(1)} bloques. Material ${fx.material}, textura ${fx.texture}.`, ...new Set(notes)].join('\n') };
  } finally { view.wall?.dispose(); for (const b of batches.values()) b.dispose(); view.dispose(); }
}
