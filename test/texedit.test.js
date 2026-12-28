import { test } from 'node:test'; import assert from 'node:assert/strict';
import * as T from '../src/shared/texedit.js'; import * as P from '../src/shared/paint.js'; import * as G from '../src/shared/geo.js'; import * as V from '../src/shared/variants.js';
import { compose, effective, mixColor, packLayers, unpackLayers, MODES } from '../src/shared/layers.js'; import { encodeGray, decodePng } from '../src/shared/image.js';
const img = (w, h, l) => ({ width: w, height: h, data: new Uint8ClampedArray(l.flatMap((c) => P.parseColor(c))) }), hexes = (i) => Array.from({ length: i.data.length / 4 }, (_, k) => (i.data[k * 4 + 3] ? P.hexOf([...i.data.slice(k * 4, k * 4 + 4)]) : '-'));
const put = (i, d) => ({ ...i, data: d });

test('ajustes: sin cambios queda idéntico, y tono, invertir, curva y paleta hacen lo que dicen', () => {
  const i = img(4, 1, ['#c81e1e', '#808080', '#00000000', '#1e64c880']);
  assert.deepEqual([...T.adjust(i, {})], [...i.data]); assert.ok(T.isFlat({ curve: [[0, 0], [255, 255]] })); assert.ok(!T.isFlat({ hue: 5 }));
  assert.deepEqual(hexes(put(i, T.adjust(i, { hue: 120 }))), ['#1ec81e', '#808080', '-', '#c81e6480'], 'girar 120° lleva el rojo al verde y respeta la transparencia');
  assert.deepEqual(hexes(put(i, T.adjust(i, { hue: 360 }))), hexes(i)); assert.deepEqual(hexes(put(i, T.adjust(put(i, T.adjust(i, { invert: true })), { invert: true }))), hexes(i), 'invertir dos veces vuelve al principio');
  assert.equal(hexes(put(i, T.adjust(i, { saturation: -100 })))[0].slice(1, 3), hexes(put(i, T.adjust(i, { saturation: -100 })))[0].slice(3, 5)); assert.equal(hexes(put(i, T.adjust(i, { saturation: 100 })))[1], '#808080', 'un gris no coge color');
  assert.deepEqual(hexes(put(i, T.adjust(i, { hue: 120 }, new Uint8Array([0, 0, 0, 1])))).slice(0, 3), hexes(i).slice(0, 3), 'fuera de la zona no cambia nada');
  const lim = T.adjust(i, { palette: ['#ff0000', '#0000ff'] }); assert.deepEqual(hexes(put(i, lim)), ['#ff0000', '#0000ff', '-', '#0000ff80']);
  const c = T.curveTable([[0, 0], [64, 128], [255, 255]]); assert.equal(c[64], 128); for (let k = 1; k < 256; k++) assert.ok(c[k] >= c[k - 1], 'la curva no baja donde los puntos suben'); assert.deepEqual([...T.curveTable([])].slice(0, 3), [0, 1, 2]);
});
test('selecciones: varita, lazo, sumar, restar, ampliar y reducir', () => {
  const i = img(5, 1, ['#ff0000', '#f00505', '#00ff00', '#ff0000', '#00000000']);
  assert.deepEqual([...T.wandMask(i, 0, 0, 0)], [1, 0, 0, 0, 0]); assert.deepEqual([...T.wandMask(i, 0, 0, 20)], [1, 1, 0, 0, 0]); assert.deepEqual([...T.wandMask(i, 0, 0, 20, false)], [1, 1, 0, 1, 0]); assert.deepEqual([...T.wandMask(i, 4, 0, 255)], [0, 0, 0, 0, 1], 'lo transparente va aparte');
  const l = T.lassoMask(8, 8, [[1, 1], [6, 1], [6, 6], [1, 6]]); assert.deepEqual(T.maskBounds(l, 8, 8), { box: [1, 1, 7, 7], n: 36 }); assert.equal(T.maskBounds(T.lassoMask(8, 8, [[3, 3]]), 8, 8).n, 1);
  const b = T.boxMask(8, 8, [2, 2, 4, 4]); assert.equal(T.maskBounds(T.mixMask(l, b, 'sub'), 8, 8).n, 32); assert.equal(T.maskBounds(T.mixMask(b, l, 'and'), 8, 8).n, 4); assert.equal(T.maskBounds(T.mixMask(b, T.boxMask(8, 8, [0, 0, 1, 1]), 'add'), 8, 8).n, 5);
  assert.equal(T.maskBounds(T.growMask(b, 8, 8, 1), 8, 8).n, 12); assert.equal(T.maskBounds(T.growMask(l, 8, 8, -1), 8, 8).n, 16); assert.equal(T.maskBounds(T.growMask(b, 8, 8, -1), 8, 8), null);
  assert.deepEqual(T.maskEdges(b, 8, 8), [[2, 2, 4, 2], [2, 4, 4, 4], [2, 2, 2, 4], [4, 2, 4, 4]]);
});
test('paletas: ida y vuelta en cada formato, orden, creación y cambio de colores', () => {
  const l = ['#112233', '#ff0000', '#00ff80'];
  for (const k of ['gpl', 'hex', 'pal']) assert.deepEqual(T.readPalette(T.printPalette(l, k, 'Mía')), l, k); assert.deepEqual(T.readPalette('["#112233","ff0000"]'), l.slice(0, 2)); assert.deepEqual(T.readPalette(';paint.net\n;Paint\nFF112233'), ['#112233']); assert.throws(() => T.readPalette('hola'), /colores/);
  assert.deepEqual(T.sortPalette(['#ffffff', '#000000', '#808080']), ['#000000', '#808080', '#ffffff']); for (const k of T.SCHEMES) assert.ok(T.makePalette('#3377cc', k).length >= 5);
  assert.deepEqual(T.pairPalettes(['#ffffff', '#000000'], ['#0000ff', '#000022', '#aaaaff']), [['#000000', '#000022'], ['#ffffff', '#aaaaff']]);
  const i = img(3, 1, ['#ff0000', '#f50000', '#00ff00']), r = T.swapColors(i, [['#ff0000', '#0000ff'], ['#00ff00', '#00ff00']]); assert.deepEqual(hexes(put(i, r.data)), ['#0000ff', '#0000ff', '#00ff00']); assert.equal(r.n, 2);
  assert.deepEqual(hexes(put(i, T.swapColors(i, [['#ff0000', '#0000ff']], { exact: true }).data)), ['#0000ff', '#f50000', '#00ff00']);
});
test('capas: modos de mezcla, grupos y archivo de trabajo', () => {
  const L = (id, px, o) => ({ id, name: 'c' + id, visible: true, opacity: 1, data: new Uint8ClampedArray(px), ...o }), mix = (l, g) => [...compose(effective(l, g), 1, 1, new Uint8ClampedArray(4))];
  assert.deepEqual(mix([L(1, [200, 100, 50, 255]), L(2, [128, 128, 128, 255], { mode: 'multiply' })]), [100, 50, 25, 255]); assert.deepEqual(mix([L(1, [200, 100, 50, 255]), L(2, [100, 200, 0, 255], { mode: 'add' })]), [255, 255, 50, 255]);
  assert.deepEqual(mix([L(1, [0, 0, 0, 0]), L(2, [9, 8, 7, 200], { mode: 'multiply' })]), [9, 8, 7, 200], 'sobre lo vacío se ve tal cual'); assert.deepEqual(mix([L(1, [200, 100, 50, 255]), L(2, [0, 0, 0, 255], { mode: 'multiply', opacity: 0.5 })]), [100, 50, 25, 255]);
  for (const m of MODES) for (const v of mixColor(m, [10, 250, 90], [200, 3, 128])) assert.ok(v >= 0 && v <= 255.01, m);
  const g = [{ id: 7, name: 'Luces', visible: true, opacity: 0.5 }], two = [L(1, [0, 0, 0, 255]), L(2, [200, 200, 200, 255], { group: 7, mode: 'screen', lock: true })]; assert.deepEqual(mix(two, g), [100, 100, 100, 255]); assert.deepEqual(mix(two, [{ ...g[0], visible: false }]), [0, 0, 0, 255]);
  const back = unpackLayers(packLayers({ width: 1, height: 1, layers: two, active: 1, groups: g, print: 'abc' })); assert.deepEqual(back.groups, g); assert.equal(back.print, 'abc'); assert.deepEqual([back.layers[1].mode, back.layers[1].lock, back.layers[1].group], ['screen', true, 7]); assert.equal(back.layers[0].mode, 'normal');
});
const box = (origin, size, uv) => ({ origin, size, uv }), model = (cubes, w = 32, h = 32) => ({ description: { identifier: 'geometry.x', texture_width: w, texture_height: h }, bones: [{ name: 'a', pivot: [0, 0, 0], cubes }] });
test('UV: el dibujo va con la pieza, lo compartido no se borra y lo que sobra se limpia', () => {
  const g0 = model([box([0, 0, 0], [4, 4, 4], [0, 0]), box([5, 0, 0], [4, 4, 4], [0, 0])]), one = P.paintOps(P.newImage(32, 32), g0, [{ op: 'fill', material: 'noise', color: '#cc8844' }]), g1 = structuredClone(g0); G.applyOps(g1, [{ op: 'set_uv', bone: 'a', index: 1, uv: [16, 0] }]);
  const face = (g, im, index) => P.regions(g, im, { index }).map((z) => Array.from({ length: z.w * z.h }, (_, k) => P.getPx(im, ...z.at(k % z.w, Math.floor(k / z.w))).join()));
  const out = T.carry(g0, one, g1); assert.deepEqual(face(g1, out, 0), face(g0, one, 0), 'la otra pieza conserva su dibujo'); assert.deepEqual(face(g1, out, 1), face(g0, one, 1), 'y la movida se lo lleva');
  const g2 = structuredClone(g1); G.applyOps(g2, [{ op: 'set_uv', bone: 'a', index: 1, uv: [16, 16] }]); const o2 = T.carry(g1, out, g2); assert.deepEqual(face(g2, o2, 1), face(g1, out, 1)); assert.equal(T.unusedMask(o2, [g2]).some(Boolean), false, 'el sitio viejo queda limpio');
  assert.ok(T.unusedMask(o2, [g1]).some(Boolean)); assert.equal(T.unusedMask(o2, [g1, g2]).some(Boolean), false, 'cuenta todos los modelos que usan la textura');
  assert.equal(P.paintOps(structuredClone(o2), g1, [{ op: 'clean' }]).data.some((v, i) => i % 4 === 3 && v && T.unusedMask(o2, [g1])[(i - 3) / 4]), false);
});
test('piezas nuevas: se colocan en sitio libre sin tocar lo pintado y la textura crece si hace falta', () => {
  const g = model([box([0, 0, 0], [8, 8, 8], [0, 0]), box([0, 9, 0], [4, 4, 4], [0, 0]), { origin: [0, 14, 0], size: [6, 6, 6], uv: { north: { uv: [0, 0], uv_size: [6, 6] }, up: { uv: [40, 40], uv_size: [6, 6] } } }]), im = P.paintOps(P.newImage(32, 32), g, [{ op: 'fill', index: 0, color: '#556677' }]);
  assert.deepEqual(T.unplaced(g, im).map((x) => [x.index, x.why]), [[0, 'shared'], [1, 'shared'], [2, 'outside']]);
  const items = [{ bone: 'a', index: 1 }, { bone: 'a', index: 2 }], r = T.placePieces(g, items), g1 = structuredClone(g); G.applyOps(g1, r.ops); assert.equal(r.width, 32); assert.ok(r.height > 32);
  const big = { width: 32, height: r.height, data: new Uint8ClampedArray(32 * r.height * 4) }; big.data.set(im.data); const t = T.templateOn(g1, big, items); assert.deepEqual([...t.data.slice(0, 32 * 16 * 4)], [...im.data.slice(0, 32 * 16 * 4)], 'lo pintado sigue igual'); assert.deepEqual(T.unplaced(g1, t), []);
  assert.deepEqual(Object.keys(G.cubesOf(g1.bones[0])[2].uv).sort(), ['north', 'up'], 'no aparecen caras que no estaban');
});
test('PBR: normales, alturas de un canal, MER y texture_set', async () => {
  const flat = new Uint8ClampedArray(9).fill(100), n = T.normalFrom(flat, 3, 3); assert.deepEqual([...n.data.slice(0, 4)], [128, 128, 255, 255]);
  const slope = Uint8ClampedArray.from([0, 60, 120, 0, 60, 120, 0, 60, 120]), up = T.normalFrom(slope, 3, 3, { strength: 2 }); assert.ok(up.data[16] < 128, 'sube hacia la derecha: mira a la izquierda'); assert.equal(up.data[17], 128);
  const v = Uint8ClampedArray.from([0, 0, 0, 60, 60, 60, 120, 120, 120]), a = T.normalFrom(v, 3, 3).data[17], b = T.normalFrom(v, 3, 3, { down: true }).data[17]; assert.ok(a > 128 && b < 128); assert.equal(T.normalFrom(slope, 3, 3, { zone: Int32Array.from([1, 2, 3, 1, 2, 3, 1, 2, 3]) }).data[16], 128, 'el relieve no pasa de una cara a otra');
  const png = await encodeGray({ width: 3, height: 3, data: slope }); assert.equal(png[25], 0, 'un solo canal'); const back = await decodePng(png); assert.deepEqual([...back.data.slice(0, 12)], [0, 0, 0, 255, 60, 60, 60, 255, 120, 120, 120, 255]);
  const mer = T.setMer(P.newImage(2, 1), [255, undefined, 95], new Uint8Array([1, 0])); assert.deepEqual([...mer.data], [255, 0, 95, 255, 0, 0, 0, 0]);
  assert.deepEqual(T.textureSet({ color: 'x', mer: 'x_mer', normal: 'x_normal' })['minecraft:texture_set'], { color: 'x', metalness_emissive_roughness: 'x_mer', normal: 'x_normal' }); assert.throws(() => T.textureSet({ color: 'x', normal: 'a', heightmap: 'b' }), /a la vez/);
});
test('Claude: ajustar y cambiar paleta solo donde se pide', () => {
  const g = model([box([0, 0, 0], [4, 4, 4], [0, 0]), box([5, 0, 0], [4, 4, 4], [16, 0])]), im = P.paintOps(P.newImage(32, 32), g, [{ op: 'fill', color: '#cc2222', shading: 0 }]), was = im.data.slice(), at = (x, y) => P.hexOf(P.getPx(im, x, y));
  P.paintOps(im, g, [{ op: 'adjust', index: 1, hue: 120 }]); assert.equal(P.getPx(im, 5, 5).join(), [...was.slice((5 * 32 + 5) * 4, (5 * 32 + 5) * 4 + 4)].join()); assert.notEqual(at(21, 5), at(5, 5)); assert.throws(() => P.paintOps(im, g, [{ op: 'adjust' }]), /Di qué ajustar/);
  P.paintOps(im, g, [{ op: 'recolor', from: [at(5, 5)], to: ['#123456'], index: 0 }]); assert.equal(at(5, 5), '#123456');
});
test('variantes: se suman sin romper lo que había', () => {
  const client = { format_version: '1.10.0', 'minecraft:client_entity': { description: { identifier: 'demo:lobo', textures: { default: 'textures/entity/lobo' }, render_controllers: ['controller.render.wolf'] } } }, wolf = { geometry: 'Geometry.default', materials: [{ '*': 'Material.default' }], textures: ['Texture.default'], overlay_color: { r: 1 } };
  const a = V.addSkin(client, wolf, null, { name: 'negro', path: 'textures/entity/lobo_negro' }), d = a.client['minecraft:client_entity'].description, rc = a.controllers.render_controllers[a.id]; assert.deepEqual(d.render_controllers, [a.id]); assert.equal(a.skins, 2); assert.deepEqual(rc.arrays.textures['Array.variantes'], ['Texture.default', 'Texture.negro']); assert.equal(rc.textures[0], 'Array.variantes[query.variant]'); assert.deepEqual(rc.overlay_color, { r: 1 });
  const b = V.addSkin(a.client, rc, a.controllers, { name: 'gris', path: 'textures/entity/lobo_gris' }); assert.equal(b.skins, 3); assert.equal(Object.keys(b.controllers.render_controllers).length, 1); assert.throws(() => V.addSkin(b.client, null, b.controllers, { name: 'Gris', path: 'x' }), /ya tiene/);
  const s = V.spawnSkins({ 'minecraft:entity': { description: {}, events: { 'minecraft:entity_spawned': { add: { component_groups: ['demo:bebe'] } } } } }, 2), ev = s['minecraft:entity'].events['minecraft:entity_spawned']; assert.deepEqual(ev.sequence[0], { add: { component_groups: ['demo:bebe'] } }); ev.sequence[1].randomize[0].weight = 9;
  const s3 = V.spawnSkins(s, 3)['minecraft:entity']; assert.equal(s3.events['minecraft:entity_spawned'].sequence.length, 2); assert.deepEqual(s3.events['minecraft:entity_spawned'].sequence[1].randomize.map((x) => x.weight), [9, 1, 1]); assert.deepEqual(s3.component_groups.variante_2, { 'minecraft:variant': { value: 2 } });
});
