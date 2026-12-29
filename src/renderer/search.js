/** Panel «Buscar»: busca y reemplaza en todo el addon. */
import { h, api, emit, listen, button, packOf, fail, toast, debounce, confirmBox, strictText } from './core.js';
import { grouped } from './recent.js';
import { finder } from '../shared/scripts.js';

/** @param ws espacio de trabajo: los archivos abiertos se cambian en su pestaña */
export function searchPanel(host, ws) {
  const results = h('div.scroll'), opt = { exact: false, word: false };
  const input = h('input', { type: 'search', placeholder: 'Buscar en todos los archivos', spellcheck: false, 'aria-label': 'Buscar en todos los archivos', oninput: () => run() });
  const by = h('input', { type: 'text', placeholder: 'Reemplazar por', spellcheck: false, 'aria-label': 'Reemplazar por' });
  const flag = (k, label, title) => { const b = h('button.flag', { title, 'aria-label': title, 'aria-pressed': 'false', onclick: () => { opt[k] = !opt[k]; b.setAttribute('aria-pressed', String(opt[k])); run(); } }, label); return b; };
  const go = button('Reemplazar todo', () => replace(), { disabled: true });
  let seq = 0, last = [];
  host.append(h('div.panelhead', {}, input, flag('exact', 'Aa', 'Distinguir mayúsculas'), flag('word', '«a»', 'Solo palabras completas')), h('div.panelhead.second', {}, by, go), results);
  const query = () => input.value.trim();

  const run = debounce(async () => {
    const q = query(), n = ++seq;
    go.disabled = true;
    if (q.length < 2) { last = []; results.replaceChildren(h('p.empty', {}, 'Escribe al menos dos letras.')); return; }
    try {
      const r = await api('search', q, opt);
      if (n !== seq) return;
      last = r; go.disabled = !r.length;
      const groups = Map.groupBy(r, (x) => x.id + '/' + x.rel);
      results.replaceChildren(...(r.length ? [h('p.hint', {}, `${r.length}${r.length >= 500 ? ' o más' : ''} resultados en ${groups.size} archivos`)] : [h('p.empty', {}, 'Sin resultados.')]), ...[...groups.values()].map((l) => h('div.group', {}, h('strong', { title: l[0].rel }, `${packOf(l[0].id)?.kind} · ${l[0].rel}`, h('button.link', { title: 'Reemplazar solo en este archivo', onclick: () => replace(l[0]) }, 'Reemplazar')), l.map((x) => h('button.hit', { onclick: () => emit('open', { id: x.id, rel: x.rel, line: x.line }) }, h('small', {}, String(x.line)), h('span', {}, x.text))))));
    } catch (e) { fail(e); }
  }, 250);

  async function replace(only) {
    const q = query(), to = by.value, o = { ...opt };
    if (q.length < 2) return;
    let list = await api('searchFiles', q, o);
    if (only) list = list.filter((x) => x.id === only.id && x.rel === only.rel);
    // Lo que hay sin guardar en las pestañas también cuenta
    for (const t of ws.tabs) {
      if (!t.model || t.vanilla || !packOf(t.id) || (only && (t.id !== only.id || t.rel !== only.rel))) continue;
      const n = t.model.getValue().match(finder(q, o))?.length ?? 0, x = list.find((y) => y.id === t.id && y.rel === t.rel);
      if (x) x.n = n; else if (n && t.dirty) list.push({ id: t.id, rel: t.rel, n });
    }
    list = list.filter((x) => x.n);
    const total = list.reduce((a, x) => a + x.n, 0);
    if (!total) { run(); return; }
    if (!(await confirmBox('Reemplazar en el addon', to ? `Se cambiará «${q}» por «${to}» ${total} veces en ${list.length} archivos. Antes de cada cambio se guarda una copia en el historial del archivo.` : `Se borrará «${q}» ${total} veces en ${list.length} archivos. Antes de cada cambio se guarda una copia en el historial del archivo.`, 'Reemplazar'))) return;
    const bad = [];
    let done = 0;
    await grouped(`Reemplazar «${q}» por «${to}»`.slice(0, 110), async () => { for (const x of list) {
      const t = ws.find(x.id, x.rel);
      try {
        if (t?.model) {
          if (t.readOnly) throw new Error('solo lectura');
          const clean = !t.dirty;
          ws.applyText(t, t.model.getValue().replace(finder(q, o), () => to));
          if (clean && !(await ws.save(t, true))) throw new Error('no se guardó');
        } else {
          const { data, mtime } = await api('read', x.id, x.rel), text = strictText(data);
          if (text === null) throw new Error('no está en UTF-8');
          const r = await api('write', x.id, x.rel, new TextEncoder().encode(text.replace(finder(q, o), () => to)), mtime, true);
          if (r.conflict || r.exists) throw new Error('cambió en el disco');
        }
        done++;
      } catch (e) { bad.push(`${x.rel} (${e.message})`); }
    } });
    toast(`Reemplazado en ${done} archivos`);
    if (bad.length) toast('No se pudo cambiar: ' + bad.slice(0, 4).join(', ') + (bad.length > 4 ? '…' : ''), 'error', 9000);
    run();
  }
  const clear = () => { seq++; last = []; input.value = ''; by.value = ''; go.disabled = true; results.replaceChildren(); };
  listen('projectClosed', clear);
  listen('fsChange', () => { if (!host.hidden && query().length > 1) run(); });
  return { focus: () => input.select(), clear, fill(q) { if (q) { input.value = q; run(); } input.select(); }, get count() { return last.length; } };
}
