/**
 * Servicio JSON de Bedrock. Se ejecuta en un Web Worker (y en Node para las pruebas).
 *
 * Usa dos servicios de lenguaje: uno valida (esquemas de Blockception, muy precisos con
 * archivos reales) y ambos aportan autocompletado y documentación (Microsoft incluido).
 */
import { getLanguageService, TextDocument } from 'vscode-json-languageservice';
import { TYPES } from './filetypes.js';
import { refFor, isCommand, looksMolang, allowsMolang } from './refs.js';
import { clashes } from './particleclash.js';
import { validate as validateMolang, featureVars, near } from './molang.js';
import { KIND_NAME } from './calibrate.js';
import { bindsFrom } from './geo.js';
import { fixSchema, componentNames, MOVED } from './schemafix.js';
import { level, starter, childSchemas } from './formschema.js';
import { tryJsonc } from './jsonc.js';
import { outdated } from './formats.js';

const MAX_REFS = 4000;
const versionOf = (d) => d.json.root?.properties?.find((p) => p.keyNode.value === 'format_version')?.valueNode?.value;
const before = (v, limit) => { const a = String(v ?? '0').split('.').map(Number), b = limit.split('.').map(Number); for (let i = 0; i < 3; i++) if ((a[i] || 0) !== b[i]) return (a[i] || 0) < b[i]; return false; };
/** Propiedades que Mojang documenta y el esquema de validación no conoce. since: en qué versión cambiaron de nombre. */
const REAL = {
  bp_feature: [
    { path: /^\/minecraft:snap_to_surface_feature\/vertical_search_range$/, until: '1.26.50', now: 'search_range' },
    { path: /^\/minecraft:conditional_list\/conditional_features\/\d+\/places_feature$/ },
  ],
  // Hasta la 1.12 cada modelo era una clave «geometry.nombre» en la raíz
  rp_model: [{ path: /^\/geometry\.[^/]+$/, until: '1.12.0' }],
};
/** Tipos cuyo esquema es incompleto y sin segunda fuente: sus avisos se muestran como sugerencia. */
const SOFT = new Set(['rp_ui', 'rp_ui_texture', 'rp_color', 'rp_lighting', 'rp_atmospherics', 'rp_biomes_client', 'rp_biome', 'rp_fog', 'rp_material', 'rp_culling', 'rp_blocks', 'rp_sounds', 'rp_sound_definitions', 'rp_animation', 'bp_trading', 'bp_camera']);

export function createJsonService({ load, base }) {
  const make = (key, folder) => {
    const ls = getLanguageService({
      schemaRequestService: async (u) => {
        if (!u.startsWith(base)) throw new Error('Esquema externo no permitido');
        // Microsoft enlaza algún esquema que no publica: sin esto se perderían todos los avisos de ese tipo de archivo
        const path = u.slice(base.length);
        return Promise.resolve(load(path)).catch((e) => { if (MOVED[path]) return load(MOVED[path]); throw e; }).then((t) => { const fixed = fixSchema(path, t), of = { 'bc/behavior/items/items.json': 'bp_item', 'bc/behavior/blocks/blocks.json': 'bp_block' }[path]; if (of) components.set(of, new Set(componentNames(fixed))); return fixed; }).catch((e) => { if (TYPES.some((t) => t[key] && u === base + folder + t[key])) throw e; return '{}'; });
      },
      workspaceContext: { resolveRelativePath: (r, b) => new URL(r, b).href },
      clientCapabilities: { textDocument: { completion: { completionItem: { documentationFormat: ['markdown'], commitCharactersSupport: false } }, hover: { contentFormat: ['markdown'] } } },
    });
    ls.configure({ validate: true, allowComments: true, schemas: TYPES.filter((t) => t[key]).map((t) => ({ uri: base + folder + t[key], fileMatch: [`*/~${t.id}~/*`] })) });
    return ls;
  };
  const bc = make('bc', 'bc/'), ms = make('ms', 'ms/');
  const docs = new Map();
  let known = null;
  let real = new Map();
  /** Tipo → componentes que conoce el esquema de validación. */
  const components = new Map();

  const open = ({ uri, type, version, text }) => {
    let d = docs.get(uri);
    if (!d || d.version !== version || d.type !== type) {
      if (text === undefined) return null;
      const doc = TextDocument.create(`mc://x/~${type ?? 'none'}~/${docs.size}.json`, 'json', version, text);
      d = { type, version, doc, json: bc.parseJSONDocument(doc) };
      docs.set(uri, d);
    }
    return d;
  };

  /** Esquemas que casan con cada parte del archivo. Se guarda hasta que cambia el texto. */
  async function schemasOf(d) {
    if (!d.match) d.match = Promise.all([bc, ms].map((s) => s.getMatchingSchemas(d.doc, d.json).catch(() => []))).then((l) => { const by = new Map(); for (const m of l.flat()) { if (m.inverted) continue; if (!by.has(m.node)) by.set(m.node, []); by.get(m.node).push(m.schema); } return by; });
    const by = await d.match;
    return (n) => by.get(n) ?? [];
  }
  /** Ruta JSON (/a/b/0) de un nodo. */
  const pathOf = (n) => {
    const p = [];
    for (let x = n; x?.parent; x = x.parent) {
      const q = x.parent;
      if (q.type === 'property') { if (q.valueNode === x || q.keyNode === x) { p.unshift(q.keyNode.value); x = q; } }
      else if (q.type === 'array') p.unshift(String(q.items.indexOf(x)));
      if (!x.parent) break;
    }
    return '/' + p.join('/');
  };

  const child = (n, k) => n?.type === 'object' ? n.properties.find((p) => p.keyNode.value === k)?.valueNode : undefined;
  const names = (n) => (n?.type === 'object' ? n.properties.map((p) => [p.keyNode.value, p.keyNode.offset]) : []);

  /** Nombres definidos en el propio archivo. */
  function locals(d, node) {
    const root = d.json.root;
    const out = { groups: [], events: [], animations: [], states: [], none: [] };
    if (d.type === 'bp_entity') {
      const e = child(root, 'minecraft:entity');
      out.groups = names(child(e, 'component_groups'));
      out.events = names(child(e, 'events'));
      out.animations = names(child(child(e, 'description'), 'animations'));
    } else if (d.type === 'rp_entity' || d.type === 'rp_attachable') {
      const x = child(child(root, d.type === 'rp_entity' ? 'minecraft:client_entity' : 'minecraft:attachable'), 'description');
      out.animations = names(child(x, 'animations'));
      const c = child(x, 'animation_controllers');
      for (const i of c?.items ?? []) out.animations.push(...names(i));
    } else if (d.type === 'rp_controller' || d.type === 'bp_controller') {
      for (let x = node; x; x = x.parent) { const s = child(x, 'states'); if (s) { out.states = names(s); break; } }
    }
    return out;
  }

  /** Descarta avisos que contradicen a Microsoft o al propio juego. */
  function isFalseAlarm(d, x, second) {
    const from = d.doc.offsetAt(x.range.start), to = d.doc.offsetAt(x.range.end);
    const set = real.get(d.type);
    const n = d.json.getNodeFromOffset(from + 1, true) ?? d.json.getNodeFromOffset(from, true);
    const parts = n ? pathOf(n).split('/').slice(1).filter((p) => !/^\d+$/.test(p)) : [];
    const pair = parts.length ? `${parts.at(-2) ?? ''}>${parts.at(-1)}` : null;
    if (/^Property .* is not allowed/.test(x.message)) {
      const p = n ? pathOf(n) : '', r = REAL[d.type]?.find((q) => q.path.test(p));
      if (r && (!r.until || before(versionOf(d), r.until))) return true;
      return !!set && !!pair && ['?', ...Object.values(KIND_NAME)].some((k) => set.has(`${pair}:${k}`));
    }
    // Una lista de nombres válidos que se quedó corta: Minecraft usa ese mismo nombre en el mismo sitio
    if (/^Value is not accepted/.test(x.message) && set && pair && n?.parent?.type === 'property' && n.parent.keyNode === n && Object.values(KIND_NAME).some((k) => set.has(`${pair}:${k}`))) return true;
    if (/^Incorrect type/.test(x.message) && set && pair && n) {
      const value = n.type === 'property' ? n.valueNode : n.parent?.type === 'property' && n.parent.keyNode === n ? n.parent.valueNode : n;
      if (set.has(`${pair}:${KIND_NAME[value?.type]}`)) return true;
    }
    if (/^Duplicate/.test(x.message)) return false;
    // Un grupo de botín vacío no da nada, y así lo escribe Minecraft para el soporte de armaduras
    if (d.type === 'bp_loot' && /^Missing property/.test(x.message) && n?.type === 'object' && !n.properties.length) return true;
    if (second && isSure(d, x, n, pair, set)) return false;
    if (second) return !second.some((y) => d.doc.offsetAt(y.range.start) <= to && d.doc.offsetAt(y.range.end) >= from);
    return /^Missing property|^Matches multiple/.test(x.message) && d.type !== 'manifest';
  }

  /** Avisos que se muestran aunque el esquema de Microsoft calle: muchos de sus datos no dicen de qué tipo son ni qué valores admiten. */
  function isSure(d, x, n, pair, set) {
    if (/^Value is above the maximum/.test(x.message)) return true;
    const value = n?.type === 'property' ? n.valueNode : n?.parent?.type === 'property' ? (n.parent.keyNode === n ? n.parent.valueNode : n) : null;
    if (/^Incorrect type/.test(x.message)) return !!value && !!set && Object.values(KIND_NAME).some((k) => set.has(`${pair}:${k}`));
    const list = /^Value is not accepted\. Valid values: (.+)\.$/.exec(x.message)?.[1];
    if (!list || value?.type !== 'string') return false;
    const v = value.value.toLowerCase(), all = [...list.matchAll(/"([^"]*)"/g)].map((m) => m[1].toLowerCase());
    return v.length > 2 && !all.includes(v) && all.some((a) => near(a, v));
  }

  /** Componentes «minecraft:» que no existen: el esquema los deja pasar como si fueran componentes propios del addon. */
  function unknownComponents(d) {
    const root = child(d.json.root, d.type === 'bp_item' ? 'minecraft:item' : 'minecraft:block'), set = real.get(d.type), own = components.get(d.type), out = [];
    if (!root || !set || !own) return out;
    const lists = [child(root, 'components'), ...(child(root, 'permutations')?.items ?? []).map((p) => child(p, 'components'))];
    for (const c of lists) for (const [k, at] of names(c)) {
      if (!k.startsWith('minecraft:') || own.has(k) || ['?', ...Object.values(KIND_NAME)].some((t) => set.has(`components>${k}:${t}`))) continue;
      const like = [...own].find((o) => near(o, k));
      out.push({ message: like ? `El componente «${k}» no existe. ¿Querías escribir «${like}»?` : `El componente «${k}» no existe en la versión instalada de las librerías.`, severity: 'warning', range: range(d, at, at + k.length + 2) });
    }
    return out;
  }

  /** Formas antiguas de un componente que, con el format_version del archivo, impiden que cargue. */
  function oldForms(d) {
    return outdated(tryJsonc(d.doc.getText())).map(({ path, message }) => {
      let n = d.json.root, at = n; for (const k of path) { const p = n?.type === 'object' ? n.properties.find((x) => x.keyNode.value === k) : null; if (p) { at = p.keyNode; n = p.valueNode; } else at = n = n?.items?.[k] ?? n; }
      return { message, severity: 'error', range: range(d, at.offset, at.offset + at.length) };
    });
  }

  /** Información del lugar donde está el cursor. */
  function context(d, offset) {
    const n = d.json.getNodeFromOffset(offset, true);
    if (!n || n.type !== 'string') return { type: d.type, inString: false };
    const inside = offset > n.offset && offset < n.offset + n.length;
    const key = n.parent?.type === 'property' && n.parent.keyNode === n;
    const path = pathOf(n);
    const ref = d.type ? refFor(d.type, path, key) : null;
    const raw = d.doc.getText().slice(n.offset + 1, n.offset + n.length - 1);
    return {
      type: d.type, inString: inside, key, path, value: raw, start: n.offset + 1, end: n.offset + n.length - 1,
      lists: ref?.lists ?? null, locals: ref?.lists.some((l) => l.startsWith('local:')) ? locals(d, n) : null,
      command: !key && !!d.type && isCommand(d.type, path, raw), molang: !key && !!d.type && allowsMolang(d.type),
    };
  }

  const range = (d, a, b) => ({ start: d.doc.positionAt(a), end: d.doc.positionAt(b) });

  return {
    setKnown(data) { real = new Map(Object.entries(data).map(([k, v]) => [k, new Set(v)])); },
    setMolang(entries) { known = new Map(entries); },
    close({ uri }) { docs.delete(uri); },

    /** Errores de sintaxis, de esquema, de Molang y referencias a comprobar en el hilo principal. */
    async validate(req) {
      const d = open(req);
      if (!d) return null;
      const out = [];
      const diags = await bc.doValidation(d.doc, d.json, { validate: true, schemaValidation: d.type ? 'warning' : 'ignore', comments: 'ignore', trailingCommas: 'ignore', schemaRequest: 'ignore' });
      const schemaDiags = diags.filter((x) => x.severity !== 1);
      const second = schemaDiags.length && TYPES_MS.has(d.type)
        ? await ms.doValidation(d.doc, d.json, { validate: true, schemaValidation: 'warning', comments: 'ignore', trailingCommas: 'ignore', schemaRequest: 'ignore' }) : null;
      for (const x of diags) {
        if (x.severity !== 1 && isFalseAlarm(d, x, second)) continue;
        out.push({ message: translate(x.message), severity: x.severity === 1 ? 'error' : SOFT.has(d.type) ? 'info' : 'warning', range: x.range });
      }
      if (d.type === 'bp_item' || d.type === 'bp_block') out.push(...unknownComponents(d));
      if (d.type === 'bp_entity' || d.type === 'bp_block') out.push(...oldForms(d));
      if (d.type === 'rp_particle' && d.json.root) { const at = new Map(names(child(child(d.json.root, 'particle_effect'), 'components'))); for (const c of clashes(tryJsonc(d.doc.getText()))) { const o = at.get(c.key); if (o !== undefined) out.push({ message: c.message, severity: 'warning', range: range(d, o, o + c.key.length + 2) }); } }
      const refs = [];
      const localCache = new Map();
      if (d.type && d.json.root) d.json.visit((n) => {
        if (n.type !== 'string' || out.length > 2000) return true;
        const key = n.parent?.type === 'property' && n.parent.keyNode === n;
        const v = n.value;
        const path = pathOf(n);
        const ref = refFor(d.type, path, key);
        if (ref?.check && v && refs.length < MAX_REFS) {
          const r = { value: v, lists: ref.lists.filter((l) => !l.startsWith('local:')), range: range(d, n.offset, n.offset + n.length) };
          const l = ref.lists.filter((x) => x.startsWith('local:'));
          if (l.length) {
            const owner = n.parent?.parent?.parent ?? n;
            if (!localCache.has(owner)) localCache.set(owner, locals(d, n));
            if (l.some((x) => localCache.get(owner)[x.slice(6)].some(([a]) => a === v))) return true;
            r.local = true;
          }
          refs.push(r);
        }
        if (!key && v && /^\/minecraft:geometry\/\d+\/bones\/\d+\/binding$/.test(path) && !bindsFrom(versionOf(d))) out.push({ message: 'El juego ignora «binding» en este archivo y el modelo no se une a la mano: cambia «format_version» a 1.16.0.', severity: 'warning', range: range(d, n.offset, n.offset + n.length) });
        if (!key && !splitScript(n) && allowsMolang(d.type) && looksMolang(v) && !/^\s*[/@]/.test(v) && !isCommand(d.type, path, v) && !/^\/[^/]+\/description\/identifier$/.test(path)) {
          const escaped = v.length !== n.length - 2;
          const more = /^bp_feature/.test(d.type) ? featureVars(v, { scatter: d.type === 'bp_feature_rule' || /^\/minecraft:scatter_feature\//.test(path) }) : [];
          for (const e of [...validateMolang(v, known), ...more]) {
            out.push({ message: e.message, severity: e.severity, range: escaped ? range(d, n.offset, n.offset + n.length) : range(d, n.offset + 1 + e.start, n.offset + 1 + e.end) });
          }
        }
        return true;
      });
      return { version: d.version, items: out, refs };
    },

    async complete(req) {
      const d = open(req);
      if (!d) return null;
      const pos = d.doc.positionAt(req.offset);
      const ctx = context(d, req.offset);
      if (!d.type) return { items: [], ctx };
      const [a, b] = await Promise.all([bc.doComplete(d.doc, pos, d.json), ms.doComplete(d.doc, pos, d.json).catch(() => null)]);
      const seen = new Map();
      for (const it of [...(a?.items ?? []), ...(b?.items ?? [])]) {
        if (it.label === '$schema' || it.label === '') continue;
        const old = seen.get(it.label);
        if (!old) seen.set(it.label, it);
        else if (!docText(old) && docText(it)) old.documentation = it.documentation;
      }
      const items = [...seen.values()].map((i) => ({
        label: i.label, kind: i.kind, detail: i.detail, doc: docText(i), sort: i.sortText, filter: i.filterText,
        text: i.textEdit?.newText ?? i.insertText ?? i.label, snippet: i.insertTextFormat === 2, range: i.textEdit?.range ?? null,
      }));
      return { items, ctx };
    },

    async hover(req) {
      const d = open(req);
      if (!d) return null;
      const pos = d.doc.positionAt(req.offset);
      const [a, b] = await Promise.all([bc.doHover(d.doc, pos, d.json), d.type ? ms.doHover(d.doc, pos, d.json).catch(() => null) : null]);
      const text = (h) => (h ? (Array.isArray(h.contents) ? h.contents : [h.contents]).map((c) => (typeof c === 'string' ? c : c.value)).filter(Boolean).join('\n\n') : '');
      const parts = [...new Set([text(a), text(b)].filter(Boolean))];
      return { text: parts.join('\n\n---\n\n'), range: (a ?? b)?.range ?? null, ctx: context(d, req.offset) };
    },

    /**
     * Campos de uno o varios sitios del archivo, para rellenarlo con un formulario.
     * paths: rutas como ['minecraft:entity', 'components']. Las que no existen se devuelven como null.
     */
    async form(req) {
      const d = open(req);
      if (!d) return null;
      const json = tryJsonc(d.doc.getText());
      if (!d.type || !json || typeof json !== 'object') return { bad: true };
      const at = await schemasOf(d);
      const names = locals(d, d.json.root); return { version: d.version, locals: Object.fromEntries(Object.entries(names ?? {}).map(([k, v]) => [k, v.map(([x]) => x).filter(Boolean)])), levels: req.paths.map((p) => {
        let v = json, n = d.json.root; for (const k of p) { v = v?.[k]; n = n && (typeof k === 'number' ? n.items?.[k] : child(n, k)); }
        if (!v || typeof v !== 'object' || !n) return null;
        return level(v, at(n), '/' + p.join('/'), d.type, (k) => at(typeof k === 'number' ? n.items?.[k] : child(n, k)));
      }) };
    },
    /** Valor con el que empieza un campo nuevo en un sitio. key: el nombre, o un número si es una lista. */
    async formNew(req) {
      const d = open(req); if (!d?.type) return null;
      const at = await schemasOf(d); let n = d.json.root; for (const k of req.path) n = n && (typeof k === 'number' ? n.items?.[k] : child(n, k));
      return { value: n ? starter(childSchemas(at(n), req.key), 0, req.want) : '' };
    },

    context(req) { const d = open(req); return d ? context(d, req.offset) : null; },
    symbols(req) { const d = open(req); return d ? bc.findDocumentSymbols2(d.doc, d.json, { resultLimit: 3000 }) : []; },
    format(req) { const d = open(req); return d ? bc.format(d.doc, undefined, req.options) : []; },
  };
}

/** ¿Es parte de una lista de scripts con un bloque { } abierto en una línea y cerrado en otra? */
const openBlock = (s) => s.split('{').length !== s.split('}').length;
const splitScript = (n) => n.parent?.type === 'array' && n.parent.items.some((x) => x.type === 'string' && openBlock(x.value));

const TYPES_MS = new Set(TYPES.filter((t) => t.ms).map((t) => t.id));
const ES = [
  [/^From format version ([\d.]+) `(.+)` is named `(.+)`\.$/, 'Desde el formato $1, «$2» se llama «$3».'],
  [/^`(.+)` requires format version ([\d.]+) or later\. Older format versions name it `(.+)`\.$/, '«$1» necesita el formato $2 o posterior; antes se llamaba «$3».'],
  [/^Property (.+) is not allowed\.$/, 'La propiedad «$1» no existe aquí.'],
  [/^Missing property "(.+)"\.$/, 'Falta la propiedad «$1».'],
  [/^Incorrect type\. Expected "(.+)"\.$/, 'Tipo incorrecto: se esperaba $1.'],
  [/^Incorrect type\. Expected one of (.+)\.$/, 'Tipo incorrecto: se esperaba uno de $1.'],
  [/^Value is not accepted\. Valid values: (.+)\.$/, 'Valor no válido. Opciones: $1.'],
  [/^Value is below the minimum of (.+)\.$/, 'El valor es menor que el mínimo ($1).'],
  [/^Value is above the maximum of (.+)\.$/, 'El valor es mayor que el máximo ($1).'],
  [/^String does not match the pattern of "(.+)"\.$/, 'El texto no cumple el formato $1'],
  [/^Matches multiple schemas.*$/, 'Combina opciones que son excluyentes entre sí.'],
  [/^Duplicate object key$/, 'Clave repetida: solo cuenta la última.'],
  [/^Expected comma$/, 'Falta una coma.'], [/^Colon expected$/, 'Faltan los dos puntos.'], [/^Value expected$/, 'Falta un valor.'],
  [/^Property expected$/, 'Falta una propiedad.'], [/^Expected comma or closing brace$/, 'Falta una coma o cerrar con }.'], [/^Expected comma or closing bracket$/, 'Falta una coma o cerrar con ].'],
  [/^Unexpected end of string\.?$/, 'Falta cerrar las comillas.'], [/^End of file expected\.?$/, 'Sobra texto al final del archivo.'], [/^Invalid escape character in string\.?$/, 'Secuencia de escape no válida.'],
];
function translate(m) { for (const [re, to] of ES) if (re.test(m)) return m.replace(re, to); return m; }

const docText = (i) => (typeof i.documentation === 'string' ? i.documentation : i.documentation?.value ?? '');
