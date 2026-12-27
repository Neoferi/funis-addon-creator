import { Dimension, Entity, ItemStack, Player, Vector3 } from '@minecraft/server';
import { CLAVE, CONFIG, ID } from './config';
import { atrapada, color, sumar } from './reglas';
import { cambiarMano, datosDe, guardar } from './jugador';

/** Frasco con una luciérnaga de ese color dentro. */
export function frascoCon(n: number): ItemStack {
  const f = new ItemStack(ID.lleno, 1);
  f.setDynamicProperty(CLAVE.color, color(n));
  return f;
}
export function crear(dim: Dimension, pos: Vector3, n: number): Entity {
  const e = dim.spawnEntity(ID.luciernaga, pos);
  e.triggerEvent('luci:soltar');
  e.setProperty(CLAVE.color, color(n));
  return e;
}
export function atrapar(p: Player, e: Entity): boolean {
  if (!e.isValid) return false; // otro jugador llegó antes
  const n = color(e.getProperty(CLAVE.color)), pos = e.location;
  if (!cambiarMano(p, ID.frasco, frascoCon(n))) return false;
  e.remove();
  p.dimension.spawnParticle('luci:captura', { x: pos.x, y: pos.y + 0.3, z: pos.z });
  p.playSound('random.pop', { pitch: 1.4 });
  const d = atrapada(datosDe(p), n);
  guardar(p, d);
  if (d.avisos) p.onScreenDisplay.setActionBar({ translate: 'luci.aviso.atrapada', with: { rawtext: [{ translate: 'luci.color.' + n }, { text: String(d.atrapadas) }] } });
  return true;
}
export function soltar(p: Player, frasco: ItemStack): boolean {
  const ojos = p.getHeadLocation(), v = p.getViewDirection(), k = CONFIG.distanciaSoltar, delante = { x: ojos.x + v.x * k, y: ojos.y + v.y * k, z: ojos.z + v.z * k };
  if (!cambiarMano(p, ID.lleno, new ItemStack(ID.frasco, 1))) return false;
  crear(p.dimension, p.dimension.getBlock(delante)?.isAir ? delante : ojos, color(frasco.getDynamicProperty(CLAVE.color)));
  p.playSound('random.pop', { pitch: 0.9 });
  guardar(p, sumar(datosDe(p), 'soltadas'));
  return true;
}
