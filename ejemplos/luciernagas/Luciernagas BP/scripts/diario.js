import { ItemStack } from '@minecraft/server';
import { ActionFormData, MessageFormData, ModalFormData } from '@minecraft/server-ui';
import { estado, MISIONES, nuevo, progreso, recoger } from './reglas';
import { dar, datosDe, guardar } from './jugador';
const t = (translate, ...con) => ({ translate, with: con.map(String) });
/** Salto de línea. En un menú, "%n" dentro del .lang sale como una letra n. */
const SALTO = { text: '\n' };
export async function abrir(p) {
    const d = datosDe(p), listas = MISIONES.filter((m) => estado(d, m) === 'lista').length;
    const r = await new ActionFormData().title(t('luci.diario.titulo')).body({ rawtext: [t('luci.diario.atrapadas', d.atrapadas), SALTO, t('luci.diario.soltadas', d.soltadas), SALTO, t('luci.diario.faroles', d.faroles), SALTO, SALTO, t('luci.diario.colores', ...d.colores)] })
        .button(listas ? t('luci.diario.misiones_listas', listas) : t('luci.diario.misiones'), 'textures/items/luci_polvo_luz').button(t('luci.diario.ajustes'), 'textures/items/luci_frasco').button(t('luci.diario.reiniciar'), 'textures/items/luci_diario').show(p);
    if (r.canceled)
        return;
    if (r.selection === 0)
        await misiones(p);
    else if (r.selection === 1)
        await ajustes(p);
    else if (r.selection === 2)
        await reiniciar(p);
}
async function misiones(p) {
    const d = datosDe(p), f = new ActionFormData().title(t('luci.diario.misiones')).body(t('luci.mision.ayuda'));
    for (const m of MISIONES)
        f.button({ rawtext: [t('luci.mision.' + m.id), { text: '\n' }, t('luci.mision.' + estado(d, m), progreso(d, m), m.meta)] });
    const r = await f.button(t('luci.diario.volver')).show(p);
    if (r.canceled || r.selection === undefined)
        return;
    const m = MISIONES[r.selection];
    if (!m)
        return abrir(p);
    premiar(p, m);
    return misiones(p);
}
/** Da el premio una sola vez. Se mira de nuevo lo guardado: el menú pudo quedarse abierto un rato. */
export function premiar(p, m) {
    const d = recoger(datosDe(p), m);
    if (!d) {
        p.playSound('note.bass');
        return false;
    }
    guardar(p, d);
    dar(p, new ItemStack(m.premio.item, m.premio.cantidad));
    p.playSound('random.levelup');
    return true;
}
async function ajustes(p) {
    const r = await new ModalFormData().title(t('luci.diario.ajustes')).toggle(t('luci.ajustes.avisos'), { defaultValue: datosDe(p).avisos }).submitButton(t('luci.ajustes.guardar')).show(p);
    if (!r.canceled && r.formValues)
        guardar(p, { ...datosDe(p), avisos: r.formValues[0] === true });
    return abrir(p);
}
async function reiniciar(p) {
    const r = await new MessageFormData().title(t('luci.diario.reiniciar')).body(t('luci.reiniciar.pregunta')).button1(t('luci.reiniciar.no')).button2(t('luci.reiniciar.si')).show(p);
    if (!r.canceled && r.selection === 1)
        guardar(p, nuevo());
    return abrir(p);
}
// Generado por Funis Addon Creator a partir de diario.ts
