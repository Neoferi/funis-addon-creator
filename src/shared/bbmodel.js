/** Lectura y escritura de modelos .bbmodel (cubos, huesos, UV, texturas y animaciones; no mallas). */
import { cubesOf, faceUv, newGeo, round as roundTo, uniqueName, vec, FACES, childrenOf, boneOf } from './geo.js';
import { keyOf, statesOf } from './visible.js';
import { toBbAnimations, fromBbAnimations } from './bbanim.js';

const round = (x) => roundTo(x, 6);
const fl = (a) => [round(-a[0]), round(a[1]), round(a[2])], rot = (a) => [round(-a[0]), round(-a[1]), round(a[2])];
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
let seq = 0;
const uuid = () => globalThis.crypto?.randomUUID?.() ?? `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;

/**
 * @param anims archivos de animaciones ya leídos. Lo que no cabe en el formato se añade a lost.
 * @param hidden piezas ocultas en el taller: Blockbench las abre igual de ocultas
 * @param more otras texturas del mismo modelo: [{ name, png }]
 */
export function toBbmodel(g, png, texture = 'texture', { anims = [], more = [], lost = [], hidden = new Set() } = {}) {
  const states = statesOf(g, hidden);
  const ids = new Map();
  const d = g.description, elements = [];
  const node = (b, seen) => {
    const children = [];
    cubesOf(b).forEach((c, i) => {
      const o = vec(c.origin), s = vec(c.size), id = uuid(), box = !c.uv || Array.isArray(c.uv), uv = faceUv(c, s, c.mirror ?? b.mirror ?? false);
      const faces = Object.fromEntries(FACES.map((f) => [f, uv[f] ? { uv: uv[f].r.map((x) => round(x)), ...(uv[f].rot ? { rotation: uv[f].rot } : {}), ...(png ? { texture: 0 } : {}), ...(uv[f].mat ? { material_name: uv[f].mat } : {}) } : { uv: [0, 0, 0, 0], texture: null }]));
      elements.push({ name: `${b.name}_${i + 1}`, type: 'cube', uuid: id, box_uv: box, from: [round(-(o[0] + s[0])), o[1], o[2]], to: [round(-o[0]), round(o[1] + s[1]), round(o[2] + s[2])], origin: fl(c.pivot ? vec(c.pivot) : vec(b.pivot)), rotation: rot(vec(c.rotation)), inflate: +(c.inflate ?? b.inflate) || 0, ...(box ? { uv_offset: Array.isArray(c.uv) ? c.uv.slice(0, 2) : [0, 0], mirror_uv: !!(c.mirror ?? b.mirror) } : {}), autouv: 0, color: i % 8, visibility: !hidden.has(keyOf(b.name, i)), faces });
      // Un cubo girado sin pivote propio gira alrededor de su centro
      if (c.rotation && !c.pivot) elements.at(-1).origin = fl(o.map((x, k) => x + s[k] / 2));
      children.push(id);
    });
    for (const [name, l] of Object.entries(b.locators ?? {})) { const id = uuid(); elements.push({ name, type: 'locator', uuid: id, position: fl(vec(Array.isArray(l) ? l : l?.offset)), rotation: rot(vec(l?.rotation)), ignore_inherited_scale: false }); children.push(id); }
    for (const k of childrenOf(g, b.name)) if (!seen.has(k)) { seen.add(k); children.push(node(k, seen)); }
    const id = uuid(); ids.set(b.name.toLowerCase(), id);
    return { name: b.name, uuid: id, origin: fl(vec(b.pivot)), rotation: rot(vec(b.rotation)), bedrock_binding: b.binding ?? '', mirror_uv: !!b.mirror, isOpen: false, visibility: states.get(b.name) !== 'off', export: true, children };
  };
  const seen = new Set(), outliner = [];
  for (const b of g.bones) if ((!b.parent || !boneOf(g, b.parent)) && !seen.has(b)) { seen.add(b); outliner.push(node(b, seen)); }
  for (const b of g.bones) if (!seen.has(b)) { seen.add(b); outliner.push(node(b, seen)); } // huesos que cuelgan unos de otros en círculo
  const image = (path, data, i) => ({ name: path.split('/').pop() + '.png', folder: '', namespace: '', id: String(i), uuid: uuid(), uv_width: d.texture_width, uv_height: d.texture_height, source: 'data:image/png;base64,' + b64(data) });
  const animations = anims.flatMap((j) => { const r = toBbAnimations(j, ids, uuid); lost.push(...r.lost); return r.animations; });
  return { meta: { format_version: '4.10', model_format: 'bedrock', box_uv: elements.some((e) => e.box_uv) }, name: d.identifier.replace(/^geometry\./, ''), model_identifier: d.identifier.replace(/^geometry\./, ''), visible_box: [d.visible_bounds_width ?? 3, d.visible_bounds_height ?? 3, d.visible_bounds_offset?.[1] ?? 1], resolution: { width: d.texture_width, height: d.texture_height }, elements, outliner, textures: [...(png ? [image(texture, png, 0)] : []), ...more.map((x, i) => image(x.name, x.png, i + (png ? 1 : 0)))], ...(animations.length ? { animations } : {}) };
}

/** Lo que un .bbmodel no puede llevar y se perdería al volver. Para avisar antes de exportar. */
export function bbLosses(g) {
  const out = [], names = (k) => g.bones.filter((b) => b[k] !== undefined && b[k] !== false).map((b) => b.name), known = new Set(['name', 'parent', 'pivot', 'rotation', 'cubes', 'locators', 'binding', 'mirror', 'inflate', 'texture_meshes', 'poly_mesh', 'neverRender', 'reset']);
  const say = (l, s) => { if (l.length) out.push(`${s}: ${l.slice(0, 5).join(', ')}${l.length > 5 ? '…' : ''}`); };
  say(names('texture_meshes'), 'Dibujos con grosor (texture_meshes)'); say(names('poly_mesh'), 'Mallas (poly_mesh)'); say(names('neverRender'), 'Huesos que no se dibujan (neverRender)');
  say([...new Set(g.bones.flatMap((b) => Object.keys(b)))].filter((k) => !known.has(k)), 'Campos que Blockbench no conoce');
  const o = g.description.visible_bounds_offset; if (Array.isArray(o) && (o[0] || o[2])) out.push('El desplazamiento lateral de los límites visibles');
  return out;
}

/** hidden trae las piezas que venían ocultas. @returns {{geo:object, hidden:{bone:string,index?:number}[], textures:{name:string,data:Uint8Array}[], skipped:string[]}} */
export function fromBbmodel(j, id) {
  if (!j || typeof j !== 'object' || !Array.isArray(j.elements)) throw new Error('El archivo no es un modelo de Blockbench');
  const java = /^java_block/.test(j.meta?.model_format ?? ''), sh = java ? 8 : 0, w = +j.resolution?.width || 64, h = +j.resolution?.height || 64;
  const name = String(id || j.model_identifier || j.name || 'modelo').replace(/^geometry\./, '').replace(/[^\w.-]/g, '_').toLowerCase() || 'modelo';
  const json = newGeo('geometry.' + name, w, h), g = json['minecraft:geometry'][0], el = new Map(j.elements.filter((e) => e?.uuid).map((e) => [e.uuid, e])), groups = new Map((Array.isArray(j.groups) ? j.groups : []).map((x) => [x.uuid, x]));
  if (Array.isArray(j.visible_box)) { const [bw, bh, by] = j.visible_box.map(Number), d = g.description; if (bw > 0) d.visible_bounds_width = bw; if (bh > 0) d.visible_bounds_height = bh; if (Number.isFinite(by)) d.visible_bounds_offset = [0, by, 0]; }
  let meshes = 0, many = 0; const hidden = [];
  const used = new Set(), pos = (a) => { const v = fl(vec(a)); return [round(v[0] + sh), v[1], round(v[2] - sh)]; };
  const put = (bone, e) => {
    if (!e || used.has(e.uuid)) return;
    used.add(e.uuid);
    if (e.type === 'locator' || e.type === 'null_object') { const at = pos(e.position ?? e.from), turn = rot(vec(e.rotation)); (bone.locators ??= {})[String(e.name ?? 'punto').replace(/[^\w.-]/g, '_')] = turn.some(Boolean) ? { offset: at, rotation: turn } : at; return; }
    if ((e.type && e.type !== 'cube') || !Array.isArray(e.from) || !Array.isArray(e.to)) { meshes++; return; }
    if (e.export === false) return;
    const a = vec(e.from), b = vec(e.to), size = b.map((x, i) => round(x - a[i])), c = { origin: [round(-b[0] + sh), a[1], round(a[2] - sh)], size: size.map(Math.abs) };
    if (vec(e.rotation).some(Boolean)) { c.pivot = pos(e.origin); c.rotation = rot(vec(e.rotation)); }
    if (+e.inflate) c.inflate = +e.inflate;
    if (e.box_uv ?? j.meta?.box_uv) { c.uv = vec([...(e.uv_offset ?? [0, 0]), 0]).slice(0, 2); if (e.mirror_uv) c.mirror = true; } else {
      c.uv = {};
      const tex = new Set();
      for (const f of FACES) {
        const q = e.faces?.[f];
        if (!q || q.texture === null || !Array.isArray(q.uv)) continue;
        // En los modelos Java el UV siempre va de 0 a 16
        const r = q.uv.map((x) => +x || 0), kx = java && !j.resolution ? w / 16 : 1;
        tex.add(q.texture);
        c.uv[f] = { ...(f === 'up' || f === 'down' ? { uv: [r[2] * kx, r[3] * kx], uv_size: [(r[0] - r[2]) * kx, (r[1] - r[3]) * kx] } : { uv: [r[0] * kx, r[1] * kx], uv_size: [(r[2] - r[0]) * kx, (r[3] - r[1]) * kx] }), ...(q.rotation ? { uv_rotation: +q.rotation } : {}), ...(q.material_name ? { material_instance: q.material_name } : {}) };
      }
      if (tex.size > 1) many++;
    }
    (bone.cubes ??= []).push(c); if (e.visibility === false) hidden.push({ bone: bone.name, index: bone.cubes.length - 1 });
  };
  const walk = (list, parent, depth) => {
    if (depth > 64) return;
    for (const x of Array.isArray(list) ? list : []) {
      if (typeof x === 'string') {
        if (!parent) { parent = boneOf(g, 'root') ?? null; if (!parent) { parent = { name: 'root', pivot: [0, 0, 0] }; g.bones.push(parent); } put(parent, el.get(x)); parent = null; } else put(parent, el.get(x));
        continue;
      }
      if (!x || typeof x !== 'object') continue;
      const o = { ...groups.get(x.uuid), ...x }, b = { name: uniqueName(g, String(o.name ?? 'hueso').replace(/[^\w .:-]/g, '_').slice(0, 80) || 'hueso'), ...(parent ? { parent: parent.name } : {}), pivot: pos(o.origin) };
      if (vec(o.rotation).some(Boolean)) b.rotation = rot(vec(o.rotation));
      if (o.bedrock_binding) b.binding = String(o.bedrock_binding);
      g.bones.push(b);
      if (o.visibility === false) hidden.push({ bone: b.name });
      walk(x.children, b, depth + 1);
    }
  };
  walk(j.outliner, null, 0);
  const rest = j.elements.filter((e) => e?.uuid && !used.has(e.uuid)).map((e) => e.uuid);
  if (rest.length) walk(rest, null, 0);
  if (!g.bones.length) throw new Error('El modelo no tiene piezas que se puedan usar');
  const textures = (Array.isArray(j.textures) ? j.textures : []).flatMap((t) => { const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(t?.source ?? ''); if (!m) return []; try { return [{ name: String(t.name ?? 'textura').replace(/\.png$/i, '').replace(/[^\w-]/g, '_').toLowerCase() || 'textura', data: bytes(m[1]) }]; } catch { return []; } });
  const skipped = [];
  if (meshes) skipped.push(`${meshes} mallas: Bedrock solo admite cubos`);
  if (many) skipped.push(`${many} cubos usan varias texturas: se conserva la primera`);
  const an = j.animations?.length ? fromBbAnimations(j.animations) : null, notes = an?.notes ?? [];
  if (an && /^5\./.test(j.meta?.format_version ?? '')) notes.push('El archivo es de Blockbench 5: comprueba el sentido de los giros');
  if (j.animation_controllers?.length) skipped.push(`${j.animation_controllers.length} controladores de animación`);
  return { geo: json, hidden, textures, skipped, animations: an && Object.keys(an.json.animations).length ? an.json : null, notes };
}
