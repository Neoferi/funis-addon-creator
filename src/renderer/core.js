/** Utilidades de interfaz, puente con el sistema y estado compartido. */
import { tip, keyLabel } from './keys.js';
import { packDef } from '../shared/project.js';

/** Crea un elemento. El texto siempre se inserta como texto, nunca como HTML. */
export function h(tag, props = {}, ...kids) {
  const [head, ...cls] = tag.split('.'), [name, id] = head.split('#');
  const el = document.createElement(name || 'div');
  if (id) el.id = id;
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    // Un fallo en una acción que termina más tarde también se avisa
    if (k.startsWith('on')) el.addEventListener(k.slice(2), (e) => { const r = v.call(el, e); if (typeof r?.catch === 'function') r.catch(fail); });
    else if (k === 'style') for (const [p, x] of Object.entries(v)) { if (p.startsWith('--')) el.style.setProperty(p, x); else el.style[p] = x; }
    else if (k === 'data') Object.assign(el.dataset, v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'title') el.title = tip(v);
    else if (k in el && !k.startsWith('aria') && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(5).filter((x) => x != null && x !== false));
  return el;
}
/** Añade solo lo que exista: las partes opcionales de un panel pueden venir como false. */
export const add = (el, ...kids) => el.append(...kids.flat(5).filter((x) => x != null && x !== false));
export const fillWith = (el, ...kids) => { el.replaceChildren(); add(el, kids); };
export const $ = (s) => document.querySelector(s);

/** Llama al proceso principal. Los errores llegan como Error normales. */
export async function api(name, ...args) {
  const r = await window.funis.call(name, ...args);
  if (r.error) throw Object.assign(new Error(r.error), { code: r.code });
  return r.ok;
}

export const on = (name, fn) => window.funis.on(name, fn);
const bus = new EventTarget();
export const emit = (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail }));
/** Escucha un aviso interno. Devuelve la función que deja de escucharlo. */
export const listen = (name, fn) => { const f = (e) => fn(e.detail); bus.addEventListener(name, f); return () => bus.removeEventListener(name, f); };

export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

// ---------- Iconos (trazos propios de 16x16) ----------
const PATHS = {
  emit: 'M8 13.500v-4M5.500 13.500h5M8 6.500v-4M4.500 7.500l-2.500-2.500M11.500 7.500l2.500-2.500M6.500 8a1.500 1.500 0 0 1 3 0', drop: 'M8 2c2.500 3.200 4 5 4 7.200a4 4 0 0 1-8 0C4 7 5.500 5.200 8 2z', film: 'M2 3.500h12v9H2zM5 3.500v9M11 3.500v9M2 6.500h3M2 9.500h3M11 6.500h3M11 9.500h3', bolt: 'M9 1.500l-5 7.500h3.500l-.500 5.500 5-7.500H8.500z', wave: 'M1.500 8c2-6 4-6 6.500 0s4.500 6 6.500 0', blocks: 'M2 3h7v4H2zM5 9h9v4H5zM9 5h3M2 11h3',
  dots: 'M3.500 8v.01M8 8v.01M12.500 8v.01', help: 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zM6.200 6.200a1.800 1.800 0 1 1 2.600 1.600c-.600.300-.800.700-.800 1.300M8 11v.01',
  branch: 'M4.500 5.500v5M4.500 2a1.700 1.700 0 1 0 0 3.500 1.700 1.700 0 0 0 0-3.500zM4.500 10.500a1.700 1.700 0 1 0 0 3.500 1.700 1.700 0 0 0 0-3.500zM11.500 2a1.700 1.700 0 1 0 0 3.500 1.700 1.700 0 0 0 0-3.500zM11.500 5.500c0 3-7 1.500-7 5',
  folder: 'M1.5 4.5v8h13v-7h-7l-1.5-2h-4.5z', file: 'M3.5 1.5h6l3 3v10h-9zM9.5 1.5v3h3', search: 'M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM10.3 10.3l3.7 3.7',
  close: 'M4 4l8 8M12 4l-8 8', plus: 'M8 3v10M3 8h10', minus: 'M3 8h10', up: 'M8 13.500v-11M4 6.500l4-4 4 4', window: 'M1.500 3h13v10h-13zM1.500 5.500h13M4 8h4M4 10.500h3M10.500 8h2v2.500h-2z', refresh: 'M13 8a5 5 0 1 1-1.5-3.5M13 2v3h-3', download: 'M8 2v8M4.5 7L8 10.5 11.5 7M2.5 13.5h11',
  cube: 'M8 1.5l6 3.2v6.6l-6 3.2-6-3.2V4.700zM2 4.700l6 3.200 6-3.200M8 7.900v6.600', save: 'M2.500 2.500h9l2 2v9h-11zM5 2.500v4h5v-4M4.500 13.500v-4h7v4', back: 'M10 3L5 8l5 5',
  chevron: 'M6 4l4 4-4 4', book: 'M2.500 2.500h4.500l1 1 1-1h4.500v10h-4.500l-1 1-1-1h-4.500zM8 3.500v10', play: 'M4.500 3v10l8-5z', pause: 'M5 3v10M11 3v10', undo: 'M3 6h7a3.500 3.500 0 0 1 0 7H6M6 3L3 6l3 3',
  redo: 'M13 6H6a3.500 3.500 0 0 0 0 7h4M10 3l3 3-3 3', pencil: 'M2.500 13.500l1-3.500 7.500-7.500 2.500 2.500L6 12.500z', eraser: 'M2.500 10l6-6.500 4.500 4.500-5 5.500h-3zM5 13.500h9', bucket: 'M7 2l6 6-5 5-5.500-5.500zM3 8h9.500M14 10.500v2.500',
  pick: 'M9 4l3 3M10.500 5.500l-7 7-1.500.500.500-1.500 7-7M9.500 3.500l1.500-1.500 3 3-1.500 1.500', line: 'M3 13L13 3', rect: 'M2.500 3.500h11v9h-11z', select: 'M3 2l9 5.500-4 1-2 4z', warn: 'M8 2l6.500 11.500h-13zM8 6.500v3.500M8 12v.01', gear: 'M8 5.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM8 1.500v2M8 12.500v2M1.500 8h2M12.500 8h2M3.400 3.400l1.400 1.400M11.200 11.200l1.400 1.400M12.600 3.400l-1.400 1.400M4.800 11.200l-1.400 1.400',
  link: 'M6.500 9.500l3-3M7 4.500l1.500-1.500a3 3 0 0 1 4.500 4.500l-1.500 1.500M9 11.500l-1.500 1.500a3 3 0 0 1-4.500-4.500l1.500-1.500', trash: 'M3 4.500h10M6 4.500v-2h4v2M4.500 4.500l.500 9h6l.500-9', eye: 'M1.500 8s2.500-4.500 6.500-4.500 6.500 4.500 6.500 4.500-2.500 4.500-6.500 4.500-6.500-4.500-6.500-4.500zM8 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', eyehalf: 'M1.500 8s2.500-4.500 6.500-4.500 6.500 4.500 6.500 4.500-2.500 4.500-6.500 4.500-6.500-4.500-6.500-4.500zM5.500 8h5', swap: 'M3 5.500h10l-3-3M13 10.500H3l3 3', fill: 'M2.500 2.500h11v11h-11zM5 5h6v6H5z', power: 'M8 2v6M4.500 4a5.500 5.500 0 1 0 7 0', sound: 'M2.500 6v4h2.500l3.500 3v-10l-3.500 3zM11 5.500a4 4 0 0 1 0 5',
  image: 'M2 3h12v10H2zM2.500 11.500l3.500-4 2.500 2.500 2-2 3 3.500M10.500 5.500v.01', person: 'M8 2a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zM3 6.500h10M6.500 6.500v7M9.500 6.500v7M6.500 10h3', globe: 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zM2 8h12M8 2c-4.500 4-4.500 8 0 12M8 2c4.500 4 4.500 8 0 12', clock: 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zM8 4.500V8l2.500 1.500', camera: 'M1.500 4.500h3l1-1.500h5l1 1.500h3v8.500h-13zM8 6.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z', code: 'M5.500 4L1.500 8l4 4M10.500 4l4 4-4 4', sun: 'M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM8 1.500v1.500M8 13v1.500M1.500 8h1.500M13 8h1.500M3.500 3.500l1 1M11.500 11.500l1 1M12.500 3.500l-1 1M4.500 11.500l-1 1', spark: 'M8 1.500l1.500 5 5 1.500-5 1.500-1.500 5-1.500-5-5-1.500 5-1.500z', move: 'M8 1.500v13M1.500 8h13M6 3.500l2-2 2 2M6 12.500l2 2 2-2M3.500 6l-2 2 2 2M12.500 6l2 2-2 2', resize: 'M2.500 9v4.500h4.500M13.500 7v-4.500h-4.500M2.500 13.500l11-11', rotate: 'M13.500 8a5.500 5.500 0 1 1-2-4.200M13.500 1.500v3.500h-3.500', pivot: 'M8 5.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM8 1v3M8 12v3M1 8h3M12 8h3', bone: 'M5 11l6-6M3.500 9.500a1.800 1.800 0 1 0 1 3 1.800 1.800 0 1 0 2-2zM12.500 6.500a1.800 1.800 0 1 0-1-3 1.800 1.800 0 1 0-2 2z', copy: 'M5.500 5.500h8v8h-8zM3 10.500h-.500v-8h8v.500', mirror: 'M8 1.500v13M6 4L1.500 12H6zM10 4l4.500 8H10z', chat: 'M2 3h12v8.500H8L4.500 14.500v-3H2z', send: 'M2 8l12-5.500L10.500 14 7.500 9z', stop: 'M4 4h8v8H4z', model: 'M8 1.500l6 3.200v6.600l-6 3.200-6-3.200V4.700zM5 6.300l3 1.600 3-1.600M8 7.900v3.500', brush: 'M13.500 2.500L7 9M7 9c-2 0-2.500 1.500-2.500 3-.500 1-1.500 1-2 1 1 1 5 1.500 6-1.500 0-1-.500-2-1.500-2.500z', key: 'M8 2.500L13.500 8 8 13.500 2.500 8z', plug: 'M5.500 2v4M10.500 2v4M3.500 6h9v2a4.500 4.500 0 0 1-9 0zM8 12.500v2.500', hide: 'M2 2l12 12M4 5C2.300 6.300 1.500 8 1.500 8s2.500 4.500 6.500 4.500c1 0 2-.300 2.800-.700M7 3.600c3.500-.600 6.500 2 7.500 4.400-.400.900-1 1.700-1.700 2.400', lock: 'M4 7.500h8v6H4zM5.500 7.500v-2a2.500 2.500 0 0 1 5 0v2', next: 'M4 3v10l5-5zM11 3v10', prev: 'M12 3v10L7 8zM5 3v10', shade: 'M8 2a6 6 0 1 0 0 12zM8 2v12M8 2a6 6 0 0 1 0 12', check: 'M3 8.500l3.500 3.500L13 4.500', magnet: 'M3 2.500v5.500a5 5 0 0 0 10 0V2.500h-3v5.500a2 2 0 0 1-4 0V2.500zM3 5h3M10 5h3', reach: 'M2.500 13.500L6 7l5 1.500M11 6a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM4 13.500H1.500', bug: 'M8 4.500a3 3 0 0 0-3 3v2.500a3 3 0 0 0 6 0V7.500a3 3 0 0 0-3-3zM6 4.500l-1-2M10 4.500l1-2M5 7H2M5 9.500H2M5.500 11.500l-2 2M11 7h3M11 9.500h3M10.500 11.500l2 2', list: 'M2.500 4h1M6 4h7.500M2.500 8h1M6 8h7.500M2.500 12h1M6 12h7.500', history: 'M3 8a5 5 0 1 0 1.500-3.500M3 2.500v3h3M8 5v3l2 1.500', split: 'M2 3h12v10H2zM8 3v10', step: 'M2.500 5.500a5.500 5.500 0 0 1 10 1.500M13 3v4H9M8 11.500a1 1 0 1 0 0 2 1 1 0 0 0 0-2z', stepin: 'M8 2v7M5 6.500L8 9.500l3-3M8 12v.01M6 13.500h4', stepout: 'M8 10V2.500M5 5l3-3 3 3M6 13.500h4', lasso: 'M8 2.500c-3.500 0-6 1.700-6 4s2.500 4 6 4 6-1.700 6-4-2.500-4-6-4zM5 10c-1.500.500-2 1.500-1 2.500s1 1.500 0 2', wand: 'M2 14l7-7M11 2v3M9.500 3.500h3M13.500 7v2M12.500 8h2M7 2.500v1.500M6.300 3.300h1.500', marquee: 'M2.500 5V2.500H5M7 2.500h2M11 2.500h2.500V5M13.500 7v2M13.500 11v2.500H11M9 13.500H7M5 13.500H2.500V11M2.500 9V7', stamp: 'M6 7.500C6 6 5 5.500 5 4a3 3 0 0 1 6 0c0 1.500-1 2-1 3.500M3 10.500c0-2 1.500-3 3-3h4c1.500 0 3 1 3 3zM3.500 13.500h9', grid: 'M2.500 2.500h11v11h-11zM6.200 2.500v11M9.800 2.500v11M2.500 6.200h11M2.500 9.800h11', panel: 'M2 3h12v10H2zM6.500 3v10', used: 'M2.500 2.500h11v11h-11zM8 2.500v11M2.500 8h11M3 6l3-3M3.500 8L8 3.500M8 13l5.500-5M10.500 13.500l3-3', graph: 'M2 2.500h5v4H2zM9 9.500h5v4H9zM7 4.500h4.500v5',
};
export function icon(name, size = 16) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true'); s.classList.add('icon');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', PATHS[name] ?? PATHS.file);
  s.append(p);
  return s;
}
export const button = (label, onclick, { ic, cls = '', title, ...rest } = {}) => h('button.btn', { onclick, title: title ?? (label ? null : rest['aria-label']), class: cls, type: 'button', ...rest }, ic && icon(ic), label && h('span', {}, label));

// ---------- Avisos y diálogos ----------
export function toast(message, kind = 'info', ms = 4200) {
  const t = h('div.toast', { class: kind, role: kind === 'error' ? 'alert' : 'status' }, message);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), kind === 'error' ? ms * 2 : ms);
}
/** Anota un fallo del programa en el registro local. Los avisos normales no se anotan. */
let noted = 0;
export function note(where, e) {
  if (noted > 200 || !e || /^(Canceled|AbortError)$/.test(e.name ?? '') || /ResizeObserver loop/.test(e.message ?? '')) return;
  noted++;
  window.funis.call('errorAdd', where, { name: String(e.name ?? 'Error'), message: String(e.message ?? e).slice(0, 4000), stack: String(e.stack ?? '').slice(0, 20000), code: typeof e.code === 'string' ? e.code : '' }).catch(() => {});
}
addEventListener('error', (e) => note('error', e.error ?? { message: e.message }));
addEventListener('unhandledrejection', (e) => note('promesa', e.reason));
export const fail = (e) => { if (['TypeError', 'RangeError', 'ReferenceError'].includes(e?.name)) note('aviso', e); toast(e?.message ?? String(e), 'error'); };

/** Diálogo modal. render recibe close(valor) y devuelve el contenido. */
export function dialog(title, render, { wide = false } = {}) {
  return new Promise((resolve) => {
    let value;
    const d = h('dialog.modal', { class: wide === true ? 'wide' : wide || '', 'aria-label': title });
    const close = (v) => { value = v; d.close(); };
    d.append(h('header', {}, h('h2', {}, title), button('', () => close(), { ic: 'close', cls: 'ghost', 'aria-label': 'Cerrar' })), h('div.body', {}, render(close)));
    d.addEventListener('close', () => { d.remove(); resolve(value); });
    document.body.append(d);
    d.showModal();
    d.querySelector('[autofocus], input, select')?.focus();
  });
}
export const confirmBox = (title, message, yes, danger = false) => dialog(title, (close) => [h('p', {}, message), h('footer', {}, button('Cancelar', () => close(false)), button(yes, () => close(true), { cls: danger ? 'danger' : 'primary' }))]).then(Boolean);

export function prompt(title, label, value = '', { hint, check } = {}) {
  return dialog(title, (close) => {
    const err = h('p.error', { role: 'alert' });
    const input = h('input', { value, spellcheck: false, autofocus: true });
    const go = (e) => { e.preventDefault(); const v = input.value.trim(); const m = v ? check?.(v) : 'Escribe un valor'; if (m) { err.textContent = m; return; } close(v); };
    setTimeout(() => { const i = value.lastIndexOf('/') + 1, dot = value.indexOf('.', i); input.setSelectionRange(i, dot < 0 ? value.length : dot); });
    return h('form', { onsubmit: go }, h('label.field', {}, label, input), hint && h('p.hint', {}, hint), err, h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Aceptar')));
  });
}

export function menu(x, y, items) {
  document.querySelector('.menu')?.remove();
  const m = h('div.menu', { role: 'menu', style: { left: x + 'px', top: y + 'px' } }, items.filter(Boolean).map((i) => i === '-' ? h('hr') : h('button', { role: 'menuitem', class: i.danger ? 'danger' : '', onclick: () => { m.remove(); return i.run(); } }, h('span', {}, i.label), i.key && keyLabel(i.key) && h('kbd', {}, keyLabel(i.key)))));
  document.body.append(m);
  const r = m.getBoundingClientRect();
  if (r.right > innerWidth) m.style.left = innerWidth - r.width - 6 + 'px';
  if (r.bottom > innerHeight) m.style.top = Math.max(6, innerHeight - r.height - 6) + 'px';
  m.querySelector('button')?.focus();
  const off = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !m.contains(e.target)) { m.remove(); removeEventListener('pointerdown', off, true); removeEventListener('keydown', off, true); } };
  addEventListener('pointerdown', off, true);
  addEventListener('keydown', off, true);
}

// ---------- Estado ----------
export const state = {
  project: null, // { name, bp, rp, sp, wt }
  files: new Map(), // packId -> { files:[], dirs:[] }
  index: new Map(), // lista -> Map(id -> [packId, ruta])
  vanilla: new Map(),
  libs: null,
};
export const packs = () => ['bp', 'rp', 'sp', 'wt'].map((k) => state.project?.[k]).filter(Boolean);
export const packLabel = (kind) => packDef(kind)?.label ?? kind;
export const packOf = (id) => packs().find((p) => p.id === id);

const names = new Map();
/** Identificadores de una lista: primero los del addon, luego los vanilla. */
export function idx(list) {
  let a = names.get(list);
  if (!a) names.set(list, a = [...new Set([...(state.index.get(list)?.keys() ?? []), ...(state.vanilla.get(list)?.keys() ?? [])])]);
  return a;
}
export const isOwn = (list, id) => state.index.get(list)?.has(id) ?? false;
let indexed = Promise.resolve(), indexDone = null;
/** Al abrir un proyecto empieza una lectura nueva; al llegar el índice termina. */
export function indexing(on) {
  if (on) { indexDone?.(); indexed = new Promise((y) => { indexDone = y; setTimeout(y, 60000); }); } else { indexDone?.(); indexDone = null; }
}
/** Se cumple cuando ya se leyó todo el addon (los identificadores ya son fiables). */
export const indexReady = () => Promise.all([indexed, state.nsReady]);
/** part: data solo trae las listas que cambiaron. */
export function setIndex(which, data, part = false) {
  const lists = Object.entries(data ?? {}).map(([k, v]) => [k, new Map(v)]);
  state[which] = new Map(part ? [...state[which], ...lists] : lists);
  names.clear();
  emit('index');
}

// ---------- Modo ligero ----------
/** Menos calidad en las vistas 3D y menos trabajo a la vez, para equipos con poca memoria o sin tarjeta gráfica. */
export const lite = {
  on: false,
  start(software) {
    let v = null;
    try { v = localStorage.getItem('lite'); } catch { /* automático */ }
    lite.on = v ? v === '1' : !!software || navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 4;
  },
  set(v) { lite.on = v; try { localStorage.setItem('lite', v ? '1' : '0'); } catch { /* solo esta sesión */ } emit('lite'); },
};

const libCache = new Map();
/** Lee un archivo de las librerías instaladas. */
export async function lib(path, as = 'json') {
  const key = as + path;
  if (!libCache.has(key)) {
    libCache.set(key, fetch('app://funis/libs/' + path.split('/').map(encodeURIComponent).join('/')).then((r) => {
      if (!r.ok) throw new Error('No está en las librerías: ' + path);
      return as === 'json' ? r.json() : as === 'text' ? r.text() : r.arrayBuffer().then((b) => new Uint8Array(b));
    }));
    libCache.get(key).catch(() => libCache.delete(key));
  }
  return libCache.get(key);
}
export const clearLibs = () => libCache.clear();

export const utf8 = new TextDecoder('utf-8');
/** Texto exacto de un archivo, o null si no está en UTF-8 (reescribirlo lo dañaría). Conserva la marca BOM. */
export const strictText = (data) => { try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data); } catch { return null; } };
/** Lo más grande que se abre como texto: por encima, la ventana se pararía al leerlo y al revisarlo. */
export const MAX_TEXT = 10 * 1024 * 1024;
export const readText = async (id, rel) => utf8.decode((await api('read', id, rel, MAX_TEXT)).data);
