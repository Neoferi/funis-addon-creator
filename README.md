<p align="center"><img src="docs/img/banner.svg" alt="Funis Addon Creator: crea addons para Minecraft Bedrock" width="100%"></p>

<p align="center"><b>Español</b> · <a href="README.en.md">English</a></p>

<p align="center">
  <a href="../../releases/latest"><b>Descargar para Windows</b></a> ·
  <a href="#guía-desde-cero">Guía desde cero</a> ·
  <a href="docs/FUNCIONES.md">Todo lo que puedes hacer</a> ·
  <a href="docs/MANUAL.md">Manual</a> ·
  <a href="CHANGELOG.md">Cambios</a> ·
  <a href="https://ko-fi.com/neoferi">Apoyar en Ko-fi</a>
</p>

Un programa para Windows que reúne lo necesario para crear addons de Minecraft Bedrock: criaturas, objetos, bloques, modelos 3D, partículas, menús y scripts. En español, inglés, italiano, chino, japonés y portugués.

## Diseña interfaces sin programar

![Diseñador de interfaces con una tienda](docs/img/interfaces.png)

Elige una plantilla, mueve los elementos y di qué hace cada botón. El programa crea los archivos y el script.

## Modela, pinta y anima en 3D

![Editor de modelos con un dragón](docs/img/modelos.png)

## Programar con bloques

![Un script hecho con bloques](docs/img/bloques.png)

Haz scripts arrastrando piezas que se leen como frases. Por debajo es [código normal](docs/FUNCIONES.md#código), que puedes ver y cambiar cuando quieras.

## Partículas en directo

![Editor de partículas con una fogata](docs/img/particulas.png)

Puedes [dibujar la textura de cada partícula o usar tu propia imagen](docs/FUNCIONES.md#dibujar-la-textura-de-una-partícula).

## Código con ayuda

![Editor de código junto a la vista 3D](docs/img/codigo.png)

Sugerencias, revisión de errores y vista previa al lado.

**[Ver todo lo que puedes hacer con el programa](docs/FUNCIONES.md)**

## Un addon de ejemplo

![Farol del addon de ejemplo](docs/img/ejemplo-farol.png)

[**Luciérnagas**](ejemplos/luciernagas/README.md) es un addon completo, hecho con el programa y probado en Minecraft. Puedes jugarlo o abrirlo para aprender.

## Descargar

1. Entra en [**la última versión**](../../releases/latest).
2. En **Assets**, descarga el archivo `Funis-Addon-Creator-…-windows.zip`.
3. Haz clic derecho sobre él y elige **Extraer todo**. Usa una carpeta corta, como `C:\Funis`.
4. Abre `Funis Addon Creator.exe`. No hay que instalar nada.

¿Prefieres instalarlo, con acceso en el menú Inicio? Descarga `Funis-Addon-Creator-…-instalar.exe` y ábrelo.

La primera vez pulsa **Descargar**: el programa trae los datos de Minecraft de sus fuentes oficiales. Solo ocurre una vez.

> Windows puede mostrar «Windows protegió su PC», porque el programa no tiene firma digital. Si lo descargaste de esta página, pulsa **Más información** y **Ejecutar de todas formas**.

**Necesitas:** Windows 10 u 11 de 64 bits y Minecraft Bedrock para probar lo que crees.

## Guía desde cero

**¿Qué es un addon?** Un conjunto de archivos que cambia Minecraft. Tiene dos partes: el *behavior pack* dice cómo se comportan las cosas y el *resource pack* dice cómo se ven y suenan. El programa crea las dos y las une.

### 1. Crea tu proyecto

Pulsa **Nuevo proyecto**, escribe un nombre y un prefijo corto (por ejemplo `mio`) y pulsa **Crear**. Puedes dejar lo demás como está.

### 2. Crea tu primera criatura

1. Abre **Modelos 3D** en la barra izquierda y pulsa **Nuevo**.
2. Elige una base, como *Dragón*, y sus colores.
3. Escribe un identificador, como `dragon_rojo`, y pulsa **Crear**.

Ya tiene modelo, textura, animaciones y comportamiento. Usa **Modelar**, **Pintar** y **Animar** para cambiarla.

### 3. Crea una tienda

![Plantillas de interfaces](docs/img/plantillas.png)

1. Abre **Interfaces** y pulsa **Nueva**.
2. Elige **Tienda**, ponle título y pulsa **Crear**.
3. Haz clic en un botón de la tienda. A la derecha puedes cambiar el texto, el objeto y el precio.
4. Haz clic fuera de la tienda. En **¿Cómo se abre?**, escribe `minecraft:compass` dentro de **Al usar estos objetos**.
5. Pulsa **Guardar**.

### 4. Pruébalo en Minecraft

1. Abre Minecraft y crea un mundo con los **trucos** activados.
2. En los ajustes del mundo, activa tu addon en **Paquetes de comportamiento** y **Paquetes de recursos**.
3. Entra y escribe en el chat `/summon mio:dragon_rojo` para ver tu criatura.
4. Usa una brújula para abrir la tienda. Para darte dinero: `/scoreboard players add @s monedas 100`.

Si cambias algo con el mundo abierto, sal y vuelve a entrar.

Para compartir tu addon, pulsa **Exportar** y crea un archivo `.mcaddon`.

### 5. Si algo falla

- El panel **Problemas** revisa todo el addon y te lleva al error.
- El panel **Juego** muestra lo que dice Minecraft mientras juegas.
- El botón del **reloj** recupera una versión anterior de un archivo.
- **Ctrl+Z** deshace.

### ¿Y la inteligencia artificial?

Es opcional. El **Asistente** crea o cambia cosas a partir de una descripción o una imagen. Puedes usar una IA gratuita en tu equipo o conectar la tuya con su clave; el proveedor puede cobrarte por el uso.

## Preguntas frecuentes

**¿Puede estropear mis addons?** Guarda copias de los archivos que cambias y lo eliminado va a la papelera de Windows. Aun así, haz una copia de lo importante.

**¿Funciona en el móvil?** El programa no, pero los addons son para Minecraft Bedrock. Pruébalos en cada dispositivo.

**¿Las interfaces funcionarán siempre?** Las nuevas usan los formularios oficiales de Minecraft, que son la opción más segura. Las de JSON UI podrían cambiar con una versión futura del juego, porque Mojang lo está sustituyendo poco a poco.

## Apoya el proyecto

El programa es gratis. Si te sirve, puedes [**hacer una donación en Ko-fi**](https://ko-fi.com/neoferi). Es voluntario y ayuda a seguir mejorándolo.

## Para desarrolladores

Con Node.js instalado:

```powershell
npm install
npm run libs
npm start
```

`npm test` ejecuta las pruebas y `npm run package:public` genera la versión que se publica.

## Avisos

No es un producto oficial de Minecraft. No está aprobado por Mojang ni Microsoft, ni asociado con ellos. Las texturas de Minecraft que aparecen en las imágenes pertenecen a Mojang.

© Funis. Todos los derechos reservados. Los componentes de terceros conservan sus propias licencias.
