import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const { backdropColors, luminance } = await import(
  path.join(REPO_ROOT, 'templates/platformer-2d/game/src/palette.js')
);
const { THEME_PALETTES } = await import(
  path.join(REPO_ROOT, 'packages/shared/src/theme-palettes.ts')
);

const STYLES = ['pixel-art', 'cartoon', 'hand-drawn'];
const diff = (a, b) => Math.abs(luminance(a) - luminance(b));

test('the hills stand out from the sky with the default colours, in the three styles', () => {
  for (const style of STYLES) {
    const c = backdropColors('#8fd3ff', '#5cc15a', style);
    const behind = backdropColors('#8fd3ff', '#5cc15a', style).skyBottom;
    assert.ok(diff(c.hill, behind) >= 0.15, `${style}: hill vs sky`);
    assert.ok(diff(c.far, behind) >= 0.05, `${style}: far hill vs sky`);
    assert.ok(diff(c.hill, c.far) >= 0.05, `${style}: two rows differ`);
  }
});

test('the hills stand out from the sky for every theme palette', () => {
  for (const [id, p] of Object.entries(THEME_PALETTES)) {
    for (const style of STYLES) {
      const c = backdropColors(p.sky, p.ground, style);
      assert.ok(diff(c.hill, c.skyMid) >= 0.12, `${id}/${style}: hill vs sky`);
      assert.ok(diff(c.hill, c.far) >= 0.04, `${id}/${style}: rows`);
    }
  }
});

test('the pixel-art horizon is less washed out than the others', () => {
  const pixel = backdropColors('#8fd3ff', '#5cc15a', 'pixel-art');
  const cartoon = backdropColors('#8fd3ff', '#5cc15a', 'cartoon');
  assert.ok(luminance(pixel.skyBottom) < luminance(cartoon.skyBottom));
});

test('the sky is dithered, so a dark sky has no wide flat bands', async () => {
  const { skyPixels } = await import(
    path.join(REPO_ROOT, 'templates/platformer-2d/game/src/palette.js')
  );
  const p = THEME_PALETTES.space;
  const c = backdropColors(p.sky, p.ground, 'pixel-art');
  const w = 16;
  const h = 280;
  const px = skyPixels(w, h, c);
  assert.equal(px.length, w * h * 4);
  // Longest run of rows that are strictly identical across the whole row: without dither a dark
  // gradient has runs of dozens of rows.
  const rowKey = (y) => Array.from(px.slice(y * w * 4, (y + 1) * w * 4)).join(',');
  let longest = 1;
  let run = 1;
  for (let y = 1; y < h; y++) {
    run = rowKey(y) === rowKey(y - 1) ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  assert.ok(longest <= 4, `longest flat run: ${longest} rows`);
  // Still follows the gradient: the bottom is lighter than the top.
  const lum = (y) => px[y * w * 4] + px[y * w * 4 + 1] + px[y * w * 4 + 2];
  assert.ok(lum(h - 1) > lum(0));
});

test('the pixel-art sky is already on the palette of the pixel-art filter (no wide bands after it)', async () => {
  const { skyPixels, PIXEL_ART_STEP, PIXEL_ART_LEVELS } = await import(
    path.join(REPO_ROOT, 'templates/platformer-2d/game/src/palette.js')
  );
  // The levels the filter squeezes the picture to (templates/_shared/gb-style.js).
  const shared = await import(path.join(REPO_ROOT, 'templates/_shared/gb-style.js'));
  assert.equal(PIXEL_ART_LEVELS, shared.PIXEL_ART_LEVELS);
  assert.equal(PIXEL_ART_STEP, 255 / (PIXEL_ART_LEVELS - 1));
  const w = 16;
  const h = 187;
  for (const id of ['space', 'desert', 'grassland']) {
    const p = THEME_PALETTES[id];
    const c = backdropColors(p.sky, p.ground, 'pixel-art');
    const px = skyPixels(w, h, c, PIXEL_ART_STEP);
    // Every value is a level of the filter, so the filter leaves the sky as it is.
    for (let i = 0; i < px.length; i += 4) {
      for (let k = 0; k < 3; k++) {
        const level = Math.round(px[i + k] / PIXEL_ART_STEP);
        assert.equal(px[i + k], Math.round(level * PIXEL_ART_STEP), `${id}: not a level`);
      }
    }
    // The dither keeps the average colour of a band of rows close to the gradient, instead of
    // snapping it to the nearest level (which is what draws the wide bands).
    const mean = (y0, y1, k) => {
      let sum = 0;
      for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) sum += px[(y * w + x) * 4 + k];
      return sum / ((y1 - y0) * w);
    };
    const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
    const mid = hex(c.skyMid);
    const y = Math.round(h * 0.7);
    for (let k = 0; k < 3; k++) {
      assert.ok(
        Math.abs(mean(y - 4, y + 4, k) - mid[k]) <= 6,
        `${id}: channel ${k} mean ${mean(y - 4, y + 4, k)} vs ${mid[k]}`,
      );
    }
  }
});

test('the pixel-art palette is fine enough: two dither dots of the sky never differ much (GB-073, GB-074)', async () => {
  const { skyPixels, PIXEL_ART_STEP } = await import(
    path.join(REPO_ROOT, 'templates/platformer-2d/game/src/palette.js')
  );
  // With 6 levels (step 51) the dots of the dithered sky alternated between teal and blue, a wide
  // band with a ragged edge. Every dot of a row of the sky stays within one step of the gradient.
  assert.ok(PIXEL_ART_STEP <= 12, `step ${PIXEL_ART_STEP}`);
  for (const [id, p] of Object.entries(THEME_PALETTES)) {
    const c = backdropColors(p.sky, p.ground, 'pixel-art');
    const px = skyPixels(8, 187, c, PIXEL_ART_STEP);
    for (let y = 0; y < 187; y++) {
      for (let k = 0; k < 3; k++) {
        const row = Array.from({ length: 8 }, (_, x) => px[(y * 8 + x) * 4 + k]);
        const spread = Math.max(...row) - Math.min(...row);
        assert.ok(spread <= Math.ceil(PIXEL_ART_STEP) + 1, `${id}: row ${y} spread ${spread}`);
      }
    }
  }
});
