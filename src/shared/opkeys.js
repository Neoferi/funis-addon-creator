/**
 * Datos que admite cada operación de las herramientas. Sirve para rechazar un nombre mal escrito antes de hacer nada:
 * sin esto, la operación se ejecutaría sin ese dato y parecería que todo ha ido bien.
 * test/strict.test.js comprueba que la lista coincide con lo que lee el código.
 */
const w = (s) => s.split(' ').filter(Boolean);
const PIECE = 'bone bones index', ZONE = 'bone bones index cubes faces', ANIM = 'id bone channel', CHAIN = 'from to chain bend pole fps tolerance';
const SOLID = 'block seed hollow thickness inside waterlogged', BOX = 'from to';
const GATE = 'need fail reason wait', LOOK = 'x y w h anchor in anim name locked';
const UI_PIECE = `type ${LOOK} style color alpha text scale align shadow icon textColor action keep texture slice value max back steps layout gap columns ${GATE}`;
const FORM_PIECE = `type text icon action keep confirm label placeholder value required pattern min max step options help texture width source per search self entries ${GATE}`;
const make = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, new Set(w(v))]));

export const OP_KEYS = {
  modelo: make({
    add_bone: 'name parent pivot rotation binding mirror cubes', set_bone: 'bone name parent rename pivot rotation binding mirror', remove_bone: 'bone name keep_children',
    add_cube: 'bone origin center size pivot rotation inflate mirror uv', set_cube: 'bone index origin size pivot rotation inflate mirror uv', remove_cube: 'bone index', move_cube: 'bone index to', clear_bone: 'bone',
    shape: 'bone parent pivot tilt inflate type center axis size radius length sides steps rotation radius_top thickness bevel arc start teeth turns points smooth width width_end height height_end widths round overlap groups every',
    on_sphere: 'bone radius count center half',
    duplicate: 'bone index count offset axis angle around', duplicate_bone: 'bone name offset', mirror_bone: 'bone bones to', flip: 'bone bones axis', move: 'bone bones index by offset only',
    scale: 'bone bones factor around keep_uv', align: 'axis items to at', distribute: 'axis items', center: 'axis ground', center_pivot: PIECE, pivot: 'pivot keep index bone', display: 'slot clear rotation translation scale',
    set_uv: 'bone index face uv uv_size rotation material', move_uv: 'bone bones index cubes faces items by carry', face_uv: 'bone bones', auto_uv: 'mode density share bones', texture_size: 'width height', uv_resize: 'width height adjust',
    locator: 'bone name offset rotation', identifier: 'id', visible_bounds: 'width height offset', cut: 'bone index axis parts at', rename_all: 'find to prefix suffix what bones',
    texture_mesh: 'bone index remove texture position local_pivot rotation scale',
  }),
  textura: make({
    fill: `${ZONE} material color colors tones contrast shading edges gradient seed opacity cutout`, pixels: `${ZONE} rows palette x y mirror`, rect: `${ZONE} x y w h color outline opacity`, line: `${ZONE} from to color`,
    gradient: `${ZONE} from to axis dither opacity`, edges: `${ZONE} strength`, shade: `${ZONE} strength`, noise: `${ZONE} strength seed`, spots: `${ZONE} color density size seed opacity`, clear: `${ZONE} x y w h`,
    image: 'rows palette scale x y w h material color colors contrast seed', replace: 'from to tolerance',
    adjust: `${ZONE} x y w h hue saturation brightness contrast curve channel invert palette dither`, recolor: `${ZONE} x y w h from to pairs sort exact`, clean: '',
    resize: 'width height mode anchor',
  }),
  animacion: make({
    create: 'id replace loop length anim_time_update blend_weight start_delay loop_delay override_previous_animation', remove: 'id', rename: 'id to', duplicate: 'id to',
    props: 'id loop length anim_time_update blend_weight start_delay loop_delay override_previous_animation', keys: `${ANIM} replace keys time value ease keep extend`, constant: `${ANIM} value`, remove_key: `${ANIM} time`,
    move_key: `${ANIM} time to`, move_keys: 'id by keys', clear: ANIM, retime: 'id factor', mirror: 'id bone to offset', ease: `${ANIM} time curve fps`, bake: `${ANIM} fps all vars tolerance`, simplify: 'id bone tolerance',
    delay: 'id bones bone offset step', ik: 'id bone time target chain bend pole ease', effect: 'id kind time value index add locator', preset: 'id type intensity speed',
    scale_keys: 'id factor keys bone pivot', reverse_keys: 'id keys bone', snap_keys: 'id keys bone fps', pose: 'id time pose mirror full ease', pin: `id bone target ground height ${CHAIN}`, ground: `id bones bone height ${CHAIN}`,
    optimize: 'id bone tolerance', move_effect: 'id kind time to', retarget: 'id from replace path source source_geometry map scale', bezier: `${ANIM} time out in tolerance`,
  }),
  particula: make({
    rate: 'type spawn_rate max_particles num_particles', emitter_life: 'type active_time sleep_time activation expiration', life: 'seconds expiration', shape: 'type radius half offset direction normal surface',
    motion: 'speed acceleration drag spin spin_rate', path: 'position direction rotation', collision: 'radius bounce drag expire enabled events off', blocks: 'in out', kill_plane: 'plane off', local: 'position rotation velocity',
    expressions: 'emitter_creation emitter_update particle_update particle_render', size: 'value', facing: 'mode direction min_speed', color: 'value gradient by', texture: 'path material uv uv_size size',
    frames: 'uv uv_size step count fps loop stretch', curve: 'name type input range nodes off', event: 'name value off', when: 'on creation expiration timeline travel looping', light: 'on', identifier: 'value', component: 'name value off', set: 'path value',
  }),
  estructura: make({
    set: 'at cells block seed waterlogged', fill: `${BOX} ${SOLID}`, box: `${BOX} ${SOLID}`, hollow: `${BOX} ${SOLID}`, walls: `${BOX} block seed thickness`, clear: `${BOX} to_void`, replace: `${BOX} find block seed keep_states`,
    replace_palette: `${BOX} map`, line: 'points from to radius block seed', sphere: `center radius ${SOLID}`, ellipsoid: `center radii ${SOLID}`, dome: `center radius height ${SOLID}`, cylinder: `base radius height axis caps ${SOLID}`,
    cone: `base radius height ${SOLID}`, tunnel: 'points width height block seed round wall floor', stairs: `${BOX} block width headroom under seed`, carve: `${BOX} center radii roughness seed scale floor floor_y block flat protect_data wall thickness`,
    expand_room: 'at size thickness exit floor floor_y floor_thickness wall protect grow seed keep_pits', copy: `${BOX} boxes entities name`, paste: 'name at degrees mirror skip_air entities', move: `${BOX} at offset leave skip_air`,
    rotate: `${BOX} degrees`, mirror: `${BOX} axis`, resize: 'size offset fill allow_loss', crop: BOX, join: 'path at degrees mirror fill skip_air entities', scatter: `${BOX} on blocks block density spacing support seed`,
    set_block_data: 'at loot_table loot_seed items text back_text key_item spawner data snbt', add_entity: 'id at yaw pitch name', move_entity: 'index id to yaw', set_entity_data: 'index id snbt data', remove_entity: `${BOX} index id`,
    shape: `${BOX} kind axis flip ${SOLID}`, shell: `${BOX} thickness inside`, smooth: `${BOX} times`, water: `${BOX} mode block waterlog`, brush: 'points at radius shape mode block density seed surface times',
  }),
  interfaz: make({
    screen: 'title size dim auto boss open messages fields submit', add: `id at elements ${UI_PIECE}`, set: `id ids rename ${UI_PIECE}`, into: 'id ids box at', remove: 'id ids', order: 'id ids to', move: 'id ids dx dy',
    duplicate: 'id ids count dx dy', align: 'id ids to', grid: 'ids columns gap x y', template: 'name title',
  }),
  formulario: make({
    screen: 'title body send submit open messages need reason', add: `id at items ${FORM_PIECE}`, set: `id ids rename ${FORM_PIECE}`, remove: 'id ids', order: 'id to',
    entry: `list id at remove text icon category action keep confirm ${GATE}`, target: 'to', template: 'name title',
  }),
  json_ui: make({ set: 'path props', add: 'path name value at', remove: 'path', duplicate: 'path', order: 'path to' }),
};

/** El nombre más parecido, o null si ninguno se parece. */
export function nearest(name, list) {
  const a = String(name).toLowerCase().replace(/[-_]/g, ''); let best = null, least = Infinity;
  for (const x of list) {
    const b = x.toLowerCase().replace(/[-_]/g, ''); let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
    const d = row[b.length] - (a.length > 2 && (b.startsWith(a) || a.startsWith(b)) ? 2 : 0); if (d < least) { least = d; best = x; }
  }
  return least <= Math.max(2, Math.floor(a.length / 2)) ? best : null;
}
export function unknownText(name, list, where) {
  const l = [...list], near = nearest(name, l);
  return `«${name}» no existe en ${where}. ${near ? `¿Querías decir «${near}»? ` : ''}${l.length ? `Admite: ${l.join(', ')}.` : 'No admite ningún dato.'} No se ha hecho nada.`;
}
/** Primer problema de una lista de operaciones, o null. Las operaciones que no existen las explica quien las ejecuta. */
export function checkOps(family, ops) {
  const known = OP_KEYS[family], extra = family === 'estructura' ? ['mask'] : []; if (!Array.isArray(ops)) return null;
  for (const [i, o] of ops.entries()) {
    if (!o || typeof o !== 'object' || !Object.hasOwn(known, o.op ?? '')) continue;
    const keys = known[o.op];
    for (const k of Object.keys(o)) if (k !== 'op' && !keys.has(k) && !extra.includes(k)) return unknownText(k, [...keys, ...extra], `la operación ${i + 1} (${o.op})`);
    if (family === 'modelo' && o.op === 'add_bone' && Array.isArray(o.cubes)) for (const [n, c] of o.cubes.entries()) for (const k of Object.keys(c ?? {})) { const l = known.add_cube; if (!l.has(k) || k === 'bone') return unknownText(k, [...l].filter((x) => x !== 'bone'), `el cubo ${n + 1} de la operación ${i + 1} (${o.op})`); }
  }
  return null;
}
