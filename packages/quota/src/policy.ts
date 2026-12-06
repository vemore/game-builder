import type { QuotaConfig } from './config';
import type { PauseBlock, QuotaDecision, UsageSnapshot, UsageWindow } from './types';

const DAY_MS = 86_400_000;

/** Fractional days between `now` and `resetsAt` (never negative). */
export function daysUntil(resetsAt: Date, now: Date): number {
  return Math.max(0, (resetsAt.getTime() - now.getTime()) / DAY_MS);
}

/**
 * Weekly pause threshold in percent: 100 - reservePerDay * daysLeft.
 * Example: 3 days left, reserve 10 -> 70.
 */
export function weeklyLimitPercent(config: QuotaConfig, daysLeft: number): number {
  return 100 - config.weeklyReservePercentPerRemainingDay * daysLeft;
}

/** A window whose reset time is in the past has been reset: its old figures are stale. */
function isStale(window: UsageWindow, now: Date): boolean {
  return window.resetsAt !== null && window.resetsAt.getTime() <= now.getTime();
}

/**
 * Earliest time the weekly block clears, assuming usage stays constant: the limit rises by
 * `reserve` points per day elapsed, so it reaches `utilization` after
 * (100 - utilization) / reserve days before the reset. Never later than the reset itself.
 */
function weeklyResumeAt(window: UsageWindow, config: QuotaConfig, now: Date): Date | null {
  if (!window.resetsAt) return null;
  const reserve = config.weeklyReservePercentPerRemainingDay;
  if (reserve <= 0) return window.resetsAt;
  const daysBeforeResetWhenClear = (100 - window.utilizationPercent) / reserve;
  const at = window.resetsAt.getTime() - daysBeforeResetWhenClear * DAY_MS;
  return new Date(Math.min(window.resetsAt.getTime(), Math.max(at, now.getTime())));
}

/**
 * Pure policy (mirrors tools/quota-guard.mjs, with stale-window handling):
 *  - 5-hour window: pause when utilization >= fiveHourMaxPercent, until the window resets;
 *  - weekly window: pause when utilization >= 100 - reserve * daysLeft.
 * `snapshot` null means no usage source: the decision comes from `failOpenWhenUnknown`.
 */
export function evaluate(
  snapshot: UsageSnapshot | null,
  config: QuotaConfig,
  now: Date = new Date(),
): QuotaDecision {
  const blocks: PauseBlock[] = [];
  const five = snapshot?.fiveHour;
  const week = snapshot?.sevenDay;

  if (five && !isStale(five, now) && five.utilizationPercent >= config.fiveHourMaxPercent) {
    blocks.push({
      window: 'fiveHour',
      reason: `5h session at ${fmt(five.utilizationPercent)}% (max ${config.fiveHourMaxPercent}%)`,
      resumeAt: five.resetsAt,
    });
  }

  if (week && !isStale(week, now)) {
    // Without a reset time the days left are unknown: assume 0, so only the 100% ceiling applies.
    const daysLeft = week.resetsAt ? daysUntil(week.resetsAt, now) : 0;
    const limit = weeklyLimitPercent(config, daysLeft);
    if (week.utilizationPercent >= limit) {
      blocks.push({
        window: 'sevenDay',
        reason: `weekly at ${fmt(week.utilizationPercent)}% (limit ${fmt(limit)}% with ${daysLeft.toFixed(2)} days left)`,
        resumeAt: weeklyResumeAt(week, config, now),
      });
    }
  }

  if (blocks.length === 0) {
    // Only measurements that are still valid count: a window that has reset, or a weekly window
    // without a reset time (the reserve rule cannot be applied), is no usable data.
    const fiveFresh = Boolean(five && !isStale(five, now));
    const weekFresh = Boolean(week && !isStale(week, now) && week.resetsAt !== null);
    if (!fiveFresh && !weekFresh) return unknownDecision(config);
    return { go: true, reason: 'under limits', resumeAt: null, blocks, unknown: false };
  }
  return {
    go: false,
    reason: blocks.map((b) => b.reason).join('; '),
    resumeAt: latest(blocks.map((b) => b.resumeAt)),
    blocks,
    unknown: false,
  };
}

/** Decision when there is no usable measurement at all. */
export function unknownDecision(config: QuotaConfig): QuotaDecision {
  return {
    go: config.failOpenWhenUnknown,
    reason: `no usage source available (fail-open=${config.failOpenWhenUnknown})`,
    resumeAt: null,
    blocks: [],
    unknown: true,
  };
}

function latest(dates: (Date | null)[]): Date | null {
  let best: Date | null = null;
  for (const d of dates) {
    if (d && (!best || d.getTime() > best.getTime())) best = d;
  }
  return best;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}
