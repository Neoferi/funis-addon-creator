/** La programación visual y el panel de partículas, en otros idiomas: nada se queda en español. */
import { start, sandbox } from './lib.mjs'; import fs from 'node:fs'; import path from 'node:path';
const box = sandbox('idiomas'), put = (d, f, s) => { fs.mkdirSync(path.dirname(d + f), { recursive: true }); fs.writeFileSync(d + f, s); };
const man = JSON.parse(fs.readFileSync(box.bp + 'manifest.json', 'utf8')); man.modules.push({ type: 'script', language: 'javascript', entry: 'scripts/main.js', uuid: 'a3333333-1111-4111-8111-111111111111', version: [1, 0, 0] }); man.dependencies = [...(man.dependencies ?? []).filter((d) => !d.module_name), { module_name: '@minecraft/server', version: '2.1.0' }]; put(box.bp, 'manifest.json', JSON.stringify(man));
put(box.bp, 'scripts/main.js', `import { world, system } from '@minecraft/server';
const casa = { x: 1, y: 2, z: 3 }, lista = [];
let cuenta = 0;
world.afterEvents.playerSpawn.subscribe((ev) => {
	const { player } = ev;
	if (!ev.initialSpawn && player.level > 2) { player.sendMessage(\`x \${player.name}\`); cuenta++; } else if (cuenta) { player.playSound('random.pop'); } else { player.teleport(casa); }
	for (let i = 0; i < 3; i++) { if (i === 2) break; cuenta += i; }
	for (const p of world.getAllPlayers()) p.addEffect('speed', 20);
	while (cuenta > 5) cuenta--;
	switch (cuenta) { case 1: lista.push(1); break; default: lista.pop(); }
	try { system.runTimeout(() => {}, 20); } catch (e) { console.warn(e); } finally { cuenta = 0; }
});
export async function premio(a, b = 1) { await system.waitTicks(5); return a ? b : Math.random(); }
class Uno extends Map { constructor() { super(); } get dato() { return this.size; } static otro = 1; }
// casa.x = 1;
`);
put(box.rp, 'particles/chispa.particle.json', JSON.stringify({ format_version: '1.10.0', particle_effect: { description: { identifier: 'demo:chispa', basic_render_parameters: { material: 'particles_alpha', texture: 'textures/particle/particles' } }, components: { 'minecraft:emitter_rate_steady': { spawn_rate: 20, max_particles: 50 }, 'minecraft:emitter_lifetime_looping': { active_time: 1 }, 'minecraft:emitter_shape_point': {}, 'minecraft:particle_lifetime_expression': { max_lifetime: 1 }, 'minecraft:particle_initial_speed': 1, 'minecraft:particle_appearance_billboard': { size: [0.1, 'v.tam'], facing_camera_mode: 'rotate_xyz', uv: { texture_width: 1, texture_height: 1, uv: [0, 0], uv_size: [1, 1] } } } } }));
const seen = {}; let bad = 0; const ok = (c, m, x = '') => { console.log((c ? 'ok    ' : 'FALLO ') + m, c ? '' : x); if (!c) bad++; };
// Textos de la ventana, sin el código ni lo que escribe el usuario
const grab = (w, sel) => w.evaluate((sel) => { const out = []; for (const root of document.querySelectorAll(sel)) { const t = document.createTreeWalker(root, 4); let n; while ((n = t.nextNode())) if (n.data.trim() && !n.parentElement.closest('code,.mono,.monaco-editor,script,style')) out.push(n.data.trim()); for (const e of root.querySelectorAll('[title],[aria-label],[placeholder]')) for (const a of ['title', 'aria-label', 'placeholder']) if (e.getAttribute(a)) out.push(e.getAttribute(a).trim()); } return out; }, sel);
async function look(lang) {
  const t = await start('idioma-' + lang, { users: box.users, lang, size: [1500, 920] }), { w } = t, got = new Set(), add = async (s) => { for (const x of await grab(w, s)) got.add(x); };
  try {
    await t.open('Demo'); const file = async (n) => { await w.keyboard.press('Control+p'); await w.keyboard.type(n); await w.waitForTimeout(350); await w.keyboard.press('Enter'); await w.waitForSelector(`.tab[aria-selected=true] >> text=${n}`); };
    await file('main.js'); await w.evaluate(() => { localStorage.blocks = '1'; }); await w.locator('.filebar button, .tabs ~ * button, button').filter({ has: w.locator('svg') }).filter({ hasText: { es: 'Bloques', en: 'Blocks', it: 'Blocchi', zh: '方块', ja: 'ブロック', pt: 'Blocos' }[lang] }).first().click(); await w.locator('.bcanvas .bk').first().waitFor(); await w.waitForTimeout(900);
    await add('.blocks'); for (const c of await w.locator('.bcat').all()) { if (await c.getAttribute('data-cat') === 'api') continue; await c.click(); await w.waitForTimeout(60); await add('.bshelf'); }
    for (const b of (await w.locator('.bcanvas .bk').all()).slice(0, 12)) { await b.locator('.bhead').first().click({ position: { x: 4, y: 8 } }); await w.waitForTimeout(40); await add('.bside'); }
    await t.shot('idioma-bloques-' + lang);
    await file('chispa'); await w.locator('.prail button').first().waitFor(); await w.waitForTimeout(600); for (const b of await w.locator('.prail button').all()) { await b.click(); await w.waitForTimeout(80); await add('.ptab:not([hidden])'); } await add('.prail'); await t.shot('idioma-particulas-' + lang);
    if (t.errors.length) ok(false, lang + ': sin errores en la consola', t.errors.join(' '));
  } catch (e) { ok(false, lang, e.message); await t.shot('idioma-fallo-' + lang); }
  seen[lang] = got; await t.app.evaluate(({ app }) => app.exit(0)).catch(() => {});
}
const langs = process.argv[2] ? process.argv[2].split(',') : ['en', 'ja']; await Promise.all(['es', ...langs].map(look));
// Nombres del usuario, del juego y palabras iguales en los dos idiomas
const same = /^('texto'|true|false|this|undefined|!|particles$|PlayerSpawn|main\.js|Demo|casa|lista|cuenta|premio|Uno|dato|otro|player|x|speed|chispa|demo:|Funis|Minecraft|Blockbench|TypeScript|Molang|FPS|OpenGL|PBR|UV|RGB|ticks|px|s)/;
for (const l of langs) { const igual = { pt: ['Código', 'número', 'Número', 'Título grande', 'Fácil', 'Básica'] }[l] ?? [], left = [...seen[l]].filter((x) => seen.es.has(x) && !igual.includes(x) && !same.test(x) && !/[({;=\n]|^return|^#|^\/\/|^import|^\[/.test(x) && (l === 'ja' || l === 'zh' ? /[a-záéíóúñ]{3}/.test(x) : /[áéíóúñ¿¡«]/.test(x)) && !/^[\w.:/@-]*[._:/@][\w.:/@-]*$/.test(x)); ok(seen[l].size > 250, `${l}: ${seen[l].size} textos mirados`); ok(!left.length, `${l}: nada en español`, '\n' + left.join('\n')); }
console.log(bad ? `${bad} FALLOS` : 'TODO BIEN'); process.exit(bad ? 1 : 0);
