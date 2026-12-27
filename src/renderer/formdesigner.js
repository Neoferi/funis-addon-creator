/** Editor de interfaces con formularios oficiales: una lista de piezas, qué hace cada una y una vista aproximada. */
import { h, api, button, icon, add, fail, toast, listen, debounce, confirmBox, state, strictText, fillWith } from './core.js';
import { UiDesigner } from './uidesigner.js';
import { designs, askAi } from './newui.js';
import { texture, textureFile } from './assets.js';
import { parseDesign, printDesign, uiOps, checkDesign, fillSample, moduleVersions, TOKENS } from '../shared/ui.js';
import { FORM_KINDS, ITEMS, ALLOWED, PATTERNS, FORM_TEMPLATES, isField, nameOf } from '../shared/uiforms.js';

const ICONS = { header: 'pencil', label: 'pencil', divider: 'line', spacer: 'fill', image: 'image', button: 'select', text: 'pencil', toggle: 'check', slider: 'line', dropdown: 'list' };
const MESSAGE_NAMES = { ok: 'Al completarla', money: 'Si falta dinero', items: 'Si falta el objeto', required: 'Si falta un campo', invalid: 'Si un campo no es válido', yes: 'Respuesta afirmativa', no: 'Respuesta negativa' };
/** Colores del juego (§) en la vista previa. */
const COLORS = { 0: '#000000', 1: '#0000aa', 2: '#00aa00', 3: '#00aaaa', 4: '#aa0000', 5: '#aa00aa', 6: '#ffaa00', 7: '#c6c6c6', 8: '#555555', 9: '#5555ff', a: '#55ff55', b: '#55ffff', c: '#ff5555', d: '#ff55ff', e: '#ffff55', f: '#ffffff' };
function rich(text) {
  let color, bold = false;
  return fillSample(text).split(/(§.)/u).filter(Boolean).map((p) => { if (/^§.$/u.test(p)) { const c = p[1].toLowerCase(); if (c === 'l') bold = true; else if (c === 'r') { color = undefined; bold = false; } else color = COLORS[c] ?? color; return null; } return h('span', { style: { color: color ?? '', fontWeight: bold ? '700' : '' } }, p); });
}

export class FormDesigner {
  constructor(host, { getText, onNote, apply, history, file }) {
    Object.assign(this, { getText, onNote, apply, history, file, readOnly: !apply, sel: null, others: [], versions: {} });
    this.bar = h('div.tools'); this.side = h('div.side.wide'); this.list = h('div.uilayers'); this.palette = h('div.uipalette'); this.stage = h('div.stage.formstage', { tabindex: 0, 'aria-label': 'Vista aproximada' });
    host.append(h('div.particlebox.designer', {}, this.bar, h('div.particlemain', {}, h('div.uileft', {}, !this.readOnly && h('strong', {}, 'Añadir'), !this.readOnly && this.palette, h('strong', {}, 'Contenido'), this.list), this.stage, this.side)));
    host.addEventListener('keydown', (e) => this.key(e));
    this.reload = debounce(() => { if (!this.dead) this.around().catch(() => {}); }, 250);
    this.off = [listen('index', () => this.reload()), listen('files', () => this.reload())];
    this.refresh(); this.reload();
  }
  /** Las otras interfaces y las versiones de los módulos que pide el addon. */
  async around() {
    const l = await designs(), bp = state.project?.bp?.id;
    const text = bp ? strictText((await api('read', bp, 'manifest.json').catch(() => ({ data: new Uint8Array() }))).data) : null;
    if (this.dead) return;
    this.others = l.filter((x) => x.design && x.rel !== this.file.rel).map((x) => x.design);
    this.versions = moduleVersions(text);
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
    this.tools(); this.panel(); this.draw();
  }
  commit(d) { const t = printDesign(d); this.apply(this.file.eol === '\r\n' ? t.replaceAll('\n', '\r\n') : t); this.refresh(); }
  run(ops) { if (this.readOnly) return false; try { this.commit(uiOps(this.d, [].concat(ops))); return true; } catch (e) { fail(e); this.panel(); return false; } }
  set(o) { return this.run({ op: 'set', id: this.sel, ...o }); }
  select(id) { this.sel = Array.isArray(id) ? id[0] : id; this.panel(); this.draw(); }
  undo() { this.history.undo(); this.refresh(); }
  redo() { this.history.redo(); this.refresh(); }
  insert(type) { const have = new Set(this.d.items.map((e) => e.id)), i = this.d.items.findIndex((e) => e.id === this.sel); if (this.run({ op: 'add', type, ...(i >= 0 ? { at: i + 1 } : {}) })) this.select(this.d.items.find((e) => !have.has(e.id)).id); }
  duplicate() { const { id, ...e } = this.item; const have = new Set(this.d.items.map((x) => x.id)); if (this.run({ op: 'add', ...structuredClone(e), at: this.d.items.findIndex((x) => x.id === id) + 1 })) this.select(this.d.items.find((x) => !have.has(x.id)).id); }
  remove() { const i = this.d.items.findIndex((e) => e.id === this.sel); if (i >= 0 && this.run({ op: 'remove', id: this.sel })) this.select(this.d.items[Math.min(i, this.d.items.length - 1)]?.id ?? null); }
  get item() { return this.d.items.find((e) => e.id === this.sel); }
  get fixed() { return this.d.kind === 'message'; } // siempre dos respuestas
  key(e) {
    if (this.readOnly || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
    const f = c ? { z: () => (e.shiftKey ? this.redo() : this.undo()), y: () => this.redo(), d: () => this.item && !this.fixed && this.duplicate() }[k] : e.altKey && this.sel ? { arrowup: () => this.run({ op: 'order', id: this.sel, to: 'up' }), arrowdown: () => this.run({ op: 'order', id: this.sel, to: 'down' }) }[k] : k === 'delete' && this.sel && !this.fixed ? () => this.remove() : null;
    if (f) { e.preventDefault(); e.stopPropagation(); f(); }
  }

  // ---------- Vista aproximada ----------
  pic(path, size) { const c = h('canvas', { width: 16, height: 16, style: { width: size + 'px' } }); if (path) texture(path).then((i) => { if (!i) return; c.width = i.width; c.height = i.width; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(i.data), i.width, i.height), 0, 0); }).catch(() => {}); return c; }
  draw() {
    if (!this.d || this.dead) return;
    const d = this.d, part = (e) => {
      const at = { 'aria-current': String(e.id === this.sel), onclick: (x) => { x.stopPropagation(); if (this.play && e.type === 'button') this.act(e.action); else this.select(e.id); } };
      if (e.type === 'header') return h('h3.fpart', at, rich(e.text)); if (e.type === 'label') return h('p.fpart', at, rich(e.text)); if (e.type === 'divider') return h('div.fpart.fline', at, h('hr')); if (e.type === 'spacer') return h('div.fpart.fspace', at);
      if (e.type === 'image') return h('div.fpart', at, this.pic(e.texture, Math.min(220, e.width)));
      if (e.type === 'button') return h('button.fpart.fbtn', { type: 'button', ...at }, e.icon && this.pic(e.icon, 28), h('span', {}, rich(e.text)));
      const label = h('span', {}, rich(e.label), e.required && h('em', {}, ' *'));
      if (e.type === 'text') return h('div.fpart.ffield', at, label, h('div.fbox', {}, e.value || h('i', {}, e.placeholder)));
      if (e.type === 'toggle') return h('div.fpart.ffield.frow', at, label, h('b.fswitch', { class: e.value ? 'on' : '' }));
      if (e.type === 'slider') return h('div.fpart.ffield', at, h('span', {}, rich(e.label), `: ${e.value}`), h('div.fslider', {}, h('b', { style: { left: ((e.value - e.min) / (e.max - e.min)) * 100 + '%' } })));
      return h('div.fpart.ffield', at, label, h('div.fbox.fdrop', {}, e.options[e.value]));
    };
    const top = this.stage.querySelector('.fbody')?.scrollTop ?? 0;
    fillWith(this.stage, h('div.fwin', { class: d.kind, onclick: () => this.select(null) }, h('header', {}, h('span', {}, rich(d.title)), d.kind !== 'message' && h('b', {}, '×')), h('div.fbody', {}, d.kind === 'message' && h('p.fpart', {}, rich(d.body)), d.items.map(part), d.kind === 'form' && h('button.fpart.fbtn.fsend', { type: 'button', onclick: (e) => { e.stopPropagation(); if (this.play) this.act(d.submit); } }, d.send))), h('p.hint', {}, 'Vista aproximada: el aspecto y el tamaño los decide el juego.'));
    this.stage.querySelector('.fbody').scrollTop = top;
  }
  act(a) { UiDesigner.prototype.act.call(this, { action: a }); }

  // ---------- Paneles ----------
  tools() {
    const off = this.readOnly;
    fillWith(this.palette, this.fixed ? h('p.hint', {}, 'Una pregunta tiene siempre dos respuestas.') : ALLOWED[this.d.kind].map((t) => h('button', { type: 'button', onclick: () => this.insert(t) }, icon(ICONS[t], 20), h('span', {}, ITEMS[t]))));
    this.bar.replaceChildren();
    add(this.bar, h('strong', {}, FORM_KINDS[this.d.kind]), button('Probar', () => { this.play = !this.play; this.tools(); }, { ic: this.play ? 'stop' : 'play', 'aria-pressed': String(!!this.play), title: 'Al pulsar un botón dice qué haría' }), h('span.sep'),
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
    if (this.item) this.itemPanel(this.item); else this.screenPanel();
    S.scrollTop = top;
    if (focus) S.querySelector(`[data-k="${CSS.escape(focus)}"]`)?.focus();
  }
  dataButtons(text, save) { return !this.readOnly && h('div.uitokens', {}, h('span.hint', {}, 'Añadir dato:'), TOKENS.map(([t, l]) => h('button', { type: 'button', title: `{${t}}`, onclick: () => save(text + `{${t}}`) }, l))); }
  itemPanel(e) {
    const S = this.side, set = (o) => this.set(o), limit = (k, label) => h('label.field', {}, label, h('input', { type: 'number', value: e[k] ?? '', step: 'any', disabled: this.readOnly, data: { k: label }, onchange: (x) => set({ [k]: x.target.value === '' ? null : +x.target.value }) }));
    add(S, h('div.row', {}, icon(ICONS[e.type]), h('strong.grow', {}, ITEMS[e.type]), !this.readOnly && !this.fixed && button('', () => this.duplicate(), { ic: 'copy', cls: 'ghost small', title: 'Duplicar (Ctrl+D)' }), !this.readOnly && !this.fixed && button('', () => this.remove(), { ic: 'trash', cls: 'ghost small', title: 'Eliminar (Supr)' })));
    if (e.text !== undefined) add(S, this.input('Texto', e.text, (v) => set({ text: v }), { area: 3 }), this.dataButtons(e.text, (v) => set({ text: v })));
    if (e.type === 'image') add(S, this.image('Imagen', e.texture, (v) => set({ texture: v })), this.num('Ancho', e.width, (v) => set({ width: v }), { min: 8, max: 400 }));
    if (e.type === 'button') add(S, e.icon !== undefined && this.image('Icono', e.icon, (v) => set({ icon: v })), this.fold('act', '¿Qué hace al pulsarlo?', true, this.action(e.action, (a) => set({ action: a })), e.keep !== undefined && !['close', 'open'].includes(e.action.type) && this.check('Mantener la interfaz abierta', e.keep, (v) => set({ keep: v })), e.confirm !== undefined && e.action.type !== 'close' && this.input('Preguntar antes', e.confirm, (v) => set({ confirm: v }), { placeholder: '¿Seguro?', hint: 'Déjalo vacío para no preguntar.' })));
    if (isField(e)) add(S, this.input('Etiqueta', e.label, (v) => set({ label: v })), this.input('Identificador', e.id, (v) => { const id = v.trim().toLowerCase(); if (id !== e.id && this.set({ rename: id })) this.select(id); }, { hint: `Su respuesta se usa como {field:${e.id}}` }));
    if (e.type === 'text') add(S, this.input('Texto de ayuda', e.placeholder, (v) => set({ placeholder: v })), this.input('Valor inicial', e.value, (v) => set({ value: v })), this.fold('rules', 'Comprobar lo que escribe', true, this.check('Obligatorio', e.required, (v) => set({ required: v })), this.pick('Qué se admite', e.pattern, Object.entries(PATTERNS), (v) => set({ pattern: v })), h('div.uixy', {}, limit('min', e.pattern === 'number' ? 'Número mínimo' : 'Letras mínimas'), limit('max', e.pattern === 'number' ? 'Número máximo' : 'Letras máximas'))));
    if (e.type === 'toggle') add(S, this.check('Activado al empezar', e.value, (v) => set({ value: v })));
    if (e.type === 'slider') add(S, h('div.uixy', {}, this.num('Mínimo', e.min, (v) => set({ min: v })), this.num('Máximo', e.max, (v) => set({ max: v })), this.num('Salto', e.step, (v) => set({ step: v }), { step: 'any' }), this.num('Inicial', e.value, (v) => set({ value: v }), { step: 'any' })));
    if (e.type === 'dropdown') add(S, this.input('Opciones, una por línea', e.options.join('\n'), (v) => set({ options: v.split('\n') }), { area: 4 }), this.pick('Inicial', String(e.value), e.options.map((o, i) => [String(i), o]), (v) => set({ value: +v })));
    this.review(e.id);
  }
  screenPanel() {
    const d = this.d, S = this.side, set = (o) => this.run({ op: 'screen', ...o }), lines = (v) => v.split(/[\n,]/).map((x) => x.trim()).filter(Boolean), open = (o) => set({ open: { ...d.open, ...o } });
    add(S, h('strong', {}, FORM_KINDS[d.kind]), this.input('Título', d.title, (v) => set({ title: v.trim() || d.id })), d.kind === 'message' && [this.input('Pregunta', d.body, (v) => set({ body: v }), { area: 3 }), this.dataButtons(d.body, (v) => set({ body: v }))],
      d.kind === 'form' && [this.input('Texto del botón de enviar', d.send, (v) => set({ send: v || 'Enviar' })), this.fold('sub', '¿Qué hace al enviarlo?', true, this.action(d.submit, (a) => set({ submit: a })))]);
    add(S, this.fold('open', '¿Cómo se abre?', true, this.input('Al usar estos objetos', d.open.items.join('\n'), (v) => open({ items: lines(v) }), { area: 2, placeholder: 'minecraft:compass' }), this.input('Al tocar estas criaturas', d.open.entities.join('\n'), (v) => open({ entities: lines(v) }), { area: 2, placeholder: 'minecraft:villager_v2' }), this.input('Al tocar estos bloques', d.open.blocks.join('\n'), (v) => open({ blocks: lines(v) }), { area: 2, placeholder: 'minecraft:lectern' }),
      this.check(`Con el comando /${d.ns}:${d.id}`, d.open.command, (v) => open({ command: v }), 'Lo puede usar cualquier jugador, sin activar los trucos')));
    add(S, this.fold('how', 'Para probarla en el juego', false, h('p.hint', {}, 'Guarda, entra en un mundo con el addon y los trucos activados, y escribe:'), h('code.uicode', {}, `/scriptevent ${d.ns}:${d.id}`), h('p.hint', {}, 'Desde tus scripts:'), h('code.uicode', {}, `import { ui } from "./funis_ui.js";\nui.open(player, "${d.id}");`)));
    add(S, this.fold('msg', 'Mensajes', false, Object.entries(MESSAGE_NAMES).map(([k, l]) => this.input(l, d.messages[k], (v) => set({ messages: { ...d.messages, [k]: v } })))));
    if (!this.readOnly) add(S, this.fold('tpl', 'Empezar desde otra plantilla', false, h('div.uialign', {}, Object.entries(FORM_TEMPLATES).map(([k, t]) => button(t.label, async () => { if (!d.items.length || await confirmBox('Cambiar de plantilla', 'Se sustituye todo lo que hay en esta interfaz. Puedes deshacerlo.', 'Sustituir')) this.run({ op: 'template', name: k }); }, { cls: 'small', title: t.desc })))));
    this.review();
    add(S, h('p.hint', {}, 'Usa los formularios oficiales de Minecraft, así que no depende del JSON UI.'));
  }
  review(id) {
    const all = checkDesign(this.d, { texture: (t) => !!textureFile(t), screens: [...this.others, this.d].map((x) => ({ id: x.id, kind: x.kind })), ...this.versions }), l = id ? all.filter((p) => p.id === id) : all;
    if (id && !l.length) return;
    add(this.side, h('strong', {}, 'Revisión'), l.length ? h('ul.uireview', {}, l.map((p) => h('li', {}, p.id && !id ? h('button.link', { type: 'button', onclick: () => this.select(p.id) }, p.message) : p.message))) : h('p.hint', {}, 'No se encontró ningún problema.'));
  }
  dispose() { this.dead = true; this.off.forEach((f) => f()); }
}
// Los controles sueltos son los mismos que los del diseñador libre
for (const k of ['input', 'num', 'pick', 'check', 'fold', 'image', 'action']) FormDesigner.prototype[k] = UiDesigner.prototype[k];
