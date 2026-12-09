// Procedural map generator. Pure data (no Phaser): same seed + parameters -> same map.
// The `mapLayout` parameter gives the shape of the map (GB-145, set by the theme, THEME_MAPS_2D):
//   meadow   border of bushes, trees, rocks and ponds (natural themes; the map of every game made
//            before GB-145, generated exactly as before)
//   streets  roads in a grid, blocks of buildings with a pavement around them
//   dunes    sand with dune ridges, rocks, cacti and an oasis or two
//   space    a starry plain, asteroids and space stations
//   islands  islands in the sea joined by wooden pontoons
//   rooms    rooms and corridors cut out of solid walls
//   open     a plain ground with the theme's objects (no trees, no water)
// Steps: the shape of the layout -> flood fill from the spawn point -> place the exit, gems and
// enemies ONLY on tiles the hero can really reach (so the map can never be stuck).
import { rng } from './random.js';
import { TILE } from './context.js';

export const MAP_LAYOUTS = ['meadow', 'streets', 'dunes', 'space', 'islands', 'rooms', 'open'];

const SPAWN_CLEAR = 3; // tiles kept free around the spawn point

/** Map layout of the settings (`meadow` for an old game or an unknown value). */
export function mapLayoutOf(s) {
  return MAP_LAYOUTS.includes(s.mapLayout) ? s.mapLayout : 'meadow';
}

/**
 * Terrain of a cell, drawn by the scene: `ground` (the floor of the theme), `road` (streets),
 * `water` (sea of the islands, solid), `deck` (wooden pontoon over the sea), `wall` (rooms, solid),
 * `roof` (the buildings along the edge of a city, solid). Ponds, buildings and stations are drawn
 * as rectangles of their own (`ponds`, `blocks`).
 */
const SOLID_TERRAIN = new Set(['water', 'wall', 'roof']);

/** Build the map description from the live settings. */
export function buildLevel(s) {
  const rand = rng(Math.round(s.levelSeed) * 104729 + 7);
  const cols = Math.round(s.worldSize);
  const rows = Math.round(s.worldSize * 0.75);
  const layout = mapLayoutOf(s);
  const blocked = Array.from({ length: rows }, () => new Array(cols).fill(false));
  const terrain = Array.from({ length: rows }, () => new Array(cols).fill('ground'));
  const spawn = { c: 2, r: 2 };
  const g = {
    s,
    rand,
    cols,
    rows,
    blocked,
    terrain,
    spawn,
    ponds: [],
    props: [],
    blocks: [],
    dunes: [],
    // How the edge of the map looks: a ring of pictures (`tree`, `boulder`, `asteroid`, `block`) or
    // nothing when the terrain of the edge already shows it (`terrain`).
    border: 'terrain',
  };
  g.free = (c, r) => c >= 1 && r >= 1 && c < cols - 1 && r < rows - 1 && !blocked[r][c];
  g.nearSpawn = (c, r, pad = 0) =>
    Math.abs(c - spawn.c) <= SPAWN_CLEAR + pad && Math.abs(r - spawn.r) <= SPAWN_CLEAR + pad;
  SHAPERS[layout](g);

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

  // Small decorations (flowers, pebbles, stars...) on free floor tiles: purely visual.
  const decor = [];
  for (let i = 0; i < cols * rows * 0.12; i++) {
    const c = rand.int(1, cols - 2);
    const r = rand.int(1, rows - 2);
    if (!blocked[r][c] && terrain[r][c] === 'ground')
      decor.push({
        x: c * TILE + rand.int(4, TILE - 4),
        y: r * TILE + rand.int(4, TILE - 4),
        kind: rand.int(0, 2),
      });
  }

  return {
    layout,
    cols,
    rows,
    width: cols * TILE,
    height: rows * TILE,
    blocked,
    terrain,
    solid: solidRuns(g),
    border: g.border,
    ponds: g.ponds,
    props: g.props,
    blocks: g.blocks,
    dunes: g.dunes,
    gems,
    enemies,
    decor,
    spawn: centre(spawn),
    exit: centre(exit),
  };
}

/**
 * Horizontal runs of solid terrain inside the map (the edge is left to the world bounds), merged
 * row by row: one physics zone each.
 */
function solidRuns(g) {
  const runs = [];
  for (let r = 1; r < g.rows - 1; r++) {
    let start = -1;
    for (let c = 1; c <= g.cols - 1; c++) {
      const solid = c < g.cols - 1 && SOLID_TERRAIN.has(g.terrain[r][c]);
      if (solid && start < 0) start = c;
      if (!solid && start >= 0) {
        runs.push({ c: start, r, w: c - start, h: 1 });
        start = -1;
      }
    }
  }
  return runs;
}

// --- shared steps -------------------------------------------------------------------------------

/** The ring of tiles along the edge is blocked, drawn with `terrainKind` (or a ring of pictures). */
function ring(g, terrainKind = null) {
  const { cols, rows, blocked, terrain } = g;
  for (let c = 0; c < cols; c++) blocked[0][c] = blocked[rows - 1][c] = true;
  for (let r = 0; r < rows; r++) blocked[r][0] = blocked[r][cols - 1] = true;
  if (!terrainKind) return;
  for (let c = 0; c < cols; c++) terrain[0][c] = terrain[rows - 1][c] = terrainKind;
  for (let r = 0; r < rows; r++) terrain[r][0] = terrain[r][cols - 1] = terrainKind;
}

/** Rectangles of water (`count` at most), away from the spawn and from anything blocked. */
function addPonds(g, count) {
  const { rand, cols, rows, blocked } = g;
  for (let i = 0, tries = 0; i < count && tries < 60; tries++) {
    const w = rand.int(3, 6);
    const h = rand.int(2, 4);
    const c = rand.int(2, cols - w - 3);
    const r = rand.int(2, rows - h - 3);
    let ok = !g.nearSpawn(c + w / 2, r + h / 2, Math.ceil(Math.max(w, h) / 2));
    for (let rr = r - 1; rr <= r + h && ok; rr++)
      for (let cc = c - 1; cc <= c + w && ok; cc++) if (blocked[rr]?.[cc]) ok = false;
    if (!ok) continue;
    for (let rr = r; rr < r + h; rr++) for (let cc = c; cc < c + w; cc++) blocked[rr][cc] = true;
    g.ponds.push({ c, r, w, h });
    i++;
  }
}

/**
 * Scatter `count` solid props on free floor tiles. `pick()` gives the procedural kind of each
 * prop; `artShare` of them show a scenery picture of the theme instead (`art: true`, the scene
 * falls back on the kind when the theme has none). `where(c, r)` may refuse a tile.
 */
function scatter(g, count, pick, artShare = 0, where = () => true) {
  const { rand, cols, rows, blocked, terrain } = g;
  const n = Math.round(count);
  for (let i = 0, tries = 0; i < n && tries < n * 6; tries++) {
    const c = rand.int(1, cols - 2);
    const r = rand.int(1, rows - 2);
    if (!g.free(c, r) || g.nearSpawn(c, r) || terrain[r][c] !== 'ground' || !where(c, r)) continue;
    blocked[r][c] = true;
    const kind = pick();
    const prop = { kind, c, r };
    if (artShare > 0 && rand() < artShare) prop.art = rand.int(0, 2);
    g.props.push(prop);
    i++;
  }
}

/** True when the rectangle (with a margin) is inside the map, free and away from the spawn. */
function rectFree(g, c, r, w, h, margin = 1) {
  if (c - margin < 1 || r - margin < 1 || c + w + margin > g.cols - 1) return false;
  if (r + h + margin > g.rows - 1) return false;
  if (g.nearSpawn(c + w / 2, r + h / 2, Math.ceil(Math.max(w, h) / 2))) return false;
  for (let rr = r - margin; rr < r + h + margin; rr++)
    for (let cc = c - margin; cc < c + w + margin; cc++)
      if (g.blocked[rr][cc] || g.terrain[rr][cc] !== 'ground') return false;
  return true;
}

function fillRect(g, c, r, w, h, terrainKind, block = true) {
  for (let rr = r; rr < r + h; rr++)
    for (let cc = c; cc < c + w; cc++) {
      if (terrainKind) g.terrain[rr][cc] = terrainKind;
      g.blocked[rr][cc] = block;
    }
}

// --- the layouts --------------------------------------------------------------------------------

const SHAPERS = {
  /** Border of bushes, ponds, trees and rocks (the map of the games made before GB-145). */
  meadow(g) {
    const { s, rand } = g;
    g.border = 'tree';
    ring(g);
    addPonds(g, Math.round(s.pondCount));
    scatter(g, s.obstacleCount, () => (rand() < 0.7 ? 'tree' : 'rock'));
  },

  /** Roads in a grid and blocks of buildings ringed by a pavement; lamps and objects on it. */
  streets(g) {
    const { s, rand, cols, rows } = g;
    ring(g, 'roof');
    // Road lines: two tiles wide, the first one along the edge (the spawn stands on it).
    const lines = (size) => {
      const starts = [];
      let at = 1;
      while (at < size - 1) {
        starts.push(at);
        at += 2;
        const block = rand.int(5, 8);
        if (at + block + 4 > size - 1) break; // the last block reaches the edge
        at += block;
      }
      return starts;
    };
    const xs = lines(cols);
    const ys = lines(rows);
    for (const x of xs) fillRect(g, x, 1, Math.min(2, cols - 1 - x), rows - 2, 'road', false);
    for (const y of ys) fillRect(g, 1, y, cols - 2, Math.min(2, rows - 1 - y), 'road', false);
    // Each block between the roads: a pavement ring, a building inside (sometimes a square).
    const spans = (starts, size) =>
      starts
        .map((start, i) => ({ from: start + 2, to: (starts[i + 1] ?? size - 1) - 1 }))
        .filter((span) => span.to >= span.from);
    for (const sx of spans(xs, cols)) {
      for (const sy of spans(ys, rows)) {
        const w = sx.to - sx.from + 1 - 2;
        const h = sy.to - sy.from + 1 - 2;
        if (w < 2 || h < 2 || rand() < 0.18) continue; // a square with only pavement
        const c = sx.from + 1;
        const r = sy.from + 1;
        // A long block holds two buildings with a passage between them.
        if (w >= 7 && rand() < 0.5) {
          const left = rand.int(2, w - 4);
          fillRect(g, c, r, left, h, null);
          fillRect(g, c + left + 1, r, w - left - 1, h, null);
          g.blocks.push({ kind: 'building', c, r, w: left, h });
          g.blocks.push({ kind: 'building', c: c + left + 1, r, w: w - left - 1, h });
        } else {
          fillRect(g, c, r, w, h, null);
          g.blocks.push({ kind: 'building', c, r, w, h });
        }
      }
    }
    // Street furniture on the pavement (never on the road).
    scatter(g, s.obstacleCount / 3, () => (rand() < 0.6 ? 'lamp' : 'crate'), 0.4);
  },

  /** Sand with dune ridges, an oasis or two (ponds ringed by palm trees), rocks and cacti. */
  dunes(g) {
    const { s, rand, cols, rows } = g;
    g.border = 'boulder';
    ring(g);
    const before = g.ponds.length;
    addPonds(g, Math.min(2, Math.round(s.pondCount)));
    for (const p of g.ponds.slice(before)) {
      // Palm trees around the oasis.
      for (const [c, r] of [
        [p.c - 1, p.r - 1],
        [p.c + p.w, p.r - 1],
        [p.c - 1, p.r + p.h],
        [p.c + p.w, p.r + p.h],
      ]) {
        if (g.free(c, r) && !g.nearSpawn(c, r) && rand() < 0.8) {
          g.blocked[r][c] = true;
          g.props.push({ kind: 'palm', c, r });
        }
      }
    }
    // Dune ridges: drawn on the sand, walkable.
    for (let i = 0; i < (cols * rows) / 45; i++) {
      g.dunes.push({
        x: rand.int(1, cols - 2) * TILE,
        y: rand.int(1, rows - 2) * TILE,
        w: rand.int(3, 6),
      });
    }
    scatter(g, s.obstacleCount * 0.7, () => (rand() < 0.5 ? 'cactus' : 'boulder'), 0.35);
  },

  /** A starry plain ringed by an asteroid belt, space stations and asteroids. */
  space(g) {
    const { s, rand, cols, rows } = g;
    g.border = 'asteroid';
    ring(g);
    const stations = Math.max(1, Math.round((cols * rows) / 320));
    for (let i = 0, tries = 0; i < stations && tries < 80; tries++) {
      const w = rand.int(3, 5);
      const h = rand.int(2, 3);
      const c = rand.int(2, cols - w - 3);
      const r = rand.int(2, rows - h - 3);
      if (!rectFree(g, c, r, w, h, 2)) continue;
      fillRect(g, c, r, w, h, null);
      g.blocks.push({ kind: 'station', c, r, w, h });
      i++;
    }
    scatter(g, s.obstacleCount * 0.8, () => 'asteroid', 0.3);
  },

  /** Islands in the sea joined by wooden pontoons; palm trees, crates and theme objects on land. */
  islands(g) {
    const { s, rand, cols, rows, terrain, blocked } = g;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        terrain[r][c] = 'water';
        blocked[r][c] = true;
      }
    // One island holds the spawn, the others sit on a loose grid.
    const islands = [{ c: g.spawn.c + 1, r: g.spawn.r + 1, rx: 4, ry: 3.5 }];
    const step = cols < 40 ? 8 : 10;
    for (let gy = 0; gy * step + 4 < rows - 2; gy++) {
      for (let gx = 0; gx * step + 4 < cols - 2; gx++) {
        if (gx === 0 && gy === 0) continue;
        if (rand() < 0.15) continue;
        islands.push({
          c: Math.min(cols - 4, gx * step + rand.int(3, 7)),
          r: Math.min(rows - 4, gy * step + rand.int(3, 7)),
          rx: rand.int(25, 45) / 10,
          ry: rand.int(20, 35) / 10,
        });
      }
    }
    const land = (c, r) => {
      if (c < 1 || r < 1 || c > cols - 2 || r > rows - 2) return;
      terrain[r][c] = 'ground';
      blocked[r][c] = false;
    };
    for (const isle of islands) {
      for (let r = Math.floor(isle.r - isle.ry); r <= Math.ceil(isle.r + isle.ry); r++)
        for (let c = Math.floor(isle.c - isle.rx); c <= Math.ceil(isle.c + isle.rx); c++) {
          const dx = (c - isle.c) / isle.rx;
          const dy = (r - isle.r) / isle.ry;
          if (dx * dx + dy * dy <= 1) land(c, r);
        }
    }
    // Pontoons: each island to the nearest one already joined (an L of planks over the sea). The
    // whole line, over land too, is kept free of props, so every island stays reachable.
    const path = new Set();
    const way = (c, r) => {
      path.add(`${c},${r}`);
      if (terrain[r]?.[c] === 'water' && c >= 1 && r >= 1 && c <= cols - 2 && r <= rows - 2) {
        terrain[r][c] = 'deck';
        blocked[r][c] = false;
      }
    };
    for (let i = 1; i < islands.length; i++) {
      const a = islands[i];
      let near = islands[0];
      for (let j = 0; j < i; j++) {
        const b = islands[j];
        if (Math.hypot(b.c - a.c, b.r - a.r) < Math.hypot(near.c - a.c, near.r - a.r)) near = b;
      }
      const c0 = Math.round(a.c);
      const r0 = Math.round(a.r);
      const c1 = Math.round(near.c);
      const r1 = Math.round(near.r);
      for (let c = Math.min(c0, c1); c <= Math.max(c0, c1); c++) way(c, r0);
      for (let r = Math.min(r0, r1); r <= Math.max(r0, r1); r++) way(c1, r);
    }
    const nearWay = (c, r) =>
      [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dc, dr]) => path.has(`${c + dc},${r + dr}`));
    let landTiles = 0;
    for (const row of terrain) for (const t of row) if (t === 'ground') landTiles++;
    scatter(
      g,
      Math.min(s.obstacleCount / 2.5, landTiles * 0.1),
      () => (rand() < 0.6 ? 'palm' : 'crate'),
      0.4,
      (c, r) => !nearWay(c, r),
    );
  },

  /** Rooms joined by corridors, cut out of solid walls; crates, pillars and theme objects inside. */
  rooms(g) {
    const { s, rand, cols, rows, terrain, blocked } = g;
    fillRect(g, 0, 0, cols, rows, 'wall');
    const rooms = [{ c: 1, r: 1, w: rand.int(5, 7), h: rand.int(5, 6) }];
    const wanted = Math.max(4, Math.round((cols * rows) / 85));
    for (let tries = 0; rooms.length < wanted && tries < 200; tries++) {
      const w = rand.int(4, 8);
      const h = rand.int(4, 6);
      const c = rand.int(1, cols - w - 1);
      const r = rand.int(1, rows - h - 1);
      const overlaps = rooms.some(
        (o) => c < o.c + o.w + 2 && o.c < c + w + 2 && r < o.r + o.h + 2 && o.r < r + h + 2,
      );
      if (!overlaps) rooms.push({ c, r, w, h });
    }
    for (const room of rooms) fillRect(g, room.c, room.r, room.w, room.h, 'ground', false);
    // Corridors two tiles wide: each room to the nearest room already joined.
    const floor = (c, r) => {
      for (const [cc, rr] of [
        [c, r],
        [c + 1, r],
        [c, r + 1],
        [c + 1, r + 1],
      ])
        if (cc >= 1 && rr >= 1 && cc <= cols - 2 && rr <= rows - 2) {
          terrain[rr][cc] = 'ground';
          blocked[rr][cc] = false;
        }
    };
    const mid = (room) => ({
      c: room.c + Math.floor((room.w - 1) / 2),
      r: room.r + Math.floor((room.h - 1) / 2),
    });
    for (let i = 1; i < rooms.length; i++) {
      const a = mid(rooms[i]);
      let near = mid(rooms[0]);
      for (let j = 0; j < i; j++) {
        const b = mid(rooms[j]);
        if (
          Math.abs(b.c - a.c) + Math.abs(b.r - a.r) <
          Math.abs(near.c - a.c) + Math.abs(near.r - a.r)
        )
          near = b;
      }
      for (let c = Math.min(a.c, near.c); c <= Math.max(a.c, near.c); c++) floor(c, a.r);
      for (let r = Math.min(a.r, near.r); r <= Math.max(a.r, near.r); r++) floor(near.c, r);
    }
    // Objects inside the rooms only, one tile away from their walls (corridors stay open).
    const inside = (c, r) =>
      rooms.some((o) => c > o.c && c < o.c + o.w - 1 && r > o.r && r < o.r + o.h - 1);
    scatter(g, s.obstacleCount / 3, () => (rand() < 0.5 ? 'crate' : 'pillar'), 0.5, inside);
  },

  /** A plain ground ringed by blocks, with blocks and objects of the theme. */
  open(g) {
    const { s, rand } = g;
    g.border = 'block';
    ring(g);
    scatter(g, s.obstacleCount / 2, () => (rand() < 0.5 ? 'block' : 'crate'), 0.5);
  },
};
