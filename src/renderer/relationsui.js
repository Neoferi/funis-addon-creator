/** Vista de relaciones: a la izquierda lo que usa, a la derecha quién lo usa. Se recorre pulsando. */
import { h, api, button, icon, dialog, fillWith, packOf, idx, emit, toast, state } from './core.js';
import { lossOf, renamable, renameProblem } from '../shared/relations.js';
import { jsonType } from '../shared/filetypes.js';
import { refresh } from './explorer.js';
import { grouped } from './recent.js';
import { packs } from './core.js';
import { WORLDGEN } from '../shared/worldcheck.js';

const typeOf = (x) => jsonType(packOf(x.id)?.kind, x.rel)?.label ?? (/\.(js|ts)$/i.test(x.rel) ? 'Script' : /\.mcfunction$/i.test(x.rel) ? 'Función' : /\.mcstructure$/i.test(x.rel) ? 'Estructura' : /\.lang$/i.test(x.rel) ? 'Textos' : /\.(png|tga|jpe?g)$/i.test(x.rel) ? 'Textura' : /\.(ogg|wav|fsb)$/i.test(x.rel) ? 'Sonido' : 'Archivo');
/** Lo que revisa Claude con check_entity y check_worldgen, a mano. Devuelve el archivo que se pulsa. */
const reviewDialog = (title, list) => dialog(title, (close) => {
  const rank = { error: 0, warning: 1, info: 2, ok: 3 }, l = list.toSorted((a, b) => rank[a.severity] - rank[b.severity]), bad = l.filter((x) => x.severity !== 'ok'), good = l.filter((x) => x.severity === 'ok'), item = (x) => h('li', { class: x.severity }, x.rel ? h('button.link', { type: 'button', onclick: () => close({ id: packs().find((p) => p.kind === 'BP')?.id, rel: x.rel }) }, x.rel + ':') : h('strong', {}, x.area + ':'), ' ' + x.message);
  return [bad.length ? h('ul.uireview.long', {}, bad.slice(0, 300).map(item)) : h('p', {}, 'Sin problemas.'), good.length > 0 && h('details', {}, h('summary', {}, `Bien: ${good.length}`), h('ul.uireview.long.good', {}, good.map(item))), h('footer.sticky', {}, button('Cerrar', () => close()))];
}, { wide: true });

/** @param {{ id?: string, rel?: string, name?: string }} start */
export async function relationsDialog(start) {
  const past = []; let cur = start;
  const to = await dialog('Relaciones', (close) => {
    const box = h('div.relbox'), known = h('datalist#rel-ids', {}, ['entity', 'item', 'block', 'particle', 'geometry', 'animation', 'recipe', 'feature', 'biome', 'sound'].flatMap((l) => idx(l).filter((x) => state.index.get(l)?.has(x))).slice(0, 5000).map((x) => h('option', { value: x })));
    const find = h('input', { type: 'search', list: 'rel-ids', placeholder: 'Buscar un identificador', spellcheck: false, 'aria-label': 'Buscar un identificador', onchange: () => { if (find.value.trim()) go({ name: find.value.trim() }); } });
    const go = (x) => { past.push(cur); cur = x; draw(); };
    const card = (x, extra) => h('button.relcard', { type: 'button', title: x.rel, onclick: () => go({ id: x.id, rel: x.rel }) }, h('span.chip', { class: packOf(x.id)?.kind.toLowerCase() }, packOf(x.id)?.kind), h('span', {}, h('strong', {}, x.names?.[0]?.[1] ?? x.rel.split('/').pop()), h('small', {}, typeOf(x) + (x.names?.length > 1 ? ` · +${x.names.length - 1}` : '')), extra && h('small', {}, extra)));
    let turn = 0;
    async function draw() {
      const mine = ++turn; let r;
      try { r = await api('relations', cur); } catch (e) { fillWith(box, h('p.error', {}, e.message)); return; }
      if (mine !== turn) return;
      const names = r.self.flatMap((s) => s.names), main = cur.name ?? names[0]?.[1] ?? cur.rel, files = r.self.length ? r.self : cur.rel ? [{ id: cur.id, rel: cur.rel, names: [] }] : [];
      if (!files.length) { fillWith(box, h('p.empty', {}, `«${main}» no se define en este addon.`)); return; }
      const lost = lossOf(names.map(([l]) => l)), can = names.length && [...new Set(names.map(([, n]) => n))].find((n) => n === main && renamable(n) && !/^minecraft:/.test(n));
      fillWith(box, h('section', {}, h('h4', {}, `Usa (${r.uses.length})`), r.uses.length ? r.uses.slice(0, 300).map((x) => card(x)) : h('p.empty', {}, 'Nada más del addon.')),
        h('section.relself', {}, h('h3', {}, main), files.map((f) => h('button.link', { type: 'button', onclick: () => close(f) }, `${packOf(f.id)?.kind}/${f.rel}`)),
          h('div.relwarn', {}, h('strong', {}, icon('warn', 15), ' Si lo borras'), h('p', {}, r.users.length ? (r.users.length === 1 ? '1 archivo se queda sin él.' : `${r.users.length} archivos se quedan sin él.`) : 'Ningún archivo del addon lo nombra. Puede estar en uso en un mundo o en un comando escrito a mano.'), r.users.length > 0 && lost.map((t) => h('p', {}, t))),
          names.some(([l]) => l === 'entity' || l === 'clientEntity') && button('Revisar la criatura', () => review('Revisar la criatura', 'checkEntity', names.find(([l]) => l === 'entity' || l === 'clientEntity')[1]), { ic: 'check', title: 'Comprueba que su modelo, texturas, animaciones, sonidos, botín, nombre y comportamiento existen y encajan' }),
          files.some((f) => WORLDGEN.test(f.rel)) && button('Revisar la generación del mundo', () => review('Generación del mundo', 'checkWorldgen'), { ic: 'check', title: 'Busca referencias rotas y piezas que el juego no generaría sin avisar' }),
          can && button('Cambiar el identificador en todo el addon…', () => rename(can, r.users.length + files.length), { ic: 'pencil' })),
        h('section', {}, h('h4', {}, `Lo usan (${r.users.length})`), r.users.length ? r.users.slice(0, 300).map((x) => card(x, x.lines[0] ? `línea ${x.lines.join(', ')}${x.n > x.lines.length ? '…' : ''}` : '')) : h('p.empty', {}, 'Nadie en el addon.')));
      back.disabled = !past.length;
    }
    async function review(title, call, id) { try { const r = await api(call, ...(id === undefined ? [] : [id])), f = await reviewDialog(title, r?.list ?? []); if (f?.rel) close(f); } catch (e) { toast(e.message, 'error'); } }
    async function rename(from, n) {
      const next = await dialog('Cambiar el identificador', (done) => {
        const err = h('p.error', { role: 'alert' }), input = h('input', { value: from, spellcheck: false, autofocus: true });
        return h('form', { onsubmit: (e) => { e.preventDefault(); const v = input.value.trim(), bad = renameProblem(from, v); if (bad) err.textContent = bad; else done(v); } }, h('p.hint', {}, `Se cambia en los packs, los scripts, las funciones, los textos y las estructuras: ${n} archivos. No cambia el nombre de los archivos.`), h('p.hint', {}, 'Los mundos ya creados guardan el nombre antiguo: lo que hubiera colocado con él desaparece.'), h('label.field', {}, 'Identificador nuevo', input), err, h('footer', {}, button('Cancelar', () => done()), h('button.btn.primary', { type: 'submit' }, 'Cambiar')));
      });
      if (!next) return;
      try { await grouped('Cambiar el identificador', () => api('renameId', from, next)); for (const p of packs()) await refresh(p.id); toast(`«${from}» ahora es «${next}»`); cur = cur.rel ? cur : { name: next }; draw(); } catch (e) { toast(e.message, 'error'); }
    }
    const back = button('Atrás', () => { cur = past.pop() ?? cur; draw(); }, { ic: 'back', disabled: true });
    draw();
    return [h('div.toprow', {}, back, find, known), box, h('footer.sticky', {}, button('Cerrar', () => close()))];
  }, { wide: 'huge' });
  if (to) emit('open', { id: to.id, rel: to.rel });
}
