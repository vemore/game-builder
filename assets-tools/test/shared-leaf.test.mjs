import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';
import { ANIMATION_ACTIONS, THEME_IDS } from '../src/lib/sources.mjs';
import { STYLE_DIMENSION } from '../src/lib/pack-names.mjs';

// assets-tools loads these shared modules with plain Node (type stripping): they must stay
// leaf modules (only zod and type imports).
const LEAVES = [
  'themes.ts',
  'animations.ts',
  'assets.ts',
  'heroes.ts',
  'pack-roles.ts',
  'composites.ts',
];

for (const file of LEAVES) {
  test(`packages/shared/src/${file} loads with plain Node`, async () => {
    const mod = await import(path.join(REPO_ROOT, 'packages/shared/src', file));
    assert.ok(Object.keys(mod).length > 0);
  });
  test(`packages/shared/src/${file} imports only zod and types`, () => {
    const src = fs.readFileSync(path.join(REPO_ROOT, 'packages/shared/src', file), 'utf8');
    const imports = [...src.matchAll(/^import\s+(type\s+)?[^;]*?from\s+'([^']+)'/gms)];
    for (const [, isType, from] of imports)
      assert.ok(isType || from === 'zod', `${file} imports ${from}`);
  });
}

test('assets-tools catalogues stay in sync with packages/shared', async () => {
  const shared = await import(path.join(REPO_ROOT, 'packages/shared/src/themes.ts'));
  assert.deepEqual([...THEME_IDS], [...shared.THEME_IDS]);
  const animations = await import(path.join(REPO_ROOT, 'packages/shared/src/animations.ts'));
  assert.deepEqual([...ANIMATION_ACTIONS], [...animations.ANIMATION_ACTIONS]);
  assert.deepEqual(Object.keys(STYLE_DIMENSION), [...shared.STYLE_IDS]);
  for (const [style, dim] of Object.entries(STYLE_DIMENSION)) {
    assert.equal(shared.styleDimension(style), dim);
  }
});
