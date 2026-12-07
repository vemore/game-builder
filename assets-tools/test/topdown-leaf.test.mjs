import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const { leafColor } = await import(
  path.join(REPO_ROOT, 'templates/topdown-2d/game/src/palette.js')
);

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

test('the border bushes stay green on green ground and are not green on sand (GB-057)', () => {
  const [r, g, b] = channels(leafColor('#6cc653'));
  assert.ok(g > r && g > b, 'green ground gives green leaves');
  const [sr, sg, sb] = channels(leafColor('#dca24c'));
  assert.ok(sr >= sg && sr > sb, 'sand ground gives dry brown shrubs, not green ones');
});
