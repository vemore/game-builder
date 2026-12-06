// Recording scenarios of the wizard previews (GB-001): one per clip id of PREVIEW_CLIP_IDS
// (packages/shared/src/previews.ts). Each scenario builds a game from a real template with
// `values` (the same parameters the child can move), then plays it with scripted keys while the
// recorder films the page.

/**
 * A play script is a function of the game time (ms since the recording starts) that returns the
 * KeyboardEvent codes held down at that moment. The recorder runs the game on a fake clock, one
 * frame at a time, so the result does not depend on how fast this machine renders.
 */

/** Jump key held for `tapMs` every `period` ms from `first` ms (a full-height jump). */
const jump = (t, { first = 400, period = 1050, tapMs = 450 } = {}) =>
  t >= first && (t - first) % period < tapMs ? ['Space'] : [];

/** Run towards the right and jump now and then (platformer). */
const runRight = () => (t) => ['ArrowRight', ...jump(t)];

/** Successive legs `[keys, ms]` (top-down, 3D); `tap` jumps / acts now and then. */
const route = (legs, tap) => (t) => {
  let from = 0;
  for (const [keys, ms] of legs) {
    if (t < from + ms)
      return [...keys, ...(tap ? jump(t - from, { first: 300, period: 1000 }) : [])];
    from += ms;
  }
  return [];
};

const OFF_2D = {
  collectCoins: false,
  enemies: false,
  reachTheEnd: false,
  showScore: false,
  useLives: false,
  useTimer: false,
};
const OFF_3D = {
  collectCoins: false,
  reachTheEnd: false,
  showScore: false,
  useLives: false,
  useTimer: false,
};

/**
 * Zoomed view for the style clips: the game runs in a 1024x576 window and the recording keeps the
 * 800x450 area at the bottom left (hero, ground, blocks), so textures and outlines (what a style
 * changes) are 1.28 times bigger on the card.
 */
const ZOOM = {
  size: { width: 1024, height: 576 },
  clip: { x: 112, y: 126, width: 800, height: 450 },
};

const platformer = (id, values, play, extra = {}) => ({
  id,
  template: 'platformer-2d',
  dimension: '2d',
  genre: 'platformer',
  style: values.visualStyle ?? 'cartoon',
  values,
  durationMs: 4000,
  warmupMs: 1500,
  play,
  ...extra,
});

const explore = (id, values, play, extra = {}) => ({
  id,
  template: 'explore-3d',
  dimension: '3d',
  genre: values.heroMode === 'vehicle' ? 'race-3d' : 'explore-3d',
  style: values.visualStyle ?? 'low-poly',
  values,
  durationMs: 4000,
  warmupMs: 1500,
  play,
  ...extra,
});

const HERO_RUN = runRight();
const WALK_3D = route(
  [
    [['KeyW'], 1500],
    [['KeyW', 'KeyD'], 1000],
    [['KeyW', 'KeyA'], 1500],
  ],
  true,
);

export const SCENARIOS = [
  // ---- Genres (the dimension step shows the first genre of each dimension)
  platformer('genre-platformer', {}, HERO_RUN),
  {
    id: 'genre-topdown',
    template: 'topdown-2d',
    dimension: '2d',
    genre: 'topdown-adventure',
    style: 'cartoon',
    values: {},
    durationMs: 4000,
    warmupMs: 1500,
    play: route(
      [
        [['ArrowRight'], 1100],
        [['ArrowDown'], 1000],
        [['ArrowLeft', 'ArrowDown'], 900],
        [['ArrowRight'], 1000],
      ],
      true,
    ),
  },
  {
    id: 'genre-arcade',
    template: 'arcade-canvas',
    dimension: '2d',
    genre: 'arcade',
    style: 'pixel-art',
    values: { ballSpeed: 260, paddleWidth: 240, useLives: false },
    durationMs: 4000,
    warmupMs: 1000,
    // Space launches the ball, then the paddle goes left and right.
    play: (t) =>
      t < 250
        ? ['Space']
        : route([
            [['ArrowRight'], 700],
            [['ArrowLeft'], 1100],
            [['ArrowRight'], 1100],
            [['ArrowLeft'], 800],
          ])(t - 250),
  },
  explore(
    'genre-race-3d',
    { heroMode: 'vehicle' },
    route([
      [['KeyW'], 2000],
      [['KeyW', 'KeyD'], 1000],
      [['KeyW', 'KeyA'], 1000],
    ]),
  ),
  explore('genre-explore-3d', { heroMode: 'character' }, WALK_3D),

  // ---- Styles: the same platformer scene, then the same island, in each style
  platformer('style-pixel-art', { visualStyle: 'pixel-art' }, HERO_RUN, { view: ZOOM }),
  platformer('style-cartoon', { visualStyle: 'cartoon' }, HERO_RUN, { view: ZOOM }),
  platformer('style-hand-drawn', { visualStyle: 'hand-drawn' }, HERO_RUN, { view: ZOOM }),
  explore('style-low-poly', { visualStyle: 'low-poly' }, WALK_3D),
  explore('style-cartoon-3d', { visualStyle: 'cartoon-3d' }, WALK_3D),

  // ---- Rules, platformer scene
  platformer('rule-collect-coins-2d', { ...OFF_2D, collectCoins: true, coinCount: 60 }, HERO_RUN),
  platformer(
    'rule-reach-the-end-2d',
    { ...OFF_2D, reachTheEnd: true, levelLength: 40, playerSpeed: 420, pitCount: 0 },
    HERO_RUN,
    { durationMs: 5000 },
  ),
  platformer(
    'rule-enemies-2d',
    { ...OFF_2D, enemies: true, enemyCount: 14, enemySpeed: 90 },
    HERO_RUN,
  ),
  platformer(
    'rule-score-2d',
    { ...OFF_2D, showScore: true, collectCoins: true, coinCount: 60 },
    HERO_RUN,
  ),
  platformer(
    'rule-lives-2d',
    { ...OFF_2D, useLives: true, enemies: true, enemyCount: 14 },
    HERO_RUN,
  ),
  platformer('rule-timer-2d', { ...OFF_2D, useTimer: true, timeLimit: 60 }, HERO_RUN),

  // ---- Rules, 3D island scene
  explore('rule-collect-coins-3d', { ...OFF_3D, collectCoins: true, coinCount: 40 }, WALK_3D),
  explore('rule-reach-the-end-3d', { ...OFF_3D, reachTheEnd: true }, WALK_3D),
  explore(
    'rule-score-3d',
    { ...OFF_3D, showScore: true, collectCoins: true, coinCount: 40 },
    WALK_3D,
  ),
  explore('rule-lives-3d', { ...OFF_3D, useLives: true }, WALK_3D),
  explore('rule-timer-3d', { ...OFF_3D, useTimer: true, timeLimit: 60 }, WALK_3D),
];
