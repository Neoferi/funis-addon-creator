/** Dibuja una interfaz diseñada como se verá en el juego: la usan el editor, las miniaturas y las fotos para la IA. */
import { h } from './core.js';
import { texture } from './assets.js';
import { rectOf, clipOf, flow, SLIDE, buttonParts, wrapText, charWidth, textWidth, plain, fillSample, sampleRatio, skin, SLICE, LINE, FIELDS } from '../shared/ui.js';

// ---------- Letra de píxeles propia: siete filas (ocho con rasgo bajo) de cinco columnas, en base 32 ----------
const GLYPHS = { A: 'ehvhhhh', B: 'uhuhhhu', C: 'ehggghe', D: 'uhhhhhu', E: 'vgsgggv', F: 'vgsgggg', G: 'fgjhhhe', H: 'hhvhhhh', I: 's88888s', J: '11111he', K: 'hisihhh', L: 'ggggggv', M: 'hrlhhhh', N: 'hpljhhh', O: 'ehhhhhe', P: 'uhugggg', Q: 'ehhhhid', R: 'uhuhhhh', S: 'fge11he', T: 'v444444', U: 'hhhhhhe', V: 'hhhhaa4', W: 'hhhhlrh', X: 'ha4ahhh', Y: 'ha44444', Z: 'v1248gv',
  a: '00e1fhf', b: 'ggmphhu', c: '00ehghe', d: '11djhhf', e: '00ehvgf', f: '68u8888', g: '00fhhf1u', h: 'ggmphhh', i: 'g0ggggg', j: '10111hhe', k: 'ggikoki', l: 'gggggg8', m: '00qllhh', n: '00uhhhh', o: '00ehhhe', p: '00mphugg', q: '00djhf11', r: '00mpggg', s: '00fge1u', t: '8s88884', u: '00hhhhf', v: '00hhha4', w: '00hhllf', x: '00ha4ah', y: '00hhhf1u', z: '00v248v',
  0: 'ehjlphe', 1: '4c4444v', 2: 'eh168hv', 3: 'eh161he', 4: '359hv11', 5: 'vgu11he', 6: '68guhhe', 7: 'vh12444', 8: 'ehehhhe', 9: 'ehhf12c',
  '!': 'ggggg0g', '"': 'ii', '#': 'aavavaa', $: '4fge1u4', '%': 'hi2489h', '&': '4a4dmid', "'": 'gg', '(': '68ggg86', ')': 'o42224o', '*': '0ici', '+': '044v44', ',': '00000ggg', '-': '000v', '.': '00000gg', '/': '122488g', ':': '0gg00gg', ';': '0gg00ggg', '<': '248g842', '=': '00v00v', '>': 'g84248g', '?': 'eh12404', '@': 'ehnlngf', '[': 'sgggggs', '\\': 'g884221', ']': 's44444s', '^': '4ah', _: '0000000v', '`': 'g8', '{': '688g886', '|': 'ggg0ggg', '}': 'o44244o', '~': '9m', '¿': '4048ghe', '¡': 'g0ggggg', '…': '00000ll', '·': '000g', '×': '00ha4ah', '€': '68u8u86' };
const MARKS = { '\u0300': '84', '\u0301': '24', '\u0302': '4a', '\u0303': '9m', '\u0308': '0a', '\u030a': '4a4', '\u0327': '' };
const CODES = { 0: '#000000', 1: '#0000aa', 2: '#00aa00', 3: '#00aaaa', 4: '#aa0000', 5: '#aa00aa', 6: '#ffaa00', 7: '#aaaaaa', 8: '#555555', 9: '#5555ff', a: '#55ff55', b: '#55ffff', c: '#ff5555', d: '#ff55ff', e: '#ffff55', f: '#ffffff', g: '#ddd605' };
const rows = (s) => [...s].map((c) => parseInt(c, 32));
const FONT = new Map(Object.entries(GLYPHS).map(([k, v]) => [k, rows(v)]));
const dark = (c) => '#' + [1, 3, 5].map((i) => (parseInt(c.slice(i, i + 2), 16) >> 2).toString(16).padStart(2, '0')).join('');

/** Pinta en píxeles de interfaz sobre un lienzo a cualquier aumento, sin huecos entre rectángulos vecinos. */
export class Pen {
  constructor(ctx, k, ox, oy) { Object.assign(this, { ctx, k, ox, oy }); ctx.imageSmoothingEnabled = false; }
  edges(x, y, w, hh) { const a = Math.round(this.ox + x * this.k), b = Math.round(this.oy + y * this.k); return [a, b, Math.round(this.ox + (x + w) * this.k) - a, Math.round(this.oy + (y + hh) * this.k) - b]; }
  rect(x, y, w, hh, c) { this.ctx.fillStyle = c; this.ctx.fillRect(...this.edges(x, y, w, hh)); }
  image(img, x, y, w, hh, s) { const e = this.edges(x, y, w, hh); if (e[2] > 0 && e[3] > 0) this.ctx.drawImage(img, ...(s ?? [0, 0, img.width, img.height]), ...e); }
  glyph(c, x, y, s, color) {
    const base = c.normalize('NFD'), g = FONT.get(c) ?? FONT.get(base[0]);
    if (!g) { this.ctx.fillStyle = color; this.ctx.font = `${8 * s * this.k}px sans-serif`; this.ctx.textBaseline = 'top'; this.ctx.fillText(c, this.ox + x * this.k, this.oy + (y - 0.5) * this.k); return; }
    const put = (list, dy, dx = 0) => list.forEach((r, i) => { for (let b = 0; b < 5; b++) if (r & (16 >> b)) this.rect(x + (b + dx) * s, y + (i + dy) * s, s, s, color); });
    const mark = FONT.has(c) ? '' : base[1], i = base[0] === 'i' && mark;
    put(i ? rows('00ggggg') : g, 0, i ? 1 : 0);
    if (mark && MARKS[mark]) put(rows(i && mark === '\u0301' ? '8g' : MARKS[mark]), /[A-Z]/.test(base[0]) ? -2 : 0, i && mark === '\u0301' ? 1 : 0);
  }
  text(str, x, y, w, { scale = 1, color = '#ffffff', align = 'left', shadow = true, max = Infinity } = {}) {
    let c = color;
    wrapText(str, w / scale).slice(0, max).forEach((line, i) => {
      let px = x + (align === 'center' ? (w - textWidth(line) * scale) / 2 : align === 'right' ? w - textWidth(line) * scale : 0);
      px = Math.round(px);
      const l = [...line], py = y + i * LINE * scale;
      for (let q = 0; q < l.length; q++) {
        if (l[q] === '§' && l[q + 1]) { const n = l[++q].toLowerCase(); c = CODES[n] ?? (n === 'r' ? color : c); continue; }
        if (l[q] !== ' ') { if (shadow) this.glyph(l[q], px + scale, py + scale, scale, dark(c)); this.glyph(l[q], px, py, scale, c); }
        px += charWidth(l[q]) * scale;
      }
    });
  }
  /** Imagen de 16 × 16 estirada por el centro, con las esquinas intactas. */
  nine(img, n, x, y, w, hh) {
    if (!n) { this.image(img, x, y, w, hh); return; }
    const a = Math.min(n, w / 2), b = Math.min(n, hh / 2), N = img.width, M = img.height, X = [[0, n, x, a], [n, N - 2 * n, x + a, w - 2 * a], [N - n, n, x + w - a, a]], Y = [[0, n, y, b], [n, M - 2 * n, y + b, hh - 2 * b], [M - n, n, y + hh - b, b]];
    for (const [sx, sw, dx, dw] of X) for (const [sy, sh, dy, dh] of Y) if (sw > 0 && sh > 0 && dw > 0 && dh > 0) this.image(img, dx, dy, dw, dh, [sx, sy, sw, sh]);
  }
}
export const canvasOf = (img) => { const c = h('canvas', { width: img.width, height: img.height }); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0); return c; };
const skins = new Map();
function skinOf(style, color, state) { const k = style + color + state; if (!skins.has(k)) { if (skins.size > 600) skins.clear(); skins.set(k, canvasOf(skin(style, color, state))); } return skins.get(k); }

/** Imágenes que usa un diseño: ruta → lienzo, o null si no existe. */
export async function loadPics(d, old = new Map()) {
  const paths = [...new Set(d.elements.flatMap((e) => [e.texture, e.icon]).filter(Boolean))], out = new Map();
  await Promise.all(paths.map(async (p) => { const has = old.get(p); out.set(p, has ?? await texture(p).then((i) => i && canvasOf(i))); }));
  return out;
}

const scenes = new Map();
/** Fondo neutro que recuerda a un paisaje, para juzgar transparencias y contraste. */
function scene(W, H) {
  const key = W + 'x' + H;
  if (scenes.has(key)) return scenes.get(key);
  const c = h('canvas', { width: Math.ceil(W / 4), height: Math.ceil(H / 4) }), x = c.getContext('2d'), w = c.width, hh = c.height;
  for (let i = 0; i < w; i++) {
    const a = Math.round(hh * 0.5 + Math.sin(i / 9) * 3 + Math.sin(i / 23) * 5), b = Math.round(hh * 0.68 + Math.sin(i / 14 + 2) * 3);
    for (let y = 0; y < hh; y++) { const n = ((i * 7 + y * 13) ^ (i * y)) % 5; x.fillStyle = y < a ? `hsl(207 ${55 - (y / hh) * 20}% ${58 + (y / hh) * 26}%)` : y < b ? `hsl(118 22% ${40 + n}%)` : y < b + 2 ? `hsl(100 40% ${36 + n * 2}%)` : `hsl(28 28% ${28 + n * 2}%)`; x.fillRect(i, y, 1, 1); }
  }
  scenes.set(key, c);
  return c;
}

/** Rectángulo de la ventana dentro de la pantalla. En un HUD es la pantalla entera. */
export const windowOf = (d, W, H) => (d.kind === 'hud' ? [0, 0, W, H] : [Math.round((W - d.size[0]) / 2), Math.round((H - d.size[1]) / 2), ...d.size]);

function field(p, f, x, y, w) {
  const box = (bx, by, bw, bh, c) => { p.rect(bx, by, bw, bh, '#0e0e10'); p.rect(bx + 1, by + 1, bw - 2, bh - 2, c); };
  if (f.type === 'toggle') { p.text(f.label, x + 36, y + 6, w - 38); box(x, y + 2, 30, 15, f.value ? '#4c9a3f' : '#6a6a70'); box(x + (f.value ? 16 : 0), y + 1, 14, 17, '#d0d1d4'); return 24; }
  p.text(f.label + (f.type === 'slider' ? ': ' + f.value : ''), x, y, w);
  if (f.type === 'slider') { const r = (f.value - f.min) / (f.max - f.min || 1); box(x, y + 15, w, 6, '#8c8c92'); box(x, y + 15, Math.max(2, w * r), 6, '#4c9a3f'); box(x + (w - 8) * r, y + 11, 8, 14, '#d0d1d4'); return 30; }
  box(x, y + 11, w, 18, f.type === 'dropdown' ? '#48494e' : '#313237');
  p.text(f.type === 'dropdown' ? f.options[f.value] ?? '' : f.value || f.placeholder, x + 5, y + 16, w - 18, { color: f.type === 'text' && !f.value ? '#9a9ba0' : '#ffffff', max: 1 });
  if (f.type === 'dropdown') p.text('v', x + w - 11, y + 15, 8);
  return 35;
}

/** Cuánto se aparta una pieza y qué parte se ve de ella a los t segundos de abrirse: [x, y, opacidad]. Lo que lleva dentro un contenedor va con él. */
export function moveOf(d, e, t) {
  const out = [0, 0, 1];
  for (let q = e; q; q = q.in === undefined ? null : d.elements.find((x) => x.id === q.in)) {
    const a = q.anim; if (!a) continue;
    if (a.type === 'pulse') { out[2] *= 0.675 + 0.325 * Math.cos((t / a.time) * Math.PI * 2); continue; }
    const k = Math.max(0, Math.min(1, (t - (a.delay ?? 0)) / a.time)), rest = (1 - k) ** 3 * SLIDE;
    if (a.type === 'fade') out[2] *= k; else { const [dx, dy] = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1] }[a.type]; out[0] += dx * rest; out[1] += dy * rest; }
  }
  return out;
}

/**
 * Pinta el diseño entero.
 * @param {object} o W, H: pantalla en píxeles de interfaz; k: aumento; ox, oy: posición de la pantalla en el lienzo;
 *  pics: imágenes de loadPics; hover y press: elemento bajo el cursor y pulsado; bg: pintar el paisaje
 */
export function paintUi(ctx, d, { W, H, k, ox = 0, oy = 0, pics = new Map(), hover, press, bg = true, moved, time, say = fillSample, focus }) {
  const p = new Pen(ctx, k, ox, oy), [wx, wy, ww, wh] = windowOf(d, W, H);
  if (bg) p.image(scene(W, H), 0, 0, W, H);
  if (bg && d.kind === 'hud') { for (let i = 0; i < 9; i++) { p.rect(W / 2 - 91 + i * 20, H - 22, 21, 22, '#00000090'); p.rect(W / 2 - 90 + i * 20, H - 21, 19, 20, i ? '#6b6b7060' : '#c8c8d060'); } }
  if (d.dim) p.rect(0, 0, W, H, '#0000008c');
  for (const e of d.elements) {
    const [rx, ry, w, hh] = rectOf(d, e, ww, wh, moved), mv = time === undefined ? null : moveOf(d, e, time), x = wx + rx + (mv?.[0] ?? 0), y = wy + ry + (mv?.[1] ?? 0), cut = clipOf(d, e, ww, wh, moved);
    ctx.save(); if (cut) { ctx.beginPath(); ctx.rect(...p.edges(wx + cut[0], wy + cut[1], cut[2], cut[3])); ctx.clip(); }
    ctx.globalAlpha = (e.alpha ?? 1) * (mv?.[2] ?? 1);
    if (e.type === 'box' && e.layout === 'scroll') { const all = flow(d, e).size[1]; if (all > hh) { const s = Math.max(8, (hh - 4) * hh / all), at = ((moved?.get(e.id) ?? 0) / (all - hh)) * (hh - 4 - s); p.rect(x + w - 6, y + 2, 5, hh - 4, '#1b1c20'); p.rect(x + w - 6, y + 2 + at, 5, s, '#c6c7cc'); } }
    if (e.type === 'panel') p.nine(skinOf(e.style, e.color, 'n'), SLICE[e.style], x, y, w, hh);
    else if (e.type === 'text') p.text(say(e.text), x, y, w, e);
    else if (e.type === 'image' || e.type === 'button') {
      if (e.type === 'button') p.nine(skinOf(e.style, e.color, press === e.id ? 'p' : hover === e.id ? 'h' : 'n'), SLICE[e.style], x, y, w, hh);
      const parts = e.type === 'button' ? buttonParts(e) : { icon: [0, 0, 0] }, at = parts.icon && (e.type === 'image' ? [x, y, w, hh] : [x + parts.icon[0], y + parts.icon[1], parts.icon[2], parts.icon[2]]), path = e.type === 'image' ? e.texture : e.icon, img = pics.get(path);
      if (at && img && e.slice) p.nine(img, Math.min(e.slice, Math.floor(Math.min(img.width, img.height) / 2)), ...at); else if (at && img) p.image(img, ...at); else if (at) { const s = Math.max(2, Math.min(at[2], at[3]) / 4); p.rect(...at, '#3b2a4c'); p.rect(at[0], at[1], at[2] / 2, at[3] / 2, '#7d4fae'); p.rect(at[0] + at[2] / 2, at[1] + at[3] / 2, at[2] / 2, at[3] / 2, '#7d4fae'); if (!path) p.rect(at[0] + at[2] / 2 - s / 2, at[1] + at[3] / 2 - s / 2, s, s, '#ffffff'); }
      if (parts.text) p.text(say(e.text), x + parts.text[0], y + parts.text[1], parts.text[2], { scale: e.scale, color: e.textColor, align: parts.text[4] });
    } else if (e.type === 'bar') {
      p.rect(x, y, w, hh, e.back);
      const n = Math.round(sampleRatio(e) * e.steps);
      p.rect(x + 1, y + 1, Math.round((n * (w - 2)) / e.steps), Math.max(1, hh - 2), e.color);
    } else if (e.type === 'fields') {
      ctx.save(); ctx.beginPath(); ctx.rect(...p.edges(x, y, w, hh)); ctx.clip();
      let yy = y + 2;
      for (const f of d.fields ?? []) yy += field(p, f, x + 2, yy, w - 10);
      ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.rect(...p.edges(x, y, w, hh)); ctx.clip();
      const by = Math.max(y, y + hh - 26); p.nine(skinOf('classic', '#4c9a3f', 'n'), 3, x + 2, by, w - 4, 24); p.text('Enviar', x + 2, by + 8, w - 4, { align: 'center' });
      ctx.restore();
    }
    if (focus === e.id) { const [a, b, c2, d2] = p.edges(x, y, w, hh); ctx.globalAlpha = 1; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(2, k); ctx.strokeRect(a - 1, b - 1, c2 + 2, d2 + 2); }
    ctx.restore();
  }
}

/** Foto de una interfaz. Con crop solo sale la ventana. @returns {Promise<HTMLCanvasElement>} */
export async function shootUi(d, { W = 480, H = 270, k = 2, crop = false, say } = {}) {
  const pics = await loadPics(d), [x, y, w, hh] = crop ? windowOf(d, W, H) : [0, 0, W, H], c = h('canvas', { width: Math.round(w * k), height: Math.round(hh * k) });
  paintUi(c.getContext('2d'), d, { W, H, k, ox: -x * k, oy: -y * k, pics, say });
  return c;
}
/** Foto orientativa de un formulario oficial en una pantalla: el aspecto real lo decide el juego. */
export async function shootForm(d, { W = 480, H = 270, k = 2, say = fillSample, locked = false } = {}) {
  const rows = [], add = (e) => rows.push(e);
  for (const e of [...(d.kind === 'message' ? [{ type: 'label', text: d.body }] : []), ...d.items]) {
    if (locked && e.need && e.fail === 'hide') continue; const why = (x) => (locked && x.need ? x.reason || d.messages.locked : '');
    if (e.type === 'list') { const l = e.entries ?? (e.source === 'players' ? ['Alex', 'Steve'] : ['Fila de ejemplo']).map((text) => ({ text })); if (l.length > e.per) add({ type: 'text', label: d.messages.search, value: '', placeholder: '' }); l.slice(0, e.per).forEach((x) => add({ ...x, type: 'button', why: why(x) })); if (l.length > e.per) add({ type: 'label', text: `< ${d.messages.page.replace('{page}', 1).replace('{pages}', Math.ceil(l.length / e.per))} >` }); } else add({ ...e, why: why(e) });
  }
  if (d.kind === 'form') add({ type: 'button', text: d.send, send: true });
  const pics = new Map(), w = Math.min(225, W - 20), top = 22; await Promise.all([...new Set(rows.flatMap((e) => [e.texture, e.icon]).filter(Boolean))].map(async (p) => { pics.set(p, await texture(p).then((i) => i && canvasOf(i)).catch(() => null)); }));
  const high = (e) => { const n = (t, x) => wrapText(say(t), x).length * LINE; return { header: () => n(e.text, w - 16) + 6, label: () => n(e.text, w - 16) + 4, divider: () => 8, spacer: () => 8, button: () => Math.max(24, n(e.text + (e.why ? '\n' + e.why : ''), w - (e.icon ? 48 : 24)) + 10) + 3, image: () => (w - 16) * (e.width / 100) + 4, toggle: () => 24, slider: () => 30, text: () => 35, dropdown: () => 35 }[e.type]?.() ?? 12; };
  const all = rows.reduce((a, e) => a + high(e), 0) + top + 8, hh = Math.min(all, H - 12), c = h('canvas', { width: Math.round(W * k), height: Math.round(H * k) }), x = c.getContext('2d'), p = new Pen(x, k, 0, 0), wx = Math.round((W - w) / 2), wy = Math.round((H - hh) / 2);
  p.image(scene(W, H), 0, 0, W, H); p.rect(wx, wy, w, hh, '#1e1e1f'); p.rect(wx + 1, wy + 1, w - 2, hh - 2, '#313233'); p.rect(wx + 1, wy + 1, w - 2, 17, '#48494a'); p.text(say(d.title), wx + 8, wy + 6, w - 30, { align: 'center', max: 1 }); if (d.kind !== 'message') p.text('x', wx + w - 13, wy + 6, 10);
  x.save(); x.beginPath(); x.rect(...p.edges(wx, wy + 19, w, hh - 21)); x.clip(); let y = wy + top;
  for (const e of rows) {
    const t = high(e), X = wx + 8, Q = w - 16;
    if (e.type === 'header') p.text(say(e.text), X, y + 2, Q, { color: '#ffffff' }); else if (e.type === 'label') p.text(say(e.text), X, y, Q, { color: '#d0d1d4' }); else if (e.type === 'divider') p.rect(X, y + 3, Q, 1, '#1e1e1f');
    else if (e.type === 'button') { p.nine(skinOf('classic', e.send ? '#3c8527' : e.why ? '#4a4b4c' : '#6a6b6c', 'n'), 3, X, y, Q, t - 3); const img = pics.get(e.icon); if (img) p.image(img, X + 4, y + (t - 19) / 2, 16, 16, [0, 0, img.width, img.width]); const s = say(e.text) + (e.why ? '\n§c' + say(e.why) : ''), z = Q - (e.icon ? 32 : 8); p.text(s, X + (e.icon ? 24 : 4), y + (t - 3 - wrapText(s, z).length * LINE) / 2 + 1, z, { align: 'center', color: e.why ? '#9a9b9c' : '#ffffff' }); }
    else if (e.type === 'image') { const img = pics.get(e.texture), s = t - 4; if (img) p.image(img, X, y, s, s); else p.rect(X, y, s, s, '#7d4fae'); } else if (e.type !== 'spacer') field(p, { ...e, label: say(e.label ?? '') }, X, y, Q);
    y += t;
  }
  x.restore(); if (all > hh) { p.rect(wx + w - 5, wy + 20, 3, hh - 24, '#1b1c20'); p.rect(wx + w - 5, wy + 20, 3, (hh - 24) * hh / all, '#c6c7cc'); }
  return c;
}
export const pngOf = async (c) => new Uint8Array(await (await new Promise((y) => c.toBlob(y, 'image/png'))).arrayBuffer());
export { plain, FIELDS };
