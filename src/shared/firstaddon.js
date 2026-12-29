/** Guía «Mi primer addon»: los pasos y cuándo se dan por hechos. Se comprueba lo que pasa de verdad en el proyecto, no un clic. */
export const STEPS = [
  { id: 'create', title: 'Crea una criatura', text: 'Elige «Entidad en blanco», ponle un nombre como «mi_bicho» y pulsa «Crear». El programa escribe todos los archivos que necesita.', go: 'new_entity', act: 'Crear la criatura' },
  { id: 'paint', title: 'Píntala', text: 'En su modelo, entra en «Pintar», elige un color y pasa el pincel por encima. Cuando te guste, guarda.', go: 'paint', act: 'Abrir su modelo' },
  { id: 'life', title: 'Cámbiale la vida', text: 'En su archivo de comportamiento busca «minecraft:health», cambia «value» y «max» por otro número y guarda.', go: 'behavior', act: 'Abrir su comportamiento' },
  { id: 'check', title: 'Comprueba que no hay fallos', text: 'El programa lee todo el addon y dice qué arreglar, en qué archivo y en qué línea.', go: 'check', act: 'Revisar todo el addon' },
  { id: 'play', title: 'Pruébala en Minecraft', text: 'Abre Minecraft, edita un mundo de prueba y activa tu addon en Paquetes de comportamiento y en Paquetes de recursos. Dentro, busca el huevo de tu criatura. Usa un mundo nuevo, no el tuyo de siempre.', go: null, act: '' },
];
export const begin = (files) => ({ step: 0, before: files.filter((f) => /^entities\/.+\.json$/.test(f)), entity: null, done: false });
/** Deja solo lo válido de un avance guardado. */
export const restore = (v) => (v && typeof v === 'object' && Number.isInteger(v.step) && v.step >= 0 && v.step < STEPS.length && Array.isArray(v.before) ? { step: v.step, before: v.before.filter((x) => typeof x === 'string'), entity: typeof v.entity === 'string' ? v.entity : null, done: v.done === true } : null);
/** Siguiente estado tras algo ocurrido: { files } del BP, { saved: ruta }, { checked: errores } o { skip: true }. */
export function advance(s, ev) {
  if (s.done) return s; const id = STEPS[s.step].id, next = (more = {}) => ({ ...s, ...more, ...(s.step + 1 < STEPS.length ? { step: s.step + 1 } : { done: true }) });
  if (ev.skip) return next();
  if (id === 'create' && ev.files) { const f = ev.files.find((x) => /^entities\/.+\.json$/.test(x) && !s.before.includes(x)); return f ? next({ entity: f }) : s; }
  if (id === 'paint' && ev.saved && /^textures\/.+\.(png|tga)$/i.test(ev.saved)) return next();
  if (id === 'life' && ev.saved && (s.entity ? ev.saved === s.entity : /^entities\/.+\.json$/.test(ev.saved))) return next();
  if (id === 'check' && ev.checked === 0) return next();
  return s;
}
