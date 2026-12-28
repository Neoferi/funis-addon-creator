// @ts-check
/** Una mascota por jugador. Al irse el jugador se quita del mundo y al volver se llama otra vez. */
import { world, system, Player } from '@minecraft/server';
import { crearDatos } from '../comun/datos.js';
import { cada, lejos, seguro, cuandoSale } from '../comun/base.js';
import { MASCOTAS, DISTANCIA, EXPERIENCIA, NIVEL_MAXIMO, DESCANSO } from './ajustes.js';

/** @typedef {import('./ajustes.js').Mascota} Mascota */
/** @typedef {import('@minecraft/server').Entity} Entity */
const DUEÑO = 'addon:mascota_de';
const datos = crearDatos('addon:mascotas', 1, () => ({ niveles: /** @type {Record<string, { nivel: number, exp: number }>} */ ({}) }));
/** Las que están fuera: jugador → mascota. @type {Map<string, { entidad: Entity, tipo: Mascota }>} */
const fuera = new Map();
/** @type {Map<string, number>} */
const descanso = new Map();

export const nivelDe = (/** @type {Player} */ j, /** @type {Mascota} */ m) => datos.leer(j).niveles[m.id] ?? { nivel: 1, exp: 0 };

export function guardar(/** @type {string} */ jugadorId) {
	const x = fuera.get(jugadorId);
	fuera.delete(jugadorId);
	if (x?.entidad.isValid) x.entidad.remove();
	return !!x;
}
export function llamar(/** @type {Player} */ j, /** @type {Mascota} */ m) {
	const falta = (descanso.get(j.id) ?? 0) - system.currentTick;
	if (falta > 0) return j.onScreenDisplay.setActionBar(`§cDescansa: ${Math.ceil(falta / 20)} s`);
	guardar(j.id);
	const { nivel } = nivelDe(j, m), e = j.dimension.spawnEntity(m.criatura, j.location);
	e.setDynamicProperty(DUEÑO, j.id);
	e.nameTag = `${m.nombre} de ${j.name} §7nv. ${nivel}`;
	e.getComponent('minecraft:tameable')?.tame(j);
	const extra = (nivel - 1) * m.vidaPorNivel;
	if (extra > 0) e.addEffect('minecraft:health_boost', 20_000_000, { amplifier: Math.min(255, Math.floor(extra / 4)), showParticles: false });
	system.runTimeout(() => { if (e.isValid) e.getComponent('minecraft:health')?.resetToMaxValue(); }, 2);
	fuera.set(j.id, { entidad: e, tipo: m });
	j.playSound('random.pop');
}
function ganar(/** @type {Player} */ j, /** @type {Mascota} */ m, /** @type {number} */ exp) {
	datos.cambiar(j, (d) => {
		const x = d.niveles[m.id] ??= { nivel: 1, exp: 0 };
		x.exp += exp;
		while (x.nivel < NIVEL_MAXIMO && x.exp >= x.nivel * EXPERIENCIA) { x.exp -= x.nivel * EXPERIENCIA; x.nivel++; j.sendMessage(`§a${m.nombre} sube al nivel ${x.nivel}`); }
	});
}

world.afterEvents.itemUse.subscribe(({ source: j, itemStack }) => {
	const m = MASCOTAS.find((x) => x.objeto === itemStack.typeId);
	if (m && j.isSneaking) seguro('mascotas', () => { if (fuera.get(j.id)?.tipo === m) { guardar(j.id); j.playSound('random.pop'); } else llamar(j, m); });
});
world.afterEvents.entityDie.subscribe(({ deadEntity, damageSource }) => seguro('mascotas', () => {
	for (const [id, x] of fuera) {
		const j = world.getEntity(id);
		if (x.entidad.id === deadEntity.id) { fuera.delete(id); descanso.set(id, system.currentTick + DESCANSO * 20); if (j instanceof Player) j.sendMessage(`§c${x.tipo.nombre} ha caído. Vuelve en ${DESCANSO} s`); return; }
		if (x.entidad.id === damageSource.damagingEntity?.id && j instanceof Player) ganar(j, x.tipo, 5);
	}
}));
cuandoSale((id) => { guardar(id); descanso.delete(id); });
cada('mascotas', 20, () => {
	for (const [id, { entidad, tipo }] of fuera) {
		const j = world.getEntity(id);
		if (!(j instanceof Player)) { guardar(id); continue; }
		// Se descargó al alejarse o cambió de dimensión: se llama de nuevo
		if (!entidad.isValid) { fuera.delete(id); llamar(j, tipo); continue; }
		if (entidad.dimension.id !== j.dimension.id || lejos(entidad.location, j.location) > DISTANCIA ** 2) entidad.teleport(j.location, { dimension: j.dimension });
	}
});
// Una mascota de una sesión anterior ya no tiene quien la siga
world.afterEvents.entityLoad.subscribe(({ entity }) => seguro('mascotas', () => {
	const dueño = entity.getDynamicProperty(DUEÑO);
	if (typeof dueño === 'string' && fuera.get(dueño)?.entidad.id !== entity.id) entity.remove();
}));
