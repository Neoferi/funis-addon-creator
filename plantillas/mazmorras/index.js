// @ts-check
/** Construye una mazmorra, mete a los jugadores y la cierra al terminar. Solo hay una abierta a la vez. */
import { world, system, BlockVolume, Player } from '@minecraft/server';
import { crearDatos } from '../comun/datos.js';
import { comando } from '../comun/comandos.js';
import { azar, cada, seguro } from '../comun/base.js';
import { plano } from './plano.js';
import { MAZMORRA as M } from './ajustes.js';

/** @typedef {import('./plano.js').Sala} Sala */
/** @typedef {import('@minecraft/server').Vector3} Vector3 */
const ZONA = 'addon_mazmorra', MARCA = 'addon_mazmorra', W = M.ancho + 2, D = M.fondo + 2, H = M.alto + 2;
/** De dónde venía cada uno, para devolverlo aunque se cierre el juego a mitad. */
const vuelta = crearDatos('addon:mazmorra_vuelta', 1, () => ({ sitio: /** @type {Vector3 | null} */ (null), dimension: 'minecraft:overworld' }));
/** @typedef {{ salas: (Sala & { visitada?: boolean })[], jugadores: Set<string>, fin: number, lista: boolean }} Abierta */
/** @type {Abierta | null} */
let abierta = null;
const donde = () => world.getDimension(M.dimension);
/** Esquina de una sala, con sus paredes. */
const esquina = (/** @type {Sala} */ s) => ({ x: M.sitio.x + s.x * W, y: M.sitio.y, z: M.sitio.z + s.z * D });
const centro = (/** @type {Sala} */ s) => { const e = esquina(s); return { x: e.x + Math.floor(W / 2) + 0.5, y: e.y + 1, z: e.z + Math.floor(D / 2) + 0.5 }; };
const zona = (/** @type {Sala} */ s) => `${ZONA}_${s.x + 100}_${s.z + 100}`;

/** Lo que ocupa una sala. */
const caja = (/** @type {Vector3} */ e, /** @type {[number, number, number]} */ a, /** @type {[number, number, number]} */ b) => new BlockVolume({ x: e.x + a[0], y: e.y + a[1], z: e.z + a[2] }, { x: e.x + b[0], y: e.y + b[1], z: e.z + b[2] });

/** Construye por partes, sin parar el juego. @returns {Generator<void, void, void>} */
function* construir(/** @type {Sala} */ s) {
	const d = donde(), e = esquina(s), mx = Math.floor(W / 2), mz = Math.floor(D / 2);
	if (M.estructuras.length) d.runCommand(`structure load "${M.estructuras[azar(0, M.estructuras.length - 1)]}" ${e.x} ${e.y} ${e.z}`);
	else {
		d.fillBlocks(caja(e, [0, 0, 0], [W - 1, H - 1, D - 1]), M.bloques.pared); yield;
		d.fillBlocks(caja(e, [1, 1, 1], [W - 2, H - 2, D - 2]), 'minecraft:air'); yield;
		d.fillBlocks(caja(e, [1, 0, 1], [W - 2, 0, D - 2]), M.bloques.suelo);
		d.fillBlocks(caja(e, [1, H - 1, 1], [W - 2, H - 1, D - 2]), M.bloques.techo); yield;
		for (const [x, z] of [[3, 3], [W - 4, 3], [3, D - 4], [W - 4, D - 4]]) d.setBlockType({ x: e.x + x, y: e.y + H - 1, z: e.z + z }, M.bloques.luz);
	}
	for (const p of s.puertas) {
		const [a, b] = /** @type {[[number, number, number], [number, number, number]]} */ ({ norte: [[mx - 1, 1, 0], [mx + 1, 3, 0]], sur: [[mx - 1, 1, D - 1], [mx + 1, 3, D - 1]], este: [[W - 1, 1, mz - 1], [W - 1, 3, mz + 1]], oeste: [[0, 1, mz - 1], [0, 3, mz + 1]] }[p]);
		d.fillBlocks(caja(e, a, b), 'minecraft:air');
	}
	yield;
	if (s.tipo === 'tesoro' || s.tipo === 'final') {
		const c = { x: e.x + 2, y: e.y + 1, z: e.z + 2 };
		d.setBlockType(c, 'minecraft:chest');
		d.runCommand(`loot insert ${c.x} ${c.y} ${c.z} loot "${M.botin}"`);
	}
}
/** Deja el sitio vacío y suelta las zonas cargadas. @returns {Generator<void, void, void>} */
function* borrar(/** @type {Sala[]} */ salas) {
	const d = donde();
	for (const s of salas) {
		const c = centro(s);
		for (const e of d.getEntities({ location: c, maxDistance: Math.max(W, D), tags: [MARCA] })) e.remove();
		try { d.fillBlocks(caja(esquina(s), [0, 0, 0], [W - 1, H - 1, D - 1]), 'minecraft:air'); } catch { /* ya no está cargada */ }
		d.runCommand(`tickingarea remove ${zona(s)}`);
		yield;
	}
}
const lista = (/** @type {Sala} */ s) => { try { return !!donde().getBlock(centro(s)); } catch { return false; } };

/** Abre una mazmorra para estos jugadores. Devuelve el motivo si no se puede. @returns {string | null} */
export function abrir(/** @type {Player[]} */ jugadores, semilla = azar(1, 1e9)) {
	if (abierta) return 'Ya hay una mazmorra abierta';
	const salas = plano(M.salas, semilla, M.tesoro), d = donde();
	// Un mundo admite 10 zonas siempre cargadas
	if (salas.length > 10) return 'Como mucho, 10 salas';
	/** @type {Abierta} */
	const esta = { salas, jugadores: new Set(jugadores.map((j) => j.id)), fin: system.currentTick + M.minutos * 1200, lista: false };
	abierta = esta;
	for (const s of salas) { const e = esquina(s); d.runCommand(`tickingarea add ${e.x} ${e.y} ${e.z} ${e.x + W} ${e.y} ${e.z + D} ${zona(s)}`); }
	let intentos = 0;
	const espera = system.runInterval(() => {
		if (abierta !== esta) return system.clearRun(espera);
		if (!salas.every(lista)) { if (++intentos > 60) { system.clearRun(espera); cerrar('No se pudo cargar el sitio'); } return; }
		system.clearRun(espera);
		system.runJob((function* () {
			try { for (const s of salas) yield* construir(s); } catch (e) { console.error(`[mazmorras] ${e}`); cerrar('No se pudo construir'); return; }
			if (abierta !== esta) return;
			esta.lista = true;
			for (const id of esta.jugadores) {
				const j = world.getEntity(id);
				if (!(j instanceof Player)) continue;
				vuelta.guardar(j, { sitio: j.location, dimension: j.dimension.id });
				j.teleport(centro(salas[0]), { dimension: d });
				j.onScreenDisplay.setTitle('Mazmorra', { subtitle: `${salas.length} salas`, fadeInDuration: 10, stayDuration: 40, fadeOutDuration: 10 });
			}
		})());
	}, 10);
	return null;
}
/** Devuelve a un jugador a donde estaba. */
export function sacar(/** @type {Player} */ j) {
	const v = vuelta.leer(j);
	if (!v.sitio) return false;
	vuelta.borrar(j); abierta?.jugadores.delete(j.id);
	j.teleport(v.sitio, { dimension: world.getDimension(v.dimension) });
	return true;
}
export function cerrar(/** @type {string} */ motivo) {
	const a = abierta;
	if (!a) return;
	for (const id of [...a.jugadores]) { const j = world.getEntity(id); if (j instanceof Player) { j.sendMessage(motivo); sacar(j); } }
	abierta = null;
	system.runJob(borrar(a.salas));
}
function entrar(/** @type {Sala & { visitada?: boolean }} */ s) {
	s.visitada = true;
	if (s.tipo === 'entrada' || s.tipo === 'tesoro') return;
	const c = centro(s), d = donde(), que = s.tipo === 'final' ? { id: M.final, cantidad: 1 } : M.criaturas[azar(0, M.criaturas.length - 1)];
	for (let i = 0; i < que.cantidad; i++) d.spawnEntity(que.id, s.tipo === 'final' ? c : { x: c.x + azar(-3, 3), y: c.y, z: c.z + azar(-3, 3) }).addTag(MARCA);
}
cada('mazmorras', 10, () => {
	const a = abierta;
	if (!a?.lista) return;
	if (system.currentTick > a.fin) return cerrar('§cSe acabó el tiempo');
	let quedan = 0;
	for (const id of a.jugadores) {
		const j = world.getEntity(id);
		if (!(j instanceof Player)) { a.jugadores.delete(id); continue; }
		quedan++;
		const p = j.location, s = a.salas.find((x) => { const e = esquina(x); return p.x >= e.x && p.x < e.x + W && p.z >= e.z && p.z < e.z + D && p.y >= e.y - 2 && p.y < e.y + H + 2; });
		// Ha muerto o se ha ido por su cuenta
		if (!s) { a.jugadores.delete(id); vuelta.borrar(j); continue; }
		if (!s.visitada) entrar(s);
	}
	if (!quedan) cerrar('');
});
world.afterEvents.entityDie.subscribe(({ deadEntity }) => { if (abierta?.lista && deadEntity.typeId === M.final && deadEntity.hasTag(MARCA)) { for (const id of abierta.jugadores) { const j = world.getEntity(id); if (j instanceof Player) j.sendMessage('§a¡Mazmorra superada! Sales en 15 segundos'); } abierta.fin = Math.min(abierta.fin, system.currentTick + 300); } });
// Quien se quedó dentro al cerrar el mundo vuelve a su sitio
world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => { if (initialSpawn) seguro('mazmorras', () => { if (!abierta?.jugadores.has(player.id)) sacar(player); }); });
comando({ nombre: 'addon:mazmorra', descripcion: 'Entra en una mazmorra con los que tienes cerca', hacer: (jugador) => { const fallo = abrir(jugador.dimension.getPlayers({ location: jugador.location, maxDistance: 8 })); jugador.sendMessage(fallo ? `§c${fallo}` : 'Preparando la mazmorra…'); } });
comando({ nombre: 'addon:salir', descripcion: 'Sale de la mazmorra', hacer: (jugador) => { if (!sacar(jugador)) jugador.sendMessage('§cNo estás en una mazmorra'); } });
