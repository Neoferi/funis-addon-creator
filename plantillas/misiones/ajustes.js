// @ts-check
/**
 * Lista de misiones. Copia una y cámbiala.
 * tipo: matar (criatura) · romper (bloque) · traer (objeto que se entrega) · llegar (sitio [x, y, z] y radio)
 * No cambies el «id» de una misión que ya hayan empezado los jugadores.
 */
/** @typedef {{ tipo: 'matar' | 'romper' | 'traer', que: string, cantidad: number } | { tipo: 'llegar', sitio: [number, number, number], radio: number, dimension?: string }} Objetivo */
/** @typedef {{ id: string, nombre: string, texto: string, objetivo: Objetivo, premio: { dinero?: number, niveles?: number, objetos?: { id: string, cantidad: number }[] }, antes?: string[], repetir?: boolean }} Mision */
/** @type {Mision[]} */
export const MISIONES = [
	{ id: 'primeros_pasos', nombre: 'Primeros pasos', texto: 'Acaba con 3 zombis.', objetivo: { tipo: 'matar', que: 'minecraft:zombie', cantidad: 3 }, premio: { dinero: 25, niveles: 1 } },
	{ id: 'lenador', nombre: 'Leñador', texto: 'Trae 16 troncos de roble.', objetivo: { tipo: 'traer', que: 'minecraft:oak_log', cantidad: 16 }, premio: { objetos: [{ id: 'minecraft:iron_axe', cantidad: 1 }] }, antes: ['primeros_pasos'] },
	{ id: 'mineral', nombre: 'Bajo tierra', texto: 'Pica 8 menas de hierro.', objetivo: { tipo: 'romper', que: 'minecraft:iron_ore', cantidad: 8 }, premio: { dinero: 40 }, repetir: true },
];
/** Cuántas se pueden tener a la vez. */
export const MAXIMO = 3;
