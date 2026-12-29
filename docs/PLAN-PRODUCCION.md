# Plan: Funis Addon Creator a producción

Escrito el 28/12/2026 leyendo el código de la rama `herramientas-claude` (1.7.0 más las herramientas de Claude). Aprobado por el usuario: se hacen todas las fases en el orden A, F, B, D, C, E, H, G y J, cada una en su rama y sin subir nada.

✅ existe · 🟡 a medias · ❌ falta. «Falta» significa que no aparece en el código. Rutas dentro de `src/` salvo que se indique.

## Tabla de estado

### A · Estabilidad

| Punto | Estado | Prueba o hueco |
| --- | --- | --- |
| Ida y vuelta de estructuras | ✅ | `shared/nbt.js`. 546 estructuras idénticas byte a byte |
| Ida y vuelta de partículas y JSON | ✅ | `test/roundtrip.test.js`: todos los archivos vanilla, sin diferencias |
| Ida y vuelta de geometría | ✅ | `shared/jsonpatch.js` escribe solo lo que cambia y conserva los comentarios |
| Ida y vuelta de animación | ✅ | `shared/anim.js`, `renderer/timeline.js`: las 144 animaciones vanilla, sin tocar otras claves |
| Deshacer en cada editor | ✅ | Código, modelo, textura, estructura, partícula e interfaz |
| Deshacer cambios de varios archivos | ✅ | `main/changes.js`, `renderer/recent.js`, `test/ui/deshacer.mjs`: 50 archivos idénticos en 1,1 s |
| Cierre brusco | ✅ | `main/drafts.js`, `test/ui/recuperacion.mjs` |
| Archivo ocupado o cambiado por otro programa | ✅ | `main/packs.js`, `renderer/workspace.js` |
| Disco lleno | ✅ | `test/disk.test.js`: disco lleno, archivo ocupado y corte a mitad |
| JSON roto, PNG cortado, NBT truncado | ✅ | `shared/image.js`, `shared/nbt.js`: error claro en menos de 20 ms |
| Límites de tamaño | ✅ | 10 MB por JSON y 10.000 cubos por modelo. `test/ui/enormes.mjs` |
| Referencia de 10.000 archivos y modelos de 300 a 1.000 cubos | ✅ | Medido antes y después de la fase A. Números en `PLAN-TECNICO.md` |
| Sesión de 2 horas | 🟡 | `test/ui/sesion.mjs` está hecha y probada un minuto. Las 2 horas quedan aplazadas, a petición del usuario (28/12/2026) |
| Seguridad de Electron | ✅ | `test/security.test.js` y `test/ui/seguridad.mjs`: los 20 puntos de la lista oficial |
| Seguridad de la conexión con Claude | ✅ | `main/claude.js`: solo este equipo, clave, Host, Origin, versión y máximo de llamadas. `test/security.test.js` |
| Falsas alarmas | ✅ | `test/validator.test.js`: 4.051 archivos oficiales sin avisos y 48 casos malos detectados |
| Registro de errores para copiar | ✅ | `main/errorlog.js`, `shared/scrub.js` |

### B · Modelado

| Punto | Estado | Prueba o hueco |
| --- | --- | --- |
| Colocar objetos en la mano moviéndolos | ✅ | `renderer/handpose.js`, `shared/holdpose.js`. Primera y tercera persona, las dos manos. `test/ui/enmano.mjs` |
| Casco, armadura y escudo puestos | ✅ | Igual que en la mano; el escudo tiene su postura de cubrirse |
| Mallas de textura | ✅ | Se dibujan y se editan. Las libres (`poly_mesh`) son experimentales en Bedrock: solo se ven |
| Límites visibles, localizadores y `binding` | ✅ | `renderer/modeler.js`, `shared/geo.js` |
| Cortar un cubo | ✅ | `cut` en `shared/geotools.js` |
| Reemplazar nombres en lote, grupos de selección | ✅ | `rename_all` cambia también las animaciones; grupos en `shared/workfile.js` |
| Ocultar piezas | ✅ | `renderer/modeler.js` |
| Bloquear y colorear piezas | ✅ | `renderer/modelwork.js` |
| Espacios global, hueso y local; mover solo el pivote | ✅ | `renderer/modeler.js` |
| Escribir medidas con operaciones | ✅ | `shared/calc.js` |
| Cuatro vistas a la vez y cámaras guardadas | ✅ | `renderer/quadview.js` |
| Imágenes de referencia | ✅ | Varias por vista, guardadas con el modelo y fuera del addon exportado |
| Avisos en vivo | ✅ | `inspect` en `shared/geotools.js`: parpadeo, UV vacío, medidas, unión, densidad y piezas sueltas |
| `.bbmodel` de ida y vuelta | ✅ | `shared/bbmodel.js` y `bbanim.js`: grupos, UV, texturas y animaciones, con aviso de lo que se pierde. Falta abrirlo en el Blockbench real |
| Imagen a modelo con grosor | ✅ | `extrude` en `shared/geotools.js` |

### C · Texturas

| Punto | Estado | Prueba o hueco |
| --- | --- | --- |
| Varias texturas sobre un modelo, emisivas y transparentes; variantes | ✅ | `renderer/modeltex.js`, `shared/variants.js`; `test/ui/texturas.mjs` |
| Tono, saturación, brillo, contraste, curvas, invertir y limitar a paleta | ✅ | `renderer/texadjust.js`, `shared/texedit.js`; `test/texedit.test.js` |
| Zona rectangular, copiar y sello | ✅ | `renderer/modelpaint.js` |
| Selección libre, varita, sumar, restar, ampliar y reducir | ✅ | `renderer/pixsel.js` |
| Capas y opacidad | ✅ | `renderer/layers.js`, `shared/layers.js` |
| Modos de mezcla y grupos de capas | ✅ | `shared/layers.js`, `renderer/layers.js` |
| Bloqueo de transparencia | ✅ | `lock` en `renderer/modelpaint.js` |
| Paletas: importar, exportar, ordenar, crear y sustituir | ✅ | `renderer/palette.js` |
| Mover el UV llevándose el dibujo, plantilla para piezas nuevas | ✅ | `carry`, `placePieces` y `templateOn` en `shared/texedit.js` |
| Ver y limpiar las zonas sin uso | ✅ | `unusedMask`; mira todos los modelos que usan la textura |
| Capas portátiles | ✅ | `funis_work/texturas/*.capas` |
| PBR (MER, normales, alturas y `texture_set`) | ✅ | Vista aproximada en `renderer/modeltex.js`; `src/main/tooltex.js`. Sentido de las normales sin comprobar en el juego |

### D · Animación

| Punto | Estado | Prueba o hueco |
| --- | --- | --- |
| Arrastrar puntos en la gráfica | ✅ | `renderer/graph.js`, `test/ui/animar.mjs` |
| Lineal, suave, salto y preparadas | ✅ | `shared/anim.js` |
| Bézier con error visible | ✅ | `shared/beziers.js`; tiradores en `funis_work/` |
| Elegir claves por zona, mover y copiar | ✅ | `renderer/timeline.js`. La comparación decía que faltaba |
| Escalar o invertir solo las claves elegidas | ✅ | `scale_keys`, `reverse_keys`, `snap_keys` en `shared/animedit.js` |
| Reflejar un hueso | ✅ | `mirror` en `shared/anim.js` |
| Copiar poses, biblioteca, otro esqueleto | ✅ | `renderer/animside.js`, `shared/retarget.js` |
| Cinemática inversa que se guarda en claves | ✅ | `shared/ik.js`, con punto de guía |
| Pies fijos al suelo | ✅ | `pin` y `ground` en `shared/animedit.js` |
| Sonidos, partículas y comandos | ✅ | `renderer/animfx.js`, con la onda del sonido |
| Marcadores y repetir un tramo | ✅ | `renderer/timeline.js` |
| Rastro de movimiento y papel cebolla | ✅ | `renderer/animtools.js` |
| Optimizar claves | ✅ | `optimize`: diferencia máxima medida |
| Vista previa con controladores, propiedades y variables | ✅ | `renderer/preview.js`, `renderer/controller.js` |

### E · Partículas

| Punto | Estado | Prueba o hueco |
| --- | --- | --- |
| Componentes | ✅ | Los 29 de la referencia, con ayuda y valor por defecto: `docs/PARTICULAS.md` |
| No borrar lo desconocido | ✅ | `renderer/particlepanel.js`, «Otros componentes» |
| Tiradores 3D para el emisor | ✅ | `renderer/particlerig.js`; `test/ui/particulas.mjs` |
| Curvas y degradados | ✅ | `renderer/particlecurve.js`, `shared/partcurve.js` |
| Molang con sugerencias y errores en cada campo | ✅ | `renderer/molfield.js`, `shared/molanghints.js` |
| Eventos con secuencia, azar, sonido y subefectos | ✅ | `renderer/particleevents.js`, con línea de tiempo |
| Unida a una criatura | ✅ | `renderer/particlescene.js`. La orientación en el localizador, sin comprobar en el juego |
| Varios efectos a la vez | ✅ | `renderer/particlescene.js` |
| Choque con bloques y luz del entorno | ✅ | `shared/partscene.js`. La luz es aproximada |
| Texturas por capas y máscaras | ✅ | `shared/fxtex.js`, `renderer/fxlayers.js`: 9 preajustes |
| Bucle sin salto | ✅ | `seam` en `shared/fxtex.js`; probado en los 9 preajustes |
| Coste y avisos para móviles | ✅ | `shared/particlecost.js`. Límites propios: no hay cifras oficiales |
| Igualdad con Wintersky | ✅ | `scripts/wintersky.mjs`, `test/datos/wintersky.json`: 8 efectos propios en cada prueba, y 34 ejemplos de Microsoft comparados una vez. Faltan las capturas del juego |

### F · Estructuras

| Punto | Estado | Prueba o hueco |
| --- | --- | --- |
| Editor visual | ✅ | Varias cajas con tiradores, copiar y pegar entre archivos con vista previa, deshacer por trazo, una sola capa. `test/ui/estructuras.mjs` |
| Girar y reflejar con estados, datos y entidades | ✅ | También al pegar. Las 1.882 estructuras de la copia vuelven a quedar iguales al deshacer |
| Formas, túneles, cuevas, salas, esparcir, paletas | ✅ | Misma lógica en la ventana y en Claude (`shared/structedit.js`). Pinceles, suavizar, agua, vaciar y cambio de material |
| Editar cofres, vaults, generadores y entidades | ✅ | `renderer/structforms.js`, con el NBT avanzado aparte |
| Importar `.nbt`, `.schem` y `.litematic` | ✅ | `shared/structimport.js`, con informe. **Falta verlo en el juego**: orientación de repetidores, pistones, campanas y parecidos |
| Montar un edificio jigsaw completo | ✅ | `shared/jigsaw.js`. Sin terreno ni procesadores; el reparto por semilla no es el de Minecraft |
| Ver si un mob cabe y puede salir | ✅ | `shared/structview.js`, en la ventana con las casillas pintadas |
| Mundos enteros | Descartado | Decisión del usuario el 29/12/2026. Estudio en `docs/ESTUDIO-MUNDOS.md` |

### G · Interfaces

| Punto | Estado | Prueba o hueco |
| --- | --- | --- |
| Formularios oficiales nuevos y anteriores | ✅ | `shared/uiforms.js`: elige según el manifest y ofrece primero los paneles en vivo. `test/forms.test.js` |
| Datos en vivo; ocultar o desactivar | ✅ | Datos, condiciones y listas. `test/menus.test.js` |
| Cierre, `UserBusy` y doble apertura | ✅ | `shared/uiscript.js`, con pruebas |
| Desconexión con el menú abierto | ✅ | `test/menus.test.js` |
| El servidor vuelve a comprobar | ✅ | Dinero, permisos y requisitos, al pulsar |
| Condiciones y motivo del bloqueo | ✅ | `shared/uineed.js`: 10 tipos |
| Páginas, búsqueda y categorías | ✅ | En los formularios nuevos y en los clásicos |
| Plantillas completas | ✅ | Las 10 pedidas, jugadas enteras en el juego simulado |
| Paneles apilados, scroll, grid, animaciones, barras de jefe | ✅ | `shared/ui.js`. Falta verlo en el juego |
| Importar JSON UI existente | ✅ | `shared/jsonui.js` y `renderer/jsonuiview.js`. Vista aproximada |
| Vista en varias pantallas | ✅ | Cinco pantallas, zona segura, textos largos, idiomas y mando |

### H · Programación y addons

| Punto | Estado | Prueba o hueco |
| --- | --- | --- |
| TypeScript, o JavaScript con tipos | ✅ | `renderer/code.js`, `shared/scripts.js` |
| No subir de versión sin permiso | ✅ | `shared/apiversion.js` |
| Plantillas de sistemas (jefes, misiones, economía…) | ✅ | `plantillas/`, `shared/systems.js`, `test/systems.test.js`. Probadas con un juego simulado, no en Minecraft |
| Análisis de scripts | ✅ | `shared/perf.js`, `shared/apicheck.js`, `test/apicheck.test.js` |
| Asistente para subir de versión | ✅ | `shared/upgrade.js`, `test/upgrade.test.js`, `test/ui/programar.mjs` |
| Formularios enlazados para el contenido | ✅ | `renderer/jsonform.js`, `shared/formschema.js`, `test/form.test.js`, `test/ui/formulario.mjs` |
| Vista de relaciones | ✅ | `renderer/relationsui.js`, `test/relations.test.js` |
| GameTest | ✅ | `shared/gametest.js`, sin probar en el juego |
| Servidor desechable | ✅ | `main/bds.js`, probado con el servidor dedicado 1.26.71 |

### I · Claude y asistente

| Punto | Estado | Prueba o hueco |
| --- | --- | --- |
| Una herramienta por función visual | ✅ | Tabla en `docs/VENTANA-Y-CLAUDE.md`. Lo importante que faltaba está hecho; el resto es a propósito |
| `dry_run`, todo o nada, respuestas cortas | ✅ | `main/toolfiles.js`, `main/toolstruct.js` |
| Deshacer el encargo entero | ✅ | `main/changes.js`, `test/changes.test.js`, `test/ui/deshacer.mjs` |
| Fotos de comprobación | ✅ | `main/toollook.js` |
| Antes y después | ✅ | `compare` en ocho herramientas, `test/ui/guias.mjs` |
| Guías con ejemplos probados | ✅ | `test/guides.test.js` y `test/ui/guias.mjs` los ejecutan todos |
| Respuestas cortas y por páginas | ✅ | Tope de 48.000 letras en `main/toolkit.js`, `test/tools.test.js` |

### J · Producción

| Punto | Estado | Prueba o hueco |
| --- | --- | --- |
| Teclado y foco visible | ✅ | `test/ui/accesible.mjs`: contraste de 4,5 o más en todo, 7 con «Más contraste», y foco siempre a la vista |
| Tamaño de texto y atajos configurables | ✅ | `shared/shortcuts.js`, `renderer/prefs.js`: de 80 a 175 % y unos 70 atajos, con aviso de choques |
| Ayuda dentro del programa y proyecto guiado | ✅ | `shared/help.js`, `shared/firstaddon.js`, `test/ui/guia.mjs` |
| Seis idiomas | 🟡 | Interfaz completa. El editor de código en portugués, a medias; sin revisar por nativos |
| Actualizar y volver atrás | ✅ | `test/ui/versiones.mjs`, con los programas reales 1.6.0 y 1.7.0 |
| Dependencias y licencias | ✅ | `docs/TERCEROS.md`, `test/licenses.test.js`. El programa lleva `LICENCIAS.txt` |
| Vulnerabilidades | ✅ | `npm audit`: 0 el 28/12/2026 |
| Publicación en borrador | 🟡 | `release.yml`, sin ejecutar: hace falta permiso para subir |
| Tres addons completos | 🟡 | `test/ui/tres-addons.mjs`: hechos solo con el programa, revisados, jugados en un Minecraft simulado y cargados sin errores en un servidor 1.26.71. Falta el juego |
| Comparación con otros programas | ✅ | `docs/COMPARACION.md`, sobre páginas oficiales. Sin medir lado a lado |

## Riesgos principales

1. **Tamaño del encargo.** Son diez fases. Si se empiezan varias a la vez, ninguna queda estable.
2. **Perder datos al guardar.** Hay casos reales en animación y `.bbmodel`. Va antes que cualquier función nueva.
3. **Lo que solo se ve en Minecraft.** Mano, partículas, formularios y piezas jigsaw. Necesito tus capturas y permiso para un servidor.
4. **Dos lógicas distintas.** Si la ventana de estructuras se hace aparte de lo que usa Claude, darán resultados distintos. Debe usar `structops.js`.
5. **Licencias.** Blockbench, Snowstorm y bridge son GPL, y Amulet es de pago: solo se observa cómo se comportan.
6. **JSON UI y Ore UI.** Lo que se invierta en JSON UI puede dejar de funcionar.
7. **Archivos grandes de código.** `modeler.js`, `timeline.js` y `ui.js` reciben casi todo lo nuevo. Hay que separar piezas al tocarlas.

## Orden recomendado

| Orden | Fase | Motivo |
| --- | --- | --- |
| 1 | A · Estabilidad | Todo lo demás guarda archivos |
| 2 | F · Estructuras, parte visual | La lógica ya existe: mucho resultado con poco riesgo |
| 3 | B · Modelado, empezando por la mano | Es la carencia que más estorba con objetos 3D |
| 4 | D · Animación | Aprovecha la pose de la mano |
| 5 | C · Texturas | Independiente |
| 6 | E · Partículas | Usa las texturas por capas de C |
| 7 | H · Programación | Base de los sistemas |
| 8 | G · Interfaces | Las plantillas necesitan los sistemas de H |
| 9 | J · Producción | Cierre |

I no va aparte: cada fase entrega sus herramientas y guías. `docs/TERCEROS.md` se crea en la fase A.

## Fase A en pasos pequeños

Cada paso es un cambio con su prueba, en la rama `fase-a`.

| Paso | Qué se hace | Se acepta cuando |
| --- | --- | --- |
| A1 | Medir antes de tocar: 10.000 archivos y modelos de 300 y 1.000 cubos | Los números quedan en `PLAN-TECNICO.md` |
| A2 | `docs/TERCEROS.md` con dependencias, licencias y datos descargados | Una prueba falla si se añade una dependencia sin apuntarla |
| A3 | Animación: conservar campos desconocidos, tiempos y claves con salto | Tocar una clave en cada una de las 144 animaciones vanilla no cambia ninguna otra |
| A4 | Geometría: escribir solo lo que cambia | Mover un cubo en los 196 archivos de modelos vanilla deja igual lo demás, con sus comentarios |
| A5 | Prueba de ida y vuelta de partículas, entidades y estructuras | Todos los archivos vanilla instalados y las estructuras de la copia, sin diferencias |
| A6 | `.bbmodel`: corregir los UV que cambian y avisar de lo que se pierde | 124 de 124 modelos con el mismo UV |
| A7 | El giro de estructuras que falla | 268 de 268 iguales tras cuatro giros |
| A8 | Deshacer un cambio de varios archivos en un paso, también lo hecho por Claude | Tras cambiar 50 archivos, «Deshacer» los deja idénticos y respeta los que editaste después |
| A9 | Pruebas de fallo: disco lleno, archivo ocupado y corte a mitad de guardar | El original sigue idéntico en los tres casos |
| A10 | Límites para JSON y modelos enormes | Un JSON de 100 MB da un mensaje y la ventana no se para más de 200 ms |
| A11 | Registro de errores local con botón «Copiar» | No contiene rutas de usuario, nombres ni claves; no envía nada |
| A12 | Lista de seguridad de Electron y de MCP, punto por punto | Una prueba por cada punto que aplique |
| A13 | Validador: más casos buenos y malos | Cero avisos en los ejemplos oficiales; todos los malos detectados |
| A14 | Sesión larga de 2 horas, de noche y sin nadie | La memoria de la segunda hora no supera en más de un 10 % a la primera |
| A15 | Repetir A1 y cerrar | Ningún tiempo peor que antes; `npm test`, ventana y GitHub en verde |

A3, A4 y A6 arreglan pérdidas de datos: van primero después de medir.

### Resultado (28/12/2026)

| Paso | Resultado real |
| --- | --- |
| A1 y A15 | Los tiempos no cambian. La memoria al final sube entre un 1 y un 5 % |
| A2 | Todas las dependencias apuntadas. `npm test` falla si falta una |
| A3 y A4 | Las 144 animaciones y todos los modelos vanilla: solo cambia lo tocado |
| A5 | Más de 2.000 JSON vanilla, sin diferencias |
| A6 | Mismo UV en todos los modelos. Avisa de lo que se pierde |
| A7 | 1.881 de 1.882 estructuras idénticas tras cuatro giros. En la otra, un cráneo pasa de -180° a 180°, que es el mismo ángulo |
| A8 | 50 archivos en 1,7 s. En la copia del addon grande, 194 archivos, y los 8.676 quedan idénticos al deshacer |
| A9 | El original queda intacto en los tres casos |
| A10 | Un JSON de 100 MB da un mensaje y la ventana no se para |
| A11 | Comprobado con rutas, nombres y claves puestos a propósito |
| A12 | Los 20 puntos de Electron y los de MCP, con prueba |
| A13 | 4.051 archivos oficiales sin avisos y 48 de 48 casos malos detectados |
| A14 | **Pendiente**: se hará al acabar todas las fases, a petición del usuario |

## Fase F · Resultado (28/12/2026)

| Qué | Resultado real |
| --- | --- |
| Copia del addon grande | 1.882 de 1.882 estructuras: copiar, vaciar, pegar, girar y deshacer las deja iguales byte a byte. La más lenta, 208 ms |
| Estructura de 1.048.576 bloques | Pincel 13 ms, rellenar todo 357 ms, girar 411 ms, suavizar todo 934 ms, guardar 7 ms |
| Ventana | `test/ui/estructuras.mjs`: ratón, teclado, formularios, jigsaw, construcción de Java y Claude |
| Frente a la fase A, 5.000 archivos | Arranque 0,63 s (0,9), abrir en 3D 0,48 s (0,58), revisar todo 1,9 s (2,4), memoria al final 901 MB (935) |
| Mundos enteros | Sin programar. `docs/ESTUDIO-MUNDOS.md` recomienda no hacerlo |

**Sin comprobar en el juego:** hacia dónde miran repetidores, comparadores, pistones, varas del End, campanas, afiladoras y jigsaws que vienen de Java, los formularios de bóveda y generador de pruebas, y una estructura pegada girada.

## Fase B · Resultado (28/12/2026)

| Qué | Resultado real |
| --- | --- |
| Pruebas | `npm test`: 240 de 240. Las pruebas de ventana pasan todas; nuevas `modelado2` y `enmano` |
| Colocar en la mano | Primera y tercera persona, dos manos y armadura. Probado con tres objetos de la copia del addon grande |
| Avisos en 772 modelos reales | Ningún fallo; 1,9 s en total, el más lento 0,2 s. El parpadeo contaba caras tapadas: de 507 modelos avisados se pasó a 399, y las muestras miradas son ciertas |
| Rendimiento con 5.000 archivos | Igual que en la fase F: revisar todo 1.867 ms, 916 MB al final |
| Error corregido de la 1.7.0 | Un dibujo con grosor en un hueso con pivote se veía fuera de su sitio. Con prueba |

**Sin comprobar en el juego:** las posturas en la mano, sobre todo en primera persona y en la mano secundaria; el sitio de los dibujos con grosor. Tampoco se ha abierto en el Blockbench real un `.bbmodel` exportado: el sentido de giro de las animaciones se basa en su formato.

## Fase D · Resultado (28/12/2026)

| Qué | Resultado real |
| --- | --- |
| Pruebas | `npm test`: 248 de 248. Ventana nueva: `animar`. Batería de ventanas: pasan las 27 |
| Optimizar en 1.658 animaciones reales | Copia del addon grande, en memoria: ningún fallo, 81.362 claves quedan en 68.901 y la mayor diferencia es 0,05, el límite pedido |
| Rendimiento con 5.000 archivos | Igual que en la fase B: revisar todo 1.873 ms, 922 MB al final |
| Error evitado | Pegar una postura borraba las expresiones Molang de los huesos. Ahora se respetan y se dice cuáles. Con prueba |

**Sin comprobar en el juego:** que la curva convertida en claves y los pies clavados se vean igual que en el editor, y que sonidos y partículas lleguen en su momento.

## Fase C · Resultado (28/12/2026)

| Qué | Resultado real |
| --- | --- |
| Pruebas | `npm test`: 257 de 257. Ventana nueva: `texturas`. Batería de ventanas: pasan las 28; `estructuras` falló una vez y pasó las dos siguientes, sola y con carga |
| Texturas del addon grande | Copia, en memoria: 205 entidades y 200 texturas sin errores, la más lenta 0,2 s. 25 texturas tienen zonas pintadas que ningún modelo usa |
| Variantes | Se pueden dar de alta en las 205 entidades sin perder nada de su archivo |
| Rendimiento con 5.000 archivos | Revisar todo 2.385 ms y 922 MB al final. La fase D, medida a la vez, da 2.387 ms: el PC iba más lento que cuando se midieron 1.873 ms |

**Sin comprobar en el juego:** variantes al azar, capas que brillan o son transparentes, y los mapas PBR, sobre todo si el relieve sale hacia fuera. El fallo suelto de `estructuras` no tiene causa conocida: el resumen de pruebas ahora dice qué comprobación falla.

## Fase E · Resultado (28/12/2026)

| Qué | Resultado real |
| --- | --- |
| Pruebas | `npm test`: 268 de 268. Ventana nueva: `particulas`. Batería de ventanas: pasan las 29 |
| Igualdad con Wintersky | Vida, tamaño y color iguales; posición igual con dirección fija. Con direcciones al azar no se puede comparar partícula a partícula |
| Partículas del addon grande | Copia, en memoria: 197 efectos sin fallos, sin componentes desconocidos y sin perder nada al editarlos. Calcular su coste, 1,8 s en total |
| Texturas por capas | Los 9 preajustes se dibujan en 3 a 57 ms y cierran el bucle sin salto |
| Rendimiento con 5.000 archivos | Igual que en la fase C: revisar todo 2.391 ms, 922 MB al final |
| Error corregido | Arrastrar un punto, un color o un evento justo después de guardar se cancelaba. Con prueba |

**Sin comprobar en el juego:** la orientación de un efecto en un localizador, lo menos seguro; la luz, que es aproximada; y los avisos para móviles, cuyos límites son del programa.

## Fase H · Resultado (28/12/2026)

| Qué | Resultado real |
| --- | --- |
| Pruebas | `npm test`: 309 de 309. Ventanas nuevas: `programar` y `formulario`. Batería de ventanas: pasan las 31 |
| Sistemas de juego | Los 10 pasan los tipos oficiales en modo estricto y se juegan enteros en un Minecraft simulado |
| Formularios con el addon grande | Copia, en memoria: 3.773 archivos y 210.201 campos sin fallos. Cambiar un número no toca nada más. El más lento, 0,24 s |
| Análisis con el addon grande | 82 scripts en 0,4 s: 66 tareas repetidas, unas 497 ejecuciones por segundo, 22 en cada tick y 5 eventos escuchados en 6 a 11 sitios |
| Rendimiento con 5.000 archivos | Igual que en la fase E: revisar todo unos 1.980 ms en las dos, medidas seguidas, y 900 a 953 MB al final. La medida nueva es exacta; la antigua redondeaba a medio segundo y no se puede comparar |
| Errores corregidos | Cámaras y piezas jigsaw no se validaban nunca. `check_scripts` contestaba con datos viejos justo después de un cambio. Los dos con prueba |

**Sin comprobar en el juego:** ninguno de los 10 sistemas, y la fuerza de los empujones que convierte el asistente de actualización. Las pruebas con un servidor dedicado de verdad esperan a que el usuario indique su carpeta y acepte la EULA. La ayuda de los campos del formulario está en inglés, porque viene de los esquemas.

## Fase G · Resultado (28/12/2026)

| Qué | Resultado real |
| --- | --- |
| Pruebas | `npm test`: 342 de 342. Ventanas nuevas: `menus` y `jsonui`. Batería de ventanas: pasan las 33 |
| Plantillas | Las 10 pasan los tipos oficiales y se juegan enteras en un Minecraft simulado, con formularios nuevos y clásicos |
| Lo que se ve y lo que se genera | El JSON UI generado coloca cada pieza en la misma caja que el diseñador, en 12 combinaciones de contenedor y alineación |
| JSON UI ajeno | 174 archivos reales de 14 packs: 1.488 pantallas sin fallos y 140 cambios sin tocar nada más. El más lento, 45 ms |
| Addon grande | La copia no tiene JSON UI: no aporta nada a esta prueba |
| Rendimiento con 5.000 archivos | Revisar todo 1.696 ms y 917 MB al final. En la fase H, unos 1.980 ms y 900 a 953 MB |
| Errores corregidos | Barra de jefe que podía no salir nunca; imágenes de los paneles siempre a todo el ancho; el formulario heredaba el estilo de los menús del programa y se salía de la pantalla del teléfono; «Ir a archivo» no veía lo recién creado |

**Sin comprobar en el juego:** iconos e imágenes de los paneles en vivo, textos `%clave`, barra de jefe, zonas que se desplazan, animaciones y bordes que no se estiran. El significado de `imagePackId` no está documentado: si un icono no sale, es lo primero que hay que mirar.

## Fase J · Resultado (28/12/2026)

| Qué | Resultado real |
| --- | --- |
| Pruebas | `npm test`: 353 de 353. Batería de ventanas: pasan las 35. Aparte, primer arranque y cambio de versión, bien |
| Accesibilidad | Contraste medido en paneles, editores y diálogos: 4,5 o más, y 7 o más con «Más contraste». Todo control tiene nombre |
| Actualizar y volver atrás | Desde la 1.6.0 y la 1.7.0 reales: se conservan ajustes, clave, proyecto e historial; una versión rota vuelve sola a la anterior |
| Tres addons completos | Jefe con objetos 3D, misiones con tienda y cripta generada. Creados desde cero con la ventana y las herramientas, sin errores ni advertencias, y exportados |
| Addon grande | Copia de 5.007 archivos: abre en 1,3 s y se revisa sin fallos del programa. Avisó de 3 piezas de más de 64 bloques: dos eran falsas alarmas por el alto (corregido en la rama `cierre`) y la otra sí es demasiado ancha y larga |
| Rendimiento con 5.000 archivos | Medidas alternadas en el mismo momento: fase G, 2.776 y 2.812 ms; fase J, 2.849 y 2.909. RAM final, 916 a 951 MB |
| Vulnerabilidades | `npm audit`: 0 |

**Errores encontrados al hacer los tres addons**, todos corregidos y con prueba:

- Las estructuras guardadas por Minecraft 26.50 o posterior (versión 2, y comprimidas desde la 26.60) no se abrían.
- En un proyecto recién creado, lo primero se creaba con el prefijo «custom» y no con el elegido.
- Una interfaz y un sistema podían registrar el mismo comando sin ningún aviso. Ahora se avisa y las demás interfaces siguen funcionando.
- `check_entity` daba por error animaciones que ya le faltan al propio Minecraft (20 en sus criaturas).
- El armador jigsaw decía «todo cerrado» con una puerta abierta si su conector no tenía pool.
- El bastón y el hacha 3D salían con icono de espada. `edit_ui` ignoraba el título nuevo de una interfaz que ya existía.

**Sin comprobar:** los tres addons en el juego; un `.mcstructure` sacado de Minecraft 26.60 (se ha probado con archivos hechos según la especificación de la Bedrock Wiki, no se pudo leer la nota oficial); `release.yml`; las traducciones, por nativos; la sesión de 2 horas, aplazada.

**¿Está en «producción»?** Todavía no. En un servidor ya funcionan; falta tu Minecraft, en ordenador y en móvil.

## Servidor real (29/12/2026)

Servidor dedicado 1.26.71, en una copia y con mundos desechables. El usuario aceptó la EULA.

| Prueba | Resultado |
| --- | --- |
| Primera carga | El Rey Escarcha y el Eco **no cargaban**: `minecraft:pushable` no existe desde el formato 1.26.10. El programa no avisaba |
| Todas las plantillas, los 10 sistemas y 26 plantillas de interfaz en un solo addon | Antes, 53 errores. Después, aparecen 58 de 58 criaturas; de los 5 avisos que quedaban se quitó la causa (`shared/presets.js`) |
| Versión de cada cambio | 18 formas en 14 versiones de formato, una a una. Resultado en `shared/formats.js` y `test/formats.test.js` |
| Rey Escarcha | Aparece, ataca, cambia de fase, llama ayudantes y deja botín. 50 ms por tick; el peor, 64 |
| Cripta | `/locate` la encuentra en un mundo normal. Salen las cuatro piezas, no queda ningún bloque jigsaw y sigue igual al reiniciar |
| Mazmorra | `/cripta:mazmorra` y `/cripta:salir` funcionan, con criaturas en las salas. 50 ms por tick; el peor, 77 |
| Aldea Viva | Comandos, dinero y misiones se guardan en el jugador. **No se pudo comprobar** que sigan al reiniciar: el jugador simulado es otro en cada arranque |

**Blockbench 5.2.4:** los dos modelos se abren sin avisos. Los vuelve a exportar con los mismos números, y las posturas coinciden salvo una: en bucles con curva suave, Blockbench enlaza el final con el principio y Funis no (menos de 0,4 píxeles). Falta saber cuál hace lo mismo que el juego. Un cubo cambiado en Blockbench llega bien a Funis.
