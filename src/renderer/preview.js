/** Vista previa 3D de entidades, attachables, modelos, animaciones y bloques. */
import { h, button, fail, idx, state } from './core.js';
import { Scene3D, THREE, makeTexture, missingTexture } from './scene.js';
import { buildModel, textureMesh, Clip, Controller, resetPose } from './model.js';
import { geometry, geometriesIn, inherit, jsonAt, jsonOf, texture, textureFile } from './assets.js';
import { MolangContext, compileMolang, feed, simulated } from '../shared/molang.js';
import { ENVS, Stage, gameMaterial } from './material.js';
import { Effects } from './effects.js';
import { colorOf, materialOf, matches, readMaterials } from '../shared/materials.js';
import { tryJsonc } from '../shared/jsonc.js';
import { BlockWorld } from './blocks.js';

/** Contexto para controladores de renderizado: texture.x, geometry.x y array.x. */
class RenderContext extends MolangContext {
  constructor(queries, vars, arrays) { super(queries); this.vars = vars; this.arrays = arrays; }
  get(name, args) {
    if (/^(texture|geometry|material)\./.test(name)) return name;
    if (name === 'this') return this.self ?? 0;
    if (name.startsWith('array.')) return (this.arrays.get(name) ?? []).map((x) => compileMolang(x)(this));
    return super.get(name, args);
  }
}
const arr = (v) => (Array.isArray(v) ? v : []);
/** Tinte del juego para lo que arde si el controlador no indica otro (medido en Minecraft 26.71). */
const FIRE_TINT = [0.82, 0.2, 0, 0.75];
/** Como lowerMap, solo con los valores de texto: el resto está mal escrito y lo marca el editor. */
const textMap = (o) => new Map(Object.entries(o ?? {}).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k.toLowerCase(), v]));
const lowerMap = (o) => new Map(Object.entries(o ?? {}).map(([k, v]) => [k.toLowerCase(), v]));

/** El brillo de encantado de Minecraft va con su propio material y solo en lo encantado: no es una capa del dibujo. */
const skins = (paths) => paths.filter((p, i) => !i || !/(^|\/)enchanted_(item|actor)_glint(\.\w+)?$/i.test(p));
/** Superpone varias texturas del mismo tamaño, como los materiales de varias capas. */
function layered(list) {
  const [base, ...rest] = list;
  const same = rest.filter((t) => t.width === base.width && t.height === base.height);
  if (!same.length) return base;
  const d = new Uint8ClampedArray(base.data);
  for (const t of same) for (let i = 0; i < d.length; i += 4) {
    const a = t.data[i + 3] / 255;
    if (!a) continue;
    for (let c = 0; c < 3; c++) d[i + c] = t.data[i + c] * a + d[i + c] * (1 - a);
    d[i + 3] = Math.max(d[i + 3], t.data[i + 3]);
  }
  return { width: base.width, height: base.height, data: d };
}

/** Opciones de la escena: se recuerdan entre archivos. */
const scene = { env: 'day', player: false, hand: 'main_hand', box: false, around: false, sound: false, tint: '#ffffff' };
try { const s = JSON.parse(localStorage.getItem('scene') ?? '{}'); for (const k of Object.keys(scene)) if (typeof s?.[k] === typeof scene[k]) scene[k] = s[k]; } catch { /* sin guardar */ }
const PLAIN = { mode: 'cut', emissive: '', add: false, one: false, tint: false };
const keep = () => { try { localStorage.setItem('scene', JSON.stringify(scene)); } catch { /* sin espacio */ } };
const free = (o) => { o.removeFromParent(); o.traverse((x) => { x.geometry?.dispose(); for (const m of [].concat(x.material ?? [])) { m.map?.dispose(); m.uniforms?.map.value?.dispose(); m.dispose(); } }); };
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);

export class Preview {
  /** still: para fotos sin abrir nada en pantalla ({ scene, view, vars }); entonces quien llama avanza el tiempo y dibuja. */
  constructor(host, { type, getText, onNote, still = null }) {
    this.type = type; this.still = still; this.scene = still ? { ...scene, player: false, sound: false, box: false, tint: '#ffffff', ...still.scene } : scene;
    this.getText = getText;
    this.onNote = onNote;
    this.stage = h('div.stage');
    this.side = h('div.side');
    host.append(this.stage, this.side);
    this.view = still?.view ?? new Scene3D(this.stage);
    this.world = new Stage(this.view);
    this.log = h('ul.simlog');
    this.fx = new Effects(this.view, { onLog: (kind, name) => { this.log.prepend(h('li', {}, (kind === 'sound' ? '♪ ' : '✦ ') + name)); while (this.log.childElementCount > 6) this.log.lastChild.remove(); } });
    this.fx.mute(!this.scene.sound);
    this.view.before = () => { this.fx.draw(); if (this.flames) { const c = this.view.camera.position, p = this.flames.position; this.flames.rotation.y = Math.atan2(c.x - p.x, c.z - p.z); this.flames.scale.z = Math.min(1, Math.hypot(c.x - p.x, c.z - p.z) / (this.flameDepth * 4)); } };
    this.helpers = new THREE.Group(); this.view.scene.add(this.helpers);
    this.queries = { life_time: 0, is_on_ground: 1, is_alive: 1, health: 20, max_health: 20, delta_time: 0.016, modified_move_speed: 0, modified_distance_moved: 0, ground_speed: 0, scale: 1, item_slot_to_bone_name: (s) => ({ main_hand: 'rightitem', off_hand: 'leftitem', head: 'head', chest: 'body', legs: 'waist', feet: 'waist' })[s] ?? '' };
    this.extra = {};
    this.manual = new Set();
    this.auto = true;
    this.playing = true;
    this.gen = 0;
    this.pick = {};
    if (!still) this.refresh(true);
  }

  async refresh(first = false) {
    if (this.still && !first) { this.again = true; return; }
    const gen = ++this.gen;
    const json = tryJsonc(this.getText());
    if (!json) { this.note('El JSON tiene errores; se muestra la última versión válida.'); return; }
    try {
      const make = { rp_entity: 'entity', rp_attachable: 'entity', bp_entity: 'server', rp_model: 'model', rp_animation: 'animation', bp_block: 'block' }[this.type];
      const r = await this[make](json);
      if (gen !== this.gen || this.dead) return;
      if (r) this.show(r, first);
    } catch (e) { if (gen === this.gen) this.note('No se pudo crear la vista: ' + e.message); }
  }
  note(m) { this.onNote?.(m); }

  async server(json) {
    const id = json['minecraft:entity']?.description?.identifier;
    const j = id && await jsonOf('clientEntity', id);
    if (!j) { this.note(`No hay entidad de cliente para «${id ?? '?'}» en el resource pack.`); return null; }
    return this.entity(j, json);
  }

  async entity(json, server = null) {
    const d = (json['minecraft:client_entity'] ?? json['minecraft:attachable'])?.description;
    if (!d) { this.note('Falta «description».'); return null; }
    const textures = textMap(d.textures), geos = textMap(d.geometry), notes = [], own = await this.materials();
    const mats = textMap(d.materials);
    const vars = this.still?.vars ?? new Map(), ctx = new MolangContext(this.queries);
    ctx.vars = vars; vars.set('context.item_slot', this.scene.hand); vars.set('context.is_first_person', this.still?.first ? 1 : 0);
    if (!this.still?.ready) for (const x of arr(d.scripts?.initialize)) compileMolang(x)(ctx);
    if (this.still) { Object.assign(this.queries, this.extra); if (!this.still.ready) for (const x of arr(d.scripts?.pre_animation)) compileMolang(x)(ctx); this.still.ready = true; }
    const layers = [];
    const rcs = arr(d.render_controllers).map((r) => (typeof r === 'string' ? [r, null] : Object.entries(r ?? {})[0] ?? [])).filter(([k]) => k);
    for (const [name, cond] of rcs) {
      const when = cond != null ? compileMolang(cond) : null, active = !when || !!when(ctx);
      const file = await jsonOf('renderController', name);
      const rc = file?.render_controllers?.[name];
      if (!rc) { if (active) notes.push(`No se encontró «${name}».`); continue; }
      const arrays = new Map();
      for (const g of Object.values(rc.arrays ?? {})) for (const [k, v] of Object.entries(g ?? {})) arrays.set(k.toLowerCase(), arr(v));
      const rctx = new RenderContext(this.queries, vars, arrays);
      const geoRun = compileMolang(rc.geometry ?? 'Geometry.default'), texRun = (Array.isArray(rc.textures) ? rc.textures : ['Texture.default']).map(compileMolang);
      const look = () => [String(geoRun(rctx)).replace(/^geometry\./, ''), ...texRun.map((t) => String(t(rctx)).replace(/^texture\./, ''))];
      const [geoKey, ...tex] = look();
      const vis = arr(rc.part_visibility).flatMap((p) => Object.entries(p ?? {}));
      const kinds = arr(rc.materials).flatMap((m) => Object.entries(m ?? {})).map(([p, m]) => { const full = mats.get(String(compileMolang(m)(rctx)).replace(/^material\./i, '')); return [p, full ? materialOf(full, own) : PLAIN]; });
      layers.push({ name, kinds, rc, when, active, look, geo: geos.get(geoKey) ?? geos.get('default') ?? [...geos.values()][0], tex: tex.map((t) => textures.get(t)).filter(Boolean), vis, ctx: rctx });
    }
    if (!layers.length) layers.push({ geo: geos.get('default') ?? [...geos.values()][0], tex: [textures.get('default') ?? [...textures.values()][0]].filter(Boolean), vis: [], ctx });
    const top = layers.find((l) => l.active !== false) ?? layers[0];
    if (this.pick.texture && textures.has(this.pick.texture)) { top.tex = [textures.get(this.pick.texture)]; top.look = null; }
    if (this.pick.geometry && geos.has(this.pick.geometry)) { top.geo = geos.get(this.pick.geometry); top.look = null; }

    const parts = [];
    for (const l of layers) {
      const g = await geometry(l.geo);
      if (!g) { if (l.active !== false) notes.push(`No se encontró el modelo «${l.geo ?? '?'}».`); continue; }
      if (l.active !== false && g.loose && g.bones?.some((b) => b.binding)) notes.push('El juego no une este modelo a la mano: su «format_version» debe ser 1.16.0 o superior.');
      const flats = (await Promise.all((g.bones ?? []).flatMap((b) => arr(b.texture_meshes).filter((d) => typeof d?.texture === 'string').map(async (d) => ({ bone: b.name.toLowerCase(), pivot: b.pivot, def: d, img: await texture(textures.get(d.texture.toLowerCase()) ?? d.texture) }))))).filter((x) => x.img);
      const all = await Promise.all(skins(l.tex).map(texture)), imgs = all[0] ? all.filter(Boolean) : []; // sin la principal, las que van encima (brillos, adornos) no valen por sí solas
      if (!imgs.length && l.active !== false) notes.push(l.tex.length ? `No se encontró la textura «${l.tex[0]}».` : 'No hay textura definida.');
      parts.push({ name: l.name, tex: l.tex, flats, geo: g, img: imgs.length ? layered(imgs) : null, vis: l.vis, ctx: l.ctx, kinds: l.kinds, rc: l.rc, when: l.when, look: l.look, seen: l.look?.().join('|') });
    }
    // Animaciones y controladores
    const names = lowerMap(d.animations);
    for (const c of arr(d.animation_controllers)) for (const [k, v] of Object.entries(c ?? {})) names.set(k.toLowerCase(), v);
    const defs = new Map();
    await Promise.all([...names].map(async ([k, id]) => {
      if (typeof id !== 'string') return;
      const a = (await jsonOf('animation', id))?.animations?.[id];
      const c = a ? null : (await jsonOf('animationController', id))?.animation_controllers?.[id];
      if (a) defs.set(k, { kind: 'clip', def: a, id }); else if (c) defs.set(k, { kind: 'controller', def: c, id });
    }));
    const ent = (server ?? await jsonOf('entity', d.identifier))?.['minecraft:entity'], props = Object.fromEntries(Object.entries(ent?.description?.properties ?? {}).map(([k, v]) => ['property:' + k.toLowerCase(), typeof v?.default === 'number' ? v.default : v?.default === true || v?.default === 'true' ? 1 : Array.isArray(v?.range) ? +v.range[0] || 0 : v?.type === 'enum' ? v.default ?? v.values?.[0] ?? 0 : 0]));
    const bp = ent?.components ?? {}, shorts = (o) => new Map(Object.entries(o && typeof o === 'object' ? o : {}).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k.toLowerCase(), v]));
    const particles = shorts(d.particle_effects), sounds = shorts(d.sound_effects), seats = [].concat(bp['minecraft:rideable']?.seats ?? []).map((s) => s?.position).filter(Array.isArray), hit = bp['minecraft:collision_box'];
    const animate = arr(d.scripts?.animate).map((a) => (typeof a === 'string' ? [a, 1] : Object.entries(a ?? {})[0] ?? ['', 0])).map(([k, c]) => [k.toLowerCase(), compileMolang(c)]);
    return {
      props, parts, notes, defs, animate, vars, particles, sounds, textures, seats, worn: !!json['minecraft:attachable'],
      hit: hit && { w: +hit.width || 1, h: +hit.height || 1 }, base: +bp['minecraft:scale']?.value || 1, pre: arr(d.scripts?.pre_animation).map((x) => compileMolang(x)),
      scale: d.scripts?.scale != null ? compileMolang(d.scripts.scale) : null,
      options: { texture: [...textures.keys()], geometry: [...geos.keys()] },
      source: JSON.stringify([d.scripts, [...defs.values()].map((x) => x.def)]),
    };
  }

  /** Materiales propios del addon (carpeta materials). */
  async materials() {
    const rp = state.project?.rp, list = rp ? (state.files.get(rp.id)?.files ?? []).filter((f) => /^materials\/[^/]+\.material$/i.test(f)).slice(0, 40) : [];
    return readMaterials(await Promise.all(list.map((f) => jsonAt([rp.id, f]).catch(() => null))));
  }

  async model(json) {
    const all = [...geometriesIn(json).values()];
    if (!all.length) { this.note('El archivo no contiene geometrías.'); return null; }
    const g = await inherit(all.find((x) => x.id === this.pick.geometry) ?? all[0]);
    let img = this.pick.texture ? await texture(this.pick.texture) : null;
    let used = this.pick.texture;
    if (!img) for (const list of ['clientEntity', 'attachable']) {
      // Busca una entidad que use este modelo para mostrar su textura
      for (const [id, f] of state.index.get(list) ?? []) {
        const j = await jsonOf(list, id);
        const d = (j?.['minecraft:client_entity'] ?? j?.['minecraft:attachable'])?.description;
        if (!d || !Object.values(d.geometry ?? {}).includes(g.id) || !f) continue;
        used = d.textures?.default ?? Object.values(d.textures ?? {})[0];
        img = used ? await texture(used) : null;
        if (img) break;
      }
      if (img) break;
    }
    return { parts: [{ geo: g, img, vis: [], ctx: null, plain: !img }], notes: img ? [] : ['Sin textura asociada: elige una en el panel.'], defs: new Map(), animate: [], pre: [], vars: new Map(), options: { geometry: all.map((x) => x.id), textureInput: used ?? '' }, source: '' };
  }

  async animation(json) {
    // Localiza la entidad que usa alguna animación de este archivo
    const ids = Object.keys(json.animations ?? {});
    for (const list of ['clientEntity', 'attachable']) for (const id of state.index.get(list)?.keys() ?? []) {
      const j = await jsonOf(list, id);
      const d = (j?.['minecraft:client_entity'] ?? j?.['minecraft:attachable'])?.description;
      if (!d || !Object.values(d.animations ?? {}).some((a) => ids.includes(a))) continue;
      const r = await this.entity(j);
      if (!r) continue;
      for (const a of ids) {
        const k = Object.entries(d.animations).find(([, v]) => v === a)?.[0].toLowerCase() ?? a;
        r.defs.set(k, { kind: 'clip', def: json.animations[a] ?? {}, id: a, here: true });
      }
      if (!this.manual.size) { const k = [...r.defs].find(([, x]) => x.here)?.[0]; if (k) { this.manual.add(k); this.auto = false; } }
      return r;
    }
    this.note('Ninguna entidad del addon usa estas animaciones, así que no hay modelo que mostrar.');
    return null;
  }

  async block(json) {
    const id = json['minecraft:block']?.description?.identifier;
    if (!id) { this.note('Falta «identifier».'); return null; }
    const states = {};
    const b = json['minecraft:block'];
    const defs = { ...b.description?.properties, ...b.description?.states };
    for (const [k, v] of Object.entries(defs)) {
      const vals = Array.isArray(v) ? v : v?.values ? Array.from({ length: Math.min(64, v.values.max - v.values.min + 1) }, (_, i) => v.values.min + i) : [];
      if (vals.length) states[k] = vals;
    }
    const traits = b.description?.traits ?? {};
    const en = [traits['minecraft:placement_direction'], traits['minecraft:placement_position'], traits['minecraft:connection']].flatMap((t) => t?.enabled_states ?? []);
    if (en.includes('minecraft:cardinal_direction')) states['minecraft:cardinal_direction'] = ['south', 'north', 'west', 'east'];
    for (const f of ['minecraft:facing_direction', 'minecraft:block_face']) if (en.includes(f)) states[f] = ['down', 'up', 'north', 'south', 'west', 'east'];
    if (en.includes('minecraft:vertical_half')) states['minecraft:vertical_half'] = ['bottom', 'top'];
    const cur = Object.fromEntries(Object.entries(states).map(([k, v]) => [k, v.some((x) => x === this.pick[k]) ? this.pick[k] : v[0]]));
    const world = new BlockWorld(new Map([[id, json]]));
    const group = await world.single(id, cur, this.scene.around);
    return { group, blocks: world, notes: world.notes, states, cur };
  }

  show(r, first) {
    this.release();
    if (this.root) free(this.root);
    this.data?.blocks?.dispose();
    this.root = new THREE.Group();
    this.models = [];
    this.data = r;
    if (r.group) this.root.add(r.group);
    for (const p of r.parts ?? []) {
      const map = makeTexture(p.img ?? missingTexture()), made = new Map(), flat = !!p.rc?.ignore_lighting;
      const matFor = (kind) => { const k = JSON.stringify(kind); if (!made.has(k)) made.set(k, gameMaterial(map, kind, { plain: p.plain, flat, light: this.world.light })); return made.get(k); };
      const m = buildModel(p.geo, matFor(p.kinds?.at(-1)?.[1] ?? PLAIN));
      if (p.kinds?.length > 1 || p.kinds?.some(([k]) => k !== '*')) for (const [n, b] of m.bones) for (const c of b.node.children) if (c.isMesh) c.material = matFor(p.kinds.findLast(([k]) => matches(k, n))?.[1] ?? PLAIN);
      for (const x of p.flats ?? []) m.bones.get(x.bone)?.node.add(textureMesh(x.img, x.def, this.world.light, x.pivot));
      const used = new Set(); m.group.traverse((o) => { if (o.isMesh && o.material.uniforms) { used.add(o.material); if (o.material.transparent) o.renderOrder = 1; } });
      for (const x of made.values()) if (!used.has(x)) x.dispose();
      Object.assign(m, { vis: p.vis, ctx: p.ctx, geo: p.geo, mats: [...used], part: p, map });
      this.models.push(m);
      this.root.add(m.group);
    }
    this.view.scene.add(this.root);
    if (r.base) { const c = new MolangContext(this.queries); c.vars = r.vars; this.root.scale.setScalar((r.scale ? +r.scale(c) || 1 : 1) * r.base); }
    // Si antes faltaba algo (el índice aún se estaba creando) se vuelve a encuadrar, salvo que ya se haya movido la cámara
    if (first || !this.framed || (this.partial && !this.view.touched)) {
      this.root.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(this.root), s = b.isEmpty() ? new THREE.Vector3(1, 1, 1) : b.getSize(new THREE.Vector3());
      this.span = [s.length() / 2, Math.min(s.x, s.z) / 2, s.x / 2];
      this.frameAll();
      this.framed = !!(r.group || this.models.length);
    }
    this.partial = r.notes.length > 0;
    this.note([...new Set(r.notes)].join(' '));
    this.log.replaceChildren();
    if (r.particles) this.fx.load(r.particles, r.sounds, this.models).then((miss) => { if (miss.length && this.data === r && !this.dead) this.note([...new Set([...r.notes, ...miss])].join(' ')); });
    this.setupClips();
    this.panel();
    this.dress();
    if (r.group) { this.view.frame = null; this.view.draw(); } else this.view.play((dt) => this.tick(dt));
  }

  /** Encuadra el modelo y lo que lo acompaña. */
  frameAll() {
    this.root.updateMatrixWorld(true); this.helpers.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(this.root);
    if (this.helpers.children.length) b.union(new THREE.Box3().setFromObject(this.helpers));
    this.view.fit(b);
  }

  /** Ambiente, jugador de referencia y cajas. */
  async dress() {
    const r = this.data;
    if (!r) return;
    const [size, thin, side] = this.span ?? [2, 0.5, 0.5], shadow = r.group || (r.worn && !this.scene.player) ? 0 : r.hit ? r.hit.w / 2 + 0.1 : Math.min(3, Math.max(0.3, thin)), key = [this.scene.env, size.toFixed(1), shadow.toFixed(1)].join();
    if (this.dressed !== key) { this.dressed = key; this.ground = this.world.set(this.scene.env, size, shadow); }
    const light = this.world.light, tint = hex(this.scene.tint);
    this.fx.light = light;
    for (const m of this.models) for (const x of m.mats) { x.uniforms.light.value.set(...light); x.uniforms.color.value.set(...(x.kind.tint ? tint : [1, 1, 1])); }
    r.blocks?.light(light);
    this.release();
    for (const o of [...this.helpers.children]) free(o);
    this.flames = null;
    const lines = (list, color) => { const pts = list.flatMap(([x0, y0, z0, x1, y1, z1]) => { const v = [...Array(8)].map((_, i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]), l = []; for (let i = 0; i < 8; i++) for (const b of [1, 2, 4]) if (!(i & b)) l.push(...v[i], ...v[i | b]); return l; }); this.helpers.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)), new THREE.LineBasicMaterial({ color, fog: false }))); };
    if (this.scene.box && r.hit) lines([[-r.hit.w / 2, 0, -r.hit.w / 2, r.hit.w / 2, r.hit.h, r.hit.w / 2]], 0xffffff);
    if (this.scene.box && r.seats?.length) lines(r.seats.slice(0, 32).map(([x, y, z]) => [-x - 0.15, y - 0.03, z - 0.15, -x + 0.15, y + 0.03, z + 0.15]), 0xffc800);
    const job = this.dressing = {};
    if (this.scene.player) {
      const [g, img] = await Promise.all([geometry('geometry.humanoid.custom'), texture('textures/entity/steve')]);
      if (this.dressing !== job || this.dead || !g || !img) return;
      const p = buildModel(g, gameMaterial(makeTexture(img), PLAIN, { light })), o = new THREE.Group();
      o.add(p.group); o.scale.setScalar(0.9375);
      if (!r.worn) o.position.x = (r.hit ? Math.max(side, r.hit.w / 2) : side) + 0.8;
      this.helpers.add(o);
      if (r.worn) this.hold(p);
    }
    if (this.fire && !r.worn && !r.group) await this.burn(job, r);
    this.view.draw();
  }

  /** Une el objeto a la mano del jugador, como hace el juego con «binding». El agarre del objeto está en (0, 24, 0). */
  hold(player, pose = true) {
    const arm = player.bones.get(this.scene.hand === 'off_hand' ? 'leftarm' : 'rightarm');
    this.held = [];
    for (const m of this.models) if (!m.geo.loose) for (const g of m.geo.bones) {
      const b = typeof g.binding === 'string' && g.binding && m.bones.get(g.name.toLowerCase());
      if (!b) continue;
      let to; try { to = player.bones.get(String(compileMolang(g.binding)(this.ctx)).toLowerCase()); } catch { continue; }
      if (!to) continue;
      this.held.push({ b, m, parent: b.node.parent, base: b.base });
      b.base = [b.pivot[0], b.pivot[1] - 24, b.pivot[2]];
      to.node.add(b.node);
    }
    if (pose && arm && this.held.length) arm.node.rotation.x = (18 * Math.PI) / 180; // postura de llevar algo; con una armadura se queda recto
  }
  /** Devuelve a su modelo lo que se unió al jugador. */
  release() {
    for (const { b, parent, base } of this.held ?? []) { b.base = base; b.node.visible = true; parent.add(b.node); }
    this.held = null;
  }
  /**
   * Llamas de Minecraft: láminas que miran a la cámara, cada una un 10 % más estrecha. Medidas en el juego (26.71):
   * el tamaño sale del ancho de la criatura y nunca hay más de tres, así que en las altas solo cubren la parte de abajo.
   */
  async burn(job, r) {
    const imgs = (await Promise.all(['fire_0', 'fire_1'].map((n) => texture('textures/blocks/' + n)))).filter(Boolean);
    if (this.dressing !== job || this.dead || !imgs.length) return;
    const box = new THREE.Box3().setFromObject(this.root), thin = Math.min(box.max.x - box.min.x, box.max.z - box.min.z), high = box.max.y - box.min.y;
    // Manda la caja de colisión, salvo que el modelo se esté viendo mucho más pequeño que ella
    const w = Math.min(r.hit?.w ?? thin, thin * 1.5)  || 1, tall = Math.min(r.hit?.h ?? high, high * 1.5) || 1, g = new THREE.Group();
    this.flameMaps = imgs.map((img) => { const map = makeTexture(img), n = Math.max(1, Math.floor(img.height / img.width)); map.repeat.y = 1 / n; return { map, n }; });
    const mats = this.flameMaps.map(({ map }) => new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.1, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    const step = w * 0.45, count = Math.min(3, Math.max(1, Math.ceil(tall / step)));
    for (let i = 0; i < count; i++) {
      const plane = new THREE.PlaneGeometry(w * 0.9 ** i, w * 1.4), uv = plane.attributes.uv, mirror = (i >> 1) & 1;
      for (let j = 0; j < uv.count; j++) uv.setXY(j, mirror ? 1 - uv.getX(j) : uv.getX(j), 1 - uv.getY(j)); // la imagen empieza por arriba
      const mesh = new THREE.Mesh(plane, mats[(i + 1) % mats.length]);
      mesh.position.set(0, 0.08 + i * step + w * 0.7, w / 2 - i * 0.03 * w); mesh.renderOrder = 6 - i; g.add(mesh);
    }
    this.flameDepth = w / 2; this.flames = g; this.helpers.add(g); this.flicker();
  }
  /** Fotograma de las llamas: 20 por segundo. */
  flicker() { for (const { map, n } of this.flameMaps ?? []) map.offset.y = (Math.floor((this.queries.life_time ?? 0) * 20) % n) / n; }

  setupClips() {
    const { defs } = this.data;
    if (!defs || (this.still && this.clips)) return;
    this.clips = new Map();
    const find = (name, depth = 0) => {
      const k = String(name).toLowerCase(), d = defs.get(k);
      if (!d || depth > 6) return null;
      return d.kind === 'clip' ? new Clip(d.def) : new Controller(d.def, (n) => find(n, depth + 1));
    };
    for (const k of defs.keys()) this.clips.set(k, find(k));
    this.ctx = new MolangContext(this.queries);
    this.ctx.vars = this.data.vars;
    this.queries.property = (n) => this.extra['property:' + String(n).toLowerCase()] ?? this.data.props?.['property:' + String(n).toLowerCase()] ?? 0;
    this.ctx.fire = (ev) => this.fx.fire(ev);
    this.ctx.stop = (x) => this.fx.stop(x);
    this.fx.live = [];
  }

  tick(dt) {
    if (!this.playing || !this.models) return;
    const q = this.queries;
    q.life_time += dt; q.delta_time = dt;
    q.modified_distance_moved += q.modified_move_speed * dt * 4;
    Object.assign(q, this.extra); feed(this.ctx, this.extra);
    for (const f of this.data.pre) f(this.ctx);
    this.models.forEach(resetPose);
    const list = this.auto ? this.data.animate.map(([k, c]) => [this.clips.get(k), +c(this.ctx) || 0]) : [...this.manual].map((k) => [this.clips.get(k), 1]);
    for (const [clip, w] of list) {
      if (!clip) continue;
      if (!w) { if (clip instanceof Clip && clip.loop !== true && clip.time) clip.reset(); continue; }
      if (!this.auto && clip.over && (clip.rest = (clip.rest ?? 0) + dt) > 0.8) { clip.rest = 0; clip.reset(); } // elegida a mano: se repite tras una pausa
      clip.advance(dt, this.ctx);
      for (const m of this.models) clip.apply(m, this.ctx, w);
    }
    // Una animación lanzada aparte (/playanimation, playAnimation) va encima de todo lo demás
    if (this.overlay) { this.overlay.advance(dt, this.ctx); for (const m of this.models) this.overlay.apply(m, this.ctx, 1); }
    if (this.data.scale) this.root.scale.setScalar((+this.data.scale(this.ctx) || 1) * (this.data.base ?? 1));
    this.root.updateMatrixWorld(true); if (this.held?.length) this.helpers.updateMatrixWorld(true);
    if (this.flames) this.flicker();
    this.fx.step(dt);
    for (const m of this.models) this.paint(m);
    for (const m of this.models) for (const [pat, cond] of m.vis) {
      const v = !!compileMolang(cond)(m.ctx);
      for (const [n, b] of m.bones) if (matches(pat, n)) for (const c of b.node.children) if (c.isMesh) c.visible = v;
    }
  }

  /** Lo que el controlador de renderizado cambia a cada momento: textura, colores y desplazamiento. */
  paint(m) {
    const { rc, when, look, ctx } = { ...m.part, ctx: m.ctx };
    if (when) m.group.visible = !!when(this.ctx);
    for (const x of this.held ?? []) if (x.m === m) x.b.node.visible = m.group.visible;
    if (!rc || !m.group.visible) return;
    if (look) {
      const l = look(), key = l.join('|');
      if (key !== m.part.seen) {
        const old = m.part.seen; m.part.seen = key;
        if (old.split('|')[0] !== l[0]) { this.refresh(); return; }
        this.wait = Promise.all(skins(l.slice(1).map((t) => this.data.textures.get(t)).filter(Boolean)).map(texture)).then((x) => {
          const imgs = x.filter(Boolean);
          if (!imgs.length || m.part.seen !== key || this.dead || !this.models.includes(m)) return;
          m.map.dispose(); m.map = makeTexture(layered(imgs)); for (const y of m.mats) y.uniforms.map.value = m.map;
        });
      }
    }
    const run = (x, self) => { ctx.self = self; return compileMolang(x)(ctx); };
    let c = colorOf(rc.overlay_color, run);
    if (this.fire) c = colorOf(rc.on_fire_color, run, FIRE_TINT);
    if (this.hurt) c = colorOf(rc.is_hurt_color, run, [1, 0, 0, 0.5]);
    const tint = rc.color ? colorOf(rc.color, run, [1, 1, 1, 1]) : null, boost = rc.light_color_multiplier != null ? Math.max(0, +run(rc.light_color_multiplier, 1) || 0) : 1, uv = rc.uv_anim, at = (l, i, d) => (Array.isArray(l) && l[i] != null ? +run(l[i], d) || 0 : d);
    for (const x of m.mats) {
      const u = x.uniforms;
      u.overlay.value.set(...c.map((v) => Math.min(1, Math.max(0, v)))); u.boost.value = boost;
      if (tint) u.color.value.set(...tint.slice(0, 3));
      if (uv) u.uvAnim.value.set(at(uv.offset, 0, 0), at(uv.offset, 1, 0), at(uv.scale, 0, 1), at(uv.scale, 1, 1));
    }
  }

  /** Controles de la escena. */
  scenePanel(r) {
    const set = (k, redo) => (e) => {
      if (redo) this.framed = false; scene[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; keep(); if (redo) this.refresh(); else this.dress().then(() => { if (k === 'player' && !this.dead) { this.panel(); this.frameAll(); } }); };
    const check = (label, on, fn) => h('label.check', {}, h('input', { type: 'checkbox', checked: on, onchange: fn }), h('span', {}, label));
    const rc = this.models.map((m) => m.part?.rc).filter(Boolean);
    return h('details.card.fold', { open: this.open ?? true, ontoggle: (e) => { this.open = e.target.open; } }, h('summary', {}, 'Escena'), h('div.foldbody', {},
      h('label.field', {}, 'Ambiente', h('select', { onchange: set('env') }, Object.entries(ENVS).map(([k, v]) => h('option', { value: k, selected: k === this.scene.env }, v.label)))),
      check('Jugador para comparar', this.scene.player, set('player')),
      r.worn && this.scene.player && this.models.some((m) => !m.geo.loose && m.geo.bones.some((b) => b.binding)) && h('label.field', {}, 'Mano', h('select', { onchange: set('hand', true) }, [['main_hand', 'Mano principal'], ['off_hand', 'Mano secundaria']].map(([k, l]) => h('option', { value: k, selected: k === this.scene.hand }, l)))),
      r.group && check('Colocar varios juntos', this.scene.around, set('around', true)),
      (r.hit || r.seats?.length > 0) && check(r.seats?.length ? 'Caja de colisión y asientos' : 'Caja de colisión', this.scene.box, set('box')),
      this.models.some((m) => m.mats.some((x) => x.kind.tint)) && h('label.field.inline', {}, 'Color de tinte', h('input', { type: 'color', value: this.scene.tint, oninput: set('tint') })),
      rc.length > 0 && !r.worn && check('Recibiendo daño', !!this.hurt, (e) => { this.hurt = e.target.checked; }),
      rc.length > 0 && !r.worn && check('En llamas', !!this.fire, (e) => { this.fire = e.target.checked; this.extra.is_on_fire = +this.fire; this.dress().then(() => { if (!this.dead) this.frameAll(); }).catch(fail); }),
      r.sounds?.size > 0 && check('Sonidos del addon', this.scene.sound, (e) => { this.scene.sound = e.target.checked; keep(); this.fx.mute(!this.scene.sound); })));
  }

  panel() {
    const r = this.data, kids = [];
    const choose = (label, key, values, cur) => values.length > 1 && h('label.field', {}, label, h('select', { onchange: (e) => { this.pick[key] = values[e.target.selectedIndex]; this.refresh(); } }, values.map((v) => h('option', { selected: v === cur }, String(v)))));
    if (r.states) {
      for (const [k, v] of Object.entries(r.states)) kids.push(choose(k, k, v, r.cur[k]));
    } else {
      kids.push(choose('Modelo', 'geometry', r.options.geometry ?? [], this.pick.geometry), choose('Textura', 'texture', r.options.texture ?? [], this.pick.texture));
      if (r.options.textureInput !== undefined) {
        const list = h('datalist#preview-textures', {}, idx('texture').filter((t) => state.index.get('texture')?.has(t)).slice(0, 3000).map((t) => h('option', { value: t })));
        kids.push(h('label.field', {}, 'Textura', h('input', { value: r.options.textureInput, list: 'preview-textures', placeholder: 'textures/entity/…', spellcheck: false, onchange: (e) => { if (textureFile(e.target.value)) { this.pick.texture = e.target.value; this.refresh(); } } })), list);
      }
    }
    if (r.defs?.size) {
      const play = button('', () => { this.playing = !this.playing; play.replaceChildren(button('', null, { ic: this.playing ? 'pause' : 'play' }).firstChild); play.title = this.playing ? 'Pausar' : 'Reproducir'; }, { ic: this.playing ? 'pause' : 'play', title: 'Pausar' });
      const boxes = [...r.defs].map(([k, d]) => h('label.check', { title: d.id }, h('input', { type: 'checkbox', checked: this.manual.has(k), disabled: this.auto, onchange: (e) => { if (e.target.checked) { this.manual.add(k); const c = this.clips.get(k); if (c instanceof Clip) c.reset(); } else this.manual.delete(k); } }), h('span', {}, k), d.kind === 'controller' && h('small', {}, 'controlador')));
      kids.push(h('div.row', {}, h('h3', {}, 'Animaciones'), play),
        h('label.check', {}, h('input', { type: 'checkbox', checked: this.auto, onchange: (e) => { this.auto = e.target.checked; this.setupClips(); this.panel(); } }), h('span', {}, 'Automático (scripts.animate)')), h('div.list', {}, boxes));
      // Consultas que usan las animaciones de esta entidad, para simular situaciones
      const used = simulated(r.source);
      if (used.length) kids.push(h('h3', {}, 'Consultas y variables de prueba'), h('div.queries', {}, used.map((k) => h('label', {}, h('span', {}, k.replace(/^property:/, '')), h('input', { type: typeof r.props?.[k] === 'string' ? 'text' : 'number', step: 'any', value: this.extra[k] ?? this.queries[k] ?? r.props?.[k] ?? 0, oninput: (e) => { this.extra[k] = typeof r.props?.[k] === 'string' ? e.target.value : +e.target.value || 0; } })))));
    }
    kids.push(this.scenePanel(r));
    if (r.particles?.size || r.sounds?.size) kids.push(h('h3', {}, 'Sonidos y partículas lanzados'), this.log);
    const list = kids.filter(Boolean);
    this.side.replaceChildren(...list);
    this.side.hidden = !list.length;
  }

  dispose() { this.release(); this.dead = true; this.gen++; this.fx.dispose(); this.world.dispose(); this.data?.blocks?.dispose(); this.view.dispose(); }
}

export function hasPartialAlpha(img) { for (let i = 3; i < img.data.length; i += 4) if (img.data[i] > 12 && img.data[i] < 243) return true; return false; }
