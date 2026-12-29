/** Editor de interfaces con formularios oficiales: una lista de piezas, qué hace cada una y una vista aproximada. */
import { h, api, button, icon, add, fail, toast, listen, debounce, confirmBox, state, strictText, fillWith } from './core.js';
import { UiDesigner, LOOK, systemsOf } from './uidesigner.js';
import { designs, askAi } from './newui.js';
import { texture, textureFile } from './assets.js';
import { parseDesign, printDesign, uiOps, checkDesign, sayer, SCREENS, moduleVersions, uiVersion, TOKENS } from '../shared/ui.js';
import { FORM_KINDS, ITEMS, ALLOWED, PATTERNS, FORM_TEMPLATES, SOURCES, CUSTOM_MIN, isField, nameOf, atLeast, classic } from '../shared/uiforms.js';

const ICONS = { header: 'pencil', label: 'pencil', divider: 'line', spacer: 'fill', image: 'image', button: 'select', text: 'pencil', toggle: 'check', slider: 'line', dropdown: 'list', list: 'grid' };
const MESSAGE_NAMES = { ok: 'Al completarla', money: 'Si falta dinero', items: 'Si falta el objeto', required: 'Si falta un campo', invalid: 'Si un campo no es válido', yes: 'Respuesta afirmativa', no: 'Respuesta negativa', locked: 'Si no cumple las condiciones', wait: 'Si hay que esperar', back: 'Botón de volver', search: 'Buscar en una lista', all: 'Todas las categorías', next: 'Página siguiente', prev: 'Página anterior', page: 'Número de página', empty: 'Lista vacía' };
/** Colores del juego (§) en la vista previa. */
const COLORS = { 0: '#000000', 1: '#0000aa', 2: '#00aa00', 3: '#00aaaa', 4: '#aa0000', 5: '#aa00aa', 6: '#ffaa00', 7: '#c6c6c6', 8: '#555555', 9: '#5555ff', a: '#55ff55', b: '#55ffff', c: '#ff5555', d: '#ff55ff', e: '#ffff55', f: '#ffffff' };
function paint(text) {
  let color, bold = false;
  return text.split(/(§.)/u).filter(Boolean).map((p) => { if (/^§.$/u.test(p)) { const c = p[1].toLowerCase(); if (c === 'l') bold = true; else if (c === 'r') { color = undefined; bold = false; } else color = COLORS[c] ?? color; return null; } return h('span', { style: { color: color ?? '', fontWeight: bold ? '700' : '' } }, p); });
}

export class FormDesigner {
  constructor(host, { getText, onNote, apply, history, file }) {
    Object.assign(this, { getText, onNote, apply, history, file, readOnly: !apply, sel: null, others: [], versions: {}, say: sayer(), langs: new Map(), screen: '' });
    this.bar = h('div.tools'); this.side = h('div.side.wide'); this.list = h('div.uilayers'); this.palette = h('div.uipalette'); this.stage = h('div.stage.formstage', { tabindex: 0, 'aria-label': 'Vista aproximada' });
    host.append(h('div.particlebox.designer', {}, this.bar, h('div.particlemain', {}, h('div.uileft', {}, !this.readOnly && h('strong', {}, 'Añadir'), !this.readOnly && this.palette, h('strong', {}, 'Contenido'), this.list), this.stage, this.side)));
    host.addEventListener('keydown', (e) => this.key(e));
    this.reload = debounce(() => { if (!this.dead) { this.around().catch(() => {}); this.loadLangs().catch(() => {}); } }, 250);
    this.off = [listen('index', () => this.reload()), listen('files', () => this.reload())];
    this.refresh(); this.reload();
  }
  /** Las otras interfaces y las versiones de los módulos que pide el addon. */
  async around() {
    const l = await designs(), bp = state.project?.bp?.id;
    const text = bp ? strictText((await api('read', bp, 'manifest.json').catch(() => ({ data: new Uint8Array() }))).data) : null;
    if (this.dead) return;
    this.others = l.filter((x) => x.design && x.rel !== this.file.rel).map((x) => x.design);
    this.versions = { ...moduleVersions(text), ui: text ? uiVersion(text) : undefined };
    this.panel(); this.draw();
  }
  refresh() {
    if (this.dead) return;
    const text = this.getText();
    if (text === this.text) return;
    let d;
    try { d = parseDesign(text.replace(/^\uFEFF/, '')); } catch (e) { this.onNote(e.message); return; }
    this.onNote(''); this.text = text; this.d = d;
    if (!d.items.some((e) => e.id === this.sel)) this.sel = null;
    if (!this.item?.entries?.some((x) => x.id === this.row_)) this.row_ = null;
    this.tools(); this.panel(); this.draw();
  }
  commit(d) { const t = printDesign(d); this.apply(this.file.eol === '\r\n' ? t.replaceAll('\n', '\r\n') : t); this.refresh(); }
  run(ops) { if (this.readOnly) return false; try { this.commit(uiOps(this.d, [].concat(ops))); return true; } catch (e) { fail(e); this.panel(); return false; } }
  set(o) { return this.run({ op: 'set', id: this.sel, ...o }); }
  select(id, row = null) { this.sel = Array.isArray(id) ? id[0] : id; this.row_ = row; this.panel(); this.draw(); }
  undo() { this.history.undo(); this.refresh(); }
  redo() { this.history.redo(); this.refresh(); }
  insert(type) { const have = new Set(this.d.items.map((e) => e.id)), i = this.d.items.findIndex((e) => e.id === this.sel); if (this.run({ op: 'add', type, ...(i >= 0 ? { at: i + 1 } : {}) })) this.select(this.d.items.find((e) => !have.has(e.id)).id); }
  duplicate() { const { id, ...e } = this.item; const have = new Set(this.d.items.map((x) => x.id)); if (this.run({ op: 'add', ...structuredClone(e), at: this.d.items.findIndex((x) => x.id === id) + 1 })) this.select(this.d.items.find((x) => !have.has(x.id)).id); }
  remove() { const i = this.d.items.findIndex((e) => e.id === this.sel); if (i >= 0 && this.run({ op: 'remove', id: this.sel })) this.select(this.d.items[Math.min(i, this.d.items.length - 1)]?.id ?? null); }
  get item() { return this.d.items.find((e) => e.id === this.sel); }
  get fixed() { return this.d.kind === 'message'; } // siempre dos respuestas
  key(e) {
    const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
    if (this.play && this.stage.contains(e.target) && /^arrow(up|down|left|right)$/.test(k)) { e.preventDefault(); const l = [...this.stage.querySelectorAll('button:not(:disabled)')], i = l.indexOf(document.activeElement); l[Math.max(0, Math.min(l.length - 1, i < 0 ? 0 : i + (/up|left/.test(k) ? -1 : 1)))]?.focus(); return; }
    if (this.readOnly || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const f = c ? { z: () => (e.shiftKey ? this.redo() : this.undo()), y: () => this.redo(), d: () => this.item && !this.fixed && this.duplicate() }[k] : e.altKey && this.sel ? { arrowup: () => this.run({ op: 'order', id: this.sel, to: 'up' }), arrowdown: () => this.run({ op: 'order', id: this.sel, to: 'down' }) }[k] : k === 'delete' && this.sel && !this.fixed ? () => this.remove() : null;
    if (f) { e.preventDefault(); e.stopPropagation(); f(); }
  }

  // ---------- Vista aproximada ----------
  pic(path, size) { const c = h('canvas', { width: 16, height: 16, style: { width: size + 'px' } }); if (path) texture(path).then((i) => { if (!i) return; c.width = i.width; c.height = i.width; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(i.data), i.width, i.height), 0, 0); }).catch(() => {}); return c; }
  draw() {
    if (!this.d || this.dead) return;
    const d = this.d, rich = (t) => paint(this.say(t)), part = (e) => {
      const at = { 'aria-current': String(e.id === this.sel), onclick: (x) => { x.stopPropagation(); if (this.play && e.type === 'button') this.act(e.action); else this.select(e.id); } }, no = this.locked && e.need && h('small.freason', {}, e.reason || d.messages.locked);
      if (this.locked && e.need && e.fail === 'hide') return h('div.fpart.fhidden', at, h('small', {}, `${nameOf(e)}: no se ve`));
      if (e.type === 'list') return this.listPart(e, at, no);
      if (e.type === 'header') return h('h3.fpart', at, rich(e.text)); if (e.type === 'label') return h('p.fpart', at, rich(e.text)); if (e.type === 'divider') return h('div.fpart.fline', at, h('hr')); if (e.type === 'spacer') return h('div.fpart.fspace', at);
      if (e.type === 'image') return h('div.fpart', at, this.pic(e.texture, Math.round(3 * e.width)));
      if (e.type === 'button') return h('button.fpart.fbtn', { type: 'button', class: no ? 'off' : '', ...at }, e.icon && this.pic(e.icon, 28), h('span', {}, rich(e.text), no && [h('br'), no]));
      const label = h('span', {}, rich(e.label), e.required && h('em', {}, ' *'));
      if (e.type === 'text') return h('div.fpart.ffield', at, label, h('div.fbox', {}, e.value || h('i', {}, e.placeholder)));
      if (e.type === 'toggle') return h('div.fpart.ffield.frow', at, label, h('b.fswitch', { class: e.value ? 'on' : '' }));
      if (e.type === 'slider') return h('div.fpart.ffield', at, h('span', {}, rich(e.label), `: ${e.value}`), h('div.fslider', {}, h('b', { style: { left: ((e.value - e.min) / (e.max - e.min)) * 100 + '%' } })));
      return h('div.fpart.ffield', at, label, h('div.fbox.fdrop', {}, e.options[e.value]));
    };
    const top = this.stage.querySelector('.fbody')?.scrollTop ?? 0;
    const s = SCREENS[this.screen], z = s ? Math.min(1.5, (this.stage.clientWidth - 40) / (s[1] * 1.5) * 1.5, (this.stage.clientHeight - 60) / (s[2] * 1.5) * 1.5) / 1.5 : 1, frame = (w) => (s ? h('div.fscreen', { style: { width: s[1] * 1.5 + 'px', height: s[2] * 1.5 + 'px', zoom: z, padding: `${s[4] * 1.5}px ${s[3] * 1.5}px` } }, w) : w);
    fillWith(this.stage, frame(h('div.fwin', { class: 'k-' + d.kind, onclick: () => this.select(null) }, h('header', {}, h('span', {}, rich(d.title)), d.kind !== 'message' && h('b', {}, '×')), h('div.fbody', {}, d.kind === 'message' && h('p.fpart', {}, rich(d.body)), d.items.map(part), d.kind === 'form' && h('button.fpart.fbtn.fsend', { type: 'button', onclick: (e) => { e.stopPropagation(); if (this.play) this.act(d.submit); } }, rich(d.send))))), h('p.hint', {}, 'Vista orientativa: el aspecto y el tamaño los decide Minecraft.'));
    this.stage.querySelector('.fbody').scrollTop = top;
  }
  /** Una lista larga: buscador, categorías, la primera página y los botones para pasar. */
  listPart(e, at, no) {
    const m = this.d.messages, all = e.entries ?? (e.source === 'players' ? ['Alex', 'Steve', 'Luna'].map((text) => ({ text })) : e.source === 'missions' ? [{ text: 'Primeros pasos\n0 / 3' }, { text: 'Leñador\nDisponibles' }] : [{ text: 'Fila de tu script' }]), rich = (t) => paint(this.say(t)), cats = [...new Set(all.map((x) => x.category).filter(Boolean))], pages = Math.ceil(all.length / e.per);
    if (this.at_?.id !== e.id || this.at_.page >= pages) this.at_ = { id: e.id, page: 0 };
    const turn = (by) => (x) => { x.stopPropagation(); this.at_.page += by; this.draw(); }, page = this.at_.page;
    return h('div.fpart.flist', at, no, pages > 1 && (e.search || cats.length > 1) && h('div.fbox', {}, `${m.search}${cats.length > 1 ? ' · ' + cats.join(', ') : ''}`), !all.length && h('p', {}, m.empty),
      all.slice(page * e.per, (page + 1) * e.per).map((x) => { const off = this.locked && x.need, pick = (y) => { y.stopPropagation(); if (this.play) this.act(x.action ?? e.action ?? { type: 'close' }); else this.select(e.id, x.id); }; return h('button.fbtn', { type: 'button', class: off ? 'off' : '', 'aria-current': String(e.id === this.sel && !!x.id && x.id === this.row_), onclick: pick }, x.icon && this.pic(x.icon, 24), h('span', {}, rich(x.text), off && [h('br'), h('small.freason', {}, x.reason || m.locked)])); }),
      pages > 1 && h('div.fpages', {}, h('button.fbtn', { type: 'button', disabled: !page, onclick: turn(-1) }, m.prev), h('span', {}, m.page.replace('{page}', page + 1).replace('{pages}', pages)), h('button.fbtn', { type: 'button', disabled: page + 1 >= pages, onclick: turn(1) }, m.next)));
  }
  act(a) { UiDesigner.prototype.act.call(this, { action: a }); }

  // ---------- Paneles ----------
  tools() {
    const off = this.readOnly;
    fillWith(this.palette, this.fixed ? h('p.hint', {}, 'Una pregunta tiene siempre dos respuestas.') : ALLOWED[this.d.kind].map((t) => h('button', { type: 'button', onclick: () => this.insert(t) }, icon(ICONS[t], 20), h('span', {}, ITEMS[t]))));
    this.bar.replaceChildren();
    add(this.bar, h('strong', {}, FORM_KINDS[this.d.kind]), h('select', { 'aria-label': 'Pantalla', title: 'Tamaño de pantalla con el que se ve', onchange: (e) => { this.screen = e.target.value; this.draw(); } }, h('option', { value: '' }, 'Sin pantalla'), Object.entries(SCREENS).map(([k, [l]]) => h('option', { value: k, selected: k === this.screen }, l))), button('Probar', () => { this.play = !this.play; this.tools(); if (this.play) this.stage.focus(); }, { ic: this.play ? 'stop' : 'play', 'aria-pressed': String(!!this.play), title: 'Al pulsar un botón dice qué haría. Con las flechas se pasa de uno a otro, como con un mando' }), button('Bloqueado', () => { this.locked = !this.locked; this.tools(); this.draw(); }, { ic: 'lock', 'aria-pressed': String(!!this.locked), title: 'Ver la interfaz como la ve quien no cumple las condiciones' }), ...this.looks(), h('span.sep'),
      !off && button('', () => this.undo(), { ic: 'undo', title: 'Deshacer (Ctrl+Z)' }), !off && button('', () => this.redo(), { ic: 'redo', title: 'Rehacer (Ctrl+Y)' }), !off && button('Asistente', askAi, { ic: 'spark', title: 'Pedir cambios al asistente' }));
  }
  row(e, i) {
    const drag = !this.readOnly && !this.fixed;
    return h('div.uilayer', { 'aria-current': String(e.id === this.sel), draggable: drag, ondragstart: (x) => { this.moving = e.id; x.dataTransfer.effectAllowed = 'move'; x.dataTransfer.setData('text/plain', e.id); }, ondragover: (x) => { if (this.moving) x.preventDefault(); }, ondrop: (x) => { x.preventDefault(); const id = this.moving; this.moving = null; if (id && id !== e.id) this.run({ op: 'order', id, to: i }); }, ondragend: () => { this.moving = null; } },
      h('button', { type: 'button', title: nameOf(e), onclick: () => this.select(e.id) }, icon(ICONS[e.type], 14), h('span', {}, nameOf(e))),
      !this.readOnly && i > 0 && button('', () => this.run({ op: 'order', id: e.id, to: 'up' }), { ic: 'up', cls: 'ghost small', title: 'Subir (Alt+↑)' }));
  }
  panel() {
    if (!this.d || this.dead) return;
    fillWith(this.list, this.d.items.map((e, i) => this.row(e, i)));
    const S = this.side, top = S.scrollTop, focus = S.contains(document.activeElement) ? document.activeElement.dataset.k : null;
    S.replaceChildren();
    const x = this.row_ && this.item?.entries?.find((r) => r.id === this.row_);
    if (x) this.entryPanel(this.item, x); else if (this.item) this.itemPanel(this.item); else this.screenPanel();
    S.scrollTop = top;
    if (focus) S.querySelector(`[data-k="${CSS.escape(focus)}"]`)?.focus();
  }
  dataButtons(text, save) { return !this.readOnly && h('div.uitokens', {}, h('span.hint', {}, 'Añadir dato:'), TOKENS.map(([t, l]) => h('button', { type: 'button', title: `{${t}}`, onclick: () => save(text + `{${t}}`) }, l))); }
  itemPanel(e) {
    const S = this.side, set = (o) => this.set(o), limit = (k, label) => h('label.field', {}, label, h('input', { type: 'number', value: e[k] ?? '', step: 'any', disabled: this.readOnly, data: { k: label }, onchange: (x) => set({ [k]: x.target.value === '' ? null : +x.target.value }) }));
    add(S, h('div.row', {}, icon(ICONS[e.type]), h('strong.grow', {}, ITEMS[e.type]), !this.readOnly && !this.fixed && button('', () => this.duplicate(), { ic: 'copy', cls: 'ghost small', title: 'Duplicar (Ctrl+D)' }), !this.readOnly && !this.fixed && button('', () => this.remove(), { ic: 'trash', cls: 'ghost small', title: 'Eliminar (Supr)' })));
    if (e.text !== undefined) add(S, this.input('Texto', e.text, (v) => set({ text: v }), { area: 3 }), this.dataButtons(e.text, (v) => set({ text: v })));
    if (e.type === 'image') add(S, this.image('Imagen', e.texture, (v) => set({ texture: v })), this.num('Ancho (% de la ventana)', e.width, (v) => set({ width: v }), { min: 5, max: 100 }));
    if (e.type === 'button') add(S, e.icon !== undefined && this.image('Icono', e.icon, (v) => set({ icon: v })), this.fold('act', '¿Qué hace al pulsarlo?', true, this.action(e.action, (a) => set({ action: a })), e.keep !== undefined && !['close', 'open', 'back', 'info'].includes(e.action.type) && this.check('Mantener la interfaz abierta', e.keep, (v) => set({ keep: v })), e.confirm !== undefined && e.action.type !== 'close' && this.input('Preguntar antes', e.confirm, (v) => set({ confirm: v }), { placeholder: '¿Seguro?', hint: 'Déjalo vacío para no preguntar.' })));
    if (e.type === 'list') this.listPanel(e, set);
    if (isField(e)) add(S, this.input('Etiqueta', e.label, (v) => set({ label: v })), this.input('Identificador', e.id, (v) => { const id = v.trim().toLowerCase(); if (id !== e.id && this.set({ rename: id })) this.select(id); }, { hint: `Su respuesta se usa como {field:${e.id}}` }));
    if (e.type === 'text') add(S, this.input('Texto de ayuda', e.placeholder, (v) => set({ placeholder: v })), this.input('Valor inicial', e.value, (v) => set({ value: v })), this.fold('rules', 'Comprobar lo que escribe', true, this.check('Obligatorio', e.required, (v) => set({ required: v })), this.pick('Qué se admite', e.pattern, Object.entries(PATTERNS), (v) => set({ pattern: v })), h('div.uixy', {}, limit('min', e.pattern === 'number' ? 'Número mínimo' : 'Letras mínimas'), limit('max', e.pattern === 'number' ? 'Número máximo' : 'Letras máximas'))));
    if (e.type === 'toggle') add(S, this.check('Activado al empezar', e.value, (v) => set({ value: v })));
    if (e.type === 'slider') add(S, h('div.uixy', {}, this.num('Mínimo', e.min, (v) => set({ min: v })), this.num('Máximo', e.max, (v) => set({ max: v })), this.num('Salto', e.step, (v) => set({ step: v }), { step: 'any' }), this.num('Inicial', e.value, (v) => set({ value: v }), { step: 'any' })));
    if (e.type === 'dropdown') add(S, this.input('Opciones, una por línea', e.options.join('\n'), (v) => set({ options: v.split('\n') }), { area: 4 }), this.pick('Inicial', String(e.value), e.options.map((o, i) => [String(i), o]), (v) => set({ value: +v })));
    if ((isField(e) || e.type === 'button') && this.d.kind !== 'menu' && !this.fixed) add(S, this.input('Ayuda', e.help ?? '', (v) => set({ help: v }), { hint: 'Una explicación corta que sale junto a la pieza.' }));
    if (this.d.kind !== 'form') add(S, this.gate(e, set, { wait: e.type === 'button', hide: !this.fixed, title: e.type === 'button' || isField(e) ? '¿Cuándo se puede usar?' : '¿Cuándo se ve?' }));
    this.review(e.id);
  }
  /** De dónde salen las filas de una lista y cómo se reparten. */
  listPanel(e, set) {
    const S = this.side, ns = this.d.id;
    add(S, this.pick('¿Qué enseña?', e.source, Object.entries(SOURCES), (v) => set({ source: v })), this.num('Filas por página', e.per, (v) => set({ per: v }), { min: 1, max: 20 }), this.check('Con buscador si hay varias páginas', e.search, (v) => set({ search: v })));
    if (e.source === 'players') add(S, this.check('Incluir a quien mira', e.self, (v) => set({ self: v })), this.fold('act', '¿Qué hace al elegir uno?', true, this.action(e.action, (a) => set({ action: a })), h('p.hint', {}, 'En los comandos y en las interfaces que se abran, {target} es el jugador elegido.'), this.check('Mantener la interfaz abierta', e.keep, (v) => set({ keep: v }))));
    if (e.source === 'missions') add(S, h('p.hint', {}, 'Enseña las misiones del sistema de juego «Misiones» y deja empezarlas y entregarlas.'));
    if (e.source === 'script') add(S, h('p.hint', {}, 'Desde tu script:'), h('code.uicode', {}, `ui.rows("${ns}", "${e.id}", (player) => [{ id: "a", text: "Una fila" }]);\nui.on("${ns}", "${e.id}", (player, data) => { data.entry });`));
    if (!e.entries) return;
    const run = (o) => this.run({ op: 'entry', list: e.id, ...o });
    add(S, h('div.row', {}, h('strong.grow', {}, `${e.entries.length} filas`), !this.readOnly && button('Añadir fila', () => { const have = new Set(e.entries.map((x) => x.id)); if (run({ text: 'Fila', category: e.entries.at(-1)?.category ?? '' })) this.select(e.id, this.item.entries.find((x) => !have.has(x.id)).id); }, { ic: 'plus', cls: 'small' })),
      h('div.uilayers.rows', {}, e.entries.map((x, i) => h('div.uilayer', {}, h('button', { type: 'button', title: nameOf(x), onclick: () => this.select(e.id, x.id) }, icon(x.need ? 'lock' : 'select', 14), h('span', {}, nameOf(x)), x.category && h('small', {}, x.category)), !this.readOnly && i > 0 && button('', () => run({ id: x.id, at: i - 1 }), { ic: 'up', cls: 'ghost small', title: 'Subir' })))));
  }
  /** Una fila de una lista: lo mismo que un botón, con su categoría. */
  entryPanel(e, x) {
    const S = this.side, set = (o) => this.run({ op: 'entry', list: e.id, id: x.id, ...o }), cats = [...new Set(e.entries.map((y) => y.category).filter(Boolean))];
    add(S, h('div.row', {}, button('', () => this.select(e.id), { ic: 'back', cls: 'ghost small', title: 'Volver a la lista' }), h('strong.grow', {}, 'Fila'), !this.readOnly && button('', () => { const { id, ...o } = x, have = new Set(e.entries.map((y) => y.id)); if (this.run({ op: 'entry', list: e.id, at: e.entries.indexOf(x) + 1, ...structuredClone(o) })) this.select(e.id, this.item.entries.find((y) => !have.has(y.id)).id); }, { ic: 'copy', cls: 'ghost small', title: 'Duplicar' }), !this.readOnly && button('', () => { if (set({ remove: true })) this.select(e.id); }, { ic: 'trash', cls: 'ghost small', title: 'Eliminar' })),
      this.input('Texto', x.text, (v) => set({ text: v }), { area: 3 }), this.dataButtons(x.text, (v) => set({ text: v })), this.input('Categoría', x.category, (v) => set({ category: v }), { list: 'uicats' }), h('datalist#uicats', {}, cats.map((c) => h('option', { value: c }))), this.image('Icono', x.icon, (v) => set({ icon: v })),
      this.fold('act', '¿Qué hace al pulsarlo?', true, this.action(x.action, (a) => set({ action: a })), !['close', 'open', 'back', 'info'].includes(x.action.type) && this.check('Mantener la interfaz abierta', x.keep, (v) => set({ keep: v })), x.action.type !== 'close' && this.input('Preguntar antes', x.confirm, (v) => set({ confirm: v }), { placeholder: '¿Seguro?', hint: 'Déjalo vacío para no preguntar.' })), this.gate(x, set, { wait: true }));
    this.review(e.id);
  }
  screenPanel() {
    const d = this.d, S = this.side, set = (o) => this.run({ op: 'screen', ...o }), lines = (v) => v.split(/[\n,]/).map((x) => x.trim()).filter(Boolean), open = (o) => set({ open: { ...d.open, ...o } });
    add(S, h('strong', {}, FORM_KINDS[d.kind]), this.input('Título', d.title, (v) => set({ title: v.trim() || d.id })), d.kind === 'message' && [this.input('Pregunta', d.body, (v) => set({ body: v }), { area: 3 }), this.dataButtons(d.body, (v) => set({ body: v }))],
      d.kind === 'form' && [this.input('Texto del botón de enviar', d.send, (v) => set({ send: v || 'Enviar' })), this.fold('sub', '¿Qué hace al enviarlo?', true, this.action(d.submit, (a) => set({ submit: a })))]);
    add(S, this.fold('open', '¿Cómo se abre?', true, this.input('Al usar estos objetos', d.open.items.join('\n'), (v) => open({ items: lines(v) }), { area: 2, placeholder: 'minecraft:compass' }), this.input('Al tocar estas criaturas', d.open.entities.join('\n'), (v) => open({ entities: lines(v) }), { area: 2, placeholder: 'minecraft:villager_v2' }), this.input('Al tocar estos bloques', d.open.blocks.join('\n'), (v) => open({ blocks: lines(v) }), { area: 2, placeholder: 'minecraft:lectern' }),
      this.check(`Con el comando /${d.ns}:${d.id}`, d.open.command, (v) => open({ command: v }), 'Lo puede usar cualquier jugador, sin activar los trucos')));
    add(S, this.gate(d, (o) => set(o), { hide: false, title: '¿Quién puede abrirla?' }));
    if (!this.readOnly) add(S, this.family());
    add(S, this.fold('how', 'Para probarla en el juego', false, h('p.hint', {}, 'Guarda, entra en un mundo con el addon y los trucos activados, y escribe:'), h('code.uicode', {}, `/scriptevent ${d.ns}:${d.id}`), h('p.hint', {}, 'Desde tus scripts:'), h('code.uicode', {}, `import { ui } from "./funis_ui.js";\nui.open(player, "${d.id}");`)));
    add(S, this.fold('msg', 'Mensajes', false, Object.entries(MESSAGE_NAMES).filter(([k]) => d.items.some((e) => e.type === 'list') || !['search', 'all', 'next', 'prev', 'page', 'empty'].includes(k)).map(([k, l]) => this.input(l, d.messages[k], (v) => set({ messages: { ...d.messages, [k]: v } })))));
    if (!this.readOnly) add(S, this.fold('tpl', 'Empezar desde otra plantilla', false, h('div.uialign', {}, Object.entries(FORM_TEMPLATES).map(([k, t]) => button(t.label, async () => { if (!d.items.length || await confirmBox('Cambiar de plantilla', 'Se sustituye todo lo que hay en esta interfaz. Puedes deshacerlo.', 'Sustituir')) this.run({ op: 'template', name: k }); }, { cls: 'small', title: t.desc })))));
    this.review();
    add(S, h('p.hint', {}, 'Usa los formularios oficiales de Minecraft, así que no depende del JSON UI.'));
  }
  /** Panel en vivo o formularios clásicos, según lo que admita el addon. */
  family() {
    const live = this.d.target === 'custom-form', can = this.versions.ui ? atLeast(this.versions.ui, CUSTOM_MIN) : true;
    return this.fold('family', live ? 'Tipo: panel en vivo' : 'Tipo: formularios clásicos', false, h('p.hint', {}, live ? 'Los datos, las condiciones y las listas cambian mientras está abierta.' : 'Lo que enseña se actualiza cada vez que se vuelve a abrir.'), !live && !can && h('p.hint', {}, `Los paneles en vivo necesitan @minecraft/server-ui ${CUSTOM_MIN}: el addon usa la ${this.versions.ui}.`),
      (live ? classic(this.d) : true) ? button(live ? 'Pasar a formularios clásicos' : 'Pasar a panel en vivo', () => this.run({ op: 'target', to: live ? 'forms' : 'custom-form' }), { ic: 'swap', disabled: !live && !can }) : h('p.hint', {}, 'Con campos y varios botones no hay equivalente en los formularios clásicos.'));
  }
  review(id) {
    const all = checkDesign(this.d, { texture: (t) => !!textureFile(t), screens: [...this.others, this.d].map((x) => ({ id: x.id, kind: x.kind })), systems: systemsOf(), ...this.versions }), l = id ? all.filter((p) => p.id === id) : all;
    if (id && !l.length) return;
    add(this.side, h('strong', {}, 'Revisión'), l.length ? h('ul.uireview', {}, l.map((p) => h('li', {}, p.id && !id ? h('button.link', { type: 'button', onclick: () => this.select(p.id) }, p.message) : p.message))) : h('p.hint', {}, 'No se encontró ningún problema.'));
  }
  dispose() { this.dead = true; this.off.forEach((f) => f()); }
}
// Los controles sueltos son los mismos que los del diseñador libre
Object.assign(FormDesigner.prototype, LOOK);
for (const k of ['input', 'num', 'pick', 'check', 'fold', 'image', 'action', 'money', 'gate']) FormDesigner.prototype[k] = UiDesigner.prototype[k];
