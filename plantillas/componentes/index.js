// @ts-check
/**
 * Componentes propios para usar en el JSON de tus objetos y bloques, dentro de «components»:
 *   "addon:efecto_al_comer": { "efecto": "speed", "segundos": 30, "nivel": 1 }
 *   "addon:usos": { "comando": "playsound random.orb @s", "espera": 5 }
 *   "addon:trampolin": { "fuerza": 1.2 }
 *   "addon:pulsar": { "comando": "effect @s regeneration 5 1" }
 */
import { system } from '@minecraft/server';
import { seguro, porJugador } from '../comun/base.js';

/** @type {Map<string, number>} */
const esperas = porJugador();
/** Lo que falte en el JSON toma el valor de «base». @template {object} T @param {{ params: unknown }} p @param {T} base @returns {T} */
const con = (p, base) => ({ ...base, .../** @type {Partial<T>} */ (p.params && typeof p.params === 'object' ? p.params : {}) });

system.beforeEvents.startup.subscribe(({ itemComponentRegistry, blockComponentRegistry }) => {
	itemComponentRegistry.registerCustomComponent('addon:efecto_al_comer', {
		onConsume({ source }, p) { const o = con(p, { efecto: 'speed', segundos: 10, nivel: 0 }); seguro('componentes', () => source.addEffect(o.efecto, o.segundos * 20, { amplifier: o.nivel })); },
	});
	itemComponentRegistry.registerCustomComponent('addon:usos', {
		onUse({ source }, p) {
			const o = con(p, { comando: '', espera: 1 });
			if (!o.comando || (esperas.get(source.id) ?? 0) > system.currentTick) return;
			esperas.set(source.id, system.currentTick + o.espera * 20);
			seguro('componentes', () => source.runCommand(o.comando));
		},
	});
	blockComponentRegistry.registerCustomComponent('addon:trampolin', {
		onStepOn({ entity }, p) { const o = con(p, { fuerza: 1 }); seguro('componentes', () => { if (entity?.isValid) entity.applyKnockback({ x: 0, z: 0 }, o.fuerza); }); },
	});
	blockComponentRegistry.registerCustomComponent('addon:pulsar', {
		onPlayerInteract({ player }, p) { const o = con(p, { comando: '' }); if (player && o.comando) seguro('componentes', () => player.runCommand(o.comando)); },
	});
});
