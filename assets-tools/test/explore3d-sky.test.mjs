// GB-062: the sky picture of explore-3d. The pure colour helpers are tested in plain Node; the
// loading itself needs a browser (it is checked by the smoke test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const GAME = path.join(REPO_ROOT, 'templates/explore-3d/game');
const { averageColor, lightFactor } = await import(path.join(GAME, 'src/sky.js'));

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

test('the sky slot is declared, translated and switchable (GB-062)', () => {
  const meta = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, 'templates/explore-3d/template.json'), 'utf8'),
  );
  assert.ok(meta.assetSlots.some((s) => s.key === 'sky'));
  const cfg = JSON.parse(fs.readFileSync(path.join(GAME, 'game.config.json'), 'utf8'));
  const param = cfg.params.find((p) => p.key === 'useSkyImage');
  assert.equal(param?.type, 'boolean');
  assert.equal(param?.value, true);
  for (const lng of ['fr', 'en']) {
    const loc = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, `templates/explore-3d/locales/${lng}.json`), 'utf8'),
    );
    assert.ok(loc.templates['explore-3d'].slots.sky, `${lng} slot label`);
    assert.ok(loc.params['explore-3d'].useSkyImage.label, `${lng} param label`);
  }
});
