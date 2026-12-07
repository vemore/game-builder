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
