/** Modelado: cortar cubos, nombres en lote, dibujos con grosor y revisión en vivo. */
import { OPS as ALL, boneOf, cubesOf, cubeCorners, worldOf, toFaceUv, faceUv, faceDims, bounds, applyM, vec, round, center } from './geo.js';
import { compileMolang, MolangContext } from './molang.js';

const bad = (m) => { throw new Error(m); };
const rv = (a) => a.map((x) => round(x));
const AX = { x: 0, y: 1, z: 2 };

// ---------- Cortar ----------
/** Dirección del dibujo en cada cara: [eje horizontal, sentido, eje vertical, sentido]. Sentido 1: el dibujo avanza hacia el lado mayor. */
const DIR = { north: [0, 1, 1, -1], south: [0, -1, 1, -1], east: [2, -1, 1, -1], west: [2, 1, 1, -1], up: [0, -1, 2, 1], down: [0, -1, 2, -1] };
/** Parte de una cara: h y v van de 0 a 1 sobre la cara, sin contar su giro. */
function part(q, face, h, v) {
  const flip = face === 'up' || face === 'down', a = q.uv, s = q.uv_size, r = flip ? [a[0] + s[0], a[1] + s[1], a[0], a[1]] : [a[0], a[1], a[0] + s[0], a[1] + s[1]];
  let p = [h[0], v[0]], z = [h[1], v[1]];
  for (let k = 0; k < (((+q.uv_rotation || 0) / 90) & 3); k++) { p = [p[1], 1 - p[0]]; z = [z[1], 1 - z[0]]; }
  const lo = [Math.min(p[0], z[0]), Math.min(p[1], z[1])], hi = [Math.max(p[0], z[0]), Math.max(p[1], z[1])], at = (i, t) => r[i] + (r[i + 2] - r[i]) * t;
  const n = [at(0, lo[0]), at(1, lo[1]), at(0, hi[0]), at(1, hi[1])];
  if (flip) { q.uv = [n[2], n[3]]; q.uv_size = [n[0] - n[2], n[1] - n[3]]; } else { q.uv = [n[0], n[1]]; q.uv_size = [n[2] - n[0], n[3] - n[1]]; }
  q.uv = q.uv.map((x) => round(x, 6)); q.uv_size = q.uv_size.map((x) => round(x, 6));
}
/** Trozo de un cubo entre a y b (0 a 1) de uno de sus ejes, con su dibujo en el mismo sitio. */
function slice(c, ax, a, b) {
  const n = structuredClone(c), size = vec(c.size), o = vec(c.origin);
  o[ax] += size[ax] * a; size[ax] *= b - a;
  n.origin = rv(o); n.size = rv(size);
  for (const [f, q] of Object.entries(n.uv)) {
    if (!Array.isArray(q?.uv) || !DIR[f]) continue;
    q.uv_size ??= faceDims(vec(c.size), f);
    const [hx, hs, vx, vs] = DIR[f], cut = (axis, s) => (axis !== ax ? [0, 1] : s > 0 ? [a, b] : [1 - b, 1 - a]);
    part(q, f, cut(hx, hs), cut(vx, vs));
  }
  return n;
}
const OPS = {
  /** Corta un cubo por un punto de su eje (at, en unidades del modelo) o en partes iguales (parts). */
  cut(g, o) {
    const b = boneOf(g, o.bone) ?? bad(`No existe el hueso «${o.bone}»`), c = cubesOf(b)[o.index] ?? bad(`«${o.bone}» no tiene el cubo ${o.index}`), ax = AX[o.axis ?? 'y'] ?? bad('Usa axis x, y o z');
    if (c.rotation && !c.pivot) c.pivot = rv(center(c));
    toFaceUv(c, b);
    if (+c.inflate) { const k = +c.inflate; c.origin = rv(vec(c.origin).map((x) => x - k)); c.size = rv(vec(c.size).map((x) => x + 2 * k)); delete c.inflate; }
    const from = vec(c.origin)[ax], size = vec(c.size)[ax], n = Math.round(+o.parts || 0);
    const marks = n >= 2 && n <= 64 ? Array.from({ length: n - 1 }, (_, i) => (i + 1) / n) : [].concat(o.at ?? from + size / 2).map((x) => (Number.isFinite(+x) ? (x - from) / size : bad('«at» debe ser un número'))).sort((x, y) => x - y);
    if (!(size > 0) || marks.some((x) => !(x > 1e-6 && x < 1 - 1e-6))) bad('El corte tiene que quedar dentro del cubo');
    const all = [0, ...new Set(marks), 1], out = all.slice(1).map((x, i) => slice(c, ax, all[i], x));
    b.cubes.splice(o.index, 1, ...out);
    return `${out.length} trozos en ${b.name}`;
  },
  /** Cambia un texto por otro en los nombres de huesos y localizadores. */
  rename_all(g, o) {
    const map = renamesOf(g, o), n = Object.keys(map.bones).length + map.locators.length;
    if (!n) bad('Ningún nombre contiene ese texto');
    for (const b of g.bones) { const to = map.bones[b.name], up = b.parent && Object.keys(map.bones).find((k) => k.toLowerCase() === b.parent.toLowerCase()); if (up) b.parent = map.bones[up]; if (to) b.name = to; }
    for (const [bone, from, to] of map.locators) { const b = boneOf(g, map.bones[bone] ?? bone); b.locators = Object.fromEntries(Object.entries(b.locators).map(([k, v]) => [k === from ? to : k, v])); }
    return `${n} nombres cambiados`;
  },
  /** Dibujo con un píxel de grosor (texture_meshes). Sin índice añade uno; con remove lo quita. */
  texture_mesh(g, o) {
    const b = boneOf(g, o.bone) ?? bad(`No existe el hueso «${o.bone}»`), l = Array.isArray(b.texture_meshes) ? b.texture_meshes : [];
    if (o.remove) { if (!l[o.index]) bad('Ese dibujo no existe'); l.splice(o.index, 1); if (!l.length) delete b.texture_meshes; return; }
    const q = o.index === undefined ? { texture: 'default', position: rv(vec(b.pivot)), local_pivot: [8, 0.5, 8], rotation: [0, 0, 0], scale: [1, 1, 1] } : l[o.index] ?? bad('Ese dibujo no existe');
    if (o.texture !== undefined) { if (!/^[\w.-]+$/.test(o.texture)) bad('«texture» es el nombre corto que da la entidad, como default'); q.texture = o.texture; }
    for (const k of ['position', 'local_pivot', 'rotation', 'scale']) if (o[k] !== undefined) q[k] = rv(vec(typeof o[k] === 'number' ? [o[k], o[k], o[k]] : o[k], k === 'scale' ? [1, 1, 1] : undefined));
    if (o.index === undefined) (b.texture_meshes ??= []).push(q);
  },
};
Object.assign(ALL, OPS); // quedan disponibles con las demás en applyOps

/** Qué nombres cambiarían, sin cambiarlos: { bones: {antes: después}, locators: [[hueso, antes, después]] } */
export function renamesOf(g, { find, to = '', prefix = '', suffix = '', what = 'all', bones } = {}) {
  const only = bones && new Set(bones.map((x) => x.toLowerCase())), q = String(find ?? ''), esc = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), swap = (n) => prefix + (q ? n.replace(new RegExp(esc, 'gi'), () => to) : n) + suffix;
  if (!q && !prefix && !suffix) bad('Escribe qué texto hay que buscar, o algo que añadir');
  const out = { bones: {}, locators: [] }, ok = (n) => /^[\w .:-]{1,80}$/.test(n) || bad(`«${n}» no vale como nombre`), hit = (n) => (!q || n.toLowerCase().includes(q.toLowerCase())) && swap(n) !== n;
  for (const b of g.bones) {
    if (only && !only.has(b.name.toLowerCase())) continue;
    if (what !== 'locators' && hit(b.name) && ok(swap(b.name))) out.bones[b.name] = swap(b.name);
    if (what !== 'bones') for (const k of Object.keys(b.locators ?? {})) if (hit(k) && ok(swap(k))) out.locators.push([b.name, k, swap(k)]);
  }
  const all = g.bones.map((b) => (out.bones[b.name] ?? b.name).toLowerCase()), twice = all.find((n, i) => all.indexOf(n) !== i);
  if (twice) bad(`Habría dos huesos llamados «${twice}»`);
  return out;
}

// ---------- Imagen a modelo ----------
/**
 * Cubos con el grosor pedido a partir de una imagen: junta los píxeles visibles en rectángulos y cada cara mira a su trozo de dibujo.
 * scale: unidades por píxel. at: dónde queda el centro de abajo.
 */
export function extrude(img, { depth = 1, scale = 1, at = [0, 0, 0], alpha = 25, max = 2048 } = {}) {
  const { width: w, height: h, data } = img;
  if (!(depth > 0) || !(scale > 0)) bad('El grosor y la escala deben ser mayores que cero');
  if (w > 256 || h > 256) bad('La imagen puede medir hasta 256 × 256 píxeles');
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > alpha, used = new Uint8Array(w * h), free = (x, y) => on(x, y) && !used[y * w + x], out = [];
  // Se prueba a crecer primero a lo ancho y primero a lo alto, y se queda el rectángulo mayor
  const grow = (x, y, wide) => {
    let a = 1, b = 1; const col = (k, n) => { for (let j = 0; j < n; j++) if (!free(x + k, y + j)) return false; return true; }, row = (k, n) => { for (let i = 0; i < n; i++) if (!free(x + i, y + k)) return false; return true; };
    if (wide) { while (free(x + a, y)) a++; while (row(b, a)) b++; } else { while (free(x, y + b)) b++; while (col(a, b)) a++; }
    return [a, b];
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!free(x, y)) continue;
    const p = grow(x, y, true), q = grow(x, y, false), [a, b] = p[0] * p[1] >= q[0] * q[1] ? p : q;
    for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) used[(y + j) * w + x + i] = 1;
    const any = (n, f) => { for (let i = 0; i < n; i++) if (!f(i)) return true; return false; }, uv = { north: { uv: [x, y], uv_size: [a, b] }, south: { uv: [x + a, y], uv_size: [-a, b] } };
    // El norte enseña el dibujo del derecho: su lado izquierdo es el de menor X
    if (any(b, (i) => on(x - 1, y + i))) uv.west = { uv: [x, y], uv_size: [1, b] };
    if (any(b, (i) => on(x + a, y + i))) uv.east = { uv: [x + a - 1, y], uv_size: [1, b] };
    if (any(a, (i) => on(x + i, y - 1))) uv.up = { uv: [x, y], uv_size: [a, 1] };
    if (any(a, (i) => on(x + i, y + b))) uv.down = { uv: [x, y + b - 1], uv_size: [a, 1] };
    out.push({ origin: rv([at[0] + (x - w / 2) * scale, at[1] + (h - y - b) * scale, at[2] - depth / 2]), size: rv([a * scale, b * scale, depth]), uv });
    if (out.length > max) bad(`Harían falta más de ${max} cubos. Usa una imagen más pequeña o con menos bordes sueltos`);
  }
  if (!out.length) bad('La imagen no tiene píxeles visibles');
  return out;
}

// ---------- Revisión en vivo ----------
const PLAYER = new Set(['root', 'waist', 'body', 'head', 'hat', 'rightarm', 'leftarm', 'rightleg', 'leftleg', 'rightitem', 'leftitem', 'cape', 'jacket', 'rightsleeve', 'leftsleeve', 'rightpants', 'leftpants']);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (a) => { const n = Math.hypot(...a); return n > 1e-6 ? a.map((x) => x / n) : null; };
/** Esquinas de cada cara, en orden, dentro de cubeCorners (bit 0 = X, bit 1 = Y, bit 2 = Z). */
const FACE = { west: [0, 2, 6, 4], east: [1, 3, 7, 5], down: [0, 1, 5, 4], up: [2, 3, 7, 6], north: [0, 1, 3, 2], south: [4, 5, 7, 6] };
/** ¿Se pisan dos cuadriláteros del mismo plano? Devuelve cuánto entra uno en otro. */
function overlap(a, b, n) {
  let least = Infinity;
  for (const p of [a, b]) for (let i = 0; i < 4; i++) {
    const e = unit(cross(n, sub(p[(i + 1) % 4], p[i]))); if (!e) return 0;
    const A = a.map((v) => dot(v, e)), B = b.map((v) => dot(v, e)), d = Math.min(Math.max(...A), Math.max(...B)) - Math.max(Math.min(...A), Math.min(...B));
    if (d <= 0) return 0; if (d < least) least = d;
  }
  return least;
}
const inQuad = (p, q, n) => { let s = 0; for (let i = 0; i < 4; i++) { const d = dot(cross(sub(q[(i + 1) % 4], q[i]), sub(p, q[i])), n); if (Math.abs(d) < 1e-6) continue; if (s && Math.sign(d) !== s) return false; s = Math.sign(d); } return true; };
/** ¿Está el punto dentro de la pieza? Vale para piezas giradas. */
const within = (p, x) => { for (let i = 0; i < 3; i++) if (p[i] <= x.min[i] || p[i] >= x.max[i]) return false; return x.axes.every((e) => { const l = dot(e, e), d = dot(sub(p, x.at0), e); return l > 0 && d > 1e-4 * l && d < l * 0.9999; }); };
/** Lo que se pisa, ¿queda tapado del todo por otras piezas? Entonces no se ve parpadear. */
function buried(a, b, boxes) {
  let any = false; const side = a.side || b.side;
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
    const u = 0.04 + i * 0.23, v = 0.04 + j * 0.23, q = b.area < a.area ? b.p : a.p, p = [0, 1, 2].map((k) => q[0][k] + (q[1][k] - q[0][k]) * u + (q[3][k] - q[0][k]) * v);
    if (!inQuad(p, a.p, a.n) || !inQuad(p, b.p, b.n)) continue;
    any = true;
    for (const s of side ? [side] : [-1, 1]) { const o = p.map((x, k) => x + a.n[k] * s * 0.02); if (!boxes.some((x) => within(o, x))) return false; }
  }
  return any;
}
/**
 * Avisos con la pieza a la que se refieren: [{ kind, level, text, items: [{bone, index}] }].
 * kind: flicker, uv, size, bind, density, loose. img es la textura, si se conoce.
 */
export function inspect(g, { block = false, img = null, limit = 40, bindAny = false } = {}) {
  const out = [], world = worldOf(g), d = g.description, W = +d.texture_width || 64, H = +d.texture_height || 64, faces = new Map(), boxes = [], dens = [], bones = new Map(g.bones.map((b) => [b, world(b)]));
  const say = (kind, level, text, items) => out.push({ kind, level, text, items: items.slice(0, limit) });
  const empty = [];
  let shown = 0;
  for (const b of g.bones) {
    if (b.neverRender) continue;
    const w = bones.get(b), put = (v) => (w ? applyM(w.m, v).map((x, i) => x + w.t[i]) : v);
    cubesOf(b).forEach((c, index) => {
      if (!c || !Array.isArray(c.size)) return;
      shown++;
      const s = vec(c.size), q = faceUv(c, s, c.mirror ?? b.mirror ?? false), at = { bone: b.name, index }, pts = cubeCorners(c).map(put), thin = s.map((x) => x + 2 * (+c.inflate || 0) < 1e-6);
      boxes.push({ at, min: [0, 1, 2].map((i) => Math.min(...pts.map((p) => p[i]))), max: [0, 1, 2].map((i) => Math.max(...pts.map((p) => p[i]))), at0: pts[0], axes: [1, 2, 4].map((k) => sub(pts[k], pts[0])) });
      let zero = false;
      for (const [f, i] of Object.entries(FACE)) {
        const ax = f === 'west' || f === 'east' ? 0 : f === 'up' || f === 'down' ? 1 : 2, [fw, fh] = faceDims(s, f), r = q[f]?.r;
        if (fw < 1e-6 || fh < 1e-6) continue; // canto de una lámina: no tiene superficie
        if (!r) continue;
        const uw = Math.abs(r[2] - r[0]), uh = Math.abs(r[3] - r[1]);
        if (!uw || !uh) { zero = true; continue; }
        if (fw >= 1 && fh >= 1) { const turned = (q[f].rot / 90) & 1, kx = (img?.width ?? W) / W, ky = (img?.height ?? H) / H; dens.push({ at, f, x: (uw * kx) / (turned ? fh : fw), y: (uh * ky) / (turned ? fw : fh) }); }
        const p = i.map((k) => pts[k]), n = unit(cross(sub(p[1], p[0]), sub(p[3], p[0])));
        if (!n) continue;
        // Las dos caras de una lámina ocupan el mismo sitio, pero son la misma pieza
        const sg = n.findIndex((x) => Math.abs(x) > 1e-4), k = n[sg] < 0 ? n.map((x) => -x) : n, out2 = thin[ax] ? 0 : Math.sign(dot(n, sub(p[0], boxCenter(pts)))) * (n[sg] < 0 ? -1 : 1);
        const key = [...k.map((x) => Math.round(x * 500)), Math.round(dot(k, p[0]) * 200)].join();
        (faces.get(key) ?? faces.set(key, []).get(key)).push({ at, p, n: k, side: out2, id: boxes.length, area: fw * fh });
      }
      if (zero) empty.push(at);
    });
  }
  // Parpadeo: caras del mismo plano que miran al mismo lado y se pisan
  const flick = new Map(); let tries = 0, looks = 0;
  for (const l of faces.values()) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length && tries < 400000; j++) { const a = l[i], b = l[j]; if (a.id === b.id || (a.side && b.side && a.side !== b.side)) continue; tries++; if (flick.has(a.id) && flick.has(b.id)) continue; if (overlap(a.p, b.p, a.n) > 0.02 && (looks++ > 4000 || !buried(a, b, boxes))) for (const x of [a, b]) flick.set(x.id, x.at); }
  if (flick.size) say('flicker', 'warn', `${flick.size} cubos tienen caras en el mismo sitio que otras: pueden parpadear. Separa o infla uno de ellos 0,05.`, [...flick.values()]);
  if (empty.length) say('uv', 'warn', `${empty.length} cubos tienen alguna cara sin tamaño en la textura: esa cara no se verá.`, empty);
  // Densidad: lo normal es la mitad de las caras; lo que se sale cuatro veces se nota
  if (dens.length > 3) {
    const mid = dens.map((q) => Math.sqrt(q.x * q.y)).sort((a, b) => a - b)[dens.length >> 1], odd = new Map();
    for (const q of dens) { const k = Math.sqrt(q.x * q.y) / mid, r = Math.max(q.x, q.y) / Math.min(q.x, q.y); if (k > 4 || k < 0.25 || r > 4) odd.set(q.at.bone + '\n' + q.at.index, q.at); }
    if (odd.size) say('density', 'info', `${odd.size} cubos tienen la textura mucho más estirada o más fina que el resto.`, [...odd.values()]);
  }
  // Piezas sueltas: grupos de cubos que no tocan al grupo mayor
  if (boxes.length > 1 && boxes.length <= 6000) {
    const up = boxes.map((_, i) => i), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, order = boxes.map((_, i) => i).sort((a, b) => boxes[a].min[0] - boxes[b].min[0]), e = 0.1; let live = [];
    for (const i of order) { const a = boxes[i]; live = live.filter((j) => boxes[j].max[0] + e >= a.min[0]); for (const j of live) { const b = boxes[j]; if (b.min[1] - e <= a.max[1] && b.max[1] + e >= a.min[1] && b.min[2] - e <= a.max[2] && b.max[2] + e >= a.min[2]) up[root(i)] = root(j); } live.push(i); }
    const groups = [...Map.groupBy(boxes.keys(), root).values()].sort((a, b) => b.length - a.length);
    if (groups.length > 1) say('loose', 'info', groups.length === 2 ? 'Hay un grupo de piezas que no toca al resto del modelo.' : `Hay ${groups.length - 1} grupos de piezas que no tocan al resto del modelo.`, groups.slice(1).flat().map((i) => boxes[i].at));
  }
  // Tamaño
  const b = bounds(g);
  if (block && b && (b.size.some((x) => x > 30.01) || b.min.some((x) => x < -30) || b.max.some((x) => x > 30))) say('size', 'error', 'Un bloque no puede medir más de 30 unidades por lado ni salir más de 30 del centro.', boxes.filter((x) => x.min.some((v) => v < -30) || x.max.some((v) => v > 30)).map((x) => x.at));
  if (!block && b && Number.isFinite(+d.visible_bounds_width) && Number.isFinite(+d.visible_bounds_height)) { const o = vec(d.visible_bounds_offset), w = (+d.visible_bounds_width || 0) * 8, h = +d.visible_bounds_height * 8; if ([0, 2].some((i) => Math.abs(b.min[i] - o[i] * 16) > w + 0.5 || Math.abs(b.max[i] - o[i] * 16) > w + 0.5) || b.max[1] > o[1] * 16 + h + 0.5 || b.min[1] < o[1] * 16 - h - 0.5) say('size', 'info', 'El modelo sale de sus límites visibles: puede desaparecer al mirarlo desde un lado.', []); }
  if (shown > 1500) say('size', 'info', `${shown} cubos: en un móvil puede ir lento si hay varios a la vez.`, []);
  // Unión a la mano
  for (const x of g.bones) if (typeof x.binding === 'string' && x.binding) { const why = bindingError(x.binding, bindAny); if (why) say('bind', 'warn', `Hueso «${x.name}»: ${why}`, [{ bone: x.name }]); }
  return out;
}
const boxCenter = (p) => [0, 1, 2].map((i) => p.reduce((a, v) => a + v[i], 0) / p.length);
/** null si la unión lleva a un hueso del jugador en alguna ranura. */
export function bindingError(text, any = false) {
  const slots = { main_hand: 'rightitem', off_hand: 'leftitem', head: 'head', chest: 'body', legs: 'waist', feet: 'waist' };
  if ((text.match(/\(/g) ?? []).length !== (text.match(/\)/g) ?? []).length || (text.match(/'/g) ?? []).length % 2) return 'la expresión de unión tiene un paréntesis o una comilla sin cerrar.';
  let f; try { f = compileMolang(text); } catch (e) { return 'la expresión de unión no se entiende: ' + e.message; }
  const got = new Set();
  for (const slot of Object.keys(slots)) { const c = new MolangContext({ item_slot_to_bone_name: (s) => slots[s] ?? '' }); c.vars = new Map([['context.item_slot', slot]]); try { got.add(String(f(c)).toLowerCase()); } catch { /* ranura sin respuesta */ } }
  const names = [...got].filter((n) => n && n !== '0' && n !== 'undefined');
  if (!names.length) return 'la expresión de unión no da ningún hueso.';
  return any || names.some((n) => PLAYER.has(n)) ? null : `la unión lleva a «${names[0]}», que no es un hueso del jugador.`;
}
