/** Mensajes del depurador de scripts de Minecraft: 8 cifras hexadecimales con la longitud, un salto de línea y el JSON. */
const enc = new TextEncoder(), dec = new TextDecoder();
export const MAX_FRAME = 32 * 1024 * 1024;
export const VERSION = 11;

export function frame(msg) {
  const body = enc.encode(JSON.stringify(msg) + '\n'), out = new Uint8Array(9 + body.length);
  out.set(enc.encode(body.length.toString(16).padStart(8, '0') + '\n'));
  out.set(body, 9);
  return out;
}

/** Junta los trozos que llegan por la red y devuelve los mensajes completos. */
export class Splitter {
  chunks = []; size = 0;
  push(chunk) {
    this.chunks.push(chunk); this.size += chunk.length;
    const out = [];
    let buf = null;
    for (;;) {
      if (this.size < 9) break;
      if (!buf) buf = this.join();
      const head = dec.decode(buf.subarray(0, 9));
      if (!/^[0-9a-f]{8}\n$/i.test(head)) throw new Error('Lo que se conectó no es el depurador de Minecraft');
      const n = parseInt(head, 16);
      if (n > MAX_FRAME) throw new Error('El juego envió un mensaje demasiado grande');
      if (buf.length < 9 + n) break;
      const text = dec.decode(buf.subarray(9, 9 + n));
      buf = buf.subarray(9 + n); this.chunks = [buf]; this.size = buf.length;
      if (text.trim()) out.push(JSON.parse(text));
    }
    return out;
  }
  join() {
    if (this.chunks.length === 1) return this.chunks[0];
    const b = new Uint8Array(this.size);
    let i = 0;
    for (const c of this.chunks) { b.set(c, i); i += c.length; }
    this.chunks = [b];
    return b;
  }
}
/** Ruta de un script tal como la nombra el juego (respecto a «scripts/»). */
export const toGame = (rel) => rel.replace(/^scripts\//i, '');
export const fromGame = (f) => 'scripts/' + String(f ?? '').replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^scripts\//i, '');
