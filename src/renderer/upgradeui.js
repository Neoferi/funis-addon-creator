/** Asistente para llevar el addon a una versión más nueva: informe, vista previa, copia y cambios por partes. */
import { h, api, button, dialog, state, toast, fillWith, emit, fail } from './core.js';
import { monaco, languageOf, scriptText } from './lang.js';
import { SCRIPT, isGenerated } from '../shared/scripts.js';
import { planUpgrade } from '../shared/upgrade.js';
import { compare, modulesOf } from '../shared/apiversion.js';
import { tryJsonc } from '../shared/jsonc.js';
import { packIo, writeJobs } from './batch.js';

/** Lo que necesita el plan, leído del proyecto. */
async function gather(bp, rp) {
  const B = packIo(bp.id), R = rp && packIo(rp.id), files = state.files.get(bp.id)?.files ?? [], scripts = new Map(), blocks = new Map();
  await state.scriptsReady;
  for (const f of files) if (SCRIPT.test(f)) { const t = scriptText(bp.id, f) ?? ''; if (!isGenerated(t)) scripts.set(f, await B.read(f)); } else if (/^(blocks|items)\/.+\.json$/i.test(f)) blocks.set(f, await B.read(f).catch(() => ''));
  return { B, R, scripts, blocks, manifest: await B.read('manifest.json'), rpManifest: R ? await R.read('manifest.json') : null };
}
export async function upgradeDialog() {
  const { bp, rp } = state.project ?? {}; if (!bp) return;
  if (state.unsaved(bp.id, 'scripts') || state.unsaved(bp.id, 'manifest.json')) throw new Error('Guarda antes los cambios de los scripts y del manifest');
  const targets = await api('apiTargets'), src = await gather(bp, rp), m = tryJsonc(src.manifest); if (!m) throw new Error('El manifest.json no se puede leer');
  const have = modulesOf(m).server, usable = targets.filter((t) => (have ? compare(t.server, have) >= 0 : compare(t.v, m.header?.min_engine_version) >= 0));
  if (!usable.length) { toast('El addon ya pide una versión más nueva que las que conoce el programa. Actualiza las librerías.'); return; }
  let target = usable[0], plan = null, copy = true, diff = null;
  const on = new Set(), trash = [], editor = monaco.editor;
  /** Monaco aún puede estar comparándolos: se sueltan un momento después. */
  const drop = (x) => setTimeout(() => { x?.original.dispose(); x?.modified.dispose(); }, 1500);
  const r = await dialog('Actualizar el addon', (close) => {
    const parts = h('div.upparts'), left = h('div.upleft'), files = h('div.versions', { role: 'listbox' }), view = h('div.diff'), err = h('p.error', { role: 'alert' });
    const go = button('Aplicar lo marcado', async () => {
      go.disabled = true; err.textContent = '';
      try {
        if (copy) await api('backupNow');
        const w = plan.build([...on]), jobs = [...await src.B.jobs(w.filter((x) => x.pack === 'BP')), ...(src.R ? await src.R.jobs(w.filter((x) => x.pack === 'RP')) : [])];
        await writeJobs('Actualizar el addon', jobs); close({ n: jobs.length, left: plan.manual([...on]) });
      } catch (e) { err.textContent = e.message; go.disabled = false; }
    }, { cls: 'primary', ic: 'up' });
    const show = (w) => { for (const b of files.children) b.setAttribute('aria-selected', String(b.dataset.k === w?.pack + w?.path)); if (!diff) return; const old = diff.getModel(), l = w ? languageOf(w.path) : 'json'; diff.setModel({ original: editor.createModel(w?.before ?? '', l), modified: editor.createModel(w?.data ?? '', l) }); drop(old); };
    const refresh = () => {
      const w = plan.build([...on]), manual = plan.manual([...on]);
      fillWith(files, w.map((x) => h('button', { role: 'option', data: { k: x.pack + x.path }, onclick: () => show(x) }, h('strong', {}, x.path.split('/').pop()), h('span', {}, x.pack + ' · ' + x.path)))); show(w[0]); go.disabled = !w.length;
      fillWith(left, h('h4', {}, manual.length ? `Para mirar a mano (${manual.length})` : 'Nada queda por mirar a mano'), manual.slice(0, 200).map((x) => h('p.hint', {}, h('code', {}, `${x.rel}:${x.line}`), ' ', x.message)));
    };
    const draw = () => {
      plan = planUpgrade({ manifest: src.manifest, rpManifest: src.rpManifest, scripts: src.scripts, blocks: src.blocks, target }); on.clear(); for (const p of plan.parts) if (p.on) on.add(p.id);
      fillWith(parts, plan.parts.length ? plan.parts.map((p) => h('label.check.uppart', { data: { id: p.id } }, h('input', { type: 'checkbox', checked: on.has(p.id), onchange: (e) => { if (e.target.checked) on.add(p.id); else on.delete(p.id); refresh(); } }), h('span', {}, h('strong', {}, p.label), h('small', {}, p.id === 'manifest' ? '' : p.count === 1 ? '1 cambio' : `${p.count} cambios`), h('span', {}, p.detail)))) : h('p.empty', {}, 'No hay nada que cambiar para esa versión.')); refresh();
    };
    requestAnimationFrame(() => { diff = editor.createDiffEditor(view, { theme: 'funis', readOnly: true, automaticLayout: true, renderSideBySide: true, fontSize: 13, minimap: { enabled: false }, scrollBeyondLastLine: false, originalEditable: false }); trash.push(() => { const x = diff.getModel(); diff.dispose(); drop(x); }); draw(); });
    return [h('div.toprow', {}, h('label.field', {}, 'Llevarlo a Minecraft', h('select', { onchange: (e) => { target = usable[e.target.selectedIndex]; draw(); } }, usable.map((t) => h('option', {}, t.v)))), h('label.check', {}, h('input', { type: 'checkbox', checked: true, onchange: (e) => { copy = e.target.checked; } }), h('span', {}, 'Hacer antes una copia completa del proyecto'))),
      h('div.upgrade', {}, h('div.upside', {}, parts, left), files, view), h('footer.sticky', {}, err, button('Cancelar', () => close()), go)];
  }, { wide: 'huge' });
  trash.forEach((f) => f());
  if (!r) return;
  toast(r.left.length ? `${r.n} archivos cambiados. Quedan ${r.left.length} cosas por mirar: están en Problemas.` : `${r.n} archivos cambiados`); emit('manifest');
  if (r.left[0]) emit('open', { id: bp.id, rel: r.left[0].rel, line: r.left[0].line });
}
