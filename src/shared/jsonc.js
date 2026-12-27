/** Analizador JSON tolerante (comentarios, comas finales y BOM), como lo lee Minecraft. */
export function stripJsonc(src) {
  let out = '', i = src.charCodeAt(0) === 0xfeff ? 1 : 0, from = i;
  const n = src.length;
  /** Salta espacios y comentarios desde k. */
  const skip = (k) => {
    for (;;) {
      while (k < n && /\s/.test(src[k])) k++;
      if (src[k] === '/' && src[k + 1] === '/') { while (k < n && src[k] !== '\n') k++; }
      else if (src[k] === '/' && src[k + 1] === '*') { const e = src.indexOf('*/', k + 2); k = e < 0 ? n : e + 2; }
      else return k;
    }
  };
  while (i < n) {
    const c = src[i];
    if (c === '"') {
      i++;
      while (i < n && src[i] !== '"') i += src[i] === '\\' ? 2 : 1;
      i++;
    } else if (c === '/' && (src[i + 1] === '/' || src[i + 1] === '*')) {
      out += src.slice(from, i) + ' ';
      from = i = skip(i);
    } else if (c === ',') {
      const k = skip(i + 1);
      if (src[k] === '}' || src[k] === ']') { out += src.slice(from, i); from = i + 1; }
      i++;
    } else i++;
  }
  return out + src.slice(from);
}

export function parseJsonc(src) {
  try { return JSON.parse(src); } catch { return JSON.parse(stripJsonc(src)); }
}

export function tryJsonc(src) { try { return parseJsonc(src); } catch { return null; } }
