/** Opciones de «Crear proyecto»: las usan el formulario y el proceso principal. */
const js = (o) => JSON.stringify(o, null, 2) + '\n';

export const PACKS = [
  { id: 'BP', label: 'Behavior pack', ic: 'gear', color: '#ff6b6b', desc: 'Crea mecánicas nuevas y cambia cómo se comporta Minecraft.', suffix: 'BP', dir: 'development_behavior_packs', module: 'data' },
  { id: 'RP', label: 'Resource pack', ic: 'image', color: '#4a90ff', desc: 'Cambia el aspecto y los sonidos de Minecraft.', suffix: 'RP', dir: 'development_resource_packs', module: 'resources' },
  { id: 'SP', label: 'Skin pack', ic: 'person', color: '#ffa53d', desc: 'Añade aspectos que el jugador puede elegir para su personaje.', suffix: 'SP', dir: 'development_skin_packs', module: 'skin_pack' },
  { id: 'WT', label: 'Plantilla de mundo', ic: 'globe', color: '#4fd18b', desc: 'Un mundo listo para que otros lo creen y prueben tu proyecto.', suffix: 'WT', dir: 'world_templates', module: 'world_template' },
];
export const packDef = (kind) => PACKS.find((p) => p.id === kind);

/** key: nombre del experimento dentro del level.dat de un mundo. */
export const EXPERIMENTS = [
  { id: 'upcoming', key: 'upcoming_creator_features', label: 'Próximas funciones para creadores', ic: 'clock', desc: 'Para usar componentes y propiedades que aún son experimentales.' },
  { id: 'cameras', key: 'experimental_creator_cameras', label: 'Cámaras experimentales', ic: 'camera', desc: 'Añade un preset de cámara de ejemplo al behavior pack.' },
  { id: 'beta', key: 'gametest', label: 'API beta', ic: 'code', desc: 'Pone los módulos beta de scripts en el manifest y su autocompletado.' },
  { id: 'deferred', key: 'deferred_technical_preview', label: 'Render Dragon para creadores', ic: 'sun', desc: 'Activa PBR y añade los archivos de iluminación, atmósfera y color.' },
  { id: 'education', key: null, label: 'Education Edition', ic: 'book', desc: 'Permite química: elementos, mesa de laboratorio y reductor de materiales.' },
];

const V = 'vanilla/resource_pack/';
/** Archivos iniciales. «lib» copia el original de las librerías; «body» recibe los datos del proyecto. */
export const FILES = [
  { id: 'main', pack: 'BP', path: 'scripts/main.js', desc: 'Programa mecánicas con JavaScript', on: true, body: (o) => `import { world, system } from "@minecraft/server";\n\nworld.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {\n  if (initialSpawn) player.sendMessage(${JSON.stringify(`¡${o.name} cargado!`)});\n});\n` },
  { id: 'tick', pack: 'BP', path: 'functions/tick.json', desc: 'Funciones que se ejecutan en cada tick', on: true, body: () => js({ values: [] }) },
  { id: 'player', pack: 'BP', path: 'entities/player.json', desc: 'Cambia cómo se comporta el jugador', lib: 'vanilla/behavior_pack/entities/player.json' },
  { id: 'blocks', pack: 'RP', path: 'blocks.json', desc: 'Texturas y sonidos de las caras de cada bloque', on: true, body: () => js({ format_version: '1.21.40' }) },
  { id: 'item_texture', pack: 'RP', path: 'textures/item_texture.json', desc: 'Asigna texturas a los ítems', on: true, body: (o) => js({ resource_pack_name: o.namespace, texture_name: 'atlas.items', texture_data: {} }) },
  { id: 'terrain_texture', pack: 'RP', path: 'textures/terrain_texture.json', desc: 'Asigna texturas a los bloques', on: true, body: (o) => js({ resource_pack_name: o.namespace, texture_name: 'atlas.terrain', padding: 8, num_mip_levels: 4, texture_data: {} }) },
  { id: 'flipbook_textures', pack: 'RP', path: 'textures/flipbook_textures.json', desc: 'Anima las texturas de los bloques', on: true, body: () => js([]) },
  { id: 'biomes_client', pack: 'RP', path: 'biomes_client.json', desc: 'Efectos propios de cada bioma (formato antiguo)', body: () => js({ biomes: {} }) },
  { id: 'sounds', pack: 'RP', path: 'sounds.json', desc: 'Sonidos de entidades, bloques y acciones', on: true, body: () => js({ entity_sounds: { entities: {} } }) },
  { id: 'sound_definitions', pack: 'RP', path: 'sounds/sound_definitions.json', desc: 'Da un nombre a cada archivo de sonido', on: true, body: () => js({ format_version: '1.14.0', sound_definitions: {} }) },
  { id: 'splashes', pack: 'RP', path: 'splashes.json', desc: 'Textos amarillos de la pantalla de título', body: (o) => js({ canMerge: true, splashes: [`¡${o.name}!`] }) },
];
/** Archivos que acompañan a cada experimento. */
export const EXTRA = {
  cameras: [{ pack: 'BP', path: 'cameras/presets/{ns}_camera.json', body: (o) => js({ format_version: '1.21.0', 'minecraft:camera_preset': { identifier: `${o.namespace}:camera`, inherit_from: 'minecraft:free', pos_x: 0, pos_y: 0, pos_z: 0, rot_x: 0, rot_y: 0 } }) }],
  deferred: ['lighting/global.json', 'atmospherics/atmospherics.json', 'color_grading/color_grading.json', 'water/water.json'].map((path) => ({ pack: 'RP', path, lib: V + path, optional: true })),
};

/** Juego -> módulos de scripts: [versión, server estable, server beta, server-ui estable, server-ui beta]. Sacado de npm. */
const API = [
  ['1.26.70', '2.12.0', '2.13.0', '2.4.0', '2.5.0'], ['1.26.60', '2.11.0', '2.12.0', '2.3.0', '2.4.0'], ['1.26.50', '2.10.0', '2.11.0', '2.2.0', '2.3.0'], ['1.26.40', '2.9.0', '2.10.0', '2.1.0', '2.2.0'],
  ['1.26.30', '2.8.0', '2.9.0', '2.1.0', '2.2.0'], ['1.26.20', '2.7.0', '2.8.0', '2.0.0', '2.1.0'], ['1.26.10', '2.6.0', '2.7.0', '2.0.0', '2.1.0'], ['1.26.0', '2.5.0', '2.6.0', '2.0.0', '2.1.0'],
  ['1.21.130', '2.4.0', '2.5.0', '2.0.0', '2.1.0'], ['1.21.120', '2.3.0', '2.4.0', '2.0.0', '2.1.0'], ['1.21.110', '2.2.0', '2.3.0', '2.0.0', '2.1.0'], ['1.21.100', '2.1.0', '2.2.0', '2.0.0', '2.1.0'], ['1.21.90', '2.0.0', '2.1.0', '2.0.0', '2.1.0'],
  ['1.21.80', '1.19.0', '2.0.0', '1.3.0', '2.0.0'], ['1.21.70', '1.18.0', '2.0.0', '1.3.0', '2.0.0'], ['1.21.60', '1.17.0', '1.18.0', '1.3.0', '1.4.0'], ['1.21.50', '1.16.0', '1.17.0', '1.3.0', '1.4.0'], ['1.21.40', '1.15.0', '1.16.0', '1.3.0', '1.4.0'],
  ['1.21.30', '1.14.0', '1.15.0', '1.3.0', '1.4.0'], ['1.21.20', '1.13.0', '1.14.0', '1.2.0', '1.3.0'], ['1.21.0', '1.11.0', '1.12.0', '1.1.0', '1.2.0'],
];
const beta = (v) => /^\d+\.\d+\.\d+-beta/.exec(v ?? '')?.[0];

/** Versiones del juego que se ofrecen. Si las librerías conocen una más nueva, va la primera. */
export function targets(meta, types) {
  const out = API.map(([v, s, sb, u, ub]) => ({ v, server: s, serverBeta: sb + '-beta', ui: u, uiBeta: ub + '-beta' }));
  const now = /^(\d+\.\d+\.\d+)/.exec(meta?.minecraft ?? '')?.[1], t = types?.tags;
  const round = now?.replace(/\d+$/, (n) => String(Math.floor(+n / 10) * 10));
  if (now && !out.some((x) => x.v === round) && round.localeCompare(out[0].v, 'en', { numeric: true }) > 0 && /^\d+\.\d+\.\d+$/.test(t?.server?.latest ?? '') && /^\d+\.\d+\.\d+$/.test(t['server-ui']?.latest ?? '')) {
    out.unshift({ v: round, server: t.server.latest, serverBeta: beta(t.server.beta) ?? t.server.latest, ui: t['server-ui'].latest, uiBeta: beta(t['server-ui'].beta) ?? t['server-ui'].latest });
  }
  return out;
}

const BAD = /[<>:"/\\|?*\0-\x1f]|^\s|[. ]$|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
/** Primer problema del formulario, como { field, message }, o null si está bien. */
export function checkProject(o) {
  const s = (k, max) => typeof o?.[k] === 'string' && o[k].length <= max;
  if (!s('name', 60) || !o.name || BAD.test(o.name)) return { field: 'name', message: 'Escribe un nombre de hasta 60 letras, sin símbolos como / : ? ni punto final' };
  if (!s('namespace', 32) || !/^[a-z0-9_]{2,32}$/.test(o.namespace) || o.namespace === 'minecraft') return { field: 'namespace', message: 'El prefijo necesita de 2 a 32 minúsculas, números o _ y no puede ser «minecraft»' };
  if (!s('description', 500)) return { field: 'description', message: 'La descripción admite hasta 500 letras' };
  if (!s('author', 80)) return { field: 'author', message: 'El autor admite hasta 80 letras' };
  if (!/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(o.target ?? '')) return { field: 'target', message: 'Elige la versión del juego' };
  if (!s('user', 255) || !o.user) return { field: 'user', message: 'Elige el usuario de Minecraft' };
  const list = (k, ok) => Array.isArray(o[k]) && o[k].every((x) => ok.some((y) => y.id === x));
  if (!list('packs', PACKS) || !o.packs.length) return { field: 'packs', message: 'Activa al menos un pack' };
  if (!list('experiments', EXPERIMENTS) || !list('files', FILES)) return { field: 'packs', message: 'Opciones no válidas' };
  if (o.world != null && !s('world', 64)) return { field: 'world', message: 'Mundo no válido' };
  return null;
}
/** Prefijo que se eligió al crear el proyecto: queda en resource_pack_name de los atlas del RP. */
export function ownPrefix(atlas) { const n = atlas?.resource_pack_name; return typeof n === 'string' && /^[a-z0-9_]{2,32}$/.test(n) && !['minecraft', 'vanilla', 'pack', 'resource_pack'].includes(n) ? n : null; }
