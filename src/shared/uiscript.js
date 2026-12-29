/** Script que acompaña a las interfaces diseñadas: las abre, rellena sus datos y hace lo que manda cada botón. */
export const SCRIPT_MARK = '// @generated funis-addon-creator/ui';

const BODY = String.raw`
const PREFIX = "fui:";
/** @typedef {import("@minecraft/server").Player} Player */
/** @type {Map<string, (player: Player, data: Record<string, any>) => void>} "interfaz/aviso" -> función */
const handlers = new Map();
/** @type {Map<string, Record<string, unknown>>} id del jugador -> datos de ui.set */
const vars = new Map();
/** @type {Map<string, { shown: Set<string>, sent: Map<string, string>, queue: Map<string, string> }>} por id del jugador */
const huds = new Map();
/** Botones con espera: id del jugador -> "interfaz/botón" -> tick en el que se puede volver a pulsar. @type {Map<string, Map<string, number>>} */
const waits = new Map();
/** Jugador elegido en una lista: id de quien elige -> nombre. @type {Map<string, string>} */
const chosen = new Map();
/** Filas que da tu script: "interfaz/lista" -> función. @type {Map<string, (player: Player) => any[]>} */
const lists = new Map();
/** Condiciones de tu script. @type {Map<string, (player: Player) => boolean>} */
const tests = new Map();
/** El jugador se fue con el menú abierto. En versiones antiguas isValid era una función. @param {any} player */
const gone = (player) => (typeof player.isValid === "function" ? !player.isValid() : player.isValid === false);
/** @param {any} box @param {string} key @returns {Record<string, any>} */
const stored = (box, key) => { try { const v = JSON.parse(box.getDynamicProperty(NS + ":" + key) ?? "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; } };
/** Lo que el jugador guardó en una interfaz con la acción «Guardar las respuestas». @param {Player} player @param {string} id */
const savedOf = (player, id) => stored(player, "ui_" + id);

// ---------- Datos ----------
/** @param {Player} player @param {string} name */
const score = (player, name) => { if (name === "@economia") return economy?.saldo(player) ?? 0; try { return world.scoreboard.getObjective(name)?.getScore(player) ?? 0; } catch { return 0; } };
/** @param {Player} player @param {string} key @param {string} [arg] @param {Record<string, unknown>} [extra] */
function value(player, key, arg, extra) {
  switch (key) {
    case "player": return player.name;
    case "health": return Math.ceil(player.getComponent("minecraft:health")?.currentValue ?? 0);
    case "max_health": return Math.ceil(player.getComponent("minecraft:health")?.effectiveMax ?? 20);
    case "level": return player.level;
    case "x": case "y": case "z": return Math.floor(player.location[/** @type {"x" | "y" | "z"} */ (key)]);
    case "online": return world.getAllPlayers().length;
    case "clock": { const t = (world.getTimeOfDay() + 6000) % 24000; return String(Math.floor(t / 1000)).padStart(2, "0") + ":" + String(Math.floor((t % 1000) * 0.06)).padStart(2, "0"); }
    case "score": return arg ? score(player, arg) : 0;
    case "target": return chosen.get(player.id) ?? "";
    case "count": return arg ? tagged(arg) : 0;
    case "kills": return arg ? stored(player, "ui_kills")[arg] ?? 0 : 0;
    case "saved": { const [id, field] = (arg ?? "").split("."); return savedOf(player, id)[field] ?? ""; }
    case "boss": return bossOf(player)?.now ?? 0;
    case "boss_max": return bossOf(player)?.max ?? 1;
    case "boss_name": return bossOf(player)?.name ?? "";
    case "var": return vars.get(player.id)?.[arg ?? ""] ?? "";
    case "field": return extra?.[arg ?? ""] ?? "";
    default: return undefined;
  }
}
/** @param {Player} player @param {string} text @param {Record<string, unknown>} [extra] @param {(v: string) => string} [clean] */
const fill = (player, text, extra, clean = (v) => v) => text.replace(/\{([a-z_]+)(?::([^{}]+))?\}/g, (all, key, arg) => { const v = value(player, key, arg, extra); return v === undefined ? all : clean(String(v)); });
/** Texto para el juego: «%clave» sale en el idioma de cada jugador; {datos} se rellenan. @param {Player} player @param {string} text @param {Record<string, unknown>} [extra] @returns {any} */
const words = (player, text, extra) => (/^%[\w.:-]+$/.test(text) ? { translate: text.slice(1) } : fill(player, text, extra));
/** @param {any} a @param {string} b @returns {any} */
const both = (a, b) => (typeof a === "string" ? a + b : { rawtext: [a, { text: b }] });
/** @param {string} tag */
const tagged = (tag) => world.getAllPlayers().filter((p) => p.hasTag(tag)).length;
/** Vida del jefe al que sigue el HUD. @param {Player} player @returns {{ now: number, max: number, name: string } | undefined} */
function bossOf(player) {
  const e = bosses.get(player.id), h = e && !gone(e) ? e.getComponent("minecraft:health") : undefined;
  return h && h.currentValue > 0 ? { now: Math.ceil(h.currentValue), max: Math.ceil(h.effectiveMax), name: e?.nameTag || (e?.typeId ?? "").split(":")[1].replace(/_/g, " ") } : undefined;
}
/** @type {Map<string, import("@minecraft/server").Entity>} */
const bosses = new Map();
/** @param {Player} player @param {string} text */
function number(player, text) {
  const [key, arg] = text.split(":"), v = Number(value(player, key, arg) ?? text);
  return Number.isFinite(v) ? v : 0;
}
/** Barra: una letra por cada tramo encendido. @param {Player} player @param {any} b */
const bar = (player, b) => "ABCDEFGHIJKLMNOPQRST".slice(0, Math.round(Math.max(0, Math.min(1, number(player, b.bar) / (number(player, b.max) || 1))) * b.steps));
/** @param {Player} player @param {any} l */
const live = (player, l) => (l.bar === undefined ? fill(player, l.text) : bar(player, l));
/** Lo que escribe un jugador no puede cambiar el comando en el que se usa. @param {string} v */
const safe = (v) => v.replace(/["\\\r\n@{}\[\]]/g, "");

// ---------- Condiciones ----------
/** Se mira aquí, en el servidor, justo antes de actuar: da igual lo que enseñara la pantalla. @param {Player} player @param {any} n */
function meets(player, n) {
  /** @param {unknown} v @param {unknown} want */
  const cmp = (v, want) => (n.op === "min" ? Number(v) >= Number(want) : n.op === "max" ? Number(v) <= Number(want) : String(v ?? "") === String(want));
  let ok = false;
  switch (n.type) {
    case "level": ok = player.level >= n.min; break;
    case "score": ok = score(player, n.objective) >= n.min; break;
    case "item": ok = held(player, n.item) >= n.amount; break;
    case "tag": ok = player.hasTag(n.tag); break;
    case "property": { let v = player.getDynamicProperty(n.property); if (v === undefined) try { v = /** @type {any} */ (player).getProperty(n.property); } catch { /* no es una propiedad de la entidad */ } ok = cmp(v, n.value); break; }
    case "kills": ok = Number(value(player, "kills", n.entity)) >= n.amount; break;
    case "count": ok = cmp(tagged(n.tag), n.amount); break;
    case "operator": ok = Number(/** @type {any} */ (player).commandPermissionLevel ?? 0) >= 1; break;
    case "script": ok = tests.get(n.name)?.(player) === true; break;
    case "mission": { const s = missions?.estado(player, missions.MISIONES.find((/** @type {any} */ m) => m.id === n.mission) ?? { id: "" }); ok = !!s && (n.state === "done" ? missions.hizo(player, n.mission) : n.state === "active" ? s === "activa" || s === "lista" : s === "disponible" || s === "bloqueada"); break; }
  }
  return n.not ? !ok : ok;
}
/** @param {Player} player @param {any} o */
const fits = (player, o) => (o.need ?? []).every((/** @type {any} */ n) => meets(player, n));
/** Motivo por el que ahora no se puede, o undefined. @param {Player} player @param {string} id @param {any} o @returns {string | undefined} */
function refusal(player, id, o) {
  const m = SCREENS[id].messages;
  if (!fits(player, o)) return fill(player, o.reason || m.locked);
  const left = o.wait ? (waits.get(player.id)?.get(id + "/" + o.id) ?? 0) - system.currentTick : 0;
  return left > 0 ? m.wait.replace("{seconds}", String(Math.ceil(left / 20))) : undefined;
}
/** Gasta lo que piden las condiciones y pone en marcha la espera. @param {Player} player @param {string} id @param {any} o */
function spend(player, id, o) {
  for (const n of o.need ?? []) {
    if (!n.take) continue;
    if (n.type === "level") player.addLevels(-n.min);
    if (n.type === "score") pay(player, n.objective, -n.min);
    if (n.type === "item") take(player, n.item, n.amount);
  }
  if (o.wait) { const w = waits.get(player.id) ?? new Map(); w.set(id + "/" + o.id, system.currentTick + o.wait * 20); waits.set(player.id, w); }
}

// ---------- Acciones ----------
/** @param {Player} player @param {string} type */
function held(player, type) {
  const box = player.getComponent("minecraft:inventory")?.container;
  let n = 0;
  for (let i = 0; box && i < box.size; i++) { const item = box.getItem(i); if (item?.typeId === type) n += item.amount; }
  return n;
}
/** @param {Player} player @param {string} type @param {number} amount */
function give(player, type, amount) {
  const box = player.getComponent("minecraft:inventory")?.container;
  for (let left = amount; left > 0;) {
    const item = new ItemStack(type, 1), n = Math.min(left, item.maxAmount);
    item.amount = n; left -= n;
    const rest = box ? box.addItem(item) : item;
    if (rest) player.dimension.spawnItem(rest, player.location);
  }
}
/** @param {Player} player @param {string} type @param {number} amount */
function take(player, type, amount) {
  const box = player.getComponent("minecraft:inventory")?.container;
  /** @type {number[]} */
  const at = [];
  if (!box) return false;
  let have = 0;
  for (let i = 0; i < box.size; i++) { const item = box.getItem(i); if (item?.typeId === type) { at.push(i); have += item.amount; } }
  if (have < amount) return false;
  for (const i of at) {
    if (amount <= 0) break;
    const item = box.getItem(i);
    if (!item) continue;
    const n = Math.min(amount, item.amount);
    amount -= n;
    if (n === item.amount) box.setItem(i); else { item.amount -= n; box.setItem(i, item); }
  }
  return true;
}
/** @param {Player} player @param {string} name @param {number} amount */
function pay(player, name, amount) {
  if (name === "@economia") { if (amount < 0) economy?.cobrar(player, -amount); else economy?.dar(player, amount); return; }
  const o = world.scoreboard.getObjective(name) ?? world.scoreboard.addObjective(name, name);
  o.setScore(player, score(player, name) + amount);
}
/** Vuelve a la interfaz desde la que se llegó. */
const BACK = "<";
/** @param {Player} player @param {string} id @param {any} a @param {Record<string, unknown>} [extra] @returns {string | false | undefined} interfaz que hay que abrir después, o false si no se pudo hacer */
function act(player, id, a, extra) {
  /** @param {string} t */
  const say = (t) => { if (t) player.sendMessage(words(player, t)); }, m = SCREENS[id].messages;
  switch (a.type) {
    case "open": return a.target;
    case "back": return BACK;
    case "save": player.setDynamicProperty(NS + ":ui_" + id, JSON.stringify(extra ?? {})); say(m.ok); return;
    case "mission": { const has = ["activa", "lista"].includes(missions?.estado(player, missions.MISIONES.find((/** @type {any} */ x) => x.id === a.mission) ?? { id: "" }) ?? ""), no = has ? missions?.entregar(player, a.mission) : missions?.aceptar(player, a.mission); say(no ? "§c" + no : m.ok); return no ? false : undefined; }
    case "command": for (const line of a.command.split("\n")) { const c = fill(player, line, extra, safe).trim().replace(/^\//, ""); if (c) player.runCommand(c); } return;
    case "buy":
      if (score(player, a.objective) < a.price) { say(m.money); return false; }
      new ItemStack(a.item, 1); // un identificador mal escrito falla aquí, antes de cobrar
      pay(player, a.objective, -a.price); give(player, a.item, a.amount); say(m.ok); return;
    case "sell": if (!take(player, a.item, a.amount)) { say(m.items); return false; } pay(player, a.objective, a.price); say(m.ok); return;
    case "hud": if (a.show) ui.show(player, a.target); else ui.hide(player, a.target); return;
    case "event": handlers.get(id + "/" + a.name)?.(player, extra ?? {}); return;
  }
}

// ---------- Menús y formularios ----------
/** @param {number} ticks @returns {Promise<void>} */
const wait = (ticks) => new Promise((done) => { system.runTimeout(() => done(), ticks); });
/** @type {Set<string>} */
const opening = new Set();
/** Fallos ya escritos en el registro: cada uno sale una sola vez. */
const reported = new Set();
/** @param {string} where @param {unknown} e */
const report = (where, e) => { const m = "[funis_ui] " + where + e; if (reported.has(m) || reported.size > 50) return; reported.add(m); console.warn(m); };
/** @param {Player} player @param {any} form @returns {Promise<{ canceled: boolean, selection?: number, formValues?: any[] }>} */
async function show(player, form) {
  // Con el chat u otra ventana abierta el juego contesta «UserBusy»: se insiste unos segundos
  for (let i = 0; i < 40; i++) {
    const r = await form.show(player);
    if (r.cancelationReason !== "UserBusy") return r;
    await wait(5);
    if (gone(player)) break;
  }
  return { canceled: true };
}
/** Pregunta con dos respuestas. @param {Player} player @param {string} id @param {string} text @param {Record<string, unknown>} [data] @returns {Promise<boolean>} */
async function ask(player, id, text, data) {
  const m = SCREENS[id].messages, title = words(player, SCREENS[id].title ?? "");
  // @ask
  return (await show(player, new MessageFormData().title(title).body(words(player, text, data)).button1(words(player, m.yes)).button2(words(player, m.no)))).selection === 0;
}
/**
 * Lo que pasa al pulsar: condiciones, pregunta, condiciones otra vez, acción y gasto. Devuelve la interfaz que hay que abrir después.
 * @param {Player} player @param {string} id @param {any} action @param {any} [o] keep, confirm, need, reason, wait @param {Record<string, unknown>} [data]
 * @returns {Promise<string | undefined>}
 */
async function press(player, id, action, o = {}, data) {
  const back = o.keep ? id : undefined;
  for (let asked = !o.confirm; ; asked = true) {
    const no = refusal(player, id, o);
    if (no) { player.sendMessage(no); return id; }
    if (asked) break;
    if (!(await ask(player, id, o.confirm, data)) || gone(player)) return back;
  }
  if (action.type === "info") { await show(player, new ActionFormData().title(words(player, o.text || SCREENS[id].title)).body(words(player, action.text, data)).button(words(player, SCREENS[id].messages.back))); return id; }
  const next = act(player, id, action, data);
  if (next === false) return back;
  spend(player, id, o);
  return next ?? back;
}
/** Abre una interfaz y las que vengan detrás. @param {Player} player @param {string} id */
async function run(player, id) {
  /** @type {string | undefined} */
  let next = id;
  /** Interfaces por las que se ha pasado, para volver. @type {string[]} */
  const trail = [];
  while (next && SCREENS[next] && SCREENS[next].kind !== "hud" && !gone(player)) {
    /** @type {string} */
    const now = next, no = refusal(player, now, SCREENS[now].access ?? {});
    if (no) { player.sendMessage(no); next = trail.pop(); continue; }
    next = await one(player, now);
    if (next === BACK) { next = trail.pop(); continue; }
    if (!next || next === now) continue;
    const i = trail.indexOf(next);
    if (i >= 0) trail.length = i; else trail.push(now);
  }
}
/** @param {Player} player @param {string} now @returns {Promise<string | undefined>} */
async function one(player, now) {
  // @forms
  /** @type {any} */
  const s = SCREENS[now];
  if (s.kind === "form") {
    const form = new ModalFormData().title(s.key);
    for (const f of s.fields) {
      if (f.type === "text") form.textField(f.label, f.placeholder, MODERN ? { defaultValue: f.value } : f.value);
      else if (f.type === "toggle") form.toggle(f.label, MODERN ? { defaultValue: f.value } : f.value);
      else if (f.type === "slider") { if (MODERN) form.slider(f.label, f.min, f.max, { valueStep: f.step, defaultValue: f.value }); else /** @type {any} */ (form).slider(f.label, f.min, f.max, f.step, f.value); }
      else form.dropdown(f.label, f.options, MODERN ? { defaultValueIndex: f.value } : f.value);
    }
    const r = await show(player, form);
    if (r.canceled || !r.formValues) return;
    const values = r.formValues, data = Object.fromEntries(s.fields.map((/** @type {any} */ f, /** @type {number} */ i) => [f.id, f.type === "dropdown" ? f.options[values[i]] : values[i]]));
    return press(player, now, s.submit, {}, data);
  }
  const form = new ActionFormData().title(s.key).body("");
  for (const b of s.buttons) form.button(fill(player, b.text));
  for (const l of s.live) form.button(live(player, l));
  const r = await show(player, form), b = r.canceled || r.selection === undefined ? undefined : s.buttons[r.selection];
  return b && press(player, now, b.action, b);
}

/** Para usarlo desde tus scripts: import { ui } from "./funis_ui.js" */
export const ui = {
  /** Abre un menú o un formulario. @param {Player} player @param {ScreenId} id */
  async open(player, id) {
    if (!SCREENS[id]) throw new Error("No interface: " + id);
    if (SCREENS[id].kind === "hud") { ui.show(player, id); return; }
    if (opening.has(player.id)) return;
    const key = player.id;
    opening.add(key);
    try { await run(player, id); } catch (e) { if (!gone(player)) console.error("[funis_ui] " + id + ": " + e); } finally { opening.delete(key); chosen.delete(key); }
  },
  /** Muestra un HUD. @param {Player} player @param {ScreenId} id */
  show(player, id) {
    const s = SCREENS[id];
    if (s?.kind !== "hud") return;
    let h = huds.get(player.id);
    if (!h) huds.set(player.id, h = { shown: new Set(), sent: new Map(), queue: new Map() });
    h.shown.add(id);
    h.queue.set(s.key, "ON");
    for (const l of s.live) h.sent.delete(l.key);
  },
  /** @param {Player} player @param {ScreenId} id */
  hide(player, id) { const h = huds.get(player.id); if (h?.shown.delete(id)) h.queue.set(SCREENS[id].key, "OFF"); },
  /** Guarda un dato para los textos {var:nombre}. @param {Player} player @param {string} name @param {unknown} v */
  set(player, name, v) { const o = vars.get(player.id) ?? {}; o[name] = v; vars.set(player.id, o); },
  /** Avisa cuando se pulsa un botón con la acción «Avisar a mi script». @param {ScreenId} id @param {string} name @param {(player: Player, data: Record<string, any>) => void} fn */
  on(id, name, fn) { handlers.set(id + "/" + name, fn); },
  /** Decide una condición «Lo decide mi script». @param {string} name @param {(player: Player) => boolean} fn */
  test(name, fn) { tests.set(name, fn); },
  /** Da las filas de una lista. Cada una: { id, text, icon, category }. Al pulsarla se avisa con ui.on(interfaz, lista, …) y data.entry. @param {ScreenId} id @param {string} list @param {(player: Player) => any[]} fn */
  rows(id, list, fn) { lists.set(id + "/" + list, fn); },
  /** Lo que guardó un jugador en una interfaz con la acción «Guardar las respuestas». @param {Player} player @param {ScreenId} id */
  saved(player, id) { return savedOf(player, id); },
  /** Criatura que enseña la barra de jefe de este jugador. Sin criatura, se quita. @param {Player} player @param {import("@minecraft/server").Entity} [entity] */
  boss(player, entity) { if (entity) bosses.set(player.id, entity); else bosses.delete(player.id); },
};

// ---------- HUD ----------
const list = Object.entries(SCREENS), auto = list.filter(([, s]) => s.auto).map(([id]) => id);
/** HUD de jefe: aparece al acercarse a la criatura y se va cuando muere o queda lejos. */
const chase = list.filter(([, s]) => s.boss);
/** @param {Player} player */
function watch(player) {
  if (!chase.length || system.currentTick % 6 > 2) return;
  for (const [id, s] of chase) {
    const near = s.boss.type ? player.dimension.getEntities({ type: s.boss.type, location: player.location, maxDistance: s.boss.radius, closest: 1 })[0] : undefined;
    if (s.boss.type) { if (near) bosses.set(player.id, near); else bosses.delete(player.id); }
    const on = huds.get(player.id)?.shown.has(id) === true, want = !!bossOf(player);
    if (want !== on) { if (want) ui.show(player, id); else ui.hide(player, id); }
  }
}
/** @param {Player} player */
const start = (player) => { for (const id of auto) ui.show(player, id); };
if (list.some(([, s]) => s.kind === "hud")) {
  system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
      try { watch(player); } catch (e) { report("", e); }
      const h = huds.get(player.id);
      if (!h) continue;
      try {
        for (const id of h.shown) for (const l of SCREENS[id].live) { const v = live(player, l); if (h.sent.get(l.key) !== v) { h.sent.set(l.key, v); h.queue.set(l.key, v); } }
        // Un dato cada vez: el juego solo recuerda el último título que recibe
        const next = h.queue.entries().next().value;
        if (next) { h.queue.delete(next[0]); player.onScreenDisplay.setTitle(next[0] + next[1], { fadeInDuration: 0, stayDuration: 20, fadeOutDuration: 0 }); }
      } catch (e) { report("", e); }
    }
  }, 3);
  world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => { if (initialSpawn) { huds.delete(player.id); system.runTimeout(() => { try { start(player); } catch { /* ya salió */ } }, 40); } });
  system.runTimeout(() => world.getAllPlayers().forEach((p) => { if (!huds.has(p.id)) start(p); }), 40);
}

world.afterEvents.playerLeave.subscribe(({ playerId }) => { for (const m of [huds, vars, waits, chosen, bosses]) m.delete(playerId); });
if (KILLS.length) world.afterEvents.entityDie.subscribe(({ deadEntity, damageSource }) => {
  const player = damageSource.damagingEntity, type = deadEntity.typeId;
  if (player?.typeId !== "minecraft:player" || !KILLS.includes(type)) return;
  const all = stored(player, "ui_kills");
  all[type] = (all[type] ?? 0) + 1;
  player.setDynamicProperty(NS + ":ui_kills", JSON.stringify(all));
});

// ---------- Formas de abrir ----------
/** @param {string} kind @param {string} type */
const by = (kind, type) => list.find(([, s]) => s.open?.[kind].includes(type))?.[0];
/** @param {string} kind */
const uses = (kind) => list.some(([, s]) => s.open?.[kind].length);
system.afterEvents.scriptEventReceive.subscribe(({ id, sourceEntity }) => {
  const name = id.slice(NS.length + 1);
  if (id.startsWith(NS + ":") && Object.hasOwn(SCREENS, name) && sourceEntity?.typeId === "minecraft:player") ui.open(/** @type {Player} */ (sourceEntity), name);
});
if (uses("items")) world.afterEvents.itemUse.subscribe(({ source, itemStack }) => { const id = by("items", itemStack.typeId); if (id) ui.open(source, id); });
if (uses("entities")) world.beforeEvents.playerInteractWithEntity.subscribe((e) => { const id = by("entities", e.target.typeId); if (id) { e.cancel = true; const { player } = e; system.run(() => ui.open(player, id)); } });
if (uses("blocks")) world.beforeEvents.playerInteractWithBlock.subscribe((e) => { const id = by("blocks", e.block.typeId); if (id && !e.player.isSneaking) { e.cancel = true; const { player } = e; system.run(() => ui.open(player, id)); } });
`;

/** forms: código de las interfaces con formularios oficiales, de formsCode(). */
export const runtime = ({ ns, screens, modern, kills = [], economy = false, missions = false, forms = { code: '', imports: [], serverImports: [], ask: '' } }) => `${SCRIPT_MARK}
// Edita las interfaces en Funis Addon Creator: este archivo se vuelve a crear al guardarlas.
import { ${['world', 'system', 'ItemStack', ...forms.serverImports].join(', ')} } from "@minecraft/server";
import { ${['ActionFormData', 'ModalFormData', 'MessageFormData', ...forms.imports].join(', ')} } from "@minecraft/server-ui";
${economy ? 'import * as economyModule from "./sistemas/economia/index.js";\n' : ''}${missions ? 'import * as missionsModule from "./sistemas/misiones/index.js";\nimport { MISIONES } from "./sistemas/misiones/ajustes.js";\n' : ''}
const NS = ${JSON.stringify(ns)};
const MODERN = ${modern}; // forma de dar los valores iniciales en @minecraft/server-ui 2.0.0 o posterior
/** Dinero del sistema «Economía», si el addon lo tiene. @type {any} */
const economy = ${economy ? 'economyModule' : 'undefined'};
/** Sistema «Misiones», si el addon lo tiene. @type {any} */
const missions = ${missions ? '{ ...missionsModule, MISIONES }' : 'undefined'};
/** Criaturas que se cuentan para las condiciones. @type {string[]} */
const KILLS = ${JSON.stringify(kills)};
/** @typedef {${[...Object.keys(screens).map((id) => JSON.stringify(id)), '(string & {})'].join(' | ')}} ScreenId */
/** @type {Record<string, any>} */
const SCREENS = ${JSON.stringify(screens, null, '\t')};
${BODY.replace('const PREFIX = "fui:";\n', '').replace('  // @forms\n', forms.code ? '  if (FORMS[now]) return FORMS[now](player);\n' : '').replace('  // @ask\n', () => forms.ask ?? '').replace('\n// ---------- HUD ----------', () => forms.code + '\n// ---------- HUD ----------')}`;
