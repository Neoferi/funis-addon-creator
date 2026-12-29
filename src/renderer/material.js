/** Dibujo parecido al del juego: luz de Bedrock, materiales de entidad y ambientes (día, noche, cueva…). */
import { THREE, makeTexture } from './scene.js';
import { texture } from './assets.js';

const VERT = `
varying vec2 vUv; varying vec3 vPos;
uniform vec4 uvAnim;
void main() {
  vUv = uv * uvAnim.zw + uvAnim.xy;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vPos = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
// Con emissive_alpha un alfa de 1 sobre 255 ya es color con todo el brillo: solo el 0 es un hueco (1/255 = 0,0039)
// Las caras miran al ojo por construcción; de espaldas se usa la normal original, como en el juego
const FRAG = `
varying vec2 vUv; varying vec3 vPos;
uniform sampler2D map; uniform bool plain;
uniform vec4 overlay; uniform vec3 color; uniform vec3 light; uniform float boost; uniform int mode; uniform int emissive; uniform bool tint; uniform bool flatLight;
void main() {
  vec4 c = plain ? vec4(0.56, 0.71, 0.91, 1.0) : texture2D(map, vUv);
  if (mode == 1 && (emissive == 2 ? c.a < 0.002 : c.a < 0.5)) discard;
  if (mode == 2 && c.a <= 0.004) discard;
  vec3 rgb = c.rgb;
  if (tint) rgb = mix(rgb, rgb * color, c.a); else rgb *= color;
  rgb = mix(rgb, overlay.rgb, overlay.a);
  if (!flatLight) {
    vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
    if (!gl_FrontFacing) n = -n;
    float y = (1.0 + n.y) * 0.5;
    float l = clamp(y * 0.55 - n.x * n.x * 0.1 - n.z * n.z * 0.1 + 0.45, 0.0, 1.0) * boost;
    vec3 lit = min(light * l, vec3(1.0));
    rgb *= emissive > 0 ? mix(vec3(1.0), lit, c.a) : lit;
  }
  gl_FragColor = vec4(rgb, mode == 2 ? c.a : 1.0);
}`;

/** @param {{mode:string, emissive:string, add:boolean, one:boolean, tint:boolean}} kind */
export function gameMaterial(map, kind, { plain = false, flat = false, boost = 1, light = [1, 1, 1] } = {}) {
  const blend = kind.mode === 'blend';
  const m = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: {
      map: { value: map }, plain: { value: plain }, uvAnim: { value: new THREE.Vector4(0, 0, 1, 1) }, overlay: { value: new THREE.Vector4(0, 0, 0, 0) }, color: { value: new THREE.Vector3(1, 1, 1) },
      light: { value: new THREE.Vector3(...light) }, boost: { value: boost }, mode: { value: { opaque: 0, cut: 1, blend: 2 }[kind.mode] ?? 1 }, emissive: { value: { color: 1, alpha: 2 }[kind.emissive] ?? 0 }, tint: { value: !!kind.tint }, flatLight: { value: flat },
    },
    side: kind.one ? THREE.FrontSide : THREE.DoubleSide, transparent: blend, blending: kind.add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: !kind.add,
  });
  m.kind = kind;
  return m;
}

/** Ambientes: cielo arriba y abajo, y luz que reciben los modelos. */
export const ENVS = {
  studio: { label: 'Estudio', light: [1, 1, 1] },
  day: { label: 'Día', sky: [[111, 162, 255], [190, 215, 255]], light: [1, 1, 1] },
  sunset: { label: 'Atardecer', sky: [[66, 72, 128], [240, 150, 90]], light: [0.82, 0.7, 0.62] },
  night: { label: 'Noche', sky: [[4, 6, 14], [14, 20, 38]], light: [0.27, 0.29, 0.4] },
  cave: { label: 'Cueva', sky: [[6, 6, 7], [12, 11, 11]], light: [0.13, 0.12, 0.12] },
};

/** Suelo de hierba, cielo, niebla y sombra redonda. */
export class Stage {
  constructor(view) {
    this.view = view;
    this.group = new THREE.Group();
    this.grid = new THREE.GridHelper(4, 4, 0x3a4352, 0x262c36);
    view.scene.add(this.grid, this.group);
    this.name = 'studio'; this.size = 2; this.shadowSize = 0;
  }
  get light() { return (ENVS[this.name] ?? ENVS.studio).light; }
  async set(name, size = this.size, shadow = this.shadowSize) {
    this.name = Object.hasOwn(ENVS, name) ? name : 'studio'; this.size = size; this.shadowSize = shadow;
    const env = ENVS[this.name], s = this.view.scene;
    this.grid.visible = !env.sky;
    this.clear();
    if (!env.sky) { s.background = null; s.fog = null; this.view.draw(); return; }
    const d = new Uint8Array(64 * 4);
    for (let i = 0; i < 64; i++) { const u = Math.min(1, Math.max(0, (i - 26) / 30)); for (let c = 0; c < 3; c++) d[i * 4 + c] = env.sky[1][c] + (env.sky[0][c] - env.sky[1][c]) * u; d[i * 4 + 3] = 255; }
    const bg = new THREE.DataTexture(d, 1, 64, THREE.RGBAFormat); bg.magFilter = THREE.LinearFilter; bg.needsUpdate = true;
    s.background = this.bg = bg;
    const R = Math.max(2, size), far = R * 14 + 30;
    s.fog = new THREE.Fog(new THREE.Color(...env.sky[1].map((x) => x / 255)), R * 5 + 8, far);
    const job = this.job = {};
    const img = await texture(this.name === 'cave' ? 'textures/blocks/stone' : 'textures/blocks/grass_top');
    if (this.job !== job || this.view.dead) return;
    const w = Math.ceil(far) * 2, map = img && makeTexture({ width: img.width, height: img.width, data: img.data.slice(0, img.width * img.width * 4) });
    if (map) map.repeat.set(w, w);
    const tint = this.name === 'cave' ? [1, 1, 1] : [0.57, 0.74, 0.35], ground = new THREE.Mesh(new THREE.PlaneGeometry(w, w), new THREE.MeshBasicMaterial({ map: map || null, color: new THREE.Color(...tint.map((x, i) => x * env.light[i])) }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(w % 2 ? 0.5 : 0, -0.002, 0); ground.renderOrder = -2;
    this.group.add(ground);
    if (shadow > 0) {
      const n = 32, a = new Uint8Array(n * n * 4);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) a[(y * n + x) * 4 + 3] = 125 * Math.max(0, 1 - ((x - 15.5) ** 2 + (y - 15.5) ** 2) / 240);
      const t = new THREE.DataTexture(a, n, n, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(shadow * 2, shadow * 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.y = 0.004; m.renderOrder = -1;
      this.group.add(m);
    }
    this.view.draw();
  }
  clear() {
    this.job = null;
    for (const m of [...this.group.children]) { m.removeFromParent(); m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); }
    this.bg?.dispose(); this.bg = null;
  }
  dispose() { this.clear(); this.view.scene.background = null; }
}
