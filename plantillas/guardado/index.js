// @ts-check
/**
 * Ficha de cada jugador, guardada en el mundo. Úsala para tus propios datos:
 *   import { ficha } from './sistemas/guardado/index.js';
 *   ficha.cambiar(player, (d) => { d.muertes++; });
 */
import { world, Player } from '@minecraft/server';
import { crearDatos } from '../comun/datos.js';
import { comando } from '../comun/comandos.js';
import { seguro } from '../comun/base.js';

/**
 * Cuando cambies la forma de los datos, sube la versión y explica cómo pasar de la anterior.
 * Aquí la versión 1 guardaba «kills» y la 2 lo llama «victorias».
 */
export const ficha = crearDatos('addon:ficha', 2, () => ({ visitas: 0, muertes: 0, victorias: 0 }), {
	1: (viejo) => ({ visitas: viejo.visitas ?? 0, muertes: viejo.muertes ?? 0, victorias: viejo.kills ?? 0 }),
});

world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => { if (initialSpawn) seguro('guardado', () => ficha.cambiar(player, (d) => { d.visitas++; })); });
world.afterEvents.entityDie.subscribe(({ deadEntity, damageSource }) => seguro('guardado', () => {
	const otro = damageSource.damagingEntity;
	if (deadEntity instanceof Player && deadEntity.isValid) ficha.cambiar(deadEntity, (d) => { d.muertes++; });
	if (otro instanceof Player && otro.isValid) ficha.cambiar(otro, (d) => { d.victorias++; });
}));
comando({ nombre: 'addon:ficha', descripcion: 'Enseña tus datos guardados', hacer: (jugador) => { const d = ficha.leer(jugador); jugador.sendMessage(`Visitas: ${d.visitas}\nMuertes: ${d.muertes}\nVictorias: ${d.victorias}`); } });
