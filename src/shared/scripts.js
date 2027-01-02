/** Comprobaciones y ayudas para los scripts que no dependen del editor. */

export const SCRIPT = /^scripts\/.+\.(js|ts)$/i;
const CODE = /^scripts\/.+(?<!\.d)\.(js|ts)$/i;
/** Última línea de los .js que genera el programa: solo esos se pueden volver a escribir. */
export const MARK = '// Generado por Funis Addon Creator a partir de ';
export const isGenerated = (text) => text.trimEnd().split('\n').pop().startsWith(MARK);
export const jsOf = (rel) => rel.replace(/\.ts$/i, '.js');
export const isSource = (rel) => CODE.test(rel) && /\.ts$/i.test(rel);

/** Sustituye los comentarios (y las plantillas) por espacios sin mover nada de sitio. */
export function blank(s) {
  let out = '', i = 0;
  const gap = (n) => { out += s.slice(i, n).replace(/[^\n]/g, ' '); i = n; };
  while (i < s.length) {
    const c = s[i], d = s[i + 1];
    if (c === '/' && d === '/') { const n = s.indexOf('\n', i); gap(n < 0 ? s.length : n); } else if (c === '/' && d === '*') { const n = s.indexOf('*/', i + 2); gap(n < 0 ? s.length : n + 2); } else if (c === '`') {
      let j = i + 1;
      while (j < s.length && s[j] !== '`') j += s[j] === '\\' ? 2 : 1;
      gap(Math.min(s.length, j + 1));
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < s.length && s[j] !== c && s[j] !== '\n') j += s[j] === '\\' ? 2 : 1;
      out += s.slice(i, Math.min(s.length, j + 1)); i = j + 1;
    } else { out += c; i++; }
  }
  return out;
}

/** Módulos que importa un script: { from, at, type } con la posición del nombre. */
export function imports(text) {
  const s = blank(text), out = [];
  for (const re of [/(?:^|[;}\n])[ \t]*(?:import|export)\b([^'";=()]*?)\bfrom\s*(['"])([^'"\n]+)\2/g, /(?:^|[;}\n])[ \t]*import\s*()(['"])([^'"\n]+)\2/g, /\bimport\s*()\(\s*(['"])([^'"\n]+)\2\s*\)/g]) {
    for (const m of s.matchAll(re)) out.push({ from: m[3], at: m.index + m[0].lastIndexOf(m[2] + m[3]) + 1, type: /^\s*type\b/.test(m[1]) });
  }
  return out.sort((a, b) => a.at - b.at);
}

export function resolve(rel, from) {
  const p = rel.split('/').slice(0, -1);
  for (const s of from.split('/')) if (s === '..') { if (!p.length) return null; p.pop(); } else if (s && s !== '.') p.push(s);
  return p.join('/');
}
/** Archivo al que apunta un import relativo, o null. */
export function target(rel, from, has) {
  const p = resolve(rel, from);
  if (p === null) return null;
  const bare = p.replace(/\.js$/i, '');
  return [p, bare + '.ts', p + '.js', p + '.ts', p + '/index.js', p + '/index.ts'].find((x) => /\.(js|ts|json)$/i.test(x) && has(x)) ?? null;
}

const modulesOf = (m) => new Map((Array.isArray(m?.dependencies) ? m.dependencies : []).filter((d) => typeof d?.module_name === 'string').map((d) => [d.module_name, d.version]));
export const entryOf = (m) => (Array.isArray(m?.modules) ? m.modules : []).find((x) => x?.type === 'script' && typeof x.entry === 'string')?.entry ?? null;

/** Problemas que TypeScript no puede conocer: dependen del manifest y de los archivos del addon. */
export function checkScript(rel, text, manifest, has) {
  const out = [], mods = modulesOf(manifest);
  // Comprobado en el servidor 1.26.71: al domar, minecraft:tameable se quita y aparece minecraft:is_tamed
  if (/\btameable\b/.test(text) && !/\bis_tamed\b/.test(text)) for (const m of text.matchAll(/\.isTamed\b/g)) if (!/^\s*(\/\/|\*)|\/\/[^'"`]*$/.test(text.slice(text.lastIndexOf('\n', m.index) + 1, m.index))) out.push({ at: m.index + 1, len: 7, severity: 'warning', message: 'Un animal ya domesticado pierde minecraft:tameable, así que isTamed no llega a valer true. Mira getComponent(\'minecraft:is_tamed\').' });
  for (const i of imports(text)) {
    const add = (severity, message) => out.push({ at: i.at, len: i.from.length, severity, message });
    if (/^\.{1,2}(\/|$)/.test(i.from)) {
      if (/\.ts$/i.test(i.from) && !/\.d\.ts$/i.test(i.from)) add('error', 'El juego no lee archivos .ts: importa el .js o quita la extensión.');
      else if (!target(rel, i.from, has)) add('error', `No existe «${i.from}» en el addon.`);
    } else if (i.type) continue;
    else if (/^@minecraft\//.test(i.from)) {
      if (manifest && !mods.has(i.from) && !/^@minecraft\/(vanilla-data|math)$/.test(i.from)) add('error', `«${i.from}» no está en «dependencies» del manifest: el juego no cargará los scripts.`);
      else if (/^@minecraft\/(vanilla-data|math)$/.test(i.from)) add('error', `«${i.from}» no viene con el juego: hay que copiar su código dentro del addon.`);
    } else add('error', `El juego no conoce el módulo «${i.from}».`);
  }
  return out;
}

/** Comandos propios que registra un script: [{ name, line }]. Entiende registerCommand, el «comando» de los sistemas y las interfaces generadas. */
export function commandsOf(text) {
  const out = [], lineAt = (i) => text.slice(0, i).split('\n').length, comment = (i) => /^\s*(\/\/|\*|\/\*)/.test(text.slice(text.lastIndexOf('\n', i - 1) + 1, i));
  for (const m of text.matchAll(/(?:\bregisterCommand|\bcomando)\(\s*\{\s*(?:name|nombre):\s*(['"`])([\w.-]+:[\w.-]+)\1/g)) if (!comment(m.index)) out.push({ name: m[2], line: lineAt(m.index) });
  const ns = /^const NS = "([\w.-]+)";/m.exec(text)?.[1], own = ns && /for \(const id of (\["[^\]]*\])\) \{\s*(?:try \{\s*)?customCommandRegistry\.registerCommand\(/.exec(text);
  if (own) for (const id of JSON.parse(own[1])) out.push({ name: ns + ':' + id, line: lineAt(own.index) });
  return out;
}

/** Revisión del conjunto. sources: Map(ruta -> texto) */
export function checkAll(sources, manifest, has) {
  const out = [], entry = entryOf(manifest);
  for (const [rel, text] of sources) if (CODE.test(rel) && !isGenerated(text)) for (const p of checkScript(rel, text, manifest, has)) out.push({ rel, line: text.slice(0, p.at).split('\n').length, severity: p.severity, message: p.message });
  if (sources.size && manifest && !entry) out.push({ rel: 'manifest.json', line: 1, severity: 'warning', message: 'Hay scripts, pero el manifest no tiene un módulo «script» con su «entry»: el juego no los ejecutará.' });
  if (entry && !has(entry) && !has(entry.replace(/\.js$/i, '.ts'))) out.push({ rel: 'manifest.json', line: 1, severity: 'error', message: `El manifest arranca «${entry}», pero ese archivo no existe.` });
  if (entry) {
    const seen = new Set(), src = (r) => [r.replace(/\.js$/i, '.ts'), r].find((x) => sources.has(x)), todo = [src(entry)];
    while (todo.length) {
      const r = todo.pop();
      if (!r || seen.has(r)) continue;
      seen.add(r);
      for (const i of imports(sources.get(r))) if (i.from.startsWith('.')) { const t = target(r, i.from, has); if (t) todo.push(src(t)); }
    }
    const cmds = new Map();
    for (const rel of seen) if (sources.has(rel)) for (const c of commandsOf(sources.get(rel))) { const first = cmds.get(c.name); if (!first) cmds.set(c.name, { rel, ...c }); else out.push({ rel, line: c.line, severity: 'warning', message: `El comando «/${c.name}» ya se registra en ${first.rel}:${first.line} y el juego solo acepta uno. Cambia el nombre de uno de los dos.` }); }
    if (seen.size) for (const [rel, text] of sources) if (CODE.test(rel) && !seen.has(rel) && !isGenerated(text)) out.push({ rel, line: 1, severity: 'info', unused: true, message: 'Ningún script lo importa: el juego no lo ejecutará.' });
  }
  return out;
}

/** Cambio que añade nombres a la importación de un módulo; null si ya están todos. Devuelve { at, text }. */
export function importEdit(text, module, names) {
  const s = blank(text), esc = module.replace(/[/.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|\\n)[ \\t]*import\\s*(?!type\\b)(?:\\w+\\s*,\\s*)?\\{([^}]*)\\}\\s*from\\s*['"]${esc}['"]`).exec(s);
  if (new RegExp(`import\\s*\\*\\s*as\\s+\\w+\\s+from\\s*['"]${esc}['"]`).test(s) && !m) return null;
  const have = m ? m[1].split(',').map((x) => x.trim().split(/\s+as\s+/)[0]).filter(Boolean) : [];
  const need = names.filter((n) => !have.includes(n));
  if (!need.length) return null;
  if (!m) { const nl = text.includes('\r\n') ? '\r\n' : '\n'; return { at: /^#!/.test(text) ? text.indexOf('\n') + 1 : 0, text: `import { ${need.join(', ')} } from '${module}';${nl}` }; }
  const open = m.index + m[0].indexOf('{') + 1, end = open + m[1].trimEnd().length;
  return { at: end, text: (have.length ? (m[1].trimEnd().endsWith(',') ? ' ' : ', ') : ' ') + need.join(', ') + (have.length ? '' : ' ') };
}
/** Nombres que exporta un archivo de definiciones. */
export const exportsOf = (dts) => [...new Set([...dts.matchAll(/^export (?:declare )?(?:abstract )?(class|const|enum|function|let|interface|type) (\w+)/gm)].map((m) => m[1] + ' ' + m[2]))].map((x) => { const [kind, name] = x.split(' '); return { kind, name }; });

// ---------- Mapa de líneas entre un .ts y su .js ----------
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** Pares [línea del .js, línea del .ts], ambos desde 1, a partir de «mappings». */
export function lineMap(mappings) {
  const out = [];
  let src = 0;
  mappings.split(';').forEach((l, g) => {
    let first = 0;
    for (const seg of l.split(',')) {
      const v = [];
      let n = 0, sh = 0;
      for (const c of seg) { const d = B64.indexOf(c); n += (d & 31) * 2 ** sh; if (d & 32) sh += 5; else { v.push(n % 2 ? -(n - 1) / 2 : n / 2); n = sh = 0; } }
      if (v.length > 2) { src += v[2]; if (!first) { first = src + 1; out.push([g + 1, first]); } else if (!out.some(([a, b]) => a === g + 1 && b === src + 1)) out.push([g + 1, src + 1]); }
    }
  });
  return out;
}
export const toJs = (map, line) => { const c = map.filter(([, s]) => s >= line).sort((a, b) => a[1] - b[1] || a[0] - b[0])[0]; return c ? c[0] : line; };
export const toTs = (map, line) => { const c = map.filter(([g]) => g <= line).sort((a, b) => b[0] - a[0] || a[1] - b[1])[0]; return c ? c[1] : line; };

// ---------- Buscar y reemplazar ----------
export const TEXTUAL = /\.(json|js|ts|mcfunction|lang|material|txt|md|properties)$/i;
export function finder(query, { exact = false, word = false } = {}) {
  const q = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(word ? `(?<![\\p{L}\\p{N}_])${q}(?![\\p{L}\\p{N}_])` : q, exact ? 'gu' : 'giu');
}

/**
 * La llamada que contiene la posición at, ¿es a una función que empieza vacía («let f = () => {}») y después se cambia por otra?
 * @returns {{name:string, line:number}|null} nombre y línea donde se cambia
 */
export function replacedLater(text, at) {
  let d = 0, i = at - 1; for (; i >= 0; i--) { const c = text[i]; if (')]}'.includes(c)) d++; else if ('([{'.includes(c)) { if (!d) break; d--; } }
  if (text[i] !== '(') return null;
  const name = /(?:^|[^.\w$])([A-Za-z_$][\w$]*)\s*(?:\?\.)?$/.exec(text.slice(Math.max(0, i - 120), i))?.[1]; if (!name) return null;
  const n = name.replaceAll('$', '\\$'), first = new RegExp(`(?<![.\\w$])(?:let|var)\\s+(?:[^;\\n]*,\\s*)?${n}\\s*=\\s*(?:async\\s*)?(?:\\(\\s*\\)\\s*=>|function\\b[^(]*\\(\\s*\\))`).exec(text); if (!first) return null;
  for (const m of text.matchAll(new RegExp(`(?<![.\\w$])${n}\\s*=(?![=>])`, 'g'))) if (m.index < first.index || m.index > first.index + first[0].length) return { name, line: text.slice(0, m.index).split('\n').length };
  return null;
}
