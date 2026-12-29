/** Escenas de prueba para partículas: bloques contra los que chocan, luz y sitio de un localizador. */
const box = (min, max, id = 'stone', liquid = false) => ({ min, max, id, ...(liquid && { liquid }) });
/** Medidas en bloques, con el emisor en el centro. */
export const SCENES = [
  ['suelo', 'Solo el suelo', []],
  ['pared', 'Junto a una pared', [box([1, 0, -2], [2, 3, 2])]],
  ['escalon', 'Escalones', [box([0.5, 0, -1.5], [1.5, 0.5, 1.5]), box([1.5, 0, -1.5], [2.5, 1, 1.5]), box([2.5, 0, -1.5], [3.5, 1.5, 1.5])]],
  ['pasillo', 'Dentro de un pasillo', [box([-2.5, 0, -2], [-1.5, 3, 2]), box([1.5, 0, -2], [2.5, 3, 2]), box([-2.5, 3, -2], [2.5, 4, 2])]],
  ['columna', 'Con columnas', [box([1, 0, 1], [2, 3, 2]), box([-2, 0, 1], [-1, 3, 2]), box([1, 0, -2], [2, 3, -1]), box([-2, 0, -2], [-1, 3, -1])]],
  ['agua', 'Dentro del agua', [box([-2, 0, -2], [2, 2.5, 2], 'water', true)]],
  ['lava', 'Sobre lava', [box([-2, 0, -2], [2, 0.8, 2], 'lava', true)]],
];
export const blocksOf = (id) => SCENES.find(([k]) => k === id)?.[2] ?? [];
/** Cuánto se ve con un nivel de luz de 0 a 15. Curva aproximada: Minecraft no publica la suya para Bedrock. */
export const brightness = (level) => { const t = Math.min(15, Math.max(0, level)) / 15; return 0.05 + 0.95 * (t / (4 - 3 * t)); };

const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
/**
 * Ejes del emisor a partir de los del hueso en la vista (columnas de su matriz).
 * Unido a un localizador, X e Y salen invertidos; unido a la criatura entera, X y Z. Así lo mide Wintersky; falta comprobarlo en el juego.
 */
export function emitterAxes(cols, locator) { const [x, y, z] = cols.map(norm), neg = (v) => v.map((n) => -n || 0); return locator ? [neg(x), neg(y), z] : [neg(x), y, neg(z)]; }
