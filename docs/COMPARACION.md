# Comparación con Blockbench, Snowstorm y Amulet

Fecha: 28 de diciembre de 2026.

**Cómo se ha hecho.** Lo nuestro sale de las pruebas del programa. Lo suyo, de sus páginas oficiales leídas ese día (enlaces al final). **No se han instalado ni medido lado a lado.** Cuando sus páginas no dicen algo, se pone «no consta»: no significa que no lo tengan.

- **Más aquí**: para hacer un addon de Bedrock, este programa ofrece algo que sus páginas no describen.
- **Parecido**: los dos lo hacen; no se ha medido cuál lo hace mejor.
- **Menos aquí**: el otro programa hace más.
- **Fuera**: no es lo que este programa pretende.

## Blockbench (modelos, texturas y animación)

| Tema | Resultado | Detalle |
| --- | --- | --- |
| Modelos de cubos de Bedrock | Parecido | Los dos crean, giran, reflejan y reparten el UV |
| Mallas de polígonos | **Menos aquí** | Blockbench tiene herramientas de malla. Aquí solo cubos, que es lo que admiten las criaturas de Bedrock |
| Formatos de Java, OptiFine, GeckoLib | Fuera | Blockbench los crea. Aquí se exporta a GLB, OBJ, `.bbmodel` y PNG |
| Pintar sobre el modelo y en 2D | Parecido | Los dos lo hacen. Aquí hay además capas, máscaras y mapas de brillo; en las páginas leídas, no consta |
| Animación con claves y gráficas | Parecido | Aquí hay además cinemática inversa, pies fijos y controladores de animación; en las páginas leídas, no consta |
| Partículas y sonidos en la animación | Parecido | Los dos los ponen en la línea de tiempo |
| Complementos | **Menos aquí** | Blockbench tiene una tienda dentro del programa. Aquí hay complementos propios, sin tienda, y los suyos no sirven |
| Versión web | **Menos aquí** | Blockbench funciona en el navegador. Este programa es solo para Windows |
| Años de uso y comunidad | **Menos aquí** | Blockbench la usan estudios profesionales. Este programa es nuevo |
| Comportamiento, scripts, botín, textos y exportar el addon | Más aquí | Blockbench es un editor de modelos |

## Snowstorm (partículas)

| Tema | Resultado | Detalle |
| --- | --- | --- |
| Ritmo, forma, movimiento, tamaño, color, fotogramas | Parecido | Los dos, con vista en vivo |
| Preajustes para empezar | Parecido | Los dos |
| Curvas, eventos y choques | Parecido | Aquí se editan y se ven; en las páginas leídas no consta, aunque son parte del formato |
| Crear la textura de la partícula | Más aquí | Por capas, animada y sin salto. En Snowstorm se carga una imagen ya hecha |
| Verla unida a una criatura animada, con choque y luz | Más aquí | No consta en las páginas leídas |
| Funcionar en el navegador y en VS Code | **Menos aquí** | Snowstorm está en los dos |
| Que la vista sea igual que en el juego | Sin comprobar | Falta comparar con capturas de Minecraft, en ordenador y en móvil |

## Amulet (mundos)

| Tema | Resultado | Detalle |
| --- | --- | --- |
| Abrir y editar mundos enteros | Fuera | Es lo principal de Amulet. Aquí no se hace por el riesgo de dañar mundos (`ESTUDIO-MUNDOS.md`) |
| Convertir mundos entre Java y Bedrock | Fuera | Amulet convierte cualquier mundo que pueda abrir |
| Convertir una construcción de Java a `.mcstructure` | **Menos aquí** | Se convierte y se dice lo que no tiene equivalente. Amulet lleva años y admite más versiones |
| Editar un `.mcstructure` sin abrir un mundo | Más aquí | Pinceles, formas, sustituir, cofres, generadores y entidades, con vista 3D |
| Versión 2 y compresión de `.mcstructure` (26.50 y 26.60) | Parecido | Los dos las leen. Aquí, probado con archivos hechos según la especificación; falta uno sacado del juego |
| Edificios jigsaw y reglas de generación | Más aquí | Se arman, se dibujan y se revisan. No consta en las páginas leídas |
| Operaciones propias | **Menos aquí** | En Amulet se escriben en Python con acceso a todo el mundo |
| Precio | — | Amulet es de pago, con una última versión gratuita. Este programa es gratuito |

## Conclusión

Para **hacer un addon de Bedrock entero** en un solo sitio, este programa cubre pasos que los otros tres no pretenden cubrir. Como **modelador general**, Blockbench hace más. Para **mundos**, hace falta Amulet. No se afirma que nada de aquí sea superior: haría falta usar los cuatro con el mismo encargo y comparar el resultado dentro de Minecraft.

## Lo que falta para poder decir más

1. Abrir en Blockbench un `.bbmodel` exportado desde aquí y comparar giros y animaciones.
2. Poner la misma partícula en Snowstorm, aquí y en el juego, y comparar capturas.
3. Pasar la misma construcción de Java por Amulet y por aquí, y comparar escaleras, puertas y redstone.

## Fuentes

- Blockbench: [página principal](https://www.blockbench.net/), [formatos](https://blockbench.net/wiki/blockbench/formats/), [repositorio](https://github.com/JannisX11/blockbench) (GPL-3.0)
- Snowstorm: [guía de Microsoft](https://learn.microsoft.com/en-us/minecraft/creator/documents/snowstormoverview?view=minecraft-bedrock-stable), [repositorio](https://github.com/JannisX11/snowstorm) (GPL-3.0), [extensión](https://marketplace.visualstudio.com/items?itemName=JannisX11.snowstorm)
- Amulet: [página principal](https://www.amuletmc.com/), [versiones](https://github.com/Amulet-Team/Amulet-Map-Editor/releases)
- Formato `.mcstructure`: [Bedrock Wiki](https://wiki.bedrock.dev/nbt/mcstructure)

De estos programas solo se han mirado sus funciones. No se ha copiado código, textos ni iconos.
