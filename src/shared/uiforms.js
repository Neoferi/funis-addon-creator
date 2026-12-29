/**
 * Interfaces hechas con los formularios oficiales (@minecraft/server-ui), sin JSON UI.
 *
 * El juego decide su aspecto y colocación; aquí se eligen el contenido, el orden y lo que hace cada botón.
 *  - target «forms»: ActionFormData, ModalFormData y MessageFormData.
 *  - target «custom-form»: CustomForm y MessageBox, con datos que cambian mientras está abierta. Necesita server-ui 2.1.0;
 *    si el addon pide una versión anterior, se genera con los formularios clásicos siempre que se pueda.
 */
import { normalizeGate, normalizeNeed, needProblems, ECONOMY } from './uineed.js';
import { FORM_TEMPLATES, formTemplate } from './uitemplates.js';
export { FORM_TEMPLATES, formTemplate };
export const TARGETS = { 'json-ui': 'Diseño libre (JSON UI)', forms: 'Formularios oficiales', 'custom-form': 'Panel oficial en vivo' };
export const isOfficial = (d) => d?.target === 'forms' || d?.target === 'custom-form';
export const FORM_KINDS = { menu: 'Menú con botones', form: 'Formulario para rellenar', message: 'Pregunta con dos respuestas', panel: 'Panel en vivo' };
export const ITEMS = { header: 'Título', label: 'Texto', divider: 'Línea', spacer: 'Espacio', image: 'Imagen', button: 'Botón', text: 'Texto para rellenar', toggle: 'Sí o no', slider: 'Número con deslizador', dropdown: 'Lista de opciones', list: 'Lista larga' };
/** De dónde salen las filas de una lista larga. */
export const SOURCES = { entries: 'Las escribo aquí', players: 'Jugadores conectados', missions: 'Misiones del addon', script: 'Las da mi script' };
export const PATTERNS = { '': 'Cualquier texto', number: 'Un número', name: 'Solo letras, números, espacios y guiones' };
/** Piezas que admite cada tipo de interfaz. */
export const ALLOWED = { menu: ['button', 'list', 'label', 'header', 'divider'], form: ['text', 'toggle', 'slider', 'dropdown', 'label', 'header', 'divider'], message: ['button'], panel: Object.keys(ITEMS) };
const FIELDS = new Set(['text', 'toggle', 'slider', 'dropdown']), ID = /^(?!__proto__$)[a-z0-9_]{1,40}$/, MAX = 100;
export const isField = (e) => FIELDS.has(e.type);
export const CUSTOM_MIN = '2.1.0';
/** Desde qué versión de server-ui existe cada parte del panel en vivo. Sacado de los tipos oficiales de cada versión. */
const SINCE = { image: '2.2.0', icon: '2.3.0', row: '2.4.0' };
const bad = (m) => { throw new Error(m); };
const MESSAGES = { ok: 'Hecho', money: 'No tienes suficiente', items: 'No tienes ese objeto', required: 'Rellena este campo', invalid: 'Este dato no es válido', yes: 'Sí', no: 'No', locked: 'Todavía no puedes', wait: 'Espera {seconds} s', back: 'Volver', search: 'Buscar', all: 'Todo', next: 'Siguiente', prev: 'Anterior', page: 'Página {page} de {pages}', empty: 'No hay nada' };

/** ¿a es igual o posterior a b? Una beta va antes que su versión estable. */
export function atLeast(a, b) {
  const p = (v) => /^(\d+)\.(\d+)(?:\.(\d+))?(-.+)?$/.exec(String(v)) ?? [], x = p(a), y = p(b);
  for (let i = 1; i < 4; i++) { const d = (+x[i] || 0) - (+y[i] || 0); if (d) return d > 0; }
  return !!x[0] && !(x[4] && !y[4]);
}

/** @param tools funciones de limpieza de ui.js: { str, num, list, act } */
export function normalizeForm(d, { str, num, list, act }) {
  const live = d.target === 'custom-form', kind = live && d.kind !== 'message' ? 'panel' : d.kind;
  if (!Object.hasOwn(FORM_KINDS, kind ?? '') || (kind === 'panel' && !live)) bad('«kind» debe ser: menu, form, message');
  const w = d.open ?? {}, o = { format: 1, target: d.target, ns: d.ns, id: d.id, kind, title: str(d.title, d.id, 200), open: { items: list(w.items), entities: list(w.entities), blocks: list(w.blocks), command: w.command === true } };
  o.messages = Object.fromEntries(Object.entries(MESSAGES).map(([k, v]) => [k, str(d.messages?.[k], v, 300)]));
  if (kind === 'message') o.body = str(d.body, '¿Seguro?');
  const tools = { str, num }, access = normalizeNeed(d.need, tools);
  if (access.length) { o.need = access; if (str(d.reason, '', 200).trim()) o.reason = d.reason.trim().slice(0, 200); }
  if (d.items !== undefined && !Array.isArray(d.items)) bad('«items» debe ser una lista');
  if ((d.items ?? []).length > MAX) bad(`Una interfaz admite hasta ${MAX} elementos`);
  const seen = new Set(), wanted = new Set((d.items ?? []).map((e) => e?.id));
  o.items = (d.items ?? []).map((e) => {
    if (!ALLOWED[kind].includes(e?.type)) bad(`«${e?.type}» no se puede usar aquí. Hay: ${ALLOWED[kind].join(', ')}`);
    let id = ID.test(e.id ?? '') && !seen.has(e.id) ? e.id : null;
    if (!id) for (let i = 1; wanted.has(id = e.type + i) || seen.has(id); i++);
    seen.add(id);
    const r = { id, type: e.type };
    if (kind === 'form' && e.need?.length) bad('En un formulario las condiciones se ponen a toda la interfaz, no a un campo');
    Object.assign(r, normalizeGate(e, tools));
    if (e.type === 'list') return Object.assign(r, normalizeList(e, { str, num, act }));
    if (e.type === 'label' || e.type === 'header') r.text = str(e.text, 'Texto');
    if (e.type === 'image') { r.texture = path(str(e.texture, '', 300)); r.width = num(e.width, 50, 5, 100); }
    if (e.type === 'button') { Object.assign(r, { text: str(e.text, 'Botón', 300), icon: path(str(e.icon, '', 300)), action: act(e.action), keep: e.keep === true, confirm: str(e.confirm, '', 500) }); waitOf(r, e, num); if (kind === 'message') { delete r.icon; delete r.keep; delete r.confirm; } }
    if (isField(e)) r.label = str(e.label, 'Campo', 300);
    if ((isField(e) || (e.type === 'button' && kind === 'panel')) && str(e.help, '', 300).trim()) r.help = e.help.trim().slice(0, 300);
    if (e.type === 'text') { Object.assign(r, { placeholder: str(e.placeholder, '', 300), value: str(e.value, '', 500), required: e.required === true, pattern: Object.hasOwn(PATTERNS, e.pattern ?? '') ? e.pattern ?? '' : '' }); for (const k of ['min', 'max']) if (Number.isFinite(e[k])) r[k] = num(e[k], 0, -1e9, 1e9); }
    if (e.type === 'toggle') r.value = e.value === true;
    if (e.type === 'slider') { r.min = num(e.min, 0, -1e6, 1e6); r.max = Math.max(r.min + 1, num(e.max, 10, -1e6, 1e6)); r.step = Math.min(r.max - r.min, num(e.step, 1, 0.01, 1e6)); r.value = Math.max(r.min, Math.min(r.max, num(e.value, r.min, -1e6, 1e6))); }
    if (e.type === 'dropdown') { r.options = list(e.options); if (!r.options.length) r.options = ['A', 'B']; r.value = Math.max(0, Math.min(r.options.length - 1, Math.round(num(e.value, 0)))); }
    return r;
  });
  if (kind === 'message') { o.items = o.items.slice(0, 2); while (o.items.length < 2) o.items.push({ id: o.items.some((x) => x.id === 'no') ? 'si' : 'no', type: 'button', text: 'No', action: { type: 'close' } }); }
  if (kind === 'form') { o.send = str(d.send, 'Enviar', 100); o.submit = act(d.submit ?? { type: 'command', command: '' }); }
  return o;
}
const waitOf = (r, e, num) => { const w = Math.round(num(e.wait, 0, 0, 86400)); if (w) r.wait = w; };
/** Lista larga: filas con páginas, búsqueda y categorías. */
function normalizeList(e, { str, num, act }) {
  const r = { source: Object.hasOwn(SOURCES, e.source ?? '') ? e.source : 'entries', per: Math.round(num(e.per, 6, 1, 20)), search: e.search !== false };
  if (r.source === 'players') { r.action = act(e.action ?? { type: 'close' }); r.self = e.self === true; if (str(e.confirm, '', 500)) r.confirm = str(e.confirm, '', 500); r.keep = e.keep === true; }
  if (r.source !== 'entries') return r;
  if (e.entries !== undefined && !Array.isArray(e.entries)) bad('«entries» debe ser una lista');
  if ((e.entries ?? []).length > 500) bad('Una lista admite hasta 500 filas');
  const seen = new Set();
  r.entries = (e.entries ?? []).map((x, i) => {
    let id = ID.test(x?.id ?? '') && !seen.has(x.id) ? x.id : null;
    for (let k = i + 1; !id; k++) if (!seen.has('fila' + k) && !(e.entries ?? []).some((y) => y?.id === 'fila' + k)) id = 'fila' + k;
    seen.add(id);
    const q = { id, text: str(x?.text, 'Fila', 300), icon: path(str(x?.icon, '', 300)), category: str(x?.category, '', 60).trim(), action: act(x?.action), keep: x?.keep === true, confirm: str(x?.confirm, '', 500), ...normalizeGate(x ?? {}, { str, num }) };
    waitOf(q, x ?? {}, num);
    return q;
  });
  return r;
}
/** Botones de una interfaz: los sueltos y las filas de las listas. */
export const buttonsOf = (d) => d.items.flatMap((e) => (e.type === 'button' ? [e] : e.type === 'list' ? (e.entries ?? (e.action ? [{ ...e, text: '' }] : [])) : []));
/** ¿Hace falta el menú que se adapta (condiciones, esperas o listas)? */
const rich = (d) => d.items.some((e) => e.need || e.wait || e.type === 'list');
const path = (t) => t.replaceAll('\\', '/').replace(/\.(png|tga|jpe?g)$/i, '').trim();

// ---------- Revisión ----------
/** ui y server: versiones que pide el manifest, si se conocen. */
export function checkForm(d, { texture = () => true, screens = [], ui, server, systems = {} } = {}) {
  const out = [], add = (e, m, row) => out.push({ id: e?.id ?? null, message: e ? `${ITEMS[e.type]} «${nameOf(e)}»${row ? `, fila «${nameOf(row)}»` : ''}: ${m}` : m }), has = (id, hud) => screens.some((s) => s.id === id && (s.kind === 'hud') === hud);
  const gate = (e, l, row) => { for (const m of needProblems(l, { systems })) add(e, m, row); if (l?.some((n) => n.take && n.type === 'score') && (row ?? e)?.action?.type === 'buy') add(e, 'cobra dos veces: el precio y la condición que gasta.', row); };
  const action = (e, a, row) => {
    for (const m of actionProblems(a, { has, systems })) add(e, m, row);
    if (a.type === 'save' && !d.items.some(isField)) add(e, 'no hay ningún campo que guardar.', row);
  };
  gate(null, d.need);
  for (const e of d.items) {
    gate(e, e.need);
    if (e.type === 'list') {
      if (e.source === 'entries' && !e.entries.length) add(e, 'no tiene ninguna fila.');
      if (e.source === 'missions' && systems.misiones === false) add(e, 'necesita el sistema de juego «Misiones», que el addon no tiene.');
      if (e.action) action(e, e.action);
      for (const x of e.entries ?? []) { action(e, x.action, x); gate(e, x.need, x); if (x.icon && !texture(x.icon)) add(e, `no se encuentra «${x.icon}».`, x); }
    }
    if (e.type === 'button') { action(e, e.action); if (e.icon && !texture(e.icon)) add(e, `no se encuentra «${e.icon}».`); }
    if (e.type === 'image' && !texture(e.texture)) add(e, e.texture ? `no se encuentra «${e.texture}».` : 'no tiene imagen.');
    if (e.type === 'text' && e.min !== undefined && e.max !== undefined && e.min > e.max) add(e, 'el mínimo es mayor que el máximo.');
  }
  if (d.kind === 'form') { action(null, d.submit); if (!d.items.some(isField)) add(null, 'El formulario no tiene ningún campo.'); }
  if (/^(menu|panel)$/.test(d.kind) && !d.items.some((e) => e.type === 'button' || e.type === 'list')) add(null, 'No hay ningún botón.');
  if (ui && d.target === 'custom-form' && !atLeast(ui, CUSTOM_MIN)) add(null, classic(d) ? `Este addon usa @minecraft/server-ui ${ui}, anterior a los paneles en vivo (${CUSTOM_MIN}): se genera con los formularios clásicos y los datos no cambian mientras está abierto.` : `Los campos junto a varios botones necesitan @minecraft/server-ui ${CUSTOM_MIN} o posterior y este addon usa la ${ui}.`);
  if (ui && d.kind === 'panel' && atLeast(ui, CUSTOM_MIN) && !atLeast(ui, SINCE.image) && d.items.some((e) => e.type === 'image')) add(null, `Las imágenes sueltas necesitan @minecraft/server-ui ${SINCE.image} o posterior: con la ${ui} no salen.`);
  if (server && !atLeast(server, '2.1.0') && [d, ...d.items, ...d.items.flatMap((e) => e.entries ?? [])].some((e) => e.need?.some((n) => n.type === 'operator'))) add(null, 'Saber quién es operador necesita @minecraft/server 2.1.0 o posterior: con esta versión nadie lo cumple.');
  if (ui && d.target === 'forms' && !atLeast(ui, '2.0.0') && d.items.some((e) => /^(label|header|divider)$/.test(e.type))) add(null, 'Con @minecraft/server-ui 1.x los textos sueltos se juntan arriba y las líneas no se ven.');
  if (server && d.open.command && !atLeast(server, '2.1.0')) add(null, 'Abrirla con un comando propio necesita @minecraft/server 2.1.0 o posterior.');
  return out;
}
/** Fallos de lo que hace un botón. Los comparten los dos diseñadores. */
export function actionProblems(a, { has, systems = {} }) {
  const out = [];
  if (a.type === 'open' && !has(a.target, false)) out.push(a.target ? `no existe la interfaz «${a.target}».` : 'falta elegir qué interfaz abre.');
  if (a.type === 'hud' && !has(a.target, true)) out.push('falta elegir el HUD.');
  if (a.type === 'command' && !a.command) out.push('falta el comando.');
  if (a.type === 'event' && !a.name) out.push('falta el nombre del aviso.');
  if (a.type === 'info' && !a.text) out.push('falta el texto que enseña.');
  if (/^(buy|sell)$/.test(a.type) && !/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(a.item)) out.push('el identificador del objeto no es válido.');
  if (/^(buy|sell)$/.test(a.type) && a.objective === ECONOMY && systems.economia === false) out.push('usa el dinero del sistema «Economía», que el addon no tiene.');
  return out;
}

// ---------- Nuevo y clásico ----------
/** La misma interfaz con el panel en vivo, para addons que piden una versión reciente. */
export function modern(d) {
  if (d.target !== 'forms') return d;
  if (d.kind === 'message') return { ...d, target: 'custom-form' };
  const { send, submit, kind, ...o } = d;
  return { ...o, target: 'custom-form', items: [...d.items, ...(kind === 'form' ? [{ type: 'button', id: 'enviar', text: send ?? 'Enviar', action: submit }] : [])] };
}
/** El panel en vivo con los formularios de siempre, o null si no tiene equivalente. */
export function classic(d) {
  if (d.target !== 'custom-form') return d;
  if (d.kind === 'message') return { ...d, target: 'forms' };
  const items = d.items.filter((e) => e.type !== 'image' && e.type !== 'spacer').map(({ help, ...e }) => (isField(e) && help ? { ...e, help } : e));
  if (!items.some(isField)) return { ...d, target: 'forms', kind: 'menu', items };
  // Con campos solo cabe un botón: el de enviar
  const send = items.filter((e) => e.type === 'button' && e.action.type !== 'close');
  if (send.length !== 1 || send[0].need || send[0].wait || items.some((e) => e.type === 'list' || e.need)) return null;
  return { ...d, target: 'forms', kind: 'form', send: send[0].text, submit: send[0].action, items: items.filter((e) => e.type !== 'button') };
}
export const nameOf = (e) => (e.text || e.label || e.texture?.split('/').pop() || '').replace(/§./g, '').replace(/\s+/g, ' ').trim().slice(0, 30) || e.id;

// ---------- Operaciones ----------
const some = (d, ids) => { const l = [].concat(ids ?? []).map((id) => d.items.find((e) => e.id === id) ?? bad(`No existe el elemento «${id}». Hay: ${d.items.map((e) => e.id).join(', ') || 'ninguno'}`)); return l.length ? l : bad('Falta decir qué elementos'); };
export const FORM_OPS = {
  screen(d, { op, id, ns, kind, target, items, format, ...o }) { Object.assign(d, structuredClone(o)); if (o.open) d.open = { items: [], entities: [], blocks: [], command: false, ...o.open }; },
  add(d, { op, at, ...o }) { const l = Array.isArray(o.items) ? o.items : [o]; for (const [i, e] of l.entries()) { if (e.id && d.items.some((x) => x.id === e.id)) bad(`Ya existe el elemento «${e.id}»`); d.items.splice(Number.isInteger(at) ? Math.max(0, at) + i : d.items.length, 0, structuredClone(e)); } },
  set(d, { op, id, ids, rename, ...o }) { const l = some(d, ids ?? id); for (const e of l) { if (o.type && o.type !== e.type) bad('El tipo de un elemento no se puede cambiar: quítalo y añade otro'); const a = o.action && { ...(o.action.type && o.action.type !== e.action?.type ? {} : e.action), ...o.action }; Object.assign(e, structuredClone(o), a ? { action: a } : {}); } if (rename) { if (!ID.test(rename) || d.items.some((x) => x.id === rename)) bad('Ese nombre no vale o ya existe'); l[0].id = rename; } },
  remove(d, { id, ids }) { const l = some(d, ids ?? id); d.items = d.items.filter((e) => !l.includes(e)); },
  /** to: posición nueva, o up / down. */
  order(d, { id, to }) { const [e] = some(d, id), i = d.items.indexOf(e), at = to === 'up' ? i - 1 : to === 'down' ? i + 1 : Number.isInteger(to) ? to : bad('«to» debe ser up, down o un número'); d.items.splice(i, 1); d.items.splice(Math.max(0, Math.min(d.items.length, at)), 0, e); },
  /** Añade o cambia una fila de una lista: con un id que ya existe la cambia; con remove la quita. */
  entry(d, { list, id, at, remove, ...o }) { const [l] = some(d, list); if (l.type !== 'list' || !l.entries) bad(`«${list}» no es una lista con filas escritas`); delete o.op; const i = l.entries.findIndex((x) => x.id === id); if (remove) { if (i < 0) bad(`No existe la fila «${id}»`); l.entries.splice(i, 1); return; } if (i >= 0) { Object.assign(l.entries[i], structuredClone(o)); if (Number.isInteger(at)) l.entries.splice(Math.max(0, at), 0, ...l.entries.splice(i, 1)); } else l.entries.splice(Number.isInteger(at) ? Math.max(0, at) : l.entries.length, 0, { ...(id ? { id } : {}), ...structuredClone(o) }); },
  /** to: custom-form (panel en vivo) o forms (formularios clásicos). */
  target(d, { to }) { const n = to === 'custom-form' ? modern(d) : to === 'forms' ? classic(d) : bad('«to» debe ser custom-form o forms'); if (!n) bad('Con campos y varios botones no hay equivalente en los formularios clásicos'); for (const k of Object.keys(d)) delete d[k]; Object.assign(d, structuredClone(n)); },
  template(d, { name, title }) { const f = { ...formTemplate(name, d.id), ns: d.ns, id: d.id, title: title ?? d.title }, n = d.target === 'custom-form' ? modern(f) : f; for (const k of Object.keys(d)) delete d[k]; Object.assign(d, n); },
};

// ---------- Conversión desde JSON UI ----------
/** Copia un diseño libre a formularios oficiales. @returns {{ design, kept: string[], lost: string[] }} */
export function convert(d, id) {
  if (isOfficial(d)) bad('Esta interfaz ya usa los formularios oficiales');
  if (d.kind === 'hud') bad('Un HUD no tiene equivalente en los formularios oficiales');
  const items = [], kept = [], lost = new Set(['Posición, tamaño, colores y fondos: los decide el juego']), title = d.elements.find((e) => e.type === 'text' && (e.text === d.title || e.id === 'titulo'));
  // Se lee como una persona: por filas, de izquierda a derecha
  const order = [...d.elements].sort((a, b) => (Math.abs(a.y - b.y) > 6 ? a.y - b.y : a.x - b.x));
  for (const e of order) {
    if (e.type === 'text' && e !== title && e.text.trim()) items.push({ type: 'label', id: e.id, text: e.text });
    if (e.type === 'bar') { items.push({ type: 'label', id: e.id, text: `${token(e.value)} / ${token(e.max)}` }); lost.add('Las barras pasan a ser números'); }
    if (e.type === 'image') lost.add('Imágenes sueltas');
    if (e.type === 'fields') items.push(...d.fields.map((f) => ({ ...f })));
    if (e.type === 'button' && d.kind === 'menu') { if (e.action.type === 'close') { lost.add('Los botones de cerrar: el juego ya pone el suyo'); continue; } items.push({ type: 'button', id: e.id, text: e.text, icon: e.icon, action: e.action, keep: e.keep }); }
  }
  if (d.kind === 'form' && !d.elements.some((e) => e.type === 'fields')) items.push(...d.fields.map((f) => ({ ...f })));
  const n = (t) => items.filter((e) => t.includes(e.type)).length;
  for (const [k, l] of [[n(['button']), 'botones con su icono y su acción'], [n(['label']), 'textos'], [n([...FIELDS]), 'campos']]) if (k) kept.push(`${k} ${l}`);
  if (Object.values(d.open).some((l) => l.length)) kept.push('La forma de abrirla');
  // Dos piezas no pueden compartir identificador (un campo y un texto podían)
  const seen = new Set();
  for (const e of items) { if (seen.has(e.id)) delete e.id; else seen.add(e.id); }
  return { design: { format: 1, target: 'forms', ns: d.ns, id, kind: d.kind, title: d.title, open: d.open, messages: d.messages, items, ...(d.kind === 'form' ? { submit: d.submit } : {}) }, kept, lost: [...lost] };
}
const token = (v) => (/^[a-z_]+(:[^{}]+)?$/.test(v) ? `{${v}}` : v);

/** Aviso para el panel Problemas si un archivo del RP depende de JSON UI. text sin BOM; parse: lector de JSON con comentarios. */
export function legacyNotice(rel, text, parse) {
  const later = 'Mojang lo está sustituyendo: una versión futura del juego podría cambiarlo o dejar de leerlo.';
  if (/^funis_ui\/[^/]+\.json$/i.test(rel)) {
    const d = parse(text);
    if (!d || typeof d !== 'object' || isOfficial(d)) return null;
    return d.kind === 'hud' ? { line: 1, severity: 'info', message: `Este HUD depende de JSON UI y no tiene alternativa oficial. ${later}` } : { line: 1, severity: 'warning', message: `Este menú depende de JSON UI. ${later} En su diseño puedes crear una copia con formularios oficiales.` };
  }
  if (!/^ui\/server_form\.json$/i.test(rel)) return null;
  const j = parse(text), own = j && typeof j === 'object' && Object.entries(j).some(([k, v]) => k !== 'namespace' && !(v?.modifications && Object.keys(v).length === 1 && v.modifications.every((m) => /'fui:'|__fui\./.test(JSON.stringify(m)))));
  return own ? { line: 1, severity: 'warning', message: `Este archivo cambia con JSON UI el aspecto de los formularios. ${later}` } : null;
}

// ---------- Código ----------
const q = JSON.stringify, KEY = /^%[\w.:-]+$/, txt = (t) => (KEY.test(t) ? `{ translate: ${q(t.slice(1))} }` : /\{[a-z_]+(:[^{}]+)?\}/.test(t) ? `fill(player, ${q(t)})` : q(t)), fn = (d) => 'screen_' + d.id;
/** Un identificador puede empezar por un número o ser una palabra de JavaScript. */
const key = (id) => (/^\d/.test(id) ? q(id) : id), dot = (id) => (/^\d/.test(id) ? `[${q(id)}]` : '.' + id), v = (e) => 'v_' + e.id;
const rulesOf = (d) => Object.fromEntries(d.items.filter((e) => e.type === 'text' && (e.required || e.pattern || e.min !== undefined || e.max !== undefined)).map((e) => [e.id, { ...(e.required && { required: true }), ...(e.pattern && { pattern: e.pattern }), ...(e.min !== undefined && { min: e.min }), ...(e.max !== undefined && { max: e.max }) }]));
const start = (e) => (e.type === 'dropdown' ? e.options[e.value] : e.value);
const pressed = (e) => { const o = { ...(e.keep && { keep: true }), ...(e.confirm && { confirm: e.confirm }), ...(e.action.type === 'info' && { text: e.text }) }; return `${q(e.action)}${Object.keys(o).length ? ', ' + q(o) : ''}`; };

function menuCode(d, modern) {
  const buttons = d.items.filter((e) => e.type === 'button'), loose = modern ? '' : d.items.filter((e) => e.text && e.type !== 'button').map((e) => e.text).join('\n');
  const line = (e) => (e.type === 'button' ? `.button(${txt(e.text)}${e.icon ? ', ' + q(e.icon) : ''})` : !modern ? null : e.type === 'divider' ? '.divider()' : `.${e.type}(${txt(e.text)})`);
  return `async function ${fn(d)}(player) {
  const form = new ActionFormData()
    ${[`.title(${txt(d.title)})`, `.body(${txt(loose)})`, ...d.items.map(line).filter(Boolean)].join('\n    ')};
  switch ((await show(player, form)).selection) {
${buttons.map((e, i) => `    case ${i}: return press(player, ${q(d.id)}, ${pressed(e)});`).join('\n')}
  }
}`;
}
/** button1 es la primera respuesta; el juego la numera con 0. */
const messageCode = (d, _m, custom) => `async function ${fn(d)}(player) {
  const form = new ${custom && d.target === 'custom-form' ? `MessageBox(player, ${txt(d.title)})` : 'MessageFormData()'}
${custom && d.target === 'custom-form' ? '' : `    .title(${txt(d.title)})\n`}    .body(${txt(d.body)})
    .button1(${txt(d.items[0].text)})
    .button2(${txt(d.items[1].text)});
  switch ((await show(player, form)).selection) {
${d.items.map((e, i) => `    case ${i}: return press(player, ${q(d.id)}, ${pressed(e)});`).join('\n')}
  }
}`;

function formCode(d, modern) {
  const fields = d.items.filter(isField), at = [], rows = [], rules = rulesOf(d);
  let loose = '';
  for (const e of d.items) {
    if (!isField(e)) { if (!modern) { if (e.text) loose += e.text + '\n'; continue; } rows.push(e.type === 'divider' ? '.divider()' : `.${e.type}(${txt(e.text)})`); continue; }
    at.push(rows.length);
    const label = txt(loose + e.label), old = 'data' + dot(e.id), help = modern && e.help ? `, tooltip: ${txt(e.help)}` : '', opt = (k, x) => (modern ? `{ ${k}: ${x}${help} }` : x);
    loose = '';
    if (e.type === 'text') rows.push(`.textField(${rules[e.id] ? `mark(errors${dot(e.id)}, ${label})` : label}, ${txt(e.placeholder)}, ${opt('defaultValue', old)})`);
    if (e.type === 'toggle') rows.push(`.toggle(${label}, ${opt('defaultValue', old)})`);
    if (e.type === 'slider') rows.push(`.slider(${label}, ${e.min}, ${e.max}, ${modern ? `{ valueStep: ${e.step}, defaultValue: ${old}${help} }` : `${e.step}, ${old}`})`);
    if (e.type === 'dropdown') rows.push(`.dropdown(${label}, ${q(e.options)}, ${opt('defaultValueIndex', `Math.max(0, ${q(e.options)}.indexOf(${old}))`)})`);
  }
  const read = { text: (i) => `String(values[${i}] ?? "").trim()`, toggle: (i) => `values[${i}] === true`, slider: (i) => `Number(values[${i}])`, dropdown: (i, e) => `${q(e.options)}[Number(values[${i}])] ?? ""` };
  return `async function ${fn(d)}(player) {
  let data = { ${fields.map((e) => `${key(e.id)}: ${q(start(e))}`).join(', ')}${d.submit.type === 'save' ? `, ...savedOf(player, ${q(d.id)})` : ''} };
${Object.keys(rules).length ? `  /** @type {Record<string, string>} */
  let errors = {};
` : ''}  for (;;) {
    const form = new ModalFormData()
      ${[`.title(${txt(d.title)})`, ...rows, ...(modern ? [`.submitButton(${txt(d.send)})`] : [])].join('\n      ')};
    const values = answers((await show(player, form)).formValues, ${q(at)});
    if (!values) return;
    data = { ${fields.map((e, i) => `${key(e.id)}: ${read[e.type](i, e)}`).join(', ')} };
${Object.keys(rules).length ? `    errors = check(${q(d.id)}, ${q(rules)}, data);
    if (Object.keys(errors).length) continue; // se vuelve a abrir con lo que ya había escrito
` : ''}    return press(player, ${q(d.id)}, ${q(d.submit)}, {}, data);
  }
}`;
}

const HELP = String.raw`
// ---------- Formularios oficiales ----------
/** Respuestas de los campos: según la versión, el juego cuenta también los textos sueltos o no. @param {unknown[] | undefined} values @param {number[]} at */
const answers = (values, at) => values && (values.length === at.length ? values : at.map((i) => values[i]));
/** @param {string | undefined} error @param {string} label */
const mark = (error, label) => (error ? "§c" + error + "§r\n" + label : label);
/**
 * Fallo de cada campo que no cumple sus reglas. En un número, min y max son su valor; en un texto, su longitud.
 * @param {string} id @param {Record<string, { required?: boolean, pattern?: string, min?: number, max?: number }>} rules @param {Record<string, unknown>} data
 */
function check(id, rules, data) {
  /** @type {Record<string, string>} */
  const out = {};
  const m = SCREENS[id].messages;
  for (const [k, r] of Object.entries(rules)) {
    const v = String(data[k] ?? "").trim();
    if (!v) { if (r.required) out[k] = m.required; continue; }
    const n = r.pattern === "number" ? Number(v.replace(",", ".")) : [...v].length;
    if (!Number.isFinite(n) || (r.pattern === "name" && !/^[\p{L}\p{N}_ -]+$/u.test(v)) || (r.min !== undefined && n < r.min) || (r.max !== undefined && n > r.max)) out[k] = m.invalid;
  }
  return out;
}
`;
/** Menú que se adapta: condiciones, esperas y listas largas. Vale para los dos tipos de formulario. */
const RICH = String.raw`
// ---------- Condiciones y listas en pantalla ----------
/** Para comparar textos sin mayúsculas, acentos ni colores. @param {string} t */
const simple = (t) => t.replace(/§./g, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const STATES = { disponible: "Disponibles", bloqueada: "Bloqueadas", activa: "En curso", lista: "Para entregar", hecha: "Hechas" };
/** Filas de una lista: escritas, jugadores, misiones o de tu script. @param {Player} player @param {string} id @param {any} l @returns {any[]} */
function rowsOf(player, id, l) {
  /** @type {any[]} */
  let all = l.entries ?? [];
  if (l.source === "players") all = world.getAllPlayers().filter((p) => l.self || p.id !== player.id).map((p) => ({ id: l.id, text: p.name, plain: true, target: p.name, action: l.action, keep: l.keep, confirm: l.confirm }));
  if (l.source === "missions") all = (missions?.MISIONES ?? []).map((/** @type {any} */ m) => {
    const s = /** @type {keyof typeof STATES} */ (missions.estado(player, m)), on = s === "activa" || s === "lista";
    return { id: m.id, text: m.nombre + "\n" + (on ? missions.progreso(player, m) + " / " + missions.meta(m) : STATES[s]), category: STATES[s], action: { type: "mission", mission: m.id }, keep: true, no: s === "bloqueada" ? SCREENS[id].messages.locked : undefined };
  });
  if (l.source === "script") all = (lists.get(id + "/" + l.id)?.(player) ?? []).map((r) => ({ action: { type: "event", name: l.id }, keep: true, data: { entry: r.id ?? r.text }, ...r }));
  return all.filter((r) => r.fail !== "hide" || fits(player, r)).map((r) => ({ ...r, no: r.no ?? refusal(player, id, r) }));
}
/** Parte de una lista que se ve ahora. @param {Player} player @param {string} id @param {any} l @param {{ page: number, text: string, category: string }} view */
function pageOf(player, id, l, view) {
  const all = rowsOf(player, id, l), want = simple(view.text.trim());
  const some = all.filter((r) => (!view.category || r.category === view.category) && (!want || simple(fill(player, r.text)).includes(want)));
  const pages = Math.max(1, Math.ceil(some.length / l.per));
  view.page = Math.max(0, Math.min(pages - 1, view.page));
  return { rows: some.slice(view.page * l.per, (view.page + 1) * l.per), pages, total: all.length, categories: /** @type {string[]} */ ([...new Set(all.map((r) => r.category).filter(Boolean))]) };
}
/** Texto de un botón, con su motivo si está bloqueado. @param {Player} player @param {any} r */
const face = (player, r) => { const t = r.plain ? r.text : words(player, r.text); return r.no ? both(t, "\n§c" + r.no) : t; };
/** @param {Player} player @param {string} id @param {any} r @param {Record<string, unknown>} [data] */
const pressRow = (player, id, r, data) => { if (r.target !== undefined) chosen.set(player.id, r.target); return press(player, id, r.action, r, r.data ?? data); };
/** Menú clásico. Se rehace en cada vuelta, así que lo que enseña está al día. @param {Player} player @param {string} id @returns {Promise<string | undefined>} */
async function menu(player, id) {
  const s = SCREENS[id], m = s.messages;
  /** @type {Record<string, { page: number, text: string, category: string }>} */
  const views = {};
  for (;;) {
    const form = new ActionFormData().title(words(player, s.title));
    /** @type {(() => Promise<string | undefined | true>)[]} true: se repite este menú */
    const acts = [], /** @type {string[]} */ loose = [];
    /** @param {any} text @param {string | undefined} icon @param {() => Promise<string | undefined | true>} run */
    const add = (text, icon, run) => { if (icon) form.button(text, icon); else form.button(text); acts.push(run); };
    /** @param {string} kind @param {any} text */
    const say = (kind, text) => { if (!MODERN) loose.push(typeof text === "string" ? text : ""); else if (kind === "divider") form.divider(); else if (kind === "header") form.header(text); else form.label(text); };
    for (const p of s.items) {
      if (p.fail === "hide" && !fits(player, p)) continue;
      const no = p.need || p.wait ? refusal(player, id, p) : undefined;
      if (p.type === "button") add(face(player, { ...p, no }), p.icon, () => press(player, id, p.action, p));
      else if (p.type !== "list") say(p.type, p.text === undefined ? "" : no ? both(words(player, p.text), "\n§c" + no) : words(player, p.text));
      else if (no) say("label", "§c" + no);
      else {
        const view = views[p.id] ??= { page: 0, text: "", category: "" }, { rows, pages, total, categories } = pageOf(player, id, p, view);
        /** @param {number} by */
        const turn = (by) => async () => { view.page += by; return /** @type {const} */ (true); };
        if (total > p.per && (p.search || categories.length > 1)) add(m.search + (view.text || view.category ? "\n§7" + [view.category, view.text].filter(Boolean).join(" · ") : ""), "", async () => {
          const f = new ModalFormData().title(words(player, m.search)), options = [m.all, ...categories], at = Math.max(0, options.indexOf(view.category));
          if (p.search) f.textField(m.search, "", MODERN ? { defaultValue: view.text } : /** @type {any} */ (view.text));
          if (categories.length > 1) f.dropdown(words(player, p.title || s.title), options, MODERN ? { defaultValueIndex: at } : /** @type {any} */ (at));
          const v = (await show(player, f)).formValues;
          if (v) { view.page = 0; if (p.search) view.text = String(v[0] ?? ""); if (categories.length > 1) { const c = Number(v[v.length - 1]); view.category = c > 0 ? options[c] : ""; } }
          return true;
        });
        if (!rows.length) say("label", words(player, m.empty));
        for (const r of rows) add(face(player, r), r.icon, () => pressRow(player, id, r));
        if (pages > 1) {
          say("label", m.page.replace("{page}", String(view.page + 1)).replace("{pages}", String(pages)));
          if (view.page + 1 < pages) add(words(player, m.next), "", turn(1));
          if (view.page) add(words(player, m.prev), "", turn(-1));
        }
      }
    }
    if (loose.length) form.body(loose.filter(Boolean).join("\n"));
    if (!acts.length) add(words(player, m.back), "", async () => BACK);
    const at = (await show(player, form)).selection;
    if (at === undefined) return;
    const next = await acts[at]();
    if (next !== true && next !== id) return next;
    if (gone(player)) return;
  }
}
`;
/** Panel en vivo: un solo formulario que cambia mientras está abierto. can: qué admite la versión de server-ui del addon. */
const panelHelp = (can) => String.raw`
/** Solo avisa al juego si el texto cambió. @param {ObservableString | ObservableBoolean} o @param {any} v */
const refresh = (o, v) => { if (o.getData() !== v) /** @type {any} */ (o).setData(v); };
/** Panel en vivo: datos, condiciones y listas cambian mientras está abierto. @param {Player} player @param {string} id @returns {Promise<string | undefined>} */
async function panel(player, id) {
  const s = SCREENS[id], m = s.messages, old = savedOf(player, id);
  /** Lo que se vuelve a mirar cada medio segundo. @type {(() => void)[]} */
  const live = [];
  /** @type {Map<string, () => unknown>} */
  const read = new Map();
  /** @type {(() => Promise<string | undefined>) | undefined} */
  let later;
  let busy = -10;
  const form = new CustomForm(player, words(player, s.title)).closeButton();
  /** Texto fijo, o que cambia si lleva datos o un motivo. @param {string} text @param {() => string | undefined} [no] */
  const text = (text, no) => {
    if (!no && !text.includes("{")) return words(player, text);
    const now = () => fill(player, text) + (no?.() ? "\n§c" + no() : "");
    if (no && /^%/.test(text)) { const f = () => both(words(player, text), no() ? "\n§c" + no() : ""), o = new ObservableUIRawMessage(f()); let was = no(); live.push(() => { if (was !== no()) { was = no(); o.setData(f()); } }); return o; }
    const o = new ObservableString(now());
    live.push(() => refresh(o, now()));
    return o;
  };
  /** @param {() => boolean} f */
  const flag = (f) => { const o = new ObservableBoolean(f()); live.push(() => refresh(o, f())); return o; };
  const problem = new ObservableString(""), wrong = new ObservableBoolean(false);
  /** Hace lo que manda un botón; si hay que preguntar o abrir otra interfaz, cierra el panel. @param {any} r */
  const pick = (r) => system.run(() => {
    if (later || gone(player) || system.currentTick - busy < 4) return; // doble pulsación
    busy = system.currentTick;
    const data = Object.fromEntries([...read].map(([k, f]) => [k, f()])), a = r.action, uses = !/^(close|back|open|info|hud)$/.test(a.type);
    const errors = uses && s.rules ? Object.values(check(id, s.rules, data)) : [];
    refresh(problem, errors.length ? "§c" + errors[0] : "");
    refresh(wrong, errors.length > 0);
    if (errors.length) return;
    if (r.target !== undefined) chosen.set(player.id, r.target);
    if (r.keep && !r.confirm && uses) {
      const no = refusal(player, id, r);
      if (no) player.sendMessage(no); else if (act(player, id, a, r.data ?? data) !== false) spend(player, id, r);
      for (const f of live) f();
      return;
    }
    later = () => press(player, id, a, r, r.data ?? data);
    if (form.isShowing()) form.close();
  });
  for (const p of s.items) {
    const gate = p.need || p.wait, no = () => refusal(player, id, p);
    /** @type {any} */
    const o = p.need && p.fail === "hide" ? { visible: flag(() => fits(player, p)) } : {}, locked = gate && p.fail !== "hide", field = "label" in p;
    if (locked && (field || p.type === "button")) o.disabled = flag(() => !!no());
    if (field && p.help) o.description = words(player, p.help);
    if (p.type === "button") {
      if (p.help) o.tooltip = words(player, p.help);
${can.icon ? '      if (p.icon) o.imageDetails = { imagePackId: p.pack ?? "", imageSrc: p.icon };\n' : ''}      form.button(text(p.text, gate ? no : undefined), () => pick(p), o);
    }
    if (p.type === "header") form.header(text(p.text, locked ? no : undefined), o);
    if (p.type === "label") form.label(text(p.text, locked ? no : undefined), o);
    if (p.type === "divider") form.divider(o);
    if (p.type === "spacer") form.spacer(o);
${can.image ? '    if (p.type === "image") form.image(p.texture, p.pack ?? "", { ...o, width: p.width / 100 });\n' : ''}    if (p.type === "text") { const v = new ObservableString(String(old[p.id] ?? p.value), { clientWritable: true }); read.set(p.id, () => v.getData().trim()); if (p.placeholder && !o.description) o.description = words(player, p.placeholder); form.textField(text(p.label, locked ? no : undefined), v, o); }
    if (p.type === "toggle") { const v = new ObservableBoolean((old[p.id] ?? p.value) === true, { clientWritable: true }); read.set(p.id, () => v.getData()); form.toggle(text(p.label, locked ? no : undefined), v, o); }
    if (p.type === "slider") { const v = new ObservableNumber(Number(old[p.id] ?? p.value), { clientWritable: true }); read.set(p.id, () => v.getData()); form.slider(text(p.label, locked ? no : undefined), v, p.min, p.max, { ...o, step: p.step }); }
    if (p.type === "dropdown") { const i = p.options.indexOf(old[p.id]), v = new ObservableNumber(i < 0 ? p.value : i, { clientWritable: true }); read.set(p.id, () => p.options[v.getData()]); form.dropdown(text(p.label, locked ? no : undefined), v, p.options.map((/** @type {string} */ label, /** @type {number} */ value) => ({ label, value })), o); }
    if (p.type === "list") list(p, no);
  }
  /** Lista larga: siempre los mismos huecos, que se rellenan con lo que toca. @param {any} p @param {() => string | undefined} no */
  function list(p, no) {
    const view = { page: 0, text: "", category: "" }, first = pageOf(player, id, p, view), long = first.total > p.per || p.source !== "entries";
    /** @type {{ rows: any[], pages: number }} */
    let now = first;
    const slots = Array.from({ length: p.per }, () => ({ text: new ObservableUIRawMessage({ text: "" }), on: new ObservableBoolean(false), off: new ObservableBoolean(false), icon: new ObservableString(""), pack: new ObservableString(""), was: "" }));
    const none = new ObservableBoolean(false), more = new ObservableBoolean(false), at = new ObservableString("");
    const draw = () => {
      const stop = no();
      now = stop ? { rows: [], pages: 1 } : pageOf(player, id, p, view);
      slots.forEach((x, i) => {
        const r = now.rows[i];
        refresh(x.on, !!r);
        if (!r) return;
        const t = face(player, r), raw = typeof t === "string" ? { text: t } : t, key = JSON.stringify(raw);
        if (x.was !== key) { x.was = key; x.text.setData(raw); }
        refresh(x.off, !!r.no); refresh(x.pack, r.pack ?? ""); refresh(x.icon, r.icon ?? "");
      });
      refresh(none, !now.rows.length); refresh(more, now.pages > 1);
      refresh(at, stop ? "§c" + stop : now.rows.length ? m.page.replace("{page}", String(view.page + 1)).replace("{pages}", String(now.pages)) : fill(player, m.empty));
    };
    if (long && p.search) { const v = new ObservableString("", { clientWritable: true }); v.subscribe((t) => { view.text = t; view.page = 0; draw(); }); form.textField(words(player, m.search), v); }
    if (long && first.categories.length > 1) { const v = new ObservableNumber(0, { clientWritable: true }); v.subscribe((i) => { view.category = i > 0 ? first.categories[i - 1] : ""; view.page = 0; draw(); }); form.dropdown(words(player, p.title || s.title), v, [m.all, ...first.categories].map((label, value) => ({ label, value }))); }
    slots.forEach((x, i) => form.button(x.text, () => { if (now.rows[i]) pick(now.rows[i]); }, { visible: x.on, disabled: x.off${can.icon ? ', imageDetails: { imagePackId: x.pack, imageSrc: x.icon }' : ''} }));
    form.label(at, { visible: none });
    if (p.source === "entries" && first.total <= p.per) { draw(); live.push(draw); return; }
    form.label(at, { visible: more });
    /** @param {number} by */
    const turn = (by) => () => { view.page += by; draw(); };
${can.row ? '    form.multiButtonRow([{ label: words(player, m.prev), onClick: turn(-1) }, { label: words(player, m.next), onClick: turn(1) }], { visible: more });' : '    form.button(words(player, m.prev), turn(-1), { visible: more });\n    form.button(words(player, m.next), turn(1), { visible: more });'}
    draw(); live.push(draw);
  }
  if (s.rules) form.label(problem, { visible: wrong });
  const timer = live.length ? system.runInterval(() => { if (!gone(player)) try { for (const f of live) f(); } catch (e) { report(id + ": ", e); } }, 10) : undefined;
  try {
    for (let i = 0; i < 40 && !gone(player); i++) {
      if ((await form.show()) !== DataDrivenScreenClosedReason.UserBusy) break;
      await wait(5);
    }
  } finally { if (timer !== undefined) system.clearRun(timer); }
  return later?.();
}
`;
/** Las preguntas de un panel en vivo usan MessageBox, que es de la misma familia. */
const ASK = String.raw`  if (SCREENS[id].live) {
    const box = new MessageBox(player, title).body(words(player, text, data)).button1(words(player, m.yes)).button2(words(player, m.no));
    for (let i = 0; i < 40 && !gone(player); i++) {
      const r = await box.show();
      if (r.closeReason !== DataDrivenScreenClosedReason.UserBusy) return r.selection === 0;
      await wait(5);
    }
    return false;
  }
`;
const commandCode = (list) => `
// ---------- Comandos propios ----------
system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
  for (const id of ${q(list.map((d) => d.id))}) {
    try {
      customCommandRegistry.registerCommand({ name: NS + ":" + id, description: SCREENS[id].title, permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false }, ({ sourceEntity }) => {
        if (sourceEntity?.typeId === "minecraft:player") system.run(() => ui.open(/** @type {Player} */ (sourceEntity), id));
        return undefined;
      });
    } catch (e) {
      // Otro script ya tiene un comando con ese nombre: las demás interfaces siguen funcionando
      console.warn("[interfaces] /" + NS + ":" + id + ": " + e);
    }
  }
});
`;

/** Código de las interfaces oficiales y lo que hay que importar. */
export function formsCode(list, { ui, server }) {
  if (!list.length) return { code: '', imports: [], serverImports: [], ask: '' };
  const isNew = atLeast(ui, '2.0.0') || /^2\.0\.0/.test(ui), custom = atLeast(ui, CUSTOM_MIN), l = list.map((d) => fitTo(d, ui)), commands = atLeast(server, '2.1.0') ? l.filter((d) => d.open.command) : [];
  const live = l.filter((d) => d.target === 'custom-form'), panels = live.filter((d) => d.kind === 'panel'), menus = l.filter((d) => d.kind === 'menu' && rich(d));
  const make = (d) => (d.kind === 'panel' ? `const ${fn(d)} = (player) => panel(player, ${q(d.id)});` : menus.includes(d) ? `const ${fn(d)} = (player) => menu(player, ${q(d.id)});` : { menu: menuCode, form: formCode, message: messageCode }[d.kind](d, isNew, custom));
  const code = `${HELP}${panels.length || menus.length ? RICH : ''}${panels.length ? panelHelp({ image: atLeast(ui, SINCE.image), icon: atLeast(ui, SINCE.icon), row: atLeast(ui, SINCE.row) }) : ''}
${l.map((d) => `/** ${d.title.replace(/§./g, '').replace(/[\r\n]+|\*\//g, ' ')} @param {Player} player @returns {Promise<string | undefined>} */\n${make(d)}`).join('\n\n')}

/** @type {Record<string, (player: Player) => Promise<string | undefined>>} */
const FORMS = { ${l.map((d) => `${key(d.id)}: ${fn(d)}`).join(', ')} };
${commands.length ? commandCode(commands) : ''}`;
  return { code, ask: live.length ? ASK : '', imports: live.length ? ['MessageBox', 'DataDrivenScreenClosedReason', ...(panels.length ? ['CustomForm', 'ObservableBoolean', 'ObservableNumber', 'ObservableString', 'ObservableUIRawMessage'] : [])] : [], serverImports: commands.length ? ['CommandPermissionLevel'] : [] };
}
/** La interfaz tal como se puede hacer con esa versión de server-ui. */
export function fitTo(d, ui) {
  if (d.target !== 'custom-form' || atLeast(ui, CUSTOM_MIN)) return d;
  return classic(d) ?? bad(`«${d.id}» junta campos con varios botones, y eso necesita @minecraft/server-ui ${CUSTOM_MIN} o posterior: este addon usa la ${ui}. Sube su versión o separa los campos en otra interfaz.`);
}
/** Lo que el resto del script necesita saber de una interfaz oficial. pack: identificador del pack de una imagen. */
export function formData(d, { ui = '99.0.0', pack = () => '' } = {}) {
  const f = fitTo(d, ui), rules = rulesOf(f), withPack = (e) => { const t = e.icon || e.texture, p = t && f.kind === 'panel' ? pack(t) : ''; return p ? { ...e, pack: p } : e; };
  const items = f.kind === 'panel' || (f.kind === 'menu' && rich(f)) ? { items: f.items.map((e) => ({ ...withPack(e), ...(e.entries ? { entries: e.entries.map(withPack) } : {}) })) } : {};
  return { kind: f.kind, title: f.title, messages: f.messages, open: f.open, ...(f.target === 'custom-form' ? { live: true } : {}), ...(f.need ? { access: { need: f.need, reason: f.reason } } : {}), ...(f.kind === 'panel' && Object.keys(rules).length ? { rules } : {}), ...items };
}
