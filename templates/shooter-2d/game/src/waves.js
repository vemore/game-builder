// The waves of monsters, without any dependency (tested in plain Node: how many monsters each wave
// brings and where they may appear).
import { distanceField } from './paths.js';

/** Monsters of wave `wave` (1-based): `perWave` for the first, a quarter more for each next one. */
export function waveSize(perWave, wave) {
  const base = Math.max(1, Math.round(Number(perWave) || 1));
  return Math.max(1, Math.round(base * (1 + 0.25 * (Math.max(1, wave) - 1))));
}

/**
 * Tiles where `count` monsters may appear: tiles the hero can walk to from `from` (so no monster is
 * walled in), at least `minDist` tiles of path away from it (so none appears on top of the hero),
 * spread out at random. With too few far tiles, nearer ones are used, then tiles are reused.
 */
export function pickSpawnTiles(blocked, from, count, rand = Math.random, minDist = 7) {
  const dist = distanceField(blocked, from.c, from.r);
  const reachable = [];
  for (let r = 0; r < blocked.length; r++)
    for (let c = 0; c < blocked[r].length; c++)
      if (dist[r][c] > 0) reachable.push({ c, r, d: dist[r][c] });
  if (!reachable.length) {
    // The hero stands on a blocked tile (pushed into a corner): any free tile will do.
    for (let r = 1; r < blocked.length - 1; r++)
      for (let c = 1; c < blocked[r].length - 1; c++)
        if (!blocked[r][c]) reachable.push({ c, r, d: 0 });
  }
  if (!reachable.length) return [];
  const shuffle = (list) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  const far = shuffle(reachable.filter((t) => t.d >= minDist));
  const near = shuffle(reachable.filter((t) => t.d < minDist)).sort((a, b) => b.d - a.d);
  const pool = [...far, ...near];
  const picks = [];
  for (let i = 0; i < count; i++) picks.push(pool[i % pool.length]);
  return picks.map(({ c, r }) => ({ c, r }));
}
