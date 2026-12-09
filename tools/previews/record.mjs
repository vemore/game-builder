// Records the wizard previews (GB-001) from the real templates:
//
//   node --import tsx tools/previews/record.mjs [--only id,id] [--assets dir] [--vision file] [--dump dir] [--out dir] [--no-gif] [--gif-only] [--check] [--rehash]
//   npm run previews:record            (same thing)
//   npm run previews:check             (is every clip there and recorded from the current templates?)
//
// For each scenario (scenarios.mjs) it starts the studio server in this process on a temporary data
// folder (the CC0 library of data/assets, or --assets <dir>, is read as is), creates a project from the template with
// the wizard API, sets the scenario parameters, opens the game in headless Chromium with software
// WebGL, plays scripted keys on a fake clock and takes one screenshot per frame. The frames are
// encoded as WebM (VP9), GIF (fallback for old Safari) and
// a JPEG poster (also shown when the child prefers reduced motion). No AI call, no network.
//
// Output: apps/web/public/previews/<id>.{webm,gif,jpg} and manifest.json. These files are our own
// renders of CC0-asset-free procedural templates: they are committed (a few hundred KB each at
// most) so a build never needs a browser; re-run the recorder when a template changes.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { GENRE_VIEWS } from '@game-builder/shared';
import { encodeGif, encodeWebm } from './encode.mjs';
import { SCENARIOS } from './scenarios.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
// `--out <dir>` records somewhere else than the committed folder (to try a scenario).
const OUT_DIR = (() => {
  const i = args.indexOf('--out');
  return resolve(
    i >= 0 && args[i + 1] ? args[i + 1] : join(ROOT, 'apps', 'web', 'public', 'previews'),
  );
})();
const MANIFEST = join(OUT_DIR, 'manifest.json');

/** Picture format of every clip (16:9, as the cards). */
const VIEW = { width: 640, height: 360 };
const FPS = 24;
const GIF = { fps: 8, width: 288, height: 162, colors: 64 };
const CRF = 40;

const flag = (name) => args.includes(`--${name}`);
const assetsDir = (() => {
  const i = args.indexOf('--assets');
  return resolve(i >= 0 && args[i + 1] ? args[i + 1] : join(ROOT, 'data', 'assets'));
})();
// Vision cache of the pack classification (GB-022): the studio merges it into the names-only index,
// as the deployed server does. Default: the state folder next to the assets folder (data/state/).
const visionFile = (() => {
  const i = args.indexOf('--vision');
  if (i >= 0 && args[i + 1]) return resolve(args[i + 1]);
  const next = join(dirname(assetsDir), 'state', 'pack-vision.json');
  return existsSync(next) ? next : null;
})();
const dumpDir = (() => {
  const i = args.indexOf('--dump');
  return i >= 0 && args[i + 1] ? resolve(args[i + 1]) : null;
})();
const only = (() => {
  const i = args.indexOf('--only');
  return i >= 0 && args[i + 1] ? new Set(args[i + 1].split(',')) : null;
})();

/**
 * Injected before the game: requestAnimationFrame and performance.now run on a clock that only
 * moves when the recorder calls `__frames(n)` (n frames of 1/60 s). Nothing else is faked, so
 * loads, the compositor and screenshots behave normally, but the game plays at its true speed
 * whatever the speed of this machine.
 */
const FAKE_CLOCK = `(() => {
  let now = 0, nextId = 0, queue = new Map();
  const epoch = Date.now();
  performance.now = () => now;
  Date.now = () => epoch + now;
  window.requestAnimationFrame = (cb) => { queue.set(++nextId, cb); return nextId; };
  window.cancelAnimationFrame = (id) => { queue.delete(id); };
  window.__frames = (n) => {
    for (let i = 0; i < n; i++) {
      now += 1000 / 60;
      const callbacks = [...queue.values()];
      queue.clear();
      for (const cb of callbacks) { try { cb(now); } catch (e) { console.error(e); } }
    }
  };
})();`;

/**
 * Shared modules a template really loads: the `/vendor/gb-*.js` files its game imports, and what
 * those import in turn (`./gb-x.js`). gb-test.js is the test hook, served only on demand: it never
 * changes a render.
 */
function sharedModules(template, gameFiles) {
  const found = new Set();
  const visit = (source) => {
    for (const m of source.matchAll(/(?:\/vendor\/|\.\/)(gb-[a-z0-9-]+\.js)/g)) {
      const name = m[1];
      if (name === 'gb-test.js' || found.has(name)) continue;
      const file = join(ROOT, 'templates', '_shared', name);
      if (!existsSync(file)) continue;
      found.add(name);
      visit(readFileSync(file, 'utf8'));
    }
  };
  for (const file of gameFiles) visit(readFileSync(file, 'utf8'));
  return [...found].sort();
}

/**
 * Short hash of everything a clip depends on: the template game and only the shared modules that
 * game really imports (GB-093), so a change to an unrelated module leaves the clip valid.
 */
function templateHash(template) {
  const hash = createHash('sha256');
  const gameFiles = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else gameFiles.push(full);
    }
  };
  walk(join(ROOT, 'templates', template, 'game'));
  const files = [
    ...gameFiles,
    ...sharedModules(template, gameFiles).map((n) => join(ROOT, 'templates', '_shared', n)),
  ];
  for (const full of files) {
    hash.update(relative(ROOT, full));
    hash.update(readFileSync(full));
  }
  return hash.digest('hex').slice(0, 12);
}

/** The manifest without the entries of clips that no longer exist (renamed or removed ids). */
async function readManifest() {
  const { PREVIEW_CLIP_IDS } = await import('@game-builder/shared');
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  } catch {
    return { schemaVersion: 1, fps: FPS, clips: {} };
  }
  const known = new Set(PREVIEW_CLIP_IDS);
  manifest.clips = Object.fromEntries(
    Object.entries(manifest.clips).filter(([id]) => known.has(id)),
  );
  return manifest;
}

async function check() {
  const { PREVIEW_CLIP_IDS } = await import('@game-builder/shared');
  const manifest = await readManifest();
  const problems = [];
  for (const id of PREVIEW_CLIP_IDS) {
    const scenario = SCENARIOS.find((s) => s.id === id);
    if (!scenario) problems.push(`${id}: no scenario`);
    const entry = manifest.clips[id];
    if (!entry) problems.push(`${id}: not recorded`);
    else if (scenario && entry.templateHash !== templateHash(scenario.template))
      problems.push(`${id}: template ${scenario.template} changed since the recording`);
    for (const ext of ['webm', 'gif', 'jpg'])
      if (!existsSync(join(OUT_DIR, `${id}.${ext}`))) problems.push(`${id}.${ext}: missing`);
  }
  if (problems.length) {
    console.error(
      `Previews out of date (run: npm run previews:record):\n- ${problems.join('\n- ')}`,
    );
    process.exit(1);
  }
  console.log(`All ${PREVIEW_CLIP_IDS.length} previews match the templates.`);
}

async function startStudio(dataDir) {
  const { buildApp } = await import('../../apps/server/src/app.ts');
  const { loadServerConfig } = await import('../../apps/server/src/config.ts');
  const { DEFAULT_QUOTA_CONFIG, QuotaGuard } = await import('@game-builder/quota');
  const config = loadServerConfig({ ...process.env, DATA_DIR: dataDir, HOST: '127.0.0.1' });
  if (visionFile) {
    await mkdir(config.stateDir, { recursive: true });
    copyFileSync(visionFile, join(config.stateDir, 'pack-vision.json'));
  }
  // The CC0 library is only read: share the real one (or another with --assets <dir>, for instance
  // the full library of the deployed container, whose packs the style clips use).
  config.assetsDir = assetsDir;
  const guard = new QuotaGuard({
    config: DEFAULT_QUOTA_CONFIG,
    providers: [],
    logger: { warn: () => undefined },
  });
  const runner = { run: async () => ({ outcome: 'error', error: 'no AI while recording' }) };
  const { app } = await buildApp({ config, guard, runner });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const { port } = app.server.address();
  return { app, base: `http://127.0.0.1:${port}` };
}

/**
 * Fail early with a clear message when the library cannot supply what the scenarios ask for (a
 * theme, a hero): the usual cause is a data/assets folder that is a library missing packs the scenarios use.
 */
async function preflight(base, scenarios) {
  // /api/heroes is paginated: read the hero index file itself.
  let heroes = [];
  try {
    heroes = JSON.parse(readFileSync(join(assetsDir, 'heroes.json'), 'utf8')).heroes ?? [];
  } catch {
    // no hero index: every hero scenario is reported below
  }
  // Themes offered for each (dimension, genre, style): the wizard rejects a theme that does not
  // exist for the style of the scenario (theme_unavailable), even when another style has it (GB-105).
  const themeCache = new Map();
  const themesFor = async (s) => {
    const query = new URLSearchParams({
      dimension: s.dimension,
      genre: s.genre,
      style: s.style,
      view: viewOfScenario(s.genre, s.dimension),
    });
    const key = query.toString();
    if (!themeCache.has(key))
      themeCache.set(
        key,
        new Set((await api(base, 'GET', `/api/themes?${key}`)).themes.map((t) => t.id)),
      );
    return themeCache.get(key);
  };
  const heroIds = new Set(heroes.map((h) => h.id));
  const problems = [];
  for (const s of scenarios) {
    if (s.theme && !(await themesFor(s)).has(s.theme))
      problems.push(
        `${s.id}: theme "${s.theme}" is not available for style "${s.style}" (${s.dimension}, ${s.genre}) in the asset index`,
      );
    if (s.hero?.heroId && !heroIds.has(s.hero.heroId))
      problems.push(`${s.id}: hero "${s.hero.heroId}" is not in the asset index`);
    if (s.hero?.file && !existsSync(join(assetsDir, s.hero.file)))
      problems.push(`${s.id}: file ${s.hero.file} is missing from ${assetsDir}`);
  }
  if (problems.length)
    throw new Error(
      `The asset library at ${assetsDir}${visionFile ? ` (vision: ${visionFile})` : ' (no vision cache found; pass --vision <pack-vision.json>)'} cannot supply these scenarios.\n` +
        `Use a library that holds the packs the scenarios use (the starter profile is enough, GB-075), for instance: --assets ~/docker/game-builder/data/assets (its state/pack-vision.json is picked up).\n- ${problems.join('\n- ')}`,
    );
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

/** View of a game of this genre for the first wizard step (GB-110); arcade is shown from the side. */
function viewOfScenario(genre, dimension) {
  if (dimension === '3d') return '3d';
  return GENRE_VIEWS[genre]?.[0] ?? 'side';
}

/** Project built from the template exactly as the wizard does, then the scenario parameters. */
async function createGame(base, scenario) {
  const { project } = await api(base, 'POST', '/api/projects', {
    name: `preview ${scenario.id}`,
    emoji: '🎬',
  });
  const id = project.id;
  for (const [stepId, value] of [
    ['view', viewOfScenario(scenario.genre, scenario.dimension)],
    ['genre', scenario.genre],
    ['style', scenario.style],
    // The theme of the packs of the style (the non-hero slots come from it at generation).
    ...(scenario.theme ? [['theme', scenario.theme]] : []),
  ]) {
    await api(base, 'POST', `/api/projects/${id}/wizard`, { stepId, value });
  }
  await api(base, 'POST', `/api/projects/${id}/generate`);
  // The hero: a sprite of a pack of the style (hero library, or any manifest asset).
  if (scenario.hero?.file) {
    // A picture of the library that is not in the hero index (scribble characters): upload it.
    const form = new FormData();
    form.append('file', new Blob([readFileSync(join(assetsDir, scenario.hero.file))]), 'hero.png');
    const res = await fetch(`${base}/api/projects/${id}/uploads`, { method: 'POST', body: form });
    if (!res.ok) throw new Error(`upload ${scenario.hero.file}: HTTP ${res.status}`);
    const { upload } = await res.json();
    await api(base, 'PUT', `/api/projects/${id}/slots/hero`, { uploadPath: upload.path });
  } else if (scenario.hero) {
    await api(base, 'PUT', `/api/projects/${id}/slots/hero`, scenario.hero);
  }
  if (Object.keys(scenario.values).length)
    await api(base, 'PATCH', `/api/projects/${id}/config`, {
      values: scenario.values,
      commit: false,
    });
  return id;
}

/**
 * Film `scenario.durationMs` of the game, frame by frame. The page runs on Playwright's fake clock
 * (timers, requestAnimationFrame, Date, performance.now): it only moves when we advance it, so the
 * game plays at its true speed whatever the speed of this machine, and every frame is a clean
 * screenshot. Keys are set from the game time with `scenario.play(t)`.
 */
async function film(page, scenario) {
  const cdp = await page.context().newCDPSession(page);
  const clip = scenario.view?.clip && {
    ...scenario.view.clip,
    scale: VIEW.width / scenario.view.clip.width,
  };
  const frames = [];
  const count = Math.round((scenario.durationMs / 1000) * FPS);
  let down = new Set();
  let played = 0; // game frames (1/60 s) run so far
  for (let k = 0; k < count; k++) {
    const wanted = new Set(scenario.play((k * 1000) / FPS));
    for (const key of down) if (!wanted.has(key)) await page.keyboard.up(key);
    for (const key of wanted) if (!down.has(key)) await page.keyboard.down(key);
    down = wanted;
    const target = Math.round(((k + 1) * 60) / FPS);
    await page.evaluate((n) => window.__frames(n), target - played);
    played = target;
    const shot = await cdp.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 90,
      ...(clip && { clip }),
    });
    frames.push(Buffer.from(shot.data, 'base64'));
  }
  for (const key of down) await page.keyboard.up(key);
  return { frames, captured: frames.length };
}

/** Let the game boot (network and texture loads need real time, the game clock only moves by hand). */
async function boot(page, warmupMs) {
  const run = (n) => page.evaluate((frames) => window.__frames(frames), n);
  const deadline = Date.now() + 30000;
  while ((await page.locator('canvas').count()) === 0) {
    if (Date.now() > deadline) throw new Error('the game never created a canvas');
    await run(3);
    await page.waitForTimeout(30);
  }
  for (let played = 0; played < warmupMs; played += 100) {
    await run(6);
    await page.waitForTimeout(15);
  }
}

async function record() {
  const { PREVIEW_CLIP_IDS } = await import('@game-builder/shared');
  const missing = PREVIEW_CLIP_IDS.filter((id) => !SCENARIOS.some((s) => s.id === id));
  if (missing.length) throw new Error(`scenarios missing for: ${missing.join(', ')}`);
  const todo = SCENARIOS.filter((s) => !only || only.has(s.id));
  if (!todo.length) throw new Error('nothing to record (unknown --only id?)');

  const dataDir = await mkdtemp(join(tmpdir(), 'gb-previews-'));
  const studio = await startStudio(dataDir);
  await preflight(studio.base, todo).catch(async (e) => {
    await studio.app.close();
    await rm(dataDir, { recursive: true, force: true });
    throw e;
  });
  // Headless needs no display; a stale DISPLAY (dead SSH X11 forwarding) makes the GPU process hang.
  const { DISPLAY: _display, ...env } = process.env;
  const browser = await chromium.launch({
    headless: true,
    env,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--autoplay-policy=no-user-gesture-required',
      '--hide-scrollbars',
    ],
  });
  await mkdir(OUT_DIR, { recursive: true });
  const manifest = await readManifest();
  manifest.fps = FPS;
  try {
    for (const scenario of todo) {
      const started = Date.now();
      const id = await createGame(studio.base, scenario);
      const page = await browser.newPage({
        viewport: scenario.view?.size ?? VIEW,
        deviceScaleFactor: 1,
      });
      const problems = [];
      page.on('pageerror', (e) => problems.push(e.message));
      await page.addInitScript(FAKE_CLOCK);
      await page.goto(`${studio.base}/games/${id}/index.html?lang=fr&preview=1`);
      await boot(page, scenario.warmupMs);
      const { frames, captured } = await film(page, scenario);
      await page.close();
      if (problems.length) console.warn(`  ! ${scenario.id}: ${problems[0]}`);

      const base = join(OUT_DIR, scenario.id);
      if (dumpDir) {
        // Review aid: four frames of the clip, to look at what the recording really shows.
        await mkdir(dumpDir, { recursive: true });
        for (const k of [0.15, 0.4, 0.65, 0.9])
          await writeFile(
            join(dumpDir, `${scenario.id}-${k}.jpg`),
            frames[Math.floor(frames.length * k)],
          );
      }
      await encodeWebm(frames, { fps: FPS, ...VIEW, crf: CRF, out: `${base}.webm` });
      if (!flag('no-gif')) await encodeGif(`${base}.webm`, { ...GIF, out: `${base}.gif` });
      // Poster: a frame once the action has started (`posterMs` when the rule only shows later).
      const poster = Math.round((FPS * (scenario.posterMs ?? 1200)) / 1000);
      await writeFile(`${base}.jpg`, frames[Math.min(frames.length - 1, poster)]);
      manifest.clips[scenario.id] = {
        template: scenario.template,
        templateHash: templateHash(scenario.template),
        width: VIEW.width,
        height: VIEW.height,
        durationMs: scenario.durationMs,
        bytes: {
          webm: (await stat(`${base}.webm`)).size,
          gif: existsSync(`${base}.gif`) ? (await stat(`${base}.gif`)).size : 0,
          jpg: (await stat(`${base}.jpg`)).size,
        },
      };
      const kb = (n) => `${Math.round(n / 1024)} KB`;
      const b = manifest.clips[scenario.id].bytes;
      console.log(
        `${scenario.id.padEnd(24)} ${captured} shots, webm ${kb(b.webm)}, gif ${kb(b.gif)}, jpg ${kb(b.jpg)} (${((Date.now() - started) / 1000).toFixed(1)} s)`,
      );
    }
  } finally {
    await browser.close();
    await studio.app.close();
    await rm(dataDir, { recursive: true, force: true });
  }
  const sorted = Object.fromEntries(
    Object.entries(manifest.clips).sort(([a], [b]) => a.localeCompare(b)),
  );
  await writeFile(MANIFEST, `${JSON.stringify({ ...manifest, clips: sorted }, null, 2)}\n`);
}

/** Rebuild the GIFs from the committed WebM files (no browser): after tuning the GIF settings. */
async function regif() {
  const manifest = await readManifest();
  for (const id of Object.keys(manifest.clips)) {
    if (only && !only.has(id)) continue;
    await encodeGif(join(OUT_DIR, `${id}.webm`), { ...GIF, out: join(OUT_DIR, `${id}.gif`) });
    manifest.clips[id].bytes.gif = (await stat(join(OUT_DIR, `${id}.gif`))).size;
    console.log(`${id.padEnd(24)} gif ${Math.round(manifest.clips[id].bytes.gif / 1024)} KB`);
  }
  await writeFile(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
}

/** Refresh the template hashes without recording: for a template change that does not alter the render. */
async function rehash() {
  const manifest = await readManifest();
  for (const [id, entry] of Object.entries(manifest.clips)) {
    entry.templateHash = templateHash(entry.template);
    console.log(`${id.padEnd(24)} ${entry.templateHash}`);
  }
  await writeFile(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
}

if (flag('check')) await check();
else if (flag('rehash')) await rehash();
else if (flag('gif-only')) await regif();
else await record();
