/** Prueba en un servidor dedicado: el mundo desechable, el pack que mide y la lectura de la consola. Sin tocar el disco ni abrir programas. */
import { T, writeNbt } from './nbt.js';

export const TAG = '[FUNIS]';
const B = (v) => ({ t: T.Byte, v }), I = (v) => ({ t: T.Int, v }), L = (v) => ({ t: T.Long, v: BigInt(v) }), Str = (v) => ({ t: T.String, v }), C = (o) => ({ t: T.Compound, v: new Map(Object.entries(o)) });
/** level.dat de un mundo plano nuevo, con los experimentos pedidos: es la única forma de activarlos en el servidor. */
export function levelDat({ name = 'prueba', seed = 1, experiments = ['gametest'], version = [1, 21, 0] } = {}) {
  const layers = JSON.stringify({ biome_id: 1, block_layers: [{ block_name: 'minecraft:bedrock', count: 1 }, { block_name: 'minecraft:dirt', count: 2 }, { block_name: 'minecraft:grass_block', count: 1 }], encoding_version: 6, structure_options: null, world_version: 'version.post_1_18' }) + '\n';
  const body = writeNbt({ name: '', root: new Map(Object.entries({
    LevelName: Str(name), Generator: I(2), FlatWorldLayers: Str(layers), RandomSeed: L(seed), GameType: I(0), Difficulty: I(2), StorageVersion: I(10), NetworkVersion: I(0), SpawnX: I(0), SpawnY: I(32767), SpawnZ: I(0), Time: L(1000), LastPlayed: L(0),
    commandsEnabled: B(1), cheatsEnabled: B(1), hasBeenLoadedInCreative: B(0), MultiplayerGame: B(1), lastOpenedWithVersion: { t: T.List, v: { t: T.Int, items: Int32Array.from([...version.slice(0, 3), 0, 0]) } },
    experiments: C(Object.fromEntries([...new Set(experiments), 'experiments_ever_used', 'saved_with_toggled_experiments'].map((k) => [k, B(1)]))),
  })) }), out = new Uint8Array(8 + body.length), dv = new DataView(out.buffer);
  dv.setInt32(0, 10, true); dv.setInt32(4, body.length, true); out.set(body, 8);
  return out;
}
export const properties = ({ port, port6, world = 'prueba', difficulty = 'normal' }) => Object.entries({
  'server-name': 'Funis Addon Creator', gamemode: 'survival', 'force-gamemode': false, difficulty, 'allow-cheats': true, 'max-players': 4, 'online-mode': true, 'allow-list': true, 'server-port': port, 'server-portv6': port6, 'enable-lan-visibility': false,
  'view-distance': 10, 'tick-distance': 6, 'player-idle-timeout': 0, 'max-threads': 4, 'level-name': world, 'level-seed': '', 'default-player-permission-level': 'visitor', 'texturepack-required': false,
  'content-log-file-enabled': false, 'content-log-console-output-enabled': true, 'content-log-level': 'info', 'emit-server-telemetry': false,
}).map(([k, v]) => `${k}=${v}`).join('\n') + '\n';

/** Lo que hace el pack dentro del servidor. Es texto, y no una función, para que al compilar el programa no cambien sus nombres. PLAN y TAG se escriben delante. */
const INSIDE = `
  const say = (kind, data) => console.warn(\`\${TAG} \${JSON.stringify({ kind, ...data })}\`), dim = () => world.getDimension('overworld'), wait = (n) => system.waitTicks(n), run = (c) => { try { return dim().runCommand(c).successCount; } catch (e) { say('note', { text: \`«\${c}»: \${e}\` }); return 0; } };
  const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), round = (n) => Math.round(n * 100) / 100, floor = -60;
  // Tiempo real entre ticks: 50 ms es lo normal
  const pace = { base: [], test: [] }; let phase = 'base', last = 0;
  system.runInterval(() => { const t = Date.now(); if (last) pace[phase].push(t - last); last = t; }, 1);
  const stats = (l) => (l.length ? { ticks: l.length, average: round(l.reduce((a, b) => a + b, 0) / l.length), worst: Math.max(...l), slow: l.filter((x) => x > 100).length } : null);
  // Los generadores colocados a mano no se comportan como los que crea el mundo
  const spawners = (id) => { try { const s = world.structureManager.get(id).size, l = [...dim().getBlocks(new mc.BlockVolume({ x: 0, y: floor, z: 0 }, { x: s.x - 1, y: floor + s.y - 1, z: s.z - 1 }), { includeTypes: ['minecraft:trial_spawner', 'minecraft:mob_spawner'] }, true).getBlockLocationIterator()]; if (l.length) say('spawners', { trial: l.filter((v) => dim().getBlock(v)?.typeId === 'minecraft:trial_spawner').length, mob: l.filter((v) => dim().getBlock(v)?.typeId === 'minecraft:mob_spawner').length }); } catch (e) { say('note', { text: 'No se pudieron buscar generadores: ' + e }); } };
  // Pasos del jugador simulado y lo que cambia en el mundo mientras los hace
  const life = new Map(), nameOf = (e) => { try { return e.typeId + (e.nameTag ? \` «\${e.nameTag}»\` : ''); } catch { return '?'; } }, tamed = (e) => { try { return !!e.getComponent('minecraft:is_tamed'); } catch { return false; } };
  const find = (id, player) => dim().getEntities({ type: id }).filter((e) => e.id !== player.id).sort((a, b) => gap(a.location, player.location) - gap(b.location, player.location))[0];
  async function steps(list, player, spot) {
    if (!player) { say('fail', { text: 'Los pasos necesitan el jugador simulado' }); return; }
    for (const e of dim().getEntities()) life.set(e.id, { name: nameOf(e), tamed: tamed(e), lost: 0, hits: 0, before: e.getComponent('minecraft:health')?.currentValue, dead: false });
    const old = new Set(life.keys());
    world.afterEvents.entitySpawn.subscribe((e) => { try { if (!life.has(e.entity.id)) life.set(e.entity.id, { name: nameOf(e.entity), tamed: tamed(e.entity), lost: 0, hits: 0, dead: false }); } catch { /* ya no está */ } });
    world.afterEvents.entityHurt.subscribe((e) => { const x = e.hurtEntity, l = life.get(x.id) ?? life.set(x.id, { name: nameOf(x), lost: 0, hits: 0, dead: false }).get(x.id); l.tamed ||= tamed(x); l.lost += e.damage; l.hits++; });
    world.afterEvents.entityDie.subscribe((e) => { const l = life.get(e.deadEntity.id); if (l) l.dead = true; });
    const place = (v) => ({ x: v[0] + 0.5, y: floor + v[1], z: v[2] + 0.5 });
    const look = async (s) => { if (s.mob) { const m = find(s.mob, player); if (!m) return \`no hay ningún \${s.mob}\`; player.lookAtEntity(m); } else if (s.at) player.lookAtLocation(place(s.at)); else return ''; await wait(4); return ''; };
    const DO = {
      give: async (s) => { const it = new mc.ItemStack(s.item, s.count ?? 1); if (!player.giveItem(it, true)) return 'no le cabe'; await wait(2); const got = player.getComponent('minecraft:equippable')?.getEquipment('Mainhand')?.typeId; return got === it.typeId ? '' : \`en la mano lleva \${got ?? 'nada'}\`; },
      look: async (s) => (s.mob || s.at ? look(s) : 'falta at o mob'),
      use: async (s) => { const bad = await look(s); if (bad) return bad; if (!player.useItemInSlot(player.selectedSlotIndex)) return 'el objeto no se puede usar'; await wait(Math.max(1, Math.round((s.seconds ?? 0.1) * 20))); try { player.stopUsingItem(); } catch { /* no se mantenía */ } return ''; },
      hit: async (s) => { const bad = await look(s); if (bad) return bad; const ok = player.attack(); await wait(10); return ok ? '' : 'no alcanzó a nadie: el golpe llega a unos 3 bloques'; },
      sneak: async (s) => { player.isSneaking = s.on !== false; await wait(3); return ''; },
      wait: async (s) => { await wait(Math.max(1, Math.round((s.seconds ?? 1) * 20))); return ''; },
      command: async (s) => { let n = 0; try { n = player.runCommand(s.command).successCount; } catch (e) { return String(e); } await wait(2); return n ? '' : 'no hizo nada'; },
    };
    for (const [i, s] of list.entries()) { let why; const from = Date.now(); try { why = await DO[s.do](s); } catch (e) { why = String(e); } say('did', { n: i + 1, what: [s.do, s.item ?? s.mob ?? s.command ?? (s.at ? s.at.join(' ') : ''), s.seconds ? s.seconds + ' s' : '', s.on === false ? 'no' : ''].filter(Boolean).join(' '), why }); }
    await wait(20);
    const props = (e) => { const o = {}; for (const k of p_props[e.typeId] ?? []) try { o[k] = e.getProperty(k); } catch { /* otra versión del archivo */ } return o; };
    const here = dim().getEntities(), rows = here.slice(0, 60).map((e) => { const l = life.get(e.id); return { name: nameOf(e), tamed: tamed(e), new: !old.has(e.id), at: [e.location.x, e.location.y - floor, e.location.z].map(round), health: e.getComponent('minecraft:health')?.currentValue, props: props(e), player: e.id === player.id }; });
    say('steps', { rows, total: here.length, lost: [...life.values()].filter((l) => l.lost > 0 || l.dead).slice(0, 40).map((l) => ({ ...l, lost: round(l.lost) })) });
  }
  async function main() {
    const p = PLAN, at = (v, d) => (v ? { x: v[0] + 0.5, y: floor + v[1], z: v[2] + 0.5 } : d), out = { mob: null, player: null };
    run('gamerule dodaylightcycle false'); run('gamerule doweathercycle false'); run(\`gamerule domobspawning \${!!p.natural}\`); run(\`time set \${p.time}\`); run('tickingarea add circle 0 -60 0 4 funis true');
    await wait(60);
    if (p.structure) { try { world.structureManager.place(p.structure, dim(), { x: 0, y: floor, z: 0 }); await wait(20); say('step', { text: \`Estructura \${p.structure} colocada\` }); spawners(p.structure); } catch (e) { say('fail', { text: \`No se pudo colocar \${p.structure}: \${e}\` }); } }
    let player = null; const spot = at(p.player_at, { x: 0.5, y: floor, z: 0.5 });
    if (p.player) { try { player = spawnSimulatedPlayer({ ...spot, dimension: dim() }, 'Prueba', 'Survival'); await wait(20); say('step', { text: 'Jugador simulado dentro' }); } catch (e) { say('fail', { text: \`No se pudo crear el jugador simulado: \${e}\` }); } }
    const hits = {}; let hurt = 0, dead = -1, start = system.currentTick, mobHurt = 0;
    world.afterEvents.entityHurt.subscribe((e) => {
      if (player && e.hurtEntity.id === player.id) { hurt += e.damage; const k = \`\${e.damageSource.damagingEntity?.typeId ?? '-'} \${e.damageSource.cause}\`, h = hits[k] ??= { n: 0, total: 0, max: 0, first: round((system.currentTick - start) / 20) }; h.n++; h.total = round(h.total + e.damage); h.max = Math.max(h.max, round(e.damage)); } else if (p.mob && e.hurtEntity.typeId === p.mob) mobHurt += e.damage;
    });
    world.afterEvents.entityDie.subscribe((e) => { if (player && e.deadEntity.id === player.id && dead < 0) dead = round((system.currentTick - start) / 20); });
    await wait(60);
    phase = 'test'; start = system.currentTick;
    if (p.mob && !p.natural) {
      const c = at(p.mob_at, { x: spot.x + p.distance, y: spot.y, z: spot.z }); let made = 0, why = '';
      for (let i = 0; i < p.count; i++) try { const m = dim().spawnEntity(p.mob, { x: c.x, y: c.y, z: c.z + ((i % 5) - (Math.min(p.count, 5) - 1) / 2) * (p.count > 1 ? 2 : 0) }); if (m) made++; } catch (e) { why = String(e); }
      out.mob = { asked: p.count, made, why };
    }
    let test = null;
    if (typeof prueba === 'function') test = Promise.resolve().then(() => prueba({ world, system, player, dimension: dim(), origin: { x: 0, y: floor, z: 0 }, wait, run, log: (x) => say('log', { text: String(x).slice(0, 800) }), check: (name, ok, why = '') => say('check', { name: String(name).slice(0, 200), ok: !!ok, why: String(why).slice(0, 300) }) })).catch((e) => say('fail', { text: \`La prueba se cortó: \${e} \${e?.stack ?? ''}\`.slice(0, 900) }));
    for (const c of p.commands) { const n = run(c); say('command', { text: c, count: n }); await wait(2); }
    if (p.steps?.length) await steps(p.steps, player, spot);
    let near = Infinity, reach = -1, most = 0, first = -1, final = 0; const line = [];
    for (let i = 0; i < p.seconds * 4; i++) {
      await wait(5);
      if (!p.mob) continue;
      const l = dim().getEntities({ type: p.mob }), now = round((system.currentTick - start) / 20); final = l.length; most = Math.max(most, l.length); if (l.length && first < 0) first = now;
      if (player?.isValid && dead < 0) { const d = l.length ? Math.min(...l.map((m) => gap(m.location, player.location))) : Infinity; if (d < near) near = d; if (d <= p.reach && reach < 0) reach = now; if (i % 4 === 3) line.push(d === Infinity ? null : round(d)); }
    }
    if (test) await Promise.race([test, wait(200)]);
    if (p.mob) out.mob = { ...out.mob, first, most, final, hurt: round(mobHurt), near: near === Infinity ? null : round(near), reach, line: line.slice(0, 60) };
    if (player) out.player = { hurt: round(hurt), dead, hits };
    say('done', { ...out, base: stats(pace.base), test: stats(pace.test) });
  }
  system.run(() => main().catch((e) => { say('fail', { text: String(e) + ' ' + (e?.stack ?? '') }); say('done', {}); }));
`;
const HEAD = { 'server': 'import * as mc from "@minecraft/server"; const { world, system } = mc;', 'gametest': 'import { spawnSimulatedPlayer } from "@minecraft/server-gametest";' };
/**
 * Archivos del pack que mide.
 * @param {{mob?:string,count:number,distance:number,seconds:number,commands:string[],script?:string,structure?:string,mob_at?:number[],player_at?:number[],player:boolean,natural:boolean,time:string,reach:number}} plan
 */
export function helperPack(plan, uuids) {
  const { script, props = {}, ...p } = plan;
  return new Map([
    ['manifest.json', JSON.stringify({ format_version: 2, header: { name: 'Funis: medidor', description: 'Solo para el servidor de pruebas', uuid: uuids[0], version: [1, 0, 0], min_engine_version: [1, 21, 0] }, modules: [{ type: 'script', language: 'javascript', uuid: uuids[1], version: [1, 0, 0], entry: 'scripts/main.js' }], dependencies: [{ module_name: '@minecraft/server', version: 'beta' }, ...(p.player ? [{ module_name: '@minecraft/server-gametest', version: 'beta' }] : [])] }, null, 2)],
    ['scripts/main.js', `${HEAD.server}\n${p.player ? HEAD.gametest : ''}\n${script ? 'import prueba from "./prueba.js";' : 'const prueba = null;'}\nconst TAG = ${JSON.stringify(TAG)}, PLAN = ${JSON.stringify(p)};\nconst p_props = ${JSON.stringify(props)};\n${INSIDE}`],
    ...(script ? [['scripts/prueba.js', script]] : []),
  ]);
}

/** Líneas de la consola: «[2026-12-28 10:00:00:123 INFO] [Scripting] texto». */
export function parseConsole(lines) {
  const out = { marks: [], log: [], started: false, version: '' }; let last = null;
  for (const raw of lines) {
    const m = /^(?:NO LOG FILE! - )?\[(?:[\d:. -]+ )?(TRACE|VERBOSE|DEBUG|INFO|WARN|WARNING|ERROR|FATAL)\]\s*(?:\[([\w &-]+)\]\s*)?(.*)$/.exec(raw);
    if (!m) { if (last && raw.trim() && last.text.length < 1200) last.text += '\n' + raw.trimEnd(); continue; }
    const text = m[3], i = text.indexOf(TAG);
    if (i >= 0) { last = null; try { out.marks.push(JSON.parse(text.slice(i + TAG.length))); } catch { /* una línea cortada no cuenta */ } continue; }
    if (/^Server started\./.test(text)) out.started = true;
    const v = /^Version:? ([\d.]+)/.exec(text); if (v) out.version = v[1];
    last = { level: /ERROR|FATAL/.test(m[1]) ? 'error' : /WARN/.test(m[1]) ? 'warning' : 'info', area: m[2] ?? '', text }; out.log.push(last);
  }
  return out;
}

const pc = (s) => (s ? `${s.average} ms de media, ${s.worst} ms el peor${s.slow ? `, ${s.slow} de más de 100 ms` : ''}` : 'sin datos');
/** Resultado en palabras. */
/** El servidor de pruebas no deja entrar a nadie a propósito: su aviso sobre la lista de permitidos no es del addon. */
const OURS = /^=+( ALLOW LIST WARNING =+)?$|^Allow list is enabled but|^Use allowlist add |^\s*(Alternatively, the allow list|$)/;
export function report(plan, c, { seconds, exit } = {}) {
  const of = (k) => c.marks.filter((m) => m.kind === k), d = of('done')[0], out = [];
  if (!c.started) out.push('El servidor no llegó a arrancar.'); else if (!d) out.push(c.marks.length ? 'La medición se cortó antes de terminar.' : 'El servidor arrancó, pero el pack que mide no respondió: mira los errores.');
  if (d?.mob && plan.mob) {
    const m = d.mob;
    if (plan.natural) out.push(m.most ? `${plan.mob}: apareció sola a los ${m.first} s; hubo hasta ${m.most} a la vez y ${m.final} al final.` : `${plan.mob}: no apareció sola en ${plan.seconds} s.`);
    else out.push(m.made ? `${plan.mob}: ${m.made} de ${m.asked} aparecieron; al final había ${m.final}${m.most > m.asked ? `, y hasta ${m.most} a la vez` : ''}.` : `${plan.mob}: no apareció. ${m.why || 'El servidor no dio motivo.'}`);
    if (d.player && m.most) out.push(m.reach >= 0 ? `Llegó al jugador a los ${m.reach} s.` : `No llegó al jugador: lo más cerca, a ${m.near} bloques.`, `Distancia cada segundo: ${m.line.map((x) => x ?? '-').join(', ')}`);
    if (m.hurt) out.push(`Recibió ${m.hurt} de daño.`);
  }
  if (d?.player) { const h = Object.entries(d.player.hits); out.push(h.length ? `Daño al jugador: ${d.player.hurt} en total. ${h.map(([k, x]) => `${k}: ${x.n} golpes, ${x.total} de daño, el mayor ${x.max}, el primero a los ${x.first} s`).join('; ')}.` : 'El jugador no recibió daño.'); if (d.player.dead >= 0) out.push(`El jugador murió a los ${d.player.dead} s.`); }
  if (d?.test) out.push(`Tiempo entre ticks (50 ms es lo normal): antes ${pc(d.base)}; durante la prueba ${pc(d.test)}.`);
  for (const x of of('command')) out.push(`/${x.text}: ${x.count ? `funcionó (${x.count})` : 'no hizo nada o falló'}`);
  for (const x of of('did')) out.push(`Paso ${x.n}, ${x.what}: ${x.why ? x.why : 'hecho'}`);
  for (const s of of('steps')) {
    const what = (r) => `${r.name}${r.tamed ? ' (domesticado)' : ''}`;
    out.push(s.lost.length ? 'Vida perdida durante los pasos:' : 'Nadie perdió vida durante los pasos.', ...s.lost.map((l) => `- ${what(l)}: ${l.lost} en ${l.hits} golpes${l.dead ? ', murió' : ''}`));
    const pets = s.lost.filter((l) => l.tamed); if (pets.length) out.push(`Ojo: se ha hecho daño a ${pets.length} mascota${pets.length > 1 ? 's' : ''}. Al domarla, minecraft:tameable desaparece: para reconocerla mira getComponent('minecraft:is_tamed').`);
    out.push('Cómo queda cada uno:', ...s.rows.map((r) => `- ${r.player ? 'Jugador' : what(r)}${r.new && !r.player ? ' (apareció durante los pasos)' : ''}: en [${r.at.join(', ')}]${r.health !== undefined ? `, vida ${r.health}` : ''}${Object.keys(r.props).length ? `, ${Object.entries(r.props).map(([k, v]) => `${k}=${v}`).join(', ')}` : ''}`), ...(s.total > s.rows.length ? [`… y ${s.total - s.rows.length} más`] : []));
    const left = s.rows.filter((r) => r.new && !r.player).length; if (left) out.push(`Quedan ${left} entidades que no estaban al empezar: comprueba que el addon quita las suyas.`);
    out.push('El jugador simulado no prueba el control de movimiento: getMovementVector() siempre vale 0 con él. Tampoco lo que se ve ni la cámara.');
  }
  for (const s of of('spawners')) out.push(...[s.trial && `La estructura trae ${s.trial} trial_spawner: colocado así se queda esperando. Se activa cuando un jugador se acerca con la dificultad y la línea de visión que pide, y no saca nada si domobspawning está apagado.`, s.mob && `La estructura trae ${s.mob} mob_spawner: necesita un jugador a menos de 16 bloques y domobspawning encendido.`, 'En esta prueba domobspawning está ' + (plan.natural || [...(plan.commands ?? []), ...(plan.steps ?? []).map((x) => x.command ?? '')].some((c) => /domobspawning\s+true/i.test(c)) ? 'encendido: también salen criaturas del mundo.' : 'apagado para que no estorben otras criaturas. Para probar los generadores usa commands: ["gamerule domobspawning true"].')].filter(Boolean));
  const checks = of('check'); if (checks.length) out.push(`Comprobaciones: ${checks.filter((x) => x.ok).length} de ${checks.length} bien.`, ...checks.map((x) => `${x.ok ? '✔' : '✖'} ${x.name}${x.why ? `: ${x.why}` : ''}`));
  for (const x of of('log').slice(0, 40)) out.push(`> ${x.text}`); for (const x of [...of('fail'), ...of('note')].slice(0, 20)) out.push(`Ojo: ${x.text}`);
  const bad = Map.groupBy(c.log.filter((x) => x.level !== 'info' && !(x.level === 'warning' && OURS.test(x.text))), (x) => x.level), show = (l, t) => { if (!l?.length) return; const g = new Map(); for (const x of l) { const k = `${x.area ? `[${x.area}] ` : ''}${x.text}`.slice(0, 500); g.set(k, (g.get(k) ?? 0) + 1); } out.push(`${t} al cargar y durante la prueba: ${l.length}`, ...[...g].slice(0, 25).map(([k, n]) => `- ${n > 1 ? `×${n} ` : ''}${k}`), ...(g.size > 25 ? [`… y ${g.size - 25} distintos más`] : [])); };
  show(bad.get('error'), 'Errores'); show(bad.get('warning'), 'Advertencias'); if (c.started && !bad.get('error')) out.push('Sin errores de carga.');
  out.push(`Servidor ${c.version || 'de versión desconocida'}, ${Math.round(seconds ?? 0)} s en total${exit === 'forced' ? '; no respondió a «stop» y se cerró a la fuerza' : ''}. El mundo era desechable. Las texturas, modelos, sonidos e interfaces no se comprueban en un servidor.`);
  return out.join('\n');
}
