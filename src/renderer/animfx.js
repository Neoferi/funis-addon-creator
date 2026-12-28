/** Taller 3D: sonidos y partículas de la animación mientras se edita, con la forma de onda en su pista. */
import { state } from './core.js';
import { jsonOf } from './assets.js';
import { Effects } from './effects.js';
import { eventsOf } from './model.js';

const shorts = (o) => new Map(Object.entries(o && typeof o === 'object' ? o : {}).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k.toLowerCase(), v]));
let deaf = null;
/** Forma de la onda: el pico de cada centésima de segundo. */
async function peaksOf(url) {
  deaf ??= new window.OfflineAudioContext(1, 1, 22050);
  const b = await deaf.decodeAudioData(await (await fetch(url)).arrayBuffer()), d = b.getChannelData(0), step = Math.max(1, Math.round(b.sampleRate / 100)), out = new Float32Array(Math.min(6000, Math.ceil(d.length / step)));
  for (let i = 0; i < out.length; i++) { let m = 0; for (let k = i * step, n = Math.min(d.length, k + step); k < n; k += 4) m = Math.max(m, Math.abs(d[k])); out[i] = m; }
  return { peaks: out, seconds: b.duration };
}

export class AnimFx {
  constructor(t) { this.t = t; this.on = false; this.fx = new Effects(t.m.view, {}); this.fx.mute(false); this.waves = new Map(); this.key = null; }
  /** Nombres cortos que declara la entidad u objeto que usa el modelo. */
  async names() {
    const sounds = new Map(), particles = new Map();
    for (const u of this.t.clients()) { const j = await jsonOf(u.kind, u.id), d = (j?.['minecraft:client_entity'] ?? j?.['minecraft:attachable'])?.description; for (const [k, v] of shorts(d?.sound_effects)) sounds.has(k) || sounds.set(k, v); for (const [k, v] of shorts(d?.particle_effects)) particles.has(k) || particles.set(k, v); }
    return { sounds, particles };
  }
  async load() {
    const n = await this.names(); if (this.dead) return; this.map = n;
    // También valen los nombres completos escritos directamente
    for (const e of eventsOf(this.t.def ?? {})) if (e.kind === 'particle' && !n.particles.has(e.effect.toLowerCase()) && (state.index.get('particle')?.has(e.effect) || state.vanilla.get('particle')?.has(e.effect))) n.particles.set(e.effect.toLowerCase(), e.effect);
    const key = JSON.stringify([...n.particles, ...n.sounds]); if (this.key === key && this.model === this.t.m.model) return;
    this.key = key; this.model = this.t.m.model; this.missing = await this.fx.load(n.particles, n.sounds, [this.model]);
  }
  /** Lanza lo que hay entre dos momentos. */
  cross(from, to) {
    if (!this.on || !this.t.def) return;
    this.fx.models = [this.t.m.model];
    for (const e of eventsOf(this.t.def)) if (e.kind !== 'run' && (to < from ? e.t > from || e.t <= to : e.t > from && e.t <= to)) this.fx.fire(e);
  }
  step(dt) { if (!this.on) return; this.fx.step(dt); this.fx.draw(); }
  stop() { this.fx.clear(); for (const a of this.fx.audio) a.pause(); this.fx.audio.clear(); this.t.m.view.draw(); }
  /** Onda de un sonido, o null mientras se lee o si no está en el addon. */
  wave(effect) {
    const k = String(effect).toLowerCase(); if (this.waves.has(k)) return this.waves.get(k);
    this.waves.set(k, null);
    (async () => { this.map ??= await this.names(); const url = await this.fx.find(this.map.sounds.get(k) ?? effect); if (!url) return; try { const w = await peaksOf(url); if (!this.dead) { this.waves.set(k, w); this.t.draw(); } } finally { URL.revokeObjectURL(url); } })().catch(() => {});
    return null;
  }
  forget() { this.waves.clear(); this.map = null; this.key = null; this.fx.sounds.clear(); }
  dispose() { this.dead = true; this.fx.dispose(); }
}
