// @ts-check
/** Habilidades con energía y tiempo de espera. */
import { world, system, EntityDamageCause, Player } from '@minecraft/server';
import { cada, porJugador, seguro } from '../comun/base.js';
import { HABILIDADES, ENERGIA, A_SALVO, ENTRE_JUGADORES } from './ajustes.js';

/** @typedef {import('./ajustes.js').Habilidad} Habilidad */
/** @typedef {import('@minecraft/server').Entity} Entity */
/** @type {Map<string, number>} */
const energia = porJugador();
/** Tick en que se puede volver a usar cada una. @type {Map<string, Map<string, number>>} */
const esperas = porJugador();
export const cuanta = (/** @type {Player} */ j) => energia.get(j.id) ?? ENERGIA.maxima;

const daña = (/** @type {Player} */ j, /** @type {Entity} */ e) => e.isValid && e.id !== j.id && !A_SALVO.includes(e.typeId) && (ENTRE_JUGADORES || !(e instanceof Player));
const cerca = (/** @type {Player} */ j, /** @type {number} */ radio) => j.dimension.getEntities({ location: j.location, maxDistance: radio });

/** @type {Record<Habilidad['tipo'], (j: Player, h: Habilidad) => boolean>} */
const HACER = {
	impulso(j, h) { const d = j.getViewDirection(); j.applyKnockback({ x: d.x * h.fuerza, z: d.z * h.fuerza }, Math.max(0.3, d.y * h.fuerza * 0.5)); return true; },
	onda(j, h) {
		for (const e of cerca(j, h.radio ?? 4)) if (daña(j, e)) {
			const x = e.location.x - j.location.x, z = e.location.z - j.location.z, n = Math.hypot(x, z) || 1;
			e.applyDamage(h.fuerza, { cause: EntityDamageCause.entityAttack, damagingEntity: j });
			// No todo se puede empujar: los objetos y las vagonetas dan error
			if (e.isValid) try { e.applyKnockback({ x: (x / n) * 1.5, z: (z / n) * 1.5 }, 0.5); } catch { /* se queda en su sitio */ }
		}
		return true;
	},
	curar(j, h) {
		for (const e of cerca(j, h.radio ?? 1)) if (e instanceof Player) { const v = e.getComponent('minecraft:health'); if (v) v.setCurrentValue(Math.min(v.effectiveMax, v.currentValue + h.fuerza)); }
		return true;
	},
	rayo(j, h) {
		const e = j.getEntitiesFromViewDirection({ maxDistance: h.radio ?? 16 }).map((x) => x.entity).find((x) => daña(j, x));
		if (!e) { j.onScreenDisplay.setActionBar('No hay nadie delante'); return false; }
		const a = j.getHeadLocation(), b = e.location, n = 8;
		if (h.particula) for (let i = 1; i <= n; i++) chispa(j, h.particula, { x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y + 0.8 - a.y) * i) / n, z: a.z + ((b.z - a.z) * i) / n });
		e.applyDamage(h.fuerza, { cause: EntityDamageCause.magic, damagingEntity: j });
		if (e.isValid) e.addEffect('minecraft:slowness', 60, { amplifier: 2 });
		return true;
	},
};
/** Una partícula fuera de la zona cargada da error y no debe parar la habilidad. */
function chispa(/** @type {Player} */ j, /** @type {string} */ id, /** @type {import('@minecraft/server').Vector3} */ sitio) { try { j.dimension.spawnParticle(id, sitio); } catch { /* no se ve, no pasa nada */ } }

/** Usa una habilidad. Devuelve false si aún no puede. */
export function usar(/** @type {Player} */ j, /** @type {Habilidad} */ h) {
	const mias = esperas.get(j.id) ?? new Map(), queda = (mias.get(h.id) ?? 0) - system.currentTick;
	if (queda > 0) { j.onScreenDisplay.setActionBar(`§c${h.nombre}: faltan ${Math.ceil(queda / 20)} s`); return false; }
	if (cuanta(j) < h.energia) { j.onScreenDisplay.setActionBar('§cTe falta energía'); return false; }
	if (!HACER[h.tipo](j, h)) return false;
	mias.set(h.id, system.currentTick + h.espera * 20); esperas.set(j.id, mias);
	energia.set(j.id, cuanta(j) - h.energia);
	if (h.particula && h.tipo !== 'rayo') chispa(j, h.particula, { ...j.location, y: j.location.y + 1 });
	if (h.sonido) j.dimension.playSound(h.sonido, j.location);
	return true;
}
const porObjeto = new Map(HABILIDADES.map((h) => [h.objeto, h]));
world.afterEvents.itemUse.subscribe(({ source, itemStack }) => { const h = porObjeto.get(itemStack.typeId); if (h) seguro('habilidades', () => usar(source, h)); });

cada('habilidades', 20, () => {
	// Solo están aquí los que han gastado energía
	for (const [id, n] of energia) {
		const j = world.getEntity(id), ahora = Math.min(ENERGIA.maxima, n + ENERGIA.porSegundo);
		if (ahora >= ENERGIA.maxima) energia.delete(id); else energia.set(id, ahora);
		if (ENERGIA.mostrar && j instanceof Player) { const p = Math.round((ahora / ENERGIA.maxima) * 10); j.onScreenDisplay.setActionBar(`§b${'▮'.repeat(p)}§8${'▮'.repeat(10 - p)}`); }
	}
});
