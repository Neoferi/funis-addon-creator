/** Ajustes: tamaño del texto, contraste y atajos de teclado. */
import { h, api, button, dialog, fillWith, fail, toast } from './core.js';
import { edPrefs, setEdPref } from './editorprefs.js';
import { SIZES } from '../shared/editorprefs.js';
import { prefs, setPrefs, pauseKeys, nextZoom } from './keys.js';
import { SHORTCUTS, SCOPES, ZOOMS, comboOf, comboFor, refuse, showCombo } from '../shared/shortcuts.js';

export async function savePrefs(change) { const next = { keys: prefs.keys, look: prefs.look, ...change }; setPrefs(next); await api('setPrefs', { keys: prefs.keys, look: prefs.look }); }
export async function zoomBy(d) { const zoom = nextZoom(d); if (zoom === prefs.look.zoom) return; await savePrefs({ look: { ...prefs.look, zoom } }); toast(`Tamaño: ${zoom} %`, 'info', 1500); }
export function prefsDialog(tab = 'look') {
  return dialog('Ajustes', () => {
    const box = h('div.prefs'); let recording = null, filter = '', stop = null;
    const end = () => { stop?.(); stop = null; recording = null; pauseKeys(false); };
    const set = (change) => savePrefs(change).then(draw).catch(fail);
    function look() {
      const l = prefs.look, sample = h('p', {}, 'Así se lee el texto del programa.');
      return [h('label.field', {}, h('span', {}, 'Tamaño del texto y de los botones'), h('select', { 'data-pref': 'zoom', onchange: (e) => set({ look: { ...l, zoom: +e.target.value } }) }, ZOOMS.map((z) => h('option', { value: z, selected: z === l.zoom }, `${z} %`)))), h('p.hint', {}, `También con ${showCombo(comboFor('bigger', prefs.keys))} y ${showCombo(comboFor('smaller', prefs.keys))}.`),
        h('label.field', {}, h('span', {}, 'Más contraste'), h('select', { 'data-pref': 'contrast', onchange: (e) => set({ look: { ...l, contrast: e.target.value } }) }, [['auto', 'Como en Windows'], ['on', 'Sí'], ['off', 'No']].map(([v, t]) => h('option', { value: v, selected: v === l.contrast }, t)))), h('p.hint', {}, 'Fondos más oscuros, texto más claro y bordes marcados.'), sample];
    }
    const mark = (k, label, hint) => [h('label.check', {}, h('input', { type: 'checkbox', 'data-pref': k, checked: edPrefs[k], onchange: (e) => setEdPref(k, e.target.checked) }), h('span', {}, label)), hint && h('p.hint', {}, hint)];
    const code = () => [h('h3', {}, 'Al guardar'),
      mark('formatJson', 'Dar formato al guardar (JSON)', 'Ordena las llaves, los corchetes y la sangría. Solo cambia espacios y saltos de línea. Con un error de escritura se guarda tal cual.'),
      mark('formatJs', 'Dar formato al guardar (JavaScript y TypeScript)'),
      mark('auto', 'Guardar solo', 'Guarda cuando dejas de escribir un momento, sin dar formato.'),
      h('h3', {}, 'Texto'),
      h('label.field', {}, h('span', {}, 'Tamaño de letra del código'), h('select', { 'data-pref': 'size', onchange: (e) => setEdPref('size', +e.target.value) }, SIZES.map((z) => h('option', { value: z, selected: z === edPrefs.size }, String(z))))),
      mark('wrap', 'Partir las líneas largas para verlas enteras'), mark('inline', 'Mostrar el mensaje del problema al final de la línea'),
      h('h3', {}, 'Al abrir un proyecto'), mark('tabs', 'Recuperar las pestañas que tenías abiertas')];
    function record(id) {
      end(); recording = id; pauseKeys(true);
      const on = (e) => {
        if (/^(Control|Shift|Alt|Meta|AltGraph)$/.test(e.key)) return; e.preventDefault(); e.stopImmediatePropagation();
        if (e.key === 'Escape') { end(); draw(); return; }
        const c = comboOf(e), no = refuse(id, c || '?', prefs.keys); if (no) { err.textContent = `${showCombo(c)}: ${no}`; return; }
        end(); const { [id]: _old, ...rest } = prefs.keys; set({ keys: SHORTCUTS.find((s) => s.id === id).def === c ? rest : { ...rest, [id]: c } });
      };
      addEventListener('keydown', on, true); stop = () => removeEventListener('keydown', on, true); draw(); box.querySelector('[data-recording]')?.focus();
    }
    const err = h('p.error', { role: 'alert' });
    function rows() {
      const w = filter.toLowerCase(), l = SHORTCUTS.filter((s) => !w || [s.label, showCombo(comboFor(s.id, prefs.keys)), ...s.in.map((x) => SCOPES[x])].join(' ').toLowerCase().includes(w)); let last = '';
      return l.length ? l.map((s) => { const group = s.in.map((x) => SCOPES[x]).join(', '), head = group !== last && h('h3', {}, group), own = Object.hasOwn(prefs.keys, s.id), c = comboFor(s.id, prefs.keys), on = recording === s.id; last = group; return [head, h('div.keyrow', { 'data-id': s.id }, h('span.grow', {}, s.label), own && h('small', {}, 'cambiado'), h('button.btn.small', { type: 'button', 'data-recording': on ? '' : null, 'aria-label': `${s.label}: ${c ? showCombo(c) : 'Sin atajo'}. Cambiar`, onclick: () => (on ? (end(), draw()) : record(s.id)) }, on ? 'Pulsa la combinación…' : c ? h('kbd', {}, showCombo(c)) : 'Sin atajo'), button('', () => { end(); set({ keys: { ...prefs.keys, [s.id]: '' } }); }, { ic: 'close', cls: 'ghost small', title: 'Quitar el atajo', disabled: !c }), button('', () => { end(); const { [s.id]: _x, ...rest } = prefs.keys, no = refuse(s.id, s.def, rest); if (no) { err.textContent = `${showCombo(s.def)}: ${no}`; return; } set({ keys: rest }); }, { ic: 'undo', cls: 'ghost small', title: 'Volver al original', disabled: !own }))]; }) : h('p.empty', {}, 'Ningún atajo coincide.');
    }
    const list = h('div.keylist');
    function keys() { fillWith(list, rows()); return [h('p.hint', {}, 'Pulsa una combinación para cambiarla. Esc cancela. Los atajos del editor de código no se cambian aquí.'), h('div.row', {}, h('input.grow', { type: 'search', placeholder: 'Buscar atajo', 'aria-label': 'Buscar atajo', value: filter, oninput: (e) => { filter = e.target.value; end(); err.textContent = ''; fillWith(list, rows()); } }), button('Volver a los originales', () => { end(); set({ keys: {} }); }, { ic: 'undo', disabled: !Object.keys(prefs.keys).length })), err, list]; }
    function draw() { err.textContent = ''; const at = list.scrollTop, act = document.activeElement, back = box.contains(act) ? act.dataset.pref ?? act.closest('[data-id]')?.dataset.id : null; fillWith(box, h('div.seg', { role: 'tablist' }, [['look', 'Aspecto'], ['code', 'Editor'], ['keys', 'Atajos']].map(([k, t]) => h('button.tool', { type: 'button', role: 'tab', 'aria-selected': String(k === tab), 'aria-pressed': String(k === tab), onclick: () => { end(); tab = k; draw(); } }, t))), tab === 'look' ? look() : tab === 'code' ? code() : keys()); list.scrollTop = at; if (back) box.querySelector(`[data-pref="${back}"], [data-id="${back}"] button`)?.focus(); }
    draw(); setTimeout(() => box.closest('dialog')?.addEventListener('close', end));
    return box;
  }, { wide: true });
}
