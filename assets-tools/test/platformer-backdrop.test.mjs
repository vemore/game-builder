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
