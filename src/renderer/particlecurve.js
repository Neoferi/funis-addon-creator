/** Partículas: curvas y degradados que se editan arrastrando sus puntos. */
import { h, menu } from './core.js';
import { compileColor } from '../shared/particles.js';
import { MolangContext } from '../shared/molang.js';
import { points, write, sample, insert, drop, editable, round } from '../shared/partcurve.js';

const ctx0 = new MolangContext(), W = 300, H = 132, PAD = 10;
const svg = (t, a = {}, ...k) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const [n, v] of Object.entries(a)) if (v !== null && v !== false) e.setAttribute(n, v); e.append(...k); return e; };

/**
 * Gráfica de una curva. save(nodes, keep) escribe los puntos; now() da el avance actual para marcarlo.
 * @returns {HTMLElement}
 */
export function curveGraph(c, { can, save, mem = {} }) {
  const ok = editable(c), chain = c?.type === 'bezier_chain', el = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'graph', tabindex: ok && can ? 0 : null, role: 'group', 'aria-label': 'Curva. Arrastra los puntos.' }), label = h('small.dim');
  let pts = ok ? points(c) : [], pick = pts[mem.i]?.key ?? null, lo = 0, hi = 1, hold = false;
  const xs = pts.map((p) => p.x), x0 = Math.min(0, ...xs), x1 = Math.max(chain ? 0.001 : 1, ...xs, chain && xs.length ? Math.max(...xs) : 1);
  const X = (x) => PAD + ((x - x0) / (x1 - x0)) * (W - PAD * 2), Y = (y) => H - PAD - ((y - lo) / (hi - lo)) * (H - PAD * 2), now = () => ({ ...c, nodes: ok ? write(c, pts) : c?.nodes });
  const grips = () => (chain && can && pick !== null ? pts.flatMap((p, i) => (p.key !== pick ? [] : [i && ['inn', -(p.x - pts[i - 1].x) / 3], i < pts.length - 1 && ['out', (pts[i + 1].x - p.x) / 3]].filter(Boolean).map(([side, d]) => ({ p, side, d, x: p.x + d, y: (side === 'inn' ? p.left : p.y) + d * p[side] })))) : []);
  const scale = () => { if (hold) return; const v = [...sample(now(), x0, x1).map((s) => s[1]), ...pts.map((p) => p.y), ...grips().map((g) => g.y), 0]; lo = Math.min(...v); hi = Math.max(...v); if (hi - lo < 1e-6) hi = lo + 1; const m = (hi - lo) * 0.1; lo -= m; hi += m; };
  const draw = () => {
    scale();
    const line = sample(now(), x0, x1, 120), g = grips();
    el.replaceChildren(svg('line', { x1: 0, x2: W, y1: Y(0), y2: Y(0), class: 'axis' }), ...(x0 < 0 || x1 > 1 ? [0, 1].map((x) => svg('line', { x1: X(x), x2: X(x), y1: 0, y2: H, class: 'axis' })) : []),
      svg('polyline', { points: line.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ') }),
      ...g.map((q) => svg('line', { x1: X(q.p.x), y1: Y(q.side === 'inn' ? q.p.left : q.p.y), x2: X(q.x), y2: Y(q.y), class: 'grip' })), ...g.map((q) => svg('rect', { x: X(q.x) - 4, y: Y(q.y) - 4, width: 8, height: 8, 'data-g': q.side })),
      ...pts.map((p, i) => { const t = svg('title'); t.textContent = `${round(p.x)} · ${round(p.y)}`; return svg('circle', { cx: X(p.x), cy: Y(p.y), r: 5.5, 'data-i': i, class: (p.key === pick ? 'on ' : '') + (p.ghost ? 'ghost' : '') + (chain ? ' free' : '') }, t); }));
  };
  const say = (p) => { label.textContent = p ? (chain ? `${round(p.x)} · ${round(p.y)}` : `Punto ${p.key + 1}: ${round(p.y)}`) : ok && can ? (c.type === 'bezier' ? 'Arrastra los puntos' : 'Arrastra los puntos. Doble clic: punto nuevo') : ''; };
  const send = () => { mem.i = pts.findIndex((p) => p.key === pick); save(write(c, pts), false); }, spot = (e) => { const r = el.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H; return [x0 + ((x - PAD) / (W - PAD * 2)) * (x1 - x0), lo + ((H - PAD - Math.min(H, Math.max(0, y))) / (H - PAD * 2)) * (hi - lo)]; };
  const kill = (p) => { const n = drop(c, p.key); if (n) save(n, false); else label.textContent = 'Esta curva necesita esos puntos'; };
  draw(); say();
  if (ok && can) {
    el.onpointerdown = (e) => {
      const i = e.target.dataset?.i, side = e.target.dataset?.g;
      if (e.button || (i === undefined && !side)) { if (i === undefined && !side) { pick = null; mem.i = -1; draw(); say(); } return; }
      el.setPointerCapture(e.pointerId); hold = true;
      const p = side ? pts.find((q) => q.key === pick) : pts[i], from = { ...p }, start = spot(e); let moved = false;
      pick = p.key; mem.i = pts.indexOf(p); draw(); say(p);
      el.onpointermove = (q) => {
        const [x, y] = spot(q); moved = true;
        if (side) { const dx = side === 'inn' ? Math.min(-1e-3, x - p.x) : Math.max(1e-3, x - p.x), s = (y - (side === 'inn' ? p.left : p.y)) / dx; p[side] = s; if (!q.altKey) p[side === 'inn' ? 'out' : 'inn'] = s; }
        else { const dy = y - start[1], n = pts.indexOf(p); p.y = round(from.y + dy); if (chain) { p.left = round(from.left + dy); p.x = round(Math.max(n ? pts[n - 1].x + 0.001 : -1e3, Math.min(n < pts.length - 1 ? pts[n + 1].x - 0.001 : 1e3, q.shiftKey ? from.x : from.x + x - start[0]))); } }
        draw(); say(p);
      };
      el.onpointerup = el.onpointercancel = () => { el.onpointermove = el.onpointerup = el.onpointercancel = null; hold = false; if (moved) send(); else draw(); };
    };
    el.ondblclick = (e) => { if (e.target.dataset?.i !== undefined || c.type === 'bezier') return; save(insert(c, round(spot(e)[0])), false); };
    el.oncontextmenu = (e) => { const i = e.target.dataset?.i; e.preventDefault(); if (i !== undefined) menu(e.clientX, e.clientY, [{ label: 'Quitar el punto', run: () => kill(pts[i]) }]); };
    el.onkeydown = (e) => {
      const n = pts.findIndex((p) => p.key === pick), step = ((hi - lo) / 100) * (e.shiftKey ? 10 : 1);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { if (chain && e.altKey && n >= 0) { pts[n].x = round(pts[n].x + (e.key === 'ArrowRight' ? 0.01 : -0.01)); send(); } else pick = pts[(n + (e.key === 'ArrowRight' ? 1 : -1) + pts.length) % pts.length].key; }
      else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && n >= 0) { const d = e.key === 'ArrowUp' ? step : -step; pts[n].y = round(pts[n].y + d); if (chain) pts[n].left = round(pts[n].left + d); send(); }
      else if (e.key === 'Delete' && n >= 0) { kill(pts[n]); return; } else return;
      e.preventDefault(); draw(); say(pts.find((p) => p.key === pick));
    };
  }
  return h('div.graphbox', {}, el, h('div.row', {}, label));
}

const hex2 = (n) => Math.round(Math.min(1, Math.max(0, n)) * 255).toString(16).padStart(2, '0').toUpperCase();
export const eight = (v) => '#' + hex2(v[3]) + v.slice(0, 3).map(hex2).join('');
/** Colores de un degradado del archivo como [posición, valor]. */
export const stops = (g) => (Array.isArray(g) ? g.map((v, i, l) => [l.length > 1 ? i / (l.length - 1) : 0, v]) : Object.entries(g ?? {}).map(([k, v]) => [+k, v]).filter(([k]) => Number.isFinite(k)).sort((a, b) => a[0] - b[0]));

/** Barra del degradado con un tirador por color: arrastra para moverlo, pulsa en un hueco para añadir y sácalo de la barra para quitarlo. */
export function gradientBar(list, { can, save }) {
  const end = Math.max(1, ...list.map((s) => s[0])), rgba = (v) => compileColor(v)(ctx0), css = (v) => `rgba(${v.slice(0, 3).map((x) => Math.round(x * 255)).join()},${v[3]})`, bar = h('div.gradbar.live', { role: 'group', 'aria-label': 'Degradado' });
  const at = (x) => rgba({ interpolant: x, gradient: Object.fromEntries(list) }), send = (keep) => save([...list].sort((a, b) => a[0] - b[0]), keep);
  const paint = () => {
    const l = [...list].sort((a, b) => a[0] - b[0]);
    bar.style.backgroundImage = l.length ? `linear-gradient(90deg, ${(l.length > 1 ? l : [l[0], l[0]]).map(([k, v], i) => `${css(rgba(v))} ${l.length > 1 ? (k / end) * 100 : i * 100}%`).join()}), repeating-conic-gradient(#2a303a 0 25%, #1e232b 0 50%)` : '';
    bar.replaceChildren(...list.map((s) => h('button.gradstop', { type: 'button', disabled: !can, title: `Posición ${round(s[0])}. Arrastra para moverlo; hacia abajo, quitarlo.`, 'aria-label': `Color en ${round(s[0])}`, style: { left: (s[0] / end) * 100 + '%', background: css(rgba(s[1])) }, onpointerdown: (e) => drag(e, s), onkeydown: (e) => { const d = { ArrowLeft: -0.01, ArrowRight: 0.01 }[e.key]; if (d) { e.preventDefault(); move(s, s[0] + d); send(false); } else if (e.key === 'Delete' && list.length > 1) { e.preventDefault(); list.splice(list.indexOf(s), 1); send(false); } } })));
  };
  const move = (s, v) => { v = round(Math.max(0, Math.min(end, v))); while (list.some((o) => o !== s && o[0] === v)) v = round(v + (v >= end ? -0.001 : 0.001)); s[0] = v; };
  const drag = (e, s) => {
    if (e.button || !can) return; e.preventDefault(); e.stopPropagation(); bar.setPointerCapture(e.pointerId); let moved = false, out = false;
    bar.onpointermove = (q) => { const r = bar.getBoundingClientRect(); moved = true; out = q.clientY > r.bottom + 34 && list.length > 1; move(s, ((q.clientX - r.left) / r.width) * end); paint(); bar.children[list.indexOf(s)]?.classList.toggle('gone', out); };
    bar.onpointerup = bar.onpointercancel = () => { bar.onpointermove = bar.onpointerup = bar.onpointercancel = null; if (out) list.splice(list.indexOf(s), 1); if (moved) send(false); };
  };
  if (can) bar.onpointerdown = (e) => { if (e.button || e.target !== bar) return; const r = bar.getBoundingClientRect(), x = round(((e.clientX - r.left) / r.width) * end), c = eight(at(x)), s = [x, c]; move(s, x); list.push(s); send(false); };
  paint();
  return { bar, paint };
}
