/** El jugador de Minecraft con un objeto o una armadura puestos, para fotos y para colocarlos en vivo. */
import { h } from './core.js';
import { Preview } from './preview.js';
import { jsonOf } from './assets.js';

export const lower = (o) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k.toLowerCase(), typeof v === 'boolean' ? +v : v]));
/** Avanza la vista hasta un momento, a pasos de un tick, y espera a que cambien texturas o modelos. */
export async function advance(p, to) {
  while (p.queries.life_time < to - 1e-6) { p.tick(Math.min(0.05, to - p.queries.life_time)); if (p.again || p.wait) await settle(p); }
  p.tick(0); await settle(p);
}
export async function settle(p) {
  for (let i = 0; i < 4 && (p.again || p.wait); i++) { if (p.again) { p.again = false; await p.refresh(true); p.onSwap?.(); p.tick(0); } if (p.wait) { const w = p.wait; p.wait = null; await w; } }
}
export const still = (view, type, json, opt) => { const notes = []; const p = new Preview(h('div'), { type, getText: () => JSON.stringify(json), onNote: (m) => { if (m) notes.push(m); }, still: { view, vars: new Map(), ...opt } }); p.notes = notes; return p; };

/**
 * o: { view, id, worn (attachable), first, hand (ranura), pose, charge, env, queries, time, notes }.
 * Devuelve el jugador (pl), el objeto (at), el cuerpo y cómo soltarlo todo.
 */
export async function dressPlayer(o) {
  const { view, id, worn, first, hand, pose = 'idle', env = 'day', time, notes = [] } = o, off = hand === 'off_hand', name = id.split(':').at(-1);
  // El juego solo da estas posturas por el nombre del objeto; se finge para poder verla
  const as = pose === 'bow' ? 'bow' : pose === 'block' ? 'shield' : name;
  if (as !== name) notes.push(`En el juego la postura del brazo solo sale con minecraft:${as}. Con «${id}» el jugador no la hace, salvo que el addon cambie las animaciones del jugador.`);
  const ticks = pose === 'bow' ? Math.round(20 * Math.max(0.05, Math.min(1, o.charge ?? 1))) : pose === 'use' ? 16 : 0, MAX = 72000;
  const held = (hd, fake) => { const mine = (hd === 'off_hand' || hd === 1) === off; return mine ? (fake ? as : name) : ''; };
  const queries = (fake) => ({ get_equipped_item_name: (x) => held(x, fake), is_item_equipped: (x) => +!!held(x), is_item_name_any: (slot, ...ids) => +(/off/.test(slot) === off && ids.some((x) => x === id || x === 'minecraft:' + (fake ? as : name))), blocking: +(pose === 'block'), main_hand_item_max_duration: MAX, main_hand_item_use_duration: ticks ? MAX - ticks : 0, item_remaining_use_duration: () => (ticks ? 1 - ticks / 20 : 0), item_max_use_duration: () => MAX, item_in_use_duration: ticks / 20, is_using_item: +(ticks > 0), get_animation_frame: ticks < 1 ? 0 : ticks >= 18 ? 3 : ticks >= 13 ? 2 : 1, frame_alpha: 1, is_sneaking: +(pose === 'sneak'), item_is_charged: 0, base_swing_duration: 0.3, target_x_rotation: 0, target_y_rotation: 0, position_delta: () => 0, head_x_rotation: () => 0, head_y_rotation: () => 0, ...lower(o.queries) });
  const playerJson = await jsonOf('clientEntity', 'minecraft:player');
  if (!playerJson) throw new Error('Faltan los datos de Minecraft. Descárgalos desde la pantalla de inicio');
  const vars = new Map(Object.entries({ is_first_person: +first, attack_time: pose === 'attack' ? 0.4 : 0, player_arm_height: 1, short_arm_offset_right: 0, short_arm_offset_left: 0, is_holding_right: +!off, is_holding_left: +off, gliding_speed_value: 1, item_use_normalized: ticks ? 0.999 : 0, is_sneaking: +(pose === 'sneak') }).map(([k, v]) => ['variable.' + k, v]));
  vars.set('context.player_offhand_arm_height', 1);
  const pl = still(view, 'rp_entity', playerJson, { vars, first, scene: { env: env, hand } }), at = worn && still(view, 'rp_attachable', worn, { first, scene: { env: env, hand } });
  Object.assign(pl.extra, queries(true)); if (pose === 'walk') Object.assign(pl.extra, { modified_move_speed: 1, ground_speed: 4, is_moving: 1 });
  const dispose = () => { if (at) { at.release(); at.fx.dispose?.(); at.data?.blocks?.dispose(); } pl.dispose(); };
  try {
    await pl.refresh(true); pl.ctx.withThis = true;
    pl.tick(0); await settle(pl);
    const body = pl.models.find((m) => m.group.visible) ?? pl.models[0], pivots = (b, i) => { const g = body.geo.bones.find((x) => x.name.toLowerCase() === String(b).toLowerCase()); return g?.pivot?.[i] ?? 0; }; pl.extra.get_default_bone_pivot = pivots;
    const join = () => {
      at.hold(body, false);
      const got = new Set((at.held ?? []).map((x) => x.b));
      // Los modelos antiguos se unen por nombre: su hueso sigue al del jugador que se llama igual
      for (const m of at.models) for (const [n, b] of m.bones) { const to = !got.has(b) && body.bones.get(n); if (!to) continue; at.held = [...at.held ?? [], { b, m, parent: b.node.parent, base: b.base }]; b.base = [0, 0, 0]; b.rot = [0, 0, 0]; to.node.add(b.node); got.add(b); }
      if (!got.size) notes.push('El modelo no se une a ningún hueso del jugador: en el juego saldría a sus pies. Pon «binding» en su hueso principal o llámalo como un hueso del jugador (rightItem).');
    };
    if (at) { Object.assign(at.extra, queries(false), { get_default_bone_pivot: pivots }); await at.refresh(true); if (at.data) { join(); at.onSwap = join; at.root.visible = false; } notes.push(...at.notes); }
    const T = time ?? 0.5; if (at?.data) await advance(at, T); await advance(pl, T);
    if (at?.data) { at.tick(0); for (const x of at.held ?? []) x.b.node.visible = x.m.group.visible; }
    await pl.ground; pl.root.updateMatrixWorld(true);
    return { pl, at, body, join, dispose };
  } catch (e) { dispose(); throw e; }
}
