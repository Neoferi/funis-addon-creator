/** Script que acompaña a las interfaces diseñadas: las abre, rellena sus datos y hace lo que manda cada botón. */
export const SCRIPT_MARK = '// @generated funis-addon-creator/ui';

const BODY = String.raw`
const PREFIX = "fui:";
const handlers = new Map(); // "interfaz/aviso" -> función
const vars = new Map(); // id del jugador -> datos de ui.set
const huds = new Map(); // id del jugador -> { shown, sent, queue }

// ---------- Datos ----------
const score = (player, name) => { try { return world.scoreboard.getObjective(name)?.getScore(player) ?? 0; } catch { return 0; } };
function value(player, key, arg, extra) {
  switch (key) {
    case "player": return player.name;
    case "health": return Math.ceil(player.getComponent("minecraft:health")?.currentValue ?? 0);
    case "max_health": return Math.ceil(player.getComponent("minecraft:health")?.effectiveMax ?? 20);
    case "level": return player.level;
    case "x": case "y": case "z": return Math.floor(player.location[key]);
    case "online": return world.getAllPlayers().length;
    case "clock": { const t = (world.getTimeOfDay() + 6000) % 24000; return String(Math.floor(t / 1000)).padStart(2, "0") + ":" + String(Math.floor((t % 1000) * 0.06)).padStart(2, "0"); }
    case "score": return arg ? score(player, arg) : 0;
    case "var": return vars.get(player.id)?.[arg] ?? "";
    case "field": return extra?.[arg] ?? "";
    default: return undefined;
  }
}
const fill = (player, text, extra, clean = (v) => v) => text.replace(/\{([a-z_]+)(?::([^{}]+))?\}/g, (all, key, arg) => { const v = value(player, key, arg, extra); return v === undefined ? all : clean(String(v)); });
function number(player, text) {
  const [key, arg] = text.split(":"), v = Number(value(player, key, arg) ?? text);
  return Number.isFinite(v) ? v : 0;
}
/** Barra: una letra por cada tramo encendido. */
const bar = (player, b) => "ABCDEFGHIJKLMNOPQRST".slice(0, Math.round(Math.max(0, Math.min(1, number(player, b.bar) / (number(player, b.max) || 1))) * b.steps));
const live = (player, l) => (l.bar === undefined ? fill(player, l.text) : bar(player, l));
/** Lo que escribe un jugador no puede cambiar el comando en el que se usa. */
const safe = (v) => v.replace(/["\\\r\n@{}\[\]]/g, "");

// ---------- Acciones ----------
function give(player, type, amount) {
  const box = player.getComponent("minecraft:inventory")?.container;
  for (let left = amount; left > 0;) {
    const item = new ItemStack(type, 1), n = Math.min(left, item.maxAmount);
    item.amount = n; left -= n;
    const rest = box ? box.addItem(item) : item;
    if (rest) player.dimension.spawnItem(rest, player.location);
  }
}
function take(player, type, amount) {
  const box = player.getComponent("minecraft:inventory")?.container, at = [];
  if (!box) return false;
  let have = 0;
  for (let i = 0; i < box.size; i++) { const item = box.getItem(i); if (item?.typeId === type) { at.push(i); have += item.amount; } }
  if (have < amount) return false;
  for (const i of at) {
    if (amount <= 0) break;
    const item = box.getItem(i), n = Math.min(amount, item.amount);
    amount -= n;
    if (n === item.amount) box.setItem(i); else { item.amount -= n; box.setItem(i, item); }
  }
  return true;
}
function pay(player, name, amount) {
  const o = world.scoreboard.getObjective(name) ?? world.scoreboard.addObjective(name, name);
  o.setScore(player, score(player, name) + amount);
}
/** @returns {string|undefined} interfaz que hay que abrir después */
function act(player, id, a, extra) {
  const say = (t) => { if (t) player.sendMessage(t); }, m = SCREENS[id].messages;
  switch (a.type) {
    case "open": return a.target;
    case "command": for (const line of a.command.split("\n")) { const c = fill(player, line, extra, safe).trim().replace(/^\//, ""); if (c) player.runCommand(c); } return;
    case "buy":
      if (score(player, a.objective) < a.price) { say(m.money); return; }
      new ItemStack(a.item, 1); // un identificador mal escrito falla aquí, antes de cobrar
      pay(player, a.objective, -a.price); give(player, a.item, a.amount); say(m.ok); return;
    case "sell": if (!take(player, a.item, a.amount)) { say(m.items); return; } pay(player, a.objective, a.price); say(m.ok); return;
    case "hud": if (a.show) ui.show(player, a.target); else ui.hide(player, a.target); return;
    case "event": handlers.get(id + "/" + a.name)?.(player, extra ?? {}); return;
  }
}

// ---------- Menús y formularios ----------
const wait = (ticks) => new Promise((done) => system.runTimeout(done, ticks));
const opening = new Set();
async function show(player, form) {
  // Con el chat u otra ventana abierta el juego contesta «UserBusy»: se insiste unos segundos
  for (let i = 0; i < 40; i++) {
    const r = await form.show(player);
    if (r.cancelationReason !== "UserBusy") return r;
    await wait(5);
  }
  return { canceled: true };
}
async function run(player, id) {
  for (let next = id; next;) {
    const s = SCREENS[next], now = next;
    next = undefined;
    if (!s || s.kind === "hud") return;
    if (s.kind === "form") {
      const form = new ModalFormData().title(s.key);
      for (const f of s.fields) {
        if (f.type === "text") form.textField(f.label, f.placeholder, MODERN ? { defaultValue: f.value } : f.value);
        else if (f.type === "toggle") form.toggle(f.label, MODERN ? { defaultValue: f.value } : f.value);
        else if (f.type === "slider") { if (MODERN) form.slider(f.label, f.min, f.max, { valueStep: f.step, defaultValue: f.value }); else form.slider(f.label, f.min, f.max, f.step, f.value); }
        else form.dropdown(f.label, f.options, MODERN ? { defaultValueIndex: f.value } : f.value);
      }
      const r = await show(player, form);
      if (r.canceled || !r.formValues) return;
      const data = Object.fromEntries(s.fields.map((f, i) => [f.id, f.type === "dropdown" ? f.options[r.formValues[i]] : r.formValues[i]]));
      next = act(player, now, s.submit, data);
      continue;
    }
    const form = new ActionFormData().title(s.key).body("");
    for (const b of s.buttons) form.button(fill(player, b.text));
    for (const l of s.live) form.button(live(player, l));
    const r = await show(player, form), b = r.canceled ? undefined : s.buttons[r.selection];
    if (!b) return;
    next = act(player, now, b.action);
    if (b.keep) next ??= now;
  }
}

/** Para usarlo desde tus scripts: import { ui } from "./funis_ui.js" */
export const ui = {
  /** Abre un menú o un formulario. */
  async open(player, id) {
    if (!SCREENS[id]) throw new Error("No interface: " + id);
    if (SCREENS[id].kind === "hud") { ui.show(player, id); return; }
    if (opening.has(player.id)) return;
    const key = player.id;
    opening.add(key);
    try { await run(player, id); } catch (e) { console.error("[funis_ui] " + id + ": " + e); } finally { opening.delete(key); }
  },
  show(player, id) {
    const s = SCREENS[id];
    if (s?.kind !== "hud") return;
    let h = huds.get(player.id);
    if (!h) huds.set(player.id, h = { shown: new Set(), sent: new Map(), queue: new Map() });
    h.shown.add(id);
    h.queue.set(s.key, "ON");
    for (const l of s.live) h.sent.delete(l.key);
  },
  hide(player, id) { const h = huds.get(player.id); if (h?.shown.delete(id)) h.queue.set(SCREENS[id].key, "OFF"); },
  /** Guarda un dato para los textos {var:nombre}. */
  set(player, name, v) { const o = vars.get(player.id) ?? {}; o[name] = v; vars.set(player.id, o); },
  /** Avisa cuando se pulsa un botón con la acción «Avisar a mi script». */
  on(id, name, fn) { handlers.set(id + "/" + name, fn); },
};

// ---------- HUD ----------
const list = Object.entries(SCREENS), auto = list.filter(([, s]) => s.auto).map(([id]) => id);
const start = (player) => { for (const id of auto) ui.show(player, id); };
if (list.some(([, s]) => s.kind === "hud")) {
  system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
      const h = huds.get(player.id);
      if (!h) continue;
      try {
        for (const id of h.shown) for (const l of SCREENS[id].live) { const v = live(player, l); if (h.sent.get(l.key) !== v) { h.sent.set(l.key, v); h.queue.set(l.key, v); } }
        // Un dato cada vez: el juego solo recuerda el último título que recibe
        const next = h.queue.entries().next().value;
        if (next) { h.queue.delete(next[0]); player.onScreenDisplay.setTitle(next[0] + next[1], { fadeInDuration: 0, stayDuration: 20, fadeOutDuration: 0 }); }
      } catch (e) { console.warn("[funis_ui] " + e); }
    }
  }, 3);
  world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => { if (initialSpawn) { huds.delete(player.id); system.runTimeout(() => { try { start(player); } catch { /* ya salió */ } }, 40); } });
  world.afterEvents.playerLeave.subscribe(({ playerId }) => { huds.delete(playerId); vars.delete(playerId); });
  system.runTimeout(() => world.getAllPlayers().forEach((p) => { if (!huds.has(p.id)) start(p); }), 40);
}

// ---------- Formas de abrir ----------
const by = (kind, type) => list.find(([, s]) => s.open?.[kind].includes(type))?.[0];
const uses = (kind) => list.some(([, s]) => s.open?.[kind].length);
system.afterEvents.scriptEventReceive.subscribe(({ id, sourceEntity }) => {
  const name = id.slice(NS.length + 1);
  if (id.startsWith(NS + ":") && Object.hasOwn(SCREENS, name) && sourceEntity?.typeId === "minecraft:player") ui.open(sourceEntity, name);
});
if (uses("items")) world.afterEvents.itemUse.subscribe(({ source, itemStack }) => { const id = by("items", itemStack.typeId); if (id) ui.open(source, id); });
if (uses("entities")) world.beforeEvents.playerInteractWithEntity.subscribe((e) => { const id = by("entities", e.target.typeId); if (id) { e.cancel = true; const { player } = e; system.run(() => ui.open(player, id)); } });
if (uses("blocks")) world.beforeEvents.playerInteractWithBlock.subscribe((e) => { const id = by("blocks", e.block.typeId); if (id && !e.player.isSneaking) { e.cancel = true; const { player } = e; system.run(() => ui.open(player, id)); } });
`;

export const runtime = ({ ns, screens, modern }) => `${SCRIPT_MARK}
// Edita las interfaces en Funis Addon Creator: este archivo se vuelve a crear al guardarlas.
import { world, system, ItemStack } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";

const NS = ${JSON.stringify(ns)};
const MODERN = ${modern}; // forma de dar los valores iniciales en @minecraft/server-ui 2.0.0 o posterior
const SCREENS = ${JSON.stringify(screens, null, '\t')};
${BODY.replace('const PREFIX = "fui:";\n', '')}`;
