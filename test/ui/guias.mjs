// Todos los ejemplos de las guías que son llamadas completas, ejecutados con el programa real; fotos de antes y después, y tamaño de las respuestas.
import fs from 'node:fs'; import path from 'node:path';
import { start, sandbox, mcp, S } from './lib.mjs';
import { GUIDES } from '../../src/shared/guides.js';
import { TOOLS } from '../../src/main/tools.js';
import { MAX_ANSWER } from '../../src/main/toolkit.js';
import { editStructure } from '../../src/shared/structops.js';
import { decodePng, encodePng } from '../../src/shared/image.js';
import { packLayers, printOf } from '../../src/shared/layers.js';
import { createLayers } from '../../src/main/layers.js';

const box = sandbox('guias'), PORT = 47953, js = (o) => JSON.stringify(o), put = (r, f, d) => { fs.mkdirSync(path.dirname(r + f), { recursive: true }); fs.writeFileSync(r + f, d); }; let bad = 0; const ok = (c, m, x = '') => { console.log(c ? '  ✓' : '  ✖', m, c ? '' : x); if (!c) bad++; };
// Muchos archivos, para que las listas largas lo sean de verdad
for (let i = 0; i < 1200; i++) put(box.bp, `functions/relleno/archivo_numero_${i}.mcfunction`, `# relleno ${i}\nsay relleno relleno relleno ${i}\n`);
put(box.bp, 'functions/enorme.mcfunction', Array.from({ length: 9000 }, (_, i) => `say esta es la línea número ${i}`).join('\n'));
// Un pasillo jigsaw con los nombres de la guía
const jig = (o) => ({ name: 'jigsaw', states: { facing_direction: o } }), J = (n, t) => ({ data: { id: 'JigsawBlock', name: n, target: t, target_pool: 'miaddon:pasillo', final_state: 'minecraft:stone', joint: 'rollable' } });
const tramo = editStructure(null, [{ op: 'fill', from: [0, 0, 0], to: [4, 0, 6], block: 'stone_bricks' }, { op: 'set', at: [2, 0, 0], block: jig(2) }, { op: 'set', at: [2, 0, 6], block: jig(3) }, { op: 'set_block_data', at: [2, 0, 0], ...J('miaddon:a', 'miaddon:b') }, { op: 'set_block_data', at: [2, 0, 6], ...J('miaddon:b', 'miaddon:a') }], { size: [5, 4, 7], blocks: new Map(Object.entries({ 'minecraft:stone_bricks': {}, 'minecraft:jigsaw': { facing_direction: [0, 1, 2, 3, 4, 5], rotation: [0, 1, 2, 3] } })) });
put(box.bp, 'structures/miaddon/tramo.mcstructure', tramo.bytes);
put(box.bp, 'worldgen/template_pools/pasillo.json', js({ format_version: '1.21.20', 'minecraft:template_pool': { description: { identifier: 'miaddon:pasillo' }, elements: [{ element: { element_type: 'minecraft:single_pool_element', location: 'miaddon/tramo' }, weight: 1 }] } }));
put(box.bp, 'worldgen/structures/mazmorra.json', js({ format_version: '1.21.20', 'minecraft:jigsaw': { description: { identifier: 'miaddon:mazmorra' }, start_pool: 'miaddon:pasillo', max_depth: 3 } }));
put(box.bp, 'feature_rules/roble.json', js({ format_version: '1.13.0', 'minecraft:feature_rules': { description: { identifier: 'miaddon:roble', places_feature: 'miaddon:roble' }, conditions: { placement_pass: 'surface_pass' }, distribution: { iterations: 1, x: 0, y: 0, z: 0 } } }));

const t = await start('guias', { users: box.users, claude: PORT }), call = mcp(PORT);
try {
  await t.open('Demo');
  const need = async (n, a) => { const r = await call(n, a); if (r.error) throw new Error(`${n}: ${r.text}`); return r; };
  // Lo que los ejemplos dan por hecho: una criatura «ogro» con el hueso «armadura» y un hacha en la mano
  await need('create_from_preset', { preset: 'e_blank', id: 'ogro', namespace: 'miaddon', options: { base: 'biped', behavior: 'hostile', colors: ['#5a7a3a', '#8a5a3a'] } });
  await need('create_from_preset', { preset: 'i_model', id: 'hacha', namespace: 'miaddon', options: { base: 'axe', colors: ['#8a5a3a', '#cccccc'] } });
  const list = async (pack, filter) => (await need('list_files', { pack, filter })).text.split('\n'), find = async (pack, filter, re) => (await list(pack, filter)).find((x) => re.test(x));
  const at = async (pack, to, filter, re) => { const from = await find(pack, filter, re), r = pack === 'BP' ? box.bp : box.rp; if (from !== to) await need('move_file', { pack, path: from, to, force: true }); return r + to; };
  await at('RP', 'entity/ogro.entity.json', 'ogro', /^entity\/.*ogro/); await at('BP', 'entities/ogro.json', 'ogro', /^entities\/.*ogro/); await at('RP', 'models/entity/ogro.geo.json', 'ogro', /^models\/.*ogro.*geo/); await at('RP', 'textures/entity/ogro.png', 'ogro', /^textures\/.*ogro.*png$/); const axe = await at('RP', 'attachables/hacha.json', 'hacha', /^attachables\/.*hacha/);
  await need('edit_model', { path: 'models/entity/ogro.geo.json', ops: [{ op: 'add_bone', name: 'armadura', parent: 'body', pivot: [0, 12, 0], cubes: [{ origin: [-5, 12, -3], size: [10, 6, 6] }] }, { op: 'auto_uv' }], texture: 'textures/entity/ogro.png' });

  // ---------- Ejemplos de las guías ----------
  const names = new Set(TOOLS.map((x) => x.name)), done = new Set(), extra = { edit_texture: { model: undefined }, render_particle: { path: 'particles/tajo.json' }, add_system: { upgrade: true } }; let n = 0;
  const run = async (topic, name, args) => { n++; done.add(name); const r = await call(name, { ...args, ...extra[name] }); ok(!r.error, `${topic}: ${name} ${js(args).slice(0, 90)}`, r.text.slice(0, 500)); return r; };
  for (const [topic, g] of Object.entries(GUIDES)) for (const m of g.text.matchAll(/\b([a-z]+(?:_[a-z]+)+|search) \{/g)) {
    if (!names.has(m[1])) continue; let d = 0, i = m.index + m[0].length - 1, q = ''; const a = i;
    for (; i < g.text.length; i++) { const c = g.text[i]; if (q) { if (c === q) q = ''; } else if (c === '"') q = c; else if (c === '{') d++; else if (c === '}' && !--d) break; }
    let args; try { args = Function(`"use strict"; return (${g.text.slice(a, i + 1)})`)(); } catch { continue; } // «herramienta {a, b, c}» solo nombra los parámetros
    await run(topic, m[1], args);
  }
  ok(n >= 10, `${n} ejemplos ejecutados: ${[...done].join(', ')}`);
  const pose = Function(`return (${/tercera persona: (\{.*?\})\. Mira/.exec(GUIDES.modelado.text)[1]})`)(), info = await need('pose_item', { attachable: pose.attachable }), bone = /«?([a-z_]+)»?/.exec(js(JSON.parse(fs.readFileSync(axe, 'utf8')))) && pose.bone, had = await call('pose_item', pose); if (had.error && /hueso/i.test(had.text)) { const model = await find('RP', 'hacha', /^models\/.*geo/), root = JSON.parse((await need('model_info', { path: model })).text).bones[0].name; await run('modelado', 'pose_item', { ...pose, bone: root }); } else ok(!had.error, 'modelado: pose_item (con el hueso del ejemplo)', had.text + info.text + bone);
  for (const [topic, g] of Object.entries(GUIDES)) { // Las herramientas y los preajustes que se nombran existen
    const odd = [...new Set(g.text.match(/\b(?:check|render|edit|read|list|create|add|make|get|compare|analyze|assemble|import|image|simulate|describe|pose)_[a-z_]+/g) ?? [])].filter((x) => !names.has(x) && !new RegExp(`${x} \\{|[-·;] [^\\n]*\\b${x}\\b|"${x}"`).test(g.text)); ok(!odd.length, `${topic}: todo lo que nombra existe`, odd.join(', '));
  }
  const presets = (await need('list_presets', {})).text; for (const p of new Set(Object.values(GUIDES).flatMap((g) => g.text.match(/\b[eib]_(?:blank|sword|food|armor|model|geometry|ore)\b/g) ?? []))) ok(presets.includes(p), 'preajuste ' + p);
  const made = fs.readFileSync(box.bp + 'worldgen/structures/mazmorra.json', 'utf8'); ok(made.includes('miaddon:mazmorra'), 'los ejemplos de solo lectura no cambian nada');

  // ---------- Fotos de antes y después ----------
  await need('start_task', { title: 'Fotos' });
  const size = async (r) => { const p = await decodePng(r.images[0]); return [p.width, p.height]; };
  const both = async (what, change, name, args) => {
    const alone = await need(name, args); await need(...change); const two = await call(name, { ...args, compare: 'previous' }); if (two.error || !two.images.length) return ok(false, `${what}: antes y después`, two.text);
    const [a, b] = [await size(alone), await size(two)]; fs.writeFileSync(`${S}shots/guias-${name}.png`, two.images[0]); ok(b[0] * b[1] > a[0] * a[1] * 1.7, `${what}: las dos fotos en una`, `${a} → ${b}. ${two.text.slice(0, 200)}`);
    const task = await call(name, { ...args, compare: 'task' }); ok(!task.error && task.images.length === 1, `${what}: también contra el principio del encargo`, task.text.slice(0, 300));
  };
  const M = 'models/entity/ogro.geo.json', T = 'textures/entity/ogro.png', bones = ['body'], A = await find('RP', 'ogro', /^animations\//), clip = Object.keys(JSON.parse(fs.readFileSync(box.rp + A, 'utf8')).animations)[0], P = 'particles/tajo.json';
  await both('modelo', ['edit_model', { path: M, ops: [{ op: 'add_cube', bone: 'body', origin: [8, 20, -2], size: [6, 6, 6] }] }], 'render_model', { model: M, texture: T, views: ['front'] });
  await both('textura', ['edit_texture', { path: T, model: M, ops: [{ op: 'fill', bones, color: '#ff00ff' }] }], 'view_image', { path: T });
  await both('animación', ['edit_animation', { path: A, model: M, ops: [{ op: 'keys', id: clip, bone: 'body', channel: 'rotation', keys: [[0, [0, 0, 0]], [0.5, [0, 0, 60]]], replace: true }] }], 'render_model', { model: M, texture: T, views: ['front'], animation: { path: A, id: clip, times: [0.5] } });
  await both('criatura', ['edit_texture', { path: T, model: M, ops: [{ op: 'fill', bones, color: '#00ffff' }] }], 'render_entity', { id: 'miaddon:ogro' });
  await both('objeto en la mano', ['pose_item', { attachable: 'attachables/hacha.json', first: false, bone: JSON.parse((await need('model_info', { path: await find('RP', 'hacha', /^models\/.*geo/) })).text).bones[0].name, position: [0, 9, 0] }], 'render_item', { id: 'miaddon:hacha' });
  await both('partícula', ['edit_particle', { path: P, ops: [{ op: 'color', value: '#ff0000' }] }], 'render_particle', { path: P, times: [0.1] });
  await need('edit_ui', { id: 'tienda', template: 'shop', ops: [] }); await both('interfaz', ['edit_ui', { id: 'tienda', ops: [{ op: 'set', id: 'titulo', text: 'Otra cosa' }] }], 'render_ui', { id: 'tienda' });
  const trial = await call('render_particle', { path: P, times: [0.1], ops: [{ op: 'color', value: '#0000ff' }] }); ok(!trial.error && trial.images.length === 1, 'partícula: un cambio de prueba al lado de como está', trial.text.slice(0, 200)); fs.writeFileSync(S + 'shots/guias-prueba.png', trial.images[0] ?? '');
  const same = await call('view_image', { path: 'textures/particle/tajo.png', compare: 'previous' }); ok(!same.error && /no ha tocado/.test(same.text), 'si no cambió, lo dice', same.text);
  // Después de fotografiar «antes», el programa sigue viendo lo de ahora
  const now = await need('render_entity', { id: 'miaddon:ogro' }), again = await need('render_entity', { id: 'miaddon:ogro' }); ok(now.images[0].equals(again.images[0]), 'la foto normal no se queda con lo antiguo');

  // ---------- Tamaño de las respuestas ----------
  const wide = { project_info: {}, list_files: { pack: 'BP', limit: 1000 }, read_file: { pack: 'BP', path: 'functions/enorme.mcfunction' }, search: { query: 'relleno', limit: 500, context: 10 }, check_project: { severity: 'info' }, list_vanilla: { filter: 'e', limit: 1000 }, read_vanilla: { path: 'resource_pack/sounds/sound_definitions.json' }, list_presets: {}, find_usages: { id: 'miaddon:ogro', limit: 500 }, relations: { id: 'miaddon:ogro' }, model_info: { path: M, cubes: true }, ui_info: { id: 'tienda' }, search_docs: { query: 'minecraft' }, describe_fields: { path: 'entities/ogro.json', pack: 'BP' }, check_entity: { id: 'miaddon:ogro' }, check_scripts: {}, check_worldgen: {}, add_system: {}, structure_info: { path: 'structures/miaddon/tramo.mcstructure', limit: 400 }, history_list: { pack: 'RP', path: T }, ...Object.fromEntries(Object.keys(GUIDES).map((k) => ['get_guide:' + k, { topic: k }])) }, big = [];
  for (const [k, a] of Object.entries(wide)) { if (!names.has(k.split(':')[0])) { ok(false, 'no existe ' + k); continue; } const r = await call(k.split(':')[0], a); big.push([k, r.text.length]); if (r.error || r.text.length > MAX_ANSWER) ok(false, `${k}: ${r.text.length} letras`, r.text.slice(0, 200)); }
  ok(big.every((x) => x[1] <= MAX_ANSWER), 'ninguna respuesta pasa del tope. Las más largas: ' + big.sort((a, b) => b[1] - a[1]).slice(0, 6).map((x) => x.join(' ')).join(', '));
  const first = (await need('list_files', { pack: 'BP' })).text, rest = []; let from = 0; for (let i = 0; i < 9 && from !== undefined; i++) { const l = (await need('list_files', { pack: 'BP', from })).text.split('\n'), end = l.at(-1).startsWith('…') ? l.pop() : ''; rest.push(...l); const m = /from: (\d+)/.exec(end); from = m ? +m[1] : undefined; }
  ok(first.length < 30000 && rest.length > 1200 && new Set(rest).size === rest.length, `la lista de ${rest.length} archivos se recorre por páginas sin repetir`);
  const p1 = (await need('search', { query: 'relleno', limit: 50 })).text.split('\n'), p2 = (await need('search', { query: 'relleno', limit: 50, from: 50 })).text.split('\n'); ok(/sigue con from: 50/.test(p1.at(-1)) && !p2.some((x) => p1.includes(x)), 'la búsqueda también tiene páginas', p1.at(-1));
  // ---------- Lo que faltaba a un lado o a otro ----------
  const { w } = t, menu = async (file) => { await w.keyboard.press('Control+p'); await w.keyboard.type(file); await w.keyboard.press('Enter'); await w.locator('.tab', { hasText: file.split('/').pop() }).first().waitFor(); await w.locator('.sidebar .row, .sidebar [role=treeitem]').filter({ hasText: file.split('/').pop() }).first().click({ button: 'right' }); await w.getByText('Relaciones: qué usa y quién lo usa…').click(); };
  await need('edit_file', { pack: 'RP', path: 'entity/ogro.entity.json', edits: [{ old: 'controller.render.ogro_variantes', new: 'controller.render.noexiste' }] }).catch((e) => ok(false, 'romper la criatura', e.message));
  const said = (await need('check_entity', { id: 'miaddon:ogro' })).text; await menu('entities/ogro.json'); await w.getByRole('button', { name: 'Revisar la criatura' }).click(); const rows = w.locator('dialog[open] .uireview.long').first(); await rows.waitFor(); const seen = await rows.innerText();
  ok(/noexiste/.test(seen) && /noexiste/.test(said), 'la ventana revisa una criatura y dice lo mismo que a Claude', seen.slice(0, 300)); await t.shot('guias-criatura');
  await w.keyboard.press('Escape'); await w.keyboard.press('Escape'); await w.waitForFunction(() => !document.querySelector('dialog[open]'));
  await menu('feature_rules/roble.json'); await w.getByRole('button', { name: 'Revisar la generación del mundo' }).click(); await w.locator('dialog[open] .uireview.long').first().waitFor(); ok(/miaddon:roble/.test(await w.locator('dialog[open] .uireview.long').first().innerText()), 'y la generación del mundo'); await w.locator('dialog[open] .uireview.long .link', { hasText: 'roble.json' }).first().click(); await w.waitForFunction(() => !document.querySelector('dialog[open]')); ok(true, 'pulsar un aviso abre su archivo');
  // Una textura con capas: Claude pinta sobre la imagen unida y tiene que avisar
  const flat = { width: 16, height: 16, data: new Uint8ClampedArray(1024).fill(255) }, tex = 'textures/entity/con_capas.png', one = (id, v) => ({ id, name: 'c' + id, visible: true, locked: false, opacity: 1, data: new Uint8ClampedArray(1024).fill(v) }); put(box.rp, tex, await encodePng(flat));
  await createLayers(t.data + '/capas').save(await printOf(flat), packLayers({ ...flat, active: 0, groups: [], layers: [one(1, 255), one(2, 0)] })); const dot = { path: tex, ops: [{ op: 'clear', x: 0, y: 0, w: 2, h: 2 }] };
  ok(/tenía 2 capas/.test((await need('edit_texture', dot)).text), 'avisa si pinta una textura que tenía capas'); ok(!/tenía/.test((await need('edit_texture', { ...dot, ops: [{ op: 'clear', x: 4, y: 4, w: 2, h: 2 }] })).text), 'y no avisa si ya no las tiene');
  const made2 = await need('create_project', { name: 'Desde cero', namespace: 'cero', description: 'Prueba', scripts: true }), pid = /id: "([^"]+)"/.exec(made2.text)?.[1]; await need('open_project', { id: pid }); const info2 = (await need('project_info', {})).text; ok(/Desde cero/.test(info2) && !(await call('create_project', { name: 'Desde cero', namespace: 'cero' })).text.startsWith('Creado'), 'Claude crea un proyecto, lo abre y no pisa uno que ya existe', info2.slice(0, 300));
  const clean = (await need('check_project', { severity: 'warning' })).text; ok(!/\[Error\]/.test(clean), 'el proyecto nuevo no tiene errores', clean.slice(0, 300));
  ok(!t.errors.length, 'sin errores en la ventana', t.errors.slice(0, 4).join(' | '));
} catch (e) { bad++; console.log('  ✖', e.message, t.errors.slice(0, 3).join(' | ')); await t.shot('guias-fallo').catch(() => {}); } finally { await t.app.close(); }
console.log(bad ? `FALLOS: ${bad}` : 'TODO BIEN'); process.exit(bad ? 1 : 0);
