import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const style = await import(path.join(REPO_ROOT, 'templates/_shared/gb-style.js'));

const withSearch = (search, fn) => {
  const before = globalThis.location;
  globalThis.location = { search };
  try {
    return fn();
  } finally {
    if (before === undefined) delete globalThis.location;
    else globalThis.location = before;
  }
};

test('isPreview is only true for ?preview=1', () => {
  assert.equal(
    withSearch('?lang=fr&preview=1', () => style.isPreview()),
    true,
  );
  assert.equal(
    withSearch('?lang=fr', () => style.isPreview()),
    false,
  );
  assert.equal(
    withSearch('?preview=0', () => style.isPreview()),
    false,
  );
  assert.equal(style.isPreview(), false); // no location at all
});

test('previewLabel swaps the word for a symbol only in a preview clip', () => {
  assert.equal(
    withSearch('', () => style.previewLabel('hud.score', 'Score')),
    'Score',
  );
  assert.equal(
    withSearch('?preview=1', () => style.previewLabel('hud.score', 'Score')),
    '★',
  );
  // Lives are shown by the hearts alone: no symbol, no word.
  assert.equal(
    withSearch('?preview=1', () => style.previewLabel('hud.lives', 'Vies')),
    '',
  );
});

test('no preview symbol contains a letter, so one clip serves every language', () => {
  for (const key of ['hud.score', 'hud.coins', 'hud.gems', 'hud.lives', 'hud.time']) {
    const label = withSearch('?preview=1', () => style.previewLabel(key, 'word'));
    assert.doesNotMatch(label, /\p{L}/u, key);
  }
});

test('outlines are thickest in the cartoon style', () => {
  const widths = ['pixel-art', 'cartoon', 'hand-drawn'].map((s) => style.outlineWidth(s, 40, 40));
  assert.ok(widths[1] > widths[0] && widths[1] > widths[2], widths.join(','));
  assert.ok(style.outlineWidth('cartoon', 400, 400) <= 7);
});

test('canvas games: the theme gives the style, pixel-art draws on a small buffer', () => {
  assert.equal(style.styleOfTheme('retro'), 'pixel-art');
  assert.equal(style.styleOfTheme('candy'), 'cartoon');
  assert.equal(style.styleOfTheme('sketch'), 'hand-drawn');
  assert.equal(style.styleOfTheme('neon'), null);
  assert.ok(style.canvasPixelFactor('pixel-art') > 1);
  assert.equal(style.canvasPixelFactor('cartoon'), 1);
  assert.equal(style.canvasPixelFactor(null), 1);
});
