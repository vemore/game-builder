import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareAnswer, matches, validSpec } from '../../tools/sheet-poses-expect.mjs';

const dir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../apps/server/test/fixtures/sheets',
);
const expectations = JSON.parse(fs.readFileSync(path.join(dir, 'expectations.json'), 'utf8'));

test('every expectation names a fixture and has valid jump and hurt specs (GB-160)', () => {
  for (const [file, spec] of Object.entries(expectations)) {
    assert.ok(fs.existsSync(path.join(dir, file)), `${file} is not a fixture`);
    assert.ok(validSpec(spec.jump), `${file}: bad jump`);
    assert.ok(validSpec(spec.hurt), `${file}: bad hurt`);
  }
});

test('matches: null, a row, several rows, skip', () => {
  assert.equal(matches(null, null), true);
  assert.equal(matches(null, 2), false);
  assert.equal(matches(2, 2), true);
  assert.equal(matches(2, null), false);
  assert.equal(matches([1, 9], 9), true);
  assert.equal(matches([1, 9], 3), false);
  assert.equal(matches('skip', 5), true);
});

test('compareAnswer reads PoseAnswer runs (0-based) as rows from 1', () => {
  const expected = { jump: 2, hurt: null };
  assert.deepEqual(compareAnswer(expected, { jump: { run: 1 }, hurt: null }), {
    ok: true,
    problems: [],
  });
  const bad = compareAnswer(expected, { jump: { run: 0 }, hurt: { run: 2 } });
  assert.equal(bad.ok, false);
  assert.equal(bad.problems.length, 2);
  assert.equal(compareAnswer(expected, null).ok, false);
});
