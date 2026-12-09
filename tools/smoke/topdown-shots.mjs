// Screenshots of the top-down 2D maps of every top-down theme (GB-145), for a human (or an agent)
// to look at: does the map look like the theme (streets for a city, dunes for a desert, a starry
// plain for space, islands for pirates, rooms for a dungeon), are there trees or ponds only in
// natural themes, does the scenery of the theme packs show up.
//
//   npm run smoke:topdown-themes -- --out <dir>
//   npm run smoke:topdown-themes -- --out <dir> --assets <library> --vision <pack-vision.json>
//   npm run smoke:topdown-themes -- --out <dir> --themes city,desert --styles pixel-art
//   npm run smoke:topdown-themes -- --out <dir> --layouts       (also every map shape, no theme)
//
// For each top-down theme of the asset index and each 2D style: creates a project through the
// wizard API (no AI call), opens the game with the test hook, walks for a second, zooms out and
// saves <out>/topdown-<style>-<theme>.png. With --layouts, also <out>/layout-<style>-<shape>.png
// for each map shape on a game without theme (procedural drawings only). Also saves the theme step
// of the assistant (the top-down theme cards) when the studio is built. Prints one line per shot:
// the map shape, its props and blocks, the errors. Never touches the deployed data: a temporary
// data folder, the library is only read. Needs Chromium (playwright-core).
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { api, startStudio } from './server.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const value = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : null;
};
const out = value('out');
if (!out) {
  console.error(
    'usage: npm run smoke:topdown-themes -- --out <dir> [--assets <dir>] [--vision <file>] [--themes a,b] [--styles a,b] [--layouts]',
  );
  process.exit(2);
}
const outDir = resolve(out);
const assetsDir = resolve(value('assets') ?? join(ROOT, 'data', 'assets'));
const visionFile = (() => {
  if (value('vision')) return resolve(value('vision'));
  const next = join(dirname(assetsDir), 'state', 'pack-vision.json');
  return existsSync(next) ? next : null;
})();
const onlyThemes = value('themes')?.split(',') ?? null;
const STYLES = value('styles')?.split(',') ?? ['pixel-art', 'cartoon', 'hand-drawn'];
const withLayouts = args.includes('--layouts');
const LAYOUTS = ['meadow', 'streets', 'dunes', 'space', 'islands', 'rooms', 'open'];
const GENRE = 'topdown-adventure';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!existsSync(join(assetsDir, 'manifest.json'))) {
  console.error(`no asset library at ${assetsDir} (run npm run assets:setup, or pass --assets)`);
  process.exit(2);
}
await mkdir(outDir, { recursive: true });
const dataDir = await mkdtemp(join(tmpdir(), 'gb-topdown-shots-'));
let studio;
let browser;
let problems = 0;

/** A generated top-down game of this style (and theme), with these parameter values. */
async function createGame(style, theme, values) {
  const { project } = await api(studio.base, 'POST', '/api/projects', {
    name: `Shot ${style} ${theme ?? 'none'}`,
    emoji: '📷',
  });
  const steps = [
    ['view', 'topdown'],
    ['genre', GENRE],
    ['style', style],
  ];
  if (theme) steps.push(['theme', theme]);
  for (const [stepId, answer] of steps)
    await api(studio.base, 'POST', `/api/projects/${project.id}/wizard`, {
      stepId,
      value: answer,
    });
  await api(studio.base, 'POST', `/api/projects/${project.id}/generate`);
  await api(studio.base, 'PATCH', `/api/projects/${project.id}/config`, {
    values: { cameraZoom: 1, enemies: false, ...values },
    commit: false,
  });
  return project.id;
}

/** Opens a game, walks right and down for a moment, saves a screenshot, prints its map. */
async function shoot(id, label) {
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1024, height: 600 } });
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(`${studio.base}/games/${id}/index.html?lang=fr&gbtest=1`);
    const read = () => page.evaluate(() => window.__gbtest.state());
    const deadline = Date.now() + 45000;
    let state = null;
    while (Date.now() < deadline) {
      state = await read().catch(() => null);
      if (state?.game?.player && state.canvases?.length) break;
      await sleep(300);
    }
    if (!state?.game?.player) throw new Error('the game never started');
    await page.evaluate(() => window.__gbtest.hold('right', 'down'));
    await sleep(900);
    await page.evaluate(() => window.__gbtest.release());
    await sleep(300);
    state = await read();
    await page.screenshot({ path: join(outDir, `${label}.png`) });
    const map = state.game.map;
    const errs = [...errors, ...(state.errors ?? [])];
    if (errs.length || !map) problems++;
    const list = (o) =>
      Object.entries(o ?? {})
        .map(([k, v]) => `${k}:${v}`)
        .join(',');
    console.log(
      `${errs.length ? 'FAIL' : 'ok  '} ${label}: ${map?.layout} border=${map?.border} props=[${list(map?.props)}] blocks=[${list(map?.blocks)}] ponds=${map?.ponds}${errs.length ? ` errors=${errs.join(' | ')}` : ''}`,
    );
  } catch (err) {
    problems++;
    console.log(`FAIL ${label}: ${err.message}`);
  } finally {
    await page.close();
  }
}

try {
  studio = await startStudio({ dataDir, assetsDir, visionFile });
  const { DISPLAY: _display, ...env } = process.env;
  browser = await chromium.launch({ headless: true, env });

  for (const style of STYLES) {
    const query = new URLSearchParams({ dimension: '2d', style, genre: GENRE });
    const themes = (await api(studio.base, 'GET', `/api/themes?${query}`)).themes
      .filter((t) => t.preview?.layout === 'topdown')
      .map((t) => t.id)
      .filter((id) => !onlyThemes || onlyThemes.includes(id));
    for (const theme of themes) {
      await shoot(await createGame(style, theme, {}), `topdown-${style}-${theme}`);
    }
    if (withLayouts) {
      for (const layout of LAYOUTS) {
        await shoot(
          await createGame(style, null, { mapLayout: layout }),
          `layout-${style}-${layout}`,
        );
      }
    }
  }

  // The theme step of the assistant, with the top-down cards (needs `npm run build`).
  const built = existsSync(join(studio.config.webDistDir, 'index.html'));
  if (!built) console.log('skip wizard-theme-topdown-*: the web app is not built (npm run build)');
  for (const style of built ? STYLES : []) {
    const { project } = await api(studio.base, 'POST', '/api/projects', {
      name: `Cards ${style}`,
      emoji: '📷',
    });
    for (const [stepId, answer] of [
      ['view', 'topdown'],
      ['genre', GENRE],
      ['style', style],
    ])
      await api(studio.base, 'POST', `/api/projects/${project.id}/wizard`, {
        stepId,
        value: answer,
      });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    try {
      await page.goto(`${studio.base}/studio/${project.id}`);
      await sleep(4000);
      await page.screenshot({ path: join(outDir, `wizard-theme-topdown-${style}.png`) });
      console.log(`ok   wizard-theme-topdown-${style}.png`);
    } catch (err) {
      console.log(`skip wizard-theme-topdown-${style}: ${err.message}`);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser?.close();
  await studio?.app.close();
  await rm(dataDir, { recursive: true, force: true });
}
console.log(problems ? `\n${problems} problem(s)` : '\nAll shots taken.');
process.exit(problems ? 1 : 0);
