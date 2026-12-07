import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planBootstrap } from '../../deploy/start.mjs';

test('bootstrap is off by default and when disabled', () => {
  assert.equal(planBootstrap({}).enabled, false);
  assert.equal(planBootstrap({ GB_ASSETS_PROFILE: 'off' }).enabled, false);
  assert.equal(planBootstrap({ GB_ASSETS_PROFILE: '' }).enabled, false);
});

test('starter and full profiles are enabled, in the data volume', () => {
  const full = planBootstrap({ GB_ASSETS_PROFILE: 'full', DATA_DIR: '/data' });
  assert.deepEqual(
    { enabled: full.enabled, profile: full.profile, dataDir: full.dataDir },
    { enabled: true, profile: 'full', dataDir: '/data' },
  );
  assert.equal(planBootstrap({ GB_ASSETS_PROFILE: ' Starter ' }).profile, 'starter');
});

test('an unknown profile disables the bootstrap with a reason', () => {
  const plan = planBootstrap({ GB_ASSETS_PROFILE: 'huge' });
  assert.equal(plan.enabled, false);
  assert.match(plan.reason, /unknown GB_ASSETS_PROFILE/);
});

test('concurrency is bounded', () => {
  assert.equal(planBootstrap({ GB_ASSETS_PROFILE: 'full' }).concurrency, 2);
  assert.equal(
    planBootstrap({ GB_ASSETS_PROFILE: 'full', GB_ASSETS_CONCURRENCY: '99' }).concurrency,
    4,
  );
  assert.equal(
    planBootstrap({ GB_ASSETS_PROFILE: 'full', GB_ASSETS_CONCURRENCY: '0' }).concurrency,
    2,
  );
});
