// Screenshots of the composed elements of the asset packs in a real game (GB-100), for a human (or
// an agent) to look at: is the car whole (no margin line, no magenta), does it face the right way,
// is the size believable next to the hero and the trees.
//
//   npm run smoke:composites -- --out <dir>
//   npm run smoke:composites -- --out <dir> --assets <library> --packs kenney-roguelike-modern-city-pack
//
// For each pack that has composed elements in <library>/composites.json: a top-down game (pixel
// art, the theme of the pack), a composed car as the hero (PUT slots/hero {heroId}), a composed
// car and a composed tree as scenery (slots decor, decor2 {assetId}); the game is opened with the
// test hook, the hero walks right for a second then left (the mirror must show), and the page is
// saved as <out>/<pack>-game-right.png and <pack>-game-left.png. When the studio is built
// (npm run build), also saves the hero step of the assistant with the search "voiture":
// <out>/<pack>-hero-step.png. No AI call. Never touches the deployed data: a temporary data
// folder, the library is only read.
import { existsSync, readFileSync } from 'node:fs';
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
  return i >= 0 && args[i + 1] ? args[i + 1] : null;
};
const out = value('out');
if (!out) {
  console.error('usage: npm run smoke:composites -- --out <dir> [--assets <dir>] [--packs id,id]');
  process.exit(2);
}
const outDir = resolve(out);
const assetsDir = resolve(value('assets') ?? join(ROOT, 'data', 'assets'));
const onlyPacks = value('packs')?.split(',') ?? null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (file) => JSON.parse(readFileSync(join(assetsDir, file), 'utf8'));

if (!existsSync(join(assetsDir, 'composites.json'))) {
  console.error(
    `no composites.json in ${assetsDir} (download the pack and run npm run assets:index, or pass --assets)`,
  );
  process.exit(2);
}
const composites = readJson('composites.json').packs;
const heroes = existsSync(join(assetsDir, 'heroes.json')) ? readJson('heroes.json').heroes : [];
const manifestIds = new Set(readJson('manifest.json').entries.map((e) => e.id));
const packs = Object.keys(composites).filter((id) => !onlyPacks || onlyPacks.includes(id));
if (!packs.length) {
  console.error('no pack with composed elements in the library');
  process.exit(2);
}

/** Manifest id of an assembled picture (`<pack>/_composed/<id>.png` -> `<pack>/_composed/<id>`). */
const manifestId = (path) => path.replace(/\.png$/, '');

await mkdir(outDir, { recursive: true });
const dataDir = await mkdtemp(join(tmpdir(), 'gb-composite-shots-'));
let studio;
let browser;
let problems = 0;
try {
  studio = await startStudio({ dataDir, assetsDir });
  const { DISPLAY: _display, ...env } = process.env;
  browser = await chromium.launch({ headless: true, env });

  for (const pack of packs) {
    const elements = composites[pack].elements.filter((e) => manifestIds.has(manifestId(e.path)));
    const hero = heroes.find((h) => h.library === pack && h.composite);
    const car = elements.find((e) => e.tags.includes('car') && e.roles.includes('decor'));
    const tree = elements.find((e) => e.tags.includes('tree') || e.tags.includes('plant'));
    if (!hero || !car) {
      console.log(`skip ${pack}: needs a composed hero and a composed vehicle`);
      continue;
    }
    // A pixel-art theme of the pack for the top-down view (the slots are overridden anyway).
    const query = new URLSearchParams({
      dimension: '2d',
      style: 'pixel-art',
      genre: 'topdown-adventure',
    });
    const themes = (await api(studio.base, 'GET', `/api/themes?${query}`)).themes;
    const theme = themes.find((t) => t.packs.includes(pack)) ?? themes[0];
    if (!theme) {
      console.log(`skip ${pack}: no pixel-art top-down theme`);
      continue;
    }
    const { project } = await api(studio.base, 'POST', '/api/projects', {
      name: `Composed ${pack}`.slice(0, 40),
      emoji: '🚗',
    });
    const answer = (stepId, v) =>
      api(studio.base, 'POST', `/api/projects/${project.id}/wizard`, { stepId, value: v });
    for (const [stepId, v] of [
      ['view', 'topdown'],
      ['genre', 'topdown-adventure'],
      ['style', 'pixel-art'],
      ['theme', theme.id],
    ])
      await answer(stepId, v);

    // The hero step of the assistant, searching "voiture" (needs `npm run build`).
    const studioPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    try {
      await studioPage.goto(`${studio.base}/studio/${project.id}`);
      // The hero step opens on four cards: the library one shows the search box.
      await studioPage.locator('button:has-text("Choisir")').first().click({ timeout: 8000 });
      const search = studioPage.locator('.hero-picker__search input');
      await search.waitFor({ timeout: 8000 });
      await search.fill('voiture');
      await sleep(1200);
      // The results sit below the search box, at the bottom of the scrolling panel.
      await studioPage.locator('.hero-picker__search').scrollIntoViewIfNeeded();
      await studioPage.mouse.move(250, 500);
      await studioPage.mouse.wheel(0, 600);
      await sleep(400);
      await studioPage.screenshot({ path: join(outDir, `${pack}-hero-step.png`) });
      console.log(`ok   ${pack}-hero-step.png`);
    } catch (err) {
      await studioPage
        .screenshot({ path: join(outDir, `${pack}-hero-step-debug.png`) })
        .catch(() => {});
      console.log(`skip ${pack}-hero-step: ${err.message.split('\n')[0]} (is the studio built?)`);
    } finally {
      await studioPage.close();
    }

    await api(studio.base, 'POST', `/api/projects/${project.id}/generate`);
    const put = (slot, body) =>
      api(studio.base, 'PUT', `/api/projects/${project.id}/slots/${slot}`, body);
    await put('hero', { heroId: hero.id });
    await put('decor', { assetId: manifestId(car.path) });
    if (tree) await put('decor2', { assetId: manifestId(tree.path) });

    const errors = [];
    const page = await browser.newPage({ viewport: { width: 960, height: 560 } });
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()}`));
    page.on('response', (r) => r.status() >= 400 && errors.push(`HTTP ${r.status()}: ${r.url()}`));
    try {
      await page.goto(`${studio.base}/games/${project.id}/index.html?lang=fr&gbtest=1`);
      const read = () => page.evaluate(() => window.__gbtest.state());
      const deadline = Date.now() + 45000;
      let state = null;
      while (Date.now() < deadline) {
        state = await read().catch(() => null);
        if (state?.game?.player && state.canvases?.length) break;
        await sleep(300);
      }
      if (!state?.game?.player) throw new Error('the game never started');
      const start = state.game.player;
      await page.evaluate(() => window.__gbtest.hold('right'));
      await sleep(1000);
      state = await read();
      const afterRight = state.game.player;
      await page.screenshot({ path: join(outDir, `${pack}-game-right.png`) });
      await page.evaluate(() => window.__gbtest.release());
      await page.evaluate(() => window.__gbtest.hold('left'));
      await sleep(1600);
      state = await read();
      await page.screenshot({ path: join(outDir, `${pack}-game-left.png`) });
      await page.evaluate(() => window.__gbtest.release());

      const art = Object.keys(state.phaser?.art ?? {});
      const checks = [
        [afterRight.x > start.x, `the hero moved right (${start.x} -> ${afterRight.x})`],
        [state.game.player.x < afterRight.x, `the hero came back left (${state.game.player.x})`],
        [art.includes('art_decor'), 'the texture art_decor is there'],
        [!tree || art.includes('art_decor2'), 'the texture art_decor2 is there'],
        [
          state.game.hero?.facing === 'side' || state.game.hero?.facing === 'rotate',
          `the hero facing is ${state.game.hero?.facing}`,
        ],
      ];
      const errs = [...errors, ...(state.errors ?? [])];
      for (const [ok, label] of checks) {
        if (!ok) problems++;
        console.log(`${ok ? 'ok  ' : 'FAIL'} ${pack}: ${label}`);
      }
      if (errs.length) {
        problems++;
        console.log(`FAIL ${pack}: errors=${errs.join(' | ')}`);
      }
      console.log(
        `info ${pack}: hero=${hero.id} (${hero.width}x${hero.height}) decor=${car.id} (${car.width}x${car.height}) decor2=${tree?.id ?? '-'} art=${JSON.stringify(state.phaser?.art ?? {})}`,
      );
    } catch (err) {
      problems++;
      console.log(`FAIL ${pack}: ${err.message}`);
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
