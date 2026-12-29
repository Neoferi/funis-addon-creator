/** Simula tablas de botín: tiradas, pesos, suerte, condiciones y cantidades. */
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {}), arr = (x) => (Array.isArray(x) ? x : []);
const full = (n) => String(n).toLowerCase().replace(/(\.json)?$/, '.json');
const between = (v, r, whole = true) => { if (typeof v === 'number') return v; const a = Number(obj(v).min ?? 0), b = Number(obj(v).max ?? a); return whole ? Math.floor(a + r() * (b - a + 1)) : a + r() * (b - a); };
const LEVEL = { peaceful: 0, easy: 1, normal: 2, hard: 3 };

/**
 * @param {string} start ruta de la tabla @param {Map<string,object>} tables ruta en minúsculas -> JSON
 * @param {{rolls?:number, looting?:number, player?:boolean, difficulty?:string, luck?:number, random?:()=>number}} o
 */
export function simulateLoot(start, tables, { rolls = 10000, looting = 0, player = true, difficulty = 'normal', luck = 0, random = Math.random } = {}) {
  const notes = new Set(), items = new Map(), r = random, hard = LEVEL[difficulty] ?? 2;
  let empty = 0;
  const pass = (list) => arr(list).every((c) => {
    const k = String(c?.condition ?? '').replace(/^minecraft:/, '');
    if (k === 'random_chance') return r() < +c.chance;
    if (k === 'random_chance_with_looting') return r() < +c.chance + looting * (+c.looting_multiplier || 0);
    if (k === 'random_difficulty_chance') return r() < +(c[difficulty] ?? c.default_chance ?? 0);
    if (k === 'random_regional_difficulty_chance') { notes.add('La dificultad de la zona depende del mundo: se usa la mitad de «max_chance».'); return r() < (+c.max_chance || 0) * (hard / 3) * 0.5; }
    if (k === 'killed_by_player' || k === 'killed_by_player_or_pets') return player;
    notes.add(`La condición «${k}» depende de la partida: se da por cumplida.`);
    return true;
  });
  const roll = (key, bag, depth, pools) => {
    const t = pools ? { pools } : tables.get(key);
    if (!t) { notes.add(`No existe la tabla «${key}».`); return; }
    if (depth > 12) { notes.add('Hay tablas que se llaman en círculo: se corta a los 12 niveles.'); return; }
    for (const p of arr(t.pools)) {
      if (!pass(p?.conditions)) continue;
      const entries = arr(p.entries).filter((e) => pass(e?.conditions));
      if (!entries.length) continue;
      let n = 1, tier = null;
      if (p.tiers) { const x = obj(p.tiers); tier = Math.floor(r() * (x.initial_range ?? 1)); for (let i = 0; i < (x.bonus_rolls ?? 0); i++) if (r() < (x.bonus_chance ?? 0)) tier++; } else n = between(p.rolls ?? 1, r) + Math.floor(between(p.bonus_rolls ?? 0, r, false) * luck);
      if (n > 1000) { notes.add('Una lista pide más de 1000 tiradas: se hacen 1000.'); n = 1000; }
      const w = entries.map((e) => Math.max(0, Math.floor((e.weight ?? 1) + (e.quality ?? 0) * luck))), sum = w.reduce((a, b) => a + b, 0);
      for (let i = 0; i < n; i++) {
        let e;
        if (tier !== null) e = entries[Math.min(tier, entries.length - 1)]; else { if (!sum) break; let k = r() * sum, j = 0; while (j < w.length - 1 && (k -= w[j]) >= 0) j++; e = entries[j]; }
        const type = String(e.type ?? 'item').replace(/^minecraft:/, '');
        if (type === 'empty') continue;
        if (type === 'loot_table') { if (e.name) roll(full(e.name), bag, depth + 1); if (e.pools) roll('', bag, depth + 1, e.pools); continue; }
        if (type !== 'item' || !e.name) { notes.add(`No se conoce el tipo de entrada «${type}».`); continue; }
        let count = 1, name = String(e.name);
        for (const f of arr(e.functions)) {
          if (!pass(f?.conditions)) continue;
          const k = String(f.function ?? '').replace(/^minecraft:/, '');
          if (k === 'set_count') count = between(f.count ?? 1, r); else if (k === 'looting_enchant') count += Math.round(looting * between(f.count ?? 0, r, false)); else if (k === 'furnace_smelt') notes.add('«furnace_smelt» solo cocina si la criatura arde: se cuenta en crudo.'); else if (k === 'set_data' && Number.isFinite(f.data)) name += ':' + f.data;
        }
        if (count > 0) bag.set(name, (bag.get(name) ?? 0) + count);
        if (e.pools) roll('', bag, depth + 1, e.pools);
      }
    }
  };
  for (let i = 0; i < rolls; i++) {
    const bag = new Map();
    roll(full(start), bag, 0);
    if (!bag.size) empty++;
    for (const [k, c] of bag) { const x = items.get(k) ?? items.set(k, { name: k, hits: 0, total: 0, min: Infinity, max: 0 }).get(k); x.hits++; x.total += c; x.min = Math.min(x.min, c); x.max = Math.max(x.max, c); }
  }
  return { rolls, empty: empty / rolls, notes: [...notes], items: [...items.values()].map((x) => ({ name: x.name, chance: x.hits / rolls, average: x.total / rolls, min: x.min, max: x.max })).sort((a, b) => b.chance - a.chance || a.name.localeCompare(b.name)) };
}
/** Objetos que una tabla nombra, sin mirar probabilidades. */
export function lootItems(j) { const out = new Set(), go = (l) => { for (const p of arr(l)) for (const e of arr(p?.entries)) { if (String(e?.type).replace(/^minecraft:/, '') === 'item' && typeof e.name === 'string') out.add(e.name); go(e?.pools); } }; go(j?.pools); return [...out]; }
