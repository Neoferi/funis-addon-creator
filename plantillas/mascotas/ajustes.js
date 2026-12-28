// @ts-check
/** Mascotas que se llaman con un objeto. Suben de nivel y se guardan con el jugador. */
/** @typedef {{ id: string, nombre: string, criatura: string, objeto: string, vidaPorNivel: number }} Mascota */
/** @type {Mascota[]} */
export const MASCOTAS = [
	{ id: 'lobo', nombre: 'Lobo', criatura: 'minecraft:wolf', objeto: 'minecraft:bone', vidaPorNivel: 2 },
];
/** A cuántos bloques vuelve junto a su dueño. */
export const DISTANCIA = 20;
/** Experiencia que pide cada nivel: nivel × esto. */
export const EXPERIENCIA = 10;
export const NIVEL_MAXIMO = 20;
/** Segundos hasta poder llamarla otra vez si muere. */
export const DESCANSO = 60;
