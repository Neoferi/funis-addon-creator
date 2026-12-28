// @ts-check
/** Mazmorra de salas al azar. Con la misma semilla sale siempre igual. */
export const MAZMORRA = {
	/** Salas, contando la entrada y la del final. */
	salas: 8,
	/** Medidas de una sala por dentro, en bloques. El ancho y el fondo, impares. */
	ancho: 13, alto: 6, fondo: 13,
	/** Dónde se construye: muy lejos y muy alto, para no tocar el terreno. */
	sitio: { x: 0, y: 200, z: 0 }, dimension: 'minecraft:overworld',
	bloques: { suelo: 'minecraft:polished_deepslate', pared: 'minecraft:deepslate_bricks', techo: 'minecraft:deepslate_tiles', luz: 'minecraft:sea_lantern' },
	/** Estructuras propias en lugar de salas de bloques, o []. Tienen que medir lo mismo que una sala con sus paredes. */
	estructuras: /** @type {string[]} */ ([]),
	/** Criaturas de las salas normales. Salen al entrar. */
	criaturas: [{ id: 'minecraft:zombie', cantidad: 3 }, { id: 'minecraft:skeleton', cantidad: 2 }, { id: 'minecraft:cave_spider', cantidad: 3 }],
	/** Lo que espera en la última sala. */
	final: 'addon:jefe',
	/** Cofre de las salas de tesoro y del final. */
	botin: 'chests/simple_dungeon',
	/** Una de cada tantas salas es de tesoro. */
	tesoro: 4,
	/** Minutos hasta que se cierra sola. */
	minutos: 20,
};
