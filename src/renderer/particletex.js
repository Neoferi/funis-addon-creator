/** Creador de texturas de partículas: dibujarlas con formas y fotogramas, o usar una imagen del equipo. Con vista previa en movimiento. */
import { h, api, button, dialog, state, toast, emit } from './core.js';
import { refresh } from './explorer.js';
import { layersTab } from './fxlayers.js';
import { decodeImage, encodePng } from '../shared/image.js';
import { SHAPES, ANIMS, SIZES, LOOPS, DEFAULTS, drawTexture, uvFor, guessSheet, fromImage } from '../shared/particletex.js';

const BLANK = { ...DEFAULTS, fps: 10 };
let last = { ...BLANK }, lastTab = 'draw';
const exists = (rel) => (state.files.get(state.project.rp.id)?.files ?? []).some((f) => f.toLowerCase() === rel.toLowerCase());
const canvasOf = (img) => { const c = h('canvas', { width: img.width, height: img.height }); c.getContext('2d').putImageData(new ImageData(img.data, img.width, img.height), 0, 0); return c; };
const slug = (s) => s.replace(/\.[^.]*$/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'particula';
function freePath(path) { const root = path.replace(/\.(png|tga)$/i, ''); let p = root, i = 1; while (exists(p + '.png') || exists(p + '.tga')) p = root + '_' + ++i; return p; }

/** Abre el creador. path: dónde guardarla. use: si se va a poner en una partícula. Devuelve { path, uv, edit, open } o null. */
export async function makeParticleTexture({ path = 'textures/particle/nueva', use = false } = {}) {
  let tab = lastTab;
  const rp = state.project?.rp;
  if (!rp) { toast('Las texturas van en el resource pack y este proyecto no tiene', 'error'); return null; }
  let raf = 0;
  const r = await dialog('Crear textura de partícula', (close) => {
    const o = { ...last }, pic = { cols: 1, rows: 1, count: 0, max: 32, cut: false, tol: 0.1, loop: true, fps: 10 };
    let own = null, mine = false, fx = null, img = null, src = null, typed = false;
    const err = h('p.error', { role: 'alert' }), name = h('input', { value: freePath(path), spellcheck: false, oninput: () => { typed = true; } });
    const big = h('canvas.ptbig', { width: 192, height: 192, 'aria-label': 'Vista previa' }), strip = h('canvas.ptstrip'), info = h('p.hint'), backs = ['#0b0e14', '#7fb0e8', '#f2f2f2'].map((b) => h('canvas', { width: 64, height: 64, style: { background: b } }));
    const box = (g, c, f) => { const k = Math.min(c.width / img.fw, c.height / img.fh), w = img.fw * k, hh = img.fh * k; g.imageSmoothingEnabled = k < 1; g.clearRect(0, 0, c.width, c.height); g.drawImage(src, 0, f * img.fh, img.fw, img.fh, (c.width - w) / 2, (c.height - hh) / 2, w, hh); };
    const paint = () => {
      err.textContent = '';
      try { img = mine ? own && fromImage(own, { ...pic, cut: pic.cut ? pic.tol : null }) : tab === 'layers' ? fx.draw() : drawTexture(o); } catch (e) { img = null; err.textContent = e.message; }
      src = img && canvasOf(img);
      strip.width = img ? img.fw * img.frames : 1; strip.height = img ? img.fh : 1;
      if (img) { const g = strip.getContext('2d'); for (let f = 0; f < img.frames; f++) g.drawImage(src, 0, f * img.fh, img.fw, img.fh, f * img.fw, 0, img.fw, img.fh); }
      info.textContent = img ? `${img.width} × ${img.height}` + (img.frames > 1 ? ` · ${img.frames} fotogramas` : '') : '';
    };
    const rate = () => (mine ? pic.fps : tab === 'layers' ? fx.options.fps : o.fps);
    const tick = (t) => { raf = requestAnimationFrame(tick); const f = img && img.frames > 1 ? Math.floor((t / 1000) * rate()) % img.frames : 0; for (const c of [big, ...backs]) { const g = c.getContext('2d'); if (img) box(g, c, f); else g.clearRect(0, 0, c.width, c.height); } };

    // ---------- Controles ----------
    const range = (v, key, label, min, max, step) => { const out = h('output'), el = h('input', { type: 'range', min, max, step, 'aria-label': label, data: { k: key }, oninput: () => { v[key] = +el.value; sync(); } }); el.sync = () => { el.value = v[key]; out.textContent = String(v[key]); }; return [el, h('label.field', {}, h('span', {}, label, ' ', out), el)]; };
    const pick = (v, key, label, list) => { const n = typeof v[key] === 'number', el = h('select', { data: { k: key }, onchange: () => { v[key] = n ? +el.value : el.value; sync(); } }, list.map(([x, l]) => h('option', { value: x }, l))); el.sync = () => { el.value = v[key]; }; return [el, h('label.field', {}, label, el)]; };
    const tint = (key, label) => { const el = h('input', { type: 'color', data: { k: key }, oninput: () => { o[key] = el.value; sync(); } }); el.sync = () => { el.value = o[key]; }; return [el, h('label.field', {}, label, el)]; };
    const count = (key, label) => { const el = h('input', { type: 'number', min: 1, max: 64, data: { k: key }, oninput: () => { pic[key] = Math.max(1, Math.trunc(+el.value) || 1); sync(el); } }); el.sync = () => { el.value = pic[key]; }; return [el, h('label.field', {}, label, el)]; };
    const tick2 = (key, label) => { const el = h('input', { type: 'checkbox', data: { k: key }, onchange: () => { pic[key] = el.checked; sync(); } }); el.sync = () => { el.checked = pic[key]; }; return [el, h('label.check', {}, el, h('span', {}, label))]; };
    const A = [pick(o, 'size', 'Tamaño', SIZES.map((n) => [n, `${n} × ${n}`])), pick(o, 'levels', 'Acabado', [[0, 'Suave'], [2, 'Píxel, 2 tonos'], [3, 'Píxel, 3 tonos'], [5, 'Píxel, 5 tonos']]), tint('inner', 'Color del centro'), tint('outer', 'Color del borde'), range(o, 'soft', 'Borde difuminado', 0, 1, 0.05), range(o, 'noise', 'Irregularidad', 0, 1, 0.05), range(o, 'turn', 'Giro', 0, 360, 5), pick(o, 'anim', 'Animación', ANIMS)];
    const frames = range(o, 'frames', 'Fotogramas', 2, 32, 1), fps = range(o, 'fps', 'Por segundo', 1, 30, 1);
    const B = [count('cols', 'Columnas'), count('rows', 'Filas'), pick(pic, 'max', 'Tamaño máximo', [[0, 'El de la imagen'], ...[16, 32, 64, 128, 256].map((n) => [n, `${n} píxeles`])])], loop = tick2('loop', 'En bucle'), fps2 = range(pic, 'fps', 'Por segundo', 1, 30, 1), cut = tick2('cut', 'Quitar el color del fondo'), tol = range(pic, 'tol', 'Parecido al fondo', 0, 0.5, 0.01);
    const all = [...A, frames, fps, ...B, loop, fps2, cut, tol].map(([el]) => el);
    const icons = SHAPES.map(([id, label]) => h('button.ptshape', { type: 'button', title: label, 'aria-label': label, data: { shape: id }, onclick: () => { o.shape = id; sync(); } }, canvasOf(drawTexture({ shape: id, size: 32, soft: 0.25 }))));

    // ---------- Imagen propia ----------
    const load = async (f) => {
      if (!f) return;
      try {
        const got = await decodeImage(new Uint8Array(await f.arrayBuffer()), f.name);
        own = { width: got.width, height: got.height, data: new Uint8ClampedArray(got.data) }; mine = true; tab = 'mine';
        // Una imagen pequeña se deja tal cual: es arte de píxeles ya terminado
        Object.assign(pic, guessSheet(got)); pic.max = Math.max(own.width / pic.cols, own.height / pic.rows) <= 128 ? 0 : 64;
        let solid = true; for (let i = 3; i < own.data.length && solid; i += 4) solid = own.data[i] === 255;
        pic.cut = solid;
        drop.firstChild.textContent = f.name;
        if (!typed && !use) name.value = freePath('textures/particle/' + slug(f.name));
        sync();
      } catch (e) { err.textContent = 'No se pudo abrir la imagen: ' + e.message; }
    };
    const file = h('input', { type: 'file', hidden: true, accept: '.png,.jpg,.jpeg,.tga,.webp', onchange: () => { load(file.files[0]); file.value = ''; } });
    const drop = h('button.ptdrop', { type: 'button', onclick: () => file.click() }, h('strong', {}, 'Elegir una imagen del equipo'), h('small', {}, 'o arrástrala aquí. PNG, JPG, WebP o TGA.'));
    const draw = h('div', {}, h('div.ptshapes', { role: 'group', 'aria-label': 'Forma' }, icons), h('div.ptgrid', {}, [...A, frames, fps].map(([, f]) => f)), h('div.row', {}, button('Otra variación', () => { o.seed = (o.seed * 7 + 13) % 99991; sync(); }, { ic: 'refresh', cls: 'small', title: 'Cambia la irregularidad, el humo, la llama y la runa' }), button('Empezar de nuevo', () => { Object.assign(o, BLANK); sync(); }, { cls: 'small' })));
    const mineBox = h('div', {}, file, drop, h('div.ptgrid', {}, B.map(([, f]) => f), fps2[1], loop[1], cut[1], tol[1]), h('p.hint', {}, 'Si la imagen trae varios fotogramas, di cuántas columnas y filas tiene. Tu archivo no se toca: se guarda una copia en el addon.'));
    const layerBox = h('div');
    const tabs = [['Dibujar', 'draw'], ['Por capas', 'layers'], ['Mi imagen', 'mine']].map(([label, v]) => button(label, () => { tab = v; mine = v === 'mine'; sync(); }, { cls: 'small', data: { tab: v } }));
    const sync = (from) => {
      for (const e of all) if (e !== from) e.sync();
      for (const b of icons) b.setAttribute('aria-pressed', String(b.dataset.shape === o.shape));
      if (tab === 'layers' && !fx) { fx = layersTab(paint); layerBox.append(fx.el); }
      for (const b of tabs) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
      draw.hidden = tab !== 'draw'; mineBox.hidden = !mine; layerBox.hidden = tab !== 'layers'; big.style.cursor = tab === 'layers' ? 'move' : '';
      frames[1].hidden = o.anim === 'ninguna'; fps[1].hidden = !LOOPS.has(o.anim);
      loop[1].hidden = pic.cols * pic.rows < 2; fps2[1].hidden = loop[1].hidden || !pic.loop; tol[1].hidden = !pic.cut;
      paint();
    };
    sync();
    big.onpointerdown = (e) => { if (tab !== 'layers' || e.button) return; big.setPointerCapture(e.pointerId); let x = e.clientX, y = e.clientY; const w = big.getBoundingClientRect().width; big.onpointermove = (q) => { fx.nudge(((q.clientX - x) / w) * 2, ((q.clientY - y) / w) * 2); x = q.clientX; y = q.clientY; }; big.onpointerup = big.onpointercancel = () => { big.onpointermove = big.onpointerup = big.onpointercancel = null; fx.settle(); }; };
    raf = requestAnimationFrame(tick);
    const go = (edit) => {
      const p = name.value.trim().replace(/\.png$/i, '');
      if (!img) { err.textContent ||= 'Elige primero una imagen'; return; }
      if (!/^textures\/[a-z0-9_./-]+$/.test(p) || /\.\.|\/\/|\/$/.test(p)) { err.textContent = 'La ruta empieza por textures/ y solo admite minúsculas, números, _ y -'; return; }
      if (exists(p + '.png') || exists(p + '.tga')) { err.textContent = 'Ya existe una textura con ese nombre'; return; }
      if (tab === 'layers') fx.keep(); else if (!mine) last = { ...o };
      lastTab = mine ? 'draw' : tab;
      close({ path: p, img, uv: uvFor(img, rate()), edit });
    };
    return h('form.ptmaker', { onsubmit: (e) => { e.preventDefault(); go(false); }, ondragover: (e) => e.preventDefault(), ondrop: (e) => { e.preventDefault(); e.stopPropagation(); load(e.dataTransfer.files[0]); } },
      h('div.row.pttabs', { role: 'group' }, tabs),
      h('div.ptcols', {}, h('div', {}, draw, layerBox, mineBox), h('div.ptview', {}, big, h('div.row', {}, backs), h('div.ptscroll', {}, strip), info)),
      h('p.hint', {}, 'Lo blanco toma el color que pongas en el apartado «Color» de la partícula.'),
      h('label.field', {}, 'Guardar como', name), err,
      h('footer', {}, button('Cancelar', () => close()), button('Crear y pintar a mano', () => go(true), { ic: 'pencil' }), h('button.btn.primary', { type: 'submit' }, use ? 'Crear y usar' : 'Crear')));
  }, { wide: 'wide ptdialog' });
  cancelAnimationFrame(raf);
  if (!r) return null;
  const w = await api('write', rp.id, r.path + '.png', await encodePng(r.img), null);
  if (w.exists) throw new Error('Ese archivo ya existe');
  await refresh(rp.id);
  toast('Textura creada: ' + r.path + '.png');
  return { path: r.path, uv: r.uv, edit: r.edit, open: () => emit('open', { id: rp.id, rel: r.path + '.png' }) };
}
