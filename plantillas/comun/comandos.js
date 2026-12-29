// @ts-check
/** Comandos de los sistemas. El juego solo deja registrarlos al arrancar. */
import { system, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus, Player } from '@minecraft/server';
import { seguro } from './base.js';

/** @typedef {{ nombre: string, descripcion: string, nivel?: 'todos' | 'operador', datos?: { nombre: string, tipo: keyof typeof CustomCommandParamType, opcional?: boolean }[], hacer: (jugador: Player, ...valores: any[]) => void }} Comando */
/** @type {Comando[]} */
const lista = [];
/** Añade un comando. Llámalo al cargar el archivo, no dentro de un evento. @param {Comando} c */
export const comando = (c) => { lista.push(c); };

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
	for (const c of lista) seguro(c.nombre, () => customCommandRegistry.registerCommand({
		name: c.nombre,
		description: c.descripcion,
		permissionLevel: c.nivel === 'operador' ? CommandPermissionLevel.GameDirectors : CommandPermissionLevel.Any,
		cheatsRequired: false,
		mandatoryParameters: (c.datos ?? []).filter((d) => !d.opcional).map((d) => ({ name: d.nombre, type: CustomCommandParamType[d.tipo] })),
		optionalParameters: (c.datos ?? []).filter((d) => d.opcional).map((d) => ({ name: d.nombre, type: CustomCommandParamType[d.tipo] })),
	}, (origen, ...valores) => {
		const jugador = origen.sourceEntity;
		if (!(jugador instanceof Player)) return { status: CustomCommandStatus.Failure, message: 'Este comando lo tiene que escribir un jugador' };
		// Aquí el juego no deja cambiar nada: se hace en el tick siguiente
		system.run(() => seguro(c.nombre, () => { if (jugador.isValid) c.hacer(jugador, ...valores); }));
		return { status: CustomCommandStatus.Success };
	}));
});
