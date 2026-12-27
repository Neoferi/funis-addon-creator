/**
 * Interfaces hechas con los formularios oficiales (@minecraft/server-ui), sin JSON UI.
 *
 * El juego decide su aspecto y colocación; aquí se eligen el contenido, el orden y lo que hace cada botón.
 *  - target «forms»: ActionFormData, ModalFormData y MessageFormData.
 *  - target «custom-form»: CustomForm, con datos que cambian mientras está abierta. Necesita server-ui 2.4.0.
 */
export const TARGETS = { 'json-ui': 'Diseño libre (JSON UI)', forms: 'Formularios oficiales', 'custom-form': 'Panel oficial en vivo' };
export const isOfficial = (d) => d?.target === 'forms' || d?.target === 'custom-form';
export const FORM_KINDS = { menu: 'Menú con botones', form: 'Formulario para rellenar', message: 'Pregunta con dos respuestas', panel: 'Panel en vivo' };
export const ITEMS = { header: 'Título', label: 'Texto', divider: 'Línea', spacer: 'Espacio', image: 'Imagen', button: 'Botón', text: 'Texto para rellenar', toggle: 'Sí o no', slider: 'Número con deslizador', dropdown: 'Lista de opciones' };
export const PATTERNS = { '': 'Cualquier texto', number: 'Un número', name: 'Solo letras, números, espacios y guiones' };
/** Piezas que admite cada tipo de interfaz. */
export const ALLOWED = { menu: ['button', 'label', 'header', 'divider'], form: ['text', 'toggle', 'slider', 'dropdown', 'label', 'header', 'divider'], message: ['button'], panel: Object.keys(ITEMS) };
const FIELDS = new Set(['text', 'toggle', 'slider', 'dropdown']), ID = /^(?!__proto__$)[a-z0-9_]{1,40}$/, MAX = 100;
export const isField = (e) => FIELDS.has(e.type);
export const CUSTOM_MIN = '2.4.0';
const bad = (m) => { throw new Error(m); };
const MESSAGES = { ok: 'Hecho', money: 'No tienes suficiente', items: 'No tienes ese objeto', required: 'Rellena este campo', invalid: 'Este dato no es válido', yes: 'Sí', no: 'No' };

/** ¿a es igual o posterior a b? Una beta va antes que su versión estable. */
export function atLeast(a, b) {
  const p = (v) => /^(\d+)\.(\d+)(?:\.(\d+))?(-.+)?$/.exec(String(v)) ?? [], x = p(a), y = p(b);
  for (let i = 1; i < 4; i++) { const d = (+x[i] || 0) - (+y[i] || 0); if (d) return d > 0; }
  return !!x[0] && !(x[4] && !y[4]);
}

/** @param tools funciones de limpieza de ui.js: { str, num, list, act } */
export function normalizeForm(d, { str, num, list, act }) {
  const kind = d.target === 'custom-form' ? 'panel' : d.kind;
  if (!Object.hasOwn(FORM_KINDS, kind ?? '') || (kind === 'panel') !== (d.target === 'custom-form')) bad('«kind» debe ser: menu, form, message');
  const w = d.open ?? {}, o = { format: 1, target: d.target, ns: d.ns, id: d.id, kind, title: str(d.title, d.id, 200), open: { items: list(w.items), entities: list(w.entities), blocks: list(w.blocks), command: w.command === true } };
  o.messages = Object.fromEntries(Object.entries(MESSAGES).map(([k, v]) => [k, str(d.messages?.[k], v, 300)]));
  if (kind === 'message') o.body = str(d.body, '¿Seguro?');
  if (d.items !== undefined && !Array.isArray(d.items)) bad('«items» debe ser una lista');
  if ((d.items ?? []).length > MAX) bad(`Una interfaz admite hasta ${MAX} elementos`);
  const seen = new Set(), wanted = new Set((d.items ?? []).map((e) => e?.id));
  o.items = (d.items ?? []).map((e) => {
    if (!ALLOWED[kind].includes(e?.type)) bad(`«${e?.type}» no se puede usar aquí. Hay: ${ALLOWED[kind].join(', ')}`);
    let id = ID.test(e.id ?? '') && !seen.has(e.id) ? e.id : null;
    if (!id) for (let i = 1; wanted.has(id = e.type + i) || seen.has(id); i++);
    seen.add(id);
    const r = { id, type: e.type };
    if (e.type === 'label' || e.type === 'header') r.text = str(e.text, 'Texto');
    if (e.type === 'image') { r.texture = path(str(e.texture, '', 300)); r.width = num(e.width, 64, 8, 400); }
    if (e.type === 'button') { Object.assign(r, { text: str(e.text, 'Botón', 300), icon: path(str(e.icon, '', 300)), action: act(e.action), keep: e.keep === true, confirm: str(e.confirm, '', 500) }); if (kind === 'message') { delete r.icon; delete r.keep; delete r.confirm; } }
    if (isField(e)) r.label = str(e.label, 'Campo', 300);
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
const path = (t) => t.replaceAll('\\', '/').replace(/\.(png|tga|jpe?g)$/i, '').trim();

// ---------- Revisión ----------
/** ui y server: versiones que pide el manifest, si se conocen. */
export function checkForm(d, { texture = () => true, screens = [], ui, server } = {}) {
  const out = [], add = (e, m) => out.push({ id: e?.id ?? null, message: e ? `${ITEMS[e.type]} «${nameOf(e)}»: ${m}` : m }), has = (id, hud) => screens.some((s) => s.id === id && (s.kind === 'hud') === hud);
  const action = (e, a) => {
    if (a.type === 'open' && !has(a.target, false)) add(e, a.target ? `no existe la interfaz «${a.target}».` : 'falta elegir qué interfaz abre.');
    if (a.type === 'hud' && !has(a.target, true)) add(e, 'falta elegir el HUD.');
    if (a.type === 'command' && !a.command) add(e, 'falta el comando.');
    if (a.type === 'event' && !a.name) add(e, 'falta el nombre del aviso.');
    if (/^(buy|sell)$/.test(a.type) && !/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(a.item)) add(e, 'el identificador del objeto no es válido.');
  };
  for (const e of d.items) {
    if (e.type === 'button') { action(e, e.action); if (e.icon && !texture(e.icon)) add(e, `no se encuentra «${e.icon}».`); }
    if (e.type === 'image' && !texture(e.texture)) add(e, e.texture ? `no se encuentra «${e.texture}».` : 'no tiene imagen.');
    if (e.type === 'text' && e.min !== undefined && e.max !== undefined && e.min > e.max) add(e, 'el mínimo es mayor que el máximo.');
  }
  if (d.kind === 'form') { action(null, d.submit); if (!d.items.some(isField)) add(null, 'El formulario no tiene ningún campo.'); }
  if (/^(menu|panel)$/.test(d.kind) && !d.items.some((e) => e.type === 'button')) add(null, 'No hay ningún botón.');
  if (ui && d.target === 'custom-form' && !atLeast(ui, CUSTOM_MIN)) add(null, `El panel en vivo necesita @minecraft/server-ui ${CUSTOM_MIN} o posterior y este addon usa la ${ui}.`);
  if (ui && d.target === 'forms' && !atLeast(ui, '2.0.0') && d.items.some((e) => /^(label|header|divider)$/.test(e.type))) add(null, 'Con @minecraft/server-ui 1.x los textos sueltos se juntan arriba y las líneas no se ven.');
  if (server && d.open.command && !atLeast(server, '2.1.0')) add(null, 'Abrirla con un comando propio necesita @minecraft/server 2.1.0 o posterior.');
  return out;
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
  template(d, { name, title }) { const n = { ...formTemplate(name), ns: d.ns, id: d.id, title: title ?? d.title }; for (const k of Object.keys(d)) delete d[k]; Object.assign(d, n); },
};

// ---------- Plantillas ----------
const btn = (text, action, o) => ({ type: 'button', text, action, ...o }), cmd = (command = '') => ({ type: 'command', command });
export const FORM_TEMPLATES = {
  official_menu: { label: 'Menú', ic: 'list', desc: 'Botones con icono, textos y líneas.', make: () => ({ target: 'forms', kind: 'menu', items: [{ type: 'label', id: 'saludo', text: 'Hola, {player}. Nivel {level}.' }, btn('Ir al inicio', cmd(), { icon: 'textures/items/compass_item' }), btn('Ver mis datos', cmd(), { icon: 'textures/items/book_writable' }), { type: 'divider' }, btn('Cerrar', { type: 'close' })] }) },
  official_shop: { label: 'Tienda', ic: 'bucket', desc: 'Compra y venta con un marcador como dinero.', make: () => ({ target: 'forms', kind: 'menu', items: [{ type: 'label', id: 'saldo', text: 'Tienes §e{score:monedas}§r monedas' }, { type: 'header', text: 'Comprar' }, ...[['bread', 'Pan', 5], ['iron_ingot', 'Hierro', 20], ['diamond', 'Diamante', 100]].map(([item, s, price]) => btn(`${s}\n§e${price} monedas`, { type: 'buy', item: 'minecraft:' + item, amount: 1, price, objective: 'monedas' }, { id: 'comprar_' + item, icon: 'textures/items/' + item, keep: true, ...(price > 50 ? { confirm: `¿Comprar ${s} por ${price} monedas?` } : {}) })), { type: 'header', text: 'Vender' }, btn('16 de trigo\n§a+8 monedas', { type: 'sell', item: 'minecraft:wheat', amount: 16, price: 8, objective: 'monedas' }, { id: 'vender_wheat', icon: 'textures/items/wheat', keep: true })] }) },
  official_form: { label: 'Formulario', ic: 'pencil', desc: 'Campos que se comprueban antes de aceptarlos.', make: () => ({ target: 'forms', kind: 'form', items: [{ type: 'text', id: 'quien', label: 'Nombre', placeholder: 'Escribe aquí', required: true, pattern: 'name', min: 3, max: 20 }, { type: 'slider', id: 'cantidad', label: 'Cantidad', min: 1, max: 64, value: 1 }, { type: 'dropdown', id: 'premio', label: 'Premio', options: ['Pan', 'Hierro', 'Diamante'] }, { type: 'toggle', id: 'avisar', label: 'Avisar a todos', value: true }], submit: cmd('tellraw @s {"rawtext":[{"text":"{field:quien}: {field:cantidad} de {field:premio}"}]}') }) },
  official_confirm: { label: 'Pregunta', ic: 'check', desc: 'Una pregunta con dos respuestas.', make: () => ({ target: 'forms', kind: 'message', body: '¿Seguro que quieres hacerlo?', items: [btn('Sí', cmd(), { id: 'si' }), btn('No', { type: 'close' }, { id: 'no' })] }) },
  official_panel: { label: 'Panel en vivo', ic: 'eye', desc: 'Los datos cambian mientras está abierto. Necesita Minecraft 1.26.70.', make: () => ({ target: 'custom-form', items: [{ type: 'header', text: '{player}' }, { type: 'label', id: 'datos', text: 'Vida: {health} de {max_health}\nMonedas: {score:monedas}' }, { type: 'divider' }, { type: 'text', id: 'mensaje', label: 'Mensaje', placeholder: 'Se enviará a todos', required: true, max: 60 }, btn('Enviar', cmd('say {field:mensaje}'), { id: 'enviar', keep: true })] }) },
};
export const formTemplate = (name) => (Object.hasOwn(FORM_TEMPLATES, name ?? '') ? FORM_TEMPLATES[name].make() : bad(`Plantilla desconocida. Hay: ${Object.keys(FORM_TEMPLATES).join(', ')}`));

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
const q = JSON.stringify, txt = (t) => (/\{[a-z_]+(:[^{}]+)?\}/.test(t) ? `fill(player, ${q(t)})` : q(t)), fn = (d) => 'screen_' + d.id;
/** Un identificador puede empezar por un número o ser una palabra de JavaScript. */
const key = (id) => (/^\d/.test(id) ? q(id) : id), dot = (id) => (/^\d/.test(id) ? `[${q(id)}]` : '.' + id), v = (e) => 'v_' + e.id;
const rulesOf = (d) => Object.fromEntries(d.items.filter((e) => e.type === 'text' && (e.required || e.pattern || e.min !== undefined || e.max !== undefined)).map((e) => [e.id, { ...(e.required && { required: true }), ...(e.pattern && { pattern: e.pattern }), ...(e.min !== undefined && { min: e.min }), ...(e.max !== undefined && { max: e.max }) }]));
const start = (e) => (e.type === 'dropdown' ? e.options[e.value] : e.value);
const pressed = (e) => { const o = { ...(e.keep && { keep: true }), ...(e.confirm && { confirm: e.confirm }) }; return `${q(e.action)}${Object.keys(o).length ? ', ' + q(o) : ''}`; };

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
const messageCode = (d) => `async function ${fn(d)}(player) {
  const form = new MessageFormData()
    .title(${txt(d.title)})
    .body(${txt(d.body)})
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
    const label = txt(loose + e.label), old = 'data' + dot(e.id), opt = (k, x) => (modern ? `{ ${k}: ${x} }` : x);
    loose = '';
    if (e.type === 'text') rows.push(`.textField(${rules[e.id] ? `mark(errors${dot(e.id)}, ${label})` : label}, ${txt(e.placeholder)}, ${opt('defaultValue', old)})`);
    if (e.type === 'toggle') rows.push(`.toggle(${label}, ${opt('defaultValue', old)})`);
    if (e.type === 'slider') rows.push(`.slider(${label}, ${e.min}, ${e.max}, ${modern ? `{ valueStep: ${e.step}, defaultValue: ${old} }` : `${e.step}, ${old}`})`);
    if (e.type === 'dropdown') rows.push(`.dropdown(${label}, ${q(e.options)}, ${opt('defaultValueIndex', `Math.max(0, ${q(e.options)}.indexOf(${old}))`)})`);
  }
  const read = { text: (i) => `String(values[${i}] ?? "").trim()`, toggle: (i) => `values[${i}] === true`, slider: (i) => `Number(values[${i}])`, dropdown: (i, e) => `${q(e.options)}[Number(values[${i}])] ?? ""` };
  return `async function ${fn(d)}(player) {
  let data = { ${fields.map((e) => `${key(e.id)}: ${q(start(e))}`).join(', ')} };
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

function panelCode(d) {
  const live = d.items.filter((e) => (e.type === 'label' || e.type === 'header') && txt(e.text) !== q(e.text)), fields = d.items.filter(isField), rules = rulesOf(d), any = Object.keys(rules).length > 0;
  const kind = { text: 'String', toggle: 'Boolean', slider: 'Number', dropdown: 'Number' };
  const row = (e) => ({
    header: () => `.header(${live.includes(e) ? v(e) : txt(e.text)})`, label: () => `.label(${live.includes(e) ? v(e) : txt(e.text)})`, divider: () => '.divider()', spacer: () => '.spacer()',
    image: () => `.image(${q(e.texture)}, "", { width: ${e.width} })`,
    button: () => `.button(${txt(e.text)}, () => pick(${pressed(e)}))`,
    text: () => `.textField(${txt(e.label)}, ${v(e)}${e.placeholder ? `, { description: ${txt(e.placeholder)} }` : ''})`, toggle: () => `.toggle(${txt(e.label)}, ${v(e)})`,
    slider: () => `.slider(${txt(e.label)}, ${v(e)}, ${e.min}, ${e.max}, { step: ${e.step} })`,
    dropdown: () => `.dropdown(${txt(e.label)}, ${v(e)}, ${q(e.options.map((label, value) => ({ label, value })))})`,
  }[e.type]());
  return `async function ${fn(d)}(player) {
${[...live.map((e) => `  const ${v(e)} = new ObservableString(${txt(e.text)});`), ...fields.map((e) => `  const ${v(e)} = new Observable${kind[e.type]}(${q(e.value)}, { clientWritable: true });`), ...(any ? ['  const problem = new ObservableString("");', '  const wrong = new ObservableBoolean(false);'] : [])].join('\n')}
  const read = () => ({ ${fields.map((e) => `${key(e.id)}: ${e.type === 'dropdown' ? `${q(e.options)}[${v(e)}.getData()]` : `${v(e)}.getData()`}`).join(', ')} });
  /** @type {string | undefined} */
  let next;
  /** Hace lo que manda un botón; si no se queda abierto, cierra el panel. @param {any} action @param {{ keep?: boolean, confirm?: string }} [o] */
  const pick = (action, o = {}) => system.run(() => {
    const data = read();
${any ? `    const errors = action.type === "close" ? [] : Object.values(check(${q(d.id)}, ${q(rules)}, data));
    problem.setData(errors.length ? "§c" + errors[0] : "");
    wrong.setData(errors.length > 0);
    if (errors.length) return;
` : ''}    if (o.keep && !o.confirm) {
      next = act(player, ${q(d.id)}, action, data);
      if (next === undefined) return;
    } else later = () => press(player, ${q(d.id)}, action, o, data);
    if (form.isShowing()) form.close();
  });
  /** @type {(() => Promise<string | undefined>) | undefined} */
  let later;
  const form = new CustomForm(player, ${txt(d.title)})
    ${['.closeButton()', ...d.items.map(row), ...(any ? ['.label(problem, { visible: wrong })'] : [])].join('\n    ')};
${live.length ? `  const timer = system.runInterval(() => {
    if (!player.isValid) return;
${live.map((e) => `    refresh(${v(e)}, ${txt(e.text)});`).join('\n')}
  }, 10);
  try { await showPanel(form); } finally { system.clearRun(timer); }` : '  await showPanel(form);'}
  return later ? later() : next;
}`;
}

const HELP = String.raw`
// ---------- Formularios oficiales ----------
/**
 * Pregunta antes, si hace falta, y hace lo que manda el botón. Devuelve la interfaz que hay que abrir después.
 * @param {Player} player @param {string} id @param {any} action @param {{ keep?: boolean, confirm?: string }} [o] @param {Record<string, unknown>} [data]
 * @returns {Promise<string | undefined>}
 */
async function press(player, id, action, o = {}, data) {
  const m = SCREENS[id].messages, back = o.keep ? id : undefined;
  if (o.confirm) {
    const r = await show(player, new MessageFormData().title(fill(player, SCREENS[id].title)).body(fill(player, o.confirm, data)).button1(m.yes).button2(m.no));
    if (r.selection !== 0) return back;
  }
  return act(player, id, action, data) ?? back;
}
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
const PANEL_HELP = String.raw`/** @param {CustomForm} form */
async function showPanel(form) {
  for (let i = 0; i < 40; i++) {
    if ((await form.show()) !== DataDrivenScreenClosedReason.UserBusy) return;
    await wait(5);
  }
}
/** Solo avisa al juego si el texto cambió. @param {ObservableString} o @param {string} text */
const refresh = (o, text) => { if (o.getData() !== text) o.setData(text); };
`;
const commandCode = (list) => `
// ---------- Comandos propios ----------
system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
  for (const id of ${q(list.map((d) => d.id))}) {
    customCommandRegistry.registerCommand({ name: NS + ":" + id, description: SCREENS[id].title, permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false }, ({ sourceEntity }) => {
      if (sourceEntity?.typeId === "minecraft:player") system.run(() => ui.open(/** @type {Player} */ (sourceEntity), id));
      return undefined;
    });
  }
});
`;

/** Código de las interfaces oficiales y lo que hay que importar. */
export function formsCode(list, { ui, server }) {
  if (!list.length) return { code: '', imports: [], serverImports: [] };
  const modern = atLeast(ui, '2.0.0') || /^2\.0\.0/.test(ui), panels = list.filter((d) => d.kind === 'panel'), commands = atLeast(server, '2.1.0') ? list.filter((d) => d.open.command) : [];
  if (panels.length && !atLeast(ui, CUSTOM_MIN)) bad(`«${panels[0].id}» necesita @minecraft/server-ui ${CUSTOM_MIN} o posterior y este addon usa la ${ui}. Cambia su versión o usa un menú normal.`);
  const make = { menu: menuCode, form: formCode, message: messageCode, panel: panelCode };
  const code = `${HELP}${panels.length ? PANEL_HELP : ''}
${list.map((d) => `/** ${d.title.replace(/§./g, '').replace(/[\r\n]+|\*\//g, ' ')} @param {Player} player @returns {Promise<string | undefined>} */\n${make[d.kind](d, modern)}`).join('\n\n')}

/** @type {Record<string, (player: Player) => Promise<string | undefined>>} */
const FORMS = { ${list.map((d) => `${key(d.id)}: ${fn(d)}`).join(', ')} };
${commands.length ? commandCode(commands) : ''}`;
  return { code, imports: ['MessageFormData', ...(panels.length ? ['CustomForm', 'DataDrivenScreenClosedReason', 'ObservableBoolean', 'ObservableNumber', 'ObservableString'] : [])], serverImports: commands.length ? ['CommandPermissionLevel'] : [] };
}
/** Lo que el resto del script necesita saber de una interfaz oficial. */
export const formData = (d) => ({ kind: d.kind, title: d.title, messages: d.messages, open: d.open });
