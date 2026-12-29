import { outdated } from './formats.js';
/** Revisa una criatura de punta a punta: comportamiento, aspecto, sonidos, botín, aparición, huevo y nombres. */
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {}), arr = (x) => (Array.isArray(x) ? x : x === undefined || x === null ? [] : [x]);
const texts = (o) => Object.entries(obj(o)).filter(([, v]) => typeof v === 'string');

/**
 * @param {string} id
 * @param {{server, client, has:(list:string,name:string)=>boolean, json:(list:string,name:string)=>Promise<object|null>, image:(path:string)=>Promise<{width,height}|null>, spawn:object[], sounds:object|null, langs:{rel:string,keys:Set<string>}[], commands:boolean}} k
 * @returns {Promise<{severity:'ok'|'error'|'warning'|'info', area:string, message:string}[]>}
 */
export async function checkEntity(id, k) {
  const out = [], say = (severity, area, message) => out.push({ severity, area, message });
  const S = k.server?.['minecraft:entity'], C = k.client?.['minecraft:client_entity']?.description;
  // Comportamiento
  if (!S) say('error', 'BP', 'No hay archivo en entities/ con ese identificador: la criatura no existe en el juego.');
  else {
    const c = obj(S.components), G = obj(S.component_groups), all = [c, ...Object.values(G)].map(obj), any = (n) => all.some((x) => x[n] !== undefined), names = all.flatMap(Object.keys), d = obj(S.description), n0 = out.length; for (const x of outdated(k.server)) say('error', 'BP', x.message);
    if (!any('minecraft:health') && !any('minecraft:projectile')) say('warning', 'BP', 'Sin «minecraft:health».'); if (!any('minecraft:physics')) say('warning', 'BP', 'Sin «minecraft:physics»: no cae ni choca con el suelo.');
    if (!any('minecraft:collision_box')) say('info', 'BP', 'Sin «minecraft:collision_box»: usa el tamaño por defecto.');
    if (!any('minecraft:type_family')) say('info', 'BP', 'Sin «minecraft:type_family»: otras criaturas no podrán reconocerla.');
    const moves = names.some((n) => /^minecraft:movement\./.test(n)), nav = names.some((n) => /^minecraft:navigation\./.test(n)), goals = names.filter((n) => /^minecraft:behavior\./.test(n));
    if (goals.length && !nav) say('warning', 'BP', 'Tiene comportamientos, pero no «minecraft:navigation.*»: no sabrá moverse hacia nada.');
    if (nav && !moves) say('warning', 'BP', 'Tiene navegación, pero no «minecraft:movement.*» (por ejemplo movement.basic).'); if (nav && !any('minecraft:movement')) say('warning', 'BP', 'Sin «minecraft:movement»: su velocidad es la de por defecto.');
    if (goals.some((g) => /attack$/.test(g)) && !any('minecraft:attack') && !any('minecraft:shooter')) say('warning', 'BP', 'Ataca, pero no tiene «minecraft:attack»: no hará daño.');
    if (goals.some((g) => /melee|ranged_attack|stomp_attack/.test(g)) && !goals.some((g) => /target/.test(g))) say('warning', 'BP', 'Sabe atacar, pero no elige objetivo: falta un comportamiento como nearest_attackable_target o hurt_by_target.');
    const E = obj(S.events), walk = (o, ev) => { if (Array.isArray(o)) return o.forEach((x) => walk(x, ev)); if (!o || typeof o !== 'object') return; for (const w of ['add', 'remove']) for (const g of arr(obj(o[w]).component_groups)) if (!Object.hasOwn(G, g)) say('error', 'BP', `El evento «${ev}» ${w === 'add' ? 'añade' : 'quita'} el grupo «${g}», que no existe.`); if (typeof o.trigger === 'string' && !Object.hasOwn(E, o.trigger) && !o.trigger.startsWith('minecraft:')) say('error', 'BP', `El evento «${ev}» lanza «${o.trigger}», que no existe.`); for (const v of Object.values(o)) if (v && typeof v === 'object') walk(v, ev); };
    for (const [n, e] of Object.entries(E)) walk(e, n);
    const added = JSON.stringify(E); for (const g of Object.keys(G)) if (!added.includes(JSON.stringify(g))) say('info', 'BP', `Ningún evento añade el grupo «${g}».`);
    const calls = new Set(); (function go(o) { if (!o || typeof o !== 'object') return; if (typeof o.event === 'string' && (o.target === undefined || o.target === 'self')) calls.add(o.event); Object.values(o).forEach(go); })(all); for (const e of calls) if (!Object.hasOwn(E, e) && !e.startsWith('minecraft:')) say('error', 'BP', `Un componente lanza el evento «${e}», que no existe.`);
    if (out.length === n0) say('ok', 'BP', 'Componentes, grupos y eventos correctos.');
    // Botín y comercio
    const loot = [...new Set(all.flatMap((x) => arr(x['minecraft:loot']).map((l) => l?.table)).filter((x) => typeof x === 'string'))];
    if (!loot.length) say('info', 'Botín', 'No suelta nada: no tiene «minecraft:loot».'); for (const t of loot) say(...(k.has('lootTable', t) ? ['ok', 'Botín', t] : ['error', 'Botín', `No existe la tabla «${t}».`]));
    for (const t of new Set(all.flatMap((x) => [x['minecraft:trade_table']?.table, x['minecraft:economy_trade_table']?.table]).filter((x) => typeof x === 'string'))) if (!k.has('tradeTable', t)) say('error', 'Comercio', `No existe la tabla de comercio «${t}».`);
    // Aparición y huevo
    if (d.is_summonable === false) say('info', 'Aparición', 'is_summonable es false: no se puede invocar con /summon.');
    if (k.spawn.length) { for (const r of k.spawn) { const l = arr(r['minecraft:spawn_rules']?.conditions); if (!l.length) say('error', 'Aparición', 'Sus reglas de aparición no tienen condiciones: no aparecerá nunca.'); else if (!l.some((x) => obj(x)['minecraft:weight'])) say('warning', 'Aparición', 'Ninguna condición tiene «minecraft:weight»: no aparecerá sola.'); else say('ok', 'Aparición', `${l.length} condiciones de aparición natural.`); } } else say('info', 'Aparición', 'Sin reglas en spawn_rules: solo aparece con huevo, comandos, spawners o scripts.');
    if (d.is_spawnable) { const e = obj(C?.spawn_egg); if (!C?.spawn_egg) say('warning', 'Huevo', 'is_spawnable es true, pero el RP no tiene «spawn_egg»: sale un huevo sin color propio.'); else if (e.texture && !k.has('itemTexture', e.texture)) say('error', 'Huevo', `La textura «${e.texture}» no está en item_texture.json.`); else say('ok', 'Huevo', e.texture ? `Textura ${e.texture}` : `Colores ${e.base_color ?? '?'} y ${e.overlay_color ?? '?'}`); } else say('info', 'Huevo', 'is_spawnable no es true: no tiene huevo en el inventario.');
  }
  // Aspecto
  if (!C) { say(S?.description?.runtime_identifier ? 'info' : 'error', 'RP', 'No hay archivo en entity/ con ese identificador: en el juego será invisible.'); } else {
    if (k.client.format_version === undefined) say('error', 'RP', 'Falta «format_version».');
    const bones = new Set(); let size = null;
    if (!texts(C.geometry).length) say('error', 'Modelo', 'No indica ningún modelo en «geometry».');
    for (const [n, g] of texts(C.geometry)) { if (!k.has('geometry', g)) { say('error', 'Modelo', `No existe «${g}» (${n}).`); continue; } const m = await k.json('geometry', g); for (const b of arr(m?.bones)) if (typeof b?.name === 'string') bones.add(b.name.toLowerCase()); size ??= m; say('ok', 'Modelo', `${g}${m ? `, ${arr(m.bones).length} huesos` : ''}`); }
    if (!texts(C.textures).length) say('error', 'Texturas', 'No indica ninguna textura.');
    for (const [n, t] of texts(C.textures)) { if (!k.has('texture', t.replace(/\.(png|tga)$/i, ''))) { say('error', 'Texturas', `No existe «${t}» (${n}).`); continue; } const i = await k.image(t); if (n === 'default' && i && size?.tw && size.th && Math.abs(i.width / i.height - size.tw / size.th) > 0.01 && i.height % i.width) say('warning', 'Texturas', `«${t}» mide ${i.width}×${i.height} y el modelo espera ${size.tw}×${size.th}: se verá deformada.`); else say('ok', 'Texturas', `${t}${i ? ` (${i.width}×${i.height})` : ''}`); }
    if (!texts(C.materials).length) say('error', 'Materiales', 'No indica ningún material.'); for (const [n, m] of texts(C.materials)) if (!k.has('material', m)) say('info', 'Materiales', `«${m}» (${n}) no está en el addon y ninguna criatura de Minecraft lo usa: comprueba que está bien escrito.`);
    const rc = arr(C.render_controllers).map((r) => (typeof r === 'string' ? r : Object.keys(obj(r))[0])).filter(Boolean);
    if (!rc.length) say('error', 'Render', 'No tiene «render_controllers»: será invisible.'); for (const r of rc) say(...(k.has('renderController', r) ? ['ok', 'Render', r] : ['error', 'Render', `No existe «${r}».`]));
    const shorts = new Set(), anims = [...texts(C.animations), ...arr(C.animation_controllers).flatMap((x) => (typeof x === 'string' ? [[x, x]] : texts(x)))]; let bad = 0;
    for (const [n, a] of anims) {
      shorts.add(n.toLowerCase()); const clip = k.has('animation', a);
      if (!clip && !k.has('animationController', a)) { bad++; if (k.game?.(a)) say('info', 'Animaciones', `«${a}» (${n}) no existe, pero las criaturas de Minecraft también la nombran: no pasa nada.`); else say('error', 'Animaciones', `No existe «${a}» (${n}).`); continue; }
      const j = clip ? await k.json('animation', a) : null, lost = Object.keys(obj(j?.bones)).filter((b) => bones.size && !bones.has(b.toLowerCase()));
      if (lost.length) { bad++; say(lost.length === Object.keys(j.bones).length ? 'warning' : 'info', 'Animaciones', `«${a}» mueve huesos que el modelo no tiene: ${lost.slice(0, 6).join(', ')}${lost.length > 6 ? '…' : ''}.`); }
    }
    for (const a of arr(C.scripts?.animate)) { const n = typeof a === 'string' ? a : Object.keys(obj(a))[0]; if (n && !shorts.has(n.toLowerCase())) { bad++; say('error', 'Animaciones', `scripts.animate usa «${n}», que no está en «animations».`); } }
    if (anims.length && !arr(C.scripts?.animate).length && !arr(C.animation_controllers).length) say('warning', 'Animaciones', 'Tiene animaciones, pero «scripts.animate» está vacío: no se moverá.'); else if (anims.length && !bad) say('ok', 'Animaciones', `${anims.length} animaciones y controladores.`); else if (!anims.length) say('info', 'Animaciones', 'No tiene animaciones.');
    for (const [n, p] of texts(C.particle_effects)) if (!k.has('particle', p)) say('error', 'Partículas', `No existe «${p}» (${n}).`);
    for (const [n, p] of texts(C.sound_effects)) if (!k.has('sound', p)) say('error', 'Sonidos', `No existe «${p}» (${n}).`);
  }
  // Sonidos de sounds.json
  const ev = obj(k.sounds?.entity_sounds?.entities?.[id]?.events);
  if (!Object.keys(ev).length) say('info', 'Sonidos', 'sounds.json no le da sonidos (vivir, daño, muerte): usará los de por defecto o ninguno.'); else { let bad = 0; for (const [n, v] of Object.entries(ev)) { const s = typeof v === 'string' ? v : obj(v).sound; if (s && !k.has('sound', s)) { bad++; say('error', 'Sonidos', `El sonido «${s}» de «${n}» no existe.`); } } for (const n of ['hurt', 'death']) if (!(n in ev)) say('info', 'Sonidos', `Sin sonido de «${n}».`); if (!bad) say('ok', 'Sonidos', `${Object.keys(ev).length} sonidos.`); }
  // Nombres
  if (!k.langs.length) say('warning', 'Nombres', 'El RP no tiene archivos de idioma en texts/: se verá el nombre interno.');
  const egg = S?.description?.is_spawnable, keys = [`entity.${id}.name`, ...(egg ? [`item.spawn_egg.entity.${id}.name`] : [])], lost = new Map();
  for (const l of k.langs) for (const q of keys) if (!l.keys.has(q)) lost.set(q, [...lost.get(q) ?? [], l.rel.split('/').pop().replace('.lang', '')]);
  for (const [q, l] of lost) say(l.length === k.langs.length || l.includes('en_US') ? 'warning' : 'info', 'Nombres', `Falta «${q}» en ${l.join(', ')}.`); if (k.langs.length && !lost.size) say('ok', 'Nombres', `En ${k.langs.length} idiomas.`);
  return out;
}
/** Resumen: primero lo que hay que arreglar y al final lo que está bien. */
export function printEntity(id, l) {
  const by = (s) => l.filter((x) => x.severity === s), T = { error: 'Error', warning: 'Advertencia', info: 'Aviso leve' }, ok = Map.groupBy(by('ok'), (x) => x.area);
  return [`«${id}»: ${by('error').length} errores, ${by('warning').length} advertencias, ${by('info').length} avisos leves.`, ...['error', 'warning', 'info'].flatMap((s) => { const x = by(s); return [...x.slice(0, 40).map((q) => `[${T[s]}] ${q.area}: ${q.message}`), ...(x.length > 40 ? [`… y ${x.length - 40} más`] : [])]; }), ok.size ? 'Bien: ' + [...ok].map(([a, x]) => `${a} (${x.slice(0, 3).map((q) => q.message).join('; ')}${x.length > 3 ? `; y ${x.length - 3} más` : ''})`).join('. ') : ''].filter(Boolean).join('\n');
}
