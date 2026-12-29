// @ts-check
/** Misiones con progreso guardado por jugador. */
import { world, ItemStack, Player } from '@minecraft/server';
import { crearDatos } from '../comun/datos.js';
import { comando } from '../comun/comandos.js';
import { cada, lejos, porJugador, seguro } from '../comun/base.js';
import { MISIONES, MAXIMO } from './ajustes.js';

/** @typedef {import('./ajustes.js').Mision} Mision */
const datos = crearDatos('addon:misiones', 1, () => ({ activas: /** @type {Record<string, number>} */ ({}), hechas: /** @type {string[]} */ ([]) }));
const buscar = (/** @type {string} */ id) => MISIONES.find((m) => m.id === id);
/** Lo que lleva cada uno, para no leer lo guardado en cada golpe. @type {Map<string, ReturnType<typeof datos.leer>>} */
const memoria = porJugador();
const de = (/** @type {Player} */ j) => { let d = memoria.get(j.id); if (!d) memoria.set(j.id, d = datos.leer(j)); return d; };

const premios = { /** Se cambia desde fuera para pagar con otro sistema. */ dinero: (/** @type {Player} */ _jugador, /** @type {number} */ _cantidad) => {} };
export const alPagar = (/** @type {typeof premios.dinero} */ hacer) => { premios.dinero = hacer; };

/** @returns {'disponible' | 'activa' | 'lista' | 'hecha' | 'bloqueada'} */
export function estado(/** @type {Player} */ jugador, /** @type {Mision} */ m) {
	const d = de(jugador);
	if (m.id in d.activas) return completa(jugador, m) ? 'lista' : 'activa';
	if (d.hechas.includes(m.id) && !m.repetir) return 'hecha';
	return (m.antes ?? []).every((x) => d.hechas.includes(x)) ? 'disponible' : 'bloqueada';
}
/** ¿La ha entregado alguna vez? Vale también para las que se repiten. */
export const hizo = (/** @type {Player} */ jugador, /** @type {string} */ id) => de(jugador).hechas.includes(id);
export const progreso = (/** @type {Player} */ jugador, /** @type {Mision} */ m) => (m.objetivo.tipo === 'traer' ? Math.min(m.objetivo.cantidad, contar(jugador, m.objetivo.que)) : de(jugador).activas[m.id] ?? 0);
export const meta = (/** @type {Mision} */ m) => (m.objetivo.tipo === 'llegar' ? 1 : m.objetivo.cantidad);
const completa = (/** @type {Player} */ j, /** @type {Mision} */ m) => progreso(j, m) >= meta(m);

const bolsa = (/** @type {Player} */ j) => j.getComponent('minecraft:inventory')?.container;
function contar(/** @type {Player} */ j, /** @type {string} */ id) {
	const c = bolsa(j); let n = 0;
	for (let i = 0; c && i < c.size; i++) { const x = c.getItem(i); if (x?.typeId === id) n += x.amount; }
	return n;
}
function quitar(/** @type {Player} */ j, /** @type {string} */ id, /** @type {number} */ cantidad) {
	const c = bolsa(j);
	for (let i = 0; c && i < c.size && cantidad > 0; i++) {
		const x = c.getItem(i);
		if (x?.typeId !== id) continue;
		const n = Math.min(cantidad, x.amount); cantidad -= n;
		if (n === x.amount) c.setItem(i); else { x.amount -= n; c.setItem(i, x); }
	}
}

/** Empieza una misión. Devuelve el motivo si no se puede. @returns {string | null} */
export function aceptar(/** @type {Player} */ jugador, /** @type {string} */ id) {
	const m = buscar(id), d = de(jugador);
	if (!m) return 'Esa misión no existe';
	const e = estado(jugador, m);
	if (e !== 'disponible') return { activa: 'Ya la tienes', lista: 'Ya la tienes', hecha: 'Ya la hiciste', bloqueada: 'Te falta hacer otra antes' }[e];
	if (Object.keys(d.activas).length >= MAXIMO) return `Solo puedes tener ${MAXIMO} a la vez`;
	d.activas[id] = 0;
	datos.guardar(jugador, d);
	return null;
}
/** Entrega una misión y da el premio. Se comprueba todo otra vez aquí. @returns {string | null} */
export function entregar(/** @type {Player} */ jugador, /** @type {string} */ id) {
	const m = buscar(id), d = de(jugador);
	if (!m || !(id in d.activas)) return 'No tienes esa misión';
	if (!completa(jugador, m)) return `Llevas ${progreso(jugador, m)} de ${meta(m)}`;
	// Primero se apunta y luego se paga: una doble pulsación no da dos premios
	delete d.activas[id];
	if (!d.hechas.includes(id)) d.hechas.push(id);
	datos.guardar(jugador, d);
	if (m.objetivo.tipo === 'traer') quitar(jugador, m.objetivo.que, m.objetivo.cantidad);
	if (m.premio.dinero) premios.dinero(jugador, m.premio.dinero);
	if (m.premio.niveles) jugador.addLevels(m.premio.niveles);
	for (const o of m.premio.objetos ?? []) {
		const sobra = bolsa(jugador)?.addItem(new ItemStack(o.id, o.cantidad));
		if (sobra) jugador.dimension.spawnItem(sobra, jugador.location);
	}
	jugador.playSound('random.levelup');
	return null;
}
export const abandonar = (/** @type {Player} */ jugador, /** @type {string} */ id) => { const d = de(jugador); delete d.activas[id]; datos.guardar(jugador, d); };

/** Suma a las misiones activas que piden esto. */
function avanzar(/** @type {Player} */ jugador, /** @type {'matar' | 'romper'} */ tipo, /** @type {string} */ que) {
	const d = de(jugador);
	for (const id of Object.keys(d.activas)) {
		const m = buscar(id), o = m?.objetivo;
		if (!m || !o || o.tipo !== tipo || o.que !== que || d.activas[id] >= o.cantidad) continue;
		d.activas[id]++;
		datos.guardar(jugador, d);
		jugador.onScreenDisplay.setActionBar(`${m.nombre}: ${d.activas[id]}/${o.cantidad}`);
	}
}
world.afterEvents.entityDie.subscribe(({ deadEntity, damageSource }) => seguro('misiones', () => { const j = damageSource.damagingEntity; if (j instanceof Player && j.isValid) avanzar(j, 'matar', deadEntity.typeId); }));
world.afterEvents.playerBreakBlock.subscribe(({ player, brokenBlockPermutation }) => seguro('misiones', () => avanzar(player, 'romper', brokenBlockPermutation.type.id)));
// Las de llegar a un sitio se miran una vez por segundo
if (MISIONES.some((m) => m.objetivo.tipo === 'llegar')) cada('misiones', 20, () => {
	for (const j of world.getAllPlayers()) for (const id of Object.keys(de(j).activas)) {
		const m = buscar(id), o = m?.objetivo;
		if (!m || o?.tipo !== 'llegar' || de(j).activas[id] || j.dimension.id !== (o.dimension ?? 'minecraft:overworld')) continue;
		if (lejos(j.location, { x: o.sitio[0], y: o.sitio[1], z: o.sitio[2] }) > o.radio ** 2) continue;
		de(j).activas[id] = 1; datos.guardar(j, de(j));
		j.onScreenDisplay.setActionBar(`${m.nombre}: has llegado`);
	}
});

const PUNTO = { disponible: '§a○', activa: '§e◐', lista: '§a●', hecha: '§7✔', bloqueada: '§8✖' };
comando({ nombre: 'addon:misiones', descripcion: 'Enseña tus misiones', hacer: (jugador) => jugador.sendMessage(MISIONES.map((m) => { const e = estado(jugador, m); return `${PUNTO[e]} ${m.id}§r: ${m.nombre}. ${m.texto}${e === 'activa' || e === 'lista' ? ` (${progreso(jugador, m)}/${meta(m)})` : ''}`; }).join('\n')) });
comando({ nombre: 'addon:mision', descripcion: 'Empieza, entrega o deja una misión', datos: [{ nombre: 'mision', tipo: 'String' }, { nombre: 'dejar', tipo: 'Boolean', opcional: true }], hacer: (jugador, /** @type {string} */ id, /** @type {boolean | undefined} */ dejar) => {
	const m = buscar(id);
	if (!m) return jugador.sendMessage(`§cNo existe «${id}». Escribe /addon:misiones`);
	if (dejar) { abandonar(jugador, id); return jugador.sendMessage(`Has dejado «${m.nombre}»`); }
	const tiene = ['activa', 'lista'].includes(estado(jugador, m)), fallo = tiene ? entregar(jugador, id) : aceptar(jugador, id);
	jugador.sendMessage(fallo ? `§c${fallo}` : tiene ? `§a¡«${m.nombre}» completada!` : `Has empezado «${m.nombre}». ${m.texto}`);
} });
