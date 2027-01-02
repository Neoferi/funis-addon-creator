/** Ocultar piezas en el taller 3D: ojos, arrastre, Alt, tecla I, recuerdo, deshacer y que el modelo no cambie. */
import fs from 'node:fs'; import path from 'node:path'; import { start, sandbox } from './lib.mjs'; import { encodePng, decodePng } from '../../src/shared/image.js';
const box = sandbox('ocultar'); let bad = 0; const ok = (c, m) => { console.log((c ? 'ok    ' : 'FALLO ') + m); if (!c) bad++; };
const put = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); }, GEO = box.rp + 'models/entity/bicho.geo.json', PNG = box.rp + 'textures/entity/bicho.png', WORK = box.rp + 'funis_work/bicho.json';
const cube = (o, s, uv) => ({ origin: o, size: s, uv });
// Escrito a mano, con comentario y números raros: guardar no puede tocar ni una letra
const src = '// hecho a mano\n' + JSON.stringify({ format_version: '1.16.0', 'minecraft:geometry': [{ description: { identifier: 'geometry.bicho', texture_width: 64, texture_height: 64, visible_bounds_width: 3, visible_bounds_height: 3, visible_bounds_offset: [0, 1, 0] }, bones: [{ name: 'body', pivot: [0, 0, 0], cubes: [cube([-4, 0, -4], [8, 8, 8], [0, 0]), cube([-4, 8, 2], [8, 8, 2], [0, 16]), cube([5, 0, 0], [2, 4, 2], [32, 0]), cube([-7, 0, 0], [2, 4, 2], [32, 0])] }, { name: 'head', parent: 'body', pivot: [0, 8, 0], cubes: [cube([-4, 8, -6], [8, 8, 6], [0, 32])] }] }] }, null, 2).replace('"texture_width": 64', '"texture_width":   64.0');
put(GEO, src); const data = new Uint8ClampedArray(64 * 64 * 4); for (let i = 0; i < 4096; i++) data.set([140, 150, 160, 255], i * 4); put(PNG, await encodePng({ width: 64, height: 64, data }));
put(box.rp + 'entity/bicho.entity.json', JSON.stringify({ format_version: '1.10.0', 'minecraft:client_entity': { description: { identifier: 'demo:bicho', materials: { default: 'entity_alphatest' }, textures: { default: 'textures/entity/bicho' }, geometry: { default: 'geometry.bicho' }, render_controllers: ['controller.render.default'] } } }));

let t = await start('ocultar', { users: box.users, size: [1600, 960] }), w = t.w; const wait = (n) => w.waitForTimeout(n);
const open = async () => { await w.keyboard.press('Control+p'); await wait(300); await w.keyboard.type('bicho.geo'); await wait(500); await w.keyboard.press('Enter'); await w.waitForSelector('canvas.view3d'); await wait(1300); }, mode = async (n) => { await w.click(`.modes .tool:has-text("${n}")`); await wait(400); };
const M = (f, a) => w.evaluate(([s, a]) => new Function('m', 'a', 'return ' + s)(document.querySelector('canvas.uvview').modeler, a), [f, a]), hid = () => M('[...m.hidden].map((k) => k.replace("\\n", ".")).sort().join()'), row = (n) => { const l = w.locator('.outliner .obj', { hasText: n }); return n.startsWith('Cubo') ? l.last() : l.first(); }, eye = (n) => row(n).locator('.see'), undo = async () => { await w.keyboard.press('Control+z'); await wait(400); };
/** Qué pieza hay en el centro de una pieza vista desde delante. */
const drawn = () => M('(m.meshes.flatMap((o) => o.userData.quads.map((q) => o.userData.bone + "." + q.cube))).filter((x, i, l) => l.indexOf(x) === i).sort().join()');
w.setDefaultTimeout(6000); await t.open('Demo'); await open(); await mode('Modelar'); if (!await row('Cubo 1').count()) { await row('body').locator('.chev').click(); await wait(200); }

ok(await w.locator('.outliner .obj .see').count() === await w.locator('.outliner .obj').count(), 'todas las filas tienen ojo');
await eye('head').click(); await wait(300); ok(await hid() === 'head,head.0' && !(await drawn()).includes('head'), 'un clic oculta la cabeza y no se dibuja: ' + await drawn()); ok(await row('head').evaluate((e) => e.classList.contains('unseen')) && await eye('body').getAttribute('data-st') === 'mixed', 'fila atenuada y el hueso de fuera queda a medias'); ok(await w.locator('.showall').innerText() === '1 pieza oculta · Mostrar todo', 'botón de mostrar todo'); await t.shot('ocultar-cabeza');
await undo(); ok(await hid() === '', 'un Ctrl+Z la devuelve'); await w.keyboard.press('Control+y'); await wait(400); ok(await hid() === 'head,head.0', 'y rehacer la oculta');
// Pintar lo de detrás: la cabeza tapa la placa de atrás vista de frente
await row('head').locator('span').last().click(); await wait(200); ok(await M('m.sel[0].bone') === 'head', 'lo oculto se elige desde la lista'); await w.keyboard.press('Escape');
await mode('Pintar'); await w.locator('.modeler [title^="Pincel"], .paintbar [title^="Pincel"]').first().click().catch(() => {}); await w.keyboard.press('b');
const at = await M(`(() => { const g = m.g.bones[0], mesh = m.meshes.find((o) => o.userData.bone === 'body'), v = m.view.camera.position.clone().set(0, 12 - 0, 2); mesh.updateWorldMatrix(true, false); v.set(-0, 12, 2).applyMatrix4(mesh.matrixWorld).project(m.cam?.() ?? m.view.camera); const r = m.view.renderer.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; })()`);
const hit = () => M('(() => { const h = m.hit({ clientX: a[0], clientY: a[1] }); return h ? h.bone + "." + (h.index ?? h.cube) : null; })()', at);
ok((await hit()) === 'body.1', 'el clic en 3D llega a lo de detrás: ' + await hit()); await w.mouse.click(...at); await wait(400);
await w.keyboard.press('Control+s'); await wait(1200); const im = await decodePng(fs.readFileSync(PNG)); let n = 0, inside = true; for (let i = 0; i < 4096; i++) if (im.data[i * 4] !== 140 || im.data[i * 4 + 1] !== 150) { n++; if (Math.floor(i / 64) < 16 || Math.floor(i / 64) > 26) inside = false; } ok(n > 0 && inside, `se pinta lo de detrás y nada más (${n} píxeles)`);
await w.locator('.showall').click(); await wait(300); ok(await hid() === '' && (await hit()) === 'head.0', 'mostrar todo la devuelve y vuelve a tapar'); await undo(); ok(await hid() === 'head,head.0', 'mostrar todo también se deshace'); await w.locator('.showall').click(); await wait(300);
// En animar la lista solo tiene huesos, pero también se oculta
await mode('Animar'); await eye('head').click(); await wait(300); ok(!(await drawn()).includes('head'), 'en Animar también se oculta'); await eye('head').click(); await mode('Modelar'); await wait(200);

// Arrastrar por los ojos
if (!await row('Cubo 1').count()) await row('body').locator('.chev').click(); const b = async (n) => { const r = await eye(n).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
await w.keyboard.press('Escape'); await eye('Cubo 2').click(); await wait(200); { const a = await b('Cubo 1'), z = await b('Cubo 4'); await w.mouse.move(...a); await w.mouse.down(); await w.mouse.move(z[0], z[1], { steps: 2 }); await w.mouse.up(); await wait(300); }
ok(await hid() === 'body.0,body.1,body.2,body.3', 'arrastrar da a todas las filas lo de la primera, aun yendo deprisa: ' + await hid()); await undo(); ok(await hid() === 'body.1', 'el arrastre es un solo paso'); await undo();
// Selección múltiple y Alt
await row('Cubo 3').locator('span').last().click(); await row('Cubo 4').locator('span').last().click({ modifiers: ['Control'] }); await wait(200); await eye('Cubo 3').click(); await wait(300); ok(await hid() === 'body.2,body.3', 'con varias elegidas cambian todas: ' + await hid()); await undo();
await eye('Cubo 3').click({ modifiers: ['Alt'] }); await wait(300); ok(await hid() === 'body.0,body.1,head,head.0', 'Alt + clic oculta lo no elegido: ' + await hid()); await eye('Cubo 3').click({ modifiers: ['Alt'] }); await wait(300); ok(await hid() === '', 'y otra vez lo muestra');
// Tecla I
await w.keyboard.press('Escape'); await eye('Cubo 1').click(); await row('head').locator('span').last().click(); await wait(200); await w.keyboard.press('i'); await wait(300); ok(await hid() === 'body,body.0,body.1,body.2,body.3', 'I deja solo lo elegido: ' + await hid()); await t.shot('ocultar-solo'); await w.keyboard.press('i'); await wait(300); ok(await hid() === 'body.0', 'I otra vez respeta lo ocultado a mano: ' + await hid());
await mode('Pintar'); await w.keyboard.press('j'); await wait(300); ok((await hid()).includes('body.3'), 'al pintar es la J'); await w.keyboard.press('j'); await wait(300); ok(await hid() === 'body.0', 'y vuelve'); await mode('Modelar');
// Con el teclado
await eye('Cubo 2').focus(); await w.keyboard.press('Space'); await wait(300); ok(await hid() === 'body.0,body.1' && await w.evaluate(() => document.activeElement.classList.contains('see')), 'Espacio en un ojo lo cambia y no pierde el sitio: ' + await hid());
// Lo oculto sigue a su pieza
await row('Cubo 1').locator('span').last().click(); await w.keyboard.press('Delete'); await wait(400); ok(await hid() === 'body.0', 'al borrar un cubo lo oculto sigue a su pieza: ' + await hid()); await undo(); ok(await hid() === 'body.0,body.1', 'y al deshacer vuelven los dos ocultos: ' + await hid());
await wait(1000); ok(fs.readFileSync(GEO, 'utf8') === src, 'el modelo no ha cambiado ni una letra'); await w.keyboard.press('Control+s'); await wait(1200); ok(fs.readFileSync(GEO, 'utf8') === src, 'ni al guardar'); ok(JSON.parse(fs.readFileSync(WORK, 'utf8')).hidden.length === 2, 'lo oculto se guarda aparte');
ok(!t.errors.length, 'sin errores ' + t.errors.join(' | ')); await t.app.close();
// Al volver a abrir el programa
t = await start('ocultar', { users: box.users, size: [1600, 960], keep: true }); w = t.w; w.setDefaultTimeout(6000); await t.open('Demo'); await open(); await mode('Modelar'); ok(await hid() === 'body.0,body.1', 'al volver a abrir sigue oculto: ' + await hid());
{ const u = await M('m.g.bones[0].cubes.push({ origin: [0, 30, 0], size: [1, 1, 1], uv: [0, 0] })'); await M('m.g.bones[0].cubes.pop()'); ok(u === 5, 'el modelo tiene todas las piezas'); }
ok(!t.errors.length, 'sin errores ' + t.errors.join(' | ')); await t.app.close(); console.log(bad ? `${bad} fallos` : 'todo bien'); process.exit(bad ? 1 : 0);
