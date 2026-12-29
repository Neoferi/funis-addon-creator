/** Interfaces oficiales en un juego simulado: condiciones, listas, plantillas completas, varios jugadores y desconexión. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { game } from './juego.js';
import * as U from '../src/shared/ui.js';
import * as F from '../src/shared/uiforms.js';
import { filesOf } from '../src/shared/systems.js';

const manifest = (ui, server) => JSON.stringify({ format_version: 2, header: { name: 'x', uuid: 'a', version: [1, 0, 0], min_engine_version: [1, 26, 70] }, modules: [{ type: 'data', uuid: 'b', version: [1, 0, 0] }], dependencies: [{ module_name: '@minecraft/server', version: server }, { module_name: '@minecraft/server-ui', version: ui }] });
/** Genera el script de unos diseños y lo arranca. live: con paneles en vivo. */
async function boot(designs, { live = true, systems = [] } = {}) {
  const files = { 'manifest.json': live ? manifest('2.4.0', '2.12.0') : manifest('2.0.0', '2.1.0') };
  for (const id of ['comun', ...systems]) Object.assign(files, filesOf(id, 'demo'));
  const r = await U.buildUi(designs, { read: async (p, f) => (p === 'BP' ? files[f] ?? null : null), exists: (p, f) => p === 'BP' && f in files });
  for (const w of r.writes) if (w.pack === 'BP') files[w.path] = w.data;
  const g = game(), code = Object.fromEntries(Object.entries(files).map(([k, v]) => [k, v])), { ui } = g.load(code)('scripts/funis_ui.js');
  g.start();
  return { g, ui, async open(p, id) { ui.open(p, id); await g.idle(); }, texts: (p) => g.seen(p)?.buttons.map((b) => b.text.replace(/§./g, '')) ?? [], script: files['scripts/funis_ui.js'] };
}
const set = (k, live, id = k) => U.templateSet(k, { ns: 'demo', id, live }), money = (g, p, n) => { const o = g.api.world.scoreboard; (o.getObjective('monedas') ?? o.addObjective('monedas')).setScore(p, n); }, coins = (g, p) => g.boards.get('monedas')?.get(p.id);
const both = (name, f) => { for (const live of [true, false]) test(`${name} (${live ? 'panel en vivo' : 'formularios clásicos'})`, () => f(live)); };

both('condiciones: el motivo se ve, lo oculto no sale y el servidor lo vuelve a mirar', async (live) => {
  const d = U.normalize({ target: live ? 'custom-form' : 'forms', kind: 'menu', ns: 'demo', id: 'm', items: [
    { type: 'button', id: 'a', text: 'Nivel', keep: true, action: { type: 'command', command: 'say a' }, need: [{ type: 'level', min: 5, take: true }], reason: 'Nivel 5' },
    { type: 'button', id: 'b', text: 'Secreto', action: { type: 'command', command: 'say b' }, need: [{ type: 'tag', tag: 'vip' }], fail: 'hide' },
    { type: 'button', id: 'c', text: 'Espera', keep: true, wait: 10, action: { type: 'command', command: 'say c' } }] });
  const { g, open, texts } = await boot([d], { live }), p = g.join('Ana');
  await open(p, 'm'); assert.deepEqual(texts(p), ['Nivel\nNivel 5', 'Espera']);
  if (!live) { await g.press(p, 'Nivel'); assert.deepEqual([g.ran, p.chat.at(-1)], [[], 'Nivel 5']); }
  p.level = 7; p.addTag('vip'); await g.idle(12); if (!live) { p.screen.done({}); await g.idle(); await open(p, 'm'); }
  assert.deepEqual(texts(p), ['Nivel', 'Secreto', 'Espera']);
  await g.press(p, 'Nivel'); assert.deepEqual([g.ran, p.level], [['say a'], 2]);
  await g.idle(6); await g.press(p, 'Espera'); await g.idle(6);
  assert.match(texts(p).at(-1), /Espera \d+ s/); if (!live) { await g.press(p, 'Espera'); } assert.equal(g.ran.filter((c) => c === 'say c').length, 1);
  await g.idle(210); if (!live) await g.press(p, 'Espera'); await g.idle(); await g.press(p, 'Espera'); assert.equal(g.ran.filter((c) => c === 'say c').length, 2);
  // La pantalla decía que sí, pero al pulsar ya no lo cumple
  if (!live) { p.screen.done({}); await g.idle(); await open(p, 'm'); }
  p.tags.delete('vip'); const seen = g.seen(p).buttons.find((b) => /Secreto/.test(b.text)); if (seen) { p.screen.press(seen.i); await g.idle(); } assert.ok(!g.ran.includes('say b')); assert.deepEqual(g.log, []);
});

both('lista larga: páginas, búsqueda sin acentos, categorías y compra', async (live) => {
  const { g, open, texts } = await boot(set('official_market', live, 't'), { live }), p = g.join('Ana'); money(g, p, 50); p.level = 3;
  await open(p, 't'); const rows = () => texts(p).filter((t) => /monedas/.test(t)).map((t) => t.split('\n')[0]);
  assert.deepEqual(rows(), ['Pan', 'Manzana', 'Galleta', 'Filete', 'Hierro', 'Oro']);
  const f = p.screen, part = (k, n = 0) => f.parts.filter((x) => x.type === k)[n];
  if (live) { part('multiButtonRow').a[0][1].onClick(); } else await g.press(p, 'Siguiente');
  assert.deepEqual(rows(), ['Esmeralda', 'Diamante', '16 × Trigo', '4 × Cuero', '8 × Carbón']);
  assert.match(texts(p).find((t) => /Diamante/.test(t)), /Necesitas nivel 10/);
  if (live) { part('textField').a[1].setData('carbon'); assert.deepEqual(rows(), ['8 × Carbón']); part('textField').a[1].setData('nada'); assert.deepEqual(rows(), []); part('textField').a[1].setData(''); part('dropdown').a[1].setData(2); } else { await g.press(p, 'Buscar'); p.screen.done({ values: ['carbon', 0] }); await g.idle(); assert.deepEqual(rows(), ['8 × Carbón']); await g.press(p, 'Buscar'); p.screen.done({ values: ['', 2] }); await g.idle(); }
  assert.deepEqual(rows(), ['Hierro', 'Oro', 'Esmeralda', 'Diamante']);
  await g.press(p, 'Hierro'); await g.idle(5); await g.press(p, 'Hierro'); await g.idle(5); await g.press(p, 'Hierro');
  assert.deepEqual([coins(g, p), p.bag.count('minecraft:iron_ingot')], [10, 2]); assert.equal(p.chat.at(-1), 'No tienes suficiente'); assert.deepEqual(g.log, []);
});

test('doble pulsación en un panel: solo cuenta una', async () => {
  const { g, open } = await boot(set('official_market', true, 't')), p = g.join('Ana'); money(g, p, 500); await open(p, 't');
  const pan = g.seen(p).buttons.find((b) => /Pan/.test(b.text)); p.screen.press(pan.i); p.screen.press(pan.i); await g.idle();
  assert.equal(p.bag.count('minecraft:bread'), 1);
});

both('desconexión con el menú abierto: ni errores ni nada guardado, y puede volver', async (live) => {
  for (const k of ['official_market', 'official_form', 'official_confirm', 'official_menu']) {
    const { g, open } = await boot(set(k, live, 'm'), { live }), p = g.join('Ana'), q = g.join('Luis'); await open(p, 'm'); await open(q, 'm'); assert.ok(p.screen && q.screen, k);
    g.leave(p); await g.idle(30); assert.deepEqual(g.log, [], k); assert.ok(q.screen, 'el otro jugador sigue');
    const r = g.rejoin(p); r.screen = null; await open(r, 'm'); assert.ok(r.screen, k);
  }
  // Se va mientras se le pregunta algo
  const { g, open } = await boot(set('official_market', live, 'm'), { live }), p = g.join('Ana'); money(g, p, 900); p.level = 30; await open(p, 'm');
  if (live) p.screen.parts.find((x) => x.type === 'multiButtonRow').a[0][1].onClick(); else await g.press(p, 'Siguiente');
  await g.press(p, 'Diamante'); assert.match(g.seen(p).texts.join(), /¿Comprar Diamante/); g.leave(p); await g.idle(10); assert.deepEqual([g.log, coins(g, p)], [[], 900]);
});

both('UserBusy y abrir dos veces: se espera y no se amontonan', async (live) => {
  const { g, open } = await boot(set('official_menu', live, 'm'), { live }), p = g.join('Ana'); p.busy = 3; await open(p, 'm'); await open(p, 'm'); assert.ok(!p.screen); await g.idle(30); assert.ok(p.screen); const f = p.screen; await open(p, 'm'); assert.equal(p.screen, f);
});

both('diálogo con ramas: avanzar, volver y no repetir el camino', async (live) => {
  const { g, open, texts } = await boot(set('official_dialog', live, 'd'), { live }), p = g.join('Ana'); await open(p, 'd');
  await g.press(p, '¿Quién eres?'); await g.press(p, '¿Y tu trabajo?'); assert.match(texts(p)[0], /Darle el trigo\nTe falta trigo/); await g.press(p, 'Volver'); assert.equal(g.seen(p).title, '¿Quién eres?'); await g.press(p, 'Volver'); assert.match(g.seen(p).texts.join(), /Hace días/);
  p.level = 20; await g.idle(12); await g.press(p, 'Un secreto'); if (!live) { /* se abrió sin nivel: la primera pulsación usa el estado de ahora */ } assert.match(g.seen(p).texts.join(), /vieja torre/); await g.press(p, 'Volver'); assert.match(g.seen(p).texts.join(), /Hace días/); await g.press(p, 'Adiós'); assert.equal(p.screen, null); assert.deepEqual(g.log, []);
});

both('clases y equipos: una sola elección, plazas limitadas', async (live) => {
  const { g, open, texts } = await boot([...set('official_classes', live, 'c'), ...set('official_teams', live, 'e')], { live }), p = g.join('Ana'); await open(p, 'c');
  assert.equal(texts(p).length, 4); await g.press(p, 'Mago'); await g.press(p, 'Sí'); assert.deepEqual([...p.tags], ['clase_mago']); assert.ok(g.ran.includes('give @s golden_apple 2'));
  await open(p, 'c'); assert.deepEqual(texts(p), ['Dejar mi clase\n50 monedas\nNecesitas 50 monedas']); assert.match(g.seen(p).texts.join(), /Eres Mago|Eres §eMago/);
  for (let i = 0; i < 4; i++) g.join('J' + i).addTag('equipo_rojo');
  const q = g.join('Luis'); await open(q, 'e'); assert.match(texts(q)[0], /4 de 4\nLleno/); await g.press(q, 'Azul'); assert.ok(q.hasTag('equipo_azul')); await g.idle(12); assert.match(texts(q)[1], /1 de 4/); assert.deepEqual(g.log, []);
});

both('panel de administración: solo operadores, y el nombre elegido no cambia el comando', async (live) => {
  const { g, open, texts } = await boot(set('official_admin', live, 'a'), { live }), p = g.join('Ana'), q = g.join('Luis "x" @a'); await open(p, 'a'); assert.ok(!p.screen); assert.equal(p.chat.at(-1), 'Solo para operadores');
  await open(p, 'a_jugador'); assert.ok(!p.screen, 'tampoco por la puerta de atrás');
  p.commandPermissionLevel = 1; await open(p, 'a'); assert.equal(texts(p).length, 4); await g.press(p, q.name); assert.equal(g.seen(p).title, q.name); await g.press(p, 'Traerlo'); assert.equal(g.ran.at(-1), 'tp "Luis x a" @s');
  await g.idle(5); await g.press(p, 'Vaciar'); await g.press(p, 'No'); assert.ok(!g.ran.some((c) => /^clear/.test(c))); assert.deepEqual(g.log, []);
});

both('bestiario: cada ficha se abre al vencer a la criatura y la cuenta se conserva', async (live) => {
  const { g, open } = await boot(set('official_bestiary', live, 'b'), { live }); let p = g.join('Ana'); g.kill(g.mob('minecraft:zombie', { x: 0, y: 64, z: 0 }), p); g.kill(g.mob('minecraft:cow', { x: 0, y: 64, z: 0 }), p);
  g.leave(p); p = g.rejoin(p); await open(p, 'b'); assert.match(g.seen(p).buttons[0].text, /Vencidas: 1$/); assert.match(g.seen(p).buttons[1].text, /Vence a una/); await g.press(p, 'Zombi'); assert.match(g.seen(p).texts.join(), /Arde con el sol/); assert.deepEqual(JSON.parse(p.getDynamicProperty('demo:ui_kills')), { 'minecraft:zombie': 1 });
});

both('ajustes: se guardan por jugador y vuelven a salir puestos', async (live) => {
  const { g, ui, open } = await boot(set('official_settings', live, 's'), { live }); let p = g.join('Ana'); await open(p, 's');
  const field = (k, n = 0) => p.screen.parts.filter((x) => x.type === k)[n];
  if (live) { field('toggle').a[1].setData(false); field('dropdown').a[1].setData(2); field('textField').a[1].setData('Anita'); await g.press(p, 'Guardar'); } else { p.screen.done({ values: [false, true, 80, 2, 'Anita'] }); await g.idle(); }
  assert.deepEqual(ui.saved(p, 's'), { avisos: false, musica: true, volumen: 80, dificultad: 'Difícil', apodo: 'Anita' });
  g.leave(p); p = g.rejoin(p); await open(p, 's'); if (live) assert.equal(field('dropdown').a[1].getData(), 2); else { assert.equal(field('dropdown').a[2].defaultValueIndex, 2); assert.equal(field('toggle').a[1].defaultValue, false); assert.equal(field('toggle').a[1].tooltip, 'Mensajes del addon en el chat'); }
  assert.deepEqual(g.log, []);
});

both('misiones y economía: usan los sistemas de juego si el addon los tiene', async (live) => {
  const shop = U.uiOps(set('official_shop', live, 't')[0], [{ op: 'set', id: 'comprar_bread', action: { objective: '@economia' } }, { op: 'set', id: 'saldo', text: '{score:@economia}' }]);
  const { g, open, texts } = await boot([...set('official_missions', live, 'm'), shop], { live, systems: ['economia', 'misiones', 'guardado'] }), p = g.join('Ana'); await open(p, 'm');
  assert.match(texts(p)[0], /Primeros pasos\nDisponibles/); assert.match(texts(p)[1], /Te falta hacer otra/); await g.press(p, 'Primeros pasos'); await g.idle(12); assert.match(g.seen(p).buttons[0].text, /0 \/ 3/);
  for (let i = 0; i < 3; i++) g.kill(g.mob('minecraft:zombie', { x: 0, y: 64, z: 0 }), p); if (!live) { p.screen.done({}); await g.idle(); await open(p, 'm'); } else await g.idle(12);
  await g.press(p, 'Primeros pasos'); await g.idle(12); assert.match(texts(p)[0], /Hechas/); assert.match(texts(p)[1], /Leñador\nDisponibles/); p.screen.done({}); await g.idle();
  await open(p, 't'); const saldo = () => Number(g.seen(p).texts.find(Boolean)), before = saldo(); assert.ok(before > 5); await g.press(p, 'Pan'); await g.idle(12); assert.equal(saldo(), before - 5); assert.deepEqual(g.log, []);
});

test('condiciones: cada clase, al derecho y al revés, y las que decide un script', async () => {
  const kinds = { score: { objective: 'monedas', min: 3 }, item: { item: 'minecraft:apple', amount: 2 }, tag: { tag: 'a' }, property: { property: 'demo:x', op: 'min', value: 4 }, count: { tag: 'a', op: 'min', amount: 1 }, operator: {}, script: { name: 's' }, level: { min: 2 } };
  const d = U.normalize({ target: 'custom-form', ns: 'demo', id: 'm', items: Object.entries(kinds).flatMap(([type, o]) => [{ type: 'button', id: type, text: type, need: [{ type, ...o }], fail: 'hide' }, { type: 'button', id: 'no_' + type, text: 'no ' + type, need: [{ type, ...o, not: true }], fail: 'hide' }]) });
  const { g, ui, open, texts } = await boot([d]), p = g.join('Ana'); let yes = false; ui.test('s', () => yes); await open(p, 'm'); assert.deepEqual(texts(p), Object.keys(kinds).map((k) => 'no ' + k));
  yes = true; money(g, p, 3); g.give(p, 'minecraft:apple', 2); p.addTag('a'); p.setDynamicProperty('demo:x', 5); p.commandPermissionLevel = 2; p.level = 2; await g.idle(12); assert.deepEqual(texts(p), Object.keys(kinds)); assert.deepEqual(g.log, []);
});

test('nuevo y clásico: ida y vuelta sin perder el contenido', () => {
  for (const k of Object.keys(F.FORM_TEMPLATES)) { const a = U.fromTemplate(k, { ns: 'demo', id: k }), b = U.fromTemplate(k, { ns: 'demo', id: k, live: true }); assert.equal(b.target, 'custom-form', k); const c = F.classic(b); assert.ok(c, k); if (a.target === 'forms') assert.deepEqual({ ...U.normalize(c), send: 0 }, { ...a, send: 0 }, k); }
  assert.equal(U.canLive(manifest('2.4.0', '2.12.0')), true); assert.equal(U.canLive(manifest('2.0.0', '2.1.0')), false); assert.equal(U.canLive('{"header":{"min_engine_version":[1,26,30]}}'), true); assert.equal(U.canLive('{"header":{"min_engine_version":[1,21,100]}}'), false); assert.equal(U.canLive('roto'), false);
});

test('revisión: avisa de sistemas que faltan, datos vacíos y pagos dobles; las filas se editan de una en una', () => {
  const p = (d, o) => U.checkDesign(d, { screens: [], ...o }).map((x) => x.message).join('\n');
  assert.match(p(set('official_missions')[0], { systems: { misiones: false } }), /«Misiones»/); assert.equal(p(set('official_missions')[0], { systems: { misiones: true } }), '');
  let d = set('official_market')[0]; d = U.uiOps(d, [{ op: 'entry', list: 'objetos', id: 'bread', need: [{ type: 'score', min: 2, take: true }, { type: 'tag' }] }, { op: 'entry', list: 'objetos', id: 'apple', remove: true }, { op: 'entry', list: 'objetos', id: 'nueva', at: 0, text: 'Nueva', action: { type: 'event' } }]);
  const l = d.items.find((e) => e.type === 'list').entries; assert.deepEqual([l[0].id, l.length, l.some((x) => x.id === 'apple')], ['nueva', 11, false]); assert.match(p(d), /cobra dos veces/); assert.match(p(d), /fila «Pan[\s\S]*etiqueta/); assert.match(p(d), /nombre del aviso/);
  assert.throws(() => U.uiOps(d, [{ op: 'entry', list: 'objetos', id: 'no', remove: true }]), /No existe la fila/); assert.throws(() => U.normalize({ ...d, items: [{ type: 'button', need: [{ type: 'nada' }] }] }), /Condición desconocida/);
});

// Miraba «tick % 6» dentro de una tarea de cada 3 ticks: si empezaba desfasada, la barra no salía nunca
test('la barra de jefe sale al acercarse, sigue su vida y se va al morir o al alejarse, empiece cuando empiece', async () => {
  for (const wait of [0, 1, 2, 3, 4, 5]) {
    const { g } = await boot([U.fromTemplate('boss', { ns: 'demo', id: 'jefe' })]), p = g.join('Ana'), said = () => p.titles.map(([t]) => t), last = (end) => said().filter((t) => /(ON|OFF)$/.test(t)).at(-1)?.endsWith(end) === true;
    g.pass(80 + wait); assert.ok(!said().length, 'sin jefe no sale'); const b = g.mob('minecraft:wither', { ...p.location, x: p.location.x + 5 }); g.pass(40);
    assert.ok(last('ON'), `espera ${wait}: sale`); assert.ok(said().some((t) => /wither$/i.test(t)), 'enseña el nombre'); p.titles.length = 0; b.hp = b.max / 2; g.pass(20); assert.ok(said().length > 0, 'la vida cambia');
    b.location = { ...p.location, x: p.location.x + 200 }; g.pass(40); assert.ok(last('OFF'), 'se aleja'); b.location = { ...p.location }; g.pass(40); assert.ok(last('ON')); g.kill(b, p); g.pass(40); assert.ok(last('OFF'), 'muere'); assert.deepEqual(g.log, []);
  }
});
