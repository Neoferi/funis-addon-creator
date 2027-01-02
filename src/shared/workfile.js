/**
 * Archivo de trabajo de un modelo: grupos de selección, piezas bloqueadas, colores, cámaras, imágenes de referencia y curvas.
 * Va en funis_work/ dentro del resource pack, para que viaje con el proyecto, y nunca se exporta con el addon.
 */
import { boneOf, cubesOf } from './geo.js';

export const WORK = 'funis_work/';
export const workPath = (id) => `${WORK}${String(id).replace(/^geometry\./, '').replace(/[^\w.-]/g, '_').toLowerCase()}.json`;
export const emptyWork = () => ({ version: 1, groups: [], locked: [], colors: {}, refs: [], cameras: [], curves: {}, marks: {}, poles: {}, over: [], greenDown: false, hidden: [], quietUv: false });
const list = (x) => (Array.isArray(x) ? x : []), name = (x) => String(x ?? '').slice(0, 60), n3 = (x) => (Array.isArray(x) && x.length === 3 && x.every(Number.isFinite) ? x : null);
/** Firma de un cubo: así se le reconoce aunque cambie de número. */
export const signOf = (c) => [...(c?.origin ?? []), ...(c?.size ?? [])].join();

/** Lee el archivo sin fiarse de él: lo que no se entiende se descarta. */
export function readWork(json) {
  const w = emptyWork(); if (!json || typeof json !== 'object') return w;
  w.groups = list(json.groups).filter((g) => g && typeof g === 'object').slice(0, 200).map((g) => ({ name: name(g.name), items: list(g.items).filter((x) => typeof x?.bone === 'string').slice(0, 5000).map((x) => ({ bone: x.bone, ...(Number.isInteger(x.index) ? { index: x.index, sign: String(x.sign ?? '') } : {}) })) }));
  w.locked = list(json.locked).filter((x) => typeof x === 'string').slice(0, 2000);
  w.colors = Object.fromEntries(Object.entries(json.colors ?? {}).filter(([, v]) => /^#[0-9a-f]{6}$/i.test(v)).slice(0, 2000));
  w.refs = list(json.refs).filter((r) => typeof r?.file === 'string' && /^funis_work\/[\w.-]+\.png$/.test(r.file)).slice(0, 24).map((r) => ({ file: r.file, name: name(r.name), view: ['front', 'back', 'left', 'right', 'side', 'top'].includes(r.view) ? r.view : 'front', size: +r.size > 0 ? +r.size : 32, x: +r.x || 0, y: +r.y || 0, opacity: Math.min(1, Math.max(0.05, +r.opacity || 0.5)), hidden: r.hidden === true }));
  w.cameras = list(json.cameras).filter((c) => n3(c?.position) && n3(c?.target)).slice(0, 24).map((c) => ({ name: name(c.name), position: c.position, target: c.target }));
  const dict = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  w.curves = Object.fromEntries(Object.entries(dict(json.curves)).filter(([, l]) => Array.isArray(l)).slice(0, 2000));
  w.marks = Object.fromEntries(Object.entries(dict(json.marks)).slice(0, 2000).map(([k, l]) => [k, list(l).filter((m) => +m?.t >= 0).slice(0, 200).map((m) => ({ t: +m.t, name: name(m.name) }))]).filter(([, l]) => l.length));
  w.over = list(json.over).filter((o) => typeof o?.path === 'string' && /^textures\//i.test(o.path) && !/\.\./.test(o.path)).slice(0, 16).map((o) => ({ path: o.path, on: o.on !== false, how: ['cut', 'blend', 'glow', 'add'].includes(o.how) ? o.how : 'cut' })); w.greenDown = json.greenDown === true;
  w.poles = Object.fromEntries(Object.entries(dict(json.poles)).filter(([, v]) => n3(v)).slice(0, 500));
  w.hidden = list(json.hidden).filter((x) => typeof x?.bone === 'string').slice(0, 20000).map((x) => ({ bone: x.bone, ...(Number.isInteger(x.index) ? { index: x.index, sign: String(x.sign ?? '') } : {}), ...(x.only === true ? { only: true } : {}) })); w.quietUv = json.quietUv === true;
  return w;
}
export const isEmpty = (w) => !w.groups.length && !w.locked.length && !Object.keys(w.colors).length && !w.refs.length && !w.cameras.length && !Object.keys(w.curves).length && !Object.keys(w.marks).length && !Object.keys(w.poles).length && !w.over.length && !w.greenDown && !w.hidden?.length && !w.quietUv;
export const printWork = (w) => JSON.stringify(w, null, '\t') + '\n';

export const itemsOf = (g, sel) => sel.map((s) => (s.index == null ? { bone: s.bone } : { bone: s.bone, index: s.index, sign: signOf(cubesOf(boneOf(g, s.bone))[s.index]) }));
/** Piezas de un grupo que siguen existiendo. Un cubo que cambió de número se busca por su firma; si no aparece, se usa su número. */
export function piecesOf(g, group) {
  const out = [];
  for (const x of group.items) { const b = boneOf(g, x.bone); if (!b) continue; if (x.index === undefined) { out.push({ bone: b.name, index: null }); continue; } const l = cubesOf(b), same = x.sign && signOf(l[x.index]) !== x.sign ? l.findIndex((c) => signOf(c) === x.sign) : -1, i = same >= 0 ? same : x.index; if (l[i]) out.push({ bone: b.name, index: i }); }
  return out;
}
/** Al cambiar nombres de huesos, el archivo de trabajo los sigue. map: { antes: después } */
export function renameWork(w, map) {
  const to = (n) => map[n] ?? n;
  for (const g of w.groups) for (const x of g.items) x.bone = to(x.bone);
  for (const l of Object.values(w.curves)) for (const s of l) s.bone = to(s.bone);
  w.poles = Object.fromEntries(Object.entries(w.poles).map(([k, v]) => [to(k), v]));
  for (const x of w.hidden ?? []) x.bone = to(x.bone);
  w.locked = w.locked.map(to); w.colors = Object.fromEntries(Object.entries(w.colors).map(([k, v]) => [to(k), v]));
}
