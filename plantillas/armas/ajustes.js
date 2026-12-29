// @ts-check
/**
 * Armas con efectos propios. El daño normal se pone en el JSON del objeto; aquí va lo especial.
 * golpe: al pegar con ella. disparo: al usarla, daña a lo que miras.
 */
/** @typedef {{ objeto: string, tipo: 'golpe', critico?: { probabilidad: number, danio: number }, efecto?: { id: string, segundos: number, nivel: number }, area?: { radio: number, danio: number }, robarVida?: number, sonido?: string }} Golpe */
/** @typedef {{ objeto: string, tipo: 'disparo', danio: number, alcance: number, espera: number, municion?: string, particula?: string, sonido?: string }} Disparo */
/** @type {(Golpe | Disparo)[]} */
export const ARMAS = [
	{ objeto: 'minecraft:iron_sword', tipo: 'golpe', critico: { probabilidad: 0.2, danio: 4 }, efecto: { id: 'minecraft:slowness', segundos: 2, nivel: 0 } },
	{ objeto: 'minecraft:golden_sword', tipo: 'golpe', robarVida: 1, area: { radio: 2.5, danio: 2 } },
	{ objeto: 'minecraft:spyglass', tipo: 'disparo', danio: 7, alcance: 30, espera: 1.2, municion: 'minecraft:amethyst_shard', particula: 'minecraft:endrod', sonido: 'random.bow' },
];
/** true: los efectos especiales también valen contra otros jugadores. */
export const ENTRE_JUGADORES = false;
