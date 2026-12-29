/** Partículas: lo que rodea al efecto en la vista. Bloques, luz, una criatura animada que lo lleva y otros efectos a la vez. */
import { h, button, idx } from './core.js';
import { THREE, makeTexture, missingTexture } from './scene.js';
import { buildModel, resetPose, Clip } from './model.js';
import { geometry, jsonOf, texture } from './assets.js';
import { locatorAt, axesAt } from './effects.js';
import { MolangContext } from '../shared/molang.js';
import { ParticleSystem, compileEffect, childEffects } from '../shared/particles.js';
import { SCENES, blocksOf, brightness } from '../shared/partscene.js';

const COLOR = { stone: 0x7d828c, water: 0x2f6bd8, lava: 0xe8641c };
const free = (o) => { o.removeFromParent(); o.traverse((x) => { x.geometry?.dispose(); for (const m of [].concat(x.material ?? [])) { m.map?.dispose(); m.dispose(); } }); };
const memory = { scene: 'suelo', light: 15, more: [] };

export class Surround {
  constructor(view) { this.view = view; this.group = new THREE.Group(); view.view.scene.add(this.group); this.more = []; this.light = memory.light; this.scene = memory.scene; this.gen = 0; this.build(); }
  // ---------- Bloques y luz ----------
  build() {
    if (this.boxes) free(this.boxes);
    this.boxes = new THREE.Group(); this.group.add(this.boxes); const k = brightness(this.light);
    for (const b of blocksOf(this.scene)) {
      const s = b.max.map((v, i) => v - b.min[i]), g = new THREE.BoxGeometry(...s), m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(COLOR[b.id] ?? COLOR.stone).multiplyScalar(b.id === 'lava' ? 1 : 0.35 + 0.65 * k), transparent: true, opacity: b.liquid ? 0.3 : 0.38, depthWrite: false }));
      m.position.set(...b.min.map((v, i) => v + s[i] / 2)); m.renderOrder = -1;
      m.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: 0xaab2c0, transparent: true, opacity: 0.5 }))); this.boxes.add(m);
    }
  }
  set(k, v) { this[k] = memory[k] = v; this.build(); this.view.sync(); this.view.view.draw(); }
  apply(sys) { sys.blocks = blocksOf(this.scene); }
  /** Color por el que se multiplican las partículas a las que les afecta la luz. */
  get shade() { return brightness(this.light); }

  // ---------- Criatura que lo lleva ----------
  async attach(id, { anim, locator } = {}) {
    const gen = ++this.gen; if (this.model) { free(this.model.group); this.model = null; }
    this.entity = id || null; this.clip = null; this.anims = []; this.locators = []; this.time = 0;
    if (!id) { this.anim = this.locator = ''; this.view.sys.rot = null; this.view.sync(); return; }
    const j = await jsonOf('clientEntity', id), d = j?.['minecraft:client_entity']?.description, geo = d && await geometry(Object.values(d.geometry ?? {})[0]);
    if (gen !== this.gen || this.view.dead) return;
    if (!geo) { this.entity = null; this.view.onNote(`No se pudo mostrar «${id}»: falta su entidad de cliente o su modelo.`); return; }
    const img = await texture(Object.values(d.textures ?? {})[0] ?? ''); if (gen !== this.gen || this.view.dead) return;
    const map = makeTexture(img ?? missingTexture()), m = buildModel(geo, new THREE.MeshBasicMaterial({ map, vertexColors: true, alphaTest: 0.05, side: THREE.DoubleSide }));
    m.geo = geo; this.model = m; this.group.add(m.group);
    this.anims = Object.entries(d.animations ?? {}).filter(([, v]) => typeof v === 'string' && v.startsWith('animation.')); this.locators = [...new Set(geo.bones.flatMap((b) => Object.keys(b.locators && typeof b.locators === 'object' ? b.locators : {})))];
    this.locator = this.locators.includes(locator) ? locator : ''; await this.play(anim ?? this.anims.find(([k]) => /walk|move|idle/i.test(k))?.[0] ?? '');
    if (gen === this.gen) { this.view.panel.render(this.view.json); this.view.sync(); this.view.frame(); }
  }
  async play(name) { this.anim = name; const id = this.anims.find(([k]) => k === name)?.[1], j = id && await jsonOf('animation', id), a = j?.animations?.[id]; this.clip = a ? new Clip({ ...a, loop: true }) : null; this.time = 0; }
  /** Mueve la criatura y lleva el emisor a su sitio. */
  step(dt, sys) {
    const m = this.model; if (!m) return;
    this.time += dt; resetPose(m);
    if (this.clip) { const len = this.clip.length || 1; this.clip.time = this.time % len; this.clip.weight = null; try { this.clip.apply(m, new MolangContext({ life_time: this.time, anim_time: this.clip.time, delta_time: dt, modified_move_speed: 0.6, modified_distance_moved: this.time * 4, ground_speed: 2, is_on_ground: 1, is_alive: 1, health: 20, max_health: 20 }), 1); } catch { /* una expresión que aquí no se puede calcular deja la postura base */ } }
    m.group.updateMatrixWorld(true);
    sys.origin = locatorAt([m], this.locator, new THREE.Vector3()).toArray(); sys.rot = axesAt([m], this.locator);
  }

  // ---------- Otros efectos ----------
  async load() { for (const id of memory.more) await this.add(id, false); }
  async add(id, keep = true) {
    if (!id || this.more.some((m) => m.id === id) || this.more.length >= 6) return;
    const kids = new Map(), load = async (k, depth) => { if (kids.has(k) || depth > 4) return; const j = await jsonOf('particle', k), f = j && compileEffect(j); if (!f) return; kids.set(k, f); await this.view.image(f); for (const c of childEffects(j)) await load(c, depth + 1); };
    await load(id, 0); if (this.view.dead) return;
    const fx = kids.get(id); if (!fx) { this.view.onNote(`No se encontró la partícula «${id}».`); return; }
    const sys = new ParticleSystem((k) => kids.get(k) ?? null); sys.setEffect(fx); this.more.push({ id, sys, start: 0, every: 0, up: 0, wait: 0 });
    if (keep) { memory.more = this.more.map((m) => m.id); this.view.panel.render(this.view.json); }
    this.view.sync();
  }
  drop(id) { this.more = this.more.filter((m) => m.id !== id); memory.more = this.more.map((m) => m.id); this.view.panel.render(this.view.json); this.view.sync(); }
  restart() { for (const m of this.more) { m.sys.restart(); m.wait = m.start; m.age = 0; if (m.start > 0) m.sys.emitters = []; } }
  advance(t, main) { for (const m of this.more) { const { sys } = m; if (m.wait > 0) { m.wait -= t; if (m.wait > 0) continue; sys.restart(); m.age = 0; } if (m.every > 0) { m.age = (m.age ?? 0) + t; if (m.age >= m.every) { m.age = 0; sys.start(); } } sys.origin = main.origin.map((v, i) => v + (i === 1 ? m.up : 0)); sys.rot = main.rot; sys.path = main.path; sys.ground = main.ground; sys.blocks = main.blocks; sys.repeat = main.repeat; sys.advance(t); } }

  /** Apartado «Vista» del panel. */
  controls(panel) {
    const sel = (label, list, cur, go) => { const e = h('select', { 'aria-label': label, onchange: () => go(e.value) }, list.map(([v, l]) => h('option', { value: v, selected: v === cur }, l))); return panel.field(label, e); };
    const who = h('input', { value: this.entity ?? '', list: 'pp-ent', spellcheck: false, placeholder: 'ninguna', 'aria-label': 'Unida a la criatura', onchange: () => this.attach(who.value.trim(), {}) }), more = h('input', { list: 'pp-fx2', spellcheck: false, placeholder: 'otra partícula', 'aria-label': 'Añadir otro efecto a la vista', onchange: () => { const v = more.value.trim(); more.value = ''; return this.add(v); } });
    const lit = h('small.dim', {}, String(this.light));
    return [sel('Bloques', SCENES.map(([k, l]) => [k, l]), this.scene, (v) => this.set('scene', v)),
      panel.field('Luz', h('div.row.lightrow', {}, h('input', { type: 'range', min: 0, max: 15, step: 1, value: this.light, 'aria-label': 'Nivel de luz', oninput: (e) => { lit.textContent = e.target.value; this.set('light', +e.target.value); } }), lit)),
      !this.view.fx?.lit && this.light < 15 && h('p.hint', {}, 'A esta partícula no le afecta la luz: brilla igual a oscuras. Se cambia en «Tamaño y textura».'),
      panel.field('Unida a la criatura', who), h('datalist', { id: 'pp-ent' }, idx('clientEntity').slice(0, 1500).map((v) => h('option', { value: v }))),
      this.model && [sel('En el localizador', [['', 'Centro de la criatura'], ...this.locators.map((l) => [l, l])], this.locator, (v) => { this.locator = v; this.view.restart(); }), sel('Animación', [['', 'Quieta'], ...this.anims.map(([k]) => [k, k])], this.anim, (v) => this.play(v)), this.locators.length ? this.locator && h('p.hint', {}, 'En un localizador el efecto sale girado, como mide Wintersky. Compruébalo en Minecraft.') : h('p.hint', {}, 'Su modelo no tiene localizadores. Se crean en el Taller 3D.')],
      panel.field('Otros efectos a la vez', more), h('datalist', { id: 'pp-fx2' }, idx('particle').slice(0, 2000).map((v) => h('option', { value: v }))),
      this.more.map(({ id }) => h('div.row', {}, h('span.grow', { title: id }, id), ...[['start', 'Empieza a los segundos', 0.1], ['every', 'Se repite cada tantos segundos; 0 es una vez', 0.1], ['up', 'Bloques más arriba', 0.25]].map(([k, label, step]) => { const m = this.more.find((x) => x.id === id); return h('input.tiny', { type: 'number', step, min: k === 'up' ? -8 : 0, max: 30, value: m[k], title: label, 'aria-label': label, onchange: (e) => { m[k] = Math.max(k === 'up' ? -8 : 0, Math.min(30, +e.target.value || 0)); this.view.restart(); } }); }), button('', () => this.drop(id), { ic: 'close', cls: 'ghost small', title: 'Quitar de la vista' })))];
  }
  dispose() { this.gen++; free(this.group); }
}
