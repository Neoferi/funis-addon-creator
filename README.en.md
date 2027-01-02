<p align="center"><img src="docs/img/banner.en.svg" alt="Funis Addon Creator: make add-ons for Minecraft Bedrock" width="100%"></p>

<p align="center"><a href="README.md">Español</a> · <b>English</b></p>

<p align="center">
  <a href="../../releases/latest"><b>Download for Windows</b></a> ·
  <a href="#guide-from-scratch">Guide from scratch</a> ·
  <a href="docs/FEATURES.en.md">Everything you can do</a> ·
  <a href="docs/MANUAL.md">Manual (Spanish)</a> ·
  <a href="CHANGELOG.md">Changes (Spanish)</a> ·
  <a href="https://ko-fi.com/neoferi">Support on Ko-fi</a>
</p>

A Windows program that brings together what you need to make Minecraft Bedrock add-ons: creatures, items, blocks, 3D models, particles, menus and scripts. Available in Spanish, English, Italian, Chinese, Japanese and Portuguese.

The pictures show the program in Spanish. Change the language with the menu at the top right.

## Design interfaces without coding

![Interface designer showing a shop](docs/img/interfaces.png)

Pick a template, move the elements around and choose what each button does. The program creates the files and the script.

## Model, paint and animate in 3D

![Model editor showing a dragon](docs/img/modelos.png)

## Program with blocks

![A script made with blocks](docs/img/bloques.png)

Make scripts by dragging pieces that read like sentences. Underneath it is [normal code](docs/FEATURES.en.md#code), which you can see and change whenever you like.

## Live particles

![Particle editor showing a campfire](docs/img/particulas.png)

You can [draw each particle's texture or use your own image](docs/FEATURES.en.md#draw-a-particles-texture).

## Code with help

![Code editor next to the 3D view](docs/img/codigo.png)

Suggestions, error checking and a preview right beside it.

**[See everything you can do with the program](docs/FEATURES.en.md)**

## An example add-on

![Lantern from the example add-on](docs/img/ejemplo-farol.png)

[**Fireflies**](ejemplos/luciernagas/README.md#fireflies) is a complete add-on, made with the program and tested in Minecraft. Play it, or open it to learn from it.

## Download

1. Go to [**the latest version**](../../releases/latest).
2. Under **Assets**, download the file `Funis-Addon-Creator-…-windows.zip`.
3. Right-click it and choose **Extract All**. Use a short folder, such as `C:\Funis`.
4. Open `Funis Addon Creator.exe`. There is nothing to install.

Prefer to install it, with a Start menu entry? Download `Funis-Addon-Creator-…-instalar.exe` and open it.

The first time, press **Download**: the program gets Minecraft's data from its official sources. This happens only once.

> Windows may show "Windows protected your PC", because the program has no digital signature. If you downloaded it from this page, click **More info** and then **Run anyway**.

**You need:** 64-bit Windows 10 or 11, and Minecraft Bedrock to try what you make.

## Guide from scratch

**What is an add-on?** A set of files that changes Minecraft. It has two parts: the *behavior pack* says how things behave, and the *resource pack* says how they look and sound. The program creates both and links them.

### 1. Create your project

Press **New project**, type a name and a short prefix (for example `my`), and press **Create**. You can leave the rest as it is.

### 2. Create your first creature

1. Open **3D models** in the left bar and press **New**.
2. Choose a base, such as *Dragon*, and its colors.
3. Type an identifier, such as `red_dragon`, and press **Create**.

It already has a model, a texture, animations and behavior. Use **Model**, **Paint** and **Animate** to change it.

### 3. Create a shop

![Interface templates](docs/img/plantillas.png)

1. Open **Interfaces** and press **New**.
2. Choose **Shop**, give it a title and press **Create**.
3. Click a button in the shop. On the right you can change its text, item and price.
4. Click outside the shop. Under **How is it opened?**, type `minecraft:compass` in **When using these items**.
5. Press **Save**.

### 4. Try it in Minecraft

1. Open Minecraft and create a world with **cheats** turned on.
2. In the world settings, activate your add-on under **Behavior Packs** and **Resource Packs**.
3. Enter the world and type `/summon my:red_dragon` in the chat to see your creature.
4. Use a compass to open the shop. To give yourself money: `/scoreboard players add @s monedas 100` (`monedas` is the name of the money scoreboard; you can change it on each button).

If you change something while the world is open, leave it and enter again.

To share your add-on, press **Export** and create an `.mcaddon` file.

### 5. If something goes wrong

- The **Problems** panel checks the whole add-on and takes you to the error.
- The **Game** panel shows what Minecraft reports while you play.
- The **clock** button brings back an earlier version of a file.
- **Ctrl+Z** undoes.

### What about artificial intelligence?

It is optional. The **Assistant** creates or changes things from a description or a picture. You can use a free AI on your own computer or connect yours with its key; the provider may charge you for using it.

## Frequently asked questions

**Can it damage my add-ons?** It keeps copies of the files you change, and anything you delete goes to the Windows Recycle Bin. Even so, back up what matters to you.

**Does it work on phones?** The program does not, but the add-ons are for Minecraft Bedrock. Test them on each device.

**Will the interfaces always work?** New ones use Minecraft's official forms, which are the safest choice. JSON UI ones could change with a future version of the game, because Mojang is gradually replacing it.

## Support the project

The program is free. If you find it useful, you can [**make a donation on Ko-fi**](https://ko-fi.com/neoferi). It is optional and helps keep improving it.

## For developers

With Node.js installed:

```powershell
npm install
npm run libs
npm start
```

`npm test` runs the tests and `npm run package:public` builds the published version.

## Notices

This is not an official Minecraft product. It is not approved by or associated with Mojang or Microsoft. The Minecraft textures shown in the pictures belong to Mojang.

© Funis. All rights reserved. Third-party components keep their own licenses.
