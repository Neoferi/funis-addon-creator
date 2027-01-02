# Everything you can do with Funis Addon Creator

[Español](FUNCIONES.md) · [Back to the front page](../README.en.md) · [Manual (Spanish)](MANUAL.md)

**New** marks what arrived with version 1.7.0. The pictures show the program in Spanish.

- [Projects](#projects)
- [Create content](#create-content)
- [3D models](#3d-models)
- [Textures](#textures)
- [Animations](#animations)
- [Particles](#particles)
- [Interfaces](#interfaces)
- [Code](#code)
- [Check and test](#check-and-test)
- [Export](#export)
- [Save and go back](#save-and-go-back)
- [Artificial intelligence](#artificial-intelligence)
- [Plugins and updates](#plugins-and-updates)
- [What it does not do](#what-it-does-not-do)

## Projects

- Create an add-on from scratch, with both packs already linked, an icon, a prefix and a game version.
- Open the add-ons you already have in Minecraft. The program finds them by itself.
- Add skins, a world template and experiments.
- Organize files: copy, move, duplicate, rename and drag from Windows.
- See where a file is used before you touch it.
- Find files nobody uses and files that are repeated.

## Create content

| What | Options |
| --- | --- |
| Creatures | Blank, humanoid, or a copy of a Minecraft one |
| Items | Blank, with a 3D model, armor, tools, sword, food and throwable |
| Blocks | Blank, with your own model, and ore that generates underground |
| World | Biomes, plant and structure generation, fog, dimensions |
| The rest | Recipes, loot, dialogue, cameras, sounds, commands and scripts |

You see the list of files before anything is created. Your files are never overwritten.

## 3D models

![Lantern from the example add-on in the editor](img/ejemplo-farol.png)

- Start from a base (dragon, humanoid, four-legged…), a Minecraft model or a cube.
- Bring in `.bbmodel` models, with their textures and animations, and `.geo.json`.
- Move, rotate, resize, align, distribute and mirror.
- Add cylinders, spheres, cones and other shapes made of cubes.
- Use several reference images in the background, one per side.
- See four views at once, and lock, color and group pieces.
- Cut cubes, rename in bulk and type sums in the measurements.
- Turn an image into a model with thickness.
- Place an item or armor on the player, in first and third person, by moving it with arrows.
- See flickering faces, loose pieces and other faults as you work.
- Set how a block looks in the hand, on the ground or in a frame.
- Export to GLB, OBJ, `.bbmodel` and PNG.

## Textures

- Paint on the model or on the image, with symmetry, gradients and materials.
- See the grid of every pixel on the texture and on the model.
- Paint only inside an area, copy it and use it as a stamp.
- Select freehand or by colour, and add or subtract areas. **New**
- Adjust hue, brightness, contrast and curves of an area, a layer or the whole texture. **New**
- Keep your own palette, import, export or generate it, and swap one for another across the model. **New**
- See several textures at once, with glow and transparency, and create variants of a creature. **New**
- Create metal, glow and relief maps for Vibrant Visuals. **New**
- Move the drawing together with its piece and find room for new pieces. **New**
- Spread the texture over the pieces automatically.
- Paint in layers with their own opacity, blend modes and groups, and hide or merge them whenever you like. **New**
- Hide pieces and bones with an eye to reach what they cover, or show only the selection. **New**
- See the UVs of every piece and move, turn, flip or scale them together without changing the drawing on the model. **New**
- Warnings for faces outside the texture or overlapping another piece. **New**
- Select several UV faces at once and move or resize them together. **New**
- Change the UV size and choose whether the drawing stays in place, the pieces grow too, or nothing is adjusted. **New**
- Animate a block's texture inside the game. **New**

## Animations

- Timeline with keyframes, curves and Molang.
- Ready-made movements: idle, walk, fly, attack and more.
- Drag a leg or an arm and the rest bends by itself.
- Add sounds and particles at a point of the animation, see the sound's waveform and drag them.
- Shape the curves by dragging points and handles. **New**
- Copy poses, paste them mirrored and keep them in a library. **New**
- Keep feet still on the ground. **New**
- Bring in an animation made for another model. **New**
- Set markers and loop just one section. **New**
- Draw when one animation changes to another, and simulate it.
- Save the result as a GIF.
- See an item in the player's hand, or a creature on fire. **New**

## Particles

- Make an effect with buttons and sliders, without formulas. **New**
- Create fire, smoke, sparks, magic, explosions, snow or rain from a preset.
- Copy a Minecraft one and change it.
- Watch the effect move while you change its rate, shape, size and colors.
- Move, turn and resize the emitter with the mouse. **New**
- Drag curve points and gradient colors. **New**
- Start other effects and sounds from a timeline. **New**
- See it attached to a creature, colliding with blocks and in low light. **New**
- Know whether it will run well on a phone. **New**
- Paint the texture next to the effect. **New**
- Move back and forward in time, and see a formula's real value on a graph. **New**
- Save a picture, a GIF or a video of the effect. **New**

### Draw a particle's texture

![Window for creating a particle texture](img/texturas-particulas.png)

1. Open **Particles** and choose yours.
2. In the **Texture** tab, press the button to create a texture.
3. Choose one of the 17 shapes and its two colors.
4. Choose an animation: grow, shrink, spin, fade, dissolve, blink or move inside.
5. Create it and use it. You can also open it in the texture editor to paint by hand.

### Build the texture from layers

1. In the same window, open the layers tab and choose a preset, such as fire, slash or rune.
2. Add layers and choose how each one combines: on top, adding light, as a mask or cutting out.
3. Drag on the drawing to move the chosen layer.
4. Keep the loop option on and pick one of the eight variations.
5. Create it and use it.

### Use your own image

1. In the same window, open the tab for your own image and choose a PNG, JPG, WebP or TGA file.
2. If the image holds several frames, say how many columns and rows it has. They are usually detected.
3. If needed, make it smaller or remove the background.
4. Create it and use it. Your original image does not change.

## Interfaces

- Design menus, shops, dialogs, forms, player cards and HUDs by dragging elements.
- Choose what each button does: open another one, buy, sell, run a command or tell your script.
- Open them with an item, a creature or a block.
- Show player data: name, health, level or money.
- Try them before you enter the game.
- Use Minecraft's official forms, which do not depend on JSON UI.
- Turn a JSON UI menu into official forms.
- Start from complete templates: big shop, missions, branching dialogue, skills, classes, bestiary, travel, settings, teams and admin panel. **New**
- Require a level, money, an item or a mission to use a button, and say why it is locked. **New**
- Make long lists with pages, search and categories. **New**
- Add scrolling areas, animations and boss bars. **New**
- See how it looks on phone, tablet and console, with long texts and in other languages. **New**
- Open a hand-written JSON UI file and change it visually. **New**

## Code

### Program without writing code

![A script made with blocks](img/bloques.png)

Open a script and click **Blocks**. Each piece reads like a sentence and is dragged into place. Underneath it is normal JavaScript or TypeScript, so you can switch between blocks and code whenever you like. **New**

### Write code

- Suggestions in JSON, Molang, commands, JavaScript and TypeScript, using the names in your add-on.
- Go to where something is defined, and rename it in every script.
- Add complete systems: bosses with phases, missions, economy, abilities, weapons, pets, waves and dungeons. **New**
- Fill in mobs, items, recipes, loot and more with a form, without writing JSON. **New**
- See what each thing uses, what uses it, and what breaks if you delete it. **New**
- Upgrade an add-on to another Minecraft version in parts, seeing the changes first. **New**
- Format on save, with typing errors in red and anything missing or unknown to the game in yellow. **New**
- Convert TypeScript to JavaScript when you save.
- Change the script API version without editing the manifest by hand.
- Read the documentation inside the program.
- When you create your first script, the manifest is set up for you. **New**

## Check and test

- The problems panel checks the whole add-on and takes you to each error.
- Warns about components that do not exist and suggests the closest name. **New**
- A log of the program's own errors, without your data, to copy if you want to report one. **New**
- Warnings about script functions that no longer exist or that your version does not have yet. **New**
- Warnings about slow scripts, loot tables that call each other in a circle, and components newer than your version.
- Warnings about Molang variables the game does not provide while generating the world. **New**
- The game panel shows Minecraft's errors while you play.
- The debugger stops a script on the line you mark and shows its values.
- Create a pack with automatic in-game tests.
- [Checklist for testing an add-on in Minecraft (Spanish)](PROBAR-EN-EL-JUEGO.md).

## Export

![Export window](img/exportar.png)

- One `.mcaddon` file to share, or one `.mcpack` per pack.
- Install it in a world or on a server. The world is backed up first.
- The development profile leaves it as it is. The production profile joins the scripts and takes less space.
- The file is opened again and checked before it is accepted.

## Save and go back

- Undo and redo in every editor.
- Undo a change across many files in one step, including Claude's. **New**
- The clock button keeps versions of each file for 14 days.
- What you delete goes to the Windows recycle bin.
- Recover unsaved work if the program closes suddenly.
- Take snapshots of the whole add-on with Git, and try ideas in branches.

## Artificial intelligence

It is optional, and off until you set it up.

- Ask for changes in your own words or with a reference image.
- Use a free AI on your computer (Ollama, LM Studio) or your own with its key.
- See the plan, allow each change, and undo the whole task.
- Connect Claude Code to the open project.
- Read, build and check `.mcstructure` structures, bring in Java builds and assemble jigsaw buildings.
- Rename an identifier across the whole addon, edit many files at once and go back to earlier versions.
- See held items, creatures and particles as in the game.
- Check creatures, scripts, world generation and loot.
- Test the addon on a dedicated server, if you allow it, with a player that picks up, uses and hits step by step.
- See a whole effect, with several particles and the player next to it. **New**
- Try any change without saving it. **New**
- Back up the whole project.

## Plugins and updates

- Follow a guide that walks you through your first add-on, and open the help with F1.
- Change the text size, the contrast and almost every shortcut.
- Install plugins, which ask for permission and run isolated.
- Use the program in six languages.
- Work without internet after the first download.
- Update in one click, and go back to the previous version if something fails.
- Optional installer, besides the ZIP.

## What it does not do

- It does not make add-ons for Minecraft Java.
- It does not run on phones, although the add-ons you make do.
- It does not support Blockbench meshes: Bedrock uses models made of cubes.
- Previews are an approximation. Always test in the game.
- It does not publish to the Marketplace.

## A complete example

[Fireflies](../ejemplos/luciernagas/README.md) is an add-on made with the program: a creature, items, blocks, particles, quests and scripts. You can play it, or open it to see how it is made.
