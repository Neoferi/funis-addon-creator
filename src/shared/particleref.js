/**
 * Todos los componentes de partícula de la referencia oficial (learn.microsoft.com, «Particles Documentation», consultada el 28/12/2026).
 * De aquí salen la ayuda y los valores por defecto del panel, y la tabla docs/PARTICULAS.md.
 * Campo: [nombre, tipo, por defecto, cuándo se calcula, ayuda, cómo se ve en la vista: '' = igual, texto = diferencia]
 */
const ONCE = 'una vez', PER = 'por partícula', LOOP = 'por vuelta', FRAME = 'cada fotograma';
const OFFSET = ['offset', 'xyz', '0, 0, 0', PER, 'Cuánto se aparta la salida del emisor, en bloques.', ''], SURFACE = ['surface_only', 'sí o no', 'no', '', 'Salen solo del borde de la forma.', ''];
const DIR = ['direction', 'inwards, outwards o xyz', 'outwards', PER, 'Hacia dónde salen: hacia fuera, hacia dentro o una dirección fija.', ''];
export const REF = [
  ['emitter_initialization', 'Emisor: expresiones', 'Prepara variables para usarlas en otros campos.', [
    ['creation_expression', 'Molang', '', ONCE, 'Se ejecuta al crearse el emisor.', ''], ['per_update_expression', 'Molang', '', FRAME, 'Se ejecuta en cada fotograma del emisor.', '']]],
  ['emitter_local_space', 'Emisor: seguir a la criatura', 'Solo cuenta si el efecto va unido a una criatura.', [
    ['position', 'sí o no', 'no', '', 'Las partículas ya creadas se mueven con la criatura.', ''], ['rotation', 'sí o no', 'no', '', 'También giran con ella. Necesita «position».', ''], ['velocity', 'sí o no', 'no', '', 'Salen con la velocidad de la criatura sumada.', '']]],
  ['emitter_lifetime_looping', 'Duración: en bucle', 'El emisor se repite hasta que se quita.', [
    ['active_time', 'Molang', '10', LOOP, 'Segundos que está echando partículas en cada vuelta.', ''], ['sleep_time', 'Molang', '0', LOOP, 'Segundos de descanso entre vueltas.', '']]],
  ['emitter_lifetime_once', 'Duración: una vez', 'El emisor funciona una vez y se acaba.', [['active_time', 'Molang', '10', ONCE, 'Segundos que está echando partículas.', '']]],
  ['emitter_lifetime_expression', 'Duración: por condición', 'Se enciende y se apaga con una expresión.', [
    ['activation_expression', 'Molang', '1', FRAME, 'Echa partículas mientras no sea 0.', ''], ['expiration_expression', 'Molang', '0', FRAME, 'El emisor se acaba cuando no es 0.', '']]],
  ['emitter_lifetime_events', 'Eventos del emisor', 'Qué eventos se lanzan y cuándo.', [
    ['creation_event', 'evento o lista', '', '', 'Al crearse el emisor.', ''], ['expiration_event', 'evento o lista', '', '', 'Al terminar el emisor. No espera a que mueran las partículas.', ''], ['timeline', 'segundo → evento', '', '', 'En un segundo concreto de cada vuelta.', ''],
    ['travel_distance_events', 'distancia → evento', '', '', 'Cuando el emisor ha recorrido esos bloques.', ''], ['looping_travel_distance_events', 'lista', '', '', 'Cada vez que recorre esa distancia.', '']]],
  ['emitter_rate_instant', 'Ritmo: de golpe', 'Salen todas a la vez.', [['num_particles', 'Molang', '10', LOOP, 'Cuántas salen.', '']]],
  ['emitter_rate_steady', 'Ritmo: continuo', 'Salen poco a poco.', [['spawn_rate', 'Molang', '1', PER, 'Partículas por segundo.', ''], ['max_particles', 'Molang', '50', LOOP, 'Cuántas puede haber vivas a la vez.', '']]],
  ['emitter_rate_manual', 'Ritmo: lo decide el juego', 'Solo salen cuando el juego o un evento lo pide.', [['max_particles', 'Molang', '50', PER, 'Cuántas puede haber vivas a la vez.', 'Se simulan 8 por segundo']]],
  ['emitter_shape_point', 'Forma: punto', 'Salen de un punto.', [OFFSET, ['direction', 'xyz', '0, 0, 0', PER, 'Hacia dónde salen.', '']]],
  ['emitter_shape_sphere', 'Forma: esfera', 'Salen de una esfera.', [OFFSET, ['radius', 'Molang', '1', PER, 'Radio en bloques.', ''], SURFACE, DIR]],
  ['emitter_shape_box', 'Forma: caja', 'Salen de una caja centrada en el emisor.', [OFFSET, ['half_dimensions', 'xyz', '0, 0, 0', PER, 'La mitad del ancho, del alto y del fondo.', ''], SURFACE, DIR]],
  ['emitter_shape_disc', 'Forma: disco', 'Salen de un disco.', [OFFSET, ['radius', 'Molang', '1', PER, 'Radio en bloques.', ''], ['plane_normal', 'x, y, z o xyz', 'y', '', 'Hacia dónde mira la cara del disco.', ''], SURFACE, DIR]],
  ['emitter_shape_custom', 'Forma: personalizada', 'El sitio y la dirección salen de fórmulas.', [OFFSET, ['direction', 'xyz', '0, 0, 0', PER, 'Hacia dónde salen.', '']]],
  ['emitter_shape_entity_aabb', 'Forma: cuerpo de la criatura', 'Salen de la caja de choque de la criatura, o de un punto si no hay.', [SURFACE, DIR].map((f) => (f === DIR ? f : [...f.slice(0, 5), 'Se usa una caja de 0,6 × 1,8 si no hay criatura']))],
  ['particle_initialization', 'Partícula: expresiones', 'Variables propias de cada partícula.', [['per_update_expression', 'Molang', '', FRAME, 'Antes de moverla.', ''], ['per_render_expression', 'Molang', '', FRAME, 'Antes de dibujarla.', '']]],
  ['particle_lifetime_expression', 'Vida', 'Cuánto vive cada partícula.', [['max_lifetime', 'Molang', '', PER, 'Segundos que vive.', ''], ['expiration_expression', 'Molang', '0', FRAME, 'Desaparece cuando no es 0.', '']]],
  ['particle_lifetime_events', 'Eventos de la partícula', 'Qué eventos lanza cada partícula.', [['creation_event', 'evento o lista', '', '', 'Al nacer.', ''], ['expiration_event', 'evento o lista', '', '', 'Al morir.', ''], ['timeline', 'segundo → evento', '', '', 'En un segundo de su vida.', '']]],
  ['particle_expire_if_in_blocks', 'Desaparece dentro de…', 'Lista de bloques en los que la partícula desaparece.', [['', 'lista de bloques', '', FRAME, 'Identificadores, como minecraft:water.', 'Con los bloques de la escena elegida']]],
  ['particle_expire_if_not_in_blocks', 'Desaparece fuera de…', 'Lista de bloques en los que puede estar; fuera de ellos desaparece.', [['', 'lista de bloques', '', FRAME, 'Identificadores, como minecraft:water.', 'Con los bloques de la escena elegida']]],
  ['particle_kill_plane', 'Plano que la borra', 'La partícula desaparece al cruzar un plano. Es relativo al emisor y no gira.', [['', 'a, b, c, d', '', '', 'Plano a·x + b·y + c·z + d = 0.', '']]],
  ['particle_initial_speed', 'Velocidad inicial', 'Bloques por segundo al nacer.', [['', 'Molang o xyz', '0', ONCE, 'Un número usa la dirección de la forma; tres son la velocidad completa.', '']]],
  ['particle_initial_spin', 'Giro inicial', 'Cómo nace girada.', [['rotation', 'Molang', '0', ONCE, 'Grados al nacer.', ''], ['rotation_rate', 'Molang', '0', ONCE, 'Grados por segundo.', '']]],
  ['particle_motion_dynamic', 'Movimiento: con fuerzas', 'Gravedad, viento y freno.', [
    ['linear_acceleration', 'xyz', '0, 0, 0', FRAME, 'Bloques por segundo cada segundo. La gravedad es 0, -9.8, 0.', ''], ['linear_drag_coefficient', 'Molang', '0', FRAME, 'Freno del aire. Más alto, más frena.', ''],
    ['rotation_acceleration', 'Molang', '0', FRAME, 'Cuánto acelera el giro.', ''], ['rotation_drag_coefficient', 'Molang', '0', FRAME, 'Cuánto se frena el giro.', '']]],
  ['particle_motion_parametric', 'Movimiento: con una fórmula', 'La fórmula manda sobre la partícula.', [['relative_position', 'xyz', '0, 0, 0', FRAME, 'Posición respecto al emisor.', ''], ['direction', 'xyz', '', FRAME, 'Hacia dónde apunta.', ''], ['rotation', 'Molang', '0', FRAME, 'Giro en grados.', '']]],
  ['particle_motion_collision', 'Choque', 'Choca con los bloques.', [
    ['enabled', 'Molang', '1', FRAME, 'Choca mientras no sea 0.', ''], ['collision_drag', 'número', '0', '', 'Cuánto se frena al rozar, en bloques por segundo.', ''], ['coefficient_of_restitution', 'número', '0', '', '0 no rebota, 1 vuelve a la misma altura.', ''], ['collision_radius', 'número', '0', '', 'Tamaño para chocar, hasta medio bloque.', ''],
    ['expire_on_contact', 'sí o no', 'no', '', 'Desaparece al tocar algo.', ''], ['events', 'evento y velocidad mínima', 'mínimo 2', '', 'Eventos que lanza al chocar.', '']].map((f) => [...f.slice(0, 5), 'Con el suelo y los bloques de la escena elegida'])],
  ['particle_appearance_billboard', 'Aspecto', 'El cartel que se dibuja.', [
    ['size', 'ancho, alto', '1, 1', FRAME, 'La mitad del ancho y del alto, en bloques.', ''], ['facing_camera_mode', 'opción', 'rotate_xyz', '', 'Hacia dónde mira el cartel.', ''],
    ['direction.mode', 'derive_from_velocity o custom_direction', 'derive_from_velocity', '', 'De dónde sale la dirección en las orientaciones que la usan.', ''], ['direction.min_speed_threshold', 'número', '0.01', '', 'Por debajo de esta velocidad no cambia de dirección.', ''], ['direction.custom_direction', 'xyz', '', FRAME, 'Dirección fija o por fórmula.', ''],
    ['uv.texture_width', 'número', '1', '', 'Ancho en el que se miden las zonas de la textura.', ''], ['uv.texture_height', 'número', '1', '', 'Alto en el que se miden las zonas de la textura.', ''], ['uv.uv', 'xy', '0, 0', FRAME, 'Esquina de la zona que se ve.', ''], ['uv.uv_size', 'xy', 'entera', FRAME, 'Tamaño de la zona que se ve.', ''],
    ['uv.flipbook.base_UV', 'xy', '0, 0', FRAME, 'Esquina del primer fotograma.', ''], ['uv.flipbook.size_UV', 'xy', 'entera', '', 'Tamaño de un fotograma.', ''], ['uv.flipbook.step_UV', 'xy', '0, 0', '', 'Cuánto hay de un fotograma al siguiente.', ''], ['uv.flipbook.frames_per_second', 'número', '1', '', 'Fotogramas por segundo.', ''],
    ['uv.flipbook.max_frame', 'Molang', '1', FRAME, 'Cuántos fotogramas hay.', ''], ['uv.flipbook.stretch_to_lifetime', 'sí o no', 'no', '', 'Reparte los fotogramas en toda la vida.', ''], ['uv.flipbook.loop', 'sí o no', 'no', '', 'Vuelve a empezar al terminar.', '']]],
  ['particle_appearance_tinting', 'Color', 'Tiñe la textura.', [['color', 'color, lista o degradado', 'blanco', FRAME, '"#RRGGBB", "#AARRGGBB" o cuatro valores de 0 a 1. El degradado avanza con «interpolant».', '']]],
  ['particle_appearance_lighting', 'Luz del mundo', 'Si está, la partícula se oscurece donde hay poca luz.', [['', 'vacío', '', '', 'Sin este componente se ve siempre con toda la luz.', 'Luz aproximada, con el nivel que elijas']]],
];
/** Tipos de curva, campos de los eventos y materiales de la misma referencia. */
export const CURVES = [['linear', 'Rectas entre puntos repartidos por igual.'], ['bezier', 'Cuatro puntos: los dos del medio marcan la pendiente.'], ['catmull_rom', 'Curva suave que pasa por todos los puntos menos el primero y el último.'], ['bezier_chain', 'Tramos Bézier con tiempo, valor y pendiente en cada punto. No usa «horizontal_range».']];
export const EVENT_FIELDS = [['sequence', 'Hace todos los pasos en orden.'], ['randomize', 'Hace uno al azar según su peso.'], ['particle_effect.effect', 'Partícula que lanza.'], ['particle_effect.type', 'emitter, emitter_bound, particle o particle_with_velocity.'], ['particle_effect.pre_effect_expression', 'Molang que se ejecuta en el emisor nuevo antes de empezar.'], ['sound_effect.event_name', 'Sonido que suena.'], ['expression', 'Molang que se ejecuta en el emisor que lanza el evento.'], ['log', 'Mensaje para el registro del juego.']];
const byName = new Map(REF.map((c) => [c[0], c]));
/** Componentes de un efecto que la referencia no recoge: se conservan y se enseñan aparte. */
export const unknownParts = (json) => Object.keys(json?.particle_effect?.components ?? {}).filter((k) => !byName.has(k.replace(/^minecraft:/, '')) || !k.startsWith('minecraft:'));
/** Ayuda de un campo a partir de su ruta en el JSON. */
export function helpFor(path) {
  const i = path.indexOf('components'), c = byName.get(String(path[i + 1] ?? '').replace('minecraft:', ''));
  if (i < 0 || !c) return null;
  const rest = path.slice(i + 2).filter((k) => typeof k === 'string').join('.'), f = c[3].find((x) => x[0] === rest) ?? (c[3].length === 1 && !c[3][0][0] ? c[3][0] : null);
  return f ? { text: f[4], def: f[2], when: f[3] } : null;
}
/** Tabla de cobertura para la documentación. */
export function coverage() {
  const row = (a) => '| ' + a.join(' | ') + ' |', out = [];
  for (const [id, title, what, fields] of REF) { out.push(`### ${title}`, '', `\`minecraft:${id}\`. ${what}`, '', row(['Campo', 'Valor', 'Por defecto', 'Se calcula', 'Para qué', 'En la vista previa']), row(['---', '---', '---', '---', '---', '---'])); for (const [n, t, d, w, h, sim] of fields) out.push(row([n ? `\`${n}\`` : '(el componente)', t, d || '–', w || '–', h, sim || 'Sí'])); out.push(''); }
  return out.join('\n');
}
