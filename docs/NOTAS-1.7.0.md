# Funis Addon Creator 1.7.0

**Descarga** uno de los dos archivos de abajo, en Assets:

- `Funis-Addon-Creator-1.7.0-windows.zip`: extráelo entero y abre `Funis Addon Creator.exe`. No instala nada.
- `Funis-Addon-Creator-1.7.0-instalar.exe`: lo instala con acceso en el menú Inicio.

No llevan firma digital, así que Windows puede mostrar un aviso al abrirlos.

**¿Ya tienes una versión anterior?** Cierra el programa, extrae el ZIP en una carpeta nueva y copia dentro tu carpeta `data`. Ahí están tus ajustes y copias.

**Nuevo**
- **Capas** al pintar texturas, con opacidad.
- **Tamaño del UV:** compensar, compensar con escala o mantener.
- **Varias caras del UV a la vez**, para moverlas y cambiarles el tamaño juntas.
- **Bloques animados:** crea los fotogramas y los prepara para el juego.
- **Vista previa** con objetos en la mano y criaturas en llamas.
- El primer script prepara el manifest solo.
- Aviso de variables Molang que el juego no da al generar el mundo.
- Más textos del editor de código en portugués.

**Corregido**
- Los objetos con modelo 3D hechos con versiones anteriores no se unían a la mano en Minecraft. Los nuevos ya salen bien. **Para arreglar uno que ya tengas**, cambia `format_version` a `1.16.0` en su archivo `.geo.json`; Problemas te dice cuáles son.

Probado en Minecraft 26.71: bloques animados, objetos en la mano y llamas.

[Todo lo que puedes hacer](https://github.com/Neoferi/funis-addon-creator/blob/main/docs/FUNCIONES.md) · [Todos los cambios](https://github.com/Neoferi/funis-addon-creator/blob/main/CHANGELOG.md)

---

## English

**Download** one of the two files below, under Assets:

- `Funis-Addon-Creator-1.7.0-windows.zip`: extract all of it and open `Funis Addon Creator.exe`. Nothing is installed.
- `Funis-Addon-Creator-1.7.0-instalar.exe`: installs it, with a Start menu entry.

They have no digital signature, so Windows may show a warning when you open them.

**Already have an older version?** Close the program, extract the ZIP into a new folder and copy your `data` folder into it. It holds your settings and backups.

**New**
- **Layers** when painting textures, with opacity.
- **UV size:** counter UV, counter UV and scale, or keep UV.
- **Several UV faces at once**, to move and resize them together.
- **Animated blocks:** creates the frames and sets them up for the game.
- **Preview** with items in the hand and creatures on fire.
- Your first script sets up the manifest by itself.
- Warning about Molang variables the game does not provide while generating the world.
- More of the code editor in Portuguese.

**Fixed**
- Items with a 3D model made with earlier versions were not attached to the hand in Minecraft. New ones are right from the start. **To fix one you already have**, change `format_version` to `1.16.0` in its `.geo.json` file; Problems tells you which ones they are.

Tested in Minecraft 26.71: animated blocks, items in the hand and flames.

[Everything you can do](https://github.com/Neoferi/funis-addon-creator/blob/main/docs/FEATURES.en.md)
