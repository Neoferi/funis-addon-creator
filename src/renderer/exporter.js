/** Exportar el addon, elegir la versión de los módulos de scripts y crear pruebas automáticas. */
import { h, api, button, dialog, fail, toast, fillWith, state, packs, strictText, icon } from './core.js';
import { PROFILES } from '../shared/build.js';
import { checkVersions, current, setVersions, modulesOf } from '../shared/apiversion.js';
import { tryJsonc } from '../shared/jsonc.js';

const TO = {
  mcaddon: ['Archivo .mcaddon', 'Todos los packs en un solo archivo. Al abrirlo, Minecraft los importa.', 'download'],
  mcpack: ['Archivos .mcpack', 'Un archivo por pack, en la carpeta que elijas.', 'copy'],
  world: ['Un mundo', 'Lo instala y lo activa dentro de un mundo tuyo. Antes se guarda una copia del mundo.', 'globe'],
  bds: ['Servidor dedicado', 'Lo instala en el mundo de un Bedrock Dedicated Server de este equipo.', 'power'],
};
const HINT = { desarrollo: 'Tal como lo tienes, sin archivos de trabajo. Para buscar fallos.', produccion: 'Scripts unidos y compactos, JSON sin comentarios ni espacios. Para publicar.' };
const size = (n) => (n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB');
const list = (l) => h('ul.uireview', {}, l.slice(0, 40).map((p) => h('li', { class: p.severity }, p.message)), l.length > 40 && h('li', {}, `y ${l.length - 40} más`));

/** @param {() => Promise<boolean>} save guarda lo pendiente; falso si el usuario se echa atrás */
export async function exportDialog(save) {
  if (!state.project || !(await save())) return;
  let profile = 'produccion', to = 'mcaddon', world = '', busy = false, result = null;
  const worlds = await api('worlds').catch(() => []);
  await dialog('Exportar addon', (close) => {
    const box = h('div.export');
    const go = async () => {
      busy = true; result = null; draw();
      try { result = await api('exportAddon', { profile, to, world }); } catch (e) { result = { problems: [{ severity: 'error', message: e.message }], bad: true }; }
      busy = false; draw();
    };
    const draw = () => fillWith(box,
      h('div.seg.full', {}, Object.entries(PROFILES).map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(k === profile), disabled: busy, onclick: () => { profile = k; result = null; draw(); } }, l))), h('p.hint', {}, HINT[profile]),
      h('div.exportto', { role: 'radiogroup', 'aria-label': 'Destino' }, Object.entries(TO).map(([k, [l, d, ic]]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(k === to), disabled: busy, onclick: () => { to = k; result = null; draw(); } }, icon(ic, 20), h('span', {}, h('strong', {}, l), h('small', {}, d))))),
      to === 'world' && (worlds.length ? h('label.field', {}, 'Mundo', h('select', { disabled: busy, onchange: (e) => { world = e.target.value; result = null; draw(); } }, h('option', { value: '' }, 'Elige un mundo'), worlds.map((w) => h('option', { value: w.id, selected: w.id === world }, `${w.name} · ${new Date(w.mtime).toLocaleDateString(window.funis.lang)}`)))) : h('p.hint', {}, 'No se encontró ningún mundo.')),
      to === 'world' && h('p.hint', {}, 'Sal del mundo antes de instalar. Se guardan las 5 últimas copias en la carpeta «data/mundos» del programa.'),
      busy && h('p', { role: 'status' }, 'Preparando el addon…'),
      result && !result.canceled && h('div', { role: 'status' }, result.bad ? h('p.error', {}, 'No se ha creado nada. Corrige esto y vuelve a intentarlo:') : h('p.done', {}, icon('check', 16), result.copy !== undefined ? 'Instalado y activado en el mundo.' : `Listo: ${result.files} archivos, ${size(result.bytes)}.`, result.skipped > 0 && ` Se dejaron fuera ${result.skipped} archivos de trabajo.`), result.problems.length > 0 && list(result.problems),
        !result.bad && h('p.hint.path', {}, result.path), result.copy && h('p.hint.path', {}, `Copia del mundo: ${result.copy}`)),
      h('footer', {}, state.project.bp && button('Crear pruebas automáticas…', () => { close(); testsDialog(); }, { ic: 'bug', cls: 'ghost', disabled: busy }), h('span.grow'), button('Cerrar', () => close(), { disabled: busy }), result?.path && !result.bad && button('Abrir carpeta', () => api('exportReveal').catch(fail), { ic: 'folder' }), button(to === 'mcaddon' || to === 'mcpack' ? 'Exportar' : 'Instalar', go, { cls: 'primary', disabled: busy || (to === 'world' && !world) })));
    draw();
    return box;
  }, { wide: true });
}

async function testsDialog() {
  const go = await dialog('Pruebas automáticas', (close) => [h('p', {}, 'Crea otro pack, «Pruebas», que comprueba dentro del juego que tus criaturas aparecen y que tus objetos y bloques existen. Puedes añadirle las tuyas.'), h('p.hint', {}, 'Usa GameTest, una API beta que puede cambiar con cada versión del juego. Por eso va aparte y no se publica con tu addon.'), h('footer', {}, button('Cancelar', () => close()), button('Crear el pack', () => close(true), { cls: 'primary' }))]);
  if (!go) return;
  try { const r = await api('testsCreate'); toast(`Creado «${r.folder}». Ábrelo desde Proyectos; para usarlo escribe en el juego: /gametest runset ${r.tag}`, 'info', 12000); } catch (e) { fail(e); }
}

const upgradeDialog = async () => (await import('./upgradeui.js')).upgradeDialog();
/** Cambia a la vez las versiones de server y server-ui. */
export async function versionDialog(open) {
  const id = state.project?.bp?.id;
  if (!id) return;
  try {
    const targets = await api('apiTargets'), file = await api('read', id, 'manifest.json'), text = strictText(file.data)?.replace(/^\uFEFF/, ''), m = text == null ? null : tryJsonc(text);
    if (!m) throw new Error('El manifest.json no se puede leer');
    const have = modulesOf(m), now = current(m, targets);
    if (!have.server) { await upgradeDialog(); return; }
    let v = now?.v ?? targets[0].v, beta = now?.beta ?? /-beta/.test(have.server), engine = false;
    const next = await dialog('Versión de la API de scripts', (close) => {
      const box = h('div');
      const draw = () => {
        const t = targets.find((x) => x.v === v), out = setVersions(text, t, { beta, engine }), bad = checkVersions(tryJsonc(out), targets), row = (n, a, b) => a && h('tr', {}, h('td', {}, n), h('td', {}, a), h('td', { class: a === b ? '' : 'new' }, a === b ? '' : '→ ' + b));
        fillWith(box, h('label.field', {}, 'Minecraft', h('select', { onchange: (e) => { v = e.target.value; draw(); } }, targets.map((x) => h('option', { value: x.v, selected: x.v === v }, x.v)))),
          h('label.check', {}, h('input', { type: 'checkbox', checked: beta, onchange: (e) => { beta = e.target.checked; draw(); } }), h('span', {}, 'Usar la API beta')), beta && h('p.hint', {}, 'Las betas cambian con cada versión y el mundo necesita el experimento «API beta».'),
          h('label.check', {}, h('input', { type: 'checkbox', checked: engine, onchange: (e) => { engine = e.target.checked; draw(); } }), h('span', {}, 'Cambiar también la versión mínima del juego')),
          h('table', {}, row('@minecraft/server', have.server, beta ? t.serverBeta : t.server), row('@minecraft/server-ui', have['server-ui'], beta ? t.uiBeta : t.ui), row('min_engine_version', [].concat(m.header?.min_engine_version ?? '').join('.'), engine ? v : [].concat(m.header?.min_engine_version ?? '').join('.'))), bad.length > 0 && list(bad),
          h('p.hint', {}, 'Esto solo cambia los números del manifest. Para subir de versión un addon ya hecho, el asistente busca además lo que hay que cambiar en tus scripts.'),
          h('footer', {}, button('Asistente para actualizar', () => close('assistant'), { ic: 'up' }), h('span.grow'), button('Cancelar', () => close()), button('Cambiar', () => close(out), { cls: 'primary', disabled: out === text })));
      };
      draw();
      return box;
    });
    if (!next) return;
    if (next === 'assistant') { await upgradeDialog(); return; }
    // Pasa por el editor: se puede deshacer y no pisa cambios sin guardar
    await open(id, 'manifest.json', next, text);
  } catch (e) { fail(e); }
}
