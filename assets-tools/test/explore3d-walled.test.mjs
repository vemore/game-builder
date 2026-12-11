// GB-177: the dress of the walled yard (dungeon, castle, spooky). The pure helpers and the whole
// layout run in plain Node (three loads without WebGL); how it looks is judged on the captures
// of `npm run smoke:3d-themes`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const src = (file) => path.join(REPO_ROOT, 'templates/explore-3d/game/src', file);
const THREE = await import('three');
const walled = await import(src('layouts/walled.js'));
const { createDecorKit } = await import(src('decor.js'));
const { createRng } = await import(src('utils.js'));
const { createHeightFunction } = await import(src('terrain.js'));

test('flavorOf reads the theme id, or guesses it from the colours of the theme', () => {
  const { flavorOf } = walled;
  assert.equal(flavorOf({ theme: 'spooky' }), 'spooky');
  assert.equal(flavorOf({ themeId: 'castle', skyColor: '#000000' }), 'castle');
  // Palettes of THEME_PALETTES.
  assert.equal(flavorOf({ skyColor: '#3b3656', groundColor: '#7a7490' }), 'dungeon');
  assert.equal(flavorOf({ skyColor: '#8fa9d6', groundColor: '#8d8a99' }), 'castle');
  assert.equal(flavorOf({ skyColor: '#4a3770', groundColor: '#6e4c82' }), 'spooky');
  assert.equal(flavorOf({}), 'castle');
});

test('pathDistance is the distance to the nearest ray from the centre', () => {
  const { pathDistance } = walled;
  const angles = [0, Math.PI / 2];
  assert.ok(Math.abs(pathDistance(5, 0, angles)) < 1e-9);
  assert.ok(Math.abs(pathDistance(5, 1, angles) - 1) < 1e-9);
  assert.ok(Math.abs(pathDistance(0, 7, angles)) < 1e-9);
  // Behind the centre of both rays: the distance to the centre itself.
  assert.ok(Math.abs(pathDistance(-3, -4, angles) - 5) < 1e-9);
});

test('flagstones lays rows of tiles that stay inside the region and never overlap', () => {
  const rng = createRng(3);
  const inside = (x, z) => Math.hypot(x, z) < 10;
  const tiles = walled.flagstones({ rng, extent: 12, inside });
  assert.ok(tiles.length > 100);
  for (const t of tiles) {
    assert.ok(t.x0 < t.x1 && t.z0 < t.z1);
    for (const [x, z] of [
      [t.x0, t.z0],
      [t.x1, t.z0],
      [t.x0, t.z1],
      [t.x1, t.z1],
    ]) {
      assert.ok(inside(x, z));
    }
  }
  const byRow = new Map();
  for (const t of tiles) byRow.set(t.row, [...(byRow.get(t.row) ?? []), t]);
  for (const row of byRow.values()) {
    row.sort((a, b) => a.x0 - b.x0);
    for (let i = 1; i < row.length; i++) assert.ok(row[i].x0 >= row[i - 1].x1);
  }
  // Same seed, same stones; `skip` drops some.
  const again = walled.flagstones({ rng: createRng(3), extent: 12, inside });
  assert.equal(again.length, tiles.length);
  const fewer = walled.flagstones({ rng: createRng(3), extent: 12, inside, skip: () => true });
  assert.equal(fewer.length, 0);
});

test('createMerger merges shapes with their colours, frames and pivots', () => {
  const m = walled.createMerger();
  assert.equal(m.build(), null);
  m.box('#ff0000', 0, 0, 0, 2, 4, 2);
  const boxVertices = m.count;
  assert.equal(boxVertices, 36);
  const g1 = m.build();
  g1.computeBoundingBox();
  assert.ok(Math.abs(g1.boundingBox.min.y) < 1e-6 && Math.abs(g1.boundingBox.max.y - 4) < 1e-6);
  // A frame: moved by (10, 1, 0) and turned a quarter: the 4-long side now runs along z.
  m.at(10, 1, 0, Math.PI / 2, () => m.box('#00ff00', 0, 0, 0, 4, 1, 1));
  const g2 = m.build();
  assert.equal(g2.attributes.position.count, 72);
  const colours = g2.attributes.color;
  assert.ok(colours.getX(0) > 0.9 && colours.getY(0) < 0.1);
  assert.ok(colours.getY(40) > 0.9);
  g2.computeBoundingBox();
  const mid = new THREE.Box3().setFromBufferAttribute(g2.attributes.position);
  assert.ok(mid.max.x > 10 && mid.max.z > 1.9 && mid.min.y >= 0);
  // A frame that leans: a pole stays attached to its foot.
  const lean = walled.createMerger();
  lean.at(0, 0, 0, 0, () => lean.box('#ffffff', 0, 0, 0, 0.2, 2, 0.2), Math.PI / 2);
  const box = new THREE.Box3().setFromBufferAttribute(lean.build().attributes.position);
  assert.ok(box.min.x < -1.9 && Math.abs(box.max.y - 0.1) < 1e-6);
});

test('createDecals follows the ground and every triangle faces up', () => {
  const heightAt = (x) => 1 + 0.1 * x;
  const d = walled.createDecals(heightAt);
  d.rect('#ffffff', 0.05, 0, 0, 2, 1);
  d.fan('#ffffff', 0.05, 5, 5, 1, 1);
  d.strip(
    '#ffffff',
    0.05,
    [
      [0, 0],
      [3, 0],
      [3, 3],
    ],
    0.2,
  );
  d.arc('#ffffff', 0.05, 0, 0, 2, 3, 0, Math.PI);
  const g = d.build();
  const pos = g.attributes.position;
  assert.ok(pos.count > 60 && pos.count % 3 === 0);
  for (let i = 0; i < pos.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, i + k));
    assert.ok(Math.abs(a.y - (heightAt(a.x) + walled.DECAL_BASE + 0.05)) < 1e-6);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    assert.ok(n.y >= -1e-9, 'triangle faces up');
  }
  const soft = walled.createDecals(heightAt, { alpha: true });
  soft.fan('#ffffff', 0.1, 0, 0, 2, 2, 0, 8, 0, 0, [0.3, 0.1, 0]);
  const sg = soft.build();
  assert.equal(sg.attributes.color.itemSize, 4);
  assert.ok(Math.abs(sg.attributes.color.getW(0) - 0.3) < 1e-6);
});

test('planYard puts four paths a quarter turn apart and towers between them', () => {
  const plan = walled.planYard(30, createRng(9));
  assert.equal(plan.pathAngles.length, 4);
  assert.ok(Math.abs(plan.pathAngles[1] - plan.pathAngles[0] - Math.PI / 2) < 1e-9);
  assert.ok(plan.plazaR >= 4.6 && plan.plazaR <= 8.5);
  assert.ok(Math.abs(plan.towerAngles[0] - plan.pathAngles[0] - Math.PI / 4) < 1e-9);
  assert.deepEqual(walled.planYard(30, createRng(9)).pathAngles, plan.pathAngles);
});

/** Run the whole layout on a fake world. */
function buildYard(flavor, style, seed = 4, size = 36) {
  const values = {
    theme: flavor,
    visualStyle: style,
    worldSize: size,
    decorCount: 30,
    coinCount: 12,
    hilliness: 2,
    terrainSeed: seed,
  };
  const rng = createRng(seed * 31 + 5);
  const heightAt = createHeightFunction('walled', size, 2, seed);
  const kit = createDecorKit(values, undefined, 'walled');
  const root = new THREE.Group();
  const obstacles = [];
  const out = walled.buildWalled({
    root,
    values,
    radius: size,
    rng,
    heightAt,
    kit,
    obstacles,
    layout: 'walled',
  });
  return { out, root, obstacles, heightAt, ringRadius: size * 0.9, kit };
}

test('every dress builds a yard, deterministically, in both styles', () => {
  for (const flavor of walled.WALLED_FLAVORS) {
    for (const style of ['low-poly', 'cartoon-3d']) {
      const a = buildYard(flavor, style);
      const b = buildYard(flavor, style);
      assert.equal(a.root.children.length, b.root.children.length, `${flavor} ${style}`);
      assert.equal(a.obstacles.length, b.obstacles.length);
      assert.deepEqual(a.out.goalSpot, b.out.goalSpot);
      // Merged meshes: few draw calls for the whole dress.
      const meshes = a.root.children.filter((c) => c.isMesh);
      assert.ok(meshes.length >= 3, `${flavor}: the dress is merged meshes`);
      assert.ok(a.root.children.length < 400, `${flavor}: ${a.root.children.length} objects`);
      assert.ok(a.obstacles.length > 20, `${flavor}: solid things have obstacles`);
      a.out.dispose();
      a.kit.dispose();
    }
  }
});

test('the dress keeps the hero free: nothing solid on the spawn, coins and goal reachable', () => {
  for (const flavor of walled.WALLED_FLAVORS) {
    for (const [size, seed] of [
      [20, 7],
      [20, 3],
      [36, 7],
      [36, 12],
      [60, 7],
      [60, 5],
    ]) {
      const { out, obstacles, ringRadius } = buildYard(flavor, 'low-poly', seed, size);
      const bounds = out.bounds.r;
      assert.ok(Math.abs(bounds - (ringRadius - 0.9)) < 1e-9);
      for (const o of obstacles) {
        // Nothing solid on the start, nothing solid outside the walls the hero can reach.
        assert.ok(Math.hypot(o.x, o.z) - o.r > 1.2, `${flavor} ${size}: obstacle on the spawn`);
        assert.ok(
          Math.hypot(o.x, o.z) < ringRadius + 2,
          `${flavor} ${size}: obstacle out of the yard`,
        );
      }
      const spots = [...out.coinSpots, out.goalSpot];
      assert.ok(out.coinSpots.length > 0 && out.goalSpot);
      for (const s of spots) {
        assert.ok(Math.hypot(s.x, s.z) < bounds, `${flavor} ${size}: a spot is outside the bounds`);
        for (const o of obstacles) {
          if (o.hw !== undefined) {
            assert.ok(
              Math.abs(s.x - o.x) > o.hw + 0.2 || Math.abs(s.z - o.z) > o.hd + 0.2,
              `${flavor}: spot in a box`,
            );
          } else {
            assert.ok(
              Math.hypot(s.x - o.x, s.z - o.z) > o.r,
              `${flavor} ${size}: spot in an obstacle`,
            );
          }
        }
      }
    }
  }
});

test('the four paths from the plaza to the wall stay free of solid things', () => {
  for (const flavor of walled.WALLED_FLAVORS) {
    const { obstacles, ringRadius } = buildYard(flavor, 'low-poly', 11, 40);
    const plan = walled.planYard(ringRadius, createRng(11 * 31 + 5));
    // The plan is the first thing drawn from the world's random generator: it matches the yard.
    for (const o of obstacles) {
      if (Math.hypot(o.x, o.z) > ringRadius - 3) continue; // gate, braziers, banners at the wall
      if (Math.hypot(o.x, o.z) < plan.plazaR + 0.5) continue; // standing stones round the spawn
      const d = walled.pathDistance(o.x, o.z, plan.pathAngles);
      if (o.hw !== undefined) continue; // fences and stalls are boxes: measured by their centre
      assert.ok(d > 1.0, `${flavor}: obstacle on a path (${d})`);
    }
  }
});
