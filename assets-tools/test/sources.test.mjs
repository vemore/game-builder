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

test('no Quaternius pack is listed except the ones published as glTF/GLB (GB-024)', () => {
  // The Quaternius packs on OpenGameArt are FBX only and the game templates load glTF only: those
  // packs were removed. Only these ids ship glTF/GLB files; a new Quaternius pack must be added
  // here after checking its files.
  const gltf = new Set([
    'quaternius-fantasy-props-megakit',
    'quaternius-medieval-village-megakit',
    'quaternius-modular-scifi-megakit',
    'quaternius-stylized-nature-megakit',
    'quaternius-universal-animation-library',
  ]);
  const ids = loadSources()
    .filter((p) => p.author === 'Quaternius')
    .map((p) => p.id)
    .sort();
  assert.deepEqual(ids, [...gltf].sort());
});

test('the 3D kits without a natural theme are support packs (GB-028)', () => {
  const byId = new Map(loadSources().map((p) => [p.id, p]));
  for (const id of [
    'kenney-coaster-kit',
    'kenney-mini-arena',
    'kenney-minigolf-kit',
    'kenney-light-masks',
  ]) {
    assert.equal(byId.get(id)?.classify?.role, 'support', id);
    assert.equal(byId.get(id)?.classify?.themes, undefined, id);
  }
});
