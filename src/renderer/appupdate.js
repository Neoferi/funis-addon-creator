/** Aviso y ventana de las versiones nuevas del programa. No consulta nada si el usuario no lo pide. */
import { h, button, dialog, toast, fail, fillWith, api, on } from './core.js';

let progress = null;
on('appProgress', (e) => progress?.(e));

/** @param {{settings, isDirty:() => boolean, found?: object}} o */
export const updateDialog = ({ settings, isDirty, found = null }) => dialog('Versión del programa', () => {
  const box = h('div.appupdate');
  let info = found, busy = '', done = null, note = '', bad = '', bar = null, exact = false;
  const run = (label, f, known = false) => async () => { busy = label; exact = known; bad = note = ''; draw(); try { await f(); } catch (e) { bad = e.message; } busy = ''; draw(); };
  const check = run('Consultando a GitHub…', async () => { info = await api('appCheck'); if (!info.version) note = 'Ya tienes la última versión.'; });
  const get = run('Descargando…', async () => {
    progress = ({ message, fraction }) => { if (bar) { bar.value = fraction; bar.previousSibling.textContent = message; } };
    try { done = await api('appDownload'); } finally { progress = null; }
  }, true);
  const apply = run('Guardando una copia…', async () => { if (isDirty()) throw new Error('Guarda antes los archivos abiertos.'); await api('appApply'); });
  let log = { count: 0, text: '' };
  const readLog = async () => { log = await api('errorList'); draw(); };
  const logBox = () => h('details.fold', {}, h('summary', {}, `Registro de errores (${log.count})`), h('div.foldbody', {},
    h('p.hint', {}, 'Fallos del propio programa. Se quedan en este equipo y no se envían: si quieres avisar de uno, cópialo tú. No incluye tus rutas, nombres ni claves.'),
    h('pre.notes', { tabindex: 0 }, log.text),
    h('div.row', {}, button('Copiar', () => api('errorCopy').then(() => toast('Registro copiado')).catch(fail), { ic: 'copy' }), button('Vaciar', () => api('errorClear').then(readLog).catch(fail), { ic: 'trash', disabled: !log.count }))));
  function draw() {
    const open = box.querySelector('details.fold')?.open;
    bar = busy ? h('progress', { max: 1, ...(exact ? { value: 0 } : {}) }) : null;
    fillWith(box,
      h('p', {}, `Tienes la versión ${settings.version}.`),
      info?.version && h('div', {}, h('h3', {}, `Versión ${info.version}`), info.notes && h('pre.notes', { tabindex: 0 }, info.notes)),
      done && h('p', { role: 'status' }, done.signed ? 'Descargada y comprobada. Su firma digital es válida.' : 'Descargada y comprobada con la huella que publica GitHub. No lleva firma digital.'),
      done && h('p.hint', {}, 'Al instalarla se guarda una copia de tus ajustes y del proyecto abierto, y el programa se reinicia. Si la nueva no arranca, vuelve sola la anterior.'),
      info?.version && !info.auto && h('p.hint', {}, 'Esta copia no se puede actualizar sola. Descarga la nueva desde la página del programa.'),
      note && h('p', { role: 'status' }, note), bad && h('p.error', { role: 'alert' }, bad),
      bar && h('div.progress', {}, h('p', {}, busy), bar),
      h('label.check', {}, h('input', { type: 'checkbox', checked: settings.appCheck, onchange: (e) => { settings.appCheck = e.target.checked; api('setAppCheck', settings.appCheck).catch(fail); } }), h('span', {}, 'Buscar versiones nuevas al iniciar (consulta GitHub)')),
      logBox(),
      h('footer', {},
        button('Buscar ahora', check, { ic: 'refresh', disabled: !!busy }),
        info?.version && !info.auto && button('Abrir la página', () => api('external', 'https://github.com/Neoferi/funis-addon-creator/releases/latest').catch(fail), { cls: 'primary' }),
        info?.auto && !done && button('Descargar', get, { ic: 'download', cls: 'primary', disabled: !!busy }),
        done && button('Instalar y reiniciar', apply, { ic: 'refresh', cls: 'primary', disabled: !!busy })));
    if (open) box.querySelector('details.fold').open = true;
  }
  draw(); readLog().catch(fail);
  return box;
}, { wide: true });

/** Al terminar de abrir: confirma la actualización y, si está permitido, mira si hay otra. */
export async function updateBoot(settings, show) {
  const state = await api('appStarted');
  if (state === 'ok') toast(`Actualizado a la versión ${settings.version}`);
  if (state === 'failed') toast('La versión nueva no funcionó y se ha vuelto a la anterior. Tus archivos no han cambiado.', 'error', 15000);
  if (!settings.appCheck || state) return;
  const r = await api('appCheck').catch(() => null);
  if (r?.version) show(r);
}
