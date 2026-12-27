import test from 'node:test';
import assert from 'node:assert/strict';
import { SHAPES, ANIMS, SIZES, LOOPS, DEFAULTS, clean, drawTexture, uvFor, guessSheet, fromImage } from '../src/shared/particletex.js';

const alpha = (t, f = 0) => { let n = 0; for (let i = 0; i < t.fw * t.fh; i++) n += t.data[(f * t.fw * t.fh + i) * 4 + 3]; return n / 255; };

test('todas las formas dibujan algo, caben en la imagen y salen siempre igual', () => {
  const seen = new Set();
  for (const [shape] of SHAPES) for (const size of SIZES) {
    const t = drawTexture({ shape, size, soft: 0.2 });
    assert.equal(t.data.length, size * size * 4);
    const n = alpha(t);
    if (shape === 'vacio') { assert.equal(n, 0); continue; }
    assert.ok(n > size * size * 0.05 && n <= size * size, `${shape} ${size}: ${n}`);
    assert.deepEqual(t.data, drawTexture({ shape, size, soft: 0.2 }).data);
    if (size === 32) seen.add(Buffer.from(t.data).toString('base64'));
  }
  assert.equal(seen.size, SHAPES.length - 1, 'no hay dos formas iguales');
});

test('las formas con simetría la conservan', () => {
  for (const shape of ['punto', 'cuadro', 'rombo', 'destello', 'estrella', 'anillo', 'gota', 'corazon', 'hoja', 'copo', 'runa']) {
    const { data, fw: n } = drawTexture({ shape, size: 32, soft: 0.2 });
    for (let y = 0; y < n; y++) for (let x = 0; x < n / 2; x++) assert.ok(Math.abs(data[(y * n + x) * 4 + 3] - data[(y * n + n - 1 - x) * 4 + 3]) <= 1, `${shape} ${x},${y}`);
  }
});

test('animaciones: fotogramas distintos, sin ninguno vacío y con su flipbook', () => {
  for (const [anim] of ANIMS) {
    const t = drawTexture({ shape: 'estrella', size: 16, anim, frames: 6, noise: 0.3 }), uv = uvFor(t, 12);
    if (anim === 'ninguna') { assert.equal(t.frames, 1); assert.equal(uv, undefined); continue; }
    assert.equal(t.height, 96);
    for (let f = 0; f < 6; f++) assert.ok(alpha(t, f) > 0, `${anim} fotograma ${f} vacío`);
    assert.notDeepEqual(t.data.slice(0, 1024), t.data.slice(1024, 2048));
    assert.deepEqual(uv.flipbook, { base_UV: [0, 0], size_UV: [16, 16], step_UV: [0, 16], frames_per_second: 12, max_frame: 6, stretch_to_lifetime: !LOOPS.has(anim), loop: LOOPS.has(anim) });
    assert.equal(uv.texture_height, 96);
  }
});

test('los valores raros no rompen nada', () => {
  const D = clean({});
  assert.deepEqual(clean({ shape: 'constructor', size: 7, inner: 'rojo', soft: NaN, frames: 'x', anim: '__proto__' }), D);
  assert.equal(clean({ anim: 'girar', frames: 999 }).frames, 32);
  assert.equal(D.size, DEFAULTS.size);
});

const sheet = (cols, rows, n, solid = false) => { const width = cols * n, height = rows * n, data = new Uint8ClampedArray(width * height * 4); for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const f = Math.floor(y / n) * cols + Math.floor(x / n), edge = x % n === 0 || y % n === 0; data.set(edge ? (solid ? [0, 0, 0, 255] : [0, 0, 0, 0]) : [f * 10 + 20, 200, 100, 255], (y * width + x) * 4); } return { width, height, data }; };

test('imagen propia: una hoja en cuadrícula queda en una tira y en su orden', () => {
  const t = fromImage(sheet(3, 2, 8), { cols: 3, rows: 2, loop: true });
  assert.deepEqual([t.width, t.height, t.frames, t.fw, t.fh], [8, 48, 6, 8, 8]);
  for (let f = 0; f < 6; f++) assert.equal(t.data[((f * 8 + 4) * 8 + 4) * 4], f * 10 + 20);
  assert.equal(uvFor(t).flipbook.loop, true);
  assert.equal(fromImage(sheet(3, 2, 8), { cols: 3, rows: 2, count: 4 }).frames, 4);
  assert.deepEqual(guessSheet({ width: 64, height: 16 }), { cols: 4, rows: 1 });
  assert.deepEqual(guessSheet({ width: 16, height: 80 }), { cols: 1, rows: 5 });
  assert.deepEqual(guessSheet({ width: 200, height: 100, lossy: true }), { cols: 1, rows: 1 });
  assert.deepEqual(guessSheet({ width: 30, height: 20 }), { cols: 1, rows: 1 });
});

test('imagen propia: sin cambios queda idéntica, se reduce sin bordes oscuros y se quita el fondo', () => {
  const s = sheet(1, 1, 16), same = fromImage(s);
  for (let i = 0; i < s.data.length; i += 4) if (s.data[i + 3]) assert.deepEqual([...same.data.slice(i, i + 4)], [...s.data.slice(i, i + 4)]);
  const small = fromImage(s, { max: 8 });
  assert.deepEqual([small.width, small.height], [8, 8]);
  assert.deepEqual([...small.data.slice(0, 3)], [20, 200, 100], 'el borde transparente no ensucia el color');
  const cut = fromImage(sheet(1, 1, 16, true), { cut: 0.05 });
  assert.equal(cut.data[3], 0); assert.equal(cut.data[(5 * 16 + 5) * 4 + 3], 255);
  const wide = fromImage({ width: 40, height: 20, data: new Uint8ClampedArray(3200).fill(255) }, { max: 10 });
  assert.deepEqual([wide.width, wide.height], [10, 5]);
});

test('imagen propia: los repartos imposibles se explican', () => {
  const s = sheet(1, 1, 16);
  assert.throws(() => fromImage(s, { cols: 3 }), /no se puede repartir/);
  assert.throws(() => fromImage(s, { cols: 0 }), /no caben/);
  assert.throws(() => fromImage(s, { rows: 99 }), /no caben/);
});
