/** Partículas: fotos, GIF y vídeo de la vista, y cámaras guardadas. */
import { h, button, dialog, menu, toast, fail } from './core.js';
import { THREE } from './scene.js';
import { MOVES, moveCamera, saveFile } from './particleaids.js';

const nameOf = (v) => String(v.fx?.id ?? 'particula').split(':').pop().replace(/[^\w-]+/g, '_');
/** Dibuja ahora mismo y copia la imagen a un lienzo de ese tamaño. */
function shoot(v, w, hh, into) { const s = v.view; v.draw(); s.renderer.render(s.scene, s.camera); const c = into ?? h('canvas', { width: w, height: hh }), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(s.canvas, 0, 0, w, hh); return g; }
const even = (n) => Math.max(2, Math.round(n / 2) * 2), rest = () => new Promise((r) => setTimeout(r));
function photo(v) { const c = v.view.canvas; return new Promise((ok, no) => shoot(v, c.width, c.height).canvas.toBlob((b) => (b ? ok(b) : no(new Error('No se pudo crear la imagen'))), 'image/png')); }

export function captureMenu(v, e) {
  const r = e.currentTarget.getBoundingClientRect();
  menu(r.left, r.bottom + 4, [
    { label: 'Copiar foto', run: async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': await photo(v) })]); toast('Foto copiada'); } catch (x) { fail(x); } } },
    { label: 'Guardar foto', run: async () => { try { saveFile(nameOf(v) + '.png', await photo(v), 'image/png'); } catch (x) { fail(x); } } }, '-',
    { label: 'Grabar GIF…', run: () => record(v, 'gif').catch(fail) }, { label: 'Grabar vídeo…', run: () => record(v, 'webm').catch(fail) },
  ]);
}
let last = { secs: 3, move: 'quieta', start: true, width: 480 };
async function record(v, kind) {
  const o = await dialog(kind === 'gif' ? 'Grabar GIF' : 'Grabar vídeo', (close) => {
    const secs = h('input', { type: 'number', min: 0.5, max: 15, step: 0.5, value: last.secs }), mv = h('select', {}, MOVES.map(([id, l]) => h('option', { value: id, selected: id === last.move }, l))), from = h('input', { type: 'checkbox', checked: last.start }), width = h('select', {}, [320, 480, 720, 960].map((n) => h('option', { value: n, selected: n === last.width }, n + ' px')));
    return h('form', { onsubmit: (e) => { e.preventDefault(); close({ secs: Math.max(0.5, Math.min(15, +secs.value || 3)), move: mv.value, start: from.checked, width: +width.value }); } }, h('label.field', {}, 'Segundos', secs), h('label.field', {}, 'Cámara', mv), h('label.field', {}, 'Ancho', width), h('label.check', {}, from, h('span', {}, 'Desde el principio del efecto')), h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Grabar')));
  });
  if (!o || v.dead) return; last = o;
  const s = v.view, was = v.playing, from = { pos: s.camera.position.clone(), target: s.controls.target.clone() }, w = even(o.width), hh = even((o.width * s.canvas.height) / s.canvas.width), c = h('canvas', { width: w, height: hh }), info = h('div.recnote', { role: 'status' }, 'Grabando…');
  if (was) v.toggle(); if (o.start) v.restart(); v.stage.append(info);
  const fps = kind === 'gif' ? 20 : 30, n = Math.round(o.secs * fps), frame = (i) => { moveCamera(s, o.move, from, i / n); const g = shoot(v, w, hh, c); v.tickFor(1 / fps); info.textContent = `Grabando… ${Math.round((i / n) * 100)} %`; return g; };
  try {
    if (kind === 'gif') {
      const { encodeGif } = await import('../shared/gif.js'), list = [];
      for (let i = 0; i < n && !v.dead; i++) { list.push(frame(i).getImageData(0, 0, w, hh).data); if (i % 4 === 3) await rest(); }
      if (v.dead) return; info.textContent = 'Guardando…';
      saveFile(nameOf(v) + '.gif', await encodeGif(list, w, hh, fps, (i) => (i % 4 ? null : rest())), 'image/gif');
    } else {
      shoot(v, w, hh, c); const type = ['video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)); if (!type) throw new Error('Este equipo no puede grabar vídeo');
      const rec = new MediaRecorder(c.captureStream(fps), { mimeType: type, videoBitsPerSecond: 6e6 }), bits = [], end = new Promise((r) => { rec.onstop = r; }); rec.ondataavailable = (e) => e.data.size && bits.push(e.data); rec.start(200);
      const t0 = performance.now(); for (let i = 0; i < n && !v.dead; i++) { frame(i); await new Promise((r) => setTimeout(r, Math.max(0, t0 + ((i + 1) * 1000) / fps - performance.now()))); }
      rec.stop(); await end; if (!v.dead) saveFile(nameOf(v) + '.webm', new Blob(bits, { type: 'video/webm' }));
    }
    if (!v.dead) toast(kind === 'gif' ? 'GIF guardado' : 'Vídeo guardado');
  } finally { info.remove(); if (!v.dead) { s.camera.position.copy(from.pos); s.controls.target.copy(from.target); s.controls.update(); s.draw(); if (was) v.toggle(); } }
}
// ---------- Cámaras guardadas ----------
const good = (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
export const loadViews = () => { try { const l = JSON.parse(localStorage.getItem('particleViews') ?? '[]'); return Array.isArray(l) ? l.filter((x) => typeof x?.name === 'string' && good(x.pos) && good(x.at)).slice(0, 12) : []; } catch { return []; } };
export const saveViews = (l) => { try { localStorage.setItem('particleViews', JSON.stringify(l)); } catch { /* solo esta sesión */ } };
const SIDES = [['De frente', [0, 0, 1]], ['De lado', [1, 0, 0]], ['Desde arriba', [0, 1, 0.001]]];
export function viewsBox(panel) {
  const v = panel.view, s = v.view, go = (pos, at) => { s.camera.position.set(...pos); s.controls.target.set(...at); s.controls.update(); s.draw(); }, far = () => s.camera.position.distanceTo(s.controls.target);
  const list = h('div'), draw = () => list.replaceChildren(...v.views.map((x, i) => h('div.row', {}, button(x.name, () => go(x.pos, x.at), { ic: 'camera', cls: 'ghost small grow' }), button('', () => { v.views.splice(i, 1); v.keepViews(); draw(); }, { ic: 'trash', cls: 'ghost small', title: 'Quitar cámara' })))); draw();
  return panel.fold('camaras', 'Cámaras', h('div.row', {}, SIDES.map(([l, d]) => button(l, () => { const t = s.controls.target, n = new THREE.Vector3(...d).normalize().multiplyScalar(far()); go(t.clone().add(n).toArray(), t.toArray()); }, { cls: 'small' }))), list,
    button('Guardar esta cámara', () => { if (v.views.length >= 12) { toast('Quita alguna cámara antes de guardar otra', 'error'); return; } let n = v.views.length + 1; while (v.views.some((x) => x.name === 'Cámara ' + n)) n++; v.views.push({ name: 'Cámara ' + n, pos: s.camera.position.toArray(), at: s.controls.target.toArray() }); v.keepViews(); draw(); }, { ic: 'plus', cls: 'small' }));
}
