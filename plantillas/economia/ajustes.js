// @ts-check
/** Ajustes del dinero. Cambia lo que quieras: el resto del sistema lo lee de aquí. */
export const DINERO = {
	/** Con lo que empieza cada jugador. */
	inicial: 100,
	/** Lo máximo que puede tener. */
	maximo: 1_000_000,
	/** Cómo se escribe. {0} es la cantidad. */
	texto: '§e{0} monedas§r',
	/** Lo que se gana al matar cada criatura. */
	porMatar: /** @type {Record<string, number>} */ ({ 'minecraft:zombie': 5, 'minecraft:skeleton': 5, 'minecraft:creeper': 8 }),
	/** false: no se avisa al ganar. */
	avisar: true,
};
