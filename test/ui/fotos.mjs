// Fotos de Claude: ocultar piezas solo en una foto, reparto UV con nombres y mover UV en lote.
import { start, sandbox, mcp, S } from './lib.mjs';
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto';
import { encodePng, decodeImage } from '../../src/shared/image.js';
const box = sandbox('fotos'), PORT = 47945, bad = [], ok = (c, m, x = '') => { console.log(c ? '✔' : '✖', m, x); if (!c) bad.push(m); };
const put = (root, f, o) => { fs.mkdirSync(path.dirname(root + f), { recursive: true }); fs.writeFileSync(root + f, o instanceof Uint8Array ? o : JSON.stringify(o, null, 2)); };
// Cabeza roja, mandíbula verde (cuelga de la cabeza) y cuerpo azul con dos piezas
const img = { width: 64, height: 64, data: new Uint8ClampedArray(64 * 64 * 4) }, ink = (x, y, w, h, c) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) img.data.set(c, (j * 64 + i) * 4); };
ink(0, 0, 32, 16, [230, 20, 20, 255]); ink(0, 16, 32, 16, [20, 210, 20, 255]); ink(32, 0, 32, 32, [20, 40, 230, 255]);
const bones = [{ name: 'body', pivot: [0, 0, 0], cubes: [{ origin: [-4, 0, -4], size: [8, 8, 8], uv: [32, 0] }, { origin: [6, 0, -2], size: [4, 4, 4], uv: [32, 16] }] }, { name: 'head', parent: 'body', pivot: [0, 8, 0], cubes: [{ origin: [-4, 8, -4], size: [8, 8, 8], uv: [0, 0] }] }, { name: 'jaw', parent: 'head', pivot: [0, 16, 0], cubes: [{ origin: [-4, 16, -4], size: [8, 8, 8], uv: [0, 16] }] }];
const geo = (id, b) => ({ format_version: '1.16.0', 'minecraft:geometry': [{ description: { identifier: id, texture_width: 64, texture_height: 64, visible_bounds_width: 3, visible_bounds_height: 3 }, bones: b }] });
put(box.rp, 'models/entity/bicho.geo.json', geo('geometry.bicho', bones)); put(box.rp, 'textures/entity/bicho.png', Buffer.from(await encodePng(img)));
put(box.rp, 'entity/bicho.json', { format_version: '1.10.0', 'minecraft:client_entity': { description: { identifier: 'demo:bicho', materials: { default: 'entity_alphatest' }, textures: { default: 'textures/entity/bicho' }, geometry: { default: 'geometry.bicho' }, render_controllers: ['controller.render.bicho'] } } });
put(box.rp, 'render_controllers/bicho.json', { format_version: '1.8.0', render_controllers: { 'controller.render.bicho': { geometry: 'Geometry.default', materials: [{ '*': 'Material.default' }], textures: ['Texture.default'] } } });
put(box.bp, 'entities/bicho.json', { format_version: '1.21.40', 'minecraft:entity': { description: { identifier: 'demo:bicho', is_spawnable: true, is_summonable: true }, components: { 'minecraft:health': { value: 20 }, 'minecraft:physics': {} } } });
put(box.rp, 'models/entity/llave.geo.json', geo('geometry.llave', [{ name: 'item', binding: 'q.item_slot_to_bone_name(c.item_slot)', pivot: [0, 24, 0], cubes: [{ origin: [-2, 16, -2], size: [4, 12, 4], uv: [0, 0] }] }, { name: 'hoja', parent: 'item', pivot: [0, 28, 0], cubes: [{ origin: [-4, 28, -4], size: [8, 8, 8], uv: [0, 16] }] }]));
put(box.rp, 'attachables/llave.json', { format_version: '1.10.0', 'minecraft:attachable': { description: { identifier: 'demo:llave', materials: { default: 'entity_alphatest' }, textures: { default: 'textures/entity/bicho' }, geometry: { default: 'geometry.llave' }, render_controllers: ['controller.render.item_default'] } } });
const all = () => { const h = createHash('sha256'); for (const f of fs.readdirSync(box.rp, { recursive: true }).map(String).sort()) if (fs.statSync(box.rp + f).isFile()) h.update(f).update(fs.readFileSync(box.rp + f)); return h.digest('hex'); };
const t = await start('fotos', { users: box.users, claude: PORT }), call = mcp(PORT);
const seen = async (r) => { const i = await decodeImage(r.images[0], 'a.png'), n = { red: 0, green: 0, blue: 0 }; for (let k = 0; k < i.data.length; k += 4) { const [r, g, b] = i.data.slice(k, k + 3); if (r > 90 && r > 3 * g && r > 3 * b) n.red++; else if (g > 80 && g > 3 * r && g > 3 * b) n.green++; else if (b > 90 && b > 3 * r && b > 2.5 * g) n.blue++; } return n; };
const say = (r) => { if (r.error) console.log(r.text.slice(0, 700)); return r; };
try {
  await t.open('Demo'); const was = all(), M = { model: 'models/entity/bicho.geo.json', texture: 'textures/entity/bicho.png', views: ['front'], size: 200 };
  let n = await seen(say(await call('render_model', M))); ok(n.red && n.green && n.blue, 'render_model entero', JSON.stringify(n));
  n = await seen(say(await call('render_model', { ...M, hide: ['head'] }))); ok(!n.red && !n.green && n.blue > 500, 'hide un hueso quita también lo que cuelga', JSON.stringify(n));
  n = await seen(say(await call('render_model', { ...M, only: ['head'], hide: ['jaw[0]'] }))); ok(n.red > 500 && !n.green && !n.blue, 'only y hide a la vez', JSON.stringify(n));
  let r = await call('render_model', { ...M, hide: ['heda'] }); ok(r.error && /¿Querías decir «head»/.test(r.text), 'un nombre mal escrito da el más parecido', r.text.slice(0, 140));
  r = await call('render_model', { ...M, only: ['body[7]'] }); ok(r.error && /de body\[0\] a body\[1\]/.test(r.text), 'una pieza que no existe dice cuáles hay');
  r = await call('render_model', { ...M, hide: ['body'] }); ok(r.error && /no queda ninguna pieza/.test(r.text), 'ocultarlo todo se explica', r.text.slice(0, 100));
  const E = { id: 'demo:bicho', views: ['front'], size: 200, env: 'studio' }; n = await seen(say(await call('render_entity', E))); ok(n.red && n.green && n.blue, 'render_entity entero', JSON.stringify(n));
  r = say(await call('render_entity', { ...E, hide: ['jaw', 'body[1]'] })); n = await seen(r); ok(n.red && !n.green && n.blue && /Oculto: jaw, body\[1\]/.test(r.text), 'render_entity con hide', JSON.stringify(n));
  r = await call('render_entity', { ...E, only: ['cabeza'] }); ok(r.error && /No existe el hueso «cabeza»/.test(r.text), 'render_entity con un nombre que no existe');
  const I = { id: 'demo:llave', views: ['third'], pose: 'idle', angles: ['front'], size: 300, env: 'studio' }; n = await seen(say(await call('render_item', I))); ok(n.red && n.green, 'render_item entero', JSON.stringify(n));
  r = say(await call('render_item', { ...I, hide: ['hoja'] })); n = await seen(r); ok(n.red && !n.green && /Oculto: hoja/.test(r.text), 'render_item con hide quita la hoja y deja al jugador', JSON.stringify(n)); fs.writeFileSync(S + 'shots/fotos-item.png', r.images[0]);
  r = await call('render_item', { ...I, hide: ['hoj'] }); ok(r.error && /«hoja»/.test(r.text), 'render_item con un nombre mal escrito');
  r = say(await call('model_info', { path: M.model, uv: true })); ok(r.images.length === 1 && /4 piezas en 64 × 64\. Textura: textures\/entity\/bicho\.png/.test(r.text) && /fuera de la textura:\n- Ninguna\nCaras encimadas:\n- Ninguna/.test(r.text), 'model_info uv encuentra la textura y no ve fallos'); fs.writeFileSync(S + 'shots/fotos-uv.png', r.images[0]);
  ok(all() === was, 'ninguna foto cambia un archivo');
  // Mover la cabeza y la mandíbula juntas: el modelo se ve igual
  const before = await decodeImage((await call('render_model', { ...M, size: 256 })).images[0], 'a.png'), move = { path: M.model, texture: M.texture, ops: [{ op: 'move_uv', bones: ['head', 'jaw'], by: [0, 32] }] };
  r = say(await call('edit_model', { ...move, dry_run: true })); ok(/no se ha guardado/i.test(r.text) && r.images.length === 1 && all() === was, 'move_uv con dry_run enseña y no guarda');
  r = say(await call('edit_model', move)); ok(/dibujo se ha movido/.test(r.text), 'move_uv con el dibujo'); const after = await decodeImage((await call('render_model', { ...M, size: 256 })).images[0], 'a.png'); let dif = 0, most = 0; for (let k = 0; k < before.data.length; k++) { const q = Math.abs(before.data[k] - after.data[k]); if (q) { dif++; most = Math.max(most, q); } } ok(dif < before.data.length / 500, 'y el modelo se ve igual (solo cambia el suavizado de algún borde)', `${dif} valores, hasta ${most}`);
  await call('edit_model', { path: M.model, ops: [{ op: 'move_uv', bone: 'head', by: [48, 0], carry: false }, { op: 'move_uv', items: [{ bone: 'jaw', index: 0 }], by: [32, -48], carry: false }] });
  r = say(await call('model_info', { path: M.model, uv: true })); ok(/head\[0\]: /.test(r.text.split('encimadas')[0]) && /jaw\[0\]: [^\n]* con body\[0\] \(el mismo sitio exacto/.test(r.text), 'model_info uv dice qué se sale y qué se pisa'); fs.writeFileSync(S + 'shots/fotos-uv-mal.png', r.images[0]); if (!/head\[0\]: /.test(r.text)) console.log(r.text);
  r = say(await call('model_info', { path: M.model, uv: true, bones: ['body'] })); ok(/de 2 piezas/.test(r.text) && !/head/.test(r.text), 'con bones, solo esas');
  ok(!t.errors.length, 'sin errores en la ventana', t.errors.join(' | '));
} catch (e) { ok(false, e.stack); } finally { await t.app.close(); }
console.log(bad.length ? `FALLAN ${bad.length}` : 'TODO BIEN'); process.exit(bad.length ? 1 : 0);
