# Cambios

## 1.9.0 — 01/01/2027

Falta comprobar las partículas y los scripts hechos con bloques dentro del juego.

**Programar con bloques**, sin saber programar
- El botón **Bloques** enseña cualquier script, JavaScript o TypeScript, como piezas que se leen como frases: «Cuando un jugador aparece», «dar a player 5 niveles», «Si… si no…».
- No hay un formato aparte: los bloques son el código. Se pasa de uno a otro cuando quieras, y sirve también para scripts que ya tenías.
- Bloques para todo: eventos, jugadores, criaturas, bloques, objetos, menús, tiempo, condiciones, repeticiones, variables, listas, funciones, clases, archivos y notas. **Todo Minecraft** busca entre todo lo que admite tu versión de la API.
- La flecha de cada valor enseña solo lo que cabe ahí, con los identificadores de tu addon. Los `import` se añaden solos.
- Arrastrar, copiar, duplicar, envolver, apagar y deshacer. Avisos sobre cada bloque y recetas completas para empezar.
- Si el juego todavía no carga el archivo, lo dice y lo arregla con un botón.

**Partículas** renovadas
- Panel por pestañas con buscador. **Fácil** hace un efecto completo con botones y deslizadores.
- Pintar la textura al lado de la vista, y ver el cambio al momento.
- Barra de **Tiempo** para ir atrás y adelante, **Gráfica** del valor real de una fórmula, **Orden de cálculo**, **Variables**, los valores de **Una partícula** y **Avisos** de fallos frecuentes.
- Guías: bloque y jugador de referencia, recorridos, flechas de velocidad y orientación. Cámaras guardadas y movimientos de cámara.
- Copiar o guardar una foto y grabar GIF o vídeo.
- Elegir si se lanza unida a una criatura o suelta, como en el juego. Evento al recorrer una distancia. Brillo y metal para Vibrant Visuals.

**Editor de código**
- **Dar formato al guardar** en JSON, JavaScript y TypeScript. Se apaga en Ajustes › Editor.
- Rojo para lo que está mal escrito, **amarillo** para lo que el juego no conoce o falta en tu addon, y azul para lo que puede venir de otro pack. También en la lista de archivos y en Problemas.
- Si faltan los datos de Minecraft, avisa de que solo se ven los errores de escritura.
- En Ajustes › Editor: guardar solo, tamaño de letra, partir líneas largas, mensaje del problema en la propia línea y recuperar las pestañas abiertas.

**Corregido**
- La descarga de los datos de Minecraft fallaba al final si Windows tenía ocupada la carpeta un momento. Ahora se reintenta.

## 1.8.5 — 29/12/2026

Falta comprobar su aspecto dentro del juego.

**Ocultar piezas** en el taller 3D
- Un **ojo** junto a cada hueso y cada cubo, para pintar o cambiar lo que tapa. Se arrastra para varios y Alt + clic oculta lo no elegido.
- **Ver solo lo elegido** (I al modelar, J al pintar y al animar) y **Mostrar todo**.
- No cambia el modelo: lo oculto se guarda y se exporta igual. Se recuerda en cada modelo, se deshace con Ctrl + Z y va y viene con Blockbench.

**UV de todas las piezas**
- **Todas** enseña las UV del modelo entero. Ctrl + A las elige y se mueven, giran, reflejan o escalan juntas, con o sin el dibujo.
- Avisos de caras que salen de la textura o pisan otra pieza, y pregunta antes de tapar un dibujo ajeno.

**Claude**
- `hide` y `only` en `render_model`, `render_entity` y `render_item`, solo para esa foto.
- `model_info` con `uv: true`: la textura con el sitio y el nombre de cada pieza, y la lista de caras que se salen o se pisan.
- `move_uv` en `edit_model`: mueve el UV de varias piezas o huesos a la vez, con `carry` y `dry_run`.

**Corregido**
- `write_files` y `write_file` avisaban de que faltaban archivos que iban en el mismo envío o se acababan de crear.
- Las fotos dejaban huecos donde un material `entity_emissive_alpha` tiene píxeles con alfa 1 de 255. Ahora se ven con su color y su brillo.
- `query.distance_from_camera` valía siempre 0 en `render_entity`. Ahora es la distancia de la foto, y con `distance` se prueba otra.
- `render_particle` y `render_effect` aceptan `{"color": {"r": 1, "g": 0.5, "b": 0}}`, como lo que da `setColorRGB`.
- `check_scripts`: una función que empieza vacía y luego se reemplaza ya no es una advertencia, sino un aviso leve.
- Una cara con el UV girado 90° o 270° se pintaba al revés de como se veía en 3D.
- En el taller 3D, la barra espaciadora no pulsaba el botón elegido con el teclado.

## 1.8.0 — 29/12/2026

Falta comprobar su aspecto dentro del juego. Incluye todo lo de la beta 1.7.90, que está más abajo.

**Nunca otra cosa sin avisar**
- Una herramienta de Claude que recibe un dato que no existe lo dice y **no hace nada**. Antes lo ignoraba. Propone el nombre parecido.
- **Probar sin guardar** (`dry_run`) en todas las herramientas que escriben: dice qué archivos cambiarían y enseña cómo quedarían.
- Al cambiar el tamaño de una textura hay que decir si se estira, se amplía el lienzo o se recorta.
- Siempre se guarda una copia en el historial antes de que Claude cambie un archivo.
- Las herramientas que necesitan un permiso se ven siempre, y dicen qué casilla hay que marcar.

**Ver al jugador de verdad**
- Los objetos en la mano se ven **quieto, andando y golpeando**, y con cualquier **animación del jugador** encima, en varios momentos y mirando arriba o abajo. También en la ventana, en «Mostrar», con barra de tiempo.
- **Aviso cuando la punta** de un bastón o una espada larga queda detrás del jugador.
- Corregido: un objeto con textura de 128 × 128 salía **gris**, porque el brillo de encantado de Minecraft le tapaba el dibujo.

**Ver un efecto completo**
- Varias partículas a la vez, cada una con su sitio, momento y variables, con el jugador como medida y sobre **fondo oscuro, cielo y bloque**. Da el coste total.
- Avisos de componentes que se estorban y de texturas alargadas con las puntas cortadas.

**Probar en un servidor**
- El jugador simulado puede seguir **pasos**: coger, mirar, usar, golpear, agacharse, esperar y dar órdenes. Dice la vida que quita cada paso, cómo queda cada criatura y lo que sobra al final.
- Aviso de generadores de criaturas en la estructura que se prueba, y de scripts que miran mal si un animal está domado.

**Menos vueltas**
- Guardar **varios archivos a la vez**: si uno tiene un error, no se guarda ninguno.
- **Crear icono** desde el modelo, de 16 o 32 píxeles, con los tonos y el borde de los iconos del addon.
- Curvas y anillos con **sección redonda**, grosor en cada punto, tramos que se pisan y tramos alternos para pintarlos distinto.
- **Repartir una pieza sobre una esfera**, mirando hacia fuera. Con 12, 42, 92 o 162 encajan los hexágonos.
- Tres guías nuevas para Claude: objeto largo, magia con volumen y combate.
- Medir y comparar una imagen del propio proyecto, sin añadirla antes como referencia.

**Correcciones**
- «Cabe una criatura» distingue entre **no hay paso** y **depende del terreno**, cuando el suelo lo pone el mundo.
- La tierra enraizada, las raíces de mangle embarradas y la flor de chorus se dibujan como bloques enteros, y ya no cuentan como hueco.
- La altura del suelo se llama `floor_y` en `carve` y `expand_room`. El nombre antiguo sigue valiendo.
- Las fotos esperan a que el programa haya leído lo último que se guardó, también con el equipo cargado.

## 1.7.90 — 29/12/2026 (beta)

**Cierre: Claude y la ventana a la par**
- **Deshacer un encargo entero de Claude** de una vez, en «Cambios recientes». Lo que tú editaste después no se toca.
- **Fotos de antes y después** también de modelos, texturas, animaciones, objetos en la mano, criaturas, partículas e interfaces.
- **Revisar la criatura** y **Revisar la generación del mundo**, desde Relaciones: lo que antes solo podía comprobar Claude.
- Claude puede crear un proyecto nuevo y avisa si va a pintar una textura que tenía capas.
- Corregido: cuando Claude creaba varias interfaces seguidas, alguna fallaba con «cambió mientras se guardaba» porque la ventana regeneraba los mismos archivos a la vez.
- Las listas largas llegan a Claude por páginas y ninguna respuesta pasa de un tope.
- Corregido: los túneles redondos excavados de este a oeste salían cuadrados.
- Corregido: `ik` sin destino apuntaba al origen sin avisar.
- Corregido: con un disco lento, cerrar una textura justo al guardarla podía devolver capas que ya habías unido.
- Corregido: con Minecraft 26.10 o posterior, las plantillas de criatura, de bloque con modelo, de mineral y de arrojadizo escribían formas antiguas y **el juego no las cargaba**. Cada plantilla usa ya la forma de su versión.
- **Problemas** y «Revisar la criatura» avisan con un error cuando un componente está escrito de una forma que esa versión ya no admite.
- Corregido: las copias del aldeano y del creeper llevaban comportamientos que el juego solo permite a los auténticos.
- La prueba en servidor ya no muestra como aviso del addon el de su propia lista de permitidos.
- Corregido: una pieza jigsaw de más de 64 bloques de **alto** daba una falsa alarma. El límite solo cuenta en el ancho y en el fondo.

**Para todos**
- **Ayuda dentro del programa** (F1), con buscador, y una **guía del primer addon** que acompaña desde crear el proyecto hasta probarlo.
- **Ajustes** (Ctrl+,): tamaño de texto de 80 a 175 %, más contraste y **atajos configurables**, con aviso si dos chocan.
- Todos los textos y controles cumplen el contraste recomendado, y el foco del teclado se ve siempre.
- **Estructuras de Minecraft 26.50 y 26.60**: se abren, se editan y conservan su formato nuevo, también comprimidas.
- Aviso cuando dos scripts registran el mismo comando.
- El armador de edificios jigsaw dice qué puertas quedarán abiertas.
- Corregido: en un proyecto nuevo, lo primero que se creaba no usaba el prefijo elegido.
- Corregido: el bastón y el hacha 3D tenían icono de espada.
- Corregido: `check_entity` marcaba como error animaciones que ya faltan en Minecraft.

**Interfaces**
- **Condiciones** en botones, filas, textos o en toda la interfaz: nivel, dinero, objeto, etiqueta, misión, propiedad, criaturas vencidas, operador o lo que diga tu script. Lo que no se cumple sale bloqueado con su motivo o no sale. El juego lo comprueba otra vez al pulsar.
- **Listas largas** con páginas, búsqueda y categorías; botón de volver; esperas entre usos y preguntas previas.
- **Plantillas completas**: tienda grande, misiones, diálogo con ramas, habilidades, clases, bestiario, viajes, ajustes, equipos y panel de administración. Crean todas sus interfaces y, si hace falta, el sistema de juego.
- Los formularios nuevos de Minecraft, que **cambian mientras están abiertos**, son lo primero cuando el addon los admite.
- **Contenedores** en el diseño libre: apilado, en fila, en cuadrícula o con desplazamiento. Animaciones al abrirse, bordes que no se estiran y **barra de jefe**.
- **Vista en ordenador, teléfono, tableta, consola y pantalla pequeña**, con zona segura, textos largos, los idiomas del addon y las flechas como un mando.
- **Editar un JSON UI escrito a mano** viéndolo: árbol, pantalla aproximada y propiedades. Cada cambio toca solo su sitio.
- «Ir a archivo» enseña al momento los archivos recién creados.
- Corregido: las imágenes de los paneles en vivo salían siempre a todo el ancho.
- Corregido: un HUD de jefe podía no aparecer nunca.
- Para Claude: `read_json_ui`, `edit_json_ui`, foto orientativa de los formularios en `render_ui` y la guía `interfaz` puesta al día.

**Programación y contenido**
- **Sistemas de juego** listos para añadir y editar: guardado por jugador, economía, misiones, habilidades, armas, mascotas, oleadas, jefes con fases, mazmorras generadas y componentes propios. Cada uno en su carpeta, con sus ajustes aparte. Nuevo archivo › Sistemas de juego.
- **Formulario**: criaturas, objetos, bloques, recetas, botín, aparición, biomas, features, dimensiones, diálogos, cámaras y más se rellenan sin escribir JSON. Los campos y su ayuda salen de los esquemas; lo que nombra otro archivo se abre o se crea desde ahí. El código sigue a la vista y conserva comentarios.
- **Relaciones**: qué usa cada criatura, objeto o archivo, quién lo usa, qué deja de funcionar si se borra, y cambiar su identificador en todo el addon.
- **Asistente para actualizar** el addon a otra versión de Minecraft: informe, cambios por partes con vista previa, copia antes y lista de lo que hay que mirar a mano.
- **Más avisos en los scripts**: funciones quitadas o más nuevas que el manifest, solo beta, lo que un before-event no permite, uso del mundo antes de tiempo, eventos escuchados muchas veces y cuántas tareas se repiten por segundo.
- Corregido: las cámaras y las piezas jigsaw no se validaban nunca, porque su esquema había cambiado de carpeta.
- Corregido: `check_scripts` podía contestar con lo que había antes del último cambio.
- Para Claude: `add_system`, `upgrade_addon`, `relations`, `describe_fields` y la guía `sistemas`.

**Partículas**
- **Tiradores 3D** para mover la salida, girar la dirección y cambiar el tamaño del emisor.
- **Editor de curvas** arrastrando puntos, también `bezier_chain`, y degradado con doble clic para añadir colores.
- **Sugerencias y avisos de Molang** en cada campo, con ayuda y valor por defecto. Los 29 componentes de la referencia tienen su sitio en el panel; lo desconocido se enseña y se conserva (`docs/PARTICULAS.md`).
- **Eventos completos**: pasos en orden, al azar con peso, otros efectos, sonido y expresiones, en una **línea de tiempo** que se arrastra y se prueba al momento.
- **Vista en su sitio**: unida al localizador de una criatura animada, varios efectos a la vez, choque con bloques y nivel de luz.
- **Texturas por capas**: formas, ruido y máscaras, 9 preajustes (fuego, humo, rayo, tajo, círculo mágico, onda, polvo, chispa y runa), animación en bucle sin salto y variaciones por semilla.
- **Coste**: cuántas hay a la vez, cuánta pantalla cubre lo transparente y cuánto ocupa la textura, con avisos para móviles.
- Corregido: arrastrar algo justo después de guardar se cancelaba.
- Para Claude: `create_particle_texture`, más operaciones en `edit_particle` y coste, bloques y luz en `render_particle`.

**Texturas**
- **Selección** por rectángulo, a mano alzada (O) y varita por color (W), con tolerancia. Se suma con Mayús, se resta con Alt, se amplía, se reduce y se invierte. Vale igual sobre el modelo, el UV y el editor de imágenes.
- **Ajustar color**: tono, saturación, brillo, contraste, curva, invertir y limitar a una paleta, con vista previa, en la zona, las piezas, la capa o toda la textura.
- **Capas** con modos de mezcla, grupos y bloqueo de transparencia; el pincel también tiene modos. Se guardan en `funis_work/`: viajan con el proyecto y no se exportan.
- **Paletas**: importar (.gpl, .pal, .hex, .json o una imagen), exportar, ordenar y crear. **Cambiar la paleta** de una textura, o de todas las del modelo.
- **Varias texturas a la vez** sobre el modelo: recortadas, transparentes, que brillan o que suman luz, y vista «Como en el juego» de día, de noche o en una cueva.
- **Nueva variante**: otra textura para la misma criatura, dada de alta en la entidad y su controlador; puede salir una al azar.
- **Mover el dibujo con la pieza** al cambiar el UV, **buscar sitio** para piezas nuevas con una plantilla y **limpiar** lo que ningún modelo usa.
- **Mapas PBR** (MER, normales o alturas y `texture_set`) con superficies listas y vista aproximada de Vibrant Visuals. La versión mínima del manifest solo sube si lo marcas.
- Para Claude: `add_variant`, `make_pbr` y las operaciones `adjust`, `recolor` y `clean` en `edit_texture`.

**Animación**
- **Editor de curvas**: los puntos se arrastran en tiempo y en valor, y cada tramo puede llevar una **curva Bézier** con tiradores. Minecraft no guarda tiradores, así que el addon lleva claves normales y el programa dice la diferencia máxima; los tiradores quedan en `funis_work/`.
- **Solo las claves elegidas**: estirar o encoger en el tiempo, invertir y ajustar a fotogramas.
- **Posturas**: copiar, pegar, pegar en espejo y guardar en una biblioteca del proyecto.
- **Pies y manos quietos**: la punta se queda donde está, se clava en el suelo o no se hunde. El doblado tiene punto de guía para rodillas y codos.
- **Traer una animación de otro modelo**, eligiendo qué hueso hace de cada uno.
- **Marcadores** (tecla M) y repetir solo un tramo (Mayús y arrastrar en la regla).
- **Sonidos con su onda** en la línea de tiempo; sonidos y partículas suenan y salen al reproducir, y se arrastran.
- Optimizar claves con una diferencia máxima elegida.
- La vista previa conoce las propiedades de la entidad y deja probar consultas y variables.
- Para Claude: operaciones `bezier`, `pose`, `pin`, `ground`, `retarget`, `optimize`, `scale_keys`, `reverse_keys`, `snap_keys` y `move_effect` en `edit_animation`.

**Modelado**
- **Colocar en la mano**: en «Mostrar», el objeto sale sobre el jugador de Minecraft, en primera y tercera persona, en las dos manos o puesto (casco, armadura, escudo). Se mueve con flechas y se guarda en su animación; si falta, se crea y se enlaza.
- **Cuatro vistas a la vez** (tecla 5), vistas guardadas y varias imágenes de referencia por modelo, que se conservan al cerrar.
- **Cortar un cubo** (tecla K) sin mover el dibujo y **cambiar nombres en lote**, también en las animaciones que usan el modelo.
- Bloquear, colorear y agrupar piezas. Todo eso va en `funis_work/`, que nunca se exporta.
- Las medidas admiten cuentas: `16/3`, `*2`, `+=1`.
- **Avisos en vivo**: caras que parpadean, caras sin textura, uniones mal escritas, detalle desigual y piezas sueltas. Un clic elige las piezas.
- Dibujos con grosor (`texture_meshes`), límites visibles y localizadores, a la vista y editables.
- **Una imagen se convierte en un modelo con grosor**, como pieza nueva o como objeto completo.
- `.bbmodel` con animaciones y todas sus texturas, al traerlo y al exportarlo.
- Para Claude: `image_to_model`, `pose_item` y las operaciones `cut`, `rename_all` y `texture_mesh`.
- Arreglado: un dibujo con grosor en un hueso con pivote se veía fuera de su sitio.

**Estabilidad**
- **Cambios recientes**: un botón arriba deshace de una vez un cambio que tocó muchos archivos, también si lo hizo Claude, el asistente o «reemplazar en todo». Respeta los archivos que editaste después.
- Guardar una animación, un modelo o una partícula escribe solo lo que cambiaste: se conservan los comentarios, el orden y los campos que el programa no conoce.
- Al mover una clave de animación con salto ya no se pierde el valor de antes.
- Exportar a `.bbmodel` conserva los UV de cada cara y avisa de lo que ese formato no guarda.
- Girar una estructura cuatro veces la deja como estaba: bloques, cofres y entidades.
- Si el disco se llena, un archivo está ocupado o se va la luz al guardar, el original queda intacto.
- Un JSON de más de 10 MB o un modelo de más de 10.000 cubos da un mensaje, en vez de parar el programa.
- **Registro de errores** en «Versión del programa»: los fallos del propio programa, sin tus rutas, nombres ni claves, para que los copies si quieres avisar. No se envía nada.

**Validación**
- Los 4.051 archivos oficiales de Minecraft se revisan sin un solo aviso falso. Antes había 162, casi todos en recetas de horno y herrería.
- Avisa de fallos que antes callaba: componentes `minecraft:` que no existen en ítems y bloques (con el nombre parecido), datos de un tipo equivocado, números por encima del máximo y valores con una letra cambiada.
- Molang: se admiten las asignaciones entre paréntesis y las partes de una consulta, como `query.spellcolor.r`.

**Seguridad**
- Repasadas punto por punto las listas oficiales de Electron y de MCP, con una prueba para cada punto.
- La conexión con Claude rechaza versiones de protocolo desconocidas y tiene un máximo de llamadas por minuto y a la vez.
- El programa incluye `LICENCIAS.txt` con los avisos de lo que usa de otros. La lista completa está en `docs/TERCEROS.md`.

**Editor de estructuras**
- Varias cajas de selección que se estiran y se mueven con el ratón. Copiar, cortar y pegar entre estructuras, girando o reflejando antes de colocar.
- Formas, paredes, cambio de material, vaciar, suavizar, agua, túneles, cuevas, agrandar salas y repartir adornos, con vista previa.
- Pincel para pintar, añadir, quitar o suavizar. Un trazo se deshace de una vez.
- Formularios para cofres, carteles, generadores, bóvedas, jigsaw, bloques de comandos y entidades, y sus datos completos aparte.
- **Construcciones de Java**: `.nbt`, `.schem` y `.litematic`, con un informe de lo que no existe en Bedrock.
- **Edificio jigsaw** armado con todas sus piezas, y vista de dónde cabe una criatura y si puede salir.
- Para Claude: `import_structure` y `assemble_jigsaw`.

**Arreglos**
- La carpeta de referencias, la del servidor de pruebas y la aceptación de la EULA se perdían al cerrar el programa.
- Al salir de un campo de posición, los botones se movían y el clic podía caer en otro sitio.

**Estructuras para Claude y el asistente**
- Herramientas nuevas para archivos `.mcstructure`: `structure_info`, `read_structure`, `edit_structure`, `render_structure`, `check_structure` y `check_mob_space`.
- `edit_structure` construye con más de 30 operaciones (formas, túneles, cuevas, agrandar salas, copiar, girar, unir, repartir adornos, cambiar cofres, vaults y generadores, entidades). Si una falla no se guarda nada, y `dry_run` enseña el resultado sin guardar.
- `render_structure` fotografía por fuera, por dentro, cortada o comparada con la versión anterior.
- Guías nuevas «estructura» y «generacion» para la IA.

**Proyecto y archivos para Claude y el asistente**
- `list_projects` y `open_project`; `move_file`, `copy_file` y `trash_file` (papelera de Windows, con su propio permiso); `find_usages`; `rename_id` en todo el addon; `edit_files` para muchos archivos a la vez, o todos o ninguno.
- `search` admite expresiones regulares, carpeta, líneas de alrededor y límite.
- `history_list`, `history_restore`, `git_status`, `git_diff` y `git_checkpoint`. Volver a una versión pregunta siempre en la ventana.
- Copia completa del proyecto en un .zip fuera de la carpeta de Minecraft, desde el botón Claude o con `backup_project`.

**Ver y revisar**
- `render_item`, `render_entity` y `render_particle`: fotos con el attachable, el controlador de renderizado, las capas, las animaciones activas y las posturas del jugador.
- `edit_particle` cambia una partícula por operaciones y conserva lo demás.
- `check_entity`, `check_scripts`, `check_worldgen`, `simulate_loot` y `read_game_log`.
- `add_reference` carga imágenes de una carpeta elegida por el usuario.
- La vista previa dibuja `texture_meshes`: el arco y la ballesta ya se ven.

**Servidor de pruebas**
- `server_test` prueba el addon en un servidor dedicado, en una copia y con un mundo desechable. Está apagado hasta que el usuario elige la carpeta, acepta la EULA de Minecraft y da permiso. No se ha probado todavía con un servidor real.

**Claude y el asistente**
- `check_project` revisa el addon entero, agrupa los avisos iguales con su número, separa errores, advertencias y avisos leves, y deja filtrar por gravedad. Con `ignore_problem` se aparta un aviso concreto en ese proyecto.
- `search_docs` responde según la versión de `@minecraft/server` del manifest, marca lo que es más nuevo y recorta las listas largas de valores.
- `list_presets` da una lista corta y el detalle solo del que se pida.

**Corregido**
- Avisos falsos: `vertical_search_range` en formatos anteriores al 1.26.50, `places_feature` en `conditional_list`, los modelos con el formato antiguo y los eventos de `sounds.json` que usa el propio Minecraft.
- `edit_model`: repetir piezas en círculo e inclinar una forma daban error desde la 1.5.0.

## 1.7.0 — 28/12/2026

**Texturas y UV**
- Capas al pintar: añadir, ocultar, ordenar, duplicar, unir y cambiar la opacidad. El PNG se guarda mezclado y las capas quedan en `data/capas`.
- Tamaño del UV con tres opciones: compensar, compensar con escala o mantener.
- Varias caras del UV a la vez, con Mayús + clic o rodeándolas, para moverlas y cambiarles el tamaño juntas.
- Texturas de bloque animadas: crea los fotogramas y las da de alta en `flipbook_textures.json`.

**Vista previa**
- Objetos en la mano principal o secundaria del jugador.
- Llamas y tinte naranja cuando la criatura arde, con las medidas tomadas en Minecraft 26.71.
- Aviso cuando un modelo usa `texture_meshes`, como el arco, que la vista previa no dibuja.
- Si falta la textura principal, se avisa en vez de enseñar solo el brillo de encima.
- Los controladores de animación respetan `blend_via_shortest_path`.

**Código**
- El primer script añade su módulo al manifest.
- Aviso cuando una feature usa una variable Molang que el juego no da, como `variable.worldy`.
- Los menús y mensajes habituales del editor de código salen en portugués. Los menos usados siguen en inglés.

**Corregido**
- Los objetos con modelo 3D creados con el programa no se unían a la mano en Minecraft: el juego ignora `binding` en los modelos con `format_version` anterior a 1.16.0. Ahora se guardan con ese formato, Problemas avisa en los que ya tengas y al guardarlos desde el editor 3D quedan arreglados.

**Por dentro**
- Las claves de la IA se cifran sin detener el programa. Las que ya tenías siguen sirviendo.

## 1.6.0 — 27/12/2026

**Corregido**
- TypeScript: si el `.js` de un script ya existía, el programa no volvía a convertir el `.ts` y decía «TypeScript no generó nada». La 1.5.0 tiene este fallo.
- Al deshacer un encargo del asistente ya no aparece a veces un aviso de archivo no encontrado.
- El botón «Estado» del editor de controladores salía en español en todos los idiomas.

**Addon de ejemplo**
- [Luciérnagas](ejemplos/luciernagas/README.md): criatura, objetos, bloques, partículas, misiones y scripts, probado dentro de Minecraft.

**Guía**
- [Todo lo que puedes hacer](docs/FUNCIONES.md), en español y en inglés.

**Texturas de partículas**
- Creador nuevo: 17 formas, dos colores, bordes, irregularidad y siete animaciones por fotogramas, con vista previa en movimiento.
- También admite tu propia imagen (PNG, JPG, WebP o TGA), aunque traiga varios fotogramas en una hoja. Puede reducirla y quitarle el fondo.
- La partícula queda enlazada con su animación. El editor de texturas enseña en movimiento las tiras de fotogramas mientras las pintas.

**Trabajo a salvo**
- Si el programa o el equipo se cierran de golpe, al abrir el proyecto te ofrece recuperar lo que no habías guardado: textos, texturas y estructuras.
- Cada guardado llega al disco antes de sustituir el archivo anterior. Los restos de un guardado cortado salen del addon y pasan al historial.
- Los ajustes tienen copia: si el archivo se daña, se usa la anterior.
- Al cerrar un modelo se cierran también la textura y las animaciones que abrió él, si no tienen cambios.
- Exportar avisa de dos archivos que solo se distinguen en las mayúsculas, y es más rápido con addons grandes.

**Modelar y pintar (rediseñado)**
- La textura y el UV tienen su propia columna a la izquierda, que se puede ensanchar u ocultar. Las propiedades, el color y la lista de piezas quedan a la derecha.
- Rejilla de píxeles: al pintar se ve la división de cada píxel en la textura y sobre cada pieza del modelo, y el hueco exacto que tocará el pincel.
- Lo que ninguna pieza usa aparece oscurecido en la textura, para saber dónde merece la pena pintar.
- Herramienta «Zona» para pintar solo dentro, copiar y borrar; «Sello» para pegar lo copiado; elipses y formas sin relleno.
- Opciones del pincel sobre la vista, campos de tono, saturación, brillo y opacidad, y una paleta propia que se conserva.
- Pestañas para elegir la cara y contorno de la pieza que hay bajo el puntero.

**Instalar y actualizar (nuevo)**
- Instalador opcional, además del ZIP. No pide permisos de administrador y no toca la carpeta `data`, ni al actualizar ni al desinstalar.
- El programa puede buscar versiones nuevas en GitHub. Está apagado hasta que lo enciendas, y se abre desde el número de versión, arriba a la derecha.
- Actualizar con un clic: guarda antes tus ajustes y el proyecto abierto, comprueba la descarga y su firma, y vuelve a la versión anterior si la nueva no arranca.
- Preparado para llevar firma digital con marca de tiempo. Una versión oficial sin firma válida no se puede preparar.

**Exportar el addon (nuevo)**
- Botón «Exportar»: un `.mcaddon`, un `.mcpack` por pack, o instalado en un mundo o en un servidor dedicado.
- Perfil «Desarrollo» (tal cual) y «Producción» (scripts unidos y compactos, JSON sin comentarios). Los archivos de trabajo se quedan fuera.
- El paquete se vuelve a abrir y se compara antes de darlo por bueno. Si algo está roto, lo explica y no crea nada.
- Antes de tocar un mundo se guarda una copia entera. Si está abierto, no lo toca.
- «Crear pruebas automáticas» hace un pack aparte con pruebas de GameTest para tus criaturas, objetos y bloques.

**Scripts y revisión**
- Cambiar a la vez la versión de `@minecraft/server` y `@minecraft/server-ui` desde la barra inferior. Avisa de parejas que no funcionan juntas.
- Avisos de rendimiento: trabajo pesado en cada tick, bucles sin fin y suscripciones o intervalos que se acumulan.
- Tablas de botín y features que se llaman en círculo, tablas que no existen y texturas, modelos o materiales que pide un render controller y la entidad no tiene.
- Componentes más nuevos que la versión mínima del addon, con los datos oficiales de Microsoft.

**Interfaces con los formularios oficiales de Minecraft (nuevo)**
- Menús, tiendas, formularios y preguntas que no dependen del JSON UI. Son ahora la opción por defecto.
- Campos con reglas (obligatorio, número, largo): si algo no vale, se vuelve a pedir sin perder lo escrito.
- Botones que preguntan antes, compra y venta con marcador, y apertura con un comando propio sin trucos.
- «Panel en vivo»: sus datos cambian mientras está abierto (Minecraft 1.26.70 o posterior).
- «Copiar a formularios oficiales» convierte un menú de JSON UI y avisa de lo que se pierde. El original no se toca.
- Problemas avisa de los menús que dependen del JSON UI.
- Los proyectos con solo behavior pack también pueden tener interfaces.

**Versiones del addon con Git (nuevo, opcional)**
- Panel «Versiones»: guarda fotos de todo el pack, compara archivos y vuelve a cualquiera de ellas.
- Ramas para probar ideas aparte, y unión de ramas; si chocan, no se toca nada.
- El historial del botón del reloj sigue igual, y recibe lo que hubiera antes de volver atrás.
- No ejecuta nada de lo que traiga un repositorio ajeno, y no usa internet.

**Archivos**
- «¿Dónde se usa?» en el menú de cada archivo.
- «Guardar todo» trabaja por tandas: un fallo no detiene los demás.
- Las texturas que no se ven dejan de ocupar lienzos, sin perder su «deshacer».

**Problemas**
- Avisa de los nombres definidos en dos archivos del addon: el juego solo usa uno.
- Señala, como nota, lo que ningún archivo usa: texturas, modelos, animaciones, sonidos, partículas y tablas de botín.

**Rendimiento**
- Modo ligero, abajo a la derecha: vistas 3D con menos calidad y animaciones a 30 fotogramas. Se enciende solo en equipos modestos.
- Las animaciones de una pestaña que no se ve ya no se dibujan.
- Al guardar solo se actualizan los identificadores que cambiaron.

## 1.5.0 — 27/12/2026

**Interfaces (nuevo)**
- Diseñador visual de menús, tiendas, diálogos, formularios y HUD, sin programar.
- Diez plantillas, alineación automática, capas, cuadrícula, imagen de guía y modo «Probar».
- Botones que cierran, abren otra interfaz, ejecutan comandos, compran, venden o avisan a tus scripts.
- Se abren con un objeto, una criatura, un bloque o un comando.
- El asistente las diseña a partir de una descripción o una imagen, y las revisa ya dibujadas.

**Descarga**
- La versión pública descarga los datos de Minecraft de sus fuentes oficiales la primera vez que se abre.

**Corregido**
- La respuesta final del asistente podía no verse si llegaba muy rápido.
- El asistente podía no encontrar un archivo que acababa de crear.
- Deshacer una interfaz creada por el asistente podía mostrar un error de archivo no encontrado.
- Una compilación fallida dejaba el programa de desarrollo sin poder abrirse («Cannot find module dist\main.cjs»).

## 1.4.0 — 27/12/2026

**Modelado y animación**
- Elegir varias piezas, alinearlas, repartirlas y unir vértices.
- Arrastrar la punta de una pata o un brazo y que los demás huesos se doblen solos.
- Curvas de aceleración, retraso en cadena, papel cebolla y recorrido del hueso.
- Convertir expresiones en claves y quitar las que sobran.
- Reproducir varias animaciones a la vez y guardar en GIF.
- Controladores de animación en un diagrama, con revisión y simulación.

**Vista previa**
- Materiales transparentes, brillantes y aditivos, también los de archivos `.material`.
- Día, atardecer, noche y cueva.
- Tinte, daño, caja de colisión, asientos y jugador para comparar.
- Sonidos y partículas que lanza la animación.

**Programación**
- Panel Problemas para todo el addon.
- Panel Juego: registro en directo y depurador.
- TypeScript, `import` automáticos, 15 plantillas `mc-` y cambio de nombre en todo el addon.
- Buscar y reemplazar, dos editores a la vez e historial de versiones.

**Aspecto**
- Taller 3D rehecho: modos con color, brújula, números que se arrastran, cuadro de color grande y atajos a la vista.

## 1.3.0 — 26/12/2026

- Asistente de IA con plan, permisos, deshacer e imágenes de referencia.
- Taller 3D: modelar, pintar, animar y mostrar. Importa y exporta `.bbmodel`.
- Complementos aislados.
- Seis idiomas: español, inglés, italiano, chino, japonés y portugués.
- Claude conectado con las mismas herramientas que el asistente.

## 1.2.1 — 26/12/2026

- Revisión general de errores.

## 1.2.0 — 26/12/2026

- Ventana «Nuevo archivo» al estilo de bridge., con 85 preajustes.

## 1.1.0 — 26/12/2026

- Crear proyectos con packs, experimentos y archivos iniciales.
- Partículas: vista 3D en vivo, editor visual y 11 preajustes.

## Primera versión — 26/12/2026

- Detección de packs, gestor de archivos y editor con sugerencias.
- Visores de entidades, bloques, estructuras y texturas.
- Librerías de Bedrock actualizables.
- Botón para encender o apagar la conexión con Claude.
