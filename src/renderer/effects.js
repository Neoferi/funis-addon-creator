/** Partículas y sonidos que lanzan las animaciones y los controladores mientras se ve una entidad. */
import { THREE, makeTexture, missingTexture } from './scene.js';
import { api, state } from './core.js';
import { jsonOf, texture } from './assets.js';
import { Batch } from './particles.js';
import { ParticleSystem, compileEffect, childEffects } from '../shared/particles.js';
import { emitterAxes } from '../shared/partscene.js';

const MAX_LIVE = 24;
/** Punto (en bloques del mundo) de un localizador o, si no existe, del origen del modelo. */
export function locatorAt(models, name, out = new THREE.Vector3()) {
  const want = String(name ?? '').toLowerCase();
  if (want) for (const m of models) for (const b of m.geo?.bones ?? []) {
    const hit = Object.entries(b.locators && typeof b.locators === 'object' ? b.locators : {}).find(([k]) => k.toLowerCase() === want), node = m.bones.get(b.name.toLowerCase());
    if (!hit || !node) continue;
    const l = Array.isArray(hit[1]) ? hit[1] : Array.isArray(hit[1]?.offset) ? hit[1].offset : [0, 0, 0];
    return node.node.localToWorld(out.set(-(+l[0] || 0) - node.pivot[0], (+l[1] || 0) - node.pivot[1], (+l[2] || 0) - node.pivot[2]));
  }
  return out.set(0, 0, 0);
}

/** Giro del emisor según el localizador que lo lleva. */
export function axesAt(models, name) {
  const want = String(name ?? '').toLowerCase();
  for (const m of want ? models : []) for (const b of m.geo?.bones ?? []) { const node = Object.keys(b.locators && typeof b.locators === 'object' ? b.locators : {}).some((k) => k.toLowerCase() === want) && m.bones.get(b.name.toLowerCase()); if (node) return axesOf(node.node, true); }
  return models[0]?.group ? axesOf(models[0].group, false) : null;
}
const axesOf = (o, locator) => { const e = o.matrixWorld.elements; return emitterAxes([[e[0], e[1], e[2]], [e[4], e[5], e[6]], [e[8], e[9], e[10]]], locator); };

export class Effects {
  constructor(view, { onLog } = {}) { this.view = view; this.onLog = onLog; this.fx = new Map(); this.images = new Map(); this.batches = new Map(); this.live = []; this.audio = new Set(); this.sounds = new Map(); this.muted = true; this.models = []; this.gen = 0; }

  /** Carga por adelantado lo que la entidad declara. */
  async load(particles, sounds, models) {
    const gen = ++this.gen;
    this.clear();
    this.models = models; this.names = particles; this.soundNames = sounds;
    const kids = new Map(), missing = [];
    const one = async (id, depth) => {
      if (kids.has(id) || depth > 4) return;
      kids.set(id, null);
      const j = await jsonOf('particle', id), f = j && compileEffect(j);
      if (!f) { missing.push(`No se encontró la partícula «${id}».`); return; }
      kids.set(id, f);
      if (f.texture && !this.images.has(f.texture)) this.images.set(f.texture, await texture(f.texture.startsWith('atlas.') ? 'textures/blocks/dirt' : f.texture));
      for (const c of childEffects(j)) await one(c, depth + 1);
    };
    await Promise.all([...new Set(particles.values())].map((id) => one(id, 0)));
    if (gen !== this.gen || this.dead) return [];
    this.fx = kids;
    return missing;
  }

  /** Un suceso de la animación: {kind:'particle'|'sound', effect, locator}. */
  fire(ev) {
    const short = String(ev.effect ?? '').toLowerCase();
    if (!short) return null;
    this.onLog?.(ev.kind, ev.effect);
    if (ev.kind === 'sound') { if (!this.muted) this.play(this.soundNames?.get(short) ?? ev.effect); return null; }
    const fx = this.fx.get(this.names?.get(short) ?? ev.effect);
    if (!fx) return null;
    if (this.live.length >= MAX_LIVE) this.live.shift();
    const sys = new ParticleSystem((id) => this.fx.get(id) ?? null), at = locatorAt(this.models, ev.locator);
    sys.repeat = false; sys.origin = at.toArray(); sys.rot = axesAt(this.models, ev.locator); sys.setEffect(fx);
    const item = { sys, locator: ev.locator, bound: ev.bound !== false };
    this.live.push(item);
    return item;
  }
  /** Deja de emitir (al salir de un estado); las partículas vivas terminan solas. */
  stop(item) { if (item) for (const e of item.sys.emitters) e.stopped = true; }

  async play(id) {
    try {
      if (!this.sounds.has(id)) this.sounds.set(id, this.find(id));
      const url = await this.sounds.get(id);
      if (!url || this.dead || this.muted || this.audio.size > 7) return;
      const a = new Audio(url); a.volume = 0.6; this.audio.add(a);
      a.onended = a.onerror = () => this.audio.delete(a);
      await a.play();
    } catch { /* sin salida de audio o formato que el navegador no reproduce */ }
  }
  /** Solo los sonidos del addon: las librerías oficiales no traen audio. */
  async find(id) {
    const j = await jsonOf('sound', id), d = (j?.sound_definitions ?? j)?.[id], list = Array.isArray(d?.sounds) ? d.sounds : [], first = list[Math.floor(Math.random() * list.length)], path = typeof first === 'string' ? first : first?.name;
    const rp = state.project?.rp, rel = path && rp && state.files.get(rp.id)?.files.find((f) => /\.(ogg|wav|mp3)$/i.test(f) && f.replace(/\.\w+$/, '').toLowerCase() === path.toLowerCase());
    if (!rel) return null;
    const r = await api('read', rp.id, rel);
    if (this.dead) return null;
    return URL.createObjectURL(new Blob([r.data], { type: /\.wav$/i.test(rel) ? 'audio/wav' : /\.mp3$/i.test(rel) ? 'audio/mpeg' : 'audio/ogg' }));
  }
  mute(on) { this.muted = on; if (on) { for (const a of this.audio) a.pause(); this.audio.clear(); } }

  step(dt) {
    for (const l of this.live) { if (l.bound) { l.sys.origin = locatorAt(this.models, l.locator).toArray(); l.sys.rot = axesAt(this.models, l.locator); } l.sys.advance(Math.min(0.1, dt)); }
    this.live = this.live.filter((l) => l.sys.emitters.length);
  }
  draw() {
    if (!this.live.length && !this.batches.size) return;
    const c = this.view.camera; c.updateMatrixWorld();
    const m = c.matrixWorld.elements, cam = { right: [m[0], m[1], m[2]], up: [m[4], m[5], m[6]], back: [m[8], m[9], m[10]], pos: [m[12], m[13], m[14]] }, lists = new Map();
    for (const { sys } of this.live) { sys.prepare(); for (const e of sys.emitters) { if (!e.fx.billboard) continue; let l = lists.get(e.fx); if (!l) lists.set(e.fx, l = []); for (const p of e.particles) l.push({ p, e, pos: e.world(p) }); } }
    for (const fx of lists.keys()) if (!this.batches.has(fx)) { const b = new Batch(fx); b.mesh.material.map = makeTexture(this.images.get(fx.texture) ?? missingTexture()); this.batches.set(fx, b); this.view.scene.add(b.mesh); }
    for (const [fx, b] of this.batches) b.update(lists.get(fx) ?? [], cam, this.light);
  }
  clear() { this.live = []; for (const b of this.batches.values()) { this.view.scene.remove(b.mesh); b.dispose(); } this.batches.clear(); }
  dispose() { this.dead = true; this.gen++; this.mute(true); this.clear(); for (const p of this.sounds.values()) p.then((u) => u && URL.revokeObjectURL(u), () => {}); }
}
