import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bootstrapAssets, planBootstrap } from '../../deploy/start.mjs';
import { INDEX_LOCK_FILE } from '../../apps/server/src/assets/index-lock.ts';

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

// GB-158: the bootstrap waits for the index lock held by another live process.
describe('bootstrapAssets and the index lock', () => {
  const setup = () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-bootstrap-'));
    const assetsDir = path.join(dataDir, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });
    const plan = planBootstrap({ GB_ASSETS_PROFILE: 'starter', DATA_DIR: dataDir });
    const lockFile = path.join(assetsDir, INDEX_LOCK_FILE);
    const calls = [];
    const run = async (args) => {
      calls.push(path.basename(args[0]));
      // The lock is ours while the commands run.
      assert.equal(JSON.parse(fs.readFileSync(lockFile, 'utf8')).owner, 'bootstrap');
      return 0;
    };
    return { dataDir, assetsDir, plan, lockFile, calls, run };
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  test('waits while another live process holds the lock, then runs and releases it', async () => {
    const { dataDir, plan, lockFile, calls, run } = setup();
    // Parent pid: alive and not ours.
    const holder = { pid: process.ppid, owner: 'indexer', startedAt: new Date().toISOString() };
    fs.writeFileSync(lockFile, JSON.stringify(holder));
    try {
      let done = false;
      const p = bootstrapAssets(plan, {}, { run, pollMs: 10 }).then((ok) => {
        done = true;
        return ok;
      });
      await sleep(80);
      assert.equal(done, false);
      assert.deepEqual(calls, []);
      fs.rmSync(lockFile);
      assert.equal(await p, true);
      assert.deepEqual(calls, ['download.mjs', 'index.mjs']);
      assert.equal(fs.existsSync(lockFile), false, 'lock released after the run');
      const status = JSON.parse(
        fs.readFileSync(path.join(dataDir, 'assets', '_status.json'), 'utf8'),
      );
      assert.equal(status.state, 'done');
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  test('runs at once on a free lock and releases it even when a command fails', async () => {
    const { dataDir, plan, lockFile, calls } = setup();
    try {
      const failing = async (args) => {
        calls.push(path.basename(args[0]));
        return 3;
      };
      assert.equal(await bootstrapAssets(plan, {}, { run: failing, pollMs: 10 }), false);
      assert.deepEqual(calls, ['download.mjs']);
      assert.equal(fs.existsSync(lockFile), false);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
