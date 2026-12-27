export const MISIONES = [
    { id: 'primera', cuenta: 'atrapadas', meta: 1, premio: { item: 'luci:frasco', cantidad: 2 } },
    { id: 'arcoiris', cuenta: 'colores', meta: 3, premio: { item: 'luci:flor_luna', cantidad: 8 } },
    { id: 'libre', cuenta: 'soltadas', meta: 5, premio: { item: 'luci:polvo_luz', cantidad: 12 } },
    { id: 'farolero', cuenta: 'faroles', meta: 4, premio: { item: 'minecraft:iron_ingot', cantidad: 6 } },
    { id: 'experta', cuenta: 'atrapadas', meta: 20, premio: { item: 'luci:farol', cantidad: 3 } },
    { id: 'maestra', cuenta: 'faroles', meta: 16, premio: { item: 'minecraft:diamond', cantidad: 3 } },
];
export const nuevo = () => ({ v: 1, atrapadas: 0, soltadas: 0, faroles: 0, colores: [0, 0, 0], premios: [], avisos: true });
const entero = (n) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
/** Lee lo guardado. Un dato dañado empieza de cero sin romper el resto. */
export function leer(texto) {
    const d = nuevo();
    if (typeof texto !== 'string')
        return d;
    let g;
    try {
        g = JSON.parse(texto);
    }
    catch {
        return d;
    }
    if (!g || typeof g !== 'object')
        return d;
    d.atrapadas = entero(g.atrapadas);
    d.soltadas = entero(g.soltadas);
    d.faroles = entero(g.faroles);
    if (Array.isArray(g.colores))
        d.colores = d.colores.map((_, i) => entero(g.colores[i]));
    if (Array.isArray(g.premios))
        d.premios = MISIONES.map((m) => m.id).filter((id) => g.premios.includes(id));
    d.avisos = g.avisos !== false;
    return d;
}
export function atrapada(d, color) { return { ...d, atrapadas: d.atrapadas + 1, colores: d.colores.map((n, i) => n + (i === color ? 1 : 0)) }; }
export const sumar = (d, cuenta) => ({ ...d, [cuenta]: d[cuenta] + 1 });
export function progreso(d, m) { return Math.min(m.meta, m.cuenta === 'colores' ? d.colores.filter((n) => n > 0).length : d[m.cuenta]); }
export const estado = (d, m) => (d.premios.includes(m.id) ? 'recogida' : progreso(d, m) >= m.meta ? 'lista' : 'pendiente');
/** Marca el premio como recogido. Devuelve null si todavía no toca o ya se recogió. */
export const recoger = (d, m) => (estado(d, m) === 'lista' ? { ...d, premios: [...d.premios, m.id] } : null);
/** Un color válido, venga lo que venga. */
export const color = (n) => Math.min(2, entero(n));
// Generado por Funis Addon Creator a partir de reglas.ts
