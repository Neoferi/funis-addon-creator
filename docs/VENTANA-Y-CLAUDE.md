# Qué se hace en la ventana y qué puede hacer Claude

Repasado el 29/12/2026 sobre el código. «Igual» quiere decir que los dos usan las mismas funciones por dentro, no dos copias.

| Tema | En la ventana | Claude | Diferencia |
| --- | --- | --- | --- |
| Crear un proyecto | Formulario, con mundo, icono, skins y experimentos | `create_project` | **Completado en este cierre.** Claude hace lo normal: los dos packs enlazados, con script o sin él |
| Abrir, buscar, leer y escribir archivos | Sí | `open_project`, `list_files`, `search`, `read_file`, `write_file`, `edit_file`, `edit_files` | Igual |
| Mover, copiar y tirar a la papelera | Sí | `move_file`, `copy_file`, `trash_file` | Claude necesita un permiso aparte para la papelera |
| Problemas del addon | Panel Problemas | `check_project`, `validate_file`, `check_scripts` | Igual |
| Revisar una criatura entera | **Completado en este cierre:** Relaciones → «Revisar la criatura» | `check_entity` | Igual |
| Revisar la generación del mundo | **Completado en este cierre:** Relaciones → «Revisar la generación del mundo» | `check_worldgen` | Igual |
| Relaciones y cambiar un identificador | Sí | `relations`, `find_usages`, `rename_id` | Igual |
| Formularios de los JSON | Sí | `describe_fields` y edición de texto | Igual de completo, cada uno a su manera |
| Modelos y UV | Taller 3D | `edit_model`, `model_info`, `image_to_model` | Igual, salvo mover a mano con el ratón |
| Ocultar piezas | Ojo, «Ver solo lo elegido» y «Mostrar todo» | `hide` y `only` en `render_model`, `render_entity` y `render_item` | En la ventana se recuerda; Claude lo pide para cada foto y no cambia lo que tú ves |
| UV de todas las piezas | «Todas» en la textura | `model_info` con `uv`, y `move_uv` en `edit_model` | Girar, reflejar y escalar el conjunto, solo en la ventana |
| Importar y exportar `.bbmodel`, GLB y OBJ | Sí | No | A propósito: se eligen archivos de tu equipo, fuera del addon |
| Pintar texturas | Lápiz, selección, capas, por piezas | `edit_texture`, `add_variant`, `make_pbr` | Claude pinta sobre la imagen ya mezclada, no por capas |
| Animaciones | Línea de tiempo y curvas | `edit_animation` | Igual |
| Objeto en la mano | Arrastrando | `pose_item`, `render_item` | Igual |
| Partículas y su textura | Sí | `edit_particle`, `create_particle_texture` | Igual |
| Interfaces | Diseñador | `edit_ui`, `edit_json_ui` | Igual. Pasar una de JSON UI a formulario oficial solo está en la ventana |
| Estructuras y jigsaw | Editor 3D | `edit_structure`, `assemble_jigsaw`, `check_mob_space` | Igual. Claude tiene además `expand_room` |
| Construcciones de Java | Sí | `import_structure` | Igual |
| Sistemas de juego y subir de versión | Sí | `add_system`, `upgrade_addon` | Igual |
| Probar el botín | No | `simulate_loot` | No se añade: es cómodo, pero no impide terminar un addon |
| Comparar con una imagen de referencia | No | `analyze_reference`, `compare_reference` | A propósito: tú la miras; Claude necesita medirla |
| Fotos de antes y después | Ves el cambio al momento | `render_…` y `view_image` con `compare` | A propósito |
| Deshacer | Ctrl+Z, historial y «Cambios recientes» | El usuario, en «Cambios recientes», por encargos enteros | A propósito: Claude no se deshace solo |
| Versiones (Git) | Todo | Estado, diferencias, guardar y volver | Crear el repositorio y las ramas, solo tú |
| Registro del juego | Panel Juego, con depurador | `read_game_log` | El depurador, solo en la ventana |
| Servidor de pruebas | Se configura y se acepta la EULA | `server_test` | A propósito: el permiso y la EULA son tuyos |
| Exportar el addon e instalarlo en un mundo | Sí | No | A propósito: escribe fuera del addon y en tus mundos |
| Extras, librerías, actualizaciones y ajustes | Sí | No | A propósito |
