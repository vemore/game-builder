// Ways through a grid of tiles (`blocked[r][c]` true for a wall), without any dependency: the
// monsters use them to find their way to the hero. Same file in maze-2d and shooter-2d.

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/**
 * Distance in tiles from (c0, r0) to every tile of the grid, walking on free tiles only (-1 where it
 * cannot be reached, and everywhere when the start itself is blocked).
 */
export function distanceField(blocked, c0, r0) {
  const rows = blocked.length;
  const cols = blocked[0].length;
  const dist = Array.from({ length: rows }, () => new Array(cols).fill(-1));
  if (blocked[r0]?.[c0] !== false) return dist;
  dist[r0][c0] = 0;
  const queue = [[c0, r0]];
  for (let head = 0; head < queue.length; head++) {
    const [c, r] = queue[head];
    for (const [dc, dr] of DIRS) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows || blocked[nr][nc] || dist[nr][nc] >= 0)
        continue;
      dist[nr][nc] = dist[r][c] + 1;
      queue.push([nc, nr]);
    }
  }
  return dist;
}

/** Free neighbours (4 directions) of a tile, with the direction taken to reach each. */
export function openNeighbours(blocked, c, r) {
  return DIRS.map(([dc, dr]) => ({ c: c + dc, r: r + dr, dc, dr })).filter(
    (n) => blocked[n.r]?.[n.c] === false,
  );
}

/** The free neighbour of (c, r) closest to the start of `dist`, or null (unreachable, or arrived). */
export function stepToward(dist, blocked, c, r) {
  const here = dist[r]?.[c] ?? -1;
  let best = null;
  for (const n of openNeighbours(blocked, c, r)) {
    const d = dist[n.r][n.c];
    if (d < 0) continue;
    if (best === null || d < dist[best.r][best.c]) best = n;
  }
  if (!best || (here >= 0 && dist[best.r][best.c] >= here)) return null;
  return best;
}
