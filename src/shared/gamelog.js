/** Lectura del registro de contenido de Minecraft (ContentLog…txt). */
const HEAD = /^(\d\d:\d\d:\d\d)\[([^\]]{1,40})\]\[(\w{1,12})\]-(.*)$/;
const LEVEL = { error: 'error', critical: 'error', fatal: 'error', warning: 'warning', warn: 'warning', inform: 'info', info: 'info', verbose: 'verbose' };

/** Convierte líneas en entradas. Las que no empiezan por hora continúan la anterior. */
export function parseLog(lines, open = null) {
  const out = [];
  let cur = open;
  for (const l of lines) {
    const m = HEAD.exec(l);
    if (m) out.push(cur = { time: m[1], area: m[2], level: LEVEL[m[3].toLowerCase()] ?? 'info', text: m[4].trim() });
    else if (cur && l.trim() && cur.text.length < 6000) cur.text += '\n' + l.trimEnd();
  }
  return out;
}

const KIND = { behavior: 'BP', resource: 'RP' };
const near = (a, b) => a === b || (Math.min(a.length, b.length) > 7 && (a.startsWith(b) || b.startsWith(a)));
/** Índice por nombre de archivo para buscar rápido. packs: [{ id, kind, folder, files }] */
export function refIndex(packs) {
  const names = new Map(), bp = packs.find((p) => p.kind === 'BP');
  for (const p of packs) for (const rel of p.files) {
    const low = rel.toLowerCase(), n = low.split('/').pop();
    if (!names.has(n)) names.set(n, []);
    names.get(n).push({ id: p.id, kind: p.kind, folder: p.folder.toLowerCase(), rel, low });
  }
  return { names, bp: bp && { id: bp.id, files: new Set(bp.files) } };
}
/** Archivos del addon que nombra un mensaje, con su línea si la dice. */
export function refsIn(text, { names, bp }) {
  const out = [], seen = new Set();
  const add = (id, rel, line) => { const k = id + rel + (line ?? ''); if (!seen.has(k)) { seen.add(k); out.push({ id, rel, line }); } };
  // Pila de un error de script: «at función (main.js:12)» o «main.js:12:5»
  if (bp) for (const m of text.matchAll(/(?:^|[\s([-])((?:[\w.@-]+\/)*[\w.@-]+\.js):(\d+)(?::\d+)?/g)) {
    const r = 'scripts/' + m[1].replace(/^(\.\/)?(scripts\/)?/, '');
    if (bp.files.has(r)) add(bp.id, r, +m[2]);
  }
  for (const s of text.split(/\s\|\s|\n/)) {
    const m = /([^:*?"<>|]+\.(?:json|png|tga|mcfunction|lang|material|fsb|ogg|wav))\b/i.exec(s.replace(/%\w+%/g, ''));
    if (!m) continue;
    const p = m[1].replace(/\\/g, '/').trim().toLowerCase(), where = /\/(?:development_)?(behavior|resource)_packs\/([^/]+)\//.exec(p);
    const l = (names.get(p.split('/').pop()) ?? []).filter((f) => (p === f.low || p.endsWith('/' + f.low) || (!where && p.includes('/') && f.low.endsWith('/' + p))) && (!where || (KIND[where[1]] === f.kind && near(where[2], f.folder))));
    if (l.length) { const best = l.sort((a, b) => b.low.length - a.low.length)[0]; add(best.id, best.rel); }
  }
  return out.slice(0, 6);
}
