import type { UsageProvider, UsageSnapshot, UsageWindow } from '../types';

/**
 * Structural subset of `SDKRateLimitEvent` from @anthropic-ai/claude-agent-sdk (0.3.x):
 *
 *   { type: 'rate_limit_event', rate_limit_info: SDKRateLimitInfo, uuid, session_id }
 *   SDKRateLimitInfo = {
 *     status: 'allowed' | 'allowed_warning' | 'rejected';
 *     resetsAt?: number;          // epoch SECONDS
 *     rateLimitType?: 'five_hour' | 'seven_day' | 'seven_day_opus' | 'seven_day_sonnet'
 *                     | 'seven_day_overage_included' | 'overage';
 *     utilization?: number;       // fraction 0..1 of the window (e.g. 0.74)
 *     surpassedThreshold?: number; ...
 *   }
 *
 * A compile-time test (test/sdk-types.test-d.ts) checks that the real SDK type stays assignable
 * to this one, so a breaking SDK change shows up in `npm run typecheck`.
 */
export interface SdkRateLimitInfoLike {
  status: 'allowed' | 'allowed_warning' | 'rejected';
  resetsAt?: number;
  rateLimitType?: string;
  utilization?: number;
  /**
   * Not in the SDK typings (0.3.x) but sent by the API for subscription tokens: the utilization of
   * every window at once, e.g. { five_hour: { utilization: 0.18, resetsAt, status }, seven_day: {...} }.
   * This is the only place the figures appear while status is 'allowed'.
   */
  unifiedWindows?: Record<string, SdkUnifiedWindowLike | undefined>;
}

export interface SdkUnifiedWindowLike {
  utilization?: number;
  resetsAt?: number;
  status?: 'allowed' | 'allowed_warning' | 'rejected';
}

export interface SdkRateLimitEventLike {
  type: 'rate_limit_event';
  rate_limit_info: SdkRateLimitInfoLike;
}

/**
 * Provider fed by rate_limit_event messages streamed by the Agent SDK during queries. Call
 * `ingest(message)` for EVERY message of the `query()` stream (non-matching messages are ignored).
 * It costs nothing: no extra request is made.
 */
export class SdkRateLimitProvider implements UsageProvider {
  readonly name = 'sdk';
  private fiveHour?: UsageWindow & { observedAt: Date };
  private sevenDay?: UsageWindow & { observedAt: Date };

  constructor(private readonly now: () => Date = () => new Date()) {}

  /** Returns true when the message was a rate-limit event that updated the state. */
  ingest(message: unknown): boolean {
    if (!isRateLimitEvent(message)) return false;
    const info = message.rate_limit_info;
    const observedAt = this.now();
    let updated = false;
    // Per-model or overage windows are not part of the policy.
    const apply = (type: string | undefined, window: UsageWindow | null) => {
      if (!window) return;
      if (type === 'five_hour') this.fiveHour = { ...window, observedAt };
      else if (type === 'seven_day') this.sevenDay = { ...window, observedAt };
      else return;
      updated = true;
    };
    apply(info.rateLimitType, toWindow(info));
    if (info.unifiedWindows && typeof info.unifiedWindows === 'object') {
      for (const [type, w] of Object.entries(info.unifiedWindows)) {
        if (w && typeof w === 'object')
          apply(type, toWindow({ status: w.status ?? 'allowed', ...w }));
      }
    }
    return updated;
  }

  async getUsage(): Promise<UsageSnapshot | null> {
    if (!this.fiveHour && !this.sevenDay) return null;
    const observed = [this.fiveHour?.observedAt, this.sevenDay?.observedAt].filter(
      (d): d is Date => d !== undefined,
    );
    const observedAt = new Date(Math.max(...observed.map((d) => d.getTime())));
    return {
      source: this.name,
      observedAt,
      ...(this.fiveHour && { fiveHour: stripObserved(this.fiveHour) }),
      ...(this.sevenDay && { sevenDay: stripObserved(this.sevenDay) }),
    };
  }
}

function stripObserved(w: UsageWindow & { observedAt: Date }): UsageWindow {
  return { utilizationPercent: w.utilizationPercent, resetsAt: w.resetsAt };
}

function isRateLimitEvent(m: unknown): m is SdkRateLimitEventLike {
  return (
    !!m &&
    typeof m === 'object' &&
    (m as { type?: unknown }).type === 'rate_limit_event' &&
    typeof (m as { rate_limit_info?: unknown }).rate_limit_info === 'object' &&
    (m as { rate_limit_info?: unknown }).rate_limit_info !== null
  );
}

/**
 * Convert an SDK rate-limit info into a window.
 *  - `utilization` is a fraction 0..1 in the SDK (as in the CLI's unified rate-limit headers).
 *    Values above 1 are treated as already being percentages (defensive).
 *  - `status: 'rejected'` without a figure means the window is exhausted (100%).
 *  - `status: 'allowed'` without a figure carries no information: ignored.
 */
function toWindow(info: SdkRateLimitInfoLike): UsageWindow | null {
  let percent: number | null = null;
  if (typeof info.utilization === 'number' && Number.isFinite(info.utilization)) {
    percent = info.utilization <= 1 ? info.utilization * 100 : info.utilization;
  } else if (info.status === 'rejected') {
    percent = 100;
  }
  if (percent === null) return null;
  const resetsAt = typeof info.resetsAt === 'number' ? new Date(info.resetsAt * 1000) : null;
  return { utilizationPercent: percent, resetsAt };
}
