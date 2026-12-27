/** Asistente: los dos formatos de IA contra servidores simulados en este equipo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createAssistant, checkUrl } from '../src/main/ai.js';
import { TOOLS, checkInput } from '../src/main/tools.js';
import { GUIDES } from '../src/shared/guides.js';
import * as G from '../src/shared/geo.js';
import { PAINT_OPS } from '../src/shared/paint.js';
import { ANIM_OPS } from '../src/shared/anim.js';
import { UI_OPS, TEMPLATES } from '../src/shared/ui.js';

/** Servidor que responde por turnos con lo que diga cada función. */
async function fake(turns) {
  const seen = [];
  const s = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => { const body = b ? JSON.parse(b) : null; seen.push({ url: req.url, headers: req.headers, body }); turns[Math.min(seen.length, turns.length) - 1](res, body); }); });
  await new Promise((y) => s.listen(0, '127.0.0.1', y));
  return { url: `http://127.0.0.1:${s.address().port}`, seen, close: () => { s.closeAllConnections(); s.close(); } };
}
const sse = (res, list, named) => { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); for (const x of list) res.write((named ? `event: ${x.type}\n` : '') + 'data: ' + (typeof x === 'string' ? x : JSON.stringify(x)) + '\n\n'); res.end(); };
const say = (text) => (res) => sse(res, [{ choices: [{ delta: { content: text.slice(0, 3) } }] }, { choices: [{ delta: { content: text.slice(3) }, finish_reason: 'stop' }] }, '[DONE]']);
const use = (name, args, stop = 'tool_calls') => (res) => { const a = typeof args === 'string' ? args : JSON.stringify(args); sse(res, [{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name, arguments: a.slice(0, 5) }, extra_content: { google: { thought_signature: 'xyz' } } }] } }] }, { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: a.slice(5) } }] }, finish_reason: stop }] }, '[DONE]']); };
const claude = (blocks, stop_reason) => (res) => sse(res, [{ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 1 } } }, ...blocks.flatMap((b, index) => [{ type: 'content_block_start', index, content_block: b.type === 'text' ? { type: 'text', text: '' } : b.type === 'thinking' ? { type: 'thinking', thinking: '', signature: '' } : { ...b, input: {} } }, { type: 'content_block_delta', index, delta: b.type === 'text' ? { type: 'text_delta', text: b.text } : b.type === 'thinking' ? { type: 'thinking_delta', thinking: b.thinking } : { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } }, ...(b.type === 'thinking' ? [{ type: 'content_block_delta', index, delta: { type: 'signature_delta', signature: 'firma' } }] : []), { type: 'content_block_stop', index }]), { type: 'message_delta', delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 5 } }, { type: 'message_stop' }], true);

function make(url, over = {}, call = async () => ({ text: 'hecho', images: [] })) {
  const events = [], calls = [];
  const a = createAssistant({ fetch, tools: { call: (n, i, ctx) => { calls.push([n, i]); return call(n, i, ctx); } }, config: () => ({ provider: 'custom', url, model: 'm', effort: 'medium', vision: true, auto: true, lang: 'es', ...over }), key: () => 'clave-secreta-123', emit: (e) => { events.push(e); if (e.type === 'approve') setTimeout(() => a.answer(e.n, over.reply ?? 'yes')); }, hasProject: () => true, undoFile: async () => null });
  return { a, events, calls };
}

test('direcciones: la clave solo viaja cifrada o dentro del equipo', () => {
  assert.equal(checkUrl('https://x.com/v1'), null);
  assert.equal(checkUrl('http://127.0.0.1:11434/v1'), null);
  for (const u of ['http://x.com/v1', 'http://127.0.0.1.x.com', 'file:///c', 'https://a:b@x.com', 'nada']) assert.ok(checkUrl(u), u);
});

test('formato OpenAI: herramienta, resultado y respuesta', async () => {
  const s = await fake([use('read_file', { pack: 'BP', path: 'a.json' }), say('Listo ñ')]), { a, events, calls } = make(s.url + '/v1');
  try {
    assert.equal(await a.run('hola'), 'Listo ñ');
    assert.deepEqual(calls, [['read_file', { pack: 'BP', path: 'a.json' }]]);
    const m = s.seen[1].body.messages;
    assert.equal(m.at(-1).role, 'tool');
    assert.equal(m.at(-2).tool_calls[0].extra_content.google.thought_signature, 'xyz');
    assert.equal(s.seen[0].headers.authorization, 'Bearer clave-secreta-123');
    assert.ok(!JSON.stringify(events).includes('clave-secreta'));
  } finally { s.close(); }
});

test('una llamada cortada o con datos falsos no se ejecuta', async () => {
  const s = await fake([use('write_file', '{"pack":"BP","pa', 'length'), use('write_file', { pack: 'XX', path: 'a', content: '' }), use('borrar_todo', {}), say('fin')]), { a, calls } = make(s.url);
  try { await a.run('x'); assert.equal(calls.length, 0); assert.match(s.seen[2].body.messages.at(-1).content, /pack.*BP, RP/); assert.match(s.seen[3].body.messages.at(-1).content, /No existe/); } finally { s.close(); }
});

test('pide permiso para escribir y respeta un no', async () => {
  const w = { pack: 'BP', path: 'a.json', content: '{}' };
  for (const [reply, n] of [['no', 0], ['yes', 2], ['all', 2]]) {
    const s = await fake([use('write_file', w), use('write_file', w), say('fin')]), { a, events, calls } = make(s.url, { auto: false, reply });
    try { await a.run('x'); assert.equal(calls.length, n); assert.equal(events.filter((e) => e.type === 'approve').length, reply === 'all' ? 1 : 2); } finally { s.close(); }
  }
});

test('revisa su trabajo antes de terminar', async () => {
  const s = await fake([use('edit_model', { path: 'models/entity/a.geo.json', ops: [] }), say('ya'), use('render_model', { model: 'models/entity/a.geo.json' }), say('revisado')]);
  const { a, events } = make(s.url, {}, async (n, i, ctx) => { if (n === 'render_model') ctx.onRender(i.model); return { text: 'ok', images: [] }; });
  try { assert.equal(await a.run('x'), 'revisado'); assert.equal(events.filter((e) => e.type === 'review').length, 1); assert.match(JSON.stringify(s.seen[2].body.messages.at(-1)), /render_model/); } finally { s.close(); }
});

test('errores claros, sin enseñar la clave', async () => {
  for (const [code, body, re] of [[401, { error: { message: 'bad key clave-secreta-123' } }, /clave no es válida/], [400, { error: { message: 'm does not support tools' } }, /herramientas/], [404, 'no', /modelo/], [400, { error: { message: 'maximum context length is 4096' } }, /memoria/]]) {
    const s = await fake([(res) => { res.writeHead(code); res.end(typeof body === 'string' ? body : JSON.stringify(body)); }]), { a } = make(s.url);
    try { await assert.rejects(a.run('x'), (e) => re.test(e.message) && !e.message.includes('clave-secreta')); assert.equal(a.busy, false); } finally { s.close(); }
  }
  const { a } = make('http://127.0.0.1:9', { provider: 'ollama' });
  await assert.rejects(a.run('x'), /Ollama no responde/);
});

test('no sigue redirecciones con la clave', async () => {
  const other = await fake([say('robada')]), s = await fake([(res) => { res.writeHead(307, { Location: other.url + '/chat/completions' }); res.end(); }]), { a } = make(s.url);
  try { await assert.rejects(a.run('x')); assert.equal(other.seen.length, 0); } finally { s.close(); other.close(); }
});

test('detener a mitad', async () => {
  const s = await fake([(res) => { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write('data: {"choices":[{"delta":{"content":"a"}}]}\n\n'); }, say('sigo')]), { a, events } = make(s.url);
  try { const p = a.run('x'); setTimeout(() => a.stop(), 150); await assert.rejects(p, /Detenido/); assert.equal(events.at(-1).stopped, true); assert.equal(await a.run('otra'), 'sigo'); } finally { s.close(); }
});

test('Claude: petición correcta, razonamiento intacto e imágenes', async () => {
  const s = await fake([claude([{ type: 'thinking', thinking: 'pienso' }, { type: 'tool_use', id: 't1', name: 'render_model', input: { model: 'a.geo.json' } }], 'tool_use'), claude([{ type: 'text', text: 'Hecho' }], 'end_turn')]);
  const { a, events } = make(s.url, { provider: 'claude', model: 'claude-opus-5-6' }, async () => ({ text: 'foto', images: [new Uint8Array([1, 2])] }));
  try {
    assert.equal(await a.run('hola', { newRefs: [{ label: 'frente', png: new Uint8Array([9]) }] }), 'Hecho');
    const b = s.seen[0].body, m = s.seen[1].body.messages;
    assert.deepEqual([b.thinking.type, b.output_config.effort, b.fallbacks, b.stream], ['adaptive', 'medium', 'default', true]);
    for (const k of ['temperature', 'top_p', 'tool_choice', 'budget_tokens']) assert.equal(b[k], undefined);
    assert.equal(s.seen[0].headers['anthropic-beta'], 'server-side-fallback-2026-07-01');
    assert.equal(s.seen[0].headers.authorization ?? 'Bearer ' + s.seen[0].headers['x-api-key'], 'Bearer clave-secreta-123');
    assert.equal(b.messages[0].content[1].type, 'image');
    assert.deepEqual([m[1].content[0].thinking, m[1].content[0].signature], ['pienso', 'firma']);
    assert.equal(m[2].content[0].tool_use_id, 't1');
    assert.equal(m[2].content[0].content[1].source.media_type, 'image/png');
    assert.deepEqual(m[0], b.messages[0]); // el historial solo crece
    assert.ok(events.some((e) => e.type === 'thinking'));
  } finally { s.close(); }
});

test('Claude: un rechazo termina sin guardar la respuesta', async () => {
  const s = await fake([claude([{ type: 'text', text: 'no' }], 'refusal'), claude([{ type: 'text', text: 'sí' }], 'end_turn')]), { a, events } = make(s.url, { provider: 'claude', model: 'claude-opus-5-6' });
  try { await a.run('x'); assert.ok(events.some((e) => e.type === 'notice')); assert.equal(await a.run('y'), 'sí'); assert.ok(s.seen[1].body.messages.every((m) => m.role === 'user')); } finally { s.close(); }
});

test('las guías nombran todas las operaciones y no inventan ninguna', () => {
  const ops = { modelado: Object.keys(G.OPS), textura: PAINT_OPS, animacion: Object.keys(ANIM_OPS), interfaz: [...UI_OPS, ...Object.keys(TEMPLATES)] };
  for (const [k, list] of Object.entries(ops)) for (const o of list) if (!['clear', 'cubes'].includes(o)) assert.ok(GUIDES[k].text.includes(o), `${k}: falta ${o}`);
  for (const t of TOOLS) { assert.ok(t.description.length > 20); assert.equal(t.input.type, 'object'); for (const r of t.input.required ?? []) assert.ok(t.input.properties[r], t.name + ' ' + r); }
  assert.equal(checkInput(TOOLS.find((t) => t.name === 'read_file').input, { pack: 'BP', path: 'x' }), null);
});
