import { describe, expect, it } from 'vitest';
import { DEFAULT_QUOTA_CONFIG, evaluate, weeklyLimitPercent, type UsageSnapshot } from '../src';

const now = new Date('2026-12-06T12:00:00.000Z');
const inHours = (h: number) => new Date(now.getTime() + h * 3_600_000);
const inDays = (d: number) => inHours(d * 24);
const config = DEFAULT_QUOTA_CONFIG; // 5h: 50%, weekly reserve: 10%/day

const snap = (s: Partial<UsageSnapshot>): UsageSnapshot => ({
  source: 'test',
  observedAt: now,
  ...s,
});

describe('weekly limit formula', () => {
  it('is 100 - 10 * daysLeft', () => {
    expect(weeklyLimitPercent(config, 3)).toBe(70);
    expect(weeklyLimitPercent(config, 0)).toBe(100);
    expect(weeklyLimitPercent(config, 6.5)).toBe(35);
  });
});

describe('five-hour window', () => {
  it('continues under 50%', () => {
    const d = evaluate(
      snap({ fiveHour: { utilizationPercent: 49.9, resetsAt: inHours(3) } }),
      config,
      now,
    );
    expect(d.go).toBe(true);
  });

  it('pauses at exactly 50% until the window resets', () => {
    const reset = inHours(3);
    const d = evaluate(
      snap({ fiveHour: { utilizationPercent: 50, resetsAt: reset } }),
      config,
      now,
    );
    expect(d.go).toBe(false);
    expect(d.resumeAt?.toISOString()).toBe(reset.toISOString());
    expect(d.blocks[0]?.window).toBe('fiveHour');
  });

  it('honours a custom threshold', () => {
    const d = evaluate(
      snap({ fiveHour: { utilizationPercent: 60, resetsAt: inHours(1) } }),
      { ...config, fiveHourMaxPercent: 80 },
      now,
    );
    expect(d.go).toBe(true);
  });

  it('ignores a window that already reset', () => {
    const d = evaluate(
      snap({ fiveHour: { utilizationPercent: 90, resetsAt: inHours(-1) } }),
      config,
      now,
    );
    expect(d.go).toBe(true);
  });
});

describe('weekly window', () => {
  it('stops at 70% when 3 days are left', () => {
    const week = (u: number) => snap({ sevenDay: { utilizationPercent: u, resetsAt: inDays(3) } });
    expect(evaluate(week(69.9), config, now).go).toBe(true);
    expect(evaluate(week(70), config, now).go).toBe(false);
  });

  it('uses fractional days (1.5 days left -> limit 85%)', () => {
    const week = (u: number) =>
      snap({ sevenDay: { utilizationPercent: u, resetsAt: inDays(1.5) } });
    expect(evaluate(week(84), config, now).go).toBe(true);
    expect(evaluate(week(85), config, now).go).toBe(false);
  });

  it('only stops at 100% on the last instant', () => {
    const d = evaluate(
      snap({ sevenDay: { utilizationPercent: 99, resetsAt: inHours(0) } }),
      config,
      now,
    );
    // resetsAt === now: window is stale (already reset)
    expect(d.go).toBe(true);
    const d2 = evaluate(
      snap({ sevenDay: { utilizationPercent: 99, resetsAt: inHours(0.001) } }),
      config,
      now,
    );
    expect(d2.go).toBe(true);
  });

  it('resumes earlier than the weekly reset when the limit relaxes below the usage', () => {
    // 80% used, 3 days left: limit 70. Limit reaches 80 when 2 days are left -> resume in 1 day.
    const d = evaluate(
      snap({ sevenDay: { utilizationPercent: 80, resetsAt: inDays(3) } }),
      config,
      now,
    );
    expect(d.go).toBe(false);
    expect(d.resumeAt?.toISOString()).toBe(inDays(1).toISOString());
  });

  it('never resumes later than the weekly reset', () => {
    const d = evaluate(
      snap({ sevenDay: { utilizationPercent: 100, resetsAt: inDays(2) } }),
      config,
      now,
    );
    expect(d.go).toBe(false);
    expect(d.resumeAt?.getTime()).toBeLessThanOrEqual(inDays(2).getTime());
  });
});

describe('combined and unknown', () => {
  it('reports the latest resume time when both windows block', () => {
    const d = evaluate(
      snap({
        fiveHour: { utilizationPercent: 55, resetsAt: inHours(2) },
        sevenDay: { utilizationPercent: 100, resetsAt: inDays(2) },
      }),
      config,
      now,
    );
    expect(d.go).toBe(false);
    expect(d.blocks).toHaveLength(2);
    expect(d.resumeAt?.toISOString()).toBe(inDays(2).toISOString());
  });

  it('follows failOpenWhenUnknown when nothing is measured', () => {
    expect(evaluate(null, config, now)).toMatchObject({ go: true, unknown: true });
    expect(evaluate(null, { ...config, failOpenWhenUnknown: false }, now)).toMatchObject({
      go: false,
      unknown: true,
    });
  });

  it('is unknown (fail-closed pauses) when every window is stale or lacks a reset time', () => {
    const closed = { ...config, failOpenWhenUnknown: false };
    const staleBoth = snap({
      fiveHour: { utilizationPercent: 10, resetsAt: inHours(-1) },
      sevenDay: { utilizationPercent: 10, resetsAt: inDays(-1) },
    });
    expect(evaluate(staleBoth, closed, now)).toMatchObject({ go: false, unknown: true });
    expect(evaluate(staleBoth, config, now)).toMatchObject({ go: true, unknown: true });
    const weekNoReset = snap({ sevenDay: { utilizationPercent: 10, resetsAt: null } });
    expect(evaluate(weekNoReset, closed, now)).toMatchObject({ go: false, unknown: true });
  });
});
