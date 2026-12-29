# Probar un addon dentro de Minecraft

Las pruebas automáticas comprueban los archivos. Lo que ocurre dentro del juego solo se ve en el juego. Esta lista cuesta unos diez minutos.

## Antes de empezar

1. En Funis, abre **Problemas** y deja los errores a cero.
2. En Minecraft: **Ajustes → Creador** y activa **Registro de contenido** y **Mostrar en pantalla**.
3. En Funis abre el panel **Juego**. Lee ese registro y te lleva al archivo de cada aviso.
4. Haz un mundo de pruebas nuevo, plano y con trucos. Nunca uses tu mundo de siempre.

## Instalar

- **Exportar → Archivo .mcaddon**, y ábrelo con doble clic. Minecraft tiene que decir que se importó bien, una vez por pack.
- O **Exportar → Instalar en un mundo**, con el mundo cerrado. Se guarda antes una copia entera.
- Un fallo de importación casi siempre es un manifest repetido: borra la versión anterior en **Ajustes → Almacenamiento**.

## Qué mirar

| Qué | Cómo | Está bien si | Panel Juego |
|---|---|---|---|
| Carga | Entra al mundo | No sale ningún aviso rojo | Sin líneas de tu addon |
| Criaturas | `/summon tu:criatura` | Se ve con su textura, no morada y negra ni invisible | Sin `geometry`, `texture` ni `render controller` |
| Animaciones | Míralas quietas y andando | Cambian solas y no se quedan en cruz | Sin `animation` |
| Objeto en la mano | `/give @s tu:objeto`, en primera y tercera persona | Tamaño y postura correctos en las dos | Sin `attachable` |
| Curva Bézier y pies clavados | Mira la animación de cerca y despacio | Se mueve como en el editor y el pie no patina | Sin `animation` |
| Sonido y partículas de la animación | Míralos con la animación en marcha | Llegan en su momento y salen del localizador | Sin `sound` ni `particle` |
| Partícula suelta | `/particle tu:efecto ~ ~1 ~`, de día y en una cueva | Igual que en el editor; con «Luz del mundo» se oscurece en la cueva | Sin `particle` |
| Partícula en un localizador | Míralo mientras la criatura gira | Sale del sitio y hacia el lado del editor. Si sale al revés, anótalo: es lo menos seguro de la vista | Sin `locator` |
| Eventos y choque | Lánzala junto a una pared | Rebota o desaparece, y salen sus otros efectos y sonidos | Sin `event` |
| Partículas en un móvil | Diez copias a la vez, de cerca | No hay tirones | – |
| Postura guardada en «Mostrar» | Coge el objeto en cada mano y cambia de vista con F5 | Igual que en el editor, en las dos manos y vistas | Sin `animation` |
| Variantes | Invoca diez veces la criatura | Salen todas las texturas, sin rosa y negro | Sin `render controller` ni `texture` |
| Textura que brilla o transparente | Mírala de noche y a través | Brilla o se ve a través como en «Como en el juego» | Sin `material` |
| Mapas PBR | Con Vibrant Visuals, gira alrededor con el sol de lado | El metal refleja y el relieve sobresale hacia fuera. Si parece hundido, marca «El verde de las normales apunta hacia abajo» y vuelve a crear el mapa | Sin `texture_set` |
| Dibujo con grosor | Un modelo con `texture_meshes` en un hueso con pivote | En el mismo sitio que en el editor | Sin `geometry` |
| Botín | `/loot spawn ~ ~ ~ loot "tabla"` varias veces | Sale lo esperado, también lo de las tablas encadenadas | Sin `loot table` |
| Generación | Mundo nuevo y zonas sin explorar | Aparecen las vetas o estructuras | Sin `feature` |
| Estructura girada o pegada | `/structure load tu:estructura ~ ~ ~` | Escaleras, puertas y cofres miran bien y los cofres tienen su contenido | Sin `structure` |
| Construcción de Java | Igual, con una que tenga repetidores, pistones y campanas | Miran hacia donde miraban en Java | – |
| Bóveda y generador de pruebas | Úsalos una vez | Dan el botín y los mobs que pusiste | – |
| Menú con botones | Ábrelo y pulsa cada botón | Cada botón hace lo suyo; cerrar con Esc no hace nada | Sin errores de script |
| Pregunta de dos respuestas | Contesta una vez cada cosa | El sí y el no no están cambiados | – |
| Formulario | Mándalo mal y luego bien | Vuelve a pedirlo sin borrar lo escrito | – |
| Menú con JSON UI | Ábrelo en PC y, si puedes, en móvil | No se sale de la pantalla | Sin `UI` ni `binding` |
| Botón con condición | Ábrelo sin cumplirla y luego cumpliéndola | Primero enseña el motivo y no hace nada; después funciona | Sin errores de script |
| Icono en un panel en vivo | Ábrelo con el resource pack puesto | Salen los iconos de Minecraft y los tuyos. Si faltan los tuyos, anótalo: es lo menos seguro | – |
| Lista larga | Pasa de página, busca y elige | Hace lo de la fila elegida, no lo de otra | – |
| Lista con desplazamiento (JSON UI) | Baja con rueda, dedo y mando, y pulsa el último botón | Baja y el botón hace lo suyo | Sin `UI` ni `binding` |
| Barra de jefe | Acércate al jefe, bájale la vida y aléjate | Sale, baja con él y se va | Sin `UI` |
| Animación e imagen con borde fijo | Abre la interfaz despacio | Entra una vez, acaba en su sitio y las esquinas no se estiran | Sin `UI` |
| Textos en varios idiomas | Cambia el idioma del juego | Cambian los textos que empiezan por `%` en el editor | – |
| Sistemas de juego | Añade uno, entra con otro jugador si puedes y prueba su comando o su objeto | Hace lo que dice su descripción; al salir y volver se conserva el progreso | Sin `[Scripting]` |
| Jefe con fases | Bájale la vida poco a poco | Avisa antes de cada ataque y cambia de fase | – |
| Mazmorra generada | Ábrela y sal a mitad | Se construye sin tirones y se borra al quedar vacía | Sin `watchdog` |
| Addon actualizado de versión | Prueba empujones, comandos y formularios de tus scripts | Hacen lo mismo que antes | Sin `[Scripting]` |
| Rendimiento | Diez criaturas a la vez durante un minuto | No hay tirones | Sin `watchdog` |
| Salir y volver | Cierra el mundo y ábrelo otra vez | Se conservan los datos | Igual que al principio |

## Los tres addons completos

Están en `ejemplos/para-probar`. Si no los tienes, créalos con `node test/ui/tres-addons.mjs --guardar`. Pruébalos en un **mundo nuevo de pruebas**, primero en ordenador y después en móvil.

| Addon | Qué hacer | Tiene que pasar |
| --- | --- | --- |
| `rey-escarcha` | `/summon escarcha:rey_escarcha` | Rey azul con corona y capa. Camina, golpea y sale su barra de vida |
| | Bájale la vida a la mitad | Avisa antes de cada ataque, suelta nieve, cambia de fase y llama ayudantes |
| | Derrótalo y fabrica la espada: dos núcleos de hielo sobre un palo | La espada y el bastón se ven en 3D y bien cogidos, en primera y tercera persona |
| `aldea-viva` | `/summon aldea:tendera` y tócala | Se abre la tienda y las compras cuestan monedas |
| | Fabrica el diario (libro y pluma) y úsalo | Salen las misiones. Al matar 3 zombis, la primera se puede entregar y paga |
| | Sal del mundo y vuelve | Conservas monedas y misiones |
| `cripta-ecos` | `/locate structure cripta:cripta` en un mundo nuevo | La encuentra. Bajo tierra hay salas, pasillos cerrados, cofres y generadores |
| | `/cripta:mazmorra` y luego `/cripta:salir` | Construye salas, salen criaturas con bruma y te devuelve a tu sitio |

Apunta también cualquier línea roja del panel **Juego**.

## El bastón: comparar el juego con el programa

Está en `ejemplos/para-probar/baston-rayo`, con las fotos del programa. Hazte una captura con F2 en cada caso, en **tercera persona** (F5):

1. `/give @s prueba18:baston_rayo` y quédate **quieto**.
2. **Golpea** al aire con el botón izquierdo y captura a mitad del golpe.
3. `/summon cow`, mírala a unos 6 bloques y **usa** el bastón (botón derecho).

Compara la inclinación del bastón, la postura del brazo y el rayo. La vaca pierde 8 de vida (4 corazones). Si algo no coincide, guarda la captura: es lo que falta por confirmar.

## Partículas y Blockbench, al lado de Funis

- `ejemplos/para-probar/particulas`: ocho efectos con su foto y los pasos en `LEEME.md`.
- `ejemplos/para-probar/blockbench`: dos modelos con textura, giros y animaciones, y los pasos en `LEEME.md`.

## Estructura guardada por el juego

Con Minecraft 26.60 o posterior, exporta algo con un bloque de estructura, ábrelo en Funis, cambia un bloque, guarda y cárgalo con `/structure load`. Tiene que salir igual, con tu cambio.

## Pruebas automáticas dentro del juego (GameTest)

1. **Exportar → Crear pruebas automáticas** crea un pack aparte llamado «… Pruebas BP». No lo publiques: usa una API beta.
2. Actívalo en el mundo de pruebas junto a tu addon, con el experimento **API beta**.
3. Escribe en el chat `/gametest runset <etiqueta>`. La etiqueta te la dice Funis al crearlo.
4. Verde es que pasa. Rojo es que falla, y el motivo sale en el chat y en el panel **Juego**.

En un servidor dedicado, **Exportar → Servidor dedicado** instala los packs en el mundo del servidor. El experimento «API beta» hay que activarlo antes en ese mundo, abriéndolo una vez desde el juego. Después, escribe el mismo comando sin la barra en la consola del servidor.

## Si algo falla

- Copia la línea del panel **Juego**: suele nombrar el archivo y la causa.
- Un addon que funciona en «Desarrollo» y no en «Producción» es un fallo de Funis: avisa con las dos exportaciones.
- El juego guarda los packs importados. Sube la versión del manifest o borra la anterior, o seguirás viendo la vieja.
