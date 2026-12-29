// @ts-check
/**
 * Habilidades que se usan con un objeto en la mano.
 * tipo: impulso (te lanza hacia delante) · onda (empuja y daña alrededor) · curar (a ti y a los tuyos) · rayo (daña a lo que miras)
 * espera: segundos hasta poder repetirla. energia: lo que gasta.
 */
/** @typedef {{ id: string, nombre: string, objeto: string, tipo: 'impulso' | 'onda' | 'curar' | 'rayo', espera: number, energia: number, fuerza: number, radio?: number, particula?: string, sonido?: string }} Habilidad */
/** @type {Habilidad[]} */
export const HABILIDADES = [
	{ id: 'impulso', nombre: 'Impulso', objeto: 'minecraft:feather', tipo: 'impulso', espera: 2, energia: 20, fuerza: 2, particula: 'minecraft:egg_destroy_emitter', sonido: 'mob.enderdragon.flap' },
	{ id: 'onda', nombre: 'Onda', objeto: 'minecraft:blaze_rod', tipo: 'onda', espera: 6, energia: 40, fuerza: 6, radio: 5, particula: 'minecraft:large_explosion', sonido: 'random.explode' },
	{ id: 'curar', nombre: 'Curación', objeto: 'minecraft:ghast_tear', tipo: 'curar', espera: 15, energia: 50, fuerza: 6, radio: 6, particula: 'minecraft:heart_particle', sonido: 'random.orb' },
	{ id: 'rayo', nombre: 'Rayo helado', objeto: 'minecraft:echo_shard', tipo: 'rayo', espera: 4, energia: 30, fuerza: 8, radio: 20, particula: 'minecraft:snowflake_particle', sonido: 'random.glass' },
];
export const ENERGIA = { maxima: 100, /** Lo que se recupera cada segundo. */ porSegundo: 5, /** Se enseña mientras no está llena. */ mostrar: true };
/** Criaturas a las que nunca hacen daño. */
export const A_SALVO = ['minecraft:villager_v2', 'minecraft:npc', 'minecraft:item', 'minecraft:xp_orb', 'minecraft:armor_stand'];
/** true: las habilidades también dañan a otros jugadores. */
export const ENTRE_JUGADORES = false;
