// @ts-check
/** Oleadas. Solo hay una partida por sitio y se limpia sola al ganar, al perder o si no queda nadie. */
import { world, system } from '@minecraft/server';
import { cada, lejos, seguro } from '../comun/base.js';
import { comando } from '../comun/comandos.js';
import { OLEADAS, RADIO, ABANDONO, LIMITE, PREMIO } from './ajustes.js';

/** @typedef {import('@minecraft/server').Dimension} Dimension */
/** @typedef {import('@minecraft/server').Vector3} Vector3 */
/** @typedef {{ dimension: Dimension, centro: Vector3, numero: number, vivas: Set<string>, saliendo: boolean, espera: number, solos: number, limite: number, fin?: (ganada: boolean) => void }} Partida */
const MARCA = 'addon_oleada';
/** @type {Set<Partida>} */
const partidas = new Set();
const cerca = (/** @type {Partida} */ p) => p.dimension.getPlayers({ location: p.centro, maxDistance: RADIO.jugar });

/** Empieza una partida. Devuelve null si ya hay una cerca. @param {(ganada: boolean) => void} [fin] */
export function empezar(/** @type {Dimension} */ dimension, /** @type {Vector3} */ centro, fin) {
	for (const p of partidas) if (p.dimension.id === dimension.id && lejos(p.centro, centro) < (RADIO.jugar * 2) ** 2) return null;
	/** @type {Partida} */
	const p = { dimension, centro, numero: -1, vivas: new Set(), saliendo: false, espera: system.currentTick + 60, solos: 0, limite: Infinity, fin };
	partidas.add(p);
	for (const j of cerca(p)) j.onScreenDisplay.setTitle('§cSe acercan…', { fadeInDuration: 5, stayDuration: 40, fadeOutDuration: 10 });
	return p;
}
export function terminar(/** @type {Partida} */ p, /** @type {boolean} */ ganada) {
	if (!partidas.delete(p)) return;
	for (const id of p.vivas) world.getEntity(id)?.remove();
	for (const j of cerca(p)) { j.onScreenDisplay.setTitle(ganada ? '§a¡Superado!' : '§cSe acabó'); if (ganada) j.addLevels(PREMIO.niveles); }
	if (ganada && PREMIO.botin) p.dimension.runCommand(`loot spawn ${p.centro.x} ${p.centro.y + 1} ${p.centro.z} loot "${PREMIO.botin}"`);
	p.fin?.(ganada);
}

/** Saca las criaturas de una en una, repartidas en varios ticks. @returns {Generator<void, void, void>} */
function* sacar(/** @type {Partida} */ p) {
	p.saliendo = true;
	try {
		for (const { id, cantidad } of OLEADAS[p.numero].criaturas) for (let i = 0; i < cantidad; i++) {
			if (!partidas.has(p)) return;
			const a = Math.random() * Math.PI * 2, x = Math.floor(p.centro.x + Math.cos(a) * RADIO.salir) + 0.5, z = Math.floor(p.centro.z + Math.sin(a) * RADIO.salir) + 0.5;
			seguro('oleadas', () => {
				const suelo = p.dimension.getBlockFromRay({ x, y: p.centro.y + 6, z }, { x: 0, y: -1, z: 0 }, { maxDistance: 16, includePassableBlocks: false }), y = suelo ? suelo.block.location.y + 1 : p.centro.y;
				const e = p.dimension.spawnEntity(id, { x, y, z });
				e.addTag(MARCA); p.vivas.add(e.id);
			});
			yield;
		}
	} finally { p.saliendo = false; }
}
const quitar = (/** @type {string} */ id) => { for (const p of partidas) p.vivas.delete(id); };
world.afterEvents.entityDie.subscribe(({ deadEntity }) => quitar(deadEntity.id));
cada('oleadas', 20, () => {
	for (const p of partidas) {
		p.solos = cerca(p).length ? 0 : p.solos + 1;
		if (p.solos >= ABANDONO) { terminar(p, false); continue; }
		if (p.saliendo || p.espera > system.currentTick) continue;
		if (p.numero >= 0 && system.currentTick > p.limite) for (const id of p.vivas) world.getEntity(id)?.remove();
		// Las que se han descargado o han desaparecido ya no cuentan
		for (const id of p.vivas) if (!world.getEntity(id)) p.vivas.delete(id);
		if (p.vivas.size) { for (const j of cerca(p)) j.onScreenDisplay.setActionBar(`Oleada ${p.numero + 1} de ${OLEADAS.length} · quedan ${p.vivas.size}`); continue; }
		if (p.numero + 1 >= OLEADAS.length) { terminar(p, true); continue; }
		const antes = OLEADAS[p.numero];
		if (antes && p.limite !== Infinity) { p.limite = Infinity; p.espera = system.currentTick + antes.descanso * 20; if (antes.descanso) continue; }
		p.numero++; p.limite = system.currentTick + LIMITE * 20;
		for (const j of cerca(p)) j.onScreenDisplay.setTitle(OLEADAS[p.numero].texto ?? `Oleada ${p.numero + 1}`, { fadeInDuration: 5, stayDuration: 30, fadeOutDuration: 10 });
		system.runJob(sacar(p));
	}
});
// Restos de una partida que se cortó al cerrar el mundo
world.afterEvents.entityLoad.subscribe(({ entity }) => { if (entity.hasTag(MARCA) && ![...partidas].some((p) => p.vivas.has(entity.id))) entity.remove(); });
comando({ nombre: 'addon:oleadas', descripcion: 'Empieza las oleadas donde estás (operadores)', nivel: 'operador', hacer: (jugador) => { if (!empezar(jugador.dimension, jugador.location)) jugador.sendMessage('§cYa hay una partida cerca'); } });
