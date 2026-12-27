/**
 * Fallos que solo se ven mirando varios archivos a la vez: tablas de botín y features que se llaman
 * en círculo, y controladores que piden a una entidad algo que no tiene.
 */
import { tryJsonc } from './jsonc.js';
import { pairs } from './controllers.js';

const USED = { BP: /^(loot_tables|features|feature_rules)\/.+\.json$/i, RP: /^(entity|attachables|render_controllers|animation_controllers)\/.+\.json$/i };
/** Archivos que hace falta leer. */
export const chained = (kind, rel) => !!USED[kind]?.test(rel);

const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const lineOf = (text, s) => { const i = text.indexOf('"' + s + '"'); return i < 0 ? 1 : text.slice(0, i).split('\n').length; };
const low = (o) => new Set(Object.keys(obj(o)).map((k) => k.toLowerCase()));

/** Tablas a las que lleva una tabla de botín, también desde grupos anidados. */
export function lootLinks(j) {
  const out = [], pools = (l) => { for (const p of Array.isArray(l) ? l : []) for (const e of Array.isArray(p?.entries) ? p.entries : []) { if (e?.type === 'loot_table' && typeof e.name === 'string') out.push(e.name); pools(e?.pools); } };
  pools(j?.pools);
  return out;
}
/** El juego admite el nombre con o sin «.json». */
const full = (n) => n.toLowerCase().replace(/(\.json)?$/, '.json');
/** Features que coloca otra feature. */
export function featureLinks(j) {
  const out = [], go = (o, k) => {
    if (typeof o === 'string') { if (/^(places_feature|feature_to_snap|vegetation_feature|features)$/.test(k) && o.includes(':')) out.push(o); } else if (Array.isArray(o)) o.forEach((x) => go(x, k)); else if (o && typeof o === 'object') for (const [a, b] of Object.entries(o)) go(b, a);
  };
  go(j, '');
  return out;
}
/** Primer círculo que pasa por cada grupo de nombres. links: Map(nombre -> nombres) */
export function cycles(links) {
  const state = new Map(), out = [];
  for (const start of links.keys()) {
    if (state.has(start)) continue;
    // Con pila propia: una cadena muy larga no puede agotar la del programa
    const path = [start], iters = [links.get(start)[Symbol.iterator]()];
    state.set(start, 1);
    while (path.length) {
      const n = iters.at(-1).next();
      if (n.done) { state.set(path.pop(), 2); iters.pop(); continue; }
      const to = n.value;
      if (!links.has(to)) continue;
      if (state.get(to) === 1) out.push(path.slice(path.indexOf(to))); else if (!state.has(to)) { state.set(to, 1); path.push(to); iters.push(links.get(to)[Symbol.iterator]()); }
    }
  }
  return out;
}

/** Nombres cortos que usa un render controller: { geometry, texture, material } */
function shortNames(def) {
  const out = { geometry: new Set(), texture: new Set(), material: new Set() }, text = JSON.stringify([def.geometry, def.textures, def.materials, def.arrays]) ?? '';
  for (const m of text.matchAll(/\b(geometry|texture|material)\.(\w+)/gi)) out[m[1].toLowerCase()].add(m[2].toLowerCase());
  return out;
}

/**
 * @param {{id:string, kind:'BP'|'RP', rel:string, text:string}[]} files
 * @returns {{ problems: {id,rel,line,severity,message}[], missing: {id,rel,line,list,name}[] }} missing: lo que solo existe si es del juego
 */
export function checkChains(files) {
  const problems = [], missing = [], docs = files.map((f) => ({ ...f, j: tryJsonc(f.text.replace(/^\uFEFF/, '')) })).filter((f) => f.j && typeof f.j === 'object');
  const add = (f, name, message, severity = 'warning') => problems.push({ id: f.id, rel: f.rel, line: lineOf(f.text, name), severity, message });
  const of = (kind, top) => docs.filter((d) => d.kind === kind && d.rel.toLowerCase().startsWith(top + '/'));
  const round = (l) => l.concat(l[0]).join(' → ');

  { // Tablas de botín
    const own = new Map(of('BP', 'loot_tables').map((f) => [f.rel.toLowerCase(), f])), links = new Map([...own].map(([k, f]) => [k, lootLinks(f.j).map(full)]));
    for (const [k, f] of own) for (const n of new Set(lootLinks(f.j))) if (!own.has(full(n)) && links.has(k)) missing.push({ id: f.id, rel: f.rel, line: lineOf(f.text, n), list: 'lootTable', name: full(n) });
    for (const c of cycles(links)) { const f = own.get(c[0]), next = c[1] ?? c[0]; add(f, lootLinks(f.j).find((n) => full(n) === next) ?? '', `Estas tablas de botín se llaman en círculo: ${round(c)}`, 'error'); }
  }
  { // Features
    const own = new Map();
    for (const f of of('BP', 'features')) { const id = Object.values(f.j).find((v) => typeof v?.description?.identifier === 'string')?.description.identifier; if (id) own.set(id, f); }
    for (const c of cycles(new Map([...own].map(([k, f]) => [k, featureLinks(f.j)])))) add(own.get(c[0]), c[1] ?? c[0], `Estas features se colocan en círculo: ${round(c)}`, 'error');
    for (const [k, f] of own) for (const n of new Set(featureLinks(f.j))) if (!own.has(n) && !n.startsWith('minecraft:')) add(f, n, `«${k}» coloca «${n}», que no existe en el addon.`);
    const named = (f, id) => { const want = id.split(':').pop().split('/').pop(), file = f.rel.split('/').pop().replace(/\.json$/i, ''); if (want.toLowerCase() !== file.toLowerCase()) add(f, id, `El juego exige que el archivo se llame igual que su identificador: «${want}.json».`); };
    for (const [k, f] of own) named(f, k);
    for (const f of of('BP', 'feature_rules')) { const id = f.j['minecraft:feature_rules']?.description?.identifier; if (typeof id === 'string') named(f, id); }
  }
  { // Entidades y objetos en la mano con sus controladores
    const render = new Map(), anim = new Map();
    for (const f of of('RP', 'render_controllers')) for (const [k, d] of Object.entries(obj(f.j.render_controllers))) render.set(k.toLowerCase(), obj(d));
    for (const f of of('RP', 'animation_controllers')) for (const [k, d] of Object.entries(obj(f.j.animation_controllers))) anim.set(k.toLowerCase(), obj(d));
    for (const f of [...of('RP', 'entity'), ...of('RP', 'attachables')]) {
      const d = obj((f.j['minecraft:client_entity'] ?? f.j['minecraft:attachable'])?.description), have = { geometry: low(d.geometry), texture: low(d.textures), material: low(d.materials) }, KEY = { geometry: 'geometry', texture: 'textures', material: 'materials' };
      for (const [name] of pairs(d.render_controllers)) {
        const c = render.get(name.toLowerCase());
        if (!c) continue; // es del juego o falta: de eso avisa la revisión de nombres
        for (const [what, names] of Object.entries(shortNames(c))) for (const n of names) if (!have[what].has(n)) add(f, name, `«${name}» usa «${what}.${n}» y aquí no está en «${KEY[what]}»: no se verá bien.`);
      }
      const animations = low(d.animations), effects = low(d.particle_effects), sounds = low(d.sound_effects);
      for (const l of Array.isArray(d.animation_controllers) ? d.animation_controllers : []) if (l && typeof l === 'object') for (const k of Object.keys(l)) animations.add(k.toLowerCase());
      const ids = [...Object.values(obj(d.animations)), ...pairs(d.animation_controllers).map(([k, v]) => v ?? k)].filter((x) => typeof x === 'string');
      for (const id of new Set(ids)) for (const [state, s] of Object.entries(obj(anim.get(id.toLowerCase())?.states))) {
        for (const [n] of pairs(s?.animations)) if (!animations.has(n.toLowerCase())) add(f, id, `«${id}», en el estado «${state}», usa la animación «${n}» y aquí no está en «animations».`, 'info');
        for (const [list, set, key] of [[s?.particle_effects, effects, 'particle_effects'], [s?.sound_effects, sounds, 'sound_effects']]) for (const e of Array.isArray(list) ? list : []) if (typeof e?.effect === 'string' && !set.has(e.effect.toLowerCase())) add(f, id, `«${id}», en el estado «${state}», usa «${e.effect}» y aquí no está en «${key}».`, 'info');
      }
    }
  }
  return { problems, missing };
}
