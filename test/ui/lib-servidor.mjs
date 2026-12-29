// Servidor dedicado de mentira: escribe en la consola lo mismo que el de Minecraft y obedece a «stop».
import fs from 'node:fs';
const W = 'worlds/prueba/', say = (l, t) => console.log(`[2026-12-28 10:00:00:123 ${l}] ${t}`), mark = (o) => say('WARN', '[Scripting] [FUNIS] ' + JSON.stringify(o)), js = (f) => JSON.parse(fs.readFileSync(W + f, 'utf8'));
const plan = JSON.parse(/PLAN = (\{.*\});/.exec(fs.readFileSync(W + 'behavior_packs/funis_medidor/scripts/main.js', 'utf8'))[1]);
say('INFO', 'Starting Server'); say('INFO', 'Version: 1.26.71.1');
say('INFO', `packs ${js('world_behavior_packs.json').length} ${js('world_resource_packs.json').length} level.dat ${fs.statSync(W + 'level.dat').size > 200} otros mundos ${fs.readdirSync('worlds').length - 1}`);
say('ERROR', '[Json] Demo BP | entities/trol.json | algo falla'); say('ERROR', '[Json] Demo BP | entities/trol.json | algo falla');
let deaf = plan.mob === 'demo:sordo';
process.stdin.on('data', (d) => { if (/^stop$/m.test(String(d)) && !deaf) { say('INFO', 'Server stop requested.'); process.exit(0); } });
if (plan.mob === 'demo:muere') process.exit(3);
setTimeout(() => {
  say('INFO', 'Server started.');
  setTimeout(() => {
    for (const c of plan.commands) mark({ kind: 'command', text: c, count: c.startsWith('no') ? 0 : 1 });
    for (const [i, x] of (plan.steps ?? []).entries()) mark({ kind: 'did', n: i + 1, what: `${x.do} ${x.item ?? x.mob}`, why: '' });
    if (plan.steps?.length) mark({ kind: 'steps', total: 1, lost: [{ name: 'demo:trol', lost: 4, hits: 1 }], rows: [{ name: 'minecraft:player', player: true, at: [0, 0, 0], health: 20, props: {} }] });
    if (fs.existsSync(W + 'behavior_packs/funis_medidor/scripts/prueba.js')) mark({ kind: 'check', name: 'mía', ok: true, why: '' });
    mark({ kind: 'done', mob: { asked: plan.count, made: plan.count, why: '', first: 0.1, most: 2, final: 2, hurt: 0, near: 1.2, reach: 4.5, line: [9, 5, 1.2] }, player: { hurt: 9, dead: -1, hits: { 'demo:trol entityAttack': { n: 3, total: 9, max: 3, first: 5 } } }, base: { ticks: 60, average: 50, worst: 52, slow: 0 }, test: { ticks: 100, average: 51, worst: 130, slow: 1 } });
  }, 200);
}, 200);
