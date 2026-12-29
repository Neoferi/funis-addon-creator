/** Diálogos y avisos del taller 3D: cortar, nombres en lote, dibujos con grosor, imagen a modelo y revisión en vivo. */
import { h, button, icon, dialog, menu, state, toast, fail } from './core.js';
import { THREE } from './scene.js';
import { jsonOf } from './assets.js';
import { rewriteJson } from '../shared/jsonpatch.js';
import { tryJsonc } from '../shared/jsonc.js';
import { decodeImage } from '../shared/image.js';
import * as G from '../shared/geo.js';
import { renameKeys } from '../shared/visible.js';
import { inspect, renamesOf, extrude } from '../shared/geotools.js';
import { renameBones } from '../shared/anim.js';

const AXES = ['x', 'y', 'z'];
const num = (v, set, o = {}) => h('input', { type: 'number', step: 'any', value: v, ...o, oninput: (e) => set(+e.target.value) });

/** Cortar el cubo elegido, con el corte dibujado sobre la pieza. */
export async function cutCube(m) {
  const one = m.main && m.main.index == null && G.cubesOf(m.mainBone).length === 1, s = one ? { bone: m.main.bone, index: 0 } : m.main, c = one ? G.cubesOf(m.mainBone)[0] : m.mainCube; if (!m.can()) return; if (!c) { toast('Elige primero un cubo'); return; }
  const size = G.vec(c.size), v = { axis: AXES[size.indexOf(Math.max(...size))], way: 'at', at: 0.5, parts: 2 }, plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffd400, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthTest: false })), group = new THREE.Group(), node = m.nodeOf(s.bone); node.add(group);
  const marks = () => (v.way === 'parts' ? Array.from({ length: v.parts - 1 }, (_, i) => (i + 1) / v.parts) : [v.at]), ax = () => AXES.indexOf(v.axis);
  const show = () => {
    group.clear(); const o = G.vec(c.origin), p = G.vec(m.mainBone.pivot), pv = c.pivot ? G.vec(c.pivot) : G.center(c), r = G.vec(c.rotation).map((x) => (x * Math.PI) / 180);
    const turn = new THREE.Group(); turn.position.set(-(pv[0] - p[0]), pv[1] - p[1], pv[2] - p[2]); turn.rotation.order = 'ZYX'; turn.rotation.set(-r[0], -r[1], r[2]); group.add(turn);
    for (const k of marks()) { const q = plane.clone(), at = o.map((x, i) => x + size[i] * (i === ax() ? k : 0.5)), dims = [0, 1, 2].filter((i) => i !== ax()).map((i) => size[i] + 1); if (ax() === 0) { q.rotation.y = Math.PI / 2; q.scale.set(dims[1], dims[0], 1); } else if (ax() === 1) { q.rotation.x = Math.PI / 2; q.scale.set(dims[0], dims[1], 1); } else q.scale.set(dims[0], dims[1], 1); q.position.set(-(at[0] - pv[0]), at[1] - pv[1], at[2] - pv[2]); q.renderOrder = 9; turn.add(q); }
    m.view.draw();
  };
  const r = await dialog('Cortar cubo', (close) => {
    const box = h('div.formgrid'), draw = () => {
      box.replaceChildren(h('label.field', {}, 'Eje', h('select', { onchange: (e) => { v.axis = e.target.value; draw(); } }, AXES.map((a) => h('option', { value: a, selected: a === v.axis }, a.toUpperCase())))), h('label.field', {}, 'Cómo', h('select', { onchange: (e) => { v.way = e.target.value; draw(); } }, h('option', { value: 'at', selected: v.way === 'at' }, 'En un punto'), h('option', { value: 'parts', selected: v.way === 'parts' }, 'En partes iguales'))),
        v.way === 'at' ? h('label.field', {}, 'Medida del primer trozo', num(G.round(size[ax()] * v.at), (x) => { v.at = Math.min(0.999, Math.max(0.001, x / size[ax()] || 0.5)); show(); }, { min: 0.01, max: size[ax()] })) : h('label.field', {}, 'Partes', num(v.parts, (x) => { v.parts = Math.max(2, Math.min(64, Math.round(x) || 2)); show(); }, { min: 2, max: 64, step: 1 })));
      show();
    };
    draw();
    return h('form', { onsubmit: (e) => { e.preventDefault(); close(v); } }, box, h('p.hint', {}, 'Cada trozo conserva su parte del dibujo. Los cubos con «UV de caja» pasan a «UV por cara».'), h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Cortar')));
  });
  group.removeFromParent(); plane.geometry.dispose(); plane.material.dispose(); m.view.draw();
  if (!r) return;
  const i = AXES.indexOf(r.axis), n = r.way === 'parts' ? r.parts : 2;
  m.edit([{ op: 'cut', bone: s.bone, index: s.index, axis: r.axis, ...(r.way === 'parts' ? { parts: n } : { at: G.vec(c.origin)[i] + size[i] * r.at }) }], Array.from({ length: n }, (_, k) => ({ bone: s.bone, index: s.index + k })));
}

/** Buscar y reemplazar en los nombres. Las animaciones que usa el modelo cambian a la vez. */
export async function renameMany(m) {
  if (!m.can()) return;
  const picked = [...new Set(m.sel.flatMap((s) => [s.bone, ...G.descendants(m.g, s.bone).map((b) => b.name)]))], v = { find: '', to: '', prefix: '', suffix: '', what: 'all', only: false };
  const r = await dialog('Cambiar nombres en lote', (close) => {
    const list = h('ul.renames'), err = h('p.error', { role: 'alert' }), arg = () => ({ ...v, bones: v.only ? picked : undefined });
    const show = () => { err.textContent = ''; list.replaceChildren(); if (!v.find && !v.prefix && !v.suffix) return; try { const q = renamesOf(m.g, arg()), l = [...Object.entries(q.bones), ...q.locators.map(([, a, b]) => [a, b])]; list.append(...l.slice(0, 40).map(([a, b]) => h('li', {}, h('span.dim', {}, a), ' → ', h('strong', {}, b)))); if (l.length > 40) list.append(h('li.dim', {}, `y ${l.length - 40} más`)); if (!l.length) err.textContent = 'Ningún nombre contiene ese texto'; } catch (e) { err.textContent = e.message; } };
    const f = (label, k) => h('label.field', {}, label, h('input', { spellcheck: false, value: v[k], oninput: (e) => { v[k] = e.target.value; show(); } }));
    return h('form', { onsubmit: (e) => { e.preventDefault(); if (!err.textContent && list.childElementCount) close(arg()); } }, h('div.formgrid', {}, f('Buscar', 'find'), f('Cambiar por', 'to'), f('Añadir delante', 'prefix'), f('Añadir detrás', 'suffix')),
      h('label.field', {}, 'Dónde', h('select', { onchange: (e) => { v.what = e.target.value; show(); } }, [['all', 'Huesos y localizadores'], ['bones', 'Solo huesos'], ['locators', 'Solo localizadores']].map(([k, l]) => h('option', { value: k }, l)))), picked.length > 0 && h('label.check', {}, h('input', { type: 'checkbox', onchange: (e) => { v.only = e.target.checked; show(); } }), h('span', {}, 'Solo en las piezas elegidas')), list, err,
      h('p.hint', {}, 'Las animaciones que usan este modelo cambian a la vez. Un controlador de renderizado que nombre el hueso hay que cambiarlo a mano: se avisa.'), h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Cambiar')));
  });
  if (r) await applyRename(m, [{ op: 'rename_all', ...r }], renamesOf(m.g, r).bones);
}
/** Cambia nombres de huesos en el modelo, en sus animaciones y en su archivo de trabajo, en un solo paso de deshacer. */
export async function applyRename(m, ops, map) {
  if (!m.can()) return false;
  const files = new Map(); for (const u of m.users ?? []) for (const id of u.animations) { const f = state.index.get('animation')?.get(id); if (f) files.set(f.join('/'), f); }
  const more = [];
  const g = structuredClone(m.g); G.applyOps(g, ops); // si algo falla, falla antes de tocar nada
  if (Object.keys(map).length) for (const f of files.values()) { const t = await m.docs.open(...f), j = t?.model && !t.vanilla && tryJsonc(t.model.getValue()); if (!j || !renameBones(j, map)) continue; const old = t.model.getValue(); m.docs.apply(t, rewriteJson(old, j)); more.push(t); }
  const was = m.seen(); G.applyOps(m.g, ops); m.sel = m.sel.map((s) => ({ ...s, bone: map[s.bone] ?? s.bone })); m.hidden = renameKeys(m.hidden, map); m.only = renameKeys(m.only, map); m.work.renamed(map); m.commit([...more, ...m.visStep(was)]); m.time.read?.(); m.build(); m.panels();
  const named = await usedInRender(m, Object.keys(map)); if (named.length) toast(`Estos controladores de renderizado nombran huesos que han cambiado: ${named.join(', ')}. Cámbialos a mano.`, 'info', 12000);
  return true;
}
async function usedInRender(m, names) {
  const out = new Set(), low = names.map((n) => n.toLowerCase()); if (!low.length) return [];
  for (const u of m.users ?? []) { if (!['clientEntity', 'attachable'].includes(u.kind)) continue; const j = await jsonOf(u.kind, u.id), d = (j?.['minecraft:client_entity'] ?? j?.['minecraft:attachable'])?.description; for (const r of [].concat(d?.render_controllers ?? [])) { const id = typeof r === 'string' ? r : Object.keys(r ?? {})[0], q = id && state.index.get('renderController')?.has(id) && await jsonOf('renderController', id); const rc = q && q.render_controllers?.[id]; if (rc && [...[].concat(rc.part_visibility ?? []), ...[].concat(rc.materials ?? [])].some((x) => Object.keys(x ?? {}).some((k) => low.includes(k.toLowerCase())))) out.add(id); } }
  return [...out];
}

/** Dibujos con grosor de un hueso (texture_meshes). */
export function textureMeshes(m, bone, off) {
  const l = Array.isArray(bone.texture_meshes) ? bone.texture_meshes : [], set = (index, o) => m.edit([{ op: 'texture_mesh', bone: bone.name, index, ...o }]);
  if (off && !l.length) return null;
  return h('details.fold', { open: l.length > 0 }, h('summary', { title: 'Un dibujo plano con un píxel de grosor, como los objetos del juego' }, `Dibujos con grosor (${l.length})`), h('div.foldbody', {}, l.map((t, i) => h('div', {}, h('div.row', {}, h('input.grow', { value: t.texture ?? '', spellcheck: false, 'aria-label': 'Textura', title: 'Nombre corto que le da la entidad en «textures»', disabled: off, onchange: (e) => set(i, { texture: e.target.value.trim() }) }), !off && button('', () => set(i, { remove: true }), { ic: 'trash', cls: 'ghost small', title: 'Eliminar' })), m.vec('Posición', t.position, (position) => set(i, { position }), 0.5), m.vec('Rotación', t.rotation, (rotation) => set(i, { rotation }), 5), m.vec('Pivote del dibujo', t.local_pivot, (local_pivot) => set(i, { local_pivot }), 0.5), m.vec('Escala', t.scale ?? [1, 1, 1], (scale) => set(i, { scale }), 0.1))), !off && button('Añadir', () => m.edit([{ op: 'texture_mesh', bone: bone.name }]), { ic: 'plus', cls: 'small' }), h('p.hint', {}, 'Cuesta mucho menos que un cubo por píxel. Las mallas libres (poly_mesh) se ven, pero no se editan: Minecraft las tiene como experimentales.')));
}

/** Elige una imagen y la convierte en cubos con grosor. done(cubos, imagen, opciones) */
export function imageToCubes(done) {
  const input = h('input', { type: 'file', accept: 'image/png', onchange: async () => {
    const f = input.files[0]; if (!f) return;
    try {
      if (f.size > 8 * 1024 * 1024) throw new Error('Ese archivo es demasiado grande');
      const data = new Uint8Array(await f.arrayBuffer()), img = await decodeImage(data, f.name), v = { depth: 1, scale: 1 };
      const r = await dialog('Modelo desde una imagen', (close) => {
        const out = h('p.hint', { role: 'status' }), view = h('canvas.imgprev', { width: img.width, height: img.height }); view.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
        let l = null; const show = () => { try { l = extrude(img, v); out.textContent = `${l.length} cubos · ${G.round(img.width * v.scale, 2)} × ${G.round(img.height * v.scale, 2)} × ${v.depth} unidades`; } catch (e) { l = null; out.textContent = e.message; } };
        show();
        return h('form', { onsubmit: (e) => { e.preventDefault(); if (l) close(l); } }, view, h('div.formgrid', {}, h('label.field', {}, 'Grosor', num(v.depth, (x) => { v.depth = x; show(); }, { min: 0.01 })), h('label.field', {}, 'Tamaño de cada píxel', num(v.scale, (x) => { v.scale = x; show(); }, { min: 0.01 }))), out, h('p.hint', {}, 'Los píxeles visibles se juntan en el menor número de cubos y cada cara mira a su trozo del dibujo.'), h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Crear')));
      });
      if (r) await done(r, img, { ...v, png: data, name: f.name.replace(/\.png$/i, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'modelo' });
    } catch (e) { fail(e); }
  } });
  input.click();
}

const KIND = { flicker: 'Parpadeo', uv: 'Cara invisible', size: 'Tamaño', bind: 'Unión', density: 'Detalle desigual', loose: 'Piezas sueltas' };
/** Revisión en vivo: espera a que el usuario pare y no estorba con modelos enormes. */
export class LiveCheck {
  constructor(m) { this.m = m; this.list = []; this.chip = h('button.livechip', { type: 'button', hidden: true, onclick: (e) => this.open(e) }); m.stage.append(this.chip); }
  soon() { clearTimeout(this.timer); if (this.m.mode !== 'edit') { this.chip.hidden = true; return; } this.timer = setTimeout(() => this.run(), 450); }
  run() {
    const m = this.m; if (m.dead || !m.g || m.dragging) return;
    const cubes = m.g.bones.reduce((n, b) => n + G.cubesOf(b).length, 0); if (cubes > 4096) { this.chip.hidden = true; return; }
    this.list = inspect(m.g, { block: m.isBlock, img: m.img }); const bad = this.list.filter((x) => x.level !== 'info').length;
    this.chip.hidden = m.mode !== 'edit' || !this.list.length; this.chip.classList.toggle('bad', bad > 0);
    this.chip.replaceChildren(icon(bad ? 'warn' : 'check', 14), h('span', {}, this.list.length === 1 ? '1 aviso' : `${this.list.length} avisos`));
  }
  open(e) {
    const r = e.currentTarget.getBoundingClientRect(), m = this.m;
    menu(r.left, r.bottom + 4, this.list.map((x) => ({ label: `${KIND[x.kind]}: ${x.text}`, run: () => { if (!x.items.length) return; m.sel = x.items.map((i) => ({ bone: i.bone, index: i.index ?? null })); m.reveal(m.sel.at(-1)); m.build(); m.panels(); m.focusSel(); } })));
  }
  dispose() { clearTimeout(this.timer); }
}
