/** Editor visual de controladores de animación: estados, transiciones y simulación. */
import { h, button, add, prompt, confirmBox, fail } from './core.js';
import { putNode } from './modeler.js';
import { tryJsonc } from '../shared/jsonc.js';
import { MolangContext, compileMolang } from '../shared/molang.js';
import { checkController, editController, initialOf, pairs, StateRun, unpair } from '../shared/controllers.js';

const NS = 'http://www.w3.org/2000/svg', W = 176, ROW = 15;
const s = (tag, props = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props)) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v != null) e.setAttribute(k, v); e.append(...kids.filter((x) => x != null && x !== false)); return e; };
const cut = (t, n) => (t.length > n ? t.slice(0, n - 1) + '…' : t);

export class ControllerEditor {
  constructor(host, { type, getText, onNote, apply, history, file }) {
    Object.assign(this, { type, getText, onNote, apply, file, readOnly: !apply, client: type === 'rp_controller' });
    this.pos = new Map(); this.values = {}; this.view = null; this.sel = null;
    this.bar = h('div.tools'); this.side = h('div.side.wide');
    this.svg = s('svg', { class: 'states', tabindex: 0, 'aria-label': 'Estados y transiciones' });
    this.stage = h('div.stage', {}, this.svg);
    host.append(h('div.particlebox.controller', {}, this.bar, h('div.particlemain', {}, this.stage, this.side)));
    this.history = history;
    this.svg.addEventListener('pointerdown', (e) => this.down(e));
    this.svg.addEventListener('pointermove', (e) => this.move(e));
    this.svg.addEventListener('pointerup', (e) => this.up(e));
    this.svg.addEventListener('pointercancel', () => { this.drag = null; this.draw(); });
    this.svg.addEventListener('wheel', (e) => { e.preventDefault(); const p = this.point(e), k = e.deltaY > 0 ? 1.15 : 0.87, v = this.view; if (v[2] * k < 200 || v[2] * k > 12000) return; this.view = [p[0] - (p[0] - v[0]) * k, p[1] - (p[1] - v[1]) * k, v[2] * k, v[3] * k]; this.frame(); }, { passive: false });
    this.svg.addEventListener('keydown', (e) => { if (e.key === 'Delete' && this.sel && !this.readOnly) { e.preventDefault(); this.remove(); } });
    this.ro = new ResizeObserver(() => this.fit(true)); this.ro.observe(this.stage);
    this.refresh();
  }
  get def() { return this.json?.animation_controllers?.[this.id]; }

  refresh() {
    if (this.dead) return;
    const text = this.getText(), j = tryJsonc(text);
    if (!j) { this.onNote('El JSON tiene errores; se muestra la última versión válida.'); return; }
    if (!j.animation_controllers || typeof j.animation_controllers !== 'object') { this.onNote('Falta «animation_controllers».'); return; }
    if (this.text === text) return;
    this.text = text; this.json = j;
    const ids = Object.keys(j.animation_controllers).filter((k) => j.animation_controllers[k] && typeof j.animation_controllers[k] === 'object');
    const fresh = !ids.includes(this.id);
    if (fresh) { this.id = ids[0]; this.pos.clear(); this.sel = null; }
    this.ids = ids;
    if (this.sel && !this.def?.states?.[this.sel]) this.sel = null;
    this.layout();
    if (fresh || !this.view) this.fit();
    this.restart(); this.draw(); this.panel();
  }
  /** Guarda un cambio en el archivo. */
  edit(op, args) {
    if (this.readOnly) return false;
    let d;
    try { d = editController(this.def, op, args); } catch (e) { fail(e); this.panel(); return false; }
    this.write(['animation_controllers', this.id], d);
    return true;
  }
  write(path, value) {
    const t = this.getText(), unit = this.file.spaces ? ' '.repeat(this.file.tab || 2) : '\t';
    this.apply(putNode(t, path, value, unit, this.file.eol));
    this.refresh();
  }
  remove() { const n = this.sel; this.sel = null; this.edit('remove', { name: n }); }
  async addState() { const n = await prompt('Nuevo estado', 'Nombre', 'nuevo', { check: (v) => (!/^[\w.-]{1,80}$/.test(v) ? 'Usa letras sin acentos, números, _ . y -' : this.def?.states?.[v] ? 'Ya existe un estado con ese nombre' : null) }); if (n && this.edit('add', { name: n })) { this.sel = n; this.show(n); this.draw(); this.panel(); } }
  /** Si un estado queda fuera de lo visible, se encuadra todo. */
  show(n) { const [x, y] = this.pos.get(n), v = this.view; if (x < v[0] || y < v[1] || x + W > v[0] + v[2] || y + this.high(n) > v[1] + v[3]) this.fit(); }

  // ---------- Dibujo ----------
  /** Coloca por columnas los estados según a cuántos pasos están del inicial. */
  layout() {
    const st = this.def?.states ?? {}, first = initialOf(this.def), depth = new Map([[first, 0]]), queue = [first];
    while (queue.length) { const n = queue.shift(); for (const [k] of pairs(st[n]?.transitions)) if (st[k] && !depth.has(k)) { depth.set(k, depth.get(n) + 1); queue.push(k); } }
    const cols = [];
    for (const n of Object.keys(st)) { const d = depth.get(n) ?? Math.max(0, ...depth.values()) + 1; (cols[d] ??= []).push(n); }
    cols.forEach((l, c) => { let y = -(l.length - 1) * 65; for (const n of l) { if (!this.pos.has(n)) this.pos.set(n, [c * 300, y + (c % 2) * 30]); y += 130; } });
    for (const k of this.pos.keys()) if (!st[k]) this.pos.delete(k);
  }
  lines(n) { const x = this.def.states[n] ?? {}; return [...pairs(x.animations).map(([k]) => k), ...(Array.isArray(x.on_entry) ? x.on_entry : []).map((c) => '→ ' + c), ...(Array.isArray(x.on_exit) ? x.on_exit : []).map((c) => '← ' + c)].slice(0, 4); }
  high(n) { return 34 + this.lines(n).length * ROW + (this.lines(n).length ? 6 : 0); }
  fit(keep) {
    const w = this.stage.clientWidth || 800, hh = this.stage.clientHeight || 500;
    if (keep && this.view) { this.view[3] = this.view[2] * (hh / w); this.frame(); return; }
    const l = [...this.pos].map(([n, p]) => [p[0], p[1], p[0] + W, p[1] + (this.def?.states?.[n] ? this.high(n) : 40)]);
    if (!l.length) l.push([0, 0, W, 60]);
    const x0 = Math.min(...l.map((r) => r[0])) - 60, y0 = Math.min(...l.map((r) => r[1])) - 60, x1 = Math.max(...l.map((r) => r[2])) + 60, y1 = Math.max(...l.map((r) => r[3])) + 60, k = Math.max((x1 - x0) / w, (y1 - y0) / hh, 0.7);
    this.view = [(x0 + x1) / 2 - (w * k) / 2, (y0 + y1) / 2 - (hh * k) / 2, w * k, hh * k];
    this.frame();
  }
  frame() { this.svg.setAttribute('viewBox', this.view.join(' ')); }
  draw() {
    if (this.dead) return;
    const st = this.def?.states ?? {}, first = initialOf(this.def), now = this.run?.name, edges = [], nodes = [];
    const box = (n) => { const [x, y] = this.pos.get(n); return [x, y, W, this.high(n)]; };
    for (const n of Object.keys(st)) pairs(st[n]?.transitions).forEach(([to, cond], i, all) => {
      if (!st[to]) return;
      const a = box(n), b = box(to), on = this.sel === n, right = b[0] > a[0] + 20, left = b[0] < a[0] - 20, k = (i + 1) / (all.length + 1), dy = 14 + (a[3] - 28) * k;
      const p = to === n ? [a[0] + W, a[1] + 12] : right ? [a[0] + W, a[1] + dy] : left ? [a[0], a[1] + dy] : [a[0] + W, a[1] + dy], q = to === n ? [a[0] + W, a[1] + a[3] - 8] : right ? [b[0], b[1] + b[3] * 0.35] : left ? [b[0] + W, b[1] + b[3] * 0.7] : [b[0] + W, b[1] + b[3] * 0.5];
      const d = Math.max(50, Math.abs(q[0] - p[0]) * 0.45), c1 = [p[0] + (left && to !== n ? -d : d), p[1]], c2 = [q[0] + (right && to !== n ? -d : d), q[1]];
      edges.push(s('path', { d: `M${p} C${c1} ${c2} ${q}`, class: 'edge' + (on ? ' on' : ''), 'marker-end': `url(#${on ? 'tipon' : 'tip'})` }, s('title', {}, document.createTextNode(`${n} → ${to}: ${cond}`))));
      if (on) edges.push(s('text', { x: (p[0] + 3 * c1[0] + 3 * c2[0] + q[0]) / 8, y: (p[1] + 3 * c1[1] + 3 * c2[1] + q[1]) / 8 - 5, class: 'cond', 'text-anchor': 'middle' }, document.createTextNode(cut(String(cond), 44))));
    });
    for (const n of Object.keys(st)) {
      const [x, y, w, hh] = box(n);
      nodes.push(s('g', { transform: `translate(${x} ${y})`, class: ['node', n === this.sel && 'on', n === now && this.live && 'now', n === this.over && 'over'].filter(Boolean).join(' '), 'data-state': n },
        s('rect', { width: w, height: hh, rx: 7 }), n === first && s('path', { d: 'M9 11l9 6-9 6z', class: 'start' }, s('title', {}, document.createTextNode('Estado inicial'))), s('text', { x: n === first ? 25 : 11, y: 21, class: 'name' }, document.createTextNode(cut(n, 20))),
        ...this.lines(n).map((l, i) => s('text', { x: 11, y: 40 + i * ROW, class: 'sub' }, document.createTextNode(cut(l, 26)))), !this.readOnly && s('circle', { cx: w, cy: 17, r: 6, class: 'port' }, s('title', {}, document.createTextNode('Arrastra hasta otro estado para crear una transición')))));
    }
    const tip = (id, cls) => s('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto' }, s('path', { d: 'M0 0l10 5-10 5z', class: cls }));
    this.svg.replaceChildren(s('defs', {}, tip('tip', 'tip'), tip('tipon', 'tip on')), ...edges, ...nodes, ...(this.drag?.kind === 'wire' && this.drag.to ? [s('path', { d: `M${this.drag.from} L${this.drag.to}`, class: 'edge on' })] : []));
  }
  point(e) { const r = this.svg.getBoundingClientRect(), v = this.view; return [v[0] + ((e.clientX - r.left) / r.width) * v[2], v[1] + ((e.clientY - r.top) / r.height) * v[3]]; }
  /** Estado bajo el cursor, aunque lo tape la línea que se está arrastrando. */
  at(e) { for (const x of document.elementsFromPoint(e.clientX, e.clientY)) { const n = x.closest?.('[data-state]')?.dataset.state; if (n) return n; } return null; }
  down(e) {
    if (e.button !== 0 && e.button !== 1) return;
    this.svg.focus({ preventScroll: true }); this.svg.setPointerCapture(e.pointerId);
    const n = e.target.closest?.('[data-state]')?.dataset.state, p = this.point(e);
    if (n && e.target.classList.contains('port')) { const [x, y] = this.pos.get(n); this.drag = { kind: 'wire', n, from: [x + W, y + 17] }; return; }
    if (n) { const [x, y] = this.pos.get(n); this.drag = { kind: 'node', n, by: [p[0] - x, p[1] - y] }; if (this.sel !== n) { this.sel = n; this.draw(); this.panel(); } return; }
    this.drag = { kind: 'pan', p, still: true };
  }
  move(e) {
    const d = this.drag;
    if (!d) return;
    const p = this.point(e);
    if (d.kind === 'pan') { this.view[0] += d.p[0] - p[0]; this.view[1] += d.p[1] - p[1]; d.still &&= Math.hypot(d.p[0] - p[0], d.p[1] - p[1]) < 3; this.frame(); return; }
    if (d.kind === 'node') this.pos.set(d.n, [p[0] - d.by[0], p[1] - d.by[1]]); else { d.to = p; const o = this.at(e); this.over = o !== d.n ? o : null; }
    this.draw();
  }
  up(e) {
    const d = this.drag; this.drag = null; this.over = null;
    if (!d) return;
    if (d.kind === 'pan' && d.still && this.sel) { this.sel = null; this.panel(); }
    if (d.kind === 'wire') { const to = this.at(e); if (to && to !== d.n) { this.sel = d.n; this.edit('link', { name: d.n, to, when: this.client ? 'query.is_moving' : 'query.is_sneaking' }); return; } }
    this.draw();
  }

  // ---------- Simulación ----------
  restart() { this.run = this.def ? new StateRun(this.def) : null; }
  toggle() {
    this.live = !this.live;
    clearInterval(this.timer);
    if (this.live) { this.restart(); this.life = 0; this.timer = setInterval(() => this.tick(), 50); }
    this.draw(); this.panel();
  }
  tick() {
    if (!this.run) return;
    this.life += 0.05;
    const q = { life_time: this.life, is_alive: 1, health: 20, max_health: 20, is_on_ground: 1, ...this.values.q }, ctx = new MolangContext(q);
    ctx.vars = this.vars ??= new Map();
    for (const [k, v] of Object.entries(this.values.v ?? {})) ctx.vars.set('variable.' + k, v);
    if (this.run.step(0.05, ctx)) { for (const l of [this.run.log.at(-1).exit, this.run.log.at(-1).entry]) for (const x of Array.isArray(l) ? l : []) if (typeof x === 'string' && !/^[/@]/.test(x)) compileMolang(x)(ctx); this.draw(); this.showLog(); }
  }
  showLog() { this.logBox?.replaceChildren(...this.run.log.slice(-8).reverse().flatMap((l) => [h('li', {}, `${l.from} → ${l.to}`), ...[...(Array.isArray(l.exit) ? l.exit : []), ...(Array.isArray(l.entry) ? l.entry : [])].map((c) => h('li.dim', {}, String(c)))])); }
  /** Consultas y variables que leen las condiciones. */
  reads() {
    const src = JSON.stringify(Object.values(this.def?.states ?? {}).map((x) => x?.transitions)).toLowerCase(), find = (re) => [...new Set([...src.matchAll(re)].map((m) => m[1]))].sort();
    return { q: find(/\b(?:query|q)\.([a-z_]\w*)\b(?!\s*\()/g).filter((k) => k !== 'life_time'), v: find(/\b(?:variable|v)\.([a-z_][\w.]*)/g) };
  }

  // ---------- Paneles ----------
  panel() {
    const off = this.readOnly, d = this.def, n = this.sel, x = n && d?.states?.[n], all = Object.keys(d?.states ?? {});
    this.bar.replaceChildren(...[
      h('select', { 'aria-label': 'Controlador', onchange: (e) => { this.id = this.ids[e.target.selectedIndex]; this.pos.clear(); this.sel = null; this.layout(); this.fit(); this.restart(); this.draw(); this.panel(); } }, (this.ids ?? []).map((k) => h('option', { selected: k === this.id }, k))),
      !off && button('Estado', () => this.addState(), { ic: 'plus', title: 'Añadir un estado' }), button('Simular', () => this.toggle(), { ic: this.live ? 'stop' : 'play', 'aria-pressed': String(!!this.live), disabled: !d }), button('', () => { this.pos.clear(); this.layout(); this.fit(); this.draw(); }, { ic: 'fill', title: 'Ordenar y encuadrar' }),
      h('span.sep'), !off && button('', () => { this.history.undo(); this.refresh(); }, { ic: 'undo', title: 'Deshacer' }), !off && button('', () => { this.history.redo(); this.refresh(); }, { ic: 'redo', title: 'Rehacer' }),
    ].filter(Boolean));
    const top = this.side.scrollTop;
    this.side.replaceChildren();
    if (!d) return;
    if (this.live) this.simPanel();
    if (!x) {
      const bad = checkController(d);
      add(this.side, h('p.hint', {}, 'Elige un estado para editarlo. Arrastra el círculo de su borde hasta otro estado para crear una transición. La rueda acerca y aleja.'), h('strong', {}, 'Revisión'), bad.length ? h('ul', {}, bad.map((b) => h('li', {}, b))) : h('p.hint', {}, 'No se encontró ningún problema.'));
      return;
    }
    const set = (key, value) => this.edit('set', { name: n, key, value }), text = (value, fn, props = {}) => h('input', { value: String(value ?? ''), disabled: off, spellcheck: false, onchange: (e) => fn(e.target.value.trim()), ...props }), del = (fn) => !off && button('', fn, { ic: 'trash', cls: 'ghost small', title: 'Quitar' });
    add(this.side, h('label.field', {}, 'Nombre del estado', text(n, (v) => { const was = this.sel, p = this.pos.get(was); if (v !== was) { this.pos.set(v, p); this.sel = v; if (!this.edit('rename', { name: was, to: v })) { this.sel = was; this.pos.delete(v); this.panel(); } } })), h('div.row.wrap', {}, initialOf(d) === n ? h('span.hint', {}, 'Es el estado inicial') : !off && button('Hacer inicial', () => this.edit('initial', { name: n }), { cls: 'small' }), !off && button('Eliminar', async () => { if (await confirmBox('Eliminar estado', `Se quitará «${n}» y las transiciones que llevan a él. Puedes deshacerlo.`, 'Eliminar', true)) this.remove(); }, { ic: 'trash', cls: 'small' })));
    const tr = pairs(x.transitions), saveTr = (l) => set('transitions', l.map(([k, c]) => ({ [k]: c ?? 1 })));
    add(this.side, h('strong', {}, 'Transiciones'), h('p.hint', {}, 'Se miran en orden: gana la primera que se cumple.'), tr.map(([to, c], i) => h('div.card.tight', {}, h('div.row', {}, h('select.grow', { disabled: off, 'aria-label': 'Pasa a', onchange: (e) => saveTr(tr.map((y, k) => (k === i ? [e.target.value, y[1]] : y))) }, [...new Set([to, ...all])].map((k) => h('option', { value: k, selected: k === to }, k))), !off && i > 0 && button('', () => { const l = [...tr]; [l[i - 1], l[i]] = [l[i], l[i - 1]]; saveTr(l); }, { ic: 'move', cls: 'ghost small', title: 'Subir' }), del(() => saveTr(tr.filter((_, k) => k !== i)))), text(c ?? 1, (v) => saveTr(tr.map((y, k) => (k === i ? [y[0], v || 1] : y))), { class: 'mol', 'aria-label': 'Condición Molang' }))),
      !off && all.length > 1 && button('Añadir transición', () => this.edit('link', { name: n, to: all.find((k) => k !== n), when: 'query.is_moving' }), { ic: 'plus', cls: 'small' }));
    if (this.client) {
      const an = pairs(x.animations), saveAn = (l) => set('animations', unpair(l));
      add(this.side, h('strong', {}, 'Animaciones'), h('p.hint', {}, 'Nombres cortos que declara la entidad. La segunda casilla es opcional: un peso o una condición.'), an.map(([k, c], i) => h('div.row', {}, text(k, (v) => saveAn(v ? an.map((y, z) => (z === i ? [v, y[1]] : y)) : an.filter((_, z) => z !== i)), { 'aria-label': 'Animación', class: 'grow' }), text(c ?? '', (v) => saveAn(an.map((y, z) => (z === i ? [y[0], v || null] : y))), { class: 'mol grow', 'aria-label': 'Peso o condición', placeholder: '1' }), del(() => saveAn(an.filter((_, z) => z !== i))))), !off && button('Añadir animación', async () => { const v = await prompt('Añadir animación', 'Nombre corto', 'walk', { check: (z) => (/^[\w.-]+$/.test(z) ? null : 'Usa letras sin acentos, números, _ . y -') }); if (v) saveAn([...an, [v, null]]); }, { ic: 'plus', cls: 'small' }),
        h('label.field.inline', { title: 'Tiempo que tarda en mezclarse con el estado siguiente al salir de este' }, h('span', {}, 'Mezcla al salir (s)'), h('input', { type: 'number', min: 0, step: 0.05, value: typeof x.blend_transition === 'number' ? x.blend_transition : '', placeholder: typeof x.blend_transition === 'object' && x.blend_transition ? 'curva' : '0', disabled: off, onchange: (e) => set('blend_transition', +e.target.value > 0 ? +e.target.value : null) })),
        h('label.check', { title: 'Al mezclar, los giros van por el lado más corto' }, h('input', { type: 'checkbox', checked: !!x.blend_via_shortest_path, disabled: off, onchange: (e) => set('blend_via_shortest_path', e.target.checked) }), h('span', {}, 'Girar por el camino más corto')));
      for (const [key, label] of [['sound_effects', 'Sonidos al entrar'], ['particle_effects', 'Partículas al entrar']]) {
        const l = Array.isArray(x[key]) ? x[key] : [];
        add(this.side, h('strong', {}, label), l.map((o, i) => h('div.row', {}, text(o?.effect, (v) => set(key, v ? l.map((y, z) => (z === i ? { ...y, effect: v } : y)) : l.filter((_, z) => z !== i)), { class: 'grow', 'aria-label': 'Efecto' }), key === 'particle_effects' && text(o?.locator, (v) => set(key, l.map((y, z) => { if (z !== i) return y; const { locator, ...r } = y; return v ? { ...r, locator: v } : r; })), { class: 'grow', placeholder: 'localizador', 'aria-label': 'Localizador' }), del(() => set(key, l.filter((_, z) => z !== i))))), !off && button('Añadir', async () => { const v = await prompt(label, 'Nombre corto', 'efecto', { check: (z) => (/^[\w.:-]+$/.test(z) ? null : 'Usa letras sin acentos, números, _ . y -') }); if (v) set(key, [...l, { effect: v }]); }, { ic: 'plus', cls: 'small' }));
      }
    }
    for (const [key, label] of [['on_entry', 'Al entrar'], ['on_exit', 'Al salir']]) add(this.side, h('label.field', {}, label, h('textarea.mol', { rows: Math.min(8, Math.max(2, (x[key]?.length ?? 0) + 1)), disabled: off, spellcheck: false, value: (Array.isArray(x[key]) ? x[key] : []).join('\n'), placeholder: this.client ? 'v.golpe = 1;' : '/say hola\n@s mi:evento', onchange: (e) => set(key, e.target.value.split('\n').map((l) => l.trim()).filter(Boolean)) })));
    add(this.side, h('p.hint', {}, this.client ? 'Una instrucción Molang por línea.' : 'Una por línea: un comando con /, un evento con @s o una instrucción Molang.'));
    this.side.scrollTop = top;
  }
  simPanel() {
    const r = this.reads(), field = (kind, k) => h('label', {}, h('span', {}, (kind === 'q' ? 'query.' : 'variable.') + k), h('input', { type: 'number', step: 'any', value: this.values[kind]?.[k] ?? 0, oninput: (e) => { (this.values[kind] ??= {})[k] = +e.target.value || 0; } }));
    this.logBox = h('ul.simlog');
    add(this.side, h('div.card', {}, h('div.row', {}, h('strong.grow', {}, 'Simulación'), button('', () => { this.vars = new Map(); this.restart(); this.draw(); this.showLog(); }, { ic: 'refresh', cls: 'ghost small', title: 'Reiniciar' })), r.q.length + r.v.length ? h('div.queries', {}, r.q.map((k) => field('q', k)), r.v.map((k) => field('v', k))) : h('p.hint', {}, 'Las condiciones no leen ninguna consulta que se pueda cambiar aquí.'), this.logBox));
    this.showLog();
  }
  dispose() { this.dead = true; clearInterval(this.timer); this.ro.disconnect(); }
}
