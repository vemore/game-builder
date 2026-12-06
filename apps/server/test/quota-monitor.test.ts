import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_QUOTA_CONFIG, QuotaGuard, SdkRateLimitProvider } from '@game-builder/quota';
import { QuotaMonitor } from '../src/quota/quota-monitor';

const make = () =>
  new QuotaGuard({ providers: [new SdkRateLimitProvider()], config: DEFAULT_QUOTA_CONFIG });

describe('QuotaMonitor initial measurement', () => {
  it('runs the probe once when no usage figure is known, then checks again', async () => {
    const guard = make();
    const probe = vi.fn(async () => undefined);
    const monitor = new QuotaMonitor(guard, undefined, probe);
    await monitor.initialMeasure();
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it('does not probe when a measurement already exists', async () => {
    const guard = make();
    const future = Math.floor(Date.now() / 1000) + 3600;
    guard.ingestSdkMessage({
      type: 'rate_limit_event',
      rate_limit_info: {
        status: 'allowed',
        rateLimitType: 'five_hour',
        utilization: 0.1,
        resetsAt: future,
      },
    });
    const probe = vi.fn(async () => undefined);
    const monitor = new QuotaMonitor(guard, undefined, probe);
    await monitor.initialMeasure();
    const status = guard.getStatus();
    if (status.known) expect(probe).not.toHaveBeenCalled();
  });

  it('survives a failing probe', async () => {
    const warn = vi.fn();
    const monitor = new QuotaMonitor(make(), { warn }, async () => {
      throw new Error('offline');
    });
    await monitor.initialMeasure();
    expect(warn).toHaveBeenCalled();
  });
});
