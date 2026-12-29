// @ts-check
/** Oleadas de criaturas alrededor de un sitio. */
/** @typedef {{ criaturas: { id: string, cantidad: number }[], descanso: number, texto?: string }} Oleada */
/** @type {Oleada[]} */
export const OLEADAS = [
	{ criaturas: [{ id: 'minecraft:zombie', cantidad: 5 }], descanso: 5 },
	{ criaturas: [{ id: 'minecraft:zombie', cantidad: 6 }, { id: 'minecraft:skeleton', cantidad: 3 }], descanso: 8 },
	{ criaturas: [{ id: 'minecraft:husk', cantidad: 6 }, { id: 'minecraft:vindicator', cantidad: 2 }], descanso: 0, texto: 'La última' },
];
/** A qué distancia salen y hasta dónde cuenta un jugador como participante, en bloques. */
export const RADIO = { salir: 10, jugar: 32 };
/** Segundos sin nadie cerca para darla por perdida. */
export const ABANDONO = 20;
/** Lo más que puede durar una oleada, en segundos: por si una criatura se queda atascada. */
export const LIMITE = 240;
export const PREMIO = { niveles: 5, /** Tabla de botín que se suelta al ganar, o ''. */ botin: 'chests/simple_dungeon' };
