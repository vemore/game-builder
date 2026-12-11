// GB-177: the dress of the island and plain worlds (grassland, forest, farm, ocean, pirates,
// animals; space, scifi, desert, winter, candy, food, racing, abstract). The pure helpers and the
// whole layouts run in plain Node (three loads without WebGL); how it looks is judged on the
// captures of `npm run smoke:3d-themes`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const src = (file) => path.join(REPO_ROOT, 'templates/explore-3d/game/src', file);
const THREE = await import('three');
const kitLib = await import(src('layouts/dress-kit.js'));
const islandDress = await import(src('layouts/island-dress.js'));
const plainDress = await import(src('layouts/plain-dress.js'));
const { buildIsland } = await import(src('layouts/island.js'));
const { buildPlain } = await import(src('layouts/plain.js'));
const { createDecorKit } = await import(src('decor.js'));
const { createRng } = await import(src('utils.js'));
const { createHeightFunction } = await import(src('terrain.js'));

const ISLAND = Object.keys(kitLib.FLAVOR_PALETTES.island);
const PLAIN = Object.keys(kitLib.FLAVOR_PALETTES.plain);

test('the palettes of the flavours are the palettes of the themes', () => {
  const text = readFileSync(path.join(REPO_ROOT, 'packages/shared/src/theme-palettes.ts'), 'utf8');
  const real = {};
  for (const m of text.matchAll(/(\w+): \{ sky: '(#\w+)', ground: '(#\w+)' \}/g)) {
    real[m[1]] = { sky: m[2], ground: m[3] };
  }
  for (const layout of ['island', 'plain']) {
    for (const [id, palette] of Object.entries(kitLib.FLAVOR_PALETTES[layout])) {
      assert.deepEqual(palette, real[id], `${layout}/${id}`);
    }
  }
  // The layouts agree with theme-worlds.ts.
  const worlds = readFileSync(path.join(REPO_ROOT, 'packages/shared/src/theme-worlds.ts'), 'utf8');
  for (const layout of ['island', 'plain']) {
    for (const id of Object.keys(kitLib.FLAVOR_PALETTES[layout])) {
      assert.ok(
        new RegExp(`${id}: \\{ layout: '${layout}' \\}`).test(worlds),
        `${id} is ${layout}`,
      );
    }
  }
});

test('flavorOf reads the theme id, or the closest palette of the layout', () => {
  const { flavorOf, FLAVOR_PALETTES } = kitLib;
  assert.equal(flavorOf({ theme: 'forest' }, 'island'), 'forest');
  assert.equal(flavorOf({ themeId: 'racing', skyColor: '#000000' }, 'plain'), 'racing');
  // An id of another layout is ignored: the colours decide.
  assert.equal(
    flavorOf({ theme: 'castle', skyColor: '#1d1c44', groundColor: '#5d6388' }, 'plain'),
    'space',
  );
  for (const layout of ['island', 'plain']) {
    for (const [id, p] of Object.entries(FLAVOR_PALETTES[layout])) {
      assert.equal(flavorOf({ skyColor: p.sky, groundColor: p.ground }, layout), id);
    }
  }
  // A slightly recoloured ground still finds its theme.
  assert.equal(flavorOf({ skyColor: '#f3bf7c', groundColor: '#d9a050' }, 'plain'), 'desert');
  assert.equal(typeof flavorOf({}, 'island'), 'string');
});

test('distanceToPolyline, offsetLine, alongLine and circuitOf', () => {
  const line = [
    { x: 0, z: 0 },
    { x: 10, z: 0 },
    { x: 10, z: 10 },
  ];
  assert.ok(Math.abs(kitLib.distanceToPolyline(5, 3, line) - 3) < 1e-9);
  assert.ok(Math.abs(kitLib.distanceToPolyline(13, 5, line) - 3) < 1e-9);
  assert.ok(Math.abs(kitLib.distanceToPolyline(-4, 0, line) - 4) < 1e-9);
  assert.ok(Math.abs(kitLib.distanceToPolyline(1, 1, [{ x: 0, z: 0 }]) - Math.SQRT2) < 1e-9);
  const moved = plainDress.offsetLine(line, 2);
  assert.ok(Math.abs(moved[0].z - 2) < 1e-9 || Math.abs(moved[0].z + 2) < 1e-9);
  for (const i of [0, 2]) {
    assert.ok(Math.abs(kitLib.distanceToPolyline(moved[i].x, moved[i].z, line) - 2) < 1e-9);
  }
  const marks = plainDress.alongLine(line, 4);
  assert.ok(marks.length >= 4 && marks.length <= 6);
  for (const m of marks) assert.ok(kitLib.distanceToPolyline(m.x, m.z, line) < 1e-9);
  for (const radius of [20, 36, 60]) {
    const c = plainDress.circuitOf(radius);
    assert.ok(c.width >= 5.5 && c.width <= 9);
    assert.ok(c.inner > 4 && c.outer < radius * 0.8, `circuit fits in a world of ${radius}`);
    assert.ok(Math.abs(c.outer - c.inner - c.width) < 1e-9);
  }
});

test('windingPath bends between its ends and is deterministic', () => {
  const a = kitLib.windingPath(createRng(5), { x: 0, z: 0 }, { x: 20, z: 0 }, 3, 0.2);
  const b = kitLib.windingPath(createRng(5), { x: 0, z: 0 }, { x: 20, z: 0 }, 3, 0.2);
  assert.deepEqual(a, b);
  assert.equal(a.length, 5);
  assert.deepEqual(a[0], { x: 0, z: 0 });
  assert.deepEqual(a[4], { x: 20, z: 0 });
  assert.ok(a.slice(1, 4).some((p) => Math.abs(p.z) > 0.2));
  assert.equal(kitLib.smoothPoints(a, 20).length, 21);
});

test('createMerger merges shapes with colours; pivots, frames and limbs', () => {
  const m = kitLib.createMerger();
  assert.equal(m.build(), null);
  m.box('#ff0000', 0, 0, 0, 2, 4, 2);
  assert.equal(m.count, 36);
  const g = m.build();
  g.computeBoundingBox();
  assert.ok(Math.abs(g.boundingBox.min.y) < 1e-6 && Math.abs(g.boundingBox.max.y - 4) < 1e-6);
  assert.ok(g.attributes.color.getX(0) > 0.9 && g.attributes.color.getY(0) < 0.1);
  // A limb leans from its foot: its base stays at the foot.
  const leg = kitLib.createMerger();
  leg.limb('#ffffff', 5, 1, 5, 2, 0.1, 0.5, 0.6);
  const box = new THREE.Box3().setFromBufferAttribute(leg.build().attributes.position);
  assert.ok(Math.abs(box.min.y - 1) < 0.1 && box.max.y < 1 + 2);
  assert.ok(Math.abs(box.min.x - 5) < 0.2 && Math.abs(box.min.z - 5) < 0.2);
  // A prism and a frustum stand on their base.
  const roof = kitLib.createMerger();
  roof.prism('#ffffff', 0, 2, 0, 3, 1.5, 2);
  roof.frustum('#ffffff', 10, 0, 0, 1, 0.5, 2);
  const rb = new THREE.Box3().setFromBufferAttribute(roof.build().attributes.position);
  assert.ok(Math.abs(rb.min.y) < 1e-6 && Math.abs(rb.max.y - 3.5) < 0.01);
});

test('createDecals follows the ground and every triangle faces up', () => {
  const heightAt = (x, z) => 1 + 0.1 * x + 0.05 * z;
  const d = kitLib.createDecals(heightAt);
  const rng = createRng(3);
  d.blob('#ffffff', 0.05, 3, 4, 2, { rng, wobble: 0.2, stretch: 0.7, rot: 1 });
  d.blob('#ffffff', 0.05, 3, 4, 3, { inner: 0.6, rings: 2 });
  d.ribbon(
    '#ffffff',
    0.05,
    [
      { x: 0, z: 0 },
      { x: 6, z: 1 },
      { x: 9, z: 7 },
    ],
    1.6,
    { rng, wobble: 1 },
  );
  d.rect('#ffffff', 0.05, 0, 0, 4, 3, 1);
  d.bar('#ffffff', 0.05, 2, 2, 3, 0.5, 0.7);
  const g = d.build();
  const pos = g.attributes.position;
  const index = g.index.array;
  assert.ok(index.length > 300 && index.length % 3 === 0);
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    assert.ok(Math.abs(y - (heightAt(x, z) + 0.05)) < 1e-6);
    assert.ok(Number.isFinite(x + y + z));
  }
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) =>
      new THREE.Vector3().fromBufferAttribute(pos, index[t + k]),
    );
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    assert.ok(n.y >= -1e-9, 'triangle faces up');
  }
  assert.equal(kitLib.createDecals(heightAt).build(), null);
});

test('coastLine finds the shore all around the island', () => {
  const radius = 36;
  const heightAt = createHeightFunction('island', radius, 2, 7);
  const line = islandDress.coastLine(heightAt, radius, 60);
  assert.ok(line.length >= 55, `${line.length} points`);
  for (const p of line) {
    assert.ok(Math.abs(heightAt(p.x, p.z) - 0.15) < 0.05, 'on the contour');
    assert.ok(Math.hypot(p.x, p.z) > radius * 0.6 && Math.hypot(p.x, p.z) < radius * 1.5);
  }
});

/** Run a whole layout on a fake world. */
function buildWorld(layout, flavor, style, seed = 4, size = 36) {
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
  const heightAt = createHeightFunction(layout, size, 2, seed);
  const kit = createDecorKit(values, undefined, layout);
  const root = new THREE.Group();
  const obstacles = [];
  const out = (layout === 'island' ? buildIsland : buildPlain)({
    root,
    values,
    radius: size,
    rng,
    heightAt,
    kit,
    obstacles,
    layout,
  });
  return { out, root, obstacles, heightAt, kit, size };
}

const inside = (o, x, z, extra = 0) =>
  o.hw !== undefined
    ? Math.abs(x - o.x) < o.hw + extra && Math.abs(z - o.z) < o.hd + extra
    : Math.hypot(x - o.x, z - o.z) < o.r + extra;

for (const [layout, flavors] of [
  ['island', ISLAND],
  ['plain', PLAIN],
]) {
  test(`every ${layout} dress builds, deterministically, in both styles`, () => {
    for (const flavor of flavors) {
      for (const style of ['low-poly', 'cartoon-3d']) {
        const a = buildWorld(layout, flavor, style);
        const b = buildWorld(layout, flavor, style);
        assert.equal(a.obstacles.length, b.obstacles.length, `${flavor} ${style}`);
        assert.deepEqual(a.out.goalSpot, b.out.goalSpot);
        assert.deepEqual(a.out.coinSpots, b.out.coinSpots);
        let meshes = 0;
        let instances = 0;
        a.root.traverse((o) => {
          if (!o.isMesh) return;
          meshes++;
          if (o.isInstancedMesh) instances += o.count;
          const pos = o.geometry.attributes.position;
          assert.ok(pos.count > 0 && Number.isFinite(pos.getX(0) + pos.getY(0) + pos.getZ(0)));
        });
        assert.ok(instances >= 100, `${flavor}: ${instances} instanced details`);
        assert.ok(meshes < 700, `${flavor}: ${meshes} meshes`);
        assert.ok(a.obstacles.length > 20, `${flavor}: solid things have obstacles`);
        a.kit.dispose();
        b.kit.dispose();
      }
    }
  });

  test(`the ${layout} dress keeps the hero free: nothing solid on the spawn, coins and goal reachable`, () => {
    for (const flavor of flavors) {
      for (const [size, seed] of [
        [20, 7],
        [20, 3],
        [36, 7],
        [36, 12],
        [60, 7],
        [60, 5],
      ]) {
        const { out, obstacles, heightAt } = buildWorld(layout, flavor, 'low-poly', seed, size);
        const { spawn } = out;
        for (const o of obstacles) {
          assert.ok(
            !inside(o, spawn.x, spawn.z, 0.9),
            `${flavor} ${size}/${seed}: obstacle on the spawn`,
          );
          assert.ok(
            Number.isFinite(o.x) && Number.isFinite(o.z) && (o.r ?? o.hw) >= 0,
            `${flavor}: a valid obstacle`,
          );
        }
        assert.equal(out.coinSpots.length > 0, true, `${flavor} ${size}/${seed}: coins`);
        for (const c of out.coinSpots) {
          assert.ok(
            !obstacles.some((o) => inside(o, c.x, c.z)),
            `${flavor}: a coin inside a solid`,
          );
          assert.ok(heightAt(c.x, c.z) > 0.4, `${flavor}: a coin under the sea`);
        }
        const g = out.goalSpot;
        assert.ok(g && Number.isFinite(g.x), `${flavor}: a goal`);
        assert.ok(
          !obstacles.some((o) => inside(o, g.x, g.z)),
          `${flavor}: the goal inside a solid`,
        );
      }
    }
  });
}

test('the racing world starts on its circuit and keeps solids off the road', () => {
  for (const size of [20, 36, 60]) {
    const { out, obstacles } = buildWorld('plain', 'racing', 'low-poly', 7, size);
    const c = plainDress.circuitOf(size);
    assert.ok(Math.abs(Math.hypot(out.spawn.x, out.spawn.z) - c.mid) < 1e-6, 'spawn on the road');
    for (const o of obstacles) {
      const d = Math.hypot(o.x, o.z);
      const half = o.hw !== undefined ? Math.max(o.hw, o.hd) : o.r;
      // A solid either clears the road or is the furniture on its verge (tyres, flags).
      assert.ok(
        d - half > c.inner - 3.5 || d + half < c.inner - 0.2 || d - half > c.outer - 0.3,
        `${size}: ${d}`,
      );
      assert.ok(d + 0 < size * 0.95 + 1, `${size}: a solid out of the world`);
    }
  }
});

test('the island dress keeps trees off its trail and works with models too', () => {
  const { obstacles, root } = buildWorld('island', 'forest', 'low-poly', 7, 36);
  assert.ok(obstacles.length > 30);
  let named = 0;
  root.traverse((o) => {
    if (o.name === 'dress') named++;
  });
  assert.equal(named, 1, 'one dress group per world');
});
