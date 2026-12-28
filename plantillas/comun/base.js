// @ts-check
/** Piezas que comparten los sistemas. No hace falta cambiar nada aquí. */
import { system, world } from '@minecraft/server';

/** Ejecuta algo sin que un fallo detenga lo demás. El error sale en el registro con el nombre del sistema. */
export function seguro(/** @type {string} */ nombre, /** @type {() => void} */ hacer) {
	try { hacer(); } catch (e) { console.error(`[${nombre}] ${e instanceof Error ? `${e.message}\n${e.stack}` : e}`); }
}

/** Repite algo cada tantos ticks. 20 ticks son un segundo. */
export function cada(/** @type {string} */ nombre, /** @type {number} */ ticks, /** @type {() => void} */ hacer) {
	return system.runInterval(() => seguro(nombre, hacer), Math.max(1, ticks));
}

/** @type {Set<(id: string) => void>} */
const alSalir = new Set(), /** @type {Set<(id: string) => void>} */ alQuitar = new Set();
world.afterEvents.playerLeave.subscribe(({ playerId }) => { for (const f of alSalir) seguro('salida', () => f(playerId)); });
world.afterEvents.entityRemove.subscribe(({ removedEntityId }) => { for (const f of alQuitar) seguro('limpieza', () => f(removedEntityId)); });

/** Mapa por jugador que se vacía solo cuando el jugador se va. @template T @returns {Map<string, T>} */
export function porJugador() {
	/** @type {Map<string, T>} */
	const m = new Map();
	alSalir.add((id) => m.delete(id));
	return m;
}
/** Mapa por entidad que se vacía solo cuando la entidad muere o se descarga. @template T @returns {Map<string, T>} */
export function porEntidad() {
	/** @type {Map<string, T>} */
	const m = new Map();
	alQuitar.add((id) => m.delete(id));
	return m;
}
/** Avisa cuando un jugador se va. Recibe su id: el jugador ya no existe. */
export const cuandoSale = (/** @type {(id: string) => void} */ hacer) => { alSalir.add(hacer); };

/** Distancia al cuadrado entre dos sitios. */
export const lejos = (/** @type {import('@minecraft/server').Vector3} */ a, /** @type {import('@minecraft/server').Vector3} */ b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
/** Número al azar entre dos, los dos incluidos. */
export const azar = (/** @type {number} */ min, /** @type {number} */ max) => min + Math.floor(Math.random() * (max - min + 1));
