/** Cambios recientes: deshacer de una vez lo que cambió varios archivos, también lo que hizo Claude. */
import { h, api, button, dialog, toast, fail, emit, confirmBox, state, packOf } from './core.js';
import { DOING } from './assistant.js';

/** Ejecuta algo que escribe varios archivos y lo anota como una sola acción. */
export async function grouped(label, fn) {
  const n = await api('changeBegin', label).catch(() => 0);
  try { return await fn(); } finally { if (n) await api('changeEnd', n).catch(() => {}); }
}

const when = (n) => new Date(n).toLocaleString(window.funis.lang, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
/** Nombre de un encargo: el que le puso Claude o, si no le puso ninguno, uno general. */
const taskName = (g) => `Claude: ${g.task.label || 'Encargo sin título'}`;
/** Deshacer lo deshecho es rehacer: así el nombre no crece cada vez. */
function undoName(label) {
  const un = `Deshacer: ${''}`, re = `Rehacer: ${''}`;
  return (label.startsWith(un) ? re + label.slice(un.length) : label.startsWith(re) ? un + label.slice(re.length) : un + label).slice(0, 120);
}
/** «Claude: edit_files» se lee mejor como «Claude: Cambia varios archivos». */
const nameOf = (label) => label.replace(/: ([a-z]+(?:_[a-z]+)+)$/, (m, t) => (Object.hasOwn(DOING, t) ? ': ' + DOING[t] : m));
const count = (n) => (n === 1 ? '1 archivo' : `${n} archivos`);

async function undo(g, later) {
  const r = await api('changeUndo', g.n, later, undoName(later === 'task' ? taskName(g) : g.label)), ids = new Set();
  for (const m of r.moved) { if (m.id === m.toId) emit('renamed', { id: m.id, from: m.from, to: m.to }); else emit('removed', { id: m.id, rel: m.from }); ids.add(m.id).add(m.toId); }
  for (const x of r.removed) { emit('removed', x); ids.add(x.id); }
  for (const id of ids) if (packOf(id)) { state.files.set(id, await api('list', id)); emit('files', id); }
  return r;
}

const KIND = { new: 'creado', edit: 'cambiado', move: 'movido', gone: 'eliminado' };
export function recentDialog() {
  return dialog('Cambios recientes', (close) => {
    const box = h('div.recent');
    let note = null, busy = false;
    const go = async (g, later, count) => {
      if (busy) return;
      if (later === true && !(await confirmBox('Deshacer desde aquí', `Se deshacen este cambio y los ${count} que vinieron después. Los archivos que hayas editado luego no se tocan.`, 'Deshacer'))) return;
      busy = true;
      try {
        const r = await undo(g, later);
        toast(r.done === 1 ? '1 archivo como estaba' : `${r.done} archivos como estaban`);
        note = r.left.length ? h('div.notice', { role: 'alert' }, h('p', {}, `${r.left.length} archivos no se han tocado:`), h('ul', {}, r.left.slice(0, 50).map((x) => h('li', {}, `${x.rel}: ${x.why}`)))) : null;
      } catch (e) { fail(e); }
      busy = false;
      if (box.isConnected) await draw();
    };
    async function draw() {
      const l = await api('changeList');
      const line = (g) => {
        const i = l.indexOf(g), after = l.slice(0, i).filter((x) => !x.undone).length;
        return h('details.fold', {}, h('summary', {}, h('span.grow', {}, h('strong', {}, nameOf(g.label)), h('small', {}, `${when(g.n)} · ${count(g.files)}`)),
          g.undone ? h('span.dim', {}, 'Deshecho') : button('Deshacer', (e) => { e.preventDefault(); go(g, false); }, { cls: 'small' })),
        h('div.foldbody', {}, h('ul', {}, g.some.map((f) => h('li', {}, `${packOf(f.id)?.kind ?? ''}/${f.rel} (${KIND[f.kind]})`)), g.files > g.some.length && h('li', {}, `… y ${g.files - g.some.length} más`)),
          !g.undone && after > 0 && button('Deshacer desde aquí', () => go(g, true, after), { cls: 'small' })));
      };
      /** Un encargo de Claude: sus llamadas van dentro y se deshacen todas de una vez. */
      const whole = (some) => {
        const left = some.filter((g) => !g.undone), g = some[0];
        return h('details.fold.task', {}, h('summary', {}, h('span.grow', {}, h('strong', {}, taskName(g)), h('small', {}, `${when(some.at(-1).n)} · ${some.length} cambios`)),
          left.length ? button('Deshacer el encargo', (e) => { e.preventDefault(); go(left[0], 'task'); }, { cls: 'small' }) : h('span.dim', {}, 'Deshecho')),
        h('div.foldbody', {}, some.map(line)));
      };
      const by = Map.groupBy(l.filter((g) => g.task), (g) => g.task.n), done = new Set(), rows = [];
      for (const g of l) { const some = g.task && by.get(g.task.n); if (!some || (some.length === 1 && !g.task.label)) rows.push(line(g)); else if (!done.has(g.task.n)) { done.add(g.task.n); rows.push(whole(some)); } }
      box.replaceChildren(...[note, !l.length && h('p.empty', {}, 'Todavía no hay cambios de varios archivos ni de Claude en este proyecto.'), ...rows].filter(Boolean));
    }
    draw().catch(fail);
    return [h('p.hint', {}, 'Cada línea es una acción que cambió uno o más archivos. Se guardan 14 días.'), box, h('footer', {}, button('Cerrar', () => close()))];
  }, { wide: true });
}
