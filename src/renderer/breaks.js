/** Puntos de interrupción: se dibujan junto al número de línea y se mueven con el texto al editar. */
import { state, emit, listen, debounce } from './core.js';
import { monaco, fileOf } from './lang.js';
import { SCRIPT } from '../shared/scripts.js';

const { editor } = monaco;
let owner = null, points = new Map(); // ruta -> [líneas]
const drawn = new WeakMap(); // modelo -> { ids }
const key = () => 'puntos:' + owner;
function sync() {
  const id = state.project?.bp?.id ?? null;
  if (id === owner) return;
  owner = id; points = new Map();
  try { for (const [r, l] of Object.entries(JSON.parse(localStorage.getItem(key()) ?? '{}'))) if (Array.isArray(l)) points.set(r, l.filter((n) => Number.isInteger(n) && n > 0)); } catch { /* sin puntos guardados */ }
}
const save = debounce(() => { if (!owner) return; try { localStorage.setItem(key(), JSON.stringify(Object.fromEntries(points))); } catch { /* solo esta sesión */ } }, 300);
const changed = () => { save(); emit('breaks'); };
const later = debounce(changed, 500);
const relOf = (m) => { const f = m && !m.isDisposed() && fileOf(m.uri); return f && !f.vanilla && f.id === state.project?.bp?.id && SCRIPT.test(f.rel) && !/\.d\.ts$/i.test(f.rel) ? f.rel : null; };

function draw(m) {
  const rel = relOf(m), d = drawn.get(m);
  if (!d || !rel) return;
  sync();
  const lines = (points.get(rel) ?? []).filter((n) => n <= m.getLineCount());
  d.ids = m.deltaDecorations(d.ids, lines.map((n) => ({ range: new monaco.Range(n, 1, n, 1), options: { glyphMarginClassName: 'brkpt', glyphMarginHoverMessage: { value: 'Punto de interrupción' }, stickiness: 1 } })));
}
editor.onDidCreateModel((m) => {
  if (!['javascript', 'typescript'].includes(m.getLanguageId())) return;
  drawn.set(m, { ids: [] });
  draw(m);
  m.onDidChangeContent(() => {
    const rel = relOf(m), d = drawn.get(m);
    if (!rel || !d.ids.length) return;
    const now = [...new Set(d.ids.map((i) => m.getDecorationRange(i)?.startLineNumber).filter(Boolean))].sort((a, b) => a - b), old = points.get(rel) ?? [];
    if (now.join() !== old.join()) { points.set(rel, now); later(); }
  });
});
export function toggleBreak(m, line) {
  const rel = relOf(m);
  if (!rel) return;
  sync();
  const l = points.get(rel) ?? [];
  points.set(rel, l.includes(line) ? l.filter((n) => n !== line) : [...l, line].sort((a, b) => a - b));
  if (!points.get(rel).length) points.delete(rel);
  draw(m); changed();
}
export function allBreaks() { sync(); return [...points].filter(([, l]) => l.length); }
export function removeBreak(rel, line) { points.set(rel, (points.get(rel) ?? []).filter((n) => n !== line)); if (!points.get(rel).length) points.delete(rel); editor.getModels().forEach(draw); changed(); }
/** Clic en el margen y tecla F9. */
export function breakGutter(ed) {
  ed.onMouseDown((e) => { if (e.event.leftButton && e.target.type === editor.MouseTargetType.GUTTER_GLYPH_MARGIN) toggleBreak(ed.getModel(), e.target.position.lineNumber); });
  ed.addAction({ id: 'fac.break', label: 'Poner o quitar punto de interrupción', keybindings: [monaco.KeyCode.F9], precondition: 'editorLangId == javascript || editorLangId == typescript', contextMenuGroupId: '9_debug', run: () => toggleBreak(ed.getModel(), ed.getPosition().lineNumber) });
}
listen('renamed', ({ id, from, to }) => {
  if (id !== owner) return;
  for (const [r, l] of [...points]) if (r === from || r.startsWith(from + '/')) { points.delete(r); points.set(to + r.slice(from.length), l); }
  changed();
});
listen('removed', ({ id, rel }) => { if (id === owner) { for (const r of [...points.keys()]) if (r === rel || r.startsWith(rel + '/')) points.delete(r); changed(); } });

let mark = null;
/** Señala la línea donde está parado el juego. */
export function markLine(id, rel, line) {
  if (mark && !mark.m.isDisposed()) mark.m.deltaDecorations(mark.ids, []);
  mark = null;
  const m = rel && editor.getModels().find((x) => { const f = fileOf(x.uri); return f?.id === id && f.rel === rel; });
  if (m && line <= m.getLineCount()) mark = { m, ids: m.deltaDecorations([], [{ range: new monaco.Range(line, 1, line, 1), options: { isWholeLine: true, className: 'dbgline', glyphMarginClassName: 'dbgarrow' } }]) };
}
