// Procedural level generator. Pure data (no Phaser): the same seed and parameters always give the
// same level, so a child can share "level 7". The scene turns this data into sprites and bodies.
//
// World layout (TILE = 40 px): the ground top is at row GROUND_ROW; the level is `cols` tiles long.
//   solids   rectangles the hero can stand on  { x, y, w, h, kind: 'ground'|'block'|'platform' }
//   coins    candidate positions already shuffled and cut to the wanted count
//   enemies  { type: 'walker'|'bat', x, y, minX, maxX }
import { rng } from './draw.js';
import { TILE, GAME_HEIGHT } from './context.js';

export const GROUND_ROW = 11;
export const GROUND_Y = GROUND_ROW * TILE; // 440
const START_COLS = 9; // flat safe zone at the start
const END_COLS = 9; // flat safe zone before the end

/** Build the level description from the live settings. */
export function buildLevel(s) {
  const rand = rng(Math.round(s.levelSeed) * 7919 + 13);
  const cols = Math.round(s.levelLength);
  const width = cols * TILE;

  // 1. Pits: columns without ground.
  const hasGround = new Array(cols).fill(true);
  const pits = [];
  let attempts = 0;
  while (pits.length < Math.round(s.pitCount) && attempts++ < 200) {
    const w = rand.int(2, 3);
    const c = rand.int(START_COLS + 1, cols - END_COLS - w - 1);
    if (pits.every((p) => Math.abs(p.c - c) > 7)) {
      pits.push({ c, w });
      for (let i = 0; i < w; i++) hasGround[c + i] = false;
    }
  }
  pits.sort((a, b) => a.c - b.c);

  // 2. Ground segments = runs of ground columns.
  const segments = [];
  for (let c = 0; c < cols;) {
    if (!hasGround[c]) {
      c++;
      continue;
    }
    let e = c;
    while (e < cols && hasGround[e]) e++;
    segments.push({ c0: c, c1: e });
    c = e;
  }

  const solids = segments.map((g) => ({
    kind: 'ground',
    x: g.c0 * TILE,
    y: GROUND_Y,
    w: (g.c1 - g.c0) * TILE,
    h: GAME_HEIGHT - GROUND_Y,
  }));

  // 3. Floating platforms along the level (one or two tiers).
  const platforms = [];
  const platformCols = new Set();
  let c = START_COLS + 2;
  while (c < cols - END_COLS - 6) {
    c += rand.int(3, 6);
    const w = rand.int(3, 5);
    if (c + w >= cols - END_COLS) break;
    const row = rand.pick([8, 9, 9]);
    platforms.push({
      kind: 'platform',
      x: c * TILE,
      y: row * TILE,
      w: w * TILE,
      h: TILE,
      c0: c,
      c1: c + w,
      tier: 1,
    });
    for (let i = -1; i <= w; i++) platformCols.add(c + i);
    if (rand() < 0.4) {
      const w2 = Math.max(2, w - 2);
      const c2 = c + rand.int(1, Math.max(1, w - w2));
      platforms.push({
        kind: 'platform',
        x: c2 * TILE,
        y: (row - 2) * TILE,
        w: w2 * TILE,
        h: TILE,
        c0: c2,
        c1: c2 + w2,
        tier: 2,
      });
    }
    c += w;
  }
  solids.push(...platforms);

  // 4. Low blocks standing on the ground (1-2 tiles high): small obstacles to jump over.
  const blocks = [];
  for (const g of segments) {
    for (
      let bc = Math.max(g.c0 + 3, START_COLS);
      bc < Math.min(g.c1 - 3, cols - END_COLS);
      bc += rand.int(7, 12)
    ) {
      if (platformCols.has(bc) || platformCols.has(bc + 1)) continue;
      const bw = rand.int(1, 2);
      const bh = rand.int(1, 2);
      blocks.push({
        kind: 'block',
        x: bc * TILE,
        y: GROUND_Y - bh * TILE,
        w: bw * TILE,
        h: bh * TILE,
        c0: bc,
        c1: bc + bw,
      });
    }
  }
  solids.push(...blocks);
  const blockAt = (col) => blocks.some((b) => col >= b.c0 - 1 && col < b.c1 + 1);

  // 5. Coin candidates: on platforms, in arcs over pits and along the ground. Shuffled, then cut.
  const candidates = [];
  for (const p of platforms) {
    for (let i = p.c0; i < p.c1; i++) candidates.push({ x: i * TILE + TILE / 2, y: p.y - 30 });
  }
  for (const p of pits) {
    for (let i = 0; i < p.w + 2; i++) {
      const t = (i + 0.5) / (p.w + 2);
      candidates.push({
        x: (p.c - 1 + i) * TILE + TILE / 2,
        y: GROUND_Y - 40 - Math.sin(t * Math.PI) * 70,
      });
    }
  }
  for (let i = START_COLS - 5; i < cols - 4; i += 2) {
    if (hasGround[i] && !blockAt(i) && !platformCols.has(i))
      candidates.push({ x: i * TILE + TILE / 2, y: GROUND_Y - 28 });
  }
  const coins = s.collectCoins ? rand.shuffle(candidates).slice(0, Math.round(s.coinCount)) : [];

  // 6. Enemies: walkers patrol a ground segment or a platform, bats hover between two points.
  const enemies = [];
  if (s.enemies) {
    const spots = [];
    for (const g of segments) {
      if (g.c0 >= cols - END_COLS) continue;
      const from = Math.max(g.c0, START_COLS + 1);
      const to = Math.min(g.c1, cols - END_COLS);
      for (let i = from + 2; i < to - 2; i += 6) {
        spots.push({
          x: i * TILE,
          y: GROUND_Y - 18,
          minX: from * TILE,
          maxX: to * TILE,
          onGround: true,
        });
      }
    }
    for (const p of platforms.filter((q) => q.tier === 1 && q.c1 - q.c0 >= 4)) {
      spots.push({
        x: (p.c0 + 2) * TILE,
        y: p.y - 18,
        minX: p.c0 * TILE,
        maxX: p.c1 * TILE,
        onGround: false,
      });
    }
    rand.shuffle(spots);
    for (let i = 0; i < Math.round(s.enemyCount) && spots.length > 0; i++) {
      const spot = spots[i % spots.length];
      if (i >= spots.length)
        spot.x = Math.min(spot.maxX - TILE, spot.x + TILE * 2 * (i / spots.length));
      if (i % 3 === 2) {
        enemies.push({
          type: 'bat',
          x: spot.x,
          y: GROUND_Y - 120 - rand.int(0, 40),
          minX: spot.x - 110,
          maxX: spot.x + 110,
        });
      } else {
        enemies.push({ type: 'walker', x: spot.x, y: spot.y, minX: spot.minX, maxX: spot.maxX });
      }
    }
  }

  return {
    cols,
    width,
    height: GAME_HEIGHT,
    solids,
    pits,
    coins,
    enemies,
    spawn: { x: 2 * TILE, y: GROUND_Y - 60 },
    flag: { x: (cols - 5) * TILE, y: GROUND_Y },
    /** True when a solid surface exists below (x, y) within `reach` px. Used by enemy AI. */
    groundBelow(x, y, reach = 12) {
      return solids.some((r) => x >= r.x && x <= r.x + r.w && r.y >= y - 2 && r.y <= y + reach);
    },
  };
}
