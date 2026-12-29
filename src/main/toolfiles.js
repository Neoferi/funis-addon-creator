/** Herramientas de proyecto y archivos: abrir, mover, buscar usos, renombrar, cambios en masa, historial, Git y copia completa. */
import path from 'node:path';
import * as P from './packs.js';
import { renameText, renameNbt, editJson, diffText } from '../shared/bulk.js';
import { FILES, checkProject } from '../shared/project.js';
import { TEXTUAL } from '../shared/scripts.js';
import { S as s, N as n, B as b, ARR as arr, OBJ as obj, PACK, PATH, FROM, page } from './toolkit.js';

const DRY = b('Solo decir qué cambiaría, sin guardar'), CODE = s('Código de la versión, entero o sus primeras letras');
export const FILE_TOOLS = [
  { name: 'list_projects', description: 'Proyectos que el programa encuentra en Minecraft, y cuál está abierto.', input: obj({}) },
  { name: 'create_project', write: true, description: 'Crea un addon nuevo en Minecraft: behavior pack y resource pack enlazados, con su manifest, idiomas, archivos iniciales y, si se pide, script. No toca los que ya hay. Después ábrelo con open_project.', input: obj({ name: s('Nombre visible, hasta 60 letras'), namespace: s('Prefijo: de 2 a 32 minúsculas, números o _'), description: s('Qué hace el addon'), author: s('Autor'), minecraft: s('Versión mínima. Ejemplo: 1.26.70. Por defecto, la más nueva que conoce el programa'), scripts: b('Con script de entrada; por defecto sí'), dry_run: DRY }, ['name', 'namespace']) },
  { name: 'open_project', description: 'Abre otro proyecto de list_projects. No funciona si el usuario tiene cambios sin guardar.', input: obj({ id: s('Identificador que da list_projects') }, ['id']) },
  { name: 'move_file', write: true, description: 'Mueve o cambia de nombre un archivo. Dice qué archivos lo nombran por su ruta. Nunca reemplaza otro.', input: obj({ pack: PACK, path: PATH, to: s('Ruta nueva'), force: b('Moverlo aunque otros archivos lo nombren por su ruta'), dry_run: DRY }, ['pack', 'path', 'to']) },
  { name: 'copy_file', write: true, description: 'Copia un archivo dentro del proyecto. Nunca reemplaza otro.', input: obj({ pack: PACK, path: PATH, to: s('Ruta de la copia'), to_pack: PACK }, ['pack', 'path', 'to']) },
  { name: 'trash_file', write: true, allow: 'trash', description: 'Envía archivos a la papelera de Windows, nunca los borra del todo. Si otros los usan, primero lo dice y no hace nada.', input: obj({ pack: PACK, paths: arr(PATH, 'Archivos, hasta 200'), force: b('Enviarlos aunque se usen. Solo si el usuario lo confirma'), dry_run: DRY }, ['pack', 'paths']) },
  { name: 'find_usages', description: 'Dónde se usa un archivo o un identificador: BP, RP, scripts, funciones, textos, estructuras y botines, con sus líneas.', input: obj({ id: s('Identificador. Ejemplo: miaddon:trol, animation.trol.walk o textures/entity/trol'), pack: PACK, path: s('O un archivo: busca todo lo que define'), limit: n('Cuántos archivos; por defecto 60'), from: FROM }) },
  { name: 'rename_id', write: true, description: 'Cambia un identificador en todo el addon: BP, RP, scripts, funciones, textos y estructuras. Usa antes dry_run. No cambia nombres de archivo.', input: obj({ from: s('Identificador actual'), to: s('Identificador nuevo'), dry_run: DRY }, ['from', 'to']) },
  { name: 'edit_files', write: true, description: 'Hace el mismo cambio en muchos archivos; o se guardan todos o ninguno. Con json cambia valores por ruta y conserva comentarios; con text reemplaza texto. Usa antes dry_run.', input: obj({
    pack: PACK, folder: s('Carpeta. Ejemplo: entities/'), filter: s('Texto que debe contener la ruta'), paths: arr(PATH, 'O la lista exacta de archivos'),
    json: arr({ type: 'object', properties: { set: s('Ruta, con * para cualquiera. Ejemplo: minecraft:entity/components/minecraft:health/max'), delete: s('Ruta que se quita'), rename_key: s('Ruta cuya clave cambia de nombre'), to: s('Nombre nuevo de la clave'), multiply: s('Ruta de números'), by: n('Factor'), create: b('Con set, crear la ruta si no existe') }, additionalProperties: true }, 'Cambios: {set, value, create}, {delete}, {rename_key, to} o {multiply, by}'),
    when: { type: 'object', description: 'Solo en los archivos que cumplan: {path, exists: true o false} o {path, equals}', properties: { path: s('Ruta JSON') }, required: ['path'], additionalProperties: true },
    text: arr(obj({ find: s('Texto o expresión'), replace: s('Texto nuevo; con regex admite $1'), regex: b('find es una expresión regular') }, ['find', 'replace']), 'Reemplazos de texto'), dry_run: DRY }, ['pack']) },
  { name: 'history_list', description: 'Versiones anteriores de un archivo que el programa guardó antes de cada cambio.', input: obj({ pack: PACK, path: PATH }, ['pack', 'path']) },
  { name: 'history_restore', write: true, description: 'Recupera una versión anterior de un archivo. La actual queda también en el historial.', input: obj({ pack: PACK, path: PATH, version: n('Número que da history_list'), dry_run: DRY }, ['pack', 'path', 'version']) },
  { name: 'git_status', description: 'Estado de Git del pack: rama, archivos cambiados y últimas versiones.', input: obj({ pack: PACK, from: FROM }, ['pack']) },
  { name: 'git_diff', description: 'Qué cambió. Sin version compara lo de ahora con la última versión guardada; con ella, lo que cambió esa versión.', input: obj({ pack: PACK, path: s('Solo este archivo'), version: CODE }, ['pack']) },
  { name: 'git_checkpoint', write: true, description: 'Guarda una versión del pack en Git, con todo lo cambiado o solo paths. Solo en packs que ya usan Git.', input: obj({ pack: PACK, message: s('Qué cambió, en una frase'), paths: arr(PATH, 'Solo estos archivos'), dry_run: DRY }, ['pack', 'message']) },
  { name: 'git_restore', write: true, description: 'Vuelve el pack a una versión de Git. Siempre pide confirmación al usuario en la ventana.', input: obj({ pack: PACK, version: CODE, dry_run: DRY }, ['pack', 'version']) },
  { name: 'backup_project', write: true, description: 'Copia completa del proyecto en un .zip, fuera de la carpeta de Minecraft. Hazla antes de cambios grandes.', input: obj({ dry_run: DRY }) },
];

/** @param host proyectos, papelera, Git, búsqueda y copias: lo pone main.js */
export function fileRun(kit, host) {
  const { need, idOf, real, absent, load, save, askUi, files, problems, text8 } = kit;
  const kindOf = (id) => (id === need().bp ? 'BP' : 'RP'), packs = () => { const c = need(); return [c.bp, c.rp].filter(Boolean); };
  const more = (l, k, f) => l.slice(0, k).map(f).join('\n') + (l.length > k ? `\n… y ${l.length - k} más` : '');
  const when = (t) => new Date(t).toLocaleString('es');
  const dirty = async () => new Set((await askUi('dirtyList', {})).map((x) => x.id + '|' + x.rel.toLowerCase()));

  /** Guarda varios archivos o ninguno: si uno falla se devuelven los demás a como estaban. */
  async function saveAll(ctx, list) {
    const busy = await dirty(), bad = list.filter((f) => busy.has(f.id + '|' + f.rel.toLowerCase()));
    if (bad.length) throw new Error(`El usuario tiene cambios sin guardar en: ${bad.slice(0, 5).map((f) => f.rel).join(', ')}. Pídele que los guarde o los cierre. No se ha cambiado nada.`);
    const done = [];
    try {
      for (const f of list) { const w = []; await save({ onWrite: (x) => w.push(x) }, f.id, f.rel, f.data, f.old, true); done.push(...w); }
    } catch (e) {
      const lost = [];
      for (const w of done.reverse()) { const r = await (w.before ? P.writeFile(w.id, w.rel, Buffer.from(w.before), w.mtime) : host.trash(w.id, w.rel).then(() => ({}))).catch(() => ({ conflict: true })); if (r.conflict) lost.push(w.rel); }
      throw new Error(`${e.message} ${lost.length ? `Estos archivos quedaron cambiados y su versión anterior está en el historial: ${lost.join(', ')}` : 'No se ha cambiado ninguno.'}`, { cause: e });
    }
    for (const w of done) ctx.onWrite?.(w);
  }
  kit.saveAll = saveAll;
  /** Quién nombra lo que define un archivo. byPath: solo lo que depende de su ruta, que es lo que se rompe al moverlo. */
  async function users(id, rel, byPath) {
    const defs = (await host.defs(id, [rel])).filter(([l]) => !byPath || ['texture', 'soundFile', 'lootTable', 'tradeTable', 'function', 'structure'].includes(l));
    const names = defs.filter(([l]) => !['lang', 'property', 'event', 'family', 'blockState'].includes(l)), out = names.length ? await host.usages(names.map(([l, x]) => ({ list: l, name: x })), [{ id, rel }], 4) : [];
    // Los scripts se nombran entre ellos por ruta relativa
    if (/^scripts\/.+\.(js|ts)$/i.test(rel)) { const base = path.posix.basename(rel).replace(/\.(js|ts)$/i, ''); for (const x of await host.find({ query: `(from|import)\\s*\\(?\\s*['"][^'"]*\\b${base.replace(/\W/g, '\\$&')}(\\.js)?['"]`, regex: true, limit: 40, folder: 'scripts/' }, [id])) if (x.rel !== rel) out.push({ id, rel: x.rel, lines: [x.line] }); }
    return { defs, out };
  }
  const showUse = (l, k = 20, from = 0) => page(l, { from, limit: k }, 20, 500, (x) => `- ${kindOf(x.id)}/${x.rel}${x.lines.length ? `: línea ${x.lines.slice(0, 5).join(', ')}` : ''}${x.n > 5 ? ` (${x.n} veces)` : ''}`);
  const free = (id, rel) => { P.checkRel(rel); if (files(id).some((f) => f.toLowerCase() === rel.toLowerCase())) throw new Error(`Ya existe «${rel}»`); };
  const here = (id, rel) => { const f = real(id, P.checkRel(rel)); if (!files(id).includes(f)) throw new Error(`No existe «${rel}»`); if (/^manifest\.json$/i.test(f)) throw new Error('manifest.json no se puede mover ni quitar: sin él el pack no existe'); return f; };
  const clean = async (id, rels) => { const d = await dirty(), bad = rels.filter((r) => d.has(id + '|' + r.toLowerCase())); if (bad.length) throw new Error(`El usuario tiene cambios sin guardar en: ${bad.join(', ')}`); };
  const hashOf = async (id, v) => { const q = v.toLowerCase(), l = (await host.git.log(id)).filter((x) => x.hash.startsWith(q)); if (q.length < 4 || l.length !== 1) throw new Error(l.length > 1 && q.length >= 4 ? 'Ese código vale para varias versiones; escribe más letras' : 'No se encontró esa versión. Mira git_status'); return l[0]; };

  return {
    async list_projects() {
      const l = await host.projects(), c = (() => { try { return need(); } catch { return null; } })();
      return l.length ? more(l, 200, (p) => `${p.id}: ${p.name} (${['bp', 'rp', 'sp', 'wt'].filter((k) => p[k]).map((k) => k.toUpperCase()).join(' + ')}, usuario ${p.user}, ${when(p.mtime)})${c && [c.bp, c.rp].includes(p.id) ? ' ← abierto' : ''}`) : 'No se encontró ningún proyecto en Minecraft';
    },
    async create_project(a, ctx) {
      const v = await host.targets(), l = await host.projects(), c = (() => { try { return need(); } catch { return null; } })(), mine = c && l.find((p) => [c.bp, c.rp].includes(p.id)), users = await host.users(), o = { name: a.name.trim(), namespace: a.namespace, description: (a.description ?? '').trim(), author: (a.author ?? '').trim(), target: a.minecraft ?? v[0]?.v, user: mine?.user ?? (users.includes('Shared') ? 'Shared' : users[0]), packs: ['BP', 'RP'], experiments: [], files: FILES.filter((f) => f.on && (a.scripts !== false || f.id !== 'main')).map((f) => f.id), world: null, icon: null, rpInBp: true, bpInRp: true, direct: false, bds: false };
      if (!v.some((t) => t.v === o.target)) throw new Error(`No conozco esa versión. Hay: ${v.map((t) => t.v).join(', ')}`);
      const no = checkProject(o); if (no) throw new Error(no.message);
      if (a.dry_run) return `Prueba: no se ha creado nada. Se crearía «${o.name}» (BP + RP) para Minecraft ${o.target}, prefijo «${o.namespace}», usuario ${o.user}.`;
      const id = await host.createProject(o);
      return `Creado: ${o.name}, para Minecraft ${o.target}, prefijo «${o.namespace}». ${ctx.self ? 'Pide al usuario que lo abra.' : `Ábrelo con open_project {id: "${id}"}.`}`;
    },
    async open_project(a, ctx) {
      if (ctx.self) throw new Error('Cambiar de proyecto cierra esta conversación. Pide al usuario que lo abra él.');
      const p = (await host.projects()).find((x) => x.id === a.id);
      if (!p) throw new Error('No existe ese proyecto. Usa un identificador de list_projects');
      if ((await dirty()).size) throw new Error('El usuario tiene cambios sin guardar. Pídele que los guarde antes de cambiar de proyecto.');
      await askUi('openProject', { id: p.id }, 90000);
      return `Abierto: ${p.name}`;
    },
    async move_file(a) {
      const id = idOf(a.pack), rel = here(id, a.path), same = rel.toLowerCase() === a.to.toLowerCase();
      if (path.posix.extname(rel).toLowerCase() !== path.posix.extname(a.to).toLowerCase()) throw new Error('La extensión debe ser la misma');
      if (rel === a.to) throw new Error('Es la misma ruta');
      if (!same) free(id, a.to); else P.checkRel(a.to);
      await clean(id, [rel]);
      const { out } = await users(id, rel, true);
      if (a.dry_run || (out.length && !a.force)) return `${a.dry_run ? 'Prueba: no se ha movido.' : 'No se ha movido.'} ${out.length ? `${out.length} archivos lo nombran por su ruta y dejarían de encontrarlo:\n${showUse(out)}\n${a.dry_run ? '' : 'Repítelo con force: true y corrígelos después con rename_id o edit_files.'}` : 'Nadie lo nombra por su ruta.'}`;
      await P.keepCopy(id, rel); await P.renamePath(id, rel, a.to);
      const l = files(id), i = l.indexOf(rel); if (i >= 0) l[i] = a.to;
      return `Movido: ${rel} → ${a.to}.${out.length ? ` Hay que corregir ${out.length} archivos que lo nombran:\n${showUse(out)}` : ''}`;
    },
    async copy_file(a, ctx) {
      const id = idOf(a.pack), to = a.to_pack ? idOf(a.to_pack) : id, rel = here(id, a.path);
      free(to, a.to);
      const old = await load(id, rel, 128 * 1024 * 1024), done = await save(ctx, to, a.to, Buffer.from(old.data), null), d = (await host.defs(id, [rel])).filter(([l]) => ['entity', 'item', 'block', 'geometry', 'animation', 'animationController', 'renderController', 'particle', 'clientEntity', 'attachable', 'feature', 'featureRule', 'recipe', 'biome'].includes(l));
      return `Copiado: ${rel} → ${done}.${d.length ? ` Ojo: los dos definen ${d.slice(0, 5).map((x) => x[1]).join(', ')}. Cambia el identificador en la copia.` : ''}`;
    },
    async trash_file(a) {
      const id = idOf(a.pack);
      if (!a.paths.length || a.paths.length > 200) throw new Error('Indica de 1 a 200 archivos');
      const rels = [...new Set(a.paths.map((p) => here(id, p)))], gone = new Set(rels.map((r) => id + '/' + r)), used = [];
      await clean(id, rels);
      for (const r of rels) { const out = (await users(id, r, false)).out.filter((x) => !gone.has(x.id + '/' + x.rel)); if (out.length) used.push([r, out]); }
      const text = used.map(([r, l]) => `«${r}» se usa en ${l.length} archivos:\n${showUse(l, 8)}`).join('\n');
      if (a.dry_run || (used.length && !a.force)) return `${a.dry_run ? 'Prueba: no se ha enviado nada a la papelera.' : 'No se ha enviado nada a la papelera.'} ${used.length ? text : `Nadie usa ${rels.length > 1 ? 'esos archivos' : 'ese archivo'}.`}${used.length && !a.dry_run ? '\nPregunta al usuario; si quiere seguir, usa force: true.' : ''}`;
      const done = [];
      for (const r of rels) { try { await P.keepCopy(id, r); await host.trash(id, r); } catch (e) { throw new Error(`${e.message}. ${done.length ? `Ya están en la papelera: ${done.join(', ')}` : 'No se ha quitado nada.'}`, { cause: e }); } done.push(r); const l = files(id), i = l.indexOf(r); if (i >= 0) l.splice(i, 1); }
      return `En la papelera de Windows: ${more(done, 20, (x) => x)}${text ? `\nQueda por corregir:\n${text}` : ''}`;
    },
    async find_usages(a) {
      const k = Math.max(1, Math.min(500, Math.round(a.limit ?? 60)));
      if (!a.id && !(a.path && a.pack)) throw new Error('Indica id, o pack y path');
      if (a.path) { const id = idOf(a.pack), rel = real(id, P.checkRel(a.path)); if (!files(id).includes(rel)) throw new Error(`No existe «${a.path}»`); const { defs, out } = await users(id, rel, false); return `«${rel}» define: ${defs.slice(0, 20).map(([l, x]) => `${x} (${l})`).join(', ') || 'nada que se pueda nombrar'}${defs.length > 20 ? '…' : ''}\n${out.length ? `Lo usan ${out.length} archivos:\n${showUse(out, k, a.from)}` : 'Ningún otro archivo lo usa.'}`; }
      const def = await host.whereDefined(a.id), out = await host.usages([{ list: def[0]?.list ?? '', name: a.id }], [], 6);
      return `${def.length ? `Se define en: ${def.slice(0, 6).map((d) => `${kindOf(d.id)}/${d.rel} (${d.list})`).join(', ')}` : 'No se define en este addon'}\n${out.length ? `Aparece en ${out.length} archivos:\n${showUse(out, k, a.from)}` : 'No aparece en ningún archivo.'}`;
    },
    async rename_id(a, ctx) {
      const { from, to } = a, ns = /^[a-z0-9_.-]+:[\w./-]+$/i, dots = /^[\w]+(\.[\w-]+)+$/;
      const kind = ns.test(from) ? ns : dots.test(from) ? dots : null;
      if (!kind) throw new Error('Solo se renombran identificadores con espacio de nombres (miaddon:trol) o con puntos (animation.trol.walk)');
      if (!kind.test(to)) throw new Error(`«${to}» no tiene la misma forma que «${from}»`);
      if (/^minecraft:/i.test(from) || /^minecraft:/i.test(to)) throw new Error('Los identificadores de Minecraft no se pueden cambiar');
      if (from === to) throw new Error('Los dos identificadores son iguales');
      const def = await host.whereDefined(from), clash = await host.whereDefined(to);
      if (!def.length) throw new Error(`«${from}» no se define en este addon. Comprueba cómo se escribe con search`);
      if (clash.length) throw new Error(`«${to}» ya existe en ${clash[0].rel}`);
      const list = [], total = [];
      for (const u of await host.usages([{ list: '', name: from }], [], 3)) {
        const old = await load(u.id, u.rel), r = /\.mcstructure$/i.test(u.rel) ? renameNbt(old.data, from, to) : renameText(Buffer.from(old.data).toString('utf8'), from, to);
        if (r.n) { list.push({ id: u.id, rel: u.rel, old, data: r.bytes ? Buffer.from(r.bytes) : r.text }); total.push({ ...u, n: r.n }); }
      }
      const sum = `${total.reduce((x, y) => x + y.n, 0)} veces en ${total.length} archivos:\n${more(total, 40, (x) => `- ${kindOf(x.id)}/${x.rel} ×${x.n}`)}`, half = from.includes(':') ? await host.find({ query: from.split(':')[1], limit: 5, word: true, folder: 'scripts/' }, packs()) : [], loose = half.filter((x) => !x.text.includes(from));
      const note = loose.length ? `\nMira también estos scripts, que pueden montar el nombre a trozos: ${loose.map((x) => `${x.rel}:${x.line}`).join(', ')}` : '';
      if (a.dry_run) return `Prueba: no se ha cambiado nada. «${from}» → «${to}», ${sum}${note}`;
      await saveAll(ctx, list);
      return `Cambiado «${from}» → «${to}», ${sum}${note}\nLos mundos ya creados guardan el nombre antiguo: lo que hubiera colocado con él desaparece.`;
    },
    async edit_files(a, ctx) {
      const id = idOf(a.pack), q = a.filter?.toLowerCase(), dir = a.folder?.toLowerCase().replace(/^\/|\/$/g, '');
      if (!a.json?.length === !a.text?.length) throw new Error('Indica json o text, uno de los dos');
      if (!a.paths && !q && !dir) throw new Error('Indica qué archivos: folder, filter o paths');
      const rels = (a.paths ? a.paths.map((p) => { const r = real(id, P.checkRel(p)); if (!files(id).includes(r)) throw new Error(`No existe «${p}»`); return r; }) : files(id).filter((f) => (!dir || f.toLowerCase().startsWith(dir + '/')) && (!q || f.toLowerCase().includes(q)))).filter((f) => (a.json ? /\.(json|material)$/i : TEXTUAL).test(f));
      if (!rels.length) throw new Error('Ningún archivo cumple eso');
      const list = [], shown = [];
      for (const [i, t] of (a.text ?? []).entries()) if (!t.find) throw new Error(`Reemplazo ${i + 1}: «find» está vacío`);
      for (let i = 0; i < rels.length; i += 40) await Promise.all(rels.slice(i, i + 40).map(async (rel) => {
        const old = await load(id, rel, 8 * 1024 * 1024), text = Buffer.from(old.data).toString('utf8'); let r;
        if (a.json) try { r = editJson(text, a.json, a.when ?? null); } catch (e) { throw new Error(`«${rel}»: ${e.message}. No se ha cambiado nada.`, { cause: e }); } else r = await host.replace(text, a.text);
        if (r.n && r.text !== text) list.push({ id, rel, old, data: r.text, n: r.n, before: text });
      }));
      if (!list.length) return `Ninguno de los ${rels.length} archivos cambia.`;
      list.sort((x, y) => x.rel.localeCompare(y.rel));
      for (const f of list.slice(0, 3)) shown.push(`${f.rel}\n${diffText(f.before, f.data, { context: 1, max: 14 }).text}`);
      const sum = `${list.length} de ${rels.length} archivos cambian:\n${more(list, 30, (f) => `- ${f.rel} ×${f.n}`)}\n\nEjemplos:\n${shown.join('\n\n')}`;
      if (a.dry_run) return `Prueba: no se ha guardado nada. ${sum}`;
      await saveAll(ctx, list);
      const bad = []; for (const f of list.slice(0, 40)) { const l = (await problems(id, f.rel, f.data))?.filter((x) => x.severity === 'error'); if (l?.length) bad.push(`- ${f.rel}: ${l[0].message}`); }
      return `Guardado. ${sum}${bad.length ? `\n\nProblemas encontrados:\n${bad.slice(0, 15).join('\n')}` : ''}${list.length > 40 ? '\nSe han validado los 40 primeros; revisa el resto con check_project.' : ''}`;
    },
    async history_list(a) { const id = idOf(a.pack), l = await P.history(id, real(id, P.checkRel(a.path))); return l.length ? more(l, 40, (x) => `${x.time}: ${when(x.time)}, ${(x.size / 1024).toFixed(1)} KB`) : 'No hay versiones guardadas de ese archivo'; },
    async history_restore(a, ctx) {
      const id = idOf(a.pack), rel = real(id, P.checkRel(a.path)), data = await P.historyRead(id, rel, a.version), old = await load(id, rel, 128 * 1024 * 1024).catch(absent), text = TEXTUAL.test(rel) && old ? diffText(text8(old), text8({ data }), { max: 40 }) : null;
      const what = text ? `${text.added} líneas nuevas y ${text.removed} quitadas\n${text.text}` : `${data.length} bytes`;
      if (a.dry_run) return `Prueba: no se ha recuperado nada. Cambiaría: ${what}`;
      await save(ctx, id, rel, Buffer.from(data), old, true);
      return `Recuperada la versión del ${when(a.version)} de «${rel}»: ${what}`;
    },
    async git_status(a) {
      const id = idOf(a.pack);
      if (!(await host.git.available())) return 'Git no está instalado en este equipo.';
      const st = await host.git.status(id);
      if (!st.repo) return 'Este pack no usa Git. El usuario puede empezar desde el panel de versiones del programa; no lo hagas tú.';
      const l = await host.git.log(id), names = { new: 'nuevo', modified: 'cambiado', deleted: 'borrado', conflict: 'en conflicto' };
      return `Rama ${st.branch ?? 'sin nombre'}. ${st.files.length ? `${st.files.length} archivos con cambios:\n${page(st.files, a, 60, 60, (f) => `- ${names[f.state] ?? f.state}: ${f.rel}`)}` : 'Sin cambios desde la última versión.'}\nÚltimas versiones:\n${more(l, 10, (x) => `- ${x.hash.slice(0, 10)} ${when(x.time)}: ${x.message}`) || 'ninguna'}`;
    },
    async git_diff(a) {
      const id = idOf(a.pack), v = a.version ? await hashOf(id, a.version) : null, all = v ? await host.git.changes(id, v.hash) : (await host.git.status(id)).files ?? (() => { throw new Error('Este pack no usa Git'); })();
      const rel = a.path && real(id, P.checkRel(a.path)), l = all.filter((f) => !rel || f.rel.toLowerCase() === rel.toLowerCase());
      if (!l.length) return rel ? `«${rel}» no tiene cambios` : 'Sin cambios';
      const out = []; let room = rel ? 400 : 160;
      for (const f of l) {
        if (!TEXTUAL.test(f.rel)) { out.push(`${f.rel}: ${f.state === 'new' ? 'nuevo' : 'cambiado'} (no es texto)`); continue; }
        if (room <= 0) { out.push(f.rel); continue; }
        const [x, y] = await Promise.all(v ? [host.git.file(id, f.rel, v.hash, true).catch(() => null), host.git.file(id, f.rel, v.hash, false)] : [host.git.file(id, f.rel, '', false).catch(() => null), load(id, f.rel).then((d) => d.data).catch(absent)]), t = (d) => (d ? text8({ data: d }) : ''), d = diffText(t(x), t(y), { max: Math.min(room, rel ? 400 : 60) });
        room -= d.text.split('\n').length; out.push(`${f.rel} (+${d.added} −${d.removed})\n${d.text}`);
      }
      return (v ? `Versión ${v.hash.slice(0, 10)}: ${v.message}\n` : '') + more(out, 80, (x) => x);
    },
    async git_checkpoint(a) {
      const id = idOf(a.pack), st = await host.git.status(id);
      if (!st.repo) throw new Error('Este pack no usa Git. Di al usuario que puede empezar desde el panel de versiones del programa; mientras tanto usa backup_project.');
      if ((await dirty()).size) throw new Error('El usuario tiene cambios sin guardar. Pídele que los guarde antes.');
      const l = st.files.map((f) => f.rel).filter((f) => !a.paths || a.paths.some((p) => p.toLowerCase() === f.toLowerCase()));
      if (!l.length) return 'No hay cambios que guardar.';
      if (a.dry_run) return `Prueba: no se ha guardado ninguna versión. Entrarían ${l.length} archivos:\n${more(l, 40, (x) => '- ' + x)}`;
      const h = await host.git.commit(id, l, a.message);
      return `Versión guardada: ${h.slice(0, 10)}, con ${l.length} archivos.`;
    },
    async git_restore(a) {
      const id = idOf(a.pack), v = await hashOf(id, a.version);
      if ((await dirty()).size) throw new Error('El usuario tiene cambios sin guardar. Pídele que los guarde antes.');
      if (a.dry_run) { const l = await host.git.changes(id, v.hash); return `Prueba: no se ha cambiado nada. Al volver a «${v.message}» se comparan ${l.length} archivos de esa versión:\n${more(l, 40, (x) => '- ' + x.rel)}`; }
      if (!(await askUi('confirm', { kind: 'restore', pack: a.pack, message: v.message, time: v.time }, 180000))) throw new Error('El usuario no ha aceptado volver a esa versión. No lo intentes por otro camino.');
      const r = await host.git.restore(id, v.hash);
      return `El pack ha vuelto a «${v.message}»: ${r.files} archivos. Lo que había está en el historial de cada archivo (${r.kept}).`;
    },
    async backup_project(a) { if (a.dry_run) return `Prueba: no se ha hecho ninguna copia. Se guardarían ${packs().reduce((x, id) => x + files(id).length, 0)} archivos de ${packs().length} packs en un .zip.`; const r = await host.backup(); return `Copia hecha: ${r.file} (${r.files} archivos, ${(r.size / 1048576).toFixed(1)} MB), comprobada. Se guardan las ${r.keep} últimas.`; },
  };
}
