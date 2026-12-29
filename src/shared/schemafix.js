/**
 * Correcciones a los esquemas de validación que se descargan: cosas que el juego admite y ellos no conocen todavía.
 * Todas salen de archivos oficiales de Minecraft. Si una versión nueva del esquema ya lo trae, no cambian nada.
 */
const add = (o, k, v) => { if (o && !Object.hasOwn(o, k)) o[k] = v; };
const priority = { type: 'integer', title: 'Priority', description: 'When several recipes match, the one with the lowest number is used.' };
const oneOrMany = (title, description) => ({ title, description, oneOf: [{ $ref: '#/definitions/H' }, { type: 'array', items: { $ref: '#/definitions/H' } }] });

const FIX = {
  // «element» solo admitía element_type, así que marcaba como sobrantes location, processors y projection
  'bc/behavior/worldgen/template_pools/template_pool.json'(s) { for (const d of Object.values(s.definitions ?? {})) { const e = d?.properties?.element; if (e?.allOf && e.additionalProperties === false) delete e.additionalProperties; } },
  // Los datos de la cámara están sueltos en lugar de dentro de «properties», y así no se revisa ninguno
  'bc/behavior/cameras/presets/cameras.json'(s) { const c = s.properties?.['minecraft:camera_preset']; if (c?.identifier && !c.properties) s.properties['minecraft:camera_preset'] = { type: 'object', title: 'Camera Preset', required: ['identifier'], properties: Object.fromEntries(Object.entries(c).filter(([, v]) => v && typeof v === 'object' && !Array.isArray(v))) }; },
  'bc/behavior/recipes/recipes.json'(s) {
    const d = s.definitions; if (!d?.H || !d.A?.properties) return;
    add(d.A.properties, 'priority', priority); add(d.I?.properties, 'priority', priority);
    if (d.A.properties.input?.type === 'string') d.A.properties.input = oneOrMany('Input', 'Item, or item tag, used as input for the furnace recipe.');
    if (d.J?.properties) {
      add(d.J.properties, 'template', oneOrMany('Template', 'Smithing template that the recipe needs.'));
      if (!s.properties['minecraft:recipe_smithing_trim']) {
        const { result, ...rest } = d.J.properties;
        s.properties['minecraft:recipe_smithing_trim'] = { ...d.J, title: 'Smithing Trim Recipe', description: 'Represents an armor trim recipe for a smithing table.', properties: rest };
      }
    }
  },
  // Un estado puede poner varias animaciones en un mismo objeto, cada una con su condición
  'bc/resource/animation_controllers/animation_controller.json': severalAnimations,
  'bc/behavior/animation_controllers/animation_controller.json': severalAnimations,
  'bc/resource/models/entity/model_entity.json'(s) {
    for (const d of Object.values(s.definitions ?? {})) {
      const g = d?.properties?.['minecraft:geometry']?.items?.properties, id = g?.description?.properties?.identifier;
      if (id?.pattern?.startsWith('^geometry')) id.pattern = '^(minecraft:)?geometry\\.' + id.pattern.slice('^geometry.'.length);
      if (g) add(g, 'item_display_transforms', { type: 'object', title: 'Item Display Transforms', description: 'How the block looks in the hand, the inventory, frames and on the ground.', additionalProperties: { type: 'object' } });
    }
    const uv = s.definitions?.A_direction_uv?.properties?.uv_rotation;
    add(s.definitions?.E_direction_uv?.properties, 'uv_rotation', uv ?? { type: 'number', enum: [0, 90, 180, 270] });
  },
  'bc/resource/textures/terrain_texture.json'(s) { const n = s.properties?.texture_data?.propertyNames; if (n?.pattern === '^[a-z0-9_:.\\-]*$') n.pattern = '^[A-Za-z0-9_:.\\-]*$'; },
  'bc/resource/attachables/attachables.json'(s) { for (const o of s.definitions?.F?.oneOf ?? []) if (o.pattern === '^([1-9]+)\\.([0-9]+)\\.([0-9]+)$') o.pattern = '^([1-9]+)\\.([0-9]+)(\\.([0-9]+))?$'; },
};
/** Rutas que tenían antes algunos esquemas: las librerías descargadas hace tiempo aún los guardan ahí. */
export const MOVED = { 'bc/behavior/cameras/presets/cameras.json': 'bc/behavior/cameras/cameras.json', 'bc/behavior/worldgen/processors/processor_list.json': 'bc/behavior/worldgen/processor_list.json', 'bc/behavior/worldgen/structure_sets/structure_set.json': 'bc/behavior/worldgen/structure_set.json', 'bc/behavior/worldgen/template_pools/template_pool.json': 'bc/behavior/worldgen/template_pool.json', 'bc/behavior/worldgen/jigsaw_structures/jigsaw.json': 'bc/behavior/worldgen/jigsaw.json' };
function severalAnimations(s) { for (const o of s.definitions?.animationspec?.anyOf ?? []) if (o.type === 'object' && o.maxProperties === 1) delete o.maxProperties; }

/** @param {string} path ruta del esquema  @param {string} text su contenido */
export function fixSchema(path, text) {
  const f = Object.hasOwn(FIX, path) ? FIX[path] : null;
  if (!f) return text;
  try { const s = JSON.parse(text); f(s); return JSON.stringify(s); } catch { return text; }
}

/** Nombres «minecraft:…» de los componentes que describe un esquema de ítems o bloques. */
export function componentNames(text) {
  const out = [], walk = (o) => {
    if (!o || typeof o !== 'object') return;
    const k = o.properties && !Array.isArray(o.properties) ? Object.keys(o.properties).filter((x) => x.startsWith('minecraft:')) : [];
    if (k.length > 5) out.push(...k);
    Object.values(o).forEach(walk);
  };
  try { walk(JSON.parse(text)); } catch { /* esquema ilegible: no se avisa de nada */ }
  return out;
}
