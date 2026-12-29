/**
 * Conexión opcional con Claude: servidor MCP (Streamable HTTP, solo JSON) en 127.0.0.1.
 *
 * Medidas: apagado por defecto, clave aleatoria de 256 bits, comprobación de Host y
 * Origin (evita DNS rebinding y peticiones desde páginas web), límite de tamaño,
 * acceso solo al proyecto abierto y permiso de escritura independiente.
 */
import http from 'node:http';
import crypto from 'node:crypto';
import { TOOLS, checkInput, labelOf } from './tools.js';

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const MAX_BODY = 8 * 1024 * 1024;
/** Límite de llamadas: un cliente en bucle no puede dejar el programa sin responder. */
const PER_MINUTE = 600, AT_ONCE = 16;

const ASK = { name: 'ask_assistant', write: true, description: 'Encarga una tarea al asistente integrado del programa, que usa la IA configurada por el usuario (puede tener coste). Trabaja solo sobre el proyecto abierto y devuelve su respuesta. Útil para repartir trabajo sencillo.', input: { type: 'object', properties: { task: { type: 'string', description: 'Tarea completa, con todo el contexto necesario' } }, required: ['task'], additionalProperties: false } };

const TASK = { name: 'start_task', description: 'Llámala al empezar cada petición del usuario, con un título corto. Todo lo que cambies después queda junto en «Cambios recientes» y el usuario puede deshacerlo en un solo paso.', input: { type: 'object', properties: { title: { type: 'string', description: 'Qué ha pedido el usuario. Ejemplo: Jefe de hielo con su espada' } }, required: ['title'], additionalProperties: false } };

const same = (a, b) => {
  const h = (x) => crypto.createHash('sha256').update(x).digest();
  return crypto.timingSafeEqual(h(a), h(b));
};

/** @param {{version:string, call:(tool:string,args:object)=>Promise<any>, canWrite:()=>boolean, canAsk:()=>boolean, onEvent:(e:object)=>void}} opts */
export function createClaudeServer({ version, call, canWrite, canAsk = () => false, onSession = () => {}, onEvent }) {
  const list = () => [TASK, ...TOOLS, ...(canAsk() ? [ASK] : [])].filter((t) => !t.write || canWrite()); // las que piden permiso aparte se listan: al llamarlas dicen qué botón falta
  let server = null, token = '', port = 0, running = 0, recent = [];
  /** Mensaje si hay demasiadas llamadas, o null. */
  function busy() {
    const now = Date.now();
    recent = recent.filter((t) => now - t < 60000);
    if (running >= AT_ONCE) return `Ya hay ${AT_ONCE} herramientas trabajando a la vez. Espera a que terminen.`;
    if (recent.length >= PER_MINUTE) return `Más de ${PER_MINUTE} llamadas en un minuto. Espera un poco y agrupa los cambios, por ejemplo con edit_files.`;
    recent.push(now);
    return null;
  }

  async function handle(msg, who) {
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return { jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32600, message: 'Petición no válida' } };
    if (msg.id === undefined) return null;
    const ok = (result) => ({ jsonrpc: '2.0', id: msg.id, result });
    switch (msg.method) {
      case 'initialize': {
        const v = msg.params?.protocolVersion;
        onSession(who);
        onEvent({ type: 'connect', client: String(msg.params?.clientInfo?.name ?? 'cliente').slice(0, 60) });
        return ok({
          protocolVersion: VERSIONS.includes(v) ? v : VERSIONS[0], capabilities: { tools: {} },
          serverInfo: { name: 'funis-addon-creator', version },
          instructions: 'Editor de addons de Minecraft Bedrock con modelado 3D, texturas y animaciones. Empieza cada petición del usuario con start_task y sigue con project_info. Antes de modelar, pintar o animar lee get_guide. Después de cada cambio visual, compruébalo con render_model. Las imágenes de referencia que el usuario pone en el panel Asistente se ven con analyze_reference.',
        });
      }
      case 'ping': return ok({});
      case 'tools/list': return ok({ tools: list().map((t) => ({ name: t.name, description: t.description, inputSchema: t.input, annotations: { readOnlyHint: !t.write, destructiveHint: false } })) });
      case 'tools/call': {
        const tool = [TASK, ...TOOLS, ASK].find((t) => t.name === msg.params?.name);
        if (!tool) return { jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: 'Herramienta desconocida' } };
        const args = msg.params.arguments && typeof msg.params.arguments === 'object' ? msg.params.arguments : {}, label = labelOf(tool.name, args);
        try {
          const bad = checkInput(tool.input, args);
          if (bad) throw new Error(bad);
          if (tool === ASK && !canAsk()) throw new Error('El usuario no ha permitido usar su asistente. Puede activarlo en los ajustes del asistente.');
          if (tool.write && !canWrite()) throw new Error('El usuario no ha permitido editar. Puede activarlo en el botón Claude de la aplicación.');
          const wait = busy();
          if (wait) throw new Error(wait);
          running++;
          let r; try { r = await call(tool.name, args, who); } finally { running--; }
          onEvent({ type: 'call', label, ok: true });
          return ok({ content: [{ type: 'text', text: r.text }, ...r.images.map((x) => ({ type: 'image', data: Buffer.from(x).toString('base64'), mimeType: 'image/png' }))] });
        } catch (e) {
          onEvent({ type: 'call', label, ok: false });
          return ok({ isError: true, content: [{ type: 'text', text: e.message }] });
        }
      }
      default: return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Método no soportado' } };
    }
  }

  function onRequest(req, res) {
    // Cada conexión de Claude lleva su propio encargo. La que no mande identificador usa uno común
    const sent = req.headers['mcp-session-id'], who = typeof sent === 'string' && /^[\w-]{8,80}$/.test(sent) ? sent : 'común';
    const end = (code, body, more) => {
      res.writeHead(code, { ...more, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(body ? JSON.stringify(body) : '');
    };
    const host = req.headers.host ?? '';
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return end(403, { error: 'Host no permitido' });
    if (req.headers.origin) return end(403, { error: 'Origen no permitido' });
    const auth = req.headers.authorization ?? '';
    if (!auth.startsWith('Bearer ') || !same(auth.slice(7), token)) return end(401, { error: 'Clave no válida' });
    if (req.url !== '/mcp') return end(404);
    if (req.method !== 'POST') return end(405);
    const v = req.headers['mcp-protocol-version'];
    if (v !== undefined && !VERSIONS.includes(v)) return end(400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: `Versión de MCP no admitida. Admitidas: ${VERSIONS.join(', ')}` } });
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return end(415);
    const chunks = [];
    let n = 0, dead = false;
    req.on('data', (c) => {
      if (dead) return;
      n += c.length;
      if (n > MAX_BODY) { dead = true; end(413); req.destroy(); } else chunks.push(c);
    });
    req.on('end', async () => {
      if (dead) return;
      let msg;
      try { msg = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return end(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON no válido' } }); }
      try {
        if (Array.isArray(msg)) {
          const out = [];
          for (const m of msg.slice(0, 50)) { const r = await handle(m, who); if (r) out.push(r); }
          return out.length ? end(200, out) : end(202);
        }
        const first = msg?.method === 'initialize', id = first ? crypto.randomUUID() : who, r = await handle(msg, id);
        return r ? end(200, r, first ? { 'Mcp-Session-Id': id } : undefined) : end(202);
      } catch { return end(500); }
    });
    req.on('error', () => { dead = true; });
  }

  return {
    get running() { return !!server; },
    get port() { return port; },
    async start(newToken, wantedPort) {
      if (server) return port;
      token = newToken;
      const listen = (p) => new Promise((resolve, reject) => {
        const s = http.createServer({ maxHeaderSize: 16384, requestTimeout: 60000 }, onRequest);
        s.maxConnections = 20;
        s.once('error', reject);
        s.listen(p, '127.0.0.1', () => { server = s; port = s.address().port; s.on('error', () => {}); resolve(port); });
      });
      try { return await listen(wantedPort); } catch (e) {
        if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e;
        throw new Error(`El puerto ${wantedPort} está ocupado por otro programa. Ciérralo y vuelve a encender la conexión.`);
      }
    },
    async stop() {
      const s = server;
      server = null;
      token = '';
      if (s) { s.closeAllConnections(); await new Promise((r) => s.close(r)); }
    },
  };
}
