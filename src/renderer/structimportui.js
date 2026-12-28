/** Trae una construcción de Java y enseña qué no tiene equivalente antes de guardarla. */
import { h, api, button, dialog, state, emit, fail, toast } from './core.js';
import { checkPath, namespace } from './explorer.js';
import { importJava, importText } from '../shared/structimport.js';
import { structWorld } from './structworld.js';

const LIMIT = 512 * 1024 * 1024;
/** Descomprime con un tope, para que un archivo pequeño no pueda llenar la memoria. */
async function gunzip(b) {
  if (b[0] !== 31 || b[1] !== 139) return b;
  const rd = new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip')).getReader(), parts = []; let n = 0;
  try { for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > LIMIT) { await rd.cancel(); throw new Error('big'); } parts.push(value); } } catch (e) { throw new Error(e.message === 'big' ? 'Ese archivo es demasiado grande' : 'El archivo está dañado'); }
  const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
export function importJavaDialog() {
  return new Promise((done) => {
    const input = h('input', { type: 'file', accept: '.nbt,.schem,.schematic,.litematic', oncancel: () => done(null), onchange: async () => { const f = input.files[0]; try { done(f ? await review(f) : null); } catch (e) { fail(e); done(null); } } });
    input.click();
  });
}
async function review(f) {
  const bp = state.project?.bp; if (!bp) throw new Error('Abre un proyecto con behavior pack');
  if (f.size > 64 * 1024 * 1024) throw new Error('Ese archivo es demasiado grande');
  const ext = f.name.split('.').pop().toLowerCase(), data = await gunzip(new Uint8Array(await f.arrayBuffer())), w = await structWorld(), opt = { ext, blocks: w.blocks, known: w.known, own: w.own, unknown: 'void', entities: true };
  let r = importJava(data, opt);
  const name = f.name.replace(/\.[^.]+$/, '').toLowerCase().normalize('NFD').replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'construccion';
  const rel = await dialog('Construcción de Java', (close) => {
    const path = h('input', { value: `structures/${namespace()}/${name}.mcstructure`, spellcheck: false, autofocus: true }), err = h('p.error', { role: 'alert' }), out = h('pre.report', {}, importText(r.report));
    const again = () => { try { r = importJava(data, opt); out.textContent = importText(r.report); err.textContent = ''; } catch (e) { err.textContent = e.message; } };
    const go = async (e) => {
      e.preventDefault(); const p = path.value.trim(), have = state.files.get(bp.id)?.files.some((x) => x.toLowerCase() === p.toLowerCase());
      const bad = checkPath(p) || (!/^structures\/.+\.mcstructure$/i.test(p) ? 'La ruta debe empezar por structures/ y terminar en .mcstructure' : have ? `Ya existe «${p}»` : null);
      if (bad) { err.textContent = bad; return; }
      try { await api('write', bp.id, p, r.bytes, null); close(p); } catch (x) { err.textContent = x.message; }
    };
    return h('form', { onsubmit: go }, out, r.report.missing.length > 0 && h('label.field', {}, 'Lo que no existe en Bedrock', h('select', { onchange: (e) => { opt.unknown = ['void', 'air', 'magenta_wool'][e.target.selectedIndex]; again(); } }, h('option', {}, 'Dejarlo sin nada'), h('option', {}, 'Poner aire'), h('option', {}, 'Marcarlo con lana magenta'))),
      h('label.check', {}, h('input', { type: 'checkbox', checked: true, onchange: (e) => { opt.entities = e.target.checked; again(); } }), 'Traer también las entidades'), h('label.field', {}, 'Guardar en', path), err, h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Importar')));
  }, { wide: true });
  if (rel) { toast(`Importada: ${rel}`); emit('open', { id: bp.id, rel }); }
  return rel;
}
