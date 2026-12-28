/** Resumen de los problemas de un addon: agrupa los avisos iguales, los ordena por gravedad y aparta los ignorados. */
export const LEVELS = ['error', 'warning', 'info'];
const LABEL = { error: 'Error', warning: 'Advertencia', info: 'Aviso leve' };
const MANY = { error: 'errores', warning: 'advertencias', info: 'avisos leves' };
const low = (s) => String(s).toLowerCase();

/** Una regla {message, file?} aparta los avisos que contienen ese texto y, si lo indica, solo en esos archivos. */
export const isIgnored = (p, rules) => rules.some((r) => r.message && low(p.message).includes(low(r.message)) && (!r.file || low(p.file).includes(low(r.file))));

/**
 * @param {{file:string, line:number, severity:string, message:string}[]} list
 * @returns {{counts:Record<string,number>, ignored:number, files:number, groups:{severity:string, message:string, count:number, places:{file:string, lines:number[]}[]}[]}}
 */
export function groupProblems(list, { ignore = [], level = 'info' } = {}) {
  const counts = { error: 0, warning: 0, info: 0 }, groups = new Map(), files = new Set(), max = LEVELS.indexOf(level);
  let ignored = 0;
  for (const p of list) {
    if (isIgnored(p, ignore)) { ignored++; continue; }
    const severity = LEVELS.includes(p.severity) ? p.severity : 'warning';
    counts[severity]++;
    if (LEVELS.indexOf(severity) > max) continue;
    files.add(p.file);
    const k = severity + '|' + p.message;
    if (!groups.has(k)) groups.set(k, { severity, message: p.message, count: 0, places: new Map() });
    const g = groups.get(k);
    g.count++;
    if (!g.places.has(p.file)) g.places.set(p.file, []);
    g.places.get(p.file).push(p.line);
  }
  return {
    counts, ignored, files: files.size,
    groups: [...groups.values()].map((g) => ({ ...g, places: [...g.places].map(([file, lines]) => ({ file, lines })) })).sort((a, b) => LEVELS.indexOf(a.severity) - LEVELS.indexOf(b.severity) || b.count - a.count),
  };
}

/** Texto corto para el asistente. */
export function printGroups(r, { level = 'info', show = 40, places = 3 } = {}) {
  const hidden = LEVELS.slice(LEVELS.indexOf(level) + 1).filter((l) => r.counts[l]);
  const out = [`${LEVELS.map((l) => `${r.counts[l]} ${MANY[l]}`).join(', ')}${r.ignored ? `, ${r.ignored} ignorados` : ''}.${hidden.length ? ` No se detallan: ${hidden.map((l) => MANY[l]).join(' ni ')}; pídelos con severity.` : ''}`];
  for (const g of r.groups.slice(0, show)) {
    out.push(`[${LABEL[g.severity]}] ${g.count > 1 ? `×${g.count} ` : ''}${g.message}`);
    for (const p of g.places.slice(0, places)) out.push(`  ${p.file}:${p.lines.slice(0, 4).join(',')}${p.lines.length > 4 ? '…' : ''}`);
    if (g.places.length > places) out.push(`  … y ${g.places.length - places} archivos más`);
  }
  if (r.groups.length > show) out.push(`… ${r.groups.length - show} avisos distintos más: acota con filter o severity.`);
  return out.join('\n');
}

/** Recorta las enumeraciones largas (sonidos, partículas…), que ocupan mucho y casi nunca hacen falta enteras. */
export function trimLists(text, keep = 12) {
  return String(text).replace(/(?:[`'"][^`'"\n]{1,120}[`'"]\s*(?:,|\|)\s*){12,}[`'"][^`'"\n]{1,120}[`'"]/g, (m) => {
    const all = m.split(/\s*(?:,|\|)\s*(?=[`'"])/);
    return all.length <= keep ? m : `${all.slice(0, keep).join(', ')} … y ${all.length - keep} más`;
  });
}
