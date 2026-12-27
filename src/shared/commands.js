/**
 * Autocompletado de comandos a partir de la lista oficial de Mojang.
 * Sigue todas las sobrecargas a la vez, así que en cada posición propone solo lo válido.
 */
const LISTS = {
  ITEM: ['item', 'block'], BLOCK: ['block'], ENTITYTYPE: ['entity'], PATHCOMMAND: ['function'], FUNCTIONNAME: ['function'],
  STRUCTUREFEATURE: [], JIGSAWSTRUCTURE: [], FEATURES: ['feature'], FEATURERULES: ['featureRule'], BIOME: ['biome'], ENTITYEVENTS: ['event'],
};
/** Parámetros de texto libre que en realidad son identificadores. */
const BY_NAME = [[/^(sound|soundName|trackName)$/i, 'sound'], [/^(effect|particle)$/i, 'particle'], [/structure.*name|^name$/i, 'structure'], [/loot.*table/i, 'lootTable'], [/^animation$/i, 'animation'], [/^fogId$/i, 'fog']];
const SELECTORS = [['@a', 'Todos los jugadores'], ['@e', 'Todas las entidades'], ['@p', 'Jugador más cercano'], ['@r', 'Jugador al azar'], ['@s', 'Quien ejecuta el comando'], ['@n', 'Entidad más cercana'], ['@initiator', 'Jugador que inició el diálogo']];
const SEL_ARGS = [['type', 'Tipo de entidad'], ['name', 'Nombre'], ['tag', 'Etiqueta'], ['family', 'Familia'], ['scores', 'Puntuaciones: scores={objetivo=1..}'], ['r', 'Radio máximo'], ['rm', 'Radio mínimo'], ['c', 'Cantidad máxima'], ['x', 'Coordenada x'], ['y', 'Coordenada y'], ['z', 'Coordenada z'], ['dx', 'Tamaño en x'], ['dy', 'Tamaño en y'], ['dz', 'Tamaño en z'], ['l', 'Nivel máximo'], ['lm', 'Nivel mínimo'], ['m', 'Modo de juego'], ['rx', 'Rotación vertical máxima'], ['rxm', 'Rotación vertical mínima'], ['ry', 'Rotación horizontal máxima'], ['rym', 'Rotación horizontal mínima'], ['hasitem', 'Tiene un ítem: hasitem={item=...}'], ['haspermission', 'Permisos'], ['has_property', 'Propiedades']];
const WIDTH = { POSITION: 3, POSITION_FLOAT: 3 };
const REST = new Set(['MESSAGE_ROOT', 'RAWTEXT', 'JSON_OBJECT', 'CODEBUILDERARGS']);

/** Divide por espacios respetando comillas, corchetes y llaves. */
export function splitCommand(s) {
  const out = [];
  let cur = '', start = 0, depth = 0, quote = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"' && s[i - 1] !== '\\') quote = !quote;
    if (!quote) { if ('[{'.includes(c)) depth++; if (']}'.includes(c)) depth = Math.max(0, depth - 1); }
    if (c === ' ' && !quote && !depth) { if (cur) out.push({ text: cur, start }); cur = ''; start = i + 1; } else cur += c;
  }
  out.push({ text: cur, start });
  return out;
}

export function createCommands(data) {
  const commands = new Map();
  for (const c of data.commands) { commands.set(c.name, c); for (const a of c.aliases ?? []) commands.set(a.name ?? a, c); }
  const enums = new Map();
  for (const e of data.command_enums) enums.set(e.name.toUpperCase(), e.values.map((v) => v.value));
  const execute = commands.get('execute');

  const isEnum = (t) => enums.has(t) && enums.get(t).length > 0;
  const accepts = (p, text) => {
    const t = p.type.name;
    if (!isEnum(t) || LISTS[t]) return true;
    const vals = enums.get(t);
    return vals.length > 40 || vals.some((v) => v.toLowerCase() === text.toLowerCase());
  };
  const usage = (c) => c.overloads.map((o) => `/${c.name} ` + o.params.map((p) => {
    const v = enums.get(p.type.name);
    const n = v?.length === 1 ? v[0] : p.name;
    return p.is_optional ? `[${n}]` : v?.length === 1 ? n : `<${n}>`;
  }).join(' ')).join('\n');

  /** Parámetros posibles después de los argumentos dados. */
  function nextParams(cmd, args) {
    let states = cmd.overloads.map((o) => ({ o, i: 0, w: 0 }));
    const expand = (list) => list.flatMap((s) => (s.o.params[s.i]?.type.name === 'EXECUTECHAINEDOPTION_0' && execute ? execute.overloads.map((o) => ({ o, i: 0, w: 0 })) : [s]));
    states = expand(states);
    for (let k = 0; k < args.length; k++) {
      const next = [];
      for (const s of states) {
        const p = s.o.params[s.i];
        if (!p || !accepts(p, args[k])) continue;
        if (s.o === execute?.overloads.at(-1) && s.i === 1) return { run: k };
        if (REST.has(p.type.name)) { next.push(s); continue; }
        const need = WIDTH[p.type.name] ?? 1;
        // "~~~" ocupa las tres coordenadas de una vez
        const n = need === 3 ? Math.max(1, (args[k].match(/[~^]/g) ?? []).length) : 1;
        if (s.w + n < need) next.push({ ...s, w: s.w + n }); else next.push({ o: s.o, i: s.i + 1, w: 0 });
      }
      states = expand(next);
      if (!states.length) break;
    }
    if (states.some((s) => s.o.params[s.i]?.type.name === 'CODEBUILDERARGS' && s.o.params[s.i]?.name === 'command')) return { run: args.length };
    return { params: [...new Set(states.map((s) => s.o.params[s.i]).filter(Boolean))] };
  }

  const list = (index, names) => names.flatMap((n) => index(n));

  function selector(text, start, index) {
    const m = /^(@\w+)\[(.*)$/s.exec(text);
    if (!m) return SELECTORS.map(([label, detail]) => ({ label, detail, kind: 'value', start }));
    const last = Math.max(m[2].lastIndexOf(','), -1);
    const part = m[2].slice(last + 1);
    const base = start + m[1].length + 1 + last + 1;
    const eq = part.indexOf('=');
    if (eq < 0) return SEL_ARGS.map(([label, detail]) => ({ label, detail, insert: label + '=', kind: 'property', start: base, again: true }));
    const key = part.slice(0, eq).trim();
    const neg = part[eq + 1] === '!' ? 1 : 0;
    const vs = { type: list(index, ['entity']), family: list(index, ['family']), m: ['survival', 'creative', 'adventure', 'spectator'] }[key] ?? [];
    return vs.map((label) => ({ label, kind: 'value', start: base + eq + 1 + neg }));
  }

  return {
    names: () => [...commands.keys()],
    describe(name) { const c = commands.get(name); return c ? { description: c.description, usage: usage(c) } : null; },
    /**
     * @param {string} line texto hasta el cursor (con o sin /)
     * @param {(list:string)=>string[]} index identificadores del addon y vanilla
     */
    complete(line, index) {
      const lead = /^\s*\/?/.exec(line)[0].length;
      const tk = splitCommand(line.slice(lead)).map((t) => ({ text: t.text, start: t.start + lead }));
      const from = (offset) => {
        const cur = tk.at(-1);
        if (tk.length - offset === 1) return [...commands].map(([label, c]) => ({ label, detail: c.description, doc: usage(c), kind: 'command', start: cur.start }));
        const cmd = commands.get(tk[offset].text);
        if (!cmd) return [];
        const r = nextParams(cmd, tk.slice(offset + 1, -1).map((t) => t.text));
        if (r.run !== undefined) return from(offset + 1 + r.run);
        const out = [];
        for (const p of r.params) {
          const t = p.type.name;
          if (/SELECTION$/.test(t)) out.push(...selector(cur.text, cur.start, index));
          else if (LISTS[t]) out.push(...[...new Set([...list(index, LISTS[t]), ...(enums.get(t) ?? [])])].map((label) => ({ label, detail: p.name, kind: 'value', start: cur.start })));
          else if (isEnum(t)) out.push(...enums.get(t).map((label) => ({ label, detail: p.name, kind: 'enum', start: cur.start })));
          else if (WIDTH[t]) out.push({ label: '~~~', detail: p.name + ' (posición actual)', kind: 'value', start: cur.start });
          else {
            const l = t === 'ID' || t === 'STRING' ? BY_NAME.find(([re]) => re.test(p.name)) : null;
            if (l) out.push(...index(l[1]).map((label) => ({ label, detail: p.name, kind: 'value', start: cur.start })));
          }
        }
        const seen = new Set();
        return out.filter((x) => !seen.has(x.label) && seen.add(x.label));
      };
      return from(0);
    },
  };
}
