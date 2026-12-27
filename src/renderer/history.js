/** Historial local: versiones guardadas de un archivo, comparación y restauración. */
import { h, api, button, dialog, fail, toast, fillWith } from './core.js';
import { monaco, languageOf } from './lang.js';
import { viewKind } from '../shared/filetypes.js';

const { editor } = monaco;
const read = (d) => { try { return new TextDecoder('utf-8', { fatal: true }).decode(d); } catch { return new TextDecoder('windows-1252').decode(d); } };

/** @param {{ id, rel, now: () => Promise<Uint8Array|string|null>, restore: (data) => Promise }} o */
export async function historyDialog({ id, rel, now, restore }) {
  const all = await api('history', id, rel), name = rel.split('/').pop();
  if (!all.length) { toast(`«${name}» todavía no tiene versiones anteriores. Se guarda una cada vez que lo cambias.`); return; }
  const text = viewKind(rel) === 'text', current = await now().catch(() => null), lang = window.funis.lang, trash = [];
  const data = await dialog(`Historial de «${name}»`, (close) => {
    const view = h('div.diff'), list = h('div.versions', { role: 'listbox' });
    let diff = null, chosen = null, seq = 0;
    if (text) {
      requestAnimationFrame(() => {
        diff = editor.createDiffEditor(view, { theme: 'funis', readOnly: true, automaticLayout: true, renderSideBySide: true, fontSize: 13, minimap: { enabled: false }, scrollBeyondLastLine: false, originalEditable: false });
        trash.push(() => { const m = diff.getModel(); diff.dispose(); m?.original.dispose(); m?.modified.dispose(); });
        pick(all[0]);
      });
    } else requestAnimationFrame(() => pick(all[0]));
    async function pick(v) {
      const mine = ++seq;
      for (const b of list.children) b.setAttribute('aria-selected', String(+b.dataset.t === v.time));
      try {
        const d = await api('historyRead', id, rel, v.time);
        if (mine !== seq || !view.isConnected) return;
        chosen = d; go.disabled = false;
        if (text) {
          const old = diff.getModel(), l = languageOf(rel) === 'json' ? 'json' : languageOf(rel);
          diff.setModel({ original: editor.createModel(read(d), l), modified: editor.createModel(typeof current === 'string' ? current : current ? read(current) : '', l) });
          old?.original.dispose(); old?.modified.dispose();
        } else {
          const pic = (x, label) => { if (!x || !/\.(png|jpe?g)$/i.test(rel)) return h('p.empty', {}, 'Este archivo no se puede comparar a la vista, pero sí restaurar.'); const u = URL.createObjectURL(new Blob([x])); trash.push(() => URL.revokeObjectURL(u)); return h('figure', {}, h('img', { src: u, alt: label }), h('figcaption', {}, label)); };
          fillWith(view, pic(d, 'Versión guardada'), /\.(png|jpe?g)$/i.test(rel) && current && pic(current, 'Ahora'));
        }
      } catch (e) { fail(e); }
    }
    fillWith(list, all.map((v) => h('button', { role: 'option', data: { t: v.time }, onclick: () => pick(v) }, h('strong', {}, new Date(v.time).toLocaleDateString(lang, { weekday: 'short', day: 'numeric', month: 'short' })), h('span', {}, new Date(v.time).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })), h('small', {}, `${(v.size / 1024).toFixed(1)} KB`))));
    const go = button('Restaurar esta versión', () => close(chosen), { cls: 'primary', disabled: true });
    return [h('p.hint', {}, text ? 'A la izquierda, la versión guardada; a la derecha, lo que tienes ahora. Las versiones se conservan 14 días.' : 'Las versiones se conservan 14 días.'), h('div.history', {}, list, view), h('footer.sticky', {}, button('Cerrar', () => close()), go)];
  }, { wide: 'huge' });
  trash.forEach((f) => f());
  if (data) await restore(text ? read(data) : data);
}
