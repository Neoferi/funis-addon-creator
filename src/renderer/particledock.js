/** Partículas: herramientas de debajo de la vista. Tiempo, gráfica de un campo, orden de cálculo, variables, una partícula por dentro y avisos. */
import { h, button, prompt, fail } from './core.js';
import { PHASES, steps, flow, renameVar, sample, notes } from '../shared/particleflow.js';
import { molError } from './molfield.js';

const TABS = [['tiempo', 'Tiempo'], ['grafica', 'Gráfica'], ['orden', 'Orden de cálculo'], ['variables', 'Variables'], ['mirar', 'Una partícula'], ['avisos', 'Avisos']];
const COLORS = ['#6d9bff', '#ffc800', '#4fd18b', '#ff8a8a', '#b465ff', '#5fd6e0'], f3 = (v) => (Number.isFinite(v) ? String(+v.toFixed(3)) : '–'), at = (o, p) => p.reduce((a, k) => a?.[k], o);
let memory = { tab: null, height: 190 };
export class ParticleDock {
  constructor(view) {
    this.view = view; this.body = h('div.dockbody', { role: 'tabpanel', style: { height: memory.height + 'px' } });
    this.strip = h('div.dockstrip', { role: 'tablist', 'aria-label': 'Herramientas del efecto' }, TABS.map(([id, label]) => h('button', { type: 'button', role: 'tab', data: { dock: id }, onclick: () => this.open(memory.tab === id ? null : id) }, label)));
    this.grip = h('div.dockgrip', { title: 'Arrastra para cambiar el alto', onpointerdown: (e) => { const y = e.clientY, a = memory.height, g = e.currentTarget; g.setPointerCapture(e.pointerId); g.onpointermove = (q) => { memory.height = Math.max(110, Math.min(480, a + y - q.clientY)); this.body.style.height = memory.height + 'px'; }; g.onpointerup = g.onpointercancel = () => { g.onpointermove = null; this.render(); }; } });
    this.el = h('div.pdock', {}, this.grip, this.strip, this.body); this.last = 0; this.body.hidden = this.grip.hidden = !memory.tab;
  }
  get tab() { return memory.tab; }
  open(id) { memory.tab = id; this.render(); this.view.draw(); }
  get json() { return this.view.json; }
  /** Nombre de un campo como se ve en el panel. */
  label(path) { const el = this.view.panel.host.querySelector(`[data-k="${CSS.escape(path.join('/'))}"]`), l = el?.getAttribute('aria-label') ?? el?.closest('.field')?.querySelector('span')?.textContent; return l || path.slice(2).map((x) => (typeof x === 'number' ? '#' + (x + 1) : String(x).replace('minecraft:', ''))).join(' › '); }
  go(path) { this.view.panel.show(path); }
  link(path, text) { return h('button.link', { type: 'button', onclick: () => this.go(path) }, text ?? this.label(path)); }
  render() {
    for (const b of this.strip.children) b.setAttribute('aria-selected', String(b.dataset.dock === memory.tab));
    this.body.hidden = this.grip.hidden = !memory.tab; if (!memory.tab || !this.json) return;
    this.sig = null; this.body.replaceChildren(...[this[memory.tab]()].flat().filter(Boolean));
  }
  refresh() { const a = this.json && notes(this.json).filter((x) => x.level === 'warn').length, b = this.strip.lastChild; b.textContent = a ? `Avisos (${a})` : 'Avisos'; b.classList.toggle('warn', a > 0); if (memory.tab && !this.body.contains(document.activeElement)) this.render(); }

  // ---------- Tiempo ----------
  tiempo() {
    const c = this.time = h('canvas.docktime', { tabindex: 0, role: 'slider', 'aria-label': 'Segundo del efecto', 'aria-valuemin': 0 }), pick = (e) => { const r = c.getBoundingClientRect(); this.view.seek(Math.max(0, ((e.clientX - r.left) / r.width) * this.span)); };
    c.onpointerdown = (e) => { c.setPointerCapture(e.pointerId); pick(e); c.onpointermove = pick; c.onpointerup = c.onpointercancel = () => { c.onpointermove = null; }; };
    c.onkeydown = (e) => { const d = { ArrowLeft: -1 / 20, ArrowRight: 1 / 20 }[e.key]; if (d) { e.preventDefault(); this.view.seek(Math.max(0, this.view.sys.time + d)); } };
    this.timeInfo = h('span.dim'); requestAnimationFrame(() => this.paintTime());
    return [h('div.row', {}, this.timeInfo, h('span.grow'), h('small.dim', {}, 'Arrastra para ir atrás o adelante en la misma tirada.')), c];
  }
  paintTime() {
    const c = this.time; if (!c?.isConnected) return; const r = c.getBoundingClientRect(), d = devicePixelRatio, w = c.width = Math.max(1, r.width * d), hh = c.height = Math.max(1, r.height * d), g = c.getContext('2d'), log = this.view.log, now = this.view.sys.time; this.span = Math.max(3, log.at(-1)?.[0] ?? 0, now);
    const top = Math.max(1, ...log.map((x) => x[1])), X = (t) => (t / this.span) * w, Y = (n) => hh - 16 * d - (n / top) * (hh - 24 * d);
    g.fillStyle = '#11141a'; g.fillRect(0, 0, w, hh); g.beginPath(); g.moveTo(0, Y(0)); for (const [t, n] of log) g.lineTo(X(t), Y(n)); g.lineTo(X(log.at(-1)?.[0] ?? 0), Y(0)); g.fillStyle = '#2a65f455'; g.fill(); g.strokeStyle = '#6d9bff'; g.lineWidth = 1.5 * d; g.stroke();
    g.fillStyle = '#98a2b3'; g.font = `${11 * d}px sans-serif`; const gap = this.span > 12 ? 2 : this.span > 5 ? 1 : 0.5; for (let t = 0; t <= this.span; t += gap) g.fillText(t.toFixed(gap < 1 ? 1 : 0) + ' s', X(t) + 2, hh - 3 * d);
    for (const [t] of this.view.fired) { g.fillStyle = '#ffc800'; g.fillRect(X(t), 2 * d, 2 * d, 7 * d); } g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(X(now), 0); g.lineTo(X(now), hh); g.stroke();
    this.timeInfo.textContent = `${now.toFixed(2)} s · ${this.view.sys.count} partículas · máximo ${top}`; c.setAttribute('aria-valuenow', now.toFixed(2)); c.setAttribute('aria-valuemax', this.span.toFixed(1));
  }
  // ---------- Gráfica ----------
  grafica() {
    const path = this.view.panel.picked, v = path && at(this.json, path); if (!path || v === undefined || typeof v === 'object') return h('p.hint', {}, 'Pulsa un campo con una fórmula en el panel y aquí verás cuánto vale de verdad con el paso del tiempo.');
    const bad = molError(v); if (bad) return h('p.error', {}, bad.message);
    const early = steps(this.json).find((s) => s.path.join('/') === path.join('/'))?.phase, emitter = early === 'setup' || early === 'emitter' || path[1] === 'curves' && !/particle_/.test(String(v));
    let l = []; try { l = sample(this.json, v, { emitter, given: this.view.sys.given, queries: this.view.sys.queries }); } catch (e) { return h('p.error', {}, e.message); }
    const all = l.flat(); if (!all.length) return h('p.hint', {}, 'En esta simulación no llega a calcularse.');
    let lo = Math.min(0, ...all.map((x) => x[1])), hi = Math.max(0, ...all.map((x) => x[1])); if (hi - lo < 1e-6) hi = lo + 1; const end = Math.max(0.1, ...all.map((x) => x[0])), c = h('canvas.docktime', { role: 'img', 'aria-label': 'Gráfica del campo elegido' });
    requestAnimationFrame(() => { const r = c.getBoundingClientRect(), d = devicePixelRatio, w = c.width = r.width * d, hh = c.height = r.height * d, g = c.getContext('2d'), X = (t) => 44 * d + (t / end) * (w - 52 * d), Y = (y) => hh - 18 * d - ((y - lo) / (hi - lo)) * (hh - 28 * d); g.fillStyle = '#11141a'; g.fillRect(0, 0, w, hh); g.strokeStyle = '#333b48'; g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(end), Y(0)); g.stroke(); g.fillStyle = '#98a2b3'; g.font = `${11 * d}px sans-serif`; g.fillText(f3(hi), 4, 12 * d); g.fillText(f3(lo), 4, hh - 18 * d); g.fillText('0 s', X(0), hh - 3 * d); g.fillText(end.toFixed(1) + ' s', X(end) - 26 * d, hh - 3 * d); l.forEach((s, i) => { g.strokeStyle = COLORS[i % 6]; g.lineWidth = 1.7 * d; g.beginPath(); s.forEach(([t, y], k) => (k ? g.lineTo(X(t), Y(y)) : g.moveTo(X(t), Y(y)))); g.stroke(); }); });
    return [h('div.row', {}, h('strong', {}, this.label(path)), h('code.grow.clip', {}, String(v)), h('small.dim', {}, emitter ? 'Según la edad del emisor' : `${l.length} partículas, según su edad`)), c];
  }
  // ---------- Orden y variables ----------
  orden() { const l = steps(this.json); return PHASES.map(([id, label]) => { const s = l.filter((x) => x.phase === id); return s.length > 0 && h('section.phase', {}, h('strong', {}, label), s.map((x) => h('div.row', {}, h('small.num', {}, x.n), this.link(x.path), h('code.grow.clip', {}, String(x.value)), [...x.set].map((v) => h('span.evchip', { title: 'Pone esta variable' }, '← ' + v.replace('variable.', 'v.')))))); }); }
  variables() {
    const l = flow(this.json); if (!l.length) return h('p.hint', {}, 'Este efecto no usa variables propias. Se crean en «Variables y curvas» o escribiendo v.nombre en una fórmula.');
    const who = (a) => h('div.grow', {}, a.length ? a.slice(0, 4).map((x, i) => [i > 0 && ', ', this.link(x.path)]) : h('span.dim', {}, '–'), a.length > 4 && ` +${a.length - 4}`);
    return h('div.vartable', {}, h('div.row.head', {}, h('span', {}, 'Variable'), h('span.grow', {}, 'La pone'), h('span.grow', {}, 'La lee'), h('span')), l.map((v) => h('div.row', {}, h('span', {}, h('code', {}, v.name.replace('variable.', 'v.')), v.curve && h('small.dim', {}, ' curva'), v.late && h('small.warn', {}, ' se lee antes'), v.given && h('small.dim', {}, ' la da el juego')), who(v.set), who(v.read), button('', () => this.rename(v.name).catch(fail), { ic: 'pencil', cls: 'ghost small', title: 'Cambiar el nombre en todo el efecto', disabled: !this.view.apply }))));
  }
  async rename(name) { const old = name.replace('variable.', ''), to = await prompt('Cambiar el nombre', 'Nombre', old, { check: (v) => (!/^[a-z_]\w*$/i.test(v) ? 'Usa letras, números y _' : flow(this.json).some((x) => x.name === 'variable.' + v.toLowerCase() && x.name !== name) ? 'Ya existe' : null) }); if (to && to !== old) this.view.panel.write(renameVar(this.json, old, to)); }
  // ---------- Una partícula ----------
  mirar() {
    this.sheet = h('div.psheet'); this.news = h('ol.plog');
    this.paintOne(true); return h('div.pone', {}, h('div', {}, h('div.row', {}, button('Siguiente', () => this.view.next(), { ic: 'next', cls: 'small', title: 'Elegir otra partícula' }), button('Un fotograma', () => this.view.stepOnce(), { ic: 'step', cls: 'small' })), this.sheet), h('div', {}, h('strong', {}, 'Lo que ha pasado'), this.news));
  }
  paintOne() {
    if (!this.sheet?.isConnected && memory.tab !== 'mirar') return; const w = this.view.watched(); const ev = this.view.fired.slice(-40).reverse(), sig = ev.length + '/' + (ev[0]?.[0] ?? '');
    if (sig !== this.sig) { this.sig = sig; this.news.replaceChildren(...(ev.length ? ev.map(([t, text]) => h('li', {}, h('small.dim', {}, t.toFixed(2) + ' s '), text)) : [h('li.dim', {}, 'Ningún evento todavía.')])); }
    if (!w) { this.sheet.replaceChildren(h('p.hint', {}, 'Pulsa una partícula en la vista para ver sus valores en cada momento.')); return; }
    const { e, p } = w; e.bind(p); const own = [...e.ctx.vars].filter(([k]) => !/random|emitter_|particle_(age|lifetime)/.test(k)).slice(0, 12), row = (k, v) => h('div.row', {}, h('span.dim', {}, k), h('code', {}, v));
    this.sheet.replaceChildren(row('Edad', `${f3(p.age)} de ${f3(p.life)} s`), row('Posición', e.world(p).map(f3).join(', ')), row('Velocidad', `${p.vel.map(f3).join(', ')} (${f3(Math.hypot(...p.vel))})`), row('Giro', f3(p.rot) + '°'), row('Tamaño', p.size.map(f3).join(' × ')), row('Color', p.color.map(f3).join(', ')), row('Al azar', p.rnd.map(f3).join(', ')), ...own.map(([k, v]) => row(k.replace('variable.', 'v.'), typeof v === 'number' ? f3(v) : String(v))));
  }
  avisos() { const l = notes(this.json); return l.length ? l.map((x) => h('div.row.pnote', {}, h('span.markn', { class: x.level === 'warn' ? 'warn' : 'info' }, x.level === 'warn' ? '!' : 'i'), h('span.grow', {}, x.message), this.link(x.path, 'Ir'))) : h('p.hint', {}, 'Todo en orden.'); }
  tick() { const t = performance.now(); if (!memory.tab || t - this.last < 90) return; this.last = t; if (memory.tab === 'tiempo') this.paintTime(); else if (memory.tab === 'mirar') this.paintOne(); }
}
