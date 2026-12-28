/** Medidas escritas con operaciones: «16/3», «(4+2)*1,5», «+=2», «*2». Sin eval. */
const PRIOR = { '+': 1, '-': 1, '*': 2, '/': 2 };
/** @param now valor actual, para «*2», «/2», «+=1» y «-=1». Devuelve null si no se entiende. */
export function calc(text, now = 0) {
  let s = String(text ?? '').trim().replace(/(\d),(\d)/g, '$1.$2').replace(/[×x]/g, '*').replace(/÷/g, '/');
  if (!s || s.length > 200) return null;
  const rel = /^([*/]|[-+*/]=)(.*)$/.exec(s);
  if (rel) { const v = calc(rel[2]); if (v === null) return null; const r = { '+': now + v, '-': now - v, '*': now * v, '/': now / v }[rel[1][0]]; return Number.isFinite(r) ? r : null; }
  const parts = s.match(/\d+\.?\d*(?:e[-+]?\d+)?|\.\d+|[-+*/()]|\S/gi) ?? [], out = [], ops = [];
  let value = false; // ¿lo último fue un valor?
  const run = () => { const o = ops.pop(); if (o === '~') { if (!out.length) return false; out.push(-out.pop()); return true; } const b = out.pop(), a = out.pop(); if (a === undefined || b === undefined) return false; out.push({ '+': a + b, '-': a - b, '*': a * b, '/': a / b }[o]); return true; };
  for (const p of parts) {
    if (/^[\d.]/.test(p)) { if (value || !Number.isFinite(+p)) return null; out.push(+p); value = true; } else if (p === '(') { if (value) return null; ops.push(p); } else if (p === ')') {
      if (!value) return null;
      while (ops.length && ops.at(-1) !== '(') if (!run()) return null;
      if (ops.pop() !== '(') return null;
    } else if (PRIOR[p]) {
      if (!value) { if (p === '-') ops.push('~'); else if (p !== '+') return null; continue; }
      while (ops.length && ops.at(-1) !== '(' && (ops.at(-1) === '~' || PRIOR[ops.at(-1)] >= PRIOR[p])) if (!run()) return null;
      ops.push(p); value = false;
    } else return null;
  }
  if (!value) return null;
  while (ops.length) { if (ops.at(-1) === '(' || !run()) return null; }
  return out.length === 1 && Number.isFinite(out[0]) ? out[0] : null;
}
