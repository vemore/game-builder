import { describe, expect, it, vi } from 'vitest';
import {
  OAuthUsageEndpointProvider,
  OAUTH_BETA_HEADER,
  SdkRateLimitProvider,
  parseOAuthUsage,
} from '../src';

const now = new Date('2026-12-06T12:00:00.000Z');
const epoch = (d: Date) => Math.floor(d.getTime() / 1000);

describe('SdkRateLimitProvider', () => {
  it('ignores unrelated messages and returns null before any event', async () => {
    const p = new SdkRateLimitProvider(() => now);
    expect(p.ingest({ type: 'assistant' })).toBe(false);
    expect(p.ingest(null)).toBe(false);
    expect(await p.getUsage()).toBeNull();
  });

  it('converts fractional utilization to percent and resetsAt seconds to a Date', async () => {
    const p = new SdkRateLimitProvider(() => now);
    const reset = new Date(now.getTime() + 3 * 3_600_000);
    expect(
      p.ingest({
        type: 'rate_limit_event',
        rate_limit_info: {
          status: 'allowed_warning',
          rateLimitType: 'five_hour',
          utilization: 0.74,
          resetsAt: epoch(reset),
        },
      }),
    ).toBe(true);
    p.ingest({
      type: 'rate_limit_event',
      rate_limit_info: {
        status: 'allowed',
        rateLimitType: 'seven_day',
        utilization: 0.31,
        resetsAt: epoch(new Date(now.getTime() + 4 * 86_400_000)),
      },
    });
    const snap = await p.getUsage();
    expect(snap?.source).toBe('sdk');
    expect(snap?.fiveHour?.utilizationPercent).toBeCloseTo(74);
    expect(snap?.fiveHour?.resetsAt?.getTime()).toBe(epoch(reset) * 1000);
    expect(snap?.sevenDay?.utilizationPercent).toBeCloseTo(31);
  });

  it('treats a rejected status without figure as 100%', async () => {
    const p = new SdkRateLimitProvider(() => now);
    p.ingest({
      type: 'rate_limit_event',
      rate_limit_info: {
        status: 'rejected',
        rateLimitType: 'five_hour',
        resetsAt: epoch(now) + 600,
      },
    });
    expect((await p.getUsage())?.fiveHour?.utilizationPercent).toBe(100);
  });

  it('ignores per-model and overage windows and figure-less allowed events', async () => {
    const p = new SdkRateLimitProvider(() => now);
    expect(
      p.ingest({
        type: 'rate_limit_event',
        rate_limit_info: { status: 'allowed', rateLimitType: 'five_hour' },
      }),
    ).toBe(false);
    expect(
      p.ingest({
        type: 'rate_limit_event',
        rate_limit_info: { status: 'allowed', rateLimitType: 'seven_day_opus', utilization: 0.9 },
      }),
    ).toBe(false);
    expect(await p.getUsage()).toBeNull();
  });

  it('reads both windows from unifiedWindows on a figure-less allowed event (real API shape)', async () => {
    const p = new SdkRateLimitProvider(() => now);
    // Shape observed from the API with a `claude setup-token` subscription token (2026-12).
    expect(
      p.ingest({
        type: 'rate_limit_event',
        rate_limit_info: {
          status: 'allowed',
          resetsAt: 1796585400,
          rateLimitType: 'five_hour',
          overageStatus: 'rejected',
          isUsingOverage: false,
          unifiedWindows: {
            five_hour: { utilization: 0.18, resetsAt: 1796585400, status: 'allowed' },
            seven_day: { utilization: 0.17, resetsAt: 1797094800, status: 'allowed' },
          },
        },
      }),
    ).toBe(true);
    const snap = await p.getUsage();
    expect(snap?.fiveHour?.utilizationPercent).toBeCloseTo(18);
    expect(snap?.fiveHour?.resetsAt?.getTime()).toBe(1796585400 * 1000);
    expect(snap?.sevenDay?.utilizationPercent).toBeCloseTo(17);
    expect(snap?.sevenDay?.resetsAt?.getTime()).toBe(1797094800 * 1000);
  });
});

describe('OAuthUsageEndpointProvider', () => {
  const body = {
    five_hour: { utilization: 42, resets_at: '2026-12-06T15:00:00Z' },
    seven_day: { utilization: 12.5, resets_at: '2026-12-10T00:00:00Z' },
  };

  it('parses the endpoint payload', () => {
    const snap = parseOAuthUsage(body, now);
    expect(snap?.fiveHour?.utilizationPercent).toBe(42);
    expect(snap?.sevenDay?.resetsAt?.toISOString()).toBe('2026-12-10T00:00:00.000Z');
    expect(parseOAuthUsage({}, now)).toBeNull();
    expect(parseOAuthUsage('nope', now)).toBeNull();
  });

  it('returns null without a token and does not call the network', async () => {
    const fetchMock = vi.fn();
    const p = new OAuthUsageEndpointProvider({
      getToken: () => undefined,
      fetch: fetchMock as unknown as typeof fetch,
    });
    expect(await p.getUsage()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the bearer token and beta header, and caches between calls', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));
    let t = now.getTime();
    const p = new OAuthUsageEndpointProvider({
      getToken: () => 'test-token-value',
      fetch: fetchMock as unknown as typeof fetch,
      now: () => new Date(t),
      minIntervalMs: 60_000,
    });
    expect((await p.getUsage())?.fiveHour?.utilizationPercent).toBe(42);
    await p.getUsage();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.anthropic.com/api/oauth/usage');
    expect((init.headers as Record<string, string>)['anthropic-beta']).toBe(OAUTH_BETA_HEADER);
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer test-token-value');
    t += 61_000;
    await p.getUsage();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('disables itself after 401/403', async () => {
    const fetchMock = vi.fn(async () => new Response('no', { status: 403 }));
    const p = new OAuthUsageEndpointProvider({
      getToken: () => 'x',
      fetch: fetchMock as unknown as typeof fetch,
    });
    expect(await p.getUsage()).toBeNull();
    expect(p.disabledReason).toMatch(/403/);
    await p.getUsage();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns null on network errors', async () => {
    const p = new OAuthUsageEndpointProvider({
      getToken: () => 'x',
      fetch: (async () => {
        throw new Error('offline');
      }) as typeof fetch,
    });
    expect(await p.getUsage()).toBeNull();
    expect(p.disabledReason).toBeNull();
  });
});
