Haz una copia de tus addons antes de usarla.

## Lo nuevo

- **Ocultar piezas**: un ojo junto a cada pieza del modelo, para pintar lo que está detrás. También «Ver solo lo elegido» y «Mostrar todo». Lo oculto se guarda y se exporta igual, y va y viene con Blockbench.
- **UV de todas las piezas**: se ven todas sobre la textura y se mueven, giran, reflejan o escalan juntas. El dibujo puede ir con ellas y el modelo se ve igual.
- **Avisos** de caras que salen de la textura o pisan otra pieza.
- **Claude** puede ocultar piezas en una foto, ver el reparto UV con nombres y mover el UV de muchas piezas a la vez.

## Corregido

- Al guardar varios archivos juntos, Claude recibía avisos de que faltaban los que iban en el mismo envío.
- Los brillos con transparencia casi total salían como huecos en las fotos.
- Las partículas con el color puesto por un script y las criaturas que cambian según la distancia ya se pueden fotografiar bien.
- Las caras con el UV girado 90° o 270° se pintaban al revés.

La lista entera está en el [registro de cambios](https://github.com/Neoferi/funis-addon-creator/blob/v1.8.5/CHANGELOG.md).

## Sin comprobar todavía

- El aspecto dentro del juego.

El instalador no tiene firma digital: Windows puede mostrar un aviso.

---

Back up your add-ons first. New: hide pieces and bones with an eye to paint what is behind them (hidden pieces are still saved and exported, and travel to and from Blockbench); see the UVs of every piece at once and move, turn, flip or scale them together, with the drawing following along; warnings for faces outside the texture or overlapping another piece; Claude can hide pieces in a photo, see the UV layout with names and move many UVs at once. Fixed: false “missing file” warnings when saving several files together, holes in photos where an emissive material is almost transparent, script-driven particle colours, distance-based creatures, and faces with UV turned 90° or 270° being painted the wrong way. Not yet checked: how everything looks inside Minecraft itself. The installer is not digitally signed.
