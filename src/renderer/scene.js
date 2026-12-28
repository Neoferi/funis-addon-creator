/** Escena 3D común: cámara, controles y dibujo solo cuando algo cambia. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { h, lite } from './core.js';

export { THREE };
THREE.ColorManagement.enabled = false; // los píxeles se muestran tal cual

export class Scene3D {
  constructor(host) {
    this.canvas = h('canvas.view3d', { tabindex: 0, 'aria-label': 'Vista 3D. Arrastra para girar, rueda para acercar, botón derecho para mover.' });
    host.append(this.canvas);
    this.lite = lite.on;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !this.lite, powerPreference: this.lite ? 'low-power' : 'high-performance' });
    this.renderer.setPixelRatio(Math.min(this.lite ? 1 : 2, devicePixelRatio));
    this.renderer.setClearColor(0x101318);
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.05, 4000);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = false;
    this.controls.addEventListener('change', () => this.draw());
    this.controls.addEventListener('start', () => { this.touched = true; });
    this.frame = null; // función por fotograma mientras hay animación
    this.before = null; // se llama justo antes de dibujar
    this.pending = 0;
    this.last = 0;
    this.ro = new ResizeObserver(() => this.resize(host));
    this.ro.observe(host);
    this.resize(host);
  }

  resize(host) {
    const w = host.clientWidth, hh = host.clientHeight;
    if (!w || !hh || this.dead) return;
    this.renderer.setSize(w, hh, false);
    if (this.paint) { this.draw(); return; }
    this.camera.aspect = w / hh;
    this.camera.updateProjectionMatrix();
    this.draw();
  }

  /** Pide un fotograma; varias peticiones seguidas se dibujan una vez. */
  draw() {
    if (this.pending || this.dead) return;
    this.pending = requestAnimationFrame((t) => {
      this.pending = 0;
      if (this.dead) return;
      if (this.frame) {
        // Una animación en una pestaña que no se ve espera sin dibujar
        if (!this.canvas.offsetParent) { this.last = 0; setTimeout(() => this.draw(), 300); return; }
        // El modo ligero anima a unos 30 fotogramas por segundo
        if (this.lite && this.last && t - this.last < 30) { this.draw(); return; }
      }
      const dt = Math.min(0.1, (t - (this.last || t)) / 1000);
      this.last = t;
      if (this.frame) { this.frame(dt); this.draw(); }
      this.before?.();
      if (this.paint) this.paint(); else this.renderer.render(this.scene, this.camera);
    });
  }

  play(fn) { this.frame = fn; this.last = 0; this.draw(); }

  /** Encuadra una caja. */
  fit(box, dir = [1, 0.7, -1.4]) {
    if (box.isEmpty()) box.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5));
    const c = box.getCenter(new THREE.Vector3()), r = Math.max(0.3, box.getSize(new THREE.Vector3()).length() / 2);
    const half = (this.camera.fov * Math.PI) / 360;
    this.controls.target.copy(c);
    this.camera.position.copy(c).add(new THREE.Vector3(...dir).normalize().multiplyScalar((r / Math.sin(Math.min(half, Math.atan(Math.tan(half) * this.camera.aspect)))) * 1.02));
    this.camera.near = Math.max(0.02, r / 500);
    this.camera.far = r * 60 + 100;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.draw();
  }

  dispose() {
    this.dead = true;
    this.ro.disconnect();
    cancelAnimationFrame(this.pending);
    this.controls.dispose();
    this.scene.traverse((o) => { o.geometry?.dispose(); for (const m of [].concat(o.material ?? [])) { m.map?.dispose(); m.uniforms?.map?.value?.dispose(); m.dispose(); } });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}

export function makeTexture(img) {
  const t = new THREE.DataTexture(new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.length), img.width, img.height, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** Textura de aviso para lo que no se encuentra. */
export function missingTexture() {
  const d = new Uint8ClampedArray(16 * 16 * 4);
  for (let i = 0; i < 256; i++) { const on = ((i % 16) >> 3) ^ (i >> 7); d.set(on ? [240, 0, 240, 255] : [20, 20, 20, 255], i * 4); }
  return { width: 16, height: 16, data: d };
}
