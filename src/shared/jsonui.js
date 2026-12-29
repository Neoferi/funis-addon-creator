/**
 * Lectura de los JSON UI que ya tiene un addon: qué piezas hay, dónde caen y cómo cambiar una sola propiedad.
 *
 * Nunca se vuelve a escribir el archivo entero: cada cambio toca solo su sitio del texto, así que comentarios, orden y
 * propiedades que el programa no conoce se quedan como estaban. La colocación es aproximada: lo que hereda de las
 * pantallas del propio juego no está en el addon y no se puede leer.
 * Reglas de tamaño y anclaje: Bedrock Wiki, «JSON UI Documentation».
 */
import { modify, applyEdits, parseTree, findNodeAtLocation } from 'jsonc-parser';
import { tryJsonc } from './jsonc.js';
import { textWidth, LINE, wrapText } from './ui.js';

export const isJsonUi = (rel) => /^ui\/(?!_ui_defs\.json$|_global_variables\.json$).+\.json$/i.test(rel);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v), split = (k) => { const i = k.indexOf('@'); return i < 0 ? [k, null] : [k.slice(0, i), k.slice(i + 1)]; };
const ANCHOR = { top_left: [0, 0], top_middle: [0.5, 0], top_right: [1, 0], left_middle: [0, 0.5], center: [0.5, 0.5], right_middle: [1, 0.5], bottom_left: [0, 1], bottom_middle: [0.5, 1], bottom_right: [1, 1] };
/** Qué es cada pieza conocida del juego, para poder dibujarla aunque su archivo no esté. */
const GAME = [[/button/, 'button'], [/scrolling_panel|scroll/, 'scroll'], [/toggle/, 'toggle'], [/label|text/, 'label'], [/grid/, 'grid'], [/stack/, 'stack_panel']];

/** Reúne las piezas de todos los archivos. files: [{ rel, text }] */
export function readUi(files) {
  const defs = new Map(), spaces = new Map(), broken = [];
  for (const { rel, text } of files) {
    const j = tryJsonc(text.replace(/^\uFEFF/, ''));
    if (!isObj(j)) { broken.push(rel); continue; }
    const ns = typeof j.namespace === 'string' ? j.namespace : rel.replace(/^.*\/|\.json$/g, ''); spaces.set(rel, ns);
    for (const [key, value] of Object.entries(j)) if (isObj(value)) { const [name, base] = split(key), id = `${ns}.${name}`; if (!defs.has(id)) defs.set(id, { rel, ns, key, name, base, value, path: [key] }); }
  }
  return { defs, spaces, broken };
}
const idOf = (ref, ns) => (ref.includes('.') ? ref : `${ns}.${ref}`);

/** Sustituye las $variables. Una que no se conoce se deja escrita. */
function fill(v, env, deep = 0) {
  if (deep > 8) return v;
  if (typeof v === 'string') { if (/^\$[\w]+$/.test(v)) return env.has(v) ? fill(env.get(v), env, deep + 1) : v; return v.includes('$') && !/[()=><]/.test(v) ? v.replace(/\$[\w]+/g, (k) => { const x = env.get(k); return typeof x === 'string' || typeof x === 'number' ? x : k; }) : v; }
  return Array.isArray(v) ? v.map((x) => fill(x, env, deep + 1)) : v;
}
/** Lo que lleva dentro: sus controles y los que inserta en una pantalla del juego con «modifications». Cada uno con su sitio en el archivo. */
function insideOf(value, path) {
  const out = Array.isArray(value.controls) ? value.controls.map((c, i) => ({ c, path: [...path, 'controls', i] })) : [];
  (Array.isArray(value.modifications) ? value.modifications : []).forEach((m, k) => { if (m?.array_name === 'controls' && m.value) [].concat(m.value).forEach((c, i) => out.push({ c, path: [...path, 'modifications', k, 'value', ...(Array.isArray(m.value) ? [i] : [])] })); });
  return out.length ? out : null;
}
/** Une una pieza con las que hereda. Devuelve sus propiedades y de dónde sale su lista de controles. */
function inherit(ui, ns, key, value, path, rel, seen = []) {
  const [name, base] = split(key), own = { props: { ...value }, kids: insideOf(value, path) && { list: insideOf(value, path), ns, path, rel }, lost: null, bases: [] };
  if (!base) return own;
  const id = idOf(String(base), ns), b = ui.defs.get(id);
  if (!b || seen.includes(id)) { own.lost = String(base); return own; }
  const up = inherit(ui, b.ns, b.key, b.value, b.path, b.rel, [...seen, id]);
  return { props: { ...up.props, ...own.props }, kids: own.kids ?? up.kids, lost: up.lost, bases: [id, ...up.bases], name };
}
const LIMIT = 3000;
/**
 * Árbol de una pieza con todo lo que lleva dentro.
 * Cada nodo: name, key, rel y path (dónde está escrito), own (lo escrito), props (con lo heredado y las variables puestas), type, lost (pieza del juego que no se puede leer), kids.
 */
export function treeOf(ui, rel, key) {
  const ns = ui.spaces.get(rel), root = [...ui.defs.values()].find((d) => d.rel === rel && d.key === key) ?? null; let n = 0;
  if (!root) return null;
  const make = (space, k, value, path, from, env, depth, owned) => {
    if (++n > LIMIT || depth > 40) return null;
    const got = inherit(ui, space, k, isObj(value) ? value : {}, path, from), e = new Map(env);
    // Primero los valores por defecto, que no pisan lo que venga de fuera, y después los que manda la pieza
    for (const [p, v] of Object.entries(got.props)) if (p[0] === '$') { const [x, def] = p.split('|'); if (def === 'default') { if (!e.has(x)) e.set(x, v); } else e.set(x, fill(v, env)); }
    for (const o of [].concat(got.props.variables ?? []).filter(isObj)) if (fill(o.requires, e) === true) for (const [p, v] of Object.entries(o)) if (p[0] === '$') e.set(p.split('|')[0], v);
    const props = {}; for (const [p, v] of Object.entries(got.props)) if (p[0] !== '$' && p !== 'controls' && p !== 'modifications') props[p] = fill(v, e);
    // Una animación («@x.y») deja la pieza donde acaba
    for (const p of ['alpha', 'offset', 'size']) if (typeof props[p] === 'string' && props[p][0] === '@') { let a = ui.defs.get(idOf(props[p].slice(1), space))?.value; const was = new Set(); while (a && !was.has(a) && typeof a.next === 'string') { was.add(a); const next = ui.defs.get(idOf(a.next.replace('@', ''), space))?.value; if (!next || was.has(next) || (next.to === undefined && next.anim_type !== 'wait')) break; a = next; } props[p] = a?.to !== undefined ? fill(a.to, e) : undefined; if (props[p] === undefined) delete props[p]; }
    const [name] = split(k), guess = got.lost && GAME.find(([r]) => r.test(got.lost))?.[1], node = { name, key: k, rel: from, path, own: isObj(value) ? value : {}, props, type: typeof props.type === 'string' ? props.type : guess ?? 'panel', lost: got.lost, bases: got.bases, owned, kids: [] };
    const list = got.kids && make.list(got.kids, e, depth, owned && got.kids.path === path);
    node.kids = list ?? [];
    // Las piezas del juego reciben por variable lo que llevan dentro
    const inner = e.get('$scrolling_content') ?? e.get('$button_content');
    if (node.type === 'scroll' && Array.isArray(e.get('$scrolling_pane_size'))) node.pane = fill(e.get('$scrolling_pane_size'), e);
    if (got.lost && !node.kids.length && typeof inner === 'string') { const d = ui.defs.get(idOf(inner, space)); if (d) { const c = make(d.ns, d.key, d.value, d.path, d.rel, e, depth + 1, true); if (c) node.kids = [c]; } }
    const item = props.grid_item_template;
    if (props.type === 'grid' && !node.kids.length && typeof item === 'string') { const d = ui.defs.get(idOf(item, space)), dim = Array.isArray(props.grid_dimensions) ? props.grid_dimensions : [1, 1], many = Math.min(120, (+dim[0] || 1) * (+dim[1] || 1)); if (d) for (let i = 0; i < many; i++) { const c = make(d.ns, d.key, d.value, d.path, d.rel, e, depth + 1, i === 0); if (c) node.kids.push(c); } }
    // De un botón se ve su aspecto normal
    if (node.type === 'button') { const show = String(props.default_control ?? 'default'); if (node.kids.some((c) => c.name === show)) node.kids.forEach((c) => { if (c.name !== show && /^(hover|pressed|locked|default)$/.test(c.name)) c.state = true; }); }
    return node;
  };
  make.list = (kids, env, depth, owned) => kids.list.flatMap(({ c, path }) => (isObj(c) ? Object.entries(c).slice(0, 1).map(([raw, v]) => { const k = raw.replace(/\$\w+/g, (x) => (typeof env.get(x) === 'string' ? env.get(x).replace(/^@/, '') : x)); return make(kids.ns, k, v, [...path, raw], kids.rel, env, depth + 1, owned); }) : [])).filter(Boolean);
  return make(ns, root.key, root.value, root.path, rel, new Map(), 0, true);
}

// ---------- Colocación ----------
/** Una medida: 20, "50%", "100% - 12px", "100%c + 4px"… b: medidas de las que depende. */
export function measure(v, b) {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string' || v === 'default') return null;
  let n = 0, sign = 1, any = false;
  for (const m of v.replace(/\s+/g, '').matchAll(/([+-])|(\d*\.?\d+)(%(?:cm|sm|c|x|y)?|px)?/g)) {
    if (m[1]) { sign = m[1] === '-' ? -1 : 1; continue; }
    const k = +m[2], of = { '%': b.parent, '%c': b.sum, '%cm': b.max, '%sm': b.sibling, '%x': b.w, '%y': b.h }[m[3]];
    n += sign * (m[3]?.[0] === '%' ? (k / 100) * (of ?? 0) : k); sign = 1; any = true;
  }
  return any ? n : null;
}
const pairOf = (v) => (Array.isArray(v) ? v : [v, v]), textOf = (p) => (typeof p.text === 'string' ? p.text : ''), lineH = (p) => LINE * (+p.font_scale_factor || 1) * ({ small: 0.7, large: 1.6, extra_large: 2.4 }[p.font_size] ?? 1);
export const shown = (n) => !n.state && n.props.visible !== false && n.props.ignored !== true;

/** Tamaño y sitio de cada nodo dentro de una pantalla. Guarda rect [x, y, ancho, alto], z y clip en cada nodo. */
export function place(root, W, H, say = (t) => t) {
  const sizeOf = (n, pw, ph, sib = [0, 0], room = [null, null]) => {
    const [sw, sh] = pairOf(n.props.size ?? 'default'), needs = (v, r) => typeof v === 'string' && r.test(v), out = [0, 0];
    const kids = needs(sw, /%c/) || needs(sh, /%c/) || n.type === 'label' ? n.kids.filter(shown) : [];
    const axis = (v, i, parent, other) => {
      if (v === 'fill') return room[i] ?? parent;
      let sum = 0, max = 0;
      if (needs(v, /%c/)) { const at = i ? [other ?? pw, 0] : [0, other ?? ph], all = kids.map((k) => sizeOf(k, ...at)[i]), along = n.type === 'stack_panel' && (n.props.orientation === 'horizontal') === (i === 0); max = Math.max(0, ...all); sum = along || n.type !== 'stack_panel' ? all.reduce((a, b) => a + b, 0) : max; }
      const x = measure(v, { parent, sum, max, sibling: sib[i], w: other, h: other });
      if (x !== null) return x;
      if (n.type === 'label') { const t = say(textOf(n.props)).replace(/^#.*/, 'Texto'), k = lineH(n.props) / LINE; return i ? wrapText(t, Math.max(1, (other ?? pw) / k)).length * LINE * k : Math.min(pw || Infinity, Math.max(...t.split('\n').map(textWidth)) * k); }
      return parent;
    };
    if (needs(sw, /%y/)) { out[1] = axis(sh, 1, ph, null); out[0] = axis(sw, 0, pw, out[1]); } else { out[0] = axis(sw, 0, pw, null); out[1] = axis(sh, 1, ph, out[0]); }
    for (const [k, f] of [['max_size', Math.min], ['min_size', Math.max]]) if (n.props[k] !== undefined) pairOf(n.props[k]).forEach((v, i) => { const x = measure(v, { parent: [pw, ph][i], sum: 0, max: 0, sibling: 0, w: out[0], h: out[1] }); if (x !== null) out[i] = f(out[i], x); });
    return out.map((v) => (Number.isFinite(v) ? Math.max(0, v) : 0));
  };
  const put = (n, box, z, clip, size, at) => {
    const from = ANCHOR[n.props.anchor_from] ?? ANCHOR.center, to = ANCHOR[n.props.anchor_to] ?? ANCHOR.center, off = pairOf(n.props.offset ?? 0).map((v, i) => measure(v, { parent: box[2 + i], sum: 0, max: 0, sibling: 0, w: size[0], h: size[1] }) ?? 0);
    n.rect = [(at?.[0] ?? box[0] + box[2] * from[0] - size[0] * to[0]) + off[0], (at?.[1] ?? box[1] + box[3] * from[1] - size[1] * to[1]) + off[1], ...size];
    n.z = z + (Number(n.props.layer) || 0); n.clip = clip; n.box = box;
    const mine = n.props.clips_children === true || n.type === 'scroll' ? (clip ? cut(clip, n.rect) : n.rect) : clip, kids = n.kids.filter(shown);
    if (n.type === 'stack_panel') {
      const row = n.props.orientation === 'horizontal', k = row ? 0 : 1, fixed = kids.map((c) => (pairOf(c.props.size ?? 'default')[k] === 'fill' ? null : sizeOf(c, size[0], size[1]))), rest = Math.max(0, size[k] - fixed.reduce((a, s) => a + (s?.[k] ?? 0), 0)) / Math.max(1, fixed.filter((s) => !s).length);
      let p = n.rect[k];
      kids.forEach((c, i) => { const s = fixed[i] ?? sizeOf(c, size[0], size[1], [0, 0], row ? [rest, null] : [null, rest]); put(c, n.rect, n.z, mine, s, row ? [p, null] : [null, p]); p += s[k]; });
    } else if (n.type === 'grid') {
      const [c, r] = pairOf(n.props.grid_dimensions ?? [Math.max(1, Math.ceil(Math.sqrt(kids.length))), 0]).map(Number), cols = Math.max(1, c || 1), rows = Math.max(1, r || Math.ceil(kids.length / cols)), first = kids[0] && sizeOf(kids[0], size[0] / cols, size[1] / rows), cell = n.props.grid_dimensions ? [size[0] / cols, size[1] / rows] : first ?? size;
      // grid_position va como [fila, columna], al revés que grid_dimensions
      kids.forEach((x, i) => { const g = Array.isArray(x.props.grid_position) ? x.props.grid_position : [Math.floor(i / cols), i % cols], b = [n.rect[0] + g[1] * cell[0], n.rect[1] + g[0] * cell[1], ...cell]; put(x, b, n.z, mine, sizeOf(x, ...cell)); });
    } else { let last = [0, 0]; const [iw, ih] = n.pane ? n.pane.map((v, i) => measure(v, { parent: size[i] }) ?? size[i]) : size, room = [n.rect[0], n.rect[1], iw, ih]; for (const c of kids) { const s = sizeOf(c, iw, ih, last); put(c, room, n.z, mine, s); last = s; } }
  };
  put(root, [0, 0, W, H], 0, null, sizeOf(root, W, H));
  return root;
}
const cut = (a, b) => { const x = Math.max(a[0], b[0]), y = Math.max(a[1], b[1]); return [x, y, Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - x), Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - y)]; };
/** Nodos que se ven, de abajo arriba. */
export function flat(root) { const out = []; (function go(n, alpha) { if (!shown(n)) return; const own = typeof n.props.alpha === 'number' ? n.props.alpha : 1; n.alpha = own * alpha; out.push(n); for (const k of n.kids) go(k, n.props.propagate_alpha === true ? n.alpha : alpha); })(root, 1); return out.map((n, i) => [n, i]).sort((a, b) => a[0].z - b[0].z || a[1] - b[1]).map(([n]) => n); }
export function* walk(n) { yield n; for (const k of n.kids) yield* walk(k); }

// ---------- Cambios: solo se toca el sitio exacto ----------
const opts = (t) => ({ formattingOptions: { insertSpaces: !/^\t/m.test(t), tabSize: /^( +)\S/m.exec(t)?.[1].length ?? 2, eol: t.includes('\r\n') ? '\r\n' : '\n' } });
const change = (t, path, v, o) => applyEdits(t, modify(t, path, v, { ...opts(t), ...o }));
const flatText = (v) => (Array.isArray(v) ? `[${v.map(flatText).join(', ')}]` : isObj(v) ? `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${flatText(x)}`).join(', ')} }` : JSON.stringify(v));
/** Pone una propiedad con la forma que ya tiene el archivo: lo escrito en una línea sigue en una línea. */
function put(t, path, v) {
  const root = parseTree(t, [], { allowTrailingComma: true }), old = findNodeAtLocation(root, path), up = path.length > 1 ? findNodeAtLocation(root, path.slice(0, -1)) : root, inside = up && t.slice(up.offset, up.offset + up.length);
  if (v === undefined || up?.type !== 'object') return change(t, path, v);
  if (old && !t.slice(old.offset, old.offset + old.length).includes('\n')) return t.slice(0, old.offset) + flatText(v) + t.slice(old.offset + old.length);
  if (old || inside.includes('\n') || !up.children.length) { const mark = 'fui·aquí', plain = !isObj(v) && !(Array.isArray(v) && v.some((x) => typeof x === 'object')); return plain ? change(t, path, mark).replace(JSON.stringify(mark), () => flatText(v)) : change(t, path, v); }
  const last = up.children.at(-1), end = last.offset + last.length; return `${t.slice(0, end)}, ${JSON.stringify(path.at(-1))}: ${flatText(v)}${t.slice(end)}`;
}
const NAME = /^[A-Za-z0-9_$|]+(@[A-Za-z0-9_.$]+)?$/, bad = (m) => { throw new Error(m); };
const at = (t, path) => path.reduce((o, k) => o?.[k], tryJsonc(t));
export const JSON_OPS = {
  /** Cambia propiedades de una pieza. null las quita. */
  set(t, { path, props }) { if (!isObj(at(t, path))) bad('Esa pieza ya no está en el archivo'); for (const [k, v] of Object.entries(props ?? {})) t = put(t, [...path, k], v === null ? undefined : v); return t; },
  /** Añade una pieza dentro de otra, o suelta en el archivo si no se dice dónde. */
  add(t, { path = [], name, value, at: i }) { const into = path.length ? at(t, path) : tryJsonc(t); if (!isObj(into)) bad('Esa pieza ya no está en el archivo'); if (!NAME.test(name ?? '')) bad('El nombre solo admite letras, números, _ y una herencia con @'); if (!path.length) { if (Object.hasOwn(into, name)) bad(`Ya existe «${name}»`); return change(t, [name], value ?? { type: 'panel' }); } const mod = into.controls ? -1 : (into.modifications ?? []).findIndex?.((m) => m?.array_name === 'controls' && Array.isArray(m.value)) ?? -1; if (mod >= 0) return change(t, [...path, 'modifications', mod, 'value', into.modifications[mod].value.length], { [name]: value ?? { type: 'panel' } }, { isArrayInsertion: true }); const list = into.controls; if (!Array.isArray(list)) return change(t, [...path, 'controls'], [{ [name]: value ?? { type: 'panel' } }]); return change(t, [...path, 'controls', Number.isInteger(i) ? Math.min(i, list.length) : list.length], { [name]: value ?? { type: 'panel' } }, { isArrayInsertion: true }); },
  remove(t, { path }) { if (at(t, path) === undefined) bad('Esa pieza ya no está en el archivo'); if (path.length > 1 && !Number.isInteger(path.at(-2))) bad('Es la única pieza de una modificación: quítala desde el código'); return change(t, path.length > 1 ? path.slice(0, -1) : path, undefined); },
  duplicate(t, { path }) { const v = at(t, path); if (!isObj(v) || (path.length > 1 && !Number.isInteger(path.at(-2)))) bad('Esa pieza no se puede duplicar aquí'); const [n, b] = split(path.at(-1)), up = path.length > 1 ? at(t, path.slice(0, -2)) : null, used = new Set(up ? up.flatMap((x) => Object.keys(x ?? {}).map((k) => split(k)[0])) : Object.keys(tryJsonc(t)).map((k) => split(k)[0])); let i = 2; while (used.has(`${n}_${i}`)) i++; const key = `${n}_${i}${b ? '@' + b : ''}`; return up ? change(t, [...path.slice(0, -2), path.at(-2) + 1], { [key]: v }, { isArrayInsertion: true }) : change(t, [key], v); },
  /** Cambia el orden entre las piezas de la misma lista. */
  order(t, { path, to }) { if (path.length < 3) bad('Las piezas sueltas del archivo no tienen orden'); const list = at(t, path.slice(0, -2)), i = path.at(-2); if (!Array.isArray(list) || !list[i]) bad('Esa pieza ya no está en el archivo'); const j = to === 'up' ? i - 1 : to === 'down' ? i + 1 : to; if (!Number.isInteger(j) || j < 0 || j >= list.length || j === i) return t; const v = list[i]; return change(change(t, [...path.slice(0, -2), i], undefined), [...path.slice(0, -2), j], v, { isArrayInsertion: true }); },
};
/** Suma píxeles a una medida sin perder su parte en porcentaje. */
export function shift(v, by) {
  if (typeof v === 'number' || v === undefined) return Math.round(((v ?? 0) + by) * 100) / 100;
  if (typeof v !== 'string' || v.includes('$')) return null;
  let px = by, keep = '';
  for (const m of v.replace(/\s+/g, '').matchAll(/([+-]?)(\d*\.?\d+)(%(?:cm|sm|c|x|y)?|px)?/g)) if (m[3]?.[0] === '%') keep += keep ? ` ${m[1] || '+'} ${m[2]}${m[3]}` : `${m[1] === '-' ? '-' : ''}${m[2]}${m[3]}`; else px += (m[1] === '-' ? -1 : 1) * +m[2];
  px = Math.round(px * 100) / 100;
  return keep ? (px ? `${keep} ${px < 0 ? '-' : '+'} ${Math.abs(px)}px` : keep) : px;
}
/** Aplica cambios al texto de un archivo; si uno falla no cambia nada. */
export function jsonUiOps(text, ops) {
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''; let t = text.slice(bom.length);
  if (!isObj(tryJsonc(t))) bad('El archivo tiene errores de JSON. Corrígelos antes de cambiarlo.');
  ops.forEach((o, i) => { try { t = (Object.hasOwn(JSON_OPS, o?.op ?? '') ? JSON_OPS[o.op] : bad(`Operación desconocida. Hay: ${Object.keys(JSON_OPS).join(', ')}`))(t, o); } catch (e) { throw new Error(`Operación ${i + 1} (${o?.op}): ${e.message}`); } });
  return bom + t;
}

/** Fallos que se pueden ver sin los archivos del juego. */
export function checkUi(ui, rel, { texture = () => true } = {}) {
  const out = [], ns = ui.spaces.get(rel); if (ns === undefined) return ['El archivo no se puede leer: tiene errores de JSON.'];
  const own = new Set([...ui.defs.values()].map((d) => d.ns)), game = new Set(['common', 'hud', 'server_form', 'settings_common', 'common_buttons', 'common_toggles', 'common_dialogs', 'common_tabs', 'chat', 'start', 'play', 'pause', 'inventory', 'crafting', 'chest']), seen = new Set();
  const ref = (r, name) => { const id = idOf(r, ns), sp = id.split('.')[0]; if (r.includes('$') || ui.defs.has(id) || game.has(sp) || !own.has(sp)) return; const m = `«${name}» usa «${r}», que no existe.`; if (!seen.has(m)) { seen.add(m); out.push(m); } };
  const go = (key, v) => { if (!isObj(v)) return; const [name, base] = split(key); if (base) ref(base, name || key); if (typeof v.texture === 'string' && !/[$#]/.test(v.texture) && v.texture && !texture(v.texture)) out.push(`«${name || key}»: no se encuentra «${v.texture}».`); for (const c of Array.isArray(v.controls) ? v.controls : []) if (isObj(c)) for (const [k, x] of Object.entries(c)) go(k, x); };
  for (const d of ui.defs.values()) if (d.rel === rel) go(d.key, d.value);
  return [...new Set(out)];
}
