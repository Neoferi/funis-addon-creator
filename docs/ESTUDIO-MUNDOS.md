# Editar mundos enteros: estudio de riesgos

Estado: **descartado** por decisión del usuario el 29/12/2026. No se programa. El estudio queda como referencia.

## Cómo se guarda un mundo de Bedrock

Los bloques están en la carpeta `db`, una base de datos LevelDB con cambios propios de Mojang (compresión distinta a la normal). Cada trozo de mundo se reparte en varias claves: subtrozos, bloques con datos, entidades, biomas y una marca de versión.

## Riesgos

| Riesgo | Qué puede pasar | Cómo se reduciría |
| --- | --- | --- |
| Mundo abierto en el juego a la vez | Base de datos dañada, mundo que no carga | Comprobar el bloqueo del archivo y no seguir |
| Corte a mitad de escritura | Mundo a medias | Trabajar siempre sobre una copia completa y cambiarla al final |
| Cambio de formato en una versión nueva | Se borran datos que el programa no conoce | Lista cerrada de versiones admitidas; con otra, solo lectura |
| Entidades y contenido en claves aparte | Cofres vacíos o entidades duplicadas | Tratar cada trozo con todas sus claves o no tocarlo |
| Mundos de muchos GB | Horas de copia y disco lleno | Avisar del tamaño y del tiempo antes |
| Módulo nativo para LevelDB | Hay que compilarlo para cada sistema y versión de Electron | Una versión en WebAssembly, más lenta |

## Opciones

1. **No hacerlo (recomendada).** El juego ya pasa trozos de mundo a `.mcstructure` con el bloque de estructura y con `/structure save`. Se editan aquí y se vuelven a colocar con `/structure load`. No hay riesgo para el mundo.
2. **Solo leer.** Ver el mapa y sacar una zona a `.mcstructure`. Riesgo bajo si se lee de una copia. Trabajo medio.
3. **Leer y escribir.** Riesgo alto: un fallo destruye horas de juego, y cada versión de Minecraft obliga a revisarlo.
