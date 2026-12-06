import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { QuotaStatus } from '@game-builder/shared';
import { DEFAULT_QUOTA_CONFIG, type QuotaConfig } from './config';
import { parseResetFromError } from './parse-reset';
import { evaluate, unknownDecision, weeklyLimitPercent, daysUntil } from './policy';
import { SdkRateLimitProvider } from './providers/sdk-rate-limit';
import type { QuotaDecision, UsageProvider, UsageSnapshot, UsageWindow } from './types';

export type QuotaEvent = 'paused' | 'resumed';
export type QuotaListener = (decision: QuotaDecision) => void;

export interface QuotaLogger {
  warn(message: string): void;
}

export interface QuotaGuardOptions {
  config?: QuotaConfig;
  /** Providers in priority order (ties on freshness are won by the first). */
  providers: UsageProvider[];
  /** Where to persist the state (data/state/quota.json). Omit to keep it in memory only. */
  statePath?: string;
  now?: () => Date;
  /** Abortable sleep, injectable for tests. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  logger?: QuotaLogger;
}

interface PersistedWindow {
  utilizationPercent: number;
  resetsAt: string | null;
  observedAt?: string;
}

/** Content of data/state/quota.json. */
interface PersistedState {
  updatedAt: string;
  paused: boolean;
  reason: string | null;
  resumeAt: string | null;
  /** Pause forced by a rate-limit error, ISO time. */
  forcedPauseUntil: string | null;
  snapshot: {
    source: string;
    observedAt: string;
    fiveHour?: PersistedWindow;
    sevenDay?: PersistedWindow;
  } | null;
}

const FORCED_PAUSE_SOURCE = 'rate-limit-error';

/**
 * Decides whether AI work may run, based on measured subscription usage and config/quota.json.
 *
 *  - check(): poll providers, apply the policy, persist, emit 'paused' / 'resumed' on changes;
 *  - waitUntilAvailable(signal): block (abortable) until check() says go;
 *  - reportRateLimitError(err): force a pause until the reset time found in an error;
 *  - ingestSdkMessage(msg): feed Agent SDK stream messages (rate_limit_event) for free;
 *  - getStatus(): the QuotaStatus payload served by GET /api/quota.
 */
export class QuotaGuard {
  readonly config: QuotaConfig;
  private readonly providers: UsageProvider[];
  private readonly statePath?: string;
  private readonly now: () => Date;
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  private readonly logger: QuotaLogger;
  private readonly listeners: Record<QuotaEvent, Set<QuotaListener>> = {
    paused: new Set(),
    resumed: new Set(),
  };

  private forcedPauseUntil: Date | null = null;
  private lastSnapshot: UsageSnapshot | null = null;
  private lastDecision: QuotaDecision | null = null;
  private lastCheckedAt: Date | null = null;
  private warnedUnknown = false;

  constructor(options: QuotaGuardOptions) {
    this.config = options.config ?? DEFAULT_QUOTA_CONFIG;
    this.providers = options.providers;
    this.statePath = options.statePath;
    this.now = options.now ?? (() => new Date());
    this.sleep = options.sleep ?? defaultSleep;
    this.logger = options.logger ?? { warn: (m) => console.warn(`[quota] ${m}`) };
    this.loadState();
  }

  on(event: QuotaEvent, listener: QuotaListener): () => void {
    this.listeners[event].add(listener);
    return () => this.listeners[event].delete(listener);
  }

  /** Feed one message of an Agent SDK query() stream. Cheap; ignores unrelated messages. */
  ingestSdkMessage(message: unknown): boolean {
    let used = false;
    for (const p of this.providers) {
      if (p instanceof SdkRateLimitProvider) used = p.ingest(message) || used;
    }
    return used;
  }

  /** Poll the providers and evaluate the policy. */
  async check(signal?: AbortSignal): Promise<QuotaDecision> {
    const now = this.now();
    let decision: QuotaDecision;

    if (this.forcedPauseUntil && this.forcedPauseUntil.getTime() > now.getTime()) {
      decision = {
        go: false,
        reason: 'usage limit reached (reported by an API error)',
        resumeAt: this.forcedPauseUntil,
        blocks: [{ window: 'error', reason: 'usage limit error', resumeAt: this.forcedPauseUntil }],
        unknown: false,
      };
    } else {
      this.forcedPauseUntil = null;
      const snapshot = await this.collect(signal);
      this.lastSnapshot = snapshot;
      if (snapshot) {
        decision = evaluate(snapshot, this.config, now);
      } else {
        decision = unknownDecision(this.config);
        if (!this.warnedUnknown) {
          this.warnedUnknown = true;
          this.logger.warn(
            `no usage source available; failOpenWhenUnknown=${this.config.failOpenWhenUnknown}`,
          );
        }
      }
    }

    this.lastCheckedAt = now;
    this.transition(decision);
    this.saveState();
    return decision;
  }

  /**
   * Resolve as soon as the guard says go. Re-polls every pollIntervalSeconds, or at the expected
   * resume time when it is sooner. Rejects with the signal's reason when aborted.
   */
  async waitUntilAvailable(signal?: AbortSignal): Promise<QuotaDecision> {
    for (;;) {
      signal?.throwIfAborted();
      const decision = await this.check(signal);
      if (decision.go) return decision;
      const pollMs = this.config.pollIntervalSeconds * 1000;
      const untilResume = decision.resumeAt
        ? decision.resumeAt.getTime() - this.now().getTime() + 1000
        : Infinity;
      await this.sleep(Math.max(1000, Math.min(pollMs, untilResume)), signal);
    }
  }

  /**
   * Call when a request failed because of a usage limit (HTTP 429, "usage limit reached", an
   * assistant message with error 'rate_limit'). Pauses until the reset time found in the error,
   * or for one poll interval when none can be extracted.
   */
  reportRateLimitError(error: unknown): QuotaDecision {
    const now = this.now();
    const resetAt =
      parseResetFromError(error, now) ??
      new Date(now.getTime() + this.config.pollIntervalSeconds * 1000);
    this.forcedPauseUntil = resetAt;
    const decision: QuotaDecision = {
      go: false,
      reason: 'usage limit reached (reported by an API error)',
      resumeAt: resetAt,
      blocks: [{ window: 'error', reason: 'usage limit error', resumeAt: resetAt }],
      unknown: false,
    };
    this.lastCheckedAt = now;
    this.transition(decision);
    this.saveState();
    return decision;
  }

  /** Last decision, or null before the first check. */
  get decision(): QuotaDecision | null {
    return this.lastDecision;
  }

  /** Payload of GET /api/quota. Before the first check the guard reports "available, unknown". */
  getStatus(): QuotaStatus {
    const now = this.now();
    const d = this.lastDecision;
    const snap = this.lastSnapshot;
    const win = (w: UsageWindow | undefined, limit: number) =>
      w
        ? {
            utilizationPercent: w.utilizationPercent,
            limitPercent: limit,
            resetsAt: w.resetsAt?.toISOString() ?? null,
          }
        : null;
    const sevenLimit = snap?.sevenDay?.resetsAt
      ? weeklyLimitPercent(this.config, daysUntil(snap.sevenDay.resetsAt, now))
      : 100;
    return {
      available: d ? d.go : true,
      resumeAt: d?.resumeAt?.toISOString() ?? null,
      reason: d && !d.go ? d.reason : null,
      known: d ? !d.unknown : false,
      source: d?.blocks.some((b) => b.window === 'error')
        ? FORCED_PAUSE_SOURCE
        : (snap?.source ?? null),
      fiveHour: win(snap?.fiveHour, this.config.fiveHourMaxPercent),
      sevenDay: win(snap?.sevenDay, sevenLimit),
      checkedAt: (this.lastCheckedAt ?? now).toISOString(),
    };
  }

  // -------------------------------------------------------------------------------------------

  /** Merge provider snapshots: for each window keep the freshest observation. */
  private async collect(signal?: AbortSignal): Promise<UsageSnapshot | null> {
    const snapshots: UsageSnapshot[] = [];
    for (const provider of this.providers) {
      try {
        const s = await provider.getUsage(signal);
        if (s) snapshots.push(s);
      } catch (err) {
        if (signal?.aborted) throw err;
        this.logger.warn(`provider ${provider.name} failed: ${(err as Error).message}`);
      }
    }
    if (this.lastSnapshot) snapshots.push(this.lastSnapshot);
    if (snapshots.length === 0) return null;

    const pick = (
      key: 'fiveHour' | 'sevenDay',
    ): { window: UsageWindow; source: string; at: number } | null => {
      let best: { window: UsageWindow; source: string; at: number } | null = null;
      for (const s of snapshots) {
        const w = s[key];
        if (!w) continue;
        const at = (w.observedAt ?? s.observedAt).getTime();
        // Strictly newer wins: earlier providers (higher priority) win ties.
        if (!best || at > best.at) best = { window: w, source: s.source, at };
      }
      return best;
    };
    const five = pick('fiveHour');
    const week = pick('sevenDay');
    if (!five && !week) return null;
    const newest = [five, week].filter((x) => x !== null).sort((a, b) => b.at - a.at)[0];
    if (!newest) return null;
    const stamp = (p: NonNullable<typeof five>): UsageWindow => ({
      ...p.window,
      observedAt: new Date(p.at),
    });
    return {
      source: newest.source,
      observedAt: new Date(newest.at),
      ...(five && { fiveHour: stamp(five) }),
      ...(week && { sevenDay: stamp(week) }),
    };
  }

  private transition(decision: QuotaDecision): void {
    const previous = this.lastDecision;
    this.lastDecision = decision;
    const wasPaused = previous ? !previous.go : false;
    if (!decision.go && !wasPaused) this.emit('paused', decision);
    else if (decision.go && wasPaused) this.emit('resumed', decision);
  }

  private emit(event: QuotaEvent, decision: QuotaDecision): void {
    for (const l of this.listeners[event]) {
      try {
        l(decision);
      } catch (err) {
        this.logger.warn(`listener for ${event} threw: ${(err as Error).message}`);
      }
    }
  }

  private loadState(): void {
    if (!this.statePath) return;
    try {
      const raw = JSON.parse(readFileSync(this.statePath, 'utf8')) as PersistedState;
      if (raw.forcedPauseUntil) this.forcedPauseUntil = new Date(raw.forcedPauseUntil);
      if (raw.snapshot) {
        const de = (w?: PersistedWindow): UsageWindow | undefined =>
          w && {
            utilizationPercent: w.utilizationPercent,
            resetsAt: w.resetsAt ? new Date(w.resetsAt) : null,
            ...(w.observedAt && { observedAt: new Date(w.observedAt) }),
          };
        this.lastSnapshot = {
          source: raw.snapshot.source,
          observedAt: new Date(raw.snapshot.observedAt),
          ...(raw.snapshot.fiveHour && { fiveHour: de(raw.snapshot.fiveHour) }),
          ...(raw.snapshot.sevenDay && { sevenDay: de(raw.snapshot.sevenDay) }),
        };
      }
      // Remember that we were paused so a restart does not re-announce / swallow a resume.
      if (raw.paused) {
        this.lastDecision = {
          go: false,
          reason: raw.reason ?? 'paused',
          resumeAt: raw.resumeAt ? new Date(raw.resumeAt) : null,
          blocks: [],
          unknown: false,
        };
      }
    } catch {
      // No state yet, or unreadable: start fresh.
    }
  }

  private saveState(): void {
    if (!this.statePath) return;
    const d = this.lastDecision;
    const ser = (w?: UsageWindow): PersistedWindow | undefined =>
      w && {
        utilizationPercent: w.utilizationPercent,
        resetsAt: w.resetsAt?.toISOString() ?? null,
        ...(w.observedAt && { observedAt: w.observedAt.toISOString() }),
      };
    const state: PersistedState = {
      updatedAt: (this.lastCheckedAt ?? this.now()).toISOString(),
      paused: d ? !d.go : false,
      reason: d && !d.go ? d.reason : null,
      resumeAt: d?.resumeAt?.toISOString() ?? null,
      forcedPauseUntil: this.forcedPauseUntil?.toISOString() ?? null,
      snapshot: this.lastSnapshot && {
        source: this.lastSnapshot.source,
        observedAt: this.lastSnapshot.observedAt.toISOString(),
        fiveHour: ser(this.lastSnapshot.fiveHour),
        sevenDay: ser(this.lastSnapshot.sevenDay),
      },
    };
    try {
      mkdirSync(dirname(this.statePath), { recursive: true });
      const tmp = `${this.statePath}.tmp`;
      writeFileSync(tmp, JSON.stringify(state, null, 2));
      renameSync(tmp, this.statePath);
    } catch (err) {
      this.logger.warn(`could not persist state: ${(err as Error).message}`);
    }
  }
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
