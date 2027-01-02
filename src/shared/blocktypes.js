/** Programación visual: qué hay disponible en cada sitio y qué se puede hacer con cada valor, según los tipos instalados de Minecraft y los del propio addon. */
const FALL = { Player: 'world.getAllPlayers()[0]', Entity: "world.getDimension('overworld').getEntities()[0]", Dimension: "world.getDimension('overworld')", Block: "world.getDimension('overworld').getBlock({ x: 0, y: 64, z: 0 })", ItemStack: "new ItemStack('minecraft:stick', 1)", World: 'world', System: 'system', Vector3: '{ x: 0, y: 64, z: 0 }', DimensionLocation: "{ dimension: world.getDimension('overworld'), x: 0, y: 64, z: 0 }", BlockPermutation: "BlockPermutation.resolve('minecraft:stone')", Container: "world.getAllPlayers()[0].getComponent('minecraft:inventory').container", ItemType: "'minecraft:stick'", EntityType: "'minecraft:pig'", BlockType: "'minecraft:stone'", MolangVariableMap: 'new MolangVariableMap()', BlockVolume: 'new BlockVolume({ x: 0, y: 64, z: 0 }, { x: 4, y: 68, z: 4 })', BlockVolumeBase: 'new BlockVolume({ x: 0, y: 64, z: 0 }, { x: 4, y: 68, z: 4 })', ScoreboardObjective: "world.scoreboard.addObjective('puntos', 'Puntos')", Scoreboard: 'world.scoreboard', ScreenDisplay: 'world.getAllPlayers()[0].onScreenDisplay', Camera: 'world.getAllPlayers()[0].camera' };
const low = (s) => s[0].toLowerCase() + s.slice(1);

export function typesOf(ts, program) {
  const checker = program.getTypeChecker(), F = ts.TypeFlags, K = ts.SyntaxKind;
  const safe = (f, d) => { try { return f(); } catch { return d; } }, text = (t) => safe(() => checker.typeToString(t, undefined, 0).slice(0, 90), '');
  const parts = (t) => (t.isUnion?.() ? t.types : [t]).filter((x) => !(x.flags & (F.Undefined | F.Null)));
  /** Nombres de la clase y de sus padres. */
  const names = (t, deep = 0) => parts(t).flatMap((x) => { const s = x.aliasSymbol?.name ?? x.symbol?.name, b = deep < 6 && x.isClassOrInterface?.() ? safe(() => checker.getBaseTypes(x), []) : []; return [s, ...b.flatMap((y) => names(y, deep + 1))]; }).filter(Boolean);
  const files = () => program.getSourceFiles().filter((f) => /node_modules\/@minecraft\/[\w-]+\/index\.d\.ts$/.test(f.fileName));
  const modOf = (f) => /node_modules\/(@minecraft\/[\w-]+)\//.exec(f.fileName)[1];
  const exportsOf = (f) => { const m = checker.getSymbolAtLocation(f); return m ? checker.getExportsOfModule(m) : []; };
  const nodeAt = (sf, pos) => { let n = sf; for (;;) { const c = n.forEachChild((x) => (x.pos <= pos && x.end >= pos ? x : undefined)); if (!c) return n; n = c; } };
  const exact = (sf, s, e) => { let hit = null; const go = (n) => { if (n.getStart(sf) === s && n.end === e) hit = n; n.forEachChild((c) => { if (c.pos <= s && c.end >= e) go(c); }); }; go(sf); return hit; };
  const doc = (s) => safe(() => ts.displayPartsToString?.(s.getDocumentationComment(checker)) ?? s.getDocumentationComment(checker).map((x) => x.text).join(''), '').replace(/\s*\n\s*/g, ' ').trim().slice(0, 300);
  const old = (s) => safe(() => s.getJsDocTags(checker).some((t) => t.name === 'deprecated'), false);

  /** Valores con nombre que se pueden usar en ese punto, del más cercano al más lejano. */
  function scope(sf, pos) {
    const node = nodeAt(sf, pos), out = [], seen = new Set();
    for (const s of safe(() => checker.getSymbolsInScope(node, ts.SymbolFlags.Variable | ts.SymbolFlags.Function | ts.SymbolFlags.Alias | ts.SymbolFlags.Class), [])) {
      const d = s.declarations?.[0]; if (!d || seen.has(s.name)) continue; const own = d.getSourceFile() === sf; if (!own) continue;
      const fn = d.kind === K.FunctionDeclaration || d.kind === K.ClassDeclaration, imp = d.kind === K.ImportSpecifier || d.kind === K.ImportClause || d.kind === K.NamespaceImport; if (!fn && !imp && d.pos >= pos) continue; if (!fn && !imp && d.kind !== K.Parameter && d.pos <= pos && d.end >= pos) continue;
      seen.add(s.name); const t = safe(() => checker.getTypeOfSymbolAtLocation(s, node)); if (!t) continue; out.push({ code: s.name, t, at: imp ? -1 : d.pos, kind: fn ? 'fn' : imp ? 'imp' : 'var' });
    }
    return out.sort((a, b) => b.at - a.at);
  }
  /** Los mismos y, de los objetos, lo que llevan dentro. */
  function values(sf, pos) {
    const out = []; for (const v of scope(sf, pos)) {
      if (v.kind === 'imp' && !/^(world|system)$/.test(v.code)) { const t = text(v.t); if (!/^typeof /.test(t)) out.push(v); continue; }
      out.push(v); if (v.kind !== 'var' || parts(v.t).length !== 1 || !(v.t.flags & F.Object) || checker.isArrayType(v.t)) continue;
      const props = safe(() => checker.getPropertiesOfType(v.t), []).slice(0, 60); for (const p of props) { const d = p.valueDeclaration; if (!d || ![K.PropertyDeclaration, K.PropertySignature, K.GetAccessor].includes(d.kind) || p.name.startsWith('_') || /^private/.test(d.modifiers?.map((m) => m.getText?.() ?? '').join(' ') ?? '')) continue; const t = checker.getTypeOfSymbolAtLocation(p, nodeAt(sf, pos)); out.push({ code: `${v.code}.${p.name}`, t, at: v.at, kind: 'prop' }); }
    }
    return out;
  }
  const find = (sf, pos, want) => { const l = values(sf, pos), hit = l.find((v) => v.kind !== 'fn' && parts(v.t).length && names(v.t).includes(want)); return hit?.code ?? null; };
  /** Valor de partida para un tipo. */
  function start(t, deep = 0, pick = null) {
    const all = parts(t); if (!all.length) return 'undefined'; const s0 = t.aliasSymbol?.name; if (s0 && pick?.(s0)) return pick(s0);
    for (const x of all) { const n = x.symbol?.name; const c = n && pick?.(n); if (c) return c; }
    const lit = all.find((x) => x.isStringLiteral?.()); if (lit) return `'${lit.value}'`; const nl = all.find((x) => x.isNumberLiteral?.()); if (nl && !(nl.flags & F.EnumLiteral)) return String(nl.value);
    for (const x of all) if (x.flags & F.EnumLiteral && x.symbol) { const p = x.symbol.parent ?? x.symbol; if (p.name !== x.symbol.name) return `${p.name}.${x.symbol.name}`; }
    const x = all.find((y) => y.flags & (F.String | F.Number | F.Boolean | F.BooleanLiteral)) ?? all[0]; if (x.flags & F.String) return "''"; if (x.flags & F.Number) return '1'; if (x.flags & (F.Boolean | F.BooleanLiteral)) return 'true'; if (x.flags & (F.Any | F.Unknown)) return "''"; if (x.flags & F.TypeParameter) return "''";
    if (checker.isArrayType(x) || checker.isTupleType?.(x)) return '[]'; const sig = x.getCallSignatures?.()[0]; if (sig) return `(${sig.parameters.map((p) => p.name).join(', ')}) => {\n\t\n}`;
    const n = x.symbol?.name; if (n && FALL[n]) return FALL[n]; if (x.isClass?.()) return `/* ${n} */ undefined`; if (deep > 2) return '{}';
    const need = safe(() => checker.getPropertiesOfType(x), []).filter((p) => !(p.flags & ts.SymbolFlags.Optional)).slice(0, 8); return need.length ? `{ ${need.map((p) => `${/^[\w$]+$/.test(p.name) ? p.name : `'${p.name}'`}: ${start(checker.getTypeOfSymbol(p), deep + 1, pick)}`).join(', ')} }` : '{}';
  }
  const params = (sig) => sig.parameters.map((p) => { const d = p.valueDeclaration, t = checker.getTypeOfSymbol(p); return { name: p.name, t, ty: text(t), opt: !!(d?.questionToken || d?.initializer), rest: !!d?.dotDotDotToken }; });
  const call = (sig, pick) => params(sig).filter((p) => !p.opt && !p.rest).map((p) => start(p.t, 0, pick)).join(', ');

  /** Cambia los {{Tipo}} de una plantilla por algo que exista ahí. */
  function fill(sf, pos, code) { const l = values(sf, pos), pick = (n) => l.find((v) => v.kind !== 'fn' && names(v.t).includes(n))?.code; return code.replace(/\{\{(\w+)(?:\|([^{}]*))?\}\}/g, (_, n, d) => { const hit = pick(n); if (hit) return hit; if (n === 'Vector3') { const e = pick('Player') ?? pick('Entity') ?? pick('Block'); if (e) return e + '.location'; } return d ?? FALL[n] ?? low(n); }); }
  /** Importaciones que le faltan a un código: [[módulo, nombres]]. */
  function needs(sf, code) {
    const used = new Set([...code.replace(/\/\*[\s\S]*?\*\/|\/\/.*|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, '').matchAll(/(?<![.\w$])([A-Z]\w+|world|system)\b(?!\s*:(?!:))/g)].map((m) => m[1])), have = new Set(scope(sf, sf.end).map((v) => v.code)), out = [];
    for (const f of files()) { const l = exportsOf(f).filter((s) => used.has(s.name) && !have.has(s.name)).map((s) => s.name); if (l.length) { out.push([modOf(f), l]); for (const n of l) used.delete(n); } } return out;
  }
  /** Lo que se puede sacar de un valor o hacer con él. */
  function members(sf, s, e) {
    const n = exact(sf, s, e); if (!n) return []; const t = checker.getNonNullableType(checker.getTypeAtLocation(n)), pick = ((l) => (x) => l.find((v) => v.kind !== 'fn' && names(v.t).includes(x))?.code)(values(sf, s)), maybe = t !== checker.getTypeAtLocation(n);
    return safe(() => checker.getPropertiesOfType(checker.getApparentType(t)), []).filter((p) => !p.name.startsWith('_') && !/^(#|private )/.test(p.name) && !(p.valueDeclaration?.modifiers ?? []).some((m) => m.kind === K.PrivateKeyword)).slice(0, 250).map((p) => { const pt = checker.getTypeOfSymbolAtLocation(p, n), sig = pt.getCallSignatures()[0], cls = p.declarations?.[0]?.parent?.name?.text; return { name: p.name, sym: (cls ? cls + '.' : '') + p.name, code: (maybe ? '?.' : '.') + p.name + (sig ? `(${call(sig, pick)})` : ''), call: !!sig, ty: text(sig ? sig.getReturnType() : pt), sig: sig && params(sig).map((x) => x.name + (x.opt ? '?' : '')).join(', '), doc: doc(p), old: old(p) || undefined }; }).sort((a, b) => a.name.localeCompare(b.name));
  }
  /** Todo lo que ofrecen los módulos instalados. */
  function catalog() {
    const out = []; for (const f of files()) { const mod = modOf(f); for (let s of exportsOf(f)) {
      if (s.flags & ts.SymbolFlags.Alias) s = checker.getAliasedSymbol(s); const d = s.declarations?.[0]; if (!d) continue;
      if (d.kind === K.EnumDeclaration) { out.push({ mod, cls: s.name, name: s.name, kind: 'enum', code: `${s.name}.${d.members[0]?.name.text ?? ''}`, all: d.members.map((m) => m.name.text ?? ''), doc: doc(s) }); continue; }
      if (d.kind === K.FunctionDeclaration) { const sig = checker.getTypeOfSymbolAtLocation(s, d).getCallSignatures()[0]; if (sig) out.push({ mod, cls: '', name: s.name, kind: 'call', ty: text(sig.getReturnType()), code: `${s.name}(${call(sig)})`, sig: params(sig).map((x) => x.name).join(', '), doc: doc(s) }); continue; }
      if (d.kind !== K.ClassDeclaration && d.kind !== K.InterfaceDeclaration) continue; const cls = d.kind === K.ClassDeclaration, it = checker.getDeclaredTypeOfSymbol(s), st = cls && checker.getTypeOfSymbolAtLocation(s, d);
      if (cls) { const c = safe(() => st.getConstructSignatures()[0]); if (c && d.members.some((m) => m.kind === K.Constructor && !(m.modifiers ?? []).some((x) => x.kind === K.PrivateKeyword))) out.push({ mod, cls: s.name, name: 'new', kind: 'new', ty: s.name, code: `new ${s.name}(${call(c)})`, sig: params(c).map((x) => x.name).join(', '), doc: doc(s) }); }
      for (const m of d.members) { const ms = m.symbol, nm = m.name?.text; if (!ms || !nm || (m.modifiers ?? []).some((x) => x.kind === K.PrivateKeyword)) continue; const stat = (m.modifiers ?? []).some((x) => x.kind === K.StaticKeyword), t = checker.getTypeOfSymbolAtLocation(ms, d), sig = m.kind === K.MethodDeclaration || m.kind === K.MethodSignature ? t.getCallSignatures()[0] : null; if (!cls && !sig && !/Events?$/.test(s.name)) continue; out.push({ mod, cls: s.name, name: nm, kind: sig ? 'call' : 'prop', ro: (m.modifiers ?? []).some((x) => x.kind === K.ReadonlyKeyword) || undefined, ty: text(sig ? sig.getReturnType() : t), code: `${stat ? s.name : `{{${s.name}}}`}.${nm}${sig ? `(${call(sig)})` : ''}`, sig: sig && params(sig).map((x) => x.name + (x.opt ? '?' : '')).join(', '), doc: doc(ms), old: old(ms) || undefined }); }
      void it; } } return out;
  }
  /** Textos que admite un sitio, si el tipo los enumera. */
  const choices = (sf, s, e) => { const n = exact(sf, s, e), t = n && safe(() => checker.getContextualType(n)); if (!t) return []; const out = []; for (const x of parts(t)) { if (x.isStringLiteral?.() && !(x.flags & F.EnumLiteral)) out.push(`'${x.value}'`); else if (x.flags & F.EnumLiteral && x.symbol?.parent) out.push(`${x.symbol.parent.name}.${x.symbol.name}`); else if (x.symbol && x.flags & F.Enum) for (const m of x.symbol.exports?.values() ?? []) out.push(`${x.symbol.name}.${m.name}`); } return [...new Set(out)].slice(0, 400); };
  /** Datos que admite un grupo «{ }» en su sitio. */
  const props = (sf, s, e) => { const n = exact(sf, s, e), t = n && safe(() => checker.getContextualType(n)); return !t ? [] : parts(t).flatMap((x) => safe(() => checker.getPropertiesOfType(x), [])).filter((p, i, a) => a.findIndex((q) => q.name === p.name) === i && !(p.flags & ts.SymbolFlags.Method)).slice(0, 120).map((p) => { const y = checker.getTypeOfSymbolAtLocation(p, n); return { name: p.name, ty: text(y), code: start(y), doc: doc(p) }; }); };
  const wanted = (sf, s, e) => { const n = exact(sf, s, e), t = n && safe(() => checker.getContextualType(n)); return t ? text(t) : ''; };
  /** Para el menú de un valor: lo que hay cerca, primero lo que encaja. */
  function near(sf, pos, s = -1, e = -1) { const n = s >= 0 && exact(sf, s, e), want = n && safe(() => checker.getContextualType(n)); return values(sf, pos).map((v) => ({ code: v.code, ty: text(v.t), kind: v.kind, ok: want ? safe(() => checker.isTypeAssignableTo(checker.getNonNullableType(v.t), want), false) && !(want.flags & (F.Any | F.Unknown)) : false })).slice(0, 400); }
  return { scope, values, find, fill, needs, members, catalog, choices, wanted, near, start, props };
}
