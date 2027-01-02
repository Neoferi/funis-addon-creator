# Componentes y datos de otros autores

Todo lo que Funis Addon Creator usa y no es propio, con su licencia. Las licencias se han leído en cada paquete instalado y en cada repositorio el 28 de diciembre de 2026.

Al compilar, `scripts/licenses.js` reúne el texto de las licencias de lo que va dentro y lo deja en `LICENCIAS.txt`, junto al programa. La compilación falla si se incluye un paquete que no está aquí, y `test/licenses.test.js` falla si se añade una dependencia sin apuntarla.

## Dentro del programa

| Paquete | Para qué | Licencia |
|---|---|---|
| `electron` | Ventana y acceso al sistema | MIT; Chromium y Node con las suyas |
| `monaco-editor` | Editor de código. Incluye TypeScript, `marked` y los iconos Codicon, con sus avisos | MIT |
| `three` | Vistas 3D | MIT |
| `fflate` | Comprime y descomprime las estructuras de Minecraft 26.60. Viene dentro de `three`, no es una dependencia nueva | MIT |
| `esbuild` | Une los scripts del addon del usuario | MIT |
| `@anthropic-ai/sdk` | Asistente con clave propia | Apache-2.0 y MIT |
| `acorn` | Lee JavaScript para las acciones y las revisiones | MIT |
| `jsonc-parser` | JSON con comentarios | MIT |
| `vscode-json-languageservice` | Ayudas y avisos en los JSON | MIT |
| `vscode-languageserver-textdocument` | Lo usa el anterior | MIT |
| `vscode-languageserver-types` | Lo usa el anterior | MIT |
| `vscode-uri` | Lo usa el anterior | MIT |
| `@vscode/l10n` | Lo usa el anterior | MIT |
| `dompurify` | Limpia el HTML de las ayudas de Monaco. Se usa la versión de npm, más nueva que la de Monaco | MPL-2.0 o Apache-2.0; se elige Apache-2.0 |
| `@opentelemetry/api` | Lo usa el SDK de Anthropic. No envía nada | Apache-2.0 |
| `standardwebhooks` | Lo usa el SDK de Anthropic | MIT |
| `fast-sha256` | Lo usa el anterior | Unlicense |
| `@stablelib/base64` | Lo usa el anterior | MIT |

## Solo para compilar y probar

No se reparten.

| Paquete | Para qué | Licencia |
|---|---|---|
| `@electron/packager` | Crea la carpeta del programa | BSD-2-Clause |
| `@electron/fuses` | Cierra las puertas de depuración de Electron | MIT |
| `playwright-core` | Pruebas de ventana | Apache-2.0 |

## Datos que se descargan en el equipo del usuario

No van en el instalador ni en el repositorio. El programa los baja de su fuente la primera vez.

| Datos | Fuente | Licencia |
|---|---|---|
| Tipos de la API de scripts y datos vanilla | npm, `@minecraft/*` | MIT |
| Historia de la API de scripts (`src/shared/apihistory.js`) | Sacada de los tipos de `@minecraft/server` y `@minecraft/server-ui` publicados en npm: solo nombres y versiones | MIT |
| Esquemas oficiales | npm, `@minecraft/bedrock-schemas` | MIT |
| Esquemas de validación | GitHub, `Blockception/Minecraft-bedrock-json-schemas` | BSD-3-Clause |
| Modelos, texturas, animaciones, Molang y documentación del juego | GitHub, `Mojang/bedrock-samples` | © Mojang AB. Sujeto a la EULA de Minecraft: no se puede redistribuir |
| Servidor dedicado de Bedrock | minecraft.net. Lo descarga el usuario y acepta él la EULA | EULA de Minecraft |

## Usados para comparar

No van en el programa. Solo se guardan los números de la comparación, en `test/datos/wintersky.json`.

| Qué | Para qué | Licencia |
|---|---|---|
| `JannisX11/wintersky` | Comparar posición, tamaño, color y vida de las partículas (`scripts/wintersky.mjs`). Se ejecuta aparte y no se ha copiado su código | MIT |
| `microsoft/minecraft-samples` | Sus 34 partículas se compararon una vez con Wintersky. No se incluyen | MIT |

## Solo observados

De estos programas se ha mirado cómo se comportan. No se ha copiado ni traducido código, texto ni iconos.

| Programa | Licencia | Motivo |
|---|---|---|
| Blockbench | GPL-3.0 | Su código obligaría a publicar este programa con GPL |
| Snowstorm | GPL-3.0 | Igual |
| bridge. | GPL-3.0 | Igual |
| Oxygen (oxygen.hydrogen.exposed) | Sin comprobar | Se trata como los anteriores: no se ha mirado ni usado su código |
| Amulet | Todos los derechos reservados | No da permiso de uso |

El formato `.bbmodel` se lee y se escribe con código propio, hecho a partir de archivos de ejemplo.

## Reglas para añadir algo

1. MIT, BSD, ISC, Apache-2.0, BlueOak y Unlicense se pueden usar conservando el aviso.
2. GPL, AGPL y LGPL no entran en el programa.
3. Un repositorio sin licencia no da permiso para usar su código.
4. Antes de añadir una dependencia se explica por qué hace falta, qué licencia tiene y cuánto pesa, y se apunta aquí.
