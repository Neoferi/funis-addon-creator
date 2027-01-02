/** Programación visual: dibuja los bloques y sus huecos. Los cambios los hace BlockEditor. */
import { h, icon, button } from './core.js';
import { CATS, KIND, EVENTS, OPS, SETS, PROPS, PARAMS, sayOf, typeName } from '../shared/blocklib.js';
import * as E from '../shared/blockedit.js';

const color = (c) => (CATS[c] ?? CATS.code)[1];
/** Categoría de un bloque o de un valor. */
export function catOf(n) {
  if (n.k === 'event') return 'event'; if (n.k === 'call') return sayOf(n.sym, n.f.name?.v, n.v.obj)?.[0] ?? (/^(Player)\./.test(n.sym ?? '') ? 'player' : /^Entity\w*\./.test(n.sym ?? '') ? 'entity' : /^(World|Dimension|Block)\w*\./.test(n.sym ?? '') ? 'world' : /^(Item|Container)\w*\./.test(n.sym ?? '') ? 'item' : /^(System)\./.test(n.sym ?? '') ? 'time' : 'fn');
  if (n.k === 'new') return /^Item/.test(n.f.name?.v) ? 'item' : /FormData$/.test(n.f.name?.v) ? 'screen' : 'cls'; if (n.k === 'expr') return catOf(n.v.a); return KIND[n.k]?.[0] ?? 'code';
}
export const nameOf = (n) => { const s = n.k === 'event' ? eventName(n) : n.k === 'call' ? sayOf(n.sym, n.f.name?.v, n.v.obj)?.[1].replace(/\{\d\}/g, '…') ?? n.f.name?.v ?? KIND.call[1] : n.k === 'new' ? `Crear ${n.f.name?.v ?? ''}` : KIND[n.k]?.[1] ?? 'Código'; return /^(func|class|method|var|field|iface|type|enum|getter|setter)$/.test(n.k) ? `${s}: ${n.f.name?.v ?? n.l.decls?.items[0]?.f.name.v ?? ''}` : s; };
export function eventName(n) { const l = EVENTS[n.when]?.[n.f.event.v]; return n.when === 'before' ? (l ? `Antes de que ${l}` : `Antes de ${n.f.event.v}`) : l ? `Cuando ${l}` : `Cuando pasa ${n.f.event.v}`; }

export class BlockView {
  constructor(ed) { this.ed = ed; }
  get t() { return this.ed.text; }
  src(r) { return this.t.slice(r.s, r.e); }
  // ---------- Cuerpos ----------
  body(b, owner) {
    b.owner = owner; const el = h('div.bbody', { class: b.top ? 'broot' : '' }); this.ed.bodies.set(el, b); b.el = el;
    const gap = (i) => this.ed.ro || b.kind === 'cases' ? h('div.bgap') : h('div.bgap', {}, button('', (e) => { e.stopPropagation(); this.ed.addAt(e.currentTarget, b, i); }, { ic: 'plus', cls: 'ghost', title: 'Añadir un bloque aquí', tabindex: -1 }));
    b.items.forEach((n, i) => { n.body = b; n.i = i; el.append(gap(i), this.block(n)); });
    if (!b.items.length && !this.ed.ro) el.append(h('button.bempty', { onclick: (e) => { e.stopPropagation(); this.ed.addAt(e.currentTarget, b, 0); } }, icon('plus', 13), b.top ? 'Añade el primer bloque' : 'Añadir')); else el.append(gap(b.items.length));
    return el;
  }
  // ---------- Bloques ----------
  block(n) {
    const c = catOf(n), shut = this.ed.isShut(n), has = n.b.length || this.hasFn(n), el = h('div.bk', { class: `k-${n.k}` + (n.off ? ' off' : ''), tabindex: -1, draggable: !this.ed.ro, style: { '--c': color(c) }, data: { s: E.startOf(n) } }); this.ed.nodes.set(el, n); n.el = el; n.shut = shut;
    const head = h('div.bhead', {}, h('span.bic', { title: CATS[c][0] }, icon(CATS[c][2], 14)), h('div.bsay', {}, this.folded(shut, () => this.say(n))), h('span.btools', {}, has ? button('', (e) => { e.stopPropagation(); this.ed.toggle(n); }, { ic: 'chevron', cls: 'ghost' + (shut ? '' : ' open'), title: shut ? 'Abrir' : 'Cerrar', 'aria-expanded': String(!shut) }) : null, button('', (e) => { e.stopPropagation(); this.ed.blockMenu(e.currentTarget, n); }, { ic: 'dots', cls: 'ghost', title: 'Opciones del bloque' })));
    if (n.c !== undefined) el.append(h('div.bnote', {}, icon('pencil', 11), n.c)); el.append(head);
    if (!shut) for (const x of this.branches(n)) el.append(x); return el;
  }
  /** En un bloque cerrado, los pasos que van dentro de la frase tampoco se dibujan. */
  folded(on, fn) { const was = this.shut; this.shut = was || on; try { return fn(); } finally { this.shut = was; } }
  hasFn(n) { return !!n.l?.args?.items.some((x) => x.k === 'fn') || Object.values(n.v ?? {}).some((x) => x && x.k !== 'id' && (x.k === 'fn' || this.hasFn(x))) || !!n.l?.decls?.items.some((d) => d.v.value?.k === 'fn'); }
  branches(n) {
    if (n.k === 'event') return [this.body(n.l.args.items[0].b[0], n.l.args.items[0])]; if (n.k === 'switch') return [h('div.bcases', {}, n.b[0].items.map((x, i) => { x.body = n.b[0]; x.i = i; return this.block(x); }), !this.ed.ro && button('Otro caso', () => this.ed.addCase(n), { ic: 'plus', cls: 'small ghost' }))];
    const own = /^(func|method|ctor|getter|setter|static)$/.test(n.k) ? n : null, out = [];
    n.b.forEach((b, i) => { if (i || /^(try)$/.test(n.k)) { const w = { try: 'Intentar', elseif: 'Si no, pero', else: 'Si no', catch: 'Si falla', finally: 'Pase lo que pase' }[b.n]; if (w && i) out.push(h('div.bbranch', {}, h('b', {}, w), b.h?.c && this.slot(b.h.c, {}), b.name && [h('span', {}, 'con el error en'), this.field(b.name)], !this.ed.ro && button('', (e) => { e.stopPropagation(); this.ed.edit((t) => E.dropBranch(t, n, i)); }, { ic: 'close', cls: 'ghost small', title: 'Quitar esta parte' }))); } out.push(this.body(b, own)); });
    if (n.k === 'if' && !this.ed.ro) { const last = n.b.at(-1).n === 'else'; out.push(h('div.bmore', {}, button('Si no, pero…', () => this.ed.edit((t) => E.addBranch(t, n, 'true')), { ic: 'plus', cls: 'small ghost' }), !last && button('Si no', () => this.ed.edit((t) => E.addBranch(t, n)), { ic: 'plus', cls: 'small ghost' }))); }
    if (n.k === 'try' && !this.ed.ro && !n.b.some((b) => b.n === 'finally')) out.push(h('div.bmore', {}, button('Pase lo que pase', () => this.ed.edit((t) => E.addTry(t, n, 'finally')), { ic: 'plus', cls: 'small ghost' })));
    return out;
  }
  /** Frase de un bloque. */
  say(n) {
    const w = (s) => h('span', {}, s), b = (s) => h('b', {}, s), v = (x, o) => this.slot(x, o ?? {}), mods = (n.mods ?? []).includes('export') ? h('span.btag', {}, 'compartido') : null, wait = n.mods?.includes('async') ? h('span.btag', {}, 'puede esperar') : null;
    switch (n.k) {
      case 'event': return [b(eventName(n)), this.params(n.l.args.items[0]), n.l.args.items.slice(1).map((x) => [w('solo si'), v(x)])];
      case 'var': return [mods, this.kw(n.f.kw), n.l.decls.items.map((d, i) => [i ? w('y además') : null, this.declName(d), d.f.type && [w('de tipo'), this.field(d.f.type)], d.v.value ? [!d.keys && w('='), v(d.v.value)] : this.ed.ro ? null : button('darle un valor', () => this.ed.edit((t) => t.slice(0, d.e) + ' = 0' + t.slice(d.e)), { cls: 'small ghost' })])];
      case 'set': return n.f.op.v === '=' ? [b('poner'), v(n.v.a), this.op(n, SETS), v(n.v.b)] : [b('cambiar'), v(n.v.a), this.op(n, SETS), v(n.v.b)];
      case 'inc': return [b(n.op === '++' ? 'sumar 1 a' : 'restar 1 a'), v(n.v.a, { tight: true })];
      case 'if': return [b('Si'), v(n.v.c)]; case 'while': return [b('Repetir mientras'), v(n.v.c)]; case 'dowhile': return [b('Hacer y repetir mientras'), v(n.v.c)]; case 'switch': return [b('Según'), v(n.v.c)]; case 'case': return [b('Si es'), v(n.v.c)]; case 'default': return [b('En otro caso')]; case 'try': return [b('Intentar')];
      case 'for': { const d = n.l.decls?.items[0], x = n.v.c, step = n.v.inc; if (n.l.decls?.items.length === 1 && d.v.value && x?.k === 'bin' && step?.k === 'inc' && step.op === '++' && x.v.a.k === 'id' && x.v.a.f.v.v === d.f.name.v) return [b('Repetir contando'), this.declName(d), w('desde'), v(d.v.value), w('mientras'), v(x)]; return [b('Repetir'), w('empezando con'), n.l.decls ? n.l.decls.items.map((y) => [this.declName(y), y.v.value && [w('='), v(y.v.value)]]) : v(n.v.init, { add: null }), w('mientras'), v(x), w('y cada vez'), v(step)]; }
      case 'forof': return [b('Con cada'), this.field(n.f.name, { rename: true }), w('de'), v(n.v.list), n.wait && h('span.btag', {}, 'puede esperar')]; case 'forin': return [b('Con cada nombre'), this.field(n.f.name, { rename: true }), w('de'), v(n.v.list)];
      case 'return': return n.v.a ? [b('Devolver'), v(n.v.a)] : [b('Terminar aquí'), !this.ed.ro && button('con un resultado', () => this.ed.edit((t) => t.slice(0, n.s + 6) + ' true' + t.slice(n.s + 6)), { cls: 'small ghost' })]; case 'throw': return [b('Lanzar el error'), v(n.v.a)];
      case 'break': return [b('Salir'), n.f.label && [w('de'), this.field(n.f.label)]]; case 'continue': return [b('Pasar al siguiente'), n.f.label && [w('de'), this.field(n.f.label)]]; case 'label': return [b('Repetición llamada'), this.field(n.f.label, { rename: true })];
      case 'func': case 'method': return [mods, n.mods?.includes('static') && h('span.btag', {}, 'común a todos'), wait, b(n.k === 'func' ? 'Función' : 'Acción'), n.f.name && this.field(n.f.name, { rename: true }), this.params(n), n.f.type && [w('devuelve'), this.field(n.f.type)]];
      case 'ctor': return [b('Al crearse'), this.params(n)]; case 'getter': return [b('Dato calculado'), this.field(n.f.name, { rename: true }), n.f.type && this.field(n.f.type)]; case 'setter': return [b('Al cambiar'), this.field(n.f.name, { rename: true }), this.params(n)];
      case 'field': return [n.mods?.includes('static') && h('span.btag', {}, 'común a todos'), b('Dato'), this.field(n.f.name, { rename: true }), n.f.type && [w('de tipo'), this.field(n.f.type)], n.v.value && [w('='), v(n.v.value)]];
      case 'class': return [mods, b('Clase'), n.f.name && this.field(n.f.name, { rename: true }), n.f.ext && [w('que amplía'), this.field(n.f.ext)], n.f.impl && [w('con la forma'), this.field(n.f.impl)]];
      case 'import': return [b(n.f.names ? 'Usar' : 'Cargar'), n.f.names && [this.field(n.f.names), w('de')], this.field(n.f.from, { str: true })]; case 'export': return [b('Compartir'), n.f.names ? this.field(n.f.names) : w('todo'), n.f.from && [w('de'), this.field(n.f.from, { str: true })]]; case 'exportdef': return [b('Compartir lo principal'), v(n.v.a)];
      case 'iface': return [mods, b('Forma'), this.field(n.f.name, { rename: true })]; case 'type': return [mods, b('Tipo'), this.field(n.f.name, { rename: true }), w('='), this.field(n.f.type)]; case 'enum': return [mods, b('Opciones'), this.field(n.f.name, { rename: true })]; case 'sig': return [this.field(n.f.name, { rename: true }), n.opt && h('span.btag', {}, 'puede faltar'), n.f.type && [w('de tipo'), this.field(n.f.type)]]; case 'option': return [this.field(n.f.name, { rename: true }), n.v.value && [w('='), v(n.v.value)]];
      case 'note': { const a = h('textarea.bnotetext', { value: n.text, rows: Math.min(8, n.text.split('\n').length), readOnly: this.ed.ro, 'aria-label': 'Nota', onchange: (e) => this.ed.edit((t) => E.note(t, n, e.target.value)) }); if (n.off) { a.classList.add('code'); return [h('span.btag', {}, 'apagado'), a]; } return [a]; }
      case 'debugger': case 'static': case 'block': return [b(KIND[n.k][1])]; case 'expr': return [v(n.v.a)]; case 'code': return [this.raw(n)];
      default: return this.value(n, {}, true);
    }
  }
  /** Código sin bloque propio: se cambia tal cual. */
  raw(n) { const s = this.src(n); return h('textarea.braw', { value: s, rows: Math.min(12, s.split('\n').length), spellcheck: false, readOnly: this.ed.ro, 'aria-label': 'Código', onchange: (e) => this.ed.edit((t) => t.slice(0, n.s) + e.target.value + t.slice(n.e)) }); }
  /** Campo de texto que cambia una palabra del código. */
  field(f, { rename = false, str = false } = {}) { const i = h('input.bfield', { value: f.v, size: Math.max(2, Math.min(40, f.v.length + 1)), spellcheck: false, readOnly: this.ed.ro, 'aria-label': rename ? 'Nombre' : 'Código', oninput: (e) => { e.target.size = Math.max(2, Math.min(40, e.target.value.length + 1)); }, onchange: (e) => { const x = e.target.value.trim(); if (!x) { e.target.value = f.v; return; } if (rename) this.ed.rename(f, x); else this.ed.edit((t) => t.slice(0, f.s) + (str ? E.quote(x, t[f.s]) : x) + t.slice(f.e)); } }); return i; }
  kw(f) { const o = { const: 'fija', let: 'que cambia', var: 'antigua (var)' }; if (!o[f.v] || this.ed.ro) return h('b', {}, o[f.v] ?? f.v); return h('select.bop', { 'aria-label': 'Clase de variable', onchange: (e) => this.ed.edit((t) => t.slice(0, f.s) + e.target.value + t.slice(f.e)) }, Object.entries(o).filter(([k]) => k !== 'var' || f.v === 'var').map(([k, l]) => h('option', { value: k, selected: k === f.v }, l))); }
  declName(d) { return d.keys ? h('span.bvars', {}, d.keys.map((k) => h('code', {}, k)), h('small', {}, 'sacados de')) : this.field(d.f.name, { rename: true }); }
  op(n, all) { const cur = n.f.op, group = all === SETS ? Object.keys(SETS) : [['+', '-', '*', '/', '%', '**'], ['===', '!==', '<', '>', '<=', '>='], ['&&', '||', '??'], ['&', '|', '^', '<<', '>>', '>>>'], ['==', '!=', '===', '!==']].find((g) => g.includes(cur.v)) ?? [cur.v]; return h('select.bop', { disabled: this.ed.ro, 'aria-label': 'Operación', onchange: (e) => this.ed.edit((t) => t.slice(0, cur.s) + e.target.value + t.slice(cur.e)) }, group.map((k) => h('option', { value: k, selected: k === cur.v }, all[k] ?? k))); }
  params(f) { const l = f.l.params; return h('span.bparams', {}, l.items.length ? h('small', {}, 'con') : null, l.items.map((p, i) => h('span.bparam', { title: p.ty ? typeName(p.ty) : null }, p.rest && '…', p.keys ? p.keys.map((k) => h('code', {}, k)) : this.field(p.f.name, { rename: true }), p.f.type && [h('small', {}, ':'), this.field(p.f.type)], p.v.def && [h('small', {}, '='), this.slot(p.v.def, {})], !this.ed.ro && button('', (e) => { e.stopPropagation(); this.ed.edit((t) => E.removeItem(t, l, i)); }, { ic: 'close', cls: 'ghost', title: 'Quitar este dato', tabindex: -1 }))), !this.ed.ro && !/^(setter|getter)$/.test(f.k) && button('', (e) => { e.stopPropagation(); this.ed.addParam(f); }, { ic: 'plus', cls: 'ghost', title: 'Recibir otro dato', tabindex: -1 })); }
  // ---------- Valores ----------
  /** Un hueco con su valor. tight: va junto a un operador. add: cómo ponerlo si falta. */
  slot(n, { tight = false, list = null, par = null } = {}) {
    if (!n) return h('span.bval.bnone', {}, 'sin valor'); const c = catOf(n), el = h('span.bval', { class: `v-${n.k}`, style: { '--c': color(c) }, title: n.ty ? typeName(n.ty) : null }); this.ed.values.set(el, n); n.el = el; n.tight = tight; n.list = list; n.par2 = par; el.append(...this.flat(this.value(n)));
    if (!this.ed.ro) el.append(button('', (e) => { e.stopPropagation(); this.ed.pickValue(e.currentTarget, n); }, { ic: 'chevron', cls: 'ghost bcaret', title: 'Cambiar este valor' })); return el;
  }
  flat(x) { return [x].flat(6).filter((y) => y != null && y !== false); }
  /** Trozos de una frase con huecos. */
  phrase(text, n, used) { return text.split(/\{(\d)\}/).map((p, i) => { if (i % 2 === 0) return p.trim() ? h(i || !n.st ? 'span' : 'b', {}, p.trim()) : null; if (p === '9') return this.slot(n.v.obj, { tight: true }); const a = n.l.args.items[+p]; used.add(+p); return a ? this.slot(a, { list: [n, +p], par: n.pars?.[+p]?.name }) : this.ed.ro ? null : button(PARAMS[n.pars?.[+p]?.name] ?? 'dato', () => this.ed.addArg(n, +p), { ic: 'plus', cls: 'small ghost' }); }); }
  args(n, used = new Set()) {
    const l = n.l.args, out = l.items.map((a, i) => used.has(i) ? null : h('span.barg', {}, n.pars?.[i] && h('small', {}, PARAMS[n.pars[i].name] ?? n.pars[i].name), this.slot(a, { list: [n, i], par: n.pars?.[i]?.name }))), next = n.pars?.[l.items.length] ?? (n.pars?.at(-1)?.rest ? n.pars.at(-1) : null);
    if (!this.ed.ro && (next || !n.pars) && !(next && used.has(l.items.length))) out.push(button('', (e) => { e.stopPropagation(); this.ed.addArg(n, l.items.length); }, { ic: 'plus', cls: 'ghost badd', title: next ? `Añadir: ${PARAMS[next.name] ?? next.name}` : 'Añadir un dato', tabindex: -1 })); return out;
  }
  value(n, o = {}, st = false) {
    const w = (s) => h('span', {}, s), v = (x, q) => this.slot(x, q ?? {}), set = (code) => this.ed.edit((t) => E.replace(t, n, code, n.tight)), ro = this.ed.ro, wait = n.wait && h(st ? 'b' : 'span', {}, 'esperar a');
    switch (n.k) {
      case 'num': return h('input.bnum', { value: n.f.v.v, size: Math.max(1, n.f.v.v.length), readOnly: ro, inputMode: 'decimal', 'aria-label': 'Número', oninput: (e) => { e.target.size = Math.max(1, e.target.value.length); }, onchange: (e) => { const x = e.target.value.trim().replace(/^(-?\d*),(\d+)$/, '$1.$2'); if (x) set(x); else e.target.value = n.f.v.v; } });
      case 'str': return h('input.bstr', { value: n.f.v.v, size: Math.max(2, Math.min(46, n.f.v.v.length + 1)), readOnly: ro, spellcheck: false, 'aria-label': 'Texto', oninput: (e) => { e.target.size = Math.max(2, Math.min(46, e.target.value.length + 1)); }, onchange: (e) => set(E.quote(e.target.value, n.q)) });
      case 'tmpl': return [n.l.parts.items.map((p) => p.k === 'hole' ? v(p.v) : p.text || n.l.parts.items.length === 1 ? h('input.bstr', { value: p.text, size: Math.max(1, Math.min(46, p.text.length + 1)), readOnly: ro, spellcheck: false, 'aria-label': 'Texto', oninput: (e) => { e.target.size = Math.max(1, Math.min(46, e.target.value.length + 1)); }, onchange: (e) => this.ed.edit((t) => t.slice(0, p.s) + E.chunk(e.target.value) + t.slice(p.e)) }) : null), !ro && button('', (e) => { e.stopPropagation(); this.ed.edit((t) => t.slice(0, n.l.parts.items.at(-1).e) + ' ${0}' + t.slice(n.l.parts.items.at(-1).e)); }, { ic: 'plus', cls: 'ghost badd', title: 'Añadir un dato al texto', tabindex: -1 })];
      case 'bool': return h('button.bbool', { disabled: ro, 'aria-pressed': n.f.v.v, onclick: (e) => { e.stopPropagation(); set(n.f.v.v === 'true' ? 'false' : 'true'); } }, n.f.v.v === 'true' ? 'Sí' : 'No');
      case 'nil': return w('sin valor'); case 'id': return h('code', {}, n.f.v.v === 'this' ? 'este objeto' : n.f.v.v); case 'regex': return this.field(n.f.v);
      case 'prop': { const p = PROPS[n.f.name.v]; return p ? [w(p), h('small', {}, 'de'), v(n.v.obj, { tight: true })] : [v(n.v.obj, { tight: true }), h('small', {}, '▸'), h('code', {}, n.f.name.v)]; }
      case 'elem': return [w('elemento'), v(n.v.i), h('small', {}, 'de'), v(n.v.obj, { tight: true })];
      case 'call': { const s = sayOf(n.sym, n.f.name?.v, n.v.obj), used = new Set(); if (s && !(n.v.obj && !s[1].includes('{9}') && !['id'].includes(n.v.obj.k))) { const p = this.phrase(s[1], n, used); return [wait, p, this.args(n, used)]; } return [wait, n.v.obj && [v(n.v.obj, { tight: true }), h('small', {}, '▸')], n.v.fn && v(n.v.fn, { tight: true }), n.f.name && h(st ? 'b' : 'code', {}, n.f.name.v), !n.l.args.items.length && h('small', {}, '( )'), this.args(n)]; }
      case 'new': return [w('nuevo'), n.f.name ? h('code', {}, n.f.name.v) : v(n.v.fn, { tight: true }), this.args(n)];
      case 'bin': return [v(n.v.a, { tight: true }), this.op(n, OPS), v(n.v.b, { tight: true })]; case 'set': return [v(n.v.a), this.op(n, SETS), v(n.v.b)]; case 'inc': return [w(n.op === '++' ? 'sumar 1 a' : 'restar 1 a'), v(n.v.a, { tight: true })];
      case 'un': return [w({ '!': 'no se cumple', '-': 'menos', '+': 'número de', '~': 'bits al revés de' }[n.op]), v(n.v.a, { tight: true })]; case 'cond': return [w('si se cumple'), v(n.v.c, { tight: true }), w('entonces'), v(n.v.a), w('si no'), v(n.v.b)];
      case 'await': return [h(st ? 'b' : 'span', {}, 'esperar a'), v(n.v.a, { tight: true })]; case 'yield': return [w('dar y seguir después'), n.v.a && v(n.v.a)]; case 'spread': return [w('todo lo de'), v(n.v.a, { tight: true })]; case 'typeof': return [w('clase de valor de'), v(n.v.a, { tight: true })]; case 'delete': return [h('b', {}, 'borrar'), v(n.v.a, { tight: true })]; case 'void': return [w('sin resultado'), v(n.v.a, { tight: true })];
      case 'as': return [v(n.v.a, { tight: true }), h('small', {}, n.op === 'as' ? 'como' : 'con la forma de'), this.field(n.f.type)]; case 'sure': return [v(n.v.a, { tight: true }), h('small', {}, 'seguro')];
      case 'arr': return [n.l.items.items.map((x, i) => h('span.barg', {}, this.slot(x, { list: [n, i] }))), !n.l.items.items.length && w('lista vacía'), !ro && button('', (e) => { e.stopPropagation(); this.ed.edit((t) => E.addItem(t, n.l.items, this.src(n.l.items.items.at(-1) ?? { s: 0, e: 0 }) || '0')); }, { ic: 'plus', cls: 'ghost badd', title: 'Añadir a la lista', tabindex: -1 })];
      case 'obj': return h('span.bobj', {}, n.l.props.items.map((p, i) => h('span.bpair', {}, p.k === 'pair' ? [h('small', { title: p.f.name.v }, this.field(p.f.name)), v(p.v.value)] : p.k === 'short' ? h('code', {}, p.f.name.v) : p.k === 'spread' ? [w('todo lo de'), v(p.v.a, { tight: true })] : p.b.length ? this.fn(p, p.f.name?.v) : this.raw(p), !ro && button('', (e) => { e.stopPropagation(); this.ed.edit((t) => E.removeItem(t, n.l.props, i)); }, { ic: 'close', cls: 'ghost badd', title: 'Quitar', tabindex: -1 }))), !ro && button('', (e) => { e.stopPropagation(); this.ed.addProp(e.currentTarget, n); }, { ic: 'plus', cls: 'ghost badd', title: 'Añadir un dato', tabindex: -1 }));
      case 'fn': return this.fn(n); case 'class': return [h('b', {}, 'Clase'), n.f.name && h('code', {}, n.f.name.v), this.body(n.b[0], null)];
      default: return this.raw(n);
    }
  }
  /** Función escrita dentro de otra cosa: sus pasos van debajo. */
  fn(n, name) { if (n.v.ret) return [h('small', {}, n.l.params.items.length ? 'para' : ''), this.params(n), h('small', {}, '→'), this.slot(n.v.ret, {}), !this.ed.ro && button('pasos', (e) => { e.stopPropagation(); this.ed.edit((t) => E.toSteps(t, n)); }, { cls: 'small ghost', title: 'Convertir en varios pasos' })]; if (this.shut) return h('span', {}, 'hacer…'); return h('div.bfn', {}, h('div.bfnhead', {}, h('b', {}, name ?? 'hacer'), n.mods?.includes('async') && h('span.btag', {}, 'puede esperar'), this.params(n)), n.b[0] && this.body(n.b[0], n)); }
}
