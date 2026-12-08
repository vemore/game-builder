import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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

test('the base Pixel Platformer pack is a CC0 download of the full profile (GB-052)', () => {
  const p = loadSources().find((x) => x.id === 'kenney-pixel-platformer');
  assert.ok(p);
  assert.equal(p.license, 'CC0');
  assert.equal(p.profile, 'full');
  assert.match(p.page, /^https:\/\/opengameart\.org\/content\//);
});

test('curated animations of a pack are validated (GB-056)', () => {
  const desert = loadSources().find((x) => x.id === 'kenney-desert-shooter-pack');
  assert.equal(desert.classify.animations.length, 4);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-sources-'));
  const load = (animations) => {
    const file = path.join(dir, 'sources.json');
    const pack = {
      id: 'p',
      name: 'P',
      page: 'https://opengameart.org/content/p',
      license: 'CC0',
      kind: 'sprite',
      approxSizeMB: 1,
      profile: 'full',
      classify: { animations },
    };
    fs.writeFileSync(file, JSON.stringify({ packs: [pack] }));
    return loadSources(file);
  };
  const ok = { subject: 'monster-teal', action: 'walk', frames: ['a/tile_0000.png'] };
  assert.doesNotThrow(() => load([ok]));
  assert.throws(() => load([{ ...ok, action: 'dance' }]), /animations/);
  assert.throws(() => load([{ ...ok, subject: 'Monster Teal' }]), /animations/);
  assert.throws(() => load([{ ...ok, frames: ['../x.png'] }]), /animations/);
  assert.throws(() => load([{ ...ok, frames: [] }]), /animations/);
  assert.throws(() => load([{ ...ok, fps: 0 }]), /animations/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the unusable Kenney 3D packs are gone and the skyboxes stay (GB-062)', () => {
  const byId = new Map(loadSources().map((p) => [p.id, p]));
  // FBX only / pictures only: no template can load them, they were downloaded for nothing.
  assert.ok(!byId.has('kenney-animated-characters-3'));
  assert.ok(!byId.has('kenney-block-pack'));
  const lock = fs.readFileSync(new URL('../checksums.lock.json', import.meta.url), 'utf8');
  assert.ok(!lock.includes('kenney_animated-characters-3.zip'));
  assert.ok(!lock.includes('kenney_blockpack.zip'));
  // The skies of the 3D games (packages/shared/src/skies.ts) come from these two packs.
  for (const id of ['kenney-skyboxes-1', 'kenney-skyboxes-space']) {
    assert.ok(byId.has(id), id);
    assert.ok(
      lock.includes(
        id === 'kenney-skyboxes-1' ? 'kenney_skyboxes.zip' : 'kenney_skyboxes-space.zip',
      ),
    );
  }
  assert.equal(byId.get('kenney-skyboxes-1').profile, 'starter');
});
