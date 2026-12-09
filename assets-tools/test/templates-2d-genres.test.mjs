// GB-127: the genres added to each view. Their pure modules run in plain Node: the maze generator
// (maze-2d), the waves of the shooter (shooter-2d) and the track and kart physics of the side race
// (race-2d). The maze and the shooter are copies of topdown-2d (each template is self-contained,
// contract B.1): the modules they share with it must stay identical to the byte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const src = (template, file) => path.join(REPO_ROOT, 'templates', template, 'game/src', file);
const read = (template, file) => fs.readFileSync(src(template, file), 'utf8');

// ---- Shared copies

const TOPDOWN_SHARED = [
  'random.js',
  'draw.js',
  'palette.js',
  'map-textures.js',
  'textures.js',
  'assets.js',
  'input.js',
  'touch.js',
  'context.js',
];
for (const template of ['maze-2d', 'shooter-2d'])
  for (const file of TOPDOWN_SHARED)
    test(`${file} is the same in topdown-2d and ${template}`, () => {
      assert.equal(read(template, file), read('topdown-2d', file), `copy ${file} to both`);
    });

test('the shooter plays on the very maps of the top-down adventure (level.js)', () => {
  assert.equal(read('shooter-2d', 'level.js'), read('topdown-2d', 'level.js'));
});

test('the maze and the shooter share their path finding (paths.js)', () => {
  assert.equal(read('shooter-2d', 'paths.js'), read('maze-2d', 'paths.js'));
});

for (const file of ['random.js', 'assets.js', 'input.js', 'touch.js', 'palette.js', 'draw.js'])
  test(`${file} is the same in platformer-2d / topdown-2d and race-2d`, () => {
    const origin = file === 'random.js' ? 'topdown-2d' : 'platformer-2d';
    assert.equal(read('race-2d', file), read(origin, file));
  });

test('the new templates declare the slots their themes fill', () => {
  const slots = (template) =>
    JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'templates', template, 'template.json'), 'utf8'),
    ).assetSlots.map((s) => s.key);
  assert.deepEqual(slots('maze-2d'), slots('topdown-2d'));
  assert.deepEqual(slots('shooter-2d'), slots('topdown-2d'));
  assert.deepEqual(slots('race-2d'), slots('platformer-2d'));
});

// ---- Maze

const maze = await import(src('maze-2d', 'level.js'));
const { TILE } = await import(src('maze-2d', 'context.js'));
const MAZE = {
  levelSeed: 3,
  mazeSize: 9,
  corridorWidth: 1,
  loops: 20,
  collectCoins: true,
  gemCount: 8,
  enemies: true,
  enemyCount: 4,
};
const tileOf = (L, p) => ({
  c: Math.floor(p.x / TILE),
  r: Math.floor(p.y / TILE),
});

test('the maze knows the map shapes of the top-down adventure', async () => {
  const topdown = await import(src('topdown-2d', 'level.js'));
  assert.deepEqual([...maze.MAP_LAYOUTS], [...topdown.MAP_LAYOUTS]);
  for (const layout of maze.MAP_LAYOUTS) assert.ok(maze.WALL_TERRAIN[layout], layout);
  assert.equal(maze.mapLayoutOf({ mapLayout: 'nope' }), 'meadow');
});

for (const corridorWidth of [1, 2, 3])
  test(`maze (corridors of ${corridorWidth}): every cell, gem and monster can be reached`, () => {
    for (const levelSeed of [1, 3, 17, 42, 99])
      for (const mazeSize of [4, 9, 20]) {
        const s = { ...MAZE, levelSeed, mazeSize, corridorWidth };
        const where = `seed ${levelSeed} size ${mazeSize}`;
        const L = maze.buildLevel(s);
        const dims = maze.mazeDimensions(s);
        assert.equal(L.cols, dims.cols, where);
        assert.equal(L.rows, dims.rows, where);
        const spawn = tileOf(L, L.spawn);
        const dist = maze.distanceField(L.blocked, spawn.c, spawn.r);
        const exit = tileOf(L, L.exit);
        assert.ok(dist[exit.r][exit.c] > 0, `${where}: exit reachable`);
        // pathLength counts from corner tile to corner tile of the cells; the hero stands at the
        // centre of the wider corridors, a tile or so away.
        assert.ok(
          Math.abs(dist[exit.r][exit.c] - L.pathLength) <= 2 * corridorWidth,
          `${where}: pathLength is the real path (${dist[exit.r][exit.c]} / ${L.pathLength})`,
        );
        // The exit is the farthest cell of the maze from the spawn.
        for (let cy = 0; cy < L.cellsY; cy++)
          for (let cx = 0; cx < L.cellsX; cx++) {
            const c = 1 + cx * dims.step;
            const r = 1 + cy * dims.step;
            assert.ok(dist[r][c] >= 0, `${where}: cell ${cx},${cy} reachable`);
            assert.ok(dist[r][c] <= L.pathLength + corridorWidth * 2, `${where}: exit farthest`);
          }
        for (const p of [...L.gems, ...L.enemies]) {
          const t = tileOf(L, p);
          assert.ok(dist[t.r][t.c] > 0, `${where}: item at ${t.c},${t.r} reachable`);
        }
        assert.equal(L.gems.length, Math.min(8, L.cellsX * L.cellsY - 2), `${where}: gems`);
        // The outer ring is wall.
        for (let c = 0; c < L.cols; c++) assert.ok(L.blocked[0][c] && L.blocked[L.rows - 1][c]);
      }
  });

test('the same seed gives the same maze; another seed another one', () => {
  assert.deepEqual(maze.buildLevel(MAZE), maze.buildLevel(MAZE));
  assert.notDeepEqual(
    maze.buildLevel(MAZE).blocked,
    maze.buildLevel({ ...MAZE, levelSeed: 4 }).blocked,
  );
});

test('loops open the dead ends of a perfect maze', () => {
  const free = (L) => L.blocked.flat().filter((b) => !b).length;
  const perfect = maze.buildLevel({ ...MAZE, loops: 0, mazeSize: 14 });
  const open = maze.buildLevel({ ...MAZE, loops: 100, mazeSize: 14 });
  // A perfect maze of n cells has n - 1 openings between cells; loops add more.
  const cells = perfect.cellsX * perfect.cellsY;
  assert.equal(free(perfect), cells + (cells - 1));
  assert.ok(free(open) > free(perfect), 'more openings with loops');
});

test('the walls follow the theme', () => {
  for (const [layout, wall] of Object.entries(maze.WALL_TERRAIN)) {
    const L = maze.buildLevel({ ...MAZE, mapLayout: layout });
    assert.equal(L.wallKind, wall, layout);
    assert.ok(L.terrain.flat().includes(wall), `${layout}: ${wall} tiles`);
  }
  const streets = maze.buildLevel({ ...MAZE, mapLayout: 'streets' });
  assert.ok(streets.terrain.flat().includes('road'), 'streets: corridors are roads');
});

test('monsters wait far from the spawn', () => {
  for (const levelSeed of [1, 2, 3, 4, 5]) {
    const L = maze.buildLevel({ ...MAZE, levelSeed, mazeSize: 12 });
    const spawn = tileOf(L, L.spawn);
    const dist = maze.distanceField(L.blocked, spawn.c, spawn.r);
    for (const e of L.enemies) {
      const t = tileOf(L, e);
      assert.ok(dist[t.r][t.c] >= 6, `seed ${levelSeed}: monster ${dist[t.r][t.c]} tiles away`);
    }
  }
});

// ---- Paths and waves (shooter)

const paths = await import(src('shooter-2d', 'paths.js'));
const waves = await import(src('shooter-2d', 'waves.js'));
const grid = (rows) => rows.map((row) => [...row].map((ch) => ch === '#'));

test('stepToward walks down the distance field to the target', () => {
  const blocked = grid(['#######', '#.....#', '#.###.#', '#.....#', '#######']);
  const dist = paths.distanceField(blocked, 1, 1);
  let at = { c: 5, r: 3 };
  for (let i = 0; i < 10 && (at.c !== 1 || at.r !== 1); i++) {
    const next = paths.stepToward(dist, blocked, at.c, at.r);
    assert.ok(next, 'a step');
    assert.ok(!blocked[next.r][next.c], 'never into a wall');
    at = { c: next.c, r: next.r };
  }
  assert.deepEqual(at, { c: 1, r: 1 });
  assert.equal(dist[2][2], -1, 'walls have no distance');
});

test('each wave brings a quarter more monsters', () => {
  assert.equal(waves.waveSize(4, 1), 4);
  assert.equal(waves.waveSize(4, 2), 5);
  assert.equal(waves.waveSize(4, 3), 6);
  assert.equal(waves.waveSize(0, 1), 1, 'at least one monster');
});

test('monsters appear on reachable tiles, away from the hero', () => {
  const blocked = grid([
    '############',
    '#..........#',
    '#..........#',
    '#....#######',
    '#....#.....#',
    '############',
  ]);
  let seed = 1;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tiles = waves.pickSpawnTiles(blocked, { c: 1, r: 1 }, 5, rand, 5);
  assert.equal(tiles.length, 5);
  const dist = paths.distanceField(blocked, 1, 1);
  for (const t of tiles) {
    assert.ok(dist[t.r][t.c] >= 5, `far enough (${dist[t.r][t.c]})`);
    assert.ok(t.c < 6 || t.r < 3, 'never in the walled-in room');
  }
});

// ---- Side race

const { buildTrack, BASE_Y } = await import(src('race-2d', 'track.js'));
const car = await import(src('race-2d', 'car.js'));
const RACE = {
  trackSeed: 3,
  trackLength: 60,
  hilliness: 50,
  rampCount: 4,
  rampHeight: 60,
  obstacleCount: 5,
  boostCount: 3,
  collectCoins: true,
  coinCount: 30,
};
const PHYSICS = { topSpeed: 440, acceleration: 400, gravity: 1300, jumpPower: 480 };
const SIZE = { cone: [24, 30], crate: [28, 28], tyres: [30, 28] };

/** Drives a kart to the finish line (at most 120 s); `driver` gives the pedals. */
function drive(T, driver) {
  const k = car.createCar(T, T.startX);
  const hit = new Set();
  let t = 0;
  let takeoffs = 0;
  while (k.x < T.finishX && t < 120) {
    const left = T.obstacles.filter((o) => !hit.has(o));
    if (car.stepCar(k, driver(k, left), T, PHYSICS, 1 / 60) === 'takeoff') takeoffs++;
    for (const o of left) {
      const [w, h] = SIZE[o.kind];
      if (car.hitsObstacle(k, o.x, w, h, T)) {
        hit.add(o);
        k.vx *= 0.3;
        k.stun = 0.5;
      }
    }
    t += 1 / 60;
  }
  return { time: t, crashes: hit.size, takeoffs, finished: k.x >= T.finishX };
}

test('the track is the same for the same seed and fits its parameters', () => {
  const T = buildTrack(RACE);
  assert.deepEqual(buildTrack(RACE).obstacles, T.obstacles);
  assert.equal(T.length, 6000);
  assert.equal(T.ramps.length, 4);
  assert.equal(T.obstacles.length, 5);
  assert.equal(T.boosts.length, 3);
  assert.equal(T.coins.length, 30);
  assert.ok(T.finishX > T.startX + 4000);
  const flat = buildTrack({ ...RACE, hilliness: 0, rampCount: 0 });
  for (let x = 0; x < flat.length; x += 50) assert.equal(flat.groundAt(x), BASE_Y);
});

test('obstacles stand on free ground: never on a ramp nor where karts land', () => {
  for (const trackSeed of [1, 2, 3, 7, 11, 42]) {
    const T = buildTrack({ ...RACE, trackSeed, obstacleCount: 20 });
    for (const o of T.obstacles) {
      for (const r of T.ramps) {
        assert.ok(o.x < r.x0 - 60 || o.x > r.x2 + 420, `seed ${trackSeed}: obstacle ${o.x}`);
      }
      assert.ok(o.x > T.startX + 300 && o.x < T.finishX, 'not at the start or finish');
    }
    for (let i = 1; i < T.obstacles.length; i++)
      assert.ok(T.obstacles[i].x - T.obstacles[i - 1].x >= 400, 'room to land between two');
  }
});

test('a kart flies off the ramps; without jumping it crashes into the obstacles', () => {
  const T = buildTrack(RACE);
  const run = drive(T, () => ({ gas: 1, brake: 0, jump: false }));
  assert.ok(run.finished, 'it reaches the finish line');
  assert.ok(run.takeoffs >= T.ramps.length, `it flies (${run.takeoffs} take-offs)`);
  assert.equal(run.crashes, T.obstacles.length, 'every obstacle is hit');
});

test('the rival driver hops over the obstacles and finishes in time', () => {
  for (const trackSeed of [1, 3, 7, 42]) {
    const T = buildTrack({ ...RACE, trackSeed });
    const run = drive(T, (k, left) => car.rivalPedals(k, left, 1));
    assert.ok(run.finished, `seed ${trackSeed}: finished`);
    assert.ok(run.crashes <= 2, `seed ${trackSeed}: ${run.crashes} crashes`);
    assert.ok(run.time < 30, `seed ${trackSeed}: ${run.time.toFixed(1)} s`);
  }
});
