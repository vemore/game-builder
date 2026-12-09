// GB-062: the sky picture of explore-3d. The pure colour helpers are tested in plain Node; the
// loading itself needs a browser (it is checked by the smoke test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const GAME = path.join(REPO_ROOT, 'templates/explore-3d/game');
// GB-118: the race has the same sky parameter, label and previews as the island.
const TEMPLATES = ['explore-3d', 'race-3d'];
const { averageColor, lightFactor, skyPictureUrls, skyGradientKind, SKY_KINDS, SKY_GRADIENTS } =
  await import(path.join(GAME, 'src/sky.js'));

const pixels = (rgb, count) =>
  Uint8ClampedArray.from(Array.from({ length: count }, () => [...rgb, 255]).flat());

test('averageColor reads the mean colour and the luminance of a band of pixels', () => {
  const white = averageColor(pixels([255, 255, 255], 8), 4, 2);
  assert.deepEqual([white.r, white.g, white.b], [1, 1, 1]);
  assert.ok(Math.abs(white.luminance - 1) < 1e-9);
  const mixed = averageColor(Uint8ClampedArray.from([255, 0, 0, 255, 0, 0, 255, 255]), 2, 1);
  assert.equal(mixed.r, 0.5);
  assert.equal(mixed.b, 0.5);
  assert.equal(averageColor([], 0, 0).luminance, 0.5);
});

test('lightFactor dims the lights under a dark sky, never below the readable minimum', () => {
  assert.equal(lightFactor(1), 1);
  assert.equal(lightFactor(0.6), 1);
  assert.ok(lightFactor(0.2) < lightFactor(0.5));
  assert.ok(lightFactor(0) >= 0.5);
  assert.ok(lightFactor(-1) >= 0.5);
});

for (const id of TEMPLATES) {
  test(`${id}: the sky slot is declared, translated and switchable (GB-062)`, () => {
    const dir = path.join(REPO_ROOT, 'templates', id);
    const meta = JSON.parse(fs.readFileSync(path.join(dir, 'template.json'), 'utf8'));
    assert.ok(meta.assetSlots.some((s) => s.key === 'sky'));
    const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'game/game.config.json'), 'utf8'));
    const param = cfg.params.find((p) => p.key === 'useSkyImage');
    assert.equal(param?.type, 'boolean');
    assert.equal(param?.value, true);
    for (const lng of ['fr', 'en']) {
      const loc = JSON.parse(fs.readFileSync(path.join(dir, `locales/${lng}.json`), 'utf8'));
      assert.ok(loc.templates[id].slots.sky, `${lng} slot label`);
      assert.ok(loc.params[id].useSkyImage.label, `${lng} param label`);
    }
  });
}

test('GB-114: each value of the sky parameter names a skybox of the library and has a gradient', () => {
  assert.deepEqual(SKY_KINDS, ['day', 'sunset', 'night', 'space']);
  for (const kind of SKY_KINDS) {
    const urls = skyPictureUrls(kind, '/assets/theme-sky.png');
    assert.ok(urls.length > 0);
    for (const url of urls)
      assert.match(url, /^\/assets\/kenney-skyboxes-[a-z0-9-]+\/Skyboxes\/[^/]+\.png$/);
    assert.equal(skyGradientKind(kind), kind);
    assert.equal(SKY_GRADIENTS[kind].stops.length, 3);
  }
  // The space sky falls back to the starter pack when the full profile is not installed.
  assert.ok(skyPictureUrls('space').length > 1);
});

test('GB-114: auto (or an unknown value) keeps the sky of the theme, else the plain colour', () => {
  for (const choice of ['auto', undefined, '', 'volcano']) {
    assert.deepEqual(skyPictureUrls(choice, '/assets/theme-sky.png'), ['/assets/theme-sky.png']);
    assert.deepEqual(skyPictureUrls(choice, undefined), []);
    assert.equal(skyGradientKind(choice), null);
  }
});

for (const id of TEMPLATES) {
  test(`GB-114: ${id}: the sky parameter has a label, an explanation and a preview per value, FR and EN`, () => {
    const config = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'templates', id, 'game/game.config.json'), 'utf8'),
    );
    const param = config.params.find((p) => p.key === 'sky');
    assert.equal(param.type, 'select');
    assert.equal(param.default, 'auto');
    assert.deepEqual(
      param.options.map((o) => o.value),
      ['auto', ...SKY_KINDS],
    );
    for (const lang of ['fr', 'en']) {
      const file = path.join(REPO_ROOT, `templates/${id}/locales/${lang}.json`);
      const texts = JSON.parse(fs.readFileSync(file, 'utf8')).params[id].sky;
      assert.ok(texts.label && texts.explain);
      for (const option of param.options)
        assert.ok(texts.options[option.value], `${lang} ${option.value}`);
    }
    for (const option of param.options) assert.ok(option.swatch?.length >= 2, option.value);
  });
}
