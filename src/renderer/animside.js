/** Taller 3D: posturas, pies sujetos y animaciones traídas de otro modelo. */
import { api, button, dialog, fillWith, h, prompt, state, toast } from './core.js';
import { geometry, jsonOf } from './assets.js';
import { section } from './studio.js';
import { tryJsonc } from '../shared/jsonc.js';
import * as G from '../shared/geo.js';
import * as A from '../shared/anim.js';
import { fullPose, mirrorBones } from '../shared/animedit.js';
import { matchBones, ratio, retargetPose } from '../shared/retarget.js';
import { WORK } from '../shared/workfile.js';

const ids = (list) => [...new Set([...(state.index.get(list)?.keys() ?? []), ...(state.vanilla.get(list)?.keys() ?? [])])].sort(), animation = async (id) => (await jsonOf('animation', id))?.animations?.[id] ?? null;
const LIB = WORK + '_posturas.json';
/** Biblioteca del proyecto: vale para todos sus modelos. */
async function library() { const rp = state.project?.rp; if (!rp) return { list: [], mtime: null }; const f = await api('read', rp.id, LIB).catch(() => null), j = f && tryJsonc(new TextDecoder().decode(f.data)); return { list: (Array.isArray(j?.poses) ? j.poses : []).filter((p) => p && typeof p.name === 'string' && p.bones && typeof p.bones === 'object' && !Array.isArray(p.bones)), mtime: f?.mtime ?? null }; }
async function saveLibrary(list, mtime) { await api('write', state.project.rp.id, LIB, new TextEncoder().encode(JSON.stringify({ version: 1, poses: list }, null, '\t') + '\n'), mtime); }

export class AnimSide {
  constructor(t) { this.t = t; this.whole = true; this.from = null; }
  /** Huesos de la postura: todos, o el elegido y lo que cuelga de él. */
  names() { const g = this.t.m.g, b = this.t.m.mainBone; return (this.whole || !b ? g.bones : [b, ...G.descendants(g, b.name)]).map((x) => x.name); }
  take() { return { bones: fullPose(this.t.def, this.names(), this.t.t), rig: this.t.rig(), whole: this.whole || !this.t.m.mainBone }; }
  copy() { state.clipPose = this.take(); toast('Postura copiada'); this.t.m.panels(true); }
  put(p, mirror) {
    const t = this.t, own = p.rig?.every((b) => G.boneOf(t.m.g, b.name)) ?? true; let bones = p.bones, lost = [];
    if (!own) { const r = retargetPose(p.bones, p.rig, t.m.g); bones = r.pose; lost = r.lost; }
    if (mirror) bones = mirrorBones(bones);
    bones = Object.fromEntries(Object.entries(bones).map(([n, v]) => [G.boneOf(t.m.g, n)?.name, v]).filter(([n]) => n));
    if (!Object.keys(bones).length) { toast('Ningún hueso de esa postura existe en este modelo', 'error'); return; }
    t.edit([{ op: 'pose', id: t.id, time: t.snap(t.t), pose: Object.fromEntries(Object.entries(bones).map(([n, v]) => [t.name(n), v])), full: !!p.whole }], []);
    t.t = t.snap(t.t); if (t.log?.at(-1)?.includes('. ')) toast(t.log.at(-1)); if (lost.length) toast(`Sin pareja en este modelo: ${lost.slice(0, 5).join(', ')}`);
  }
  async keep() {
    const name = await prompt('Guardar la postura', 'Nombre', 'Postura', { hint: 'Queda en el proyecto y sirve para todos sus modelos. No se exporta con el addon.', check: (x) => (x.trim() ? null : 'Escribe un nombre') });
    if (!name) return; const { list, mtime } = await library(); list.push({ name: name.trim(), model: this.t.m.geoId, ...this.take() }); await saveLibrary(list, mtime); this.lib = null; this.t.m.panels(true);
  }
  poses() {
    const t = this.t, box = h('div', {}), saved = h('div.list', {}), off = !t.can;
    const row = (p, i) => h('div.row.poserow', {}, h('span.grow', { title: p.model }, p.name), button('', () => this.put(p), { ic: 'check', cls: 'ghost small', title: 'Poner esta postura', disabled: off }), button('', () => this.put(p, true), { ic: 'mirror', cls: 'ghost small', title: 'Ponerla en espejo', disabled: off }), button('', async () => { const { list, mtime } = await library(); const n = list.findIndex((x) => x.name === p.name && JSON.stringify(x.bones) === JSON.stringify(p.bones)); if (n >= 0) { list.splice(n, 1); await saveLibrary(list, mtime); } this.lib = null; t.m.panels(true); }, { ic: 'trash', cls: 'ghost small', title: 'Quitar de la biblioteca' }));
    const show = () => fillWith(saved, ...(this.lib.length ? this.lib.map(row) : [h('p.hint', {}, 'Aún no hay posturas guardadas en este proyecto.')]));
    if (this.lib) show(); else library().then(({ list }) => { this.lib = list; show(); }, () => {});
    fillWith(box, h('label.check', {}, h('input', { type: 'checkbox', checked: this.whole, onchange: (e) => { this.whole = e.target.checked; } }), h('span', {}, 'Todo el cuerpo (si no, el hueso elegido y los que cuelgan de él)')),
      h('div.row.wrap', {}, button('Copiar postura', () => this.copy(), { cls: 'small' }), button('Pegar postura', () => this.put(state.clipPose), { cls: 'small', disabled: off || !state.clipPose }), button('Pegar en espejo', () => this.put(state.clipPose, true), { cls: 'small', disabled: off || !state.clipPose }), state.project?.rp && button('Guardar en la biblioteca…', () => this.keep(), { cls: 'small' })), saved);
    return section('poses', 'Posturas', box);
  }

  /** Sujetar un pie o una mano, y que no se hundan en el suelo. */
  hold() {
    const t = this.t, b = t.m.main?.bone; if (!b || !t.can) return null;
    const [a, z] = t.loop ?? [0, t.length], num = (label, v) => h('input', { type: 'number', min: 0, step: 0.05, value: G.round(v, 3), 'aria-label': label }), from = num('Desde (s)', a), to = num('Hasta (s)', z), run = (o) => { const r = t.edit([{ id: t.id, bone: t.name(b), chain: t.m.chain, geo: t.m.g, from: +from.value, to: +to.value, pole: t.pole(b) ?? undefined, ...o }], []); if (r) toast(t.log?.at(-1) ?? 'Hecho'); };
    return h('details.fold', { open: this.holdOpen, ontoggle: (e) => { this.holdOpen = e.target.open; } }, h('summary', {}, 'Sujetar pies y manos'), h('div.foldbody', {},
      h('div.row', {}, h('label.field', {}, 'Desde (s)', from), h('label.field', {}, 'Hasta (s)', to)),
      h('div.row.wrap', {}, button('Dejar quieta la punta', () => run({ op: 'pin' }), { cls: 'small', title: 'La punta del hueso no se mueve en ese tramo aunque el cuerpo sí' }), button('Clavar en el suelo', () => run({ op: 'pin', ground: true }), { cls: 'small', title: 'Lo mismo, a la altura del suelo' }), button('Que no se hunda', () => run({ op: 'ground' }), { cls: 'small', title: 'Solo corrige los momentos en que la punta baja del suelo' })),
      h('p.hint', {}, `Actúa sobre «${b}». Se doblan ${t.m.chain} huesos; cámbialo con la herramienta de doblar. El resultado queda en claves normales.`)));
  }

  /** Trae una animación de otro modelo. */
  async bring() {
    const t = this.t, all = ids('animation'); if (!all.length) { toast('No hay animaciones en el proyecto ni en los datos de Minecraft'); return; }
    const r = await dialog('Traer una animación de otro modelo', (close) => {
      const list = h('datalist#bring-anims', {}, all.slice(0, 6000).map((x) => h('option', { value: x }))), pick = h('input', { list: 'bring-anims', spellcheck: false, autofocus: true, placeholder: 'animation.…' }), geo = h('input', { list: 'bring-geos', spellcheck: false, placeholder: 'geometry.…' }), geos = h('datalist#bring-geos', {}, ids('geometry').slice(0, 6000).map((x) => h('option', { value: x }))), table = h('div.bring'), id = h('input', { value: `animation.${t.m.geoId.replace(/^geometry\./, '').replace(/[^\w.-]/g, '_')}.traida`, spellcheck: false }), size = h('input', { type: 'number', step: 0.05, min: 0.05, value: 1 }), err = h('p.error', { role: 'alert' }); let src = null, rig = null, map = {};
      const show = () => { if (!src) { fillWith(table); return; } const names = Object.keys(src.bones ?? {}); map = matchBones(rig ?? { bones: names.map((name) => ({ name })) }, t.m.g); size.value = rig ? G.round(ratio(rig, t.m.g), 3) : 1; fillWith(table, h('p.hint', {}, 'Qué hueso de tu modelo hace de cada uno. Los vacíos no se traen.'), ...names.map((n) => { const k = Object.keys(map).find((x) => x.toLowerCase() === n.toLowerCase()) ?? n; return h('label.field.inline', {}, h('span', {}, n), h('select', { onchange: (e) => { map[k] = e.target.value; } }, [h('option', { value: '' }, '—'), ...t.m.g.bones.map((b) => h('option', { value: b.name, selected: map[k] === b.name }, b.name))])); })); };
      const load = async () => { err.textContent = ''; src = await animation(pick.value.trim()).catch(() => null); rig = null; if (src && !geo.value) { const { usersOf } = await import('./modeler.js'), u = (await usersOf({ anims: [pick.value.trim()] }))[0]; geo.value = u?.geometry[0] ?? ''; } if (geo.value) rig = await geometry(geo.value.trim()).catch(() => null); if (!src && pick.value) err.textContent = 'No se encuentra esa animación'; show(); };
      pick.addEventListener('change', () => { geo.value = ''; load(); }); geo.addEventListener('change', load);
      return h('form', { onsubmit: (e) => { e.preventDefault(); const v = id.value.trim(); if (!src) { err.textContent = 'Elige una animación'; return; } if (!/^animation\.[\w.-]+$/.test(v)) { err.textContent = 'El identificador debe empezar por animation.'; return; } if (t.doc?.json?.animations?.[v]) { err.textContent = 'Ya existe una animación con ese nombre'; return; } close({ src, rig, map, id: v, scale: +size.value || 1 }); } }, list, geos,
        h('label.field', {}, 'Animación de origen', pick), h('label.field', {}, 'Modelo para el que se hizo', geo), h('label.field', {}, 'Nombre de la nueva', id), h('label.field', {}, 'Escala de los desplazamientos', size), table, err, h('p.hint', {}, 'Las animaciones de Minecraft son de Mojang: úsalas como punto de partida, no para copiarlas tal cual.'), h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Traer')));
    }, { wide: true });
    if (!r) return;
    if (!await t.file()) return;
    if (t.edit([{ op: 'retarget', id: r.id, from: r.src, source: r.rig ?? undefined, geo: t.m.g, map: r.map, scale: r.scale }], [])) { toast(t.log?.at(-1) ?? 'Hecho'); t.pickAnim(r.id); }
  }
}
