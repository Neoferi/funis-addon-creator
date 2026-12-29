/**
 * Componentes de partícula que se pisan. La documentación oficial no dice qué pasa al poner dos del mismo tipo, y
 * ninguna partícula de Minecraft lleva dos formas ni dos ritmos: solo se sabe que no hacen las dos cosas.
 * «parametric» con «dynamic» sí lo usa Minecraft cuando el primero solo gira; choca cuando los dos deciden la posición.
 */
const KINDS = [['emitter_shape_', 'formas de emisor'], ['emitter_rate_', 'ritmos de salida'], ['emitter_lifetime_', 'duraciones de emisor']];
/** @returns {{key:string, message:string}[]} key: el componente que se señala */
export function clashes(json) {
  const c = json?.particle_effect?.components, out = []; if (!c || typeof c !== 'object') return out;
  const names = Object.keys(c).map((k) => k.replace(/^minecraft:/, ''));
  for (const [pre, what] of KINDS) {
    const l = names.filter((k) => k.startsWith(pre) && k !== 'emitter_lifetime_events');
    // La única pareja que usa el propio Minecraft
    if (l.length > 1 && l.sort().join() !== 'emitter_lifetime_expression,emitter_lifetime_once') out.push({ key: 'minecraft:' + l.at(-1), message: `Hay ${l.length} ${what} a la vez (${l.join(' y ')}): el juego no las combina y no está documentado cuál usa. Deja una.` });
  }
  const p = c['minecraft:particle_motion_parametric'], d = c['minecraft:particle_motion_dynamic'];
  if (p?.relative_position !== undefined && d && Object.keys(d).some((k) => k.startsWith('linear'))) out.push({ key: 'minecraft:particle_motion_parametric', message: '«particle_motion_parametric» fija la posición y «particle_motion_dynamic» la mueve: no hacen las dos cosas. Deja uno, o usa parametric solo para girar.' });
  if (p?.rotation !== undefined && d && Object.keys(d).some((k) => k.startsWith('rotation'))) out.push({ key: 'minecraft:particle_motion_parametric', message: '«particle_motion_parametric» y «particle_motion_dynamic» deciden los dos el giro. Deja uno.' });
  return out;
}

/** Desde qué proporción una partícula alargada parece un palo si sus puntas están cortadas. */
export const LONG = 4;
/**
 * Puntas cortadas: opacidad de las dos puntas de una partícula alargada, de 0 a 1, comparada con lo más opaco de su dibujo.
 * @param {{width:number,height:number,data:ArrayLike<number>}} img @param {number[]} uv x0, y0, x1, y1 de 0 a 1 @param {boolean} wide si se estira a lo ancho
 * @param {boolean} add si el material suma luz: el negro no se ve
 */
export function hardEnds(img, uv, wide, add) {
  const W = img.width, H = img.height, clamp = (v, m) => Math.max(0, Math.min(m, v)), x0 = Math.floor(clamp(Math.min(uv[0], uv[2]), 1) * W + 1e-4), x1 = Math.ceil(clamp(Math.max(uv[0], uv[2]), 1) * W - 1e-4), y0 = Math.floor(clamp(Math.min(uv[1], uv[3]), 1) * H + 1e-4), y1 = Math.ceil(clamp(Math.max(uv[1], uv[3]), 1) * H - 1e-4);
  const at = (x, y) => { const i = (y * W + x) * 4, d = img.data; return (d[i + 3] / 255) * (add ? Math.max(d[i], d[i + 1], d[i + 2]) / 255 : 1); };
  if (x1 <= x0 || y1 <= y0) return [0, 0];
  let top = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) top = Math.max(top, at(x, y));
  const side = (k) => { let m = 0; if (wide) for (let y = y0; y < y1; y++) m = Math.max(m, at(k, y)); else for (let x = x0; x < x1; x++) m = Math.max(m, at(x, k)); return top ? m / top : 0; };
  return wide ? [side(x0), side(x1 - 1)] : [side(y0), side(y1 - 1)];
}
