/** Monaco: lenguajes, autocompletado por contexto, documentación y diagnósticos. */
import { tryJsonc } from '../shared/jsonc.js';
import * as monaco from 'monaco-editor/editor/editor.main.js';
import { state, packOf, idx, isOwn, lib, readText, debounce, emit, listen } from './core.js';
import { jsonType, typeById } from '../shared/filetypes.js';
import { indexFile } from '../shared/indexer.js';
import { createCommands } from '../shared/commands.js';
import { SCRIPT, exportsOf } from '../shared/scripts.js';
import { judgeRef, prefixesOf } from '../shared/refs.js';

export { monaco };
const { languages, editor, Uri, Range, MarkerSeverity } = monaco;
const Kind = languages.CompletionItemKind;

self.MonacoEnvironment = { getWorker: (_id, label) => new Worker(label === 'typescript' || label === 'javascript' ? './ts.worker.js' : './editor.worker.js') };

// ---------- Documentos ----------
export const uriOf = (id, rel) => Uri.from({ scheme: 'file', path: `/${id}/${rel}` });
/** Datos del archivo que muestra un modelo. Los vanilla usan el id "vanilla-BP" o "vanilla-RP". */
export function fileOf(uri) {
  const m = /^\/([^/]+)\/(.+)$/.exec(uri.path);
  if (!m) return null;
  const v = /^vanilla-(BP|RP)$/.exec(m[1]);
  const kind = v ? v[1] : packOf(m[1])?.kind;
  if (!kind) return null;
  return { id: m[1], rel: m[2], kind, vanilla: !!v, type: /\.(json|material)$/i.test(m[2]) ? jsonType(kind, m[2])?.id ?? null : null };
}

// ---------- Servicio JSON ----------
let jsonWorker, seq = 0;
const waiting = new Map();
/** Sin los datos de Minecraft también se usa: los errores de escritura se ven igual. */
export function startJson() {
  jsonWorker?.terminate();
  for (const w of waiting.values()) w.resolve(null);
  waiting.clear();
  sent.clear();
  jsonWorker = new Worker('./json.worker.js?lang=' + window.funis.lang);
  jsonWorker.onmessage = ({ data }) => { const w = waiting.get(data.seq); waiting.delete(data.seq); if (data.error) w?.reject(new Error(data.error)); else w?.resolve(data.result); };
  // Si el servicio falla por completo, nadie se queda esperando
  jsonWorker.onerror = () => { for (const w of waiting.values()) w.resolve(null); waiting.clear(); sent.clear(); };
}
const sent = new Map();
const callJson = (op, args) => new Promise((resolve, reject) => { waiting.set(++seq, { resolve, reject }); jsonWorker.postMessage({ seq, op, args }); });
/** Envía el texto solo cuando cambió desde la última petición. */
function askJson(op, model, extra = {}) {
  const uri = model.uri.toString(), version = model.getVersionId();
  const args = { uri, version, type: fileOf(model.uri)?.type ?? null, ...extra };
  if (sent.get(uri) !== version) { args.text = model.getValue(); sent.set(uri, version); }
  return callJson(op, args);
}
/** Campos del formulario y valor con el que empieza uno nuevo. */
export const askForm = (model, paths) => askJson('form', model, { paths }), askNew = (model, path, key, want) => askJson('formNew', model, { path, key, want });
export function forget(model) { const uri = model.uri.toString(); sent.delete(uri); callJson('close', { uri }); }

/** Campos que admite un sitio de un archivo que puede no estar abierto. add: con qué valor empezaría ese campo. */
export async function fieldsOf(id, rel, text, at, add) {
  const type = jsonType(packOf(id)?.kind, rel)?.id ?? null, uri = 'check://' + Math.random(), base = { uri, version: 1, type, text };
  try {
    let v = tryJsonc(text); if (!type) throw new Error('No hay esquema para este tipo de archivo'); if (!v) throw new Error('El archivo tiene errores de sintaxis: usa validate_file');
    const path = at.map((k) => { const n = Array.isArray(v) ? +k : k; v = v?.[n]; return n; }), r = await callJson('form', { ...base, paths: [path] });
    if (!r?.levels?.[0]) throw new Error('En ese sitio no hay un objeto ni una lista');
    return { level: r.levels[0], start: add === undefined ? undefined : (await callJson('formNew', { ...base, path, key: r.levels[0].list ? r.levels[0].fields.length : add }))?.value };
  } finally { callJson('close', { uri }); }
}
/** Lo que definen unos archivos que aún no se han guardado: lista → identificadores en minúsculas. */
export function definedIn(files) {
  const out = new Map();
  for (const f of files) for (const [list, x] of indexFile(packOf(f.id)?.kind, f.rel, f.text)) (out.get(list) ?? out.set(list, new Set()).get(list)).add(x.toLowerCase());
  return out;
}
/** Valida un texto que puede no estar abierto (lo usa la conexión con Claude). also: lo que definen los archivos que van con él. */
export async function validateText(id, rel, text, also = null) {
  if (/\.mcfunction$/i.test(rel)) return 'Sin validación para este tipo de archivo';
  if (!/\.(json|material)$/i.test(rel)) return 'Sin validación para este tipo de archivo';
  const uri = 'check://' + Math.random();
  const kind = packOf(id)?.kind;
  const type = jsonType(kind, rel)?.id ?? null;
  const r = await callJson('validate', { uri, version: 1, type, text });
  callJson('close', { uri });
  if (!r) throw new Error('El validador se está reiniciando; inténtalo de nuevo');
  const list = [...r.items.map((x) => ({ line: x.range.start.line + 1, severity: x.severity, message: x.message })), ...checkRefs(r.refs, also).map((x) => ({ line: x.startLineNumber, severity: x.level, message: x.message }))];
  return { type: typeById(type)?.label ?? 'Sin esquema', problems: list };
}

// ---------- Datos de las librerías ----------
let commands = null, molang = new Map();
export async function loadLibData() {
  startJson();
  const [q, c, ids, known] = await Promise.all([
    lib('vanilla/metadata/molang_modules/mojang-molang-queries.json'), lib('vanilla/metadata/command_modules/mojang-commands.json'),
    lib('vanilla/ids.json'), lib('schemas/known.json'),
  ]);
  const van = (n) => lib(`vanilla/metadata/vanilladata_modules/mojang-${n}.json`).then((d) => d.data_items.map((x) => x.name)).catch(() => []);
  const [blocks, items, entities, biomes] = await Promise.all(['blocks', 'items', 'entities', 'biomes'].map(van));
  const extra = { block: blocks, item: items, entity: entities, biome: biomes };
  const out = Object.fromEntries(Object.entries(ids).map(([k, v]) => [k, v.map(([id, [pack, rel]]) => [id, ['vanilla-' + pack, rel]])]));
  for (const [k, l] of Object.entries(extra)) {
    const m = new Map(out[k] ?? []);
    for (const id of l) if (!m.has(id)) m.set(id, null);
    out[k] = [...m];
  }
  molang = new Map([
    ...q.queries.map((x) => [x.name.toLowerCase(), { ...x, sets: x.version_ranges?.flatMap((v) => v.query_sets) ?? [] }]),
    ...q.math_functions.map((x) => [x.name.toLowerCase(), { ...x, sets: null }]),
  ]);
  commands = createCommands(c);
  callJson('setKnown', known);
  callJson('setMolang', [...molang].map(([k, v]) => [k, { min_args: v.min_args, max_args: v.max_args }]));
  return out;
}
export const libData = () => ({ molang, commands });

// ---------- Lenguajes ----------
languages.register({ id: 'json', extensions: ['.json', '.material'] });
languages.setLanguageConfiguration('json', {
  wordPattern: /("(?:[^\\"]*(?:\\.)?)*"?)|[^\s{}[\],:]+/,
  comments: { lineComment: '//', blockComment: ['/*', '*/'] },
  brackets: [['{', '}'], ['[', ']']],
  autoClosingPairs: [{ open: '{', close: '}', notIn: ['string'] }, { open: '[', close: ']', notIn: ['string'] }, { open: '"', close: '"', notIn: ['string'] }],
});
languages.setMonarchTokensProvider('json', {
  tokenizer: {
    root: [
      [/"(?:[^"\\]|\\.)*"(?=\s*:)/, 'key'], [/"/, 'string', '@str'], [/-?\d+(\.\d+)?([eE][-+]?\d+)?/, 'number'], [/\b(true|false|null)\b/, 'keyword'],
      [/[{}[\]]/, '@brackets'], [/[,:]/, 'delimiter'], [/\/\/.*/, 'comment'], [/\/\*/, 'comment', '@comment'],
    ],
    str: [
      [/\b(query|variable|math|temp|context|geometry|texture|material|array|q|v|t|c)\.[\w.]+/i, 'molang'], [/minecraft:[\w.:]+/, 'id'], [/[^"\\\w]+/, 'string'], [/\w+/, 'string'], [/\\./, 'escape'], [/"/, 'string', '@pop'],
    ],
    comment: [[/\*\//, 'comment', '@pop'], [/./, 'comment']],
  },
});
languages.register({ id: 'mcfunction', extensions: ['.mcfunction'] });
languages.setLanguageConfiguration('mcfunction', { comments: { lineComment: '#' }, wordPattern: /[^\s=,[\]{}"]+/, brackets: [['{', '}'], ['[', ']']], autoClosingPairs: [{ open: '[', close: ']' }, { open: '{', close: '}' }, { open: '"', close: '"' }] });
languages.setMonarchTokensProvider('mcfunction', {
  tokenizer: { root: [[/^\s*#.*/, 'comment'], [/^\s*\/?[a-z]+/, 'keyword'], [/\brun\s+[a-z]+/, 'keyword'], [/@[a-z]+/, 'molang'], [/"(?:[^"\\]|\\.)*"/, 'string'], [/[~^]?-?\d+(\.\d+)?/, 'number'], [/[~^]/, 'number'], [/[\w.]+:[\w./]+/, 'id'], [/[a-z_]+(?==)/, 'key'], [/./, '']] },
});
languages.register({ id: 'lang', extensions: ['.lang'] });
languages.setMonarchTokensProvider('lang', { tokenizer: { root: [[/^##.*/, 'comment'], [/^[^=]+(?==)/, 'key'], [/=/, 'delimiter'], [/§./, 'molang'], [/%[\d$]*[sd]/, 'number'], [/./, 'string']] } });
languages.setLanguageConfiguration('lang', { comments: { lineComment: '##' } });

editor.defineTheme('funis', {
  base: 'vs-dark', inherit: true,
  rules: [
    { token: 'key', foreground: '7cc4ff' }, { token: 'string', foreground: 'c5e1a5' }, { token: 'molang', foreground: 'd6a3ff' }, { token: 'id', foreground: 'ffd166' }, { token: 'number', foreground: 'ffb074' },
    { token: 'keyword', foreground: 'ff8fb1' }, { token: 'comment', foreground: '748091' }, { token: 'escape', foreground: 'ffb074' }, { token: 'delimiter', foreground: '9aa4b2' },
  ],
  colors: { 'editor.background': '#14171c', 'editorGutter.background': '#14171c', 'editor.lineHighlightBackground': '#1b1f26', 'editorLineNumber.foreground': '#4d5766', 'editorWidget.background': '#1c2027', 'editorSuggestWidget.background': '#1c2027', 'editorSuggestWidget.selectedBackground': '#2b3a5c', 'editorHoverWidget.background': '#1c2027', 'minimap.background': '#14171c', 'editorStickyScroll.background': '#171b21',
    'editorError.foreground': '#ff6b6b', 'editorError.background': '#ff6b6b24', 'editorWarning.foreground': '#ffc800', 'editorWarning.background': '#ffc8001f', 'editorInfo.foreground': '#59a4f9',
    'editorOverviewRuler.errorForeground': '#ff6b6b', 'editorOverviewRuler.warningForeground': '#ffc800', 'editorOverviewRuler.infoForeground': '#59a4f9', 'minimap.errorHighlight': '#ff6b6b', 'minimap.warningHighlight': '#ffc800', 'minimap.infoHighlight': '#59a4f9',
    'editorMarkerNavigationError.background': '#ff6b6b', 'editorMarkerNavigationWarning.background': '#ffc800', 'editorMarkerNavigationInfo.background': '#59a4f9', 'editorMarkerNavigation.background': '#1c2027',
    'problemsErrorIcon.foreground': '#ff6b6b', 'problemsWarningIcon.foreground': '#ffc800', 'problemsInfoIcon.foreground': '#59a4f9' },
});

export const languageOf = (rel) => {
  const e = rel.toLowerCase().split('.').pop();
  return { json: 'json', material: 'json', js: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', mcfunction: 'mcfunction', lang: 'lang', md: 'markdown' }[e] ?? 'plaintext';
};

// ---------- Autocompletado ----------
const MAX_ITEMS = 6000;
/** Convierte identificadores en sugerencias que sustituyen el intervalo dado. */
function idItems(lists, range) {
  const out = [];
  for (const l of lists) for (const label of idx(l)) {
    if (out.length >= MAX_ITEMS) return out;
    const own = isOwn(l, label);
    out.push({ label: { label, description: own ? 'addon' : 'vanilla' }, kind: Kind.Reference, insertText: label, range, sortText: (own ? '0' : '1') + label });
  }
  return out;
}

const molangDoc = (name, d) => ({ value: `**${name}**${d.return_type ? ` → \`${d.return_type}\`` : ''}\n\n${d.description ?? ''}${d.min_args || d.max_args ? `\n\nArgumentos: ${d.min_args === d.max_args ? d.min_args : `${d.min_args ?? 0} o más`}` : ''}` });
const WORLDGEN = new Set(['bp_feature', 'bp_feature_rule', 'bp_biome', 'bp_jigsaw', 'bp_pool', 'bp_processor']);

function molangItems(prefix, model, end, type) {
  const m = /(^|[^\w.'])([a-z_][\w.]*|)$/i.exec(prefix);
  if (!m || (prefix.split("'").length % 2 === 0)) return [];
  const word = m[2].toLowerCase();
  const pos = model.getPositionAt(end);
  const range = new Range(pos.lineNumber, pos.column - m[2].length, pos.lineNumber, pos.column);
  const dot = word.indexOf('.');
  const roots = { q: 'query', v: 'variable', t: 'temp', c: 'context', math: 'math', query: 'query', variable: 'variable', temp: 'temp', context: 'context' };
  if (dot < 0) {
    return [['query', 'Consulta datos de la entidad o del mundo'], ['math', 'Funciones matemáticas'], ['variable', 'Variables propias'], ['temp', 'Variables temporales'], ['context', 'Datos del contexto']]
      .map(([label, documentation]) => ({ label, kind: Kind.Module, insertText: label + '.', documentation, range, sortText: '2' + label, command: { id: 'editor.action.triggerSuggest', title: '' } }));
  }
  const short = word.slice(0, dot), root = roots[short];
  if (root === 'query' || root === 'math') {
    const wg = WORLDGEN.has(type);
    return [...molang].filter(([n, d]) => n.startsWith(root + '.') && (root === 'math' || d.sets.includes(wg ? 'world_gen' : 'default'))).map(([n, d]) => {
      const label = short + n.slice(root.length);
      const args = d.min_args > 0;
      return { label, kind: Kind.Function, insertText: args ? `${label}($0)` : label, insertTextRules: args ? 4 : 0, documentation: molangDoc(n, d), detail: d.return_type, range, filterText: label };
    });
  }
  // variable.* y temp.*: las que ya se usan en el archivo
  const seen = new Set();
  const re = new RegExp(`\\b(?:${root}|${root?.[0]})\\.(\\w+)`, 'gi');
  for (const x of model.getValue().matchAll(re)) seen.add(x[1]);
  if (root === 'context') ['is_first_person', 'item_slot', 'owning_entity', 'other', 'count', 'player_offhand_arm_height'].forEach((x) => seen.add(x));
  seen.delete(word.slice(dot + 1));
  return [...seen].map((x) => ({ label: `${short}.${x}`, kind: Kind.Variable, insertText: `${short}.${x}`, range }));
}

function commandItems(line, toRange) {
  if (!commands) return [];
  return commands.complete(line, idx).slice(0, MAX_ITEMS).map((x) => ({
    label: x.label, detail: x.detail, documentation: x.doc ? { value: '```\n' + x.doc + '\n```' } : undefined,
    kind: { command: Kind.Function, enum: Kind.EnumMember, property: Kind.Property, value: Kind.Value }[x.kind], insertText: x.insert ?? x.label, range: toRange(x.start),
    command: x.again ? { id: 'editor.action.triggerSuggest', title: '' } : undefined,
  }));
}

const KIND = [Kind.Text, Kind.Text, Kind.Method, Kind.Function, Kind.Constructor, Kind.Field, Kind.Variable, Kind.Class, Kind.Interface, Kind.Module, Kind.Property, Kind.Unit, Kind.Value, Kind.Enum, Kind.Keyword, Kind.Snippet, Kind.Color];
const toRange = (r) => new Range(r.start.line + 1, r.start.character + 1, r.end.line + 1, r.end.character + 1);

languages.registerCompletionItemProvider('json', {
  triggerCharacters: ['"', ':', '.', '/', '@', '[', ',', '=', ' ', '(', '&', '|', '!'],
  async provideCompletionItems(model, position) {
    const file = fileOf(model.uri);
    if (!file) return null;
    const offset = model.getOffsetAt(position);
    const r = await askJson('complete', model, { offset });
    if (!r || model.isDisposed()) return null; // la pestaña pudo cerrarse mientras tanto
    const c = r.ctx;
    const word = model.getWordUntilPosition(position);
    const fallback = new Range(position.lineNumber, word.startColumn, position.lineNumber, position.column);
    const schema = r.items.map((i) => ({
      label: i.label, kind: KIND[i.kind] ?? Kind.Property, detail: i.detail, documentation: i.doc ? { value: i.doc } : undefined, insertText: i.text, insertTextRules: i.snippet ? 4 : 0,
      range: i.range ? toRange(i.range) : fallback, filterText: i.filter ?? i.label, sortText: '1' + (i.sort ?? i.label),
    }));
    if (!c?.inString) return { suggestions: schema };
    const prefix = model.getValueInRange(Range.fromPositions(model.getPositionAt(c.start), position));
    if (c.command) return { suggestions: commandItems(prefix, (s) => Range.fromPositions(model.getPositionAt(c.start + s), position)) };
    const whole = Range.fromPositions(model.getPositionAt(c.start), model.getPositionAt(c.end));
    const out = [];
    if (c.lists) {
      const lists = c.lists.filter((l) => !l.startsWith('local:'));
      for (const l of c.lists) if (l.startsWith('local:')) for (const [label] of c.locals?.[l.slice(6)] ?? []) if (label) out.push({ label: { label, description: 'este archivo' }, kind: Kind.Reference, insertText: label, range: whole, sortText: '0' + label });
      out.push(...idItems(lists, whole));
    } else if (c.molang && (/[a-z_][\w]*\.[\w.]*$/i.test(prefix) || /[&|!(<>=+*/?:;-]\s*\w*$/.test(prefix) || !schema.length)) out.push(...molangItems(prefix, model, offset, file.type));
    // Las propuestas del esquema incluyen las comillas; Monaco compara el texto del intervalo
    return { suggestions: [...out, ...schema], incomplete: out.length >= MAX_ITEMS };
  },
});

languages.registerCompletionItemProvider('mcfunction', {
  triggerCharacters: [' ', '/', '@', '[', '=', ',', '!', ':'],
  provideCompletionItems(model, p) {
    const line = model.getValueInRange(new Range(p.lineNumber, 1, p.lineNumber, p.column));
    if (/^\s*#/.test(line)) return null;
    return { suggestions: commandItems(line, (s) => new Range(p.lineNumber, s + 1, p.lineNumber, p.column)) };
  },
});

languages.registerCompletionItemProvider(['javascript', 'typescript'], {
  triggerCharacters: ['"', "'", '`', ' ', '/', '@', '[', '=', ','],
  provideCompletionItems(model, p) {
    const line = model.getValueInRange(new Range(p.lineNumber, 1, p.lineNumber, p.column));
    const m = /\brunCommand(?:Async)?\(\s*(["'`])((?:(?!\1).)*)$/.exec(line);
    if (!m) return null;
    const at = line.length - m[2].length;
    return { suggestions: commandItems(m[2], (s) => new Range(p.lineNumber, at + s + 1, p.lineNumber, p.column)) };
  },
});

// ---------- Documentación al pasar el ratón ----------
function wordAt(text, i, re) { for (const m of text.matchAll(re)) if (m.index <= i && i <= m.index + m[0].length) return m; return null; }
const commandHover = (name) => { const d = commands?.describe(name); return d && { value: `**/${name}** — ${d.description}\n\n\`\`\`\n${d.usage}\n\`\`\`` }; };

languages.registerHoverProvider('json', {
  async provideHover(model, position) {
    const offset = model.getOffsetAt(position);
    const r = await askJson('hover', model, { offset });
    if (!r || model.isDisposed()) return null;
    const contents = [];
    let range = r.range ? toRange(r.range) : null;
    if (r.ctx?.inString && !r.ctx.key) {
      const line = model.getLineContent(position.lineNumber);
      const m = wordAt(line, position.column - 1, /\b(query|q|math)\.[\w.]+/gi);
      if (m) {
        const name = m[0].toLowerCase().replace(/^q\./, 'query.');
        const d = molang.get(name);
        if (d) { contents.push(molangDoc(name, d)); range = new Range(position.lineNumber, m.index + 1, position.lineNumber, m.index + 1 + m[0].length); }
      }
      if (r.ctx.command) { const h = commandHover(/^\/?(\w+)/.exec(r.ctx.value)?.[1]); if (h) contents.push(h); }
      const own = r.ctx.lists?.map((l) => [l, state.index.get(l)?.get(r.ctx.value) ?? state.vanilla.get(l)?.get(r.ctx.value)]).find(([, f]) => f);
      if (own) contents.push({ value: `Definido en \`${own[1][1]}\` ${own[1][0].startsWith('vanilla') ? '(vanilla)' : ''} — F12 para abrirlo` });
    }
    if (r.text) contents.push({ value: r.text });
    return contents.length ? { contents, range } : null;
  },
});
languages.registerHoverProvider('mcfunction', {
  provideHover(model, p) {
    const w = model.getWordAtPosition(p);
    const h = w && commandHover(w.word.replace(/^\//, ''));
    return h ? { contents: [h] } : null;
  },
});

// ---------- Estructura, formato y colores ----------
languages.registerDocumentSymbolProvider('json', {
  async provideDocumentSymbols(model) {
    const map = (s) => ({ name: s.name || '·', detail: s.detail ?? '', kind: s.kind - 1, tags: [], range: toRange(s.range), selectionRange: toRange(s.selectionRange), children: s.children?.map(map) });
    return ((await askJson('symbols', model)) ?? []).map(map);
  },
});
languages.registerDocumentFormattingEditProvider('json', {
  async provideDocumentFormattingEdits(model) {
    return (await import('./formatsave.js')).jsonEdits(model).map(({ range, text }) => ({ range, text }));
  },
});
languages.registerColorProvider('json', {
  provideDocumentColors(model) {
    if (model.getValueLength() > 400000) return [];
    return model.findMatches('"#([0-9a-fA-F]{8}|[0-9a-fA-F]{6})"', false, true, false, null, true, 500).map((m) => {
      const s = m.matches[1], n = (i) => parseInt(s.slice(i, i + 2), 16) / 255;
      const o = s.length === 8 ? 2 : 0; // Bedrock usa #AARRGGBB
      return { range: new Range(m.range.startLineNumber, m.range.startColumn + 1, m.range.endLineNumber, m.range.endColumn - 1), color: { red: n(o), green: n(o + 2), blue: n(o + 4), alpha: o ? n(0) : 1 } };
    });
  },
  provideColorPresentations(model, { color, range }) {
    const x = (v) => Math.round(v * 255).toString(16).padStart(2, '0');
    const long = model.getValueInRange(range).length === 9 || color.alpha < 1;
    return [{ label: '#' + (long ? x(color.alpha) : '') + x(color.red) + x(color.green) + x(color.blue) }];
  },
});

// ---------- Diagnósticos ----------
const SEV = { error: MarkerSeverity.Error, warning: MarkerSeverity.Warning, info: MarkerSeverity.Info };
/** Las librerías solo incluyen texturas de blocks, items y entity; el resto no se puede comprobar. */
const UNKNOWABLE = /^(minecraft:geometry\.|textures\/(?!(blocks|items|entity)\/))|^$/;
let lower = new Map(), own = null;
listen('index', () => { lower = new Map(); own = null; });
const hasId = (list, id) => { if (!lower.has(list)) lower.set(list, new Set(idx(list).map((x) => x.toLowerCase()))); return lower.get(list).has(id); };

function checkRefs(refs, also) {
  if (!state.index.size) return [];
  own ??= prefixesOf(state.index);
  const out = [], p = state.project, world = { has: (l, id) => hasId(l, id) || !!also?.get(l)?.has(id), own, packs: { BP: !!p?.bp, RP: !!p?.rp }, vanilla: state.vanilla.size > 0 };
  for (const r of refs) {
    const v = r.value.toLowerCase().replace(/\.(png|tga)$/, '').split(':geometry.')[0];
    if (r.lists.some((l) => hasId(l, v) || also?.get(l)?.has(v))) continue;
    if (!r.local && (UNKNOWABLE.test(v) || (r.lists.includes('texture') && v.startsWith('textures/') && !/^textures\/(blocks|items|entity)\//.test(v)))) continue;
    const level = judgeRef(r, world); if (!level) continue;
    out.push({ ...rangeObj(r.range), level, severity: SEV[level], message: r.local && !r.quiet ? `«${r.value}» no está definido en este archivo.` : level === 'warning' ? `«${r.value}» no existe en este addon.` : `«${r.value}» no se encontró en este addon ni en vanilla.` });
  }
  return out;
}
const rangeObj = (r) => ({ startLineNumber: r.start.line + 1, startColumn: r.start.character + 1, endLineNumber: r.end.line + 1, endColumn: r.end.character + 1 });

async function lintNow(model) {
  if (model.isDisposed() || fileOf(model.uri)?.vanilla || model.getLanguageId() !== 'json') return;
  const r = await askJson('validate', model).catch(() => null);
  if (!r || model.isDisposed() || r.version !== model.getVersionId()) return;
  editor.setModelMarkers(model, 'funis', [...r.items.map((x) => ({ ...rangeObj(x.range), severity: SEV[x.severity], message: x.message })), ...checkRefs(r.refs)]);
}
export const lint = lintNow;
editor.onDidCreateModel((m) => {
  if (m.getLanguageId() !== 'json') return;
  const later = debounce(() => lintNow(m), 300);
  m.onDidChangeContent(later);
  later();
});
listen('index', debounce(() => editor.getModels().forEach(lintNow), 200));

// ---------- Ir a la definición ----------
export async function goToRef(ed) {
  const model = ed.getModel(), p = ed.getPosition();
  if (!model || model.getLanguageId() !== 'json') return false;
  const c = await askJson('context', model, { offset: model.getOffsetAt(p) });
  if (!c?.lists || model.isDisposed()) return false;
  for (const l of c.lists) {
    if (l.startsWith('local:')) {
      const hit = c.locals?.[l.slice(6)]?.find(([n]) => n === c.value);
      if (hit) { const q = model.getPositionAt(hit[1] + 1); ed.setPosition(q); ed.revealPositionInCenter(q); return true; }
    } else {
      const f = state.index.get(l)?.get(c.value) ?? state.vanilla.get(l)?.get(c.value);
      if (f) { emit('open', { id: f[0], rel: f[1], find: c.value }); return true; }
    }
  }
  return false;
}
editor.registerEditorOpener({
  openCodeEditor(_source, resource, sel) {
    const f = fileOf(resource);
    if (f) { emit('open', { id: f.id, rel: f.rel, line: sel?.startLineNumber ?? sel?.lineNumber }); return true; }
    if (resource.path.startsWith('/node_modules/')) { emit('openTypes', { uri: resource, line: sel?.startLineNumber ?? sel?.lineNumber }); return true; }
    return false;
  },
});

// ---------- API de scripts ----------
const js = monaco.typescript.javascriptDefaults, ts = monaco.typescript.typescriptDefaults;
/** checkJs: revisa también los tipos de los .js. strict: reglas estrictas. */
export function setScriptOptions({ checkJs, strict }) {
  // suppressOutputPathCheck: sin él, TypeScript no convierte x.ts si x.js ya está en el addon. Qué .js se puede reemplazar lo decide emitJs (code.js)
  for (const d of [js, ts]) d.setCompilerOptions({ suppressOutputPathCheck: true, target: 9, module: 99, moduleResolution: 2, allowJs: true, checkJs, allowNonTsExtensions: true, noEmit: d === js, sourceMap: d === ts, lib: ['es2023'], esModuleInterop: true, strict });
}
setScriptOptions({ checkJs: false, strict: false });
for (const d of [js, ts]) {
  // El cambio de nombre es propio: el de Monaco solo alcanza a los archivos abiertos
  d.setModeConfiguration({ ...d.modeConfiguration, rename: false });
  d.setDiagnosticsOptions({ noSemanticValidation: false, noSyntaxValidation: false, noSuggestionDiagnostics: true, diagnosticCodesToIgnore: [2307, 7016] });
  d.setEagerModelSync(true);
}
// Lo único global que ofrece el juego además del propio lenguaje
for (const d of [js, ts]) d.addExtraLib('declare const console: { log(...data: any[]): void; info(...data: any[]): void; warn(...data: any[]): void; error(...data: any[]): void };', 'file:///funis-global.d.ts');
let typeLibs = [], scriptLibs = new Map();
/** Módulo -> nombres que exporta, solo de los que pide el manifest. */
export const apiNames = new Map();
export const projectModules = { manifest: null };
const cmp = (a, b) => a.localeCompare(b, 'en', { numeric: true });

/** Elige los .d.ts que corresponden a la versión declarada en el manifest. */
export function pickVersion(info, module, wanted) {
  const all = Object.keys(info.files[module] ?? {});
  const tags = info.tags[module] ?? {};
  if (!wanted) return tags.latest && !(tags.latest.includes('beta') && tags.beta) ? tags.latest : tags.beta ?? tags.latest;
  if (all.includes(wanted)) return wanted;
  if (wanted.includes('beta')) return all.filter((v) => v.startsWith(wanted + '.')).sort(cmp).pop() ?? tags.beta ?? tags.latest;
  const [M, m] = wanted.split('.').map(Number);
  const stable = all.filter((v) => /^\d+\.\d+\.\d+$/.test(v)).sort(cmp);
  return stable.find((v) => { const [a, b] = v.split('.').map(Number); return a === M && b >= m; }) ?? stable.filter((v) => +v.split('.')[0] === M).pop() ?? tags.latest;
}

let typeSeq = 0;
/** Carga los tipos. Devuelve null si mientras tanto se pidieron otros. */
export async function loadTypes(modules) {
  const turn = ++typeSeq;
  const info = await lib('types/index.json');
  const want = new Map(modules.map((m) => [m.name.replace('@minecraft/', ''), m.version]));
  const next = [], used = {};
  await Promise.all(Object.keys(info.files).map(async (m) => {
    const v = pickVersion(info, m, want.get(m));
    if (!v || !info.files[m][v]) return;
    used[m] = v;
    const files = info.files[m][v].filter((f) => f.endsWith('.d.ts'));
    await Promise.all(files.map(async (f) => next.push([`file:///node_modules/@minecraft/${m}/${f}`, await lib(`types/${m}/${v}/${f}`, 'text')])));
    if (!files.includes('index.d.ts')) {
      const main = files.find((f) => /(^|\/)index\.d\.ts$/.test(f)) ?? files[0];
      if (main) next.push([`file:///node_modules/@minecraft/${m}/index.d.ts`, `export * from "./${main.replace(/\.d\.ts$/, '')}";`]);
    }
  }));
  if (turn !== typeSeq) return null;
  typeLibs.forEach((d) => d.dispose());
  typeLibs = [js, ts].flatMap((d) => next.map(([p, t]) => d.addExtraLib(t, p)));
  apiNames.clear();
  for (const { name } of modules) {
    const dir = `file:///node_modules/${name}/`, l = next.filter(([p]) => p.startsWith(dir)).flatMap(([, t]) => exportsOf(t));
    if (l.length) apiNames.set(name, [...new Map(l.map((x) => [x.name, x])).values()]);
  }
  return used;
}

const opened = new Set(); // los que tienen pestaña: su texto manda sobre el del disco
/** Hace visibles entre sí los scripts del addon aunque no estén abiertos. */
export async function loadScripts() {
  for (const k of [...scriptLibs.keys()]) if (!opened.has(k)) dropScript(k);
  const bp = state.project?.bp;
  if (!bp) return;
  const files = (state.files.get(bp.id)?.files ?? []).filter((f) => SCRIPT.test(f)).slice(0, 400);
  let total = 0;
  for (const f of files) {
    if (state.project?.bp !== bp) return;
    const uri = uriOf(bp.id, f);
    if (opened.has(uri.toString()) || total > 6e6) continue;
    try { const t = await readText(bp.id, f); total += t.length; if (t.length < 1e6 && !opened.has(uri.toString()) && state.project?.bp === bp) addScript(uri, t); } catch { /* ilegible */ }
  }
  emit('scripts');
}
/** Mantiene al día los scripts que no están abiertos cuando cambian en el disco. */
export async function scriptsChanged(id, rels, removed) {
  const bp = state.project?.bp;
  if (bp?.id !== id) return;
  for (const f of removed) if (SCRIPT.test(f) && !opened.has(uriOf(id, f).toString())) dropScript(uriOf(id, f).toString());
  for (const f of rels) {
    const uri = SCRIPT.test(f) && !removed.includes(f) && uriOf(id, f);
    if (!uri || opened.has(uri.toString())) continue;
    const t = await readText(id, f).catch(() => null);
    if (state.project?.bp !== bp) return;
    if (t != null && t.length < 1e6 && !opened.has(uri.toString())) addScript(uri, t);
  }
}
let libSeq = 1e6;
/** Versiones que nunca se repiten: si no, TypeScript puede dar por bueno el texto anterior de un archivo que se abrió y se cerró. */
function putLib(d, key, text) {
  d.addExtraLib(text, key);
  d.getExtraLibs()[key].version = ++libSeq;
  return { dispose() { delete d.getExtraLibs()[key]; d.addExtraLib('//' + ++libSeq, 'file:///funis.d.ts'); } };
}
function dropScript(key) { scriptLibs.get(key)?.list.forEach((d) => d.dispose()); scriptLibs.delete(key); }
/** Cada lenguaje tiene su propio servicio: los dos conocen todos los scripts, salvo los abiertos en uno de ellos. */
function addScript(uri, text) {
  const key = uri.toString(), own = opened.has(key) && (/\.ts$/i.test(uri.path) ? ts : js);
  if (!own) editor.getModel(uri)?.dispose(); // copia que Monaco abrió para enseñar referencias
  if (scriptLibs.get(key)?.text === text && scriptLibs.get(key).own === own) return;
  dropScript(key);
  scriptLibs.set(key, { text, own, list: [js, ts].filter((d) => d !== own).map((d) => putLib(d, key, text)) });
}
/** Antes de crear el modelo de una pestaña. */
export function scriptOpened(uri) { const k = uri.toString(); if (SCRIPT.test(fileOf(uri)?.rel ?? '')) opened.add(k); dropScript(k); }
/** Un script abierto sigue siendo visible para los del otro lenguaje mientras se edita. */
export function scriptShown(model) {
  const k = model.uri.toString();
  if (!opened.has(k)) return;
  const tell = () => { if (!model.isDisposed() && opened.has(k)) addScript(model.uri, model.getValue()); };
  model.onDidChangeContent(debounce(tell, 800));
  tell();
}
export function scriptClosed(uri, text) { const k = uri.toString(); if (!opened.delete(k)) return; dropScript(k); if (state.project && text != null) addScript(uri, text); }
/** Texto actual de un script: el de su pestaña o el del disco. */
export function scriptText(id, rel) { const u = uriOf(id, rel); return (opened.has(u.toString()) ? editor.getModel(u)?.getValue() : null) ?? scriptLibs.get(u.toString())?.text ?? null; }
