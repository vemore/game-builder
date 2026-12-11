// Local browser smoke test of a themed game (GB-035). Not run by `npm test`, not in CI: it needs a
// Chromium (playwright-core) and the CC0 library of data/assets.
//
//   npm run smoke                       (node --import tsx tools/smoke/smoke.mjs)
//   npm run smoke -- --assets <dir>     another asset library (default: data/assets)
//   npm run smoke -- --vision <file>    pack-vision.json to merge (default: data/state/pack-vision.json)
//   npm run smoke -- --keep             keep the temporary data folder and print its path
//   GB_SMOKE_GAMES=race2d,maze npm run smoke   only these games of GAMES (GB-127: race2d, maze, shooter)
//
// It starts its own studio server in this process, on a temporary data folder and a random port,
// with the test hook ON (GB_TEST_HOOK, GB-042: the deployed container keeps it off), builds a
// themed platformer, a themed top-down game and a themed 3D island (GB-062: it must get a sky picture) through the wizard API (no AI call), opens the game in headless Chromium and
// plays it with held keys through window.__gbtest. It checks that:
//   1. the theme gave animated slots (assets.json) and the game created their animations
//      (anim_enemy, anim_coin) and has sprites playing them;
//   2. holding Right (+ Jump) moves the hero 150 px (waits up to 10 s for it, GB-080);
//   3. there is no console error, page error, failed request or game error message;
//   3b. games whose art is only rectangles of a sheet (GB-064: hero, enemy, items and scenery
//      cut out of the 1-Bit Pack and Platformer Art Pixel Redux) get textures the size of the
//      rectangle, not of the sheet, and play (set GB_SMOKE_SHOTS=<dir> to save screenshots);
//   3c. stomping an enemy of the themed platformer swaps it to `art_enemy_hurt` (GB-103);
//   4. the same works from the studio page: /play/<id>?gbtest=1 holds keys in the cross-origin
//      iframe through the studio side of the hook (skipped with a notice when apps/web/dist is
//      older than the hook: run `npm run build`).
//   4b. the companion's turn survives the page (GB-116): a scripted AI turn is started from the
//      studio chat, the page is reloaded during the turn (with the first reattachment refused, to
//      show the "connection lost" banner), and once the turn ends the answer, the reloaded game and
//      the new step are there. Uses a controllable runner, only for this case.
//   5. a game whose theme changes after generation (GB-070) ends up with the very slots and colours
//      of a game generated with that theme, for every theme of the library (sheet rectangles,
//      squashed enemies, borrowed coins, ground tiles, skies). No browser needed.
//   5b. themes follow the view (GB-110): a top-down-only theme is refused for a platformer
//      (400 errors:theme_view_mismatch); the assistant opens on three view cards and the
//      top-down view lists adventure, maze, shooter, arcade and other idea (skipped when apps/web/dist is stale).
//   5c. the theme panel (GB-098): Régler > Changer de thème > another card repaints the game, the
//      iframe reloads, assets.json has the new theme and the enemy still animates (skipped like 4).
//   6. 3D (GB-117, GB-118, GB-111: software WebGL, WebGL canvas not empty): a space explore-3d game is a plain with theme models as scenery, a
//      city race drives round a generated circuit in a closed loop (checkpoints, on track), and
//      changing the theme of an island game changes its world shape (space -> town: streets).
// Exit code 1 and the list of failures on any problem. Never touches the deployed data.
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { GENRE_VIEWS } from '@game-builder/shared';
import { api, makeTempDir, startStudio as startStudioServer } from './server.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? resolve(args[i + 1]) : null;
};
const assetsDir = option('assets') ?? join(ROOT, 'data', 'assets');
const visionFile = (() => {
  const given = option('vision');
  if (given) return given;
  const next = join(dirname(assetsDir), 'state', 'pack-vision.json');
  return existsSync(next) ? next : null;
})();
const keep = args.includes('--keep');

const THEME = 'grassland';
const failures = [];
const check = (ok, message) => {
  console.log(`${ok ? '  ok ' : '  FAIL'} ${message}`);
  if (!ok) failures.push(message);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Controls the scripted AI turn of the chat reattach scenario. */
const chatScript = { armed: false, gate: Promise.resolve(), open: () => undefined };

/** The studio of this run; its runner follows `chatScript`, the rest comes from server.mjs. */
async function startStudio(dataDir) {
  // No AI in the smoke test, except for the scripted turn of the chat reattach scenario (GB-116).
  const runner = {
    run: async (input) => {
      if (!chatScript.armed) return { outcome: 'error', error: 'no AI in the smoke test' };
      chatScript.armed = false;
      input.onEvent({ type: 'tool', name: 'Read', phase: 'start', path: 'src/main.js' });
      input.onEvent({ type: 'text', delta: 'Je regarde ton jeu. ' });
      await Promise.race([
        chatScript.gate,
        new Promise((resolve) => input.signal.addEventListener('abort', resolve, { once: true })),
      ]);
      if (input.signal.aborted) return { outcome: 'aborted', sessionId: null, finalText: '' };
      input.onEvent({ type: 'text', delta: "J'ai changé ton jeu." });
      // A harmless change so that the turn commits a step and the game reloads.
      const srcDir = join(input.gameDir, 'src');
      const file = readdirSync(srcDir).find((f) => f.endsWith('.js'));
      appendFileSync(join(srcDir, file), '\n// changed by the reattach smoke test\n');
      return { outcome: 'success', sessionId: 'smoke', finalText: "J'ai changé ton jeu." };
    },
  };
  return startStudioServer({ dataDir, assetsDir, visionFile, runner });
}

/** Genres played by the test: wizard answer, config values, keys held, animated slots expected. */
const GAMES = {
  platformer: {
    genre: 'platformer',
    values: {
      enemies: true,
      enemyCount: 6,
      collectCoins: true,
      coinCount: 20,
      useLives: false,
      useTimer: false,
      pitCount: 0,
    },
    keys: ['right', 'jump'],
    held: ['ArrowRight', 'Space'],
    animations: ['anim_enemy', 'anim_coin'],
  },
  topdown: {
    genre: 'topdown-adventure',
    // GB-110: a theme with a top-down view (grassland only has the side view).
    theme: 'space',
    values: { enemies: false, useLives: false, useTimer: false },
    keys: ['right'],
    held: ['ArrowRight'],
    animations: [],
  },
  // GB-062: a 3D game of the space theme must get the sky picture of its theme.
  explore3d: {
    dimension: '3d',
    genre: 'explore-3d',
    style: 'cartoon-3d',
    theme: 'space',
    values: { useLives: false, useTimer: false, collectCoins: false, reachTheEnd: false },
    keys: ['up'],
    held: ['ArrowUp'],
    animations: [],
    minMove: 3, // world units
    /** Distance of the hero from the spawn point (0, 0), whichever way the camera looks. */
    pos: (state) => Math.hypot(state.game.player.x, state.game.player.z),
    sky: true,
    // GB-117: the space theme is a plain with scenery models (the world shape follows the theme).
    world: 'plain',
  },
  // GB-118: a race on a generated circuit, driven in a closed loop (the hook says where to steer).
  race3d: {
    dimension: '3d',
    genre: 'race-3d',
    style: 'cartoon-3d',
    theme: 'city',
    values: { useTimer: false, laps: 3 },
    keys: ['up'],
    held: ['ArrowUp'],
    animations: [],
    minMove: 0.02 * 100, // progress points (lapsDone + progress, times 100)
    pos: (state) => (state.game.race.lapsDone + state.game.race.progress) * 100,
    sky: true,
    race: true,
  },
};
/**
 * Games whose art is only rectangles of a sheet (GB-064): the hero is a character of the pack and
 * the slots are filled from the hand-picked items of that pack alone (a theme that has it as its
 * main pack). `art` lists the textures the game must hold and their size in pixels.
 */
GAMES.sheetsPlatformer = {
  genre: 'platformer',
  style: 'pixel-art',
  theme: 'grassland',
  values: {
    enemies: true,
    enemyCount: 6,
    collectCoins: true,
    coinCount: 20,
    useLives: false,
    useTimer: false,
    pitCount: 0,
  },
  keys: ['right', 'jump'],
  held: ['ArrowRight', 'Space'],
  animations: [],
  sheets: {
    pack: 'kenney-platformer-art-pixel-redux',
    hero: 'kenney-platformer-art-pixel-redux/green',
    views: ['side'],
    art: { art_hero_idle_0: [17, 21], art_hero_walk_1: [16, 21], art_coin: [11, 11] },
    animated: ['enemy'],
  },
};
// GB-103: a pixel-art prairie whose enemy has a squashed picture (GB-068); the test stomps it.
GAMES.squashedPlatformer = {
  genre: 'platformer',
  style: 'pixel-art',
  theme: 'grassland',
  values: GAMES.platformer.values,
  keys: ['right', 'jump'],
  held: ['ArrowRight', 'Space'],
  animations: [],
  squashed: true,
};
GAMES.sheetsTopdown = {
  genre: 'topdown-adventure',
  style: 'pixel-art',
  theme: 'dungeon',
  values: { enemies: true, enemyCount: 4, useLives: false, useTimer: false },
  keys: ['right'],
  held: ['ArrowRight'],
  animations: [],
  sheets: {
    pack: 'kenney-1-bit-pack',
    hero: 'kenney-1-bit-pack/knight',
    views: ['topdown'],
    art: { art_hero_idle_0: [16, 16], art_gem: [16, 16] },
    animated: ['enemy'],
  },
};
// GB-065: a Pixel Shmup ship (nose up, facing `rotate-up`) as the hero of a top-down game.
GAMES.topdownShip = {
  genre: 'topdown-adventure',
  style: 'pixel-art',
  theme: 'space',
  values: { enemies: false, useLives: false, useTimer: false },
  keys: ['right'],
  held: ['ArrowRight'],
  animations: [],
  shipHero: 'kenney-pixel-shmup/0000',
};
// GB-127: the new genres of each view. The side race drives right from the start line (after the
// countdown) and must fly off a ramp; the maze walks down or right from the spawn cell (one of the
// two is always open) and its walls follow the theme; the shooter fires at its first wave.
GAMES.race2d = {
  genre: 'side-race',
  theme: 'grassland',
  values: {
    enemies: true,
    enemyCount: 3,
    collectCoins: true,
    useLives: false,
    useTimer: false,
    obstacleCount: 0,
    rampCount: 6,
  },
  keys: ['right'],
  held: ['ArrowRight'],
  animations: [],
  minMove: 400,
  sideRace: true,
};
GAMES.maze = {
  genre: 'maze',
  style: 'pixel-art',
  theme: 'dungeon',
  values: { enemies: false, useLives: false, useTimer: false, corridorWidth: 2, mazeSize: 6 },
  keys: ['right', 'down'],
  held: ['ArrowRight', 'ArrowDown'],
  animations: [],
  minMove: 50,
  /** Distance walked right plus down from the spawn cell (the top-left corner of the maze). */
  pos: (state) => state.game.player.x + state.game.player.y,
  mazeWall: 'wall',
};
GAMES.shooter = {
  genre: 'topdown-shooter',
  theme: 'space',
  values: {
    enemies: true,
    useLives: false,
    useTimer: false,
    enemyCount: 3,
    waveCount: 2,
    enemySpeed: 40,
  },
  keys: ['right', 'jump'],
  held: ['ArrowRight', 'Space'],
  animations: [],
  minMove: 100,
  shooter: true,
};
const MIN_MOVE = 150; // px the hero must travel (2D games)
const MOVE_TIMEOUT_MS = 10000; // software rendering in the iframe is slow: wait for the distance
const MOVE_TIMEOUT_3D_MS = 25000; // the 3D scenes render a few frames per second without a GPU

/** Where the hero is: x for the 2D games, distance from the spawn point for the 3D one. */
const positionOf = (game, state) => (game.pos ?? ((s) => s.game.player.x))(state);

/** Holds the keys until the hero has moved `minMove` (at most MOVE_TIMEOUT_MS); returns the state. */
async function holdUntilMoved(page, read, x0, game) {
  await page.evaluate((k) => window.__gbtest.hold(...k), game.keys);
  const deadline = Date.now() + (game.dimension === '3d' ? MOVE_TIMEOUT_3D_MS : MOVE_TIMEOUT_MS);
  let state = await read();
  while (positionOf(game, state) <= x0 + (game.minMove ?? MIN_MOVE) && Date.now() < deadline) {
    await sleep(250);
    // GB-142: the studio hook sends the keys once by postMessage; a message that reached the
    // iframe before the game listened is lost, so hold again (idempotent) while polling.
    await page.evaluate((k) => window.__gbtest.hold(...k), game.keys);
    state = await read();
  }
  return state;
}

/** The slots of a game made of rectangles of one sheet pack (GB-064), written into assets.json. */
async function applySheetSlots(dataDir, id, sheets, game) {
  const { heroSlotValue, HeroIndexSchema } = await import('@game-builder/shared');
  const { pickThemeSlots } = await import('../../apps/server/src/assets/theme-slots.ts');
  const read = (name) => JSON.parse(readFileSync(join(assetsDir, name), 'utf8'));
  const heroes = HeroIndexSchema.parse(read('heroes.json')).heroes;
  const hero = heroes.find((h) => h.id === sheets.hero);
  if (!hero)
    throw new Error(`hero ${sheets.hero} is not in heroes.json (run npm run assets:index)`);
  const manifest = read('manifest.json');
  const entries = (manifest.entries ?? manifest).filter((e) => e.library === sheets.pack);
  const packs = new Map(read('packs.json').packs.map((p) => [p.id, p]));
  const theme = {
    id: game.theme,
    dimension: '2d',
    style: game.style,
    views: sheets.views,
    mainPack: sheets.pack,
    packs: [sheets.pack],
    compatiblePacks: [],
  };
  const picked = pickThemeSlots(
    { style: game.style, theme, packs, entries, animations: [], views: sheets.views },
    ['enemy', 'coin', 'gem', 'decor', 'decor2'],
  );
  const file = join(dataDir, 'projects', id, 'game', 'assets.json');
  const current = JSON.parse(readFileSync(file, 'utf8'));
  writeFileSync(
    file,
    JSON.stringify({
      ...current,
      slots: { ...current.slots, ...picked, hero: heroSlotValue(hero) },
    }),
  );
  return picked;
}

/** View of a game of this genre for the first wizard step (GB-110). */
function viewOfGame(genre, dimension = '2d') {
  if (dimension === '3d') return '3d';
  return GENRE_VIEWS[genre]?.[0] ?? 'side';
}

/** A themed game made as the wizard does it. */
async function createThemedGame(base, game, dataDir) {
  const { project } = await api(base, 'POST', '/api/projects', { name: 'Test smoke', emoji: '🧪' });
  for (const [stepId, value] of [
    ['view', viewOfGame(game.genre, game.dimension)],
    ['genre', game.genre],
    ['style', game.style ?? 'cartoon'],
    ['theme', game.theme ?? THEME],
  ])
    await api(base, 'POST', `/api/projects/${project.id}/wizard`, { stepId, value });
  await api(base, 'POST', `/api/projects/${project.id}/generate`);
  // Enemies and coins on, a short level without pits, so the run of the test is deterministic.
  await api(base, 'PATCH', `/api/projects/${project.id}/config`, {
    values: game.values,
    commit: false,
  });
  if (game.shipHero)
    await api(base, 'PUT', `/api/projects/${project.id}/slots/hero`, { heroId: game.shipHero });
  if (game.sheets) await applySheetSlots(dataDir, project.id, game.sheets, game);
  return project.id;
}

/** Collects every sign of a problem of a page: console errors, page errors, failed requests. */
function watch(page, label, problems) {
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`${label} console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`${label} page error: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`${label} request failed: ${r.url()}`));
  page.on('response', (r) => {
    if (r.status() >= 400) problems.push(`${label} HTTP ${r.status()}: ${r.url()}`);
  });
}

/** Wait until the hook answers and the level exists. */
async function waitForLevel(page, getState) {
  const deadline = Date.now() + 45000;
  for (;;) {
    const state = await getState().catch(() => null);
    if (state?.game?.player && state.canvases?.length) return state;
    if (Date.now() > deadline) throw new Error('the game never started (no hero, no canvas)');
    await sleep(250);
  }
}

/**
 * The races only move once their "3, 2, 1" countdown is over (GB-127, GB-148, GB-153; race-3d:
 * status `countdown` then `playing`, and its 3D scene is slow under software rendering). Waits until the countdown is over and the race is
 * running, and returns that state: the distance is measured from there, never from the start of
 * the page (the car cannot move before). Gives up quietly after `timeoutMs`; the checks that
 * follow then report the real problem.
 */
async function waitForStart(page, read, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  let state = await read();
  while (Date.now() < deadline) {
    const { countdown, status } = state.game;
    if (!(countdown > 0) && (status === undefined || status === 'playing')) break;
    await sleep(200);
    state = await read();
  }
  return state;
}

/** Games made of rectangles of a sheet: textures as big as the rectangle, enemy animated or alive. */
function checkSheets(state, slots, game) {
  if (!game.sheets) return;
  for (const [key, size] of Object.entries(game.sheets.art)) {
    const found = state.phaser?.art?.[key];
    check(
      !!found && found[0] === size[0] && found[1] === size[1],
      `${key} is the rectangle of the sheet (${found?.join('x')}, expected ${size.join('x')})`,
    );
  }
  for (const key of game.sheets.animated) {
    const slot = slots[key];
    check(
      !!slot?.animation?.frames?.every((f) => f.w > 0),
      `slot ${key} is made of rectangles of ${game.sheets.pack}`,
    );
  }
  const playing = new Set(state.phaser?.scenes.flatMap((s) => s.animated.map((a) => a.anim)));
  check(playing.has('anim_enemy'), `the enemy cut from the sheet plays anim_enemy`);
}

function checkAnimations(state, slots, game) {
  checkSheets(state, slots, game);
  if (!game.animations.length) return;
  const animated = Object.entries(slots)
    .filter(([, slot]) => slot.animation?.frames?.length > 1)
    .map(([key]) => key);
  check(
    animated.includes('enemy') && animated.includes('coin'),
    `theme ${THEME}: animated slots enemy and coin in assets.json (${animated.join(', ')})`,
  );
  const known = state.phaser?.animations ?? [];
  for (const key of ['anim_enemy', 'anim_coin'])
    check(known.includes(key), `the game created ${key}`);
  const playing = new Set(state.phaser?.scenes.flatMap((s) => s.animated.map((a) => a.anim)));
  check(
    playing.has('anim_enemy') && playing.has('anim_coin'),
    `sprites play anim_enemy and anim_coin (${[...playing].join(', ')})`,
  );
}

/** GB-065: a ship hero is read as `rotate-up`, its picture is loaded and the sprite turns toward the walk. */
function checkShip(state, slots, game) {
  if (!game.shipHero) return;
  check(
    slots.hero?.facing === 'rotate-up',
    `the ship is indexed as rotate-up (${slots.hero?.facing})`,
  );
  const hero = state.game?.hero;
  check(hero?.facing === 'rotate-up', `the game keeps the facing rotate-up (${hero?.facing})`);
  check(/^art_hero_/.test(hero?.texture ?? ''), `the ship picture is loaded (${hero?.texture})`);
  // Walking right (angle 0) plus the quarter turn of a nose-up picture.
  check(
    Math.abs((hero?.rotation ?? 0) - Math.PI / 2) < 0.2,
    `the ship is turned toward the walk (rotation ${hero?.rotation})`,
  );
}

/** A themed 3D game gets the sky picture of its theme and uses it as the background (GB-062). */
function checkSky(state, slots, game) {
  if (!game.sky) return;
  check(
    /^\/assets\/kenney-skyboxes-[a-z0-9-]+\/Skyboxes\/[^/]+\.png$/.test(slots.sky?.url ?? ''),
    `theme ${game.theme}: sky slot in assets.json (${slots.sky?.url})`,
  );
  check(state.game.skyPicture === true, 'the game shows the sky picture as its background');
}

/** GB-117: the world shape of the theme and the scenery models actually placed. */
function checkWorld(state, game) {
  if (!game.world) return;
  const world = state.game.world;
  check(world?.layout === game.world, `theme ${game.theme}: world shape ${world?.layout}`);
  check(
    (world?.decorModels ?? 0) > 0,
    `the scenery uses glTF models of the theme (${world?.decorModels} models, ${world?.decorPrimitives} primitives)`,
  );
}

/**
 * GB-118: drives the race in a closed loop. The hook reports `steer` (positive: hold left); the
 * car must stay on the circuit, pass its checkpoints and complete a lap, with no error.
 */
async function checkRaceDrive(page, game) {
  if (!game.race) return;
  const read = () => page.evaluate(() => window.__gbtest.state());
  let state = await read();
  const deadline = Date.now() + 90000;
  let offTrack = 0;
  let samples = 0;
  let best = 0;
  let sawMiddle = false;
  while (Date.now() < deadline) {
    const race = state.game.race;
    best = Math.max(best, race.lapsDone + race.progress);
    if (race.checkpoint >= 3 && race.lapsDone === 0) sawMiddle = true;
    if (race.lapsDone >= 1) break;
    samples++;
    if (!race.onTrack) offTrack++;
    const keys = ['up'];
    if (race.steer > 0.15) keys.push('left');
    else if (race.steer < -0.15) keys.push('right');
    await page.evaluate((k) => window.__gbtest.setKeys(k), keys);
    await sleep(120);
    state = await read();
  }
  await page.evaluate(() => window.__gbtest.release());
  const race = state.game.race;
  check(
    race.lapsDone >= 1 && race.bestLap > 0,
    `a full lap of the circuit is counted (lap ${race.lap}/${race.laps}, best ${race.bestLap} s)`,
  );
  check(sawMiddle, 'the checkpoints were passed on the way, before the lap was counted');
  check(
    offTrack <= samples * 0.15,
    `the car stayed on the circuit (${offTrack}/${samples} samples off track)`,
  );
}

/** GB-127: the side race starts after its countdown, the kart flies off a ramp, rivals race too. */
async function checkSideRace(page, game) {
  if (!game.sideRace) return;
  const read = () => page.evaluate(() => window.__gbtest.state());
  let state = await read();
  check(state.game.track.ramps > 0, `the track has ramps (${state.game.track.ramps})`);
  check(state.game.rivals.length === 3, `three rivals line up (${state.game.rivals.length})`);
  await page.evaluate(() => window.__gbtest.hold('right'));
  const deadline = Date.now() + 30000;
  let flew = false;
  while (Date.now() < deadline && state.game.status === 'playing') {
    if (state.game.player.onGround === false) flew = true;
    if (flew && state.game.raceTime > 3) break;
    await sleep(100);
    state = await read();
  }
  await page.evaluate(() => window.__gbtest.release());
  check(flew, `the kart left the ground on a ramp (x ${state.game.player.x})`);
  check(
    state.game.raceTime > 0,
    `the race clock runs after the countdown (${state.game.raceTime} s)`,
  );
  check(
    state.game.rivals.some((x) => x > state.game.track.startX),
    `the rivals drive too (${state.game.rivals.join(', ')})`,
  );
}

/** GB-127: the walls of the maze follow the theme (dungeon: walls), the hero walks its corridors. */
function checkMaze(state, game) {
  if (!game.mazeWall) return;
  const map = state.game.map;
  check(map?.wall === game.mazeWall, `theme ${game.theme}: maze walls ${map?.wall}`);
  check((map?.pathLength ?? 0) > 10, `the exit is far from the spawn (${map?.pathLength} tiles)`);
}

/** GB-127: holding fire shoots at the first wave; the auto aim beats monsters. */
async function checkShooter(page, game) {
  if (!game.shooter) return;
  const read = () => page.evaluate(() => window.__gbtest.state());
  await page.evaluate(() => window.__gbtest.hold('jump'));
  const deadline = Date.now() + 30000;
  let state = await read();
  while (Date.now() < deadline && state.game.kills < 2 && state.game.status === 'playing') {
    await sleep(200);
    state = await read();
  }
  await page.evaluate(() => window.__gbtest.release());
  check(state.game.shots > 0, `the hero shoots (${state.game.shots} shots)`);
  check(state.game.wave >= 1, `a wave of monsters came (wave ${state.game.wave})`);
  check(state.game.kills >= 2, `the shots beat monsters (${state.game.kills} beaten)`);
}

/**
 * GB-103: stomping an enemy of a themed game swaps it to the squashed picture of the theme
 * (`art_enemy_hurt`, GB-068). Only for platformers whose theme has one (hurtUrl in assets.json).
 */
async function checkSquashed(page, slots, game) {
  if (!game.squashed) return;
  check(!!slots.enemy?.hurtUrl, `theme ${THEME}: the enemy slot has a hurtUrl`);
  const result = await page.evaluate(() => {
    const phaser = window.__gbtest.phaser();
    const scene = phaser?.scene.getScenes(true).find((s) => typeof s.touchEnemy === 'function');
    const sprite = scene?.walkers?.getChildren().find((e) => e.enemy?.alive);
    if (!sprite) return { error: 'no living walker' };
    const before = sprite.texture.key;
    const loaded = phaser.textures.exists('art_enemy_hurt');
    // A stomp: the hero falls onto the enemy from above.
    const p = scene.player.body;
    p.position.y += sprite.body.top + 5 - p.bottom;
    p.velocity.y = 200;
    scene.touchEnemy(sprite);
    return { before, loaded, after: sprite.texture.key, alive: sprite.enemy.alive };
  });
  check(!result.error, `a living enemy to stomp (${result.error ?? 'found'})`);
  if (result.error) return;
  check(result.loaded, 'the texture art_enemy_hurt is loaded');
  check(
    result.before !== 'art_enemy_hurt' && result.after === 'art_enemy_hurt' && !result.alive,
    `the stomped enemy shows art_enemy_hurt (${result.before} -> ${result.after})`,
  );
}

/**
 * GB-111: a 3D game must really render with the software WebGL of the test browser: a WebGL
 * canvas exists and the picture is not a flat colour (a blank canvas compresses to a tiny PNG).
 */
async function checkWebglCanvas(page, game) {
  if (game.dimension !== '3d') return;
  const webgl = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    if (!c) return false;
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  });
  check(webgl, 'the 3D game draws on a WebGL canvas');
  const shot = await page.screenshot();
  check(shot.length > 8000, `the 3D canvas is not empty (${shot.length} bytes)`);
}

async function playDirect(browser, base, id, slots, game) {
  console.log('Game page (/games/<id>/index.html?gbtest=1)');
  const problems = [];
  const page = await browser.newPage({ viewport: { width: 960, height: 560 } });
  watch(page, 'game', problems);
  await page.goto(`${base}/games/${id}/index.html?lang=fr&gbtest=1`);
  const read = () => page.evaluate(() => window.__gbtest.state());
  const first = await waitForLevel(page, read);
  check(true, 'the hook answers and the level exists');
  checkAnimations(first, slots, game);
  if (process.env.GB_SMOKE_SHOTS && game.sheets) {
    await sleep(800);
    await page.screenshot({ path: join(process.env.GB_SMOKE_SHOTS, `${id}.png`) });
  }

  checkSky(first, slots, game);
  checkWorld(first, game);
  checkMaze(first, game);
  const started = game.sideRace || game.race ? await waitForStart(page, read) : first;
  const x0 = positionOf(game, started);
  const held = await holdUntilMoved(page, read, x0, game);
  check(
    game.held.every((k) => held.held.includes(k)),
    `held keys reported (${held.held.join(', ')})`,
  );
  checkShip(held, slots, game);
  await checkSquashed(page, slots, game);
  check(
    positionOf(game, held) > x0 + (game.minMove ?? MIN_MOVE),
    `the held keys moved the hero (${x0} -> ${positionOf(game, held)})`,
  );
  await checkWebglCanvas(page, game);
  await page.evaluate(() => window.__gbtest.release());
  await checkRaceDrive(page, game);
  await checkSideRace(page, game);
  await checkShooter(page, game);
  const released = await read();
  check(released.held.length === 0, 'release() lets go of every key');
  check(
    released.errors.length === 0,
    `no error reported by the game (${released.errors.join('; ')})`,
  );
  await page.close();
  return problems;
}

async function playFromStudio(browser, base, id, slots, game) {
  console.log('Studio page (/play/<id>?gbtest=1, cross-origin iframe)');
  const problems = [];
  const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
  watch(page, 'studio', problems);
  await page.goto(`${base}/play/${id}?gbtest=1`);
  await page
    .waitForFunction(() => Boolean(window.__gbtest), null, { timeout: 15000 })
    .catch(() => null);
  if (!(await page.evaluate(() => Boolean(window.__gbtest)))) {
    console.log(
      '  skipped: the built studio (apps/web/dist) has no test hook yet, run `npm run build`',
    );
    await page.close();
    return problems;
  }
  const read = () => page.evaluate(() => window.__gbtest.state());
  const first = await waitForLevel(page, read);
  check(true, 'the studio page reaches the game in the iframe');
  checkAnimations(first, slots, game);
  checkSky(first, slots, game);
  const started = game.sideRace || game.race ? await waitForStart(page, read) : first;
  const x0 = positionOf(game, started);
  const held = await holdUntilMoved(page, read, x0, game);
  check(
    positionOf(game, held) > x0 + (game.minMove ?? MIN_MOVE),
    `held keys move the hero inside the iframe (${x0} -> ${positionOf(game, held)})`,
  );
  await page.evaluate(() => window.__gbtest.release());
  await page.close();
  return problems;
}

/**
 * A canvas game (arcade) with a hero of a sheet that needs a keyColor (Pixel Redux): the images
 * must be loaded with CORS or the cutting canvas is tainted and the game never starts (GB-064).
 */
async function playArcadeKeyedHero(
  browser,
  base,
  heroId = 'kenney-platformer-art-pixel-redux/blue',
) {
  const ship = heroId.startsWith('kenney-pixel-shmup/');
  console.log(
    `== arcade canvas game, ${ship ? 'ship hero (rotate-up)' : 'hero with a keyColor'} ==`,
  );
  const problems = [];
  const { project } = await api(base, 'POST', '/api/projects', {
    name: 'Test arcade',
    emoji: '🧪',
  });
  for (const [stepId, value] of [
    ['view', ship ? 'topdown' : 'side'],
    ['genre', 'arcade'],
    ['style', 'pixel-art'],
    ['theme', ship ? 'space' : THEME],
  ])
    await api(base, 'POST', `/api/projects/${project.id}/wizard`, { stepId, value });
  await api(base, 'POST', `/api/projects/${project.id}/generate`);
  await api(base, 'PUT', `/api/projects/${project.id}/slots/hero`, {
    heroId,
  });
  const page = await browser.newPage({ viewport: { width: 960, height: 560 } });
  watch(page, 'arcade', problems);
  // The game swallows a tainted-canvas error (it shows the cell with its background), so record
  // what getImageData does: a lost CORS loading shows up as a SecurityError here.
  await page.addInitScript(() => {
    const read = CanvasRenderingContext2D.prototype.getImageData;
    window.__gbReads = { ok: 0, failed: [] };
    // GB-065: a `rotate-up` ship is drawn nose up as it is, a `rotate` figure gets a quarter turn.
    window.__gbQuarterTurns = 0;
    const rotate = CanvasRenderingContext2D.prototype.rotate;
    CanvasRenderingContext2D.prototype.rotate = function (angle) {
      if (angle === -Math.PI / 2) window.__gbQuarterTurns += 1;
      return rotate.call(this, angle);
    };
    CanvasRenderingContext2D.prototype.getImageData = function (...args) {
      try {
        const pixels = read.apply(this, args);
        window.__gbReads.ok += 1;
        return pixels;
      } catch (e) {
        window.__gbReads.failed.push(String(e?.name ?? e));
        throw e;
      }
    };
  });
  await page.goto(`${base}/games/${project.id}/index.html?lang=fr&gbtest=1`);
  await page.waitForFunction(() => Boolean(window.__gbtest), null, { timeout: 15000 });
  await sleep(2500);
  const state = await page.evaluate(() => window.__gbtest.state());
  check(
    state.errors.length === 0,
    `the canvas game cut the keyed hero without error (${state.errors.join('; ')})`,
  );
  const reads = await page.evaluate(() => window.__gbReads);
  check(
    reads.failed.length === 0 && (ship || reads.ok > 0),
    `the hero cells are keyed from untainted canvases (${reads.ok} read, failed: ${reads.failed.join(', ') || 'none'})`,
  );
  if (ship) {
    const turns = await page.evaluate(() => window.__gbQuarterTurns);
    check(
      turns === 0,
      `the rotate-up ship is drawn on the paddle without a quarter turn (${turns})`,
    );
  }
  const shot = await page.screenshot({
    ...(process.env.GB_SMOKE_SHOTS
      ? { path: join(process.env.GB_SMOKE_SHOTS, `${project.id}-arcade${ship ? '-ship' : ''}.png`) }
      : {}),
  });
  check(shot.length > 4500, `the canvas game draws something (${shot.length} bytes)`);
  await page.close();
  return problems;
}

/** GB-070: going through every theme gives, at each step, what a new game of that theme gets. */
/**
 * GB-116: the companion's turn does not depend on the page. A scripted turn waits on a gate; the
 * page is reloaded meanwhile (first reattachment refused), then the gate opens.
 */
async function checkChatReattach(browser, base, dataDir) {
  console.log('== chat reattach (GB-116) ==');
  const problems = [];
  const id = await createThemedGame(base, GAMES.topdown, dataDir);
  // The studio shows the chat only once the wizard is complete.
  for (const [stepId, value] of [
    ['hero', 'library'],
    ['rules', 'reach-the-end'],
  ])
    await api(base, 'POST', `/api/projects/${id}/wizard`, { stepId, value });
  chatScript.gate = new Promise((resolve) => (chatScript.open = resolve));
  chatScript.armed = true;
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: 'fr-FR',
  });
  const page = await context.newPage();
  const noise = /ERR_FAILED|\/chat\/stream/;
  page.on('console', (m) => {
    if (m.type() === 'error' && !noise.test(m.text()))
      problems.push(`reattach console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`reattach page error: ${e.message}`));
  const shots = process.env.GB_SMOKE_SHOTS;
  const shot = (name) =>
    shots ? page.screenshot({ path: join(shots, `chat-reattach-${name}.png`) }) : undefined;
  const frameSrc = () => page.locator('iframe').first().getAttribute('src');
  try {
    await page.goto(`${base}/studio/${id}`);
    const box = page.getByLabel('Ton message');
    await box.waitFor({ timeout: 20000 });
    await box.fill('Change un petit truc');
    await page.getByRole('button', { name: 'Envoyer' }).click();
    const progress = page.locator('.progress');
    await progress.waitFor({ timeout: 10000 });
    check(true, 'the progress shows while the turn runs');
    await shot('1-running');

    // Reload during the turn; the first reattachment is refused (connection lost).
    const srcBefore = await frameSrc();
    let refused = 0;
    await page.route('**/chat/stream**', (route) => {
      if (refused++ === 0) return route.abort();
      return route.continue();
    });
    await page.reload();
    await page.locator('.chat__connection').waitFor({ timeout: 10000 });
    check(true, 'the "connection lost" banner shows while reconnecting');
    await shot('2-reconnecting');
    await progress.waitFor({ timeout: 15000 });
    await page.locator('.chat__connection').waitFor({ state: 'detached', timeout: 15000 });
    check(true, 'the studio reattached to the running turn and the progress is back');
    await page.unroute('**/chat/stream**');
    await shot('3-reattached');
    const bubble = page.getByText('Je regarde ton jeu.');
    check((await bubble.count()) > 0, 'the answer bubble is rebuilt from the replay');

    chatScript.open();
    await page
      .locator('.bubble', { hasText: "J'ai changé ton jeu." })
      .first()
      .waitFor({ timeout: 20000 });
    check(true, 'the final answer appears after the gate opens');
    await progress.waitFor({ state: 'detached', timeout: 10000 });
    await page.waitForFunction(
      (before) => document.querySelector('iframe')?.getAttribute('src') !== before,
      srcBefore ?? '',
      { timeout: 10000 },
    );
    check(true, 'the game iframe reloaded after the turn');
    await shot('4-done');
    const history = await api(base, 'GET', `/api/projects/${id}/history`);
    check(
      history.steps.some((step) => step.kind === 'ai'),
      'the history has the AI step of the turn',
    );
    const turn = await api(base, 'GET', `/api/projects/${id}/chat/turn`);
    check(turn.turn?.state === 'ended', 'the server reports the turn as ended');
  } catch (e) {
    await shot('fail');
    throw e;
  } finally {
    chatScript.armed = false;
    chatScript.open();
    await context.close();
  }
  return problems;
}

/** GB-110: a theme that exists only in another view is refused by the server (no browser). */
async function checkThemeViews(base) {
  console.log('== themes follow the view of the game (GB-110) ==');
  const ids = async (genre) =>
    (await api(base, 'GET', `/api/themes?dimension=2d&style=pixel-art&genre=${genre}`)).themes.map(
      (t) => t.id,
    );
  const side = await ids('platformer');
  const top = await ids('topdown-adventure');
  const onlyTop = top.find((id) => !side.includes(id));
  if (!onlyTop) {
    console.log('  skipped: no pixel-art theme with a top-down view only in this library');
    return;
  }
  const { project } = await api(base, 'POST', '/api/projects', { name: 'Vue', emoji: '🧪' });
  for (const [stepId, value] of [
    ['view', 'side'],
    ['genre', 'platformer'],
    ['style', 'pixel-art'],
  ])
    await api(base, 'POST', `/api/projects/${project.id}/wizard`, { stepId, value });
  const res = await fetch(`${base}/api/projects/${project.id}/wizard`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ stepId: 'theme', value: onlyTop }),
  });
  const body = await res.json().catch(() => ({}));
  check(
    res.status === 400 && body.error?.messageKey === 'errors:theme_view_mismatch',
    `the top-down theme "${onlyTop}" is refused for a platformer (${res.status} ${body.error?.messageKey})`,
  );
}

/** GB-110: the first step of the assistant has three cards and filters the genres by view. */
async function checkViewStep(browser, base) {
  console.log('== assistant: the view comes first (GB-110) ==');
  const problems = [];
  const { project } = await api(base, 'POST', '/api/projects', { name: 'Vue 1', emoji: '🧪' });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  watch(page, 'view step', problems);
  try {
    await page.goto(`${base}/studio/${project.id}`);
    await page.getByRole('radio', { name: /2D vue du dessus/ }).waitFor({ timeout: 20000 });
    check((await page.getByRole('radio').count()) === 3, 'the first step has three cards');
    await page.getByRole('radio', { name: /2D vue du dessus/ }).click();
    await page.getByRole('radio', { name: /Aventure vue du dessus/ }).waitFor({ timeout: 10000 });
    const names = await page
      .getByRole('radio')
      .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
    check(
      names.length === 5 &&
        names.some((n) => /Aventure vue du dessus/.test(n)) &&
        names.some((n) => /Labyrinthe/.test(n)) &&
        names.some((n) => /Tir vue du dessus/.test(n)) &&
        names.some((n) => /Arcade/.test(n)) &&
        names.some((n) => /Autre idée/.test(n)),
      `top-down view: adventure, maze, shooter (GB-127), arcade and other idea (${names.length} cards)`,
    );
  } finally {
    await page.close();
  }
  return problems;
}

/** GB-098: change the theme from Régler, the game reloads with the new theme (three kinds of game). */
async function checkThemePanel(browser, base, dataDir) {
  console.log('== studio: change the theme from Régler (GB-098) ==');
  const problems = [];
  const cases = [
    { name: 'platformer', dimension: '2d', genre: 'platformer', style: 'pixel-art' },
    { name: 'topdown', dimension: '2d', genre: 'topdown-adventure', style: 'pixel-art' },
    { name: 'explore3d', dimension: '3d', genre: 'explore-3d', style: 'cartoon-3d' },
    { name: 'race3d', dimension: '3d', genre: 'race-3d', style: 'cartoon-3d' },
  ];
  for (const game of cases) {
    const query = new URLSearchParams({
      dimension: game.dimension,
      genre: game.genre,
      style: game.style,
    });
    const ids = (await api(base, 'GET', `/api/themes?${query}`)).themes.map((t) => t.id);
    if (ids.length < 2) {
      console.log(`  skipped ${game.name}: fewer than two themes in the library`);
      continue;
    }
    const id = await createThemedGame(base, { ...game, values: {}, theme: ids[0] }, dataDir);
    // The studio asks for the game config once the rules are answered (a finished wizard).
    await api(base, 'POST', `/api/projects/${id}/wizard`, {
      stepId: 'rules',
      value: game.dimension === '3d' ? 'score' : 'reach-the-end',
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    watch(page, `theme panel ${game.name}`, problems);
    const shots = process.env.GB_SMOKE_SHOTS;
    try {
      await page.goto(`${base}/studio/${id}?gbtest=1`);
      await page.getByRole('tab', { name: /Régler/ }).click({ timeout: 20000 });
      const change = page.getByRole('button', { name: 'Changer de thème' });
      const there = await change.waitFor({ timeout: 5000 }).then(
        () => true,
        () => false,
      );
      if (!there) {
        console.log(
          '  skipped: the built studio (apps/web/dist) has no theme panel, run npm run build',
        );
        problems.length = 0;
        return problems;
      }
      const frame = await page.locator('iframe').first().elementHandle();
      await change.click();
      // Another theme than the current one: the first enabled card.
      const cards = page.locator('.theme-picker .choice button.choice__pick:not([disabled])');
      await cards.first().waitFor({ timeout: 15000 });
      if (shots) await page.screenshot({ path: join(shots, `theme-panel-${game.name}-open.png`) });
      await cards.first().click();
      await page.waitForFunction((el) => !el.isConnected, frame, { timeout: 15000 });
      check(true, `${game.name}: the game iframe reloaded after the theme change`);
      const assets = JSON.parse(
        readFileSync(join(dataDir, 'projects', id, 'game', 'assets.json'), 'utf8'),
      );
      check(
        Boolean(assets.theme) && assets.theme !== ids[0],
        `${game.name}: assets.json has the new theme (${ids[0]} -> ${assets.theme})`,
      );
      await page
        .waitForFunction(() => Boolean(window.__gbtest), null, { timeout: 15000 })
        .catch(() => null);
      if (await page.evaluate(() => Boolean(window.__gbtest))) {
        const read = () => page.evaluate(() => window.__gbtest.state());
        const state = await waitForLevel(page, read);
        check(!state.errors?.length, `${game.name}: the reloaded game has no error`);
        // The enemy of the new theme animates when its slot says so.
        const animatedEnemy = (assets.slots.enemy?.animation?.frames?.length ?? 0) > 1;
        if (animatedEnemy)
          check(
            (state.phaser?.animations ?? []).includes('anim_enemy'),
            `${game.name}: the reloaded game created anim_enemy`,
          );
      }
      if (shots) await page.screenshot({ path: join(shots, `theme-panel-${game.name}-done.png`) });
    } finally {
      await page.close();
    }
  }
  return problems;
}

/** GB-117: changing the theme of an island game gives the world shape of the new theme. */
async function checkWorldFollowsTheme(base, dataDir) {
  console.log('== the world shape follows the theme (GB-117) ==');
  const query = new URLSearchParams({ dimension: '3d', genre: 'explore-3d', style: 'cartoon-3d' });
  const ids = (await api(base, 'GET', `/api/themes?${query}`)).themes.map((t) => t.id);
  const from = ids.find((id) => id === 'space') ?? null;
  const to = ids.find((id) => id === 'town' || id === 'city') ?? null;
  if (!from || !to) {
    console.log('  skipped: no space and town/city 3D themes in this library');
    return;
  }
  const id = await createThemedGame(
    base,
    { dimension: '3d', genre: 'explore-3d', style: 'cartoon-3d', theme: from, values: {} },
    dataDir,
  );
  const layout = () =>
    JSON.parse(
      readFileSync(join(dataDir, 'projects', id, 'game', 'game.config.json'), 'utf8'),
    ).params.find((p) => p.key === 'worldLayout')?.value;
  check(layout() === 'plain', `${from}: worldLayout is plain (${layout()})`);
  await api(base, 'POST', `/api/projects/${id}/wizard`, { stepId: 'theme', value: to });
  check(layout() === 'streets', `${to}: worldLayout is streets after the change (${layout()})`);
}

async function checkThemeSwitches(base, dataDir) {
  console.log('== theme changed after generation ==');
  const seen = { rects: 0, hurt: 0, sky: 0, ground: 0 };
  const look = (id) => {
    const read = (f) => JSON.parse(readFileSync(join(dataDir, 'projects', id, 'game', f), 'utf8'));
    const colours = read('game.config.json').params.filter((p) => p.type === 'color');
    const { slots, theme } = read('assets.json');
    const sorted = Object.entries(slots).sort(([a], [b]) => (a < b ? -1 : 1));
    return { slots, text: JSON.stringify([theme, sorted, colours.map((p) => [p.key, p.value])]) };
  };
  for (const [dimension, genre, style] of [
    ['2d', 'platformer', 'pixel-art'],
    ['2d', 'topdown-adventure', 'pixel-art'],
    ['2d', 'platformer', 'hand-drawn'],
    ['2d', 'topdown-adventure', 'hand-drawn'],
    ['3d', 'explore-3d', 'cartoon-3d'],
    ['3d', 'explore-3d', 'low-poly'],
    ['3d', 'race-3d', 'cartoon-3d'],
  ]) {
    const query = new URLSearchParams({ dimension, genre, style });
    const ids = (await api(base, 'GET', `/api/themes?${query}`)).themes.map((t) => t.id);
    if (!ids.length) continue;
    const make = (theme) => createThemedGame(base, { dimension, genre, style, theme, values: {} });
    const switched = await make(ids[0]);
    const different = [];
    for (const theme of [...ids.slice(1), ids[0]]) {
      await api(base, 'POST', `/api/projects/${switched}/wizard`, {
        stepId: 'theme',
        value: theme,
      });
      const now = look(switched);
      if (now.text !== look(await make(theme)).text) different.push(theme);
      for (const [key, slot] of Object.entries(now.slots)) {
        if (slot.animation?.frames.some((f) => f.w)) seen.rects++;
        if (slot.hurtUrl) seen.hurt++;
        if (key === 'sky') seen.sky++;
        if (key === 'ground') seen.ground++;
      }
    }
    check(
      different.length === 0,
      `${genre} ${style}: ${ids.length} themes, changed = generated (${different.join(', ') || 'all'})`,
    );
  }
  console.log(`  slots met: ${JSON.stringify(seen)}`);
}

/**
 * GB-154: fail early, with the library to blame, when a game of the run needs a theme that the asset
 * library does not offer for its style and view (the repository's own data/assets may lack the
 * packs of the 3D city; the full profile or --assets ~/docker/game-builder/data/assets has them).
 */
async function checkGameThemes(base) {
  const picked = process.env.GB_SMOKE_GAMES?.split(',').filter(Boolean);
  const wanted = Object.entries(GAMES).filter(
    ([name, game]) => game.theme && (!picked || picked.includes(name)),
  );
  const missing = [];
  for (const [name, game] of wanted) {
    const query = new URLSearchParams({
      dimension: game.dimension ?? '2d',
      genre: game.genre,
      style: game.style ?? 'cartoon',
      view: viewOfGame(game.genre, game.dimension),
    });
    const { themes } = await api(base, 'GET', `/api/themes?${query}`);
    if (!themes.some((t) => t.id === game.theme))
      missing.push(`${name} (theme "${game.theme}", ${game.style ?? 'cartoon'})`);
  }
  if (missing.length)
    throw new Error(
      `the asset library ${assetsDir} lacks the themes of: ${missing.join(', ')}. ` +
        'Use a library of the full profile (npm run assets:setup / assets:download:full) or ' +
        'pass --assets ~/docker/game-builder/data/assets; GB_SMOKE_GAMES=<names> limits the run to other games.',
    );
}

const temp = await makeTempDir('gb-smoke-');
const dataDir = temp.dir;
let studio;
let browser;
try {
  if (!existsSync(join(assetsDir, 'manifest.json')))
    throw new Error(
      `no asset library at ${assetsDir} (run npm run assets:setup, or pass --assets <dir>)`,
    );
  console.log(`Studio on a temporary data folder, test hook on; library ${assetsDir}`);
  studio = await startStudio(dataDir);
  const themes = (await api(studio.base, 'GET', '/api/themes')).themes;
  if (!themes.some((t) => t.id === THEME))
    throw new Error(`theme "${THEME}" is not in the asset index of ${assetsDir}`);

  await checkGameThemes(studio.base);

  const only = process.env.GB_SMOKE_ONLY; // 'chat': only the chat reattach scenario, 'ui': only the studio pages of GB-110 / GB-098 (dev aid)
  // GB_SMOKE_GAMES=race2d,maze: only these games of GAMES, nothing else (dev aid).
  const pickedGames = process.env.GB_SMOKE_GAMES?.split(',').filter(Boolean);
  if (!only && !pickedGames) await checkThemeSwitches(studio.base, dataDir);
  if (!only && !pickedGames) await checkThemeViews(studio.base);
  if (!only && !pickedGames) await checkWorldFollowsTheme(studio.base, dataDir);

  // Headless needs no display; a stale DISPLAY makes the GPU process hang. Software WebGL.
  const { DISPLAY: _display, ...env } = process.env;
  browser = await chromium.launch({
    headless: true,
    env,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ],
  });
  const problems = [];
  const games = Object.entries(GAMES).filter(
    ([name]) => !pickedGames || pickedGames.includes(name),
  );
  for (const [name, game] of only ? [] : games) {
    console.log(`== ${name} ==`);
    const id = await createThemedGame(studio.base, game, dataDir);
    const slots = JSON.parse(
      readFileSync(join(dataDir, 'projects', id, 'game', 'assets.json'), 'utf8'),
    ).slots;
    problems.push(...(await playDirect(browser, studio.base, id, slots, game)));
    problems.push(...(await playFromStudio(browser, studio.base, id, slots, game)));
  }
  if (only !== 'ui' && !pickedGames)
    problems.push(...(await checkChatReattach(browser, studio.base, dataDir)));
  if ((!only || only === 'ui') && !pickedGames) {
    problems.push(...(await checkViewStep(browser, studio.base)));
    problems.push(...(await checkThemePanel(browser, studio.base, dataDir)));
  }
  if (!only && !pickedGames) {
    problems.push(...(await playArcadeKeyedHero(browser, studio.base)));
    problems.push(...(await playArcadeKeyedHero(browser, studio.base, 'kenney-pixel-shmup/0004')));
  }
  check(
    problems.length === 0,
    `no console error, page error or failed request${problems.length ? `:\n      ${problems.join('\n      ')}` : ''}`,
  );
} catch (err) {
  failures.push(String(err?.message ?? err));
  console.error(`  FAIL ${err?.stack ?? err}`);
} finally {
  await browser?.close();
  await studio?.app.close();
  if (keep) console.log(`kept ${dataDir}`);
  else temp.remove();
}
if (failures.length) {
  console.error(`\nSmoke test FAILED (${failures.length}):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('\nSmoke test passed.');
