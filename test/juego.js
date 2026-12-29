/** Un Minecraft de mentira para probar scripts en Node: jugadores, criaturas, bloques, comandos y el paso del tiempo. */
import { SYSTEM_FILES } from '../src/shared/systemfiles.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export function game() {
  const log = [], jobs = [], timers = [], commands = new Map(), itemC = new Map(), blockC = new Map(), entities = new Map(), blocks = new Map(), ran = [];
  let ids = 0, tick = 0;
  const signal = () => { const l = new Set(); return { subscribe: (f) => { l.add(f); return f; }, unsubscribe: (f) => l.delete(f), emit: (e) => { for (const f of l) f(e); }, get size() { return l.size; } }; };
  const lazy = () => new Proxy({}, { get: (t, k) => (t[k] ??= signal()) });
  const after = lazy(), before = lazy(), sysBefore = lazy();
  class Props { props = new Map(); getDynamicProperty(k) { return this.props.get(k); } setDynamicProperty(k, v) { if (typeof v === 'string' && v.length > 32767) throw new Error('muy largo'); if (v === undefined) this.props.delete(k); else this.props.set(k, v); } }
  const boards = new Map(), board = (n) => boards.get(n) && { getScore: (p) => boards.get(n).get(p.id), setScore: (p, v) => boards.get(n).set(p.id, v) };
  class ItemStack { constructor(typeId, amount = 1) { if (!/^[\w]+:[\w]+$/.test(typeId)) throw new Error('objeto no válido ' + typeId); this.typeId = typeId; this.amount = amount; this.maxAmount = 64; } }
  const copy = (x) => (x ? new ItemStack(x.typeId, x.amount) : undefined);
  class Container { slots = Array(36); size = 36; getItem(i) { return copy(this.slots[i]); } setItem(i, x) { this.slots[i] = copy(x); } addItem(x) { for (let i = 0; i < 36; i++) { const s = this.slots[i]; if (s?.typeId === x.typeId && s.amount + x.amount <= 64) { s.amount += x.amount; return; } } const i = this.slots.findIndex((s) => !s); if (i < 0) return x; this.slots[i] = copy(x); } count(id) { return this.slots.reduce((n, s) => n + (s?.typeId === id ? s.amount : 0), 0); } }
  class Entity extends Props {
    constructor(typeId, dimension, location, max = 20) { super(); this.id = 'e' + ++ids; this.typeId = typeId; this.dimension = dimension; this.location = { ...location }; this.max = max; this.hp = max; this.tags = new Set(); this.effects = []; this.isValid = true; this.nameTag = ''; this.view = { x: 0, y: 0, z: 1 }; }
    live() { if (!this.isValid) throw new Error('Entidad no válida: ' + this.typeId); }
    getComponent(n) { this.live(); const e = this; const k = n.replace('minecraft:', ''); if (k === 'health') return { get currentValue() { return e.hp; }, get effectiveMax() { return e.max; }, setCurrentValue(v) { e.hp = v; if (v <= 0) kill(e); }, resetToMaxValue() { e.hp = e.max; } }; if (k === 'inventory' && e.bag) return { container: e.bag }; if (k === 'tameable') return { tame: (p) => { e.owner = p.id; } }; }
    applyDamage(n, o = {}) { this.live(); this.hp -= n; this.hurt = (this.hurt ?? 0) + n; if (this.hp <= 0) kill(this, o.damagingEntity); return true; }
    applyKnockback(h, v) { this.live(); if (typeof h !== 'object') throw new Error('applyKnockback antiguo'); this.push = [h, v]; }
    addEffect(id, t, o) { this.live(); if (!Number.isInteger(t) || t < 1 || t > 20000000) throw new Error('duración no válida'); this.effects.push([id, t, o]); }
    addTag(t) { this.live(); this.tags.add(t); return true; } removeTag(t) { return this.tags.delete(t); } hasTag(t) { this.live(); return this.tags.has(t); }
    getHeadLocation() { return { ...this.location, y: this.location.y + 1.6 }; } getViewDirection() { return this.view; }
    getEntitiesFromViewDirection(o) { return this.dimension.getEntitiesFromRay(this.getHeadLocation(), this.view, o); }
    teleport(l, o) { this.live(); this.location = { ...l }; if (o?.dimension) this.dimension = o.dimension; this.moved = (this.moved ?? 0) + 1; }
    remove() { this.live(); if (this instanceof Player) throw new Error('no se puede quitar a un jugador'); gone(this); }
    triggerEvent(e) { this.live(); (this.events ??= []).push(e); }
    runCommand(c) { this.live(); ran.push(c); const t = /^tag @s (add|remove) (\w+)$/.exec(c); if (t) this[t[1] + 'Tag'](t[2]); return { successCount: 1 }; }
  }
  class Player extends Entity {
    constructor(name, dimension, location) { super('minecraft:player', dimension, location); this.name = name; this.bag = new Container(); this.selectedSlotIndex = 0; this.isSneaking = false; this.level = 0; this.chat = []; this.bar = []; this.titles = []; const me = this; this.onScreenDisplay = { setActionBar: (t) => me.bar.push(t), setTitle: (t, o) => me.titles.push([t, o?.subtitle]) }; }
    sendMessage(t) { this.live(); this.chat.push(t); } playSound() { this.live(); } addLevels(n) { this.level += n; } getGameMode() { return 'Survival'; }
    commandPermissionLevel = 0;
  }
  const gone = (e) => { e.isValid = false; entities.delete(e.id); later(() => after.entityRemove.emit({ removedEntityId: e.id, typeId: e.typeId })); };
  // El suceso llega cuando la entidad todavía se puede leer, como en el juego
  function kill(e, by) { if (e.dying) return; e.dying = true; e.hp = 0; after.entityDie.emit({ deadEntity: e, damageSource: { damagingEntity: by } }); if (e instanceof Player) { e.dying = false; e.hp = e.max; } else gone(e); }
  const later = (f) => timers.push({ at: tick + 1, f });
  class Dimension {
    constructor(id) { this.id = id; this.loaded = () => true; }
    all() { return [...entities.values()].filter((e) => e.dimension === this); }
    getEntities(o = {}) { return this.all().filter((e) => (!o.maxDistance || dist(e.location, o.location) <= o.maxDistance) && (!o.excludeTypes || !o.excludeTypes.includes(e.typeId)) && (!o.tags || o.tags.every((t) => e.tags.has(t))) && (!o.type || e.typeId === o.type)); }
    getPlayers(o) { return this.getEntities(o).filter((e) => e instanceof Player); }
    spawnEntity(id, l) { if (!/^[\w]+:[\w]+$/.test(id)) throw new Error('criatura no válida'); if (!this.loaded(l)) throw new Error('zona sin cargar'); const e = new Entity(id, this, l, id === 'demo:jefe' ? 200 : 20); entities.set(e.id, e); later(() => after.entitySpawn.emit({ entity: e, cause: 'Spawned' })); return e; }
    spawnItem(i, l) { (this.dropped ??= []).push([i.typeId, i.amount]); return new Entity('minecraft:item', this, l); }
    spawnParticle(id, l) { if (!this.loaded(l)) throw new Error('zona sin cargar'); (this.particles ??= []).push(id); } playSound() {}
    runCommand(c) { ran.push(c); return { successCount: 1 }; }
    getBlock(l) { return this.loaded(l) ? { typeId: blocks.get(key(l)) ?? 'minecraft:air', location: l } : undefined; }
    setBlockType(l, t) { if (!this.loaded(l)) throw new Error('zona sin cargar'); blocks.set(key(l), typeof t === 'string' ? t : t.id); }
    fillBlocks(v, t) { for (let x = Math.min(v.from.x, v.to.x); x <= Math.max(v.from.x, v.to.x); x++) for (let y = Math.min(v.from.y, v.to.y); y <= Math.max(v.from.y, v.to.y); y++) for (let z = Math.min(v.from.z, v.to.z); z <= Math.max(v.from.z, v.to.z); z++) this.setBlockType({ x, y, z }, t); }
    getBlockFromRay() { return undefined; }
    getEntitiesFromRay(o, d, { maxDistance = 16 } = {}) { return this.all().map((entity) => ({ entity, distance: (entity.location.x - o.x) * d.x + (entity.location.y + 0.9 - o.y) * d.y + (entity.location.z - o.z) * d.z })).filter(({ entity: e, distance: t }) => t > 0 && t <= maxDistance && dist({ ...e.location, y: e.location.y + 0.9 }, { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t }) < 1.2).sort((a, b) => a.distance - b.distance); }
  }
  const key = (l) => `${Math.floor(l.x)},${Math.floor(l.y)},${Math.floor(l.z)}`, dims = new Map();
  const dim = (id) => { const k = id.includes(':') ? id : 'minecraft:' + id; if (!dims.has(k)) dims.set(k, new Dimension(k)); return dims.get(k); };
  const world = Object.assign(new Props(), { afterEvents: after, beforeEvents: before, getAllPlayers: () => [...entities.values()].filter((e) => e instanceof Player), getPlayers: () => [...entities.values()].filter((e) => e instanceof Player), getEntity: (id) => entities.get(id), getDimension: dim, getTimeOfDay: () => 6000, scoreboard: { getObjective: board, addObjective: (n) => { boards.set(n, new Map()); return board(n); } } });
  const system = { get currentTick() { return tick; }, beforeEvents: sysBefore, afterEvents: lazy(), run: later, runTimeout: (f, n = 1) => { const t = { at: tick + Math.max(1, n), f }; timers.push(t); return t; }, runInterval: (f, n = 1) => { const t = { at: tick + n, f, every: n }; timers.push(t); return t; }, clearRun: (t) => { t.off = true; }, runJob: (g) => { jobs.push(g); return g; } };
  class BlockVolume { constructor(from, to) { this.from = from; this.to = to; } }
  const names = (...l) => Object.fromEntries(l.map((x) => [x, x]));
  const api = { world, system, Player, ItemStack, BlockVolume, GameMode: names('Survival', 'Creative', 'Adventure', 'Spectator'), EntityDamageCause: names('entityAttack', 'entityExplosion', 'magic', 'projectile'), CommandPermissionLevel: names('Any', 'GameDirectors'), CustomCommandStatus: names('Success', 'Failure'), CustomCommandParamType: names('String', 'Integer', 'Boolean', 'PlayerSelector', 'EntityType') };
  // Formularios: lo que se enseña queda en player.screen hasta que la prueba contesta o el jugador se va
  const plain = (x) => (typeof x === 'string' ? x : x?.getData ? plain(x.getData()) : x?.rawtext ? x.rawtext.map(plain).join('') : x?.text ?? (x?.translate ? '%' + x.translate : String(x ?? '')));
  const bool = (x, def) => (x === undefined ? def : typeof x === 'boolean' ? x : x.getData());
  class PlayerLeftError extends Error {}
  class Shown { parts = []; put(type, ...a) { if (this.lock) throw new Error('formulario ya enseñado'); this.parts.push({ type, a, o: a.at(-1) }); return this; }
    open(p) { p.live(); if (p.busy) { p.busy--; return Promise.resolve(this.reply({ busy: true })); } if (p.screen) return Promise.resolve(this.reply({ busy: true })); return new Promise((ok, no) => { p.screen = this; this.shown = true; this.done = (r) => { p.screen = null; this.shown = false; ok(this.reply(r)); }; this.drop = () => { this.shown = false; no(new PlayerLeftError('se fue')); }; }); } }
  const calls = (C, l) => { for (const k of l) C.prototype[k] = function (...a) { return this.put(k, ...a); }; return C; };
  const Action = calls(class ActionFormData extends Shown { show(p) { return this.open(p); } reply(r) { return r.busy ? { canceled: true, cancelationReason: 'UserBusy' } : r.at === undefined ? { canceled: true, cancelationReason: 'UserClosed' } : { canceled: false, selection: r.at }; } press(i) { this.done({ at: i }); } }, ['title', 'body', 'button', 'label', 'header', 'divider']);
  const Message = calls(class MessageFormData extends Action {}, ['button1', 'button2']);
  const Modal = calls(class ModalFormData extends Shown { show(p) { return this.open(p); } reply(r) { return r.busy ? { canceled: true, cancelationReason: 'UserBusy' } : { canceled: !r.values, formValues: r.values }; } }, ['title', 'textField', 'toggle', 'slider', 'dropdown', 'submitButton', 'label', 'header', 'divider']);
  const Custom = calls(class CustomForm extends Shown { constructor(p, t) { super(); this.p = p; this.put('title', t); } show() { return this.open(this.p); } reply(r) { return r.busy ? 'UserBusy' : r.server ? 'ServerClosed' : 'ClientClosed'; } isShowing() { return !!this.shown; } close() { this.done({ server: true }); } press(i) { const b = this.parts.filter((x) => x.type === 'button')[i]; if (bool(b.a[2]?.disabled, false)) return; b.a[1](); } }, ['closeButton', 'button', 'label', 'header', 'divider', 'spacer', 'image', 'textField', 'toggle', 'slider', 'dropdown', 'multiButtonRow']);
  const Box = calls(class MessageBox extends Shown { constructor(p, t) { super(); this.p = p; this.put('title', t); } show() { return this.open(this.p); } reply(r) { return r.busy ? { closeReason: 'UserBusy' } : { closeReason: 'ClientClosed', selection: r.at }; } press(i) { this.done({ at: i }); } }, ['body', 'button1', 'button2']);
  class Obs { constructor(v) { this.v = v; this.l = new Set(); } getData() { return this.v; } setData(v) { if (v === this.v) return; this.v = v; for (const f of this.l) f(v); } subscribe(f) { this.l.add(f); return f; } }
  const uiApi = { ActionFormData: Action, MessageFormData: Message, ModalFormData: Modal, CustomForm: Custom, MessageBox: Box, ObservableString: Obs, ObservableNumber: Obs, ObservableBoolean: Obs, ObservableUIRawMessage: Obs, DataDrivenScreenClosedReason: names('UserBusy', 'ClientClosed', 'ServerClosed') };
  const fail = (...a) => log.push(a.join(' '));
  return {
    api, log, ran, entities, blocks, commands, itemC, blockC, dim, after, signalCount: (n) => after[n].size,
    /** Carga los archivos generados: rutas → código. Une los imports a mano, sin compilador. */
    load(files) {
      const done = new Map(), join = (from, to) => { const p = from.split('/').slice(0, -1); for (const s of to.split('/')) if (s === '..') p.pop(); else if (s !== '.') p.push(s); return p.join('/'); };
      const run = (rel) => {
        if (done.has(rel)) return done.get(rel);
        const out = {}; done.set(rel, out);
        if (!(rel in files)) throw new Error('No existe ' + rel);
        const names2 = [], code = files[rel]
          .replace(/^import (.*) from "([^"]+)";$/gm, "import $1 from '$2';").replace(/^import \* as (\w+) from '([^']+)';/gm, "const $1 = __get('$2');")
          .replace(/^import \{([^}]*)\} from '([^']+)';/gm, (_, l, from) => `const {${l.replace(/ as /g, ': ')}} = __get('${from}');`).replace(/^import ['"]([^'"]+)['"];/gm, (_, from) => `__get('${from}');`)
          .replace(/^export (async )?(function\*?|class) (\w+)/gm, (_, a = '', k, n) => { names2.push(n); return `${a}${k} ${n}`; }).replace(/^export (const|let) (\w+)/gm, (_, k, n) => { names2.push(n); return `${k} ${n}`; });
        const fn = new Function('__get', 'console', code + `\nreturn { ${names2.join(', ')} };`);
        return Object.assign(out, fn((from) => (from === '@minecraft/server' ? api : from === '@minecraft/server-ui' ? uiApi : run(join(rel, from))), { error: fail, warn: fail, log() {} }));
      };
      return run;
    },
    start() { sysBefore.startup.emit({ customCommandRegistry: { registerCommand: (c, f) => { if (commands.has(c.name)) throw new Error('comando repetido ' + c.name); commands.set(c.name, [c, f]); } }, itemComponentRegistry: { registerCustomComponent: (n, c) => itemC.set(n, c) }, blockComponentRegistry: { registerCustomComponent: (n, c) => blockC.set(n, c) } }); },
    /** Deja pasar ticks. */
    pass(n = 1) { for (let i = 0; i < n; i++) { tick++; for (const g of [...jobs]) for (let k = 0; k < 4; k++) if (g.next().done) { jobs.splice(jobs.indexOf(g), 1); break; } for (const t of [...timers]) if (!t.off && t.at <= tick) { if (t.every) t.at = tick + t.every; else t.off = true; t.f(); } for (let k = timers.length - 1; k >= 0; k--) if (timers[k].off) timers.splice(k, 1); } },
    join(name, l = { x: 0, y: 64, z: 0 }, d = 'overworld') { const p = new Player(name, dim(d), l); entities.set(p.id, p); after.playerSpawn.emit({ player: p, initialSpawn: true }); return p; },
    /** Vuelve a entrar con lo que tenía guardado. */
    rejoin(old) { const p = new Player(old.name, old.dimension, old.location); p.id = old.id; p.props = old.props; p.bag = old.bag; entities.set(p.id, p); after.playerSpawn.emit({ player: p, initialSpawn: true }); return p; },
    /** Lo que tiene delante un jugador: textos y botones que se ven, con su estado. */
    seen(p) { const f = p.screen; if (!f) return null; const b = f.parts.filter((x) => /^button/.test(x.type)).map((x, i) => ({ i, text: plain(x.a[0]), on: bool(x.a[2]?.visible, true), off: bool(x.a[2]?.disabled, false) })); return { kind: f.constructor.name, title: plain(f.parts.find((x) => x.type === 'title')?.a[0]), texts: f.parts.filter((x) => /^(label|header|body)$/.test(x.type) && bool(x.a[1]?.visible, true)).map((x) => plain(x.a[0])), buttons: b.filter((x) => x.on), form: f }; },
    /** Pulsa el botón que empieza por ese texto. */
    async press(p, text) { const s = this.seen(p), b = s?.buttons.find((x) => x.text.replace(/§./g, '').startsWith(text)); if (!b) throw new Error(`No se ve «${text}». Hay: ${s ? s.buttons.map((x) => x.text).join(' | ') : 'nada abierto'}`); s.form.press(b.i); await this.idle(); },
    /** Deja que avancen las promesas y los ticks. */
    async idle(n = 3) { for (let i = 0; i < n; i++) { this.pass(1); await new Promise((r) => setImmediate(r)); } },
    boards,
    leave(p) { p.isValid = false; entities.delete(p.id); p.screen?.drop(); after.playerLeave.emit({ playerId: p.id, playerName: p.name }); },
    unload(e) { e.isValid = false; entities.delete(e.id); after.entityRemove.emit({ removedEntityId: e.id, typeId: e.typeId }); }, reload(e) { e.isValid = true; entities.set(e.id, e); after.entityLoad.emit({ entity: e }); },
    use(p, id) { p.bag.slots[p.selectedSlotIndex] ??= new ItemStack(id); after.itemUse.emit({ source: p, itemStack: new ItemStack(id) }); }, hit(p, e) { after.entityHitEntity.emit({ damagingEntity: p, hitEntity: e }); }, kill,
    cmd(p, name, ...args) { const [c, f] = commands.get(name), r = f({ sourceEntity: p }, ...args); this.pass(1); return { ...r, c }; }, mob: (id, l, d = 'overworld') => dim(d).spawnEntity(id, l), give: (p, id, n) => p.bag.addItem(new ItemStack(id, n)),
  };
}
export const TEMPLATES = SYSTEM_FILES;
