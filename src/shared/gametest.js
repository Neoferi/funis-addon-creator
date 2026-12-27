/** Pack de pruebas automáticas (GameTest) para un addon. Va aparte: usa una API beta y no debe mezclarse con lo que se publica. */
import { Structure } from './nbt.js';

const list = (l) => (l.length ? `[\n${l.map((x) => `  ${JSON.stringify(x)},`).join('\n')}\n]` : '[]');
export const ARENA = 'plataforma';

/** Suelo de piedra de 5×5 con aire encima. */
export function arena() {
  const s = Structure.create([5, 6, 5]), stone = s.paletteIndex('minecraft:stone', {});
  for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) s.layers[0][s.index(x, 0, z)] = stone;
  return s.toBytes();
}

export function testScript({ ns, name, entities = [], items = [], blocks = [] }) {
  return `/**
 * Pruebas automáticas de «${name.replace(/\*\//g, '')}».
 *
 * 1. Crea un mundo plano con los trucos y el experimento «API beta», y activa este pack y tu addon.
 * 2. Escribe en el chat:  /gametest runset ${ns}
 * 3. Verde: pasa. Rojo: falla, y el motivo sale en el chat y en el registro.
 *
 * GameTest es una API beta: puede cambiar con cada versión del juego.
 */
import { ItemStack } from "@minecraft/server";
import { register } from "@minecraft/server-gametest";

const ENTITIES = ${list(entities)};
const ITEMS = ${list(items)};
const BLOCKS = ${list(blocks)};

const AT = { x: 2, y: 2, z: 2 };
/** @param {string} name @param {(test: import("@minecraft/server-gametest").Test) => void} run */
const check = (name, run) => register("${ns}", name.replace(/[^a-z0-9_]/gi, "_"), run).structureName("${ns}:${ARENA}").maxTicks(200).tag("${ns}");

// Cada criatura aparece y sigue ahí un segundo después.
// Si es un monstruo, la dificultad no puede ser «pacífico».
for (const id of ENTITIES) check("aparece_" + id, (test) => {
  test.spawn(id, AT);
  test.runAfterDelay(20, () => { test.assertEntityPresentInArea(id, true); test.succeed(); });
});

// Cada objeto existe: si su archivo tiene un fallo, el juego no lo registra.
for (const id of ITEMS) check("objeto_" + id, (test) => {
  test.spawnItem(new ItemStack(id, 1), AT);
  test.succeed();
});

// Cada bloque se puede colocar.
for (const id of BLOCKS) check("bloque_" + id, (test) => {
  test.setBlockType(id, AT);
  test.assertBlockPresent(id, AT, true);
  test.succeed();
});

// Escribe aquí tus propias pruebas. Ejemplo: algo tiene que ocurrir antes de 10 segundos.
// check("mi_prueba", (test) => {
//   const mob = test.spawn("minecraft:pig", AT);
//   test.succeedWhen(() => test.assert(mob.isValid, "La criatura desapareció"));
// });
`;
}

export function testManifest({ name, uuids, engine, server, dependsOn }) {
  return JSON.stringify({
    format_version: 2,
    header: { name: `${name} · Pruebas`, description: 'Pruebas automáticas (GameTest). No lo publiques.', uuid: uuids[0], version: [1, 0, 0], min_engine_version: engine },
    modules: [{ type: 'data', uuid: uuids[1], version: [1, 0, 0] }, { type: 'script', language: 'javascript', uuid: uuids[2], version: [1, 0, 0], entry: 'scripts/main.js' }],
    dependencies: [...(dependsOn ? [dependsOn] : []), { module_name: '@minecraft/server', version: server }, { module_name: '@minecraft/server-gametest', version: '1.0.0-beta' }],
  }, null, 2) + '\n';
}
