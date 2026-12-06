import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSources, selectPacks } from '../src/lib/sources.mjs';
import { tokenize, deriveTags } from '../src/lib/tags.mjs';

test('sources.json is valid, CC0-only and the starter profile stays small', () => {
  const packs = loadSources();
  assert.ok(packs.length > 50);
  assert.ok(packs.every((p) => p.license === 'CC0'));
  const starter = selectPacks(packs, 'starter');
  const mb = starter.reduce((n, p) => n + p.approxSizeMB, 0);
  assert.ok(mb < 300, `starter is ${mb} MB`);
  assert.ok(selectPacks(packs, 'full').length > starter.length);
});

test('tag derivation', () => {
  assert.deepEqual(tokenize('PlayerWalk_01.png'), ['player', 'walk']);
  const tags = deriveTags({
    packTags: ['2d'],
    library: 'kenney-tiny-dungeon',
    relDirs: ['Tiles'],
    baseName: 'tile_0012',
  });
  assert.ok(tags.includes('2d') && tags.includes('dungeon') && tags.includes('tiles'));
});
