// GB-118: explore-3d and race-3d keep their own folder (each template is self-contained, contract
// B.1), but these modules are the same code: a copy that drifts would be a bug fixed in one game
// only. The files must stay identical to the byte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const SHARED = [
  'utils.js',
  'materials.js',
  'toon.js',
  'outline-normals.js',
  'tint.js',
  'sky.js',
  'input.js',
  'camera.js',
  'hero.js',
  'assets.js',
  'decor-slots.js',
  'decor.js',
];

const read = (template, file) =>
  fs.readFileSync(path.join(REPO_ROOT, 'templates', template, 'game/src', file), 'utf8');

for (const file of SHARED) {
  test(`${file} is the same in explore-3d and race-3d`, () => {
    assert.equal(
      read('race-3d', file),
      read('explore-3d', file),
      `${file} differs between templates/explore-3d and templates/race-3d: copy the file to both templates`,
    );
  });
}

test('the race template declares the same scenery slots as the island', () => {
  const slots = (template) =>
    JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'templates', template, 'template.json'), 'utf8'),
    ).assetSlots.map((s) => s.key);
  assert.deepEqual(slots('race-3d'), slots('explore-3d'));
  assert.ok(slots('race-3d').includes('landmark') && slots('race-3d').includes('border'));
});
