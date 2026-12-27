import { CLAVE } from './config';
import { leer } from './reglas';
export const datosDe = (p) => leer(p.getDynamicProperty(CLAVE.datos));
export const guardar = (p, d) => p.setDynamicProperty(CLAVE.datos, JSON.stringify(d));
/** Da un objeto; lo que no cabe cae a los pies. */
export function dar(p, item) {
    const sobra = p.getComponent('minecraft:inventory')?.container?.addItem(item);
    if (sobra)
        p.dimension.spawnItem(sobra, p.location);
}
/** Cambia uno de los objetos de la mano por otro. false si en la mano ya no está lo esperado. */
export function cambiarMano(p, antes, despues) {
    const c = p.getComponent('minecraft:inventory')?.container, i = p.selectedSlotIndex, item = c?.getItem(i);
    if (!c || item?.typeId !== antes)
        return false;
    if (item.amount > 1) {
        item.amount -= 1;
        c.setItem(i, item);
        dar(p, despues);
    }
    else
        c.setItem(i, despues);
    return true;
}
// Generado por Funis Addon Creator a partir de jugador.ts
