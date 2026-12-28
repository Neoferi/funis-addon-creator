// @ts-check
/** Datos que se conservan al cerrar el mundo, con versión para poder cambiarlos más adelante. */
import { world } from '@minecraft/server';

/** @typedef {import('@minecraft/server').Entity | import('@minecraft/server').World} Dueño */

/**
 * @template T
 * @param {string} clave Nombre con tu prefijo. No lo cambies: se perdería lo guardado.
 * @param {number} version Súbela cuando cambie la forma de los datos.
 * @param {() => T} inicial Datos de quien aún no tiene.
 * @param {Record<number, (viejo: any) => any>} [migrar] migrar[1] convierte los datos de la versión 1 a la 2, y así.
 */
export function crearDatos(clave, version, inicial, migrar = {}) {
	/** @param {Dueño} dueño @returns {T} */
	const leer = (dueño) => {
		const texto = dueño.getDynamicProperty(clave);
		if (typeof texto !== 'string') return inicial();
		try {
			let { v, d } = JSON.parse(texto);
			if (v > version) throw new Error(`los guardó una versión más nueva del addon (${v})`);
			for (; v < version; v++) d = migrar[v] ? migrar[v](d) : d;
			return { ...inicial(), ...d };
		} catch (e) {
			// Se aparta una copia: así un fallo no borra el progreso de nadie
			dueño.setDynamicProperty(`${clave}_copia`, texto);
			console.error(`[datos] No se pudo leer «${clave}»: ${e}. Hay una copia en «${clave}_copia».`);
			return inicial();
		}
	};
	/** @param {Dueño} dueño @param {T} datos */
	const guardar = (dueño, datos) => {
		const texto = JSON.stringify({ v: version, d: datos });
		if (texto.length > 32000) throw new Error(`«${clave}» ocupa ${texto.length} letras y el juego admite 32767. Reparte los datos en varias claves.`);
		dueño.setDynamicProperty(clave, texto);
	};
	return {
		leer, guardar,
		/** Lee, cambia y guarda de una vez. @param {Dueño} dueño @param {(datos: T) => void} cambio */
		cambiar(dueño, cambio) { const d = leer(dueño); cambio(d); guardar(dueño, d); return d; },
		/** @param {Dueño} dueño */
		borrar(dueño) { dueño.setDynamicProperty(clave, undefined); },
	};
}
/** Datos de todo el mundo, no de un jugador. */
export const mundo = () => world;
