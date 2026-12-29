/**
 * Asistente integrado. Habla con la IA que elija el usuario y ejecuta sus herramientas sobre el proyecto abierto.
 *
 * La interfaz no puede salir a internet: todas las peticiones salen de aquí y solo a la dirección elegida.
 * Las claves nunca se envían a la interfaz ni aparecen en los mensajes de error.
 */
import Anthropic from '@anthropic-ai/sdk';
import { TOOLS, checkInput, labelOf } from './tools.js';
import { METHOD } from '../shared/guides.js';

export const PROVIDERS = {
  ollama: { url: 'http://127.0.0.1:11434/v1', key: false },
  lmstudio: { url: 'http://127.0.0.1:1234/v1', key: false },
  claude: { url: 'https://api.anthropic.com', key: true, models: ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5', 'claude-fable-5-2'] },
  openai: { url: 'https://api.openai.com/v1', key: true },
  gemini: { url: 'https://generativelanguage.googleapis.com/v1beta/openai', key: true },
  openrouter: { url: 'https://openrouter.ai/api/v1', key: true },
  custom: { url: '', key: 'optional' },
};
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const MAX_STEPS = 150, MAX_REFS = 24;
const LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])$/;

/** Una clave solo puede viajar cifrada, salvo que el servidor esté en este mismo equipo. */
export function checkUrl(u) {
  let x;
  try { x = new URL(u); } catch { return 'Escribe una dirección completa, como https://servidor/v1'; }
  if (x.username || x.password) return 'La dirección no puede llevar usuario ni contraseña';
  if (x.protocol === 'https:' || (x.protocol === 'http:' && LOCAL.test(x.hostname))) return null;
  return 'La dirección debe empezar por https:// (http:// solo vale para este equipo)';
}

const PLAN = { name: 'plan', description: 'Muestra al usuario tu plan y su avance. Envía siempre la lista completa. Solo un paso «doing» a la vez.', input: { type: 'object', properties: { steps: { type: 'array', description: 'Pasos en orden', items: { type: 'object', properties: { text: { type: 'string', description: 'Paso breve y comprobable' }, status: { type: 'string', enum: ['pending', 'doing', 'done'], description: 'Estado' } }, required: ['text', 'status'] } } }, required: ['steps'] } };
const ALL = [PLAN, ...TOOLS];
const LANGS = { es: 'español', en: 'inglés', it: 'italiano', zh: 'chino simplificado', ja: 'japonés', pt: 'portugués' };
const b64 = (u) => Buffer.from(u).toString('base64');
const wait = (ms, signal) => new Promise((y, n) => { const t = setTimeout(y, ms); signal.addEventListener('abort', () => { clearTimeout(t); n(stopped()); }, { once: true }); });
const stopped = () => Object.assign(new Error('Detenido'), { name: 'AbortError' });

/** Explica un fallo del servidor sin mostrar la clave ni páginas de error enteras. */
function explain(status, body, provider, key) {
  let m = '';
  try { const j = typeof body === 'string' ? JSON.parse(body) : body, e = Array.isArray(j) ? j[0]?.error : j?.error; m = e?.message ?? (typeof e === 'string' ? e : j?.message ?? ''); } catch { /* no es JSON */ }
  m = String(m).slice(0, 400);
  if (key) m = m.replaceAll(key, '···');
  const local = provider === 'ollama' || provider === 'lmstudio';
  if (/does not support tools|tool.*not supported|no endpoints found that support tool/i.test(m)) return 'Ese modelo no sabe usar herramientas, y sin ellas no puede trabajar en el proyecto. Elige otro que las admita.';
  if (/context.*(length|window|size)|too many tokens|prompt is too long|exceed.*context/i.test(m)) return `La conversación ya no cabe en la memoria del modelo. ${local ? 'Aumenta su longitud de contexto (recomendado: 32000 o más) o empieza' : 'Empieza'} una conversación nueva.`;
  if (status === 401 || status === 403) return 'La clave no es válida o no tiene permiso para ese modelo.' + (m ? ' ' + m : '');
  if (status === 402 || /credit balance|insufficient_quota|billing/i.test(m)) return 'La cuenta de esa IA no tiene saldo.' + (m ? ' ' + m : '');
  if (status === 404) return 'El servidor no conoce ese modelo o esa dirección. Elige otro en los ajustes del asistente.' + (m ? ' ' + m : '');
  if (status === 429) return 'Se alcanzó el límite de uso de esa IA. Espera un poco y vuelve a intentarlo.' + (m ? ' ' + m : '');
  if (status >= 500) return 'El servidor de la IA tiene problemas en este momento. Vuelve a intentarlo.' + (m ? ' ' + m : '');
  return m || `El servidor respondió con el error ${status}`;
}

/** Lee una respuesta en directo (Server-Sent Events). */
async function* sse(body) {
  const dec = new TextDecoder();
  let buf = '';
  for await (const chunk of body) {
    buf += dec.decode(chunk, { stream: true });
    for (let i; (i = buf.search(/\r?\n/)) >= 0;) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + (buf[i] === '\r' ? 2 : 1));
      if (line.startsWith('data:')) yield line.slice(5).trim();
    }
    if (buf.length > 32 * 1024 * 1024) throw new Error('La respuesta de la IA es demasiado grande');
  }
  if (buf.startsWith('data:')) yield buf.slice(5).trim();
}

// ---------- Claude, con el SDK oficial ----------
function claudeAdapter({ fetch, url, key, model, effort, vision, system }) {
  const client = new Anthropic({ apiKey: key, authToken: null, baseURL: url, fetch, maxRetries: 3 }), messages = [];
  const tools = ALL.map((t) => ({ name: t.name, description: t.description, input_schema: t.input, eager_input_streaming: true }));
  const image = (png) => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: b64(png) } });
  const backup = !/haiku/.test(model); // si un filtro de seguridad se equivoca, responde otro modelo de Claude
  const body = () => ({ model, max_tokens: 64000, system, tools, messages, thinking: { type: 'adaptive', display: 'summarized' }, output_config: { effort }, cache_control: { type: 'ephemeral' }, ...(backup ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}) });
  return {
    addUser: (text, images) => messages.push({ role: 'user', content: [...(vision ? images.flatMap((x) => [{ type: 'text', text: x.label }, image(x.png)]) : []), { type: 'text', text }] }),
    addResults: (list) => messages.push({ role: 'user', content: list.map((r) => ({ type: 'tool_result', tool_use_id: r.id, is_error: r.error, content: [{ type: 'text', text: r.text || 'Hecho' }, ...(vision ? r.images.map(image) : [])] })) }),
    async step(emit, signal) {
      for (let tries = 0; ; tries++) {
        let msg;
        try {
          const stream = client.beta.messages.stream(body(), { signal });
          stream.on('text', (d) => emit({ type: 'text', delta: d }));
          stream.on('thinking', (d) => emit({ type: 'thinking', delta: d }));
          msg = await stream.finalMessage();
        } catch (e) {
          if (signal.aborted || e instanceof Anthropic.APIUserAbortError) throw stopped();
          if (e instanceof Anthropic.APIConnectionError) throw new Error('No se pudo conectar con Claude. Comprueba la conexión a internet.');
          if (e instanceof Anthropic.APIError) throw new Error(explain(e.status ?? 500, e.error, 'claude', key));
          if (e instanceof Anthropic.AnthropicError && /JSON/i.test(e.message) && tries < 2) { emit({ type: 'retry' }); continue; }
          throw e;
        }
        if (msg.stop_reason === 'schema_enforcement_failed') { if (tries < 2) { emit({ type: 'retry' }); continue; } throw new Error('La IA no consiguió dar una respuesta válida. Vuelve a intentarlo.'); }
        // Una respuesta rechazada no se guarda: no se puede continuar a partir de ella
        if (msg.stop_reason === 'refusal') return { calls: [], stop: 'refusal' };
        messages.push({ role: 'assistant', content: msg.content });
        const u = msg.usage ?? {};
        return { stop: msg.stop_reason, calls: msg.content.filter((c) => c.type === 'tool_use').map((c) => ({ id: c.id, name: c.name, input: c.input })), usage: { in: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), out: u.output_tokens ?? 0 } };
      }
    },
    models: async () => { try { const l = []; for await (const m of client.models.list()) l.push(m.id); return l; } catch (e) { if (e instanceof Anthropic.APIConnectionError) throw new Error('No se pudo conectar con Claude. Comprueba la conexión a internet.'); throw new Error(explain(e.status ?? 500, e.error, 'claude', key)); } },
  };
}

// ---------- Servidores compatibles con el formato de OpenAI ----------
function openAdapter({ fetch, url, key, model, vision, system, provider }) {
  const base = url.replace(/\/+$/, ''), messages = [{ role: 'system', content: system }];
  const headers = { 'Content-Type': 'application/json', ...(key ? { Authorization: 'Bearer ' + key } : {}) };
  const tools = ALL.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input } }));
  const image = (png) => ({ type: 'image_url', image_url: { url: 'data:image/png;base64,' + b64(png) } });
  const down = () => new Error({ ollama: 'Ollama no responde. Ábrelo (o instálalo) y vuelve a intentarlo.', lmstudio: 'LM Studio no responde. Ábrelo y enciende su servidor local.' }[provider] ?? 'No se pudo conectar con el servidor de la IA. Comprueba la dirección y la conexión a internet.');
  /** Las fotos antiguas ocupan mucho y ya no aportan: solo viajan las últimas. */
  const slim = () => { let left = 12; return [...messages].reverse().map((m) => (Array.isArray(m.content) ? { ...m, content: m.content.map((c) => (c.type === 'image_url' && left-- <= 0 ? { type: 'text', text: '(imagen anterior omitida)' } : c)) } : m)).reverse(); };
  return {
    addUser: (text, images) => messages.push({ role: 'user', content: vision && images.length ? [...images.flatMap((x) => [{ type: 'text', text: x.label }, image(x.png)]), { type: 'text', text }] : text }),
    addResults(list) {
      for (const r of list) messages.push({ role: 'tool', tool_call_id: r.id, content: (r.error ? 'ERROR: ' : '') + (r.text || 'Hecho') });
      const pics = vision ? list.flatMap((r) => r.images) : [];
      if (pics.length) messages.push({ role: 'user', content: [{ type: 'text', text: 'Imágenes que devolvieron las herramientas:' }, ...pics.map(image)] });
    },
    async step(emit, signal) {
      for (let tries = 0; ; tries++) {
        let r;
        try { r = await fetch(base + '/chat/completions', { method: 'POST', headers, redirect: 'error', signal, body: JSON.stringify({ model, messages: slim(), tools, stream: true }) }); } catch { if (signal.aborted) throw stopped(); throw down(); }
        if (!r.ok) {
          const t = await r.text().catch(() => '');
          if ((r.status === 429 || r.status >= 500) && tries < 3 && !/quota|billing/i.test(t)) { await wait(Math.min(30, +r.headers.get('retry-after') || 2 ** (tries + 1)) * 1000, signal); continue; }
          throw new Error(explain(r.status, t, provider, key));
        }
        let text = '', stop = null, cut = null, usage;
        const calls = [];
        try {
          for await (const d of sse(r.body)) {
            if (d === '[DONE]') break;
            let j;
            try { j = JSON.parse(d); } catch { continue; }
            if (j.error) { cut = new Error(explain(+j.error.code || 500, j, provider, key)); break; }
            if (j.usage) usage = { in: j.usage.prompt_tokens ?? 0, out: j.usage.completion_tokens ?? 0 };
            const c = j.choices?.[0], m = c?.delta;
            if (c?.finish_reason) stop = c.finish_reason;
            if (!m) continue;
            const th = m.reasoning_content ?? m.reasoning;
            if (typeof th === 'string' && th) emit({ type: 'thinking', delta: th });
            if (typeof m.content === 'string' && m.content) { text += m.content; emit({ type: 'text', delta: m.content }); }
            for (const t of m.tool_calls ?? []) {
              // Algunos servidores no numeran las llamadas: un identificador nuevo abre otra
              let k = Number.isInteger(t.index) ? calls.find((x) => x.index === t.index && (!t.id || !x.id || x.id === t.id)) : t.id ? calls.find((x) => x.id === t.id) : calls.at(-1);
              if (!k) calls.push(k = { index: t.index, id: '', name: '', args: '' });
              if (t.id) k.id = t.id;
              if (t.function?.name) k.name ||= t.function.name;
              if (t.function?.arguments) k.args += typeof t.function.arguments === 'string' ? t.function.arguments : JSON.stringify(t.function.arguments);
              if (t.extra_content) k.extra = t.extra_content; // Gemini exige recibirlo de vuelta
            }
          }
        } catch (e) { if (signal.aborted) throw stopped(); throw new Error('Se cortó la conexión con la IA a mitad de la respuesta. Vuelve a intentarlo.'); }
        if (signal.aborted) throw stopped();
        if (cut) throw cut;
        calls.forEach((c, i) => { c.id ||= `call_${messages.length}_${i}`; });
        const good = (a) => { try { return a.trim() ? JSON.parse(a) : {}; } catch { return null; } };
        const parsed = calls.map((c) => ({ id: c.id, name: c.name, input: good(c.args), extra: c.extra }));
        if (!text && !calls.length) { if (tries < 1) continue; throw new Error('La IA devolvió una respuesta vacía. Prueba otra vez o con otro modelo.'); }
        messages.push({ role: 'assistant', content: text || null, ...(parsed.length ? { tool_calls: parsed.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.input ?? {}) }, ...(c.extra ? { extra_content: c.extra } : {}) })) } : {}) });
        return { calls: parsed, stop: stop === 'length' ? 'max_tokens' : stop === 'content_filter' ? 'refusal' : calls.length ? 'tool_use' : 'end_turn', usage };
      }
    },
    async models() {
      let r;
      try { r = await fetch(base + '/models', { headers, redirect: 'error', signal: AbortSignal.timeout(15000) }); } catch { throw down(); }
      const t = await r.text();
      if (!r.ok) throw new Error(explain(r.status, t, provider, key));
      try { return JSON.parse(t).data.map((m) => String(m.id).replace(/^models\//, '')); } catch { throw new Error('El servidor no dio una lista de modelos. Escribe el nombre a mano.'); }
    },
  };
}
const adapterFor = (o) => (o.provider === 'claude' ? claudeAdapter(o) : openAdapter(o));

/**
 * @param {object} d
 *  fetch; tools (createTools); config() → { provider, url, model, effort, vision, auto, lang }; key() → clave o '';
 *  emit(evento); hasProject(); undoFile(cambio) → texto con el problema o null
 */
export function createAssistant({ fetch, tools, config, key, emit, hasProject, undoFile }) {
  let chat = null, busy = null, refs = [], lastWrites = [], approvals = new Map(), seq = 0;
  const signature = (c) => [c.provider, c.url, c.model, c.effort, c.vision, c.lang].join('|');
  const adapter = (c, system = '') => adapterFor({ ...c, fetch, key: key(), system });

  function ready(c) {
    if (!c.provider) throw new Error('Elige primero qué IA quieres usar');
    if (!c.model) throw new Error('Elige un modelo en los ajustes del asistente');
    if (PROVIDERS[c.provider].key === true && !key()) throw new Error('Falta la clave de esa IA. Escríbela en los ajustes del asistente.');
    const bad = checkUrl(c.url);
    if (bad) throw new Error(bad);
  }
  const approve = (call, signal) => new Promise((resolve) => {
    const n = ++seq, done = (v) => { approvals.delete(n); resolve(v); };
    approvals.set(n, done);
    signal.addEventListener('abort', () => done('stop'), { once: true });
    emit({ type: 'approve', n, id: call.id, name: call.name, input: JSON.parse(JSON.stringify(call.input)) });
  });

  /** Una petición completa: razona, usa herramientas y revisa hasta terminar. */
  async function run(text, { newRefs = [], auto = false, from = 'user' } = {}) {
    if (busy) throw new Error('El asistente todavía está trabajando');
    const c = config();
    ready(c);
    if (!hasProject()) throw new Error('Abre un proyecto para que el asistente pueda trabajar en él');
    const abort = busy = new AbortController(), signal = abort.signal;
    if (!chat || chat.sig !== signature(c)) {
      if (chat) emit({ type: 'fresh' });
      const sys = `${METHOD}\n\nCONTEXTO\n- El usuario tiene el programa en ${LANGS[c.lang] ?? 'español'}: responde en ese idioma salvo que escriba en otro.\n- ${c.vision ? 'Puedes ver imágenes: las fotos de tus modelos y las referencias del usuario.' : 'No puedes ver imágenes. Trabaja con las medidas y los colores que devuelven las herramientas, y avisa al usuario de que no has podido mirar el resultado.'}`;
      chat = { sig: signature(c), ai: adapter(c, sys), shown: new Set() };
    }
    const talk = chat;
    const writes = new Map(), look = new Set(), broken = new Map(), spent = { in: 0, out: 0 };
    let all = auto || c.auto, answer = '', plan = [], reviews = 0;
    const ctx = {
      self: true, // la conversación se cierra al cambiar de proyecto
      vision: c.vision, get refs() { return refs; },
      onRender: (m) => look.delete(m.toLowerCase()),
      onWrite: (w) => { const k = w.id + '|' + w.rel.toLowerCase(), old = writes.get(k); if (old) old.mtime = w.mtime; else writes.set(k, w); },
    };
    /** Lo que un buen profesional no dejaría sin comprobar antes de decir que ha terminado. */
    const unfinished = () => [
      look.size && `Has cambiado ${[...look].join(', ')} y no lo has mirado después. Usa render_model (o render_ui si es una interfaz)${refs.length ? ' y compárala con la referencia' : ''}, busca defectos concretos y corrígelos.`,
      broken.size && `Quedan problemas de validación en ${[...broken.keys()].join(', ')}. Corrígelos o explica por qué no son errores.`,
      plan.some((p) => p.status !== 'done') && `Tu plan tiene pasos sin terminar: ${plan.filter((p) => p.status !== 'done').map((p) => p.text).join('; ')}. Termínalos o actualiza el plan y di qué falta.`,
    ].filter(Boolean);

    async function use(call) {
      const t = ALL.find((x) => x.name === call.name), bad = !t ? `No existe la herramienta «${call.name}»` : call.input === null ? 'Los datos llegaron cortados o no son un JSON válido. Envíalos otra vez, en partes más pequeñas.' : checkInput(t.input, call.input);
      emit({ type: 'tool', id: call.id, name: call.name, label: labelOf(call.name, call.input) });
      let r;
      try {
        if (bad) throw new Error(bad);
        if (t === PLAN) { plan = call.input.steps.slice(0, 30).map((x) => ({ text: x.text.slice(0, 200), status: x.status })); emit({ type: 'plan', steps: plan }); r = { text: 'Plan mostrado', images: [] }; } else {
          if (t.write && !all) {
            const v = await approve(call, signal);
            if (v === 'stop') throw stopped();
            if (v === 'no') throw new Error('El usuario ha rechazado este cambio. No lo intentes por otro camino: pregúntale qué prefiere.');
            if (v === 'all') all = true;
          }
          r = await tools.call(call.name, call.input, ctx);
          const a = call.input, m = call.name === 'edit_ui' ? `funis_ui/${a.id}.json` : call.name === 'edit_model' ? a.path : call.name === 'edit_texture' || call.name === 'edit_animation' ? a.model : null;
          if (m) look.add(m.toLowerCase());
          const file = a.path ?? (call.name === 'edit_ui' ? m : null);
          if (t.write && file) { if (/Problemas encontrados/.test(r.text)) broken.set(file, 1); else broken.delete(file); }
        }
      } catch (e) { if (signal.aborted || e.name === 'AbortError') throw stopped(); r = { text: e.message, images: [], error: true }; }
      emit({ type: 'result', id: call.id, ok: !r.error, text: r.text.slice(0, 4000), images: r.images.slice(0, 2) });
      return { id: call.id, text: r.text, images: r.images, error: !!r.error };
    }

    emit({ type: 'start', from, text: from === 'claude' ? text : undefined });
    try {
      for (const r of newRefs) { if (refs.length >= MAX_REFS) break; refs.push(r); }
      const fresh = refs.map((r, i) => ({ r, i })).filter(({ i }) => !talk.shown.has(i));
      fresh.forEach(({ i }) => talk.shown.add(i));
      const note = fresh.length ? `\n\n[El usuario ha añadido imágenes de referencia: ${fresh.map(({ r, i }) => `${i + 1}${r.label ? ' (' + r.label + ')' : ''}`).join(', ')}. Úsalas junto con su descripción; lee get_guide referencia.]` : '';
      talk.ai.addUser(text + note, fresh.map(({ r, i }) => ({ label: `Imagen de referencia ${i + 1}${r.label ? ': ' + r.label : ''}`, png: r.png })));
      let cuts = 0;
      for (let n = 0; ; n++) {
        if (n >= MAX_STEPS) { emit({ type: 'notice', text: 'El asistente ha llegado al máximo de pasos de una petición. Escribe «continúa» para que siga.' }); break; }
        let part = '';
        const s = await talk.ai.step((e) => { if (e.type === 'text') part += e.delta; if (e.type === 'retry') part = ''; emit(e); }, signal);
        if (s.usage) { spent.in += s.usage.in; spent.out += s.usage.out; }
        emit({ type: 'step', usage: spent });
        if (part.trim()) answer = part.trim();
        if (s.stop === 'refusal') { emit({ type: 'notice', text: 'La IA no ha querido responder a esta petición. Prueba a explicarla de otra forma o empieza una conversación nueva.' }); break; }
        if (s.stop === 'model_context_window_exceeded') { emit({ type: 'notice', text: 'La conversación ya no cabe en la memoria del modelo. Empieza una conversación nueva.' }); chat = null; break; }
        if (s.calls.length) {
          const out = [];
          try {
            // Una llamada cortada a la mitad no se ejecuta nunca
            for (const call of s.calls) out.push(s.stop === 'tool_use' ? await use(call) : { id: call.id, text: 'Tu respuesta se cortó por larga y esto no se ejecutó. Repítelo en partes más pequeñas.', images: [], error: true });
          } finally {
            for (const call of s.calls.slice(out.length)) out.push({ id: call.id, text: 'El usuario detuvo el trabajo antes de ejecutar esto.', images: [], error: true });
            talk.ai.addResults(out);
          }
          continue;
        }
        if (s.stop === 'pause_turn' || s.stop === 'server_timeout') { if (++cuts > 5) break; talk.ai.addUser('Continúa.', []); continue; }
        if (s.stop === 'max_tokens') { if (++cuts > 3) break; talk.ai.addUser('Tu respuesta se cortó. Continúa donde lo dejaste.', []); continue; }
        const left = unfinished();
        if (left.length && reviews < 2) { reviews++; look.clear(); emit({ type: 'review' }); talk.ai.addUser(`[Comprobación automática del programa, no la escribe el usuario]\n${left.map((x) => '- ' + x).join('\n')}\nDespués da tu respuesta final completa al usuario.`, []); continue; }
        break;
      }
      return answer;
    } finally {
      if (writes.size) lastWrites = [...writes.values()];
      busy = null;
      emit({ type: 'end', stopped: signal.aborted, writes: [...writes.values()].map((w) => ({ id: w.id, rel: w.rel, created: !w.before })), usage: spent });
    }
  }

  return {
    get busy() { return !!busy; },
    get refs() { return refs; },
    /** Añade una referencia desde una herramienta. @returns su número, desde 1 */
    addRef(png, label) { if (refs.length >= MAX_REFS) throw new Error(`Ya hay ${MAX_REFS} imágenes de referencia, el máximo. Empieza una conversación nueva en el asistente para quitarlas`); refs.push({ png, label }); return refs.length; },
    ready: () => { try { ready(config()); return true; } catch { return false; } },
    run,
    stop: () => busy?.abort(),
    answer: (n, v) => approvals.get(n)?.(['yes', 'all'].includes(v) ? v : 'no'),
    clear() { busy?.abort(); chat = null; refs = []; lastWrites = []; },
    models: async () => { const c = config(); if (!c.provider) return []; const bad = checkUrl(c.url); if (bad) throw new Error(bad); if (PROVIDERS[c.provider].key === true && !key()) throw new Error('Escribe primero la clave'); return adapter(c).models(); },
    /** Deja los archivos como estaban antes de la última petición. */
    async undo() {
      if (busy) throw new Error('Detén antes al asistente');
      const left = [], n = lastWrites.length;
      for (const w of lastWrites.reverse()) { const bad = await undoFile(w).catch((e) => e.message); if (bad) left.push(`${w.rel}: ${bad}`); }
      lastWrites = [];
      return { done: n - left.length, left };
    },
  };
}
