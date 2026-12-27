/** Animación avanzada, alineación, GIF y materiales. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/shared/geo.js';
import * as A from '../src/shared/anim.js';
import { solveIk, tipOf, worldAt, place } from '../src/shared/ik.js';
import { encodeGif } from '../src/shared/gif.js';

const id = 'animation.x.y', near = (a, b, e, m) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < e, `${m ?? ''} ${a} ≠ ${b}`));
function leg(rest = [0, 0, 0]) {
  const g = G.newGeo()['minecraft:geometry'][0];
  G.applyOps(g, [{ op: 'add_bone', name: 'body', pivot: [0, 12, 0], rotation: rest }, { op: 'add_bone', name: 'leg', parent: 'body', pivot: [2, 12, 0] }, { op: 'add_cube', bone: 'leg', origin: [1, 6, -1], size: [2, 6, 2] }, { op: 'add_bone', name: 'shin', parent: 'leg', pivot: [2, 6, 0] }, { op: 'add_cube', bone: 'shin', origin: [1, 0, -1], size: [2, 6, 2] }]);
  return g;
}

test('la cinemática inversa lleva la punta al sitio', () => {
  for (const rest of [[0, 0, 0], [20, 35, -10]]) for (const target of [[2, 2, -4], [4, 3, 3], [2, 4, 0]]) {
    const g = leg(rest), j = A.newAnimations();
    A.animOps(j, [{ op: 'create', id }]);
    const at0 = (n) => A.poseOf(j.animations[id], n, 0.5), w0 = worldAt(g, G.boneOf(g, 'body'), at0), goal = place(w0, target);
    A.animOps(j, [{ op: 'ik', id, geo: g, bone: 'shin', chain: 2, time: 0.5, target: goal }]);
    const shin = G.boneOf(g, 'shin'), e = place(worldAt(g, shin, (n) => A.poseOf(j.animations[id], n, 0.5)), tipOf(shin));
    near(e, goal, 0.1, 'punta');
  }
  // Fuera de alcance: se estira hacia allí sin romperse
  const r = solveIk(leg(), { bone: 'shin', chain: 2, target: [2, -40, 0] }, () => ({ rotation: [0, 0, 0], position: [0, 0, 0] }));
  assert.ok(r.every((x) => x.rotation.every(Number.isFinite)));
});

test('curvas de aceleración, conversión de expresiones y retraso', () => {
  const j = A.newAnimations(), rot = () => j.animations[id].bones.a.rotation;
  A.animOps(j, [{ op: 'create', id, length: 1 }, { op: 'keys', id, bone: 'a', channel: 'rotation', keys: [[0, [0, 0, 0]], [1, [100, 0, 0]]] }, { op: 'ease', id, bone: 'a', channel: 'rotation', time: 0, curve: 'in_quad' }]);
  const mid = (t) => A.sample(A.keysOf(rot()), t)[0];
  assert.ok(Math.abs(mid(0.5) - 25) < 1 && mid(0) === 0 && mid(1) === 100);
  const f = A.curveOf([0.42, 0, 0.58, 1]);
  assert.ok(Math.abs(f(0.5) - 0.5) < 1e-6 && f(0.2) < 0.2 && f(0) < 1e-6 && f(1) > 1 - 1e-6);
  assert.throws(() => A.animOps(j, [{ op: 'ease', id, bone: 'a', channel: 'rotation', time: 1, curve: 'in_quad' }]), /otra después/);
  assert.throws(() => A.animOps(j, [{ op: 'ease', id, bone: 'a', channel: 'rotation', time: 0, curve: 'constructor' }]), /Curva desconocida/);
  A.animOps(j, [{ op: 'constant', id, bone: 'b', channel: 'rotation', value: ['math.sin(q.anim_time * 360) * 20', 0, 0] }, { op: 'bake', id }]);
  const k = A.keysOf(j.animations[id].bones.b.rotation);
  assert.ok(k.length > 5 && k.length < 22 && Math.abs(A.sample(k, 0.25)[0] - 20) < 0.3);
  assert.throws(() => A.animOps(j, [{ op: 'bake', id }]), /ninguna expresión/);
  A.animOps(j, [{ op: 'delay', id, bones: ['b'], offset: 0.25 }]);
  assert.ok(Math.abs(A.sample(A.keysOf(j.animations[id].bones.b.rotation), 0.5)[0] - 20) < 0.5);
  // La interpolación suave pasa por encima de la recta, como en el juego
  const s = A.sample(A.keysOf(A.fromKeys([[0, 0], [1, 10], [2, 10], [3, 0]].map(([t, x]) => ({ t, pre: [x, 0, 0], post: [x, 0, 0], ease: 'smooth' })))), 1.5)[0];
  assert.ok(s > 10.5, String(s));
});

test('alinear y repartir piezas también dentro de huesos girados', () => {
  const g = G.newGeo()['minecraft:geometry'][0], X = (i) => { const c = G.cubesOf(g.bones[0])[i], l = G.cubeCorners(c).map((v) => G.toWorld(g, g.bones[0], v)[0]); return [Math.min(...l), Math.max(...l)]; };
  G.applyOps(g, [{ op: 'add_bone', name: 'a', rotation: [0, 90, 0] }, { op: 'add_cube', bone: 'a', origin: [0, 0, 0], size: [2, 2, 2] }, { op: 'add_cube', bone: 'a', origin: [0, 0, 7], size: [2, 2, 4] }, { op: 'add_cube', bone: 'a', origin: [0, 0, 20], size: [2, 2, 2] }]);
  const items = [0, 1, 2].map((index) => ({ bone: 'a', index }));
  G.applyOps(g, [{ op: 'distribute', axis: 'x', items }]);
  const l = [0, 1, 2].map(X).sort((a, b) => a[0] - b[0]);
  assert.ok(Math.abs((l[1][0] - l[0][1]) - (l[2][0] - l[1][1])) < 0.01);
  G.applyOps(g, [{ op: 'align', axis: 'x', to: 'min', items }]);
  assert.ok([0, 1, 2].every((i) => Math.abs(X(i)[0] - X(2)[0]) < 0.01));
  assert.throws(() => G.applyOps(g, [{ op: 'align', axis: 'x', items: [items[0]] }]), /al menos dos/);
});

test('GIF: cabecera, tamaño y fotogramas que se pueden decodificar', async () => {
  const W = 40, H = 30, frames = [0, 1, 2].map((n) => { const d = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) d.set([(i * 7 + n * 40) & 255, (i >> 2) & 255, n * 90, i % 11 ? 255 : 0], i * 4); return d; }), b = await encodeGif(frames, W, H, 20);
  assert.equal(String.fromCharCode(...b.slice(0, 6)), 'GIF89a');
  assert.equal(b.at(-1), 0x3b);
  // Decodificador LZW mínimo para comprobar que cada fotograma trae todos sus píxeles
  let p = 13 + 768 + 19, seen = 0;
  while (b[p] !== 0x3b) {
    p += 8 + 10 + 1; const data = [];
    while (b[p]) { data.push(...b.slice(p + 1, p + 1 + b[p])); p += b[p] + 1; }
    p++;
    let bits = 0, n = 0, i = 0, size = 9, table = [], prev = null, count = 0;
    for (;;) {
      while (n < size) { bits |= data[i++] << n; n += 8; }
      const c = bits & ((1 << size) - 1); bits >>= size; n -= size;
      if (c === 257) break;
      if (c === 256) { table = Array.from({ length: 258 }, (_, k) => 1); size = 9; prev = null; continue; }
      const len = c < table.length ? table[c] : prev + 1;
      count += len;
      if (prev !== null && table.length < 4096) table.push(prev + 1);
      if (table.length === 1 << size && size < 12) size++;
      prev = len;
    }
    assert.equal(count, W * H); seen++;
  }
  assert.equal(seen, 3);
});
