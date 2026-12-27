/** Las reglas, sin nada de Minecraft: se pueden probar fuera del juego. */
export type Cuenta = 'atrapadas' | 'soltadas' | 'faroles';
export interface Datos { v: 1; atrapadas: number; soltadas: number; faroles: number; colores: number[]; premios: string[]; avisos: boolean }
export interface Mision { id: string; cuenta: Cuenta | 'colores'; meta: number; premio: { item: string; cantidad: number } }

export const MISIONES: Mision[] = [
  { id: 'primera', cuenta: 'atrapadas', meta: 1, premio: { item: 'luci:frasco', cantidad: 2 } },
  { id: 'arcoiris', cuenta: 'colores', meta: 3, premio: { item: 'luci:flor_luna', cantidad: 8 } },
  { id: 'libre', cuenta: 'soltadas', meta: 5, premio: { item: 'luci:polvo_luz', cantidad: 12 } },
  { id: 'farolero', cuenta: 'faroles', meta: 4, premio: { item: 'minecraft:iron_ingot', cantidad: 6 } },
  { id: 'experta', cuenta: 'atrapadas', meta: 20, premio: { item: 'luci:farol', cantidad: 3 } },
  { id: 'maestra', cuenta: 'faroles', meta: 16, premio: { item: 'minecraft:diamond', cantidad: 3 } },
];
export const nuevo = (): Datos => ({ v: 1, atrapadas: 0, soltadas: 0, faroles: 0, colores: [0, 0, 0], premios: [], avisos: true });
const entero = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/** Lee lo guardado. Un dato dañado empieza de cero sin romper el resto. */
export function leer(texto: unknown): Datos {
  const d = nuevo();
  if (typeof texto !== 'string') return d;
  let g: any;
  try { g = JSON.parse(texto); } catch { return d; }
  if (!g || typeof g !== 'object') return d;
  d.atrapadas = entero(g.atrapadas); d.soltadas = entero(g.soltadas); d.faroles = entero(g.faroles);
  if (Array.isArray(g.colores)) d.colores = d.colores.map((_, i) => entero(g.colores[i]));
  if (Array.isArray(g.premios)) d.premios = MISIONES.map((m) => m.id).filter((id) => g.premios.includes(id));
  d.avisos = g.avisos !== false;
  return d;
}
export function atrapada(d: Datos, color: number): Datos { return { ...d, atrapadas: d.atrapadas + 1, colores: d.colores.map((n, i) => n + (i === color ? 1 : 0)) }; }
export const sumar = (d: Datos, cuenta: Cuenta): Datos => ({ ...d, [cuenta]: d[cuenta] + 1 });
export function progreso(d: Datos, m: Mision): number { return Math.min(m.meta, m.cuenta === 'colores' ? d.colores.filter((n) => n > 0).length : d[m.cuenta]); }
export type Estado = 'pendiente' | 'lista' | 'recogida';
export const estado = (d: Datos, m: Mision): Estado => (d.premios.includes(m.id) ? 'recogida' : progreso(d, m) >= m.meta ? 'lista' : 'pendiente');
/** Marca el premio como recogido. Devuelve null si todavía no toca o ya se recogió. */
export const recoger = (d: Datos, m: Mision): Datos | null => (estado(d, m) === 'lista' ? { ...d, premios: [...d.premios, m.id] } : null);
/** Un color válido, venga lo que venga. */
export const color = (n: unknown): number => Math.min(2, entero(n));
