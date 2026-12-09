// GB-145: the map of the top-down game takes the shape of its theme (mapLayout), and every map
// stays playable: the exit, the gems and the enemies are on tiles the hero can reach.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const GAME = path.join(REPO_ROOT, 'templates/topdown-2d/game');
const { buildLevel, mapLayoutOf, MAP_LAYOUTS } = await import(path.join(GAME, 'src/level.js'));
const { TILE } = await import(path.join(GAME, 'src/context.js'));

const BASE = {
  levelSeed: 3,
  worldSize: 36,
  pondCount: 3,
  obstacleCount: 70,
  collectCoins: true,
  gemCount: 12,
  enemies: true,
  enemyCount: 7,
};
const cell = (p) => ({ c: (p.x - TILE / 2) / TILE, r: (p.y - TILE / 2) / TILE });

/** Tiles reachable from the spawn (4-neighbour flood fill over the `blocked` grid). */
function reachable(L) {
  const seen = new Set();
  const start = cell(L.spawn);
  const queue = [start];
  seen.add(`${start.c},${start.r}`);
  while (queue.length) {
    const { c, r } = queue.shift();
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= L.cols || nr >= L.rows || L.blocked[nr][nc]) continue;
      if (seen.has(`${nc},${nr}`)) continue;
      seen.add(`${nc},${nr}`);
      queue.push({ c: nc, r: nr });
    }
  }
  return seen;
}

test('the game knows the same map shapes as packages/shared (THEME_MAPS_2D)', async () => {
  const shared = await import(path.join(REPO_ROOT, 'packages/shared/src/theme-worlds.ts'));
  assert.deepEqual([...MAP_LAYOUTS], [...shared.MAP_LAYOUTS_2D]);
  const config = JSON.parse(fs.readFileSync(path.join(GAME, 'game.config.json'), 'utf8'));
  const param = config.params.find((p) => p.key === 'mapLayout');
  assert.deepEqual(
    param.options.map((o) => o.value),
    [...MAP_LAYOUTS],
  );
  assert.equal(param.default, 'meadow');
});

test('an old game without mapLayout keeps the meadow', () => {
  assert.equal(mapLayoutOf({}), 'meadow');
  assert.equal(mapLayoutOf({ mapLayout: 'nope' }), 'meadow');
  assert.equal(buildLevel(BASE).layout, 'meadow');
  assert.deepEqual(buildLevel(BASE), buildLevel({ ...BASE, mapLayout: 'meadow' }));
});

for (const layout of MAP_LAYOUTS) {
  test(`${layout}: the exit, gems and enemies can be reached, whatever the seed and size`, () => {
    for (const levelSeed of [1, 3, 17, 42, 99]) {
      for (const worldSize of [24, 36, 60]) {
        const L = buildLevel({ ...BASE, levelSeed, worldSize, mapLayout: layout });
        const where = `${layout} seed ${levelSeed} size ${worldSize}`;
        const ok = reachable(L);
        const exit = cell(L.exit);
        assert.ok(ok.has(`${exit.c},${exit.r}`), `${where}: exit reachable`);
        assert.notDeepEqual(exit, cell(L.spawn), `${where}: exit is not the spawn`);
        assert.ok(ok.size > 60, `${where}: a real map to explore (${ok.size} tiles)`);
        for (const p of [...L.gems, ...L.enemies]) {
          const { c, r } = cell(p);
          assert.ok(ok.has(`${c},${r}`), `${where}: gem / enemy at ${c},${r} reachable`);
        }
        assert.equal(L.gems.length, 12, `${where}: every gem placed`);
      }
    }
  });
}

test('trees and ponds only in the meadow (and an oasis in the dunes)', () => {
  for (const layout of MAP_LAYOUTS) {
    const L = buildLevel({ ...BASE, mapLayout: layout });
    const trees = L.props.filter((p) => p.kind === 'tree').length;
    if (layout === 'meadow') {
      assert.ok(trees > 10, 'a meadow has trees');
      assert.equal(L.border, 'tree');
      assert.equal(L.ponds.length, 3);
    } else {
      assert.equal(trees, 0, `${layout} has no tree`);
      assert.notEqual(L.border, 'tree', `${layout} is not ringed by bushes`);
      assert.ok(L.ponds.length <= (layout === 'dunes' ? 2 : 0), `${layout} ponds`);
    }
  }
});

test('each shape looks like its theme', () => {
  const count = (L, kind) => L.terrain.flat().filter((t) => t === kind).length;
  const streets = buildLevel({ ...BASE, mapLayout: 'streets' });
  assert.ok(streets.blocks.filter((b) => b.kind === 'building').length >= 4, 'buildings');
  assert.ok(count(streets, 'road') > 100, 'roads');
  assert.ok(
    streets.props.every((p) => streets.terrain[p.r][p.c] === 'ground'),
    'not on roads',
  );

  const space = buildLevel({ ...BASE, mapLayout: 'space' });
  assert.ok(
    space.blocks.some((b) => b.kind === 'station'),
    'a space station',
  );
  assert.ok(space.props.filter((p) => p.kind === 'asteroid').length > 20, 'asteroids');
  assert.equal(space.border, 'asteroid');

  const islands = buildLevel({ ...BASE, mapLayout: 'islands' });
  assert.ok(count(islands, 'water') > count(islands, 'ground'), 'more sea than land');
  assert.ok(count(islands, 'deck') > 0, 'pontoons');
  assert.ok(islands.solid.length > 0, 'the sea is solid');

  const rooms = buildLevel({ ...BASE, mapLayout: 'rooms' });
  assert.ok(count(rooms, 'wall') > count(rooms, 'ground') / 2, 'walls');
  assert.ok(rooms.solid.length > 0, 'walls are solid');

  const dunes = buildLevel({ ...BASE, mapLayout: 'dunes' });
  assert.ok(dunes.dunes.length > 10, 'dune ridges');
  assert.ok(
    dunes.props.some((p) => p.kind === 'cactus'),
    'cacti',
  );
  assert.ok(
    dunes.props.some((p) => p.kind === 'palm'),
    'palm trees around the oasis',
  );
});

test('the solid runs cover exactly the solid terrain inside the edge', () => {
  for (const layout of ['islands', 'rooms']) {
    const L = buildLevel({ ...BASE, mapLayout: layout });
    const covered = new Set();
    for (const run of L.solid)
      for (let c = run.c; c < run.c + run.w; c++) covered.add(`${c},${run.r}`);
    for (let r = 1; r < L.rows - 1; r++)
      for (let c = 1; c < L.cols - 1; c++) {
        const solid = ['water', 'wall', 'roof'].includes(L.terrain[r][c]);
        assert.equal(covered.has(`${c},${r}`), solid, `${layout} ${c},${r}`);
      }
  }
});
