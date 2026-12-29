/** Piezas de interfaz del taller 3D: secciones plegables, brújula, cuadro de color y números que se arrastran. */
import { h } from './core.js';
import { THREE } from './scene.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, props = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props)) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); e.append(...kids); return e; };

const shut = new Map();
/** Sección con título que recuerda si está abierta. */
export function section(id, title, kids, open = true) {
  return h('details.sec', { open: shut.get(id) ?? open, ontoggle: (e) => shut.set(id, e.target.open) }, h('summary', {}, title), h('div.secbody', {}, kids));
}

/** Arrastrar en horizontal sobre un número cambia su valor. Un clic normal permite escribir. */
export function scrubbing(root) {
  root.addEventListener('pointerdown', (e) => {
    const i = e.target;
    if (e.button || i.tagName !== 'INPUT' || i.disabled || i === document.activeElement || !(i.type === 'number' || i.classList.contains('mol') || i.classList.contains('calc')) || i.value.trim() === '' && !i.placeholder || !Number.isFinite(+(i.value || i.placeholder))) return;
    const from = +(i.value || i.placeholder), old = i.value, step = +i.step || (i.classList.contains('mol') ? 0.5 : 1), x0 = e.clientX, dec = (String(step).split('.')[1] ?? '').length;
    let on = false;
    e.preventDefault();
    i.setPointerCapture(e.pointerId);
    const put = (v) => { if (i.min !== '' && i.type === 'number') v = Math.max(+i.min, v); if (i.max !== '' && i.type === 'number') v = Math.min(+i.max, v); i.value = String(+v.toFixed(Math.max(dec, 3))); };
    const move = (m) => { const d = m.clientX - x0; if (!on && Math.abs(d) < 4) return; on = true; i.classList.add('scrub'); put(from + Math.round(d / 6) * step * (m.shiftKey ? 10 : 1)); };
    const end = (m) => {
      i.removeEventListener('pointermove', move); i.removeEventListener('pointerup', end); i.removeEventListener('pointercancel', end); i.classList.remove('scrub');
      if (!on) { if (m.type === 'pointerup') { i.focus(); i.select(); } return; }
      if (m.type === 'pointercancel') { i.value = old; return; }
      if (i.value !== old) { i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }
    };
    i.addEventListener('pointermove', move); i.addEventListener('pointerup', end); i.addEventListener('pointercancel', end);
  });
}

/** Brújula: enseña hacia dónde miran los ejes y, al hacer clic, coloca la vista en ese lado. */
export class Compass {
  constructor(host, camera, look) {
    this.camera = camera; this.q = new THREE.Quaternion(); this.v = new THREE.Vector3();
    // En los archivos de Bedrock el eje X va al revés que en la escena
    this.balls = [['X', [-1, 0, 0], 'x', 'Izquierda'], ['Y', [0, 1, 0], 'y', 'Arriba'], ['Z', [0, 0, 1], 'z', 'Atrás'], ['', [1, 0, 0], 'x', 'Derecha'], ['', [0, -1, 0], 'y', 'Abajo'], ['', [0, 0, -1], 'z', 'Frente']].map(([text, dir, cls, label]) => {
      const t = svg('title'); t.textContent = label;
      const line = text ? svg('line', { x1: 0, y1: 0, class: cls }) : null, g = svg('g', { class: `ball ${cls}${text ? '' : ' back'}`, role: 'button', 'aria-label': label, onclick: () => look(dir[1] ? [dir[0], dir[1], -0.0001] : dir) }, t, svg('circle', { r: text ? 9 : 6.5 }));
      if (text) { const l = svg('text', { 'text-anchor': 'middle', dy: '.35em' }); l.textContent = text; g.append(l); }
      return { dir, line, g };
    });
    this.root = svg('svg', { class: 'compass', viewBox: '-42 -42 84 84', width: 84, height: 84 });
    host.append(this.root);
  }
  update() {
    this.q.copy(this.camera.quaternion).invert();
    const key = this.q.toArray().map((x) => x.toFixed(3)).join();
    if (key === this.key) return;
    this.key = key;
    for (const b of this.balls) { this.v.set(...b.dir).applyQuaternion(this.q); b.z = this.v.z; const x = (this.v.x * 30).toFixed(1), y = (-this.v.y * 30).toFixed(1); b.g.setAttribute('transform', `translate(${x} ${y})`); if (b.line) { b.line.setAttribute('x2', x); b.line.setAttribute('y2', y); } }
    this.root.replaceChildren(...[...this.balls].sort((a, b) => a.z - b.z).flatMap((b) => [b.line, b.g]).filter(Boolean));
  }
}

export const toHsv = ([r, g, b]) => { r /= 255; g /= 255; b /= 255; const v = Math.max(r, g, b), d = v - Math.min(r, g, b); const t = !d ? 0 : v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4; return [t * 60, v ? d / v : 0, v]; };
export const fromHsv = (t, s, v) => [5, 3, 1].map((n) => { const k = (n + t / 60) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))); });
let lastHue = 0;
/** Cuadro de saturación y brillo con la barra de tono al lado. */
export function colorPlane(color, onInput, onDone) {
  let [t, s, v] = toHsv(color);
  if (!s || !v) t = lastHue;
  const dot = h('i.dot2'), mark = h('i.bar2'), plane = h('div.plane', { tabindex: 0, role: 'slider', 'aria-label': 'Saturación y brillo' }, dot), hue = h('div.huebar', { tabindex: 0, role: 'slider', 'aria-label': 'Tono' }, mark);
  const show = () => { lastHue = t; plane.style.backgroundColor = `hsl(${t} 100% 50%)`; dot.style.left = s * 100 + '%'; dot.style.top = (1 - v) * 100 + '%'; mark.style.top = (t / 360) * 100 + '%'; plane.setAttribute('aria-valuetext', `${Math.round(s * 100)} %, ${Math.round(v * 100)} %`); hue.setAttribute('aria-valuenow', Math.round(t)); };
  const send = () => { show(); onInput([...fromHsv(t, s, v), color[3] ?? 255]); }, lim = (x) => Math.max(0, Math.min(1, x));
  const drag = (el, fn) => { el.addEventListener('pointerdown', (e) => { if (e.button) return; el.setPointerCapture(e.pointerId); const at = (m) => { const r = el.getBoundingClientRect(); fn(lim((m.clientX - r.left) / r.width), lim((m.clientY - r.top) / r.height)); send(); }, end = () => { el.removeEventListener('pointermove', at); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end); onDone(); }; at(e); el.addEventListener('pointermove', at); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); }); };
  drag(plane, (x, y) => { s = x; v = 1 - y; }); drag(hue, (_, y) => { t = Math.min(359.9, y * 360); });
  const keys = (el, fn) => el.addEventListener('keydown', (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); fn(d[0], d[1]); send(); });
  keys(plane, (x, y) => { s = lim(s + x * 0.02); v = lim(v + y * 0.02); }); keys(hue, (x, y) => { t = (t - y * 3 + x * 3 + 360) % 360; });
  show();
  return h('div.colorplane', {}, plane, hue);
}

/** Atajos útiles del modo actual, al pie de la vista. */
export const hintBar = (list) => h('div.keyhints', {}, list.map(([k, l]) => h('span', {}, h('kbd', {}, k), ' ', l)));

/**
 * Hace que un material enseñe los píxeles de su textura: una línea entre cada dos, el pincel y la zona elegida.
 * Se calcula en la tarjeta gráfica, así que no cuesta más por tener un modelo grande. Los píxeles transparentes
 * de una pieza también enseñan su rejilla, porque se pueden pintar.
 */
export const pixelUniforms = () => ({ pxOn: { value: 0 }, pxSize: { value: new THREE.Vector2(1, 1) }, pxCur: { value: new THREE.Vector4(0, 0, 0, 0) }, pxSel: { value: null }, pxSelOn: { value: 0 }, pxTint: { value: new THREE.Vector3(1, 1, 1) } });
export function showPixels(mat, uniforms) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float pxOn; uniform vec2 pxSize; uniform vec4 pxCur; uniform sampler2D pxSel; uniform float pxSelOn; uniform vec3 pxTint;\nvoid main() {').replace('#include <color_fragment>', `#include <color_fragment>
#ifdef USE_MAP
{
  vec2 t = vMapUv * pxSize, w = max(fwidth(t), vec2(1e-5));
  float lum = dot(diffuseColor.rgb, vec3(.3, .59, .11));
  bool dark = lum > .45;
  if (pxOn > .5) {
    vec2 l = clamp(1.1 - abs(fract(t - .5) - .5) / w, 0., 1.) * clamp(1.6 - 6. * w, 0., 1.);
    float k = max(l.x, l.y);
    if (diffuseColor.a < .05) diffuseColor = vec4(.58, .66, .82, k * .6);
    else diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dark ? 0. : 1.), k * .34);
  }
  if (pxSelOn > .5 && texture2D(pxSel, t / pxSize).r > .5) {
    vec2 e = w * 1.8 / pxSize, p = t / pxSize;
    #define FUERA(q) (any(lessThan(q, vec2(0.))) || any(greaterThan(q, vec2(1.))) || texture2D(pxSel, q).r < .5)
    if (FUERA(p + vec2(e.x, 0.)) || FUERA(p - vec2(e.x, 0.)) || FUERA(p + vec2(0., e.y)) || FUERA(p - vec2(0., e.y))) diffuseColor = vec4(vec3(mod(floor((gl_FragCoord.x + gl_FragCoord.y) / 5.), 2.)), 1.);
  }
  if (pxCur.z > pxCur.x && all(greaterThan(t, pxCur.xy)) && all(lessThan(t, pxCur.zw))) {
    vec2 e = min(t - pxCur.xy, pxCur.zw - t) / w;
    diffuseColor = min(e.x, e.y) < 1.8 ? vec4(vec3(dark ? .04 : 1.), 1.) : vec4(mix(diffuseColor.rgb, pxTint, .55), max(diffuseColor.a, .6));
  }
}
#endif`);
  };
  mat.customProgramCacheKey = () => 'pixeles';
  return mat;
}

/** Miniatura de una imagen ya cargada. */
export function thumb(buffer) {
  const c = h('canvas.thumb', { width: 40, height: 40 });
  if (buffer?.width) { const g = c.getContext('2d'), k = Math.min(40 / buffer.width, 40 / buffer.height); g.imageSmoothingEnabled = false; g.drawImage(buffer, (40 - buffer.width * k) / 2, (40 - buffer.height * k) / 2, buffer.width * k, buffer.height * k); }
  return c;
}
