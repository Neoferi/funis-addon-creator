/**
 * Depurador de scripts. Solo usa este equipo (127.0.0.1): espera a que el juego se conecte
 * con «/script debugger connect» o se conecta a un servidor dedicado que esté escuchando.
 */
import net from 'node:net';
import { frame, Splitter, VERSION } from '../shared/debugproto.js';

const HOST = '127.0.0.1', LIMIT = 15000;
const COMMANDS = new Set(['stackTrace', 'scopes', 'variables', 'evaluate', 'continue', 'pause', 'next', 'stepIn', 'stepOut']);

export function createDebugger({ emit }) {
  let server = null, sock = null, seq = 0, version = 0, ready = false, breaks = [], onErrors = true, state = 'off', plugins = [], turn = 0;
  const waiting = new Map();
  const set = (s, extra = {}) => { state = s; emit({ type: 'state', state: s, ...extra }); };
  const write = (m) => { if (!sock || sock.destroyed) throw new Error('El juego no está conectado'); sock.write(frame(m)); };
  const request = (command, args) => new Promise((resolve, reject) => {
    const n = ++seq;
    const t = setTimeout(() => { waiting.delete(n); reject(new Error('El juego no respondió')); }, LIMIT);
    waiting.set(n, { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
    try { write({ type: 'request', request: { request_seq: n, command, args } }); } catch (e) { waiting.delete(n); clearTimeout(t); reject(e); }
  });
  async function sendBreaks(list) {
    if (!ready) return [];
    return Promise.all(list.map(async (b) => {
      if (version < 6) { write({ type: 'breakpoints', path: b.path, breakpoints: b.lines.length ? b.lines.map((line) => ({ line, column: 0 })) : undefined }); return { path: b.path, ok: b.lines.map(() => true) }; }
      const r = await request('setBreakpoints', { path: b.path, breakpoints: b.lines }).catch(() => null);
      return { path: b.path, ok: b.lines.map((_, i) => r?.breakpoints?.[i]?.verified !== false) };
    }));
  }
  /** Elige el addon que se depura y arranca: el juego espera parado hasta recibir «resume». */
  async function begin(uuid, passcode) {
    if (!sock) throw new Error('El juego no está conectado');
    write({ type: 'protocol', version, ...(version >= 3 && uuid && { target_module_uuid: uuid }), ...(passcode && { passcode }) });
    ready = true;
    await sendBreaks(breaks);
    write({ type: 'stopOnException', stopOnException: onErrors });
    write({ type: 'resume' });
    set('running', { plugins });
  }
  function receive(m) {
    if (m.type === 'response') {
      const w = waiting.get(m.request_seq);
      waiting.delete(m.request_seq);
      if (m.error) w?.reject(new Error(String(m.error).slice(0, 2000))); else w?.resolve(m.body);
      return;
    }
    const e = m.type === 'event' ? m.event : null;
    if (!e) return;
    if (e.type === 'ProtocolEvent') {
      version = Math.min(Number(e.version) || 1, VERSION);
      plugins = (Array.isArray(e.plugins) ? e.plugins : []).slice(0, 200).map((p) => ({ name: String(p?.name ?? ''), uuid: String(p?.module_uuid ?? '') }));
      set('choose', { plugins, passcode: !!e.require_passcode });
    } else if (e.type === 'StoppedEvent') { if (e.reason === 'entry') write({ type: 'resume' }); else { set('paused', { reason: String(e.reason ?? ''), thread: Number(e.thread) || 0 }); } } else if (e.type === 'PrintEvent') emit({ type: 'print', message: String(e.message ?? '').slice(0, 20000), level: Number(e.logLevel) || 0 });
    else if (e.type === 'NotificationEvent') emit({ type: 'print', message: String(e.message ?? '').slice(0, 20000), level: Number(e.logLevel) || 1 });
  }
  function lost() {
    for (const w of waiting.values()) w.reject(new Error('El juego se desconectó'));
    waiting.clear(); ready = false; plugins = [];
  }
  function attach(s) {
    if (sock) { s.destroy(); return; } // solo un juego a la vez
    sock = s;
    s.setNoDelay(true);
    const split = new Splitter();
    s.on('data', (d) => { try { for (const m of split.push(d)) receive(m); } catch (e) { emit({ type: 'print', level: 3, message: e.message }); s.destroy(); } });
    s.on('error', () => {});
    s.on('close', () => { if (sock !== s) return; sock = null; lost(); if (server) set('waiting'); else set('off', { ended: true }); });
    set('connected');
  }
  async function stop() {
    turn++;
    const s = server, k = sock;
    server = null; sock = null;
    k?.destroy(); lost();
    if (s) await new Promise((r) => { s.close(r); });
    if (state !== 'off') set('off');
  }
  return {
    get state() { return { state, plugins }; },
    async start(mode, port) {
      if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('El puerto tiene que estar entre 1024 y 65535');
      await stop();
      const mine = ++turn;
      if (mode === 'listen') {
        const s = net.createServer(attach);
        await new Promise((resolve, reject) => { s.once('error', (e) => reject(new Error(e.code === 'EADDRINUSE' ? `El puerto ${port} ya lo usa otro programa` : 'No se pudo abrir el puerto: ' + e.code))); s.listen(port, HOST, resolve); });
        if (mine !== turn) { s.close(); return; }
        s.on('error', () => {});
        server = s; set('waiting');
      } else {
        const s = net.connect({ host: HOST, port });
        await new Promise((resolve, reject) => { s.setTimeout(6000, () => { s.destroy(); reject(new Error('El servidor no respondió')); }); s.once('connect', resolve); s.once('error', () => reject(new Error(`No hay ningún servidor esperando en el puerto ${port}. Escribe «script debugger listen ${port}» en su consola.`))); });
        s.setTimeout(0);
        if (mine !== turn) { s.destroy(); return; }
        attach(s);
      }
    },
    stop, begin,
    async breakpoints(list, errors) {
      if (!Array.isArray(list) || list.length > 1000) throw new Error('Argumentos no válidos');
      const next = list.map((b) => ({ path: String(b?.path ?? '').slice(0, 1000), lines: (Array.isArray(b?.lines) ? b.lines : []).filter((n) => Number.isInteger(n) && n > 0).slice(0, 1000) }));
      const changed = errors !== onErrors, old = breaks;
      breaks = next.filter((b) => b.lines.length); onErrors = !!errors;
      if (!ready) return [];
      if (changed) write({ type: 'stopOnException', stopOnException: onErrors });
      // Los archivos que se quedan sin puntos también se comunican
      return sendBreaks([...next, ...old.filter((o) => !next.some((n) => n.path === o.path)).map((o) => ({ path: o.path, lines: [] }))]);
    },
    async command(command, args) {
      if (!COMMANDS.has(command)) throw new Error('Argumentos no válidos');
      const r = await request(command, args);
      if (['continue', 'next', 'stepIn', 'stepOut'].includes(command) && state === 'paused') set('running', { plugins });
      return r ?? null;
    },
  };
}
