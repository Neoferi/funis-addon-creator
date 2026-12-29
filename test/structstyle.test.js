import test from 'node:test';
import assert from 'node:assert/strict';
import { families, styleMap } from '../src/shared/structstyle.js';

test('cambiar de material: cada pieza pasa a la misma pieza del otro', () => {
  const f = families(['minecraft:oak_planks', 'minecraft:oak_stairs', 'minecraft:dirt']);
  assert.ok(JSON.stringify(f).includes('oak'), JSON.stringify(f));
  const m = JSON.stringify(styleMap(['minecraft:oak_planks', 'minecraft:oak_stairs', 'minecraft:dirt'], 'oak', 'spruce'));
  assert.ok(m.includes('spruce_planks') && m.includes('spruce_stairs'), m);
  assert.ok(!m.includes('spruce_dirt'), m);
});
