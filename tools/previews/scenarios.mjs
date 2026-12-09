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
 * 640x360 area at the bottom left (hero, ground, blocks), so textures and outlines (what a style
 * changes) are 1.6 times bigger on the card.
 */
const ZOOM = {
  size: { width: 1024, height: 576 },
  clip: { x: 170, y: 210, width: 640, height: 360 },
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
  genre: 'explore-3d',
  style: values.visualStyle ?? 'low-poly',
  values,
  durationMs: 4000,
  warmupMs: 1500,
  play,
  ...extra,
});

/** The race (GB-118): its own template, the generated circuit of the default settings. */
const race = (id, values, extra = {}) => ({
  id,
  template: 'race-3d',
  dimension: '3d',
  genre: 'race-3d',
  style: values.visualStyle ?? 'low-poly',
  values,
  durationMs: 4000,
  warmupMs: 1500,
  play: RACE_3D,
  ...extra,
});

/**
 * Follows the first bends of the default circuit (twisty, length 300, seed 7) from the start line:
 * steering decisions of a pursuit driver simulated with the physics of the car (see
 * a throw-away script over templates/race-3d/game/src/track.js: simulate it again when the track or the car change).
 */
const RACE_3D = route([
  [['KeyW', 'KeyD'], 300],
  [['KeyW'], 500],
  [['KeyW', 'KeyD'], 100],
  [['KeyW'], 700],
  [['KeyW', 'KeyA'], 100],
  [['KeyW'], 900],
  [['KeyW', 'KeyA'], 100],
  [['KeyW'], 300],
  [['KeyW', 'KeyA'], 100],
  [['KeyW'], 200],
  [['KeyW', 'KeyA'], 100],
  [['KeyW'], 200],
  [['KeyW', 'KeyA'], 100],
  [['KeyW'], 100],
  [['KeyW', 'KeyA'], 100],
  [['KeyW'], 100],
]);
const HERO_RUN = runRight();

const STYLES_2D = ['pixel-art', 'cartoon', 'hand-drawn'];

/** Top-down walk used by the genre clip and the style clips. */
const TOPDOWN_WALK = route(
  [
    [['ArrowRight'], 1100],
    [['ArrowDown'], 1000],
    [['ArrowLeft', 'ArrowDown'], 900],
    [['ArrowRight'], 1000],
  ],
  true,
);

/** Space launches the ball, then the paddle goes left and right. */
const ARCADE_PLAY = (t) =>
  t < 250
    ? ['Space']
    : route([
        [['ArrowRight'], 700],
        [['ArrowLeft'], 1100],
        [['ArrowRight'], 1100],
        [['ArrowLeft'], 800],
      ])(t - 250);

const heroOf = (heroId) => ({ hero: { heroId } });
const SCRIBBLE_HERO = {
  hero: { file: 'kenney-scribble-dungeons/PNG/Default (64px)/Characters/red_character.png' },
};

/**
 * Theme and hero of each style and scene: packs of the style (pixel Kenney, cartoon Kenney, Kenney
 * scribble). A scene whose style has no hero of its own in the packs keeps the drawn hero.
 */
const STYLE_ART = {
  'pixel-art': {
    platformer: { theme: 'grassland', ...heroOf('kenney-tiny-dungeon/0085') },
    topdown: { theme: 'farm', ...heroOf('kenney-tiny-farm/0109') },
    arcade: { theme: 'space', ...heroOf('kenney-tiny-dungeon/0085') },
  },
  cartoon: {
    platformer: { theme: 'grassland', ...heroOf('kenney-new-platformer-pack/beige') },
    topdown: { theme: 'animals', ...heroOf('kenney-topdown-shooter/hitman-1') },
    arcade: { theme: 'animals', ...heroOf('kenney-jumper-pack/bunny1') },
  },
  'hand-drawn': {
    platformer: { theme: 'grassland', ...SCRIBBLE_HERO },
    topdown: { theme: 'dungeon', ...SCRIBBLE_HERO },
    arcade: { theme: 'dungeon', ...SCRIBBLE_HERO },
  },
};

const topdown = (id, style, extra = {}) => ({
  id,
  template: 'topdown-2d',
  dimension: '2d',
  genre: 'topdown-adventure',
  style,
  values: { visualStyle: style, cameraZoom: 2 },
  durationMs: 4000,
  warmupMs: 1500,
  play: TOPDOWN_WALK,
  ...extra,
});

const arcade = (id, style, extra = {}) => ({
  id,
  template: 'arcade-canvas',
  dimension: '2d',
  genre: 'arcade',
  style,
  values: { ballSpeed: 260, paddleWidth: 240, useLives: false },
  durationMs: 4000,
  warmupMs: 1000,
  play: ARCADE_PLAY,
  ...extra,
});

const OFF_TOPDOWN = {
  collectCoins: false,
  enemies: false,
  reachTheEnd: false,
  showScore: false,
  useLives: false,
  useTimer: false,
};
const OFF_ARCADE = { enemies: false, showScore: false, useLives: false, useTimer: false };

/** Rule clip of the top-down game: only `rule` is on, on the default cartoon scene. */
const topdownRule = (rule, values, extra = {}) =>
  topdown(`rule-${rule}-topdown`, 'cartoon', {
    values: { cameraZoom: 2, ...OFF_TOPDOWN, ...values },
    ...extra,
  });

/**
 * Crossing a small empty map from the spawn (top left) towards the portal (bottom right), the
 * farthest reachable tile, for the clips whose rule lives far from the start (enemies, portal).
 */
const CROSS_MAP = route([
  [['ArrowRight'], 1900],
  [['ArrowDown'], 1500],
  [['ArrowRight'], 1200],
]);
const SMALL_MAP = { worldSize: 24, obstacleCount: 24, pondCount: 1, playerSpeed: 300 };

/** Rule clip of the arcade game: only `rule` is on. */
const arcadeRule = (rule, values) =>
  arcade(`rule-${rule}-arcade`, 'cartoon', {
    values: { ballSpeed: 260, paddleWidth: 240, ...OFF_ARCADE, ...values },
  });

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
  topdown('genre-topdown', 'cartoon', { values: {} }),
  arcade('genre-arcade', 'pixel-art'),
  race('genre-race-3d', {}),
  explore('genre-explore-3d', {}, WALK_3D),

  // ---- Styles: each style on the scene of the genre the child chose (GB-017), with the heroes
  // and the theme of its own asset packs (GB-019). The rendering of the style comes from
  // /vendor/gb-style.js; `theme` and `hero` give the game real sprites of that style.
  ...STYLES_2D.flatMap((style) => [
    platformer(`style-${style}-platformer`, { visualStyle: style }, HERO_RUN, {
      view: ZOOM,
      ...STYLE_ART[style].platformer,
    }),
    topdown(`style-${style}-topdown`, style, STYLE_ART[style].topdown),
    arcade(`style-${style}-arcade`, style, STYLE_ART[style].arcade),
  ]),
  explore('style-low-poly-explore-3d', { visualStyle: 'low-poly' }, WALK_3D),
  race('style-low-poly-race-3d', { visualStyle: 'low-poly' }),
  explore('style-cartoon-3d-explore-3d', { visualStyle: 'cartoon-3d' }, WALK_3D),
  race('style-cartoon-3d-race-3d', { visualStyle: 'cartoon-3d' }),

  // ---- Rules (GB-036): each rule on the scene of the genre, with only that rule on.
  // Platformer
  platformer(
    'rule-collect-coins-platformer',
    { ...OFF_2D, collectCoins: true, coinCount: 60 },
    HERO_RUN,
  ),
  platformer(
    'rule-reach-the-end-platformer',
    { ...OFF_2D, reachTheEnd: true, levelLength: 40, playerSpeed: 420, pitCount: 0 },
    HERO_RUN,
    { durationMs: 5000 },
  ),
  platformer(
    'rule-enemies-platformer',
    { ...OFF_2D, enemies: true, enemyCount: 14, enemySpeed: 90 },
    HERO_RUN,
  ),
  platformer(
    'rule-score-platformer',
    { ...OFF_2D, showScore: true, collectCoins: true, coinCount: 60 },
    HERO_RUN,
  ),
  platformer(
    'rule-lives-platformer',
    { ...OFF_2D, useLives: true, enemies: true, enemyCount: 14 },
    HERO_RUN,
  ),
  platformer('rule-timer-platformer', { ...OFF_2D, useTimer: true, timeLimit: 60 }, HERO_RUN),

  // Top-down adventure
  topdownRule('collect-coins', { collectCoins: true, gemCount: 30 }),
  topdownRule(
    'reach-the-end',
    { reachTheEnd: true, ...SMALL_MAP },
    { play: CROSS_MAP, durationMs: 5000, posterMs: 4000 },
  ),
  topdownRule(
    'enemies',
    { enemies: true, enemyCount: 14, enemySpeed: 80, ...SMALL_MAP },
    { play: CROSS_MAP, durationMs: 5000, posterMs: 3200 },
  ),
  topdownRule('score', { showScore: true, collectCoins: true, gemCount: 30 }),
  topdownRule('lives', { useLives: true, enemies: true, enemyCount: 12 }),
  topdownRule('timer', { useTimer: true, timeLimit: 60 }),

  // Arcade (no coins and no finish line in this game)
  arcadeRule('enemies', { enemies: true, enemyRate: 1.2 }),
  arcadeRule('score', { showScore: true }),
  arcadeRule('lives', { useLives: true, livesCount: 3 }),
  arcadeRule('timer', { useTimer: true, timeLimit: 60 }),

  // 3D island, then the same rules with the cartoon-3d outline (GB-077); the race has the score
  // (laps and best time) and the timer (GB-118).
  ...[undefined, 'cartoon-3d'].flatMap((style) => {
    const suffix = style ? `-${style}` : '';
    const look = style ? { visualStyle: style } : {};
    const rule3d = (rule, values) =>
      explore(`rule-${rule}-3d${suffix}`, { ...OFF_3D, ...look, ...values }, WALK_3D);
    return [
      rule3d('collect-coins', { collectCoins: true, coinCount: 40 }),
      rule3d('reach-the-end', { reachTheEnd: true }),
      rule3d('score', { showScore: true, collectCoins: true, coinCount: 40 }),
      rule3d('lives', { useLives: true }),
      rule3d('timer', { useTimer: true, timeLimit: 60 }),
      race(`rule-score-race-3d${suffix}`, { showScore: true, ...look }),
      race(`rule-timer-race-3d${suffix}`, { useTimer: true, timeLimit: 60, ...look }),
    ];
  }),
];
