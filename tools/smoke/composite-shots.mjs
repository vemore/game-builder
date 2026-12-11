// Screenshots of the composed elements of the asset packs in a real game (GB-100), for a human (or
// an agent) to look at: is the car whole (no margin line, no magenta), does it face the right way,
// is the size believable next to the hero and the trees.
//
//   npm run smoke:composites -- --out <dir>
//   npm run smoke:composites -- --out <dir> --assets <library> --packs kenney-roguelike-modern-city-pack
//
// For each pack that has composed elements in <library>/composites.json: a top-down game (the
// theme of the pack, pixel art or cartoon like the hero), a composed hero (PUT slots/hero
// {heroId}: a car, a monster, a shape character), a composed car, house or other scenery and a
// tree as scenery (slots decor, decor2 {assetId}), another composed character as the enemy (slot
// enemy); the game is opened with the test hook, the hero walks right for a second then left (the
// mirror must show), and the page is saved as <out>/<pack>-game-right.png and
// <pack>-game-left.png. When the studio is built (npm run build), also saves the hero step of the
// assistant with a search for the first word of the hero's name ("voiture", "monstre"...):
// <out>/<pack>-hero-step.png. Also <out>/<pack>-elements.png is not made here: look at the
// pictures of <library>/<pack>/_composed/ for the whole set. No AI call. Never touches the deployed data: a temporary data
// folder, the library is only read.
import { existsSync, readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { api, makeTempDir, startStudio } from './server.mjs';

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
const packList = existsSync(join(assetsDir, 'packs.json')) ? readJson('packs.json').packs : [];
const packs = Object.keys(composites).filter((id) => !onlyPacks || onlyPacks.includes(id));
if (!packs.length) {
  console.error('no pack with composed elements in the library');
  process.exit(2);
}

/** Manifest id of an assembled picture (`<pack>/_composed/<id>.png` -> `<pack>/_composed/<id>`). */
const manifestId = (path) => path.replace(/\.png$/, '');

await mkdir(outDir, { recursive: true });
const temp = await makeTempDir('gb-composite-shots-');
const dataDir = temp.dir;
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
    // Scenery: a car, else a building, else any composed decor; a tree after it when there is one.
    const decorElements = elements.filter((e) => e.roles.includes('decor'));
    const car =
      decorElements.find((e) => e.tags.includes('car')) ??
      decorElements.find((e) => e.tags.includes('building')) ??
      decorElements[0];
    const tree = elements.find((e) => e.tags.includes('tree') || e.tags.includes('plant'));
    const foe = elements.find(
      (e) => e.roles.includes('enemy') && e.path !== hero?.image && e.group !== hero?.composite,
    );
    if (!hero && !car) {
      console.log(`skip ${pack}: needs a composed hero or composed scenery`);
      continue;
    }
    // A theme of the pack for the top-down view in the style of the hero (the slots are overridden).
    const styles = packList.find((p) => p.id === pack)?.styles ?? [];
    const style = styles.includes('pixel-art') ? 'pixel-art' : (styles[0] ?? 'cartoon');
    const query = new URLSearchParams({
      dimension: '2d',
      style,
      genre: 'topdown-adventure',
    });
    const themes = (await api(studio.base, 'GET', `/api/themes?${query}`)).themes;
    const theme = themes.find((t) => t.packs.includes(pack)) ?? themes[0];
    if (!theme) {
      console.log(`skip ${pack}: no ${style} top-down theme`);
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
      ['style', style],
      ['theme', theme.id],
    ])
      await answer(stepId, v);

    // The hero step of the assistant, searching for the kind of hero (needs `npm run build`).
    const studioPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    try {
      if (!hero) throw new Error('this pack has no composed hero');
      await studioPage.goto(`${studio.base}/studio/${project.id}`);
      // The hero step opens on four cards: the library one shows the search box.
      await studioPage.locator('button:has-text("Choisir")').first().click({ timeout: 8000 });
      const search = studioPage.locator('.hero-picker__search input');
      await search.waitFor({ timeout: 8000 });
      await search.fill(hero.name.fr.split(' ')[0].toLowerCase());
      await sleep(1200);
      // The results sit below the search box, at the bottom of the scrolling panel.
      await studioPage.locator('.hero-picker__search').scrollIntoViewIfNeeded();
      await studioPage.mouse.move(250, 500);
      await studioPage.mouse.wheel(0, 600);
      await sleep(400);
      await studioPage.screenshot({ path: join(outDir, `${pack}-hero-step.png`) });
      console.log(`ok   ${pack}-hero-step.png`);
    } catch (err) {
      if (hero) {
        await studioPage
          .screenshot({ path: join(outDir, `${pack}-hero-step-debug.png`) })
          .catch(() => {});
      }
      console.log(
        `skip ${pack}-hero-step: ${err.message.split('\n')[0]}${hero ? ' (is the studio built?)' : ''}`,
      );
    } finally {
      await studioPage.close();
    }

    await api(studio.base, 'POST', `/api/projects/${project.id}/generate`);
    const put = (slot, body) =>
      api(studio.base, 'PUT', `/api/projects/${project.id}/slots/${slot}`, body);
    if (hero) await put('hero', { heroId: hero.id });
    if (car) await put('decor', { assetId: manifestId(car.path) });
    if (tree && tree !== car) await put('decor2', { assetId: manifestId(tree.path) });
    if (foe) await put('enemy', { assetId: manifestId(foe.path) });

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
      // GB-157: wait for the hero to travel, not for a fixed time (software rendering is slow).
      const holdUntil = async (key, reached) => {
        const until = Date.now() + 15000;
        let s;
        do {
          await page.evaluate((k) => window.__gbtest.hold(k), key);
          await sleep(250);
          s = await read();
        } while (!reached(s.game.player.x) && Date.now() < until);
        return s;
      };
      state = await holdUntil('right', (x) => x > start.x + 40);
      const afterRight = state.game.player;
      await page.screenshot({ path: join(outDir, `${pack}-game-right.png`) });
      await page.evaluate(() => window.__gbtest.release());
      state = await holdUntil('left', (x) => x < afterRight.x - 40);
      await page.screenshot({ path: join(outDir, `${pack}-game-left.png`) });
      await page.evaluate(() => window.__gbtest.release());

      const art = Object.keys(state.phaser?.art ?? {});
      const checks = [
        [afterRight.x > start.x, `the hero moved right (${start.x} -> ${afterRight.x})`],
        [state.game.player.x < afterRight.x, `the hero came back left (${state.game.player.x})`],
        [!car || art.includes('art_decor'), 'the texture art_decor is there'],
        [!tree || tree === car || art.includes('art_decor2'), 'the texture art_decor2 is there'],
        [!foe || art.includes('art_enemy'), 'the texture art_enemy is there'],
        [
          !hero || state.game.hero?.facing === hero.facing,
          `the hero facing is ${state.game.hero?.facing} (${hero?.facing ?? '-'} expected)`,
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
        `info ${pack}: hero=${hero ? `${hero.id} (${hero.width}x${hero.height})` : '-'} decor=${car?.id ?? '-'} decor2=${tree?.id ?? '-'} enemy=${foe?.id ?? '-'} art=${JSON.stringify(state.phaser?.art ?? {})}`,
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
  temp.remove();
}
console.log(problems ? `\n${problems} problem(s)` : '\nAll shots taken.');
process.exit(problems ? 1 : 0);
