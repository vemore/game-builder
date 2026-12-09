// Procedural maze generator. Pure data (no Phaser): same seed + parameters -> same maze.
// A grid of `mazeSize` cells across, each `corridorWidth` tiles wide, separated by walls one tile
// thick, carved by a randomised depth-first search (a "perfect" maze: one single way between two
// cells). `loops` then opens a share of the dead ends, so there is more than one way round the
// monsters. The exit is the cell farthest from the spawn; gems and monsters only stand on tiles the
// hero can reach.
//
// The theme picks how the walls look (`mapLayout`, the map shape of the top-down games, GB-145):
//   meadow   hedges            streets  buildings (roofs) with roads between them
//   dunes    sandstone walls   space    station panels
//   islands  water channels    rooms    dungeon walls        open   plain walls
import { rng } from './random.js';
import { TILE } from './context.js';
import { distanceField } from './paths.js';

export { distanceField, openNeighbours } from './paths.js';

export const MAP_LAYOUTS = ['meadow', 'streets', 'dunes', 'space', 'islands', 'rooms', 'open'];

/** Terrain of the walls of each layout (drawn by the scene, see WALL_TEXTURES in GameScene.js). */
export const WALL_TERRAIN = {
  meadow: 'hedge',
  streets: 'roof',
  dunes: 'wall',
  space: 'station',
  islands: 'water',
  rooms: 'wall',
  open: 'wall',
};

/** Map layout of the settings (`meadow` for an unknown value). */
export function mapLayoutOf(s) {
  return MAP_LAYOUTS.includes(s.mapLayout) ? s.mapLayout : 'meadow';
}

const clampInt = (v, min, max, fallback) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** Size of the maze in cells and tiles for the settings. */
export function mazeDimensions(s) {
  const cellsX = clampInt(s.mazeSize, 4, 30, 10);
  const cellsY = Math.max(3, Math.round(cellsX * 0.7));
  const corridor = clampInt(s.corridorWidth, 1, 3, 1);
  const step = corridor + 1; // one corridor plus one wall
  return { cellsX, cellsY, corridor, step, cols: cellsX * step + 1, rows: cellsY * step + 1 };
}

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** Build the maze description from the live settings. */
export function buildLevel(s) {
  const rand = rng(Math.round(s.levelSeed) * 104729 + 11);
  const layout = mapLayoutOf(s);
  const { cellsX, cellsY, corridor, step, cols, rows } = mazeDimensions(s);
  const wallKind = WALL_TERRAIN[layout];
  const floorKind = layout === 'streets' ? 'road' : 'ground';
  const blocked = Array.from({ length: rows }, () => new Array(cols).fill(true));
  const terrain = Array.from({ length: rows }, () => new Array(cols).fill(wallKind));

  // Top-left tile of a cell, and carving a rectangle of floor.
  const at = (cx, cy) => ({ c: 1 + cx * step, r: 1 + cy * step });
  const open = (c, r, w, h) => {
    for (let rr = r; rr < r + h; rr++)
      for (let cc = c; cc < c + w; cc++) {
        blocked[rr][cc] = false;
        terrain[rr][cc] = floorKind;
      }
  };
  for (let cy = 0; cy < cellsY; cy++)
    for (let cx = 0; cx < cellsX; cx++) {
      const { c, r } = at(cx, cy);
      open(c, r, corridor, corridor);
    }
  /** Remove the wall between two neighbouring cells. */
  const join = (ax, ay, bx, by) => {
    const a = at(ax, ay);
    if (bx > ax) open(a.c + corridor, a.r, 1, corridor);
    else if (bx < ax) open(a.c - 1, a.r, 1, corridor);
    else if (by > ay) open(a.c, a.r + corridor, corridor, 1);
    else open(a.c, a.r - 1, corridor, 1);
  };

  // Randomised depth-first search from the spawn cell (iterative: big mazes never overflow).
  const visited = Array.from({ length: cellsY }, () => new Array(cellsX).fill(false));
  const links = Array.from({ length: cellsY }, () => Array.from({ length: cellsX }, () => 0));
  const stack = [[0, 0]];
  visited[0][0] = true;
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const next = rand
      .shuffle(DIRS.map(([dx, dy]) => [cx + dx, cy + dy]))
      .find(([nx, ny]) => nx >= 0 && ny >= 0 && nx < cellsX && ny < cellsY && !visited[ny][nx]);
    if (!next) {
      stack.pop();
      continue;
    }
    const [nx, ny] = next;
    join(cx, cy, nx, ny);
    links[cy][cx]++;
    links[ny][nx]++;
    visited[ny][nx] = true;
    stack.push(next);
  }

  // Loops: open one more wall of a share of the dead ends (cells with a single way out).
  const loops = clampInt(s.loops, 0, 100, 0) / 100;
  for (let cy = 0; cy < cellsY; cy++)
    for (let cx = 0; cx < cellsX; cx++) {
      if (links[cy][cx] !== 1 || rand() >= loops) continue;
      const walls = DIRS.map(([dx, dy]) => [cx + dx, cy + dy]).filter(([nx, ny]) => {
        if (nx < 0 || ny < 0 || nx >= cellsX || ny >= cellsY) return false;
        const a = at(cx, cy);
        // Still a wall between the two cells?
        if (nx > cx) return blocked[a.r][a.c + corridor];
        if (nx < cx) return blocked[a.r][a.c - 1];
        if (ny > cy) return blocked[a.r + corridor][a.c];
        return blocked[a.r - 1][a.c];
      });
      if (!walls.length) continue;
      const [nx, ny] = rand.pick(walls);
      join(cx, cy, nx, ny);
      links[cy][cx]++;
      links[ny][nx]++;
    }

  const spawnTile = at(0, 0);
  const dist = distanceField(blocked, spawnTile.c, spawnTile.r);

  // Exit: the cell farthest from the spawn (its top-left tile).
  let exitCell = { cx: 0, cy: 0, d: -1 };
  for (let cy = 0; cy < cellsY; cy++)
    for (let cx = 0; cx < cellsX; cx++) {
      const { c, r } = at(cx, cy);
      if (dist[r][c] > exitCell.d) exitCell = { cx, cy, d: dist[r][c] };
    }
  const cellCentre = (cx, cy) => {
    const { c, r } = at(cx, cy);
    return { x: (c + corridor / 2) * TILE, y: (r + corridor / 2) * TILE };
  };

  // Gems and monsters stand at the centre of cells (never the spawn or exit cell); monsters far
  // from the spawn, so the hero always has a moment to look around.
  const cells = [];
  for (let cy = 0; cy < cellsY; cy++)
    for (let cx = 0; cx < cellsX; cx++) {
      if ((cx === 0 && cy === 0) || (cx === exitCell.cx && cy === exitCell.cy)) continue;
      const { c, r } = at(cx, cy);
      cells.push({ cx, cy, d: dist[r][c], deadEnd: links[cy][cx] === 1 });
    }
  const used = new Set();
  const take = (count, minDist, prefer) => {
    const pool = rand.shuffle(cells.filter((cell) => cell.d >= minDist && !used.has(cell)));
    if (prefer) pool.sort((a, b) => Number(prefer(b)) - Number(prefer(a)));
    const picks = pool.slice(0, Math.max(0, count));
    for (const cell of picks) used.add(cell);
    return picks.map((cell) => cellCentre(cell.cx, cell.cy));
  };
  // Treasures like dead ends: exploring a side path is rewarded.
  const gems = s.collectCoins ? take(clampInt(s.gemCount, 0, 60, 8), 1, (c) => c.deadEnd) : [];
  const enemies = s.enemies ? take(clampInt(s.enemyCount, 0, 30, 4), 6) : [];

  // Small decorations on the floor (purely visual; some show the scenery of the theme).
  const decor = [];
  for (let i = 0; i < cols * rows * 0.08; i++) {
    const c = rand.int(1, cols - 2);
    const r = rand.int(1, rows - 2);
    if (!blocked[r][c] && terrain[r][c] === 'ground')
      decor.push({
        x: c * TILE + rand.int(6, TILE - 6),
        y: r * TILE + rand.int(6, TILE - 6),
        kind: rand.int(0, 2),
      });
  }

  return {
    layout,
    wallKind,
    cols,
    rows,
    cellsX,
    cellsY,
    corridor,
    width: cols * TILE,
    height: rows * TILE,
    blocked,
    terrain,
    solid: solidRuns(blocked, cols, rows),
    // Same fields as the map of topdown-2d, so the drawing code stays the same.
    border: 'terrain',
    ponds: [],
    props: [],
    blocks: [],
    dunes: [],
    gems,
    enemies,
    decor,
    spawn: cellCentre(0, 0),
    exit: cellCentre(exitCell.cx, exitCell.cy),
    /** Length of the shortest way from the spawn to the exit, in tiles. */
    pathLength: exitCell.d,
  };
}

/**
 * Horizontal runs of wall inside the map (the outer ring is left to the world bounds), merged row
 * by row: one physics zone each.
 */
function solidRuns(blocked, cols, rows) {
  const runs = [];
  for (let r = 1; r < rows - 1; r++) {
    let start = -1;
    for (let c = 1; c <= cols - 1; c++) {
      const solid = c < cols - 1 && blocked[r][c];
      if (solid && start < 0) start = c;
      if (!solid && start >= 0) {
        runs.push({ c: start, r, w: c - start, h: 1 });
        start = -1;
      }
    }
  }
  return runs;
}
