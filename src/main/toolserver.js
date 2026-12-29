/** Prueba del addon en un servidor dedicado de Minecraft. */
import { S as s, N as n, B as b, ARR as arr, OBJ as obj } from './toolkit.js';

const STEPS = ['give', 'look', 'use', 'hit', 'sneak', 'wait', 'command'], NEEDS = { give: 'item', command: 'command' }, TAKES = { give: ['item', 'count'], look: ['at', 'mob'], use: ['at', 'mob', 'seconds'], hit: ['at', 'mob'], sneak: ['on'], wait: ['seconds'], command: ['command'] };
const XYZ = (d) => arr(n('Coordenada'), d), ID = /^[\w.-]+:[\w./-]+$/;
export const SERVER_TOOLS = [
  { name: 'server_test', allow: 'server', description: 'Prueba el addon en un servidor dedicado de verdad, en un mundo plano nuevo que después se borra. Con mob mide si aparece, cuántos hay, si llega a un jugador simulado, cuánto daño hace y el tiempo por tick; con commands ejecuta órdenes; con steps, el jugador simulado hace pasos (coger, mirar, usar, golpear, agacharse, esperar, orden) y dice la vida que pierde cada uno, dónde queda, sus propiedades y lo que sobra; con script, tu propia prueba. Siempre dice los errores de carga. Tarda unos 20 segundos más que seconds.', input: obj({
    mob: s('Criatura que se mide'), count: n('Cuántas; por defecto 1, hasta 50'), distance: n('A cuántos bloques del jugador; por defecto 10'), seconds: n('Duración de la medida; por defecto 20, hasta 120'), natural: b('No la invoca: espera a que aparezca sola'), time: s('Hora', { enum: ['day', 'noon', 'night', 'midnight'] }), difficulty: s('Dificultad', { enum: ['easy', 'normal', 'hard'] }), player: b('Con jugador simulado; por defecto sí'),
    structure: s('Estructura del addon que se coloca primero, por ejemplo miaddon:sala. Su esquina queda en [0, 0, 0]'), mob_at: XYZ('Dónde aparece la criatura, contando desde esa esquina'), player_at: XYZ('Dónde está el jugador, contando desde esa esquina'),
    commands: arr(s('Orden sin barra'), 'Hasta 50 órdenes, con el jugador ya dentro'), steps: arr(obj({ do: s('Qué hace', { enum: STEPS }), item: s('Para give: identificador'), count: n('Para give: cuántos'), at: XYZ('Para look, use o hit: punto al que mira, desde el origen; y=0 es el suelo'), mob: s('Para look, use o hit: mira a la criatura más cercana de este tipo'), seconds: n('Para wait, o cuánto mantiene use'), on: b('Para sneak: false se levanta'), command: s('Para command: orden sin barra, como el jugador') }, ['do']), 'Hasta 60 pasos, después de commands'), script: s('Módulo JavaScript: export default async ({ world, system, player, dimension, origin, wait, run, log, check }) => { check("nombre", condición, "motivo"); }'), experiments: arr(s('Nombre interno. Ejemplo: upcoming_creator_features'), 'Experimentos que necesita el addon'),
  }) },
];
const num = (v, d, a, z) => Math.max(a, Math.min(z, Number.isFinite(+v) && v !== undefined && v !== null ? +v : d));
export function serverRun(kit, host) {
  return {
    async server_test(a) {
      kit.idOf('BP');
      for (const k of ['mob', 'structure']) if (a[k] !== undefined && !ID.test(a[k])) throw new Error(`${k} debe ser un identificador, por ejemplo miaddon:trol`);
      for (const k of ['mob_at', 'player_at']) if (a[k] !== undefined && !(a[k].length === 3 && a[k].every((x) => Number.isFinite(x) && Math.abs(x) <= 60))) throw new Error(`${k} son tres números de -60 a 60`);
      const commands = (a.commands ?? []).map((c) => String(c).trim().replace(/^\//, '')); if (commands.length > 50 || commands.some((c) => !c || c.length > 1000 || /[\r\n]/.test(c))) throw new Error('Son hasta 50 órdenes, de una línea cada una');
      if (a.script && (a.script.length > 100000 || !/export\s+default/.test(a.script))) throw new Error('script debe tener «export default» con la función de la prueba');
      const steps = (a.steps ?? []).map((x, i) => {
        const at = `Paso ${i + 1} (${x.do})`, odd = Object.keys(x).find((k) => k !== 'do' && !TAKES[x.do].includes(k)); if (odd) throw new Error(`${at}: no usa «${odd}». Usa: ${TAKES[x.do].join(', ')}`);
        if (NEEDS[x.do] && !x[NEEDS[x.do]]) throw new Error(`${at}: falta ${NEEDS[x.do]}`); if (x.do === 'look' && !x.at === !x.mob) throw new Error(`${at}: pon at o mob`);
        for (const k of ['item', 'mob']) if (x[k] !== undefined && !ID.test(x[k])) throw new Error(`${at}: ${k} debe ser un identificador, por ejemplo miaddon:baston`);
        if (x.at && !(x.at.length === 3 && x.at.every((v) => Number.isFinite(v) && Math.abs(v) <= 60))) throw new Error(`${at}: at son tres números de -60 a 60`);
        if (x.command && (x.command.length > 1000 || /[\r\n]/.test(x.command))) throw new Error(`${at}: la orden va en una línea`);
        return { ...x, ...(x.count !== undefined && { count: Math.round(num(x.count, 1, 1, 64)) }), ...(x.seconds !== undefined && { seconds: num(x.seconds, 1, 0, 60) }), ...(x.command && { command: x.command.trim().replace(/^\//, '') }) };
      });
      if (steps.length > 60) throw new Error('Son hasta 60 pasos'); if (steps.length && a.player === false) throw new Error('steps necesita el jugador simulado: quita player: false'); if (steps.reduce((t, x) => t + (x.seconds ?? 0.5), 0) > 150) throw new Error('Los pasos duran más de 150 segundos: repártelos en varias pruebas');
      const experiments = a.experiments ?? []; if (experiments.length > 20 || experiments.some((x) => !/^[a-z0-9_]{1,60}$/.test(x))) throw new Error('Nombre de experimento no válido');
      if (a.natural && !a.mob) throw new Error('natural necesita mob');
      if (Array.isArray(a.mob_at) !== Array.isArray(a.player_at) && a.structure && a.mob && a.player !== false) throw new Error('Con structure indica mob_at y player_at');
      return host.serverTest({ mob: a.mob, count: Math.round(num(a.count, 1, 1, 50)), distance: num(a.distance, 10, 0, 50), steps, props: steps.length ? await kit.entityProps() : {}, seconds: Math.round(num(a.seconds, steps.length && !a.mob ? 1 : 20, 1, 120)), natural: !!a.natural, time: a.time ?? 'day', player: a.player !== false, structure: a.structure, mob_at: a.mob_at, player_at: a.player_at, commands, script: a.script, reach: 3 }, { experiments, difficulty: a.difficulty ?? 'normal' });
    },
  };
}
