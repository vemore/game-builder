import type { QuotaGuard } from '@game-builder/quota';

/**
 * The politeness shared by the background jobs that call the model on their own (the vision
 * classification of packs, the composed-elements agent): a child's AI turn goes first, a circuit
 * breaker rests the job after a run of failures, the quota guard is consulted before every call,
 * calls are capped per day (UTC) and spaced out.
 */

export type GateReason = 'child-turn' | 'blocked' | 'quota' | 'daily-cap' | 'interval' | 'backoff';

/** Why a job cannot call the model now, how long to wait, and the status to publish. */
export interface GateWait {
  reason: GateReason;
  /** Reason of the status shown to the user (`child-turn`, `errors`, `quota`, `daily-cap`, or a custom one). */
  statusReason?: string;
  ms: number;
  until?: Date;
  /** `paused` for every reason but the spacing between two calls. */
  state: 'paused' | 'running';
  pausedUntil?: string;
}

export interface CallCount {
  day: string;
  count: number;
}

export interface ModelCallGateOptions {
  guard: QuotaGuard;
  /** True while a child's AI turn is open. */
  busy?: (() => boolean) | undefined;
  /** Another reason to wait (the composed-elements job waits for the vision job): its status reason, or null. */
  blocked?: (() => string | null) | undefined;
  /** Minimum time between two model calls. */
  intervalMs: number;
  dailyMax: number;
  now: () => number;
  /** Where the calls of the day are counted (kept by the job in its own state file). */
  getCalls: () => CallCount;
  setCalls: (calls: CallCount) => void;
  /** Failed calls in a row after which the job rests, and for how long. */
  breakerFailures?: number;
  breakerPauseMs?: number;
}

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export class ModelCallGate {
  private lastCallAt = 0;
  private failuresInARow = 0;
  private breakerUntil = 0;
  private readonly breakerFailures: number;
  private readonly breakerPauseMs: number;

  constructor(private readonly o: ModelCallGateOptions) {
    this.breakerFailures = o.breakerFailures ?? 5;
    this.breakerPauseMs = o.breakerPauseMs ?? 30 * 60_000;
  }

  /** Null when a call may be made now, otherwise what to wait for. */
  async check(signal?: AbortSignal): Promise<GateWait | null> {
    const { now: nowFn } = this.o;
    const now = nowFn();
    if (this.o.busy?.()) {
      return { reason: 'child-turn', statusReason: 'child-turn', ms: 15_000, state: 'paused' };
    }
    const blocked = this.o.blocked?.();
    if (blocked) return { reason: 'blocked', statusReason: blocked, ms: 15_000, state: 'paused' };
    if (this.breakerUntil > now) {
      return {
        reason: 'backoff',
        statusReason: 'errors',
        ms: this.breakerUntil - now,
        state: 'paused',
        pausedUntil: new Date(this.breakerUntil).toISOString(),
      };
    }
    const decision = await this.o.guard.check(signal);
    if (!decision.go) {
      const until = decision.resumeAt ?? undefined;
      const ms = until ? until.getTime() - now + 1000 : 5 * 60_000;
      return {
        reason: 'quota',
        statusReason: 'quota',
        ms: Math.min(Math.max(ms, 1000), 5 * 60_000),
        state: 'paused',
        ...(until && { pausedUntil: until.toISOString(), until }),
      };
    }
    const today = day(now);
    let calls = this.o.getCalls();
    if (calls.day !== today) {
      calls = { day: today, count: 0 };
      this.o.setCalls(calls);
    }
    if (calls.count >= this.o.dailyMax) {
      const tomorrow = new Date(`${today}T00:00:00.000Z`).getTime() + 86_400_000;
      return {
        reason: 'daily-cap',
        statusReason: 'daily-cap',
        ms: Math.min(tomorrow - now + 1000, 60 * 60_000),
        state: 'paused',
        pausedUntil: new Date(tomorrow).toISOString(),
        until: new Date(tomorrow),
      };
    }
    const sinceLast = now - this.lastCallAt;
    if (this.lastCallAt && sinceLast < this.o.intervalMs) {
      return { reason: 'interval', ms: this.o.intervalMs - sinceLast, state: 'running' };
    }
    return null;
  }

  /** A model call starts now: counts for the spacing and the daily cap. */
  recordCall(): void {
    this.lastCallAt = this.o.now();
    const calls = this.o.getCalls();
    this.o.setCalls({ ...calls, count: calls.count + 1 });
  }

  recordSuccess(): void {
    this.failuresInARow = 0;
  }

  /** A failed call. True when the breaker just opened (the job rests for a while). */
  recordFailure(): boolean {
    if (++this.failuresInARow < this.breakerFailures) return false;
    this.failuresInARow = 0;
    this.breakerUntil = this.o.now() + this.breakerPauseMs;
    return true;
  }

  get pauseMs(): number {
    return this.breakerPauseMs;
  }
}
