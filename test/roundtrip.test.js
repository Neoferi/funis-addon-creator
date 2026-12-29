/** Abrir, cambiar una cosa y guardar: lo demás tiene que quedar letra por letra. Con todos los archivos de Minecraft instalados. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { patchJson, rewriteJson, sameJson } from '../src/shared/jsonpatch.js';
import { parseJsonc, tryJsonc } from '../src/shared/jsonc.js';
import * as G from '../src/shared/geo.js';
import * as A from '../src/shared/anim.js';
import { toBbmodel, fromBbmodel, bbLosses } from '../src/shared/bbmodel.js';

const RP = 'libs/vanilla/resource_pack/', installed = fs.existsSync(RP);
const list = (d) => (installed ? fs.readdirSync(RP + d, { recursive: true }).map(String).filter((x) => x.endsWith('.json')).map((x) => path.join(RP + d, x)) : []);
/** Líneas del original que ya no están, sin contar repetidas. */
const lost = (a, b) => { const n = new Map(); for (const l of b.split('\n')) n.set(l, (n.get(l) ?? 0) + 1); return a.split('\n').filter((l) => { const k = n.get(l) ?? 0; n.set(l, k - 1); return k <= 0; }); };

test('escribir solo lo que cambia: comentarios, orden, sangría y números', () => {
  const src = '{\r\n  // uno\r\n  "a": 1.0, // al lado\r\n  "raro": { "x": [1, 2, 3], },\r\n\r\n  /* dos */\r\n  "l": [\r\n    { "n": 1 }, // primero\r\n    // el segundo\r\n    { "n": 2, "z": 1e2 },\r\n    { "n": 3 }\r\n  ]\r\n}\r\n';
  const go = (f) => { const j = parseJsonc(src); f(j); const t = patchJson(src, [], j, '  '); assert.deepEqual(parseJsonc(t), j); assert.ok(!/[^\r]\n/.test(t), 'mismos saltos de línea'); return t; };
  assert.equal(go(() => {}), src);
  assert.equal(go((j) => { j.l[1].n = 5; }), src.replace('"n": 2', '"n": 5'));
  assert.equal(go((j) => { j.l.splice(1, 1); }), src.replace('    { "n": 2, "z": 1e2 },\r\n', ''));
  assert.equal(go((j) => { j.l.pop(); }), src.replace('1e2 },\r\n    { "n": 3 }', '1e2 }'));
  assert.equal(go((j) => { j.l.shift(); }), src.replace('    { "n": 1 }, // primero\r\n', ''));
  assert.match(go((j) => { j.l.push({ n: 4 }); }), /\{ "n": 3 \},\r\n {4}\{\r\n {6}"n": 4\r\n {4}\}\r\n {2}\]/);
  assert.match(go((j) => { j.l.splice(1, 0, { n: 9 }); }), /\/\/ primero\r\n {4}\{\r\n {6}"n": 9\r\n {4}\},\r\n {4}\/\/ el segundo/);
  assert.equal(go((j) => { delete j.a; }), src.replace('  "a": 1.0, // al lado\r\n', ''));
  assert.equal(go((j) => { delete j.l; j.m = 7; }), src.replace(/"l": \[[\s\S]*\]\r\n/, '"m": 7\r\n'));
  for (const t of [go((j) => { j.l = []; }), go((j) => { j.nuevo = [1]; }), go((j) => { j.raro.x[1] = 'q.a'; }), go((j) => { delete j.l; })]) for (const c of ['// uno', '// al lado', '/* dos */', '1.0']) assert.ok(t.includes(c), c);
});
test('escribir solo lo que cambia: claves repetidas', () => {
  const src = '{ "a": 1, "b": 2, "a": 3, "c": 4 }', go = (v) => patchJson(src, [], v);
  assert.equal(go({ a: 3, b: 5, c: 4 }), src.replace('2', '5')); assert.equal(go({ a: 9, b: 2, c: 4 }), src.replace('3', '9'));
  for (const v of [{ b: 2, c: 4 }, { a: 3, b: 2 }, { z: 1 }, {}]) assert.deepEqual(parseJsonc(go(v)), v);
});
test('escribir solo lo que cambia: mil cambios al azar dan siempre el valor pedido', () => {
  let s = 7; const rnd = (n) => (s = (s * 48271) % 2147483647) % n, make = (d) => (d < 1 || !rnd(3) ? [1, 'a', null, true, 2.5, '//no', '],'][rnd(7)] : rnd(2) ? Array.from({ length: rnd(5) }, () => make(d - 1)) : Object.fromEntries(Array.from({ length: rnd(5) }, () => ['k' + rnd(6), make(d - 1)])));
  const mix = (v, d) => (!rnd(6) ? make(d) : Array.isArray(v) ? v.flatMap((x) => (!rnd(6) ? [] : !rnd(6) ? [make(d - 1), x] : [mix(x, d - 1)])) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).flatMap(([k, x]) => (!rnd(6) ? [] : !rnd(8) ? [['n' + rnd(9), x]] : [[k, mix(x, d - 1)]]))) : v);
  const print = (v, ind) => { const i2 = ind + ' '.repeat(rnd(3)), nl = rnd(3) ? '\n' + i2 : ' ', c = () => (rnd(4) ? '' : rnd(2) ? '/* , ] */' : ' // }, x\n' + i2), l = Array.isArray(v) ? v.map((x) => print(x, i2)) : v && typeof v === 'object' ? Object.entries(v).map(([k, x]) => JSON.stringify(k) + c() + ':' + print(x, i2)) : null; return l ? (Array.isArray(v) ? '[' : '{') + c() + l.map((x, i) => nl + c() + x + c() + (i < l.length - 1 || !rnd(4) ? ',' : '') + c()).join('') + (Array.isArray(v) ? ']' : '}') : JSON.stringify(v); };
  for (let i = 0; i < 3000; i++) { const a = { r: make(4) }, text = print(a, ''), b = { r: mix(a.r, 3) }; if (tryJsonc(text) === null) continue; const out = patchJson(text, [], b, ' '); assert.ok(sameJson(parseJsonc(out), b), text + '\n=>\n' + out); assert.equal(patchJson(text, [], a, ' '), text); }
});
test('animación: tocar una clave no cambia ninguna otra', { skip: !installed }, () => {
  let files = 0, changed = 0;
  for (const f of list('animations')) {
    const raw = fs.readFileSync(f, 'utf8'), json = tryJsonc(raw); if (!json?.animations) continue; files++;
    const spot = Object.entries(json.animations).flatMap(([id, a]) => Object.entries(a.bones ?? {}).flatMap(([bone, b]) => A.CHANNELS.filter((c) => b?.[c] && typeof b[c] === 'object' && !Array.isArray(b[c]) && !b[c].vector).map((c) => ({ id, bone, channel: c, keys: A.keysOf(b[c]) }))))[0];
    assert.equal(rewriteJson(raw, structuredClone(json)), raw, f);
    if (!spot) continue; changed++;
    const k = spot.keys.at(-1), j = structuredClone(json); A.animOps(j, [{ op: 'keys', keep: true, id: spot.id, bone: spot.bone, channel: spot.channel, keys: [[k.t, [1.25, 2.5, 3.75], k.ease]] }]);
    const track = (o) => o.animations[spot.id].bones[spot.bone][spot.channel], was = Object.entries(track(json)), now = track(j), last = was.reduce((a, b) => (parseFloat(b[0]) > parseFloat(a[0]) ? b : a))[0];
    for (const [t, v] of was) if (t !== last) assert.deepEqual(now[t], v, `${f} ${t}`);
    assert.equal(Object.keys(now).length, was.length, f);
    const out = rewriteJson(raw, j), gone = lost(raw, out);
    assert.ok(gone.length <= 12, `${f}: ${gone.length} líneas distintas\n${gone.slice(0, 5).join('\n')}`);
  }
  assert.ok(files > 100 && changed > 40, `${files} ${changed}`);
});
test('animación: mover, copiar y quitar claves con salto o con campos ajenos', () => {
  const make = () => ({ format_version: '1.8.0', animations: { 'animation.a': { animation_length: 2, bones: { b: { rotation: { 0: [0, 0, 0], '0.5': { pre: [1, 1, 1], post: [5, 5, 5], x_editor: 'nota' }, 1: { post: [6, 6, 6], lerp_mode: 'bezier' }, '1.4999999': [7.123456, 0, 0] } } } } } });
  const go = (...ops) => { const j = make(); A.animOps(j, ops.map((o) => ({ id: 'animation.a', bone: 'b', channel: 'rotation', ...o }))); return j.animations['animation.a'].bones.b.rotation; }, src = make().animations['animation.a'].bones.b.rotation;
  assert.deepEqual(go({ op: 'move_keys', by: 0.1, keys: [{ bone: 'b', channel: 'rotation', time: 0.5 }] }), { 0: [0, 0, 0], '0.6': src['0.5'], 1: src[1], '1.4999999': src['1.4999999'] });
  assert.deepEqual(go({ op: 'keys', keep: true, keys: [[0.5, [9, 9, 9], 'linear']] })['0.5'], { pre: [1, 1, 1], post: [9, 9, 9], x_editor: 'nota' });
  assert.deepEqual(go({ op: 'keys', keys: [[1, [8, 8, 8], 'linear']] })[1], { post: [8, 8, 8], lerp_mode: 'bezier' });
  assert.deepEqual(go({ op: 'remove_key', time: 1 }), { 0: [0, 0, 0], '0.5': src['0.5'], '1.4999999': src['1.4999999'] });
  // Un salto se puede quitar, y al mover la clave que lo sostiene no queda una sombra en la siguiente
  const j = { animations: { 'animation.a': { bones: {} } } }, r = (...ops) => { A.animOps(j, ops.map((o) => ({ id: 'animation.a', bone: 'b', channel: 'rotation', ...o }))); return A.keysOf(j.animations['animation.a'].bones.b.rotation).map((k) => [k.t, k.pre[0], k.post[0], k.ease]); };
  assert.deepEqual(r({ op: 'keys', keys: [[0, [0, 0, 0], 'step'], [1, [4, 0, 0]], [2, [8, 0, 0]]] }), [[0, 0, 0, 'step'], [1, 0, 4, 'linear'], [2, 8, 8, 'linear']]);
  assert.deepEqual(r({ op: 'keys', keys: [[0, [0, 0, 0], 'linear']] })[1], [1, 4, 4, 'linear']);
});
test('modelos: mover un cubo deja igual lo demás', { skip: !installed }, () => {
  let files = 0, old = 0; const kinds = new Set(['minecraft:geometry']);
  for (const f of list('models')) {
    const raw = fs.readFileSync(f, 'utf8'), json = tryJsonc(raw); if (!json) continue;
    if (!Array.isArray(json['minecraft:geometry'])) { old++; continue; } // formato antiguo: el programa lo convierte entero
    files++;
    const j = structuredClone(json), g = j['minecraft:geometry'].find((x) => x.bones?.some((b) => b.cubes?.length)); if (!g) continue;
    const b = g.bones.find((x) => x.cubes?.length); G.applyOps(g, [{ op: 'set_cube', bone: b.name, index: 0, origin: b.cubes[0].origin.map((x) => x + 1) }]);
    const out = rewriteJson(raw, j), gone = lost(raw, out);
    assert.deepEqual(parseJsonc(out), j, f); assert.ok(gone.length <= 8, `${f}: ${gone.length} líneas\n${gone.slice(0, 12).join('\n')}`);
  }
  assert.ok(files > 60 && kinds.size, `${files} actuales, ${old} antiguos`); console.log(`# modelos: ${files} con el formato actual, ${old} con el antiguo`);
});
test('modelos antiguos: al convertirlos no se pierde ningún hueso, cubo ni campo', { skip: !installed }, () => {
  let n = 0;
  for (const f of list('models')) {
    const j = tryJsonc(fs.readFileSync(f, 'utf8')); if (!j || Array.isArray(j['minecraft:geometry']) || Object.keys(j).some((k) => k.startsWith('geometry.') && k.includes(':'))) continue;
    const src = structuredClone(j), up = G.upgrade(j)['minecraft:geometry'];
    for (const g of up) { const o = src[g.description.identifier]; n++; assert.equal(g.bones.length, (o.bones ?? []).length, f); g.bones.forEach((b, i) => { const { bind_pose_rotation, ...rest } = o.bones[i]; for (const [k, v] of Object.entries(rest)) if (k !== 'rotation') assert.deepEqual(b[k], v, `${f} ${b.name}.${k}`); if (bind_pose_rotation && !rest.rotation) assert.ok(b.rotation || b.cubes, f); }); }
  }
  assert.ok(n > 40, String(n));
});
test('.bbmodel: ida y vuelta de todos los modelos', { skip: !installed }, () => {
  let n = 0; const six = (x) => JSON.parse(JSON.stringify(x), (_, v) => (typeof v === 'number' ? G.round(v, 5) : v)), turn = (c) => { const r = G.vec(c.rotation); return r.some(Boolean) ? r : null; };
  const norm = (g) => six(g.bones.map((b) => ({ name: b.name.toLowerCase(), parent: b.parent && b.parent.toLowerCase() !== b.name.toLowerCase() ? b.parent.toLowerCase() : null, pivot: G.vec(b.pivot), rotation: G.vec(b.rotation), binding: b.binding ?? '', locators: Object.fromEntries(Object.entries(b.locators ?? {}).map(([k, v]) => [k, G.vec(Array.isArray(v) ? v : v?.offset)])), cubes: G.cubesOf(b).map((c) => ({ o: G.vec(c.origin), s: G.vec(c.size), i: +(c.inflate ?? b.inflate) || 0, r: turn(c), uv: G.faceUv(c, G.vec(c.size), c.mirror ?? b.mirror ?? false) })) })).sort((a, b) => (a.name < b.name ? -1 : 1)));
  for (const f of list('models')) {
    let j; try { j = G.upgrade(tryJsonc(fs.readFileSync(f, 'utf8'))); } catch { continue; }
    for (const g of j['minecraft:geometry']) {
      if (!g.bones?.length || new Set(g.bones.map((b) => b.name.toLowerCase())).size !== g.bones.length) continue;
      const back = fromBbmodel(JSON.parse(JSON.stringify(toBbmodel(structuredClone(g), n % 2 ? new Uint8Array([1]) : null))), 'x').geo['minecraft:geometry'][0]; n++;
      assert.deepEqual(norm(back), norm(g), `${f} ${g.description.identifier}`);
      for (const k of ['visible_bounds_width', 'visible_bounds_height']) if (g.description[k]) assert.equal(back.description[k], g.description[k], f);
    }
  }
  assert.ok(n > 180, String(n));
  const g = G.newGeo('geometry.a')['minecraft:geometry'][0]; g.bones.push({ name: 'a', texture_meshes: [{}], neverRender: true, raro: 1 }); assert.equal(bbLosses(g).length, 3); g.bones = [{ name: 'a' }]; assert.deepEqual(bbLosses(g), []);
});
test('todos los JSON de Minecraft: guardar sin cambios los deja idénticos, y un cambio toca solo su línea', { skip: !installed }, () => {
  let n = 0;
  for (const dir of ['libs/vanilla/resource_pack/', 'libs/vanilla/behavior_pack/']) for (const f of fs.readdirSync(dir, { recursive: true }).map(String).filter((x) => x.endsWith('.json'))) {
    const raw = fs.readFileSync(dir + f, 'utf8'), j = tryJsonc(raw); if (!j || Array.isArray(j) || raw.length > 400000) continue; n++;
    assert.equal(rewriteJson(raw, structuredClone(j)), raw, f);
    j.zz_prueba = { a: [1, 2] }; const t = rewriteJson(raw, j); assert.deepEqual(parseJsonc(t), j, f); assert.ok(lost(raw, t).length <= 1, f);
    delete j.zz_prueba; const back = rewriteJson(t, j); assert.deepEqual(parseJsonc(back), j, f); assert.ok(lost(raw, back).length <= 1, f);
  }
  assert.ok(n > 2000, String(n));
});
