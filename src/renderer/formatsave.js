/** Dar formato a un archivo abierto sin mover el cursor ni lo que se está viendo. */
import { monaco, fileOf } from './lang.js';
import { formatScript } from './code.js';
import { edPrefs } from './editorprefs.js';
import { formatEdits, moveOffset } from '../shared/jsonformat.js';

/** Por encima de este tamaño se guarda sin formato: abrir y guardar tiene que seguir siendo rápido. */
const MAX = 2e6, WAIT = 2500;
/** Cambios de formato de un JSON, para Monaco. */
export function jsonEdits(model) {
  if (model.getValueLength() > MAX) return [];
  const at = (n) => model.getPositionAt(n);
  return (formatEdits(model.getValue(), model.getEOL()) ?? []).map((e) => ({ offset: e.offset, length: e.length, text: e.text, range: monaco.Range.fromPositions(at(e.offset), at(e.offset + e.length)) }));
}
async function editsOf(t) {
  const lang = t.model.getLanguageId();
  if (lang === 'json') return edPrefs.formatJson ? jsonEdits(t.model) : [];
  if (!edPrefs.formatJs || !['javascript', 'typescript'].includes(lang) || t.model.getValueLength() > MAX / 4) return [];
  let timer; return Promise.race([formatScript(t.model), new Promise((r) => { timer = setTimeout(() => r([]), WAIT); })]).finally(() => clearTimeout(timer));
}
/** Lo que se ve en un editor, atado a su texto: la línea del cursor si está a la vista o, si no, la primera que se ve. */
function hold(ed) {
  const m = ed.getModel(), seen = ed.getVisibleRanges(), cur = ed.getPosition(), p = cur && seen.some((r) => r.containsPosition(cur)) ? cur : seen[0]?.getStartPosition(); if (!p) return () => {};
  const at = m.getOffsetAt(p), gap = ed.getTopForPosition(p.lineNumber, p.column) - ed.getScrollTop(), left = ed.getScrollLeft(), sel = ed.getSelections().map((s) => [m.getOffsetAt(s.getSelectionStart()), m.getOffsetAt(s.getPosition())]);
  return (edits) => {
    const pos = (n) => m.getPositionAt(moveOffset(edits, n)), q = pos(at);
    ed.setSelections(sel.map(([a, b]) => monaco.Selection.fromPositions(pos(a), pos(b))));
    ed.setScrollPosition({ scrollTop: ed.getTopForPosition(q.lineNumber, q.column) - gap, scrollLeft: left }, 1);
  };
}
/** Da formato a una pestaña antes de guardarla. Si algo falla se queda como está: nunca impide guardar. */
export async function formatTab(t, editors) {
  const m = t.model; if (!m || t.readOnly || t.vanilla || fileOf(m.uri)?.vanilla) return;
  try {
    const version = m.getVersionId(), edits = await editsOf(t);
    if (!edits.length || m.isDisposed() || m.getVersionId() !== version) return; // se siguió escribiendo: esas ediciones ya no valen
    const back = editors.filter((e) => e?.getModel() === m).map(hold), view = t.view;
    const moved = view?.cursorState?.map((c) => ({ c, from: [c.selectionStart, c.position].map((p) => m.getOffsetAt(p)) }));
    // Si el último cambio viene de un editor visual o el código no está a la vista, el formato se deshace junto con él
    if (t.noCode || t.visual === m.getAlternativeVersionId() || !editors.some((e) => e?.getModel() === m)) m.popStackElement(); else m.pushStackElement();
    m.pushEditOperations([], edits.map(({ range, text }) => ({ range, text })), () => null); m.pushStackElement();
    for (const b of back) b(edits);
    if (moved) t.view = { ...view, cursorState: moved.map(({ from: [a, b], c }) => { const p = (n) => { const q = m.getPositionAt(moveOffset(edits, n)); return { lineNumber: q.lineNumber, column: q.column }; }; return { ...c, selectionStart: p(a), position: p(b) }; }) };
  } catch { /* se guarda sin formato */ }
}
