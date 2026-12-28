/** Formularios de lo que guardan los bloques (cofres, carteles, generadores, bóvedas, jigsaw…) y de las entidades de una estructura. */
import { h, button, toast, dialog, idx } from './core.js';
import { T } from '../shared/nbt.js';
import { get, isWater } from '../shared/structblock.js';
import { localPos } from '../shared/structops.js';
import { toSnbt } from '../shared/snbt.js';

const short = (n) => String(n ?? '').replace(/^minecraft:/, ''), full = (n) => (n.includes(':') ? n : 'minecraft:' + n);
let ids = 0;
const row = (label, el) => h('label.field', {}, label, el);
/** Campo de texto con sugerencias de una lista del proyecto. */
function pick(list, value, attrs = {}) { const id = 'sf' + ++ids; return h('div', {}, h('input', { value: value ?? '', list: id, spellcheck: false, ...attrs }), h('datalist', { id }, idx(list).slice(0, 3000).map((v) => h('option', { value: v })))); }
const val = (el) => (el.matches('input,textarea,select') ? el : el.querySelector('input,textarea,select')).value.trim();
const num = (value, min, max, step = 1) => h('input', { type: 'number', value, min, max, step });
/** Lista que se puede ampliar; make(valor) devuelve { el, read }. */
function many(items, make, label) {
  const box = h('div.formlist'), live = [], put = (v) => { const m = make(v), r = h('div.row', {}, m.el, button('', () => { live.splice(live.indexOf(m), 1); r.remove(); }, { ic: 'close', cls: 'ghost', title: 'Quitar' })); live.push(m); box.append(r); };
  items.forEach(put);
  return { el: h('div', {}, box, button(label, () => put(null), { ic: 'plus', cls: 'small' })), read: () => live.map((m) => m.read()).filter(Boolean) };
}
const lootHint = 'Ejemplo: loot_tables/chests/simple_dungeon.json';

/** Formularios por tipo de bloque: { el, read } donde read devuelve lo que se pasa a set_block_data. */
const FORMS = {
  chest(be) {
    const slots = { Hopper: 5, Dispenser: 9, Dropper: 9 }[get(be, 'id')] ?? 27, items = [...(get(be, 'Items')?.items ?? [])].filter((m) => get(m, 'Name'));
    const mode = h('select', { onchange: () => show() }, h('option', { value: 'loot' }, 'Tabla de botín'), h('option', { value: 'items', selected: !get(be, 'LootTable') }, 'Ítems fijos')), loot = pick('lootTable', get(be, 'LootTable'), { placeholder: lootHint });
    const l = many(items, (m) => { const i = pick('item', m && short(get(m, 'Name')), { placeholder: 'Ítem' }), c = num(m ? get(m, 'Count') ?? 1 : 1, 1, 64), s = num(m ? get(m, 'Slot') ?? 0 : '', 0, 53); return { el: h('div.row.grow', {}, h('div.grow', {}, i), h('label.mini', {}, 'Cantidad', c), h('label.mini', {}, 'Hueco', s)), read: () => (val(i) ? { item: full(val(i)), count: +c.value || 1, ...(s.value !== '' ? { slot: +s.value } : {}) } : null) }; }, 'Añadir ítem');
    const a = h('div', {}, row('Tabla de botín', loot), h('p.hint', {}, 'El contenido se sortea cuando un jugador lo abre.')), b = h('div', {}, l.el, h('p.hint', {}, `Tiene ${slots} huecos, desde 0. Los encantamientos se cambian en los datos avanzados.`));
    const show = () => { a.hidden = mode.value !== 'loot'; b.hidden = !a.hidden; }; show();
    return { el: h('div', {}, row('Contenido', mode), a, b), read: () => { if (mode.value === 'loot') return { loot_table: val(loot) || null }; const out = l.read(), used = new Set(out.map((x) => x.slot).filter((x) => x !== undefined)); let n = 0; for (const x of out) if (x.slot === undefined) { while (used.has(n)) n++; x.slot = n; used.add(n); } if (out.some((x) => x.slot >= slots)) throw new Error(`Este bloque solo tiene los huecos 0 a ${slots - 1}`); if (new Set(out.map((x) => x.slot)).size < out.length) throw new Error('Hay dos ítems en el mismo hueco'); return { items: out }; } };
  },
  sign(be) { const t = (k) => h('textarea', { rows: 4, value: get(get(be, k), 'Text') ?? '' }), a = t('FrontText'), b = t('BackText'); return { el: h('div', {}, row('Texto de delante', a), row('Texto de detrás', b)), read: () => ({ text: a.value, back_text: b.value }) }; },
  spawner(be) {
    const m = pick('entity', get(be, 'EntityIdentifier')), r = num(get(be, 'SpawnRange') ?? 4, 0, 128), p = num(get(be, 'RequiredPlayerRange') ?? 16, 1, 128), c = num(get(be, 'SpawnCount') ?? 4, 1, 50);
    return { el: h('div', {}, row('Criatura', m), h('div.formgrid', {}, row('Cuántas cada vez', c), row('A cuántos bloques salen', r), row('Jugador a menos de', p))), read: () => ({ spawner: { ...(val(m) ? { entity: full(val(m)) } : {}), spawn_range: +r.value, player_range: +p.value, count: +c.value } }) };
  },
  trial(be) {
    const parts = [['normal', 'normal_config', 'Normal'], ['ominous', 'ominous_config', 'Ominoso']].map(([only, key, label]) => {
      const c = get(be, key), g = (k, d) => get(c, k) ?? d;
      const mobs = many([...(g('spawn_potentials')?.items ?? [])], (m) => { const i = pick('entity', m && short(get(get(get(m, 'data'), 'entity'), 'id')), { placeholder: 'Criatura' }), w = num(m ? get(m, 'weight') ?? 1 : 1, 1, 1000); return { el: h('div.row.grow', {}, h('div.grow', {}, i), h('label.mini', {}, 'Peso', w)), read: () => (val(i) ? { entity: full(val(i)), weight: +w.value || 1 } : null) }; }, 'Añadir criatura');
      const loot = many([...(g('loot_tables_to_eject')?.items ?? [])], (m) => { const i = pick('lootTable', m && get(m, 'data'), { placeholder: lootHint }), w = num(m ? get(m, 'weight') ?? 1 : 1, 1, 1000); return { el: h('div.row.grow', {}, h('div.grow', {}, i), h('label.mini', {}, 'Peso', w)), read: () => (val(i) ? { table: val(i), weight: +w.value || 1 } : null) }; }, 'Añadir botín');
      const F = [['total_mobs', 'Criaturas en total', 6], ['simultaneous_mobs', 'A la vez', 2], ['total_mobs_added_per_player', 'Más por jugador', 2], ['simultaneous_mobs_added_per_player', 'Más a la vez por jugador', 1], ['spawn_range', 'A cuántos bloques salen', 4], ['ticks_between_spawn', 'Ticks entre una y otra', 40]].map(([k, t, d]) => [k, t, num(g(k, d), 0, 1200, 'any')]);
      return { only, mobs, loot, F, el: h('details.fold', { open: only === 'normal' }, h('summary', {}, label), h('div.foldbody', {}, h('strong', {}, 'Criaturas'), mobs.el, h('strong', {}, 'Recompensa'), loot.el, h('div.formgrid', {}, F.map(([, t, i]) => row(t, i))))) };
    }), range = num(get(be, 'required_player_range') ?? 14, 1, 128);
    return { el: h('div', {}, row('Jugador a menos de', range), parts.map((p) => p.el)), read: () => parts.map((p) => { const m = p.mobs.read(), l = p.loot.read(); return { spawner: { only: p.only, player_range: +range.value, ...(m.length ? { entities: m } : {}), ...(l.length ? { loot_tables: l } : {}), ...Object.fromEntries(p.F.map(([k, , i]) => [k, +i.value])) } }; }) };
  },
  vault(be) {
    const c = get(be, 'config'), loot = pick('lootTable', get(c, 'loot_table'), { placeholder: lootHint }), key = pick('item', short(get(get(c, 'key_item'), 'Name') ?? 'trial_key')), n = num(get(get(c, 'key_item'), 'Count') ?? 1, 1, 64), a = num(get(c, 'activation_range') ?? 4, 0, 64, 'any'), d = num(get(c, 'deactivation_range') ?? 4.5, 0, 64, 'any');
    return { el: h('div', {}, row('Tabla de botín', loot), row('Llave', key), h('div.formgrid', {}, row('Llaves que pide', n), row('Se activa a', a), row('Se apaga a', d)), h('p.hint', {}, 'Cada jugador la puede abrir una sola vez.')), read: () => { if (+d.value < +a.value) throw new Error('«Se apaga a» debe ser igual o mayor que «Se activa a»'); return { ...(val(loot) ? { loot_table: val(loot) } : {}), key_item: { item: full(val(key)), count: +n.value || 1 }, data: { config: { activation_range: +a.value, deactivation_range: +d.value } } }; } };
  },
  jigsaw(be) {
    const F = [['name', 'Su nombre', 'minecraft:empty'], ['target', 'Nombre que busca en la otra pieza', 'minecraft:empty'], ['target_pool', 'Pool del que sale la otra pieza', 'minecraft:empty'], ['final_state', 'Bloque en el que se convierte', 'minecraft:air']].map(([k, t, d]) => [k, t, h('input', { value: get(be, k) ?? d, spellcheck: false })]);
    const j = h('select', {}, [['rollable', 'Puede girar'], ['aligned', 'Alineado']].map(([v, t]) => h('option', { value: v, selected: v === get(be, 'joint') }, t))), a = num(get(be, 'placement_priority') ?? 0, -1000, 1000), b = num(get(be, 'selection_priority') ?? 0, -1000, 1000);
    return { el: h('div', {}, F.map(([, t, i]) => row(t, i)), row('Unión (en los que miran arriba o abajo)', j), h('div.formgrid', {}, row('Prioridad al colocar', a), row('Prioridad al elegir', b))), read: () => { for (const [k, t, i] of F) if (k !== 'final_state' && !/^[\w.-]+:[\w./-]+$/.test(i.value.trim())) throw new Error(`«${t}» se escribe con prefijo, como miaddon:puerta`); return { data: { ...Object.fromEntries(F.map(([k, , i]) => [k, i.value.trim()])), joint: j.value, placement_priority: +a.value || 0, selection_priority: +b.value || 0 } }; } };
  },
  command(be) { const c = h('textarea', { rows: 3, value: get(be, 'Command') ?? '', spellcheck: false }), n = h('input', { value: get(be, 'CustomName') ?? '' }), d = num(get(be, 'TickDelay') ?? 0, 0, 1e6), a = h('input', { type: 'checkbox', checked: !!get(be, 'auto') }); return { el: h('div', {}, row('Comando', c), row('Nombre al mirarlo', n), row('Espera en ticks', d), h('label.check', {}, a, 'Siempre activo, sin redstone')), read: () => ({ data: { Command: c.value.replace(/^\//, '').replace(/\n/g, ' '), CustomName: n.value, TickDelay: +d.value || 0, auto: a.checked } }) }; },
};
const KIND = [[/trial_spawner$/, 'trial'], [/vault$/, 'vault'], [/mob_spawner$/, 'spawner'], [/((^|:|_)chest|barrel|shulker_box|dispenser|dropper|hopper)$/, 'chest'], [/sign$/, 'sign'], [/jigsaw$/, 'jigsaw'], [/command_block$/, 'command']];

/** Texto NBT editable con su propio botón. */
function advanced(t, v, save) {
  const area = h('textarea.code', { rows: 14, spellcheck: false, value: toSnbt(t, v) }), err = h('p.error', { role: 'alert' });
  return h('details.fold', {}, h('summary', {}, 'Datos avanzados (NBT)'), h('div.foldbody', {}, h('p.hint', {}, 'Para quien conoce el formato. La letra tras el número es su tipo: 1b, 2s, 3, 4L, 5.0f, 6.0d.'), area, err, button('Guardar los datos avanzados', async () => { err.textContent = ''; try { await save(area.value); } catch (e) { err.textContent = e.message; } }, { cls: 'small' })));
}

export async function blockForm(ed, cell) {
  const s = ed.s, b = s.palette[s.at(...cell)]; if (!b) return;
  const raw = s.blockData?.get(String(s.index(...cell))), be = raw && get(raw.v, 'block_entity_data'), w = s.at(...cell, 1), kind = KIND.find(([re]) => re.test(b.name) && !/ender_chest/.test(b.name))?.[1];
  await dialog(short(b.name), (close) => {
    const err = h('p.error', { role: 'alert' }), form = !ed.readOnly && kind ? FORMS[kind](be ?? new Map()) : null;
    const run = async (ops) => { const r = await ed.run(ops.map((o) => ({ op: 'set_block_data', at: cell, ...o })), { label: 'Datos del bloque' }); for (const n of r?.notes ?? []) toast(n); close(); };
    const save = async (e) => { e.preventDefault(); err.textContent = ''; try { await run([].concat(form.read())); } catch (x) { err.textContent = x.message; } };
    const states = Object.entries(b.states), changeState = (k, v) => ed.run([{ op: 'replace', from: cell, to: cell, find: b.name, block: { name: b.name, states: { ...ed.s.palette[ed.s.at(...cell)].states, [k]: v } } }], { label: 'Estado del bloque' });
    return [h('p.dim', {}, `Posición ${cell.join(', ')}${w >= 0 && isWater(s.palette[w].name) ? ' · dentro del agua' : ''}`),
      states.length ? h('details.fold', { open: !form }, h('summary', {}, 'Estados'), h('div.foldbody', {}, states.map(([k, v]) => { const l = ed.values?.get(b.name)?.[k] ?? [v], opts = l.some((x) => x === v) ? l : [v, ...l]; return h('label.field.inline', {}, h('span', {}, k.replace('minecraft:', '')), h('select', { disabled: ed.readOnly, onchange: (e) => changeState(k, opts[e.target.selectedIndex]) }, opts.map((x) => h('option', { selected: x === v }, String(x))))); }))) : null,
      form && h('form', { onsubmit: save }, form.el, err, h('footer', {}, button('Cancelar', () => close()), h('button.btn.primary', { type: 'submit' }, 'Guardar'))),
      be && (ed.readOnly ? h('details.fold', {}, h('summary', {}, 'Datos del bloque (NBT)'), h('pre', {}, toSnbt(T.Compound, be).slice(0, 60000))) : advanced(T.Compound, be, (snbt) => run([{ snbt }])))].filter(Boolean);
  }, { wide: true });
}

/** Entidades guardadas: verlas, moverlas, cambiarlas, añadir y quitar. */
export function entityList(ed) {
  return dialog('Entidades guardadas', (close) => {
    const box = h('div.formlist'), run = async (ops) => { const r = await ed.run(ops, { label: 'Entidades' }); draw(); return r; };
    const draw = () => {
      const l = ed.s.entities;
      box.replaceChildren(...(l.length ? l.slice(0, 200).map((e, i) => {
        const p = (localPos(ed.s, e) ?? [0, 0, 0]).map((v) => +v.toFixed(3)), yaw = +(get(e, 'Rotation')?.items?.[0] ?? 0).toFixed(1), ro = ed.readOnly;
        const xyz = p.map((v, k) => h('input', { type: 'number', step: 'any', value: v, disabled: ro, 'aria-label': 'XYZ'[k] })), y = h('input', { type: 'number', step: 'any', value: yaw, disabled: ro }), name = h('input', { value: get(e, 'CustomName') ?? '', disabled: ro });
        return h('details.fold', {}, h('summary', {}, `${short(get(e, 'identifier'))} · ${p.map((v) => Math.floor(v)).join(', ')}`), h('div.foldbody', {},
          h('div.formgrid', {}, h('div.field.w2', {}, 'Posición', h('div.vec', {}, xyz)), row('Giro', y), h('div.w3', {}, row('Nombre', name))),
          h('div.row.wrap', {}, button('Ver', () => { close(); ed.goTo(p.map(Math.floor)); }, { ic: 'eye', cls: 'small' }), !ro && button('Guardar', () => run([{ op: 'move_entity', index: i, to: xyz.map((q) => +q.value), yaw: +y.value }, ...(name.value !== (get(e, 'CustomName') ?? '') ? [{ op: 'set_entity_data', index: i, data: name.value ? { CustomName: name.value, CustomNameVisible: true } : { CustomName: null, CustomNameVisible: null } }] : [])]), { cls: 'primary small' }), !ro && button('Quitar', () => run([{ op: 'remove_entity', index: i }]), { ic: 'trash', cls: 'small danger' })),
          ro ? h('pre', {}, toSnbt(T.Compound, e).slice(0, 40000)) : advanced(T.Compound, e, (snbt) => run([{ op: 'set_entity_data', index: i, snbt }]))));
      }) : [h('p.hint', {}, 'Esta estructura no guarda ninguna entidad.')]));
    };
    draw();
    const at = ed.zones?.box ? ed.zones.box.lo : ed.s.size.map((v, i) => (i === 1 ? 1 : Math.floor(v / 2))), id = pick('entity', '', { placeholder: 'Ejemplo: zombie' });
    return [box, !ed.readOnly && h('form.row', { onsubmit: async (e) => { e.preventDefault(); if (val(id)) await run([{ op: 'add_entity', id: full(val(id)), at: at.map((v, i) => Math.min(v, ed.s.size[i] - 1)) }]); } }, h('div.grow', {}, id), h('button.btn', { type: 'submit' }, 'Añadir')), !ed.readOnly && h('p.hint', {}, ed.zones?.box ? 'Se añade en la esquina de la caja marcada.' : 'Se añade en el centro. Después puedes cambiar su posición.')].filter(Boolean);
  }, { wide: true });
}
