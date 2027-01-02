/** Partículas: pestaña «Rápido». Botones y deslizadores que rellenan los campos por ti. */
import { h, api, icon, state, toast, fail } from './core.js';
import { refresh } from './explorer.js';
import { encodePng } from '../shared/image.js';
import { drawTexture, uvFor } from '../shared/particletex.js';
import { MOVES, TIMES, PHYSICS, SPRITES, quick, readQuick } from '../shared/particlequick.js';
import { PRESETS } from './newparticle.js';

const C = (k) => ['particle_effect', 'components', 'minecraft:' + k], RENDER = ['particle_effect', 'description', 'basic_render_parameters'];
const pics = new Map();
/** Miniatura de un dibujo, con su primer fotograma entero. */
function thumb(id, o) {
  if (!pics.has(id)) { const t = drawTexture(o), c = h('canvas', { width: t.fw, height: t.fh }); c.getContext('2d').putImageData(new ImageData(t.data.slice(0, t.fw * t.fh * 4), t.fw, t.fh), 0, 0); pics.set(id, c); }
  const s = pics.get(id), c = h('canvas', { width: s.width, height: s.height }); c.getContext('2d').drawImage(s, 0, 0); return c;
}
/** Crea la textura de un dibujo, o usa la que ya se creó igual, y la pone. */
async function useSprite(panel, [id, , o, mat]) {
  const rp = state.project?.rp; if (!rp) { toast('Las texturas van en el resource pack y este proyecto no tiene', 'error'); return; }
  const img = drawTexture(o), data = await encodePng(img), has = new Set((state.files.get(rp.id)?.files ?? []).map((f) => f.toLowerCase())); let path = 'textures/particle/rapido_' + id, same = false;
  for (let i = 2; has.has(path + '.png') && !same; i++) { const old = (await api('read', rp.id, path + '.png')).data; same = old.length === data.length && old.every((b, k) => b === data[k]); if (!same) path = `textures/particle/rapido_${id}_${i}`; }
  if (!same) { const r = await api('write', rp.id, path + '.png', data, null); if (r.exists) throw new Error('Ese archivo ya existe'); await refresh(rp.id); }
  if (panel.dead) return;
  panel.write([[[...RENDER, 'texture'], path], [[...RENDER, 'material'], 'particles_' + mat], [C('particle_appearance_billboard'), { size: [0.15, 0.15], facing_camera_mode: 'lookat_xyz', ...panel.view.json.particle_effect.components?.['minecraft:particle_appearance_billboard'], uv: uvFor(img, 10) }]]);
}
export function quickTab(panel) {
  const j = panel.json, q = readQuick(j), set = (k, v, keep) => panel.write(quick(panel.view.json, k, v), keep);
  const pads = (what, list) => h('div.qpads', { role: 'group' }, list.map(([id, label, ic]) => h('button.qpad', { type: 'button', 'aria-pressed': String(q[what] === id), data: { quick: id }, onclick: () => set(what, id) }, icon(ic, 20), h('span', {}, label))));
  const slide = (k, label, max, step, unit) => {
    const v = q[k], out = h('input.tiny', { type: 'number', step, min: 0, value: v ?? '', title: v === null ? 'Ahora es una fórmula. Escribe un número para cambiarla.' : label, placeholder: 'ƒ(x)', 'aria-label': label, data: { k: 'quick-n-' + k }, onchange: () => { if (out.value !== '' && +out.value >= 0) set(k, +out.value); } });
    const bar = h('input', { type: 'range', min: 0, max: Math.max(max, v ?? 0), step, value: v ?? 0, 'aria-label': label + ': deslizador', data: { k: 'quick-' + k }, oninput: () => { out.value = bar.value; set(k, +bar.value, true); } });
    return h('div.qslide', {}, h('span', {}, label), bar, out, h('small.dim', {}, unit));
  };
  const ex = h('select', { 'aria-label': 'Empezar de un ejemplo', onchange: () => { const p = PRESETS.find((x) => x.id === ex.value); if (p) { panel.write([[['particle_effect', 'components'], Object.fromEntries(Object.entries(p.c).map(([k, v]) => ['minecraft:' + k, v]))], [[...RENDER, 'material'], 'particles_' + p.mat]]); toast('Ejemplo puesto. Con Ctrl+Z vuelves a lo que tenías.'); } } }, h('option', { value: '' }, 'Elige uno…'), PRESETS.map((p) => h('option', { value: p.id }, p.label)));
  return [
    panel.fold('q-mov', 'Forma y movimiento', pads('move', MOVES), slide('speed', 'Velocidad', 10, 0.1, 'bloques/s')),
    panel.fold('q-rit', 'Cuándo salen', pads('time', TIMES), slide('amount', 'Cantidad', 100, 1, q.time === 'golpe' ? 'a la vez' : 'por s'), slide('life', 'Duración de cada una', 6, 0.1, 's')),
    panel.fold('q-fis', 'Cómo pesan', pads('physics', PHYSICS)),
    panel.fold('q-dib', 'Dibujo', h('div.qsprites', { role: 'group' }, SPRITES.map((s) => h('button.qsprite', { type: 'button', title: s[1], 'aria-label': s[1], data: { sprite: s[0] }, onclick: () => useSprite(panel, s).catch(fail) }, thumb(s[0], s[2]), h('small', {}, s[1])))), slide('size', 'Tamaño', 2, 0.01, 'bloques'),
      h('label.check', {}, h('input', { type: 'checkbox', checked: q.spin, data: { k: 'quick-spin' }, onchange: (e) => set('spin', e.target.checked) }), h('span', {}, 'Cada una con un giro al azar')), h('label.check', {}, h('input', { type: 'checkbox', checked: q.glow, data: { k: 'quick-glow' }, onchange: (e) => set('glow', e.target.checked) }), h('span', {}, 'Brilla en la oscuridad'))),
    panel.fold('q-eje', 'Ejemplos', h('p.hint', {}, 'Cambia el comportamiento y conserva el nombre y la textura.'), ex),
  ];
}
