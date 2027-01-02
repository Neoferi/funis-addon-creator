/** Ventana «Nuevo archivo»: categorías y preajustes a la izquierda, datos a la derecha. */
import { modify, applyEdits } from 'jsonc-parser';
import { h, api, button, icon, dialog, lib, state, indexReady, packs, packOf, packLabel, emit, toast, fail, debounce, strictText, readText } from './core.js';
import { namespace, refresh, checkPath } from './explorer.js';
import { GROUPS, PRESETS, plan, addLang, formatVersion, checkModel } from '../shared/presets.js';
import { Structure } from '../shared/nbt.js';
import { parseJsonc, tryJsonc } from '../shared/jsonc.js';
import { linkAnimation } from '../shared/bases.js';
import { isPng } from '../shared/image.js';
import { grouped } from './recent.js';
import { addScriptModule } from '../shared/ui.js';

const EXTRA = [
  { id: 'systems', group: 'file', label: 'Sistemas de juego', ic: 'code', pack: 'BP', folder: 'scripts/sistemas', wizard: true, desc: 'Jefes con fases, misiones, economía, habilidades, armas, mascotas, oleadas, mazmorras y más: scripts completos que después editas a tu gusto.', fields: [], noNs: true },
  { id: 'java_structure', group: 'file', label: 'Construcción de Java', ic: 'download', pack: 'BP', folder: 'structures', wizard: true, desc: 'Convierte un .nbt, .schem o .litematic de Java en una estructura de Bedrock y te dice qué bloques no tienen equivalente.', fields: [] },
  { id: 'structure', group: 'file', label: 'Estructura', ic: 'cube', pack: 'BP', folder: 'structures', desc: 'Un espacio vacío para construir en el editor de estructuras.', fields: [], noNs: true, build: (c) => ({ write: [['BP', `structures/${c.sub}${c.id}.mcstructure`, Structure.create([16, 16, 16]).toBytes()]], merge: [], lang: {}, open: ['BP', `structures/${c.sub}${c.id}.mcstructure`] }) },
];
const MAX_FILE = 16 * 1024 * 1024;
const enc = new TextEncoder();
let last = 'e_blank';

async function pngOf(f) {
  const b = new Uint8Array(await f.arrayBuffer());
  if (isPng(b)) { (await createImageBitmap(new Blob([b]))).close(); return b; } // comprueba que se puede leer
  const img = await createImageBitmap(f), c = h('canvas', { width: img.width, height: img.height });
  c.getContext('2d').drawImage(img, 0, 0);
  img.close();
  return new Uint8Array(await (await new Promise((y) => c.toBlob(y, 'image/png'))).arrayBuffer());
}

const idOf = (kind) => packs().find((p) => p.kind === kind)?.id;
const hasFile = (id, rel) => state.files.get(id)?.files.some((f) => f.toLowerCase() === rel.toLowerCase());

/** Prepara todo en memoria y lo escribe solo si no hay ningún problema. */
/** dry: devuelve lo que se escribiría, sin escribirlo. */
export async function create(p, dry = false) {
  const { write, merge, lang } = p, jobs = [], old8 = [];
  for (const w of write) {
    const id = idOf(w.pack);
    if (hasFile(id, w.path)) throw new Error(`Ya existe «${w.path}»`);
    if (state.unsaved(id, w.path)) throw new Error(`Hay un archivo sin guardar llamado «${w.path}»`);
    jobs.push({ id, rel: w.path, data: typeof w.data === 'string' ? enc.encode(w.data) : w.data, mtime: null });
  }
  /** Cambia un archivo que quizá ya exista. */
  const edit = async (id, rel, base, fn) => {
    const real = state.files.get(id)?.files.find((f) => f.toLowerCase() === rel.toLowerCase());
    if (!real) { jobs.push({ id, rel, data: enc.encode(fn(base)), mtime: null }); return; }
    if (state.unsaved(id, real)) throw new Error(`Guarda antes «${real}»: hay que añadirle datos`);
    const { data, mtime } = await api('read', id, real), all = strictText(data);
    if (all === null) { if (!/\.lang$/i.test(real)) throw new Error(`«${real}» no está en UTF-8: conviértelo antes de añadirle datos`); old8.push(real); return; }
    const bom = all.startsWith('\uFEFF') ? '\uFEFF' : '', old = all.slice(bom.length), next = fn(old);
    if (next !== old) jobs.push({ id, rel: real, data: enc.encode(bom + next), mtime, before: data });
  };
  for (const m of merge) await edit(idOf(m.pack), m.path, JSON.stringify(m.base, null, '\t') + '\n', (text) => {
    const now = tryJsonc(text);
    if (!now || typeof now !== 'object' || Array.isArray(now)) throw new Error(`«${m.path}» tiene errores. Corrígelo antes de añadirle datos.`);
    const o = { formattingOptions: { insertSpaces: !/^\t/m.test(text), tabSize: /^( +)\S/m.exec(text)?.[1].length ?? 2, eol: text.includes('\r\n') ? '\r\n' : '\n' } };
    for (const [path, value] of m.edits) if (path.reduce((a, k) => a?.[k], now) === undefined) text = applyEdits(text, modify(text, path, value, o));
    parseJsonc(text);
    return text;
  });
  const rp = idOf('RP') ?? idOf('BP');
  if (Object.keys(lang).length) {
    const files = (state.files.get(rp)?.files ?? []).filter((f) => /^texts\/[^/]+\.lang$/i.test(f));
    for (const f of files.length ? files : ['texts/en_US.lang']) await edit(rp, f, '', (t) => addLang(t, lang));
    if (!files.length && !hasFile(rp, 'texts/languages.json')) jobs.push({ id: rp, rel: 'texts/languages.json', data: enc.encode('["en_US"]\n'), mtime: null });
  }
  // El primer script de un addon necesita su módulo en el manifest; si no, el juego no lo ejecuta
  const bp = idOf('BP'), first = jobs.find((j) => j.id === bp && /^scripts\/.+\.[jt]s$/i.test(j.rel) && !/\.d\.ts$/i.test(j.rel));
  let linked = null;
  if (first && hasFile(bp, 'manifest.json') && !jobs.some((j) => j.id === bp && j.rel === 'manifest.json')) {
    const main = ['scripts/main.js', 'scripts/main.ts'].find((f) => hasFile(bp, f)) ?? first.rel;
    // Si el manifest no se puede cambiar ahora, el script se crea igual y el panel Problemas lo avisa
    await edit(bp, 'manifest.json', '', (t) => { const next = addScriptModule(t, main, crypto.randomUUID()); if (next) linked = main; return next ?? t; }).catch(() => { linked = null; });
  }
  if (dry) return jobs.map((j) => ({ id: j.id, rel: j.rel, before: j.before ?? null, data: j.data }));
  const ids = new Set(), written = [];
  try {
    await grouped(`Crear ${jobs.find((j) => j.mtime === null)?.rel ?? jobs[0]?.rel ?? ''}`, async () => { for (const j of jobs) {
      const r = await api('write', j.id, j.rel, j.data, j.mtime, j.mtime !== null);
      if (r.exists) throw new Error(`Ya existe «${j.rel}»`);
      if (r.conflict) throw new Error(`«${j.rel}» cambió mientras se escribía. Vuelve a intentarlo.`);
      ids.add(j.id); written.push({ id: j.id, rel: j.rel, before: j.before ?? null, mtime: r.mtime });
    } });
  } finally { for (const id of ids) await refresh(id).catch(fail); }
  if (linked) toast('Se añadió al manifest el módulo de scripts, para que el juego ejecute este archivo.');
  if (old8.length) toast(`No se añadió el nombre a ${old8.join(', ')} porque no está en UTF-8.`, 'error');
  return written;
}

/** Hace que una entidad u objeto use una animación, sin tocar el resto de su archivo. */
export async function linkToEntity([id, rel], anim, when) {
  if (state.unsaved(id, rel)) throw new Error(`Guarda antes «${rel}»`);
  const { data, mtime } = await api('read', id, rel), all = strictText(data);
  if (all === null) throw new Error(`«${rel}» no está en UTF-8`);
  const bom = all.startsWith('\uFEFF') ? '\uFEFF' : '', j = parseJsonc(all.slice(bom.length)), root = j['minecraft:client_entity'] ? 'minecraft:client_entity' : 'minecraft:attachable';
  let text = all.slice(bom.length);
  const key = linkAnimation(j, anim, when), d = j[root].description, o = { formattingOptions: { insertSpaces: !/^\t/m.test(text), tabSize: /^( +)\S/m.exec(text)?.[1].length ?? 2, eol: text.includes('\r\n') ? '\r\n' : '\n' } };
  for (const [path, value] of [[['animations', key], anim], [['scripts', 'animate'], d.scripts.animate]]) text = applyEdits(text, modify(text, [root, 'description', ...path], value, o));
  parseJsonc(text);
  const r = await api('write', id, rel, enc.encode(bom + text), mtime);
  if (r.conflict) throw new Error(`«${rel}» cambió en el disco; vuelve a intentarlo`);
  return key;
}

/** Para el asistente: los preajustes con sus opciones, y crear uno sin abrir la ventana. */
export const listPresets = () => PRESETS.filter((p) => !p.wizard).map((p) => ({ id: p.id, group: GROUPS.find((g) => g[0] === p.group)?.[1], label: p.label, description: p.desc, options: p.fields.filter((f) => f.type === 'number' || f.type === 'select').map((f) => ({ key: f.key, label: f.label, default: f.value, ...(f.options ? { values: f.options.map((o) => o[0]) } : {}) })) }));
export async function createPreset({ preset, id, name, namespace: ns, folder = '', options = {}, files = {}, at = null, dry_run = false }) {
  await indexReady();
  const p = PRESETS.find((x) => x.id === preset && !x.wizard);
  if (!p) throw new Error(`No existe el preajuste «${preset}». Usa list_presets.`);
  const need = p.group === 'file' ? p.pack : 'BP';
  if (!idOf(need)) throw new Error('El proyecto abierto no tiene ' + need);
  const sub = folder.trim().replace(/^\/+|\/+$/g, ''), prefix = ns || namespace();
  if (p.type === 'rp_lang' ? !/^[a-z]{2}_[A-Z]{2}$/.test(id) : !/^[a-z0-9_-][a-z0-9_.-]*$/.test(id) || id.endsWith('.') || id.length > 64) throw new Error('El identificador solo admite minúsculas, números, _ . y -');
  if (!/^[a-z0-9_-]{1,32}$/.test(prefix) || prefix === 'minecraft') throw new Error('El prefijo solo admite minúsculas, números, _ y -, y no puede ser «minecraft»');
  if (sub && (checkPath(sub) || !/^[a-z0-9_/-]+$/.test(sub) || sub.includes('//'))) throw new Error('La subcarpeta solo admite minúsculas, números, _ - y /');
  const opt = { ...options };
  for (const f of p.fields) {
    if (f.type === 'number') { const x = +(options[f.key] ?? f.value); opt[f.key] = Number.isFinite(x) ? Math.max(f.min ?? 0, x) : f.value; } else if (f.type === 'select') {
      const x = options[f.key] ?? f.value;
      if (!f.options.some((o) => o[0] === x)) throw new Error(`«${f.key}» debe ser: ${f.options.map((o) => o[0]).join(', ')}`);
      opt[f.key] = x;
    }
  }
  const kinds = new Set(packs().map((x) => x.kind)), fv = formatVersion(tryJsonc(await readText(idOf('BP') ?? packs()[0].id, 'manifest.json').catch(() => ''))?.header?.min_engine_version);
  const c = { ns: prefix, id, name: (name || id.replace(/[_.-]+/g, ' ').replace(/^./, (x) => x.toUpperCase())).slice(0, 100), sub: sub ? sub + '/' : '', fv, has: (k) => kinds.has(k), files: { ...files }, opt };
  c.json = Object.fromEntries(await Promise.all(Object.entries(p.lib ?? {}).map(async ([k, f]) => [k, parseJsonc(await lib(f, 'text'))])));
  const r = plan(await p.build(c));
  if (at) { r.write[0].path = at; r.open[1] = at; } // el sitio exacto que ya nombra otro archivo
  return { written: await create(r, dry_run), open: r.open && { id: idOf(r.open[0]), rel: r.open[1] } };
}

/** @param {string} [id] pack y @param {string} [base] carpeta desde la que se abrió */
export async function newFile(id, base = '', want = null) {
  if (!packs().length) return;
  const kinds = new Set(packs().map((p) => p.kind)), only = id && packOf(id)?.kind;
  const list = [...PRESETS, ...EXTRA, ...packs().map((p) => ({ id: 'empty_' + p.kind, group: 'file', label: `Archivo vacío (${packLabel(p.kind)})`, ic: 'file', pack: p.kind, empty: true, desc: 'Escribe la ruta completa con su extensión.', fields: [] }))].filter((p) => (p.group === 'file' ? kinds.has(p.pack) : kinds.has('BP')));
  // Desde una carpeta se propone lo que va en ella y el resto de la ruta queda como subcarpeta
  const top = base.split('/')[0], main = { entities: 'e_blank', items: 'i_blank', blocks: 'b_blank' }[only === 'BP' ? top : ''];
  const guess = main ?? list.filter((p) => p.folder && p.pack === only && (base + '/').startsWith(p.folder + '/')).sort((a, b) => b.folder.length - a.folder.length)[0]?.id ?? list.find((p) => p.pack === only && p.folder?.split('/')[0] === top)?.id;
  let cur = list.find((p) => p.id === (want ?? guess ?? (base ? 'empty_' + only : last))) ?? list[0];
  const from = main ? top : cur.folder;
  const text = await readText(idOf('BP') ?? packs()[0].id, 'manifest.json').catch(() => '');
  const fv = formatVersion(tryJsonc(text)?.header?.min_engine_version);
  const v = { id: '', ns: namespace(), name: '', sub: from && base.startsWith(from + '/') ? base.slice(from.length + 1) : '', path: base ? base + '/' : '' };
  const picked = new Map(); // archivos elegidos, por campo
  const opened = new Set([cur.group]);

  const r = await dialog('Nuevo archivo', (close) => {
    const search = h('input', { type: 'search', placeholder: 'Buscar', spellcheck: false, 'aria-label': 'Buscar preajuste', oninput: () => side() }), listBox = h('div.presetlist'), form = h('form.presetform', { onsubmit: go });
    const err = h('p.error', { role: 'alert' }), out = h('ul.willcreate'), submit = h('button.btn.primary', { type: 'submit' }, icon('plus'), h('span', {}, 'Crear'));
    let typedName = false, typedNs = false, seq = 0;

    const row = (p) => h('button.presetrow', { type: 'button', class: p.group === 'file' ? p.pack.toLowerCase() : '', 'aria-pressed': String(p === cur), data: { id: p.id }, onclick: () => { cur = p; err.textContent = ''; side(); pane(); } }, icon(p.ic), h('span', {}, p.label));
    function side() {
      const w = search.value.trim().toLowerCase(), top = listBox.scrollTop;
      const hit = (p) => !w || (p.label + ' ' + p.id).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(w.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
      const groups = GROUPS.map(([g, label]) => [g, label, list.filter((p) => p.group === g && hit(p))]).filter((x) => x[2].length);
      listBox.replaceChildren(...groups.map(([g, label, l]) => h('details', { open: !!w || opened.has(g), ontoggle: (e) => { if (w) return; if (e.target.open) opened.add(g); else opened.delete(g); } }, h('summary', {}, h('span', {}, label), icon('chevron', 14)), l.map(row))));
      if (!groups.length) listBox.append(h('p.empty', {}, 'Ninguno coincide.'));
      listBox.scrollTop = top;
    }

    const ctx = () => {
      const files = {}, opt = {};
      for (const f of cur.fields) { if (f.type === 'image' || f.type === 'model') files[f.key] = picked.get(f.key)?.data; else { const x = v['opt_' + cur.id + f.key] ?? f.value; opt[f.key] = f.type === 'number' ? (Number.isFinite(+x) ? Math.max(f.min ?? 0, +x) : f.value) : x; } }
      return { ns: v.ns.trim(), id: v.id.trim(), name: v.name.trim() || v.id.trim(), sub: v.sub.trim().replace(/^\/+|\/+$/g, '').replace(/.$/, '$&/'), fv, has: (k) => kinds.has(k), files, opt };
    };
    function problem(c) {
      if (cur.wizard) return null;
      if (cur.empty) { const p = v.path.trim(); return !p || p.endsWith('/') ? 'Escribe la ruta del archivo' : checkPath(p); }
      if (cur.type === 'rp_lang') { if (!/^[a-z]{2}_[A-Z]{2}$/.test(c.id)) return 'Escribe el código del idioma, como es_MX'; } else if (!c.id) return 'Escribe un identificador';
      else if (!/^[a-z0-9_.-]+$/.test(c.id) || /^\.|\.$/.test(c.id)) return 'El identificador solo admite minúsculas, números, _ . y -';
      if (!cur.noNs && (!/^[a-z0-9_-]+$/.test(c.ns) || c.ns === 'minecraft')) return 'El prefijo solo admite minúsculas, números, _ y -, y no puede ser «minecraft»';
      if (c.sub && (checkPath(c.sub.slice(0, -1)) || !/^[a-z0-9_./-]+$/.test(c.sub) || /(^|\/)\.{1,2}(\/|$)|\/\//.test(c.sub))) return 'La subcarpeta solo admite minúsculas, números, _ - y /';
      return null;
    }
    async function build() {
      const c = ctx();
      if (cur.empty) { const p = v.path.trim(); return { write: [{ pack: cur.pack, path: p, data: '' }], merge: [], lang: {}, open: [cur.pack, p] }; }
      c.json = Object.fromEntries(await Promise.all(Object.entries(cur.lib ?? {}).map(async ([k, f]) => [k, parseJsonc(await lib(f, 'text'))])));
      return plan(await cur.build(c));
    }
    /** Lista en vivo de lo que se va a crear. */
    const preview = debounce(async () => {
      const n = ++seq, c = ctx(), bad = problem(c);
      let rows = [];
      if (!bad && !cur.wizard) try {
        const p = await build();
        if (n !== seq) return;
        rows = [...p.write.map((w) => [w.pack, w.path, hasFile(idOf(w.pack), w.path) ? 'ya existe' : '']), ...p.merge.map((m) => [m.pack, m.path, 'se añade']), ...(Object.keys(p.lang).length ? [[kinds.has('RP') ? 'RP' : 'BP', 'texts/*.lang', 'se añade el nombre']] : [])];
      } catch (e) { if (n !== seq) return; err.textContent = e.message; }
      submit.disabled = !!bad || rows.some((x) => x[2] === 'ya existe');
      out.replaceChildren(...rows.map(([pack, path, note]) => h('li', { class: note === 'ya existe' ? 'bad' : '' }, h('span.chip', { class: pack.toLowerCase() }, pack), h('span', {}, path), note && h('small', {}, note))));
      out.parentElement.hidden = !rows.length;
    }, 120);

    function filePick(f) {
      const has = picked.get(f.key), input = h('input', { type: 'file', hidden: true, accept: f.type === 'image' ? 'image/png,image/jpeg,image/webp' : '.json,application/json', onchange: async () => {
        const x = input.files[0];
        if (!x) return;
        try {
          if (x.size > MAX_FILE) throw new Error('Ese archivo es demasiado grande');
          let data;
          if (f.type === 'image') data = await pngOf(x).catch(() => { throw new Error('Esa imagen no se puede leer'); });
          else { data = tryJsonc(await x.text()); const bad = data ? checkModel(data) : 'Ese archivo no es un JSON válido.'; if (bad) throw new Error(bad); }
          picked.set(f.key, { name: x.name, data }); err.textContent = ''; pane();
        } catch (e) { err.textContent = e.message; }
      } });
      const url = has && f.type === 'image' ? URL.createObjectURL(new Blob([has.data], { type: 'image/png' })) : null;
      return h('div.pickrow', {}, h('button.filepick', { type: 'button', onclick: () => input.click() }, url ? h('img', { src: url, alt: '', onload: () => URL.revokeObjectURL(url) }) : icon(f.type === 'image' ? 'image' : 'cube'), h('span', {}, has ? `${f.label.replace(' (opcional)', '')}: ${has.name}` : f.label)), has && button('', () => { picked.delete(f.key); pane(); }, { ic: 'close', cls: 'ghost', title: 'Quitar' }), input);
    }
    const bind = (key, props = {}) => h('input', { value: v[key] ?? '', spellcheck: false, ...props, oninput: (e) => { v[key] = e.target.value; props.after?.(); err.textContent = ''; preview(); } });
    function pane() {
      const keep = form.querySelector('input:focus')?.dataset.k;
      const name = h('input', { value: v.name, maxLength: 100, data: { k: 'name' }, oninput: (e) => { v.name = e.target.value; typedName = !!v.name; } });
      const guessName = () => { if (!typedName) { v.name = v.id.replace(/[_.-]+/g, ' ').trim().replace(/^./, (x) => x.toUpperCase()); name.value = v.name; } };
      const idField = () => h('label.field', {}, cur.group === 'file' && cur.noNs ? 'Nombre del archivo' : 'Identificador', h('div.idrow', {}, !cur.noNs && bind('ns', { after: () => { typedNs = true; }, 'aria-label': 'Prefijo', title: 'Prefijo de tu addon', maxLength: 32, class: 'ns', data: { k: 'ns' } }), !cur.noNs && h('span', {}, ':'), bind('id', { 'aria-label': 'Identificador', maxLength: 64, data: { k: 'id' }, after: guessName, placeholder: cur.type === 'rp_lang' ? 'es_MX' : 'mi_nombre' })));
      form.replaceChildren(...[
        h('div.presettitle', {}, icon(cur.ic, 26), h('h3', {}, cur.label)), h('p.hint', {}, cur.desc.replaceAll('{ns}', v.ns).replaceAll('{id}', v.id || 'mi_nombre')),
        ...(cur.wizard ? [] : cur.empty ? [h('label.field', {}, 'Ruta', bind('path', { data: { k: 'id' }, placeholder: 'carpeta/archivo.json' }))] : [
          ...cur.fields.filter((f) => f.type === 'image' || f.type === 'model').filter(() => kinds.has('RP')).map(filePick),
          idField(), cur.named && h('label.field', {}, 'Nombre que se ve en el juego', name),
          h('div.formgrid', {}, ...cur.fields.filter((f) => f.type === 'number' || f.type === 'select').map((f) => { const k = 'opt_' + cur.id + f.key; return h('label.field', {}, f.label, f.type === 'number' ? bind(k, { value: v[k] ?? f.value, type: 'number', min: f.min, step: f.step === 1 ? 1 : 'any' }) : h('select', { onchange: (e) => { v[k] = e.target.value; preview(); } }, f.options.map(([o, l]) => h('option', { value: o, selected: o === (v[k] ?? f.value) }, l)))); }),
            !cur.fixed && h('label.field', {}, 'Subcarpeta (opcional)', bind('sub', { placeholder: 'criaturas/bosque', data: { k: 'sub' } }))),
          !kinds.has('RP') && cur.named && h('p.hint', {}, 'Este proyecto no tiene resource pack: solo se crea la parte de comportamiento.'),
          h('div.willbox', { hidden: true }, h('strong', {}, 'Se creará'), out)]),
        h('span.grow'), h('footer.sticky', {}, err, button('Cancelar', () => close()), submit)].filter(Boolean));
      submit.lastChild.textContent = cur.id === 'systems' ? 'Elegir sistemas' : cur.id === 'java_structure' ? 'Elegir archivo' : cur.wizard ? 'Elegir preajuste' : 'Crear';
      if (!out.parentElement) h('div', {}, out);
      (form.querySelector(`[data-k="${keep ?? 'id'}"]`) ?? submit).focus();
      preview();
    }
    async function go(e) {
      e.preventDefault();
      if (cur.wizard) { close({ wizard: cur.id }); return; }
      const bad = problem(ctx());
      if (bad) { err.textContent = bad; return; }
      submit.disabled = true;
      try { const p = await build(), n = (await create(p)).length; last = cur.id; close({ open: p.open, n }); } catch (x) { err.textContent = x.message; submit.disabled = false; }
    }
    side();
    pane();
    // En un addon grande el prefijo se conoce al terminar de leerlo
    indexReady().then(() => { if (typedNs || !form.isConnected || v.ns === namespace()) return; v.ns = namespace(); const i = form.querySelector('[data-k=ns]'); if (i) i.value = v.ns; preview(); });
    setTimeout(() => { listBox.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' }); form.querySelector('[data-k=id]')?.focus(); });
    return h('div.newfile', {}, h('div.presetside', {}, search, listBox), form);
  }, { wide: 'huge presetdialog' });
  if (!r) return;
  if (r.wizard === 'java_structure') { await (await import('./structimportui.js')).importJavaDialog(); return; }
  if (r.wizard === 'systems') { await (await import('./newsystem.js')).newSystems().catch(fail); return; }
  if (r.wizard) { (await import('./newparticle.js')).newParticle(); return; }
  if (/script_blocks/.test(last)) localStorage.setItem('blocks', '1');
  emit('open', { id: idOf(r.open[0]), rel: r.open[1] });
  if (r.n > 1) toast(`Listo: ${r.n} archivos creados o actualizados`);
}
