// Screenshots of the 3D worlds of every 3D theme (GB-117), for a human (or an agent) to look at:
// is the world recognisable, does nothing float or sink, is the scale believable (a building is
// taller than the hero), is no flat tile used as scenery.
//
//   npm run smoke:3d-themes -- --out <dir>
//   npm run smoke:3d-themes -- --out <dir> --assets <library> --vision <pack-vision.json>
//   npm run smoke:3d-themes -- --out <dir> --themes city,forest --templates explore-3d
//
// For each 3D theme of the asset index (low-poly and cartoon-3d) and each 3D template
// (explore-3d, race-3d): creates a project through the wizard API (no AI call), opens the game
// with the test hook, drives forward for a second and a half, and saves <out>/<template>-<style>-<theme>.png.
// Also saves the theme step of the assistant (the 3D theme card) when the studio is built.
// Prints one line per shot: the world shape, the models and primitives of the scenery, the errors.
// Never touches the deployed data: a temporary data folder, the library is only read. Needs
// Chromium (playwright-core), software WebGL (SwiftShader).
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
  console.error('usage: npm run smoke:3d-themes -- --out <dir> [--assets <dir>] [--vision <file>]');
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
const templates = value('templates')?.split(',') ?? ['explore-3d', 'race-3d'];
const STYLES = ['low-poly', 'cartoon-3d'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!existsSync(join(assetsDir, 'manifest.json'))) {
  console.error(`no asset library at ${assetsDir} (run npm run assets:setup, or pass --assets)`);
  process.exit(2);
}
await mkdir(outDir, { recursive: true });
const dataDir = await mkdtemp(join(tmpdir(), 'gb-shots-'));
let studio;
let browser;
let problems = 0;
try {
  studio = await startStudio({ dataDir, assetsDir, visionFile });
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

  for (const template of templates) {
    for (const style of STYLES) {
      const query = new URLSearchParams({ dimension: '3d', style, genre: template });
      const themes = (await api(studio.base, 'GET', `/api/themes?${query}`)).themes
        .map((t) => t.id)
        .filter((id) => !onlyThemes || onlyThemes.includes(id));
      for (const theme of themes) {
        const label = `${template}-${style}-${theme}`;
        const { project } = await api(studio.base, 'POST', '/api/projects', {
          name: `Shot ${label}`,
          emoji: '📷',
        });
        for (const [stepId, answer] of [
          ['view', '3d'],
          ['genre', template],
          ['style', style],
          ['theme', theme],
        ])
          await api(studio.base, 'POST', `/api/projects/${project.id}/wizard`, {
            stepId,
            value: answer,
          });
        await api(studio.base, 'POST', `/api/projects/${project.id}/generate`);
        const slots = JSON.parse(
          readFileSync(join(dataDir, 'projects', project.id, 'game', 'assets.json'), 'utf8'),
        ).slots;
        const scenery = Object.keys(slots).filter((k) => /^(landmark|prop|border)/.test(k));

        const errors = [];
        const page = await browser.newPage({ viewport: { width: 1024, height: 576 } });
        page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
        page.on('pageerror', (e) => errors.push(e.message));
        try {
          await page.goto(`${studio.base}/games/${project.id}/index.html?lang=fr&gbtest=1`);
          const read = () => page.evaluate(() => window.__gbtest.state());
          const deadline = Date.now() + 60000;
          let state = null;
          while (Date.now() < deadline) {
            state = await read().catch(() => null);
            if (state?.game?.player && state.canvases?.length) break;
            await sleep(300);
          }
          if (!state?.game) throw new Error('the game never started');
          // The race waits for its countdown (about 2 s).
          while (state.game.status === 'countdown' && Date.now() < deadline) {
            await sleep(250);
            state = await read();
          }
          await page.evaluate(() => window.__gbtest.hold('up'));
          await sleep(1500);
          state = await read();
          await page.evaluate(() => window.__gbtest.release());
          await page.screenshot({ path: join(outDir, `${label}.png`) });
          const w = state.game.world;
          const errs = [...errors, ...(state.errors ?? [])];
          if (errs.length) problems++;
          console.log(
            `${errs.length ? 'FAIL' : 'ok  '} ${label}: ${w?.layout ?? 'track'} models=${w?.decorModels} primitives=${w?.decorPrimitives} slots=[${scenery.join(',')}]${errs.length ? ` errors=${errs.join(' | ')}` : ''}`,
          );
        } catch (err) {
          problems++;
          console.log(`FAIL ${label}: ${err.message}`);
        } finally {
          await page.close();
        }
      }
    }
  }

  // The theme step of the assistant, with the 3D cards (needs `npm run build`).
  for (const style of STYLES) {
    const { project } = await api(studio.base, 'POST', '/api/projects', {
      name: `Cards ${style}`,
      emoji: '📷',
    });
    for (const [stepId, answer] of [
      ['view', '3d'],
      ['genre', 'explore-3d'],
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
      await page.screenshot({ path: join(outDir, `wizard-theme-${style}.png`) });
      console.log(`ok   wizard-theme-${style}.png`);
    } catch (err) {
      console.log(`skip wizard-theme-${style}: ${err.message}`);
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
