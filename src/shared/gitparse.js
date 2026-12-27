/** Lee lo que contesta git y decide qué ajustes de un repositorio son inofensivos. */

/**
 * Ajustes que no pueden ejecutar programas ni sacar archivos del addon. Es una lista cerrada:
 * git añade ajustes nuevos y uno desconocido tiene que considerarse peligroso.
 */
const SAFE = /^(core\.(repositoryformatversion|filemode|bare|logallrefupdates|symlinks|ignorecase|autocrlf|eol|safecrlf|longpaths|precomposeunicode|protectntfs|quotepath|abbrev|compression)|user\.(name|email)|remote\..+\.(url|pushurl|fetch|push|tagopt|prune|gh-resolved)|branch\..+\.(remote|merge|rebase|description|pushremote|vscode-merge-base|github-pr-owner-number|gh-merge-base)|pull\.(rebase|ff)|push\.(default|autosetupremote|followtags)|fetch\.prune|merge\.(ff|conflictstyle)|init\.defaultbranch|gui\..+|color\..+|commit\.(cleanup|verbose)|gc\.auto)$/;
/** @param {string} names respuesta de «git config --list --name-only -z» */
export const riskyKeys = (names) => [...new Set(names.split('\0').filter((k) => k && !SAFE.test(k.toLowerCase())))];

/** ¿Este .gitattributes hace pasar archivos por un programa (como Git LFS)? */
export const usesFilters = (text) => text.split(/\r?\n/).some((l) => !/^\s*#/.test(l) && /\sfilter=/.test(l));

const STATE = (x, y) => (x === 'U' || y === 'U' ? 'conflict' : y === 'D' || (x === 'D' && y === '.') ? 'deleted' : x === 'A' ? 'new' : 'changed');
/** Respuesta de «git status --porcelain=v2 -z --branch». */
export function parseStatus(out) {
  const r = { branch: null, commit: null, files: [] };
  for (const l of out.split('\0')) {
    if (l.startsWith('# branch.head ')) r.branch = l.slice(14) === '(detached)' ? null : l.slice(14);
    else if (l.startsWith('# branch.oid ')) r.commit = l.slice(13) === '(initial)' ? null : l.slice(13);
    else if (l[0] === '?') r.files.push({ rel: l.slice(2), state: 'new' });
    else if (l[0] === 'u') r.files.push({ rel: l.split(' ').slice(10).join(' '), state: 'conflict' });
    else if (l[0] === '1') r.files.push({ rel: l.split(' ').slice(8).join(' '), state: STATE(l[2], l[3]) });
  }
  // Borrado del índice pero todavía en el disco: git lo da dos veces
  const by = new Map();
  for (const f of r.files) by.set(f.rel, by.has(f.rel) ? { rel: f.rel, state: 'changed' } : f);
  r.files = [...by.values()].sort((a, b) => a.rel.localeCompare(b.rel));
  return r;
}

/** Respuesta de «git log -z --format=%H%n%at%n%an%n%s». */
export const parseLog = (out) => out.split('\0').filter(Boolean).map((x) => { const [hash, time, author, ...m] = x.replace(/^\n/, '').split('\n'); return { hash, time: +time * 1000, author, message: m.join(' ') }; });

/** Respuesta de «git diff-tree --name-status -z». */
export function parseNames(out) {
  const p = out.split('\0'), l = [];
  for (let i = 0; i + 1 < p.length; i += 2) l.push({ rel: p[i + 1], state: { A: 'new', D: 'deleted' }[p[i][0]] ?? 'changed' });
  return l;
}

export const HASH = /^[0-9a-f]{40}([0-9a-f]{24})?$/;
/** Motivo por el que un nombre de rama no vale, o null. */
export const badBranch = (n) => (typeof n === 'string' && n.length < 100 && /^[\p{L}\p{N}_][\p{L}\p{N}_./-]*$/u.test(n) && !/\.\.|\/\/|\/$|\.$|\.lock(\/|$)|\/\./.test(n) && n !== 'HEAD' ? null : 'Usa letras, números, guiones y puntos, sin espacios');
