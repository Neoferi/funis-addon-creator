/** Paneles del editor de estructuras: selección, operaciones, pincel y revisión. */
import { h, button, icon, toast, fail, dialog, idx } from './core.js';
import { SHAPES } from '../shared/structshape.js';
import { families, styleMap } from '../shared/structstyle.js';
import { checkStructure, mobSpace, mobSizes } from '../shared/structview.js';
import { structWorld, mobJson } from './structworld.js';
import { THREE } from './scene.js';

const short = (n) => n.replace(/^minecraft:/, ''), seed = () => (Math.random() * 99999) | 0;
const SHAPE_NAMES = { box: 'Caja', ellipsoid: 'Esfera u óvalo', cylinder: 'Cilindro', cone: 'Cono', pyramid: 'Pirámide', dome: 'Cúpula', wedge: 'Rampa' };
const AXES = [['y', 'Vertical (Y)'], ['x', 'Este–oeste (X)'], ['z', 'Norte–sur (Z)']];
const center = (z) => z.from.map((v, i) => Math.floor((v + z.to[i]) / 2));

/** Cada operación: nombre, grupo, campos y qué pide para cada caja. Campo: [clave, tipo, etiqueta, valor, opciones]. */
const JOBS = {
  fill: { group: 'Construir', name: 'Rellenar', f: [['blocks', 'blocks', 'Bloques'], ['hollow', 'check', 'Hueco por dentro', false], ['thickness', 'num', 'Grosor', 1, [1, 32]]], op: (z, v) => ({ op: 'fill', ...z, block: v.blocks, ...(v.hollow ? { hollow: true, inside: 'air', thickness: v.thickness } : {}), seed: v.seed }) },
  shape: { group: 'Construir', name: 'Forma', f: [['kind', 'pick', 'Forma', 'ellipsoid', SHAPES.map((k) => [k, SHAPE_NAMES[k]])], ['blocks', 'blocks', 'Bloques'], ['axis', 'pick', 'Dirección', 'y', AXES], ['flip', 'check', 'Del revés', false], ['hollow', 'check', 'Hueco por dentro', false], ['thickness', 'num', 'Grosor', 1, [1, 32]]], op: (z, v) => ({ op: 'shape', ...z, kind: v.kind, axis: v.axis, flip: v.flip, block: v.blocks, ...(v.hollow ? { hollow: true, thickness: v.thickness } : {}), seed: v.seed }) },
  walls: { group: 'Construir', name: 'Paredes', f: [['blocks', 'blocks', 'Bloques'], ['thickness', 'num', 'Grosor', 1, [1, 32]]], op: (z, v) => ({ op: 'walls', ...z, block: v.blocks, thickness: v.thickness, seed: v.seed }) },
  replace: { group: 'Cambiar', name: 'Reemplazar', f: [['find', 'find', 'Buscar'], ['blocks', 'blocks', 'Poner'], ['keep', 'check', 'Conservar la orientación', true]], op: (z, v) => ({ op: 'replace', ...z, find: v.find, block: v.blocks, keep_states: v.keep, seed: v.seed }) },
  style: { group: 'Cambiar', name: 'Cambiar de material', f: [['from', 'family', 'Material de ahora'], ['to', 'family', 'Material nuevo']], hint: 'Cambia tablones, escaleras, vallas, puertas… por sus parejas. Conserva la orientación y lo que guardan.', op: (z, v, ed) => { const { map, none } = styleMap(ed.s.palette.map((b) => b.name), v.from, v.to, (n) => ed.values?.has(n)); if (none.length) toast(`Sin pareja en ese material: ${none.slice(0, 6).join(', ')}`); if (!Object.keys(map).length) throw new Error('No hay ningún bloque de ese material que se pueda cambiar'); return { op: 'replace_palette', ...z, map }; } },
  shell: { group: 'Cambiar', name: 'Vaciar lo macizo', f: [['thickness', 'num', 'Grosor de la cáscara', 1, [1, 16]]], op: (z, v) => ({ op: 'shell', ...z, thickness: v.thickness }) },
  smooth: { group: 'Cambiar', name: 'Suavizar', f: [['times', 'num', 'Pasadas', 1, [1, 20]]], op: (z, v) => ({ op: 'smooth', ...z, times: v.times }) },
  water: { group: 'Cambiar', name: 'Agua', f: [['mode', 'pick', 'Qué hacer', 'fill', [['fill', 'Llenar'], ['drain', 'Quitar']]], ['block', 'pick', 'Líquido', 'water', [['water', 'Agua'], ['lava', 'Lava']]]], op: (z, v) => ({ op: 'water', ...z, mode: v.mode, block: v.block }) },
  rotate: { group: 'Cambiar', name: 'Girar', f: [['degrees', 'pick', 'Giro', 90, [[90, '90°'], [180, '180°'], [270, '270°']]]], hint: 'Gira también escaleras, puertas, cofres y entidades. Si solo es una parte, su base debe ser cuadrada.', op: (z, v, ed) => ({ op: 'rotate', degrees: v.degrees, ...(ed.zones.list.length ? z : {}) }) },
  mirror: { group: 'Cambiar', name: 'Reflejar', f: [['axis', 'pick', 'Lados que se cambian', 'x', [['x', 'Este y oeste'], ['z', 'Norte y sur']]]], op: (z, v, ed) => ({ op: 'mirror', axis: v.axis, ...(ed.zones.list.length ? z : {}) }) },
  void: { group: 'Cambiar', name: 'Dejar sin nada', f: [], hint: 'Al colocar la estructura, lo que ya hubiera en el mundo se queda como está en esa zona.', op: (z) => ({ op: 'clear', ...z, to_void: true }) },
  tunnel: { group: 'Cuevas y terreno', name: 'Túnel', need: 2, f: [['width', 'num', 'Ancho', 3, [1, 64]], ['height', 'num', 'Alto', 3, [1, 64]], ['round', 'check', 'Redondeado', true], ['wall', 'maybe', 'Pared']], hint: 'Une los centros de las cajas marcadas, en el orden en que las marcaste. Hacen falta dos o más.', all: (l, v) => [{ op: 'tunnel', points: l.map((z) => { const c = center(z); return [c[0], z.from[1], c[2]]; }), width: v.width, height: v.height, round: v.round, ...(v.wall ? { wall: v.wall } : {}), seed: v.seed }] },
  carve: { group: 'Cuevas y terreno', name: 'Cueva', f: [['roughness', 'num', 'Irregular (0 a 1)', 0.35, [0, 1, 0.05]], ['scale', 'num', 'Tamaño de las formas', 5, [1, 64]], ['flat', 'check', 'Suelo plano', false], ['wall', 'maybe', 'Pared']], seeded: true, op: (z, v) => ({ op: 'carve', ...z, roughness: v.roughness, scale: v.scale, flat: v.flat, seed: v.seed, ...(v.wall ? { wall: v.wall } : {}) }) },
  room: { group: 'Cuevas y terreno', name: 'Agrandar sala', need: 1, f: [['thickness', 'num', 'Roca alrededor', 2, [1, 16]], ['grow', 'check', 'Ampliar la estructura si no cabe', true]], hint: 'La caja marcada es la sala que quieres. Conserva cofres, generadores, muebles y la entrada.', op: (z, v) => ({ op: 'expand_room', at: [center(z)[0], z.from[1], center(z)[2]], size: z.from.map((q, i) => z.to[i] - q + 1), floor: z.from[1], thickness: v.thickness, grow: v.grow }) },
  scatter: { group: 'Cuevas y terreno', name: 'Repartir adornos', seeded: true, f: [['on', 'pick', 'Dónde', 'floor', [['floor', 'En el suelo'], ['ceiling', 'En el techo'], ['wall', 'En las paredes']]], ['blocks', 'blocks', 'Adornos'], ['density', 'num', 'Cantidad (0 a 1)', 0.1, [0, 1, 0.01]], ['spacing', 'num', 'Separación', 0, [0, 32]]], op: (z, v) => ({ op: 'scatter', ...z, on: v.on, blocks: v.blocks, density: v.density, spacing: v.spacing, seed: v.seed }) },
};
export { JOBS };

/** Lista de bloques para mezclar, cada uno con su peso. */
function blockList(ed, get, set) {
  const l = get() ?? [], draw = () => { set(l.length ? [...l] : null); ed.panel(); };
  const put = async (i) => { const n = await ed.askBlock(); if (!n) return; const b = await ed.withStates(n); if (i === undefined) l.push({ block: b, weight: 1 }); else l[i].block = b; draw(); };
  return h('div.blockset', {}, l.length ? l.map((x, i) => h('div.row', {}, h('button.name', { type: 'button', title: 'Cambiar', onclick: () => put(i) }, short(x.block.name)), l.length > 1 && h('input', { type: 'number', min: 0.01, max: 100, step: 'any', value: x.weight, title: 'Peso: cuánto sale de este', 'aria-label': 'Peso', onchange: (e) => { x.weight = Math.max(0.01, +e.target.value || 1); set([...l]); } }), button('', () => { l.splice(i, 1); draw(); }, { ic: 'close', cls: 'ghost', title: 'Quitar' })))
    : h('p.hint', {}, ed.block ? `El elegido: ${short(ed.block.name)}` : 'Se usará el bloque elegido'), button('Añadir bloque', () => put(), { ic: 'plus', cls: 'small' }));
}
const field = (label, input) => h('label.field.inline', {}, h('span', {}, label), input);
function control(ed, v, [key, type, label, , opt]) {
  const num = (o) => h('input', { type: 'number', min: o[0], max: o[1], step: o[2] ?? 1, value: v[key], onchange: (e) => { const x = +e.target.value; v[key] = Number.isFinite(x) ? Math.max(o[0], Math.min(o[1], x)) : v[key]; e.target.value = v[key]; } });
  if (type === 'num') return field(label, num(opt));
  if (type === 'check') return h('label.check', {}, h('input', { type: 'checkbox', checked: v[key], onchange: (e) => { v[key] = e.target.checked; } }), label);
  if (type === 'pick') return field(label, h('select', { onchange: (e) => { v[key] = opt[e.target.selectedIndex][0]; } }, opt.map(([k, n]) => h('option', { selected: k === v[key] }, n))));
  if (type === 'blocks') return h('div.field', {}, h('span', {}, label), blockList(ed, () => v[key], (l) => { v[key] = l; }));
  if (type === 'maybe') return h('div.field', {}, h('span', {}, label), v[key] ? h('div.row', {}, h('span.grow', {}, short(v[key].name)), button('Quitar', () => { v[key] = null; ed.panel(); }, { cls: 'small' })) : button('Elegir bloque…', async () => { const n = await ed.askBlock(); if (n) { v[key] = await ed.withStates(n); ed.panel(); } }, { cls: 'small' }));
  if (type === 'find') { const n = ed.counts(), l = [...new Set([...ed.s.palette.keys()].filter((i) => n[i]).map((i) => ed.s.palette[i].name))].sort(); v[key] = v[key] && (l.includes(v[key]) || !v[key].includes(':')) ? v[key] : l[0] ?? 'air'; return field(label, h('select', { onchange: (e) => { v[key] = e.target.value; } }, [['solid', 'Todo lo macizo'], ['decor', 'Todos los adornos'], ...l.map((x) => [x, short(x)])].map(([k, t]) => h('option', { value: k, selected: k === v[key] }, t)))); }
  if (type === 'family') { const l = key === 'from' ? families(ed.s.palette.map((b) => b.name)) : families([...(ed.values?.keys() ?? [])]).sort(); v[key] = l.includes(v[key]) ? v[key] : (key === 'from' ? l[0] : l.find((x) => x === 'spruce') ?? l[0]) ?? ''; return field(label, h('select', { onchange: (e) => { v[key] = e.target.value; } }, l.map((k) => h('option', { value: k, selected: k === v[key] }, k.replaceAll('_', ' '))))); }
  return null;
}

/** Hace la operación elegida sobre las cajas marcadas. */
export async function runJob(ed, id, v) {
  const j = JOBS[id], blocks = v.blocks?.length ? v.blocks : ed.block ? ed.block : null;
  if (j.f.some((x) => x[1] === 'blocks') && !blocks) { await ed.chooseBlock(); if (!ed.block) return null; }
  const val = { ...v, blocks: v.blocks?.length ? v.blocks : ed.block }, l = ed.zones.ranges();
  if (l.length < (j.need ?? 0)) throw new Error(j.need > 1 ? 'Marca al menos dos zonas con «Seleccionar» y Mayús' : 'Marca antes una zona con «Seleccionar».');
  const r = await (j.all ? ed.run(j.all(l, val), { label: j.name }) : ed.onZones((z) => [j.op(z, val, ed)], { label: j.name }));
  if (!r) return null;
  if (!r.change) toast('No cambia nada en esa zona.');
  for (const n of r.notes) toast(n);
  return r;
}
export function zonePanel(ed) {
  const f = ed.forms, l = ed.zones.list, z = ed.zones.box;
  if (ed.ghost) {
    const g = ed.ghost, box = (k, label) => h('label.check', {}, h('input', { type: 'checkbox', checked: g[k], onchange: (e) => { g[k] = e.target.checked; } }), label);
    return h('div.card.ghostcard', {}, h('strong', {}, 'Colocar lo copiado'), h('p.hint', {}, 'Haz clic donde lo quieras o arrastra el rombo. Flechas y Re Pág o Av Pág: una casilla. R gira, M refleja, Intro coloca, Esc cancela.'),
      h('div.row.wrap', {}, button('Girar', () => ed.turnGhost(90), { ic: 'refresh', cls: 'small' }), button('Reflejar', () => ed.turnGhost(0, true), { ic: 'swap', cls: 'small', 'aria-pressed': String(!!g.mirror) })), box('air', 'Pegar también el aire'), box('grow', 'Ampliar la estructura si no cabe'),
      h('div.row', {}, button('Colocar', () => ed.dropGhost(), { cls: 'primary' }), button('Cancelar', () => ed.endGhost())));
  }
  const coords = z && h('div', {}, ['lo', 'hi'].map((k) => h('div.field.inline', {}, h('span', {}, k === 'lo' ? 'Desde' : 'Hasta'), h('div.vec', {}, z[k].map((v, i) => h('input', { type: 'number', value: v, 'aria-label': (k === 'lo' ? 'Desde ' : 'Hasta ') + 'XYZ'[i], onchange: (e) => { z[k][i] = Math.round(+e.target.value) || 0; if (z.lo[i] > z.hi[i]) z[k === 'lo' ? 'hi' : 'lo'][i] = z[k][i]; ed.zones.onChange(); } }))))));
  f.job ??= 'fill';
  const j = JOBS[f.job], v = (f['job:' + f.job] ??= Object.fromEntries([...j.f.map((x) => [x[0], x[3] ?? null]), ['seed', seed()]]));
  const groups = Map.groupBy(Object.entries(JOBS), ([, x]) => x.group);
  const act = async (trial) => { const r = await runJob(ed, f.job, v); if (r?.change && trial) { ed.trial = { job: f.job, n: r.change.idx?.length ?? null }; } ed.panel(); };
  return h('div.zonepanel', {},
    h('div.row', {}, h('h3', {}, 'Selección'), h('span.dim', {}, l.length > 1 ? `${l.length} cajas` : z ? z.lo.map((q, i) => z.hi[i] - q + 1).join(' × ') : 'Todo'), l.length ? button('Quitar', () => ed.zones.clear(), { cls: 'small' }) : button('Marcar', () => ed.setTool('select'), { cls: 'small' })),
    l.length > 1 && h('div.row.wrap', {}, l.map((_, i) => button(String(i + 1), () => { ed.zones.active = i; ed.zones.draw(); ed.panel(); }, { cls: 'small', 'aria-pressed': String(i === ed.zones.active), title: 'Elegir esta caja' })), button('', () => ed.zones.set(l.filter((_, i) => i !== ed.zones.active)), { ic: 'trash', cls: 'ghost', title: 'Quitar esta caja' })),
    coords,
    h('div.row.wrap', {}, l.length ? [button('Copiar', () => ed.copy(), { ic: 'copy', cls: 'small', title: 'Copiar (Ctrl+C)' }), button('Cortar', () => ed.copy(true), { cls: 'small', title: 'Cortar (Ctrl+X)' }), button('Vaciar', () => ed.onZones((q) => ({ op: 'clear', ...q })), { cls: 'small', title: 'Llenar de aire (Supr)' }), button('Recortar', () => ed.run([{ op: 'crop', from: z.lo, to: z.hi }]).then(() => ed.zones.clear()), { cls: 'small', title: 'La estructura se queda solo con esta caja' })] : null, ed.canPaste && button('Pegar', () => ed.paste(), { cls: 'small', title: 'Pegar (Ctrl+V)' })),
    h('details.fold', { open: f.open === true, ontoggle: (e) => { if (e.target.isConnected) f.open = e.target.open; } }, h('summary', { onclick: (e) => { f.open = !e.currentTarget.parentElement.open; } }, 'Operaciones'), h('div.foldbody', {},
      h('select', { 'aria-label': 'Operación', onchange: (e) => { f.job = e.target.value; ed.trial = null; ed.panel(); } }, [...groups].map(([g, x]) => h('optgroup', { label: g }, x.map(([k, q]) => h('option', { value: k, selected: k === f.job }, q.name))))),
      j.hint && h('p.hint', {}, j.hint), j.f.map((x) => control(ed, v, x)),
      ed.trial?.job === f.job ? h('div.card.trial', {}, h('p', {}, ed.trial.n === null ? 'Vista previa: cambia el tamaño.' : `Vista previa: cambian ${ed.trial.n.toLocaleString()} casillas.`), h('div.row.wrap', {}, button('Aplicar', () => { ed.trial = null; ed.panel(); }, { cls: 'primary small' }), (j.seeded || v.blocks?.length > 1) && button('Otra variante', async () => { await ed.undo(); v.seed = seed(); await act(true); }, { ic: 'refresh', cls: 'small' }), button('Descartar', () => ed.undo(), { cls: 'small' })))
        : h('div.row', {}, button('Vista previa', () => act(true), { ic: 'eye', cls: 'small' }), button('Aplicar', () => { if (j.seeded) v.seed = seed(); return act(false); }, { cls: 'primary small' })))));
}

const MODES = [['paint', 'Pintar lo que hay'], ['place', 'Añadir'], ['erase', 'Quitar'], ['smooth', 'Suavizar']], TIPS = [['sphere', 'Redondo'], ['cube', 'Cuadrado'], ['disc', 'Plano']];
export function brushPanel(ed) {
  const b = ed.brush, pick = (k, label, l) => field(label, h('select', { onchange: (e) => { b[k] = l[e.target.selectedIndex][0]; ed.panel(); } }, l.map(([v, t]) => h('option', { selected: v === b[k] }, t))));
  return h('div.card', {}, h('strong', {}, 'Pincel'), pick('mode', 'Qué hace', MODES), pick('shape', 'Punta', TIPS), field(`Tamaño: ${b.radius * 2 + 1}`, h('input', { type: 'range', min: 0, max: 12, value: b.radius, oninput: (e) => { b.radius = +e.target.value; e.target.previousSibling.textContent = `Tamaño: ${b.radius * 2 + 1}`; } })),
    b.mode !== 'smooth' && field(`Densidad: ${Math.round(b.density * 100)} %`, h('input', { type: 'range', min: 5, max: 100, step: 5, value: b.density * 100, oninput: (e) => { b.density = e.target.value / 100; e.target.previousSibling.textContent = `Densidad: ${e.target.value} %`; } })),
    b.mode === 'paint' && h('label.check', {}, h('input', { type: 'checkbox', checked: b.surface, onchange: (e) => { b.surface = e.target.checked; } }), 'Solo la superficie'),
    ['paint', 'place'].includes(b.mode) && h('div.field', {}, h('span', {}, 'Bloques'), blockList(ed, () => b.blocks, (l) => { b.blocks = l; })), h('p.hint', {}, 'Arrastra sobre los bloques. Fuera de ellos o con el botón derecho se mueve la vista.'));
}

/** Revisión de fallos, espacio para criaturas y edificio jigsaw. */
export function checkPanel(ed) {
  return h('div.row.wrap', {}, button('Revisar', () => checkDialog(ed), { ic: 'check', cls: 'small', title: 'Puertas a medias, bloques que caen, datos rotos…' }), button('¿Cabe una criatura?', () => mobDialog(ed), { ic: 'person', cls: 'small' }), button('Armar edificio jigsaw', async () => (await import('./structjigsaw.js')).openJigsaw(), { ic: 'cube', cls: 'small' }));
}
async function checkDialog(ed) {
  const w = await structWorld(), l = checkStructure(ed.s, w), g = [...Map.groupBy(l, (x) => x.level + '|' + x.message)].sort((a, b) => 'ewi'.indexOf(a[0][0]) - 'ewi'.indexOf(b[0][0]));
  dialog('Revisión de la estructura', (close) => (!g.length ? h('p', {}, 'Sin problemas.') : g.slice(0, 200).map(([, x]) => h('div.card', {}, h('div.row', {}, icon(x[0].level === 'info' ? 'eye' : 'warn'), h('strong', {}, x[0].message), h('span.dim', {}, x.length > 1 ? `×${x.length}` : '')), x[0].at && h('div.row.wrap', {}, x.slice(0, 8).map((q) => button(q.at.join(', '), () => { close(); ed.goTo(q.at); }, { cls: 'small' })))))), { wide: true });
}
function mobDialog(ed) {
  const mobs = idx('entity'), out = h('div'), id = 'mobs-' + Math.random().toString(36).slice(2);
  const go = async (e) => {
    e.preventDefault(); const name = input.value.trim(), full = name.includes(':') ? name : 'minecraft:' + name;
    if (!mobs.includes(full)) { out.replaceChildren(h('p.error', {}, 'No existe esa criatura.')); return; }
    const sizes = mobSizes(await mobJson(full)), w = await structWorld();
    out.replaceChildren(...sizes.slice(0, 6).map((q) => {
      const r = mobSpace(ed.s, { width: q.width, height: q.height, own: w.own, list: true });
      return h('div.card', {}, h('strong', {}, `${q.name || short(full)}: ${q.width} × ${q.height}`), q.guess && h('p.hint', {}, 'No tiene collision_box: se usa la medida normal.'),
        h('p', {}, !r.best ? 'No cabe en ningún sitio.' : r.best.exit ? `Cabe en ${r.cells} posiciones. Desde la zona más amplia (${r.best.n}) puede llegar a la salida.` : `Cabe en ${r.cells} posiciones. Desde la zona más amplia (${r.best.n}) no puede llegar a ninguna salida.`),
        r.spawners.map((x) => h('p', { class: x.spots && x.exit ? '' : 'error' }, `Generador en ${x.at.join(', ')} (${x.mobs.map(short).join(', ') || '—'}). `, x.spots ? (x.exit ? 'Cabe y puede salir.' : 'Cabe, pero no puede salir.') : 'No cabe a su alrededor: no aparecerá.')),
        r.cells > 0 && button('Ver dónde cabe', () => { showSpots(ed, r); out.closest('dialog').close(); }, { cls: 'small' }));
    }));
  };
  const input = h('input', { list: id, autofocus: true, spellcheck: false, placeholder: 'Ejemplo: zombie' });
  return dialog('¿Cabe una criatura?', () => h('form', { onsubmit: go }, h('label.field', {}, 'Criatura', input), h('datalist', { id }, mobs.map((m) => h('option', { value: m }))), h('p.hint', {}, 'Usa su collision_box y sus grupos. Cuenta el suelo firme, el alto libre y los escalones de un bloque. En el juego puede haber más obstáculos.'), h('footer', {}, h('button.btn.primary', { type: 'submit' }, 'Comprobar')), out), { wide: true });
}
/** Suelo donde cabe: verde si desde ahí se sale, rojo si no. */
function showSpots(ed, r) {
  hideSpots(ed);
  const l = r.spots.slice(0, 40000), m = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.06, 0.9), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.7, depthTest: false }), l.length), q = new THREE.Matrix4(), ok = new THREE.Color(0x3ddc84), no = new THREE.Color(0xff5252);
  l.forEach((x, i) => { m.setMatrixAt(i, q.makeTranslation(x.at[0] + r.w / 2, x.at[1] + 0.05, x.at[2] + r.w / 2)); m.setColorAt(i, x.out ? ok : no); });
  ed.spots = m; ed.view.scene.add(m); ed.view.draw(); toast('Verde: cabe y puede salir. Rojo: cabe, pero se queda encerrada. Esc para quitarlo.', 'info', 7000);
}
export function hideSpots(ed) { if (ed.spots) { ed.view.scene.remove(ed.spots); ed.spots.geometry.dispose(); ed.spots.material.dispose(); ed.spots.dispose(); ed.spots = null; ed.view.draw(); return true; } return false; }
