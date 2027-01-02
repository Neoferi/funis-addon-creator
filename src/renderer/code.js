/** Programación seria: revisión de scripts, TypeScript, cambio de nombre, importaciones automáticas y plantillas de código. */
import { state, api, toast, debounce, listen, strictText, prompt } from './core.js';
import { monaco, uriOf, fileOf, scriptText, apiNames, projectModules, setScriptOptions } from './lang.js';
import { checkAll, entryOf, checkScript, importEdit, exportsOf, isGenerated, isSource, jsOf, MARK, lineMap, SCRIPT } from '../shared/scripts.js';
import { SNIPPETS } from '../shared/snippets.js';

const { languages, editor, Range, MarkerSeverity } = monaco;
const T = monaco.typescript;

// ---------- Preferencias ----------
const KEYS = { checkJs: false, strict: false, compile: true };
export const prefs = { ...KEYS };
try { const s = JSON.parse(localStorage.getItem('code') ?? '{}'); for (const k of Object.keys(KEYS)) if (typeof s[k] === 'boolean') prefs[k] = s[k]; } catch { /* valores normales */ }
setScriptOptions(prefs);
export function setPref(k, v) { prefs[k] = v; try { localStorage.setItem('code', JSON.stringify(prefs)); } catch { /* solo esta sesión */ } setScriptOptions(prefs); }

// ---------- Servicio de TypeScript ----------
const bpId = () => state.project?.bp?.id;
const hasFile = (id) => { const s = new Set(state.files.get(id)?.files ?? []); return (r) => s.has(r); };
/** Servicio que atiende a un archivo; la primera vez espera a que arranque. */
export async function scriptService(rel) {
  const get = /\.ts$/i.test(rel) ? T.getTypeScriptWorker : T.getJavaScriptWorker;
  for (let i = 0; ; i++) {
    try { return await (await get())(); } catch (e) {
      if (!i) editor.createModel('', /\.ts$/i.test(rel) ? 'typescript' : 'javascript').dispose();
      if (i > 60) throw e;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
}
const flat = (m) => (typeof m === 'string' ? m : m.messageText + (m.next?.length ? '\n' + m.next.map(flat).join('\n') : ''));
const lineAt = (text, at) => text.slice(0, at).split('\n').length;
const IGNORE = new Set([2307, 7016]); // los módulos que faltan se explican mejor con el manifest a la vista

/** Problemas de un script, esté abierto o no. */
export async function diagnose(id, rel) {
  const text = scriptText(id, rel);
  if (text == null || isGenerated(text)) return [];
  const s = await scriptService(rel), u = uriOf(id, rel).toString();
  const list = (await Promise.all([s.getSyntacticDiagnostics(u), s.getSemanticDiagnostics(u)])).flat();
  return list.filter((d) => !IGNORE.has(d.code)).map((d) => ({ line: lineAt(text, d.start ?? 0), at: d.start ?? 0, severity: d.category === 1 ? 'error' : d.category === 0 ? 'warning' : 'info', code: d.code, message: flat(d.messageText) }));
}

/** Cambios de formato de un script, con el formateador de TypeScript. Uno con errores de sintaxis o generado no se toca. */
export async function formatScript(model) {
  const f = fileOf(model.uri); if (!f || isGenerated(model.getValue())) return [];
  const s = await scriptService(f.rel), u = model.uri.toString(); if ((await s.getSyntacticDiagnostics(u)).length) return [];
  const o = model.getOptions(), l = await s.getFormattingEditsForRange(u, 0, model.getValueLength(), { IndentSize: o.indentSize, TabSize: o.tabSize, ConvertTabsToSpaces: o.insertSpaces, NewLineCharacter: model.getEOL(), IndentStyle: 2, InsertSpaceAfterCommaDelimiter: true, InsertSpaceAfterSemicolonInForStatements: true, InsertSpaceBeforeAndAfterBinaryOperators: true, InsertSpaceAfterKeywordsInControlFlowStatements: true, InsertSpaceAfterFunctionKeywordForAnonymousFunctions: true, InsertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: true, InsertSpaceAfterOpeningAndBeforeClosingNonemptyBrackets: false, InsertSpaceAfterOpeningAndBeforeClosingNonemptyParenthesis: false, InsertSpaceAfterOpeningAndBeforeClosingTemplateStringBraces: false, PlaceOpenBraceOnNewLineForControlBlocks: false, PlaceOpenBraceOnNewLineForFunctions: false });
  const at = (n) => model.getPositionAt(n); return model.isDisposed() ? [] : l.map((e) => ({ offset: e.span.start, length: e.span.length, text: e.newText, range: Range.fromPositions(at(e.span.start), at(e.span.start + e.span.length)) })).sort((a, b) => a.offset - b.offset);
}

const SEV = { error: MarkerSeverity.Error, warning: MarkerSeverity.Warning, info: MarkerSeverity.Info };
/** Avisos propios (manifest, archivos que faltan) en los scripts abiertos. */
function lintScript(m) {
  if (m.isDisposed()) return;
  const f = fileOf(m.uri);
  if (!f || f.vanilla || f.id !== bpId() || !SCRIPT.test(f.rel)) return;
  const text = m.getValue(), list = isGenerated(text) ? [] : checkScript(f.rel, text, projectModules.manifest, hasFile(f.id));
  editor.setModelMarkers(m, 'funis', list.map((p) => { const a = m.getPositionAt(p.at), b = m.getPositionAt(p.at + p.len); return { startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: b.column, severity: SEV[p.severity], message: p.message }; }));
}
const isScript = (m) => ['javascript', 'typescript'].includes(m.getLanguageId());
editor.onDidCreateModel((m) => { if (!isScript(m)) return; const later = debounce(() => lintScript(m), 400); m.onDidChangeContent(later); later(); });
const lintAll = debounce(() => editor.getModels().filter(isScript).forEach(lintScript), 300);
for (const e of ['files', 'fsChange', 'manifest']) listen(e, lintAll);

// ---------- TypeScript a JavaScript ----------
const ownBuild = (id) => (state.files.get(id)?.files ?? []).some((f) => /^(scripts\/)?tsconfig\.json$/i.test(f));
/** Convierte un .ts. Devuelve { js, map } o { error }. */
export async function compile(id, rel) {
  const text = scriptText(id, rel);
  if (text == null) return { error: 'No se pudo leer' };
  const s = await scriptService(rel), u = uriOf(id, rel).toString(), bad = (await s.getSyntacticDiagnostics(u))[0];
  if (bad) return { error: `línea ${lineAt(text, bad.start ?? 0)}: ${flat(bad.messageText)}`, line: lineAt(text, bad.start ?? 0) };
  const r = await s.getEmitOutput(u), out = r.outputFiles.find((f) => /\.js$/i.test(f.name)), map = r.outputFiles.find((f) => /\.map$/i.test(f.name));
  if (!out) return { error: 'TypeScript no generó nada' };
  const js = out.text.replace(/\r?\n?\/\/# sourceMappingURL=.*\s*$/, '\n').trimEnd();
  return { js: `${js}\n${MARK}${rel.split('/').pop()}\n`, map: map ? lineMap(JSON.parse(map.text).mappings) : [] };
}
const warned = new Set();
/** Escribe el .js de un .ts guardado. Nunca toca un .js que no haya generado el programa. */
export async function emitJs(id, rel, { force = false } = {}) {
  if (id !== bpId() || !isSource(rel) || (!force && (!prefs.compile || ownBuild(id)))) return null;
  const dest = jsOf(rel), r = await compile(id, rel);
  if (r.error) { toast(`«${rel.split('/').pop()}» no se convirtió a JavaScript, ${r.error}`, 'error'); return false; }
  const old = await api('read', id, dest).catch((e) => { if (e.code === 'ENOENT') return null; throw e; });
  const before = old && strictText(old.data);
  if (old && (before === null || !isGenerated(before))) {
    if (!warned.has(id + dest) || force) toast(`«${dest}» ya existe y no lo creó este programa, así que no se reemplaza. Bórralo o cámbiale el nombre para generar el nuevo.`, 'error', 7000);
    warned.add(id + dest);
    return false;
  }
  if (before === r.js) return true;
  const w = await api('write', id, dest, new TextEncoder().encode(r.js), old ? old.mtime : null);
  if (w.conflict || w.exists) throw new Error(`«${dest}» cambió mientras se generaba; vuelve a guardar.`);
  return true;
}
/** Convierte todos los .ts del addon. */
export async function emitAll() {
  const id = bpId(), list = (state.files.get(id)?.files ?? []).filter(isSource);
  let ok = 0;
  for (const f of list) if (await emitJs(id, f, { force: true })) ok++;
  return { ok, total: list.length };
}

// ---------- Cambiar el nombre en todo el addon ----------
/** @param {(id, list) => Promise} edit aplica [{ rel, edits: [{ start, length, text }] }] */
export async function renameSymbol(ed, edit) {
  const m = ed.getModel(), f = m && fileOf(m.uri), p = ed.getPosition();
  if (!f || f.vanilla || !isScript(m)) return;
  const s = await scriptService(f.rel), u = m.uri.toString(), at = m.getOffsetAt(p), info = await s.getRenameInfo(u, at, {});
  if (!info?.canRename) { toast('Aquí no hay un nombre que se pueda cambiar'); return; }
  const all = (await s.findRenameLocations(u, at, false, false, true)) ?? [];
  if (all.some((x) => x.fileName.includes('/node_modules/')) || !all.length) { toast('Ese nombre es de la API de Minecraft y no se puede cambiar'); return; }
  const name = await prompt('Cambiar nombre', 'Nombre nuevo', info.displayName, { hint: 'Se cambia en todos los scripts del addon que lo usan.', check: (v) => (/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(v) ? null : 'Usa letras, números y _, sin espacios') });
  if (!name || name === info.displayName) return;
  const by = Map.groupBy(all, (x) => x.fileName), list = [];
  for (const [file, l] of by) {
    const r = fileOf(monaco.Uri.parse(file)), text = r && scriptText(r.id, r.rel);
    if (!r || text == null || isGenerated(text)) continue;
    list.push({ rel: r.rel, text, edits: l.map((x) => ({ start: x.textSpan.start, length: x.textSpan.length, text: (x.prefixText ?? '') + name + (x.suffixText ?? '') })) });
  }
  await edit(f.id, list);
  toast(list.length > 1 ? `Cambiado en ${list.length} archivos. Revísalos y guárdalos con Ctrl+Shift+S.` : `Cambiado en ${list[0]?.edits.length ?? 0} sitios`);
}

// ---------- Sugerencias ----------
const Kind = languages.CompletionItemKind;
const KINDS = { class: Kind.Class, const: Kind.Constant, let: Kind.Variable, enum: Kind.Enum, function: Kind.Function, interface: Kind.Interface, type: Kind.Interface };
const cache = new Map(); // ruta -> [texto, exportaciones]
function ownExports(id, rel) {
  const text = scriptText(id, rel), c = cache.get(rel);
  if (text == null) return [];
  if (c?.[0] === text) return c[1];
  const l = exportsOf(text.replace(/^export (default )?async function/gm, 'export $1function'));
  cache.set(rel, [text, l]);
  return l;
}
listen('projectClosed', () => { cache.clear(); warned.clear(); });
function relative(from, to) {
  const a = from.split('/').slice(0, -1), b = to.split('/');
  while (a.length && b.length > 1 && a[0] === b[0]) { a.shift(); b.shift(); }
  return (a.length ? '../'.repeat(a.length) : './') + b.join('/').replace(/\.ts$/i, '.js');
}
/** Script que arranca el juego, si todavía no llega hasta «rel». */
export function unusedFrom(id, rel) { const all = state.files.get(id)?.files ?? [], set = new Set(all), src = new Map(all.filter((f) => SCRIPT.test(f)).map((r) => [r, scriptText(id, r) ?? ''])), e = entryOf(projectModules.manifest); if (!e || !src.has(rel) || !checkAll(src, projectModules.manifest, (r) => set.has(r)).some((x) => x.rel === rel && x.unused)) return null; return [e.replace(/\.js$/i, '.ts'), e].find((r) => set.has(r)) ?? null; }
/** Hace que el juego cargue «rel» desde el script de arranque. */
export async function useScript(id, entry, rel, docs) { const line = `import '${relative(entry, rel)}';`, add = (t) => { const nl = t.includes('\r\n') ? '\r\n' : '\n'; return (t && !/\n$/.test(t) ? t + nl : t) + line + nl; }, tab = docs.tabAt(id, entry); if (tab?.model) { docs.apply(tab, add(tab.model.getValue())); toast(`Añadido a «${entry}». Guárdalo para que el juego lo use.`); return; } const { data, mtime } = await api('read', id, entry), text = strictText(data); if (text === null) throw new Error(`«${entry}» no está en UTF-8`); const r = await api('write', id, entry, new TextEncoder().encode(add(text)), mtime); if (r.conflict) throw new Error(`«${entry}» cambió en el disco; vuelve a intentarlo`); if (isSource(entry)) await emitJs(id, entry); toast(`El juego ya usa este archivo: se carga desde «${entry}».`); }
/** Lo que comparten los demás scripts del addon, con la ruta para usarlo desde «rel». */
export function otherExports(id, rel) { const all = state.files.get(id)?.files ?? [], set = new Set(all); return all.filter((r) => SCRIPT.test(r) && r !== rel && !/\.d\.ts$/i.test(r) && !(/\.js$/i.test(r) && set.has(r.replace(/\.js$/i, '.ts')))).flatMap((r) => ownExports(id, r).map((x) => ({ ...x, from: relative(rel, r) }))); }
languages.registerCompletionItemProvider(['javascript', 'typescript'], {
  provideCompletionItems(model, p) {
    const f = fileOf(model.uri);
    if (!f || f.vanilla || !SCRIPT.test(f.rel)) return null;
    const line = model.getValueInRange(new Range(p.lineNumber, 1, p.lineNumber, p.column)), w = model.getWordUntilPosition(p), before = line.slice(0, w.startColumn - 1);
    if (/[.\w'"`@/]$/.test(before) || /^\s*(\/\/|\*|import\b)/.test(line) || (before.match(/["'`]/g)?.length ?? 0) % 2) return null;
    const text = model.getValue(), range = new Range(p.lineNumber, w.startColumn, p.lineNumber, w.endColumn), out = [];
    const edits = (list) => {
      const l = [];
      for (const [mod, names] of list) { const e = importEdit(text, mod, names); if (e) { const q = model.getPositionAt(e.at); l.push({ range: new Range(q.lineNumber, q.column, q.lineNumber, q.column), text: e.text }); } }
      return l;
    };
    const offer = (mod, list) => {
      for (const x of list) {
        const e = edits([[mod, [x.name]]]);
        if (e.length) out.push({ label: { label: x.name, description: mod }, kind: KINDS[x.kind], insertText: x.name, range, additionalTextEdits: e, detail: 'Añade la importación', sortText: '8' + x.name });
      }
    };
    if (w.word.length > 0) {
      for (const [mod, list] of apiNames) offer(mod, list);
      const all = state.files.get(f.id)?.files ?? [], set = new Set(all);
      for (const r of all) if (SCRIPT.test(r) && r !== f.rel && !/\.d\.ts$/i.test(r) && !(/\.js$/i.test(r) && set.has(r.replace(/\.js$/i, '.ts')))) offer(relative(f.rel, r), ownExports(f.id, r));
    }
    for (const s of SNIPPETS) if (s.uses.every(([m]) => apiNames.has(m))) out.push({ label: { label: s.id, description: s.label }, kind: Kind.Snippet, insertText: s.body, insertTextRules: 4, range, additionalTextEdits: edits(s.uses), documentation: { value: s.label + '\n\n```js\n' + s.body.replace(/\$\{\d+:([^}]*)\}/g, '$1').replace(/\$\d+/g, '') + '\n```' }, sortText: '9' + s.id });
    return { suggestions: out };
  },
});
