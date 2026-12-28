/** Fotografías de estructuras sin abrirlas en pantalla. */
import { h } from './core.js';
import { THREE } from './scene.js';
import { BlockWorld, CHUNK } from './blocks.js';
import { Structure, readNbt } from '../shared/nbt.js';
import { get } from '../shared/structblock.js';
import { localPos } from '../shared/structops.js';

const FROM = { northeast: [1, 0.85, -1], northwest: [-1, 0.85, -1], southeast: [1, 0.85, 1], southwest: [-1, 0.85, 1], top: [0, 1, 0.0001], bottom: [0, -1, 0.0001], north: [0, 0, -1], south: [0, 0, 1], east: [1, 0, 0], west: [-1, 0, 0] };
const NAMES = { northeast: 'Desde el noreste', northwest: 'Desde el noroeste', southeast: 'Desde el sureste', southwest: 'Desde el suroeste', top: 'Desde arriba (norte arriba)', bottom: 'Desde abajo', north: 'Desde el norte', south: 'Desde el sur', east: 'Desde el este', west: 'Desde el oeste', inside: 'Por dentro' };

/** @returns {Promise<{data:Uint8Array, notes:string[]}>} imagen PNG con una fila por estructura */
export async function structshot({ list, views, cut, inside, size }) {
  const world = new BlockWorld(), canvas = h('canvas', { width: size, height: size }), r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  r.setSize(size, size, false); r.outputColorSpace = THREE.LinearSRGBColorSpace; r.setClearColor(0x2a2f38);
  const cams = inside ? ['inside'] : views, out = h('canvas', { width: cams.length * size, height: list.length * size }), x = out.getContext('2d'), scenes = [];
  try {
    const all = list.map((l) => ({ s: new Structure(readNbt(l.data)), label: l.label }));
    // Los modelos de todas se preparan antes de dibujar: el atlas de texturas es común
    for (const { s } of all) await world.prepare(s.palette);
    for (const [row, { s, label }] of all.entries()) {
      const lim = (v, i) => Math.max(0, Math.min(s.size[i] - 1, Math.round(v))), lo = cut ? cut.from.map((v, i) => lim(Math.min(v, cut.to[i]), i)) : [0, 0, 0], hi = cut ? cut.from.map((v, i) => lim(Math.max(v, cut.to[i]), i) + 1) : [...s.size];
      const at = (a, b, c, l) => (a < lo[0] || b < lo[1] || c < lo[2] || a >= hi[0] || b >= hi[1] || c >= hi[2] ? -1 : s.at(a, b, c, l)), scene = new THREE.Scene();
      scenes.push(scene);
      for (let a = lo[0]; a < hi[0]; a += CHUNK) for (let b = lo[1]; b < hi[1]; b += CHUNK) for (let c = lo[2]; c < hi[2]; c += CHUNK) { const g = world.mesh(s.palette, at, [a, b, c], [Math.min(a + CHUNK, hi[0]), Math.min(b + CHUNK, hi[1]), Math.min(c + CHUNK, hi[2])]); if (g) scene.add(g); }
      for (const e of s.entities) { const p = localPos(s, e); if (!p || p.some((v, i) => v < lo[i] || v > hi[i])) continue; const id = String(get(e, 'identifier')), hue = [...id].reduce((q, ch) => (q * 31 + ch.charCodeAt(0)) % 360, 7), m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.6, 0.6), new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(hue / 360, 0.9, 0.6) })); m.position.set(p[0], p[1] + 0.8, p[2]); scene.add(m); }
      const c = new THREE.Vector3(...lo.map((v, i) => (v + hi[i]) / 2)), q = hi.map((v, i) => v - lo[i]), R = Math.hypot(...q) / 2;
      for (const [col, v] of cams.entries()) {
        let cam;
        if (inside) { cam = new THREE.PerspectiveCamera(85, 1, 0.05, R * 4 + 50); cam.position.set(inside.at[0] + 0.5, inside.at[1] + 0.62, inside.at[2] + 0.5); const t = inside.look.map((k, i) => k + 0.5 + (i ? 0 : 1e-4)); cam.lookAt(...t); } else {
          const d = new THREE.Vector3(...FROM[v]).normalize(), flat = Math.abs(d.y) > 0.99 || !d.y;
          if (flat) { const k = (Math.abs(d.y) > 0.9 ? Math.max(q[0], q[2]) : Math.max(q[1], d.x ? q[2] : q[0])) / 2 * 1.05; cam = new THREE.OrthographicCamera(-k, k, k, -k, 0.01, R * 8 + 10); cam.position.copy(c).addScaledVector(d, R * 3 + 1); } else { cam = new THREE.PerspectiveCamera(30, 1, 0.1, R * 12 + 50); cam.position.copy(c).addScaledVector(d, (R / Math.sin(Math.PI / 12)) * 0.95); }
          cam.lookAt(c);
        }
        cam.updateMatrixWorld(true);
        r.render(scene, cam);
        x.drawImage(canvas, col * size, row * size);
        const text = [label, NAMES[v]].filter(Boolean).join(' · ');
        x.font = `${Math.max(13, size / 30)}px sans-serif`; x.lineWidth = 3; x.strokeStyle = '#000'; x.strokeText(text, col * size + 8, row * size + Math.max(18, size / 22)); x.fillStyle = '#fff'; x.fillText(text, col * size + 8, row * size + Math.max(18, size / 22));
        x.lineWidth = 1; x.strokeStyle = '#141820'; x.strokeRect(col * size + 0.5, row * size + 0.5, size - 1, size - 1);
      }
    }
    const b = await new Promise((y) => out.toBlob(y, 'image/png'));
    if (!b) throw new Error('No se pudo crear la imagen');
    return { data: new Uint8Array(await b.arrayBuffer()), notes: [...new Set(world.notes)] };
  } finally { for (const s of scenes) s.traverse((o) => { o.geometry?.dispose(); }); world.dispose(); r.dispose(); r.forceContextLoss(); }
}
