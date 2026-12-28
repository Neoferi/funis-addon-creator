/** Sistemas de juego listos para usar: qué hay, qué necesita cada uno y qué archivos hay que escribir para añadirlo. */
import { SYSTEM_FILES } from './systemfiles.js';
import { addScriptModule } from './ui.js';
import { compare, modulesOf, setVersions } from './apiversion.js';
import { targets } from './project.js';
import { entryOf } from './scripts.js';
import { tryJsonc } from './jsonc.js';

/** La primera versión con comandos propios. Comprobado con los tipos oficiales de cada versión. */
export const MIN = '2.1.0', DIR = 'scripts/sistemas/';
const text = (v) => "'" + String(v).replace(/[\\']/g, '\\$&').replace(/[\r\n]+/g, ' ') + "'";
const swap = (re, to) => (t) => { if (!re.test(t)) throw new Error('La plantilla ha cambiado'); return t.replace(re, (_, a, b) => a + to + (typeof b === 'string' ? b : '')); };
const num = (key, label, value, min, max, re) => ({ key, type: 'number', label, value, min, max, set: (v) => swap(re, String(Math.max(min, Math.min(max, Math.round(+v) || 0)))) });
const word = (key, label, value, list, re) => ({ key, type: 'text', label, value, list, set: (v) => swap(re, text(v)) });

/** needs: otros sistemas que usa. links: qué unir si también está el otro. */
export const SYSTEMS = [
  { id: 'guardado', label: 'Guardado por jugador', ic: 'save', desc: 'Datos de cada jugador que se conservan al cerrar el mundo, con versión para poder cambiarlos después.', use: '/{ns}:ficha', fields: [] },
  { id: 'economia', label: 'Economía', ic: 'swap', desc: 'Dinero por jugador: se gana al matar criaturas, se paga a otros y se cobra desde tus scripts sin trampas.', use: '/{ns}:dinero · /{ns}:pagar · /{ns}:dar_dinero', fields: [num('inicial', 'Dinero al empezar', 100, 0, 1e6, /(inicial: )\d+/)] },
  { id: 'misiones', label: 'Misiones', ic: 'list', desc: 'Matar, romper, traer o llegar a un sitio, con progreso guardado, premios y misiones que abren otras.', use: '/{ns}:misiones · /{ns}:mision', fields: [num('maximo', 'Misiones a la vez', 3, 1, 50, /(MAXIMO = )\d+/)], links: { economia: "import { alPagar } from './misiones/index.js';\nimport { dar } from './economia/index.js';\n// El dinero de las misiones entra en la economía\nalPagar(dar);" } },
  { id: 'habilidades', label: 'Habilidades', ic: 'spark', desc: 'Impulso, onda, curación y rayo con objetos en la mano, con energía y tiempo de espera.', use: 'Usa una pluma, una vara de blaze, una lágrima de ghast o un fragmento de eco', fields: [num('energia', 'Energía máxima', 100, 10, 10000, /(maxima: )\d+/)] },
  { id: 'armas', label: 'Armas especiales', ic: 'pick', desc: 'Golpes con crítico, efecto, daño alrededor o robo de vida, y armas que disparan a lo que miras con munición.', use: 'Pega con una espada de hierro o de oro, o usa un catalejo con esquirlas de amatista', fields: [] },
  { id: 'mascotas', label: 'Mascotas', ic: 'person', desc: 'Una mascota por jugador que se llama con un objeto, sigue a su dueño, sube de nivel y se guarda.', use: 'Agáchate y usa el objeto elegido', fields: [word('criatura', 'Criatura', 'minecraft:wolf', 'entity', /(criatura: )'[^']*'/), word('objeto', 'Objeto que la llama', 'minecraft:bone', 'item', /(objeto: )'[^']*'/)] },
  { id: 'oleadas', label: 'Oleadas', ic: 'refresh', desc: 'Tandas de criaturas alrededor de un sitio, con descanso, premio y limpieza si no queda nadie.', use: '/{ns}:oleadas', fields: [num('abandono', 'Segundos sin nadie para acabar', 20, 5, 600, /(ABANDONO = )\d+/)] },
  { id: 'jefes', label: 'Jefes con fases', ic: 'eye', desc: 'Una criatura que cambia de fase según su vida, avisa antes de atacar, invoca ayudantes y deja botín.', use: '/summon {criatura}', fields: [word('criatura', 'Criatura que hace de jefe', '{ns}:jefe', 'entity', /(criatura: )'[^']*'(, nombre:)/), word('nombre', 'Nombre en pantalla', 'Guardián', null, /(nombre: )'[^']*'/)] },
  { id: 'mazmorras', label: 'Mazmorras generadas', ic: 'cube', desc: 'Salas al azar unidas entre sí, con criaturas, cofres y un final. Se construye lejos y se borra al terminar.', use: '/{ns}:mazmorra · /{ns}:salir', fields: [num('salas', 'Salas', 8, 3, 10, /(salas: )\d+/), word('final', 'Criatura del final', '{ns}:jefe', 'entity', /(final: )'[^']*'/)] },
  { id: 'componentes', label: 'Componentes propios', ic: 'code', desc: 'Cuatro componentes para el JSON de tus objetos y bloques: efecto al comer, comando al usar, trampolín y pulsar.', use: 'Añade "{ns}:trampolin": {} a los components de un bloque', fields: [] },
];
export const systemById = (id) => SYSTEMS.find((s) => s.id === id);
/** Sistemas que ya tiene el addon. */
export const installed = (has) => SYSTEMS.filter((s) => has(`${DIR}${s.id}/index.js`) || has(`${DIR}${s.id}/index.ts`)).map((s) => s.id);
/** Archivos de un sistema, con el prefijo del addon. */
export function filesOf(id, ns, options = {}) {
  const s = systemById(id), out = {};
  for (const [f, body] of Object.entries(SYSTEM_FILES)) {
    if (!f.startsWith(id + '/')) continue;
    let t = body;
    if (f.endsWith('/ajustes.js')) for (const x of s?.fields ?? []) t = x.set(String(options[x.key] ?? x.value).replaceAll('{ns}', ns))(t);
    out[DIR + f] = own(t, ns);
  }
  return out;
}
const own = (t, ns) => t.replace(/\baddon([:_])/g, ns + '$1');

/** Añade un import al principio del script de arranque, después de los que ya hay. */
function addImport(code, path) {
  if (new RegExp(`import\\s*['"]${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`).test(code)) return code;
  const nl = code.includes('\r\n') ? '\r\n' : '\n', line = `import '${path}';`, all = [...code.matchAll(/^import\b[^;]*?['"][^'"\n]+['"];?[ \t]*$/gm)].at(-1);
  return all ? code.slice(0, all.index + all[0].length) + nl + line + code.slice(all.index + all[0].length) : line + nl + code;
}
/** Quien no pone una versión de scripts alta tiene que decidirlo él. */
export class NeedsVersion extends Error { constructor(now) { super(`Los sistemas necesitan @minecraft/server ${MIN} (Minecraft 1.21.100) y el addon pide la ${now}. Súbela tú en el manifest o acepta el cambio.`); this.now = now; } }

/**
 * Qué hay que escribir para añadir sistemas. No toca el disco.
 * @param {{ ids: string[], ns: string, options?: Record<string, Record<string, any>>, upgrade?: boolean }} o
 * @param {{ read(rel: string): Promise<string | null>, has(rel: string): boolean, uuid(): string }} io
 * @returns {Promise<{ writes: { path: string, data: string, old: boolean }[], notes: string[], open: string }>}
 */
export async function planSystems({ ids, ns, options = {}, upgrade = false }, io) {
  if (!/^[a-z0-9_]{2,32}$/.test(ns) || ns === 'minecraft') throw new Error('El prefijo necesita de 2 a 32 minúsculas, números o _ y no puede ser «minecraft»');
  const list = [...new Set(ids)];
  for (const id of list) if (!systemById(id)) throw new Error(`No existe el sistema «${id}». Hay: ${SYSTEMS.map((s) => s.id).join(', ')}`);
  if (!list.length) throw new Error('Elige al menos un sistema');
  const before = installed(io.has), again = list.filter((x) => before.includes(x));
  if (again.length) throw new Error(`Ya está en el addon: ${again.join(', ')}. Se cambia en ${DIR}${again[0]}/ajustes.js`);
  const notes = [], writes = [], text = await io.read('manifest.json'), m = tryJsonc(text ?? '');
  if (!m) throw new Error('El manifest.json del behavior pack no se puede leer');
  const now = modulesOf(m).server, entry = entryOf(m) ?? ['scripts/main.js', 'scripts/main.ts'].find(io.has) ?? 'scripts/main.js';
  let next = text;
  if (now && compare(now, MIN) < 0) {
    if (!upgrade) throw new NeedsVersion(now);
    const t = targets().find((x) => x.server === MIN); next = setVersions(next, t, { engine: compare(m.header?.min_engine_version, t.v) < 0 }); notes.push(`El manifest pasa a pedir @minecraft/server ${t.server} y Minecraft ${t.v}. Repasa tus scripts antiguos: cambian varios nombres.`);
  }
  if (!entryOf(m)) {
    next = addScriptModule(next, entry, io.uuid()) ?? next;
    const got = modulesOf(tryJsonc(next)).server;
    if (compare(got, MIN) < 0) { if (!upgrade) throw new NeedsVersion(got ?? 'una anterior'); const t = targets().find((x) => x.server === MIN); next = setVersions(next, t, { engine: true }); notes.push(`El manifest pasa a pedir Minecraft ${t.v}.`); }
  }
  if (next !== text) writes.push({ path: 'manifest.json', data: next, old: true });

  for (const id of ['comun', ...list]) for (const [path, data] of Object.entries(filesOf(id, ns, options[id]))) {
    if (io.has(path) || io.has(path.replace(/\.js$/, '.ts'))) { if (id !== 'comun') throw new Error(`Ya existe «${path}»`); continue; }
    writes.push({ path, data, old: false });
  }
  // Uniones entre los sistemas que habrá al terminar
  const all = [...before, ...list], links = DIR + 'enlaces.js', add = SYSTEMS.flatMap((s) => (all.includes(s.id) ? Object.entries(s.links ?? {}) : []).filter(([o]) => all.includes(o) && (list.includes(o) || list.includes(s.id))).map(([, code]) => code));
  if (add.length) {
    const old = io.has(links) ? await io.read(links) : null, body = add.filter((c) => !old?.includes(c.split('\n')[0]));
    if (body.length) writes.push({ path: links, data: (old ? old.trimEnd() + '\n\n' : '// @ts-check\n/** Une unos sistemas con otros. */\n') + body.join('\n\n') + '\n', old: !!old });
  }
  const ts = entry.replace(/\.js$/i, '.ts'), up = entry.split('/').slice(1, -1).map(() => '..').join('/') || '.';
  const starts = [...list.map((id) => `${up}/sistemas/${id}/index.js`), ...(add.length ? [`${up}/sistemas/enlaces.js`] : [])];
  for (const file of new Set([ts, entry].filter(io.has).concat(io.has(ts) || io.has(entry) ? [] : [entry]))) {
    const old = io.has(file) ? await io.read(file) : null;
    if (old === null && io.has(file)) throw new Error(`«${file}» no se puede leer`);
    // El .js que sale de un .ts se vuelve a crear solo
    if (file === entry && io.has(ts) && ts !== entry) continue;
    const data = starts.reduce(addImport, old ?? '');
    if (data !== old) writes.push({ path: file, data, old: old !== null });
  }
  for (const id of list) for (const f of systemById(id).fields) if (f.list === 'entity') { const v = String(options[id]?.[f.key] ?? f.value).replaceAll('{ns}', ns); if (!v.startsWith('minecraft:')) notes.push(`«${systemById(id).label}» usa la criatura ${v}: créala si aún no existe.`); }
  const settings = `${DIR}${list[0]}/ajustes.js`;
  return { writes, notes, open: writes.some((w) => w.path === settings) ? settings : `${DIR}${list[0]}/index.js` };
}
