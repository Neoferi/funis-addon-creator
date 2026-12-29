/**
 * Interfaces de Minecraft diseñadas a la vista.
 *
 * El diseño (funis_ui/x.json, en el resource pack) es lo único que se edita. De él salen los JSON UI, las texturas y
 * el script que abre la interfaz. Medidas en píxeles de interfaz del juego; una pantalla de PC mide unos 480 × 270.
 *
 * Cómo viajan los datos:
 *  - Menús: son un ActionFormData. Los textos que cambian van como botones de más, que solo se leen.
 *  - HUD: cada dato viaja en un título con su clave y se conserva con el patrón «preserve title texts» de Bedrock Wiki.
 */
import { modify, applyEdits } from 'jsonc-parser';
import { tryJsonc } from './jsonc.js';
import { pretty } from './geo.js';
import { encodePng } from './image.js';
import { targets } from './project.js';
import { runtime, SCRIPT_MARK } from './uiscript.js';
import { isOfficial, normalizeForm, checkForm, FORM_OPS, FORM_TEMPLATES, formTemplate, formsCode, formData, actionProblems, atLeast, modern, CUSTOM_MIN } from './uiforms.js';
import { normalizeGate, needProblems, ECONOMY } from './uineed.js';

export const FOLDER = 'funis_ui/';
export const isDesign = (rel) => /^funis_ui\/[^/]+\.json$/i.test(rel);
export const SCRIPT = 'scripts/funis_ui.js';
export const KINDS = { menu: 'Menú con botones', form: 'Formulario para rellenar', hud: 'Siempre en pantalla (HUD)' };
export const TYPES = { panel: 'Panel', text: 'Texto', button: 'Botón', image: 'Imagen', bar: 'Barra', box: 'Contenedor', fields: 'Campos' };
/** Cómo reparte un contenedor lo que lleva dentro. */
export const LAYOUTS = { stack: 'Uno debajo de otro', row: 'Uno al lado de otro', grid: 'Cuadrícula', scroll: 'Lista con desplazamiento' };
/** Animaciones al aparecer, y una que se repite. */
export const ANIMS = { fade: 'Aparecer poco a poco', left: 'Entrar desde la izquierda', right: 'Entrar desde la derecha', up: 'Entrar desde abajo', down: 'Entrar desde arriba', pulse: 'Latir sin parar' };
export const STYLES = { classic: 'Clásico', flat: 'Liso', border: 'Con borde', glass: 'Cristal', slot: 'Hueco', paper: 'Pergamino', gem: 'Joya', line: 'Solo borde' };
export const ACTIONS = { close: 'Cerrar', back: 'Volver a la anterior', open: 'Abrir otra interfaz', info: 'Enseñar un texto', command: 'Ejecutar un comando', buy: 'Comprar un objeto', sell: 'Vender un objeto', hud: 'Mostrar u ocultar un HUD', event: 'Avisar a mi script', save: 'Guardar las respuestas', mission: 'Empezar o entregar una misión' };
export const FIELDS = { text: 'Texto', toggle: 'Sí o no', slider: 'Número con deslizador', dropdown: 'Lista de opciones' };
export const ANCHORS = ['top_left', 'top_middle', 'top_right', 'left_middle', 'center', 'right_middle', 'bottom_left', 'bottom_middle', 'bottom_right'];
/** Pantallas orientativas, en píxeles de interfaz: nombre, ancho, alto y margen que puede tapar el aparato (lados y arriba/abajo). */
export const SCREENS = { pc: ['Ordenador', 480, 270, 0, 0], phone: ['Teléfono', 427, 197, 22, 8], tablet: ['Tableta', 400, 300, 6, 8], console: ['Consola', 480, 270, 24, 14], small: ['Pequeña', 320, 240, 0, 0] };
const MAX = 200, ID = /^[a-z0-9_]{1,40}$/, HEX = /^#[0-9a-f]{6}$/i;
const bad = (m) => { throw new Error(m); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const DEFAULTS = {
  panel: { w: 120, h: 60, style: 'classic', color: '#8b8b8b', alpha: 1 },
  text: { w: 100, h: 10, text: 'Texto', scale: 1, color: '#ffffff', align: 'left', shadow: true, alpha: 1 },
  button: { w: 90, h: 22, text: 'Botón', icon: '', style: 'classic', color: '#5b6b8c', textColor: '#ffffff', scale: 1, alpha: 1, action: { type: 'close' }, keep: false },
  image: { w: 32, h: 32, texture: '', alpha: 1 },
  bar: { w: 100, h: 8, value: 'health', max: 'max_health', color: '#d83a3a', back: '#26262c', steps: 20, alpha: 1 },
  box: { w: 140, h: 100, layout: 'stack', gap: 4, columns: 3, align: 'left' },
  fields: { w: 200, h: 120 },
};
const ACTION = { close: {}, open: { target: '' }, command: { command: '' }, buy: { item: 'minecraft:diamond', amount: 1, price: 10, objective: 'monedas' }, sell: { item: 'minecraft:diamond', amount: 1, price: 5, objective: 'monedas' }, hud: { target: '', show: true }, event: { name: '' }, back: {}, info: { text: '' }, save: {}, mission: { mission: '' } };
const FIELD = { text: { placeholder: '', value: '' }, toggle: { value: false }, slider: { min: 0, max: 10, step: 1, value: 0 }, dropdown: { options: ['A', 'B'], value: 0 } };

const str = (v, def, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : def), num = (v, def, a = -4000, b = 4000) => (Number.isFinite(v) ? clamp(Math.round(v * 100) / 100, a, b) : def);
const list = (v) => (Array.isArray(v) ? v : []).filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()).slice(0, 50);
function act(a) {
  const type = Object.hasOwn(ACTION, a?.type ?? '') ? a.type : 'close', r = { type };
  for (const [k, v] of Object.entries(ACTION[type])) r[k] = typeof v === 'number' ? num(a[k], v, k === 'amount' ? 1 : 0, k === 'amount' ? 2304 : 1e9) : typeof v === 'boolean' ? (typeof a[k] === 'boolean' ? a[k] : v) : str(a[k], v).trim();
  if ('amount' in r) { r.amount = Math.round(r.amount); r.price = Math.round(r.price); }
  return r;
}
/** Rellena lo que falte y rechaza lo que no se pueda usar. Devuelve una copia. */
export function normalize(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) bad('El diseño no es válido');
  if (!ID.test(d.id ?? '')) bad('El identificador de la interfaz solo admite minúsculas, números y _');
  if (!ID.test(d.ns ?? '')) bad('El prefijo de la interfaz solo admite minúsculas, números y _');
  if (isOfficial(d)) return normalizeForm(d, { str, num, list, act });
  if (d.target !== undefined && d.target !== 'json-ui') bad(`Este diseño es para «${d.target}», que esta versión del programa no conoce`);
  if (!Object.hasOwn(KINDS, d.kind ?? '')) bad('«kind» debe ser: ' + Object.keys(KINDS).join(', '));
  const hud = d.kind === 'hud', size = Array.isArray(d.size) ? d.size : [];
  const o = { format: 1, ns: d.ns, id: d.id, kind: d.kind, title: str(d.title, d.id, 200), size: hud ? [480, 270] : [num(size[0], 260, 16, 1000), num(size[1], 180, 16, 1000)] };
  if (hud) { o.auto = d.auto !== false; if (d.boss && typeof d.boss === 'object') { o.boss = { type: str(d.boss.type, '', 120).trim(), radius: num(d.boss.radius, 32, 4, 128) }; o.auto = false; } } else { o.dim = d.dim !== false; const w = d.open ?? {}; o.open = { items: list(w.items), entities: list(w.entities), blocks: list(w.blocks) }; }
  o.messages = { ok: str(d.messages?.ok, 'Hecho', 300), money: str(d.messages?.money, 'No tienes suficiente', 300), items: str(d.messages?.items, 'No tienes ese objeto', 300), locked: str(d.messages?.locked, 'Todavía no puedes', 300), wait: str(d.messages?.wait, 'Espera {seconds} s', 300), back: str(d.messages?.back, 'Volver', 300) };
  if (d.kind === 'form') {
    const ids = new Set();
    o.fields = (Array.isArray(d.fields) ? d.fields : []).slice(0, 40).map((f, i) => {
      const type = Object.hasOwn(FIELD, f?.type ?? '') ? f.type : 'text', b = FIELD[type];
      let id = ID.test(f?.id ?? '') ? f.id : 'campo' + (i + 1);
      while (ids.has(id)) id = id.slice(0, 36) + '_' + (i + 1);
      ids.add(id);
      const q = { id, type, label: str(f?.label, 'Campo', 300) };
      if (type === 'text') Object.assign(q, { placeholder: str(f.placeholder, ''), value: str(f.value, '') });
      if (type === 'toggle') q.value = f.value === true;
      if (type === 'slider') { q.min = num(f.min, b.min, -1e6, 1e6); q.max = Math.max(q.min + 1, num(f.max, b.max, -1e6, 1e6)); q.step = num(f.step, 1, 0.01, 1e6); q.value = clamp(num(f.value, q.min, -1e6, 1e6), q.min, q.max); }
      if (type === 'dropdown') { q.options = list(f.options); if (!q.options.length) q.options = [...b.options]; q.value = clamp(Math.round(num(f.value, 0)), 0, q.options.length - 1); }
      return q;
    });
    o.submit = act(d.submit ?? { type: 'command', command: '' });
  }
  if (d.elements !== undefined && !Array.isArray(d.elements)) bad('«elements» debe ser una lista');
  if ((d.elements ?? []).length > MAX) bad(`Una interfaz admite hasta ${MAX} elementos`);
  const used = new Set((d.elements ?? []).map((e) => e?.id).filter((x) => ID.test(x ?? ''))), seen = new Set();
  o.elements = (d.elements ?? []).map((e) => {
    if (!e || !Object.hasOwn(DEFAULTS, e.type ?? '')) bad(`Tipo de elemento desconocido: «${e?.type}». Hay: ${Object.keys(DEFAULTS).join(', ')}`);
    const def = DEFAULTS[e.type];
    let id = ID.test(e.id ?? '') && !seen.has(e.id) ? e.id : null;
    if (!id) for (let i = 1; used.has(id = e.type + i) || seen.has(id); i++);
    seen.add(id);
    const r = { id, type: e.type, x: num(e.x, 0), y: num(e.y, 0), w: num(e.w, def.w, 1, 2000), h: num(e.h, def.h, 1, 2000) };
    if (hud) r.anchor = ANCHORS.includes(e.anchor) ? e.anchor : 'top_left';
    for (const [k, v] of Object.entries(def)) {
      if (k === 'w' || k === 'h') continue;
      if (k === 'layout') r.layout = Object.hasOwn(LAYOUTS, e.layout ?? '') ? e.layout : v; else if (k === 'gap') r.gap = num(e.gap, v, 0, 200); else if (k === 'columns') r.columns = Math.round(num(e.columns, v, 1, 20));
      else if (k === 'action') r.action = act(e.action); else if (/^(color|back|textColor)$/.test(k)) r[k] = HEX.test(e[k] ?? '') ? e[k].toLowerCase() : v;
      else if (k === 'style') r.style = Object.hasOwn(STYLES, e.style ?? '') ? e.style : v; else if (k === 'align') r.align = ['left', 'center', 'right'].includes(e.align) ? e.align : v;
      else if (k === 'alpha') r.alpha = num(e.alpha, v, 0, 1); else if (k === 'scale') r.scale = num(e.scale, v, 0.5, 6); else if (k === 'steps') r.steps = Math.round(num(e.steps, v, 2, 20));
      else if (k === 'texture' || k === 'icon') r[k] = str(e[k], '', 300).replaceAll('\\', '/').replace(/\.(png|tga|jpe?g)$/i, '').trim();
      else r[k] = typeof v === 'boolean' ? (typeof e[k] === 'boolean' ? e[k] : v) : str(typeof e[k] === 'number' ? String(e[k]) : e[k], v);
    }
    if (e.type === 'button' && !hud) { Object.assign(r, normalizeGate(e, { str, num })); if (r.fail) r.fail = 'lock'; const w = Math.round(num(e.wait, 0, 0, 86400)); if (w) r.wait = w; }
    if (e.type === 'image') { const s = Math.round(num(e.slice, 0, 0, 64)); if (s) r.slice = s; }
    if (typeof e.in === 'string' && ID.test(e.in)) r.in = e.in;
    if (Object.hasOwn(ANIMS, e.anim?.type ?? '')) { r.anim = { type: e.anim.type, time: num(e.anim.time, e.anim.type === 'pulse' ? 1 : 0.3, 0.05, 10) }; const w = num(e.anim.delay, 0, 0, 10); if (w && e.anim.type !== 'pulse') r.anim.delay = w; }
    if (typeof e.name === 'string' && e.name.trim()) r.name = e.name.trim().slice(0, 60);
    if (e.locked === true) r.locked = true;
    return r;
  });
  // Dentro de qué va cada pieza: solo de un contenedor que exista, y sin que uno acabe dentro de sí mismo
  const by = new Map(o.elements.map((e) => [e.id, e]));
  for (const e of o.elements) { const was = new Set([e.id]); for (let p = e; p.in !== undefined; p = by.get(p.in)) if (by.get(p.in)?.type !== 'box' || was.has(p.in)) { delete p.in; break; } else was.add(p.in); }
  return o;
}
export const parseDesign = (text) => normalize(tryJsonc(text) ?? bad('El archivo del diseño no es un JSON válido'));
export const printDesign = (d) => pretty(normalize(d));

// ---------- Colocación ----------
const FRAC = { left: 0, middle: 0.5, center: 0.5, right: 1, top: 0, bottom: 1 };
const frac = (a) => (a === 'center' ? [0.5, 0.5] : a.startsWith('top') || a.startsWith('bottom') ? [FRAC[a.split('_')[1]], FRAC[a.split('_')[0]]] : [FRAC[a.split('_')[0]], 0.5]);
export const childrenOf = (d, id) => d.elements.filter((e) => e.in === id);
/** Una pieza y todo lo que lleva dentro. */
export const withInside = (d, l) => { const out = new Set(l); for (const e of out) if (e.type === 'box') childrenOf(d, e.id).forEach((c) => out.add(c)); return d.elements.filter((e) => out.has(e)); };
/** Ancho que queda para el contenido: la barra de desplazamiento ocupa 8. */
const innerW = (b) => b.w - (b.layout === 'scroll' ? 8 : 0);
/** Sitio de cada pieza dentro de su contenedor, y lo que ocupa todo junto. Lo usan la vista y el juego. */
export function flow(d, b) {
  const kids = childrenOf(d, b.id), at = new Map(), f = { left: 0, center: 0.5, right: 1 }[b.align], W = innerW(b);
  if (b.layout === 'grid') { const cw = Math.max(0, ...kids.map((e) => e.w)), ch = Math.max(0, ...kids.map((e) => e.h)); kids.forEach((e, i) => at.set(e.id, [(i % b.columns) * (cw + b.gap) + (cw - e.w) * f, Math.floor(i / b.columns) * (ch + b.gap) + (ch - e.h) * f])); const c = Math.min(b.columns, kids.length), r = Math.ceil(kids.length / b.columns); return { kids, at, cell: [cw, ch], size: [c * cw + Math.max(0, c - 1) * b.gap, r * ch + Math.max(0, r - 1) * b.gap] }; }
  let n = 0; const row = b.layout === 'row';
  for (const e of kids) { at.set(e.id, row ? [n, (b.h - e.h) * f] : [(W - e.w) * f, n]); n += (row ? e.w : e.h) + b.gap; }
  n = Math.max(0, n - b.gap); return { kids, at, size: row ? [n, Math.max(0, ...kids.map((e) => e.h))] : [Math.max(0, ...kids.map((e) => e.w)), n] };
}
const boxOf = (d, e) => (e.in === undefined ? undefined : d.elements.find((x) => x.id === e.in));
/** Trozo visible de un elemento: lo que recortan las listas con desplazamiento en las que está, o null si no recortan. */
export function clipOf(d, e, W, H, moved) { let c = null; for (let b = boxOf(d, e); b; b = boxOf(d, b)) if (b.layout === 'scroll') { const r = rectOf(d, b, W, H, moved); c = c ? [Math.max(c[0], r[0]), Math.max(c[1], r[1]), Math.min(c[2], r[0] + r[2]), Math.min(c[3], r[1] + r[3])] : [r[0], r[1], r[0] + r[2], r[1] + r[3]]; } return c && [c[0], c[1], Math.max(0, c[2] - c[0]), Math.max(0, c[3] - c[1])]; }
/** Rectángulo de un elemento en una pantalla (HUD) o en su ventana. moved: cuánto se ha bajado cada lista. */
export function rectOf(d, e, W = d.size[0], H = d.size[1], moved) {
  const b = boxOf(d, e); if (b) { const r = rectOf(d, b, W, H, moved), p = flow(d, b).at.get(e.id); return [r[0] + p[0], r[1] + p[1] - (moved?.get(b.id) ?? 0), e.w, e.h]; }
  const [fx, fy] = d.kind === 'hud' ? frac(e.anchor) : [0, 0]; return [W * fx - e.w * fx + e.x, H * fy - e.h * fy + e.y, e.w, e.h];
}
/** Lleva un elemento a una posición de la pantalla. En un HUD se engancha a la zona más cercana para que valga en cualquier tamaño. */
export function placeAt(d, e, x, y, W, H) {
  if (d.kind !== 'hud') { e.x = Math.round(x); e.y = Math.round(y); return; }
  const c = (v, s, t) => { const m = (v + s / 2) / t; return m < 1 / 3 ? 0 : m > 2 / 3 ? 2 : 1; };
  e.anchor = ANCHORS[c(y, e.h, H) * 3 + c(x, e.w, W)];
  const [fx, fy] = frac(e.anchor);
  e.x = Math.round(x - W * fx + e.w * fx); e.y = Math.round(y - H * fy + e.h * fy);
}

// ---------- Letra del juego ----------
const WIDE = { i: 2, l: 3, t: 4, k: 5, f: 5, I: 4, ' ': 4, '!': 2, '"': 5, "'": 3, '(': 5, ')': 5, '*': 5, ',': 2, '.': 2, ':': 2, ';': 2, '<': 5, '>': 5, '@': 7, '[': 4, ']': 4, '`': 3, '{': 5, '|': 2, '}': 5, '~': 7, 'í': 3, '¡': 2 };
export const LINE = 10;
export const charWidth = (c) => WIDE[c] ?? (c.codePointAt(0) > 0x2e80 ? 9 : 6);
export const plain = (s) => s.replace(/§./gu, '');
export const textWidth = (s) => [...plain(s)].reduce((n, c) => n + charWidth(c), 0);
/** Parte un texto en renglones como lo hará el juego (aproximado). */
export function wrapText(s, w) {
  const out = [];
  for (const line of s.split('\n')) {
    let cur = '';
    for (const word of line.split(/(?<= )/)) {
      if (cur && textWidth((cur + word).trimEnd()) > w) { out.push(cur.trimEnd()); cur = ''; }
      let rest = word;
      while (textWidth(rest.trimEnd()) > w && [...rest].length > 1) { let k = '', n = 0; for (const c of rest) { if (n + charWidth(c) > w && k) break; k += c; n += charWidth(c); } out.push(k); rest = rest.slice(k.length); }
      cur += rest;
    }
    out.push(cur.trimEnd());
  }
  return out;
}
/** Sitio del icono y del texto dentro de un botón: lo usan por igual la vista previa y el juego. */
export function buttonParts(e) {
  const has = !!e.text.trim(), pad = 4, lh = LINE * e.scale;
  if (!e.icon) { const n = wrapText(e.text, (e.w - pad * 2) / e.scale).length; return { icon: null, text: has ? [pad, Math.round((e.h - n * lh) / 2) + 1, e.w - pad * 2, n * lh, 'center'] : null }; }
  if (!has) { const s = Math.max(4, Math.min(e.w, e.h) - 6); return { icon: [Math.round((e.w - s) / 2), Math.round((e.h - s) / 2), s], text: null }; }
  if (e.h >= 34 && e.h > e.w * 0.45) { const n = wrapText(e.text, (e.w - pad * 2) / e.scale).length, s = Math.max(8, Math.min(e.w - 8, e.h - n * lh - 9)), y = Math.round((e.h - s - n * lh - 2) / 2); return { icon: [Math.round((e.w - s) / 2), y, s], text: [pad, y + s + 2, e.w - pad * 2, n * lh, 'center'] }; }
  const s = Math.max(4, Math.min(32, e.h - 6)), w = Math.max(4, e.w - s - 12), n = wrapText(e.text, w / e.scale).length;
  return { icon: [4, Math.round((e.h - s) / 2), s], text: [s + 8, Math.round((e.h - n * lh) / 2) + 1, w, n * lh, 'left'] };
}

// ---------- Texturas de los estilos ----------
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** f > 0 aclara y f < 0 oscurece. */
const tone = (c, f) => c.map((v) => Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)));
export const SLICE = { classic: 3, flat: 1, border: 2, glass: 2, slot: 2, paper: 4, gem: 4, line: 2, solid: 0 };
/** Dibuja la textura de 16 × 16 de un estilo. state: n (normal), h (encima) o p (pulsado). */
export function skin(style, color, state = 'n') {
  const N = 16, data = new Uint8ClampedArray(N * N * 4);
  let c = rgb(color);
  if (state === 'h') c = tone(c, 0.18); if (state === 'p') c = tone(c, -0.22);
  const R = { classic: [[tone(c, -0.75)], [tone(c, 0.5), tone(c, -0.4)], [tone(c, 0.14), tone(c, -0.14)]], flat: [], border: [[tone(c, -0.55)], [tone(c, 0.4)]], glass: [[tone(c, 0.55), null, 220], [tone(c, 0.12), null, 165]], slot: [[tone(c, -0.62), tone(c, 0.35)], [tone(c, -0.3), tone(c, 0.08)]], paper: [[tone(c, -0.6)], [tone(c, -0.28)], [tone(c, 0.3)], [tone(c, -0.06)]], gem: [[tone(c, -0.72)], [tone(c, 0.65), tone(c, 0.2)], [tone(c, -0.45)], [tone(c, -0.15)]], line: [[c], [tone(c, -0.35)]], solid: [] }[style] ?? [];
  const cut = { flat: 0, border: 1, glass: 1, paper: 2, gem: 2, classic: 1 }[style] ?? 0, fillA = style === 'glass' ? 140 : style === 'line' ? 0 : 255;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const X = N - 1 - x, Y = N - 1 - y, r = Math.min(x, y, X, Y), p = (y * N + x) * 4;
    if (Math.min(x, X) + Math.min(y, Y) < cut) continue;
    const q = R[r];
    let col = c, a = fillA;
    if (q) { const light = state === 'p' ? r === X || r === Y : r === x || r === y; col = q[1] && !light ? q[1] : q[0]; a = q[2] ?? 255; }
    if (state === 'h' && r === 0 && style !== 'solid') col = [255, 255, 255];
    data.set([...col, a], p);
  }
  return { width: N, height: N, data };
}
const skinName = (style, color, state) => `${style}_${color.slice(1)}_${state}`;
const skinsOf = (d) => { const m = new Map(), put = (s, c, st) => m.set(skinName(s, c, st), [s, c, st]); if (d.dim) put('solid', '#000000', 'n'); for (const e of d.elements) { if (e.type === 'panel') put(e.style, e.color, 'n'); if (e.type === 'button') for (const s of 'nhp') put(e.style, e.color, s); if (e.type === 'bar') { put('solid', e.color, 'n'); put('solid', e.back, 'n'); } } return m; };

// ---------- Datos que cambian ----------
/** ¿El texto lleva datos como {health}, o empieza por un signo que el juego interpretaría? */
export const isLive = (t) => /\{[a-z_]+(:[^{}]+)?\}/.test(t) || /^[#$@]/.test(t);
/** Orden de los botones del formulario: primero los que se pulsan y después los que solo llevan datos. */
export function slots(d) {
  const buttons = d.elements.filter((e) => e.type === 'button' && e.action.type !== 'close'), live = d.elements.filter((e) => (e.type === 'text' && isLive(e.text)) || e.type === 'bar' || (e.type === 'button' && e.action.type === 'close' && isLive(e.text)));
  return { buttons, live, at: new Map([...buttons, ...live].map((e, i) => [e.id, i])) };
}

// ---------- JSON UI ----------
const space = (d) => `${d.ns}__${d.id}`, keyOf = (d, part) => `fui:${d.ns}.${d.id}${part ? '.' + part : ''};`;
const near = (v) => +v.toFixed(3), col = (h) => rgb(h).map((v) => near(v / 255));
const has = (prop, key) => `(not ((${prop} - '${key}') = ${prop}))`;
const COLL = 'form_buttons', FORM_TEXT = { binding_name: '#form_button_text', binding_type: 'collection', binding_collection_name: COLL };
/** «%mi.clave»: texto de los archivos de idioma. */
const KEY = /^%[\w.:-]+$/;
/** Píxeles que recorre una pieza al entrar. */
export const SLIDE = 40;
const LETTERS = 'ABCDEFGHIJKLMNOPQRST';
/** Guarda en #preserved_text el último título que lleve esa clave. */
const keeper = (key) => ({ type: 'panel', size: [0, 0], property_bag: { '#preserved_text': '' }, bindings: [{ binding_name: '#hud_title_text_string' }, { binding_name: '#hud_title_text_string', binding_name_override: '#preserved_text', binding_condition: 'visibility_changed' }, { binding_type: 'view', source_property_name: `(not (#hud_title_text_string = #preserved_text) and ${has('#hud_title_text_string', key)})`, target_property_name: '#visible' }] });

function screenOf(d) {
  const tex = (s, c, st = 'n') => `textures/ui/fui_${d.ns}/${skinName(s, c, st)}`, hud = d.kind === 'hud', { at } = slots(d), uid = space(d);
  const put = (x, y, w, h, layer, a = 'top_left') => ({ size: [w, h], anchor_from: a, anchor_to: a, offset: [x, y], layer });
  const pic = (texture, o) => ({ type: 'image', texture, keep_ratio: false, ...o }), alpha = (e) => (e.alpha < 1 ? { alpha: e.alpha } : {});
  const label = (text, e, color, align, o) => ({ type: 'label', ...(KEY.test(text) ? { text: text.slice(1), localize: true } : { text, localize: false }), color: col(color), text_alignment: align, ...(e.scale !== 1 ? { font_scale_factor: e.scale } : {}), ...o });
  const defs = {}, coll = hud ? {} : { collection_name: COLL };
  /** Animación de entrada: parte de un sitio o de ser invisible y acaba donde el diseño dice. */
  const moving = (e, base) => {
    const a = e.anim; if (!a) return {};
    const id = 'a_' + e.id, link = (k) => `@${uid}.${k}`, wait = (then) => { if (!a.delay) return then; defs[id + '_w'] = { ...defs[then], duration: a.delay, to: defs[then].from, easing: 'linear', next: link(then) }; return id + '_w'; };
    if (a.type === 'pulse') { const t = e.alpha ?? 1; defs[id] = { anim_type: 'alpha', easing: 'in_out_sine', duration: a.time / 2, from: t, to: near(t * 0.35), next: link(id + '_b') }; defs[id + '_b'] = { ...defs[id], from: near(t * 0.35), to: t, next: link(id) }; return { alpha: link(id), propagate_alpha: true }; }
    if (a.type === 'fade') { defs[id] = { anim_type: 'alpha', easing: 'linear', duration: a.time, from: 0, to: e.alpha ?? 1 }; return { alpha: link(wait(id)), propagate_alpha: true }; }
    const [dx, dy] = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1] }[a.type], [x, y] = base; defs[id] = { anim_type: 'offset', easing: 'out_cubic', duration: a.time, from: [x + dx * SLIDE, y + dy * SLIDE], to: [x, y] }; return { offset: link(wait(id)) };
  };
  const roots = [], inside = new Map();
  const build = (e, i) => {
    const z = 2 + i * 4, name = 'e_' + e.id, b = boxOf(d, e), box0 = b ? put(0, 0, e.w, e.h, z, b.layout === 'grid' ? { left: 'top_left', center: 'center', right: 'bottom_right' }[b.align] : b.layout === 'row' ? { left: 'top_left', center: 'left_middle', right: 'bottom_left' }[b.align] : { left: 'top_left', center: 'top_middle', right: 'top_right' }[b.align]) : put(e.x, e.y, e.w, e.h, z, hud ? e.anchor : 'top_left'), box = { ...box0, ...moving(e, box0.offset) }, n = at.get(e.id);
    if (e.type === 'box') {
      const { cell } = flow(d, e), kids = inside.get(e.id) ?? [], gap = (k, s) => ({ ['g' + k]: { type: 'panel', size: s } }), join = (l, s) => l.flatMap((c, k) => (k && e.gap ? [gap(k, s), c] : [c]));
      const stack = (dir, size, l, o) => ({ type: 'stack_panel', orientation: dir, size, ...coll, ...o, controls: l });
      if (e.layout === 'stack') return { [name]: stack('vertical', [e.w, e.h], join(kids, [1, e.gap]), box) };
      if (e.layout === 'row') return { [name]: stack('horizontal', [e.w, e.h], join(kids, [e.gap, 1]), box) };
      if (e.layout === 'grid') { const rows = []; for (let k = 0; k < kids.length; k += e.columns) rows.push({ ['f' + rows.length]: stack('horizontal', [e.w, cell[1]], join(kids.slice(k, k + e.columns).map((c, j) => ({ ['c' + j]: { type: 'panel', size: cell, controls: [c] } })), [e.gap, 1]), {}) }); return { [name]: stack('vertical', [e.w, e.h], join(rows, [1, e.gap]), box) }; }
      defs['s_' + e.id] = stack('vertical', ['100%', '100%c'], join(kids, [1, e.gap]), { anchor_from: 'top_left', anchor_to: 'top_left' });
      return { [name + '@common.scrolling_panel']: { ...box, $show_background: false, $scrolling_content: `${uid}.s_${e.id}`, $scroll_size: [5, '100% - 4px'], $scrolling_pane_size: ['100% - 8px', '100%'], $scrolling_pane_offset: [0, 0], $scroll_bar_right_padding_size: [0, 0] } };
    }
    if (e.type === 'panel') return { [name]: pic(tex(e.style, e.color), { ...alpha(e), ...box }) };
    if (e.type === 'image') return { [name]: pic(e.texture || 'textures/misc/missing_texture', { ...alpha(e), ...box, ...(e.slice ? { nineslice_size: e.slice } : {}) }) };
    if (e.type === 'fields') return { [name + '@server_form.custom_form_panel']: box };
    if (e.type === 'text') {
      const o = { ...alpha(e), ...box, shadow: e.shadow };
      if (!isLive(e.text) || d.kind === 'form') return { [name]: label(e.text, e, e.color, e.align, o) };
      if (!hud) return { [name]: { ...label('#form_button_text', e, e.color, e.align, o), collection_index: n, bindings: [FORM_TEXT] } };
      const key = keyOf(d, e.id), data = `${uid}_${e.id}_data`;
      return { [name]: { ...label('#text', e, e.color, e.align, o), controls: [{ [data]: keeper(key) }], bindings: [{ binding_type: 'view', source_control_name: data, source_property_name: `(#preserved_text - '${key}')`, target_property_name: '#text' }] } };
    }
    if (e.type === 'bar') {
      const data = `${uid}_${e.id}_data`, cut = (k) => Math.round((k * (e.w - 2)) / e.steps);
      const seg = Array.from({ length: e.steps }, (_, k) => ({ ['s' + k]: pic(tex('solid', e.color), { ...put(1 + cut(k), 1, Math.max(1, cut(k + 1) - cut(k)), Math.max(1, e.h - 2), 2), ...(hud ? { bindings: [{ binding_type: 'view', source_control_name: data, resolve_sibling_scope: true, source_property_name: has('#preserved_text', LETTERS[k]), target_property_name: '#visible' }] } : { collection_index: n, bindings: [FORM_TEXT, { binding_type: 'view', source_property_name: has('#form_button_text', LETTERS[k]), target_property_name: '#visible' }] }) }) }));
      return { [name]: { type: 'panel', ...(e.alpha < 1 ? { alpha: e.alpha, propagate_alpha: true } : {}), ...box, controls: [...(hud ? [{ [data]: keeper(keyOf(d, e.id)) }] : []), { back: pic(tex('solid', e.back), put(0, 0, e.w, e.h, 1)) }, ...seg] } };
    }
    // Botón: tres aspectos con el mismo contenido
    const p = buttonParts(e), live = n !== undefined && isLive(e.text), shut = e.action.type === 'close';
    const face = (st) => pic(tex(e.style, e.color, st), { size: ['100%', '100%'], layer: 1, ...alpha(e), controls: [p.icon && { icon: pic(e.icon, put(p.icon[0], p.icon[1], p.icon[2], p.icon[2], 1)) }, p.text && { label: { ...label(live ? '#form_button_text' : e.text, e, e.textColor, p.text[4], { ...put(p.text[0], p.text[1], p.text[2], p.text[3], 2), shadow: true }), ...(live ? { collection_index: n, bindings: [FORM_TEXT] } : {}) } }].filter(Boolean) });
    return { [name + '@common.button']: { ...box, $pressed_button_name: shut || hud ? 'button.menu_exit' : 'button.form_button_click', ...(shut || hud ? {} : { collection_index: n, bindings: [{ binding_type: 'collection_details', binding_collection_name: COLL }] }), controls: [{ default: face('n') }, { hover: face('h') }, { pressed: face('p') }] } };
  };
  // De dentro afuera: lo que va en un contenedor se prepara antes que él
  const deep = (e) => { let n = 0; for (let b = boxOf(d, e); b; b = boxOf(d, b)) n++; return n; }, made = new Map();
  for (const [e, i] of d.elements.map((e, i) => [e, i]).sort((a, b) => deep(b[0]) - deep(a[0]) || a[1] - b[1])) { const c = build(e, i); made.set(e.id, c); if (e.in !== undefined) inside.set(e.in, [...(inside.get(e.in) ?? []), c]); }
  for (const e of d.elements) if (e.in === undefined) roots.push(made.get(e.id));
  const controls = roots;
  const all = { size: ['100%', '100%'] };
  if (hud) return { namespace: uid, main: { type: 'panel', ...all, controls: [{ [uid + '_show']: keeper(keyOf(d)) }, { content: { type: 'panel', ...all, controls, bindings: [{ binding_type: 'view', source_control_name: uid + '_show', resolve_sibling_scope: true, source_property_name: has('#preserved_text', 'ON'), target_property_name: '#visible' }] } }] }, ...defs };
  return { namespace: uid, main: { type: 'panel', size: d.size, anchor_from: 'center', anchor_to: 'center', layer: 10, bindings: [{ binding_name: '#title_text' }, { binding_type: 'view', source_property_name: has('#title_text', keyOf(d)), target_property_name: '#visible' }], controls: [d.dim && { dim: pic(tex('solid', '#000000'), { size: [4000, 4000], alpha: 0.55, layer: 0 }) }, { content: { type: 'collection_panel', ...all, collection_name: COLL, layer: 1, controls } }].filter(Boolean) }, ...defs };
}

/** Partes que se añaden a los archivos del juego. Todo lo demás de esos archivos se respeta. */
const HIDE = (prop) => [{ array_name: 'bindings', operation: 'insert_back', value: [{ binding_name: prop }, { binding_type: 'view', source_property_name: `((${prop} - 'fui:') = ${prop})`, target_property_name: '#visible' }] }];
const ours = (m) => /'fui:'|__fui\./.test(JSON.stringify(m));
function hooks(list) {
  const by = Map.groupBy(list, (d) => d.ns), insert = (value) => [{ array_name: 'controls', operation: 'insert_back', value }], ns = [...by.keys()].filter((k) => by.get(k).some((d) => d.kind !== 'hud')), huds = [...by.keys()].filter((k) => by.get(k).some((d) => d.kind === 'hud'));
  return {
    'ui/server_form.json': { namespace: 'server_form', defs: { main_screen_content: ns.length ? insert(ns.map((k) => ({ [`${k}_fui_forms`]: { type: 'panel', factory: { name: 'server_form_factory', control_ids: { long_form: `@${k}__fui.menus`, custom_form: `@${k}__fui.forms` } } } }))) : [], long_form: ns.length ? HIDE('#title_text') : [], custom_form: ns.length ? HIDE('#title_text') : [] } },
    'ui/hud_screen.json': { namespace: 'hud', defs: { root_panel: huds.length ? insert(huds.map((k) => ({ [`${k}_fui_huds@${k}__fui.huds`]: {} }))) : [], hud_title_text: huds.length ? HIDE('#hud_title_text_string') : [] } },
  };
}
const optsOf = (t) => ({ formattingOptions: { insertSpaces: !/^\t/m.test(t), tabSize: /^( +)\S/m.exec(t)?.[1].length ?? 2, eol: t.includes('\r\n') ? '\r\n' : '\n' } });
const put = (t, path, v) => applyEdits(t, modify(t, path, v, optsOf(t)));
const objectIn = (t, name) => { const j = tryJsonc(t); return j && typeof j === 'object' && !Array.isArray(j) ? j : bad(`«${name}» tiene errores. Corrígelo antes de guardar la interfaz.`); };

function mergeHook(text, name, { namespace, defs }) {
  const any = Object.values(defs).some((l) => l.length);
  if (text === null) { if (!any) return null; text = pretty({ namespace }); }
  for (const [key, want] of Object.entries(defs)) {
    const now = objectIn(text, name)[key], old = Array.isArray(now?.modifications) ? now.modifications : [], next = [...old.filter((m) => !ours(m)), ...want];
    if (JSON.stringify(old) === JSON.stringify(next)) continue;
    if (now && typeof now === 'object') text = next.length || Object.keys(now).length > 1 ? put(text, [key, 'modifications'], next.length ? next : undefined) : put(text, [key], undefined); else text = put(text, [key], { modifications: next });
  }
  return text;
}
function mergeDefs(text, files) {
  const name = 'ui/_ui_defs.json';
  if (text === null) return files.length ? pretty({ ui_defs: files }) : null;
  const old = objectIn(text, name).ui_defs, now = Array.isArray(old) ? old : [], next = [...now.filter((f) => !/^ui\/fui_/.test(f)), ...files];
  return JSON.stringify(now) === JSON.stringify(next) ? text : put(text, ['ui_defs'], next);
}

// ---------- Script ----------
function dataOf(d, o_) {
  if (isOfficial(d)) return formData(d, o_);
  const { buttons, live } = slots(d), o = { key: keyOf(d), kind: d.kind, title: d.title, messages: d.messages };
  const info = (e) => (e.type === 'bar' ? { bar: e.value, max: e.max, steps: e.steps } : { text: e.text });
  if (d.kind === 'hud') return { ...o, auto: d.auto, ...(d.boss ? { boss: d.boss } : {}), live: live.filter((e) => e.type !== 'button').map((e) => ({ key: keyOf(d, e.id), ...info(e) })) };
  Object.assign(o, { open: d.open });
  if (d.kind === 'form') return { ...o, fields: d.fields, submit: d.submit };
  return { ...o, buttons: buttons.map((e) => ({ id: e.id, text: e.text, action: e.action, ...(e.keep ? { keep: true } : {}), ...(e.need ? { need: e.need, reason: e.reason } : {}), ...(e.wait ? { wait: e.wait } : {}) })), live: live.map(info) };
}
/** Sistemas de juego y criaturas que usan las interfaces. */
export function usesOf(list) {
  const all = list.flatMap((d) => [d, ...(d.items ?? d.elements)]).flatMap((e) => [e, ...(e.entries ?? [])]), acts = [...all.map((e) => e.action), ...list.map((d) => d.submit)].filter(Boolean), needs = all.flatMap((e) => e.need ?? []), text = JSON.stringify(list);
  return { economy: text.includes(ECONOMY), missions: needs.some((n) => n.type === 'mission') || acts.some((a) => a.type === 'mission') || all.some((e) => e.source === 'missions'), kills: [...new Set([...needs.filter((n) => n.type === 'kills').map((n) => n.entity), ...[...text.matchAll(/\{kills:([a-z0-9_.-]+:[a-z0-9_./-]+)\}/g)].map((x) => x[1])])] };
}
const SYSTEM = { economy: 'economia', missions: 'misiones' };
export const hasSystem = (exists, id) => ['js', 'ts'].some((x) => exists('BP', `scripts/sistemas/${id}/index.${x}`));
function scriptOf(list, { major, ui, server }, { exists, pack }) { const u = usesOf(list), on = (k) => u[k] && hasSystem(exists, SYSTEM[k]); return runtime({ forms: formsCode(list.filter(isOfficial), { ui, server }), ns: list[0].ns, screens: Object.fromEntries(list.map((d) => [d.id, dataOf(d, { ui, pack })])), modern: major >= 2, kills: u.kills, economy: on('economy'), missions: on('missions') }); }

/** Módulo de scripts y dependencias que necesita la interfaz. */
function mergeManifest(text, uuid) {
  const m = objectIn(text, 'manifest.json'), deps = Array.isArray(m.dependencies) ? m.dependencies : [], ver = (n) => { const v = deps.find((d) => d?.module_name === n)?.version; return v === undefined ? null : [].concat(v).join('.'); };
  const list = targets(), cmp = (a, b) => a.localeCompare(b, 'en', { numeric: true }), min = [].concat(m.header?.min_engine_version ?? list[0].v).join('.'), t = list.find((x) => cmp(x.v, min) <= 0) ?? list.at(-1), s = ver('@minecraft/server');
  const mate = s && (list.find((x) => x.server === s || x.serverBeta === s) ?? null), beta = /beta/.test(s ?? ''), need = [];
  if (!s) need.push({ module_name: '@minecraft/server', version: t.server });
  if (!ver('@minecraft/server-ui')) need.push({ module_name: '@minecraft/server-ui', version: beta ? (mate ?? t).uiBeta : (mate ?? t).ui });
  if (need.length) text = put(text, ['dependencies'], [...deps, ...need]);
  const mods = Array.isArray(m.modules) ? m.modules : [], script = mods.find((x) => x?.type === 'script');
  if (!script) text = put(text, ['modules'], [...mods, { type: 'script', language: 'javascript', uuid: uuid(), version: [1, 0, 0], entry: 'scripts/main.js' }]);
  const u = ver('@minecraft/server-ui') ?? need.find((x) => x.module_name.endsWith('-ui')).version;
  return { text, entry: typeof script?.entry === 'string' ? script.entry : 'scripts/main.js', major: parseInt(u, 10) || 2, ui: u, server: s ?? need[0].version };
}
/**
 * Añade a un manifest el módulo de scripts, y @minecraft/server si tampoco estaba. No toca nada más.
 * @returns {string|null} el texto nuevo, o null si ya tenía el módulo
 */
export function addScriptModule(text, entry, uuid) {
  const m = objectIn(text, 'manifest.json'), mods = Array.isArray(m.modules) ? m.modules : [], deps = Array.isArray(m.dependencies) ? m.dependencies : [];
  if (mods.some((x) => x?.type === 'script')) return null;
  if (!deps.some((d) => d?.module_name === '@minecraft/server')) {
    const list = targets(), min = [].concat(m.header?.min_engine_version ?? list[0].v).join('.'), t = list.find((x) => x.v.localeCompare(min, 'en', { numeric: true }) <= 0) ?? list.at(-1);
    text = put(text, ['dependencies'], [...deps, { module_name: '@minecraft/server', version: t.server }]);
  }
  return put(text, ['modules'], [...mods, { type: 'script', language: 'javascript', uuid, version: [1, 0, 0], entry: entry.replace(/\.ts$/i, '.js') }]);
}
function mergeEntry(text, entry) {
  const up = entry.split('/').slice(1, -1).map(() => '..').join('/'), path = up ? up + '/funis_ui.js' : './funis_ui.js';
  if (text !== null && text.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '').includes('funis_ui')) return text;
  const bom = text?.startsWith('\uFEFF') ? '\uFEFF' : '', eol = text?.includes('\r\n') ? '\r\n' : '\n';
  return `${bom}import "${path}";${eol}${(text ?? '').slice(bom.length)}`;
}

/**
 * Calcula todos los archivos que hacen falta para que los diseños funcionen en el juego. No escribe nada.
 * @param {object[]} designs todos los diseños del proyecto
 * @param {(pack:'BP'|'RP', rel:string)=>Promise<string|null>} read texto de un archivo, o null si no existe
 * @param {(pack:string, rel:string)=>boolean} exists
 * @returns {Promise<{writes:{pack,path,data}[], keep:Set<string>}>} keep: archivos generados que siguen en uso
 */
export async function buildUi(designs, { read, exists, bp = true, uuid = () => crypto.randomUUID() }) {
  const list = designs.map(normalize), seen = new Set(), writes = [], keep = new Set();
  for (const d of list) { const k = `${d.ns}:${d.id}`; if (seen.has(k)) bad(`Hay dos interfaces con el identificador «${d.id}»`); seen.add(k); }
  if (new Set(list.map((d) => d.ns)).size > 1) bad('Todas las interfaces de un addon deben usar el mismo prefijo');
  const text = async (pack, path, data) => { if (data !== null && await read(pack, path) !== data) writes.push({ pack, path, data }); };
  const files = [], ns = list[0]?.ns, free = list.filter((d) => !isOfficial(d)); // los oficiales no necesitan nada en el resource pack
  for (const d of free) { const f = `ui/fui_${ns}/${d.id}.json`; files.push(f); await text('RP', f, pretty(screenOf(d))); }
  if (free.length) {
    const f = `ui/fui_${ns}/_index.json`, of = (kind) => free.filter((d) => d.kind === kind).map((d) => ({ [`${d.id}@${space(d)}.main`]: {} })), all = (kind, size) => ({ type: 'panel', size, controls: of(kind) });
    files.push(f);
    await text('RP', f, pretty({ namespace: `${ns}__fui`, menus: all('menu', [1000, 1000]), forms: all('form', [1000, 1000]), huds: all('hud', ['100%', '100%']) }));
  }
  files.forEach((f) => keep.add(f));
  const h = hooks(free);
  for (const [f, x] of Object.entries(h)) await text('RP', f, mergeHook(await read('RP', f), f, x));
  await text('RP', 'ui/_ui_defs.json', mergeDefs(await read('RP', 'ui/_ui_defs.json'), files));
  for (const d of free) for (const [name, [s, c, st]] of skinsOf(d)) {
    const f = `textures/ui/fui_${ns}/${name}`;
    if (keep.has(f + '.png')) continue;
    keep.add(f + '.png'); keep.add(f + '.json');
    if (!exists('RP', f + '.png')) writes.push({ pack: 'RP', path: f + '.png', data: await encodePng(skin(s, c, st)) });
    if (SLICE[s]) await text('RP', f + '.json', pretty({ nineslice_size: SLICE[s], base_size: [16, 16] }));
  }
  if (bp) {
    const old = await read('BP', SCRIPT);
    if (old !== null && !old.includes(SCRIPT_MARK)) bad(`«${SCRIPT}» no lo creó el diseñador de interfaces. Cámbiale el nombre para poder continuar.`);
    if (list.length) {
      const now = await read('BP', 'manifest.json') ?? bad('Falta el manifest.json del behavior pack'), m = mergeManifest(now, uuid);
      await text('BP', 'manifest.json', m.text);
      const rpId = tryJsonc(await read('RP', 'manifest.json') ?? '')?.header?.uuid, pack = (t) => (typeof rpId === 'string' && ['.png', '.tga', '.jpg', '.jpeg'].some((x) => exists('RP', t + x)) ? rpId : '');
      await text('BP', SCRIPT, scriptOf(list, m, { exists, pack }));
      const ts = m.entry.replace(/\.js$/i, '.ts'), src = ts !== m.entry && await read('BP', ts);
      if (typeof src === 'string') await text('BP', ts, mergeEntry(src, m.entry));
      await text('BP', m.entry, mergeEntry(await read('BP', m.entry), m.entry));
    } else if (old !== null) await text('BP', SCRIPT, runtime({ ns: 'fui', screens: {}, modern: true }));
  }
  return { writes, keep };
}
/** Archivo generado por este motor (y que por tanto se puede retirar si ya no se usa). */
export const isMade = (rel) => /^(textures\/)?ui\/fui_[a-z0-9_]+\/[^/]+\.(json|png)$/.test(rel);

// ---------- Revisión ----------
/** Fallos que se notarían en el juego. texture(ruta) y screen(id) dicen si existen. */
export function checkDesign(d, { texture = () => true, screens = [], name = (e) => e.name ?? e.id, ui, server, systems, say } = {}) {
  if (isOfficial(d)) return checkForm(d, { texture, screens, ui, server, systems });
  const out = [], add = (e, m) => out.push({ id: e?.id ?? null, message: e ? `${TYPES[e.type]} «${name(e)}»: ${m}` : m });
  const btn = d.elements.filter((e) => e.type === 'button'), box = new Map(d.elements.map((e) => [e, rectOf(d, e)])), need = (id, hud) => screens.some((s) => s.id === id && (s.kind === 'hud') === hud);
  if (!d.elements.length) add(null, 'La interfaz está vacía.');
  if (d.boss && !/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(d.boss.type) && d.boss.type) add(null, 'El identificador del jefe no es válido.');
  for (const e of d.elements) {
    const [x, y, w, h] = box.get(e);
    if (e.in === undefined && (x < -0.5 || y < -0.5 || x + w > d.size[0] + 0.5 || y + h > d.size[1] + 0.5)) add(e, d.kind === 'hud' ? 'se sale de la pantalla.' : 'se sale de la ventana.');
    if (e.type === 'box') {
      const { kids, size } = flow(d, e); if (!kids.length) add(e, 'está vacío: arrastra algo dentro o quítalo.');
      if (size[0] > innerW(e) + 0.5 || (e.layout !== 'scroll' && size[1] > e.h + 0.5)) add(e, `lo que lleva dentro mide ${Math.ceil(size[0])} × ${Math.ceil(size[1])} y no cabe.${e.layout === 'scroll' ? '' : ' Agrándalo o usa una lista con desplazamiento.'}`);
      if (e.layout === 'scroll' && d.kind === 'hud') add(e, 'en un HUD no se puede desplazar.');
      if (e.layout === 'scroll' && kids.some((k) => k.type === 'fields' || k.type === 'box' && k.layout === 'scroll')) add(e, 'no puede llevar dentro otra zona que se desplace.');
    }
    if (e.type === 'image' && !e.texture) add(e, 'no tiene imagen.');
    for (const t of [e.texture, e.icon]) if (t && !texture(t)) add(e, `no se encuentra «${t}».`);
    if (e.type === 'text' && (say || !isLive(e.text))) { const n = wrapText(say ? say(e.text) : e.text, e.w / e.scale).length * LINE * e.scale; if (n > e.h + 3) add(e, 'el texto no cabe en su caja.'); }
    if (d.kind === 'form' && (e.type === 'bar' || (e.type === 'text' && isLive(e.text)))) add(e, 'en un formulario los datos no se actualizan; usa un menú.');
    if (e.type === 'button') {
      const a = e.action;
      if (d.kind === 'hud') add(e, 'en un HUD no se puede pulsar.');
      if (d.kind === 'form' && a.type !== 'close') add(e, 'en un formulario solo puede cerrar; lo demás lo hace el botón de enviar.');
      for (const m of [...actionProblems(a, { has: need, systems }), ...needProblems(e.need, { systems })]) add(e, m);
      if (buttonParts(say ? { ...e, text: say(e.text) } : e).text?.[3] > e.h + 2) add(e, 'el texto no cabe.');
    }
  }
  const shown = (e) => { const r = box.get(e), c = clipOf(d, e); if (!c) return r; const x = Math.max(r[0], c[0]), y = Math.max(r[1], c[1]); return [x, y, Math.max(0, Math.min(r[0] + r[2], c[0] + c[2]) - x), Math.max(0, Math.min(r[1] + r[3], c[1] + c[3]) - y)]; };
  for (let i = 0; i < btn.length; i++) for (let k = i + 1; k < btn.length; k++) { const a = shown(btn[i]), b = shown(btn[k]); if (a[0] < b[0] + b[2] - 0.5 && b[0] < a[0] + a[2] - 0.5 && a[1] < b[1] + b[3] - 0.5 && b[1] < a[1] + a[3] - 0.5) add(btn[k], `se monta sobre «${name(btn[i])}».`); }
  if (d.kind === 'form' && !d.elements.some((e) => e.type === 'fields')) add(null, 'Falta la zona de campos: sin ella no se puede rellenar ni enviar.');
  if (d.kind === 'form' && !d.fields.length) add(null, 'El formulario no tiene ningún campo.');
  if (d.kind !== 'hud' && !btn.some((e) => e.action.type === 'close')) add(null, 'No hay ningún botón para cerrar. En el móvil hará falta uno.');
  if (d.kind !== 'hud' && (d.size[0] > 320 || d.size[1] > 200)) add(null, 'La ventana es grande: en un teléfono puede salirse de la pantalla.');
  return out;
}

// ---------- Operaciones: las usan el editor y la IA ----------
const some = (d, ids) => { const l = [].concat(ids ?? []).map((id) => d.elements.find((e) => e.id === id) ?? bad(`No existe el elemento «${id}». Hay: ${d.elements.map((e) => e.id).join(', ') || 'ninguno'}`)); return l.length ? l : bad('Falta decir qué elementos'); };
const OPS = {
  screen(d, { op, id, ns, kind, elements, format, ...o }) { Object.assign(d, structuredClone(o)); if (o.open) d.open = { items: [], entities: [], blocks: [], ...o.open }; },
  add(d, { op, at, ...o }) { const l = Array.isArray(o.elements) ? o.elements : [o]; for (const e of l) { if (e.id && d.elements.some((x) => x.id === e.id)) bad(`Ya existe el elemento «${e.id}»`); d.elements.splice(Number.isInteger(at) ? clamp(at, 0, d.elements.length) : d.elements.length, 0, structuredClone(e)); } },
  set(d, { op, id, ids, rename, ...o }) { const l = some(d, ids ?? id); for (const e of l) { if (o.type && o.type !== e.type) bad('El tipo de un elemento no se puede cambiar: quítalo y añade otro'); const a = o.action && { ...(o.action.type && o.action.type !== e.action?.type ? {} : e.action), ...o.action }; Object.assign(e, structuredClone(o), a ? { action: a } : {}); } if (rename) { if (!ID.test(rename) || d.elements.some((x) => x.id === rename)) bad('Ese nombre no vale o ya existe'); for (const e of childrenOf(d, l[0].id)) e.in = rename; l[0].id = rename; } },
  /** Mete piezas en un contenedor, en el lugar que se diga, o las saca si no se da ninguno. */
  into(d, { id, ids, box, at }) {
    const l = some(d, ids ?? id); if (box) { const b = some(d, box)[0]; if (b.type !== 'box') bad(`«${box}» no es un contenedor`); if (withInside(d, l).includes(b)) bad('Un contenedor no puede ir dentro de sí mismo'); }
    for (const e of l) { if (!box) { if (e.in !== undefined) { const r = rectOf(d, e); delete e.in; placeAt(d, e, r[0], r[1], ...d.size); } } else e.in = box; }
    if (box && Number.isInteger(at)) { const rest = d.elements.filter((e) => !l.includes(e)), kids = rest.filter((e) => e.in === box), next = kids[Math.max(0, at)]; d.elements = rest.toSpliced(next ? rest.indexOf(next) : rest.length, 0, ...l); }
  },
  remove(d, { id, ids }) { const l = withInside(d, some(d, ids ?? id)); d.elements = d.elements.filter((e) => !l.includes(e)); },
  order(d, { id, ids, to }) { const l = some(d, ids ?? id), set = new Set(l), rest = d.elements.filter((e) => !set.has(e)), keep = d.elements.filter((e) => set.has(e)), i = d.elements.indexOf(keep[0]); const at = to === 'front' ? rest.length : to === 'back' ? 0 : to === 'up' ? i + 1 : to === 'down' ? i - 1 : Number.isInteger(to) ? to : bad('«to» debe ser front, back, up, down o un número'); d.elements = rest.toSpliced(clamp(at, 0, rest.length), 0, ...keep); },
  move(d, { id, ids, dx = 0, dy = 0 }) { for (const e of some(d, ids ?? id)) { e.x += dx; e.y += dy; } },
  duplicate(d, { id, ids, count = 1, dx = 8, dy = 8 }) {
    const l = withInside(d, some(d, ids ?? id)), have = new Set(d.elements.map((e) => e.id)), fresh = (t) => { let i = 1; while (have.has(t + i)) i++; have.add(t + i); return t + i; };
    for (let k = 1; k <= clamp(Math.round(count), 1, 60); k++) { const to = new Map(l.map((e) => [e.id, fresh(e.type)])); for (const e of l) { const c = structuredClone(e); d.elements.push({ ...c, id: to.get(e.id), ...(to.has(e.in) ? { in: to.get(e.in) } : {}), x: e.x + dx * k, y: e.y + dy * k }); } }
  },
  /** Alinea entre sí; con un solo elemento, dentro de la ventana. */
  align(d, { id, ids, to }) {
    const l = some(d, ids ?? id), r = l.map((e) => rectOf(d, e)), [W, H] = d.size, one = l.length === 1, a = one ? [0, 0, W, H] : [Math.min(...r.map((q) => q[0])), Math.min(...r.map((q) => q[1])), Math.max(...r.map((q) => q[0] + q[2])), Math.max(...r.map((q) => q[1] + q[3]))];
    l.forEach((e, i) => { const q = r[i], at = { left: [a[0], q[1]], center: [(a[0] + a[2] - q[2]) / 2, q[1]], right: [a[2] - q[2], q[1]], top: [q[0], a[1]], middle: [q[0], (a[1] + a[3] - q[3]) / 2], bottom: [q[0], a[3] - q[3]] }[to] ?? bad('«to» debe ser left, center, right, top, middle o bottom'); if (one) placeAt(d, e, ...at, W, H); else { e.x += Math.round(at[0] - q[0]); e.y += Math.round(at[1] - q[1]); } });
  },
  /** Coloca en cuadrícula, en el orden dado. */
  grid(d, { ids, columns = 3, gap = 4, x, y }) { const l = some(d, ids), n = clamp(Math.round(columns), 1, 40), r = l.map((e) => rectOf(d, e)), x0 = x ?? Math.min(...r.map((q) => q[0])), y0 = y ?? Math.min(...r.map((q) => q[1])), w = Math.max(...l.map((e) => e.w)), h = Math.max(...l.map((e) => e.h)); l.forEach((e, i) => placeAt(d, e, x0 + (i % n) * (w + gap), y0 + Math.floor(i / n) * (h + gap), ...d.size)); },
  /** Sustituye el contenido por el de una plantilla, conservando el identificador. */
  template(d, { name, title }) { if (!Object.hasOwn(TEMPLATES, name ?? '')) bad(`Plantilla desconocida. Hay: ${Object.keys(TEMPLATES).join(', ')}`); const n = fromTemplate(name, { ns: d.ns, id: d.id, title: title ?? d.title }); for (const k of Object.keys(d)) delete d[k]; Object.assign(d, n); },
};
export const UI_OPS = Object.keys(OPS);
/** Versión de server-ui con la que se generará el script: la del manifest o la que se le añadirá. */
export function uiVersion(manifest) { try { return mergeManifest(manifest, () => '').ui; } catch { return undefined; } }
/** ¿Puede el addon usar los paneles en vivo? */
export const canLive = (manifest) => atLeast(uiVersion(manifest) ?? '', CUSTOM_MIN);
/** Versiones de los módulos que pide un manifest, para la revisión. */
export function moduleVersions(manifest) { const l = tryJsonc(manifest ?? '')?.dependencies, v = (n) => { const x = (Array.isArray(l) ? l : []).find((d) => d?.module_name === n)?.version; return x === undefined ? undefined : [].concat(x).join('.'); }; return { ui: v('@minecraft/server-ui'), server: v('@minecraft/server') }; }
/** Aplica operaciones sobre una copia; si una falla no queda nada a medias. */
export function uiOps(design, ops) {
  let d = normalize(design);
  const can = isOfficial(d) ? FORM_OPS : OPS;
  ops.forEach((o, i) => { try { (Object.hasOwn(can, o?.op ?? '') ? can[o.op] : bad(`Operación desconocida. Hay: ${Object.keys(can).join(', ')}`))(d, o); d = normalize(d); } catch (e) { throw new Error(`Operación ${i + 1} (${o?.op}): ${e.message}`); } });
  return d;
}

// ---------- Plantillas ----------
const P = (x, y, w, h, style, color, o) => ({ type: 'panel', x, y, w, h, style, color, ...o });
const T = (x, y, w, text, o) => ({ type: 'text', x, y, w, h: LINE * (o?.scale ?? 1), text, ...o });
const B = (x, y, w, h, text, color, action, o) => ({ type: 'button', x, y, w, h, text, color, action, ...o });
const X = (w, color = '#a83a3a') => B(w - 22, 6, 16, 16, 'x', color, { type: 'close' }, { id: 'cerrar' });
const cmd = (command = '') => ({ type: 'command', command });
export const TEMPLATES = {
  menu: { label: 'Menú principal', ic: 'list', desc: 'Una lista de botones para ir a otros sitios.', kind: 'menu', size: [200, 190], make: (t) => [P(0, 0, 200, 190, 'classic', '#3b4256'), P(6, 6, 170, 18, 'slot', '#2a3042'), T(12, 10, 158, t, { id: 'titulo', color: '#ffd76a' }), X(200), ...['Ir al inicio', 'Ver mis datos', 'Ayuda'].map((s, i) => B(14, 36 + i * 36, 172, 30, s, '#5b6b8c', cmd(), { icon: ['textures/items/compass_item', 'textures/items/book_writable', 'textures/items/sign'][i] })), T(14, 150, 172, 'Jugador: {player}\nNivel: {level}', { h: 24, color: '#c9d2e6', id: 'datos' })] },
  shop: { label: 'Tienda', ic: 'bucket', desc: 'Cuadrícula de objetos con precio y tus monedas a la vista.', kind: 'menu', size: [248, 190], make: (t) => [P(0, 0, 248, 190, 'gem', '#5a3d28'), P(8, 8, 150, 18, 'slot', '#3a2718'), T(14, 12, 138, t, { id: 'titulo', color: '#ffd76a' }), P(162, 8, 58, 18, 'slot', '#3a2718'), { type: 'image', x: 165, y: 10, w: 14, h: 14, texture: 'textures/items/gold_nugget', id: 'moneda' }, T(182, 12, 36, '{score:monedas}', { id: 'saldo', color: '#ffe9a8' }), { ...X(248), x: 224, y: 9 }, ...[['bread', 'Pan', 5], ['apple', 'Manzana', 3], ['iron_ingot', 'Hierro', 20], ['gold_ingot', 'Oro', 35], ['diamond', 'Diamante', 100], ['emerald', 'Esmeralda', 80]].map(([item, s, price], i) => B(10 + (i % 3) * 77, 34 + Math.floor(i / 3) * 74, 74, 70, `${s}\n§e${price}`, '#7a5538', { type: 'buy', item: 'minecraft:' + item, amount: 1, price, objective: 'monedas' }, { icon: 'textures/items/' + item, keep: true }))] },
  dialog: { label: 'Diálogo con un personaje', ic: 'chat', desc: 'Retrato, nombre, lo que dice y respuestas.', kind: 'menu', size: [300, 150], make: (t) => [P(0, 0, 300, 96, 'border', '#20263a'), P(8, 8, 64, 80, 'slot', '#151a29'), { type: 'image', x: 16, y: 24, w: 48, h: 48, texture: 'textures/items/book_enchanted', id: 'retrato' }, T(80, 12, 190, t, { id: 'quien', color: '#ffd76a' }), T(80, 28, 210, 'Hola, {player}. ¿Me ayudas con una misión?', { h: 60, id: 'dialogo' }), B(0, 102, 148, 22, 'Sí, cuenta conmigo', '#3f7a4d', cmd()), B(152, 102, 148, 22, 'Ahora no', '#7a3f3f', { type: 'close' }), B(0, 128, 300, 22, '¿Quién eres?', '#4a5470', cmd(), { keep: true })] },
  confirm: { label: 'Confirmación', ic: 'check', desc: 'Una pregunta con sí y no.', kind: 'menu', size: [200, 96], make: (t) => [P(0, 0, 200, 96, 'classic', '#4a4f5c'), T(10, 10, 180, t, { id: 'titulo', align: 'center', color: '#ffd76a' }), T(10, 28, 180, '¿Seguro que quieres hacerlo?', { h: 30, align: 'center', id: 'pregunta' }), B(10, 64, 86, 22, 'Sí', '#3f7a4d', cmd()), B(104, 64, 86, 22, 'No', '#7a3f3f', { type: 'close' })] },
  info: { label: 'Libro o información', ic: 'book', desc: 'Texto largo sobre pergamino: reglas, historia o ayuda.', kind: 'menu', size: [230, 190], make: (t) => [P(0, 0, 230, 190, 'paper', '#d9c394'), T(16, 14, 180, t, { id: 'titulo', scale: 1.5, h: 15, color: '#5a3416', shadow: false }), P(16, 32, 198, 1, 'flat', '#8a6a3c'), T(16, 40, 198, 'Escribe aquí tu texto. Puedes usar varios renglones.\n\nCada interfaz puede abrir otras, así que también sirve para hacer páginas.', { h: 110, color: '#3d2a14', shadow: false, id: 'contenido' }), B(75, 160, 80, 20, 'Cerrar', '#a9824a', { type: 'close' }, { style: 'border' })] },
  profile: { label: 'Ficha del jugador', ic: 'person', desc: 'Vida, nivel y puntos del jugador.', kind: 'menu', size: [210, 140], make: (t) => [P(0, 0, 210, 140, 'border', '#1f2a33'), T(12, 12, 160, t, { id: 'titulo', color: '#7fe0d0' }), X(210), P(10, 28, 190, 1, 'flat', '#3c5563'), T(12, 38, 186, '{player}', { id: 'quien', scale: 1.5, h: 15 }), T(12, 62, 60, 'Vida', { color: '#ff9a9a' }), { type: 'bar', id: 'vida', x: 74, y: 62, w: 124, h: 9 }, T(12, 80, 60, 'Nivel', { color: '#b8f08a' }), T(74, 80, 124, '{level}', { id: 'nivel' }), T(12, 98, 60, 'Monedas', { color: '#ffd76a' }), T(74, 98, 124, '{score:monedas}', { id: 'saldo' }), T(12, 116, 60, 'Posición', { color: '#9db8ff' }), T(74, 116, 124, '{x} {y} {z}', { id: 'posicion' })] },
  form: { label: 'Formulario', ic: 'pencil', desc: 'Textos, interruptores, números y listas que rellena el jugador.', kind: 'form', size: [230, 190], make: (t) => [P(0, 0, 230, 190, 'classic', '#3b4256'), T(12, 11, 180, t, { id: 'titulo', color: '#ffd76a' }), X(230), { type: 'fields', id: 'campos', x: 10, y: 28, w: 210, h: 152 }], more: () => ({ fields: [{ id: 'quien', type: 'text', label: 'Nombre', placeholder: 'Escribe aquí' }, { id: 'cantidad', type: 'slider', label: 'Cantidad', min: 1, max: 64, step: 1, value: 1 }, { id: 'avisar', type: 'toggle', label: 'Avisar a todos', value: true }], submit: cmd('say {field:quien}: {field:cantidad}') }) },
  hud: { label: 'HUD de vida y monedas', ic: 'eye', desc: 'Barra de vida, nivel y puntos en una esquina.', kind: 'hud', make: () => [P(6, 6, 124, 42, 'glass', '#1c2333'), T(14, 11, 108, '{player}', { id: 'quien' }), { type: 'bar', id: 'vida', x: 14, y: 23, w: 108, h: 8 }, { type: 'image', id: 'moneda', x: 14, y: 34, w: 10, h: 10, texture: 'textures/items/gold_nugget' }, T(27, 35, 95, '{score:monedas}', { id: 'saldo', color: '#ffd76a' })] },
  objective: { label: 'Objetivo de misión', ic: 'pick', desc: 'Qué hay que hacer y cuánto falta, a la derecha.', kind: 'hud', make: (t) => { const a = { anchor: 'right_middle' }; return [P(-6, -30, 130, 50, 'glass', '#241c33', a), T(-14, -43, 114, t, { id: 'titulo', color: '#ffd76a', ...a }), T(-14, -28, 114, 'Consigue 10 diamantes', { id: 'tarea', ...a }), { type: 'bar', id: 'progreso', x: -14, y: -14, w: 114, h: 7, value: 'score:mision', max: '10', color: '#8b5cf6', ...a }]; } },
  boss: { label: 'Barra de jefe', ic: 'power', desc: 'Nombre y vida del jefe al acercarse. Se va cuando muere o te alejas.', kind: 'hud', make: () => { const a = { anchor: 'top_middle' }; return [{ ...P(0, 10, 224, 30, 'gem', '#2a1a2e', a), id: 'fondo', anim: { type: 'down', time: 0.4 } }, T(0, 14, 210, '{boss_name}', { id: 'nombre', align: 'center', color: '#ffd76a', ...a }), { type: 'bar', id: 'vida', x: 0, y: 27, w: 208, h: 8, value: 'boss', max: 'boss_max', color: '#c02b4a', ...a }]; }, more: () => ({ boss: { type: 'minecraft:wither', radius: 48 } }) },
  scroll: { label: 'Lista con desplazamiento', ic: 'list', desc: 'Muchos botones en una ventana pequeña: se baja con la rueda, el dedo o el mando.', kind: 'menu', size: [220, 180], make: (t) => [P(0, 0, 220, 180, 'classic', '#3b4256'), T(12, 11, 176, t, { id: 'titulo', color: '#ffd76a' }), X(220), { type: 'box', id: 'lista', x: 10, y: 28, w: 200, h: 142, layout: 'scroll', gap: 3 }, ...Array.from({ length: 10 }, (_, i) => B(0, 0, 190, 26, `Opción ${i + 1}`, '#5b6b8c', cmd(), { id: 'opcion' + (i + 1), in: 'lista' }))] },
  blank: { label: 'En blanco', ic: 'plus', desc: 'Una ventana vacía para empezar de cero.', kind: 'menu', size: [240, 160], make: () => [P(0, 0, 240, 160, 'classic', '#3b4256'), X(240)] },
};
/** live: el addon puede usar los paneles en vivo, así que se crean con ellos. */
export function fromTemplate(name, { ns, id, title, live = false }) {
  if (Object.hasOwn(FORM_TEMPLATES, name)) { const d = normalize({ ...formTemplate(name, id), ns, id, title: title || FORM_TEMPLATES[name].label }); return live ? normalize(modern(d)) : d; }
  const t = TEMPLATES[name] ?? bad('Plantilla desconocida');
  return normalize({ ns, id, kind: t.kind, title: title || t.label, size: t.size, elements: t.make(title || t.label), ...t.more?.() });
}
/** Una plantilla y las otras interfaces que abre. La principal va primero. */
export function templateSet(name, o) {
  const more = FORM_TEMPLATES[name]?.more?.(o.id) ?? [];
  return [fromTemplate(name, o), ...more.map((d) => { const n = normalize({ target: 'forms', kind: 'menu', ...d, ns: o.ns }); return o.live ? normalize(modern(n)) : n; })];
}
/** Datos que se pueden escribir en un texto o en una barra. */
export const TOKENS = [['player', 'Nombre del jugador'], ['health', 'Vida'], ['max_health', 'Vida máxima'], ['level', 'Nivel'], ['x', 'Posición X'], ['y', 'Posición Y'], ['z', 'Posición Z'], ['online', 'Jugadores conectados'], ['clock', 'Hora del mundo'], ['score:monedas', 'Puntos de un marcador'], ['count:equipo_rojo', 'Jugadores con una etiqueta'], ['kills:minecraft:zombie', 'Criaturas vencidas'], ['target', 'Jugador elegido en una lista'], ['saved:ajustes.campo', 'Dato guardado en una interfaz'], ['boss', 'Vida del jefe'], ['boss_max', 'Vida máxima del jefe'], ['boss_name', 'Nombre del jefe'], ['var:dato', 'Dato de mi script']];
/** Valores de ejemplo para la vista previa. */
export const SAMPLE = { player: 'Steve', health: 14, max_health: 20, level: 12, x: 120, y: 64, z: -35, online: 3, clock: '12:30', target: 'Alex', boss: 130, boss_max: 200, boss_name: 'Guardián' };
export const fillSample = (t, v = SAMPLE) => t.replace(/\{([a-z_]+)(?::([^{}]+))?\}/g, (m, k, a) => (a ? (k === 'score' ? '250' : k === 'count' || k === 'kills' ? '3' : k === 'saved' ? '…' : k === 'var' || k === 'field' ? '…' : m) : v[k] ?? m));
/** Los datos más largos que puede haber: sirven para ver si algo se sale. */
export const LONG = { player: 'NombreMuyLargo16', health: 1024, max_health: 1024, level: 24791, x: -29999984, y: -64, z: 29999984, online: 100, clock: '23:59', target: 'NombreMuyLargo16', boss: 99999, boss_max: 99999, boss_name: 'Guardián de las profundidades' };
/** Cómo se lee un texto en la vista previa. lang: textos de un idioma (%clave); long: como en un idioma que ocupa más y con los datos más largos. */
export function sayer({ lang, long } = {}) {
  return (t) => {
    const raw = /^%[\w.:-]+$/.test(t) ? lang?.get(t.slice(1)) ?? t : t, s = fillSample(long ? raw.replace(/\{(score|count|kills|saved|var|field):[^{}]+\}/g, (m, k) => (/score|kills/.test(k) ? '2147483647' : k === 'count' ? '100' : 'Un dato bastante largo')) : raw, long ? LONG : SAMPLE);
    if (!long) return s;
    return s.split('\n').map((l) => { const n = plain(l), some = n.replace(/[\d\s.,:/-]/g, ''); return some.length > 1 ? l + ' ' + n.slice(0, Math.ceil(n.length * 0.35)).trim() : l; }).join('\n');
  };
}
/** Textos de un archivo .lang: clave → texto. */
export const readLang = (text) => new Map(text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.includes('=') && !/^\s*#/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).replace(/\t+#.*$/, '').trim()]; }));
export const sampleRatio = (e) => { const n = (s) => { const v = SAMPLE[s] ?? (/^(score|var):/.test(s) ? 6 : parseFloat(s)); return Number.isFinite(+v) ? +v : 0; }; return clamp(n(e.value) / (n(e.max) || 1), 0, 1); };
