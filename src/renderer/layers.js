/** Lista de capas de una textura. La usan el editor de imágenes y el taller 3D. */
import { h, button, dialog } from './core.js';
import { compose, MAX_LAYERS } from '../shared/layers.js';

/** @param ed ImageEditor; done: después de cada cambio que se puede deshacer; redraw: al elegir otra capa */
export function layersBox(ed, { done, redraw = () => ed.panel() } = {}) {
  const run = (fn) => () => { if (fn() !== false) done?.(); }, change = (fn, from) => ed.change(fn, from), l = ed.layers;
  if (!l) return h('div.layers', {}, h('div.row', {}, button('Añadir capa', run(() => ed.addLayer()), { ic: 'plus', cls: 'small' })), h('p.hint', {}, 'Con capas pintas por encima sin tocar lo de abajo. El PNG se guarda ya mezclado.'));
  const i = ed.active, cur = l[i], swap = (d) => change((s) => { const [x] = s.layers.splice(i, 1); s.layers.splice(i + d, 0, x); s.active = i + d; });
  const rename = async () => {
    const name = await dialog('Nombre de la capa', (close) => { const f = h('input', { value: cur.name, maxLength: 60, 'aria-label': 'Nombre' }); setTimeout(() => f.select()); return h('form', { onsubmit: (e) => { e.preventDefault(); if (f.value.trim()) close(f.value.trim()); } }, f, h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Aceptar'))); });
    if (name && name !== cur.name && change((s) => { s.layers[i].name = name; })) done?.();
  };
  const out = h('output', {}, Math.round(cur.opacity * 100) + ' %'), from = ed.shot();
  const opacity = h('input', { type: 'range', min: 0, max: 100, value: Math.round(cur.opacity * 100), 'aria-label': 'Opacidad de la capa', oninput: () => { out.textContent = opacity.value + ' %'; if (ed.layers[i]) { ed.layers[i].opacity = opacity.value / 100; ed.mix(); ed.syncBuffer(); ed.draw(); ed.onEdit?.(); } }, onchange: () => { const v = opacity.value / 100; if (v !== from.layers[i].opacity && change((s) => { s.layers[i].opacity = v; }, from)) done?.(); } });
  return h('div.layers', {},
    h('ul', { role: 'listbox', 'aria-label': 'Capas' }, l.map((x, k) => h('li', { role: 'option', 'aria-selected': String(k === i), class: x.visible ? '' : 'off' },
      button('', run(() => change((s) => { s.layers[k].visible = !x.visible; })), { ic: x.visible ? 'eye' : 'hide', cls: 'ghost small', title: x.visible ? 'Ocultar capa' : 'Mostrar capa' }),
      h('button.layername', { type: 'button', title: 'Doble clic para cambiar el nombre', onclick: () => { if (k === ed.active) return; ed.active = k; redraw(); }, ondblclick: rename }, x.name), x.opacity < 1 && h('small.dim', {}, Math.round(x.opacity * 100) + ' %'))).reverse()),
    h('label.field', {}, h('span', {}, 'Opacidad ', out), opacity),
    h('div.row', {}, button('', run(() => ed.addLayer()), { ic: 'plus', cls: 'small', title: 'Añadir capa', disabled: l.length >= MAX_LAYERS }), button('', run(() => ed.addLayer(cur.name + ' 2', cur.data.slice())), { ic: 'copy', cls: 'small', title: 'Duplicar capa', disabled: l.length >= MAX_LAYERS }),
      button('↑', run(() => swap(1)), { cls: 'small', title: 'Subir capa', disabled: i === l.length - 1 }), button('↓', run(() => swap(-1)), { cls: 'small', title: 'Bajar capa', disabled: i === 0 }),
      button('', run(() => change((s) => { s.layers.splice(i, 1); s.active = Math.max(0, i - 1); })), { ic: 'trash', cls: 'small', title: 'Eliminar capa', disabled: l.length < 2 })),
    h('div.row.wrap', {}, button('Unir con la de abajo', run(() => change((s) => {
      const [a, b] = [s.layers[i - 1], s.layers[i]];
      // Lo que se ve de las dos juntas pasa a ser una capa normal
      a.data = compose([a, b], s.width, s.height, new Uint8ClampedArray(s.width * s.height * 4)); a.opacity = 1; a.visible = true;
      s.layers.splice(i, 1); s.active = i - 1;
    })), { cls: 'small', disabled: i === 0 }), button('Unir todas', run(() => change((s) => { s.data = compose(s.layers, s.width, s.height, new Uint8ClampedArray(s.width * s.height * 4)); s.layers = null; s.active = 0; })), { cls: 'small' })),
    h('p.hint', {}, 'Las capas se guardan en la carpeta de datos del programa, no en el addon. En otro equipo solo verás la imagen mezclada.'));
}
