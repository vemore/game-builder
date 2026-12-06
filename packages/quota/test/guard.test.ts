import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_QUOTA_CONFIG,
  QuotaGuard,
  SdkRateLimitProvider,
  type UsageProvider,
  type UsageSnapshot,
} from '../src';

const start = new Date('2026-12-06T12:00:00.000Z');

class Clock {
  t = start.getTime();
  now = () => new Date(this.t);
  advance(ms: number) {
    this.t += ms;
  }
}

function fakeProvider(get: () => UsageSnapshot | null, name = 'fake'): UsageProvider {
  return { name, getUsage: async () => get() };
}

const quiet = { warn: () => {} };
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('QuotaGuard', () => {
  it('pauses, emits events once per transition and resumes when usage drops', async () => {
    const clock = new Clock();
    let utilization = 60;
    const guard = new QuotaGuard({
      config: DEFAULT_QUOTA_CONFIG,
      now: clock.now,
      logger: quiet,
      providers: [
        fakeProvider(() => ({
          source: 'fake',
          observedAt: clock.now(),
          fiveHour: { utilizationPercent: utilization, resetsAt: new Date(clock.t + 3_600_000) },
        })),
      ],
    });
    const paused = vi.fn();
    const resumed = vi.fn();
    guard.on('paused', paused);
    guard.on('resumed', resumed);

    expect((await guard.check()).go).toBe(false);
    await guard.check();
    expect(paused).toHaveBeenCalledTimes(1);
    expect(guard.getStatus()).toMatchObject({ available: false, known: true, source: 'fake' });

    utilization = 20;
    clock.advance(1000);
    expect((await guard.check()).go).toBe(true);
    expect(resumed).toHaveBeenCalledTimes(1);
    expect(guard.getStatus().available).toBe(true);
  });

  it('waitUntilAvailable sleeps until the expected resume time then returns', async () => {
    const clock = new Clock();
    const sleeps: number[] = [];
    const guard = new QuotaGuard({
      config: DEFAULT_QUOTA_CONFIG,
      now: clock.now,
      logger: quiet,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock.advance(ms);
      },
      providers: [
        fakeProvider(() => ({
          source: 'fake',
          observedAt: new Date(start),
          fiveHour: { utilizationPercent: 70, resetsAt: new Date(start.getTime() + 600_000) },
        })),
      ],
    });
    const decision = await guard.waitUntilAvailable();
    expect(decision.go).toBe(true);
    // Window resets in 10 min, poll interval is 5 min: two sleeps of 5 min, then go.
    expect(sleeps).toEqual([300_000, 300_000]);
  });

  it('waitUntilAvailable rejects when aborted', async () => {
    const guard = new QuotaGuard({
      config: DEFAULT_QUOTA_CONFIG,
      logger: quiet,
      providers: [
        fakeProvider(() => ({
          source: 'fake',
          observedAt: new Date(),
          fiveHour: { utilizationPercent: 99, resetsAt: new Date(Date.now() + 3_600_000) },
        })),
      ],
    });
    const ac = new AbortController();
    const p = guard.waitUntilAvailable(ac.signal);
    setTimeout(() => ac.abort(new Error('stop')), 20);
    await expect(p).rejects.toThrow('stop');
  });

  it('fails open when no provider has data, and fails closed when configured', async () => {
    const open = new QuotaGuard({ providers: [fakeProvider(() => null)], logger: quiet });
    expect(await open.check()).toMatchObject({ go: true, unknown: true });
    expect(open.getStatus().known).toBe(false);
    const closed = new QuotaGuard({
      config: { ...DEFAULT_QUOTA_CONFIG, failOpenWhenUnknown: false },
      providers: [fakeProvider(() => null)],
      logger: quiet,
    });
    expect((await closed.check()).go).toBe(false);
  });

  it('prefers the freshest observation per window', async () => {
    const clock = new Clock();
    const old: UsageSnapshot = {
      source: 'sdk',
      observedAt: new Date(start.getTime() - 3_600_000),
      fiveHour: { utilizationPercent: 80, resetsAt: new Date(start.getTime() + 3_600_000) },
    };
    const fresh: UsageSnapshot = {
      source: 'oauth-usage',
      observedAt: start,
      fiveHour: { utilizationPercent: 10, resetsAt: new Date(start.getTime() + 3_600_000) },
    };
    const guard = new QuotaGuard({
      now: clock.now,
      logger: quiet,
      providers: [fakeProvider(() => old, 'sdk'), fakeProvider(() => fresh, 'oauth-usage')],
    });
    expect((await guard.check()).go).toBe(true);
    expect(guard.getStatus().source).toBe('oauth-usage');
  });

  it('reportRateLimitError forces a pause until the parsed reset time', async () => {
    const clock = new Clock();
    const guard = new QuotaGuard({
      now: clock.now,
      logger: quiet,
      providers: [fakeProvider(() => null)],
    });
    const paused = vi.fn();
    guard.on('paused', paused);
    const epoch = Math.floor(start.getTime() / 1000) + 1800;
    const d = guard.reportRateLimitError(`Claude AI usage limit reached|${epoch}`);
    expect(d.go).toBe(false);
    expect(d.resumeAt?.getTime()).toBe(epoch * 1000);
    expect(paused).toHaveBeenCalledTimes(1);
    expect((await guard.check()).go).toBe(false);
    clock.advance(1_801_000);
    expect((await guard.check()).go).toBe(true);
  });

  it('feeds SDK rate-limit events through ingestSdkMessage', async () => {
    const clock = new Clock();
    const sdk = new SdkRateLimitProvider(clock.now);
    const guard = new QuotaGuard({ now: clock.now, logger: quiet, providers: [sdk] });
    guard.ingestSdkMessage({
      type: 'rate_limit_event',
      rate_limit_info: {
        status: 'allowed_warning',
        rateLimitType: 'five_hour',
        utilization: 0.55,
        resetsAt: Math.floor(start.getTime() / 1000) + 3600,
      },
    });
    expect((await guard.check()).go).toBe(false);
  });

  it('persists state to disk and restores it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gb-quota-'));
    dirs.push(dir);
    const statePath = join(dir, 'state', 'quota.json');
    const clock = new Clock();
    const provider = fakeProvider(() => ({
      source: 'fake',
      observedAt: clock.now(),
      fiveHour: { utilizationPercent: 75, resetsAt: new Date(clock.t + 3_600_000) },
    }));
    const guard = new QuotaGuard({
      now: clock.now,
      logger: quiet,
      providers: [provider],
      statePath,
    });
    await guard.check();
    const saved = JSON.parse(readFileSync(statePath, 'utf8'));
    expect(saved).toMatchObject({ paused: true, snapshot: { source: 'fake' } });
    expect(saved.snapshot.fiveHour.utilizationPercent).toBe(75);

    // New process: no provider data, previous measurement is used until the window resets.
    const restored = new QuotaGuard({
      now: clock.now,
      logger: quiet,
      providers: [fakeProvider(() => null)],
      statePath,
    });
    const resumed = vi.fn();
    restored.on('resumed', resumed);
    expect((await restored.check()).go).toBe(false);
    clock.advance(3_700_000);
    expect((await restored.check()).go).toBe(true);
    expect(resumed).toHaveBeenCalledTimes(1);
  });
});
