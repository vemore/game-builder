import { readFileSync } from 'node:fs';
import { z } from 'zod';

/** Content of config/quota.json (committed, no secret). */
export const QuotaConfigSchema = z.object({
  /** Pause when the 5-hour window is at or above this percent. */
  fiveHourMaxPercent: z.number().min(0).max(100).default(50),
  /**
   * Weekly reserve: pause when weekly usage >= 100 - reserve * daysLeft, where daysLeft is the
   * (fractional) number of days before the weekly reset. 10 -> at 3 days left, stop at 70%.
   */
  weeklyReservePercentPerRemainingDay: z.number().min(0).max(100).default(10),
  /** Delay between two polls while waiting for availability. */
  pollIntervalSeconds: z.number().positive().default(300),
  /** When no usage source is available: true = continue (with a warning), false = pause. */
  failOpenWhenUnknown: z.boolean().default(true),
});
export type QuotaConfig = z.infer<typeof QuotaConfigSchema>;

export const DEFAULT_QUOTA_CONFIG: QuotaConfig = QuotaConfigSchema.parse({});

/** Load a config file; missing or invalid files fall back to defaults (never throws). */
export function loadQuotaConfig(path: string): QuotaConfig {
  try {
    return QuotaConfigSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    return DEFAULT_QUOTA_CONFIG;
  }
}
