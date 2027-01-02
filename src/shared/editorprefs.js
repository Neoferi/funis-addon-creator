/** Preferencias del editor de código, con su valor de fábrica. */
export const SIZES = [10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28];
export const DEFAULTS = { formatJson: true, formatJs: false, wrap: false, size: 14, auto: false, tabs: true, inline: false };
/** Deja solo lo que es válido. */
export function cleanEditor(v) {
  const out = { ...DEFAULTS };
  for (const k of Object.keys(out)) if (typeof v?.[k] === typeof out[k] && (k !== 'size' || SIZES.includes(v[k]))) out[k] = v[k];
  return out;
}
