/**
 * Programación visual: convierte JavaScript o TypeScript en un árbol de bloques con la posición de cada parte.
 * El código es siempre el que manda: aquí solo se lee. Lo que no tiene bloque propio sale como «code» y se conserva tal cual.
 * Nodo: { k, s, e, cs?, c?, v: valores, f: campos de texto, l: listas, b: cuerpos, ty?, sym?, mods? }
 */
const DECL = new Set(['VariableStatement', 'FunctionDeclaration', 'ClassDeclaration', 'InterfaceDeclaration', 'TypeAliasDeclaration', 'EnumDeclaration', 'ModuleDeclaration']);

/** @param {any} ts TypeScript @param {any} sf archivo ya analizado @param {any} [checker] para saber de qué tipo es cada cosa */
export function readBlocks(ts, sf, checker = null) {
  const K = ts.SyntaxKind, txt = sf.text, S = (n) => n.getStart(sf), at = (n) => ({ s: S(n), e: n.end }), src = (n) => txt.slice(S(n), n.end), f = (n, v) => n && { v: v ?? src(n), ...at(n) }, is = (n, ...k) => !!n && k.some((x) => n.kind === K[x]);
  const safe = (fn) => { try { return fn(); } catch { return undefined; } };
  /** Tipo de un valor, corto. */
  const type = (n) => checker && safe(() => { const t = checker.typeToString(checker.getTypeAtLocation(n), undefined, 0); return t.length > 70 ? t.slice(0, 68) + '…' : t; });
  /** «Clase.miembro» de lo que se usa. */
  const symbol = (n) => checker && safe(() => { const d = checker.getSymbolAtLocation(n)?.declarations?.[0], p = d?.parent?.name?.text; return !d || d.getSourceFile() === sf ? undefined : p ? p + '.' + n.text : n.text; });
  const named = (list) => list?.length && (list.hasTrailingComma ? list : list);
  const range = (l) => l && { s: l.pos, e: l.end };

  // ---------- Valores ----------
  function expr(n) {
    if (!n) return null;
    if (is(n, 'ParenthesizedExpression')) return { ...expr(n.expression), ...at(n), par: true };
    const o = { k: 'code', ...at(n), v: {}, f: {}, l: {}, b: [] }, set = (k, v = {}, fs = {}, more = {}) => Object.assign(o, { k, v, f: fs }, more);
    switch (K[n.kind]) {
      case 'FirstLiteralToken': case 'NumericLiteral': set('num', {}, { v: f(n) }); break;
      case 'BigIntLiteral': break;
      case 'StringLiteral': set('str', {}, { v: f(n, n.text) }, { q: txt[S(n)] }); break;
      case 'FirstTemplateToken': case 'NoSubstitutionTemplateLiteral': set('tmpl', {}, {}, { l: { parts: { ...at(n), items: [{ k: 'chunk', s: S(n) + 1, e: n.end - 1, text: n.text }] } } }); break;
      case 'TemplateExpression': { const items = [{ k: 'chunk', s: S(n.head) + 1, e: n.head.end - 2, text: n.head.text }]; for (const t of n.templateSpans) { items.push({ k: 'hole', s: t.expression.pos, e: t.expression.end, v: expr(t.expression) }); items.push({ k: 'chunk', s: S(t.literal) + 1, e: t.literal.end - (is(t.literal, 'TemplateTail') ? 1 : 2), text: t.literal.text }); } set('tmpl', {}, {}, { l: { parts: { ...at(n), items } } }); break; }
      case 'TrueKeyword': case 'FalseKeyword': set('bool', {}, { v: f(n) }); break;
      case 'NullKeyword': set('nil', {}, { v: f(n) }); break;
      case 'Identifier': set(n.text === 'undefined' ? 'nil' : 'id', {}, { v: f(n) }); break;
      case 'ThisKeyword': case 'SuperKeyword': set('id', {}, { v: f(n) }); break;
      case 'PropertyAccessExpression': set('prop', { obj: expr(n.expression) }, { name: f(n.name) }, { sym: symbol(n.name), q: !!n.questionDotToken }); break;
      case 'ElementAccessExpression': set('elem', { obj: expr(n.expression), i: expr(n.argumentExpression) }, {}, { q: !!n.questionDotToken }); break;
      case 'CallExpression': case 'NewExpression': {
        const made = is(n, 'NewExpression'), c = n.expression, prop = !made && is(c, 'PropertyAccessExpression');
        set(made ? 'new' : 'call', prop ? { obj: expr(c.expression) } : is(c, 'Identifier', 'SuperKeyword', 'ImportKeyword') ? {} : { fn: expr(c) }, prop ? { name: f(c.name) } : is(c, 'Identifier', 'SuperKeyword', 'ImportKeyword') ? { name: f(c) } : {}, { sym: symbol(prop ? c.name : c), q: prop && !!c.questionDotToken, callq: !!n.questionDotToken });
        o.l.args = { items: (n.arguments ?? []).map(expr), ...(n.arguments ? range(n.arguments) : { s: n.end, e: n.end, none: true }) }; if (n.typeArguments) o.f.types = { v: txt.slice(n.typeArguments.pos, n.typeArguments.end), ...range(n.typeArguments) };
        const sig = checker && safe(() => checker.getResolvedSignature(n)); if (sig) o.pars = safe(() => sig.parameters.map((p) => { const d = p.valueDeclaration, t = safe(() => checker.typeToString(checker.getTypeOfSymbolAtLocation(p, n))); return { name: p.name, opt: !!(d?.questionToken || d?.initializer), rest: !!d?.dotDotDotToken, ty: t && t.slice(0, 90) }; })); break;
      }
      case 'BinaryExpression': { const op = txt.slice(S(n.operatorToken), n.operatorToken.end); set(/^(=|[^=!<>]+=|<<=|>>=|>>>=)$/.test(op) ? 'set' : 'bin', { a: expr(n.left), b: expr(n.right) }, { op: f(n.operatorToken) }); break; }
      case 'PrefixUnaryExpression': case 'PostfixUnaryExpression': { const op = { [K.ExclamationToken]: '!', [K.MinusToken]: '-', [K.PlusToken]: '+', [K.TildeToken]: '~', [K.PlusPlusToken]: '++', [K.MinusMinusToken]: '--' }[n.operator]; if (op === '-' && is(n.operand, 'NumericLiteral')) { set('num', {}, { v: f(n) }); break; } set(op.length > 1 ? 'inc' : 'un', { a: expr(n.operand) }, {}, { op, pre: is(n, 'PrefixUnaryExpression') }); break; }
      case 'ConditionalExpression': set('cond', { c: expr(n.condition), a: expr(n.whenTrue), b: expr(n.whenFalse) }); break;
      case 'ArrowFunction': case 'FunctionExpression': fn(n, o); o.k = 'fn'; break;
      case 'ArrayLiteralExpression': set('arr', {}, {}, { l: { items: { items: n.elements.map(expr), ...range(n.elements) } } }); break;
      case 'ObjectLiteralExpression': set('obj', {}, {}, { l: { props: { items: n.properties.map(prop), ...range(n.properties) } } }); break;
      case 'AwaitExpression': set('await', { a: expr(n.expression) }); break;
      case 'SpreadElement': set('spread', { a: expr(n.expression) }); break;
      case 'AsExpression': case 'SatisfiesExpression': set('as', { a: expr(n.expression) }, { type: f(n.type) }, { op: is(n, 'AsExpression') ? 'as' : 'satisfies' }); break;
      case 'NonNullExpression': set('sure', { a: expr(n.expression) }); break;
      case 'TypeOfExpression': set('typeof', { a: expr(n.expression) }); break;
      case 'DeleteExpression': set('delete', { a: expr(n.expression) }); break;
      case 'VoidExpression': set('void', { a: expr(n.expression) }); break;
      case 'YieldExpression': set('yield', { a: expr(n.expression) }, {}, { q: !!n.asteriskToken }); break;
      case 'RegularExpressionLiteral': set('regex', {}, { v: f(n) }); break;
      case 'ClassExpression': cls(n, o); break;
    }
    if (o.k !== 'chunk') o.ty = type(n);
    return o;
  }
  function prop(p) {
    const o = { k: 'pair', ...at(p), v: {}, f: {}, l: {}, b: [] };
    if (is(p, 'PropertyAssignment')) { o.f.name = f(p.name); o.v.value = expr(p.initializer); } else if (is(p, 'ShorthandPropertyAssignment')) { o.k = 'short'; o.f.name = f(p.name); } else if (is(p, 'SpreadAssignment')) { o.k = 'spread'; o.v.a = expr(p.expression); } else member(p, o);
    return o;
  }
  // ---------- Funciones y clases ----------
  const param = (p) => ({ k: 'param', ...at(p), v: { def: expr(p.initializer) }, f: { name: f(p.name), ...(p.type && { type: f(p.type) }) }, l: {}, b: [], rest: !!p.dotDotDotToken, opt: !!p.questionToken, ty: type(p), keys: is(p.name, 'ObjectBindingPattern') ? p.name.elements.map((x) => src(x.name)) : undefined });
  function fn(n, o) {
    o.mods = mods(n); o.gen = !!n.asteriskToken; if (n.name) o.f.name = f(n.name); if (n.type) o.f.type = f(n.type); if (n.typeParameters?.length) o.f.generic = { v: txt.slice(n.typeParameters.pos, n.typeParameters.end), ...range(n.typeParameters) };
    const one = n.parameters.length === 1 && is(n, 'ArrowFunction') && txt[S(n.parameters[0]) - 1] !== '(' && !/\(\s*$/.test(txt.slice(S(n), S(n.parameters[0])));
    o.l.params = { items: n.parameters.map(param), ...range(n.parameters), bare: one }; if (!n.body) return o;
    if (is(n.body, 'Block')) o.b = [body('do', n.body)]; else { o.v.ret = expr(n.body); o.arrow = true; }
    return o;
  }
  const mods = (n) => (n.modifiers ?? []).filter((m) => !is(m, 'Decorator')).map((m) => src(m));
  function member(m, o = { k: 'code', ...at(m), v: {}, f: {}, l: {}, b: [] }) {
    lead(m, o);
    if (is(m, 'MethodDeclaration')) { fn(m, o); o.k = 'method'; } else if (is(m, 'Constructor')) { fn(m, o); o.k = 'ctor'; } else if (is(m, 'GetAccessor')) { fn(m, o); o.k = 'getter'; } else if (is(m, 'SetAccessor')) { fn(m, o); o.k = 'setter'; } else if (is(m, 'PropertyDeclaration')) { o.k = 'field'; o.mods = mods(m); o.f.name = f(m.name); if (m.type) o.f.type = f(m.type); o.v.value = expr(m.initializer); } else if (is(m, 'ClassStaticBlockDeclaration')) { o.k = 'static'; o.b = [body('do', m.body)]; } else if (is(m, 'PropertySignature')) { o.k = 'sig'; o.f.name = f(m.name); if (m.type) o.f.type = f(m.type); o.opt = !!m.questionToken; }
    else if (is(m, 'EnumMember')) { o.k = 'option'; o.f.name = f(m.name); o.v.value = expr(m.initializer); }
    return o;
  }
  function cls(n, o) {
    o.k = 'class'; o.mods = mods(n); if (n.name) o.f.name = f(n.name); if (n.typeParameters?.length) o.f.generic = { v: txt.slice(n.typeParameters.pos, n.typeParameters.end), ...range(n.typeParameters) };
    for (const c of n.heritageClauses ?? []) o.f[is(c, 'ExtendsHeritageClause') || c.token === K.ExtendsKeyword ? 'ext' : 'impl'] = { v: txt.slice(c.types.pos, c.types.end).trim(), s: c.types.pos + /^\s*/.exec(txt.slice(c.types.pos))[0].length, e: c.types.end };
    o.b = [members(n, 'members')]; return o;
  }
  const members = (n, name) => { const l = n.members; return { n: name, kind: 'members', s: l.pos, e: closing(n), items: fill([...l].filter((m) => !is(m, 'SemicolonClassElement')).map((m) => member(m)), l.pos, closing(n)) }; };
  const closing = (n) => n.end - 1;
  // ---------- Instrucciones ----------
  /** Comentarios de encima de una instrucción. */
  function lead(n, o) { const l = ts.getLeadingCommentRanges(txt, n.pos) ?? []; if (!l.length) return o; o.notes = l.map((c) => ({ s: c.pos, e: c.end })); return o; }
  const plain = (s) => (s.startsWith('//') ? s.slice(2).replace(/^ /, '') : s.slice(2, -2).split('\n').map((x) => x.replace(/^\s*\*? ?/, '')).join('\n').trim());
  /** ¿Es código apagado? Los comentarios que se entienden como instrucciones. */
  const off = (s) => /[;{}]\s*$/.test(s) && /[(={]|^\s*(return|break|continue|throw|import|export)\b/.test(s) && !/^\s*[@#]/.test(s) && !ts.createSourceFile('x.ts', s, ts.ScriptTarget.Latest, false).parseDiagnostics.length;
  /** Convierte los comentarios en bloques propios: los pegados a una instrucción se enseñan con ella. */
  function fill(items, s, e) {
    const out = [], group = (l) => { for (const c of l) { const p = out.at(-1), line = txt.startsWith('//', c.s); if (line && p?.k === 'note' && p.line && /^[ \t]*\r?\n[ \t]*$/.test(txt.slice(p.e, c.s))) { p.e = c.e; p.text += '\n' + plain(txt.slice(c.s, c.e)); } else out.push({ k: 'note', s: c.s, e: c.e, line, text: plain(txt.slice(c.s, c.e)), v: {}, f: {}, l: {}, b: [] }); } };
    for (const n of items) { const l = n.notes ?? []; delete n.notes; if (l.length) { group(l); const p = out.at(-1); p.off = off(p.text); if (!p.off && /^[ \t]*\r?\n?[ \t]*$/.test(txt.slice(p.e, n.s)) && !/^(\s*\*?\s*@|#)/.test(p.text)) { out.pop(); n.cs = p.s; n.c = p.text; n.ce = p.e; n.cline = p.line; } } out.push(n); }
    const from = Math.max(s, ...items.map((n) => n.e)), end = [...(ts.getLeadingCommentRanges(txt, from) ?? []), ...(items.length ? [] : ts.getTrailingCommentRanges(txt, from) ?? [])].filter((c) => c.pos >= from && c.end <= e).sort((a, b) => a.pos - b.pos).map((c) => ({ s: c.pos, e: c.end }));
    group(end.filter((c, i) => !i || c.s !== end[i - 1].s)); for (const n of out) if (n.k === 'note') n.off = off(n.text); return out;
  }
  const list = (l, s, e) => fill([...l].filter((x) => !is(x, 'EmptyStatement')).map(stmt), s, e);
  /** Cuerpo de un bloque. bare: una sola instrucción sin llaves. */
  function body(n, b, h) { if (is(b, 'Block')) return { n, s: S(b) + 1, e: closing(b), items: list(b.statements, S(b) + 1, closing(b)), ...(h && { h }) }; const x = lead(b, stmt(b)); delete x.notes; return { n, bare: true, ...at(b), items: is(b, 'EmptyStatement') ? [] : [x], ...(h && { h }) }; }
  const vars = (l) => l.declarations.map((d) => ({ k: 'decl', ...at(d), v: { value: expr(d.initializer) }, f: { name: f(d.name), ...(d.type && { type: f(d.type) }) }, l: {}, b: [], ty: is(d.name, 'Identifier') ? type(d.name) : undefined, keys: is(d.name, 'ObjectBindingPattern') ? d.name.elements.map((x) => src(x.name)) : undefined }));
  const word = (l) => { const w = /^(const|let|var|using|await using)\b/.exec(txt.slice(S(l)))?.[0] ?? 'let'; return { v: w, s: S(l), e: S(l) + w.length }; };
  function stmt(n) {
    const o = lead(n, { k: 'code', ...at(n), v: {}, f: {}, l: {}, b: [] }); if (DECL.has(K[n.kind]) || is(n, 'FirstStatement')) o.mods = mods(n);
    switch (K[n.kind]) {
      case 'FirstStatement': case 'VariableStatement': o.k = 'var'; o.f.kw = word(n.declarationList); o.l.decls = { items: vars(n.declarationList), s: S(n.declarationList), e: n.declarationList.end }; break;
      case 'ExpressionStatement': {
        const x = expr(n.expression); if (['str'].includes(x.k)) { o.k = 'code'; break; }
        Object.assign(o, { ...x, s: o.s, e: o.e, in: { s: x.s, e: x.e } }); if (x.k === 'await' && ['call'].includes(x.v.a?.k)) { Object.assign(o, x.v.a, { s: o.s, e: o.e, wait: true, in: { s: x.v.a.s, e: x.v.a.e } }); }
        o.st = true; if (!['call', 'set', 'inc', 'await', 'yield', 'delete'].includes(o.k)) { o.v = { a: x }; o.f = {}; o.l = {}; o.b = []; o.k = 'expr'; }
        // world.afterEvents.algo.subscribe(función): un bloque «Cuando…»
        if (o.k === 'call' && o.f.name?.v === 'subscribe' && o.v.obj?.k === 'prop' && o.v.obj.v.obj?.k === 'prop' && /^(before|after)Events$/.test(o.v.obj.v.obj.f.name.v) && o.l.args.items[0]?.k === 'fn' && o.l.args.items[0].b.length) { o.k = 'event'; o.when = o.v.obj.v.obj.f.name.v.slice(0, -6); o.f.event = o.v.obj.f.name; o.src = txt.slice(o.v.obj.v.obj.v.obj.s, o.v.obj.v.obj.v.obj.e); }
        break;
      }
      case 'IfStatement': { o.k = 'if'; o.v.c = expr(n.expression); o.b = [body('then', n.thenStatement)]; let x = n.elseStatement; while (x) { if (is(x, 'IfStatement')) { o.b.push(Object.assign(body('elseif', x.thenStatement, { c: expr(x.expression) }), { from: S(x) })); x = x.elseStatement; } else { o.b.push(body('else', x)); x = null; } } break; }
      case 'ForStatement': { o.k = 'for'; const i = n.initializer; if (i && is(i, 'VariableDeclarationList')) { o.f.kw = word(i); o.l.decls = { items: vars(i), ...at(i) }; } else if (i) o.v.init = expr(i); o.v.c = expr(n.condition); o.v.inc = expr(n.incrementor); const q = txt.slice(S(n), n.statement.pos); o.head = { s: S(n) + q.indexOf('('), e: n.statement.pos }; o.b = [body('do', n.statement)]; break; }
      case 'ForOfStatement': case 'ForInStatement': o.k = is(n, 'ForOfStatement') ? 'forof' : 'forin'; o.wait = !!n.awaitModifier; if (is(n.initializer, 'VariableDeclarationList')) { o.f.kw = word(n.initializer); o.f.name = f(n.initializer.declarations[0].name); o.ty = type(n.initializer.declarations[0].name); } else o.f.name = f(n.initializer); o.v.list = expr(n.expression); o.b = [body('do', n.statement)]; break;
      case 'WhileStatement': o.k = 'while'; o.v.c = expr(n.expression); o.b = [body('do', n.statement)]; break;
      case 'DoStatement': o.k = 'dowhile'; o.v.c = expr(n.expression); o.b = [body('do', n.statement)]; break;
      case 'SwitchStatement': { o.k = 'switch'; o.v.c = expr(n.expression); const cl = n.caseBlock.clauses, end = closing(n.caseBlock); o.b = [{ n: 'cases', kind: 'cases', s: S(n.caseBlock) + 1, e: end, items: cl.map((c) => { const from = c.statements.pos, x = { k: is(c, 'DefaultClause') ? 'default' : 'case', ...at(c), v: { c: expr(c.expression) }, f: {}, l: {}, b: [{ n: 'do', inline: true, s: from, e: c.end, items: list(c.statements, from, c.end) }] }; return x; }) }]; break; }
      case 'ReturnStatement': o.k = 'return'; o.v.a = expr(n.expression); break;
      case 'ThrowStatement': o.k = 'throw'; o.v.a = expr(n.expression); break;
      case 'BreakStatement': case 'ContinueStatement': o.k = is(n, 'BreakStatement') ? 'break' : 'continue'; if (n.label) o.f.label = f(n.label); break;
      case 'TryStatement': o.k = 'try'; o.b = [body('try', n.tryBlock)]; if (n.catchClause) { const c = body('catch', n.catchClause.block); c.from = S(n.catchClause); if (n.catchClause.variableDeclaration) c.name = f(n.catchClause.variableDeclaration.name); o.b.push(c); } if (n.finallyBlock) o.b.push(body('finally', n.finallyBlock)); break;
      case 'Block': o.k = 'block'; o.b = [body('do', n)]; break;
      case 'LabeledStatement': o.k = 'label'; o.f.label = f(n.label); o.b = [body('do', n.statement)]; break;
      case 'FunctionDeclaration': fn(n, o); o.k = 'func'; break;
      case 'ClassDeclaration': cls(n, o); break;
      case 'InterfaceDeclaration': o.k = 'iface'; o.f.name = f(n.name); o.b = [members(n, 'members')]; break;
      case 'TypeAliasDeclaration': o.k = 'type'; o.f.name = f(n.name); o.f.type = f(n.type); break;
      case 'EnumDeclaration': o.k = 'enum'; o.f.name = f(n.name); o.b = [members(n, 'options')]; break;
      case 'ImportDeclaration': { o.k = 'import'; o.f.from = f(n.moduleSpecifier, n.moduleSpecifier.text); const c = n.importClause; if (c) o.f.names = f(c); break; }
      case 'ExportDeclaration': o.k = 'export'; if (n.moduleSpecifier) o.f.from = f(n.moduleSpecifier, n.moduleSpecifier.text); if (n.exportClause) o.f.names = f(n.exportClause); break;
      case 'ExportAssignment': o.k = 'exportdef'; o.v.a = expr(n.expression); break;
      case 'DebuggerStatement': case 'LastStatement': o.k = 'debugger'; break;
    }
    void named; return o;
  }
  const first = /^#!.*/.exec(txt)?.[0].length ?? 0;
  return { s: first, e: txt.length, items: list(sf.statements, first, txt.length) };
}

/** Cuerpos de un nodo, también los de las funciones que lleva dentro de sus valores. */
export function* walk(n) {
  if (!n) return; yield n;
  for (const x of Object.values(n.v ?? {})) yield* walk(x); for (const l of Object.values(n.l ?? {})) for (const x of l.items) yield* walk(x.k === 'hole' ? x.v : x.k === 'chunk' ? null : x);
  for (const b of n.b ?? []) { for (const x of Object.values(b.h ?? {})) yield* walk(x); for (const x of b.items) yield* walk(x); }
}
