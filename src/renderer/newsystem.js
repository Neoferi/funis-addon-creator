/** Ventana «Sistemas de juego»: elegir qué añadir, ajustarlo y ver qué archivos se crean antes de aceptar. */
import { h, button, icon, dialog, state, idx, indexReady, debounce, emit, toast } from './core.js';
import { namespace } from './explorer.js';
import { SYSTEMS, planSystems, installed, NeedsVersion } from '../shared/systems.js';
import { packIo } from './batch.js';

export async function newSystems() {
  const bp = state.project?.bp; if (!bp) throw new Error('Abre un proyecto con behavior pack');
  await indexReady();
  const io = packIo(bp.id), have = new Set(installed(io.has)), on = new Set(), opt = {};
  let ns = namespace(), upgrade = false, seq = 0, ready = null;
  const r = await dialog('Sistemas de juego', (close) => {
    const err = h('p.error', { role: 'alert' }), out = h('ul.willcreate'), will = h('details.willbox', { hidden: true }, h('summary', {}, h('strong', {}, 'Se creará')), out), notes = h('div'), ask = h('div'), add = h('button.btn.primary', { type: 'submit', disabled: true }, icon('plus'), h('span', {}, 'Añadir'));
    const show = debounce(async () => {
      const n = ++seq; ready = null; add.disabled = true;
      if (!on.size) { will.hidden = true; notes.replaceChildren(); ask.replaceChildren(); err.textContent = ''; return; }
      let p = null, bad = null;
      try { p = await planSystems({ ids: [...on], ns: ns.trim(), options: opt, upgrade }, io); } catch (e) { bad = e; }
      if (n !== seq) return;
      const needs = bad instanceof NeedsVersion;
      if (needs || upgrade) { if (!ask.firstChild) ask.append(h('label.check', {}, h('input', { type: 'checkbox', checked: upgrade, onchange: (e) => { upgrade = e.target.checked; show(); } }), 'Subir la versión de scripts y de Minecraft que pide el manifest')); } else ask.replaceChildren();
      err.textContent = bad?.message ?? ''; will.hidden = !p; notes.replaceChildren(...(p?.notes ?? []).map((t) => h('p.hint', {}, t)));
      out.replaceChildren(...(p?.writes ?? []).map((w) => h('li', {}, h('span.chip.bp', {}, 'BP'), h('span', {}, w.path), w.old && h('small', {}, 'se añade'))));
      ready = p; add.disabled = !p;
    }, 120);
    const field = (s, f) => {
      const set = (e) => { (opt[s.id] ??= {})[f.key] = f.type === 'number' ? e.target.value : e.target.value.trim(); show(); }, id = `sys-${s.id}-${f.key}`;
      const base = String(f.value).replaceAll('{ns}', ns);
      if (f.type === 'number') return h('label.field', {}, f.label, h('input', { type: 'number', min: f.min, max: f.max, value: base, oninput: set }));
      return h('label.field', {}, f.label, h('input', { value: base, spellcheck: false, list: f.list ? id : null, oninput: set }), f.list && h('datalist', { id }, [...new Set([...idx(f.list)])].slice(0, 3000).map((v) => h('option', { value: v }))));
    };
    const card = (s) => {
      const body = h('div.formgrid', { hidden: true }, s.fields.map((f) => field(s, f))), done = have.has(s.id);
      return h('li.system', { class: done ? 'done' : '' }, h('label', {}, h('input', { type: 'checkbox', disabled: done, value: s.id, onchange: (e) => { if (e.target.checked) on.add(s.id); else on.delete(s.id); body.hidden = !e.target.checked || !s.fields.length; show(); } }), icon(s.ic, 20),
        h('span', {}, h('strong', {}, s.label), done && h('small', {}, 'Ya está en el addon'), h('span', {}, s.desc), h('small.use', {}, s.use.replaceAll('{ns}', ns).replaceAll('{criatura}', ns + ':jefe')))), body);
    };
    const prefix = h('input', { value: ns, maxLength: 32, spellcheck: false, oninput: (e) => { ns = e.target.value; show(); } });
    return h('form', { onsubmit: async (e) => {
      e.preventDefault(); if (!ready) return; const p = ready; add.disabled = true;
      try { await io.write('Añadir sistemas de juego', p.writes); close(p); } catch (x) { err.textContent = x.message; show(); }
    } }, h('p.hint', {}, 'Cada sistema es una carpeta de scripts tuya: ajustes.js guarda lo que se suele cambiar. Los mensajes del juego están en español y se editan ahí mismo.'), h('label.field', {}, 'Prefijo', prefix), h('ul.systems', {}, SYSTEMS.map(card)), ask, notes, will, err, h('footer.sticky', {}, button('Cancelar', () => close()), add));
  }, { wide: true });
  if (!r) return;
  emit('open', { id: bp.id, rel: r.open });
  toast('Sistemas añadidos. Empieza por sus ajustes.');
}
