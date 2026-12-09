// GB-118: the generated circuit and the race rules. Pure maths, tested in plain Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const src = (file) => path.join(REPO_ROOT, 'templates/race-3d/game/src', file);
const T = await import(src('track.js'));
const { createRace } = await import(src('race.js'));

/** Do segments p1-p2 and p3-p4 cross? (proper crossing only) */
function cross(p1, p2, p3, p4) {
  const d = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  const d1 = d(p3, p4, p1);
  const d2 = d(p3, p4, p2);
  const d3 = d(p1, p2, p3);
  const d4 = d(p1, p2, p4);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** Coarse O(n^2) self-intersection test on a track resampled every ~6 samples. */
function selfIntersects(points) {
  const coarse = points.filter((_, i) => i % 6 === 0);
  const n = coarse.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // neighbours through the closing segment
      if (cross(coarse[i], coarse[(i + 1) % n], coarse[j], coarse[(j + 1) % n])) return true;
    }
  }
  return false;
}

test('every shape, length and seed gives a closed, clean, wide-enough loop', () => {
  const seeds = [1, 2, 3, 7, 13, 21, 34, 55, 89, 99];
  for (const shape of T.TRACK_SHAPES) {
    for (const length of [150, 300, 600]) {
      for (const seed of seeds) {
        const label = `${shape} ${length} #${seed}`;
        const { points, length: len } = T.buildCenterline({ shape, length, seed });
        assert.ok(Math.abs(len - length) <= length * 0.02, `${label} length ${len}`);
        assert.equal(points.length, len, label);
        // Closed: the step from the last sample back to the first is like the others.
        const step = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
        const closing = step(points[points.length - 1], points[0]);
        assert.ok(closing < 2 && closing > 0.3, `${label} closing step ${closing}`);
        assert.ok(!selfIntersects(points), `${label} crosses itself`);
        assert.ok(T.minCurveRadius(points) >= T.MIN_CURVE_RADIUS - 1e-6, `${label} bend too tight`);
        assert.ok(T.minSeparation(points) >= T.MIN_GAP, `${label} two parts too close`);
      }
    }
  }
});

test('the same seed gives the same track, another seed another one (random shape)', () => {
  const a = T.buildCenterline({ shape: 'random', length: 300, seed: 5 });
  const b = T.buildCenterline({ shape: 'random', length: 300, seed: 5 });
  const c = T.buildCenterline({ shape: 'random', length: 300, seed: 6 });
  assert.deepEqual(a.points, b.points);
  assert.notDeepEqual(a.points, c.points);
});

test('the oval is a stadium: it starts in the middle of a straight and turns left', () => {
  const { points } = T.buildCenterline({ shape: 'oval', length: 300, seed: 1 });
  const pose = T.startPose(points);
  const f = T.frameAt(points, 0);
  assert.ok(Math.abs(pose.x - f.x) < 1e-9 && Math.abs(pose.z - f.z) < 1e-9);
  // yaw 0 looks toward +Z: the heading is the tangent.
  assert.ok(Math.abs(Math.sin(pose.yaw) - f.tx) < 1e-9);
  assert.ok(Math.abs(Math.cos(pose.yaw) - f.tz) < 1e-9);
  // Straight there, bending later; the yaw grows along the track (left turns).
  const yawAt = (i) => Math.atan2(T.frameAt(points, i).tx, T.frameAt(points, i).tz);
  assert.ok(Math.abs(yawAt(10) - yawAt(0)) < 0.01, 'straight at the start line');
  const unwrap = (a, b) => ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  assert.ok(unwrap(yawAt(100), yawAt(150)) > 0.1, 'turning left in the first bend');
  // The left normal points to the inside of the first bend.
  assert.ok(Math.abs(f.nx * f.tx + f.nz * f.tz) < 1e-9);
});

test('nearest finds the closest sample, with and without a hint', () => {
  const { points } = T.buildCenterline({ shape: 'twisty', length: 300, seed: 7 });
  const n = points.length;
  for (const i of [0, 40, 150, n - 1]) {
    const p = points[i];
    assert.equal(T.nearest(points, p.x + 0.2, p.z - 0.2).index, i);
    assert.equal(T.nearest(points, p.x, p.z, i).index, i);
    assert.equal(T.nearest(points, p.x, p.z, (i + 5) % n).index, i);
  }
  // A wrong hint far away: the car was moved, the whole track is searched.
  const target = points[200];
  assert.equal(T.nearest(points, target.x, target.z, 10, 10).index, 200);
  const hit = T.nearest(points, target.x + 3, target.z, 200);
  assert.ok(hit.dist <= 3.01 && hit.dist > 0);
});

/** Drive samples a..b (inclusive, wrapping) one by one through the race. */
function drive(race, from, to, dt = 0.1) {
  const n = race.n;
  const events = [];
  let i = from;
  for (;;) {
    events.push(race.update(i % n, dt));
    if (i === to) break;
    i++;
  }
  return events;
}

test('a full lap forward counts one lap, checkpoints are passed in order', () => {
  const race = createRace({ samples: 300, checkpoints: 8, laps: 3 });
  race.relocate(0);
  const events = drive(race, 0, 301);
  const checkpoints = events.map((e) => e.checkpoint).filter(Boolean);
  assert.deepEqual(checkpoints, [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(race.lapsDone, 1);
  assert.equal(race.lap, 2);
  assert.equal(race.lapTimes.length, 1);
  assert.ok(race.bestLap > 0);
  assert.equal(events.filter((e) => e.lap).length, 1);
});

test('backing over the line, or driving backwards, counts nothing', () => {
  const race = createRace({ samples: 300, checkpoints: 8, laps: 3 });
  race.relocate(0);
  // Back over the line, then forward again over it: not a lap.
  for (let i = 0; i > -10; i--) race.update(((i % 300) + 300) % 300, 0.1);
  for (let i = -10; i <= 5; i++) race.update(((i % 300) + 300) % 300, 0.1);
  assert.equal(race.lapsDone, 0);
  assert.equal(race.nextCheckpoint, 1);
  assert.ok(race.s < 20);
});

test('a shortcut that skips checkpoints does not count a lap at the line', () => {
  const race = createRace({ samples: 300, checkpoints: 8, laps: 3 });
  race.relocate(0);
  drive(race, 0, 20);
  // Jump half way round (a shortcut): no credit for the skipped distance.
  const events = drive(race, 170, 299 + 5);
  assert.equal(race.lapsDone, 0);
  assert.ok(!events.some((e) => e.lap));
  assert.ok(race.nextCheckpoint < 8);
});

test('the index wraps over the closing of the loop', () => {
  const race = createRace({ samples: 300, checkpoints: 4, laps: 2 });
  race.relocate(0);
  drive(race, 0, 299);
  drive(race, 0, 3); // crosses 299 -> 0
  assert.equal(race.lapsDone, 1);
  assert.ok(race.s < 10 && race.s >= 0);
});

test('the race ends after the asked laps, with the lap times and the best one', () => {
  const race = createRace({ samples: 200, checkpoints: 4, laps: 3 });
  race.relocate(0);
  let finished = 0;
  let total = 0;
  // Three laps of different speed: dt per sample 0.2, 0.1, 0.15.
  for (const dt of [0.2, 0.1, 0.15]) {
    for (let i = 1; i <= 200; i++) {
      const e = race.update(i % 200, dt);
      total += dt;
      if (e.finished) finished++;
    }
  }
  assert.equal(finished, 1);
  assert.equal(race.finished, true);
  assert.equal(race.lapsDone, 3);
  assert.equal(race.lapTimes.length, 3);
  assert.ok(Math.abs(race.bestLap - 20) < 1e-6, `best ${race.bestLap}`);
  assert.ok(Math.abs(race.totalTime - total) < 1e-6);
  // Nothing happens after the end.
  assert.deepEqual(race.update(5, 1), {});
});

test('going the wrong way for two seconds raises the warning, going on clears it', () => {
  const race = createRace({ samples: 300, checkpoints: 8, laps: 3 });
  race.relocate(100);
  let warned = 0;
  for (let i = 100; i > 60; i--) {
    if (race.update(i, 0.1).wrongWay) warned++;
  }
  assert.equal(warned, 1);
  assert.equal(race.wrongWay, true);
  race.update(62, 0.1);
  assert.equal(race.wrongWay, false);
});

test('after a jump, progress resumes from the old position (documented penalty, no exploit)', () => {
  const race = createRace({ samples: 300, checkpoints: 8, laps: 3 });
  race.relocate(0);
  for (let i = 0; i <= 10; i++) race.update(i, 0.1);
  const before = race.s;
  race.update(150, 0.1); // jump over half the track: no credit
  assert.equal(race.s, before);
  for (let i = 151; i <= 160; i++) race.update(i, 0.1); // driving on only counts the real steps
  assert.equal(race.s, before + 10);
  assert.equal(race.lapsDone, 0);
});
