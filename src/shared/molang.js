/**
 * Molang: análisis sintáctico, validación y evaluación.
 * Se interpreta con funciones propias; nunca se usa eval ni new Function.
 */
let roll = Math.random;
/** Cambia de dónde sale el azar mientras dura una función, para poder repetir una tirada. */
export function withRandom(rnd, fn) { const old = roll; roll = rnd; try { return fn(); } finally { roll = old; } }

export class MolangError extends Error {
  constructor(message, start, end) { super(message); this.start = start; this.end = Math.max(end, start + 1); }
}

const TWO = new Set(['&&', '||', '==', '!=', '<=', '>=', '??', '->']);
const ROOTS = { q: 'query', v: 'variable', t: 'temp', c: 'context' };

function tokenize(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    const s = i;
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?f?/i.exec(src.slice(i));
      i += m[0].length;
      out.push({ k: 'num', v: parseFloat(m[0]), s, e: i });
    } else if (/[a-z_]/i.test(c)) {
      const m = /^[a-z_]\w*(\.\w+)*/i.exec(src.slice(i));
      i += m[0].length;
      out.push({ k: 'id', v: m[0].toLowerCase(), raw: m[0], s, e: i });
    } else if (c === "'") {
      const e = src.indexOf("'", i + 1);
      if (e < 0) throw new MolangError("Falta cerrar el texto con '", s, src.length);
      i = e + 1;
      out.push({ k: 'str', v: src.slice(s + 1, e), s, e: i });
    } else {
      const t = TWO.has(src.slice(i, i + 2)) ? src.slice(i, i + 2) : c;
      if (t.length === 1 && !'+-*/!<>?:=()[]{};,'.includes(t)) throw new MolangError(`Carácter inesperado «${t}»`, s, s + 1);
      i += t.length;
      out.push({ k: t, s, e: i });
    }
  }
  out.push({ k: 'end', s: src.length, e: src.length });
  return out;
}

const BIN = [['??'], ['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/']];
const NAME = { num: 'número', id: 'nombre', str: 'texto', end: 'final de la expresión' };

/** Devuelve el árbol de una expresión; lanza MolangError si no es válida. */
export function parse(src) {
  const tk = tokenize(src);
  let p = 0, depth = 0, ops = 0;
  /** Miles de operadores seguidos forman un árbol tan profundo que desbordaría la pila al recorrerlo. */
  const chain = () => { if (++ops > 2500) throw new MolangError('Expresión demasiado larga', tk[p].s, tk[p].e); };
  const at = (k) => tk[p].k === k;
  const fail = (what) => { throw new MolangError(`${what}, pero hay ${NAME[tk[p].k] ?? `«${tk[p].k}»`}`, tk[p].s, tk[p].e); };
  const take = (k) => { if (!at(k)) fail(`Se esperaba ${NAME[k] ?? `«${k}»`}`); return tk[p++]; };

  const expr = () => {
    if (++depth > 200) throw new MolangError('Expresión demasiado anidada', tk[p].s, tk[p].e);
    const cond = binary(0);
    let r = cond;
    if (at('?')) {
      p++;
      const a = expr();
      let b = null;
      if (at(':')) { p++; b = expr(); }
      r = { t: 'if', cond, a, b, s: cond.s, e: (b ?? a).e };
    }
    depth--;
    return r;
  };
  const binary = (l) => {
    if (l === BIN.length) return unary();
    let a = binary(l + 1);
    while (BIN[l].includes(tk[p].k)) { chain(); const op = tk[p++].k; const b = binary(l + 1); a = { t: 'bin', op, a, b, s: a.s, e: b.e }; }
    return a;
  };
  const unary = () => {
    if (at('!') || at('-') || at('+')) {
      const o = tk[p++];
      if (++depth > 200) throw new MolangError('Expresión demasiado anidada', o.s, o.e);
      const a = unary();
      depth--;
      return { t: 'un', op: o.k, a, s: o.s, e: a.e };
    }
    return postfix();
  };
  const postfix = () => {
    let a = primary();
    for (;; chain()) {
      if (at('[')) { p++; const i = expr(); const c = take(']'); a = { t: 'idx', a, i, s: a.s, e: c.e }; }
      else if (at('->')) { p++; const b = primary(); a = { t: 'arrow', a, b, s: a.s, e: b.e }; }
      else return a;
    }
  };
  const block = () => { take('{'); const b = statements('}'); take('}'); return b; };
  const primary = () => {
    const k = tk[p];
    if (k.k === 'num' || k.k === 'str') { p++; return { t: 'lit', v: k.v, s: k.s, e: k.e }; }
    if (k.k === '(') {
      p++;
      const a = expr();
      if (!at('=')) { take(')'); return a; }
      // «condición ? ( v.x = 1 )»: los paréntesis pueden llevar una asignación
      if (a.t !== 'ref' || !/^(variable|temp)\./.test(a.name)) throw new MolangError('Solo se puede asignar a variable.* o temp.*', a.s, a.e);
      p++;
      const b = expr(), c = take(')');
      return { t: 'set', name: a.name, a: b, s: a.s, e: c.e };
    }
    if (k.k === '{') return block();
    if (k.k === 'id') {
      p++;
      if (k.v === 'true' || k.v === 'false') return { t: 'lit', v: k.v === 'true' ? 1 : 0, s: k.s, e: k.e };
      if (k.v === 'loop' && at('(')) { p++; const n = expr(); take(','); const body = at('{') ? block() : expr(); const c = take(')'); return { t: 'loop', n, body, s: k.s, e: c.e }; }
      if (k.v === 'for_each' && at('(')) { p++; const v = name(take('id')); take(','); const list = expr(); take(','); const body = at('{') ? block() : expr(); const c = take(')'); return { t: 'each', v, list, body, s: k.s, e: c.e }; }
      if (k.v === 'break' || k.v === 'continue') return { t: k.v, s: k.s, e: k.e };
      const n = name(k);
      if (at('(')) {
        p++;
        const args = [];
        if (!at(')')) { args.push(expr()); while (at(',')) { p++; args.push(expr()); } }
        const c = take(')');
        return { t: 'call', name: n, args, s: k.s, e: c.e, ne: k.e };
      }
      return { t: 'ref', name: n, s: k.s, e: k.e };
    }
    return fail('Se esperaba un valor');
  };
  const name = (k) => {
    const i = k.v.indexOf('.');
    const root = i < 0 ? k.v : k.v.slice(0, i);
    return (ROOTS[root] ?? root) + (i < 0 ? '' : k.v.slice(i));
  };
  const statements = (end) => {
    const list = [];
    const s = tk[p].s;
    while (!at(end)) {
      if (at(';')) { p++; continue; }
      if (end === 'end') ops = 0;
      if (at('id') && tk[p].v === 'return') { const o = tk[p++]; const a = expr(); list.push({ t: 'ret', a, s: o.s, e: a.e }); }
      else {
        const a = expr();
        if (at('=')) {
          if (a.t !== 'ref' || !/^(variable|temp)\./.test(a.name)) throw new MolangError('Solo se puede asignar a variable.* o temp.*', a.s, a.e);
          p++;
          const b = expr();
          list.push({ t: 'set', name: a.name, a: b, s: a.s, e: b.e });
        } else list.push(a);
      }
      if (at(';')) p++;
      else if (!at(end)) fail(end === '}' ? 'Se esperaba «;» o «}»' : 'Falta un operador o «;»');
    }
    return { t: 'block', list, s, e: tk[p].e };
  };
  const b = statements('end');
  if (b.list.length === 1 && b.list[0].t !== 'ret' && b.list[0].t !== 'set') return b.list[0];
  return b;
}

// ---------- Validación ----------
const ROOT_OK = new Set(['query', 'variable', 'temp', 'context', 'math', 'geometry', 'texture', 'material', 'array', 'this']);

/**
 * @param {Map<string,{min_args?:number,max_args?:number}>} [known] consultas y funciones matemáticas conocidas
 * @returns {{message:string,start:number,end:number,severity:'error'|'warning'}[]}
 */
export function validate(src, known) {
  let ast;
  try { ast = parse(src); } catch (e) {
    if (e instanceof MolangError) return [{ message: 'Molang: ' + e.message, start: e.start, end: e.end, severity: 'error' }];
    throw e;
  }
  const out = [];
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.t === 'ref' || n.t === 'call') {
      const root = n.name.split('.')[0];
      const end = n.ne ?? n.e;
      if (!ROOT_OK.has(root)) out.push({ message: `Molang: «${n.name}» no se reconoce. ¿Faltan comillas simples o el prefijo query./variable.?`, start: n.s, end, severity: 'warning' });
      else if (known && (root === 'query' || root === 'math')) {
        const d = known.get(n.name), owner = n.name.split('.').slice(0, 2).join('.');
        // «query.spellcolor.r»: una parte de una consulta que devuelve varios valores
        if (!d && root === 'query' && n.t === 'ref' && owner !== n.name && known.has(owner)) return;
        if (!d) out.push({ message: `Molang: «${n.name}» no existe en la versión instalada de las librerías`, start: n.s, end, severity: 'warning' });
        else {
          const c = n.args?.length ?? 0;
          // El máximo publicado para query.* no es fiable (p. ej. equipped_item_any_tag), solo el de math.*
          if (c < (d.min_args ?? 0) || (root === 'math' && d.max_args != null && c > d.max_args)) {
            const want = d.min_args === d.max_args ? `${d.min_args}` : d.max_args == null || root === 'query' ? `al menos ${d.min_args}` : `entre ${d.min_args} y ${d.max_args}`;
            out.push({ message: `Molang: «${n.name}» necesita ${want} argumento(s) y recibe ${c}`, start: n.s, end: n.e, severity: 'warning' });
          }
        }
      }
    }
    for (const k of ['a', 'b', 'i', 'n', 'cond', 'body', 'list', 'args']) if (n[k]) walk(n[k]);
  };
  walk(ast);
  return out;
}

/** Variables que da el juego al evaluar features. */
const FEATURE_VARS = new Set(['worldx', 'worldy', 'worldz', 'originx', 'originy', 'originz'].map((v) => 'variable.' + v));
/** Letras que separan dos nombres, sin pasar de 2. */
export const near = (a, b) => {
  if (Math.abs(a.length - b.length) > 2) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))); row = next; }
  return row[b.length] <= 2;
};
/**
 * Variables de una feature que el juego no conoce. scatter: dentro de un reparto todavía no hay altura.
 * Una variable propia puede venir de otra feature, así que solo se avisa si parece un nombre mal escrito.
 */
export function featureVars(src, { scatter = false } = {}) {
  let ast;
  try { ast = parse(src); } catch { return []; }
  const out = [], set = new Set(), refs = [];
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.t === 'ref' && n.name.startsWith('variable.')) refs.push(n);
    if (n.t === 'set') set.add(n.name);
    for (const k of ['a', 'b', 'i', 'n', 'cond', 'body', 'list', 'args']) if (n[k]) walk(n[k]);
  };
  walk(ast);
  for (const n of refs) {
    if (set.has(n.name)) continue;
    const end = n.ne ?? n.e;
    if (scatter && n.name === 'variable.worldy') out.push({ message: 'Molang: «variable.worldy» no existe al repartir una feature: la altura aún no está decidida. Usa query.heightmap(variable.worldx, variable.worldz).', start: n.s, end, severity: 'warning' });
    else if (!FEATURE_VARS.has(n.name)) { const like = [...FEATURE_VARS].find((v) => near(n.name, v)); if (like) out.push({ message: `Molang: el juego no da «${n.name}» a las features. ¿Querías decir «${like}»?`, start: n.s, end, severity: 'warning' }); }
  }
  return out;
}

// ---------- Evaluación ----------
const D = Math.PI / 180;
const num = (v) => (typeof v === 'number' ? (Number.isFinite(v) ? v : 0) : v ? 1 : 0);
const lerp = (a, b, t) => a + (b - a) * t;
const bounce = (x) => {
  const n = 7.5625, d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
  return n * (x -= 2.625 / d) * x + 0.984375;
};
const IN = {
  quad: (x) => x * x, cubic: (x) => x ** 3, quart: (x) => x ** 4, quint: (x) => x ** 5,
  sine: (x) => 1 - Math.cos((x * Math.PI) / 2), expo: (x) => (x <= 0 ? 0 : 2 ** (10 * x - 10)),
  circ: (x) => 1 - Math.sqrt(Math.max(0, 1 - x * x)), back: (x) => 2.70158 * x ** 3 - 1.70158 * x * x,
  elastic: (x) => (x <= 0 ? 0 : x >= 1 ? 1 : -(2 ** (10 * x - 10)) * Math.sin((x * 10 - 10.75) * ((2 * Math.PI) / 3))),
  bounce: (x) => 1 - bounce(1 - x),
};
/** Curvas de aceleración por nombre (las usan Molang y los keyframes). */
export function ease(name, x) {
  const m = /^(?:ease)?_?(in_out|in|out)_(\w+)$/.exec(name.toLowerCase());
  const f = m && IN[m[2]];
  if (!f) return x;
  if (m[1] === 'in') return f(x);
  if (m[1] === 'out') return 1 - f(1 - x);
  return x < 0.5 ? f(2 * x) / 2 : 1 - f(2 - 2 * x) / 2;
}
const M = {
  abs: Math.abs, acos: (x) => Math.acos(x) / D, asin: (x) => Math.asin(x) / D, atan: (x) => Math.atan(x) / D, atan2: (y, x) => Math.atan2(y, x) / D,
  ceil: Math.ceil, clamp: (x, a, b) => Math.min(b, Math.max(a, x)), copy_sign: (a, b) => (b < 0 ? -Math.abs(a) : Math.abs(a)),
  cos: (x) => Math.cos(x * D), sin: (x) => Math.sin(x * D), exp: Math.exp, floor: Math.floor, hermite_blend: (t) => 3 * t * t - 2 * t * t * t,
  lerp, inverse_lerp: (a, b, x) => (a === b ? 0 : (x - a) / (b - a)), ln: (x) => (x > 0 ? Math.log(x) : 0), max: Math.max, min: Math.min,
  lerprotate: (a, b, t) => { const d = (((b - a) % 360) + 540) % 360 - 180; return a + d * t; },
  min_angle: (x) => (((x % 360) + 540) % 360) - 180, mod: (a, b) => (b ? a % b : 0), pi: () => Math.PI, pow: Math.pow,
  random: (a = 0, b = 1) => a + roll() * (b - a), random_integer: (a = 0, b = 1) => Math.floor(a + roll() * (b - a + 1)),
  die_roll: (n, a, b) => { let s = 0; for (let i = 0; i < Math.min(n, 1000); i++) s += a + roll() * (b - a); return s; },
  die_roll_integer: (n, a, b) => { let s = 0; for (let i = 0; i < Math.min(n, 1000); i++) s += Math.floor(a + roll() * (b - a + 1)); return s; },
  round: Math.round, sign: (x) => (x < 0 ? -1 : 1), sqrt: (x) => Math.sqrt(Math.max(0, x)), trunc: Math.trunc,
};
const BRK = Symbol('break'), CNT = Symbol('continue'), RET = Symbol('return');

function compile(n) {
  if (!n) return () => 0;
  switch (n.t) {
    case 'lit': return () => n.v;
    case 'un': { const a = compile(n.a); return n.op === '!' ? (c) => (num(a(c)) ? 0 : 1) : n.op === '-' ? (c) => -num(a(c)) : a; }
    case 'bin': {
      const a = compile(n.a), b = compile(n.b);
      switch (n.op) {
        case '+': return (c) => num(a(c)) + num(b(c));
        case '-': return (c) => num(a(c)) - num(b(c));
        case '*': return (c) => num(a(c)) * num(b(c));
        case '/': return (c) => { const d = num(b(c)); return d ? num(a(c)) / d : 0; };
        case '&&': return (c) => (num(a(c)) && num(b(c)) ? 1 : 0);
        case '||': return (c) => (num(a(c)) || num(b(c)) ? 1 : 0);
        case '==': return (c) => (a(c) === b(c) ? 1 : 0);
        case '!=': return (c) => (a(c) !== b(c) ? 1 : 0);
        case '<': return (c) => (num(a(c)) < num(b(c)) ? 1 : 0);
        case '>': return (c) => (num(a(c)) > num(b(c)) ? 1 : 0);
        case '<=': return (c) => (num(a(c)) <= num(b(c)) ? 1 : 0);
        case '>=': return (c) => (num(a(c)) >= num(b(c)) ? 1 : 0);
        default: {
          if (n.a.t === 'ref') return (c) => { const v = c.get(n.a.name); return v === undefined ? b(c) : v; };
          return a;
        }
      }
    }
    case 'if': { const q = compile(n.cond), a = compile(n.a), b = compile(n.b); return (c) => (num(q(c)) ? a(c) : b(c)); }
    case 'ref': case 'call': {
      const args = (n.args ?? []).map(compile);
      if (n.name.startsWith('math.')) {
        const k = n.name.slice(5);
        if (k.startsWith('ease_')) return (c) => { const [a, b, t] = args.map((f) => num(f(c))); return lerp(a, b, ease(k, t)); };
        const f = Object.hasOwn(M, k) ? M[k] : null;
        return f ? (c) => num(f(...args.map((x) => num(x(c))))) : () => 0;
      }
      return (c) => c.get(n.name, args.map((f) => f(c))) ?? 0;
    }
    case 'idx': { const a = compile(n.a), i = compile(n.i); return (c) => { const l = a(c); const k = Math.max(0, Math.trunc(num(i(c)))); return Array.isArray(l) && l.length ? l[k % l.length] : 0; }; }
    case 'arrow': return () => 0;
    case 'set': { const a = compile(n.a); return (c) => { c.set(n.name, a(c)); return 0; }; }
    case 'ret': { const a = compile(n.a); return (c) => { c.ret = a(c); return RET; }; }
    case 'break': return () => BRK;
    case 'continue': return () => CNT;
    case 'block': {
      const l = n.list.map(compile);
      return (c) => { for (const f of l) { const r = f(c); if (r === RET || r === BRK || r === CNT) return r; } return 0; };
    }
    case 'loop': {
      const k = compile(n.n), b = compile(n.body);
      return (c) => { for (let i = 0, m = Math.min(1024, num(k(c))); i < m; i++) { if (++c.steps > 20000) return 0; const r = b(c); if (r === BRK) break; if (r === RET) return r; } return 0; };
    }
    case 'each': return () => 0;
    default: return () => 0;
  }
}

const cache = new Map();
/** Compila (con caché) una expresión, número o booleano. Si no es válida devuelve 0. */
export function compileMolang(src) {
  if (typeof src === 'number') return () => src;
  if (typeof src === 'boolean') return () => (src ? 1 : 0);
  if (typeof src !== 'string') return () => 0;
  let f = cache.get(src);
  if (!f) {
    let g;
    try { g = compile(parse(src)); } catch { g = () => 0; }
    f = (c) => { c.steps = 0; const r = g(c); return r === RET ? c.ret : r === BRK || r === CNT ? 0 : r; };
    if (cache.size > 20000) cache.clear();
    cache.set(src, f);
  }
  return f;
}

/** Contexto de evaluación: variables en un Map y consultas simuladas por el visor. */
export class MolangContext {
  constructor(queries = {}) { this.vars = new Map(); this.queries = queries; this.steps = 0; this.ret = 0; }
  get(name, args) {
    if (name.startsWith('query.')) {
      const k = name.slice(6);
      const v = Object.hasOwn(this.queries, k) ? this.queries[k] : 0;
      return typeof v === 'function' ? v(...(args ?? [])) : v;
    }
    return this.vars.get(name);
  }
  set(name, v) { this.vars.set(name, v); }
}

/** Consultas, propiedades de la entidad («property:…») y variables que lee un texto con Molang. */
export function simulated(src) {
  const q = [...src.matchAll(/\b(?:query|q)\.([a-z_]+)\b(?!\s*\()/gi)].map((x) => x[1].toLowerCase()).filter((x) => !['anim_time', 'life_time', 'delta_time', 'all_animations_finished', 'any_animation_finished', 'modified_distance_moved'].includes(x));
  const p = [...src.matchAll(/\b(?:query|q)\.property\s*\(\s*\\?'([^'\\]+)/gi)].map((x) => 'property:' + x[1].toLowerCase()), v = [...src.matchAll(/\b(?:variable|v)\.([a-z_]\w*)\b(?!\s*=[^=])/gi)].map((x) => 'variable.' + x[1].toLowerCase());
  return [...new Set([...q, ...p, ...v])].sort().slice(0, 40);
}
/** Pone en un contexto los valores de prueba. */
export function feed(ctx, vals) { for (const [k, v] of Object.entries(vals)) if (k.startsWith('variable.')) ctx.vars.set(k, v); ctx.queries.property ??= (n) => vals['property:' + String(n).toLowerCase()] ?? 0; return ctx; }
