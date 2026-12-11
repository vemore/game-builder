// GB-117: the scenery of explore-3d. The pure parts are tested in plain Node (three loads without
// WebGL); how it looks is checked by the smoke test and by looking at the captures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const src = (file) => path.join(REPO_ROOT, 'templates/explore-3d/game/src', file);
const { readDecorSlots, slotRole, DEFAULT_HEIGHT } = await import(src('decor-slots.js'));
const { createHeightFunction, FLAT_GROUND } = await import(src('terrain.js'));
const {
  streetGrid,
  STREET_PITCH,
  ROAD_WIDTH,
  BLOCK,
  LOT_MARGIN,
  MAX_BUILDING,
  lotPosition,
  sidewalkSpot,
  clearOfBuildings,
} = await import(src('layouts/streets.js'));
const { createRng } = await import(src('utils.js'));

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
  assert.deepEqual(out, { landmark: [], prop: [], detail: [], border: null });
  assert.deepEqual(readDecorSlots(undefined), {
    landmark: [],
    prop: [],
    detail: [],
    border: null,
  });
});

test('readDecorSlots reads details, weights and the pieces of an assembly', () => {
  const parts = [
    { url: '/assets/k/base.glb', scale: [1.3, 1, 1.3] },
    { url: '/assets/k/sails.glb', at: [0.8, 3, 0], spin: { axis: 'x', speed: 0.9 } },
  ];
  const out = readDecorSlots({
    detail2: { url: '/assets/k/grass.glb', modelHeight: 0.4 },
    detail: { url: '/assets/k/flower.glb' },
    landmark4: { url: '/assets/k/base.glb', modelHeight: 9, weight: 0.5, parts },
    landmark2: { url: '/assets/k/broken.glb', parts: [{ url: '/assets/k/x.png' }] },
    prop4: { url: '/assets/k/rock.glb' },
  });
  assert.deepEqual(
    out.detail.map((d) => [d.url, d.height]),
    [
      ['/assets/k/flower.glb', DEFAULT_HEIGHT.detail],
      ['/assets/k/grass.glb', 0.4],
    ],
  );
  assert.ok(DEFAULT_HEIGHT.detail < DEFAULT_HEIGHT.prop);
  assert.equal(slotRole('detail3'), 'detail');
  assert.equal(slotRole('landmark4'), 'landmark');
  assert.equal(out.prop.length, 1);
  const [broken, mill] = out.landmark;
  assert.equal(broken.parts, undefined); // a list with a non-model piece is ignored
  assert.equal(broken.weight, undefined);
  assert.equal(mill.weight, 0.5);
  assert.deepEqual(mill.parts, parts);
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

test('a building stands against one side of its block and never leaves it (GB-134)', () => {
  const rng = createRng(3);
  const block = { x: 10, z: -30 };
  const sides = new Set();
  for (let i = 0; i < 200; i++) {
    const hw = 2 + rng() * (MAX_BUILDING / 2 - 2);
    const hd = 2 + rng() * (MAX_BUILDING / 2 - 2);
    const at = lotPosition(block, hw, hd, rng);
    for (const [c, c0, h] of [
      [at.x, block.x, hw],
      [at.z, block.z, hd],
    ]) {
      // Inside the block, at least LOT_MARGIN from the road on every side.
      assert.ok(Math.abs(c - c0) + h <= BLOCK / 2 - LOT_MARGIN + 1e-9, `${c} ${h}`);
    }
    // Flush with the building line on the side it was pushed to.
    const flushX = Math.abs(Math.abs(at.x - block.x) + hw - (BLOCK / 2 - LOT_MARGIN)) < 1e-9;
    const flushZ = Math.abs(Math.abs(at.z - block.z) + hd - (BLOCK / 2 - LOT_MARGIN)) < 1e-9;
    assert.ok(flushX || flushZ);
    sides.add(`${Math.sign(at.x - block.x)}${Math.sign(at.z - block.z)}`);
  }
  assert.ok(sides.size >= 4, 'every side gets used');
  // Even the biggest allowed building fits (and a bigger one is clamped, not thrown).
  const big = lotPosition(block, BLOCK, BLOCK, createRng(1));
  assert.equal(big.x === block.x || big.z === block.z, true);
});

test('street props stay inside their block, on the sidewalk, outside the buildings (GB-134)', () => {
  const rng = createRng(11);
  const block = { x: -10, z: 10 };
  const building = { x: block.x, z: block.z, hw: 4, hd: 4 };
  let free = 0;
  for (let i = 0; i < 300; i++) {
    const size = 0.3 + rng() * 2.2;
    const spot = sidewalkSpot(block, size, rng);
    // The prop never overhangs a road.
    assert.ok(Math.abs(spot.x - block.x) + size / 2 <= BLOCK / 2 + 1e-9);
    assert.ok(Math.abs(spot.z - block.z) + size / 2 <= BLOCK / 2 + 1e-9);
    if (clearOfBuildings(spot, size / 2, [building])) free++;
    else assert.ok(Math.abs(spot.x - block.x) < 4 + size || Math.abs(spot.z - block.z) < 4 + size);
  }
  assert.ok(free > 100, 'most sidewalk spots are free around a centred building');
  assert.equal(clearOfBuildings({ x: 0, z: 0 }, 0.5, [{ x: 1, z: 0, hw: 1, hd: 1 }]), false);
  assert.equal(clearOfBuildings({ x: 5, z: 0 }, 0.5, [{ x: 1, z: 0, hw: 1, hd: 1 }]), true);
});

test('the decor kit draws details without any model, in every layout, and never makes them solid', async () => {
  const THREE = await import('three');
  const { createDecorKit, colliderFor, scatterDetails } = await import(src('decor.js'));
  for (const layout of ['island', 'streets', 'plain', 'walled', 'track']) {
    for (const style of ['low-poly', 'cartoon-3d']) {
      const kit = createDecorKit({ visualStyle: style }, undefined, layout);
      assert.equal(kit.hasModel('detail'), false);
      const rng = createRng(5);
      for (let i = 0; i < 30; i++) {
        const item = kit.spawnDetail(rng, { scale: 1 });
        assert.ok(item.object.isObject3D && item.w > 0 && item.h > 0, `${layout} ${style}`);
        assert.equal(item.model, false);
        assert.equal(colliderFor(item, 'detail', 0, 0, layout), null);
        // No outline hull on tiny things, even in the cartoon style.
        item.object.traverse((o) => assert.ok(!o.userData.isOutline));
      }
      const root = new THREE.Group();
      const placed = scatterDetails(kit, root, {
        count: 25,
        rng,
        sample: (r) => ({ x: (r() - 0.5) * 40, z: (r() - 0.5) * 40 }),
        accept: (x, z) => Math.hypot(x, z) > 3,
      });
      assert.equal(placed, 25);
      assert.equal(root.children.length, 25);
      assert.ok(root.children.every((c) => Math.hypot(c.position.x, c.position.z) > 3));
      // Under the sea nothing is strewn.
      assert.equal(
        scatterDetails(kit, new THREE.Group(), {
          count: 5,
          rng,
          sample: () => ({ x: 0, z: 0 }),
          heightAt: () => -1,
        }),
        0,
      );
      kit.dispose();
    }
  }
});

test('the decor kit draws models by weight, and turns the pieces that spin', async () => {
  const THREE = await import('three');
  const { createDecorKit } = await import(src('decor.js'));
  const model = (name, extra = {}) => {
    const holder = new THREE.Group();
    holder.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
    holder.userData = { footprint: { w: 1, d: 1 }, height: 1, water: false, name, ...extra };
    return holder;
  };
  const common = model('common', { weight: 1 });
  const rare = model('rare', { weight: 0.1 });
  const kit = createDecorKit(
    { visualStyle: 'low-poly' },
    { landmark: [common, rare], prop: [], detail: [] },
    'plain',
  );
  assert.equal(kit.hasModel('landmark'), true);
  const rng = createRng(2);
  const counts = { common: 0, rare: 0 };
  for (let i = 0; i < 400; i++) counts[kit.spawnLandmark(rng).object.userData.name]++;
  assert.ok(counts.rare > 5 && counts.rare < 100, JSON.stringify(counts));
  assert.ok(counts.common > 300);

  // A piece flagged `spin` is turned when its meshes are drawn; clones turn on their own.
  const mill = new THREE.Group();
  const sails = new THREE.Group();
  sails.userData.spin = { axis: 'x', speed: 2 };
  sails.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
  mill.add(sails);
  mill.userData = { footprint: { w: 1, d: 1 }, height: 1, water: false };
  const millKit = createDecorKit({ visualStyle: 'low-poly' }, { landmark: [mill] }, 'plain');
  const a = millKit.spawnLandmark(createRng(1)).object;
  const b = millKit.spawnLandmark(createRng(9)).object;
  const spinnerOf = (obj) => obj.children[0];
  assert.equal(spinnerOf(a).rotation.x + 0, 0);
  spinnerOf(a).children[0].onBeforeRender();
  spinnerOf(b).children[0].onBeforeRender();
  assert.notEqual(spinnerOf(a).rotation.x, 0);
  assert.notEqual(spinnerOf(a).rotation.x, spinnerOf(b).rotation.x); // another phase
  assert.equal(sails.rotation.x + 0, 0); // the source model is left alone
});
