import { Player, system, world } from '@minecraft/server';
import { CLAVE, CONFIG, ID } from './config';
import { atrapar, soltar } from './luciernagas';
import { abrir } from './diario';
import { sumar } from './reglas';
import { datosDe, guardar } from './jugador';
import { probar } from './prueba';
system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
    blockComponentRegistry.registerCustomComponent('luci:farol', {
        onPlayerInteract({ block, dimension }) {
            const on = block.permutation.getState(CLAVE.encendido) === true;
            block.setPermutation(block.permutation.withState(CLAVE.encendido, !on));
            dimension.playSound(on ? 'random.click' : 'random.orb', block.center(), { volume: 0.4 });
        },
        onTick({ block, dimension }) {
            if (block.permutation.getState(CLAVE.encendido) !== true)
                return;
            const c = block.center();
            if (dimension.getPlayers({ location: c, maxDistance: CONFIG.distanciaChispas, closest: 1 }).length)
                dimension.spawnParticle('luci:captura_suave', { x: c.x, y: c.y + 0.1, z: c.z });
        },
    });
});
world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
    if (ev.target.typeId !== ID.luciernaga || ev.itemStack?.typeId !== ID.frasco)
        return;
    ev.cancel = true;
    const { player, target } = ev;
    system.run(() => atrapar(player, target));
});
world.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
    if (itemStack.typeId === ID.lleno)
        soltar(source, itemStack);
    else if (itemStack.typeId === ID.diario)
        abrir(source).catch((e) => console.error('Diario:', e));
});
world.afterEvents.playerPlaceBlock.subscribe(({ player, block }) => { if (block.typeId === ID.farol)
    guardar(player, sumar(datosDe(player), 'faroles')); });
system.afterEvents.scriptEventReceive.subscribe(({ id, sourceEntity }) => {
    if (id !== 'luci:prueba')
        return;
    const p = sourceEntity instanceof Player ? sourceEntity : undefined;
    probar(p?.dimension ?? world.getDimension('overworld'), p?.location ?? { ...world.getDefaultSpawnLocation(), y: 100 }, p).catch((e) => console.error('Prueba:', e));
}, { namespaces: ['luci'] });
// Generado por Funis Addon Creator a partir de main.ts
