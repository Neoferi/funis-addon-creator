/**
 * Addon artificial y completo, para medir y para comprobar la exportación.
 * Todo está enlazado de verdad: cada archivo lo usa alguien, menos los que se plantan a propósito en ORPHANS.
 */
import fs from 'node:fs';
import path from 'node:path';
import { encodePng } from '../src/shared/image.js';

const js = (o) => JSON.stringify(o, null, 2) + '\n', id = (n) => `${n}-1111-4111-8111-111111111111`;
export const UUID = { bp: id('a0000001'), data: id('a0000002'), script: id('a0000003'), rp: id('b0000001'), res: id('b0000002') };
/** Lo que nadie usa: el revisor tiene que encontrar esto y nada más. */
export const ORPHANS = ['geometry.sobra', 'loot_tables/sobra.json', 'textures/entity/sobra'];

export async function png(size = 16, seed = 1) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) data.set([(i * 7 * seed) % 200 + 40, (i * 13 + seed * 31) % 200 + 40, (seed * 53) % 200 + 40, 255], i * 4);
  return Buffer.from(await encodePng({ width: size, height: size, data }));
}

/** @returns {Promise<{ BP: Map<string, string|Buffer>, RP: Map<string, string|Buffer> }>} n criaturas, con unos 15 archivos cada una */
export async function synthetic(n = 24) {
  const BP = new Map(), RP = new Map(), items = {}, terrain = {}, sounds = {}, lang = ['pack.name=Sintético', 'pack.description=Addon de prueba'], bones = (big) => Array.from({ length: big ? 10 : 4 }, (_, b) => ({ name: 'hueso' + b, ...(b && { parent: 'hueso' + (b - 1) }), pivot: [0, b * 2, 0], cubes: Array.from({ length: 3 }, (_, c) => ({ origin: [c * 2 - 3, b * 2, -1], size: [2, 2, 2], uv: [(c * 8) % 48, (b * 4) % 48] })) }));
  BP.set('manifest.json', js({ format_version: 2, header: { name: 'pack.name', description: 'pack.description', uuid: UUID.bp, version: [1, 2, 3], min_engine_version: [1, 21, 90] }, modules: [{ type: 'data', uuid: UUID.data, version: [1, 0, 0] }, { type: 'script', language: 'javascript', uuid: UUID.script, version: [1, 0, 0], entry: 'scripts/main.js' }], dependencies: [{ uuid: UUID.rp, version: [1, 2, 3] }, { module_name: '@minecraft/server', version: '2.0.0' }, { module_name: '@minecraft/server-ui', version: '2.0.0' }] }));
  RP.set('manifest.json', js({ format_version: 2, header: { name: 'pack.name', description: 'pack.description', uuid: UUID.rp, version: [1, 2, 3], min_engine_version: [1, 21, 90] }, modules: [{ type: 'resources', uuid: UUID.res, version: [1, 0, 0] }] }));
  const icon = await png(64, 9);
  for (const p of [BP, RP]) { p.set('pack_icon.png', icon); p.set('texts/languages.json', js(['en_US'])); }

  RP.set('render_controllers/comun.json', js({ format_version: '1.10.0', render_controllers: { 'controller.render.demo': { geometry: 'Geometry.default', materials: [{ '*': 'Material.default' }], textures: ['Texture.default'] } } }));
  RP.set('animation_controllers/comun.json', js({ format_version: '1.10.0', animation_controllers: { 'controller.animation.demo.andar': { initial_state: 'default', states: { default: { animations: ['quieto'], transitions: [{ andando: 'query.modified_move_speed > 0.1' }] }, andando: { animations: ['andar'], transitions: [{ default: 'query.modified_move_speed <= 0.1' }] } } } } }));
  BP.set('loot_tables/comun/restos.json', js({ pools: [{ rolls: 1, entries: [{ type: 'item', name: 'minecraft:bone', weight: 1 }] }] }));

  const groups = Math.ceil(n / 8);
  for (let i = 0; i < n; i++) {
    const k = `ser_${i}`, ns = 'demo:' + k, tex = await png(64, i + 1), small = await png(16, i + 3);
    BP.set(`entities/${k}.json`, js({ format_version: '1.21.90', 'minecraft:entity': { description: { identifier: ns, is_spawnable: true, is_summonable: true }, components: { 'minecraft:health': { value: 20, max: 20 }, 'minecraft:type_family': { family: [k, 'mob'] }, 'minecraft:loot': { table: `loot_tables/entities/${k}.json` }, 'minecraft:movement': { value: 0.25 }, 'minecraft:movement.basic': {}, 'minecraft:navigation.walk': {}, 'minecraft:physics': {}, 'minecraft:behavior.random_stroll': { priority: 6 }, 'minecraft:collision_box': { width: 0.8, height: 1.4 } }, events: {} } }));
    BP.set(`loot_tables/entities/${k}.json`, js({ pools: [{ rolls: 1, entries: [{ type: 'loot_table', name: 'loot_tables/comun/restos.json', weight: 1 }, { type: 'item', name: `demo:objeto_${i}`, weight: 1 }] }] }));
    BP.set(`items/objeto_${i}.json`, js({ format_version: '1.21.90', 'minecraft:item': { description: { identifier: `demo:objeto_${i}`, menu_category: { category: 'items' } }, components: { 'minecraft:icon': `objeto_${i}`, 'minecraft:max_stack_size': 16, 'minecraft:display_name': { value: `item.demo:objeto_${i}` } } } }));
    BP.set(`blocks/bloque_${i}.json`, js({ format_version: '1.21.90', 'minecraft:block': { description: { identifier: `demo:bloque_${i}`, menu_category: { category: 'construction' } }, components: { 'minecraft:destructible_by_mining': { seconds_to_destroy: 1.5 }, 'minecraft:light_emission': i % 15 } } }));
    BP.set(`features/veta_${i}.json`, js({ format_version: '1.13.0', 'minecraft:ore_feature': { description: { identifier: `demo:veta_${i}` }, count: 6, replace_rules: [{ places_block: `demo:bloque_${i}`, may_replace: ['minecraft:stone'] }] } }));
    BP.set(`feature_rules/veta_${i}_regla.json`, js({ format_version: '1.13.0', 'minecraft:feature_rules': { description: { identifier: `demo:veta_${i}_regla`, places_feature: `demo:veta_${i}` }, conditions: { placement_pass: 'underground_pass', 'minecraft:biome_filter': [{ test: 'has_biome_tag', operator: '==', value: 'overworld' }] }, distribution: { iterations: 4, x: { distribution: 'uniform', extent: [0, 16] }, y: { distribution: 'uniform', extent: [0, 48] }, z: { distribution: 'uniform', extent: [0, 16] } } } }));
    RP.set(`entity/${k}.entity.json`, js({ format_version: '1.10.0', 'minecraft:client_entity': { description: { identifier: ns, materials: { default: 'entity_alphatest' }, textures: { default: `textures/entity/${k}` }, geometry: { default: `geometry.${k}` }, animations: { quieto: `animation.${k}.quieto`, andar: `animation.${k}.andar`, moverse: 'controller.animation.demo.andar' }, scripts: { animate: ['moverse'] }, particle_effects: { polvo: `demo:polvo_${i % groups}` }, render_controllers: ['controller.render.demo'] } } }));
    RP.set(`models/entity/${k}.geo.json`, js({ format_version: '1.12.0', 'minecraft:geometry': [{ description: { identifier: `geometry.${k}`, texture_width: 64, texture_height: 64, visible_bounds_width: 3, visible_bounds_height: 3, visible_bounds_offset: [0, 1, 0] }, bones: bones(i % 5 === 0) }] }));
    RP.set(`animations/${k}.animation.json`, js({ format_version: '1.8.0', animations: { [`animation.${k}.quieto`]: { loop: true, animation_length: 2, bones: { hueso1: { rotation: { '0.0': [0, 0, 0], '1.0': [0, 0, 4], '2.0': [0, 0, 0] } } } }, [`animation.${k}.andar`]: { loop: true, bones: { hueso1: { rotation: ['math.sin(query.anim_time * 360) * 12', 0, 0] } } } } }));
    RP.set(`textures/entity/${k}.png`, tex); RP.set(`textures/items/objeto_${i}.png`, small); RP.set(`textures/blocks/bloque_${i}.png`, small);
    RP.set(`attachables/objeto_${i}.json`, js({ format_version: '1.10.0', 'minecraft:attachable': { description: { identifier: `demo:objeto_${i}`, materials: { default: 'entity_alphatest' }, textures: { default: `textures/entity/${k}` }, geometry: { default: `geometry.${k}` }, render_controllers: ['controller.render.demo'] } } }));
    items[`objeto_${i}`] = { textures: `textures/items/objeto_${i}` }; terrain[`bloque_${i}`] = { textures: `textures/blocks/bloque_${i}` };
    lang.push(`entity.${ns}.name=Ser ${i}`, `item.demo:objeto_${i}=Objeto ${i}`, `tile.demo:bloque_${i}.name=Bloque ${i}`);
    BP.set(`scripts/seres/${k}.ts`, `import type { Entity } from "@minecraft/server";\nimport { suma } from "../lib/mates";\n\n/** Vida total de ${k}. */\nexport const vida_${i} = (e: Entity | undefined): number => suma(${i}, e ? 1 : 0);\n`);
  }
  for (let i = 0; i < groups; i++) {
    RP.set(`particles/polvo_${i}.json`, js({ format_version: '1.10.0', particle_effect: { description: { identifier: `demo:polvo_${i}`, basic_render_parameters: { material: 'particles_alpha', texture: 'textures/particle/particles' } }, components: { 'minecraft:emitter_rate_steady': { spawn_rate: 40, max_particles: 200 }, 'minecraft:emitter_lifetime_looping': { active_time: 2 }, 'minecraft:emitter_shape_sphere': { radius: 1, direction: 'outwards' }, 'minecraft:particle_lifetime_expression': { max_lifetime: 1.5 }, 'minecraft:particle_initial_speed': 1, 'minecraft:particle_motion_dynamic': { linear_acceleration: [0, -2, 0] }, 'minecraft:particle_appearance_billboard': { size: [0.1, 0.1], facing_camera_mode: 'lookat_xyz', uv: { texture_width: 128, texture_height: 128, uv: [32, 88], uv_size: [8, 8] } } } } }));
    RP.set(`sounds/demo/voz_${i}.ogg`, Buffer.from('OggS' + '\0'.repeat(60 + i)));
    sounds[`demo.voz_${i}`] = { category: 'neutral', sounds: [`sounds/demo/voz_${i}`] };
    BP.set(`biomes/bioma_${i}.json`, js({ format_version: '1.21.90', 'minecraft:biome': { description: { identifier: `demo:bioma_${i}` }, components: { 'minecraft:climate': { temperature: 0.7, downfall: 0.4 }, 'minecraft:tags': { tags: ['overworld', 'plains'] } } } }));
  }
  RP.set('sounds/sound_definitions.json', js({ format_version: '1.14.0', sound_definitions: sounds }));
  RP.set('textures/item_texture.json', js({ resource_pack_name: 'demo', texture_name: 'atlas.items', texture_data: items }));
  RP.set('textures/terrain_texture.json', js({ resource_pack_name: 'demo', texture_name: 'atlas.terrain', padding: 8, num_mip_levels: 4, texture_data: terrain }));
  RP.set('blocks.json', js({ format_version: '1.21.40', ...Object.fromEntries(Object.keys(terrain).map((b) => ['demo:' + b, { textures: b, sound: 'stone' }])) }));
  RP.set('texts/en_US.lang', lang.join('\n') + '\n'); BP.set('texts/en_US.lang', lang.slice(0, 2).join('\n') + '\n');
  BP.set('scripts/lib/mates.ts', 'export const suma = (a: number, b: number): number => a + b;\nexport const nadie_la_usa = "SOBRANTE_DE_CODIGO";\n');
  BP.set('scripts/sonidos.ts', `export const VOCES: string[] = [\n${Object.keys(sounds).map((s) => `  "${s}",`).join('\n')}\n];\n`);
  BP.set('scripts/main.js', `import { world, system } from "@minecraft/server";\nimport { VOCES } from "./sonidos.js";\n${Array.from({ length: n }, (_, i) => `import { vida_${i} } from "./seres/ser_${i}.js";`).join('\n')}\n\n// COMENTARIO_INTERNO\nconst total = [${Array.from({ length: n }, (_, i) => `vida_${i}(undefined)`).join(', ')}].reduce((a, b) => a + b, 0);\nsystem.run(() => world.sendMessage(\`Año nuevo: \${total} · \${VOCES.length}\`));\n`);

  // Sobras plantadas: nadie las usa
  RP.set('models/entity/sobra.geo.json', js({ format_version: '1.12.0', 'minecraft:geometry': [{ description: { identifier: 'geometry.sobra', texture_width: 16, texture_height: 16 }, bones: [] }] }));
  RP.set('textures/entity/sobra.png', await png(16, 99)); BP.set('loot_tables/sobra.json', js({ pools: [] }));
  return { BP, RP };
}

/** Escribe un addon en disco. @returns packs como los pide el exportador: { id, name, kind, path, files } */
export function onDisk(root, addon, name = 'Sintético') {
  return Object.entries(addon).map(([kind, files]) => {
    const dir = path.join(root, `${name} ${kind}`);
    for (const [rel, d] of files) { const p = path.join(dir, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, d); }
    return { id: kind, name: path.basename(dir), kind, path: dir, root: dir, files: [...files.keys()] };
  });
}

/** El hilo que indexa y busca, igual que en el programa. */
export async function startWorker() {
  const { Worker } = await import('node:worker_threads'), w = new Worker(new URL('../src/main/worker.js', import.meta.url)), wait = new Map();
  let seq = 0;
  w.on('message', (m) => { wait.get(m.seq)?.(m); wait.delete(m.seq); });
  w.on('error', (e) => { for (const f of wait.values()) f({ error: e.message }); });
  return { call: (op, args) => new Promise((ok, bad) => { wait.set(++seq, (m) => (m.error ? bad(new Error(m.error)) : ok(m.result))); w.postMessage({ seq, op, args }); }), stop: () => w.terminate() };
}
