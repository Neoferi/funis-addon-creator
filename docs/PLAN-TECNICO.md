# Plan técnico: de 1.5 a uso diario

Escrito el 27/12/2026 a partir del código real y de mediciones, no de estimaciones. ✅ marca lo que ya está hecho en la rama `fase-1`.

## 1. Diagnóstico

### Se mantiene
| Pieza | Motivo |
| --- | --- |
| `src/shared/` | Código puro, sin ventana ni disco: se prueba en milisegundos. Todo lo nuevo debe nacer aquí. |
| Seguridad de `main.js`, `preload.js` y `packs.js` | Ventana aislada, lista cerrada de funciones, rutas comprobadas y guardado atómico. |
| `scene.js` | Ya dibuja solo cuando algo cambia. |
| `libs.js` | Descarga de fuentes oficiales, comprueba SHA-512 y cambia todo de una vez. |
| `refs.js`, `filetypes.js` | Tablas de reglas: ampliar un tipo de archivo es añadir una línea. |

### Conviene refactorizar
| Pieza | Problema | Qué hacer | Fase |
| --- | --- | --- | --- |
| `worker.js` + `indexer.js` | Cada guardado reenviaba el índice entero; sin sobrantes ni repetidos | ✅ Solo viajan las listas que cambian; nuevo `usage.js` | 1 |
| `main.js` (481 líneas) | Mezcla ventana, proyecto, IA y 60 funciones; los nombres se repiten en `preload.js`, y olvidar uno falla en silencio | Separar por áreas y una sola lista compartida | 1 |
| `workspace.js` | Pestañas, visores y guardado en una clase; las texturas abiertas no se liberan | Sacar los visores a `views.js` | 1 |
| `problems.js` | Cada comprobación nueva se añade a mano | Lista de comprobaciones con una forma común | 3 |
| `ui.js` + `uiscript.js` | El diseño y JSON UI están unidos | Capa de adaptadores | 2 |
| `modeler.js` (839 líneas) | Grande, pero funciona y está probado | No tocar hasta que haga falta | — |
| `scripts/package.js` | Solo genera la carpeta y el ZIP | Añadir instalador, firma y comprobación | 4 |

### Dos datos que condicionan el plan
- **`@minecraft/server-ui` 2.4.0, estable, ya trae `CustomForm`, `MessageBox` y datos observables**, además de los formularios de siempre. El adaptador de interfaces debe tener los dos destinos desde el principio.
- **Los esquemas oficiales de Microsoft en npm empiezan en la 1.26.20 (beta) y la 1.26.50 (estable).** Para juegos anteriores no hay fuente oficial en ese paquete: ahí el programa debe decir «no se puede comprobar», no inventar un error.

## 2. Hoja de ruta

### Fase 1 · Proyectos grandes, rendimiento y Git
**Impacto** alto · **Riesgo** medio (Git) · **Depende de** nada

| Paso | Estado | Se acepta cuando (`npm test`) |
| --- | --- | --- |
| 1.1 Índice por partes | ✅ | Guardar sin cambiar nombres no envía nada; cambiar uno envía solo su lista, completa |
| 1.2 Sobrantes y repetidos en Problemas | ✅ | `usage.test.js`: ningún aviso en un addon correcto; se detectan los casos preparados |
| 1.3 Modo ligero y animaciones ocultas en pausa | ✅ | `test/ui/fase1.mjs` comprueba la vista ligera; `rendimiento.mjs` mide |
| 1.4 Lista única de funciones entre ventana y sistema | ✅ | Falla si una función está en un lado y no en el otro |
| 1.5 Soltar texturas inactivas conservando su «deshacer» (las estructuras con cambios siguen en memoria) | ✅ | Abrir 30 texturas no supera un tope fijado; volver a una conserva los cambios |
| 1.6 Guardar cientos de archivos por tandas | ✅ | 500 archivos: ninguno a medias, y un fallo no detiene ni pierde los demás |
| 1.7 «¿Dónde se usa?» | ✅ | Lista los archivos que nombran una textura, un modelo o un sonido |
| 1.8 Git, solo lectura: estado y diferencias | ✅ | Un repositorio con *hooks*, filtros y `fsmonitor` maliciosos no ejecuta nada |
| 1.9 Git: iniciar, confirmar, ramas y volver atrás | ✅ | Revertir crea antes una copia; con cambios sin guardar se niega |
| 1.10 Pruebas automáticas en GitHub (escritas; se estrenan al subir la rama) | ✅ | `ci.yml` en verde |

**Git y el historial del reloj conviven así:** el reloj sigue siendo la red de seguridad de cada archivo, siempre activa y sin configurar nada. Git es opcional y trata del addon completo. Volver atrás con Git guarda primero lo actual en el historial del reloj.

**Por qué Git se había descartado y cómo se resuelve:** un repositorio ajeno puede traer órdenes que se ejecutan solas. Se llamará a `git.exe` sin consola, con `core.hooksPath` a una carpeta vacía, `core.fsmonitor=false`, sin `ext-diff` ni `textconv` y sin paginador. Los filtros declarados en el repositorio bloquearán las operaciones que los ejecutan. No habrá `push` ni `pull` en esta fase.

### Fase 2 · Interfaces sin JSON UI
**Impacto** alto: protege lo que hoy puede romperse · **Riesgo** medio · **Depende de** 1.4

**Estado: ✅ terminada.** Lo que no se ha podido probar aquí es el juego real.

| Paso | Se acepta cuando |
| --- | --- |
| 2.1 Esquema de diseño con `target`. Los diseños actuales se leen como `json-ui` | Los diseños de la 1.5 generan los mismos JSON UI y texturas; el script hace lo mismo y además lleva tipos |
| 2.2 Adaptador `forms`: `ActionFormData`, `ModalFormData`, `MessageFormData` | El código generado pasa TypeScript estricto contra los tipos oficiales |
| 2.3 Adaptador `custom-form` para `server-ui` 2.4 o posterior | Lo mismo, y no se ofrece si el manifest pide una versión menor |
| 2.4 Validación de campos, abrir con objeto o comando, comprar y vender | Una compra sin dinero no cobra ni entrega, con un juego simulado |
| 2.5 Aviso en Problemas si un menú depende de JSON UI | Aparece una vez por menú y nunca en los nuevos |
| 2.6 Conversor parcial (tienda, menú, formulario) | Enseña qué se conserva y qué se pierde antes de crear nada; no borra el original |

Límite real: los formularios oficiales no permiten elegir posición, tamaño ni fondo. El conversor conserva textos, iconos, orden y acciones, no el aspecto. Un HUD no tiene equivalente y seguirá en JSON UI, con su aviso.

### Fase 3 · Scripts y sistemas avanzados
**Impacto** alto · **Riesgo** alto (falsos avisos) · **Depende de** 1.2 y 1.4

**Estado: ✅ terminada**, con dos límites: no se ha probado dentro del juego ni con un servidor dedicado real, y la descarga de datos por versión (3.4) solo se ha probado con las librerías ya instaladas.

| Paso | Se acepta cuando |
| --- | --- |
| 3.1 Elegir versión de `server` y `server-ui`, incluidas las anteriores | Cambia manifest y tipos juntos; rechaza parejas incompatibles |
| 3.2 Unir los módulos propios en un archivo con esbuild | Se ejecuta igual que sin unir; `@minecraft/*` queda fuera; no admite plugins del addon |
| 3.3 Avisos de rendimiento en bucles y eventos por tick | Un juego de ejemplos buenos sin un solo aviso y otro de malos con todos |
| 3.4 Componentes de cada versión del juego, desde los esquemas oficiales de Microsoft. Solo se descargan si el usuario lo pide y se guardan en `data/versiones` | Avisa de lo que es más nuevo que el juego mínimo del addon. Microsoft publica datos desde la 1.26.20: para las anteriores dice que no se puede comprobar |
| 3.5 Tablas de botín encadenadas, controladores, attachables, biomas, `features` y `feature_rules` | Detecta ciclos y nombres que faltan; 0 errores en los ejemplos oficiales |
| 3.6 Perfiles `desarrollo` y `producción`, `.mcaddon` y `.mcpack` | El paquete no contiene temporales, `.ts`, mapas ni `funis_ui`; se vuelve a abrir y coincide |
| 3.7 Instalar en un mundo o en un servidor dedicado | Nunca escribe en un mundo sin copia previa |
| 3.8 Plantilla de GameTest | Compila contra los tipos; avisa de que es una API beta |

### Fase 4 · Distribución en Windows
**Impacto** medio · **Riesgo** alto (puede dejar el programa sin abrir) · **Depende de** 1.10 y de un certificado

**Estado: ✅ terminada**, con dos límites: `release.yml` no se ha ejecutado en GitHub, y la firma solo se ha probado con un certificado desechable (firma, pone la hora y lo rechaza, como debe).

| Paso | Se acepta cuando |
| --- | --- |
| 4.1 Instalador opcional además del ZIP | Instala, actualiza y desinstala sin tocar `data` |
| 4.2 Firma con sello de tiempo | Sin secretos genera una versión sin firmar que lo dice; con secretos, si `Get-AuthenticodeSignature` no da `Valid`, no se publica |
| 4.3 Aviso de versión nueva | Solo consulta GitHub si el usuario lo permite |
| 4.4 Actualización con un clic | Copia ajustes y proyecto abierto, comprueba firma y huella, y vuelve a la versión anterior si la nueva no arranca |

Decisiones que tomará el dueño del proyecto: el certificado cuesta dinero y exige acreditar la identidad. Las claves de los certificados nuevos deben guardarse en un dispositivo o en la nube, así que un `.pfx` suelto solo sirve si ya se tiene. Hay que confirmar si Azure admite su país y tipo de cuenta antes de contar con ello. Firmar no elimina al instante el aviso de SmartScreen.

## 3. Arquitectura

```
src/
  shared/            puro y probado
    ipc.js           lista única de funciones y sus argumentos        (1.4)
    usage.js         sobrantes y repetidos                            ✅
    gitparse.js      lee la salida de git                             (1.8)
    perf.js, chains.js, apiversion.js   rendimiento, relaciones y versiones  ✅
    ui.js, uiforms.js  diseño libre, y formularios oficiales con su conversor  ✅
    build.js, gametest.js   perfiles, exclusiones y pack de pruebas          ✅
  main/
    main.js          solo arranque y ventana
    project.js       proyecto abierto y vigilancia de cambios
    git.js           única puerta a git.exe                           (1.8)
    export.js        esbuild en su propio proceso, paquetes y mundos      ✅
    appupdate.js     aviso y actualización                            ✅
  renderer/
    views.js         visores: crear, pausar y soltar                  (1.5)
    git.js, formdesigner.js  paneles nuevos
test/                npm test: sin ventana · test/ui: con ventana
```

### Contratos internos

```ts
// Comprobación del panel Problemas
interface Check { id: string; scope: 'file' | 'addon'; needs?: string[]; run(ctx: CheckContext): Finding[] }
interface Finding { pack: string; rel: string; line: number; severity: 'error' | 'warning' | 'info'; message: string; find?: string }

// Destino de una interfaz
interface UiAdapter {
  id: 'json-ui' | 'forms' | 'custom-form';
  minServerUi: string;
  supports(d: Design): { ok: boolean; lost: string[] };        // qué no se puede conservar
  build(d: Design[], env: BuildEnv): Map<string, string | Uint8Array | null>; // null: retirar
}

// Git: nunca recibe texto libre de la ventana, solo operaciones conocidas
interface GitPort {
  status(pack: string): Promise<{ branch: string; files: { rel: string; state: 'new' | 'changed' | 'deleted' | 'conflict' }[] }>;
  diff(pack: string, rels: string[]): Promise<FileDiff[]>;
  init(pack: string): Promise<void>; commit(pack: string, rels: string[], message: string): Promise<string>;
  branch(pack: string, name: string): Promise<void>; restore(pack: string, commit: string): Promise<{ backup: string }>;
}

// Perfil de compilación
interface Profile { id: 'desarrollo' | 'produccion'; bundle: boolean; minify: boolean; sourcemaps: boolean; exclude: RegExp[]; out: 'carpeta' | 'mcaddon' | 'mcpack' | 'mundo' | 'bds' }
```

### `package.json`
- `test`: ✅ incluye `usage.test.js`.
- `test:ui` y `test:perf`: las pruebas con ventana y las mediciones.
- `npm run release`: programa público, firma, ZIP e instalador. Sin dependencias nuevas: el instalador (`installer/Instalador.cs`) se compila con el C# que trae Windows.
- `esbuild.exe` viaja con el programa (fuera del `.asar`) y se comprueba su huella antes de usarlo.

### `.github/workflows/`
- `ci.yml`: en cada cambio, Windows, `npm ci`, librerías de Minecraft en caché, `npm run build`, `npm test`. Permisos de solo lectura.
- `release.yml`: a mano o con una etiqueta. Prueba, empaqueta, firma si hay secretos, comprueba, y deja la versión **en borrador**. Los secretos viven en un entorno con aprobación y nunca se usan en cambios de terceros.

## 4. Rendimiento medido

Ryzen 7 5700X, 16 GB, addon artificial de 5.000 archivos. «Procesador lento» frena cuatro veces el hilo de la ventana, no el disco ni los demás procesos. Una pasada por columna: diferencias pequeñas no significan nada.

| | 1.5.0 | Fase 1 | 1.5.0, lento | Fase 1, lento + modo ligero |
| --- | --- | --- | --- | --- |
| Memoria al abrir el programa | 323 MB | 326 MB | 328 MB | 331 MB |
| Memoria con el proyecto abierto | 344 MB | 347 MB | 349 MB | 353 MB |
| Memoria con un modelo 3D | 656 MB | 648 MB | 629 MB | **497 MB** |
| Abrir el modelo 3D | 0,6 s | 0,5 s | 1,1 s | 1,2 s |
| Pausa más larga al guardar | 0 ms | 0 ms | 172 ms | 135 ms |
| Revisar todo el addon | 2,4 s | 1,9 s | 3,0 s | 4,5 s |

El modo ligero revisa más despacio a propósito: hace menos cosas a la vez.

Sin tarjeta gráfica (dibujo por software, a 1859×1183) y con una partícula en marcha, la ventana va a 121 fotogramas por segundo en modo ligero y a 46 sin él, con cerca de la mitad de uso de procesador (22 frente a 41). El modo se activa solo en ese caso, y también con 4 hilos o menos, o 4 GB o menos.

Falta medirlo en un equipo modesto de verdad.

Repetir: `node test/ui/rendimiento.mjs 5000 4 ligero`

### Fase A de producción (28/12/2026)

Mismo equipo, sin frenar el procesador. «Antes» es el código de las herramientas de Claude; «después», el de la fase A. Con 5.000 archivos, media de 4 pasadas antes y 7 después; con 10.000, de 2 y 2.

| | 5.000, antes | 5.000, después | 10.000, antes | 10.000, después |
| --- | --- | --- | --- | --- |
| Arrancar | 0,9 s | 0,9 s | 0,9 s | 0,9 s |
| Abrir el proyecto | 0,1 s | 0,1 s | 0,1 s | 0,1 s |
| Abrir el modelo 3D | 0,58 s | 0,58 s | 0,60 s | 0,56 s |
| Guardar | 31 ms | 31 ms | 28 y 200 ms | 29 y 204 ms |
| Revisar todo el addon | 2,5 s | 2,4 s | 4,4 s | 4,4 s |
| Abrir un modelo de 1.000 cubos | 0,31 s | 0,30 s | 0,32 s | 0,32 s |
| Duplicar 5 veces con 1.000 cubos | 338 ms | 356 ms | 411 ms | 399 ms |
| Pausa más larga al editar 1.000 cubos | 75 ms | 79 ms | 73 ms | 59 ms |
| Memoria al final | 892 MB | 935 MB | 978 MB | 992 MB |

Los tiempos no cambian: las diferencias caben en lo que varía una pasada de otra. La memoria al final sube entre un 1 y un 5 %.

Archivos enormes: un JSON de 100 MB paraba la ventana 716 ms y gastaba 3,4 GB. Ahora sale un mensaje sin parón.

Repetir: `node test/ui/rendimiento.mjs 10000` y `node test/ui/sesion.mjs 120`
