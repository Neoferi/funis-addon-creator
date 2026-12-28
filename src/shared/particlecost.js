/** Lo que cuesta un efecto: partículas a la vez, superficie transparente y textura, con avisos para móviles. */
import { ParticleSystem, compileEffect, MAX_PER_EMITTER } from './particles.js';

/** Límites orientativos de este programa. Minecraft no publica unos oficiales. */
export const LIMITS = { count: 200, countBad: 600, layers: 3, layersBad: 8, texture: 256, textureBad: 1024, emitters: 12, frames: 64 };
/** Píxeles que ocupa un bloque a 5 bloques de distancia en una pantalla de 1920 × 1080 con 70° de campo de visión. */
const NEAR = 5, PX = 1080 / (2 * NEAR * Math.tan((35 * Math.PI) / 180)), SCREEN = 1920 * 1080;

/**
 * @param {object} json el efecto  @param {{resolve?:(id:string)=>object|null, images?:Map<string,{width:number,height:number,data:ArrayLike<number>}|null>, seconds?:number, given?:Map<string,number>, random?:()=>number}} o
 * @returns {{count:number,average:number,emitters:number,area:number,layers:number,textures:object[],notes:{level:'warn'|'info',message:string}[]}}
 */
export function particleCost(json, { resolve = () => null, images = new Map(), seconds = 6, given = new Map(), random } = {}) {
  const fx = json?.particle_effect ? compileEffect(json) : json, out = { count: 0, average: 0, emitters: 0, area: 0, layers: 0, textures: [], notes: [] };
  if (!fx) return out;
  const sys = new ParticleSystem(resolve); if (random) sys.random = random;
  sys.given = given; sys.repeat = true; sys.setEffect(fx);
  let sum = 0, n = 0, spent = 0;
  const clear = (f) => !/opaque|alpha/.test(f.material);
  for (let t = 0; t < seconds && spent < 400000; t += 0.05) {
    sys.advance(0.05); const c = sys.count; spent += c; sum += c; n++;
    out.count = Math.max(out.count, c); out.emitters = Math.max(out.emitters, sys.emitters.length);
    if (n % 3) continue;
    sys.prepare();
    let a = 0;
    for (const e of sys.emitters) if (e.fx.billboard && clear(e.fx)) for (const p of e.particles) { const w = Math.min(NEAR * 3, Math.abs(p.size[0]) * 2), h = Math.min(NEAR * 3, Math.abs(p.size[1]) * 2); if (Number.isFinite(w * h)) a += w * h; }
    out.area = Math.max(out.area, a);
  }
  out.average = n ? Math.round(sum / n) : 0;
  out.area = +out.area.toFixed(2); out.layers = +((out.area * PX * PX) / SCREEN).toFixed(2);
  for (const [path, img] of images) if (img) {
    let empty = 0; for (let i = 3; i < img.data.length; i += 4) if (!img.data[i]) empty++;
    out.textures.push({ path, width: img.width, height: img.height, kb: Math.round((img.width * img.height * 4) / 1024), empty: Math.round((empty * 100) / (img.width * img.height)) });
  }
  const say = (level, message) => out.notes.push({ level, message }), L = LIMITS;
  if (out.count >= MAX_PER_EMITTER) say('warn', `Llega al tope del juego: ${MAX_PER_EMITTER} partículas por emisor. Las demás no salen.`);
  if (out.count > L.countBad) say('warn', `${out.count} partículas a la vez: en un móvil irá a tirones. Baja el ritmo o la vida, o usa menos partículas y más grandes.`);
  else if (out.count > L.count) say('info', `${out.count} partículas a la vez: bien para un momento suelto. Si van a salir varias copias a la vez, baja el ritmo.`);
  if (out.layers > L.layersBad) say('warn', `Visto de cerca, lo transparente cubre la pantalla ${out.layers} veces. Es lo que más frena a los móviles: haz las partículas más pequeñas o usa «Recorte (alpha)».`);
  else if (out.layers > L.layers) say('info', `Visto de cerca, lo transparente cubre la pantalla ${out.layers} veces. Pruébalo en un móvil.`);
  if (out.emitters > L.emitters) say('info', `${out.emitters} emisores a la vez, contando los que lanzan los eventos.`);
  for (const t of out.textures) {
    if (Math.max(t.width, t.height) > L.textureBad) say('warn', `«${t.path}» mide ${t.width} × ${t.height}: ocupa ${t.kb} KB de memoria. Redúcela.`);
    else if (Math.min(t.width, t.height) > L.texture) say('info', `«${t.path}» mide ${t.width} × ${t.height}. Una partícula rara vez necesita más de ${L.texture} píxeles.`);
    if (t.empty > 75 && t.width * t.height > 1024) say('info', `El ${t.empty} % de «${t.path}» está vacío y también cuesta dibujarlo: recorta los bordes.`);
  }
  return out;
}
