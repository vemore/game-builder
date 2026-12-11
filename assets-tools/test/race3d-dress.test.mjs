// GB-177: the dressing of the race track: corner detection, strips and the merged trackside builders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const src = (file) => path.join(REPO_ROOT, 'templates/race-3d/game/src', file);
const T = await import(src('track.js'));
const S = await import(src('trackside.js'));
const { createRng } = await import(src('utils.js'));

test('an oval has two left corners of about a half circle each', () => {
  const { points } = T.buildCenterline({ shape: 'oval', length: 300, seed: 1 });
  const corners = T.findCorners(points);
  assert.equal(corners.length, 2);
  for (const c of corners) {
    assert.equal(c.dir, 1, 'every shape turns left');
    assert.ok(c.length > 60 && c.length < 90, `length ${c.length}`);
    assert.ok(Math.abs(c.minRadius - 300 / (4 * Math.PI)) < 3, `radius ${c.minRadius}`);
  }
  // The start line is in the middle of a straight.
  const kappa = T.curvatures(points);
  assert.ok(T.maxCurvature(kappa, -10, 21) < 1e-3, 'the start is on a straight');
});

test('curvature is positive toward the left normal and negative on the other side', () => {
  const circle = (dir) =>
    Array.from({ length: 120 }, (_, i) => {
      const a = (dir * i * Math.PI * 2) / 120;
      return { x: 20 * Math.sin(a), z: 20 * Math.cos(a) };
    });
  // The oval turns left: the same circle walked the other way turns right.
  const left = T.buildCenterline({ shape: 'oval', length: 300, seed: 1 }).points;
  assert.ok(T.curvatureAt(left, 75) > 0);
  assert.ok(T.curvatureAt(circle(-1), 10) * T.curvatureAt(circle(1), 10) < 0);
  assert.ok(Math.abs(Math.abs(T.curvatureAt(circle(1), 10)) - 1 / 20) < 1e-3);
});

test('findCorners closes short gaps, drops short runs and wraps around the end of the loop', () => {
  for (const [shape, length, seed] of [
    ['bean', 300, 3],
    ['twisty', 450, 5],
    ['random', 600, 7],
  ]) {
    const { points } = T.buildCenterline({ shape, length, seed });
    const n = points.length;
    const corners = T.findCorners(points);
    assert.ok(corners.length >= 2, `${shape} has corners`);
    for (const c of corners) {
      assert.ok(c.length >= 10, `${shape} run ${c.length}`);
      assert.ok(c.from >= 0 && c.from < n);
      const apexOffset = (c.apex - c.from + n) % n;
      assert.ok(apexOffset < c.length, 'the apex lies inside the corner');
      assert.ok(c.minRadius <= 70 + 1e-6);
    }
    // No two corners overlap.
    const used = new Set();
    for (const c of corners) {
      for (let j = 0; j < c.length; j++) {
        const i = (c.from + j) % n;
        assert.ok(!used.has(i), `${shape}: sample ${i} in two corners`);
        used.add(i);
      }
    }
  }
});

test('a loop that turns all the way round is one corner', () => {
  const circle = Array.from({ length: 100 }, (_, i) => ({
    x: 14 * Math.sin((i * Math.PI * 2) / 100),
    z: 14 * Math.cos((i * Math.PI * 2) / 100),
  }));
  const corners = T.findCorners(circle);
  assert.equal(corners.length, 1);
  assert.equal(corners[0].length, 100);
});

test('taper ramps from 0 to 1 and back', () => {
  assert.equal(T.taper(0, 40, 8), 0);
  assert.equal(T.taper(40, 40, 8), 0);
  assert.equal(T.taper(20, 40, 8), 1);
  assert.ok(T.taper(4, 40, 8) > 0.4 && T.taper(4, 40, 8) < 0.6);
  assert.equal(T.taper(1, 4, 99), 0.5, 'a ramp longer than half the run is cut to the half');
});

test('stripArrays builds one up-facing quad per sample and wraps around the loop', () => {
  const { points } = T.buildCenterline({ shape: 'oval', length: 150, seed: 1 });
  const frames = points.map((_, i) => T.frameAt(points, i));
  const n = frames.length;
  const white = { r: 1, g: 1, b: 1 };
  const a = T.stripArrays(
    frames,
    n - 3,
    6,
    () => 1,
    () => 2,
    0.05,
    () => white,
  );
  assert.equal(a.positions.length, 6 * 4 * 3);
  assert.equal(a.indices.length, 6 * 6);
  assert.equal(a.colors.length, a.positions.length);
  assert.ok(a.normals.every((v, i) => (i % 3 === 1 ? v === 1 : v === 0)));
  // Every triangle faces up (counter-clockwise seen from above is +Y with this winding).
  for (let k = 0; k < a.indices.length; k += 3) {
    const [p, q, r] = [0, 1, 2].map((m) => {
      const i = a.indices[k + m] * 3;
      return { x: a.positions[i], z: a.positions[i + 2] };
    });
    const cross = (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
    assert.ok(cross < 0, 'winding faces up');
  }
  // The strip is `1..2` on the left normal of the first sample.
  const f = frames[n - 3];
  assert.ok(Math.abs(a.positions[0] - (f.x + f.nx)) < 1e-9);
  assert.ok(Math.abs(a.positions[3] - (f.x + 2 * f.nx)) < 1e-9);
});

test('a Batch merges primitives into one coloured geometry in the frame of its origin', () => {
  const b = new S.Batch();
  b.frame(10, 0, 5, Math.PI / 2); // local +Z points to world +X
  b.box(0, 0, 2, 1, 1, 1, '#ff0000');
  b.cyl(0, 0, 0, 0.5, 2, '#00ff00', 6);
  const geometry = b.build();
  assert.ok(geometry.attributes.color.count === geometry.attributes.position.count);
  const box = geometry.attributes.position;
  // The box centre is at local (0, 0.5, 2) -> world (12, 0.5, 5).
  let x = 0;
  for (let i = 0; i < 24; i++) x += box.getX(i) / 24;
  assert.ok(Math.abs(x - 12) < 1e-6, `box x ${x}`);
  assert.ok(b.triangles > 12);
  assert.equal(new S.Batch().build(), null);
});

test('a BatchSet cuts by map cell', () => {
  const set = new S.BatchSet(50);
  assert.equal(set.at(1, 1), set.at(40, 40));
  assert.notEqual(set.at(1, 1), set.at(60, 1));
  set.at(1, 1).box(0, 0, 0, 1, 1, 1, '#fff');
  set.at(60, 1).box(0, 0, 0, 1, 1, 1, '#fff');
  assert.equal(set.at(-60, -60).empty, true);
});

test('the builders only add geometry, are deterministic and stay near their frame', () => {
  const pal = S.makePalette('#6bbf59');
  const make = (seed) => {
    const rng = createRng(seed);
    const b = new S.Batch();
    b.frame(0, 0, 0, 0);
    S.grandstand(b, { length: 16, tiers: 4, pal, rng });
    S.startGantry(b, { half: 7.3, pal });
    S.flagPole(b, { color: pal.red });
    S.chevronSign(b, { dir: 1, pal });
    S.chevronSign(b, { dir: -1, pal });
    S.tyreStack(b, { pal, rng });
    S.barrierSegment(b, { len: 3, tone: 1, pal });
    S.trafficCone(b, { pal });
    S.lightTower(b, { pal });
    S.billboard(b, { pal, rng });
    S.marquee(b, { pal });
    return b;
  };
  const a = make(4);
  const b = make(4);
  assert.deepEqual(a.positions, b.positions, 'same seed, same dressing');
  assert.notDeepEqual(a.positions, make(5).positions);
  assert.ok(a.triangles > 2000 && a.triangles < 20000, `${a.triangles} triangles`);
  assert.ok(a.positions.every(Number.isFinite));
  assert.ok(a.normals.every(Number.isFinite));
  // Nothing sinks under the ground (a small tolerance for the roof tilt).
  for (let i = 1; i < a.positions.length; i += 3)
    assert.ok(a.positions[i] > -0.2, `y ${a.positions[i]}`);
});

test('the grandstand reports the circles of its front edge, one per 1.6 units', () => {
  const b = new S.Batch();
  const { circles, depth } = S.grandstand(b, {
    length: 16,
    tiers: 3,
    pal: S.makePalette('#336699'),
    rng: createRng(1),
  });
  assert.equal(circles.length, 10);
  for (const c of circles) assert.ok(Math.abs(c.lx) < 8 && c.r > 0.5);
  assert.ok(depth > 3 * 1.3);
});

test('the chevrons of a right corner are the mirror image of a left corner', () => {
  const pal = S.makePalette('#336699');
  const reds = (dir) => {
    const b = new S.Batch();
    b.frame(0, 0, 0, 0);
    S.chevronSign(b, { dir, pal });
    const out = [];
    for (let i = 0; i < b.colors.length; i += 3) {
      if (b.colors[i] > 0.6 && b.colors[i + 1] < 0.2) out.push(b.positions[i]);
    }
    return out;
  };
  const left = reds(1);
  const right = reds(-1);
  assert.ok(left.length > 0);
  assert.ok(Math.abs(Math.min(...left) + Math.max(...right)) < 1e-6);
  assert.ok(Math.abs(Math.max(...left) + Math.min(...right)) < 1e-6);
});

test('the palette follows the ground: the accent is across the colour wheel', () => {
  const green = S.makePalette('#40c040');
  const hsl = { h: 0, s: 0, l: 0 };
  green.accent.getHSL(hsl);
  assert.ok(Math.abs(hsl.h - 0.8333) < 0.03, `hue ${hsl.h}`);
  assert.equal(S.makePalette('#40c040').crowd.length, 8);
});
