/** Texturas de un modelo en el taller: varias a la vez, como en el juego, variantes, sitio para piezas nuevas y mapas PBR. */
import { h, api, button, dialog, state, toast, fail, confirmBox, prompt } from './core.js';
import { THREE, makeTexture } from './scene.js';
import { textureFile, texture, jsonOf, jsonAt, geometry } from './assets.js';
import { gameMaterial, ENVS } from './material.js';
import { refresh } from './explorer.js';
import { grouped } from './recent.js';
import { section } from './studio.js';
import { rewriteJson } from '../shared/jsonpatch.js';
import { parseJsonc, tryJsonc } from '../shared/jsonc.js';
import { encodePng, encodeGray } from '../shared/image.js';
import { classify, materialOf, readMaterials } from '../shared/materials.js';
import * as G from '../shared/geo.js';
import * as Paint from '../shared/paint.js';
import * as T from '../shared/texedit.js';
import * as V from '../shared/variants.js';

/** Cómo se dibuja una textura encima de otra. */
export const LOOKS = { cut: 'Recortada', blend: 'Transparente', glow: 'Brilla en la oscuridad', add: 'Suma luz' };
const KIND = { cut: { mode: 'cut', emissive: '' }, blend: { mode: 'blend', emissive: '' }, glow: { mode: 'cut', emissive: '' }, add: { mode: 'blend', emissive: '', add: true } };
export const SURFACE = { matte: 'Mate', skin: 'Piel', wood: 'Madera', stone: 'Piedra', plastic: 'Plástico', wet: 'Mojado', iron: 'Hierro', gold: 'Oro', mirror: 'Espejo', glow: 'Con luz propia' };
const enc = new TextEncoder(), dirOf = (p) => p.replace(/[^/]*$/, ''), baseOf = (p) => p.split('/').pop(), pngOf = (p) => p + '.png';

export class Skins {
  constructor(m) { this.m = m; this.maps = new Map(); this.env = 'day'; this.how = null; }
  /** Texturas que se ven encima, guardadas con el modelo. */
  get over() { return this.m.work.data.over; }
  get own() { const m = this.m; return !m.readOnly && !m.geoRead && !!state.project?.rp; }

  // ---------- Dibujo ----------
  /** Materiales del modelo según lo que se quiera ver, o null para el dibujo normal. La base siempre va primero. */
  mats(shade, map) {
    this.lights(shade === 'pbr' && !!map);
    if (!map || !['texture', 'game', 'pbr'].includes(shade)) return null;
    const over = this.over.filter((x) => x.on && x.path !== this.m.tex?.path && this.maps.has(x.path)), light = (ENVS[this.env] ?? ENVS.day).light, out = [];
    if (shade === 'game') out.push(gameMaterial(map, this.how ?? KIND.cut, { light })); else if (shade === 'pbr') out.push(this.pbrMat(map)); else if (!over.length) return null; else out.push(null);
    over.forEach((x, i) => { const t = this.maps.get(x.path), k = KIND[x.how] ?? KIND.cut, q = shade === 'texture' ? new THREE.MeshBasicMaterial({ map: t, alphaTest: k.mode === 'cut' ? 0.05 : 0, side: THREE.DoubleSide, transparent: true, blending: k.add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false }) : gameMaterial(t, k, { light, flat: x.how === 'glow' }); if (q.isShaderMaterial) q.transparent = true; q.polygonOffset = true; q.polygonOffsetFactor = -1 - i; q.polygonOffsetUnits = -1 - i; out.push(q); });
    return out;
  }
  /** Lee las texturas que van encima. Las que están abiertas se toman de su editor, con lo que tenga sin guardar. */
  async load() {
    const m = this.m, id = m.geoId, keep = new Set();
    for (const x of this.over) {
      if (!x.on || x.path === m.tex?.path) continue; const f = textureFile(x.path), t = f && m.docs.tabAt?.(...f), img = t?.obj?.img ?? await texture(x.path); if (m.dead || m.geoId !== id) return; if (!img) continue;
      keep.add(x.path); const old = this.maps.get(x.path); if (old?.from === img.data) { old.needsUpdate = true; continue; } old?.dispose(); const q = makeTexture(img); q.from = img.data; this.maps.set(x.path, q);
    }
    for (const [k, t] of this.maps) if (!keep.has(k)) { t.dispose(); this.maps.delete(k); }
    if (m.shade() === 'pbr') await this.loadPbr();
  }
  /** La textura que se pinta cambió: busca su material y vuelve a leer lo de encima. */
  async changed() { const p = this.m.tex?.path; if (this.for !== p) { this.for = p; this.pbr = null; this.how = null; const k = await this.findKind().catch(() => null); if (this.m.dead || this.m.tex?.path !== p) return; this.how = k; } const busy = this.over.some((x) => x.on) || ['game', 'pbr'].includes(this.m.shade()); await this.load(); if (busy && !this.m.dead) this.m.build(); }
  /** El dibujo de base cambió de textura en memoria. */
  remap(map) { const b = this.m.mats?.[0]; if (!b) return; if (b.uniforms?.map) b.uniforms.map.value = map; else if (this.m.shade() !== 'solid' && this.m.shade() !== 'wire') { b.map = map; b.needsUpdate = true; } }
  /** Después de cambiar el UV: lleva el dibujo con las piezas. Devuelve las pestañas tocadas. */
  get canCarry() { const m = this.m, e = m.tex?.ed; return !(!m.carrying() || !e || e.dead || e.readOnly || m.tex.tab.obj !== e || e.before); }
  /** Piezas quietas a las que se les cambiaría el dibujo. */
  tramples(g0) { if (!this.canCarry) return []; const m = this.m, img = m.tex.ed.img; return T.trampled(g0, img, T.carry(g0, img, m.g), m.g); }
  carry(g0) {
    const m = this.m, e = m.tex?.ed; if (!this.canCarry) return []; const now = T.carry(g0, e.img, m.g).data; if (now.every((v, i) => v === e.img.data[i])) return [];
    return e.each((i) => T.carry(g0, i, m.g)) === false ? [] : [m.tex.tab];
  }
  async redraw() { await this.load(); if (!this.m.dead) { this.m.build(); this.m.panels(); } }
  /** Material con el que el juego dibuja esta textura, según la entidad. */
  async findKind() {
    const m = this.m, p = m.tex?.path, u = m.users?.find((x) => x.textures.includes(p)); if (!u || u.kind === 'block') return KIND.cut;
    const d = (await jsonAt(u.file).catch(() => null)), q = (d?.['minecraft:client_entity'] ?? d?.['minecraft:attachable'])?.description, key = Object.entries(q?.textures ?? {}).find(([, v]) => v === p)?.[0], full = q?.materials?.[key] ?? q?.materials?.default ?? Object.values(q?.materials ?? {})[0]; if (typeof full !== 'string') return KIND.cut;
    const rp = state.project?.rp, own = readMaterials(await Promise.all((rp ? state.files.get(rp.id)?.files ?? [] : []).filter((f) => /^materials\/[^/]+\.material$/i.test(f)).slice(0, 40).map((f) => jsonAt([rp.id, f]).catch(() => null))));
    return own.size ? materialOf(full, own) : classify(full);
  }

  // ---------- Lista de texturas ----------
  /** Filas de las otras texturas del modelo: pintarla, o verla encima. */
  rows() {
    const m = this.m, cur = m.tex?.path, l = [...new Set([...(m.texPaths ?? []), ...this.over.map((x) => x.path)])].filter((x) => x && x !== cur);
    return h('div.texlist', {}, l.map((p) => { const o = this.over.find((x) => x.path === p), on = !!o?.on; return h('div.row.texover', {}, h('button.btn.ghost.small', { type: 'button', 'aria-pressed': String(on), title: on ? 'Dejar de verla encima' : 'Verla encima de la que pintas', onclick: () => this.toggle(p) }, on ? '●' : '○'), h('button.link.grow', { type: 'button', title: `Pintar ${p}`, onclick: () => m.setTexture(p) }, p.split('/').pop()),
      on && h('select', { 'aria-label': 'Cómo se ve encima', onchange: (e) => { o.how = Object.keys(LOOKS)[e.target.selectedIndex]; m.work.save(); this.redraw().catch(fail); } }, Object.entries(LOOKS).map(([k, v]) => h('option', { selected: k === o.how }, v)))); }), this.own && cur && h('div.row.wrap', {}, m.users?.some((u) => u.kind === 'clientEntity') && button('Nueva variante…', () => this.variant().catch(fail), { ic: 'copy', cls: 'small', title: 'Otra textura para el mismo modelo, que el juego elige para cada criatura' })));
  }
  async toggle(p) {
    const o = this.over.find((x) => x.path === p); if (o) o.on = !o.on; else { const img = await texture(p), glow = /glow|emissive|eyes|ojos|brillo|luz/i.test(p); this.over.push({ path: p, on: true, how: glow ? 'glow' : img && [...img.data].some((v, i) => i % 4 === 3 && v > 12 && v < 243) ? 'blend' : 'cut' }); }
    this.m.work.save(); await this.redraw();
  }
  /** Crea otra textura para la misma criatura y la da de alta para que el juego la elija. */
  async variant() {
    const m = this.m, rp = state.project.rp, bp = state.project.bp, users = m.users.filter((u) => u.kind === 'clientEntity' && state.index.get('clientEntity')?.has(u.id)), cur = m.tex.path; if (!users.length || !(await m.texReady())) { toast('La entidad que usa este modelo no es de tu addon', 'error'); return; }
    const srv = (id) => state.index.get('entity')?.get(id);
    const r = await dialog('Nueva variante', (close) => {
      const who = h('select', {}, users.map((u) => h('option', {}, u.id))), name = h('input', { value: 'variante', spellcheck: false }), spawn = h('input', { type: 'checkbox', checked: true }), err = h('p.error', { role: 'alert' });
      return h('form', { onsubmit: (e) => { e.preventDefault(); const n = name.value.trim().toLowerCase(), p = `${cur}_${n}`; if (!/^[a-z0-9_]+$/.test(n)) { err.textContent = 'Usa letras sin acentos, números y _'; return; } if (textureFile(p)) { err.textContent = 'Ya existe esa textura'; return; } close({ u: users[who.selectedIndex], n, p, spawn: spawn.checked }); } },
        users.length > 1 && h('label.field', {}, 'Criatura', who), h('label.field', {}, 'Nombre', name), h('label.check', {}, spawn, h('span', {}, 'Al aparecer, cada criatura elige una al azar')), h('p.hint', {}, 'Copia la textura de ahora con otro nombre y la añade a la entidad y a su controlador de renderizado. Se pinta aparte.'), err, h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Crear')));
    });
    if (!r) return;
    const [cid, crel] = state.index.get('clientEntity').get(r.u.id), sf = srv(r.u.id); if (state.unsaved(cid, crel) || (sf && state.unsaved(...sf))) { toast('Guarda antes los cambios de la entidad', 'error'); return; }
    const raw = async (id, rel) => { const f = await api('read', id, rel); return { text: new TextDecoder().decode(f.data).replace(/^\uFEFF/, ''), mtime: f.mtime }; }, cf = await raw(cid, crel), client = parseJsonc(cf.text), rc = V.controllersOf(client['minecraft:client_entity'].description)[0]?.id, rf = rc && state.index.get('renderController')?.get(rc), of = rf ? await raw(...rf) : null, own = of && parseJsonc(of.text);
    const def = own?.render_controllers?.[rc] ?? (await jsonOf('renderController', rc))?.render_controllers?.[rc] ?? null, a = V.addSkin(client, def, own, { name: r.n, path: r.p });
    const fresh = `render_controllers/${r.u.id.split(':').pop().replace(/\W/g, '_')}_variantes.render_controllers.json`, img = m.tex.ed, put = async (id, rel, data, mtime) => { const w = await api('write', id, rel, typeof data === 'string' ? enc.encode(data) : data, mtime); if (w.exists || w.conflict) throw new Error(`«${rel}» cambió mientras se guardaba`); };
    await grouped(`Variante «${r.n}»`, async () => {
      await put(rp.id, pngOf(r.p), await encodePng({ width: img.img.width, height: img.img.height, data: img.img.data }), null);
      if (of) await put(...rf, rewriteJson(of.text, a.controllers), of.mtime); else await put(rp.id, fresh, G.pretty(a.controllers), null);
      await put(cid, crel, rewriteJson(cf.text, a.client), cf.mtime);
      if (r.spawn && sf && bp) { const s = await raw(...sf); await put(...sf, rewriteJson(s.text, V.spawnSkins(parseJsonc(s.text), a.skins)), s.mtime); }
    });
    await refresh(rp.id); if (bp) await refresh(bp.id); state.index.get('texture')?.set(r.p, [rp.id, pngOf(r.p)]); m.texPaths = [...new Set([...(m.texPaths ?? []), r.p])]; await m.setTexture(r.p);
    toast(r.spawn && !sf ? 'Variante creada. No se encontró la entidad del behavior pack: ponle minecraft:variant para elegirla.' : `Variante creada. Se elige con ${a.query}.`, 'info', 7000);
  }

  // ---------- UV y dibujo ----------
  /** Coloca en sitio libre las piezas elegidas, o las que no lo tienen, y les pinta una plantilla. */
  async place() {
    const m = this.m; if (!m.can() || !(await m.painter.ready())) return; const ed = m.tex.ed, [w, hh] = m.uv.size, k = m.img.width / w; if (k !== Math.round(k) || m.img.height / hh !== k) { toast('La textura no encaja con el tamaño del UV del modelo. Iguálalos antes en «Tamaño del UV».', 'error'); return; }
    const lost = T.unplaced(m.g, m.img), pick = m.sel.flatMap((s) => (s.index != null ? [s] : G.cubesOf(G.boneOf(m.g, s.bone)).map((_, index) => ({ bone: s.bone, index })))), at = new Set(pick.map((s) => s.bone + '|' + s.index)), items = pick.length ? pick : lost;
    if (!items.length) { toast('Todas las piezas tienen ya su sitio en la textura'); return; }
    const painted = pick.filter((s) => !lost.some((x) => x.bone === s.bone && x.index === s.index)).length;
    const why = lost.filter((x) => !pick.length || at.has(x.bone + '|' + x.index)), n = (q) => why.filter((x) => x.why === q).length, info = [n('outside') && `Se salen de la textura: ${n('outside')}`, n('shared') && `Comparten dibujo con otra: ${n('shared')}`, n('empty') && `Sin pintar: ${n('empty')}`, painted && `Ya pintadas: ${painted}. Su dibujo de ahora se queda donde estaba`].filter(Boolean);
    const ok = await dialog('Buscar sitio en la textura', (close) => h('form', { onsubmit: (e) => { e.preventDefault(); close({ all: true }); } }, h('p', {}, `Piezas: ${items.length}`), h('ul', {}, info.map((x) => h('li', {}, x))), h('p.hint', {}, 'Cada una recibe un hueco libre con una plantilla de colores. Lo que ya está pintado no cambia. Si no caben, la textura crece hacia abajo.'), h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Colocar'))));
    if (!ok) return; const g1 = structuredClone(m.g), r = T.placePieces(m.g, items, k); G.applyOps(g1, r.ops);
    ed.change((s) => { const H = r.height * k, grow = (d) => { const o = new Uint8ClampedArray(s.width * H * 4); o.set(d); return o; }, tall = H !== s.height; if (tall) { if (s.layers) for (const l of s.layers) l.data = grow(l.data); else s.data = grow(s.data); s.height = H; } const one = s.layers ? s.layers[s.active] : s, t = T.templateOn(g1, { width: s.width, height: s.height, data: one.data }, items); one.data = t.data; });
    G.applyOps(m.g, r.ops); m.commit([m.tex.tab]); m.syncTexture(true); m.uv.fit(); m.build(); m.panels();
  }
  /** Modelos, del addon o de Minecraft, que usan esta textura. missing: los que no se pudieron leer. */
  async sharers() {
    const m = this.m, p = m.tex.path, ids = new Set([m.geoId]);
    for (const list of ['clientEntity', 'attachable']) await Promise.all([...(state.index.get(list) ?? [])].map(async ([id]) => { const j = await jsonOf(list, id), d = (j?.['minecraft:client_entity'] ?? j?.['minecraft:attachable'])?.description; if (Object.values(d?.textures ?? {}).includes(p)) for (const g of Object.values(d.geometry ?? {})) if (typeof g === 'string') ids.add(g); }));
    const geos = [], missing = []; for (const id of ids) { if (id === m.geoId) { geos.push(m.g); continue; } const g = await geometry(id); if (g) geos.push({ description: { texture_width: g.tw, texture_height: g.th }, bones: g.bones }); else missing.push(id); }
    return { geos, missing };
  }
  /** Borra lo pintado que ningún modelo usa. */
  async clean() {
    const m = this.m; if (!(await m.painter.ready())) return; const { geos, missing } = await this.sharers(), img = m.img, mask = T.unusedMask(img, geos), n = mask.reduce((a, v) => a + v, 0);
    if (m.isBlock) { toast('Las texturas de bloque pueden usarse en otros sitios. Límpialas a mano con la selección.', 'error'); return; }
    if (missing.length) { toast(`No se pudo leer «${missing[0]}», que usa esta textura. No se limpia nada.`, 'error'); return; }
    if (!n) { toast('No hay nada pintado fuera de las piezas'); return; }
    if (!(await confirmBox('Limpiar lo que no se usa', `Se borrarán ${n} píxeles que ninguna pieza usa. Se han mirado ${geos.length} modelos. Si otra parte del addon usa esa zona, cancela.`, 'Limpiar', true))) return;
    m.tex.ed.each((i) => { for (let k = 0; k < mask.length; k++) if (mask[k]) i.data.fill(0, k * 4, k * 4 + 4); return i; }); m.step([m.tex.tab]); m.syncTexture(true); m.panels();
  }

  // ---------- PBR ----------
  get setPath() { return this.m.tex ? this.m.tex.path + '.texture_set.json' : null; }
  has() { const rp = state.project?.rp; return !!this.setPath && !!rp && !!state.files.get(rp.id)?.files.includes(this.setPath); }
  /** Lee los mapas que nombra el texture_set. */
  async loadPbr() {
    const m = this.m, rp = state.project?.rp; this.pbr = null; if (!this.has()) return; const s = (await jsonAt([rp.id, this.setPath]).catch(() => null))?.['minecraft:texture_set']; if (!s || m.dead) return; const dir = dirOf(m.tex.path);
    const get = async (v) => { if (v === undefined) return null; const one = (c) => ({ width: 1, height: 1, data: new Uint8ClampedArray([...c, 255].slice(0, 4)) }); if (Array.isArray(v)) return one(v); if (typeof v === 'number') return one([v, v, v]); if (/^#[0-9a-f]{6,8}$/i.test(v)) return one(Paint.parseColor(v.length === 9 ? v.slice(3) : v).slice(0, 3)); const f = textureFile(dir + v), t = f && m.docs.tabAt?.(...f); return t?.obj?.img ?? texture(dir + v); };
    const mer = await get(s.metalness_emissive_roughness ?? s.metalness_emissive_roughness_subsurface), normal = await get(s.normal), height = await get(s.heightmap); this.pbr = { mer, normal, height, names: { mer: s.metalness_emissive_roughness ?? s.metalness_emissive_roughness_subsurface, normal: s.normal, height: s.heightmap } };
  }
  /** Aproximación a Vibrant Visuals: metal, brillo propio, rugosidad y relieve con luz de sol y cielo. */
  pbrMat(map) {
    const p = this.pbr ?? {}, img = this.m.img; this.extra?.forEach((t) => t.dispose()); this.extra = []; const tex = (i) => { const t = makeTexture(i); this.extra.push(t); return t; }, o = { map, side: THREE.DoubleSide, alphaTest: 0.05, flatShading: true, metalness: 0, roughness: 0.9 };
    if (p.mer) { const n = p.mer.width * p.mer.height, a = new Uint8ClampedArray(n * 4), e = new Uint8ClampedArray(img.data.length); for (let i = 0; i < n; i++) { a[i * 4 + 1] = p.mer.data[i * 4 + 2]; a[i * 4 + 2] = p.mer.data[i * 4]; a[i * 4 + 3] = 255; } for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) { const i = (y * img.width + x) * 4, k = p.mer.data[(Math.floor((y * p.mer.height) / img.height) * p.mer.width + Math.floor((x * p.mer.width) / img.width)) * 4 + 1] / 255; for (let c = 0; c < 3; c++) e[i + c] = img.data[i + c] * k; e[i + 3] = 255; } Object.assign(o, { metalnessMap: tex({ width: p.mer.width, height: p.mer.height, data: a }), roughness: 1, metalness: 1, emissive: 0xffffff, emissiveMap: tex({ ...img, data: e }) }); o.roughnessMap = o.metalnessMap; }
    if (p.normal || p.height) { const down = this.m.work.data.greenDown === true, n = p.normal ?? T.normalFrom(new Uint8ClampedArray(p.height.width * p.height.height).map((_, i) => p.height.data[i * 4]), p.height.width, p.height.height, { strength: 2 }); o.normalMap = tex(n); o.normalScale = new THREE.Vector2(1, p.normal && down ? 1 : -1); } // en el modelo la v crece hacia abajo
    return new THREE.MeshStandardMaterial(o);
  }
  lights(on) {
    const v = this.m.view; if (!on) { if (this.sun) { v.scene.remove(this.sun); v.scene.environment = null; this.sun = null; this.sky?.dispose(); this.sky = null; } return; } if (this.sun) return;
    this.sun = new THREE.Group(); const s = new THREE.DirectionalLight(0xfff2dd, 2.6); s.position.set(-3, 5, -4); this.sun.add(s); v.scene.add(this.sun);
    const sky = new THREE.Scene(), ball = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p; void main() { p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 p; void main() { float y = normalize(p).y; gl_FragColor = vec4(y > 0. ? mix(vec3(.75, .85, 1.), vec3(.25, .45, .9), y) : mix(vec3(.45, .5, .35), vec3(.16, .18, .1), -y), 1.); }' })); sky.add(ball);
    const gen = new THREE.PMREMGenerator(v.renderer); this.sky = gen.fromScene(sky); v.scene.environment = this.sky.texture; v.scene.environmentIntensity = 1.5; gen.dispose(); ball.geometry.dispose(); ball.material.dispose();
  }
  /** Crea el texture_set y sus mapas a partir del dibujo. */
  async createPbr() {
    const m = this.m, rp = state.project.rp; if (!(await m.painter.ready())) return; if (state.unsaved(rp.id, 'manifest.json')) { toast('Guarda antes los cambios del manifest', 'error'); return; } const block = m.isBlock, manifest = await api('read', rp.id, 'manifest.json').catch(() => null), mj = manifest && tryJsonc(new TextDecoder().decode(manifest.data).replace(/^\uFEFF/, '')), need = mj && !(Array.isArray(mj.capabilities) && mj.capabilities.includes('pbr')), min = mj?.header?.min_engine_version, low = Array.isArray(min) && min.length === 3 && [1, 21, 120].reduce((a, v, i) => a || Math.sign(min[i] - v), 0) < 0;
    const r = await dialog('Crear mapas de brillo y relieve', (close) => {
      const surf = h('select', {}, Object.entries(SURFACE).map(([k, l]) => h('option', { value: k }, l))), kind = h('select', {}, [['normal', 'Normales'], ['heightmap', 'Alturas (solo bloques)'], ['', 'Sin relieve']].map(([v, l]) => h('option', { value: v, selected: v === (block ? 'heightmap' : 'normal') }, l))), power = h('input', { type: 'range', min: 0.25, max: 4, step: 0.25, value: 1, 'aria-label': 'Fuerza del relieve' }), inv = h('input', { type: 'checkbox' }), cap = h('input', { type: 'checkbox', checked: true }), up = h('input', { type: 'checkbox' });
      return h('form', { onsubmit: (e) => { e.preventDefault(); close({ surf: surf.value, kind: kind.value, power: +power.value, inv: inv.checked, cap: need && cap.checked, up: low && up.checked }); } }, h('label.field', {}, 'Superficie de partida', surf), h('label.field', {}, 'Relieve', kind), h('label.field', {}, 'Fuerza del relieve', power), h('label.check', {}, inv, h('span', {}, 'Lo oscuro sobresale')), need && h('label.check', {}, cap, h('span', {}, 'Activar «pbr» en el manifest (sin eso el juego no usa los mapas)')),
        low && h('label.check', {}, up, h('span', {}, `Pedir Minecraft 1.21.120 o superior (ahora ${min.join('.')})`)), low && h('p.hint', {}, 'Microsoft pide esa versión en el manifest para Vibrant Visuals. Si la subes, el pack no se cargará en versiones anteriores.'),
        h('p.hint', {}, 'Son archivos aparte: la textura de siempre no cambia, y sin Vibrant Visuals el juego los ignora.'), h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Crear')));
    });
    if (!r) return; const p = m.tex.path, base = baseOf(p), img = m.img, names = { mer: base + '_mer', relief: r.kind && `${base}_${r.kind}` }, files = [names.mer, names.relief].filter(Boolean), clash = files.find((n) => textureFile(dirOf(p) + n)); if (clash) { toast(`Ya existe «${clash}». Cámbiale el nombre antes.`, 'error'); return; }
    const mer = T.setMer(Paint.newImage(img.width, img.height), T.SURFACES[r.surf]), high = T.heightFrom(img, { invert: r.inv }), relief = r.kind === 'normal' ? await encodePng(T.normalFrom(high, img.width, img.height, { strength: r.power, down: m.work.data.greenDown === true, zone: block ? null : T.zoneMap(m.g, img), wrap: block })) : r.kind ? await encodeGray({ width: img.width, height: img.height, data: high.map((v) => 127.5 + (v - 127.5) * Math.min(1, r.power / 2)) }) : null;
    const put = async (rel, data, t = null) => { const w = await api('write', rp.id, rel, data, t); if (w.exists || w.conflict) throw new Error(`«${rel}» cambió mientras se guardaba`); };
    await grouped('Mapas PBR', async () => { await put(pngOf(dirOf(p) + names.mer), await encodePng(mer)); if (relief) await put(pngOf(dirOf(p) + names.relief), relief); await put(this.setPath, enc.encode(G.pretty(T.textureSet({ color: base, mer: names.mer, ...(r.kind && { [r.kind]: names.relief }) })))); if (r.cap || r.up) await put('manifest.json', enc.encode(rewriteJson(new TextDecoder().decode(manifest.data).replace(/^\uFEFF/, ''), { ...mj, ...(r.up && { header: { ...mj.header, min_engine_version: [1, 21, 120] } }), ...(r.cap && { capabilities: [...(Array.isArray(mj.capabilities) ? mj.capabilities : []), 'pbr'] }) })), manifest.mtime); });
    await refresh(rp.id); for (const n of files) state.index.get('texture')?.set(dirOf(p) + n, [rp.id, pngOf(dirOf(p) + n)]); m.setShade('pbr');
  }
  /** Pone una superficie en la zona elegida, en las piezas elegidas o en todo. */
  async surface(kind) {
    const m = this.m, name = this.pbr?.names.mer; if (typeof name !== 'string' || name.startsWith('#')) { toast('El mapa de brillo de este texture_set no es una imagen', 'error'); return; }
    const f = textureFile(dirOf(m.tex.path) + name), t = f && (await m.docs.open(...f)); if (!t?.obj?.img || t.obj.readOnly) { toast('El mapa de brillo no se pudo abrir', 'error'); return; }
    const ed = t.obj, same = ed.img.width === m.img.width && ed.img.height === m.img.height, zone = m.painter.sel?.check() ?? m.painter.pieceScope()[0]?.[2] ?? null; if (zone && !same) { toast('El mapa de brillo tiene otro tamaño: usa toda la textura o iguala los tamaños', 'error'); return; }
    ed.replace(T.setMer({ width: ed.img.width, height: ed.img.height, data: ed.paper }, T.SURFACES[kind], zone)); m.step([t]); await this.redraw();
  }
  panel() {
    const m = this.m; if (!m.tex || !this.own || m.tex.tab.id !== state.project.rp.id) return null; const on = this.has(), go = (n) => typeof n === 'string' && !n.startsWith('#') && textureFile(dirOf(m.tex.path) + n) && button(`Pintar «${n}»`, () => m.setTexture(dirOf(m.tex.path) + n), { cls: 'small' });
    if (/_(mer|mers|normal|heightmap)$/i.test(m.tex.path) && !on) return null;
    if (on && !this.pbr && !this.busy) { this.busy = true; this.loadPbr().finally(() => { this.busy = false; if (!m.dead && this.pbr) m.panels(); }); }
    return section('pbr', 'Brillo y relieve (PBR)', on ? [h('p.hint', {}, 'Pone la superficie en la zona elegida, en las piezas elegidas o en toda la textura.'), h('div.row.wrap', {}, Object.entries(SURFACE).map(([k, l]) => button(l, () => this.surface(k).catch(fail), { cls: 'small' }))), h('div.row.wrap', {}, m.shade() !== 'pbr' && button('Ver con brillo y relieve', () => m.setShade('pbr'), { ic: 'eye', cls: 'small' }), go(this.pbr?.names.mer), go(this.pbr?.names.normal), go(this.pbr?.names.height)), this.pbr?.normal && h('label.check', { title: 'La documentación oficial no dice hacia dónde apunta el verde. Compruébalo en el juego' }, h('input', { type: 'checkbox', checked: m.work.data.greenDown === true, onchange: (e) => { m.work.data.greenDown = e.target.checked; m.work.save(); m.build(); } }), h('span', {}, 'El verde de las normales apunta hacia abajo')), h('p.hint', {}, 'La vista es aproximada: la definitiva es Vibrant Visuals en el juego.')]
      : [h('p.hint', {}, 'Metal, brillo propio, rugosidad y relieve para Vibrant Visuals.'), button('Crear mapas…', () => this.createPbr().catch(fail), { ic: 'plus', cls: 'small' })], false);
  }
  dispose() { this.maps.forEach((t) => t.dispose()); this.extra?.forEach((t) => t.dispose()); this.lights(false); }
}
