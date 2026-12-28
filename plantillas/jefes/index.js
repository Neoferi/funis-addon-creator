// @ts-check
/** Jefes con fases, ataques avisados y vida en pantalla. */
import { world, system, EntityDamageCause, Player } from '@minecraft/server';
import { cada, seguro } from '../comun/base.js';
import { JEFES, AVISOS } from './ajustes.js';

/** @typedef {import('./ajustes.js').Jefe} Jefe */
/** @typedef {import('./ajustes.js').Ataque} Ataque */
/** @typedef {import('@minecraft/server').Entity} Entity */
/** @typedef {import('@minecraft/server').Vector3} Vector3 */
const FASE = 'addon:fase';
const porTipo = new Map(JEFES.map((j) => [j.criatura, j]));
/** @type {Map<string, { entidad: Entity, jefe: Jefe, fase: number, siguiente: number, invocadas: Set<string> }>} */
const vivos = new Map();

/** Empieza a seguir a un jefe. La fase va guardada en él: al volver a cargar el mundo sigue donde estaba. */
function seguir(/** @type {Entity} */ e) {
	const jefe = porTipo.get(e.typeId);
	if (!jefe || vivos.has(e.id)) return;
	const fase = e.getDynamicProperty(FASE);
	vivos.set(e.id, { entidad: e, jefe, fase: typeof fase === 'number' ? fase : -1, siguiente: system.currentTick + 60, invocadas: new Set() });
}
world.afterEvents.entitySpawn.subscribe(({ entity }) => { if (entity.isValid) seguir(entity); });
world.afterEvents.entityLoad.subscribe(({ entity }) => seguir(entity));
world.afterEvents.entityRemove.subscribe(({ removedEntityId }) => { vivos.delete(removedEntityId); });

const cerca = (/** @type {Entity} */ e, /** @type {number} */ distancia) => e.dimension.getPlayers({ location: e.location, maxDistance: distancia });
const vida = (/** @type {Entity} */ e) => { const v = e.getComponent('minecraft:health'); return v ? v.currentValue / v.effectiveMax : 0; };
/** Dibuja un círculo en el suelo. */
function circulo(/** @type {import('@minecraft/server').Dimension} */ d, /** @type {Vector3} */ c, /** @type {number} */ radio, /** @type {string} */ particula) {
	const n = Math.min(24, Math.max(8, Math.round(radio * 4)));
	for (let i = 0; i < n; i++) try { d.spawnParticle(particula, { x: c.x + Math.cos((i / n) * Math.PI * 2) * radio, y: c.y + 0.2, z: c.z + Math.sin((i / n) * Math.PI * 2) * radio }); } catch { return; /* fuera de la zona cargada */ }
}
/** Avisa y, pasado un momento, golpea a los jugadores que sigan dentro. */
function golpear(/** @type {Entity} */ e, /** @type {Vector3} */ sitio, /** @type {{ danio: number, radio: number, aviso: number }} */ a, /** @type {string} */ particula) {
	const d = e.dimension;
	circulo(d, sitio, a.radio, particula);
	system.runTimeout(() => seguro('jefes', () => {
		if (!e.isValid) return;
		try { d.spawnParticle(AVISOS.golpe, sitio); } catch { /* no se ve */ }
		for (const j of d.getPlayers({ location: sitio, maxDistance: a.radio })) {
			const x = j.location.x - sitio.x, z = j.location.z - sitio.z, n = Math.hypot(x, z) || 1;
			j.applyDamage(a.danio, { cause: EntityDamageCause.entityExplosion, damagingEntity: e });
			j.applyKnockback({ x: (x / n) * 1.2, z: (z / n) * 1.2 }, 0.4);
		}
	}), Math.round(a.aviso * 20));
}
function atacar(/** @type {{ entidad: Entity, invocadas: Set<string> }} */ b, /** @type {Ataque} */ a, /** @type {Player[]} */ jugadores) {
	const e = b.entidad;
	e.dimension.playSound(AVISOS.sonido, e.location);
	if (a.tipo === 'onda') golpear(e, e.location, a, AVISOS.onda);
	else if (a.tipo === 'lluvia') for (const j of jugadores.slice(0, 8)) golpear(e, j.location, a, AVISOS.lluvia);
	else if (a.tipo === 'curar') { const v = e.getComponent('minecraft:health'); if (v) v.setCurrentValue(Math.min(v.effectiveMax, v.currentValue + a.vida)); }
	else if (a.tipo === 'invocar') {
		for (const id of b.invocadas) if (!world.getEntity(id)) b.invocadas.delete(id);
		// Nunca hay más de tres tandas vivas
		for (let i = 0; i < a.cantidad && b.invocadas.size < a.cantidad * 3; i++) b.invocadas.add(e.dimension.spawnEntity(a.criatura, { x: e.location.x + Math.random() * 4 - 2, y: e.location.y, z: e.location.z + Math.random() * 4 - 2 }).id);
	}
}

cada('jefes', 10, () => {
	for (const [id, b] of vivos) seguro('jefes', () => {
		const { entidad: e, jefe } = b;
		if (!e.isValid) { vivos.delete(id); return; }
		const jugadores = cerca(e, jefe.distancia);
		if (!jugadores.length) return;
		const v = vida(e), llenas = Math.ceil(v * 20);
		for (const j of jugadores) j.onScreenDisplay.setActionBar(`§l${jefe.nombre}§r §c${'|'.repeat(llenas)}§8${'|'.repeat(20 - llenas)}`);
		// Puede saltarse una fase de un golpe: se entra en la última que toque
		let n = b.fase;
		jefe.fases.forEach((f, i) => { if (v <= f.vida && i > n) n = i; });
		if (n !== b.fase) {
			b.fase = n; e.setDynamicProperty(FASE, n);
			const f = jefe.fases[n];
			for (const x of f.efectos ?? []) e.addEffect(x.id, 20_000_000, { amplifier: x.nivel });
			if (f.evento) e.triggerEvent(f.evento);
			if (f.texto) for (const j of jugadores) j.onScreenDisplay.setTitle(' ', { subtitle: f.texto, fadeInDuration: 5, stayDuration: 30, fadeOutDuration: 10 });
		}
		const f = jefe.fases[Math.max(0, n)];
		if (system.currentTick < b.siguiente || !f.ataques.length) return;
		b.siguiente = system.currentTick + f.cada * 20;
		atacar(b, f.ataques[Math.floor(Math.random() * f.ataques.length)], jugadores);
	});
});
world.afterEvents.entityDie.subscribe(({ deadEntity }) => {
	const b = vivos.get(deadEntity.id), jefe = porTipo.get(deadEntity.typeId);
	vivos.delete(deadEntity.id);
	if (!jefe) return;
	seguro('jefes', () => {
		const { location: p, dimension: d } = deadEntity;
		for (const id of b?.invocadas ?? []) world.getEntity(id)?.remove();
		if (jefe.botin) d.runCommand(`loot spawn ${p.x} ${p.y + 1} ${p.z} loot "${jefe.botin}"`);
		for (const j of d.getPlayers({ location: p, maxDistance: jefe.distancia })) { if (jefe.niveles) j.addLevels(jefe.niveles); j.onScreenDisplay.setTitle('§6¡Victoria!', { subtitle: `${jefe.nombre} ha caído`, fadeInDuration: 5, stayDuration: 50, fadeOutDuration: 15 }); }
	});
});
