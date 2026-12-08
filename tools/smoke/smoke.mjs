// Local browser smoke test of a themed game (GB-035). Not run by `npm test`, not in CI: it needs a
// Chromium (playwright-core) and the CC0 library of data/assets.
//
//   npm run smoke                       (node --import tsx tools/smoke/smoke.mjs)
//   npm run smoke -- --assets <dir>     another asset library (default: data/assets)
//   npm run smoke -- --vision <file>    pack-vision.json to merge (default: data/state/pack-vision.json)
//   npm run smoke -- --keep             keep the temporary data folder and print its path
//
// It starts its own studio server in this process, on a temporary data folder and a random port,
// with the test hook ON (GB_TEST_HOOK, GB-042: the deployed container keeps it off), builds a
// themed platformer, a themed top-down game and a themed 3D island (GB-062: it must get a sky picture) through the wizard API (no AI call), opens the game in headless Chromium and
// plays it with held keys through window.__gbtest. It checks that:
//   1. the theme gave animated slots (assets.json) and the game created their animations
//      (anim_enemy, anim_coin) and has sprites playing them;
//   2. holding Right (+ Jump) moves the hero 150 px (waits up to 10 s for it, GB-080);
//   3. there is no console error, page error, failed request or game error message;
//   4. the same works from the studio page: /play/<id>?gbtest=1 holds keys in the cross-origin
//      iframe through the studio side of the hook (skipped with a notice when apps/web/dist is
//      older than the hook: run `npm run build`).
// Exit code 1 and the list of failures on any problem. Never touches the deployed data.
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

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

async function startStudio(dataDir) {
  const { buildApp } = await import('../../apps/server/src/app.ts');
  const { loadServerConfig } = await import('../../apps/server/src/config.ts');
  const { DEFAULT_QUOTA_CONFIG, QuotaGuard } = await import('@game-builder/quota');
  const config = loadServerConfig({
    ...process.env,
    DATA_DIR: dataDir,
    HOST: '127.0.0.1',
    GB_TEST_HOOK: '1',
    GB_PACK_VISION: 'off',
    LOG_LEVEL: 'silent',
  });
  if (visionFile) {
    await mkdir(config.stateDir, { recursive: true });
    copyFileSync(visionFile, join(config.stateDir, 'pack-vision.json'));
  }
  config.assetsDir = assetsDir; // the library is only read
  const guard = new QuotaGuard({
    config: DEFAULT_QUOTA_CONFIG,
    providers: [],
    logger: { warn: () => undefined },
  });
  const runner = { run: async () => ({ outcome: 'error', error: 'no AI in the smoke test' }) };
  const { app } = await buildApp({ config, guard, runner });
  await app.listen({ port: 0, host: '127.0.0.1' });
  return { app, config, base: `http://127.0.0.1:${app.server.address().port}` };
}

async function api(base, method, path, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status} ${await res.text()}`);
  return res.json();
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
  },
};
const MIN_MOVE = 150; // px the hero must travel (2D games)
const MOVE_TIMEOUT_MS = 10000; // software rendering in the iframe is slow: wait for the distance

/** Where the hero is: x for the 2D games, distance from the spawn point for the 3D one. */
const positionOf = (game, state) => (game.pos ?? ((s) => s.game.player.x))(state);

/** Holds the keys until the hero has moved `minMove` (at most MOVE_TIMEOUT_MS); returns the state. */
async function holdUntilMoved(page, read, x0, game) {
  await page.evaluate((k) => window.__gbtest.hold(...k), game.keys);
  const deadline = Date.now() + MOVE_TIMEOUT_MS;
  let state = await read();
  while (positionOf(game, state) <= x0 + (game.minMove ?? MIN_MOVE) && Date.now() < deadline) {
    await sleep(250);
    state = await read();
  }
  return state;
}

/** A themed game made as the wizard does it. */
async function createThemedGame(base, game) {
  const { project } = await api(base, 'POST', '/api/projects', { name: 'Test smoke', emoji: '🧪' });
  for (const [stepId, value] of [
    ['dimension', game.dimension ?? '2d'],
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

function checkAnimations(state, slots, game) {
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

/** A themed 3D game gets the sky picture of its theme and uses it as the background (GB-062). */
function checkSky(state, slots, game) {
  if (!game.sky) return;
  check(
    /^\/assets\/kenney-skyboxes-[a-z0-9-]+\/Skyboxes\/[^/]+\.png$/.test(slots.sky?.url ?? ''),
    `theme ${game.theme}: sky slot in assets.json (${slots.sky?.url})`,
  );
  check(state.game.skyPicture === true, 'the game shows the sky picture as its background');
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

  checkSky(first, slots, game);
  const x0 = positionOf(game, first);
  const held = await holdUntilMoved(page, read, x0, game);
  check(
    game.held.every((k) => held.held.includes(k)),
    `held keys reported (${held.held.join(', ')})`,
  );
  check(
    positionOf(game, held) > x0 + (game.minMove ?? MIN_MOVE),
    `the held keys moved the hero (${x0} -> ${positionOf(game, held)})`,
  );
  await page.evaluate(() => window.__gbtest.release());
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
  const x0 = positionOf(game, first);
  const held = await holdUntilMoved(page, read, x0, game);
  check(
    positionOf(game, held) > x0 + (game.minMove ?? MIN_MOVE),
    `held keys move the hero inside the iframe (${x0} -> ${positionOf(game, held)})`,
  );
  await page.evaluate(() => window.__gbtest.release());
  await page.close();
  return problems;
}

const dataDir = await mkdtemp(join(tmpdir(), 'gb-smoke-'));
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
  for (const [name, game] of Object.entries(GAMES)) {
    console.log(`== ${name} ==`);
    const id = await createThemedGame(studio.base, game);
    const slots = JSON.parse(
      readFileSync(join(dataDir, 'projects', id, 'game', 'assets.json'), 'utf8'),
    ).slots;
    problems.push(...(await playDirect(browser, studio.base, id, slots, game)));
    problems.push(...(await playFromStudio(browser, studio.base, id, slots, game)));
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
  else await rm(dataDir, { recursive: true, force: true });
}
if (failures.length) {
  console.error(`\nSmoke test FAILED (${failures.length}):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('\nSmoke test passed.');
