// GB-117: the scenery of explore-3d. The pure parts are tested in plain Node (three loads without
// WebGL); how it looks is checked by the smoke test and by looking at the captures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const src = (file) => path.join(REPO_ROOT, 'templates/explore-3d/game/src', file);
const { readDecorSlots, slotRole, DEFAULT_HEIGHT } = await import(src('decor-slots.js'));
const { createHeightFunction, FLAT_GROUND } = await import(src('terrain.js'));
const { streetGrid, STREET_PITCH, ROAD_WIDTH, BLOCK } = await import(src('layouts/streets.js'));

test('readDecorSlots groups landmarks, props and the border, with default heights', () => {
  const slots = {
    landmark2: { url: '/assets/k/b.glb' },
    landmark: { url: '/assets/k/a.glb', modelHeight: 12 },
    prop: { url: '/assets/k/p.gltf', water: true },
    prop3: { url: '/assets/k/q.glb' },
    border: { url: '/assets/k/f.glb', modelHeight: 2 },
    hero: { url: '/assets/k/hero.glb' },
    sky: { url: '/assets/k/sky.png' },
  };
  const out = readDecorSlots(slots);
  assert.deepEqual(
    out.landmark.map((l) => [l.url, l.height]),
    [
      ['/assets/k/a.glb', 12],
      ['/assets/k/b.glb', DEFAULT_HEIGHT.landmark],
    ],
  );
  assert.deepEqual(
    out.prop.map((p) => [p.url, p.height, p.water]),
    [
      ['/assets/k/p.gltf', DEFAULT_HEIGHT.prop, true],
      ['/assets/k/q.glb', DEFAULT_HEIGHT.prop, false],
    ],
  );
  assert.deepEqual(out.border, { url: '/assets/k/f.glb', height: 2, water: false });
});

test('readDecorSlots ignores what is not a glTF model, and reads an empty file', () => {
  const out = readDecorSlots({
    landmark: { url: '/assets/k/tree.png' },
    prop: { url: '' },
    border: { url: '/assets/k/fence.obj' },
  });
  assert.deepEqual(out, { landmark: [], prop: [], border: null });
  assert.deepEqual(readDecorSlots(undefined), { landmark: [], prop: [], border: null });
});

test('the old `tree` slot is a landmark, unless a landmark slot exists', () => {
  assert.equal(slotRole('tree'), 'landmark');
  assert.equal(slotRole('landmark3'), 'landmark');
  assert.equal(slotRole('prop2'), 'prop');
  assert.equal(slotRole('hero'), null);
  const old = readDecorSlots({ tree: { url: '/assets/k/tree.glb' } });
  assert.equal(old.landmark[0].url, '/assets/k/tree.glb');
  const both = readDecorSlots({
    tree: { url: '/assets/k/tree.glb' },
    landmark: { url: '/assets/k/new.glb' },
  });
  assert.deepEqual(
    both.landmark.map((l) => l.url),
    ['/assets/k/new.glb'],
  );
});

test('the flat layouts never go under the sea, the island is unchanged', () => {
  for (const layout of ['plain', 'streets', 'walled']) {
    for (const hilliness of [0, 2, 5]) {
      const height = createHeightFunction(layout, 36, hilliness, 7);
      for (let x = -60; x <= 60; x += 7) {
        for (let z = -60; z <= 60; z += 7) {
          assert.ok(height(x, z) >= 0.5, `${layout} ${hilliness} at ${x},${z}`);
        }
      }
    }
  }
  assert.equal(createHeightFunction('streets', 36, 2, 7)(3, 4), FLAT_GROUND);
  // Non-regression: the island is the same dome as before GB-117 (3 * (0.75 - d^2) at the centre).
  const island = createHeightFunction('island', 36, 0, 7);
  assert.ok(Math.abs(island(0, 0) - 2.25) < 1e-9);
  assert.ok(island(36 * 1.2, 0) < 0);
  const hilly = createHeightFunction('island', 36, 2, 7);
  assert.equal(hilly(10, 5), createHeightFunction('island', 36, 2, 7)(10, 5));
});

test('the grid of the streets keeps blocks off the roads and the start on a crossing', () => {
  for (const size of [20, 36, 60]) {
    const { m, half, blocks } = streetGrid(size);
    assert.equal(blocks.length, 4 * m * m);
    assert.ok(half >= m * STREET_PITCH);
    for (const b of blocks) {
      // A block (BLOCK wide) sits between two roads (ROAD_WIDTH wide, STREET_PITCH apart).
      for (const c of [b.x, b.z]) {
        const toRoad = Math.abs(c - STREET_PITCH * Math.round(c / STREET_PITCH));
        assert.ok(toRoad >= BLOCK / 2 + ROAD_WIDTH / 2 - 1e-9, `block at ${c}`);
      }
      assert.ok(Math.abs(b.x) < half && Math.abs(b.z) < half);
    }
    // Roads run along x = k * pitch: the origin is a crossing.
    assert.ok(blocks.every((b) => Math.hypot(b.x, b.z) > ROAD_WIDTH));
  }
});

test('textures of the two megakits whose files sit in Textures/ are asked from there', async () => {
  const { fixTextureUrl } = await import(src('assets.js'));
  const base = 'http://x/assets';
  assert.equal(
    fixTextureUrl(`${base}/quaternius-fantasy-props-megakit/Exports/glTF/T_Trim_Metal_ORM.png`),
    `${base}/quaternius-fantasy-props-megakit/Textures/T_Trim_Metal_ORM.png`,
  );
  assert.equal(
    fixTextureUrl(`${base}/quaternius-modular-scifi-megakit/glTF/Columns/T_Trim_01_Normal.png`),
    `${base}/quaternius-modular-scifi-megakit/Textures/T_Trim_01_Normal.png`,
  );
  // Models, buffers, other packs and already-right urls are left alone.
  for (const url of [
    `${base}/quaternius-fantasy-props-megakit/Exports/glTF/Anvil.gltf`,
    `${base}/quaternius-fantasy-props-megakit/Exports/glTF/Anvil.bin`,
    `${base}/kenney-nature-kit/Models/GLTF format/colormap.png`,
    `${base}/quaternius-fantasy-props-megakit/Textures/T_Trim_Metal_ORM.png`,
  ])
    assert.equal(fixTextureUrl(url), url);
});
