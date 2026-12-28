import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compose, packLayers, unpackLayers } from '../src/shared/layers.js';
import { createLayers } from '../src/main/layers.js';
import { tilesOf, flipOf, setFlip, dropFlip, addTile, strip } from '../src/shared/flipbook.js';
import { parseJsonc } from '../src/shared/jsonc.js';

const L = (id, px, o = {}) => ({ id, name: 'c' + id, visible: true, opacity: 1, data: new Uint8ClampedArray(px), ...o }), mix = (l, n = 2) => [...compose(l, n, 1, new Uint8ClampedArray(n * 4))];
test('capas: mezcla exacta y solo dentro de la zona', () => {
  assert.deepEqual(mix([L(1, [9, 8, 7, 0, 10, 20, 30, 128])]), [9, 8, 7, 0, 10, 20, 30, 128], 'una sola capa no pierde nada, ni el color de lo transparente');
  assert.deepEqual(mix([L(1, [0, 0, 0, 255, 0, 0, 0, 255]), L(2, [255, 255, 255, 255, 255, 0, 0, 0], { opacity: 0.5 })]), [128, 128, 128, 255, 0, 0, 0, 255]);
  assert.deepEqual(mix([L(1, [1, 2, 3, 255, 0, 0, 0, 0]), L(2, [9, 9, 9, 255, 9, 9, 9, 255], { visible: false })]), [1, 2, 3, 255, 0, 0, 0, 0]);
  const out = new Uint8ClampedArray(8).fill(77); compose([L(1, [1, 2, 3, 255, 4, 5, 6, 255])], 2, 1, out, [1, 0, 2, 1]); assert.deepEqual([...out], [77, 77, 77, 77, 4, 5, 6, 255]);
});
test('capas: se guardan aparte y vuelven iguales', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'funis-capas-')), s = createLayers(dir, 400), key = 'a'.repeat(40), all = packLayers({ width: 2, height: 1, active: 1, layers: [L(1, [1, 2, 3, 4, 5, 6, 7, 8]), L(2, [8, 7, 6, 5, 4, 3, 2, 1], { opacity: 0.3, visible: false })] });
  try {
    assert.equal(await s.save(key, all), true); const back = unpackLayers(await s.read(key));
    assert.equal(back.active, 1); assert.deepEqual([...back.layers[1].data], [8, 7, 6, 5, 4, 3, 2, 1]); assert.equal(back.layers[1].opacity, 0.3); assert.equal(back.layers[1].visible, false);
    assert.equal(await s.read('b'.repeat(40)), null); await assert.rejects(async () => s.read('../x'), /desconocidas/);
    await s.save('e'.repeat(40), new Uint8Array(1)); assert.ok(await s.read('e'.repeat(40))); await s.save('e'.repeat(40), new Uint8Array(0)); assert.equal(await s.read('e'.repeat(40)), null, 'sin datos se quita');
    fs.writeFileSync(path.join(dir, 'c'.repeat(40) + '.capas'), 'roto'); assert.equal(await s.read('c'.repeat(40)), null);
    fs.writeFileSync(path.join(dir, 'd'.repeat(40) + '.capas'), Buffer.alloc(500)); fs.utimesSync(path.join(dir, 'd'.repeat(40) + '.capas'), 1, 1); await s.prune(); assert.equal(fs.existsSync(path.join(dir, 'd'.repeat(40) + '.capas')), false); assert.ok(await s.read(key));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.equal(unpackLayers(all.slice(0, -1)), null); assert.equal(unpackLayers(new Uint8Array([1, 2])), null);
});
test('texturas de bloque animadas: se da de alta sin tocar lo demás', () => {
  const terrain = { texture_data: { a: { textures: 'textures/blocks/x' }, b: { textures: ['textures/blocks/y', { path: 'textures/blocks/x' }] }, c: { textures: { variations: [{ path: 'textures/blocks/z' }, { path: 'textures/blocks/x' }] } } } };
  assert.deepEqual(tilesOf(terrain, 'textures/blocks/x'), [{ tile: 'a' }, { tile: 'b', index: 1 }, { tile: 'c', variant: 1 }]);
  const old = '[\n\t// mi fuego\n\t{ "flipbook_texture": "textures/blocks/otro", "atlas_tile": "otro" }\n]\n', t = setFlip(old, 'textures/blocks/x', { ticks: 4, blend: false, tile: { tile: 'b', index: 1 } });
  assert.ok(t.includes('// mi fuego')); assert.deepEqual(parseJsonc(t)[1], { flipbook_texture: 'textures/blocks/x', atlas_tile: 'b', atlas_index: 1, ticks_per_frame: 4, blend_frames: false });
  const u = setFlip(t, 'textures/blocks/x', { ticks: 7, blend: true }); assert.equal(flipOf(u, 'textures/blocks/x').ticks_per_frame, 7); assert.equal(flipOf(u, 'textures/blocks/x').blend_frames, true); assert.equal(flipOf(u, 'textures/blocks/x').atlas_tile, 'b');
  assert.deepEqual(parseJsonc(dropFlip(u, 'textures/blocks/x')), parseJsonc(old)); assert.throws(() => setFlip('{', 'a', { tile: { tile: 'a' } }), /errores/);
  assert.equal(parseJsonc(setFlip('', 'textures/blocks/x', { tile: { tile: 'a' } })).length, 1);
  const n = addTile('{"texture_data":{"x":{"textures":"otra"}}}', 'textures/blocks/x', 'x'); assert.equal(n.tile, 'x_2'); assert.equal(parseJsonc(n.text).texture_data.x_2.textures, 'textures/blocks/x'); assert.ok(parseJsonc(addTile('', 'textures/blocks/q', 'q').text).texture_data.q);
  const s = strip({ width: 1, height: 1, data: new Uint8ClampedArray([1, 2, 3, 4]) }, 3); assert.equal(s.height, 3); assert.deepEqual([...s.data.slice(8)], [1, 2, 3, 4]);
});
