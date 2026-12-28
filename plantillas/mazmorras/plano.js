// @ts-check
/** Decide qué salas hay y cómo se unen. No usa nada del juego, así que se puede probar aparte. */

/** Números al azar que se repiten con la misma semilla. */
export function dado(/** @type {number} */ semilla) {
	let s = semilla >>> 0;
	return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** @typedef {{ x: number, z: number, tipo: 'entrada' | 'normal' | 'tesoro' | 'final', puertas: ('norte' | 'sur' | 'este' | 'oeste')[], pasos: number }} Sala */
const LADOS = /** @type {const} */ ([['norte', 0, -1, 'sur'], ['sur', 0, 1, 'norte'], ['este', 1, 0, 'oeste'], ['oeste', -1, 0, 'este']]);

/** Todas las salas quedan unidas a la entrada. El final es la que está a más pasos. @returns {Sala[]} */
export function plano(/** @type {number} */ cuantas, /** @type {number} */ semilla, tesoro = 4) {
	const al = dado(semilla), /** @type {Map<string, Sala>} */ salas = new Map([['0,0', { x: 0, z: 0, tipo: 'entrada', puertas: [], pasos: 0 }]]);
	while (salas.size < Math.max(2, cuantas)) {
		const lista = [...salas.values()], de = lista[Math.floor(al() * lista.length)], [lado, dx, dz, vuelta] = LADOS[Math.floor(al() * 4)], k = `${de.x + dx},${de.z + dz}`;
		if (salas.has(k)) continue;
		de.puertas.push(lado);
		salas.set(k, { x: de.x + dx, z: de.z + dz, tipo: 'normal', puertas: [vuelta], pasos: de.pasos + 1 });
	}
	const lista = [...salas.values()];
	lista.reduce((a, b) => (b.pasos > a.pasos ? b : a)).tipo = 'final';
	lista.filter((s) => s.tipo === 'normal').forEach((s, i) => { if (tesoro > 0 && i % tesoro === tesoro - 1) s.tipo = 'tesoro'; });
	return lista;
}
