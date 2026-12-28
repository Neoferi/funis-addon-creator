/** Árbol de archivos virtualizado: solo existen en la página las filas visibles. */
import { h, icon, button, api, state, packs, packOf, packLabel, emit, menu, prompt, confirmBox, dialog, toast, fail, debounce, strictText } from './core.js';
import { grouped } from './recent.js';
import { jsonType, viewKind } from '../shared/filetypes.js';


const ROW = 24;
const COLOR = { image: '#f48fb1', structure: '#ffca55', audio: '#80cbc4' };
export const fileColor = (kind, rel) => COLOR[viewKind(rel)] ?? (/\.(js|ts)$/i.test(rel) ? '#ffe066' : /\.mcfunction$/i.test(rel) ? '#ff8fb1' : /\.json$/i.test(rel) ? jsonType(kind, rel)?.color ?? '#7a8494' : '#7a8494');
const BAD = /[<>:"|?*\\\0-\x1f]|(^|\/)\.{1,2}(\/|$)|[. ](\/|$)|\/\/|^\/|\/$/;
export const checkPath = (v) => (BAD.test(v) ? 'La ruta contiene caracteres no permitidos' : null);

export class Explorer {
  constructor(host) {
    this.open = new Set();
    this.filter = '';
    this.trees = new Map();
    this.input = h('input', { type: 'search', placeholder: 'Filtrar archivos', spellcheck: false, 'aria-label': 'Filtrar archivos', oninput: debounce(() => { this.filter = this.input.value.trim().toLowerCase(); this.flatten(); this.box.scrollTop = 0; }, 100) });
    this.inner = h('div.rows');
    this.box = h('div.scroll.tree', { role: 'tree', tabindex: 0, 'aria-multiselectable': 'true', onscroll: () => this.render(), onkeydown: (e) => this.key(e) }, this.inner);
    host.append(h('div.panelhead', {}, this.input, button('', () => newFile(), { ic: 'plus', title: 'Nuevo archivo (Ctrl+N)' }), button('', () => { const r = this.rows[this.focus] ?? this.rows[0]; if (r) newFolder(r.id, folderOf(r)); }, { ic: 'folder', title: 'Nueva carpeta' })), this.box);
    new ResizeObserver(() => this.render()).observe(this.box);
    this.rows = [];
    this.sel = new Map(); // clave -> fila seleccionada
    this.clip = null; // { cut, items } de copiar o cortar
  }

  /** Reconstruye el árbol de un pack a partir de su lista plana. */
  update(id) {
    const l = state.files.get(id);
    if (!l) { this.trees.delete(id); return; }
    const root = { dirs: new Map(), files: [] };
    const dir = (p) => { let n = root; if (p) for (const s of p.split('/')) { if (!n.dirs.has(s)) n.dirs.set(s, { dirs: new Map(), files: [] }); n = n.dirs.get(s); } return n; };
    for (const d of l.dirs) dir(d);
    for (const f of l.files) { const i = f.lastIndexOf('/'); dir(f.slice(0, Math.max(0, i))).files.push(f.slice(i + 1)); }
    this.trees.set(id, root);
    this.flatten();
  }
  reset() { this.sel.clear(); this.clip = null; this.trees.clear(); this.open.clear(); this.filter = this.input.value = ''; for (const p of packs()) { this.open.add(p.id + '/'); this.update(p.id); } this.flatten(); this.box.scrollTop = 0; }

  flatten() {
    // La fila enfocada se sigue por su archivo: su número cambia al añadir o quitar otros
    const [focus, anchor] = [this.focus, this.anchor].map((i) => (this.rows?.[i] ? keyOf(this.rows[i]) : null));
    const rows = [], cmp = (a, b) => a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' });
    for (const p of packs()) {
      const t = this.trees.get(p.id);
      if (!t) continue;
      rows.push({ id: p.id, rel: '', name: packLabel(p.kind), dir: true, root: true, depth: 0, kind: p.kind, open: true });
      if (this.filter) {
        const w = this.filter.split(/\s+/);
        for (const f of state.files.get(p.id).files.filter((x) => w.every((q) => x.toLowerCase().includes(q))).sort(cmp).slice(0, 3000)) rows.push({ id: p.id, rel: f, name: f.split('/').pop(), hint: f.split('/').slice(0, -1).join('/'), depth: 1, kind: p.kind });
        continue;
      }
      const isOpen = this.open.has(p.id + '/');
      rows.at(-1).open = isOpen;
      const walk = (n, base, depth) => {
        for (const d of [...n.dirs.keys()].sort(cmp)) { const rel = base + d, o = this.open.has(p.id + '/' + rel); rows.push({ id: p.id, rel, name: d, dir: true, depth, kind: p.kind, open: o }); if (o) walk(n.dirs.get(d), rel + '/', depth + 1); }
        for (const f of n.files.sort(cmp)) rows.push({ id: p.id, rel: base + f, name: f, depth, kind: p.kind });
      };
      if (isOpen) walk(t, '', 1);
    }
    this.rows = rows;
    const at = (k) => { const i = k == null ? -1 : rows.findIndex((r) => keyOf(r) === k); return i < 0 ? null : i; };
    this.focus = at(focus); this.anchor = at(anchor);
    for (const [k, r] of this.sel) if (r.rel && !this.exists(r.id, r.rel)) this.sel.delete(k);
    this.inner.style.height = rows.length * ROW + 'px';
    this.render();
  }

  render() {
    const a = Math.max(0, Math.floor(this.box.scrollTop / ROW) - 6), b = Math.min(this.rows.length, a + Math.ceil((this.box.clientHeight || 600) / ROW) + 12);
    const cur = state.active;
    this.inner.replaceChildren(...this.rows.slice(a, b).map((r, i) => h('div.item', {
      role: 'treeitem', 'aria-level': r.depth + 1, 'aria-expanded': r.dir ? String(r.open) : null, 'aria-selected': String(this.sel.has(keyOf(r))), 'aria-current': String(cur?.id === r.id && cur?.rel === r.rel), title: r.rel || r.name, draggable: !r.root, class: (r.root ? 'root ' : '') + (this.sel.has(keyOf(r)) ? 'sel ' : '') + (this.clip?.cut && this.clip.items.some((x) => keyOf(x) === keyOf(r)) ? 'cut ' : '') + (this.focus === a + i ? 'focus' : ''),
      style: { top: (a + i) * ROW + 'px', paddingLeft: 8 + r.depth * 14 + 'px' }, onclick: (e) => this.click(e, a + i, r), oncontextmenu: (e) => { e.preventDefault(); this.focus = a + i; if (!this.sel.has(keyOf(r))) this.pick(r); this.render(); this.context(e, r); },
      ondragstart: (e) => { if (!this.sel.has(keyOf(r))) this.pick(r); this.drag = this.targets(r); e.dataTransfer.effectAllowed = 'copyMove'; e.dataTransfer.setData('text/plain', this.drag.map((x) => x.rel).join('\n')); }, ondragend: () => { this.drag = null; },
      ondragover: (e) => { if (!this.drag && !e.dataTransfer.types.includes('Files')) return; e.preventDefault(); e.dataTransfer.dropEffect = !this.drag || e.ctrlKey ? 'copy' : 'move'; e.currentTarget.classList.add('drop'); }, ondragleave: (e) => e.currentTarget.classList.remove('drop'), ondrop: (e) => { e.preventDefault(); e.currentTarget.classList.remove('drop'); this.drop(e, r); },
    }, r.dir ? h('span.chev', { class: r.open ? 'open' : '' }, icon('chevron', 12)) : h('span.dot', { style: { background: fileColor(r.kind, r.rel) } }), h('span.label', {}, r.name), r.hint && h('small', {}, r.hint))));
  }
  exists(id, rel) { const l = state.files.get(id), x = rel.toLowerCase(); return !!l && (l.files.some((f) => f.toLowerCase() === x) || l.dirs.some((d) => d.toLowerCase() === x)); }
  pick(r) { this.sel = new Map([[keyOf(r), r]]); }
  click(e, i, r) {
    if (e.shiftKey && this.focus != null) { const [a, b] = [this.anchor ?? this.focus, i].sort((x, y) => x - y); this.sel = new Map(this.rows.slice(a, b + 1).filter((x) => !x.root).map((x) => [keyOf(x), x])); this.focus = i; this.render(); return; }
    this.focus = this.anchor = i;
    if (e.ctrlKey || e.metaKey) { if (r.root) return; if (!this.sel.delete(keyOf(r))) this.sel.set(keyOf(r), r); this.render(); return; }
    this.pick(r);
    this.render();
    this.activate(r);
  }
  /** Elementos sobre los que actúa una orden: la selección, sin lo que ya está dentro de una carpeta seleccionada. */
  targets(r) {
    const l = (r && !this.sel.has(keyOf(r)) ? [r] : [...this.sel.values()]).filter((x) => x.rel);
    return l.filter((x) => !l.some((y) => y !== x && y.dir && y.id === x.id && x.rel.startsWith(y.rel + '/')));
  }
  /** Ruta libre: nombre_copia, nombre_copia2… */
  free(id, base, name, dir) {
    const at = (n) => (base ? base + '/' : '') + n, dot = dir ? -1 : name.indexOf('.', 1);
    if (!this.exists(id, at(name))) return at(name);
    const stem = dot < 0 ? name : name.slice(0, dot), ext = dot < 0 ? '' : name.slice(dot);
    for (let i = 1; ; i++) { const p = at(stem + '_copia' + (i > 1 ? i : '') + ext); if (!this.exists(id, p)) return p; }
  }
  copy(items, cut) { if (!items.length) return; this.clip = { cut, items }; this.render(); toast((cut ? 'Cortado: ' : 'Copiado: ') + (items.length === 1 ? items[0].rel : items.length + ' elementos')); }
  async paste(r) {
    if (!this.clip || !r) return;
    const { cut, items } = this.clip;
    if (await this.transfer(items, r.id, folderOf(r), !cut) && cut) this.clip = null;
    this.render();
  }
  /** Copia o mueve a una carpeta. Nunca sobrescribe. */
  async transfer(items, id, base, copy) {
    let n = 0, last = null;
    const touched = new Set([id]);
    try {
      await grouped(copy ? 'Copiar en el explorador' : 'Mover en el explorador', async () => { for (const x of items) {
        const name = x.rel.split('/').pop(), from = x.rel.split('/').slice(0, -1).join('/');
        if (!copy && x.id === id && from === base) continue;
        if (!copy && x.id !== id && state.unsaved(x.id, x.rel)) throw new Error('Guarda «' + x.rel + '» antes de moverlo a otro pack');
        if (copy && state.unsaved(x.id, x.rel)) toast('«' + name + '» tiene cambios sin guardar: se copia la última versión guardada.');
        const to = copy ? this.free(id, base, name, x.dir) : (base ? base + '/' : '') + name;
        if (copy) await api('copy', x.id, x.rel, id, to);
        else { await api('rename', x.id, x.rel, to, id); if (x.id === id) emit('renamed', { id, from: x.rel, to }); else emit('removed', { id: x.id, rel: x.rel }); touched.add(x.id); }
        n++; last = to;
        if (copy) await refresh(id); // para que el siguiente nombre libre lo tenga en cuenta
      } });
    } catch (e) { fail(e); }
    for (const t of touched) await refresh(t).catch(fail);
    if (last) { this.reveal(id, last); if (n === items.length) toast((copy ? 'Copiado' : 'Movido') + (n > 1 ? ': ' + n + ' elementos' : ': ' + last)); }
    return n === items.length;
  }
  async drop(e, r) {
    const id = r.id, base = folderOf(r), copy = e.ctrlKey;
    if (this.drag) {
      const items = this.drag.filter((x) => copy || x.id !== id || x.rel.split('/').slice(0, -1).join('/') !== base).filter((x) => x.id !== id || x.rel !== base);
      this.drag = null;
      if (!items.length) return;
      if (copy || await confirmBox('Mover', (items.length === 1 ? '«' + items[0].rel + '»' : items.length + ' elementos') + ' a «' + (base || r.name) + '». Las referencias en otros archivos no se cambian.', 'Mover')) await this.transfer(items, id, base, copy);
      return;
    }
    // Archivos y carpetas arrastrados desde Windows. Las entradas se leen antes de cualquier espera.
    const entries = [...e.dataTransfer.items].map((x) => x.webkitGetAsEntry?.()).filter(Boolean);
    let ok = 0;
    const skipped = [];
    const add = async (en, dir) => {
      const rel = (dir ? dir + '/' : '') + en.name;
      if (en.isFile) {
        const f = await new Promise((y, n) => en.file(y, n));
        const w = checkPath(rel) ? { exists: true } : await api('write', id, rel, new Uint8Array(await f.arrayBuffer()), null);
        if (w.exists) skipped.push(rel); else ok++;
        return;
      }
      const rd = en.createReader();
      for (;;) { const l = await new Promise((y, n) => rd.readEntries(y, n)); if (!l.length) break; for (const x of l) await add(x, rel); }
    };
    try { for (const en of entries) await add(en, base); } catch (x) { fail(x); }
    await refresh(id).catch(fail);
    if (ok) toast(ok === 1 ? 'Archivo añadido' : ok + ' archivos añadidos');
    if (skipped.length) toast('No se añadieron porque ya existen o su nombre no es válido: ' + skipped.slice(0, 5).join(', ') + (skipped.length > 5 ? '…' : ''), 'error');
  }

  activate(r) { if (r.dir) { const k = r.id + '/' + r.rel; if (this.open.has(k)) this.open.delete(k); else this.open.add(k); this.flatten(); } else emit('open', { id: r.id, rel: r.rel }); }
  key(e) {
    const n = this.rows.length, go = (i) => { this.focus = Math.max(0, Math.min(n - 1, i)); const y = this.focus * ROW; if (y < this.box.scrollTop) this.box.scrollTop = y; else if (y + ROW > this.box.scrollTop + this.box.clientHeight) this.box.scrollTop = y + ROW - this.box.clientHeight; this.render(); };
    const r = this.rows[this.focus];
    const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (r && /^(ArrowDown|ArrowUp)$/.test(e.key)) queueMicrotask(() => { const x = this.rows[this.focus]; if (x) { this.pick(x); this.anchor = this.focus; this.render(); } });
    if (ctrl && k === 'c') this.copy(this.targets(r), false); else if (ctrl && k === 'x') this.copy(this.targets(r), true); else if (ctrl && k === 'v') this.paste(r); else if (ctrl && k === 'd') { if (r?.rel) duplicate(this, this.targets(r)); }
    else if (ctrl) return;
    else if (e.key === 'Escape') { this.clip = null; this.render(); }
    else if (e.key === 'ArrowDown') go((this.focus ?? -1) + 1); else if (e.key === 'ArrowUp') go((this.focus ?? 1) - 1);
    else if (r && (e.key === 'Enter' || (e.key === 'ArrowRight' && r.dir && !r.open) || (e.key === 'ArrowLeft' && r.dir && r.open))) this.activate(r);
    else if (r?.rel && e.key === 'F2') rename(r); else if (r?.rel && e.key === 'Delete') remove(this.targets(r)); else return;
    e.preventDefault();
  }
  /** Abre las carpetas hasta un archivo y lo muestra. */
  reveal(id, rel) {
    if (this.filter || !packOf(id)) { this.render(); return; }
    this.open.add(id + '/');
    const parts = rel.split('/');
    for (let i = 1; i < parts.length; i++) this.open.add(id + '/' + parts.slice(0, i).join('/'));
    this.flatten();
    const i = this.rows.findIndex((r) => r.id === id && r.rel === rel);
    if (i < 0) return;
    this.focus = this.anchor = i;
    this.pick(this.rows[i]);
    const y = i * ROW;
    if (y < this.box.scrollTop || y + ROW > this.box.scrollTop + this.box.clientHeight) this.box.scrollTop = y - this.box.clientHeight / 2;
    this.render();
  }
  context(e, r) {
    const base = folderOf(r), items = this.targets(r), many = items.length > 1, id = !r.dir && ownId(r);
    menu(e.clientX, e.clientY, [
      !r.dir && { label: 'Abrir', run: () => { for (const x of many ? items : [r]) if (!x.dir) emit('open', { id: x.id, rel: x.rel }); } },
      { label: 'Nuevo archivo…', run: () => newFile(r.id, base) },
      { label: 'Nueva carpeta…', run: () => newFolder(r.id, base) },
      { label: 'Contraer todas las carpetas', run: () => { for (const k of [...this.open]) if (!k.endsWith('/')) this.open.delete(k); this.flatten(); } },
      '-', r.rel && { label: 'Cortar', key: 'Ctrl+X', run: () => this.copy(items, true) }, r.rel && { label: 'Copiar', key: 'Ctrl+C', run: () => this.copy(items, false) }, this.clip && { label: 'Pegar', key: 'Ctrl+V', run: () => this.paste(r) },
      r.rel && { label: many ? 'Duplicar' : 'Duplicar…', key: 'Ctrl+D', run: () => duplicate(this, items) },
      '-', r.rel && { label: 'Copiar ruta', run: () => navigator.clipboard.writeText(items.map((x) => x.rel).join('\n')).catch(fail) }, id && !many && { label: 'Copiar identificador', run: () => navigator.clipboard.writeText(id).then(() => toast('Copiado: ' + id)).catch(fail) }, { label: 'Mostrar en el Explorador de Windows', run: () => api('reveal', r.id, r.rel).catch(fail) },
      r.rel && !r.dir && !many && { label: '¿Dónde se usa?', run: () => usesOf(r) }, r.rel && !r.dir && !many && { label: 'Historial de versiones…', run: () => emit('history', { id: r.id, rel: r.rel }) },
      r.rel && '-', r.rel && !many && { label: 'Cambiar nombre o mover…', key: 'F2', run: () => rename(r) }, r.rel && { label: many ? `Eliminar ${items.length} elementos` : 'Eliminar', key: 'Supr', danger: true, run: () => remove(items) },
    ]);
  }
}

async function newFolder(id, base) {
  const v = await prompt('Nueva carpeta', `Ruta dentro de «${packLabel(packOf(id).kind)}»`, base ? base + '/' : '', { check: checkPath });
  if (v) await api('mkdir', id, v).then(() => refresh(id)).catch(fail);
}
const keyOf = (r) => r.id + '/' + r.rel;
const folderOf = (r) => (r.dir ? r.rel : r.rel.split('/').slice(0, -1).join('/'));
/** Identificador que define un archivo, según el índice del addon. */
function ownId(r) { for (const m of state.index.values()) for (const [k, v] of m) if (v?.[0] === r.id && v[1] === r.rel) return k; return null; }

/** Duplica junto al original. Con un solo archivo pregunta el nombre y puede adaptar su identificador. */
async function duplicate(ex, items) {
  if (!items.length) return;
  const by = (x) => ex.free(x.id, x.rel.split('/').slice(0, -1).join('/'), x.rel.split('/').pop(), x.dir);
  if (items.length > 1) { let n = 0; await grouped('Duplicar', async () => { for (const x of items) try { await api('copy', x.id, x.rel, x.id, by(x)); await refresh(x.id); n++; } catch (e) { fail(e); } }); if (n) toast(n === 1 ? '1 elemento duplicado' : n + ' elementos duplicados'); return; }
  const r = items[0], stem = (p) => p.split('/').pop().split('.')[0];
  if (state.unsaved(r.id, r.rel)) toast('Hay cambios sin guardar: se duplica la última versión guardada.');
  let text = null, own = null;
  if (!r.dir && /\.json$/i.test(r.rel)) try { text = strictText((await api('read', r.id, r.rel)).data); own = text && /("identifier"\s*:\s*")(geometry\.|[^":]+:)?([^":]+)(")/.exec(text); } catch { /* se copia tal cual */ }
  const a = await dialog('Duplicar', (close) => {
    const err = h('p.error', { role: 'alert' }), path = h('input', { value: by(r), spellcheck: false, autofocus: true });
    const next = h('input', { value: own ? (own[2] ?? '') + stem(by(r)).toLowerCase() : '', spellcheck: false }), change = h('input', { type: 'checkbox', checked: true, onchange: () => { next.disabled = !change.checked; } });
    let typed = false;
    next.oninput = () => { typed = true; };
    path.oninput = () => { if (own && !typed) next.value = (own[2] ?? '') + stem(path.value).toLowerCase(); };
    setTimeout(() => { const i = path.value.lastIndexOf('/') + 1, d = path.value.indexOf('.', i); path.setSelectionRange(i, d < 0 || r.dir ? path.value.length : d); });
    const go = (e) => {
      e.preventDefault();
      const p = path.value.trim(), m = !p ? 'Escribe una ruta' : checkPath(p) ?? (ex.exists(r.id, p) ? 'Ya existe un archivo o carpeta con ese nombre' : own && change.checked && !/^[\w.:-]+$/.test(next.value.trim()) ? 'El identificador contiene caracteres no permitidos' : null);
      if (m) { err.textContent = m; return; }
      close({ path: p, id: own && change.checked ? next.value.trim() : null });
    };
    return h('form', { onsubmit: go }, h('label.field', {}, 'Ruta de la copia', path), own && h('label.check', {}, change, 'Cambiar también el identificador'), own && h('label.field', {}, 'Identificador', next), err, h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Duplicar')));
  });
  if (!a) return;
  try {
    if (a.id) { const w = await api('write', r.id, a.path, new TextEncoder().encode(text.slice(0, own.index) + own[1] + a.id + own[4] + text.slice(own.index + own[0].length)), null); if (w.exists) throw new Error('Ya existe un archivo en esa ruta'); } else await api('copy', r.id, r.rel, r.id, a.path);
    await refresh(r.id);
    if (r.dir) ex.reveal(r.id, a.path); else emit('open', { id: r.id, rel: a.path });
  } catch (e) { fail(e); }
}

/** Archivos del addon que nombran lo que define este. */
async function usesOf(r) {
  const names = [];
  for (const [list, m] of state.index) for (const [name, [id, rel]] of m) if (id === r.id && rel === r.rel && !['family', 'event', 'property', 'lang', 'blockState'].includes(list)) names.push({ list, name, id, rel });
  if (!names.length) { toast('Este archivo no define nada que otros puedan nombrar'); return; }
  const l = await api('uses', names.slice(0, 2000)), to = await dialog(`¿Dónde se usa «${r.rel.split('/').pop()}»?`, (close) => [h('p.hint', {}, names.slice(0, 4).map((n) => n.name).join(' · ') + (names.length > 4 ? ' …' : '')), l.length ? h('div.pick', {}, l.map((x) => h('button', { onclick: () => close(x) }, h('span', {}, x.rel.split('/').pop()), h('small', {}, `${packOf(x.id)?.kind}/${x.rel} : ${x.line}`)))) : h('p.empty', {}, 'Ningún otro archivo del addon lo nombra.')], { wide: true });
  if (to) emit('open', to);
}
export async function refresh(id) { const l = await api('list', id); state.files.set(id, l); emit('files', id); }
async function rename(r) {
  const v = await prompt('Cambiar nombre o mover', 'Ruta dentro del pack', r.rel, { check: checkPath, hint: 'Las referencias en otros archivos no se cambian.' });
  if (!v || v === r.rel) return;
  try { await grouped('Cambiar nombre', () => api('rename', r.id, r.rel, v)); await refresh(r.id).catch(fail); emit('renamed', { id: r.id, from: r.rel, to: v }); } catch (e) { fail(e); }
}
async function remove(items) {
  if (!items.length) return;
  const one = items.length === 1 && items[0], lost = items.some((x) => state.unsaved(x.id, x.rel));
  if (!(await confirmBox('Eliminar', [one ? `«${one.rel}» se moverá a la papelera de Windows${one.dir ? ' con todo su contenido' : ''}.` : `${items.length} elementos se moverán a la papelera de Windows: ${items.slice(0, 6).map((x) => x.rel).join(', ')}${items.length > 6 ? '…' : ''}.`, ' Podrás recuperarlo desde allí.', lost && ' Los cambios sin guardar se perderán.'].filter(Boolean).join(''), 'Enviar a la papelera', true))) return;
  let n = 0;
  try { await grouped('Eliminar', async () => { for (const x of items) { await api('trash', x.id, x.rel); emit('removed', { id: x.id, rel: x.rel }); n++; } }); } catch (e) { fail(e); }
  for (const id of new Set(items.map((x) => x.id))) await refresh(id).catch(fail);
  if (n) toast(n === 1 ? 'Enviado a la papelera' : n + ' elementos enviados a la papelera');
}

/** Espacio de nombres más usado por el addon. */
export function namespace() {
  const n = new Map();
  for (const l of ['entity', 'item', 'block']) for (const id of state.index.get(l)?.keys() ?? []) { const [ns, x] = id.split(':'); if (x && ns !== 'minecraft') n.set(ns, (n.get(ns) ?? 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'custom';
}

export const newFile = (id, base) => import('./newfile.js').then((m) => m.newFile(id, base)).catch(fail);
