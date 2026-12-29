/** Taller 3D: modelar y pintar, como los usa una persona. */
import fs from 'node:fs'; import path from 'node:path'; import { start, sandbox, S } from './lib.mjs';
const box = sandbox('modelado'); let bad = 0; const ok = (c, m) => { console.log((c ? 'ok    ' : 'FALLO ') + m); if (!c) bad++; };
const cube = (origin, size, uv, more = {}) => ({ origin, size, uv, ...more }), geo = { format_version: '1.12.0', 'minecraft:geometry': [{ description: { identifier: 'geometry.demo.robot', texture_width: 64, texture_height: 64, visible_bounds_width: 3, visible_bounds_height: 3, visible_bounds_offset: [0, 1, 0] }, bones: [{ name: 'body', pivot: [0, 0, 0], cubes: [cube([-4, 6, -2], [8, 12, 4], [0, 0])] }, { name: 'head', parent: 'body', pivot: [0, 18, 0], cubes: [cube([-4, 18, -4], [8, 8, 8], [0, 16])] }, { name: 'leg', parent: 'body', pivot: [-2, 6, 0], cubes: [cube([-4, 0, -2], [4, 6, 4], [32, 0]), cube([0, 0, -2], [4, 6, 4], [32, 0], { mirror: true })] }] }] };
const put = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof d === 'string' ? d : JSON.stringify(d, null, '\t')); };
put(box.rp + 'models/entity/robot.geo.json', geo);
put(box.rp + 'entity/robot.entity.json', { format_version: '1.10.0', 'minecraft:client_entity': { description: { identifier: 'demo:robot', materials: { default: 'entity_alphatest' }, textures: { default: 'textures/entity/robot' }, geometry: { default: 'geometry.demo.robot' }, render_controllers: ['controller.render.default'] } } });
const { encodePng } = await import('../../src/shared/image.js'), d = new Uint8ClampedArray(64 * 64 * 4); for (let i = 0; i < 4096; i++) { const x = i % 64, y = i >> 6, k = ((x * 7 + y * 13) % 5) * 9; d.set([90 + k, 120 + k, 160 + k, 255], i * 4); }
fs.mkdirSync(box.rp + 'textures/entity', { recursive: true }); fs.writeFileSync(box.rp + 'textures/entity/robot.png', await encodePng({ width: 64, height: 64, data: d }));
const t = await start('modelado', { users: box.users, size: [1600, 960] }), { app, w } = t, wait = (n) => w.waitForTimeout(n), mode = async (n) => { await w.click(`.modes .tool:has-text("${n}")`); await wait(400); };
await t.open('Demo'); await w.keyboard.press('Control+p'); await wait(300); await w.keyboard.type('robot.geo'); await wait(400); await w.keyboard.press('Enter'); await w.waitForSelector('canvas.view3d'); await wait(1500);
const c = await w.locator('canvas.view3d').boundingBox(), mid = [c.x + c.width / 2, c.y + c.height / 2];
await mode('Modelar'); await w.mouse.click(...mid); await wait(500); await t.shot('modelar'); ok(await w.locator('.outliner [aria-selected=true], .outliner .on').count() > 0, 'se elige una pieza con un clic');
await mode('Pintar'); await w.mouse.move(...mid); await wait(400); await t.shot('pintar');
// La textura, leída como la ve el programa: el primer lienzo pequeño de la columna
const tex = () => w.evaluate(() => { const c = document.querySelector('.uvtop canvas, .uvtop img'); return c ? c.width : 0; });
ok(await tex() > 0, 'la columna enseña la miniatura'); ok(/\d+, \d+ · #/.test(await w.locator('.uvstatus').innerText()), 'se dice qué píxel hay bajo el puntero');
const row = await w.locator('.popt').first().boundingBox(); ok(row.height < 40, 'las opciones del pincel caben en una línea (' + Math.round(row.height) + ' px)');
// Se guarda y se lee el archivo: así se comprueba lo que de verdad queda en el PNG
const { decodePng } = await import('../../src/shared/image.js').then((m) => (m.decodePng ? m : import('../../src/main/png.js')));
const saved = async () => { await w.keyboard.press('Control+s'); await wait(700); const p = await decodePng(fs.readFileSync(box.rp + 'textures/entity/robot.png')); return p.data; };
const diff = (a, b) => { const o = []; for (let i = 0; i < 4096; i++) if ([0, 1, 2, 3].some((k) => a[i * 4 + k] !== b[i * 4 + k])) o.push([i % 64, i >> 6]); return o; };
const tool = async (n) => { await w.click(`.modeler .tools [title^="${n}"]`); await wait(150); }, uv = await w.locator('canvas.uvview').boundingBox(), z = Math.min((uv.width - 12) / 64, (uv.height - 12) / 64), at = (x, y) => [uv.x + (uv.width - 64 * z) / 2 + (x + 0.5) * z, uv.y + Math.min(8, (uv.height - 64 * z) / 2) + (y + 0.5) * z];
const drag = async (a, b) => { await w.mouse.move(...at(...a)); await w.mouse.down(); await w.mouse.move(...at(...b), { steps: 6 }); await w.mouse.up(); await wait(200); };
await w.click('.uvtools button:has-text("Encajar")');
const one = await saved(); await tool('Pincel'); await w.mouse.click(...mid); await wait(200); const two = await saved(), d1 = diff(one, two); ok(d1.length === 1, 'el pincel pinta un solo píxel sobre el modelo: ' + JSON.stringify(d1.slice(0, 5)));
await tool('Elegir una zona'); await drag([4, 4], [7, 9]); ok((await w.locator('.paintbar').innerText()).includes('4 × 6'), 'la zona mide lo que se arrastra'); await t.shot('zona');
await tool('Rectángulo'); await drag([2, 2], [20, 20]); const three = await saved(), d2 = diff(two, three); ok(d2.length > 0 && d2.every(([x, y]) => x >= 4 && x <= 7 && y >= 4 && y <= 9), 'con una zona elegida no se pinta fuera (' + d2.length + ' píxeles)');
await w.keyboard.press('Control+c'); await w.keyboard.press('Control+v'); await wait(200); await w.mouse.click(...at(40, 40)); await wait(200); const four = await saved(), d3 = diff(three, four); ok(d3.length === 24, 'el sello pega la zona copiada (' + d3.length + ' píxeles)'); await t.shot('sello');
await w.keyboard.press('Control+z'); await wait(200); ok(!diff(three, await saved()).length, 'Ctrl+Z quita el sello entero');
await w.click('.uvcol + .modelmid canvas.view3d', { position: { x: 5, y: 5 } }); await w.keyboard.press('Escape'); await tool('Rectángulo'); await w.click('.paintbar button:has-text("Elipse")'); await drag([40, 40], [48, 48]); const five = await saved(), d4 = diff(three, five); ok(d4.length > 40 && d4.length < 81, 'la elipse deja las esquinas libres (' + d4.length + ' de 81)');
await mode('Modelar'); await w.click('.faces button:has-text("Arriba")'); ok(await w.locator('.faces [aria-pressed=true]').innerText() === 'Arriba', 'se elige una cara por su pestaña');
await mode('Animar'); ok(await w.locator('.uvcol').isHidden(), 'al animar se deja sitio a la vista'); await mode('Modelar');
await w.click('[aria-label="Panel de textura"]'); ok(await w.locator('.uvcol').isHidden(), 'la columna se puede ocultar'); await w.click('[aria-label="Panel de textura"]'); await wait(200);
{ // Exportar a Blockbench avisa de lo que ese formato no guarda
  const g = JSON.parse(fs.readFileSync(box.rp + 'models/entity/robot.geo.json', 'utf8')); g['minecraft:geometry'][0].bones.push({ name: 'dibujo', pivot: [0, 0, 0], texture_meshes: [{ texture: 'default', position: [0, 0, 0] }] }); put(box.rp + 'models/entity/raro.geo.json', JSON.stringify(g)); await wait(900);
  await w.keyboard.press('Control+p'); await wait(300); await w.keyboard.type('raro.geo'); await wait(500); await w.keyboard.press('Enter'); await wait(1500);
  await w.evaluate(() => { window.__down = []; const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__down.push(this.download); else c.call(this); }; });
  await w.locator('button:visible', { hasText: /^Más$/ }).first().click(); await w.locator('text=Exportar .bbmodel').first().click(); const box2 = w.locator('dialog', { hasText: 'no se puede guardar en un .bbmodel' }); await box2.waitFor(); const say = await box2.innerText(); await t.shot('bbmodel');
  ok(/texture_meshes\): dibujo/.test(say) && !/animaciones, que siguen/.test(say), 'exportar a .bbmodel dice lo que se pierde'); await box2.locator('button', { hasText: 'Exportar' }).click(); await wait(400); ok((await w.evaluate(() => window.__down)).join() === 'raro.bbmodel' || /bbmodel/.test((await w.evaluate(() => window.__down)).join()), 'y al aceptar lo exporta');
}
ok(!t.errors.length, 'sin errores internos ' + t.errors.slice(0, 3).join(' | ')); const e = await t.toasts(); ok(!e.length, 'sin avisos de error ' + e.join(' | '));
console.log(bad ? bad + ' fallos' : 'Todo bien'); await app.evaluate(({ app: x }) => x.exit(0)).catch(() => {}); fs.rmSync(box.users, { recursive: true, force: true, maxRetries: 5 }); process.exit(bad ? 1 : 0);
