/**
 * Complementos: archivos .js sueltos que se ejecutan aislados en un hilo de la interfaz, sin red, sin acceso al
 * sistema y sin ver la página. Solo pueden pedir las herramientas del programa que su cabecera declare.
 */
import path from 'node:path';
import fsp from 'node:fs/promises';
import crypto from 'node:crypto';
import { TOOLS } from './tools.js';

const MAX = 1024 * 1024, ID = /^[a-z0-9_-]{1,40}$/;
export const PERMISSIONS = ['read', 'write'];
const hashOf = (b) => crypto.createHash('sha256').update(b).digest('hex');

/** Lee la cabecera sin ejecutar nada: es un comentario con JSON. */
export function readHeader(text) {
  const m = /^\uFEFF?\s*\/\*\s*@complemento\s*(\{[\s\S]*?\})\s*\*\//.exec(text);
  if (!m) throw new Error('No es un complemento de este programa: le falta la cabecera «/* @complemento { … } */». Los complementos de Blockbench no son compatibles.');
  let j;
  try { j = JSON.parse(m[1]); } catch { throw new Error('La cabecera del complemento no es un JSON válido'); }
  const s = (k, n) => (typeof j[k] === 'string' ? j[k].trim().slice(0, n) : '');
  if (!ID.test(s('id', 41))) throw new Error('El complemento necesita un «id» con minúsculas, números, _ o -');
  if (!s('name', 60)) throw new Error('El complemento necesita un «name»');
  return { id: j.id, name: s('name', 60), version: s('version', 20), author: s('author', 60), description: s('description', 400), permissions: PERMISSIONS.filter((p) => Array.isArray(j.permissions) && j.permissions.includes(p)) };
}

/** enabled: { id: huella } de los archivos que el usuario ha aceptado. */
export function createPlugins({ dir, enabled, setEnabled, trash, tools, open }) {
  const file = (id) => { if (!ID.test(id)) throw new Error('Complemento no válido'); return path.join(dir, id + '.js'); };
  const load = async (id) => { const p = file(id), st = await fsp.lstat(p); if (!st.isFile() || st.size > MAX) throw new Error('El archivo del complemento no es válido'); const data = await fsp.readFile(p), text = data.toString('utf8'); return { text, hash: hashOf(data), meta: readHeader(text) }; };
  const save = async (text) => {
    const meta = readHeader(text), p = file(meta.id);
    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(p, text);
    return meta.id;
  };
  /** Solo si está encendido y su archivo es exactamente el que se aceptó. */
  const active = async (id) => { const x = await load(id); if (!Object.hasOwn(enabled(), id) || enabled()[id] !== x.hash) throw new Error('Ese complemento está apagado'); return x; };
  return {
    async list() {
      const out = [];
      for (const f of (await fsp.readdir(dir).catch(() => [])).filter((x) => x.endsWith('.js')).slice(0, 200)) {
        const id = f.slice(0, -3);
        try { const { hash, meta } = await load(id), on = Object.hasOwn(enabled(), id) ? enabled()[id] : null; if (meta.id !== id) throw new Error('El nombre del archivo no coincide con su «id»'); out.push({ ...meta, hash, on: on === hash, changed: !!on && on !== hash }); } catch (e) { out.push({ id, name: f, error: e.message, permissions: [] }); }
      }
      return out.sort((a, b) => a.name.localeCompare(b.name));
    },
    async install(from) {
      const st = await fsp.stat(from);
      if (st.size > MAX) throw new Error('Ese archivo es demasiado grande para ser un complemento');
      return save(await fsp.readFile(from, 'utf8')); // instalar no enciende: eso lo decide el usuario viendo sus permisos
    },
    async create(text) { const id = readHeader(text).id; if (await fsp.stat(file(id)).catch(() => null)) throw new Error('Ya existe'); return save(text); },
    /** hash es el del archivo que el usuario ha visto al aceptar. */
    async enable(id, on, hash) {
      const e = { ...enabled() };
      if (on) { const x = await load(id); if (x.meta.id !== id) throw new Error('El nombre del archivo no coincide con su «id»'); if (x.hash !== hash) throw new Error('El complemento ha cambiado. Vuelve a revisarlo.'); e[id] = x.hash; } else delete e[id];
      setEnabled(e);
    },
    code: async (id) => (await active(id)).text,
    async remove(id) { const p = file(id), e = { ...enabled() }; delete e[id]; setEnabled(e); await trash(p); },
    folder: async () => { await fsp.mkdir(dir, { recursive: true }); await open(dir); },
    async tool(id, name, args) {
      const { meta } = await active(id), t = TOOLS.find((x) => x.name === name);
      if (!t) throw new Error('Herramienta desconocida: ' + name);
      const p = t.write ? 'write' : 'read';
      if (!meta.permissions.includes(p)) throw new Error(`Este complemento no tiene permiso para ${p === 'write' ? 'modificar' : 'leer'} el proyecto`);
      return tools.call(name, args, { vision: true, refs: [] });
    },
  };
}
