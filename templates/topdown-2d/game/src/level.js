// Procedural map generator. Pure data (no Phaser): same seed + parameters -> same map.
// Steps: border ring -> ponds -> trees and rocks -> flood fill from the spawn point -> place the
// exit, gems and enemies ONLY on tiles the hero can really reach (so the map can never be stuck).
import { rng } from './draw.js';
import { TILE } from './context.js';

const SPAWN_CLEAR = 3; // tiles kept free around the spawn point

/** Build the map description from the live settings. */
export function buildLevel(s) {
  const rand = rng(Math.round(s.levelSeed) * 104729 + 7);
  const cols = Math.round(s.worldSize);
  const rows = Math.round(s.worldSize * 0.75);
  const blocked = Array.from({ length: rows }, () => new Array(cols).fill(false));
  const spawn = { c: 2, r: 2 };

  const free = (c, r) => c >= 1 && r >= 1 && c < cols - 1 && r < rows - 1 && !blocked[r][c];
  const nearSpawn = (c, r, pad = 0) =>
    Math.abs(c - spawn.c) <= SPAWN_CLEAR + pad && Math.abs(r - spawn.r) <= SPAWN_CLEAR + pad;

  // Border ring (drawn as bushes, no physics: the world bounds stop the hero).
  for (let c = 0; c < cols; c++) blocked[0][c] = blocked[rows - 1][c] = true;
  for (let r = 0; r < rows; r++) blocked[r][0] = blocked[r][cols - 1] = true;

  // Ponds: rectangles of water.
  const ponds = [];
  for (let i = 0, tries = 0; i < Math.round(s.pondCount) && tries < 60; tries++) {
    const w = rand.int(3, 6);
    const h = rand.int(2, 4);
    const c = rand.int(2, cols - w - 3);
    const r = rand.int(2, rows - h - 3);
    let ok = !nearSpawn(c + w / 2, r + h / 2, Math.ceil(Math.max(w, h) / 2));
    for (let rr = r - 1; rr <= r + h && ok; rr++)
      for (let cc = c - 1; cc <= c + w && ok; cc++) if (blocked[rr]?.[cc]) ok = false;
    if (!ok) continue;
    for (let rr = r; rr < r + h; rr++) for (let cc = c; cc < c + w; cc++) blocked[rr][cc] = true;
    ponds.push({ c, r, w, h });
    i++;
  }

  // Trees and rocks.
  const props = [];
  for (
    let i = 0, tries = 0;
    i < Math.round(s.obstacleCount) && tries < s.obstacleCount * 6;
    tries++
  ) {
    const c = rand.int(1, cols - 2);
    const r = rand.int(1, rows - 2);
    if (!free(c, r) || nearSpawn(c, r)) continue;
    blocked[r][c] = true;
    props.push({ kind: rand() < 0.7 ? 'tree' : 'rock', c, r });
    i++;
  }

  // Flood fill from the spawn: distance (in tiles) of every reachable tile.
  const dist = Array.from({ length: rows }, () => new Array(cols).fill(-1));
  const queue = [[spawn.c, spawn.r]];
  dist[spawn.r][spawn.c] = 0;
  const reachable = [];
  while (queue.length) {
    const [c, r] = queue.shift();
    reachable.push({ c, r, d: dist[r][c] });
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows || blocked[nr][nc] || dist[nr][nc] >= 0)
        continue;
      dist[nr][nc] = dist[r][c] + 1;
      queue.push([nc, nr]);
    }
  }

  // Exit = the reachable tile farthest from the spawn.
  const exit = reachable.reduce((best, tile) => (tile.d > best.d ? tile : best), reachable[0]);
  const used = new Set([`${exit.c},${exit.r}`, `${spawn.c},${spawn.r}`]);
  const take = (minDist, count) => {
    const picks = [];
    const pool = rand.shuffle(
      reachable.filter((tile) => tile.d >= minDist && !used.has(`${tile.c},${tile.r}`)),
    );
    for (const tile of pool) {
      if (picks.length >= count) break;
      used.add(`${tile.c},${tile.r}`);
      picks.push(tile);
    }
    return picks;
  };
  const centre = (tile) => ({ x: tile.c * TILE + TILE / 2, y: tile.r * TILE + TILE / 2 });

  const gems = s.collectCoins ? take(4, Math.round(s.gemCount)).map(centre) : [];
  const enemies = s.enemies ? take(9, Math.round(s.enemyCount)).map(centre) : [];

  // Decorations (flowers) on free tiles: purely visual.
  const decor = [];
  for (let i = 0; i < cols * rows * 0.12; i++) {
    const c = rand.int(1, cols - 2);
    const r = rand.int(1, rows - 2);
    if (!blocked[r][c])
      decor.push({
        x: c * TILE + rand.int(4, TILE - 4),
        y: r * TILE + rand.int(4, TILE - 4),
        kind: rand.int(0, 2),
      });
  }

  return {
    cols,
    rows,
    width: cols * TILE,
    height: rows * TILE,
    blocked,
    ponds,
    props,
    gems,
    enemies,
    decor,
    spawn: centre(spawn),
    exit: centre(exit),
  };
}
