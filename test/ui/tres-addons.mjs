/**
 * Tres addons completos hechos solo con el programa: el proyecto se crea en la ventana y todo lo demás con sus herramientas.
 * Cada uno se revisa entero, sus scripts se ejecutan en un juego simulado y se exporta. Con --guardar deja los .mcaddon en ejemplos/para-probar.
 */
import fs from 'node:fs'; import path from 'node:path'; import { execFile } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { start, mcp, S, R } from './lib.mjs'; import { game } from '../juego.js';
let bad = 0; const SAVE = process.argv.includes('--guardar'), only = process.argv.slice(2).filter((x) => !x.startsWith('--'));

// ---------- 1 · Jefe con objetos 3D ----------
async function rey(c) {
  await c('create_from_preset', { preset: 'e_blank', id: 'rey_escarcha', name: 'Rey Escarcha', options: { base: 'biped', behavior: 'hostile' } });
  const geo = 'models/entity/rey_escarcha.geo.json', tex = 'textures/entity/rey_escarcha.png';
  await c('edit_model', { path: geo, texture: tex, ops: [
    { op: 'shape', bone: 'corona', parent: 'head', pivot: [0, 32, 0], type: 'ring', center: [0, 33, 0], radius: 5, thickness: 1, length: 2, axis: 'y', sides: 8 },
    ...[[-4, 0], [4, 0], [0, -4], [0, 4]].map(([x, z]) => ({ op: 'add_cube', bone: 'corona', origin: [x - 0.5, 33.5, z - 0.5], size: [1, x ? 4 : 6, 1] })),
    { op: 'add_bone', name: 'capa', parent: 'body', pivot: [0, 24, 2], rotation: [8, 0, 0], cubes: [{ origin: [-6, 4, 2.2], size: [12, 20, 1] }] },
    { op: 'shape', bone: 'left_arm', type: 'crystal', center: [7, 25, 0], size: [5, 7, 5] }, { op: 'shape', bone: 'right_arm', type: 'crystal', center: [-7, 25, 0], size: [5, 7, 5] },
    { op: 'auto_uv' }, { op: 'visible_bounds' } ] });
  await c('edit_texture', { path: tex, model: geo, ops: [
    { op: 'fill', material: 'plate', colors: ['#1b3350', '#2f5f8c', '#5fa3d0'], contrast: 0.25 }, { op: 'fill', bones: ['head'], material: 'skin', colors: ['#7fb6d8', '#a9d6ee', '#d5f0fb'], contrast: 0.15 },
    { op: 'fill', bones: ['corona'], material: 'metal', colors: ['#a87410', '#f0bd32', '#fff0a0'], contrast: 0.4 }, { op: 'fill', bones: ['capa'], material: 'cloth', colors: ['#14203f', '#22366b', '#38549b'], contrast: 0.2, gradient: 0.3 },
    { op: 'pixels', bone: 'head', index: 0, faces: 'north', x: 1, y: 3, palette: { o: '#0b1626', b: '#e8ffff' }, rows: ['ob..bo', 'oo..oo', '......', '.oooo.'] } ] });
  const an = 'animations/rey_escarcha.animation.json';
  await c('edit_animation', { path: an, model: geo, ops: [{ op: 'preset', id: 'animation.rey_escarcha.reposo', type: 'idle', intensity: 1 }, { op: 'keys', id: 'animation.rey_escarcha.reposo', bone: 'capa', channel: 'rotation', keys: [[0, [0, 0, 0], 'smooth'], [1, [5, 0, 1], 'smooth'], [2, [0, 0, 0], 'smooth']] }, { op: 'preset', id: 'animation.rey_escarcha.andar', type: 'walk', intensity: 0.8 }, { op: 'preset', id: 'animation.rey_escarcha.golpe', type: 'attack', intensity: 1.3 }] });
  for (const [id, when] of [['reposo', '!query.is_moving'], ['andar', 'query.is_moving'], ['golpe', 'variable.attack_time > 0']]) await c('edit_animation', { path: an, model: geo, ops: [], link: { entity: 'entity/rey_escarcha.entity.json', id: 'animation.rey_escarcha.' + id, when } });
  await c('edit_file', { pack: 'BP', path: 'entities/rey_escarcha.json', edits: await numbers(c, 'entities/rey_escarcha.json', { 'minecraft:health': { value: 200, max: 200 }, 'minecraft:attack': { damage: 9 }, 'minecraft:loot': { table: 'loot_tables/entities/rey_escarcha.json' }, 'minecraft:knockback_resistance': { value: 0.8 } }) });
  // Lo que suelta y lo que se fabrica
  await c('create_from_preset', { preset: 'i_blank', id: 'nucleo_hielo', name: 'Núcleo de hielo', options: { category: 'items' } }); await c('edit_texture', { path: 'textures/items/nucleo_hielo.png', width: 16, height: 16, ops: [{ op: 'clear' }, { op: 'image', x: 2, y: 2, palette: { o: '#1b3350', a: '#5fa3d0', b: '#a9d6ee', c: '#ffffff' }, rows: ['....oooo....', '..ooaaaaoo..', '.oaabbbbaao.', '.oabbccbbao.', 'oabbccccbbao', 'oabbccbbbbao', 'oaabbbbbbaao', 'oaabbbbbaaao', '.oaaabbaaao.', '.oaaaaaaaao.', '..ooaaaaoo..', '....oooo....'] }] });
  await c('create_from_preset', { preset: 'i_model', id: 'espada_escarcha', name: 'Espada de escarcha', options: { base: 'sword', damage: 9 } }); await c('create_from_preset', { preset: 'i_model', id: 'baston_ventisca', name: 'Bastón de ventisca', options: { base: 'staff', damage: 4 } });
  const find = async (re) => (await c('list_files', { pack: 'RP' })).split(/\s+/).find((x) => re.test(x)), sword = await find(/models\/.*espada_escarcha.*json$/), swordTex = await find(/textures\/(?!items).*espada_escarcha.*png$/) ?? await find(/textures\/.*espada_escarcha.*png$/);
  await c('edit_model', { path: sword, texture: swordTex, ops: [{ op: 'shape', bone: 'cristales', parent: root(sword), type: 'crystal', center: [0, 33, 0], size: [5, 6, 3] }, { op: 'auto_uv' }] });
  await c('edit_texture', { path: swordTex, model: sword, ops: [{ op: 'fill', material: 'crystal', colors: ['#2f7fb8', '#7fd0f0', '#e8fdff'], contrast: 0.35, edges: 0.4 }] });
  await c('write_file', { pack: 'BP', path: 'loot_tables/entities/rey_escarcha.json', content: J({ pools: [{ rolls: 1, entries: [{ type: 'item', name: 'escarcha:nucleo_hielo', weight: 1, functions: [{ function: 'set_count', count: { min: 2, max: 4 } }] }] }, { rolls: 1, entries: [{ type: 'item', name: 'minecraft:diamond', weight: 1 }, { type: 'item', name: 'escarcha:baston_ventisca', weight: 2 }] }] }) });
  await c('write_file', { pack: 'BP', path: 'recipes/espada_escarcha.json', content: J({ format_version: '1.21.40', 'minecraft:recipe_shaped': { description: { identifier: 'escarcha:espada_escarcha' }, tags: ['crafting_table'], pattern: ['N', 'N', 'P'], key: { N: { item: 'escarcha:nucleo_hielo' }, P: { item: 'minecraft:stick' } }, unlock: [{ item: 'escarcha:nucleo_hielo' }], result: { item: 'escarcha:espada_escarcha', count: 1 } } }) });
  // Combate, avisos y barra de vida
  await c('edit_particle', { path: 'particles/nieve.particle.json', id: 'escarcha:nieve', ops: [{ op: 'rate', type: 'instant', num_particles: 40 }, { op: 'emitter_life', type: 'once', active_time: 0.5 }, { op: 'life', seconds: 0.9 }, { op: 'shape', type: 'disc', radius: 2.5 }, { op: 'motion', speed: 3, acceleration: [0, -4, 0] }, { op: 'color', gradient: { 0: '#FFFFFFFF', 1: '#0080C8FF' } }] }); await c('create_particle_texture', { preset: 'polvo', path: 'textures/particle/nieve.png', particle: 'particles/nieve.particle.json' });
  await c('add_system', { systems: ['jefes', 'armas'], options: { jefes: { criatura: 'escarcha:rey_escarcha', nombre: 'Rey Escarcha' } } });
  await swap(c, 'scripts/sistemas/jefes/ajustes.js', [["criatura: 'minecraft:zombie', cantidad: 3", "criatura: 'minecraft:stray', cantidad: 3"], ["onda: 'minecraft:critical_hit_emitter'", "onda: 'escarcha:nieve'"]]);
  await swap(c, 'scripts/sistemas/armas/ajustes.js', [["'minecraft:iron_sword'", "'escarcha:espada_escarcha'"]]);
  await c('edit_ui', { id: 'barra_rey', template: 'boss', title: 'Rey Escarcha', ops: [{ op: 'screen', boss: { type: 'escarcha:rey_escarcha', radius: 40 } }] });
  return { ns: 'escarcha', mobs: ['escarcha:rey_escarcha'], items: ['escarcha:espada_escarcha', 'escarcha:baston_ventisca'], particles: ['particles/nieve.particle.json'], ui: ['barra_rey'],
    play(g, ana, ok) { const icons = JSON.parse(fs.readFileSync(disk('RP') + 'textures/item_texture.json', 'utf8')).texture_data; ok(/blaze_rod/.test(JSON.stringify(icons.escarcha_baston_ventisca)) && /sword/.test(JSON.stringify(icons.escarcha_espada_escarcha)), 'cada objeto 3D lleva un icono de su tipo'); const boss = g.mob('escarcha:rey_escarcha', { x: 4, y: 64, z: 0 }); g.pass(200); ok((ana.hurt ?? 0) > 0, 'el jefe avisa y pega'); const n = g.entities.size; boss.applyDamage(Math.ceil(boss.hp * 0.5), { damagingEntity: ana }); for (let i = 0; i < 60 && g.entities.size <= n; i++) { ana.hp = 20; g.pass(40); } ok(g.entities.size > n, 'a media vida cambia de fase y llama ayudantes'); } };
}

// ---------- 2 · Misiones y tienda ----------
async function aldea(c) {
  await c('create_from_preset', { preset: 'e_villager_v2', id: 'tendera', name: 'Tendera Nara' });
  await c('create_from_preset', { preset: 'i_blank', id: 'diario', name: 'Diario de misiones', options: { category: 'equipment' } }); await c('edit_texture', { path: 'textures/items/diario.png', width: 16, height: 16, ops: [{ op: 'clear' }, { op: 'image', x: 3, y: 2, palette: { o: '#3a2010', a: '#8a4b22', b: '#b8713a', p: '#f0e2c0' }, rows: ['oooooooooo', 'oabbbbbbbo', 'oabppppbbo', 'oabppppbbo', 'oabbbbbbbo', 'oabbbbbbbo', 'oabbbbbbbo', 'oabbbbbbbo', 'oabbbbbbbo', 'oappppppoo', 'oppppppppo', 'oooooooooo'] }] });
  await c('create_from_preset', { preset: 'i_food', id: 'pan_dulce', name: 'Pan dulce' });
  await c('add_system', { systems: ['guardado', 'economia', 'misiones'], options: { economia: { inicial: 50 }, misiones: { maximo: 2 } } });
  await swap(c, 'scripts/sistemas/misiones/ajustes.js', [["{ id: 'lenador', nombre: 'Leñador', texto: 'Trae 16 troncos de roble.', objetivo: { tipo: 'traer', que: 'minecraft:oak_log', cantidad: 16 }, premio: { objetos: [{ id: 'minecraft:iron_axe', cantidad: 1 }] }, antes: ['primeros_pasos'] }", "{ id: 'lenador', nombre: 'Leña para el horno', texto: 'Trae 16 troncos de roble a la tendera.', objetivo: { tipo: 'traer', que: 'minecraft:oak_log', cantidad: 16 }, premio: { dinero: 60, objetos: [{ id: 'aldea:pan_dulce', cantidad: 4 }] }, antes: ['primeros_pasos'] }"]]);
  await c('edit_ui', { id: 'tienda', template: 'official_shop', title: 'Tienda de Nara', ops: [{ op: 'screen', open: { entities: ['aldea:tendera'], command: true } }] });
  // Con el mismo nombre que el comando del sistema de misiones, el programa tiene que avisar
  await c('edit_ui', { id: 'misiones', template: 'official_missions', ops: [{ op: 'screen', open: { command: true } }] }); clash = await c('check_scripts', {});
  await c('edit_ui', { id: 'misiones', title: 'Diario de misiones', ops: [{ op: 'screen', open: { items: ['aldea:diario'], command: false } }] });
  await c('write_file', { pack: 'BP', path: 'recipes/diario.json', content: J({ format_version: '1.21.40', 'minecraft:recipe_shapeless': { description: { identifier: 'aldea:diario' }, tags: ['crafting_table'], ingredients: [{ item: 'minecraft:book' }, { item: 'minecraft:feather' }], unlock: [{ item: 'minecraft:book' }], result: { item: 'aldea:diario', count: 1 } } }) });
  return { ns: 'aldea', mobs: ['aldea:tendera'], items: ['aldea:diario'], particles: [], ui: ['tienda', 'misiones'],
    play(g, ana, ok, get) { ok(/«\/aldea:misiones» ya se registra/.test(clash), 'avisa de dos comandos con el mismo nombre'); ok(/Diario de misiones/.test(fs.readFileSync(disk('BP') + 'scripts/funis_ui.js', 'utf8')), 'edit_ui cambia el título de una que ya existe'); const m = get('scripts/sistemas/misiones/index.js'), e = get('scripts/sistemas/economia/index.js'), old = e.saldo(ana); ok(old === 50, 'empieza con 50 monedas'); m.aceptar(ana, 'primeros_pasos'); for (let i = 0; i < 3; i++) g.mob('minecraft:zombie', { x: 1, y: 64, z: 1 }).applyDamage(99, { damagingEntity: ana }); g.pass(40); m.entregar(ana, 'primeros_pasos'); g.pass(10); ok(e.saldo(ana) >= old + 25, `la misión paga: ${old} → ${e.saldo(ana)}`); ok(!e.cobrar(ana, 99999) && e.cobrar(ana, 10), 'cobra solo si alcanza'); } };
}

// ---------- 3 · Cripta generada con partículas ----------
async function cripta(c) {
  await c('create_from_preset', { preset: 'e_blank', id: 'eco', name: 'Eco perdido', options: { base: 'biped', behavior: 'hostile' } }); const geo = 'models/entity/eco.geo.json', tex = 'textures/entity/eco.png';
  await c('edit_texture', { path: tex, model: geo, ops: [{ op: 'fill', material: 'cloth', colors: ['#0c1f24', '#14404a', '#2a7d86'], contrast: 0.25, gradient: 0.35 }, { op: 'pixels', bone: 'head', index: 0, faces: 'north', x: 1, y: 3, palette: { o: '#061013', b: '#7ffff0' }, rows: ['oo..oo', 'ob..bo', '......', '..oo..'] }] });
  for (const [id, preset, ops] of [
    ['bruma', 'humo', [{ op: 'rate', type: 'steady', spawn_rate: 8, max_particles: 40 }, { op: 'emitter_life', type: 'looping', active_time: 1 }, { op: 'life', seconds: 1.6 }, { op: 'shape', type: 'sphere', radius: 0.5 }, { op: 'color', gradient: { 0: '#B02A7D86', 1: '#00061013' } }]],
    ['llama_eco', 'fuego', [{ op: 'rate', type: 'steady', spawn_rate: 14, max_particles: 40 }, { op: 'emitter_life', type: 'looping', active_time: 1 }, { op: 'life', seconds: 0.7 }, { op: 'color', gradient: { 0: '#FF7FFFF0', 1: '#0014404A' } }]],
    ['despertar', 'onda', [{ op: 'rate', type: 'instant', num_particles: 1 }, { op: 'emitter_life', type: 'once', active_time: 0.6 }, { op: 'life', seconds: 0.6 }, { op: 'size', value: 2 }]] ]) {
    await c('edit_particle', { path: `particles/${id}.particle.json`, id: 'cripta:' + id, ops: [] }).catch(() => {}); await c('create_particle_texture', { preset, path: `textures/particle/${id}.png`, particle: `particles/${id}.particle.json` }); await c('edit_particle', { path: `particles/${id}.particle.json`, ops }); }
  const an = 'animations/eco.animation.json'; await c('edit_animation', { path: an, model: geo, ops: [{ op: 'preset', id: 'animation.eco.flotar', type: 'float', intensity: 1 }, { op: 'preset', id: 'animation.eco.andar', type: 'walk', intensity: 0.7 }] });
  await c('edit_animation', { path: an, model: geo, ops: [], link: { entity: 'entity/eco.entity.json', id: 'animation.eco.flotar' } }); await c('edit_animation', { path: an, model: geo, ops: [], link: { entity: 'entity/eco.entity.json', id: 'animation.eco.andar', when: 'query.is_moving' } });
  await c('edit_file', { pack: 'BP', path: 'entities/eco.json', edits: await numbers(c, 'entities/eco.json', { 'minecraft:loot': { table: 'loot_tables/entities/eco.json' } }) });
  await c('write_file', { pack: 'BP', path: 'loot_tables/entities/eco.json', content: J({ pools: [{ rolls: 1, entries: [{ type: 'item', name: 'minecraft:echo_shard', weight: 1 }, { type: 'item', name: 'minecraft:bone', weight: 4 }] }] }) });
  await c('write_file', { pack: 'BP', path: 'loot_tables/chests/cripta.json', content: J({ pools: [{ rolls: { min: 3, max: 6 }, entries: [{ type: 'item', name: 'minecraft:bone', weight: 6, functions: [{ function: 'set_count', count: { min: 1, max: 5 } }] }, { type: 'item', name: 'minecraft:echo_shard', weight: 2 }, { type: 'item', name: 'minecraft:gold_ingot', weight: 3 }, { type: 'item', name: 'minecraft:diamond', weight: 1 }] }] }) });
  // Piezas jigsaw: entrada, sala con generador, pasillo y tapa
  const wall = [{ block: 'deepslate_bricks', weight: 4 }, { block: 'cracked_deepslate_bricks', weight: 1 }], jig = (at, facing, name, target, pool, final) => [{ op: 'set', at, block: { name: 'jigsaw', states: { facing_direction: facing, rotation: 0 } } }, { op: 'set_block_data', at, data: { name: 'cripta:' + name, target: 'cripta:' + target, target_pool: pool.includes(':') ? pool : 'cripta:' + pool, final_state: 'minecraft:' + final, joint: 'aligned' } }];
  const box = ([x, y, z]) => [{ op: 'box', from: [0, 0, 0], to: [x - 1, y - 1, z - 1], block: wall, hollow: true, inside: 'air' }, { op: 'fill', from: [1, 0, 1], to: [x - 2, 0, z - 2], block: ['polished_deepslate', { block: 'deepslate_tiles', weight: 0.5 }] }], door = (x, z) => [{ op: 'clear', from: [x, 1, z - 1], to: [x, 3, z + 1] }];
  const piece = (name, size, ops) => c('edit_structure', { path: `structures/cripta/${name}.mcstructure`, size, ops: [...box(size), ...ops] });
  await piece('entrada', [11, 7, 11], [...door(10, 5), ...door(0, 5), { op: 'set', at: [2, 1, 2], block: 'soul_lantern' }, { op: 'set', at: [8, 1, 8], block: 'soul_lantern' }, { op: 'clear', from: [4, 6, 4], to: [6, 6, 6] }, { op: 'line', points: [[5, 1, 9], [5, 5, 9]], block: 'ladder[facing_direction=2]' }, ...jig([10, 0, 5], 5, 'sale', 'entra', 'pasillos', 'polished_deepslate'), ...jig([0, 0, 5], 4, 'sale', 'entra', 'pasillos', 'polished_deepslate')]);
  await piece('pasillo', [8, 5, 5], [...door(0, 2), ...door(7, 2), { op: 'set', at: [4, 1, 1], block: 'soul_lantern' }, ...jig([0, 0, 2], 4, 'entra', 'sale', 'salas', 'polished_deepslate'), ...jig([7, 0, 2], 5, 'entra', 'sale', 'salas', 'polished_deepslate')]);
  await piece('sala', [13, 7, 13], [...door(0, 6), ...door(12, 6), { op: 'set', at: [6, 1, 6], block: 'mob_spawner' }, { op: 'set_block_data', at: [6, 1, 6], spawner: { entity: 'cripta:eco', spawn_range: 4, player_range: 12 } }, { op: 'set', at: [2, 1, 2], block: 'chest' }, { op: 'set_block_data', at: [2, 1, 2], loot_table: 'loot_tables/chests/cripta.json' }, { op: 'set', at: [10, 1, 10], block: 'soul_lantern' }, { op: 'set', at: [2, 1, 10], block: 'soul_lantern' }, ...jig([0, 0, 6], 4, 'sale', 'entra', 'pasillos', 'polished_deepslate'), ...jig([12, 0, 6], 5, 'sale', 'entra', 'pasillos', 'polished_deepslate')]);
  await c('edit_structure', { path: 'structures/cripta/tapa.mcstructure', size: [2, 5, 5], ops: [{ op: 'fill', from: [0, 0, 0], to: [1, 4, 4], block: wall }, ...jig([0, 0, 2], 4, 'entra', 'sale', 'minecraft:empty', 'deepslate_bricks'), ...jig([0, 1, 2], 4, 'sale', 'entra', 'minecraft:empty', 'deepslate_bricks')] });
  const el = (l, weight = 1) => ({ element: { element_type: 'minecraft:single_pool_element', location: 'cripta/' + l, projection: 'rigid' }, weight }), pool = (id, elements, fallback) => c('write_file', { pack: 'BP', path: `worldgen/template_pools/${id}.json`, content: J({ format_version: '1.21.20', 'minecraft:template_pool': { description: { identifier: 'cripta:' + id }, elements, ...(fallback ? { fallback: 'cripta:' + fallback } : {}) } }) });
  await pool('tapas', [el('tapa')]); await pool('salas', [el('sala')], 'tapas'); await pool('pasillos', [el('pasillo')], 'tapas'); await pool('inicio', [el('entrada')]);
  await c('write_file', { pack: 'BP', path: 'worldgen/structures/cripta.json', content: J({ format_version: '1.21.20', 'minecraft:jigsaw': { description: { identifier: 'cripta:cripta' }, step: 'underground_structures', terrain_adaptation: 'bury', biome_filters: [{ any_of: [{ test: 'has_biome_tag', value: 'plains' }, { test: 'has_biome_tag', value: 'forest' }] }], start_pool: 'cripta:inicio', max_depth: 6, max_distance_from_center: 80, start_height: { type: 'constant', value: { absolute: 10 } } } }) });
  await c('write_file', { pack: 'BP', path: 'worldgen/structure_sets/criptas.json', content: J({ format_version: '1.21.20', 'minecraft:structure_set': { description: { identifier: 'cripta:criptas' }, placement: { type: 'minecraft:random_spread', salt: 7719031, spacing: 24, separation: 8, spread_type: 'linear' }, structures: [{ structure: 'cripta:cripta', weight: 1 }] } }) });
  const shot = await c('assemble_jigsaw', { id: 'cripta:cripta', seed: 3 }); if (process.env.VER) console.log(shot);
  await c('add_system', { systems: ['mazmorras'], options: { mazmorras: { salas: 6, final: 'cripta:eco' } } }); await swap(c, 'scripts/sistemas/mazmorras/ajustes.js', [["botin: 'chests/simple_dungeon'", "botin: 'chests/cripta'"], ["{ id: 'minecraft:cave_spider', cantidad: 3 }", "{ id: 'cripta:eco', cantidad: 2 }"]]);
  await c('write_file', { pack: 'BP', path: 'scripts/efectos.js', content: EFFECTS }); await swap(c, 'scripts/main.js', [["import './sistemas/mazmorras/index.js';", "import './sistemas/mazmorras/index.js';\nimport './efectos.js';"]]);
  return { ns: 'cripta', mobs: ['cripta:eco'], items: [], particles: ['bruma', 'llama_eco', 'despertar'].map((x) => `particles/${x}.particle.json`), ui: [], world: true,
    play(g, ana, ok, get) { const m = get('scripts/sistemas/mazmorras/index.js'); m.abrir([ana]); g.pass(400); ok(ana.moved > 0 && g.blocks.size > 500, `construye la mazmorra y lleva al jugador (${g.blocks.size} bloques)`); } };
}
const EFFECTS = `import { world, system } from '@minecraft/server';

/** Bruma alrededor de los ecos que hay cerca de cada jugador, y una onda cuando aparece uno. */
system.runInterval(() => {
\tfor (const player of world.getPlayers()) {
\t\tfor (const eco of player.dimension.getEntities({ type: 'cripta:eco', location: player.location, maxDistance: 24, closest: 6 })) {
\t\t\tplayer.dimension.spawnParticle('cripta:bruma', eco.location);
\t\t}
\t}
}, 20);
world.afterEvents.entitySpawn.subscribe(({ entity }) => {
\tif (entity.isValid && entity.typeId === 'cripta:eco') entity.dimension.spawnParticle('cripta:despertar', entity.location);
});
`;

// ---------- Ayudas ----------
const J = (o) => JSON.stringify(o, null, 2);
const read = async (c, pack, p) => { const t = await c('read_file', { pack, path: p }); return t; };
const root = (model) => JSON.parse(fs.readFileSync(disk('RP') + model, 'utf8'))['minecraft:geometry'][0].bones.at(-1).name;
let disk = null, clash = '';
async function numbers(c, rel, set) { const text = fs.readFileSync(disk('BP') + rel, 'utf8'), j = JSON.parse(text), k = j['minecraft:entity'].components; for (const [n, v] of Object.entries(set)) k[n] = { ...k[n], ...v }; return [{ old: text, new: J(j) }]; }
async function swap(c, rel, list) { await c('edit_file', { pack: 'BP', path: rel, edits: list.map(([a, b]) => ({ old: a, new: b })) }); }

async function make([name, title, ns, build], i) {
  const log = [], ok = (v, m) => { log.push((v ? 'ok    ' : 'FALLO ') + m); if (!v) bad++; }, users = S + 'U-tres' + i, com = users + '/Shared/games/com.mojang/', out = S + 'salida-tres' + i;
  for (const d of [users, out]) fs.rmSync(d, { recursive: true, force: true }); for (const d of ['behavior', 'resource']) fs.mkdirSync(`${com}development_${d}_packs`, { recursive: true }); fs.mkdirSync(out, { recursive: true }); process.env.FAC_EXPORT_DIR = out.replaceAll('/', path.sep);
  const t = await start('tres' + i, { users, claude: 47950 + i }), { app, w } = t, raw = mcp(47950 + i); let calls = 0;
  const c = async (tool, args) => { calls++; const t0 = Date.now(), r = await raw(tool, args); if (Date.now() - t0 > 20000) ok(false, `${tool} tarda ${Date.now() - t0} ms`); if (process.env.VER && Date.now() - t0 > 700) console.log('      ' + tool, Date.now() - t0, 'ms'); for (const [n, b] of r.images.entries()) fs.writeFileSync(`${S}shots/tres-${name}-${tool}${n}.png`, b); if (r.error) throw new Error(`${tool}: ${r.text.slice(0, 700)}`); return r.text; }, soft = async (tool, args) => c(tool, args).catch((e) => { ok(false, e.message); return ''; });
  try {
    await w.click('text=Nuevo proyecto'); await w.waitForSelector('dialog.modal'); await w.fill('dialog input[placeholder="Mi addon"]', title); await w.fill('dialog input[placeholder=miaddon]', ns); await w.locator('dialog.modal .primary').click(); await w.waitForSelector('main.work:not([hidden])', { timeout: 20000 }); await w.waitForTimeout(900);
    const at = (k) => `${com}development_${k === 'BP' ? 'behavior' : 'resource'}_packs/`; disk = (k) => at(k) + fs.readdirSync(at(k))[0] + '/'; const dirs = { BP: disk('BP'), RP: disk('RP') }; disk = undefined; const mine = (k) => dirs[k]; disk = mine;
    const a = await build(Object.assign(c, { dirs })); ok(true, `hecho con ${calls} llamadas`);
    const project = await c('check_project', {}); ok(/0 errores|ningún problema|sin problemas|todo bien/i.test(project) && !/\b[1-9]\d* (errores|error)\b/i.test(project), 'proyecto: ' + project.replace(/\s+/g, ' ').slice(0, 900));
    const scripts = await c('check_scripts', {}); ok(!/\b[1-9]\d* (errores|error|advertencias)\b/i.test(scripts), 'scripts: ' + scripts.replace(/\s+/g, ' ').slice(0, 500));
    for (const m of a.mobs) { const r = await soft('check_entity', { id: m }); ok(!/\b[1-9]\d* (errores|error)\b/i.test(r), `${m}: ` + r.replace(/\s+/g, ' ').slice(0, 700)); await soft('render_entity', { id: m }); }
    for (const m of a.items) await soft('render_item', { id: m }); for (const p of a.particles) { const r = await soft('render_particle', { path: p, times: [0.1, 0.4, 0.8] }); ok(/\b[1-9]\d* partículas a los/.test(r), p + ': ' + r.replace(/\s+/g, ' ').slice(0, 220)); } for (const u of a.ui) await soft('render_ui', { id: u });
    if (a.world) { const r = await soft('check_worldgen', {}); ok(!/\b[1-9]\d* (errores|error)\b/i.test(r), 'mundo: ' + r.replace(/\s+/g, ' ').slice(0, 500)); }
    // El juego simulado carga los scripts tal y como han quedado en el disco
    const files = {}; for (const f of fs.readdirSync(dirs.BP + 'scripts', { recursive: true })) if (/\.js$/.test(f)) files['scripts/' + f.replaceAll('\\', '/')] = fs.readFileSync(dirs.BP + 'scripts/' + f, 'utf8');
    const manifest = JSON.parse(fs.readFileSync(dirs.BP + 'manifest.json', 'utf8')), entry = manifest.modules.find((m) => m.type === 'script').entry, g = game(), get = g.load(files); get(entry); g.start(); g.pass(2); const ana = g.join('Ana'); g.pass(5); a.play(g, ana, ok, get); ok(g.log?.every?.((x) => !/error/i.test(x)) ?? true, 'el juego simulado no da errores');
    await w.click('header.top >> text=Exportar'); await w.waitForSelector('.export'); await w.click('.export footer .primary'); await w.waitForSelector('.export .done, .export .error', { timeout: 40000 }); const f = fs.readdirSync(out).find((x) => x.endsWith('.mcaddon')); ok(await w.locator('.export .done').count() === 1 && f, 'exporta: ' + (await w.locator('.export [role=status]').innerText()).replace(/\s+/g, ' ').slice(0, 300));
    if (SAVE && f) { fs.mkdirSync(R + 'ejemplos/para-probar', { recursive: true }); fs.copyFileSync(out + '/' + f, `${R}ejemplos/para-probar/${name}.mcaddon`); }
  } catch (e) { ok(false, e.message.slice(0, 900)); await t.shot('tres-fallo-' + name).catch(() => {}); }
  ok(!t.errors.length, 'sin errores internos ' + t.errors.slice(0, 3).join(' | ')); await app.evaluate(({ app: x }) => x.exit(0)).catch(() => {}); if (!process.argv.includes('--dejar')) for (const d of [users, out]) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 }); console.log('== ' + title + '\n' + log.join('\n'));
}
const all = [['rey-escarcha', 'Rey Escarcha', 'escarcha', rey], ['aldea-viva', 'Aldea Viva', 'aldea', aldea], ['cripta-ecos', 'Cripta de los Ecos', 'cripta', cripta]];
// Sin nombre se hacen los tres a la vez, cada uno en su proceso
if (only.length) for (const [i, x] of all.entries()) { if (only.includes(x[0])) await make(x, i); }
else for (const r of await Promise.all(all.map(([n]) => new Promise((done) => execFile(process.execPath, [fileURLToPath(import.meta.url), n, ...process.argv.slice(2)], { maxBuffer: 1e7 }, (e, out) => done({ e, out })))))) { console.log(r.out.trim().split('\n').slice(0, -1).join('\n')); if (r.e) bad++; }
console.log(bad ? bad + ' fallos' : 'Todo bien'); process.exit(bad ? 1 : 0);
