# Todo lo que puedes hacer con Funis Addon Creator

[English](FEATURES.en.md) · [Volver a la portada](../README.md) · [Manual](MANUAL.md)

**Nuevo** marca lo que llegó con la versión 1.7.0.

- [Proyectos](#proyectos)
- [Crear contenido](#crear-contenido)
- [Modelos 3D](#modelos-3d)
- [Texturas](#texturas)
- [Animaciones](#animaciones)
- [Partículas](#partículas)
- [Interfaces](#interfaces)
- [Código](#código)
- [Revisar y probar](#revisar-y-probar)
- [Exportar](#exportar)
- [Guardar y volver atrás](#guardar-y-volver-atrás)
- [Inteligencia artificial](#inteligencia-artificial)
- [Extras y actualizaciones](#extras-y-actualizaciones)
- [Lo que no hace](#lo-que-no-hace)

## Proyectos

- Crear un addon desde cero, con sus dos packs ya unidos, icono, prefijo y versión del juego.
- Abrir los addons que ya tienes en Minecraft. El programa los encuentra solo.
- Añadir skins, plantilla de mundo y experimentos.
- Organizar archivos: copiar, mover, duplicar, cambiar nombres y arrastrar desde Windows.
- Ver dónde se usa un archivo antes de tocarlo.
- Encontrar archivos que nadie usa y los que están repetidos.

## Crear contenido

| Qué | Opciones |
| --- | --- |
| Criaturas | En blanco, humanoide o copia de una de Minecraft |
| Objetos | En blanco, con modelo 3D, armadura, herramientas, espada, comida y arrojadizo |
| Bloques | En blanco, con modelo propio y mineral que sale bajo tierra |
| Mundo | Biomas, generación de plantas y estructuras, niebla, dimensiones |
| Lo demás | Recetas, botín, diálogos, cámaras, sonidos, comandos y scripts |

Antes de crear nada verás la lista de archivos. Nunca se sobrescribe uno tuyo.

## Modelos 3D

![Farol del addon de ejemplo en el editor](img/ejemplo-farol.png)

- Empezar con una base (dragón, humanoide, cuadrúpedo…), con un modelo de Minecraft o con un cubo.
- Traer modelos `.bbmodel`, con sus texturas y animaciones, y `.geo.json`.
- Mover, girar, cambiar de tamaño, alinear, repartir y hacer simetría.
- Añadir cilindros, esferas, conos y otras formas hechas con cubos.
- Usar varias imágenes de referencia de fondo, una por cada lado.
- Ver cuatro vistas a la vez, bloquear, colorear y agrupar piezas.
- Cortar cubos, cambiar nombres en lote y escribir cuentas en las medidas.
- Convertir una imagen en un modelo con grosor.
- Colocar un objeto o una armadura sobre el jugador, en primera y tercera persona, moviéndolo con flechas.
- Ver al momento caras que parpadean, piezas sueltas y otros fallos.
- Colocar cómo se ve un bloque en la mano, en el suelo o en un marco.
- Exportar a GLB, OBJ, `.bbmodel` y PNG.

## Texturas

- Pintar sobre el modelo o sobre la imagen, con simetría, degradados y materiales.
- Ver la rejilla de cada píxel en la textura y en el modelo.
- Pintar solo dentro de una zona, copiarla y usarla como sello.
- Elegir a mano alzada o por color, y sumar o restar zonas. **Nuevo**
- Ajustar tono, brillo, contraste y curvas de una zona, una capa o toda la textura. **Nuevo**
- Guardar una paleta propia, importarla, exportarla, crearla y cambiar una por otra en todo el modelo. **Nuevo**
- Ver varias texturas a la vez, con brillo y transparencia, y crear variantes de una criatura. **Nuevo**
- Crear mapas de metal, brillo y relieve para Vibrant Visuals. **Nuevo**
- Mover el dibujo junto con la pieza y buscar sitio para piezas nuevas. **Nuevo**
- Repartir la textura entre las piezas automáticamente.
- Pintar por capas, con su opacidad, modos de mezcla y grupos, y ocultarlas o unirlas cuando quieras. **Nuevo**
- Ocultar piezas y huesos con un ojo para llegar a lo que tapan, o ver solo lo elegido. **Nuevo**
- Ver las UV de todas las piezas y moverlas, girarlas, reflejarlas o escalarlas juntas sin que cambie el dibujo. **Nuevo**
- Aviso de caras que salen de la textura o pisan otra pieza. **Nuevo**
- Elegir varias caras a la vez en el UV y moverlas o cambiarles el tamaño juntas. **Nuevo**
- Cambiar el tamaño del UV y decidir si el dibujo se queda en su sitio, si también crecen las piezas o si no se ajusta nada. **Nuevo**
- Animar la textura de un bloque dentro del juego. **Nuevo**

## Animaciones

- Línea de tiempo con claves, curvas y Molang.
- Movimientos listos: reposo, andar, volar, atacar y más.
- Arrastrar una pata o un brazo y que el resto se doble solo.
- Añadir sonidos y partículas en un momento de la animación, ver la onda del sonido y arrastrarlos.
- Dibujar las curvas arrastrando puntos y tiradores. **Nuevo**
- Copiar posturas, pegarlas en espejo y guardarlas en una biblioteca. **Nuevo**
- Dejar los pies quietos en el suelo. **Nuevo**
- Traer una animación hecha para otro modelo. **Nuevo**
- Poner marcadores y repetir solo un tramo. **Nuevo**
- Dibujar cuándo cambia de una animación a otra, y simularlo.
- Guardar el resultado como GIF.
- Ver un objeto en la mano del jugador, o una criatura en llamas. **Nuevo**

## Partículas

- Hacer un efecto con botones y deslizadores, sin fórmulas. **Nuevo**
- Crear fuego, humo, chispas, magia, explosiones, nieve o lluvia desde un preajuste.
- Copiar una de Minecraft y cambiarla.
- Ver el efecto en movimiento mientras cambias ritmo, forma, tamaño y colores.
- Mover, girar y cambiar el tamaño del emisor con el ratón. **Nuevo**
- Arrastrar los puntos de las curvas y los colores del degradado. **Nuevo**
- Lanzar otros efectos y sonidos desde una línea de tiempo. **Nuevo**
- Verlo unido a una criatura, chocando con bloques y con poca luz. **Nuevo**
- Saber si irá bien en un móvil. **Nuevo**
- Pintar la textura al lado del efecto. **Nuevo**
- Ir atrás y adelante en el tiempo, y ver en una gráfica cuánto vale una fórmula. **Nuevo**
- Guardar una foto, un GIF o un vídeo del efecto. **Nuevo**

### Dibujar la textura de una partícula

![Ventana para crear la textura de una partícula](img/texturas-particulas.png)

1. Abre **Partículas** y elige la tuya.
2. En la pestaña **Textura**, pulsa **Crear textura**.
3. Elige una de las 17 formas y sus dos colores.
4. En **Animación** elige si crece, se encoge, gira, se desvanece, se deshace, parpadea o se mueve por dentro.
5. Pulsa **Crear y usar**. Con **Crear y pintar a mano** se abre además en el editor.

### Componer la textura por capas

1. En la misma ventana, abre **Por capas** y elige un preajuste, como fuego, tajo o runa.
2. Añade capas y elige cómo se une cada una: encima, sumando luz, como máscara o recortando.
3. Arrastra sobre el dibujo para mover la capa elegida.
4. Deja marcado **En bucle, sin salto** y elige una de las ocho variaciones.
5. Pulsa **Crear y usar**.

### Usar tu propia imagen

1. En la misma ventana, abre **Mi imagen** y elige un archivo PNG, JPG, WebP o TGA.
2. Si la imagen trae varios fotogramas, indica cuántas columnas y filas tiene. Casi siempre se detectan solas.
3. Si hace falta, reduce el tamaño o quita el fondo.
4. Pulsa **Crear y usar**. Tu imagen original no cambia.

## Interfaces

- Diseñar menús, tiendas, diálogos, formularios, fichas y HUD arrastrando elementos.
- Decir qué hace cada botón: abrir otra, comprar, vender, ejecutar un comando o avisar a tu script.
- Abrirlas con un objeto, una criatura o un bloque.
- Mostrar datos del jugador: nombre, vida, nivel o dinero.
- Probarlas antes de entrar al juego.
- Usar los formularios oficiales de Minecraft, que no dependen del JSON UI.
- Pasar un menú de JSON UI a formularios oficiales.
- Empezar con plantillas completas: tienda grande, misiones, diálogo con ramas, habilidades, clases, bestiario, viajes, ajustes, equipos y administración. **Nuevo**
- Pedir nivel, dinero, un objeto o una misión para usar un botón, y decir por qué está bloqueado. **Nuevo**
- Hacer listas largas con páginas, búsqueda y categorías. **Nuevo**
- Añadir zonas que se desplazan, animaciones y barras de jefe. **Nuevo**
- Ver cómo queda en teléfono, tableta y consola, con textos largos y en otros idiomas. **Nuevo**
- Abrir un JSON UI escrito a mano y cambiarlo viéndolo. **Nuevo**

## Código

### Programar sin escribir código

![Un script hecho con bloques](img/bloques.png)

Abre un script y pulsa **Bloques**. Cada pieza se lee como una frase y se arrastra a su sitio. Por debajo es JavaScript o TypeScript normal, así que puedes cambiar entre bloques y código cuando quieras. **Nuevo**

### Escribir código

- Sugerencias en JSON, Molang, comandos, JavaScript y TypeScript, con los nombres de tu addon.
- Ir a donde se define algo y cambiar un nombre en todos los scripts.
- Añadir sistemas completos: jefes con fases, misiones, economía, habilidades, armas, mascotas, oleadas y mazmorras. **Nuevo**
- Rellenar criaturas, objetos, recetas, botín y más con un formulario, sin escribir JSON. **Nuevo**
- Ver qué usa cada cosa, quién la usa y qué se rompe si la borras. **Nuevo**
- Actualizar un addon a otra versión de Minecraft por partes, viendo antes los cambios. **Nuevo**
- Dar formato al guardar y ver en rojo lo mal escrito y en amarillo lo que falta o el juego no conoce. **Nuevo**
- Convertir TypeScript a JavaScript al guardar.
- Cambiar la versión de la API de scripts sin tocar el manifest a mano.
- Consultar la documentación dentro del programa.
- Al crear tu primer script, el manifest se prepara solo. **Nuevo**

## Revisar y probar

- **Problemas** revisa todo el addon y te lleva a cada error.
- Avisa de funciones de scripts que ya no existen o que tu versión aún no tiene. **Nuevo**
- Avisa de scripts lentos, tablas de botín en círculo y componentes más nuevos que tu versión.
- Avisa de variables Molang que el juego no da al generar el mundo. **Nuevo**
- Avisa de componentes que no existen y propone el nombre parecido. **Nuevo**
- Un registro de los fallos del programa, sin datos tuyos, para copiarlo si quieres avisar. **Nuevo**
- **Juego** muestra los errores de Minecraft mientras juegas.
- El depurador para un script en la línea que marques y enseña sus valores.
- Crear un pack con pruebas automáticas para el juego.
- [Lista para probar un addon en Minecraft](PROBAR-EN-EL-JUEGO.md).

## Exportar

![Ventana de exportar](img/exportar.png)

- Un archivo `.mcaddon` para compartir, o un `.mcpack` por pack.
- Instalarlo en un mundo o en un servidor. Antes se guarda una copia del mundo.
- **Desarrollo** lo deja como está. **Producción** une los scripts y ocupa menos.
- El archivo se vuelve a abrir y se comprueba antes de darlo por bueno.

## Guardar y volver atrás

- Deshacer y rehacer en todos los editores.
- Deshacer de una vez un cambio de muchos archivos, o un encargo entero de Claude. **Nuevo**
- Revisar una criatura completa o toda la generación del mundo. **Nuevo**
- El botón del reloj guarda versiones de cada archivo durante 14 días.
- Lo que eliminas va a la papelera de Windows.
- Recuperar lo que no habías guardado si el programa se cierra de golpe.
- Guardar fotos de todo el addon con Git y probar ideas en ramas.

## Inteligencia artificial

Es opcional y está apagada hasta que la configuras.

- Pedir cambios con tus palabras o con una imagen de referencia.
- Usar una IA gratis en tu equipo (Ollama, LM Studio) o la tuya con su clave.
- Ver el plan, dar permiso antes de cada cambio y deshacer el encargo entero.
- Conectar Claude Code al proyecto abierto.
- Leer, construir y revisar estructuras `.mcstructure`, traer construcciones de Java y armar edificios jigsaw.
- Cambiar un identificador en todo el addon, editar muchos archivos a la vez y volver a versiones anteriores.
- Ver objetos en la mano, criaturas y partículas como en el juego.
- Ver un efecto completo, con varias partículas y el jugador al lado. **Nuevo**
- Probar cualquier cambio sin guardarlo. **Nuevo**
- Crear varios archivos juntos: o entran todos o ninguno. **Nuevo**
- Revisar criaturas, scripts, generación de mundo y botín.
- Probar el addon en un servidor dedicado, si lo permites, con un jugador que coge, usa y golpea por pasos.
- Hacer una copia completa del proyecto.

## Extras y actualizaciones

- Seguir una guía que te acompaña a hacer tu primer addon, y consultar la ayuda con F1.
- Cambiar el tamaño del texto, el contraste y casi todos los atajos.
- Instalar complementos, que piden permiso y funcionan aislados.
- Usar el programa en seis idiomas.
- Trabajar sin internet después de la primera descarga.
- Actualizar con un clic y volver a la versión anterior si algo falla.
- Instalador opcional, además del ZIP.

## Lo que no hace

- No crea addons para Minecraft Java.
- No funciona en el móvil, aunque los addons que haces sí.
- No admite mallas de Blockbench: Bedrock usa modelos de cubos.
- Las vistas previas son una aproximación. Prueba siempre en el juego.
- No publica en el Marketplace.

## Un ejemplo completo

[Luciérnagas](../ejemplos/luciernagas/README.md) es un addon hecho con el programa: criatura, objetos, bloques, partículas, misiones y scripts. Puedes jugarlo o abrirlo para ver cómo está hecho.
