/** Colocar un objeto en la mano (o una armadura puesta) moviéndolo sobre el jugador. La postura se guarda en su animación. */
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { h, button, state, toast, fail, listen } from './core.js';
import { Scene3D, THREE } from './scene.js';
import { dressPlayer, worstBack, backwards, backText, POINTING } from './heldscene.js';
import { jsonOf, jsonAt, live, fresh } from './assets.js';
import { create } from './newfile.js';
import { section } from './studio.js';
import { tryJsonc } from '../shared/jsonc.js';
import { rewriteJson } from '../shared/jsonpatch.js';
import { SLOTS, clipsOf, addHold, splitSlot, shiftPose, fixedOf } from '../shared/holdpose.js';

const D = Math.PI / 180, key = (t) => t.id + '/' + t.rel;
const SLOT = { main_hand: 'Mano principal', off_hand: 'Mano secundaria', head: 'Cabeza', chest: 'Pecho', legs: 'Piernas', feet: 'Pies' };
const POSES = [['idle', 'Quieto'], ['walk', 'Andando'], ['attack', 'Golpeando'], ['use', 'Usándolo'], ['block', 'Cubriéndose (escudo)'], ['bow', 'Tensando (arco)'], ['sneak', 'Agachado']];
const keep = { first: false, slot: null, pose: 'idle', tool: 'translate', env: 'day', anim: null };
/** Huesos del jugador: una animación que mueve alguno se puede ver sobre él. */
const BODY = /^(root|waist|body|head|(left|right)(arm|leg|item))$/i;

export class HandPose {
  constructor(m, users) {
    this.m = m; this.users = users; this.user = users[0]; this.notes = []; this.tabs = [];
    this.el = h('div.handstage', {}, this.msg = h('div.overlay')); m.stage.append(this.el);
    this.view = new Scene3D(this.el); this.gizmo = new TransformControls(this.view.camera, this.view.canvas); this.gizmo.setSize(0.8); this.gizmo.setColors(0xff5470, 0x4fd18b, 0x4a86ff, 0xffd400); this.helper = this.gizmo.getHelper();
    this.gizmo.addEventListener('change', () => this.view.draw());
    this.gizmo.addEventListener('dragging-changed', (e) => { this.view.controls.enabled = !e.value && !keep.first; if (e.value) this.from = this.read(); else this.drop().catch(fail); });
    this.off = listen('edited', (t) => { if (this.tabs.includes(t) && !this.saving) this.build().catch(fail); });
    this.start().catch(fail);
  }
  async start() {
    const u = this.user, docs = this.m.docs;
    this.att = await docs.open(...u.file); this.geo = this.m.geoTab; this.anims = new Map();
    for (const id of u.animations) { const f = state.index.get('animation')?.get(id); if (f) { const t = await docs.open(...f); if (t) this.anims.set(id, t); } }
    if (this.dead) return;
    this.tabs = [...new Set([this.att, this.geo, ...this.anims.values()].filter((t) => t?.model))];
    for (const t of this.tabs) { let good = null; live.set(key(t), () => { good = tryJsonc(t.model.getValue()) ?? good; return good; }); }
    if (!keep.slot || !this.fitsSlot(keep.slot)) keep.slot = await this.slotOf();
    await this.build(true); this.playerAnims().catch(fail);
  }
  fitsSlot(s) { return s === 'main_hand' || s === 'off_hand' ? !this.wear : s === this.wear; }
  /** Una armadura va en su sitio; lo demás, en la mano. */
  async slotOf() { const j = await jsonOf('item', this.user.id), w = j?.['minecraft:item']?.components?.['minecraft:wearable'], s = String(w?.slot ?? ''); this.wear = /head/.test(s) ? 'head' : /chest/.test(s) ? 'chest' : /legs/.test(s) ? 'legs' : /feet/.test(s) ? 'feet' : null; return this.wear ?? (/offhand/.test(s) ? 'off_hand' : 'main_hand'); }
  /** Una animación recién creada aún no está en el índice: así la vista ya la encuentra. */
  known(id, t) { this.anims.set(id, t); fresh.set('animation/' + id, [t.id, t.rel]); (this.made ??= []).push('animation/' + id); }
  json(t) { return tryJsonc(t.model.getValue()); }
  get clips() { const a = this.att && this.json(this.att); return a ? clipsOf(a, { first: keep.first, slot: keep.slot }) : []; }
  /** Animación donde se guarda: la que está activa en esta vista y mueve el hueso elegido. */
  get clip() { const l = this.clips.filter((c) => this.anims.has(c.id)), on = l.filter((c) => c.on), has = (c) => Object.keys(this.json(this.anims.get(c.id))?.animations?.[c.id]?.bones ?? {}).some((b) => b.toLowerCase() === this.bone?.toLowerCase()); return l.find((c) => c.id === this.want && c.on) ?? on.find(has) ?? on[0] ?? null; }
  get geoJson() { return this.m.g; }
  /** Animaciones del resource pack que mueven al jugador. Se leen una vez, después de enseñar la vista. */
  async playerAnims() {
    const rp = state.project?.rp?.id, own = new Set([...this.anims.keys()]), files = new Map(), out = [];
    for (const [id, f] of state.index.get('animation') ?? []) if (f[0] === rp && !own.has(id)) files.set(f[1], f);
    for (const f of [...files.values()].slice(0, 400)) { const j = await jsonAt(f).catch(() => null); for (const [id, a] of Object.entries(j?.animations ?? {})) if (Object.keys(a?.bones ?? {}).some((b) => BODY.test(b))) out.push(id); }
    if (this.dead) return; this.player = out.sort(); if (out.length) this.m.panels(true);
  }
  /** Pone una animación del jugador encima de la postura, como /playanimation en el juego. */
  async playOn(on) {
    this.stop(); this.length = 0; if (!keep.anim) return;
    const j = await jsonOf('animation', keep.anim), def = j?.animations?.[keep.anim]; if (!def) { keep.anim = null; return; }
    await on.play(def); this.length = on.pl.overlay.length || 1; this.at = Math.min(this.at ?? 0, this.length); await on.seek(this.at);
  }
  async seek(t) { this.at = t; const on = this.on; if (!on?.pl.overlay) return; await on.seek(t); if (on !== this.on || this.dead) return; if (this.bar) { this.bar.value = t; this.clock.textContent = t.toFixed(2) + ' s'; } this.lean(); this.view.draw(); }
  /** Aviso de punta hacia atrás en el momento que se ve. */
  lean() { const g = !keep.first && this.on?.at ? backwards(this.on) : null; if (this.leanEl) { this.leanEl.textContent = g === null ? '' : backText(`En ${this.at.toFixed(2)} s`, g); this.leanEl.hidden = g === null; } }
  stop() { cancelAnimationFrame(this.running); this.running = 0; }
  toggle() {
    if (this.running) { this.stop(); this.m.panels(true); return; }
    let last = performance.now(); const step = async (now) => { const d = (now - last) / 1000; last = now; await this.seek((this.at + Math.min(d, 0.1)) % this.length); if (this.running && !this.dead) this.running = requestAnimationFrame(step); };
    this.running = requestAnimationFrame(step); this.m.panels(true);
  }

  async build(first = false) {
    const gen = this.gen = (this.gen ?? 0) + 1; this.gizmo.detach();
    const worn = this.json(this.att); if (!worn?.['minecraft:attachable']) { this.say('El attachable tiene errores en su JSON.'); return; }
    const scene = new THREE.Scene(), view = Object.create(this.view, { scene: { value: scene, writable: true }, before: { value: null, writable: true }, frame: { value: null, writable: true } });
    Object.assign(view, { dispose() {}, play() {}, draw() {}, fit() {} });
    const notes = []; let on;
    try { on = await dressPlayer({ view, id: this.user.id, worn, first: keep.first, hand: keep.slot, pose: keep.pose, env: keep.first ? 'studio' : keep.env, notes }); } catch (e) { if (gen === this.gen) this.say(e.message); return; }
    // Si en alguna postura del juego la punta queda detrás, se dice aquí igual que a Claude
    if (on.at && !keep.first && !this.wear) { const l = POINTING.find((x) => x[0] === keep.pose), g = l && await worstBack(on, l[0]); if (g) notes.unshift(backText(l[1], g)); }
    await this.playOn(on);
    if (gen !== this.gen || this.dead) { on.dispose(); clear(scene); return; }
    this.on?.dispose(); if (this.sc) clear(this.sc);
    this.on = on; this.sc = scene; this.view.scene = scene; this.notes = [...new Set(notes)]; scene.add(this.helper);
    on.pl.world.grid.visible = !keep.first; if (on.at) on.at.world.grid.visible = false;
    this.bones = new Map(); for (const x of on.at?.held ?? []) if (x.m.group.visible) { const walk = (n) => { for (const [k, b] of x.m.bones) if (b.node === n) this.bones.set(k, b); n.children.forEach(walk); }; walk(x.b.node); }
    const names = [...this.bones.keys()]; if (!names.includes(this.bone?.toLowerCase())) this.bone = this.m.g.bones.find((b) => b.name.toLowerCase() === names[0])?.name ?? names[0];
    if (first || this.wasFirst !== keep.first) this.camera(); this.wasFirst = keep.first;
    this.attach(); this.say(this.bones.size ? null : 'El objeto no se une al jugador: revisa «Unión» en su hueso principal.'); this.m.panels(true); this.view.draw();
  }
  camera() {
    const v = this.view, c = v.camera; v.controls.enabled = !keep.first;
    if (keep.first) { c.fov = 70; c.near = 0.01; c.position.set(0, 1.62, 0); c.up.set(0, 1, 0); c.lookAt(0, 1.62, 10); c.updateProjectionMatrix(); v.scene.background = new THREE.Color(0x86a9d8); return; }
    c.fov = 40; const hand = { main_hand: [1, 0.25, 1], off_hand: [-1, 0.25, 1], head: [0.5, 0.2, 1] }[keep.slot] ?? [0.6, 0.2, 1], box = new THREE.Box3(new THREE.Vector3(-0.7, 0, -0.7), new THREE.Vector3(0.7, 2, 0.7));
    v.fit(box, hand);
  }
  get node() { return this.bones?.get(this.bone?.toLowerCase())?.node ?? null; }
  attach() { this.gizmo.detach(); if (this.m.readOnly || !this.node || !this.on) return; this.gizmo.setMode(keep.tool); this.gizmo.setSpace('local'); this.gizmo.setRotationSnap(null); this.gizmo.attach(this.node); }
  read() { const n = this.node; return { p: n.position.toArray(), r: [n.rotation.x, n.rotation.y, n.rotation.z], s: n.scale.toArray() }; }
  async drop() {
    if (!this.from || !this.node) return; const a = this.from, b = this.read(); this.from = null;
    const near = (x) => { x /= D; return x - Math.round(x / 360) * 360; };
    await this.change({ rotation: [-near(b.r[0] - a.r[0]), -near(b.r[1] - a.r[1]), near(b.r[2] - a.r[2])], position: [-(b.p[0] - a.p[0]), b.p[1] - a.p[1], b.p[2] - a.p[2]], scale: b.s.map((x, i) => (a.s[i] ? x / a.s[i] : 1)) });
  }
  /** Guarda un cambio en la animación de esta vista; si no hay, la crea. */
  async change(delta) {
    if (this.m.readOnly) return;
    let c = this.clip; if (!c) { await this.make(); c = this.clip; if (!c) return; }
    const t = this.anims.get(c.id), j = this.json(t); shiftPose(j, c.id, this.bone, delta); await this.write([[t, j]]);
  }
  async write(list) {
    this.saving = true;
    try { const done = []; for (const [t, j] of list) { const old = t.model.getValue(), text = rewriteJson(old, j); if (text !== old) { this.m.docs.apply(t, text); done.push(t); } } if (done.length) this.m.step(done); } finally { this.saving = false; }
    await this.build();
  }
  /** Animación nueva para esta vista, en el archivo que ya usa el objeto o en uno nuevo. */
  async make() {
    let t = [...this.anims.values()][0]; const short = this.user.id.split(':').pop();
    if (!t) { let rel = `animations/${short}.animation.json`; const have = state.files.get(state.project.rp.id)?.files ?? []; for (let i = 2; have.includes(rel); i++) rel = `animations/${short}_${i}.animation.json`; await create({ write: [{ pack: 'RP', path: rel, data: '{\n\t"format_version": "1.10.0",\n\t"animations": {}\n}\n' }], merge: [], lang: {} }); t = await this.m.docs.open(state.project.rp.id, rel); this.tabs.push(t); live.set(key(t), () => tryJsonc(t.model.getValue())); }
    const att = this.json(this.att), j = this.json(t), id = addHold(att, j, { first: keep.first, slot: keep.slot, bone: this.bone, both: !this.wear && keep.slot === 'main_hand' });
    this.known(id, t); await this.write([[t, j], [this.att, att]]);
  }
  async split() {
    const c = this.clip, t = this.anims.get(c.id), att = this.json(this.att), j = this.json(t), id = splitSlot(att, j, { key: c.key, first: keep.first, slot: keep.slot });
    this.known(id, t); this.want = id; await this.write([[t, j], [this.att, att]]); toast('Cada mano tiene ya su propia postura', 'ok');
  }
  say(t) { this.msg.textContent = t ?? ''; }

  panel(side) {
    const c = this.att && this.clip, off = this.m.readOnly, sel = (label, list, v, set) => h('label.field.inline', {}, h('span', {}, label), h('select', { 'aria-label': label, onchange: (e) => set(list[e.target.selectedIndex][0]) }, list.map(([k, l]) => h('option', { selected: k === v }, l)))), redo = (o, cam) => { Object.assign(keep, o); if (cam) this.wasFirst = null; this.build().catch(fail); };
    const shared = c && keep.slot === 'off_hand' && !/item_slot/.test(c.when ?? ''), j = c && this.json(this.anims.get(c.id)), val = (k) => (j ? fixedOf(j, c.id, this.bone ?? '', k) : null);
    const row = (label, k, step) => { const v = c ? val(k) : k === 'scale' ? [1, 1, 1] : [0, 0, 0]; return v ? this.m.vec(label, v, (n) => this.change({ [k]: n.map((x, i) => (k === 'scale' ? (v[i] ? x / v[i] : 1) : x - v[i])) }).catch(fail), step) : h('p.hint', {}, `${label}: tiene fotogramas clave o expresiones. Al moverla con las flechas se conserva el movimiento.`); };
    side.append(section('hand', 'En el jugador', [
      this.users.length > 1 && sel('Objeto', this.users.map((u) => [u, u.id]), this.user, (u) => { this.user = u; keep.slot = null; this.release(); this.start().catch(fail); }),
      h('div.seg', { role: 'group', 'aria-label': 'Vista' }, [[false, 'Tercera persona'], [true, 'Primera persona']].map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(keep.first === v), onclick: () => redo({ first: v }) }, l))),
      sel('Dónde', SLOTS.filter((s) => this.fitsSlot(s)).map((s) => [s, SLOT[s]]), keep.slot, (slot) => redo({ slot }, true)), !this.wear && sel('Postura del cuerpo', POSES, keep.pose, (pose) => redo({ pose })),
      this.player?.length && sel('Animación del jugador', [[null, 'Ninguna'], ...this.player.map((x) => [x, x])], keep.anim, (anim) => { this.at = 0; redo({ anim }); }),
      keep.anim && this.length > 0 && h('div.row', {}, button('', () => this.toggle(), { ic: this.running ? 'pause' : 'play', cls: 'small', title: this.running ? 'Parar' : 'Reproducir' }), this.bar = h('input', { type: 'range', min: 0, max: this.length, step: 0.01, value: this.at ?? 0, 'aria-label': 'Momento de la animación', oninput: (e) => { this.stop(); this.seek(+e.target.value).catch(fail); } }), this.clock = h('output', { style: { whiteSpace: 'nowrap' } }, (this.at ?? 0).toFixed(2) + ' s')),
      keep.anim && (this.leanEl = h('p.hint.warnline', { hidden: true })),
      this.bones?.size > 1 && sel('Hueso', [...this.bones.keys()].map((k) => [k, this.m.g.bones.find((b) => b.name.toLowerCase() === k)?.name ?? k]), this.bone?.toLowerCase(), (k) => { this.bone = this.m.g.bones.find((b) => b.name.toLowerCase() === k)?.name ?? k; this.attach(); this.m.panels(true); this.view.draw(); }),
    ].filter(Boolean)), section('handpose', 'Postura', [
      !off && h('div.seg', { role: 'group', 'aria-label': 'Flechas' }, [['translate', 'Mover'], ['rotate', 'Girar'], ['scale', 'Tamaño']].map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(keep.tool === v), onclick: () => { keep.tool = v; this.attach(); this.m.panels(true); this.view.draw(); } }, l))),
      row('Posición', 'position', 0.5), row('Rotación', 'rotation', 5), row('Escala', 'scale', 0.05),
      h('p.hint', {}, c ? (c.when ? `Se guarda en «${c.id}», que se ve cuando ${c.when}.` : `Se guarda en «${c.id}».`) : 'Esta vista no tiene postura propia: al mover el objeto se crea su animación y se enlaza.'),
      this.clips.filter((x) => x.on && this.anims.has(x.id)).length > 1 && sel('Guardar en', this.clips.filter((x) => x.on && this.anims.has(x.id)).map((x) => [x.id, x.key]), c?.id, (v) => { this.want = v; this.m.panels(true); }),
      shared && !off && h('div', {}, h('p.hint', {}, 'Las dos manos comparten esta postura: si la cambias, cambia en las dos.'), button('Separar la mano secundaria', () => this.split().catch(fail), { cls: 'small' })),
      ...this.notes.map((n) => h('p.hint.warnline', {}, n)),
      h('p.hint', {}, 'El brazo lo mueve el jugador de Minecraft; aquí se mueve el objeto. La vista usa las animaciones oficiales, pero compruébalo en el juego.'),
    ].filter(Boolean)));
  }
  release() { for (const k of this.made ?? []) fresh.delete(k); this.made = []; for (const t of this.tabs) live.delete(key(t)); this.tabs = []; }
  dispose() { this.dead = true; this.stop(); this.gen = -1; this.off(); this.release(); this.gizmo.detach(); this.gizmo.dispose(); this.on?.dispose(); this.view.dispose(); this.el.remove(); }
}
function clear(scene) { scene.traverse((o) => { o.geometry?.dispose(); for (const m of [].concat(o.material ?? [])) { m.map?.dispose(); m.uniforms?.map?.value?.dispose?.(); m.dispose(); } }); }
