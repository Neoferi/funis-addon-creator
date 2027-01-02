/** Panel «Modelos 3D»: modelos del proyecto, crear desde una base e importar de Blockbench. */
import { rewriteJson } from '../shared/jsonpatch.js';
import { tryJsonc } from '../shared/jsonc.js';
import { h, api, button, icon, dialog, state, emit, toast, fail, listen, indexReady, packOf, fillWith } from './core.js';
import { namespace } from './explorer.js';
import { jsonAt, geometriesIn, inherit, textureFile, texture } from './assets.js';
import { BASES, buildBase } from '../shared/bases.js';
import { newGeo, pickGeo, pretty } from '../shared/geo.js';
import { encodePng, decodePng } from '../shared/image.js';
import { toItems, keyOf } from '../shared/visible.js';
import { emptyWork, printWork, workPath, WORK } from '../shared/workfile.js';
import { newImage } from '../shared/paint.js';
import { imageToCubes } from './modeltools.js';

const KIND = { entity: ['Criaturas', 'e_blank'], block: ['Bloques', 'b_geometry'], item: ['Ítems', 'i_model'] };
const COLORS = ['Principal', 'Secundario', 'Detalle'];
const BEHAVIORS = [['none', 'Ninguno'], ['calm', 'Pacífico'], ['hostile', 'Hostil'], ['fly', 'Vuela'], ['swim', 'Nada']];
const thumbs = new Map();
/** Foto pequeña de una base; se hace una sola vez. */
function thumb(key) {
  if (!thumbs.has(key)) thumbs.set(key, (async () => { const { snapshot } = await import('./snapshot.js'), b = buildBase(key, { id: 'vista' }); return URL.createObjectURL(new Blob([await snapshot({ g: pickGeo(b.json), img: b.img, size: 160, clear: true, labels: false })], { type: 'image/png' })); })());
  return thumbs.get(key);
}
const files = (rel) => ({ entity: `models/entity/${rel}.geo.json`, item: `models/entity/${rel}.geo.json`, block: `models/blocks/${rel}.geo.json` });

/** imported: { name, geo, texture (PNG), animations, more: [{ name, png }], kind } cuando viene de Blockbench o de una imagen. */
export async function newModel(imported) {
  if (!state.project?.rp) { toast('Los modelos van en el resource pack y este proyecto no tiene', 'error'); return; }
  const { create, createPreset } = await import('./newfile.js');
  const r = await dialog(imported ? 'Importar modelo' : 'Nuevo modelo 3D', (close) => {
    let kind = imported?.kind ?? 'entity', base = 'biped', colors = [...BASES.biped.colors], behavior = 'calm', full = !!state.project.bp, typed = false;
    const err = h('p.error', { role: 'alert' }), box = h('div'), id = h('input', { spellcheck: false, maxLength: 64, value: imported?.name ?? '', placeholder: 'mi_modelo', oninput: () => { if (!typed) name.value = id.value.replace(/[_.-]+/g, ' ').trim().replace(/^./, (x) => x.toUpperCase()); } }), name = h('input', { maxLength: 100, value: imported?.name.replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase()) ?? '', oninput: () => { typed = !!name.value; } }), ns = h('input.ns', { value: namespace(), maxLength: 32, spellcheck: false, 'aria-label': 'Prefijo', oninput: () => { ns.dataset.own = '1'; } });
    indexReady().then(() => { if (!ns.dataset.own) ns.value = namespace(); });
    const submit = h('button.btn.primary', { type: 'submit' }, icon('plus'), h('span', {}, 'Crear'));
    const pickBase = (k) => { base = k; colors = k ? [...BASES[k].colors] : []; if (BASES[k]?.behavior) behavior = BASES[k].behavior; draw(); };
    function draw() {
      const cards = Object.entries(BASES).filter(([, b]) => b.kind === kind);
      fillWith(box,
        h('div.seg', { role: 'group', 'aria-label': 'Tipo de modelo' }, Object.entries(KIND).map(([k, [l]]) => h('button', { type: 'button', 'aria-pressed': String(k === kind), onclick: () => { kind = k; if (imported) draw(); else pickBase(Object.keys(BASES).find((x) => BASES[x].kind === k)); } }, l))),
        !imported && h('div.basecards', {}, cards.map(([k, b]) => { const img = h('img', { alt: '', width: 96, height: 96 }); thumb(k).then((u) => { img.src = u; }).catch(() => {}); return h('button.basecard', { type: 'button', 'aria-pressed': String(k === base), onclick: () => pickBase(k) }, img, h('span', {}, b.label)); }), h('button.basecard', { type: 'button', 'aria-pressed': String(!base), onclick: () => pickBase('') }, icon('plus', 40), h('span', {}, 'Desde cero'))),
        base && !imported && h('div.row.colors', {}, colors.map((c, i) => h('label.field', {}, COLORS[i], h('input', { type: 'color', value: c, onchange: (e) => { colors[i] = e.target.value; } })))),
        h('div.formgrid', {}, h('label.field', {}, 'Identificador', h('div.idrow', {}, ns, h('span', {}, ':'), id)), h('label.field', {}, 'Nombre que se ve en el juego', name),
          kind === 'entity' && full && h('label.field', {}, 'Comportamiento', h('select', { onchange: (e) => { behavior = e.target.value; } }, BEHAVIORS.map(([v, l]) => h('option', { value: v, selected: v === behavior }, l))))),
        h('label.check', {}, h('input', { type: 'checkbox', checked: full, disabled: !state.project.bp, onchange: (e) => { full = e.target.checked; draw(); } }), h('span', {}, 'Crear también lo necesario para usarlo en el juego')),
        h('p.hint', {}, full ? 'Se crean el comportamiento, los recursos, el nombre y las animaciones, ya enlazados.' : 'Solo se crean el modelo, su textura y sus animaciones.'));
    }
    const go = async (e) => {
      e.preventDefault();
      const n = id.value.trim(), p = ns.value.trim();
      err.textContent = '';
      if (!/^[a-z0-9_-]{1,64}$/.test(n)) { err.textContent = 'El identificador solo admite minúsculas, números, _ y -'; id.focus(); return; }
      if (!/^[a-z0-9_-]{1,32}$/.test(p) || p === 'minecraft') { err.textContent = 'El prefijo solo admite minúsculas, números, _ y -, y no puede ser «minecraft»'; return; }
      submit.disabled = true;
      try {
        const geoId = `${p}_${n}`, own = {};
        if (imported) { own.model = structuredClone(imported.geo); own.texture = imported.texture ?? undefined; } else if (!base) { const j = newGeo('geometry.' + geoId); pickGeo(j).bones.push({ name: kind === 'entity' ? 'body' : kind, pivot: kind === 'item' ? [0, 24, 0] : [0, 0, 0], cubes: [{ origin: kind === 'item' ? [-2, 22, -2] : [-4, 0, -4], size: kind === 'item' ? [4, 4, 4] : [8, 8, 8], uv: [0, 0] }] }); own.model = j; }
        if (own.model && !own.texture) { const d = pickGeo(own.model).description, img = newImage(d.texture_width || 64, d.texture_height || 64); img.data.fill(255); for (let i = 0; i < img.data.length; i += 4) img.data.set([150, 156, 168], i); own.texture = await encodePng(img); }
        const model = files(n)[kind];
        if (full) await createPreset({ preset: KIND[kind][1], id: n, name: name.value.trim(), namespace: p, options: { ...(base && !imported ? { base, colors } : {}), ...(kind === 'entity' ? { behavior } : {}) }, files: own });
        else {
          const b = own.model ? { json: own.model, png: own.texture } : buildBase(base, { id: geoId, colors });
          pickGeo(b.json).description.identifier = 'geometry.' + geoId;
          await create({ write: [{ pack: 'RP', path: model, data: pretty(b.json) }, { pack: 'RP', path: `textures/${kind === 'block' ? 'blocks' : 'entity'}/${n}.png`, data: b.png ?? await encodePng(b.img) }, ...(b.anims ? [{ pack: 'RP', path: `animations/${n}.animation.json`, data: pretty(b.anims) }] : [])], merge: [], lang: {} });
        }
        if (imported) await extras(imported, n, geoId, kind, full);
        close(model);
      } catch (x) { err.textContent = x.message; submit.disabled = false; }
    };
    draw();
    return h('form', { onsubmit: go }, box, err, h('footer', {}, button('Cancelar', () => close()), submit));
  }, { wide: true });
  if (r) emit('open', { id: state.project.rp.id, rel: r });
}

/** Animaciones y texturas que venían con el modelo: se guardan aparte, con nombres propios, y las animaciones quedan enlazadas sin reproducirse solas. */
async function extras(m, n, geoId, kind, full) {
  const { create } = await import('./newfile.js'), rp = state.project.rp.id, write = [], ids = {}, taken = new Set(state.files.get(rp)?.files), free = (base, end) => { let r = base + end; for (let i = 2; taken.has(r); i++) r = `${base}_${i}${end}`; taken.add(r); return r; };
  if (m.animations && Object.keys(m.animations.animations ?? {}).length) {
    const out = {}; for (const [k, a] of Object.entries(m.animations.animations)) { const s = k.replace(/^animation\./, '').split('.').pop().toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'anim'; let q = s; for (let i = 2; ids[q]; i++) q = `${s}_${i}`; ids[q] = `animation.${geoId}.${q}`; out[ids[q]] = a; }
    write.push({ pack: 'RP', path: free(`animations/${n}_importado`, '.animation.json'), data: pretty({ ...m.animations, animations: out }) });
  }
  for (const [i, t] of (m.more ?? []).entries()) write.push({ pack: 'RP', path: free(`textures/${kind === 'block' ? 'blocks' : 'entity'}/${n}_${i + 2}`, '.png'), data: t });
  if (m.hidden?.length) { const items = toItems(pickGeo(m.geo), new Set([...m.hidden].map((x) => keyOf(x.bone, x.index)))); write.push({ pack: 'RP', path: workPath('geometry.' + geoId), data: printWork({ ...emptyWork(), hidden: items }) }); }
  if (!write.length) return;
  await create({ write, merge: [], lang: {} });
  const f = full && Object.keys(ids).length && kind !== 'block' && [`entity/${n}.entity.json`, `attachables/${n}.json`, `attachables/${n}.attachable.json`].find((x) => state.files.get(rp)?.files.includes(x));
  if (f) { const r = await api('read', rp, f), old = new TextDecoder().decode(r.data), j = tryJsonc(old), d = (j?.['minecraft:client_entity'] ?? j?.['minecraft:attachable'])?.description; if (d) { d.animations = { ...ids, ...d.animations }; await api('write', rp, f, new TextEncoder().encode(rewriteJson(old, j)), r.mtime); } }
  if (write.some((w) => !w.path.startsWith(WORK))) toast(`También se han guardado: ${write.filter((w) => !w.path.startsWith(WORK)).map((w) => w.path).join(', ')}`, 'ok', 9000);
}
/** Una imagen convertida en un modelo con grosor, listo para usarse como objeto. */
const fromImage = () => imageToCubes((cubes, img, o) => {
  for (const c of cubes) c.origin = [c.origin[0], c.origin[1] + 24, c.origin[2]];
  const geo = newGeo('geometry.' + o.name, img.width, img.height); pickGeo(geo).bones.push({ name: 'item', pivot: [0, 24, 0], cubes });
  return encodePng(img).then((texture) => newModel({ name: o.name, geo, texture, kind: 'item' }));
});

/** Elige un .bbmodel o un .geo.json del equipo. */
function importModel() {
  const input = h('input', { type: 'file', accept: '.bbmodel,.json', onchange: async () => {
    const f = input.files[0];
    if (!f) return;
    try {
      if (f.size > 64 * 1024 * 1024) throw new Error('Ese archivo es demasiado grande');
      const j = tryJsonc(await f.text());
      if (!j) throw new Error('Ese archivo no es un JSON válido');
      const name = f.name.replace(/\.(geo\.json|bbmodel|json)$/i, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'modelo';
      let geo, tex = null, skipped = [], animations = null, hidden = []; const more = [];
      if (j.elements && j.outliner) {
        const r = (await import('../shared/bbmodel.js')).fromBbmodel(j, 'geometry.' + name);
        geo = r.geo; skipped = [...r.skipped, ...r.notes]; animations = r.animations; hidden = r.hidden;
        for (const t of r.textures) { try { await decodePng(t.data); if (tex) more.push(t.data); else tex = t.data; } catch { skipped.push(`La textura «${t.name}», que no se puede leer`); } }
      } else geo = (await import('../shared/geo.js')).upgrade(j);
      if (skipped.length) toast('No se pudo traer: ' + skipped.join('. '), 'info', 12000);
      await newModel({ name, geo, texture: tex, animations, more, hidden });
    } catch (e) { fail(e); }
  } });
  input.click();
}

/** Copia un modelo de Minecraft, ya completo y con su textura, para modificarlo. */
export async function copyModel(id) {
  try {
    const [pack, rel] = state.vanilla.get('geometry').get(id), g = await inherit(geometriesIn(await jsonAt([pack, rel])).get(id)), name = id.replace(/^geometry\./, '').replace(/\W+/g, '_').toLowerCase(), j = newGeo('geometry.' + name, g.tw, g.th);
    pickGeo(j).bones = structuredClone(g.bones).map(({ reset, ...b }) => b);
    const base = rel.split('/').pop().replace(/(\.geo)?\.json$/, ''), hit = [`textures/entity/${name}/${name}`, `textures/entity/${name}`, `textures/entity/${base}/${base}`, `textures/entity/${base}`].find((t) => textureFile(t)), img = hit && await texture(hit);
    await newModel({ name: name.replace(/_v\d+$/, ''), geo: j, texture: img && img.width === g.tw * Math.round(img.width / g.tw) ? await encodePng(img) : null });
  } catch (e) { fail(e); }
}

export function modelList(host) {
  const list = h('div.scroll'), input = h('input', { type: 'search', placeholder: 'Buscar modelo', spellcheck: false, 'aria-label': 'Buscar modelo', oninput: () => render() });
  host.append(h('div.panelhead', {}, input, button('', importModel, { ic: 'download', title: 'Importar de Blockbench (.bbmodel) o un .geo.json' }), button('', fromImage, { ic: 'image', title: 'Modelo desde una imagen, con grosor' }), button('Nuevo', () => newModel(), { ic: 'plus', cls: 'primary', title: 'Nuevo modelo 3D' })), list);
  function render() {
    if (host.hidden || !state.project) return;
    const w = input.value.trim().toLowerCase(), sort = (m) => [...(m ?? [])].filter(([id, f]) => (id + ' ' + f[1]).toLowerCase().includes(w)).sort((a, b) => a[0].localeCompare(b[0])), short = (id) => id.replace(/^geometry\./, ''), own = sort(state.index.get('geometry')), van = sort(state.vanilla.get('geometry'));
    list.replaceChildren(h('p.hint.grouphead', {}, `Tu addon (${own.length})`), ...(own.length ? own.map(([id, [pack, rel]]) => h('button.doc', { title: rel, onclick: () => emit('open', { id: pack, rel }) }, h('span', {}, short(id)), h('small', {}, packOf(pack)?.kind ?? ''))) : [h('p.empty', {}, w ? 'Ninguno coincide.' : 'Aún no hay modelos. Crea el primero con «Nuevo».')]),
      h('p.hint.grouphead', {}, `Minecraft (${van.length})`), ...van.map(([id, [pack, rel]]) => h('div.docrow', {}, h('button.doc', { title: rel, onclick: () => emit('open', { id: pack, rel }) }, h('span', {}, short(id))), button('', () => copyModel(id), { ic: 'copy', cls: 'ghost', title: 'Copiar a mi addon' }))));
  }
  listen('index', render);
  return { show: render };
}
