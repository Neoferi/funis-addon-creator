/**
 * Atajos de teclado: la lista, y cómo se cambian. Cada editor atiende siempre su combinación original;
 * si el usuario eligió otra, se traduce antes de que le llegue. Así un cambio vale en todas partes.
 */
/** Dónde vale un atajo. Dos atajos chocan si alguna situación los tiene activos a la vez. */
export const SCOPES = { global: 'Todo el programa', visual: 'Editores visuales', view: 'Vista 3D', edit: 'Modelar', animate: 'Animar', display: 'Mostrar', paint: 'Pintar el modelo', image: 'Imágenes', structure: 'Estructuras', debug: 'Depurador' };
const MODEL = ['global', 'visual', 'view', 'debug'];
const TOGETHER = [[...MODEL, 'edit'], [...MODEL, 'animate'], [...MODEL, 'display'], [...MODEL, 'paint'], ['global', 'visual', 'debug', 'image'], ['global', 'visual', 'debug', 'structure']];
const S = (id, where, label, def) => ({ id, in: where.split(' '), label, def });
export const SHORTCUTS = [
  S('save', 'global', 'Guardar', 'Ctrl+S'), S('save_all', 'global', 'Guardar todo', 'Ctrl+Shift+S'), S('open_file', 'global', 'Ir a archivo', 'Ctrl+P'), S('new_file', 'global', 'Nuevo archivo', 'Ctrl+N'),
  S('close_tab', 'global', 'Cerrar pestaña', 'Ctrl+W'), S('reopen_tab', 'global', 'Reabrir pestaña', 'Ctrl+Shift+T'), S('next_tab', 'global', 'Pestaña siguiente', 'Ctrl+Tab'), S('prev_tab', 'global', 'Pestaña anterior', 'Ctrl+Shift+Tab'),
  S('search', 'global', 'Buscar en el addon', 'Ctrl+Shift+F'), S('problems', 'global', 'Problemas', 'Ctrl+Shift+M'), S('beside', 'global', 'Segundo editor al lado', 'Ctrl+Shift+D'),
  S('help', 'global', 'Ayuda', 'F1'), S('prefs', 'global', 'Ajustes', 'Ctrl+,'), S('bigger', 'global', 'Texto más grande', 'Ctrl++'), S('smaller', 'global', 'Texto más pequeño', 'Ctrl+-'),
  S('undo', 'visual', 'Deshacer', 'Ctrl+Z'), S('redo', 'visual', 'Rehacer', 'Ctrl+Y'), S('copy', 'visual', 'Copiar', 'Ctrl+C'), S('cut', 'visual', 'Cortar', 'Ctrl+X'), S('paste', 'visual', 'Pegar', 'Ctrl+V'), S('duplicate', 'visual', 'Duplicar', 'Ctrl+D'), S('select_all', 'visual', 'Seleccionar todo', 'Ctrl+A'), S('remove', 'visual', 'Eliminar', 'Delete'),
  S('focus', 'view', 'Encuadrar lo elegido', 'F'), S('v_persp', 'view', 'Perspectiva', '0'), S('v_front', 'view', 'Vista de frente', '1'), S('v_side', 'view', 'Vista derecha', '3'), S('v_quad', 'view', 'Cuatro vistas', '5'), S('v_top', 'view', 'Vista desde arriba', '7'),
  S('t_select', 'edit animate display', 'Seleccionar', 'Q'), S('t_move', 'edit animate display', 'Mover', 'V'), S('t_resize', 'edit animate display', 'Cambiar tamaño', 'S'), S('t_rotate', 'edit animate display', 'Girar', 'R'),
  S('t_pivot', 'edit', 'Mover el pivote', 'P'), S('t_vertex', 'edit', 'Unir vértices', 'X'), S('knife', 'edit', 'Cortar un cubo', 'K'), S('add_bone', 'edit', 'Añadir hueso', 'Ctrl+G'),
  S('only', 'edit', 'Ver solo lo elegido', 'I'), S('only_more', 'paint animate', 'Ver solo lo elegido', 'J'),
  S('t_ik', 'animate', 'Arrastrar la punta', 'I'), S('play', 'animate', 'Reproducir o parar', 'Space'), S('mark', 'animate', 'Poner una marca', 'M'),
  S('p_brush', 'paint image', 'Pincel', 'B'), S('p_eraser', 'paint image', 'Borrador', 'E'), S('p_fill', 'paint image', 'Rellenar', 'G'), S('p_pick', 'paint image', 'Tomar color', 'I'), S('p_rect', 'paint image', 'Rectángulo', 'R'), S('p_area', 'paint image', 'Elegir una zona', 'M'), S('p_lasso', 'paint image', 'Elegir a mano alzada', 'O'), S('p_wand', 'paint image', 'Elegir por color', 'W'),
  S('p_gradient', 'paint', 'Degradado', 'D'), S('p_stamp', 'paint', 'Sello', 'T'), S('p_light', 'paint', 'Aclarar', 'L'), S('p_noise', 'paint', 'Ruido', 'N'), S('p_swap', 'paint', 'Cambiar los dos colores', 'X'), S('p_smaller', 'paint', 'Pincel más pequeño', '['), S('p_bigger', 'paint', 'Pincel más grande', ']'),
  S('i_pan', 'image', 'Mover la imagen', 'H'), S('i_line', 'image', 'Línea', 'L'), S('i_fit', 'image', 'Encuadrar la imagen', '0'),
  S('s_look', 'structure', 'Mirar', '1'), S('s_place', 'structure', 'Colocar', '2'), S('s_erase', 'structure', 'Borrar bloque', '3'), S('s_change', 'structure', 'Cambiar bloque', '4'), S('s_pick', 'structure', 'Elegir el bloque señalado', '5'), S('s_fill', 'structure', 'Rellenar zona', '6'), S('s_select', 'structure', 'Seleccionar zona', '7'), S('s_brush', 'structure', 'Pincel de bloques', '8'), S('s_turn', 'structure', 'Girar lo que se pega', 'R'), S('s_flip', 'structure', 'Reflejar lo que se pega', 'M'),
  S('d_continue', 'debug', 'Continuar', 'F5'), S('d_next', 'debug', 'Siguiente línea', 'F10'), S('d_in', 'debug', 'Entrar en la función', 'F11'), S('d_out', 'debug', 'Salir de la función', 'Shift+F11'),
];
const BY = new Map(SHORTCUTS.map((s) => [s.id, s])), CODES = { Tab: 9, Enter: 13, Escape: 27, Space: 32, PageUp: 33, PageDown: 34, End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Insert: 45, Delete: 46 };
const NAMED = new RegExp(`^(${Object.keys(CODES).join('|')}|Backspace|F([1-9]|1[0-9]|2[0-4]))$`);
/** Combinación de una pulsación, como «Ctrl+Shift+S». Vacía si solo es una tecla de función como Ctrl. */
export function comboOf(e) {
  let k = e.key; if (k === ' ') k = 'Space';
  if (typeof k !== 'string' || (k.length !== 1 && !NAMED.test(k))) return '';
  const one = k.length === 1, letter = one && k.toLowerCase() !== k.toUpperCase();
  // En los signos, Shift ya va dentro del propio signo y cambia con el teclado
  return [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', e.shiftKey && (!one || letter) && 'Shift', one ? k.toUpperCase() : k].filter(Boolean).join('+');
}
function split(combo) { const plus = combo.endsWith('++') || combo === '+', key = plus ? '+' : combo.split('+').at(-1), mods = combo.slice(0, combo.length - key.length).split('+').filter(Boolean); return { key, mods }; }
export function validCombo(combo) { if (typeof combo !== 'string' || !combo || combo.length > 40) return false; const { key, mods } = split(combo); return (key.length === 1 || key === 'Backspace' || NAMED.test(key)) && mods.every((m, i) => ['Ctrl', 'Alt', 'Shift'].includes(m) && mods.indexOf(m) === i); }
/** Datos para crear la pulsación que equivale a una combinación. */
export function eventOf(combo) {
  const { key, mods } = split(combo), shift = mods.includes('Shift'), one = key.length === 1, code = CODES[key] ?? (/^F\d/.test(key) ? 111 + +key.slice(1) : one && /[A-Z0-9]/.test(key) ? key.charCodeAt(0) : { '+': 187, '-': 189, ',': 188 }[key] ?? 0);
  return { key: key === 'Space' ? ' ' : one && !shift ? key.toLowerCase() : key, ctrlKey: mods.includes('Ctrl'), altKey: mods.includes('Alt'), shiftKey: shift, keyCode: code, which: code, bubbles: true, cancelable: true, composed: true };
}
/** Las teclas sueltas escriben: en un campo de texto no son atajos. */
const strong = (combo) => /^(Ctrl|Alt)\+/.test(combo) || /(^|\+)F\d+$/.test(combo);
/**
 * Qué hacer con una pulsación: la combinación original que hay que enviar, '' para que no haga nada, o null para dejarla pasar.
 * keys: { id: combinación elegida }; '' quita el atajo.
 */
export function translate(combo, scopes, keys) {
  if (!combo) return null; const live = SHORTCUTS.filter((s) => s.in.some((x) => scopes.includes(x))), own = (s) => Object.hasOwn(keys, s.id);
  const hit = live.find((s) => own(s) && keys[s.id] === combo); if (hit) return hit.def;
  return live.some((s) => own(s) && s.def === combo) && !live.some((s) => !own(s) && s.def === combo) ? '' : null;
}
export const comboFor = (id, keys) => (Object.hasOwn(keys, id) ? keys[id] : BY.get(id)?.def ?? '');
const meet = (a, b) => TOGETHER.some((t) => a.in.some((x) => t.includes(x)) && b.in.some((x) => t.includes(x)));
/** Por qué no se puede usar una combinación en un atajo, o null. */
export function refuse(id, combo, keys) {
  const s = BY.get(id); if (!s) return 'Ese atajo no existe'; if (combo === '') return null; if (!validCombo(combo)) return 'Esa combinación no se puede usar';
  if (/^(Shift\+)?(Tab|Enter|Escape|Arrow\w+)$/.test(combo)) return 'Esa tecla hace falta para moverse por el programa';
  if (['global', 'debug'].some((x) => s.in.includes(x)) && !strong(combo)) return 'Usa Ctrl, Alt o una tecla F: una tecla suelta no dejaría escribir';
  if (/^Alt\+F4$|^Ctrl\+Alt\+Delete$/.test(combo)) return 'Esa combinación la usa Windows';
  const other = SHORTCUTS.find((x) => x !== s && comboFor(x.id, keys) === combo && meet(s, x)); return other ? `Ya la usa «${other.label}»` : null;
}
/** Deja solo lo válido de unos ajustes guardados. */
export function cleanKeys(v) { const out = {}; if (!v || typeof v !== 'object') return out; for (const s of SHORTCUTS) if (Object.hasOwn(v, s.id) && v[s.id] !== s.def && (v[s.id] === '' || validCombo(v[s.id]))) out[s.id] = v[s.id]; for (const id of Object.keys(out)) { const { [id]: c, ...rest } = out; if (refuse(id, c, rest)) delete out[id]; } return out; }
/** Como se enseña: «Supr» en vez de Delete. */
export const showCombo = (c) => c.replace('Delete', 'Supr').replace('Space', 'Espacio').replace('Backspace', 'Retroceso').replace(/Arrow(Up|Down|Left|Right)/, (_, d) => ({ Up: '↑', Down: '↓', Left: '←', Right: '→' })[d]);
/** Cambia en una ayuda como «Deshacer (Ctrl+Z)» la combinación que el usuario haya elegido. */
export function retitle(text, keys) {
  if (typeof text !== 'string' || !Object.keys(keys).length) return text;
  return text.replace(/ ?\(([^()]{1,20})\)/, (all, c) => { const s = SHORTCUTS.find((x) => Object.hasOwn(keys, x.id) && (showCombo(x.def) === c || x.def === c || x.def === c.replace('Mayús', 'Shift')) && (strong(x.def) || x.def === 'Delete' || text.startsWith(x.label))); return !s ? all : keys[s.id] ? ` (${showCombo(keys[s.id])})` : ''; });
}
export const LOOK = { zoom: 100, contrast: 'auto' }, ZOOMS = [80, 90, 100, 110, 125, 150, 175];
export const cleanLook = (v) => ({ zoom: ZOOMS.includes(v?.zoom) ? v.zoom : 100, contrast: ['auto', 'on', 'off'].includes(v?.contrast) ? v.contrast : 'auto' });
