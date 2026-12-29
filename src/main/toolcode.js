/** Herramientas de programación: sistemas de juego listos, actualizar de versión y relaciones entre archivos. */
import { randomUUID } from 'node:crypto';
import { S as s, B as b, ARR as arr, OBJ as obj, PACK, PATH, FROM, page } from './toolkit.js';
import * as P from './packs.js';
import { lossOf } from '../shared/relations.js';
import { SYSTEMS, planSystems, installed } from '../shared/systems.js';
import { planUpgrade, upgradeText } from '../shared/upgrade.js';
import { SCRIPT, isGenerated } from '../shared/scripts.js';
import { diffText } from '../shared/bulk.js';

const DRY = b('true: solo dice qué haría, sin cambiar nada');
export const CODE_TOOLS = [
  { name: 'add_system', write: true, description: `Añade sistemas de juego completos en scripts/sistemas/, con sus ajustes aparte y probados. Sin systems dice cuáles hay y cuáles tiene ya el addon. Hay: ${SYSTEMS.map((x) => x.id).join(', ')}. Lee get_guide sistemas. Nunca pisa archivos ni sube la versión sin upgrade.`, input: obj({
    systems: arr(s('Sistema', { enum: SYSTEMS.map((x) => x.id) }), 'Cuáles añadir'), namespace: s('Prefijo; por defecto el del addon'), options: { type: 'object', description: 'Opciones por sistema. Ejemplo: {"jefes":{"criatura":"miaddon:rey"}}', properties: {}, additionalProperties: true },
    upgrade: b('Sube la versión de scripts del manifest si hace falta. Pregunta antes al usuario'), dry_run: DRY }) },
  { name: 'relations', description: 'Qué usa y quién usa un mob, un objeto, un bloque o un archivo, y qué deja de funcionar si se borra. Úsala antes de borrar, mover o cambiar un nombre; para renombrar en todo el addon está rename_id.', input: obj({ id: s('Identificador, por ejemplo miaddon:trol'), pack: PACK, path: PATH, from: FROM }) },
  { name: 'describe_fields', description: 'Qué campos admite un sitio de un JSON del addon, sacado de los esquemas: los que tiene, los que se pueden añadir, su tipo, sus valores y para qué sirven. Con add da el valor con el que empezar ese campo. Úsala en lugar de adivinar componentes.', input: obj({ pack: PACK, path: PATH, at: arr(s('Clave o número'), 'Sitio dentro del archivo. Ejemplo: ["minecraft:entity","components"]. Sin él, el principio'), find: s('Solo los campos que contengan este texto en su nombre o descripción'), add: s('Campo del que quieres el valor de partida'), content: s('Texto en lugar de lo guardado') }, ['pack', 'path']) },
  { name: 'upgrade_addon', write: true, description: 'Lleva el addon a una versión más nueva de Minecraft: dice qué cambia, qué hay que mirar a mano y enseña los cambios. Solo aplica con apply: true, y solo si el usuario ha pedido subir de versión: en las anteriores dejará de cargar. Haz antes backup_project.', input: obj({
    minecraft: s('Versión a la que se lleva, por ejemplo 1.21.130. Sin ella, la más nueva estable'), parts: arr(s('Parte'), 'Solo estas partes del informe'), apply: b('true: guarda los cambios. Sin él solo informa'), dry_run: b('Solo el informe, aunque se pase apply') }) },
];
export function codeRun(kit, host) {
  const { idOf, files, load, askUi } = kit;
  /** Lee el behavior pack recordando la versión, para guardar todo junto con kit.saveAll. */
  const packIo = (id) => {
    const olds = new Map(), real = (rel) => files(id).find((f) => f.toLowerCase() === rel.toLowerCase());
    return { has: (rel) => !!real(rel), uuid: randomUUID, async read(rel) { const f = real(rel); if (!f) return null; const o = await load(id, f); olds.set(f, o); return Buffer.from(o.data).toString('utf8').replace(/^\uFEFF/, ''); },
      list: async (writes) => Promise.all(writes.map(async (w) => { const f = real(w.path), old = f ? olds.get(f) ?? await load(id, f) : null; return { id, rel: f ?? w.path, old, data: (old && old.data[0] === 0xef && old.data[1] === 0xbb ? '\uFEFF' : '') + w.data }; })) };
  };
  return {
    async describe_fields(a) {
      const id = idOf(a.pack), rel = P.checkRel(a.path), text = a.content ?? Buffer.from((await load(id, kit.real(id, a.path))).data).toString('utf8').replace(/^\uFEFF/, ''), { level: l, start } = await askUi('fields', { id, rel, text, at: a.at ?? [], add: a.add });
      const q = a.find?.toLowerCase(), hit = (f) => !q || String(f.key).toLowerCase().includes(q) || f.doc?.toLowerCase().includes(q) || f.title?.toLowerCase().includes(q), what = (f) => `${f.types.join(' | ') || 'cualquiera'}${f.options ? ` (${f.options.slice(0, 20).join(', ')}${f.options.length > 20 ? ', …' : ''})` : ''}${f.lists?.length ? ` → ${f.lists.join(', ')}` : ''}`, doc = (f, n) => (f.doc ? ': ' + f.doc.replace(/\s+/g, ' ').slice(0, n) : '');
      const have = l.fields.filter(hit), more = l.list ? [] : l.add.filter(hit), max = q ? 40 : 60, out = [];
      if (a.add !== undefined) out.push(`Valor de partida de ${a.add}: ${JSON.stringify(start)}`);
      out.push(`${l.list ? 'Lista' : 'Tiene'} (${have.length}):`, ...have.slice(0, 80).map((f) => `- ${f.key}${f.need ? ' *' : ''}: ${what(f)}${f.known ? '' : ' [no está en el esquema]'}${doc(f, 160)}`));
      if (l.list) out.push(`Cada elemento: ${what(l.item)}${doc(l.item, 200)}`);
      else if (more.length) out.push(`Se puede añadir (${more.length}):`, ...more.slice(0, max).map((f) => `- ${f.key}${f.need ? ' *' : ''}: ${f.types.join(' | ')}${q || more.length <= 25 ? doc(f, 200) : ''}`), more.length > max ? `… y ${more.length - max} más: usa find.` : null);
      if (l.free) out.push('Admite también nombres propios.');
      return out.filter(Boolean).join('\n');
    },
    async relations(a) {
      if (!a.id === !(a.pack && a.path)) throw new Error('Indica id, o pack y path');
      const c = kit.need(), q = a.id ? { name: a.id } : { id: idOf(a.pack), rel: kit.real(idOf(a.pack), a.path) }, r = await host.relations(q), kind = (x) => (x.id === c.bp ? 'BP' : 'RP'), more = (l, f) => page(l, a, 60, 60, f);
      if (!r.self.length && a.id) throw new Error(`«${a.id}» no se define en este addon. Búscalo con search`);
      const lost = lossOf(r.self.flatMap((x) => x.names.map(([l]) => l)));
      return `Definido en: ${r.self.map((x) => `${kind(x)}/${x.rel}`).join(', ') || a.path}\nUsa (${r.uses.length}):\n${more(r.uses, (x) => `- ${kind(x)}/${x.rel}: ${x.names.slice(0, 4).map(([l, n]) => `${l} ${n}`).join(', ')}`) || '- nada más del addon'}\nLo usan (${r.users.length}):\n${more(r.users, (x) => `- ${kind(x)}/${x.rel}${x.lines.length ? ':' + x.lines.join(',') : ''}`) || '- nadie en el addon; puede estar en un mundo o en un comando'}\nSi se borra: ${r.users.length ? lost.join(' ') || 'esos archivos dejan de encontrarlo.' : 'nada del addon se rompe.'}`;
    },
    async upgrade_addon(a, ctx) {
      const id = idOf('BP'), rp = kit.need().rp, B = packIo(id), R = rp && packIo(rp), scripts = new Map(), blocks = new Map(), all = await host.targets();
      const target = a.minecraft ? all.find((t) => t.v === a.minecraft) : all[0]; if (!target) throw new Error(`No conozco esa versión. Hay: ${all.map((t) => t.v).join(', ')}`);
      for (const f of files(id)) if (SCRIPT.test(f)) { const t = await B.read(f); if (!isGenerated(t)) scripts.set(f, t); } else if (/^(blocks|items)\/.+\.json$/i.test(f)) blocks.set(f, await B.read(f));
      const p = planUpgrade({ manifest: await B.read('manifest.json'), rpManifest: R ? await R.read('manifest.json') : null, scripts, blocks, target }), ids = a.parts ?? p.parts.filter((x) => x.on).map((x) => x.id), odd = ids.filter((x) => !p.parts.some((y) => y.id === x)); if (odd.length) throw new Error(`No hay ninguna parte «${odd[0]}». Hay: ${p.parts.map((x) => x.id).join(', ')}`);
      const w = p.build(ids), text = upgradeText(p, ids, p.manual(ids));
      if (!a.apply || a.dry_run) return `Informe: no se ha guardado nada.\n${text}${w.length ? '\n\nEjemplos:\n' + w.slice(0, 4).map((x) => `${x.pack}/${x.path}\n${diffText(x.before, x.data, { context: 1, max: 14 }).text}`).join('\n\n') : ''}`;
      if (!w.length) return text;
      await kit.saveAll(ctx, [...await B.list(w.filter((x) => x.pack === 'BP')), ...(R ? await R.list(w.filter((x) => x.pack === 'RP')) : [])]);
      return `Guardado: ${w.length} archivos.\n${text}\nRepásalo con check_scripts.`;
    },
    async add_system(a, ctx) {
      const id = idOf('BP'), io = packIo(id), have = installed(io.has);
      if (!a.systems?.length) return SYSTEMS.map((x) => `- ${x.id}${have.includes(x.id) ? ' (ya está)' : ''}: ${x.desc} Uso: ${x.use}${x.fields.length ? `. Opciones: ${x.fields.map((f) => `${f.key} (${f.label}, ${f.value})`).join(', ')}` : ''}`).join('\n');
      const ns = a.namespace ?? (await askUi('active', {})).namespace, p = await planSystems({ ids: a.systems, ns, options: a.options, upgrade: a.upgrade }, io);
      const text = `${p.writes.map((w) => `- ${w.path}${w.old ? ' (se cambia)' : ''}`).join('\n')}${p.notes.length ? '\n' + p.notes.join('\n') : ''}`;
      if (a.dry_run) return `Prueba: no se ha guardado nada.\n${text}`;
      await kit.saveAll(ctx, await io.list(p.writes));
      return `Sistemas añadidos:\n${text}\nSe ajustan en ${p.open}. Uso: ${a.systems.map((x) => SYSTEMS.find((y) => y.id === x).use.replaceAll('{ns}', ns).replaceAll('{criatura}', a.options?.[x]?.criatura ?? ns + ':jefe')).join('; ')}`;
    },
  };
}
