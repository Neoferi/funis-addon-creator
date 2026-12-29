/** Fotografías de un modelo sin abrirlo en pantalla: capturas, hojas de vistas y fotogramas de animación. */
import { h } from './core.js';
import { THREE, makeTexture } from './scene.js';
import { buildModel, resetPose, Clip } from './model.js';
import { MolangContext } from '../shared/molang.js';
import { skipper } from '../shared/visible.js';
import { glowOf } from './assets.js';
import { gameMaterial } from './material.js';

export const DIRS = { front: [0, 0, -1], back: [0, 0, 1], left: [-1, 0, 0], right: [1, 0, 0], top: [0, 1, -0.0001], bottom: [0, -1, -0.0001], three_quarter: [1, 0.7, -1.4], three_quarter_back: [-1, 0.6, 1.4] };
const NAMES = { front: 'Frente', back: 'Atrás', left: 'Lado izquierdo de la pantalla', right: 'Lado derecho', top: 'Arriba', bottom: 'Abajo', three_quarter: 'Tres cuartos', three_quarter_back: 'Tres cuartos, atrás' };

/** Graba una vuelta de una animación. pose(modelo, tiempo) coloca los huesos. @returns {Promise<Uint8Array>} */
export async function record({ g, img, length, size = 400, fps = 20, back = '', dir = [1, 0.7, -1.4], pose, pause }) {
  const { encodeGif } = await import('../shared/gif.js'), n = Math.max(1, Math.min(300, Math.round(length * fps)));
  const canvas = h('canvas', { width: size, height: size }), r = new THREE.WebGLRenderer({ canvas, antialias: !!back, alpha: true, preserveDrawingBuffer: true });
  r.setSize(size, size, false); r.outputColorSpace = THREE.LinearSRGBColorSpace; r.setClearColor(back || '#000000', back ? 1 : 0);
  const map = img ? makeTexture(img) : null, mat = new THREE.MeshBasicMaterial({ map, color: map ? 0xffffff : 0x9db7dc, vertexColors: true, alphaTest: 0.05, side: THREE.DoubleSide }), d = g.description;
  const model = buildModel({ bones: g.bones, tw: +d.texture_width || 64, th: +d.texture_height || 64 }, mat), scene = new THREE.Scene(), out = h('canvas', { width: size, height: size }), x = out.getContext('2d', { willReadFrequently: true });
  scene.add(model.group);
  try {
    const set = (t) => { resetPose(model); pose(model, t); model.group.updateMatrixWorld(true); }, all = new THREE.Box3();
    for (let i = 0; i < n; i++) { set((length * i) / n); all.union(new THREE.Box3().setFromObject(model.group)); }
    if (all.isEmpty()) throw new Error('El modelo no tiene nada que mostrar');
    const c = all.getCenter(new THREE.Vector3()), R = all.getSize(new THREE.Vector3()).length() / 2, cam = new THREE.PerspectiveCamera(30, 1, 0.01, R * 40 + 10), frames = [];
    cam.position.copy(c).addScaledVector(new THREE.Vector3(...dir).normalize(), (R / Math.sin((15 * Math.PI) / 180)) * 1.02); cam.lookAt(c); cam.updateMatrixWorld(true);
    for (let i = 0; i < n; i++) { set((length * i) / n); r.render(scene, cam); x.clearRect(0, 0, size, size); x.drawImage(canvas, 0, 0); frames.push(x.getImageData(0, 0, size, size).data); if (i % 10 === 9) await pause?.(); }
    return await encodeGif(frames, size, size, fps, (i) => (i % 4 ? null : pause?.()));
  } finally { scene.traverse((o) => o.geometry?.dispose()); mat.dispose(); map?.dispose(); r.dispose(); r.forceContextLoss(); }
}

/** @returns {Promise<Uint8Array>} imagen PNG */
export async function snapshot({ g, img, skip, size = 512, views = ['three_quarter'], anim, times, clear = false, labels = views.length > 1 || !!times }) {
  const list = views.slice(0, 8).filter((v) => DIRS[v]), frames = anim && times?.length ? times.slice(0, 16) : [null];
  if (!list.length) throw new Error('Vista desconocida. Disponibles: ' + Object.keys(DIRS).join(', '));
  const shots = frames.flatMap((t) => list.map((v) => [t, v])).slice(0, 24), cols = Math.min(shots.length, shots.length > 4 ? Math.ceil(Math.sqrt(shots.length * 1.4)) : shots.length > 2 ? 2 : shots.length), rows = Math.ceil(shots.length / cols);
  size = Math.max(64, Math.min(1024, Math.round(+size || 512)));
  // Con un material que brilla según el alfa, los píxeles casi transparentes son color, no huecos
  const glow = img && await glowOf(g.description.identifier).catch(() => null);
  const canvas = h('canvas', { width: size, height: size }), r = new THREE.WebGLRenderer({ canvas, antialias: !clear, alpha: true, preserveDrawingBuffer: true });
  r.setSize(size, size, false); r.outputColorSpace = THREE.LinearSRGBColorSpace; r.setClearColor(0x2a2f38, clear ? 0 : 1);
  const map = img ? makeTexture(img) : null, mat = glow ? gameMaterial(map, glow) : new THREE.MeshBasicMaterial({ map, color: map ? 0xffffff : 0x9db7dc, vertexColors: true, alphaTest: 0.05, side: THREE.DoubleSide });
  const d = g.description, model = buildModel({ bones: g.bones, tw: +d.texture_width || 64, th: +d.texture_height || 64 }, mat, skipper(skip && new Set(skip))), scene = new THREE.Scene();
  scene.add(model.group);
  try {
    const clip = anim ? new Clip(anim) : null, pose = (t) => { resetPose(model); if (clip && t !== null) { clip.time = +t || 0; clip.weight = null; clip.apply(model, new MolangContext({ life_time: clip.time, anim_time: clip.time, modified_move_speed: 1, modified_distance_moved: clip.time * 4, is_on_ground: 1, is_alive: 1, health: 20, max_health: 20 }), 1); } model.group.updateMatrixWorld(true); };
    const all = new THREE.Box3();
    for (const t of frames) { pose(t); all.union(new THREE.Box3().setFromObject(model.group)); }
    if (all.isEmpty()) throw new Error(skip?.length ? 'Con eso oculto no queda ninguna pieza a la vista' : 'El modelo no tiene nada que mostrar');
    const c = all.getCenter(new THREE.Vector3()), q = all.getSize(new THREE.Vector3()), R = q.length() / 2;
    const out = h('canvas', { width: cols * size, height: rows * size }), x = out.getContext('2d');
    for (const [i, [t, v]] of shots.entries()) {
      pose(t);
      const dir = new THREE.Vector3(...DIRS[v]).normalize(), flat = !v.startsWith('three');
      let cam;
      if (flat) { const w = v === 'left' || v === 'right' ? q.z : q.x, hh = v === 'top' || v === 'bottom' ? q.z : q.y, k = (Math.max(w, hh) / 2) * 1.08 || 0.1; cam = new THREE.OrthographicCamera(-k, k, k, -k, 0.01, R * 8 + 10); cam.position.copy(c).addScaledVector(dir, R * 3 + 1); } else { cam = new THREE.PerspectiveCamera(30, 1, 0.01, R * 40 + 10); cam.position.copy(c).addScaledVector(dir, (R / Math.sin((15 * Math.PI) / 180)) * 1.02); }
      cam.lookAt(c); cam.updateMatrixWorld(true);
      r.render(scene, cam);
      const X = (i % cols) * size, Y = Math.floor(i / cols) * size;
      x.drawImage(canvas, X, Y);
      if (labels) { x.font = `${Math.max(12, size / 28)}px sans-serif`; x.fillStyle = '#ffffff'; x.fillText((t !== null ? `${(+t).toFixed(2)} s · ` : '') + NAMES[v], X + 8, Y + Math.max(18, size / 20)); x.strokeStyle = '#141820'; x.strokeRect(X + 0.5, Y + 0.5, size - 1, size - 1); }
    }
    const b = await new Promise((y) => out.toBlob(y, 'image/png'));
    if (!b) throw new Error('No se pudo crear la imagen');
    return new Uint8Array(await b.arrayBuffer());
  } finally { scene.traverse((o) => o.geometry?.dispose()); mat.dispose(); map?.dispose(); r.dispose(); r.forceContextLoss(); }
}
