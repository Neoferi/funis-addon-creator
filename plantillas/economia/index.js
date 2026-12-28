// @ts-check
/** Dinero de cada jugador. Se comprueba siempre aquí, nunca en el menú: así nadie gasta lo que no tiene. */
import { world, Player } from '@minecraft/server';
import { crearDatos } from '../comun/datos.js';
import { comando } from '../comun/comandos.js';
import { seguro } from '../comun/base.js';
import { DINERO } from './ajustes.js';

const datos = crearDatos('addon:dinero', 1, () => ({ saldo: DINERO.inicial }));
const valida = (/** @type {number} */ n) => Number.isSafeInteger(n) && n > 0;

export const escribir = (/** @type {number} */ n) => DINERO.texto.replace('{0}', String(n));
export const saldo = (/** @type {Player} */ jugador) => datos.leer(jugador).saldo;

/** Da dinero. Devuelve lo que ha entrado de verdad: puede llegar al tope. */
export function dar(/** @type {Player} */ jugador, /** @type {number} */ cantidad) {
	if (!valida(cantidad)) return 0;
	const antes = saldo(jugador), ahora = Math.min(DINERO.maximo, antes + cantidad);
	datos.guardar(jugador, { saldo: ahora });
	return ahora - antes;
}
/** Cobra. Devuelve false, sin tocar nada, si no le llega. */
export function cobrar(/** @type {Player} */ jugador, /** @type {number} */ cantidad) {
	const antes = saldo(jugador);
	if (!valida(cantidad) || antes < cantidad) return false;
	datos.guardar(jugador, { saldo: antes - cantidad });
	return true;
}

world.afterEvents.entityDie.subscribe(({ deadEntity, damageSource }) => seguro('economia', () => {
	const jugador = damageSource.damagingEntity;
	if (!(jugador instanceof Player) || !jugador.isValid) return;
	const ganado = dar(jugador, DINERO.porMatar[deadEntity.typeId] ?? 0);
	if (ganado && DINERO.avisar) jugador.onScreenDisplay.setActionBar(`+ ${escribir(ganado)}`);
}));

comando({ nombre: 'addon:dinero', descripcion: 'Dice cuánto dinero tienes', hacer: (jugador) => jugador.sendMessage(`Tienes ${escribir(saldo(jugador))}`) });
comando({ nombre: 'addon:pagar', descripcion: 'Da dinero a otro jugador', datos: [{ nombre: 'jugador', tipo: 'PlayerSelector' }, { nombre: 'cantidad', tipo: 'Integer' }], hacer: (jugador, /** @type {Player[]} */ otros, /** @type {number} */ cantidad) => {
	const otro = otros[0];
	if (otros.length !== 1 || otro.id === jugador.id) return jugador.sendMessage('§cElige a un solo jugador que no seas tú');
	if (!valida(cantidad)) return jugador.sendMessage('§cLa cantidad no vale');
	if (saldo(otro) + cantidad > DINERO.maximo) return jugador.sendMessage('§cNo puede guardar tanto dinero');
	if (!cobrar(jugador, cantidad)) return jugador.sendMessage('§cNo te llega el dinero');
	dar(otro, cantidad);
	jugador.sendMessage(`Has dado ${escribir(cantidad)} a ${otro.name}`);
	otro.sendMessage(`${jugador.name} te ha dado ${escribir(cantidad)}`);
} });
comando({ nombre: 'addon:dar_dinero', descripcion: 'Da dinero a un jugador (operadores)', nivel: 'operador', datos: [{ nombre: 'jugador', tipo: 'PlayerSelector' }, { nombre: 'cantidad', tipo: 'Integer' }], hacer: (jugador, /** @type {Player[]} */ otros, /** @type {number} */ cantidad) => {
	for (const otro of otros) jugador.sendMessage(`${otro.name}: + ${escribir(dar(otro, cantidad))}`);
} });
