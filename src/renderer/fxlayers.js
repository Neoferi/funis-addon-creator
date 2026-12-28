/** Creador de texturas de partículas, pestaña «Por capas»: formas, ruido y máscaras que se combinan y se animan. */
import { h, button } from './core.js';
import { BASE, FX_PRESETS, FX_SHAPES, FX_SIZES, HOWS, LAYER, MAX_LAYERS, MOVES, cleanFx, drawFx } from '../shared/fxtex.js';

const copy = (o) => JSON.parse(JSON.stringify(o));
const canvasOf = (t, f = 0) => { const c = h('canvas', { width: t.fw, height: t.fh }), i = new ImageData(t.fw, t.fh); i.data.set(t.data.subarray(f * t.fw * t.fh * 4, (f + 1) * t.fw * t.fh * 4)); c.getContext('2d').putImageData(i, 0, 0); return c; };
let last = null, thumbs = null;

/** @param {() => void} changed avisa de que hay que volver a dibujar */
export function layersTab(changed) {
  const o = cleanFx(last ?? { ...FX_PRESETS[0].o, seed: 1 }); let pick = o.layers.length - 1, job = 0;
  thumbs ??= FX_PRESETS.map((p) => { const n = p.o.frames ?? 1, t = drawFx({ ...p.o, seed: 1 }); return canvasOf(t, Math.floor(n * 0.4)); });
  const list = h('div.fxlist', { role: 'listbox', 'aria-label': 'Capas' }), form = h('div.ptgrid'), seeds = h('div.fxseeds', { role: 'group', 'aria-label': 'Variaciones' }), general = h('div.ptgrid');
  // Se junta todo lo que cambie en un mismo fotograma
  const soon = () => { cancelAnimationFrame(job); job = requestAnimationFrame(changed); };
  const range = (v, key, label, min, max, step, after) => { const out = h('output', {}, String(v[key])); return h('label.field', {}, h('span', {}, label, ' ', out), h('input', { type: 'range', min, max, step, value: v[key], 'aria-label': label, data: { k: key }, oninput: (e) => { v[key] = +e.target.value; out.textContent = String(v[key]); soon(); after?.(); } })); };
  const select = (v, key, label, items, after) => h('label.field', {}, label, h('select', { data: { k: key }, onchange: (e) => { v[key] = typeof v[key] === 'number' ? +e.target.value : e.target.value; soon(); after?.(); } }, items.map(([x, l]) => h('option', { value: x, selected: x === v[key] }, l))));
  const tint = (v, key, label) => h('label.field', {}, label, h('input', { type: 'color', value: v[key], data: { k: key }, oninput: (e) => { v[key] = e.target.value; soon(); } }));
  const nameOf = (list2, k) => list2.find(([x]) => x === k)?.[1] ?? k;
  const act = (ic, title, run, disabled) => button('', (e) => { e.stopPropagation(); run(); render(); soon(); }, { ic, cls: 'ghost small', title, disabled });

  function rows() {
    // La de arriba en la lista es la que queda encima
    list.replaceChildren(...o.layers.map((l, i) => h('div.fxrow', { role: 'option', tabindex: 0, 'aria-selected': String(i === pick), onclick: () => { pick = i; render(); }, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { if (e.target !== e.currentTarget) return; e.preventDefault(); pick = i; render(); } } },
      h('button.fxeye', { type: 'button', title: l.on ? 'Ocultar capa' : 'Mostrar capa', 'aria-label': l.on ? 'Ocultar capa' : 'Mostrar capa', 'aria-pressed': String(l.on), onclick: (e) => { e.stopPropagation(); l.on = !l.on; render(); soon(); } }, l.on ? '●' : '○'), h('span.grow', {}, nameOf(FX_SHAPES, l.shape), h('small.dim', {}, nameOf(HOWS, l.how).split(':')[0])),
      act('up', 'Subir capa', () => { [o.layers[i], o.layers[i + 1]] = [o.layers[i + 1], o.layers[i]]; pick = i + 1; }, i === o.layers.length - 1), act('copy', 'Duplicar capa', () => { o.layers.splice(i + 1, 0, copy(l)); pick = i + 1; }, o.layers.length >= MAX_LAYERS), act('trash', 'Quitar capa', () => { o.layers.splice(i, 1); pick = Math.max(0, Math.min(pick, o.layers.length - 1)); }, o.layers.length < 2))).reverse());
  }
  function props() {
    const l = o.layers[pick]; if (!l) return;
    form.replaceChildren(select(l, 'shape', 'Forma', FX_SHAPES, rows), select(l, 'how', 'Cómo se une', HOWS, render), ...(['mascara', 'recortar'].includes(l.how) ? [] : [tint(l, 'inner', 'Color del centro'), tint(l, 'outer', 'Color del borde')]),
      range(l, 'scale', 'Tamaño', 0.05, 2, 0.05), range(l, 'opacity', 'Opacidad', 0, 1, 0.05), range(l, 'soft', 'Borde difuminado', 0, 1, 0.05), range(l, 'noise', 'Ruido', 0, 1, 0.05), ...(l.noise ? [range(l, 'grain', 'Detalle del ruido', 1, 12, 1)] : []), range(l, 'thick', 'Grosor', 0.2, 3, 0.1), range(l, 'tall', 'Estirar', 0.2, 3, 0.1), range(l, 'x', 'A los lados', -1, 1, 0.05), range(l, 'y', 'Arriba o abajo', -1, 1, 0.05), range(l, 'turn', 'Giro', -180, 180, 5),
      select(l, 'move', 'Movimiento', MOVES, () => { if (l.move !== 'quieta' && o.frames < 2) o.frames = 8; render(); }), ...(l.move === 'quieta' || (l.move === 'crecer' && !o.loop) ? [] : [range(l, 'times', 'Vueltas', -4, 4, 1), range(l, 'phase', 'Adelanto', 0, 0.95, 0.05)]));
    // El ruido enseña su detalle solo cuando hay ruido
    form.querySelector('[data-k=noise]').onchange = props;
  }
  function common() {
    const loop = h('input', { type: 'checkbox', checked: o.loop, data: { k: 'loop' }, onchange: () => { o.loop = loop.checked; render(); soon(); } });
    general.replaceChildren(select(o, 'size', 'Tamaño del dibujo', FX_SIZES.map((n) => [n, `${n} × ${n}`])), select(o, 'levels', 'Acabado', [[0, 'Suave'], [2, 'Píxel, 2 tonos'], [3, 'Píxel, 3 tonos'], [5, 'Píxel, 5 tonos']]), range(o, 'frames', 'Fotogramas', 1, 32, 1, () => { fps.hidden = o.frames < 2; }), h('label.check', { title: 'El último fotograma enlaza con el primero' }, loop, h('span', {}, 'En bucle, sin salto')));
    const fps = range(o, 'fps', 'Por segundo', 1, 30, 1); fps.hidden = o.frames < 2; general.append(fps);
  }
  function grid() {
    const from = Math.floor(o.seed / 8) * 8;
    seeds.replaceChildren(...[...Array(8)].map((_, i) => h('button.ptshape', { type: 'button', title: `Variación ${from + i}`, 'aria-label': `Variación ${from + i}`, 'aria-pressed': String(o.seed === from + i), onclick: () => { o.seed = from + i; grid(); soon(); } }, canvasOf(drawFx({ ...o, size: 32, frames: 1, loop: true, seed: from + i })))), button('', () => { o.seed = (from + 8) % 1e6; grid(); soon(); }, { ic: 'refresh', cls: 'small', title: 'Otras ocho variaciones' }));
  }
  function render() { common(); rows(); props(); grid(); }
  const use = (p) => { Object.assign(o, cleanFx({ ...copy(p.o), seed: o.seed })); pick = o.layers.length - 1; render(); soon(); };
  const el = h('div.fxmaker', {}, h('div.fxpresets', { role: 'group', 'aria-label': 'Preajustes' }, FX_PRESETS.map((p, i) => h('button.fxpreset', { type: 'button', data: { preset: p.id }, onclick: () => use(p) }, thumbs[i], h('span', {}, p.label)))),
    general, h('div.fxcols', {}, h('div', {}, h('div.row', {}, h('strong.grow', {}, 'Capas'), button('Añadir capa', () => { if (o.layers.length >= MAX_LAYERS) return; o.layers.push({ ...LAYER, scale: 0.6 }); pick = o.layers.length - 1; render(); soon(); }, { ic: 'plus', cls: 'small' })), list, h('p.hint', {}, 'Variaciones: el mismo dibujo con otra semilla.'), seeds), form));
  render();
  return {
    el, options: o, draw: () => drawFx(o), keep: () => { last = copy(o); }, again: () => { Object.assign(o, copy(cleanFx(BASE))); pick = 0; render(); soon(); }, refreshSeeds: grid,
    /** Arrastrar sobre la vista mueve la capa elegida. dx y dy van de -1 a 1. */
    nudge(dx, dy) { const l = o.layers[pick]; if (!l) return; const r = (v) => Math.max(-1, Math.min(1, +v.toFixed(2))); l.x = r(l.x + dx); l.y = r(l.y + dy); soon(); },
    settle: () => { props(); grid(); },
  };
}
