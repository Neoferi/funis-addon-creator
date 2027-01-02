# Funis Addon Creator: manual

Editor de addons para Minecraft Bedrock en Windows. Versión 1.7.0. La lista completa está en [Todo lo que puedes hacer](https://github.com/Neoferi/funis-addon-creator/blob/main/docs/FUNCIONES.md).

¿Prefieres aprender con algo hecho? Abre el addon de ejemplo [Luciérnagas](https://github.com/Neoferi/funis-addon-creator/tree/main/ejemplos/luciernagas).

## Abrir el programa

1. Copia la carpeta **Funis Addon Creator** completa a una ruta corta, por ejemplo `C:\Funis Addon Creator`. Si la ruta es muy larga, Windows impide usar la tarjeta gráfica y los visores 3D van más lentos.
2. Abre `Funis Addon Creator.exe`. No necesita instalación.

El programa no tiene firma digital, así que Windows puede mostrar el aviso de SmartScreen la primera vez.

El idioma se elige arriba a la derecha: español, inglés, italiano, chino, japonés o portugués. El programa se reinicia para aplicarlo. Las traducciones no las ha revisado un hablante nativo, y en portugués parte de los menús del editor de código sale en inglés.

Tus ajustes, las librerías actualizadas y las copias de seguridad se guardan en la carpeta `data`, junto al `.exe`.

Para actualizarlo, pulsa el número de versión, arriba a la derecha. Solo consulta GitHub cuando tú lo pides, o al iniciar si marcas la casilla. Antes de cambiar nada guarda una copia de tus ajustes y del proyecto abierto en `data/antes-de-actualizar`.

Si usaste el instalador, puedes quitar el programa desde **Configuración → Aplicaciones**. La carpeta `data` se queda.

**¿Es tu primera vez?** En la pantalla de inicio, la guía del primer addon te acompaña paso a paso: crear el proyecto, pintar, dar comportamiento, revisar y jugar. Puedes dejarla y seguir otro día.

Con **F1** se abre la ayuda, con buscador. Empieza por el tema de lo que tengas delante.

### Ajustes

**Ctrl+,** abre los ajustes:

- **Tamaño del texto y los botones**, de 80 a 175 %. También con Ctrl++ y Ctrl+-.
- **Más contraste**: fondos más oscuros, texto más claro y bordes visibles. Puede seguir a Windows.
- **Editor**:
  - **Dar formato al guardar**, por separado para JSON y para JavaScript y TypeScript. Viene encendido. Solo cambia espacios y saltos de línea, y un archivo mal escrito se guarda tal cual.
  - **Guardar solo** cuando dejas de escribir. Viene apagado y no da formato.
  - Tamaño de letra, partir las líneas largas, ver el mensaje del problema al final de la línea y recuperar las pestañas al abrir un proyecto.
- **Atajos**: pulsa uno y escribe la combinación nueva. Si ya la usa otro, te lo dice. Siempre puedes volver a los de fábrica.

## Proyectos

Al iniciar busca los packs de desarrollo de todos los usuarios en `%APPDATA%\Minecraft Bedrock\Users` y empareja cada behavior pack con su resource pack, skin pack y plantilla de mundo. Con **Cambiar carpeta** puedes usar otra ubicación.

**Nuevo proyecto** permite elegir:

- Los packs: behavior, resource, skins y plantilla de mundo.
- Icono, nombre, descripción, prefijo, autor y versión del juego.
- Los experimentos. Añaden al manifest y a los archivos lo que necesitan, y se activan en la plantilla de mundo. En un mundo que ya tengas debes activarlos tú en sus ajustes.
- Los archivos con los que empieza y las dependencias entre los packs.

Nunca escribe dentro de una carpeta que ya exista.

## Nuevo archivo

**Ctrl+N**, el botón **+** o clic derecho en una carpeta. Elige un preajuste, escribe el identificador y antes de crear verás la lista de archivos que se van a escribir.

- **Entidad:** en blanco, humanoide o copia de una de Minecraft (abeja, vaca, zombi, aldeano…). Crea el comportamiento y la parte visual.
- **Ítem:** en blanco, armadura, herramientas, espada, comida y arrojadizo.
- **Bloque:** en blanco, con modelo propio y mineral que aparece al generar el mundo.
- **Sistemas de juego:** jefes con fases, misiones, economía, habilidades, armas, mascotas, oleadas, mazmorras, guardado y componentes propios. Se escriben en `scripts/sistemas/`; cambia números y textos en el `ajustes.js` de cada uno. Los mensajes del juego están en español. Necesitan Minecraft 1.21.100 o más nuevo.
- **Archivos sueltos:** recetas, botín, biomas, niebla, cámaras, diálogos, animaciones, dimensiones, estructuras jigsaw, scripts y los demás tipos.

Puedes elegir tu textura, icono o modelo `.geo.json`; si no, se usa uno de ejemplo o de Minecraft. El nombre se añade a tus archivos de idioma y los iconos a `item_texture.json` o `terrain_texture.json`, sin cambiar lo que ya tenían. `format_version` sale de la versión mínima de tu manifest. Nunca sobrescribe archivos.

## Gestor de archivos

Clic derecho en el árbol de archivos, o con el teclado:

| Tecla | Acción |
| --- | --- |
| Ctrl+C / Ctrl+X / Ctrl+V | Copiar, cortar y pegar, también entre el BP y el RP |
| Ctrl+D | Duplicar; en los JSON puede cambiar el identificador de la copia |
| F2 | Cambiar nombre o mover |
| Supr | Eliminar (va a la papelera de Windows) |
| Ctrl+clic / Shift+clic | Seleccionar varios |

También puedes arrastrar para mover (con Ctrl, copiar), arrastrar archivos desde Windows, crear carpetas, copiar la ruta o el identificador y mostrar un archivo en el Explorador de Windows. Copiar, mover y pegar nunca sobrescriben archivos.

## Editor

| Tecla | Acción |
| --- | --- |
| F1 | Ayuda |
| Ctrl+, | Ajustes |
| Ctrl+P | Ir a un archivo |
| Ctrl+N | Nuevo archivo |
| Ctrl+S / Ctrl+Shift+S | Guardar / guardar todo |
| Ctrl+Espacio | Sugerencias |
| F12 o Ctrl+clic | Abrir donde se define una entidad, modelo, textura, animación… |
| F8 | Siguiente problema |
| Shift+Alt+F | Dar formato |
| Ctrl+Shift+F | Buscar y reemplazar en todo el addon |
| F2 | Cambiar un nombre en todos los scripts |
| Ctrl+Shift+M | Problemas de todo el addon |
| Ctrl+Shift+O | Ir a una parte del archivo |
| Ctrl+Shift+D | Abrir un segundo editor al lado |
| F9 | Poner o quitar un punto de interrupción |
| F5 / F10 / F11 | Con el juego parado: continuar, línea siguiente, entrar en la función |
| Ctrl+W / Ctrl+Shift+T | Cerrar / reabrir pestaña |

- **JSON:** cada carpeta tiene su propio esquema. En una entidad solo aparecen componentes de entidad, en un controlador de animación solo sus propiedades, y lo mismo con ítems, bloques, biomas, features, partículas, sonidos y los demás tipos. Los identificadores salen de tu addon y de vanilla.
- **Formulario:** el botón **Formulario** abre al lado del código los datos del archivo como campos. **Añadir** busca entre lo que ese sitio admite, con su explicación (en inglés, viene de los esquemas). Si un campo nombra otro archivo, **Abrir** te lleva a él y **Crear** lo hace si falta. Todo pasa por el código: se deshace con Ctrl+Z y respeta tus comentarios. Si el código tiene un error, el formulario espera a que lo corrijas.
- **Relaciones:** clic derecho en un archivo › **Relaciones** enseña qué usa, quién lo usa y qué dejaría de funcionar sin él. Pulsa una tarjeta para seguir el hilo. Desde ahí se cambia el identificador en todo el addon; los mundos ya creados conservan el nombre antiguo. En una criatura, **Revisar la criatura** comprueba que su modelo, texturas, animaciones, sonidos, botín, nombre y comportamiento existen y encajan. En biomas, features y edificios, **Revisar la generación del mundo** busca referencias rotas y piezas que el juego no generaría sin avisar.
- **Actualizar de versión:** pulsa la versión de `@minecraft/server`, abajo a la derecha, y **Asistente para actualizar**. Marca las partes que quieras, mira los cambios y aplica. Lo que no se puede cambiar solo queda en la lista de la izquierda. En versiones anteriores del juego el addon dejará de cargar.
- **Molang y comandos:** se completan dentro de los JSON, en `.mcfunction` y en `runCommand`.
- **Scripts:** usan la versión de `@minecraft/server` que pide tu manifest. Añaden solos los `import`, traen plantillas (escribe `mc-`) y pueden revisar los tipos también en JavaScript.
- **TypeScript:** al guardar un `.ts` se crea su `.js` al lado. Nunca se reemplaza un `.js` que no haya creado el programa, y si el addon tiene `tsconfig.json` se respeta su propio sistema.
- **Problemas:** revisa de una vez todos los JSON y scripts, también los cerrados. Avisa de módulos sin declarar en el manifest, archivos que faltan y scripts que nadie importa.
- **Historial:** el botón del reloj compara un archivo con sus versiones anteriores y las recupera.
- **Cambios recientes:** el botón de la flecha, arriba, enseña los cambios que tocaron varios archivos: reemplazar en todo, crear o renombrar, el asistente, Claude y los complementos. **Deshacer** los devuelve todos de una vez, y **Rehacer** los repite. Si editaste después alguno de esos archivos, ese no se toca y te lo dice. Lo que Claude hace en un mismo encargo sale en una sola línea, con **Deshacer el encargo**.
- **Cierre de golpe:** lo que no habías guardado se conserva aparte cada pocos segundos. Al volver a abrir el proyecto puedes recuperarlo o descartarlo.
- **Colores de los avisos:**
  - **Rojo:** está mal escrito y el juego no podrá leerlo.
  - **Amarillo:** se lee, pero hay algo que el juego no conoce o que falta en tu addon.
  - **Azul:** es orientativo. El programa no puede saberlo seguro; por ejemplo, el recurso puede venir de otro pack.
- Sin los datos de Minecraft solo se ven los errores de escritura. El programa lo dice y te deja descargarlos.

## Programar con bloques

Sirve para hacer scripts sin saber programar. Abre un script y pulsa **Bloques**, o crea uno en **Nuevo archivo › Programar con bloques**.

1. Elige una **receta** para empezar, o arrastra un bloque desde la izquierda.
2. Empieza por un **evento**: «Cuando un jugador aparece», «Cuando muere una entidad»…
3. Mete dentro lo que quieres que pase.
4. Pulsa la **flecha** de un valor para ver todo lo que se puede poner ahí: jugadores, objetos de tu addon, números al azar, cuentas…
5. Guarda. Si sale «El juego todavía no lo usa», pulsa el botón de al lado y el programa lo conecta.

- **Son tu código.** Cada bloque es una parte del script. **Código** lo enseña, y lo que cambies en un lado aparece en el otro. Tus notas y tu forma de escribir se conservan.
- **Todo el lenguaje:** variables, condiciones, repeticiones, funciones, clases, listas, esperas, tipos de TypeScript y archivos que usan otros. Lo poco frecuente aparece como un trozo de código que se cambia ahí mismo.
- **Todo Minecraft** busca entre los eventos y funciones de la versión de la API que pide tu manifest. Hacen falta los datos de Minecraft.
- **Mi addon** reúne tus funciones y las que comparten tus otros scripts.
- **Con el ratón:** arrastra para mover, con Ctrl para copiar. Entre dos bloques sale un **+**. El clic derecho abre las opciones.
- **Con el teclado:** flechas para moverte, Ctrl+C, X, V y D, Alt+flecha para subir o bajar, Ctrl+/ para apagar un bloque sin borrarlo, Supr y Ctrl+Z.
- **A la derecha** están la explicación del bloque elegido, su tipo, sus avisos, una nota y la ayuda oficial, que está en inglés.

Si un cambio dejara el código sin sentido, no se aplica y te dice por qué. Los mensajes de error de escritura de TypeScript están en inglés. El programa nunca ejecuta tu script: para verlo funcionar hay que entrar al juego.

## Juego: registro y depurador

- **Registro:** muestra en directo los errores que escribe Minecraft y te lleva al archivo y la línea. Actívalo en el juego: Ajustes › Creador › «Registro de contenido».
- **Depurador:** detiene tus scripts en la línea que marques y enseña el valor de las variables. Pulsa «Empezar a depurar» y escribe en el chat el comando que aparece. Funciona con Minecraft y con un servidor dedicado en este mismo equipo.

Si el juego no consigue conectarse, Windows le está impidiendo hablar con programas del propio equipo. El panel enlaza la guía de Microsoft; el programa no cambia ese permiso por ti.

## Visores

- **Entidades, attachables, modelos y animaciones:** modelo con textura, animaciones y controladores. Puedes cambiar los valores de las consultas (`query.*`) para probar transiciones.
- **Escena:** luz de día, atardecer, noche o cueva, jugador para comparar tamaños, caja de colisión y asientos, tinte, daño, y los sonidos y partículas que lanza la animación. Los materiales transparentes, brillantes o aditivos se ven como tales, también los de tus archivos `.material`.
- **Controladores de animación:** diagrama de estados que se edita arrastrando, con revisión de fallos y simulación.
- **Bloques:** geometría, materiales, permutaciones y estados.
- **Estructuras:** colocar, borrar, cambiar, copiar, rellenar una zona, reemplazar todos los bloques de un tipo, cambiar el tamaño y ver por capas. Se conservan entidades, cofres y demás datos que no toques.
  - **Seleccionar** (tecla 7): marca dos esquinas. Con Mayús añades más cajas. Los conos estiran una cara y el rombo mueve la caja.
  - **Copiar y pegar:** Ctrl+C, Ctrl+X y Ctrl+V, también entre dos estructuras. Antes de colocarlo se mueve con el ratón o las flechas; R lo gira y M lo refleja.
  - **Operaciones:** formas, paredes, cambiar de material, vaciar, suavizar, agua, túneles, cuevas, agrandar salas y repartir adornos. «Vista previa» lo enseña y tú decides si se queda.
  - **Pincel** (tecla 8): pinta, añade, quita o suaviza arrastrando. Un trazo se deshace de una vez.
  - **Mirar** (tecla 1) y clic en un cofre, cartel, generador, bóveda, jigsaw o bloque de comandos abre su formulario.
  - **¿Cabe una criatura?** pinta en verde dónde cabe y puede salir, y en rojo dónde se queda encerrada.
  - **Armar edificio jigsaw** une todas las piezas para verlas antes de entrar en el juego. Minecraft hará otro reparto y contará el terreno.
- **Construcciones de Java:** en «Nuevo archivo», «Construcción de Java» convierte un `.nbt`, `.schem` o `.litematic` y te dice qué bloques no existen en Bedrock.
- **Texturas:** PNG y TGA con lápiz, borrador, relleno, línea, rectángulo, cuentagotas y cambio de tamaño. Los JPG solo se pueden ver.

Los bloques vanilla con modelo especial (camas, carteles, estandartes, cabezas) se muestran simplificados.

## Asistente de IA

El panel **Asistente** recibe encargos escritos, desde «cambia la vida de este mob» hasta «crea un jefe con modelo, textura, animaciones y botín». Puedes añadir varias imágenes de referencia, indicar qué vista es cada una y describir lo que quieres.

El programa no incluye ninguna IA; hay que elegir una en sus ajustes:

- **Gratis en tu equipo:** Ollama o LM Studio. No envían nada fuera. Necesitan un equipo potente y sus resultados suelen ser más flojos en encargos complejos.
- **Con tu propia clave:** Claude, OpenAI, Gemini, OpenRouter u otro servidor compatible. El uso lo cobra cada proveedor, que recibe tu encargo, las imágenes y los archivos que la IA consulta.

Trabaja con un plan a la vista, consulta la documentación de Bedrock en vez de inventar, crea o cambia archivos, valida, mira el modelo ya dibujado y corrige. Para comparar con una referencia necesita una IA que entienda imágenes. Pide permiso antes de escribir, puedes detenerlo en cualquier momento y **Deshacer** revierte todo el encargo.

La calidad depende de la IA elegida. Revisa siempre el resultado en el juego.

## Taller 3D

El panel **Modelos 3D** crea entidades, bloques e ítems a partir de una base, copia los de Minecraft e importa `.bbmodel` o `.geo.json`. Cada modelo se abre con cuatro modos:

- **Modelar:** cubos y huesos, mover, tamaño, girar, pivote, simetría, formas complejas (cilindros, esferas, conos, pirámides…), UV por caja o por cara e imágenes de referencia. Elige varias piezas para alinearlas o repartirlas y une vértices con X.
- **Pintar:** directamente sobre el modelo o sobre la textura, con simetría, degradados y materiales. La rejilla enseña cada píxel, también sobre las piezas, y lo que ningún cubo usa sale oscurecido. Con **Zona** (M) solo se pinta dentro; Ctrl+C la copia y el **Sello** (T) la pega. `[` y `]` cambian el tamaño del pincel.
  - **Lazo** (O) y **Varita** (W) eligen a mano alzada y por color. Mayús suma, Alt resta, y +1 / −1 amplían o reducen.
  - **Ajustar color** y **Cambiar la paleta** enseñan el resultado antes de aplicarlo. Elige si cambian la zona, las piezas, la capa o toda la textura.
  - **Capas:** modo de mezcla, candado para no pintar en lo transparente y grupos (botón de la carpeta).
  - **Varias texturas:** pulsa el círculo junto a cada una para verla encima. En **Vista → Como en el juego** se ven con sus materiales; también de noche.
  - **Nueva variante** copia la textura y la da de alta en la entidad.
  - **Brillo y relieve (PBR)** crea los mapas para Vibrant Visuals. La vista del editor es aproximada.
  - En **Modelar**, bajo la textura: **Mover el dibujo con la pieza**, **Buscar sitio** y **Limpiar**.
- **Animar:** línea de tiempo, claves, curvas de aceleración, Molang, movimientos listos (reposo, andar, volar, atacar…), sonidos y partículas. Arrastra la punta de una pata o un brazo y los demás huesos se doblan solos, usa papel cebolla, reproduce varias animaciones a la vez y guarda el resultado como GIF.
  - **Curvas:** arrastra los puntos en tiempo y valor. Con la transición **Bézier** aparecen tiradores; al lado se ve cuánto se separa el resultado de la curva.
  - **Elegir claves:** arrastra un recuadro. El asa de la regla las estira o encoge; con clic derecho se invierten o se ajustan a fotogramas.
  - **Posturas:** copia, pega, pega en espejo o guarda en la biblioteca. Los huesos que se mueven con una expresión no se tocan.
  - **Sujetar pies y manos:** deja quieta la punta, clávala en el suelo o evita que se hunda. **Guía** decide hacia dónde se dobla la rodilla o el codo.
  - **Marcador** (M) y **Tramo** (Mayús y arrastrar en la regla) para repetir solo una parte.
  - **Sonido y partículas:** suenan y salen al reproducir; arrástralos para cambiar su momento.
  - **Opciones de animación → Traer de otro modelo:** copia una animación y elige qué hueso hace de cada uno.
- **Mostrar:** cómo se ve un bloque en la mano, el suelo, un marco y el inventario. Si el modelo lo usa un objeto o una armadura, sale puesto en el jugador (abajo).

### Colocar un objeto en la mano

Abre el modelo del objeto y elige **Mostrar**. Hace falta que tenga su attachable y los datos de Minecraft descargados.

1. Elige **Tercera persona** o **Primera persona** y dónde va: mano principal, mano secundaria o la parte del cuerpo si es una armadura.
2. Mueve, gira o cambia de tamaño con las flechas, o escribe los números.
3. Guarda. El cambio va a la animación de esa vista. Si no había, se crea y se enlaza sola.

Las dos manos suelen compartir postura. **Separar la mano secundaria** le da la suya, en espejo. El brazo lo mueve el jugador de Minecraft: aquí solo se mueve el objeto. En **Animación del jugador** eliges una tuya y la ves con su barra de tiempo. Si la punta de un objeto largo queda detrás del jugador, sale un aviso. La postura de cubrirse o de tensar el arco solo sale en el juego con el escudo y el arco originales.

### Ayudas para modelar

- **Medidas con cuentas:** `16/3`, `(4+2)*1,5`, `*2` o `+=1` sobre el valor que hay.
- **Cortar cubo** (K): en un punto o en partes iguales. El dibujo no se mueve.
- **Cambiar nombres en lote** (menú Más): enseña cada cambio antes de aceptarlo y cambia también las animaciones. Los controladores de renderizado se avisan, no se tocan.
- **Candado y color** en la lista de piezas. Lo bloqueado no se elige ni se edita. En «Color de cada pieza» el modelo se ve con esos colores.
- **Grupos:** guarda qué piezas están elegidas y vuelve a elegirlas de un clic.
- **Cuatro vistas** (5): trabaja la que está bajo el ratón. En el menú Vista puedes guardar cámaras y enseñar límites y localizadores.
- **Imágenes de referencia:** varias, cada una en su vista.
- **Avisos:** arriba a la izquierda. Al pulsar uno se eligen las piezas que lo causan.
- **Dibujos con grosor:** una textura con un píxel de grosor dentro de un hueso. Las mallas libres (`poly_mesh`) se ven pero no se ofrecen: Minecraft las tiene como experimentales.
- **Crear icono** (menú Más): dibuja el icono del objeto en diagonal, con los tonos de los iconos de tu addon. Es un punto de partida para retocarlo.
- **Repartir sobre una esfera** (menú Más): repite la pieza elegida mirando hacia fuera. Con 12, 42, 92 o 162 piezas encajan los hexágonos.
- **Sección redonda:** en Forma, para anillos y espirales. Usa cuatro cubos por tramo.
- **Desde una imagen:** en Modelos 3D crea un objeto completo; en el menú Más lo añade al modelo abierto y copia su dibujo debajo de la textura.

Grupos, candados, colores, cámaras y referencias se guardan solos en la carpeta `funis_work/` del RP. No se exportan con el addon.

Un `.bbmodel` se trae y se exporta con sus grupos, UV, texturas y animaciones. Antes de exportar se dice lo que ese formato no guarda.

### Ocultar piezas

Para pintar o cambiar lo que está detrás de otra cosa. Funciona en los cuatro modos y no cambia el modelo: **lo oculto se guarda y se exporta igual**.

- **El ojo** junto a cada hueso y cada cubo lo oculta o lo muestra. Un hueso arrastra todo lo que lleva dentro; el ojo a medias dice que dentro hay algo oculto.
- **Arrastra** sobre los ojos para hacerlo con varios. **Alt + clic** lo hace con todo lo no elegido.
- **Ver solo lo elegido:** tecla **I** al modelar y **J** al pintar y al animar, donde la I ya hacía otra cosa. Púlsala otra vez para volver.
- **Mostrar todo:** el aviso sobre el modelo dice cuántas piezas hay ocultas; haz clic en él.
- Lo oculto no se puede elegir ni pintar en la vista 3D. Ctrl + Z también deshace ocultar.
- Se recuerda para cada modelo. Al exportar a Blockbench, lo oculto se abre oculto; al traer un `.bbmodel`, también.

### Colocar la textura (UV)

- **Qué se ve:** **Caras** (solo las elegidas), **Piezas** (las elegidas) o **Todas** (el modelo entero, con lo demás atenuado). Haz clic en una UV para elegir su pieza; si hay varias debajo, vuelve a hacer clic para pasar a la siguiente.
- **Todas a la vez:** **Ctrl + A** las elige. Se mueven, se escalan por las esquinas, giran 90° o se reflejan juntas, conservando la distancia entre ellas. Las flechas mueven 1 píxel, y 8 con Mayús. **Alt + arrastrar** las mueve desde cualquier sitio.
- Con **Mover el dibujo con la pieza** el modelo se ve exactamente igual después. Si el dibujo fuera a tapar el de otra pieza, pregunta antes.
- Las piezas con **UV de caja** se mueven, pero no se escalan ni giran: su forma sale del tamaño del cubo.
- **Avisos:** en rojo lo que sale de la textura y en naranja lo que pisa otra pieza. Compartir dibujo a propósito es normal; ese aviso se puede quitar en cada modelo.
- **Varias caras:** haz clic en una y Mayús + clic en las demás, o arrastra desde un hueco vacío para rodearlas. Se mueven y cambian de tamaño juntas. Para colocarlas por separado, la pieza tiene que usar **UV por cara**.
- **Tamaño del UV:** cambia las medidas que usa el modelo. **Compensar UV** deja el dibujo en su sitio, **Compensar UV y escala** además agranda o encoge las piezas, y **Mantener UV** no toca los números.

### Capas

En **Capas**, pulsa **Añadir capa** para pintar encima sin tocar lo de abajo. Cada capa se puede ocultar, mover, duplicar, unir o hacer más transparente. El PNG se guarda ya mezclado, porque es lo que lee el juego.

Las capas viven en `data/capas`, no en el addon. Si abres la textura en otro equipo o la cambias con otro programa, verás solo la imagen mezclada.

### Bloques animados

1. Abre una textura cuadrada de `textures/blocks`.
2. En **Bloque animado**, elige cuántos fotogramas y pulsa **Crear fotogramas**.
3. Cambia el dibujo de cada uno.
4. Elige la duración y pulsa **Animar en el juego**. Si varios bloques usan la textura, elige también el bloque.

Exporta a GLB, OBJ, `.bbmodel` y PNG. Solo trabaja con modelos de cubos, que son los que admite Bedrock; las mallas de Blockbench no se pueden importar. Si el modelo tiene algo que un `.bbmodel` no guarda, te lo dice antes de exportar.

Un modelo de más de 10.000 cubos no se dibuja: se abre como texto.

## Interfaces

El panel **Interfaces** diseña menús, tiendas, diálogos, formularios y HUD sin programar.

1. **Nueva** enseña las plantillas. Las de **formularios oficiales** son lo recomendado para menús, tiendas, misiones, clases, viajes o ajustes. Las de **diseño libre** sirven para HUD, barras de jefe o un aspecto propio. Elige la más parecida y ponle título.
2. Arrastra elementos desde la izquierda (panel, texto, botón, imagen, barra) y colócalos. Se alinean solos; con Alt se mueven libres.
3. Selecciona un botón y di **qué hace al pulsarlo**: cerrar, abrir otra interfaz, ejecutar un comando, comprar o vender, mostrar un HUD o avisar a tu script.
4. Sin nada seleccionado, a la derecha eliges **cómo se abre**: al usar un objeto, al tocar una criatura o un bloque.
5. **Guardar** crea todo lo que necesita el juego: la interfaz, sus texturas y el script. **Probar** enseña cómo responde antes de entrar al juego.

- **¿Cuándo se puede usar?** Pide nivel, dinero, un objeto, una etiqueta, una misión y más. Escribe el motivo que verá quien no llegue, o haz que no salga. «Bloqueado» enseña cómo lo ve.
- **Lista larga:** escribe las filas, o usa los jugadores, las misiones del addon o tu script. Si no caben, salen páginas, búsqueda y categorías.
- **Contenedor:** en el diseño libre, arrastra piezas dentro y se colocan solas, con desplazamiento si hace falta.
- **Pantallas:** mira la interfaz en teléfono, tableta o consola. «Zona segura» marca lo que puede quedar tapado y «Textos largos» descubre lo que no cabría en otro idioma.
- **Varios idiomas:** un texto que empieza por `%`, como `%tienda.titulo`, sale en el idioma de cada jugador. Escríbelo en los archivos de `texts/`.
- **JSON UI que ya tienes:** abre el archivo de la carpeta `ui/` y pulsa **Diseño**. La vista es aproximada: lo que hereda del propio juego se enseña como una caja.
- **Datos que cambian:** en un texto puedes poner el nombre del jugador, su vida, su nivel, su posición o los puntos de un marcador.
- **Imagen de guía:** pone una imagen medio transparente encima para calcarla. No se guarda en el addon.
- **Con el asistente:** describe la interfaz o añade una imagen y la IA la diseña, la mira ya dibujada y la corrige.
- **En el juego:** con el addon y los trucos activados, escribe `/scriptevent prefijo:interfaz`. El comando exacto aparece en «Para probarla en el juego».
- **Desde tus scripts:** `import { ui } from "./funis_ui.js"` y `ui.open(player, "mi_tienda")`.

El diseño se guarda en `funis_ui`, dentro del resource pack. Los archivos generados (`ui/fui_…`, `textures/ui/fui_…` y `scripts/funis_ui.js`) se vuelven a crear al guardar, así que no los edites a mano. Si ya tenías `server_form.json` o `hud_screen.json`, solo se les añade lo necesario.

Usa el JSON UI de Minecraft, que Mojang está sustituyendo poco a poco: una versión futura del juego podría cambiar cómo se ve. Pruébala siempre en el juego. En los formularios, el aspecto de los campos lo pone Minecraft.

## Exportar

**Exportar** prepara el addon para compartirlo o probarlo:

- Un `.mcaddon` con todo, un `.mcpack` por pack, o instalado en un mundo o en un servidor dedicado.
- **Desarrollo** lo deja como está. **Producción** une los scripts y quita los comentarios.
- Antes de darlo por bueno, vuelve a abrir el paquete y lo compara. Si algo está roto, lo explica y no crea nada.
- Para instalar en un mundo, sal antes de él. Se guarda una copia entera en `data/mundos` y se conservan las 5 últimas.

**Crear pruebas automáticas** hace otro pack que comprueba dentro del juego que tus criaturas, objetos y bloques existen. Usa GameTest, que es una API beta.

## Versiones (Git)

El panel **Versiones** guarda fotos de todo el addon. Es opcional y necesita Git, un programa gratuito.

1. Pulsa **Empezar a guardar versiones**.
2. Elige los archivos, escribe qué cambiaste y guarda.
3. Para recuperar una, ábrela y pulsa **Volver a esta versión**. Lo que tenías pasa antes al historial.

Las ramas sirven para probar una idea aparte. Si dos ramas chocan al unirlas, no se toca nada. El programa no usa internet para esto.

## Extras (complementos)

El panel **Extras** instala complementos `.js` o crea uno de ejemplo para empezar. Están apagados hasta que aceptas los permisos que piden (leer o modificar el proyecto) y se apagan solos si su archivo cambia. Los de Blockbench no son compatibles.

## Partículas

El panel **Partículas** muestra las de tu addon y las de Minecraft. **Nueva** crea una a partir de un preajuste (fuego, humo, chispas, magia, explosión, nieve, lluvia…) con su propia textura. Las de Minecraft son de solo lectura: **Copiar a mi addon** crea una copia que puedes editar.

Al abrir una partícula se reproduce en 3D junto a un panel con pestañas y un buscador. El botón **?** explica cada pestaña. Cada cambio se escribe en el JSON sin tocar el resto y se puede deshacer. **Código** muestra el JSON al lado. Pasa el ratón por un campo para ver qué hace y su valor por defecto; al escribir salen sugerencias de Molang y se avisa si algo no existe.

- **Fácil:** haz el efecto con botones y deslizadores: forma, cuántas salen, cómo pesan y qué dibujo llevan. También puedes empezar de un ejemplo. Después se afina en las otras pestañas.
- **Textura:** pinta el dibujo ahí mismo y míralo cambiar en la vista. Para capas y más herramientas, ábrelo a pantalla completa.
- **Emisor:** los botones sobre la vista mueven la salida, giran la dirección y cambian el tamaño de la forma. Si un valor es una fórmula, se cambia en el panel.
- **Curvas:** arrastra los puntos; doble clic añade uno. En `bezier_chain` también se arrastra la pendiente.
- **Color:** doble clic en la barra añade un color; arrastrarlo hacia abajo lo quita.
- **Eventos:** cada uno hace todos sus pasos o uno al azar, según su peso. En la **línea de tiempo**, bajo la vista, se ponen en un segundo concreto, se arrastran y se prueban.
- **Rendimiento:** cuántas hay a la vez y cuánta pantalla cubren, con avisos para móviles. Los límites son orientativos.

### Entender qué pasa

Debajo de la vista están:

- **Tiempo:** arrastra para ir atrás o adelante en la misma tirada, o avanza un fotograma.
- **Gráfica:** pulsa un campo con una fórmula y verás cuánto vale de verdad con el tiempo.
- **Orden de cálculo** y **Variables:** cuándo se calcula cada cosa, quién pone cada variable y quién la lee. Desde ahí se cambia su nombre en todo el efecto.
- **Una partícula:** pulsa una en la vista para seguir sus valores.
- **Avisos:** fallos frecuentes, como partículas sin vida o una variable que nadie pone.

**Cómo se lanza** imita el juego: unida a una criatura, el efecto en bucle se repite; con `/particle` o un script, da una vuelta y termina.

El botón de la cámara copia o guarda una foto, y graba un GIF o un vídeo.

### La textura de la partícula

En la pestaña **Textura**, pulsa **Crear textura** (o **Crear otra textura**). También puedes abrirla con el botón de imagen, junto a **Nueva**.

- **Dibujar:** 17 formas, dos colores, borde difuminado, irregularidad, giro y acabado suave o de píxeles. **Otra variación** cambia el dibujo sin tocar tus ajustes.
- **Animación:** crece, se encoge, gira, se desvanece, se deshace, parpadea o se mueve por dentro. Se guarda como una tira de fotogramas y la partícula queda configurada para reproducirla.
- **Por capas:** combina formas, ruido y máscaras, o parte de un preajuste. Arrastra el dibujo para mover la capa elegida, y elige una de las ocho variaciones. **En bucle, sin salto** enlaza el último fotograma con el primero.
- **Mi imagen:** PNG, JPG, WebP o TGA de tu equipo. Si es una hoja con varios fotogramas, indica columnas y filas. Puedes reducirla y quitarle el fondo. El original no cambia.
- **Crear y pintar a mano** la abre después en el editor de texturas, que enseña la animación mientras pintas.

Lo que dejes en blanco toma el color del apartado **Color** de la partícula.

### Vista previa

- **Valores de prueba:** variables y consultas que en el juego da un script, una animación o la entidad.
- **Guías:** bloque y jugador de referencia, recorridos, flechas de velocidad y hacia dónde mira cada partícula. También puedes guardar cámaras y hacer que la cámara se mueva.
- **Vista:** velocidad, suelo, bloques con los que choca, luz, altura y movimiento del emisor. También se une a una criatura animada, en su localizador, y se añaden otros efectos, cada uno con su momento, su altura y cada cuánto se repite. **Fondo de bloque** enseña si se distingue delante de una pared. No cambian el archivo.

**Brillo y metal**, en la pestaña Textura, es para Vibrant Visuals. Aquí no se ve el resultado.

La vista es una aproximación: la luz se calcula con el nivel que elijas y los materiales propios se muestran como transparentes. La orientación en un localizador no se ha comprobado en el juego. Comprueba el resultado final en el juego.

## Librerías

El botón **Librerías** muestra las versiones instaladas y descarga las nuevas: API de scripts, esquemas, componentes, Molang, comandos y packs vanilla. Se obtienen de Mojang (`bedrock-samples`), Microsoft (paquetes `@minecraft`) y los esquemas abiertos de Blockception. Se sustituyen solo cuando la descarga termina y se comprueba; si algo falla se conservan las anteriores. Todo funciona también sin internet.

## Conexión con Claude

El botón **Claude** enciende o apaga la conexión. Está apagada de fábrica.

1. Enciéndela y pulsa **Copiar comando**.
2. Ejecuta el comando una vez en una terminal con Claude Code.

Encendida, Claude puede leer, buscar, validar y abrir archivos del proyecto abierto. Para que también pueda modificarlos hay que marcar **Permitir que Claude edite archivos**. Dispone de las mismas herramientas que el asistente, incluidos modelos, texturas, animaciones y comparación con referencias. Si además lo permites en los ajustes del asistente, puede encargarle tareas. El comando incluye tu clave: no lo compartas. **Cambiar clave** invalida la anterior.

Qué puede hacer, además de modelos, texturas y animaciones:

- **Estructuras:** leer, construir, girar, unir y fotografiar archivos `.mcstructure`, y comprobar que una criatura cabe.
- **Archivos:** mover, copiar, buscar dónde se usa algo, cambiar un identificador en todo el addon y editar o crear muchos archivos a la vez. Si algo falla, no se guarda nada. Todo lo que escribe se puede **probar sin guardar**, y un dato que no existe se rechaza.
- **Volver atrás:** historial de cada archivo y versiones de Git. Volver a una versión de Git siempre te pregunta en la ventana.
- **Ver:** objetos en primera y tercera persona, criaturas con sus capas y animaciones activas, partículas en varios momentos y un efecto completo con el jugador al lado.
- **Programar:** añadir sistemas de juego, consultar qué campos admite un archivo, ver qué usa y quién usa algo, y actualizar el addon de versión.
- **Revisar:** criaturas completas, scripts, generación de mundo, probabilidades del botín y registro del juego.

Permisos aparte, apagados al principio:

- **Permitir enviar archivos a la papelera de Windows.** Nunca se borra nada del todo.
- **Imágenes de referencia.** Elige una carpeta; solo se ven las imágenes de esa carpeta.
- **Servidor de pruebas.** Descarga tú el servidor dedicado de minecraft.net, elige su carpeta y acepta la EULA. El programa trabaja en una copia, con un mundo nuevo que borra al terminar, y solo cierra el servidor que él abrió. Mide si una criatura aparece, si llega a un jugador simulado, el daño y los errores de carga. El jugador simulado también puede coger, mirar, usar y golpear paso a paso. Windows puede preguntar si permites que el servidor use la red: para las pruebas no hace falta.

**Hacer copia completa del proyecto** guarda un .zip con todo el addon en `data/copias`, fuera de la carpeta de Minecraft. Se conservan las 10 últimas.

## Seguridad

- La interfaz está aislada: no tiene acceso a Node ni a internet, y solo puede pedir una lista cerrada de operaciones.
- Los archivos se leen y escriben únicamente dentro de los packs detectados. Se bloquean rutas con `..`, absolutas y enlaces que salgan del pack.
- Las descargas usan HTTPS hacia una lista fija de sitios. Los paquetes de npm se comprueban con su firma sha512 y los ZIP con rutas peligrosas se rechazan.
- El Molang de las vistas previas se interpreta con un lector propio; nunca se ejecuta código de un addon.
- Las claves de IA se guardan cifradas con tu cuenta de Windows y nunca llegan a la interfaz. Solo se usan para hablar con el proveedor elegido.
- Los complementos se ejecutan aislados: sin internet, sin acceso a tus archivos fuera del proyecto y solo con los permisos que aceptaste.
- La conexión con Claude solo escucha en `127.0.0.1`, exige una clave aleatoria y limita las llamadas a 600 por minuto y 16 a la vez.
- El depurador solo usa `127.0.0.1`, solo mientras lo enciendes, y el registro del juego únicamente se lee.
- El `.exe` tiene desactivadas las opciones de depuración y comprueba que su contenido no se haya modificado.

## Copias de seguridad

Antes de cambiar un archivo se guarda su versión anterior en `data\backups`, como mucho una cada 3 minutos por archivo. Se conservan 14 días y se recuperan desde «Historial de versiones». Lo que eliminas va a la papelera de Windows.

Si el programa o el equipo se cierran de golpe, al volver a abrir el proyecto te ofrece recuperar lo que no habías guardado.

## Si el programa falla

Pulsa la versión, arriba, y abre **Registro de errores**. Ahí están los fallos del propio programa, sin tus rutas, nombres ni claves. Se quedan en tu equipo: si quieres avisar de uno, pulsa **Copiar** y pégalo donde quieras. **Vaciar** los borra.

Los archivos JSON de más de 10 MB no se abren en el editor, porque pararían la ventana.

## Compilar desde el código

```powershell
npm install
npm run libs
npm run build
npm run package
```

`npm start` abre la versión de desarrollo y `npm test` ejecuta las pruebas.
