/** Formulario para rellenar un JSON sin escribirlo. Los campos salen de los esquemas; el código sigue siendo el que manda. */
import { h, button, icon, idx, isOwn, state, emit, toast, fail, prompt, packs, fillWith, debounce } from './core.js';
import { askForm, askNew } from './lang.js';
import { patchJson, renameKey } from '../shared/jsonpatch.js';
import { tryJsonc } from '../shared/jsonc.js';

const KINDS = { string: 'Texto', number: 'Número', boolean: 'Sí o no', object: 'Grupo', array: 'Lista', null: 'Vacío' };
/** Qué archivo se crea cuando falta algo que se nombra. */
const MAKE = { entity: 'f_bp_entity', item: 'f_bp_item', block: 'f_bp_block', lootTable: 'f_bp_loot', tradeTable: 'f_bp_trading', feature: 'f_bp_feature', biome: 'f_bp_biome', clientEntity: 'f_rp_entity', particle: 'f_rp_particle', fog: 'f_rp_fog', geometry: 'f_rp_model' };
const id = (p) => JSON.stringify(p), at = (o, p) => p.reduce((v, k) => v?.[k], o);
const clean = (k) => String(k).replace(/^minecraft:/, '');
let lists = 0;

/** Nombre y carpeta del archivo que habría que crear para que exista «value». Nulo si no se puede. */
export function toCreate(list, value) {
  const preset = MAKE[list]; if (!preset || typeof value !== 'string') return null;
  let m;
  if (list === 'lootTable' || list === 'tradeTable') { m = /^(?:loot_tables|trading)\/((?:[a-z0-9_-]+\/)*)([a-z0-9_-][a-z0-9_.-]*)\.json$/.exec(value); return m && { preset, id: m[2], at: value }; }
  if (list === 'geometry') { m = /^geometry\.([a-z0-9_.-]+)$/.exec(value); return m && { preset, id: m[1] }; }
  m = /^([a-z0-9_-]{1,32}):([a-z0-9_-][a-z0-9_.-]*)$/.exec(value); return m && m[1] !== 'minecraft' ? { preset, id: m[2], namespace: m[1] } : null;
}

export class JsonForm {
  constructor(body, opts) {
    Object.assign(this, { opts, job: 0, adding: null, filter: '' });
    this.open = opts.tab.formOpen ??= new Set([id([])]); this.first = !opts.tab.formSeen; opts.tab.formSeen = true;
    this.box = h('div.jsonform', { role: 'form', 'aria-label': 'Formulario' }); body.replaceChildren(this.box);
    this.refresh();
  }
  dispose() { this.gone = true; this.box.remove(); }
  async refresh() {
    const job = ++this.job, json = tryJsonc(this.opts.getText());
    if (!json || typeof json !== 'object') { this.opts.onNote('El código tiene un error: corrígelo para seguir con el formulario.'); this.box.inert = true; return; }
    // La primera vez se abre hasta donde empieza lo que interesa: los datos y los componentes
    if (this.first) { this.first = false; for (const [k, v] of Object.entries(json)) if (v && typeof v === 'object') { this.open.add(id([k])); if (!Array.isArray(v)) for (const x of ['description', 'components', 'events']) if (v[x] && x !== 'events') this.open.add(id([k, x])); } }
    const paths = [...this.open].map((p) => JSON.parse(p)).filter((p) => { const v = at(json, p); return v && typeof v === 'object'; });
    const r = await askForm(this.opts.model, paths).catch(() => null);
    if (this.gone || job !== this.job || !r) return;
    if (r.bad) { this.opts.onNote('El código tiene un error: corrígelo para seguir con el formulario.'); this.box.inert = true; return; }
    this.opts.onNote(null); this.box.inert = false; this.json = json; this.locals = r.locals ?? {};
    this.levels = new Map(paths.map((p, i) => [id(p), r.levels[i]]));
    const a = document.activeElement, had = this.box.contains(a) ? { key: a.closest('[data-at]')?.dataset.at, role: a.dataset.role, from: a.selectionStart } : null, top = this.box.scrollTop;
    fillWith(this.box, this.group([], this.levels.get(id([]))));
    this.box.scrollTop = top;
    const want = this.focusOn ?? had; this.focusOn = null;
    if (want?.key) { const row = [...this.box.querySelectorAll('[data-at]')].find((x) => x.dataset.at === want.key), el = row?.querySelector(want.role ? `[data-role="${want.role}"]` : 'input, select'); if (el) { el.focus({ preventScroll: !want.show }); if (want.from != null) try { el.setSelectionRange(want.from, want.from); } catch { /* los números no tienen cursor */ } if (want.show) row.scrollIntoView({ block: 'nearest' }); } }
  }
  // ---------- Cambios: siempre pasan por el código, así que se deshacen y respetan comentarios ----------
  set(path, value) { try { this.opts.apply(patchJson(this.opts.getText(), path, value)); } catch (e) { fail(e); } }
  /** Cambia las claves o los elementos de un grupo. */
  edit(path, fn) { const v = structuredClone(at(tryJsonc(this.opts.getText()), path)); this.set(path, fn(v) ?? v); }
  async add(path, key, want) {
    try {
      const r = await askNew(this.opts.model, path, key, want), p = [...path, key]; this.adding = null; this.filter = '';
      if (r.value && typeof r.value === 'object') this.open.add(id(p));
      this.focusOn = { key: id(p), show: true };
      this.edit(path, (v) => { v[key] = r.value; });
    } catch (e) { fail(e); }
  }
  async kind(path, want) { try { const key = path.at(-1), r = await askNew(this.opts.model, path.slice(0, -1), key, want); if (r.value && typeof r.value === 'object') this.open.add(id(path)); this.focusOn = { key: id(path) }; this.set(path, r.value); } catch (e) { fail(e); } }
  async rename(path) {
    const key = path.at(-1), to = await prompt('Cambiar el nombre', 'Nombre', key, { check: (v) => (!v.trim() ? 'Escribe un nombre' : v !== key && Object.hasOwn(at(this.json, path.slice(0, -1)), v) ? 'Ya hay uno con ese nombre' : null) });
    if (to && to !== key) { const from = id(path).slice(0, -1), now = id([...path.slice(0, -1), to]).slice(0, -1); for (const o of [...this.open]) if (o.startsWith(from) && /^[,\]]/.test(o.slice(from.length))) { this.open.delete(o); this.open.add(now + o.slice(from.length)); } try { this.opts.apply(renameKey(this.opts.getText(), path, to)); } catch (e) { fail(e); } }
  }
  // ---------- Dibujo ----------
  group(path, l) {
    if (!l) return null;
    const ro = !this.opts.apply;
    return h('div.jfgroup', {},
      l.fields.map((f) => this.field(path, f)),
      l.more ? h('p.hint', {}, `Hay ${l.more} más: edítalos en el código.`) : null, !l.fields.length ? h('p.hint', {}, l.list ? 'La lista está vacía.' : 'Aún no tiene nada.') : null,
      ro ? null : l.list ? button('Añadir a la lista', () => this.add(path, at(this.json, path).length), { ic: 'plus', cls: 'ghost jfadd' }) : l.add.length || l.free ? (this.adding === id(path) ? this.picker(path, l) : button('Añadir', () => { this.adding = id(path); this.filter = ''; this.focusOn = { key: 'add', role: 'find' }; this.refresh(); }, { ic: 'plus', cls: 'ghost jfadd' })) : null);
  }
  picker(path, l) {
    const out = h('div.jfpick'), close = () => { this.adding = null; this.refresh(); }, draw = () => {
      const q = this.filter.trim().toLowerCase().replace(/ /g, '_'), hits = l.add.filter((x) => x.key.toLowerCase().includes(q) || x.title?.toLowerCase().includes(this.filter.trim().toLowerCase()));
      fillWith(out, hits.slice(0, 40).map((x) => h('button', { type: 'button', onclick: () => this.add(path, x.key) }, h('strong', {}, clean(x.key), x.need ? h('em', {}, 'obligatorio') : null), x.doc ? h('small', {}, x.doc) : null)),
        hits.length > 40 ? h('p.hint', {}, `Y ${hits.length - 40} más: escribe para encontrarlos.`) : null,
        l.free && this.filter.trim() && !Object.hasOwn(at(this.json, path), this.filter.trim()) && !l.add.some((x) => x.key === this.filter.trim()) ? h('button', { type: 'button', onclick: () => this.add(path, this.filter.trim()) }, h('strong', {}, `Añadir «${this.filter.trim()}»`)) : null,
        !hits.length && !l.free ? h('p.hint', {}, 'No hay ninguno con ese nombre.') : null);
    };
    draw();
    return h('div.jfpicker', { 'data-at': 'add' }, h('div.row', {}, h('input', { type: 'search', 'data-role': 'find', value: this.filter, placeholder: l.free ? 'Buscar o escribir un nombre' : 'Buscar qué añadir', 'aria-label': 'Buscar qué añadir', oninput: (e) => { this.filter = e.target.value; draw(); }, onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } else if (e.key === 'Enter') { e.preventDefault(); out.querySelector('button')?.click(); } } }), button('', close, { ic: 'close', cls: 'ghost', title: 'Cerrar' })), out);
  }
  field(path, f) {
    const p = [...path, f.key], key = id(p), inList = typeof f.key === 'number', ro = !this.opts.apply, deep = f.now === 'object' || (f.now === 'array' && !f.vec);
    const kinds = f.types.length > 1 && !ro ? h('select.jfkind', { 'data-role': 'kind', title: 'Cómo se escribe este dato', 'aria-label': `Cómo se escribe ${clean(f.key)}`, onchange: (e) => this.kind(p, e.target.value) }, f.types.map((t) => h('option', { value: t, selected: t === f.now }, KINDS[t]))) : null;
    const tools = [kinds,
      !inList && !f.fixed && !ro ? button('', () => this.rename(p), { ic: 'pencil', cls: 'ghost', title: 'Cambiar el nombre' }) : null,
      inList && f.key > 0 && !ro ? button('', () => { this.focusOn = { key: id([...path, f.key - 1]) }; this.edit(path, (v) => { [v[f.key - 1], v[f.key]] = [v[f.key], v[f.key - 1]]; }); }, { ic: 'up', cls: 'ghost', title: 'Subir' }) : null,
      ro ? null : button('', () => this.edit(path, (v) => { if (inList) v.splice(f.key, 1); else delete v[f.key]; }), { ic: 'trash', cls: 'ghost', title: f.need ? 'Quitar (es obligatorio)' : 'Quitar' })];
    const label = inList ? `${f.key + 1}` : clean(f.key), name = h('span.jfname', { title: [f.key, f.title, f.doc].filter((x) => x !== undefined && x !== '').join('\n') }, label, f.need ? h('span.jfneed', { title: 'Obligatorio', 'aria-label': 'obligatorio' }, ' *') : null);
    if (deep) {
      const on = this.open.has(key), text = f.now === 'array' ? `${f.size} en la lista` : inList ? this.summary(at(this.json, p)) : f.size > 1 ? `${f.size} datos` : f.size ? '1 dato' : 'sin datos';
      return h('section.jfdeep', { 'data-at': key, class: on ? 'on' : '' }, h('div.jfhead', {}, h('button.jftoggle', { type: 'button', 'data-role': 'toggle', 'aria-expanded': String(on), onclick: () => { if (on) this.open.delete(key); else this.open.add(key); this.refresh(); } }, icon('chevron'), name, h('small', {}, text)), tools), on && f.doc && path.length > 1 ? h('p.hint', {}, f.doc) : null, on ? this.group(p, this.levels.get(key)) : null);
    }
    const w = f.vec ? h('div.jfvec', {}, f.vec.map((n, i) => this.number(`${label} ${i + 1}`, n, {}, (v) => this.set([...p, i], v), 'v' + i))) : this.widget(p, f, label);
    return h('div.jffield', { 'data-at': key }, name, h('div.jfwidget', {}, w, this.link(f)), h('div.jftools', {}, tools));
  }
  summary(v) { const s = !v || typeof v !== 'object' ? '' : ['name', 'identifier', 'item', 'type', 'event', 'test', 'priority'].map((k) => v[k]).find((x) => typeof x === 'string'); return s ?? ''; }
  number(label, value, f, save, role = 'main') { return h('input', { type: 'number', 'data-role': role, value, step: f.whole ? 1 : 'any', min: f.min, max: f.max, disabled: !this.opts.apply, 'aria-label': label, onchange: (e) => { const n = e.target.valueAsNumber; if (Number.isFinite(n)) save(n); else e.target.value = value; } }); }
  widget(p, f, label) {
    const off = !this.opts.apply;
    if (f.now === 'boolean') return h('input', { type: 'checkbox', 'data-role': 'main', checked: f.value, disabled: off, 'aria-label': label, onchange: (e) => this.set(p, e.target.checked) });
    if (f.now === 'null') return h('span.hint', {}, 'Vacío');
    if (f.options && f.only) { const all = f.options.includes(f.value) ? f.options : [f.value, ...f.options]; return h('select', { 'data-role': 'main', disabled: off, 'aria-label': label, onchange: (e) => this.set(p, all[e.target.selectedIndex]) }, all.map((o) => h('option', { selected: o === f.value }, String(o)))); }
    if (f.now === 'number') return this.number(label, f.value, f, (n) => this.set(p, n));
    const names = () => [...(f.locals ?? []).flatMap((l) => this.locals[l] ?? []), ...(f.options ?? []), ...f.lists.flatMap((l) => idx(l))];
    const list = f.lists.length || f.options || f.locals?.length ? h('datalist', { id: 'jf' + ++lists }) : null;
    const suggest = (q) => { const t = q.toLowerCase(), hit = []; for (const n of names()) { if (String(n).toLowerCase().includes(t)) hit.push(n); if (hit.length >= 80) break; } fillWith(list, hit.map((n) => h('option', { value: n }))); };
    const long = !list && String(f.value).length > 60, el = h(long ? 'textarea' : 'input', { 'data-role': 'main', ...(long ? { rows: 3 } : { type: 'text' }), value: f.value, spellcheck: false, disabled: off, list: list?.id, 'aria-label': label, onfocus: () => list && suggest(''), oninput: (e) => list && suggest(e.target.value), onchange: (e) => this.set(p, e.target.value), onkeydown: (e) => { if (e.key === 'Enter' && !long) e.target.blur(); } });
    return [el, list];
  }
  /** Abre lo que se nombra o, si no existe, ofrece crearlo. */
  link(f) {
    if (f.now !== 'string' || !f.value || !f.lists.length) return null;
    const own = f.lists.find((l) => isOwn(l, f.value));
    if (own) { const [pack, rel] = state.index.get(own).get(f.value); return button('Abrir', () => emit('open', { id: pack, rel }), { ic: 'link', cls: 'ghost', title: `Abrir ${rel}` }); }
    if (f.lists.some((l) => state.vanilla.get(l)?.has(f.value))) return null;
    const make = f.lists.map((l) => toCreate(l, f.value)).find(Boolean);
    return !make || !this.opts.apply || !packs().some((k) => k.kind === (make.preset.startsWith('f_rp') ? 'RP' : 'BP')) ? null : button('Crear', async (e) => { e.currentTarget.disabled = true; try { const { createPreset } = await import('./newfile.js'), r = await createPreset(make); toast(`Creado: ${r.open?.rel ?? r.written[0]}`); this.again(); } catch (x) { fail(x); this.refresh(); } }, { ic: 'plus', cls: 'ghost', title: 'No existe en el addon: crear el archivo' });
  }
  again = debounce(() => { if (!this.gone) this.refresh(); }, 600);
}
