/** Herramientas para los JSON UI que ya tiene un addon. Usan el mismo lector y los mismos cambios que la ventana. */
import { readUi, treeOf, place, walk, flat, jsonUiOps, checkUi, isJsonUi, JSON_OPS } from '../shared/jsonui.js';
import { SCREENS, isMade } from '../shared/ui.js';
import { diffText } from '../shared/bulk.js';
import { S as s, N as n, B as b, OBJ as obj, OPSLIST } from './toolkit.js';

const FILE = s('Ruta en el RP. Ejemplo: ui/hud_screen.json');
export const UI_TOOLS = [
  { name: 'read_json_ui', description: 'Resume un JSON UI escrito a mano: piezas, herencia, sitio y tamaño aproximados en una pantalla, y fallos. Sin root lista las piezas del archivo. Cada pieza lleva el path que usa edit_json_ui.', input: obj({ path: FILE, root: s('Pieza que se detalla'), screen: s('Pantalla', { enum: Object.keys(SCREENS) }), limit: n('Cuántas piezas; por defecto 80') }, ['path']) },
  { name: 'edit_json_ui', write: true, description: `Cambia un JSON UI escrito a mano tocando solo lo indicado: conserva comentarios y propiedades desconocidas. O se aplica todo o nada. Operaciones: ${Object.keys(JSON_OPS).join(', ')}. set {path, props} (null quita), add {path, name, value, at}, remove {path}, duplicate {path}, order {path, to: up|down|número}. Los menús del programa se cambian con edit_ui.`, input: obj({ path: FILE, ops: OPSLIST('Operaciones en orden; los path son los de read_json_ui'), dry_run: b('Solo decir qué cambiaría, sin guardar') }, ['path', 'ops']) },
];
export function uiRun({ idOf, files, load, save }) {
  const text = (f) => Buffer.from(f.data).toString('utf8');
  const check = (rel) => { if (!isJsonUi(rel)) throw new Error('Debe ser un .json de la carpeta ui/ del RP'); return rel; };
  const all = async (id) => { const l = files(id).filter(isJsonUi).slice(0, 400); return readUi(await Promise.all(l.map(async (rel) => ({ rel, text: text(await load(id, rel)) })))); };
  const real = (id, rel) => files(id).find((f) => f.toLowerCase() === rel.toLowerCase()) ?? rel;
  return {
    async read_json_ui(a) {
      const id = idOf('RP'), rel = real(id, check(a.path)); await load(id, rel);
      const ui = await all(id), bad = checkUi(ui, rel, { texture: (t) => files(id).some((f) => f.startsWith(t + '.')) || /^textures\/(ui|items|blocks|gui|misc|entity)\//.test(t) }), mine = [...ui.defs.values()].filter((d) => d.rel === rel);
      const tail = bad.length ? `\nProblemas:\n${bad.slice(0, 30).map((m) => '- ' + m).join('\n')}` : '\nSin problemas a la vista.';
      if (!a.root) return `${mine.length} piezas en ${rel}${isMade(rel) ? ' (lo genera el programa: cámbialo con edit_ui)' : ''}:\n${mine.map((d) => `- ${d.key}${d.value.type ? ` · ${d.value.type}` : ''}${d.value.anim_type ? ` · animación ${d.value.anim_type}` : ''}${Array.isArray(d.value.controls) ? ` · ${d.value.controls.length} dentro` : ''}${d.value.modifications ? ' · modifica una pantalla del juego' : ''}`).join('\n')}${tail}`;
      const def = mine.find((d) => d.name === a.root || d.key === a.root); if (!def) throw new Error(`No existe la pieza «${a.root}». Hay: ${mine.map((d) => d.name).join(', ')}`);
      const t = place(treeOf(ui, rel, def.key), ...SCREENS[a.screen ?? 'pc'].slice(1, 3)), seen = new Set(flat(t)), l = [...walk(t)], max = Math.max(1, Math.min(400, a.limit ?? 80));
      return `Colocación aproximada en ${SCREENS[a.screen ?? 'pc'][1]} × ${SCREENS[a.screen ?? 'pc'][2]}: caja = [x, y, ancho, alto].\n${l.slice(0, max).map((x) => `${JSON.stringify(x.path)}${x.rel === rel ? '' : ` en ${x.rel}`} ${x.type}${x.lost ? ` (hereda de ${x.lost}, del juego)` : ''} ${x.rect ? JSON.stringify(x.rect.map(Math.round)) : ''}${seen.has(x) ? '' : ' oculta'}${x.type === 'label' && x.props.text !== undefined ? ` «${String(x.props.text).slice(0, 60)}»` : ''}${x.props.texture ? ` ${x.props.texture}` : ''}`).join('\n')}${l.length > max ? `\n… y ${l.length - max} más: usa limit` : ''}${tail}`;
    },
    async edit_json_ui(a, ctx) {
      const id = idOf('RP'), rel = real(id, check(a.path)); if (isMade(rel)) throw new Error('Ese archivo lo genera el programa a partir de un diseño: usa edit_ui');
      const old = await load(id, rel), was = text(old), now = jsonUiOps(was, a.ops);
      if (now === was) return 'No cambia nada.';
      if (a.dry_run) return `Prueba: no se ha guardado.\n${diffText(was, now)}`;
      await save(ctx, id, rel, now, old);
      const bad = checkUi(await all(id), rel, {});
      return `Guardado: ${rel}.\n${diffText(was, now)}${bad.length ? `\nProblemas:\n${bad.slice(0, 20).map((m) => '- ' + m).join('\n')}` : ''}\nEl JSON UI puede romperse con versiones futuras del juego: avisa al usuario.`;
    },
  };
}
