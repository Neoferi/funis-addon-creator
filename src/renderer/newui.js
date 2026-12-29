/** Panel «Interfaces»: lista, plantillas, y los archivos del juego que salen de cada diseño. */
import { h, api, button, icon, dialog, state, emit, listen, toast, fail, idx, isOwn, indexReady, packOf, fillWith, debounce, strictText, prompt } from './core.js';
import { namespace, refresh, checkPath } from './explorer.js';
import { textureFile, texture } from './assets.js';
import { shootUi, shootForm, pngOf } from './uidraw.js';
import { TARGETS, FORM_KINDS, FORM_TEMPLATES, isOfficial, convert } from '../shared/uiforms.js';
import { FOLDER, KINDS, TEMPLATES, fromTemplate, templateSet, parseDesign, printDesign, normalize, isDesign, isMade, buildUi, checkDesign, moduleVersions, uiVersion, canLive, sayer } from '../shared/ui.js';
import { planSystems, systemById, NeedsVersion } from '../shared/systems.js';
import { systemsOf } from './uidesigner.js';
import { packIo } from './batch.js';

const rp = () => state.project?.rp?.id, bp = () => state.project?.bp?.id, enc = new TextEncoder();
/** Pack donde se guardan los diseños: el de recursos o, si no hay, el de comportamiento. */
const home = () => rp() ?? bp();
const filesOf = (id) => state.files.get(id)?.files ?? [];

/** Diseños del proyecto tal como están en el disco: { rel, design } o { rel, error }. */
export async function designs() {
  const id = home();
  return Promise.all((id ? filesOf(id) : []).filter(isDesign).sort().map(async (rel) => {
    try { const t = strictText((await api('read', id, rel)).data); if (t === null) throw new Error('No está en UTF-8'); return { rel, design: parseDesign(t.replace(/^\uFEFF/, '')) }; } catch (e) { return e.code === 'ENOENT' ? null : { rel, error: e.message }; } // se borró hace un momento
  })).then((l) => l.filter(Boolean));
}

// ---------- Archivos del juego ----------
let chain = Promise.resolve(), lastTry = '';
/** Vuelve a crear los archivos del juego a partir de los diseños guardados. quiet: no repite un intento idéntico. */
export function syncUi({ quiet = false } = {}) {
  const run = chain.then(() => sync(quiet));
  chain = run.catch(() => {});
  return run;
}
/** La limpieza espera a que termine p: así no toca los mismos archivos a la vez. */
export function holdUi(p) { chain = chain.then(() => p).catch(() => {}); return p; }
const turns = new Map(); let turnNo = 0;
/** Turno para que Claude guarde una interfaz entera: mientras lo tiene, la ventana no regenera esos mismos archivos. Sin n lo pide; con n lo devuelve. */
export async function uiTurn({ n } = {}) {
  if (n) { const done = turns.get(n); if (done) { for (const id of [rp(), bp()]) if (id) await refresh(id).catch(() => {}); done(); } return null; }
  const mine = ++turnNo, before = chain; let free; const held = new Promise((ok) => { free = ok; });
  chain = before.then(() => held); await before;
  // Si quien lo pidió no vuelve, no se queda bloqueado
  const t = setTimeout(() => turns.get(mine)?.(), 30000); turns.set(mine, () => { clearTimeout(t); turns.delete(mine); free(); });
  return mine;
}
async function sync(quiet) {
  const R = rp(), B = bp(), H = home();
  if (!H) return null;
  const list = await designs(), sign = H + JSON.stringify([list, systemsOf(), uiVersion(await manifestOf())]);
  if (quiet && sign === lastTry) return null;
  lastTry = sign;
  const bad = list.find((x) => x.error);
  if (bad) throw new Error(`«${bad.rel}»: ${bad.error}`);
  if (!R && list.some((x) => !isOfficial(x.design))) throw new Error('Las interfaces de diseño libre necesitan un resource pack');
  if (!R && !list.length && !filesOf(B).some((f) => f === 'scripts/funis_ui.js')) return 0;
  const idOf = { RP: R, BP: B }, meta = new Map(), real = (id, rel) => filesOf(id).find((f) => f.toLowerCase() === rel.toLowerCase());
  const read = async (pack, rel) => {
    const id = idOf[pack], r = id && real(id, rel);
    if (!r) return null;
    const { data, mtime } = await api('read', id, r), t = strictText(data);
    if (t === null) throw new Error(`«${r}» no está en UTF-8: conviértelo antes de continuar`);
    meta.set(pack + rel, { rel: r, mtime, bom: t.startsWith('\uFEFF') });
    return t.replace(/^\uFEFF/, '');
  };
  const { writes, keep } = await buildUi(list.map((x) => x.design), { read, exists: (pack, rel) => !!real(idOf[pack], rel), bp: !!B });
  for (const w of writes) { const id = idOf[w.pack]; if (state.unsaved(id, meta.get(w.pack + w.path)?.rel ?? w.path)) throw new Error(`Guarda antes «${w.path}»: hay que añadirle datos`); }
  const touched = new Set();
  try {
    for (const w of writes) {
      if (home() !== H) return null; // se abrió otro proyecto
      const id = idOf[w.pack], m = meta.get(w.pack + w.path), data = typeof w.data === 'string' ? enc.encode((m?.bom ? '\uFEFF' : '') + w.data) : w.data;
      const r = await api('write', id, m?.rel ?? w.path, data, m?.mtime ?? null);
      if (r.conflict || r.exists) throw new Error(`«${w.path}» cambió mientras se escribía. Vuelve a intentarlo.`);
      touched.add(id);
    }
    // Lo generado que ya no usa ningún diseño va a la papelera
    if (R) for (const f of filesOf(R)) if (isMade(f) && !keep.has(f)) { await api('trash', R, f).catch(async (e) => { await refresh(R); if (filesOf(R).includes(f)) throw e; }); emit('removed', { id: R, rel: f }); touched.add(R); }
  } catch (e) { lastTry = ''; throw e; } finally { for (const id of touched) await refresh(id).catch(fail); }
  return writes.length;
}
let again = 0;
/** Si se borran archivos mientras se leen (al deshacer, o desde otro programa), se actualiza la lista y se repite. */
const later = debounce(() => syncUi({ quiet: true }).then(() => { again = 0; }, async (e) => {
  if (e.code !== 'ENOENT' || again++ > 3) { again = 0; fail(e); return; }
  lastTry = '';
  for (const id of [rp(), bp()]) if (id) await refresh(id).catch(() => {});
  later();
}), 500);
listen('fsChange', ({ id, rels }) => { if ((id === home() && rels.some(isDesign)) || (id === bp() && rels.some((r) => r === 'manifest.json' || /^scripts\/sistemas\/(economia|misiones)\/index\.[jt]s$/.test(r)))) later(); });

/** Versiones de los módulos de scripts que pide el addon. */
async function manifestOf() { const r = bp() && await api('read', bp(), 'manifest.json').catch(() => null); return r ? strictText(r.data) : null; }
async function versions() { const t = await manifestOf(); return { ...moduleVersions(t), ui: t ? uiVersion(t) : undefined }; }
/** Comprueba un diseño con los archivos del proyecto. */
export async function problemsOf(d, say) {
  await indexReady();
  const others = (await designs()).filter((x) => x.design).map((x) => x.design);
  return checkDesign(d, { say, ...await versions(), systems: systemsOf(), texture: (t) => !!textureFile(t), screens: [...others.filter((x) => x.id !== d.id), d].map((x) => ({ id: x.id, kind: x.kind })) });
}
/** Para el asistente: problemas del diseño y, si se pide, su foto. */
export async function askUi({ design, shot, screen = [480, 270], long, locked }) {
  const d = normalize(design), out = { problems: (await problemsOf(d, long ? sayer({ long }) : undefined)).map((p) => p.message) }, say = sayer({ long });
  if (shot && isOfficial(d)) out.png = await pngOf(await shootForm(d, { W: screen[0], H: screen[1], say, locked }));
  if (shot && !isOfficial(d)) out.png = await pngOf(await shootUi(d, { W: screen[0], H: screen[1], k: d.kind === 'hud' ? 2 : 3, crop: d.kind !== 'hud', say }));
  return out;
}

/** Prefijo común de las interfaces del proyecto. */
export async function uiNamespace() {
  const d = (await designs()).find((x) => x.design)?.design;
  if (d) return d.ns;
  await indexReady();
  return namespace().toLowerCase().replace(/[^a-z0-9_]+/g, '_').slice(0, 40) || 'custom';
}
const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

// ---------- Crear ----------
const thumbs = new Map();
function thumb(key) {
  if (!thumbs.has(key)) thumbs.set(key, (async () => { const d = fromTemplate(key, { ns: 'a', id: 'a' }), c = await shootUi(d, d.kind === 'hud' ? { W: 280, H: 158, k: 1 } : { W: 330, H: 200, k: 1 }); return URL.createObjectURL(new Blob([await pngOf(c)], { type: 'image/png' })); })());
  return thumbs.get(key);
}
export const askAi = () => emit('askAi', 'Crea una interfaz para ');

export async function newUi() {
  if (!home()) { toast('Este proyecto no tiene ningún pack donde guardar interfaces', 'error'); return; }
  const ns = await uiNamespace(), live = canLive(await manifestOf() ?? ''), taken = new Set(filesOf(home()).map((f) => f.toLowerCase()));
  const r = await dialog('Nueva interfaz', (close) => {
    let free_ = false, key = 'official_menu', typed = false;
    const err = h('p.error', { role: 'alert' }), cards = h('div.basecards.uicards'), id = h('input', { spellcheck: false, maxLength: 40, placeholder: 'mi_interfaz', oninput: () => { typed = !!id.value; } }), title = h('input', { maxLength: 100, autofocus: true, oninput: () => { if (!typed) id.value = slug(title.value); } });
    const free = (s) => { let n = s, i = 2; while (taken.has(`${FOLDER}${n}.json`)) n = `${s}_${i++}`; return n; };
    const draw = () => { fillWith(kinds, [[false, TARGETS.forms], [true, TARGETS['json-ui']]].map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(v === free_), disabled: v && !rp(), title: v && !rp() ? 'Las interfaces de diseño libre necesitan un resource pack' : '', onclick: () => { free_ = v; pick(v ? 'menu' : 'official_menu'); } }, l))); note.textContent = free_ ? 'Colocas y coloreas cada pieza. Usa JSON UI, que Mojang está sustituyendo: una versión futura del juego podría cambiarlo.' : live ? 'Usa los formularios nuevos de Minecraft: los datos cambian mientras está abierta y funciona en todos los dispositivos. El aspecto lo decide el juego.' : 'Usa los formularios de Minecraft: funciona en todos los dispositivos y no depende del JSON UI. El aspecto lo decide el juego.'; fillWith(cards, Object.entries(free_ ? TEMPLATES : FORM_TEMPLATES).map(([k, t]) => { if (!free_) return h('button.basecard', { type: 'button', 'aria-pressed': String(k === key), title: t.desc, onclick: () => pick(k) }, h('span.aicard', {}, icon(t.ic, 34)), h('span', {}, t.label)); const img = h('img', { alt: '', width: 150, height: 91 }); thumb(k).then((u) => { img.src = u; }).catch(() => {}); return h('button.basecard', { type: 'button', 'aria-pressed': String(k === key), title: t.desc, onclick: () => pick(k) }, img, h('span', {}, t.label)); }), h('button.basecard', { type: 'button', 'aria-pressed': 'false', title: 'El asistente la crea a partir de lo que le cuentes o de una imagen', onclick: () => close('ai') }, h('span.aicard', {}, icon('spark', 34)), h('span', {}, 'Con una imagen o descripción'))); const sys = def().needs && systemById(def().needs), missing = sys && bp() && !systemsOf()[sys.id]; info.textContent = def().desc; addBox.hidden = !missing; if (missing) addName.textContent = `Añadir también el sistema de juego «${sys.label}», que hace falta`; };
    const def = () => TEMPLATES[key] ?? FORM_TEMPLATES[key], kinds = h('div.seg.full'), note = h('p.hint');
    const addSys = h('input', { type: 'checkbox', checked: true }), addName = h('span'), addBox = h('label.check', { hidden: true }, addSys, addName);
    const info = h('p.hint'), pick = (k) => { key = k; title.placeholder = def().label; if (!typed && !title.value) id.placeholder = free(slug(def().label) || k); draw(); };
    pick(key);
    const go = async (e) => {
      e.preventDefault();
      const name = id.value.trim() || id.placeholder;
      err.textContent = !/^[a-z0-9_]{1,40}$/.test(name) ? 'El identificador solo admite minúsculas, números y _' : taken.has(`${FOLDER}${name}.json`) ? 'Ya existe una interfaz con ese identificador' : '';
      if (err.textContent) return;
      try {
        const rel = `${FOLDER}${name}.json`, all = templateSet(key, { ns, id: name, title: title.value.trim(), live }), clash = all.find((d) => taken.has(`${FOLDER}${d.id}.json`));
        if (clash) throw new Error(`Ya existe la interfaz «${clash.id}», que esta plantilla también crea. Usa otro identificador.`);
        if (!addBox.hidden && addSys.checked) await addSystem(def().needs, ns);
        // La principal, la última: al abrirse ya existen las que enlaza
        for (const d of all.toReversed()) { const w = await api('write', home(), `${FOLDER}${d.id}.json`, enc.encode(printDesign(d)), null); if (w.exists) throw new Error('Ya existe una interfaz con ese identificador'); }
        await refresh(home());
        close(rel);
      } catch (x) { err.textContent = x.message; }
    };
    return h('form', { onsubmit: go }, h('p.hint', {}, '¿Para qué es? Elige lo más parecido: después podrás mover y cambiar todo.'), kinds, note, cards, info,
      h('div.formgrid', {}, h('label.field', {}, 'Título', title), h('label.field', {}, 'Identificador', id)), addBox, !bp() && h('p.hint', {}, 'Este proyecto no tiene behavior pack: se creará el diseño, pero hace falta un script para abrirlo en el juego.'), err,
      h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, icon('plus'), h('span', {}, 'Crear'))));
  }, { wide: true });
  if (r === 'ai') { askAi(); return; }
  if (!r) return;
  emit('open', { id: home(), rel: r });
  await syncUi().catch(fail);
}

/** Añade un sistema de juego que necesita una plantilla. */
async function addSystem(id, ns) {
  const io = packIo(bp());
  try { await io.write('Añadir sistemas de juego', (await planSystems({ ids: [id], ns }, io)).writes); } catch (e) { throw e instanceof NeedsVersion ? new Error(`${e.message} Puedes hacerlo en «Sistemas de juego», o quitar la marca y añadirlo después.`) : e; }
  await refresh(bp());
}

/** Crea una copia de un diseño libre con formularios oficiales. Antes enseña qué se conserva y qué no. */
export async function convertUi(d) {
  const taken = new Set(filesOf(home()).map((f) => f.toLowerCase()));
  let id = d.id.slice(0, 32) + '_oficial', i = 2;
  while (taken.has(`${FOLDER}${id}.json`)) id = d.id.slice(0, 30) + '_oficial' + i++;
  try {
    const { design, kept, lost } = convert(d, id), l = (t) => h('ul.uireview', {}, t.map((x) => h('li', {}, x)));
    const go = await dialog('Copiar a formularios oficiales', (close) => [h('p', {}, `Se crea «${id}». Esta interfaz no se toca.`), h('strong', {}, 'Se conserva'), l(kept.length ? kept : ['El título']), h('strong', {}, 'Se pierde'), l(lost), Object.values(d.open).some((x) => x.length) && h('p.hint', {}, 'Las dos se abrirán con lo mismo y el juego usará la primera: quita esa forma de abrir en una de ellas.'), h('footer', {}, button('Cancelar', () => close()), button('Crear la copia', () => close(true), { cls: 'primary' }))]);
    if (!go) return;
    const rel = `${FOLDER}${id}.json`, w = await api('write', home(), rel, enc.encode(printDesign(design)), null);
    if (w.exists) throw new Error('Ya existe una interfaz con ese identificador');
    await refresh(home());
    emit('open', { id: home(), rel });
    await syncUi();
  } catch (e) { fail(e); }
}

// ---------- Elegir imagen ----------
/** Ventana con las imágenes del addon y de Minecraft. @returns {Promise<string|undefined>} ruta sin extensión; '' para quitarla */
export function pickTexture(current) {
  return dialog('Elegir imagen', (close) => {
    const grid = h('div.texgrid'), more = h('p.hint'), input = h('input', { type: 'search', placeholder: 'Buscar imagen, como diamond', spellcheck: false, value: '', oninput: () => draw() });
    const seen = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { seen.unobserve(e.target); const c = e.target; texture(c.dataset.path).then((i) => { if (!i) return; c.width = i.width; c.height = i.height; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(i.data), i.width, i.height), 0, 0); }); } }, { root: grid, rootMargin: '200px' });
    const all = idx('texture').filter((t) => !/_(mers?|normal|heightmap|ao)$/i.test(t) && !/^textures\/ui\/fui_/.test(t));
    const group = (t) => (isOwn('texture', t) ? 0 : /textures\/items\//.test(t) ? 1 : /textures\/(ui|gui|blocks)\//.test(t) ? 2 : 3);
    function draw() {
      const w = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean), hits = all.filter((t) => w.every((x) => t.toLowerCase().includes(x))).sort((a, b) => group(a) - group(b) || a.localeCompare(b));
      seen.disconnect();
      fillWith(grid, hits.slice(0, 400).map((t) => { const c = h('canvas', { width: 16, height: 16, data: { path: t } }); seen.observe(c); return h('button', { type: 'button', title: t, 'aria-pressed': String(t === current), onclick: () => close(t) }, c, h('small', {}, t.split('/').pop())); }));
      more.textContent = hits.length > 400 ? `Hay ${hits.length - 400} más: escribe para encontrarlas.` : hits.length ? '' : 'Ninguna coincide.';
    }
    const file = h('input', { type: 'file', hidden: true, accept: 'image/png,image/jpeg,image/webp', onchange: async () => { const f = file.files[0]; file.value = ''; if (f) try { const p = await importImage(f); if (p) close(p); } catch (e) { fail(e); } } });
    draw();
    return [h('div.row.texbar', {}, h('div.grow.fullin', {}, input), button('Traer del equipo', () => file.click(), { ic: 'download' }), current && button('Sin imagen', () => close(''), { cls: 'ghost' }), file), grid, more];
  }, { wide: true });
}
/** Guarda una imagen del equipo en el resource pack, sin pisar ninguna. */
async function importImage(f) {
  if (f.size > 16 * 1024 * 1024) throw new Error('Ese archivo es demasiado grande');
  const b = await createImageBitmap(f).catch(() => { throw new Error('Esa imagen no se puede leer'); }), k = Math.min(1, 1024 / Math.max(b.width, b.height)), c = h('canvas', { width: Math.max(1, Math.round(b.width * k)), height: Math.max(1, Math.round(b.height * k)) }), x = c.getContext('2d');
  x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, c.width, c.height); b.close();
  const has = new Set(filesOf(rp()).map((q) => q.toLowerCase())), name = await prompt('Nombre de la imagen', 'Se guarda en textures/ui', slug(f.name.replace(/\.\w+$/, '')) || 'imagen', { check: (v) => (!/^[a-z0-9_]{1,60}$/.test(v) ? 'Usa minúsculas, números y _' : has.has(`textures/ui/${v}.png`) ? 'Ya existe una imagen con ese nombre' : checkPath(`textures/ui/${v}.png`)) });
  if (!name) return null;
  const r = await api('write', rp(), `textures/ui/${name}.png`, await pngOf(c), null);
  if (r.exists) throw new Error('Ya existe una imagen con ese nombre');
  await refresh(rp());
  // La imagen se podrá ver en cuanto el programa la haya leído
  for (let i = 0; i < 40 && !textureFile('textures/ui/' + name); i++) await new Promise((y) => setTimeout(y, 100));
  return 'textures/ui/' + name;
}

// ---------- Panel ----------
export function uiList(host) {
  const list = h('div.scroll');
  host.append(h('div.panelhead', {}, h('strong.grow', {}, 'Interfaces'), button('', askAi, { ic: 'spark', title: 'Crear con el asistente' }), button('Nueva', () => newUi(), { ic: 'plus', cls: 'primary', title: 'Nueva interfaz' })), list);
  let n = 0;
  async function render() {
    if (host.hidden || !state.project) return;
    const k = ++n, all = await designs();
    if (k !== n) return;
    fillWith(list, all.length ? all.map(({ rel, design: d, error }) => {
      const pic = h('div.uithumb');
      if (d && isOfficial(d)) pic.append(icon(Object.values(FORM_TEMPLATES).find((t) => { const m = t.make(); return (m.kind ?? 'panel') === d.kind; })?.ic ?? 'list', 30)); else if (d) shootUi(d, d.kind === 'hud' ? { k: 0.75 } : { W: d.size[0] + 40, H: d.size[1] + 24, k: 1 }).then((c) => pic.append(c)).catch(() => {});
      return h('button.uirow', { title: rel, 'aria-current': String(state.active?.rel === rel && state.active.id === home()), onclick: () => emit('open', { id: home(), rel }) }, pic, h('span', {}, h('strong', {}, d?.title || rel.split('/').pop().replace(/\.json$/, '')), h('small', {}, error ?? (isOfficial(d) ? FORM_KINDS[d.kind] : `${KINDS[d.kind]} · JSON UI`))));
    }) : h('div.pad', {}, h('p.dim', {}, 'Diseña menús, tiendas, diálogos, formularios y pantallas de información sin programar.'), h('p.dim', {}, 'Elige un tipo, mueve los elementos y di qué hace cada botón.'), button('Nueva interfaz', () => newUi(), { ic: 'plus', cls: 'primary' }), button('Crear con el asistente', askAi, { ic: 'spark' })));
  }
  const soon = debounce(render, 200);
  listen('files', soon); listen('fsChange', soon); listen('index', soon); listen('active', soon);
  return { show: render };
}
