# Cobertura de partículas

Los 29 componentes de la [referencia oficial](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/particlesreference/) y cómo los trata el editor. Todos tienen su sitio en el panel, con ayuda y valor por defecto. Lo que el editor no conoce se enseña en «Otros componentes» y se guarda tal como estaba.

Esta tabla sale de `src/shared/particleref.js`, el mismo sitio del que el panel saca la ayuda. Una prueba comprueba que están al día.

### Emisor: expresiones

`minecraft:emitter_initialization`. Prepara variables para usarlas en otros campos.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `creation_expression` | Molang | – | una vez | Se ejecuta al crearse el emisor. | Sí |
| `per_update_expression` | Molang | – | cada fotograma | Se ejecuta en cada fotograma del emisor. | Sí |

### Emisor: seguir a la criatura

`minecraft:emitter_local_space`. Solo cuenta si el efecto va unido a una criatura.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `position` | sí o no | no | – | Las partículas ya creadas se mueven con la criatura. | Sí |
| `rotation` | sí o no | no | – | También giran con ella. Necesita «position». | Sí |
| `velocity` | sí o no | no | – | Salen con la velocidad de la criatura sumada. | Sí |

### Duración: en bucle

`minecraft:emitter_lifetime_looping`. El emisor se repite hasta que se quita.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `active_time` | Molang | 10 | por vuelta | Segundos que está echando partículas en cada vuelta. | Sí |
| `sleep_time` | Molang | 0 | por vuelta | Segundos de descanso entre vueltas. | Sí |

### Duración: una vez

`minecraft:emitter_lifetime_once`. El emisor funciona una vez y se acaba.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `active_time` | Molang | 10 | una vez | Segundos que está echando partículas. | Sí |

### Duración: por condición

`minecraft:emitter_lifetime_expression`. Se enciende y se apaga con una expresión.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `activation_expression` | Molang | 1 | cada fotograma | Echa partículas mientras no sea 0. | Sí |
| `expiration_expression` | Molang | 0 | cada fotograma | El emisor se acaba cuando no es 0. | Sí |

### Eventos del emisor

`minecraft:emitter_lifetime_events`. Qué eventos se lanzan y cuándo.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `creation_event` | evento o lista | – | – | Al crearse el emisor. | Sí |
| `expiration_event` | evento o lista | – | – | Al terminar el emisor. No espera a que mueran las partículas. | Sí |
| `timeline` | segundo → evento | – | – | En un segundo concreto de cada vuelta. | Sí |
| `travel_distance_events` | distancia → evento | – | – | Cuando el emisor ha recorrido esos bloques. | Sí |
| `looping_travel_distance_events` | lista | – | – | Cada vez que recorre esa distancia. | Sí |

### Ritmo: de golpe

`minecraft:emitter_rate_instant`. Salen todas a la vez.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `num_particles` | Molang | 10 | por vuelta | Cuántas salen. | Sí |

### Ritmo: continuo

`minecraft:emitter_rate_steady`. Salen poco a poco.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `spawn_rate` | Molang | 1 | por partícula | Partículas por segundo. | Sí |
| `max_particles` | Molang | 50 | por vuelta | Cuántas puede haber vivas a la vez. | Sí |

### Ritmo: lo decide el juego

`minecraft:emitter_rate_manual`. Solo salen cuando el juego o un evento lo pide.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `max_particles` | Molang | 50 | por partícula | Cuántas puede haber vivas a la vez. | Se simulan 8 por segundo |

### Forma: punto

`minecraft:emitter_shape_point`. Salen de un punto.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `offset` | xyz | 0, 0, 0 | por partícula | Cuánto se aparta la salida del emisor, en bloques. | Sí |
| `direction` | xyz | 0, 0, 0 | por partícula | Hacia dónde salen. | Sí |

### Forma: esfera

`minecraft:emitter_shape_sphere`. Salen de una esfera.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `offset` | xyz | 0, 0, 0 | por partícula | Cuánto se aparta la salida del emisor, en bloques. | Sí |
| `radius` | Molang | 1 | por partícula | Radio en bloques. | Sí |
| `surface_only` | sí o no | no | – | Salen solo del borde de la forma. | Sí |
| `direction` | inwards, outwards o xyz | outwards | por partícula | Hacia dónde salen: hacia fuera, hacia dentro o una dirección fija. | Sí |

### Forma: caja

`minecraft:emitter_shape_box`. Salen de una caja centrada en el emisor.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `offset` | xyz | 0, 0, 0 | por partícula | Cuánto se aparta la salida del emisor, en bloques. | Sí |
| `half_dimensions` | xyz | 0, 0, 0 | por partícula | La mitad del ancho, del alto y del fondo. | Sí |
| `surface_only` | sí o no | no | – | Salen solo del borde de la forma. | Sí |
| `direction` | inwards, outwards o xyz | outwards | por partícula | Hacia dónde salen: hacia fuera, hacia dentro o una dirección fija. | Sí |

### Forma: disco

`minecraft:emitter_shape_disc`. Salen de un disco.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `offset` | xyz | 0, 0, 0 | por partícula | Cuánto se aparta la salida del emisor, en bloques. | Sí |
| `radius` | Molang | 1 | por partícula | Radio en bloques. | Sí |
| `plane_normal` | x, y, z o xyz | y | – | Hacia dónde mira la cara del disco. | Sí |
| `surface_only` | sí o no | no | – | Salen solo del borde de la forma. | Sí |
| `direction` | inwards, outwards o xyz | outwards | por partícula | Hacia dónde salen: hacia fuera, hacia dentro o una dirección fija. | Sí |

### Forma: personalizada

`minecraft:emitter_shape_custom`. El sitio y la dirección salen de fórmulas.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `offset` | xyz | 0, 0, 0 | por partícula | Cuánto se aparta la salida del emisor, en bloques. | Sí |
| `direction` | xyz | 0, 0, 0 | por partícula | Hacia dónde salen. | Sí |

### Forma: cuerpo de la criatura

`minecraft:emitter_shape_entity_aabb`. Salen de la caja de choque de la criatura, o de un punto si no hay.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `surface_only` | sí o no | no | – | Salen solo del borde de la forma. | Se usa una caja de 0,6 × 1,8 si no hay criatura |
| `direction` | inwards, outwards o xyz | outwards | por partícula | Hacia dónde salen: hacia fuera, hacia dentro o una dirección fija. | Sí |

### Partícula: expresiones

`minecraft:particle_initialization`. Variables propias de cada partícula.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `per_update_expression` | Molang | – | cada fotograma | Antes de moverla. | Sí |
| `per_render_expression` | Molang | – | cada fotograma | Antes de dibujarla. | Sí |

### Vida

`minecraft:particle_lifetime_expression`. Cuánto vive cada partícula.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `max_lifetime` | Molang | – | por partícula | Segundos que vive. | Sí |
| `expiration_expression` | Molang | 0 | cada fotograma | Desaparece cuando no es 0. | Sí |

### Eventos de la partícula

`minecraft:particle_lifetime_events`. Qué eventos lanza cada partícula.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `creation_event` | evento o lista | – | – | Al nacer. | Sí |
| `expiration_event` | evento o lista | – | – | Al morir. | Sí |
| `timeline` | segundo → evento | – | – | En un segundo de su vida. | Sí |

### Desaparece dentro de…

`minecraft:particle_expire_if_in_blocks`. Lista de bloques en los que la partícula desaparece.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| (el componente) | lista de bloques | – | cada fotograma | Identificadores, como minecraft:water. | Con los bloques de la escena elegida |

### Desaparece fuera de…

`minecraft:particle_expire_if_not_in_blocks`. Lista de bloques en los que puede estar; fuera de ellos desaparece.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| (el componente) | lista de bloques | – | cada fotograma | Identificadores, como minecraft:water. | Con los bloques de la escena elegida |

### Plano que la borra

`minecraft:particle_kill_plane`. La partícula desaparece al cruzar un plano. Es relativo al emisor y no gira.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| (el componente) | a, b, c, d | – | – | Plano a·x + b·y + c·z + d = 0. | Sí |

### Velocidad inicial

`minecraft:particle_initial_speed`. Bloques por segundo al nacer.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| (el componente) | Molang o xyz | 0 | una vez | Un número usa la dirección de la forma; tres son la velocidad completa. | Sí |

### Giro inicial

`minecraft:particle_initial_spin`. Cómo nace girada.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `rotation` | Molang | 0 | una vez | Grados al nacer. | Sí |
| `rotation_rate` | Molang | 0 | una vez | Grados por segundo. | Sí |

### Movimiento: con fuerzas

`minecraft:particle_motion_dynamic`. Gravedad, viento y freno.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `linear_acceleration` | xyz | 0, 0, 0 | cada fotograma | Bloques por segundo cada segundo. La gravedad es 0, -9.8, 0. | Sí |
| `linear_drag_coefficient` | Molang | 0 | cada fotograma | Freno del aire. Más alto, más frena. | Sí |
| `rotation_acceleration` | Molang | 0 | cada fotograma | Cuánto acelera el giro. | Sí |
| `rotation_drag_coefficient` | Molang | 0 | cada fotograma | Cuánto se frena el giro. | Sí |

### Movimiento: con una fórmula

`minecraft:particle_motion_parametric`. La fórmula manda sobre la partícula.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `relative_position` | xyz | 0, 0, 0 | cada fotograma | Posición respecto al emisor. | Sí |
| `direction` | xyz | – | cada fotograma | Hacia dónde apunta. | Sí |
| `rotation` | Molang | 0 | cada fotograma | Giro en grados. | Sí |

### Choque

`minecraft:particle_motion_collision`. Choca con los bloques.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `enabled` | Molang | 1 | cada fotograma | Choca mientras no sea 0. | Con el suelo y los bloques de la escena elegida |
| `collision_drag` | número | 0 | – | Cuánto se frena al rozar, en bloques por segundo. | Con el suelo y los bloques de la escena elegida |
| `coefficient_of_restitution` | número | 0 | – | 0 no rebota, 1 vuelve a la misma altura. | Con el suelo y los bloques de la escena elegida |
| `collision_radius` | número | 0 | – | Tamaño para chocar, hasta medio bloque. | Con el suelo y los bloques de la escena elegida |
| `expire_on_contact` | sí o no | no | – | Desaparece al tocar algo. | Con el suelo y los bloques de la escena elegida |
| `events` | evento y velocidad mínima | mínimo 2 | – | Eventos que lanza al chocar. | Con el suelo y los bloques de la escena elegida |

### Aspecto

`minecraft:particle_appearance_billboard`. El cartel que se dibuja.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `size` | ancho, alto | 1, 1 | cada fotograma | La mitad del ancho y del alto, en bloques. | Sí |
| `facing_camera_mode` | opción | rotate_xyz | – | Hacia dónde mira el cartel. | Sí |
| `direction.mode` | derive_from_velocity o custom_direction | derive_from_velocity | – | De dónde sale la dirección en las orientaciones que la usan. | Sí |
| `direction.min_speed_threshold` | número | 0.01 | – | Por debajo de esta velocidad no cambia de dirección. | Sí |
| `direction.custom_direction` | xyz | – | cada fotograma | Dirección fija o por fórmula. | Sí |
| `uv.texture_width` | número | 1 | – | Ancho en el que se miden las zonas de la textura. | Sí |
| `uv.texture_height` | número | 1 | – | Alto en el que se miden las zonas de la textura. | Sí |
| `uv.uv` | xy | 0, 0 | cada fotograma | Esquina de la zona que se ve. | Sí |
| `uv.uv_size` | xy | entera | cada fotograma | Tamaño de la zona que se ve. | Sí |
| `uv.flipbook.base_UV` | xy | 0, 0 | cada fotograma | Esquina del primer fotograma. | Sí |
| `uv.flipbook.size_UV` | xy | entera | – | Tamaño de un fotograma. | Sí |
| `uv.flipbook.step_UV` | xy | 0, 0 | – | Cuánto hay de un fotograma al siguiente. | Sí |
| `uv.flipbook.frames_per_second` | número | 1 | – | Fotogramas por segundo. | Sí |
| `uv.flipbook.max_frame` | Molang | 1 | cada fotograma | Cuántos fotogramas hay. | Sí |
| `uv.flipbook.stretch_to_lifetime` | sí o no | no | – | Reparte los fotogramas en toda la vida. | Sí |
| `uv.flipbook.loop` | sí o no | no | – | Vuelve a empezar al terminar. | Sí |

### Color

`minecraft:particle_appearance_tinting`. Tiñe la textura.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| `color` | color, lista o degradado | blanco | cada fotograma | "#RRGGBB", "#AARRGGBB" o cuatro valores de 0 a 1. El degradado avanza con «interpolant». | Sí |

### Luz del mundo

`minecraft:particle_appearance_lighting`. Si está, la partícula se oscurece donde hay poca luz.

| Campo | Valor | Por defecto | Se calcula | Para qué | En la vista previa |
| --- | --- | --- | --- | --- | --- |
| (el componente) | vacío | – | – | Sin este componente se ve siempre con toda la luz. | Luz aproximada, con el nivel que elijas |

### Curvas

| Nombre | Para qué |
| --- | --- |
| `linear` | Rectas entre puntos repartidos por igual. |
| `bezier` | Cuatro puntos: los dos del medio marcan la pendiente. |
| `catmull_rom` | Curva suave que pasa por todos los puntos menos el primero y el último. |
| `bezier_chain` | Tramos Bézier con tiempo, valor y pendiente en cada punto. No usa «horizontal_range». |

### Eventos

| Nombre | Para qué |
| --- | --- |
| `sequence` | Hace todos los pasos en orden. |
| `randomize` | Hace uno al azar según su peso. |
| `particle_effect.effect` | Partícula que lanza. |
| `particle_effect.type` | emitter, emitter_bound, particle o particle_with_velocity. |
| `particle_effect.pre_effect_expression` | Molang que se ejecuta en el emisor nuevo antes de empezar. |
| `sound_effect.event_name` | Sonido que suena. |
| `expression` | Molang que se ejecuta en el emisor que lanza el evento. |
| `log` | Mensaje para el registro del juego. |

## Comparado con Wintersky

`scripts/wintersky.mjs` pasa 8 efectos propios por [Wintersky](https://github.com/JannisX11/wintersky) (MIT) y guarda solo los números en `test/datos/wintersky.json`; una prueba los compara siempre. También se compararon una vez 34 ejemplos de Microsoft (MIT). Nuestro simulador da la misma vida, tamaño y color, y la misma posición cuando la dirección es fija. Con direcciones al azar no se puede comparar partícula a partícula.

## Lo que la vista previa no puede asegurar

- La orientación de un efecto unido a un localizador sigue lo que mide Wintersky. No se ha comprobado en Minecraft.
- La luz es una aproximación según el nivel elegido.
- Los límites del cálculo de coste son del programa: Minecraft no publica cifras oficiales.
