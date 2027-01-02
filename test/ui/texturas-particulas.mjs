// Creador de texturas de partículas: dibujada, animada, imagen propia y pintada a mano.
import fs from 'node:fs';
import { start, sandbox, S } from './lib.mjs';
import { encodePng, decodePng } from '../../src/shared/image.js';
let bad = 0; const ok = (c, m) => { console.log(c ? 'ok   ' : 'FALLO', m); if (!c) bad++; };
const box = sandbox('ptex'), t = await start('ptex', { users: box.users }), { w } = t;
const json = () => JSON.parse(fs.readFileSync(box.rp + 'particles/fuego.particle.json', 'utf8')).particle_effect, tex = async (p) => decodePng(new Uint8Array(fs.readFileSync(box.rp + p + '.png')));
const save = async () => { await w.keyboard.press('Control+s'); await w.waitForTimeout(500); await w.waitForFunction(() => !document.querySelector('.tab[aria-selected=true] .mod')); };
const set = (k, v) => w.locator(`.ptmaker [data-k=${k}]`).evaluate((e, x) => { if (e.type === 'checkbox') { if (e.checked !== x) e.click(); return; } e.value = x; e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input')); }, v);
const lit = (sel) => w.locator(sel).evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; });
try {
  await t.open('Demo');
  await w.click('.rail [data-p=particles]'); await w.click('.panel:not([hidden]) button:has-text("Nueva")');
  await w.click('.preset:has-text("Fuego")'); await w.click('dialog button[type=submit]'); await w.click('.prail [data-ptab=textura]'); await w.waitForSelector('.particlebox .uvwrap');
  // 1. Dibujada y animada
  await w.click('.uvwrap button:has-text("Crear otra textura")'); await w.click('.ptshape[data-shape=llama]');
  await set('size', '32'); await set('inner', '#ffee88'); await set('outer', '#ff4400'); await set('anim', 'ondular'); await set('frames', '6'); await w.waitForTimeout(300);
  ok(await lit('.ptbig') > 500, 'la vista previa dibuja la llama'); ok((await w.locator('.ptview .hint').innerText()).includes('6 fotogramas'), 'dice cuántos fotogramas salen'); await t.shot('ptex-dibujar');
  await w.click('dialog button[type=submit]'); await w.waitForTimeout(600); await save();
  let j = json(), uv = j.components['minecraft:particle_appearance_billboard'].uv, p = j.description.basic_render_parameters.texture, img = await tex(p);
  ok(img.width === 32 && img.height === 192 && uv.flipbook.max_frame === 6 && uv.flipbook.loop && uv.texture_height === 192, `la partícula usa la tira nueva (${p}, ${img.width}×${img.height})`);
  ok(/^\d+ partículas/.test(await w.locator('.particlebox').innerText().then((s) => /\d+ partículas/.exec(s)?.[0] ?? '')), 'el simulador sigue en marcha'); await t.shot('ptex-usada');
  // 2. Imagen propia: hoja de 4 × 1 con fondo negro
  const W = 64, H = 16, data = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set(Math.hypot((x % 16) - 7.5, y - 7.5) < 3 + (x >> 4) ? [255, 0, 200, 255] : [0, 0, 0, 255], (y * W + x) * 4);
  const mine = S + 'Mi Imágen ñ.png'; fs.writeFileSync(mine, await encodePng({ width: W, height: H, data })); const before = fs.readFileSync(mine);
  await w.click('.uvwrap button:has-text("Crear otra textura")'); await w.click('.pttabs button:has-text("Mi imagen")'); await w.click('dialog button[type=submit]');
  ok((await w.locator('.ptmaker .error').innerText()).length > 0, 'sin imagen no deja seguir');
  await w.locator('.ptmaker input[type=file]').setInputFiles(mine); await w.waitForTimeout(400);
  ok(await w.locator('.ptmaker [data-k=cols]').inputValue() === '4', 'reconoce los cuatro fotogramas'); ok(await w.locator('.ptmaker [data-k=cut]').isChecked(), 'propone quitar el fondo'); await t.shot('ptex-imagen');
  await set('cols', '3'); ok((await w.locator('.ptmaker .error').innerText()).includes('64 × 16'), 'explica un reparto imposible'); await set('cols', '4');
  await w.click('dialog button[type=submit]'); await w.waitForTimeout(600); await save();
  j = json(); uv = j.components['minecraft:particle_appearance_billboard'].uv; p = j.description.basic_render_parameters.texture; img = await tex(p);
  ok(img.width === 16 && img.height === 64 && uv.flipbook.max_frame === 4 && img.data[3] === 0 && img.data[(7 * 16 + 7) * 4 + 3] === 255, 'la imagen queda en una tira, sin fondo'); ok(fs.readFileSync(mine).equals(before), 'el archivo original no cambia');
  // 3. JPG y WebP que decodifica el navegador
  for (const type of ['jpeg', 'webp']) {
    const b64 = await w.evaluate(async (k) => { const c = new OffscreenCanvas(200, 100), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 200, 100); g.fillStyle = '#2060ff'; g.fillRect(50, 20, 100, 60); const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/' + k })).arrayBuffer()); return btoa(String.fromCharCode(...b)); }, type), f = S + 'foto.' + type; fs.writeFileSync(f, Buffer.from(b64, 'base64'));
    await w.locator('.panel:not([hidden]) .panelhead button').last().click(); await w.click('.pttabs button:has-text("Mi imagen")'); await w.locator('.ptmaker input[type=file]').setInputFiles(f); await w.waitForTimeout(300);
    ok((await w.locator('.ptmaker label:has-text("Guardar como") input').inputValue()).startsWith('textures/particle/foto'), `${type}: propone el nombre del archivo`); await w.click('dialog button[type=submit]'); await w.waitForSelector('canvas.pixels:visible'); await w.waitForTimeout(300);
  }
  img = await tex('textures/particle/foto'); ok(img.width === 64 && img.height === 32 && img.data[3] === 0, `una foto grande se reduce (${img.width}×${img.height}) y pierde el fondo`);
  // 4. En blanco y pintada a mano, con la partícula actualizada
  await w.keyboard.press('Control+p'); await w.fill('dialog input', 'fuego.particle'); await w.waitForTimeout(150); await w.locator('dialog .pick button').first().click(); await w.waitForSelector('.uvwrap button:visible');
  await w.click('.uvwrap button:has-text("Crear otra textura")'); await w.click('.pttabs button:has-text("Dibujar")'); await w.click('.ptmaker button:has-text("Empezar de nuevo")'); await w.click('.ptshape[data-shape=punto]'); await set('anim', 'crecer'); await set('frames', '4');
  await w.click('.ptmaker button:has-text("pintar a mano")'); await w.waitForSelector('canvas.pixels:visible'); await w.waitForTimeout(400);
  ok(await w.locator('canvas.film:visible').count() === 1, 'el editor enseña la tira en movimiento');
  await w.click('.tool[data-tool=pencil]:visible'); const r = await w.locator('canvas.pixels:visible').boundingBox(); await w.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await w.waitForTimeout(200); await t.shot('ptex-pintar'); await save();
  await w.keyboard.press('Control+p'); await w.fill('dialog input', 'fuego.particle'); await w.waitForTimeout(150); await w.locator('dialog .pick button').first().click(); await w.waitForTimeout(700); await save();
  p = json().description.basic_render_parameters.texture; img = await tex(p); let blue = 0; for (let i = 0; i < img.data.length; i += 4) if (img.data[i] === 59 && img.data[i + 2] === 245) blue++;
  ok(blue === 1 && img.height === 64, 'lo pintado a mano se guarda y la partícula lo usa');
  // 5. Deshacer vuelve a la textura anterior
  ok(await w.locator('.uvwrap .hint:visible').innerText().then((s) => s.includes('16 × 64')), 'el panel enseña la textura nueva');
  // 6. Por capas: preajustes, capas, máscara, variaciones y bucle
  await w.locator('.uvwrap button:has-text("Crear otra textura"):visible').click(); await w.click('.pttabs button:has-text("Por capas")'); await w.waitForTimeout(300); ok(await w.locator('.fxpreset').count() === 9, 'nueve preajustes'); await w.click('.fxpreset[data-preset=circulo]'); await w.waitForTimeout(400); const a = await lit('.ptbig'); ok(a > 3000, 'el círculo mágico se dibuja: ' + a); await t.shot('ptex-capas');
  await w.click('.fxmaker button:has-text("Añadir capa")'); await w.locator('.fxmaker [data-k=how]').selectOption('mascara'); await w.locator('.fxmaker [data-k=scale]').evaluate((e) => { e.value = '0.4'; e.dispatchEvent(new Event('input')); }); await w.waitForTimeout(400); const b = await lit('.ptbig'); ok(b < a / 2 && b > 50, 'la máscara deja ver solo su zona: ' + b); ok(await w.locator('.fxrow').count() === 3, 'tres capas');
  const pb = await w.locator('.ptbig').boundingBox(); await w.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2); await w.mouse.down(); await w.mouse.move(pb.x + pb.width * 0.75, pb.y + pb.height / 2, { steps: 5 }); await w.mouse.up(); await w.waitForTimeout(300); ok(Math.abs(+(await w.locator('.fxmaker [data-k=x]').inputValue()) - 0.5) < 0.06, 'arrastrar en la vista mueve la capa: ' + await w.locator('.fxmaker [data-k=x]').inputValue());
  await w.locator('.fxrow[aria-selected=true] button[title="Quitar capa"]').click(); await w.locator('.fxseeds .ptshape').nth(5).click(); await w.waitForTimeout(300); await t.shot('ptex-semillas'); await w.locator('.ptmaker label:has-text("Guardar como") input').fill('textures/particle/circulo'); await w.click('dialog button[type=submit]'); await w.waitForTimeout(800); await save();
  p = json(); uv = p.components['minecraft:particle_appearance_billboard'].uv; img = await tex('textures/particle/circulo'); ok(img.width === 64 && img.height === 64 * 16 && uv.flipbook.max_frame === 16 && uv.flipbook.loop && p.description.basic_render_parameters.texture === 'textures/particle/circulo', 'la partícula usa la animación en bucle de 16 fotogramas');
} catch (e) { ok(false, e.message.split('\n').slice(0, 4).join(' | ')); await t.shot('ptex-fallo'); }
ok(!t.errors.length, 'sin errores internos ' + t.errors.join(' | ')); const l = await t.toasts(); ok(!l.length, 'sin avisos de error ' + l.join(' | '));
await t.app.evaluate(({ app }) => app.exit(0)).catch(() => {});
console.log(bad ? bad + ' fallos' : 'Todo bien'); process.exit(bad ? 1 : 0);
