import { ItemStack, system, world } from '@minecraft/server';
import { CLAVE, ID } from './config';
import { atrapada, estado, leer, MISIONES, nuevo, progreso, recoger, sumar } from './reglas';
import { crear, frascoCon } from './luciernagas';
/** Comprueba el addon dentro del juego: /scriptevent luci:prueba. Deja el mundo como estaba. */
export async function probar(dim, donde, p) {
    let bien = 0, mal = 0;
    const caso = async (nombre, f) => {
        let error = '';
        try {
            if ((await f()) === false)
                error = 'resultado inesperado';
        }
        catch (e) {
            error = String(e);
        }
        if (error)
            mal++;
        else
            bien++;
        console.warn('[MWTEST] ' + (error ? 'FAIL ' : 'PASS ') + nombre + (error ? ' ' + error : ''));
        if (error)
            (p ?? world).sendMessage('§c' + nombre + ': ' + error);
    };
    const aqui = { x: Math.floor(donde.x) + 0.5, y: Math.floor(donde.y) + 3, z: Math.floor(donde.z) + 0.5 };
    await caso('reglas', () => { let d = nuevo(); for (let i = 0; i < 3; i++)
        d = atrapada(d, i); return estado(d, MISIONES[0]) === 'lista' && progreso(d, MISIONES[1]) === 3 && recoger(d, MISIONES[4]) === null && recoger(recoger(d, MISIONES[0]), MISIONES[0]) === null; });
    await caso('datos_danados', () => leer('{mal').atrapadas === 0 && leer('{"atrapadas":-4,"colores":"x","premios":["no"]}').premios.length === 0 && sumar(leer(null), 'faroles').faroles === 1);
    await caso('objetos', () => [ID.frasco, ID.lleno, ID.polvo, ID.diario, ID.farol, ID.flor].every((i) => new ItemStack(i, 1).typeId === i));
    await caso('frasco_recuerda_color', () => frascoCon(2).getDynamicProperty(CLAVE.color) === 2);
    await caso('luciernaga', async () => { const e = crear(dim, aqui, 1); try {
        await system.waitTicks(3);
        return e.isValid && e.getProperty(CLAVE.color) === 1;
    }
    finally {
        if (e.isValid)
            e.remove();
    } });
    await caso('farol', async () => {
        const b = dim.getBlock(aqui), antes = b?.permutation;
        if (!b || !antes || !b.isAir)
            return false;
        try {
            b.setType(ID.farol);
            const on = b.permutation.getState(CLAVE.encendido);
            b.setPermutation(b.permutation.withState(CLAVE.encendido, false));
            await system.waitTicks(2);
            return on === true && b.permutation.getState(CLAVE.encendido) === false;
        }
        finally {
            b.setPermutation(antes);
        }
    });
    await caso('particulas', () => { dim.spawnParticle('luci:captura', aqui); dim.spawnParticle('luci:destello', aqui); });
    await caso('botin', () => { dim.runCommand('loot spawn ' + aqui.x + ' ' + aqui.y + ' ' + aqui.z + ' loot "blocks/flor_luna"'); const l = dim.getEntities({ type: 'minecraft:item', location: aqui, maxDistance: 3 }), hay = l.some((e) => e.getComponent('minecraft:item')?.itemStack.typeId === ID.flor); for (const e of l)
        if (e.getComponent('minecraft:item')?.itemStack.typeId.startsWith('luci:'))
            e.remove(); return hay; });
    if (p)
        await caso('jugador', () => { const antes = p.getDynamicProperty(CLAVE.datos); p.setDynamicProperty(CLAVE.datos, JSON.stringify(nuevo())); const ok = leer(p.getDynamicProperty(CLAVE.datos)).atrapadas === 0; p.setDynamicProperty(CLAVE.datos, antes); return ok; });
    console.warn('[MWTEST] DONE');
    (p ?? world).sendMessage((mal ? '§c' : '§a') + 'Luciérnagas: ' + bien + ' bien, ' + mal + ' mal');
}
// Generado por Funis Addon Creator a partir de prueba.ts
