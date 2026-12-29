// Nunca otra cosa sin avisar, con el programa de verdad: un dato inventado en cada herramienta y dry_run en todas las que escriben.
import { start, sandbox, mcp, S } from './lib.mjs';
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto';
const box = sandbox('estricto'), PORT = 47958, bad = [], ok = (c, m, x = '') => { console.log(c ? '✔' : '✖', m, c ? '' : x); if (!c) bad.push(m); };
const t = await start('estricto', { users: box.users, claude: PORT }), call = mcp(PORT);
/** Huella de los dos packs y de los datos del programa que cambian con las herramientas. */
const all = () => { const h = createHash('sha256'); for (const d of [box.bp, box.rp]) for (const f of fs.readdirSync(d, { recursive: true }).map(String).sort()) { const p = path.join(d, f), s = fs.statSync(p); if (s.isFile()) h.update(f + '|' + s.mtimeMs + '|').update(fs.readFileSync(p)); } return h.digest('hex'); };
const make = async (n, a) => { const r = await call(n, a); if (r.error) throw new Error(`${n}: ${r.text}`); return r; }, shots = S + 'shots/estricto'; fs.mkdirSync(shots, { recursive: true });
try {
  await t.open('Demo');
  await make('create_from_preset', { preset: 'e_blank', id: 'bicho' }); await make('create_from_preset', { preset: 'i_model', id: 'hacha' });
  const files = async (pack, filter) => (await call('list_files', { pack, filter })).text.split('\n')[0];
  const geo = await files('RP', 'hacha.geo.json'), att = await files('RP', 'attachables/'), anim = await files('RP', 'hacha.animation.json'), tex = (await call('list_files', { pack: 'RP', filter: 'hacha' })).text.split('\n').find((f) => /\.png$/.test(f) && !/items\//.test(f)) ?? await files('RP', 'hacha.png'), client = await files('RP', '.entity.json'), skin = await files('RP', 'entity/bicho.png');
  await make('edit_structure', { path: 'structures/a.mcstructure', size: [4, 4, 4], ops: [{ op: 'fill', from: [0, 0, 0], to: [3, 0, 3], block: 'stone' }] });
  await make('edit_particle', { path: 'particles/a.json', id: 'demo:a', ops: [{ op: 'rate', type: 'steady', spawn_rate: 5, max_particles: 20 }] });
  await make('write_file', { pack: 'RP', path: 'ui/hud_screen.json', content: '{\n  "namespace": "hud",\n  "a": { "type": "label", "text": "hola" }\n}\n' });
  await new Promise((r) => setTimeout(r, 1500));
  const list = await call.list(), was = all(), odd = [];
  for (const x of list) { const r = await call(x.name, { dato_inventado: 1 }); if (!r.error || !/«dato_inventado» no existe/.test(r.text) || x.inputSchema.additionalProperties !== false) odd.push(`${x.name}: ${r.text.slice(0, 90)}`); }
  ok(!odd.length, `las ${list.length} herramientas rechazan un dato inventado`, odd.join('\n')); ok(all() === was, 'y ninguna ha escrito nada');
  const DRY = {
    edit_texture: { path: skin, ops: [{ op: 'image', color: '#aa2222' }] }, edit_model: { path: geo, texture: tex, ops: [{ op: 'add_cube', bone: 'item', origin: [2, 30, 0], size: [5, 5, 3] }, { op: 'auto_uv' }] },
    edit_animation: { path: anim, model: geo, ops: [{ op: 'create', id: 'animation.demo.hacha.prueba', length: 1 }, { op: 'keys', id: 'animation.demo.hacha.prueba', bone: 'item', channel: 'rotation', keys: [[0, [0, 0, 0]], [1, [90, 0, 0]]] }] }, edit_ui: { id: 'menu', template: 'menu' }, edit_file: { pack: 'BP', path: 'manifest.json', edits: [{ old: '"description": "x"', new: '"description": "y"' }] },
    write_file: { pack: 'BP', path: 'functions/a.mcfunction', content: 'say hola\n' }, copy_file: { pack: 'RP', path: tex, to: 'textures/entity/copia.png' }, create_from_preset: { preset: 'i_model', id: 'maza' }, pose_item: { attachable: att, first: false, bone: 'item', rotation: [60, 0, 0], position: [0, 3, 0] },
    add_variant: { entity: client, name: 'azul' }, make_pbr: { texture: skin, surface: 'iron' }, image_to_model: { texture: skin, path: 'models/entity/placa.geo.json' }, upgrade_addon: { apply: true }, edit_json_ui: { path: 'ui/hud_screen.json', ops: [{ op: 'set', path: ['a'], props: { text: 'adiós' } }] },
    edit_structure: { path: 'structures/a.mcstructure', ops: [{ op: 'set', at: [1, 1, 1], block: 'glass' }] }, move_file: { pack: 'BP', path: 'items/llave.json', to: 'items/otra.json' }, rename_id: { from: 'demo:llave', to: 'demo:clave' }, edit_files: { pack: 'BP', folder: 'items', text: [{ find: 'demo:', replace: 'x:' }] },
    edit_particle: { path: 'particles/a.json', ops: [{ op: 'rate', type: 'steady', spawn_rate: 9, max_particles: 20 }] }, add_system: { systems: ['economia'] }, backup_project: {}, ignore_problem: { message: 'un aviso cualquiera' }, create_project: { name: 'Otro', namespace: 'otro' },
  };
  const need = list.filter((x) => !x.annotations.readOnlyHint && x.inputSchema.properties.dry_run).map((x) => x.name); console.log('  sin probar aquí:', need.filter((n) => !DRY[n]).join(', '));
  for (const [n, a] of Object.entries(DRY)) {
    const h = all(), r = await call(n, { ...a, dry_run: true }); await new Promise((z) => setTimeout(z, 120));
    ok(!r.error && /Prueba|Informe|ya está en esa versión|No hay/.test(r.text) && all() === h, `dry_run en ${n}`, r.text.slice(0, 300)); if (r.images[0]) fs.writeFileSync(`${shots}/${n}.png`, r.images[0]);
    if (['edit_texture', 'edit_model', 'edit_animation', 'edit_ui', 'pose_item', 'make_pbr', 'image_to_model', 'create_from_preset', 'add_variant'].includes(n)) ok(r.images.length === 1 && !/No se pudo hacer la foto/.test(r.text), `  con foto de cómo quedaría`, r.text.slice(-300));
  }
  // Y sin dry_run hace lo mismo que dijo
  const d = await call('pose_item', { ...DRY.pose_item, dry_run: true }), f = /RP\/(\S+): cambia/.exec(d.text)?.[1], b4 = fs.readFileSync(box.rp + f, 'utf8'); await make('pose_item', DRY.pose_item); ok(fs.readFileSync(box.rp + f, 'utf8') !== b4, 'sin dry_run sí cambia el archivo anunciado');
  // El historial guarda cada paso, aunque vayan seguidos
  for (const c of ['uno', 'dos', 'tres', 'cuatro']) { const now = fs.readFileSync(box.bp + 'manifest.json', 'utf8'), v = /"description": "([^"]*)"/.exec(now)[0]; await make('edit_file', { pack: 'BP', path: 'manifest.json', edits: [{ old: v, new: `"description": "${c}"` }] }); }
  const n = (await call('history_list', { pack: 'BP', path: 'manifest.json' })).text.split('\n').length; ok(n >= 4, 'cuatro cambios seguidos dejan cuatro versiones', String(n));
} catch (e) { bad.push(e.message); console.log('FALLO', e.message.split('\n').slice(0, 4).join(' | ')); await t.shot('estricto-fallo'); }
if (t.errors.length) { bad.push('errores'); console.log(t.errors); }
console.log(bad.length ? 'FALLA: ' + bad.join('; ') : 'Todo bien'); await t.app.evaluate(({ app }) => app.exit(0)).catch(() => {}); process.exitCode = bad.length ? 1 : 0;
