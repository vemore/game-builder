import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const { leafColor, averageColor } = await import(
  path.join(REPO_ROOT, 'templates/topdown-2d/game/src/palette.js')
);

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

test('the border bushes stay green on green ground and are not green on sand (GB-057)', () => {
  const [r, g, b] = channels(leafColor('#6cc653'));
  assert.ok(g > r && g > b, 'green ground gives green leaves');
  const [sr, sg, sb] = channels(leafColor('#dca24c'));
  assert.ok(sr >= sg && sr > sb, 'sand ground gives dry brown shrubs, not green ones');
});

test('averageColor takes the mean of the visible pixels of a ground tile (GB-071)', () => {
  // Two opaque pixels (200,100,0) and (100,200,50), one transparent pixel that must be ignored.
  const rgba = [200, 100, 0, 255, 100, 200, 50, 255, 0, 0, 255, 0];
  assert.equal(averageColor(rgba), '#969619');
  assert.equal(averageColor([1, 2, 3, 0]), null, 'a fully transparent tile has no colour');
});
