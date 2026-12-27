/**
 * Traductor. Al compilar, scripts/texts.js cambia los textos del programa por llamadas a __t.
 * Los textos del idioma elegido están en globalThis.__texts antes de que se cargue el resto; sin ellos se ve el español.
 */
// En los hilos de la interfaz el idioma llega en su dirección
if (typeof importScripts === 'function') { const l = new URLSearchParams(globalThis.location?.search).get('lang'); if (/^(en|it|zh|ja|pt)$/.test(l)) importScripts(`./i18n/${l}.js`); }

export function __t(text, ...args) {
  const s = globalThis.__texts?.[text] ?? text;
  return args.length ? s.replace(/\{(\d+)\}/g, (m, i) => (i < args.length ? String(args[i]) : m)) : s;
}
