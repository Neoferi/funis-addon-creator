// @ts-check
/**
 * Jefes con fases. Cada fase empieza cuando la vida baja de «vida» (1 = llena, 0.5 = la mitad).
 * ataques: invocar (criaturas) · onda (empuja y daña) · lluvia (cae donde pisas, avisando antes) · curar (se cura)
 * aviso: segundos entre la señal y el golpe. Deja tiempo para apartarse.
 */
/** @typedef {{ tipo: 'invocar', criatura: string, cantidad: number } | { tipo: 'onda' | 'lluvia', danio: number, radio: number, aviso: number } | { tipo: 'curar', vida: number }} Ataque */
/** @typedef {{ vida: number, texto?: string, cada: number, ataques: Ataque[], efectos?: { id: string, nivel: number }[], evento?: string }} Fase */
/** @typedef {{ criatura: string, nombre: string, distancia: number, fases: Fase[], botin?: string, niveles?: number }} Jefe */
/** @type {Jefe[]} */
export const JEFES = [
	{
		criatura: 'addon:jefe', nombre: 'Guardián', distancia: 40, botin: 'chests/simple_dungeon', niveles: 10,
		fases: [
			{ vida: 1, cada: 8, ataques: [{ tipo: 'onda', danio: 6, radio: 6, aviso: 1.5 }] },
			{ vida: 0.6, texto: '¡Se enfada!', cada: 6, ataques: [{ tipo: 'lluvia', danio: 8, radio: 2.5, aviso: 1.5 }, { tipo: 'invocar', criatura: 'minecraft:zombie', cantidad: 3 }], efectos: [{ id: 'minecraft:speed', nivel: 0 }] },
			{ vida: 0.25, texto: '¡Última fase!', cada: 4, ataques: [{ tipo: 'onda', danio: 9, radio: 8, aviso: 1.2 }, { tipo: 'lluvia', danio: 10, radio: 3, aviso: 1.2 }], efectos: [{ id: 'minecraft:strength', nivel: 0 }] },
		],
	},
];
/** Partículas y sonidos de los avisos. */
export const AVISOS = { onda: 'minecraft:critical_hit_emitter', lluvia: 'minecraft:lava_particle', golpe: 'minecraft:large_explosion', sonido: 'mob.wither.shoot' };
