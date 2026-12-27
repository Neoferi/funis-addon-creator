# Luciérnagas

[English below](#fireflies)

Atrapa luciérnagas de noche y llena tu casa de luz. Es un addon completo hecho con Funis Addon Creator, para jugarlo o para aprender de él.

![El farol, abierto en el editor de modelos](../../docs/img/ejemplo-farol.png)

## Jugarlo

1. Descarga [`Luciernagas.mcaddon`](Luciernagas.mcaddon) y ábrelo con Minecraft Bedrock 1.21.100 o posterior.
2. Crea un mundo y activa el addon en **Paquetes de comportamiento**. No necesita experimentos.
3. Busca una llanura o un bosque de noche.

| Objeto | Cómo se consigue | Para qué sirve |
| --- | --- | --- |
| Frasco | Tres tablones arriba y cinco paneles de cristal en forma de U debajo | Úsalo sobre una luciérnaga para atraparla |
| Frasco con luciérnaga | Al atrapar una | Úsalo para soltarla, o haz un farol |
| Farol | El frasco lleno rodeado de ocho pepitas de hierro | Úsalo para encenderlo o apagarlo |
| Flor de luna | Crece en llanuras y bosques | Las luciérnagas te siguen si la llevas |
| Diario | Un libro y una flor de luna | Enseña tu cuenta y seis misiones con premio |

## Aprender de él

1. Copia `Luciernagas BP` y `Luciernagas RP` en tus carpetas `development_behavior_packs` y `development_resource_packs` de Minecraft.
2. Ábrelo desde la pantalla de proyectos del programa.

Los scripts están en TypeScript, dentro de `scripts`. Todos los números que quizá quieras cambiar están en `config.ts`. Las reglas y los casos especiales están en [ONE-PAGER.md](docs/ONE-PAGER.md).

## Comprobado

Probado en Minecraft Bedrock 1.26.71 para Windows: aparecer, atrapar, soltar, encender y apagar el farol, los menús del diario, cobrar una misión, generar flores con un comando, y conservar los datos al salir y volver.

Con los trucos activados, `/scriptevent luci:prueba` repite nueve comprobaciones dentro del juego.

**Sin probar todavía:** la aparición natural de luciérnagas y flores en un mundo normal, varios jugadores a la vez, móvil y consola.

---

## Fireflies

Catch fireflies at night and fill your home with light. A complete add-on made with Funis Addon Creator, to play or to learn from. The game texts are in Spanish and English.

1. Download [`Luciernagas.mcaddon`](Luciernagas.mcaddon) and open it with Minecraft Bedrock 1.21.100 or later.
2. Create a world and activate the add-on under **Behavior packs**. It needs no experiments.
3. Find plains or a forest at night.

- **Firefly jar:** three planks on top and five glass panes in a U shape below. Use it on a firefly to catch it.
- **Jar with firefly:** use it to let the firefly go, or surround it with eight iron nuggets to make a lantern.
- **Lantern:** use it to turn it on or off.
- **Moonflower:** grows in plains and forests. Fireflies follow you while you hold one.
- **Journal:** a book and a moonflower. It shows your counts and six quests with rewards.

Tested in Minecraft Bedrock 1.26.71 for Windows. Not tested yet: natural spawning in a normal world, several players at once, phones and consoles.
