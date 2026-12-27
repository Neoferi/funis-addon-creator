/** Complementos: cada uno corre en su propio hilo aislado y solo habla con el programa mediante mensajes. */
import { h, api, button, icon, dialog, confirmBox, toast, fail, state, fillWith } from './core.js';

const RUN_LIMIT = 60000;
/** Se antepone al código del complemento. Retira lo que no necesita y le da el objeto «funis». */
const PRELUDE = `(() => {
  'use strict';
  const post = self.postMessage.bind(self), wait = new Map(), cmds = new Map();
  let n = 0;
  for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'WebTransport', 'EventSource', 'importScripts', 'indexedDB', 'caches', 'BroadcastChannel', 'Worker', 'SharedWorker', 'navigator', 'postMessage']) { for (let o = Object.getPrototypeOf(self); o; o = Object.getPrototypeOf(o)) { try { delete o[k]; } catch { /* no se puede quitar */ } } try { Object.defineProperty(self, k, { value: undefined, writable: false, configurable: false }); } catch { /* ya no existe */ } }
  const call = (fn, ...args) => new Promise((resolve, reject) => { wait.set(++n, { resolve, reject }); post({ t: 'call', n, fn, args }); });
  const text = (e) => String((e && e.message) || e).slice(0, 500);
  self.addEventListener('message', async ({ data: m }) => {
    if (m.t === 'answer') { const w = wait.get(m.n); wait.delete(m.n); if (m.error) w?.reject(new Error(m.error)); else w?.resolve(m.value); return; }
    if (m.t === 'run') { try { await cmds.get(m.id)(); post({ t: 'done', id: m.id }); } catch (e) { post({ t: 'done', id: m.id, error: text(e) }); } }
  });
  self.addEventListener('error', (e) => post({ t: 'error', error: text(e) }));
  self.addEventListener('unhandledrejection', (e) => post({ t: 'error', error: text(e.reason) }));
  Object.defineProperty(self, 'funis', { value: Object.freeze({
    command(id, label, where, run) { if (typeof run !== 'function') throw new Error('Falta la función del comando'); cmds.set(String(id), run); post({ t: 'command', id: String(id), label: String(label), where: String(where) }); },
    model: Object.freeze({ get: () => call('model.get'), selection: () => call('model.selection'), edit: (ops) => call('model.edit', ops) }),
    tool: (name, args) => call('tool', name, args ?? {}),
    ask: (title, fields) => call('ask', title, fields),
    toast: (message) => call('toast', message),
  }) });
})();
`;
const EXAMPLE = `/* @complemento {
  "id": "ejemplo_espinas",
  "name": "Espinas en fila",
  "version": "1.0.0",
  "author": "Funis Addon Creator",
  "description": "Ejemplo: añade una fila de espinas sobre la pieza elegida en el editor 3D.",
  "permissions": []
} */

// funis.command(id, nombre, lugar, función). Lugares: 'model' (editor 3D) o 'project'.
funis.command('espinas', 'Añadir espinas', 'model', async () => {
  const pieza = (await funis.model.selection())[0];
  if (!pieza) throw new Error('Elige antes un hueso o un cubo');

  // funis.ask muestra un formulario. Tipos: number, text, color, check y select.
  const r = await funis.ask('Espinas', [
    { key: 'cuantas', label: 'Cuántas', type: 'number', value: 5, min: 1, max: 30 },
    { key: 'alto', label: 'Alto', type: 'number', value: 4, min: 1, max: 32 },
  ]);
  if (!r) return;

  const modelo = await funis.model.get();
  const hueso = modelo.bones.find((b) => b.name === pieza.bone);
  const cubo = (hueso.cubes ?? [])[pieza.index ?? 0];
  if (!cubo) throw new Error('Ese hueso no tiene cubos');

  const [x, y, z] = cubo.origin, [ancho, alto, fondo] = cubo.size;
  const ops = [];
  for (let i = 0; i < r.cuantas; i++) {
    ops.push({ op: 'shape', bone: pieza.bone, type: 'pyramid', steps: 3,
      center: [x + ancho / 2, y + alto + r.alto / 2, z + (fondo * (i + 0.5)) / r.cuantas],
      size: [2, r.alto, Math.min(2, fondo / r.cuantas)] });
  }
  // Las mismas operaciones que usa el asistente. Se puede deshacer con Ctrl+Z.
  await funis.model.edit(ops);
  await funis.toast('Listo: ' + r.cuantas + ' espinas');
});

// Con el permiso "read" puedes usar funis.tool('read_file', {...}) y otras herramientas de lectura.
// Con "write" también las que cambian archivos: edit_model, edit_texture, edit_animation, write_file…
`;

const live = new Map(); // id -> { meta, worker, commands, running, calls }
let changed = () => {};
/** Órdenes disponibles para un lugar del programa. */
export const pluginCommands = (where) => [...live.values()].flatMap((p) => [...p.commands.values()].filter((c) => c.where === where).map((c) => ({ label: c.label, plugin: p.meta.name, run: () => run(p, c) })));

function stop(id) { const p = live.get(id); if (!p) return; p.worker.terminate(); URL.revokeObjectURL(p.url); clearTimeout(p.timer); live.delete(id); }
async function start(meta) {
  stop(meta.id);
  const code = await api('pluginCode', meta.id), url = URL.createObjectURL(new Blob([PRELUDE, code], { type: 'text/javascript' })), worker = new Worker(url, { name: 'complemento' });
  const p = { meta, worker, url, commands: new Map(), running: null, calls: 0 };
  live.set(meta.id, p);
  worker.onerror = (e) => { e.preventDefault(); p.error = String(e.message || 'No se pudo iniciar').slice(0, 300); changed(); };
  worker.onmessage = ({ data: m }) => {
    if (live.get(meta.id) !== p || !m || typeof m !== 'object') return;
    if (m.t === 'command' && p.commands.size < 50) { p.commands.set(String(m.id), { id: String(m.id), label: String(m.label).slice(0, 60), where: m.where === 'model' ? 'model' : 'project' }); changed(); }
    else if (m.t === 'done') { clearTimeout(p.timer); p.running = null; if (m.error) toast(`${meta.name}: ${String(m.error).slice(0, 400)}`, 'error'); changed(); }
    else if (m.t === 'error') { p.error = String(m.error).slice(0, 300); changed(); }
    else if (m.t === 'call') serve(p, m);
  };
}
function run(p, c) {
  if (p.running) { toast(`${p.meta.name} todavía está trabajando`); return; }
  p.running = c.id; p.error = null; p.calls = 0;
  watchdog(p);
  p.worker.postMessage({ t: 'run', id: c.id });
  changed();
}
/** Si se queda colgado se cierra su hilo; el programa sigue funcionando. */
function watchdog(p) { clearTimeout(p.timer); p.timer = setTimeout(() => { if (!p.running) return; toast(`${p.meta.name} tardaba demasiado y se ha detenido`, 'error'); start(p.meta).then(() => changed(), fail); }, RUN_LIMIT); }

const model = () => { const m = state.modeler?.(); if (!m?.g) throw new Error('Abre antes un modelo en el editor 3D'); return m; };
const CALLS = {
  'model.get': () => structuredClone(model().g),
  'model.selection': () => model().sel.map((x) => ({ bone: x.bone, index: x.index ?? null })),
  'model.edit': (p, ops) => { if (!Array.isArray(ops)) throw new Error('Se esperaba una lista de operaciones'); if (!model().edit(structuredClone(ops))) throw new Error('El modelo no admitió esos cambios'); return true; },
  tool: async (p, name, args) => { const r = await api('pluginTool', p.meta.id, String(name), args && typeof args === 'object' ? args : {}); return { text: r.text, images: r.images }; },
  toast: (p, m) => { toast(`${p.meta.name}: ${String(m).slice(0, 300)}`); return true; },
  ask: (p, title, fields) => ask(p, title, fields),
};
async function serve(p, m) {
  let out;
  try {
    // Solo se atiende mientras el usuario ha lanzado una de sus órdenes
    if (!p.running) throw new Error('Solo se puede usar dentro de una orden');
    if (++p.calls > 5000) throw new Error('Demasiadas peticiones');
    if (!Object.hasOwn(CALLS, m.fn)) throw new Error('Función desconocida');
    clearTimeout(p.timer);
    out = { value: await CALLS[m.fn](p, ...(Array.isArray(m.args) ? m.args : [])) };
  } catch (e) { out = { error: e.message }; }
  if (live.get(p.meta.id) !== p) return;
  if (p.running) watchdog(p);
  p.worker.postMessage({ t: 'answer', n: m.n, ...out });
}
function ask(p, title, fields) {
  const l = (Array.isArray(fields) ? fields : []).slice(0, 20).map((f) => ({ key: String(f?.key).slice(0, 40), label: String(f?.label ?? f?.key).slice(0, 80), type: ['number', 'text', 'color', 'check', 'select'].includes(f?.type) ? f.type : 'text', value: f?.value, min: +f?.min, max: +f?.max, options: (Array.isArray(f?.options) ? f.options : []).slice(0, 100).map(String) }));
  return dialog(`${p.meta.name}: ${String(title ?? '').slice(0, 60)}`, (close) => {
    const inputs = l.map((f) => f.type === 'select' ? h('select', {}, f.options.map((o) => h('option', { value: o, selected: o === String(f.value) }, o))) : f.type === 'check' ? h('input', { type: 'checkbox', checked: f.value === true }) : h('input', { type: f.type, value: String(f.value ?? (f.type === 'color' ? '#808080' : '')), ...(f.type === 'number' ? { step: 'any', ...(Number.isFinite(f.min) ? { min: f.min } : {}), ...(Number.isFinite(f.max) ? { max: f.max } : {}) } : { maxLength: 500 }) }));
    return h('form', { onsubmit: (e) => { e.preventDefault(); close(Object.fromEntries(l.map((f, i) => [f.key, f.type === 'check' ? inputs[i].checked : f.type === 'number' ? +inputs[i].value : inputs[i].value]))); } }, l.map((f, i) => (f.type === 'check' ? h('label.check', {}, inputs[i], h('span', {}, f.label)) : h('label.field', {}, f.label, inputs[i]))), h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Aceptar')));
  }).then((v) => v ?? null);
}

const NEEDS = { read: 'Leer los archivos del proyecto abierto', write: 'Crear y modificar archivos del proyecto abierto' };
export function pluginPanel(host) {
  const box = h('div.scroll.plugins');
  host.append(h('div.panelhead', {}, h('strong', {}, 'Complementos'), h('span.grow'), button('', () => api('pluginFolder'), { ic: 'folder', cls: 'ghost', title: 'Abrir la carpeta de complementos' }), button('Instalar', install, { ic: 'plus', cls: 'primary' })), box);
  let list = [];
  changed = () => { if (!host.hidden) draw(); };
  async function install() { const id = await api('pluginInstall'); if (!id) return; await load(); const p = list.find((x) => x.id === id); if (p && !p.on) await toggle(p); }
  async function toggle(p) {
    if (!p.on) {
      const ok = await confirmBox(p.changed ? 'El complemento ha cambiado' : 'Encender complemento', [h('strong', {}, `${p.name} ${p.version}`), p.author && ` · ${p.author}`, h('br'), p.permissions.length ? 'Podrá:' : 'No podrá leer ni cambiar archivos: solo el modelo que tengas abierto cuando uses sus órdenes.', p.permissions.length > 0 && h('ul', {}, p.permissions.map((x) => h('li', {}, NEEDS[x]))), h('br'), 'Funciona aislado: no puede conectarse a internet ni salir del proyecto. Aun así, enciende solo complementos de personas en las que confíes.'], 'Encender');
      if (!ok) return;
      await api('pluginEnable', p.id, true, p.hash);
      await start(p);
    } else { stop(p.id); await api('pluginEnable', p.id, false, ''); }
    await load();
  }
  async function load() { list = await api('plugins'); draw(); }
  function draw() {
    fillWith(box, list.map((p) => {
      const l = live.get(p.id);
      return h('section.plugin', {}, h('div.row', {}, h('strong', {}, p.name), h('span.grow'), !p.error && h('button.toggle', { type: 'button', role: 'switch', 'aria-checked': String(p.on), 'aria-label': `Encender ${p.name}`, onclick: () => toggle(p) }), button('', async () => { if (await confirmBox('Eliminar complemento', `«${p.name}» se moverá a la papelera de Windows.`, 'Eliminar', true)) { stop(p.id); await api('pluginRemove', p.id); await load(); } }, { ic: 'trash', cls: 'ghost', title: 'Eliminar complemento' })),
        p.error ? h('p.error', {}, p.error) : [h('p.dim', {}, [p.version, p.author].filter(Boolean).join(' · ')), p.description && h('p', {}, p.description), p.changed && h('p.error', {}, 'Su archivo ha cambiado desde que lo aceptaste. Revísalo y vuelve a encenderlo.'), l?.error && h('p.error', { role: 'alert' }, l.error),
          l && h('div.row.wrap', {}, [...l.commands.values()].map((c) => button(c.label, () => run(l, c), { ic: 'play', disabled: !!l.running })), l.running && button('Detener', async () => { await start(p); draw(); }, { ic: 'stop' }))]);
    }), !list.length && h('div.empty', {}, icon('plug', 28), h('p', {}, 'Los complementos añaden órdenes nuevas al programa. Son archivos .js hechos para Funis Addon Creator; los de Blockbench no son compatibles.')),
      !list.some((p) => p.id === 'ejemplo_espinas') && button('Crear un complemento de ejemplo', async () => { await api('pluginCreate', EXAMPLE); await load(); toast('Creado. Ábrelo desde su carpeta para aprender cómo está hecho.'); }, { ic: 'code' }));
  }
  /** Al arrancar se inician los que ya estaban encendidos. */
  async function boot() { list = await api('plugins'); for (const p of list) if (p.on) await start(p).catch((e) => { toast(`${p.name}: ${e.message}`, 'error'); }); }
  return { show: () => load().catch(fail), boot };
}
