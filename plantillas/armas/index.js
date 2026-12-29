// @ts-check
/** Golpes especiales y disparos. */
import { world, system, EntityDamageCause, GameMode, Player } from '@minecraft/server';
import { porJugador, seguro } from '../comun/base.js';
import { ARMAS, ENTRE_JUGADORES } from './ajustes.js';

/** @typedef {import('@minecraft/server').Entity} Entity */
const porObjeto = new Map(ARMAS.map((a) => [a.objeto, a]));
const vale = (/** @type {Player} */ j, /** @type {Entity} */ e) => e.isValid && e.id !== j.id && (ENTRE_JUGADORES || !(e instanceof Player)) && !!e.getComponent('minecraft:health');
const enMano = (/** @type {Player} */ j) => j.getComponent('minecraft:inventory')?.container?.getItem(j.selectedSlotIndex);

const herir = (/** @type {Player} */ j, /** @type {Entity} */ e, /** @type {number} */ danio, /** @type {EntityDamageCause} */ causa) => e.applyDamage(danio, { cause: causa, damagingEntity: j });
world.afterEvents.entityHitEntity.subscribe(({ damagingEntity: j, hitEntity: e }) => {
	if (!(j instanceof Player)) return;
	const a = porObjeto.get(enMano(j)?.typeId ?? '');
	if (a?.tipo !== 'golpe' || !vale(j, e)) return;
	const sitio = e.location;
	seguro('armas', () => {
		if (a.area) for (const x of j.dimension.getEntities({ location: sitio, maxDistance: a.area.radio, excludeTypes: ['minecraft:item', 'minecraft:xp_orb'] })) if (x.id !== e.id && vale(j, x)) herir(j, x, a.area.danio, EntityDamageCause.entityAttack);
		// El juego no deja herir dos veces seguidas: el crítico va como otro tipo de daño, un momento después
		if (a.critico && Math.random() < a.critico.probabilidad) { const { danio } = a.critico; system.runTimeout(() => seguro('armas', () => { if (j.isValid && vale(j, e)) { herir(j, e, danio, EntityDamageCause.magic); j.onScreenDisplay.setActionBar('§6¡Crítico!'); } }), 10); }
		if (a.efecto && e.isValid) e.addEffect(a.efecto.id, a.efecto.segundos * 20, { amplifier: a.efecto.nivel });
		if (a.robarVida) { const v = j.getComponent('minecraft:health'); if (v) v.setCurrentValue(Math.min(v.effectiveMax, v.currentValue + a.robarVida)); }
		if (a.sonido) j.dimension.playSound(a.sonido, sitio);
	});
});

/** @type {Map<string, Map<string, number>>} */
const esperas = porJugador();
function gastar(/** @type {Player} */ j, /** @type {string} */ id) {
	if (j.getGameMode() === GameMode.Creative) return true;
	const c = j.getComponent('minecraft:inventory')?.container;
	for (let i = 0; c && i < c.size; i++) {
		const x = c.getItem(i);
		if (x?.typeId !== id) continue;
		if (x.amount > 1) { x.amount--; c.setItem(i, x); } else c.setItem(i);
		return true;
	}
	return false;
}
world.afterEvents.itemUse.subscribe(({ source: j, itemStack }) => {
	const a = porObjeto.get(itemStack.typeId);
	if (a?.tipo !== 'disparo') return;
	seguro('armas', () => {
		const mias = esperas.get(j.id) ?? new Map();
		if ((mias.get(a.objeto) ?? 0) > system.currentTick) return;
		if (a.municion && !gastar(j, a.municion)) { j.onScreenDisplay.setActionBar('§cSin munición'); j.playSound('random.click'); return; }
		mias.set(a.objeto, system.currentTick + Math.round(a.espera * 20)); esperas.set(j.id, mias);
		const ojos = j.getHeadLocation(), hacia = j.getViewDirection();
		// Una pared delante para el disparo
		const pared = j.dimension.getBlockFromRay(ojos, hacia, { maxDistance: a.alcance, includeLiquidBlocks: false, includePassableBlocks: false });
		const tope = pared ? Math.hypot(pared.block.location.x + pared.faceLocation.x - ojos.x, pared.block.location.y + pared.faceLocation.y - ojos.y, pared.block.location.z + pared.faceLocation.z - ojos.z) : a.alcance;
		const dado = j.dimension.getEntitiesFromRay(ojos, hacia, { maxDistance: tope }).find((x) => vale(j, x.entity));
		if (a.sonido) j.dimension.playSound(a.sonido, j.location);
		if (a.particula) for (let d = 1.5; d < Math.min(dado?.distance ?? tope, 24); d += 1.5) try { j.dimension.spawnParticle(a.particula, { x: ojos.x + hacia.x * d, y: ojos.y + hacia.y * d, z: ojos.z + hacia.z * d }); } catch { break; /* fuera de la zona cargada */ }
		if (dado) herir(j, dado.entity, a.danio, EntityDamageCause.projectile);
	});
});
