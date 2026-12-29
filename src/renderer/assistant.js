/** Panel «Asistente»: conversación, imágenes de referencia, permisos y ajustes de la IA. */
import { h, api, on, listen, button, icon, state, toast, fail, dialog, emit, fillWith, packOf } from './core.js';
import { holdUi } from './newui.js';

const NAMES = { ollama: 'Ollama (gratis, en tu equipo)', lmstudio: 'LM Studio (gratis, en tu equipo)', claude: 'Claude', openai: 'OpenAI', gemini: 'Gemini', openrouter: 'OpenRouter', custom: 'Otro servidor compatible' };
const HELP = {
  ollama: ['No cuesta nada y nada sale de tu equipo. Instala Ollama, descarga un modelo que admita herramientas y sube su longitud de contexto a 32000 o más en sus ajustes. Cuanto más potente sea tu equipo, mejor modelo podrás usar.', 'https://ollama.com/download'],
  lmstudio: ['No cuesta nada y nada sale de tu equipo. Instala LM Studio, descarga un modelo que admita herramientas, cárgalo con un contexto de 32000 o más y enciende su servidor local.', 'https://lmstudio.ai/'],
  claude: ['Es la opción con la que mejor se comporta este asistente. Necesita una cuenta de la consola de Claude (distinta de claude.ai) y se paga por uso. Claude Opus 5.6 exige que Anthropic conserve los datos 30 días. Si un filtro de seguridad rechaza una petición por error, responde automáticamente otro modelo de Claude.', 'https://platform.claude.com/settings/keys'],
  openai: ['Necesita una clave de la plataforma de OpenAI y se paga por uso.', 'https://platform.openai.com/api-keys'],
  gemini: ['Necesita una clave de Google AI Studio.', 'https://aistudio.google.com/apikey'],
  openrouter: ['Una sola clave para modelos de muchas empresas. Elige uno que admita herramientas.', 'https://openrouter.ai/keys'],
  custom: ['Cualquier servidor que hable el formato de OpenAI (chat/completions con herramientas).', null],
};
const EFFORT = [['low', 'Rápido'], ['medium', 'Equilibrado'], ['high', 'Profundo'], ['xhigh', 'Muy profundo'], ['max', 'Máximo']];
const LABELS = [['', 'Sin indicar'], ['frente', 'Frente'], ['lado', 'Lado'], ['atrás', 'Atrás'], ['arriba', 'Arriba'], ['tres cuartos', 'Tres cuartos'], ['concept', 'Concept'], ['textura', 'Textura'], ['interfaz', 'Interfaz'], ['detalle', 'Detalle']];
const IDEAS = ['Crea un gólem de piedra hostil con textura y animaciones', 'Haz una espada 3D de hielo que se vea bien en la mano', 'Crea un farol decorativo que dé luz', 'Diseña una tienda medieval con monedas y seis objetos', 'Revisa el proyecto y corrige los errores que encuentres'];
export const DOING = { start_task: 'Empieza un encargo', write_files: 'Escribe varios archivos', make_icon: 'Dibuja el icono', render_effect: 'Fotografía el efecto completo', import_structure: 'Importa una estructura', assemble_jigsaw: 'Monta el jigsaw', create_project: 'Crea un proyecto', project_info: 'Mira el proyecto', add_variant: 'Crea una variante', read_json_ui: 'Mira un JSON UI', edit_json_ui: 'Cambia un JSON UI', add_system: 'Añade sistemas de juego', upgrade_addon: 'Actualiza el addon de versión', relations: 'Mira quién usa qué', describe_fields: 'Consulta qué campos admite', make_pbr: 'Crea los mapas de brillo y relieve', list_files: 'Mira los archivos', read_file: 'Lee', search: 'Busca', validate_file: 'Valida', check_project: 'Revisa el proyecto', ignore_problem: 'Ajusta los avisos ignorados', open_file: 'Abre', get_guide: 'Consulta su guía', search_docs: 'Consulta la documentación', list_vanilla: 'Busca ejemplos de Minecraft', read_vanilla: 'Lee un ejemplo de Minecraft', list_presets: 'Mira los preajustes', create_from_preset: 'Crea', write_file: 'Escribe', edit_file: 'Edita', model_info: 'Estudia el modelo', edit_model: 'Modela', edit_texture: 'Pinta', edit_animation: 'Anima', render_model: 'Fotografía el modelo', image_to_model: 'Convierte la imagen en modelo', pose_item: 'Coloca el objeto en la mano', list_projects: 'Mira tus proyectos', open_project: 'Abre un proyecto', move_file: 'Mueve', copy_file: 'Copia', trash_file: 'Envía a la papelera', find_usages: 'Busca dónde se usa', rename_id: 'Cambia el identificador', edit_files: 'Cambia varios archivos', history_list: 'Mira el historial', history_restore: 'Recupera una versión', git_status: 'Mira los cambios', git_diff: 'Compara versiones', git_checkpoint: 'Guarda una versión', git_restore: 'Vuelve a una versión', backup_project: 'Hace una copia completa', server_test: 'Prueba en el servidor', render_item: 'Fotografía el objeto', render_entity: 'Fotografía la criatura', render_particle: 'Fotografía la partícula', create_particle_texture: 'Dibuja una textura de partícula', edit_particle: 'Cambia la partícula', check_entity: 'Revisa la criatura', check_scripts: 'Revisa los scripts', check_worldgen: 'Revisa la generación de mundo', simulate_loot: 'Simula el botín', read_game_log: 'Lee el registro del juego', add_reference: 'Carga una referencia', structure_info: 'Estudia la estructura', read_structure: 'Lee la estructura', edit_structure: 'Construye', render_structure: 'Fotografía la estructura', check_structure: 'Revisa la estructura', check_mob_space: 'Mide el espacio para la criatura', view_image: 'Mira la textura', analyze_reference: 'Mide la referencia', compare_reference: 'Compara con la referencia', ui_info: 'Estudia la interfaz', edit_ui: 'Diseña la interfaz', render_ui: 'Fotografía la interfaz' };
const MAX = 8;

/** Texto con formato sencillo. Todo se inserta como texto: nunca como HTML. */
function rich(t) {
  const inline = (s) => s.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/).map((x) => (/^\*\*.+\*\*$/.test(x) ? h('strong', {}, x.slice(2, -2)) : /^`.+`$/.test(x) ? h('code', {}, x.slice(1, -1)) : x)), out = [];
  t.split(/```[\w-]*\n?/).forEach((block, i) => {
    if (i % 2) { out.push(h('pre', {}, block.replace(/\n$/, ''))); return; }
    let list = null;
    for (const line of block.split('\n')) {
      const li = /^\s*(?:[-*•]|\d+[.)])\s+(.*)/.exec(line), head = /^#{1,6}\s+(.*)/.exec(line);
      if (li) { if (!list) out.push(list = h('ul')); list.append(h('li', {}, inline(li[1]))); continue; }
      list = null;
      if (line.trim()) out.push(head ? h('h4', {}, inline(head[1])) : h('p', {}, inline(line)));
    }
  });
  return out;
}
export async function shrink(file) {
  if (file.size > 40 * 1024 * 1024) throw new Error('Esa imagen es demasiado grande');
  const b = await createImageBitmap(file).catch(() => { throw new Error(`«${file.name || 'La imagen'}» no se puede leer`); }), k = Math.min(1, 1024 / Math.max(b.width, b.height)), c = h('canvas', { width: Math.max(1, Math.round(b.width * k)), height: Math.max(1, Math.round(b.height * k)) }), x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(b, 0, 0, c.width, c.height);
  b.close();
  return new Uint8Array(await (await new Promise((y) => c.toBlob(y, 'image/png'))).arrayBuffer());
}

export function assistantPanel(host) {
  let ai = null, busy = false, refs = [], live = null, think = null, stick = true;
  const log = h('div.chatlog', { role: 'log', 'aria-label': 'Conversación', onscroll: () => { stick = log.scrollHeight - log.scrollTop - log.clientHeight < 60; } });
  const text = h('textarea', { rows: 3, maxLength: 100000, placeholder: 'Describe lo que quieres crear o cambiar', 'aria-label': 'Mensaje para el asistente', onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } }, onpaste: (e) => { const l = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/')); if (l.length) { e.preventDefault(); take(l); } } });
  const pick = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', multiple: true, hidden: true, onchange: () => { take([...pick.files]); pick.value = ''; } });
  const refBox = h('div.refs', { ondragover: (e) => { e.preventDefault(); refBox.classList.add('over'); }, ondragleave: () => refBox.classList.remove('over'), ondrop: (e) => { e.preventDefault(); refBox.classList.remove('over'); take([...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'))); } });
  const sendBtn = button('', () => (busy ? api('aiStop') : send()), { ic: 'send', cls: 'primary', title: 'Enviar' }), status = h('div.aistatus', { role: 'status' });
  const model = h('button.aimodel', { type: 'button', title: 'Ajustes del asistente', onclick: () => settings() });
  host.append(h('div.panelhead', {}, model, h('span.grow'), button('', () => fresh(), { ic: 'plus', cls: 'ghost', title: 'Nueva conversación' }), button('', () => settings(), { ic: 'gear', cls: 'ghost', title: 'Ajustes del asistente' })), log, status, refBox, h('div.composer', {}, text, sendBtn), pick);

  const down = () => { if (stick) log.scrollTop = log.scrollHeight; };
  const put = (el) => { log.querySelector('.welcome')?.remove(); log.append(el); down(); return el; };

  // ---------- Imágenes de referencia ----------
  async function take(files) {
    for (const f of files) {
      if (refs.length >= MAX) { toast(`Como máximo ${MAX} imágenes cada vez`, 'error'); break; }
      try { const png = await shrink(f); refs.push({ png, label: '', url: URL.createObjectURL(new Blob([png], { type: 'image/png' })) }); } catch (e) { fail(e); }
    }
    drawRefs();
  }
  function drawRefs() {
    fillWith(refBox, refs.map((r) => h('figure', {}, h('img', { src: r.url, alt: 'Referencia' }), h('select', { 'aria-label': 'Qué enseña la imagen', onchange: (e) => { r.label = e.target.value; } }, LABELS.map(([v, l]) => h('option', { value: v, selected: v === r.label }, l))), button('', () => { URL.revokeObjectURL(r.url); refs = refs.filter((x) => x !== r); drawRefs(); }, { ic: 'close', cls: 'ghost', title: 'Quitar imagen' }))),
      refs.length < MAX && h('button.addref', { type: 'button', onclick: () => pick.click() }, icon('image', 18), h('span', {}, refs.length ? 'Añadir otra' : 'Imágenes de referencia: arrástralas, pégalas o elígelas')));
  }

  // ---------- Conversación ----------
  function welcome() {
    log.replaceChildren(h('div.welcome', {}, icon('spark', 30), h('h3', {}, '¿Qué creamos?'),
      ...(ai?.ready ? [h('p.dim', {}, 'Pide algo sencillo o un addon entero. Si añades imágenes, el asistente las usa junto con tu descripción para recrearlas.'), h('div.ideas', {}, IDEAS.map((t) => h('button', { type: 'button', onclick: () => { text.value = t; text.focus(); } }, t)))]
        : [h('p.dim', {}, 'El asistente necesita una IA. Puedes usar una gratis en tu equipo o conectar la tuya. La calidad del resultado depende de la que elijas.'), button('Elegir IA', () => settings(), { ic: 'gear', cls: 'primary' })])));
  }
  async function sync() {
    ai = await api('aiState');
    fillWith(model, icon('spark'), h('span', {}, ai.ready ? ai.model : 'Sin IA elegida'));
    if (!log.children.length || log.querySelector('.welcome')) welcome();
  }
  async function fresh() { await api('aiClear'); log.querySelectorAll('img').forEach((i) => URL.revokeObjectURL(i.src)); live = think = null; log.replaceChildren(); welcome(); text.focus(); }
  function setBusy(v) { busy = v; fillWith(sendBtn, icon(v ? 'stop' : 'send')); sendBtn.title = v ? 'Detener' : 'Enviar'; status.textContent = v ? 'Pensando…' : ''; host.classList.toggle('busy', v); }
  async function send() {
    const t = text.value.trim();
    if (busy) return;
    if (!ai?.ready) { settings(); return; }
    if (!t) { text.focus(); return; }
    const sent = refs;
    stick = true;
    const mine = put(h('div.msg.user', {}, sent.length > 0 && h('div.thumbs', {}, sent.map((r) => h('img', { src: r.url, alt: r.label || 'Referencia' }))), h('p', {}, t)));
    text.value = ''; refs = []; drawRefs(); setBusy(true);
    try { await api('aiSend', t, sent.map((r) => ({ label: r.label, png: r.png }))); } catch (e) {
      put(h('div.msg.error', { role: 'alert' }, h('p', {}, e.message)));
      // Si no llegó a empezar, lo escrito vuelve a su sitio
      if (!mine.dataset.started) { text.value = t; refs = sent; drawRefs(); }
    } finally { setBusy(false); live = think = null; }
  }
  const block = () => live ??= put(h('div.msg.ai', { data: { raw: '' } }));
  // Los bloques pendientes se recuerdan: el último texto puede llegar justo antes de que termine la respuesta
  const late = new Set();
  const paint = () => { if (!late.size) requestAnimationFrame(() => { for (const el of late) el.replaceChildren(...rich(el.dataset.raw)); late.clear(); down(); }); late.add(live); };
  const EVENTS = {
    start(e) { setBusy(true); const l = [...log.querySelectorAll('.msg.user')].at(-1); if (l) l.dataset.started = '1'; if (e.from === 'claude') put(h('div.msg.user', {}, h('small', {}, 'Encargo de Claude'), h('p', {}, e.text))); },
    text(e) { think = null; block().dataset.raw += e.delta; status.textContent = 'Escribiendo…'; paint(); },
    thinking(e) { if (!think) { live = null; think = put(h('details.think', {}, h('summary', {}, 'Razonamiento'), h('div'))); } think.lastChild.textContent += e.delta; status.textContent = 'Pensando…'; down(); },
    retry() { live?.remove(); live = null; },
    step() { live = think = null; status.textContent = 'Pensando…'; },
    tool(e) {
      if (e.name === 'plan') return;
      const what = e.label.slice(e.name.length).trim(), name = DOING[e.name] ?? e.name;
      put(h('details.tool', { data: { id: e.id } }, h('summary', {}, h('i.dot'), h('span', {}, name), what && h('small', { title: what }, what)), h('div')));
      status.textContent = name + '…';
    },
    result(e) {
      const el = [...log.querySelectorAll('.tool')].findLast((x) => x.dataset.id === e.id);
      if (!el) return;
      el.classList.add(e.ok ? 'ok' : 'bad'); if (!e.ok) el.querySelector('summary').append(h('b.failed', {}, 'Falló'));
      const pics = e.images.map((b) => h('img', { src: URL.createObjectURL(new Blob([b], { type: 'image/png' })), alt: 'Foto del resultado', onclick: (x) => dialog('Foto', () => h('img.bigshot', { src: x.target.src, alt: '' }), { wide: 'huge' }) }));
      el.lastChild.append(h('pre', {}, e.text));
      if (pics.length) el.after(h('div.shots', {}, pics));
      down();
    },
    plan(e) { let el = log.querySelector('.plan.now'); if (!el) el = put(h('ol.plan.now')); else log.append(el); el.replaceChildren(...e.steps.map((s) => h('li', { class: s.status }, s.text))); down(); },
    approve(e) {
      const i = e.input, detail = e.name === 'write_file' ? i.content : e.name === 'edit_file' ? i.edits.map((x) => `- ${x.old}\n+ ${x.new}`).join('\n\n') : JSON.stringify(i.ops ?? i, null, 1);
      const done = (v) => { card.remove(); api('aiApprove', e.n, v).catch(fail); };
      const card = put(h('div.approve', { role: 'alertdialog', 'aria-label': 'Permiso' }, h('strong', {}, `${DOING[e.name] ?? e.name}: ${i.path ?? [i.preset ?? i.template, i.id].filter(Boolean).join(' ')}`), h('details', {}, h('summary', {}, 'Ver el cambio'), h('pre', {}, String(detail).slice(0, 20000))), h('div.row', {}, button('Permitir', () => done('yes'), { cls: 'primary' }), button('Permitir todo en esta petición', () => done('all')), button('No', () => done('no'), { cls: 'ghost' }))));
      status.textContent = 'Esperando tu permiso';
    },
    review() { put(h('div.notice', {}, icon('check', 14), 'Repasa su trabajo antes de terminar')); },
    notice(e) { put(h('div.notice', {}, e.text)); },
    fresh() { put(h('div.notice', {}, 'Has cambiado de IA: empieza una conversación nueva.')); },
    end(e) {
      setBusy(false); live = think = null;
      log.querySelectorAll('.approve').forEach((x) => x.remove());
      log.querySelector('.plan.now')?.classList.remove('now');
      log.querySelectorAll('.tool:not(.ok,.bad)').forEach((x) => x.classList.add('bad'));
      if (e.stopped) put(h('div.notice', {}, 'Detenido.'));
      if (e.writes.length) {
        log.querySelectorAll('.undo').forEach((x) => x.remove()); // solo se puede deshacer la última petición
        const main = e.writes.find((w) => w.rel.startsWith('funis_ui/')) ?? ['.geo.json', '.entity.json', '.json'].map((s) => e.writes.find((w) => w.rel.endsWith(s))).find(Boolean) ?? e.writes[0];
        const card = put(h('div.changes', {}, h('details', {}, h('summary', {}, `${e.writes.length} archivos creados o cambiados`), h('ul', {}, e.writes.map((w) => h('li', {}, h('button.link', { type: 'button', onclick: () => emit('open', { id: w.id, rel: w.rel }) }, `${packOf(w.id)?.kind ?? ''} ${w.rel}`), h('small', {}, w.created ? 'nuevo' : 'cambiado'))))), h('div.row', {}, button('Abrir', () => emit('open', { id: main.id, rel: main.rel }), { ic: 'file' }),
          button('Deshacer cambios', async (x) => { x.currentTarget.disabled = true; const r = await holdUi(api('aiUndo')); card.querySelector('.undo')?.remove(); put(h('div.notice', {}, r.left.length ? `Se deshicieron ${r.done}. No se tocaron: ${r.left.join('; ')}` : 'Cambios deshechos. Los archivos nuevos están en la papelera.')); }, { ic: 'undo', cls: 'undo' }))));
      }
      if (e.usage.in) put(h('div.usage', {}, `${(e.usage.in + e.usage.out).toLocaleString()} tokens`));
    },
  };
  on('ai', (e) => EVENTS[e.type]?.(e));
  listen('projectClosed', () => { live = think = null; log.replaceChildren(); setBusy(false); welcome(); });

  // ---------- Ajustes ----------
  async function settings() {
    ai = await api('aiState');
    await dialog('Ajustes del asistente', () => {
      const box = h('div.aisettings');
      let list = ai.models, note = '';
      const save = async (o) => { try { ai = await api('aiConfig', o); if (o.provider) { list = ai.models; note = ''; } } catch (e) { fail(e); } draw(); };
      const find = async () => { note = 'Buscando modelos…'; draw(); try { list = await api('aiModels'); note = list.length ? `${list.length} modelos disponibles` : 'El servidor no tiene ningún modelo descargado'; if (list.length && !ai.model) ai = await api('aiConfig', { model: list[0] }); } catch (e) { note = e.message; } draw(); };
      function draw() {
        const p = ai.provider, [help, link] = HELP[p] ?? [];
        fillWith(box,
          h('label.field', {}, 'IA', h('select', { onchange: (e) => save({ provider: e.target.value }) }, !p && h('option', { value: '' }, 'Elige una'), Object.entries(NAMES).map(([k, l]) => h('option', { value: k, selected: k === p }, l)))),
          help && h('p.hint', {}, help), link && button('Abrir su página', () => api('external', link), { ic: 'link' }),
          p === 'custom' && h('label.field', {}, 'Dirección', h('input', { value: ai.url, placeholder: 'https://servidor/v1', spellcheck: false, onchange: (e) => save({ url: e.target.value }) })),
          p && !['ollama', 'lmstudio'].includes(p) && h('form.keyrow', { onsubmit: async (e) => { e.preventDefault(); const i = e.target.querySelector('input'), v = i.value; i.value = ''; try { ai = await api('aiKey', p, v); toast('Clave guardada'); } catch (x) { fail(x); } draw(); } }, h('label.field', {}, 'Clave', h('input', { type: 'password', autocomplete: 'off', placeholder: ai.keys[p] ? 'Guardada. Escribe otra para cambiarla.' : 'Pega aquí tu clave' })), h('button.btn', { type: 'submit' }, 'Guardar'), ai.keys[p] && button('Borrar', async () => { ai = await api('aiKey', p, null); draw(); }, { cls: 'ghost' })),
          p && !['ollama', 'lmstudio'].includes(p) && h('p.hint', {}, 'Se guarda cifrada con tu cuenta de Windows y solo se envía a esa IA.'),
          p && h('div.keyrow', {}, h('label.field', {}, 'Modelo', h('input', { value: ai.model, list: 'aimodels', spellcheck: false, placeholder: 'Nombre del modelo', onchange: (e) => save({ model: e.target.value }) })), button('Buscar', find, { ic: 'search', title: 'Buscar los modelos disponibles' }), h('datalist#aimodels', {}, list.map((m) => h('option', { value: m })))),
          list.length > 1 && h('div.modelpick', {}, list.slice(0, 60).map((m) => h('button', { type: 'button', 'aria-pressed': String(m === ai.model), onclick: () => save({ model: m }) }, m))),
          note && h('p.hint', { role: 'status' }, note),
          p === 'claude' && h('label.field', {}, 'Razonamiento', h('select', { onchange: (e) => save({ effort: e.target.value }) }, EFFORT.map(([k, l]) => h('option', { value: k, selected: k === ai.effort }, l)))),
          p && h('label.check', {}, h('input', { type: 'checkbox', checked: ai.vision, onchange: (e) => save({ vision: e.target.checked }) }), h('span', {}, 'Este modelo entiende imágenes')),
          p && h('p.hint', {}, ai.vision ? 'Verá tus referencias y las fotos de sus propios modelos para corregirlos.' : 'Trabajará con medidas y colores, sin ver imágenes. Los modelos con visión recrean mucho mejor.'),
          h('hr'), h('label.check', {}, h('input', { type: 'checkbox', checked: ai.auto, onchange: (e) => save({ auto: e.target.checked }) }), h('span', {}, 'Cambiar archivos sin preguntar cada vez')),
          h('p.hint', {}, 'Siempre podrás deshacer la última petición. El asistente no puede borrar archivos ni salir del proyecto abierto.'),
          h('label.check', {}, h('input', { type: 'checkbox', checked: ai.fromClaude, onchange: (e) => save({ fromClaude: e.target.checked }) }), h('span', {}, 'Dejar que Claude le encargue tareas cuando esté conectado')),
          h('p.hint', {}, !['ollama', 'lmstudio', ''].includes(p) && 'El asistente envía a la IA elegida tus mensajes, las imágenes y los archivos del proyecto que necesite leer.'));
      }
      draw();
      return box;
    });
    await sync();
  }
  drawRefs();
  return {
    show: () => { sync().catch(fail); if (state.project) text.focus(); },
    /** Deja empezado un mensaje para que el usuario lo termine. */
    fill(t) { if (!text.value.trim()) text.value = t; text.focus(); text.setSelectionRange(text.value.length, text.value.length); },
  };
}
