/** Documentación sin conexión: API de scripts, componentes, Molang, comandos y ejemplos vanilla. */
import { h, button, lib, emit, api, debounce } from './core.js';
import { libData, pickVersion, projectModules } from './lang.js';
import { trimLists } from '../shared/report.js';

let entries = null, building = null, builtFor = '', gaps = [];
export function clearDocs() { entries = null; building = null; }
/** Versión de cada módulo de scripts que pide el manifest del proyecto abierto. */
const wanted = () => new Map([].concat(projectModules.manifest?.dependencies ?? []).filter((d) => /^@minecraft\//.test(d?.module_name ?? '')).map((d) => [d.module_name.slice(11), [].concat(d.version ?? '').join('.')]));

const AREA = { 'addons.json': 'Referencia', 'animations.json': 'Animaciones', 'atmospherics.json': 'Atmósfera', 'biomes.json': 'Biomas', 'blocks.json': 'Bloques', 'client-biomes.json': 'Biomas (cliente)', 'color-grading-and-tonemapping.json': 'Color', 'entities.json': 'Entidades', 'entity-events.json': 'Eventos de entidad', 'entity-timeline-events.json': 'Línea de tiempo', 'features.json': 'Features', 'fogs.json': 'Niebla', 'item.json': 'Ítems', 'lighting.json': 'Iluminación', 'molang.json': 'Molang', 'particles.json': 'Partículas', 'recipes.json': 'Recetas', 'texture-sets.json': 'Texturas PBR', 'water.json': 'Agua' };

// Componentes que solo aparecen en los esquemas oficiales (o, para ítems, en los de Blockception)
const SCHEMAS = [['Entidades', 'ms/bp/entities/entity_entity_component_definitions.schema.json'], ['Bloques', 'ms/bp/blocks/block_components.schema.json'], ['Bloques', 'ms/bp/blocks/block_traits.schema.json'], ['Partículas', 'ms/rp/particles/client_particles_particle_effect_component.schema.json'], ['Biomas', 'ms/bp/biomes/biome_biome_components.schema.json'], ['Ítems', 'bc/behavior/items/items.json']];

/** Sigue las referencias de un esquema, dentro del archivo o hacia otro. */
async function resolve(s, file) {
  for (let i = 0; i < 12 && s?.$ref; i++) {
    const [f, frag] = s.$ref.split('#');
    if (f) file = new URL(f, 'app://funis/' + file).pathname.slice(1);
    let t = await lib('schemas/' + file).catch(() => null);
    for (const k of (frag ?? '').split('/').filter(Boolean)) t = t?.[decodeURIComponent(k).replace(/~1/g, '/').replace(/~0/g, '~')];
    const { $ref, ...own } = s;
    s = { ...t, ...own };
  }
  return [s ?? {}, file];
}
const typeOf = (s) => [].concat(s.type ?? []).join(' o ') || (s.enum ? 'texto' : [...new Set((s.oneOf ?? s.anyOf ?? []).flatMap((x) => x.type ?? []))].join(' o '));
/** Convierte un esquema en el mismo formato que las fichas de Mojang. */
async function schemaNode(schema, from, depth = 0) {
  const [s, file] = await resolve(schema, from);
  const desc = [s.description, s.enum && 'Valores: ' + s.enum.map((x) => '`' + x + '`').join(', ')].filter(Boolean).join('\n\n');
  const n = { description: desc, type: typeOf(s), default: s.default === undefined ? undefined : JSON.stringify(s.default) };
  if (depth < 3) {
    const variants = [s, ...(s.type === 'array' && s.items && !Array.isArray(s.items) ? [s.items] : []), ...(s.oneOf ?? s.anyOf ?? [])];
    const kids = new Map();
    for (const v of variants) { const [r, f] = v === s ? [s, file] : await resolve(v, file); for (const [k, p] of Object.entries(r.properties ?? {})) if (!kids.has(k)) kids.set(k, [p, f]); }
    n.nodes = await Promise.all([...kids].map(async ([k, [p, f]]) => ({ name: k, ...(await schemaNode(p, f, depth + 1)) })));
  }
  return n;
}

async function build() {
  const out = [];
  const add = (kind, name, extra) => out.push({ kind, name, key: name.toLowerCase(), ...extra });
  const { molang, commands } = libData();
  for (const [n, d] of molang) add('Molang', n, { text: d.description ?? '', data: d });
  if (commands) for (const n of commands.names()) { const d = commands.describe(n); add('Comando', '/' + n, { text: d.description, usage: d.usage }); }
  await Promise.all(Object.entries(AREA).map(async ([f, area]) => {
    const j = await lib('vanilla/metadata/doc_modules/' + f).catch(() => null);
    const walk = (n, depth) => {
      const name = String(n.name ?? '').replace(/`/g, '');
      if (depth && name && name !== 'AuxValueToBlockStatesMap') add(area, name, { node: n, top: depth <= 2 });
      if (name === 'AuxValueToBlockStatesMap' || depth >= 4) return;
      // Las tablas de parámetros se muestran dentro de su componente
      if (n.nodes_as_table && depth >= 3) return;
      for (const c of n.nodes ?? []) walk(c, depth + 1);
    };
    if (j) walk(j, 0);
  }));
  const seen = new Set(out.map((e) => e.kind + e.key));
  for (const [area, file] of SCHEMAS) {
    const j = await lib('schemas/' + file).catch(() => null);
    const walk = (x) => {
      if (!x || typeof x !== 'object') return;
      for (const [k, v] of Object.entries(x.properties ?? {})) if (/^minecraft:/.test(k) && k !== 'minecraft:item' && !seen.has(area + k)) { seen.add(area + k); add(area, k, { schema: v, file, top: true }); }
      for (const k in x) walk(x[k]);
    };
    walk(j);
  }
  const types = await lib('types/index.json').catch(() => null), want = wanted();
  gaps = [];
  if (types) await Promise.all(Object.entries(types.files).map(async ([m, versions]) => {
    const tag = types.tags[m] ?? {}, latest = versions[tag.latest] ? tag.latest : versions[tag.beta] ? tag.beta : Object.keys(versions).pop(), ask = want.get(m), mine = (ask && pickVersion(types, m, ask)) || latest, have = new Set();
    if (ask && /^\d+\.\d+\.\d+/.test(ask) && !mine.startsWith(ask)) gaps.push([m, ask, mine]);
    // Primero la versión del addon; de la última solo se añade lo que el addon todavía no puede usar
    for (const v of versions[mine] ? [...new Set([mine, latest])] : [latest]) for (const f of versions[v] ?? []) {
      if (!f.endsWith('.d.ts')) continue;
      const text = await lib(`types/${m}/${v}/${f}`, 'text').catch(() => '');
      const lines = text.split('\n');
      let owner = '';
      lines.forEach((l, i) => {
        const top = /^export (?:declare )?(?:abstract )?(class|interface|enum|type|const|function) (\w+)/.exec(l);
        const uri = `file:///node_modules/@minecraft/${m}/${f}`, newer = v !== mine && ask ? ask : undefined;
        const put = (name, extra) => { if (v === mine) have.add(name); else if (have.has(name)) return; add('Script API', name, { text: comment(lines, i), sig: l.trim(), uri, line: i + 1, mod: '@minecraft/' + m + ' ' + v, newer, ...extra }); };
        if (top) { owner = /class|interface/.test(top[1]) ? top[2] : ''; put(top[2], { top: true }); return; }
        const mem = owner && /^ {4}(?:static |readonly )*(\w+)[(?:<]/.exec(l);
        if (mem && mem[1] !== 'constructor' && mem[1] !== 'private') put(owner + '.' + mem[1]);
        if (/^}/.test(l)) owner = '';
      });
    }
  }));
  const vanilla = await lib('vanilla/index.json').catch(() => []);
  for (const p of vanilla) if (/\.json$/.test(p)) { const bp = p.startsWith('behavior_pack/'); add('Ejemplo vanilla', p.slice(bp ? 14 : 14), { vanilla: bp ? 'vanilla-BP' : 'vanilla-RP', pack: bp ? 'BP' : 'RP' }); }
  return out;
}
/** Texto del comentario JSDoc que precede a una declaración. */
function comment(lines, i) {
  let j = i - 1;
  if (!/\*\/\s*$/.test(lines[j] ?? '')) return '';
  const o = [];
  for (; j >= 0; j--) { const l = lines[j].trim(); o.unshift(l.replace(/^\/\*\*|\*\/$|^\* ?/g, '')); if (l.startsWith('/**')) break; }
  return o.join('\n').trim();
}

const KINDS = ['Todo', 'Script API', 'Entidades', 'Bloques', 'Ítems', 'Molang', 'Comando', 'Partículas', 'Biomas', 'Features', 'Animaciones', 'Ejemplo vanilla'];
const EXTRA = [['Documentación de Microsoft', 'https://learn.microsoft.com/minecraft/creator/'], ['Bedrock Wiki', 'https://wiki.bedrock.dev/']];

async function ensure() {
  const now = JSON.stringify([...wanted()]);
  if (now !== builtFor) { clearDocs(); builtFor = now; }
  while (!entries) {
    const job = (building ??= build());
    // Si mientras tanto cambió el proyecto, lo que se preparaba ya no vale
    try { const r = await job; if (job === building) entries = r; } catch (e) { if (job === building) building = null; throw e; }
  }
}
/** Mejor coincidencia primero. Sin texto devuelve los temas principales de la sección. */
function find(query, kind = 'Todo') {
  const w = query.toLowerCase().split(/\s+/).filter(Boolean), hits = [];
  for (const e of entries) {
    if (kind !== 'Todo' && e.kind !== kind) continue;
    if (!w.length) { if (kind !== 'Todo' && e.top !== false) hits.push([0, e]); } else if (w.every((x) => e.key.includes(x))) hits.push([(e.key === query.toLowerCase() ? -50 : 0) + (e.key.replace(/^\/|^minecraft:|^query\./, '').startsWith(w[0]) ? -10 : 0) + e.key.length / 40 + (e.vanilla ? 5 : 0), e]);
  }
  return (w.length ? hits.sort((a, b) => a[0] - b[0]) : hits).map((x) => x[1]);
}
const flat = (n, depth = 0) => [asText(n.description).trim(), ...(n.nodes ?? []).slice(0, 60).map((c) => '  '.repeat(depth) + `- ${String(c.name ?? '').replace(/`/g, '')}${c.type ? ` (${c.type})` : ''}${c.default !== undefined ? ` = ${c.default}` : ''}: ${depth < 2 ? flat(c, depth + 1) : asText(c.description)}`)].filter(Boolean).join('\n');
/** Texto para el asistente: las fichas más parecidas y una lista del resto. */
export async function searchDocs(query) {
  await ensure();
  const clean = query.trim().replace(/^\/|["'`()]/g, '');
  let hits = find(clean);
  if (!hits.length) { const words = clean.toLowerCase().split(/[\s.:_]+/).filter((x) => x.length > 2), n = (e) => words.filter((x) => e.key.includes(x)).length; hits = words.length ? entries.map((e) => [n(e), e]).filter((x) => x[0]).sort((a, b) => b[0] - a[0] || a[1].key.length - b[1].key.length).slice(0, 40).map((x) => x[1]) : []; }
  if (!hits.length) return 'Sin resultados. Prueba con una palabra más corta o en inglés.';
  const out = [];
  let size = 0, i = 0;
  for (; i < hits.length && i < 8 && size < 14000; i++) {
    const e = hits[i];
    if (e.vanilla) { out.push(`[Ejemplo vanilla] ${e.pack === 'BP' ? 'behavior_pack' : 'resource_pack'}/${e.name}`); continue; }
    if (e.schema && !e.node) e.node = await schemaNode(e.schema, e.file).catch(() => ({ description: e.schema.description }));
    const raw = [`[${e.mod ?? e.kind}] ${e.name}${e.newer ? ` · MÁS NUEVO que tu addon (${e.newer}): no lo uses sin subir la versión en el manifest` : ''}`, e.sig, e.usage, e.data?.return_type && 'Devuelve ' + e.data.return_type, e.text, e.node && flat(e.node)].filter(Boolean).join('\n');
    const t = trimLists(raw).slice(0, 4000);
    out.push(t); size += t.length;
  }
  if (hits.length > i) out.push(`Más resultados (${hits.length - i}): ${hits.slice(i, i + 40).map((e) => e.name).join(', ')}`);
  const shown = hits.slice(0, i).map((e) => e.mod ?? '');
  const old = gaps.filter(([m]) => shown.some((x) => x.startsWith(`@minecraft/${m} `))).map(([m, a, b]) => `Tu addon pide @minecraft/${m} ${a}, pero solo están los datos de la ${b}: puede haber funciones que tu versión no tenga. Actualiza las librerías del programa para comprobarlo.`);
  return [...old, ...out].join('\n\n');
}

export function docsPanel(host) {
  let kind = 'Todo', query = '';
  const list = h('div.scroll'), input = h('input', { type: 'search', placeholder: 'Buscar componente, consulta, clase…', spellcheck: false, 'aria-label': 'Buscar en la documentación' });
  const select = h('select', { 'aria-label': 'Sección', onchange: (e) => { kind = e.target.value; show(); } }, KINDS.map((k) => h('option', {}, k)));
  async function show() {
    if (!entries) list.replaceChildren(h('p.empty', {}, 'Cargando documentación…'));
    try { await ensure(); } catch (e) { list.replaceChildren(h('p.empty', {}, e.message)); return; }
    const hits = find(query, kind);
    if (!hits.length) {
      list.replaceChildren(query.trim() ? h('p.empty', {}, 'Sin resultados.') : h('div.empty', {}, h('p', {}, `${entries.length.toLocaleString()} temas disponibles sin conexión. Escribe para buscar o elige una sección.`), EXTRA.map(([t, u]) => button(t, () => api('external', u), { ic: 'link' }))));
      return;
    }
    list.replaceChildren(...hits.slice(0, 250).map((e) => h('button.doc', { onclick: () => open(e) }, h('span', {}, e.name), h('small', {}, e.vanilla ? e.pack : e.kind))), ...(hits.length > 250 ? [h('p.hint', {}, `${(hits.length - 250).toLocaleString()} más: afina la búsqueda.`)] : []));
  }
  async function open(e) {
    if (e.schema && !e.node) e.node = await schemaNode(e.schema, e.file).catch(() => ({ description: e.schema.description }));
    if (e.vanilla) { emit('open', { id: e.vanilla, rel: e.name }); return; }
    list.replaceChildren(h('article.article', {}, button('Volver', show, { ic: 'back', cls: 'ghost' }), h('h2', {}, e.name), h('p.dim', {}, e.mod ?? e.kind), e.newer && h('p.hint', {}, `Más nuevo que la versión de tu addon (${e.newer}).`),
      e.sig && h('pre', {}, e.sig), e.usage && h('pre', {}, e.usage), e.data && h('p', {}, [e.data.return_type && `Devuelve ${e.data.return_type}. `, (e.data.min_args || e.data.max_args) && `Argumentos: ${e.data.min_args ?? 0}${e.data.max_args !== e.data.min_args ? ' o más' : ''}.`]),
      e.text && prose(e.text), e.node && nodeView(e.node, 0), e.uri && !e.newer && button('Ver en la definición', () => emit('openTypes', { uri: e.uri, line: e.line }), { ic: 'file' })));
    list.scrollTop = 0;
  }
  input.addEventListener('input', debounce(() => { query = input.value.trim(); show(); }, 120));
  host.append(h('div.panelhead', {}, input, select), list);
  return { show, focus: () => input.focus() };
}

const asText = (d) => (Array.isArray(d) ? d.join('\n') : typeof d === 'string' ? d : d?.text ?? '');
/** Texto con bloques de código; se inserta siempre como texto. */
function prose(t) {
  return t.split(/```(?:\w+)?\n?/).map((s, i) => (i % 2 ? h('pre', {}, s.trim()) : s.split(/\n{2,}/).filter((x) => x.trim()).map((p) => h('p', {}, p.trim().split(/(`[^`]+`)/).map((x) => (/^`.+`$/.test(x) ? h('code', {}, x.slice(1, -1)) : x))))));
}
function nodeView(n, depth) {
  const kids = n.nodes ?? [];
  return [
    (n.type || n.default) && h('p.dim', {}, [n.type && `Tipo: ${n.type}`, n.default !== undefined && `Por defecto: ${n.default}`].filter(Boolean).join(' · ')),
    asText(n.description) && prose(asText(n.description)),
    (n.examples ?? []).slice(0, 6).map((x) => [x.title && h('h4', {}, String(x.title).trim()), h('pre', {}, String(x.text ?? '').trim())]),
    kids.length && (n.nodes_as_table !== false && depth < 6 ? h('table', {}, kids.slice(0, 300).map((c) => h('tr', {}, h('td', {}, h('code', {}, String(c.name ?? '').replace(/`/g, '')), c.type && h('small', {}, c.type), c.default && h('small', {}, c.default)), h('td', {}, asText(c.description), c.nodes?.length ? nodeView({ nodes: c.nodes }, depth + 1) : null))))
      : depth < 3 && kids.slice(0, 60).map((c) => h('section', {}, c.name && h('h3', {}, String(c.name).replace(/`/g, '')), nodeView(c, depth + 1)))),
  ];
}
