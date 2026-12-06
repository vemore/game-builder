/** Usage of one rate-limit window. */
export interface UsageWindow {
  /** Percent of the window used, 0-100. */
  utilizationPercent: number;
  /** When the window resets, null if unknown. */
  resetsAt: Date | null;
  /** When this window was measured, if different from the snapshot's observedAt (set on merge). */
  observedAt?: Date;
}

/** A measurement of the subscription usage, as produced by a UsageProvider. */
export interface UsageSnapshot {
  /** Provider name, e.g. "sdk" or "oauth-usage". */
  source: string;
  observedAt: Date;
  /** 5-hour session window. */
  fiveHour?: UsageWindow;
  /** Weekly window (all models). */
  sevenDay?: UsageWindow;
}

/** A source of usage figures. Providers must never log or throw because of secrets. */
export interface UsageProvider {
  readonly name: string;
  /**
   * Latest known usage, or null when this source has nothing (no token, not fetched yet,
   * endpoint unavailable). Must not throw for expected failures.
   */
  getUsage(signal?: AbortSignal): Promise<UsageSnapshot | null>;
}

/** Why the guard says "pause". */
export interface PauseBlock {
  window: 'fiveHour' | 'sevenDay' | 'error';
  reason: string;
  /** Earliest moment this block is expected to clear. */
  resumeAt: Date | null;
}

export interface QuotaDecision {
  /** True when AI work may continue. */
  go: boolean;
  reason: string;
  /** When paused: expected resume time (latest of the blocks' own resume times). */
  resumeAt: Date | null;
  blocks: PauseBlock[];
  /** True when no usage source produced figures (decision comes from failOpenWhenUnknown). */
  unknown: boolean;
}
