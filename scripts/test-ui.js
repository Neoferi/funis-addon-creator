/**
 * Pasa las pruebas con ventana, varias a la vez, y resume solo lo que falla.
 * node scripts/test-ui.js [nombre …]   sin nombres, todas menos las que miden, hacen capturas o descargan
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const SKIP = new Set(['lib', 'lib-servidor', 'capturas', 'rendimiento', 'primera-vez', 'sesion', 'versiones']), ARGS = { general: [['a'], ['b']] };
const names = process.argv.length > 2 ? process.argv.slice(2) : fs.readdirSync('test/ui').map((f) => f.replace(/\.mjs$/, '')).filter((n) => !SKIP.has(n));
const todo = names.flatMap((n) => (ARGS[n] ?? [[]]).map((a) => [n, ...a])), bad = [];

const run = ([name, ...args]) => new Promise((done) => {
  const t = Date.now(), p = spawn(process.execPath, [`test/ui/${name}.mjs`, ...args], { windowsHide: true });
  let out = '';
  const kill = setTimeout(() => { out += '\nFALLO se quedó colgada'; p.kill(); }, 150000);
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; });
  p.on('close', (code) => {
    clearTimeout(kill);
    // Las pruebas antiguas no devuelven un código: enseñan «errores [] avisos []» al terminar
    const lines = out.split(/\r?\n/), wrong = lines.filter((l) => /^FALLO|^\s*✖/.test(l) || (/^errores:? /.test(l) && !/^errores:? \[\]( (avisos:? )?\[\])?\s*$/.test(l)) || /No se tocaron/.test(l));
    const failed = code !== 0 || wrong.length > 0;
    console.log(`${failed ? '✖' : '✔'} ${[name, ...args].join(' ')} (${((Date.now() - t) / 1000).toFixed(0)} s)`);
    if (failed) { bad.push(name); console.log((wrong.length ? wrong : lines.slice(-14)).map((l) => '    ' + l.slice(0, 300)).join('\n')); }
    done();
  });
});
await Promise.all(Array.from({ length: 4 }, async () => { while (todo.length) await run(todo.shift()); }));
console.log(bad.length ? `Fallan: ${bad.join(', ')}` : 'Todas pasan');
process.exit(bad.length ? 1 : 0);
