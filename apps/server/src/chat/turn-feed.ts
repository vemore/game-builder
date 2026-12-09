import { randomUUID } from 'node:crypto';
import type { ChatEvent, ChatTurnInfo, TurnEvent } from '@game-builder/shared';

/**
 * Why a turn was aborted on purpose (GB-116): a client that goes away never aborts a turn.
 * `expired` (GB-126): the turn waited for the quota with nobody watching for too long.
 */
export type AbortReason = 'cancelled' | 'deleted' | 'shutdown' | 'expired';

/** The `reason` of the AbortSignal of a turn. */
export class TurnAbort extends Error {
  constructor(readonly reason: AbortReason) {
    super(reason);
    this.name = 'TurnAbort';
  }
}

/** The reason an abort signal carries, `unknown` for any other cause. */
export function abortReasonOf(signal: AbortSignal): AbortReason | 'unknown' {
  const reason: unknown = signal.reason;
  return reason instanceof TurnAbort ? reason.reason : 'unknown';
}

/** Events a turn keeps for a client that comes back (the header `turn` is never stored). */
export type FeedEvent = Exclude<ChatEvent, TurnEvent>;
export type FeedListener = (event: FeedEvent) => void;

/** Past this many stored events the oldest `tool` events are dropped. */
export const DEFAULT_MAX_FEED_EVENTS = 2000;

interface Listener {
  onEvent: FeedListener;
  onEnd?: () => void;
}

/**
 * In-memory log of one AI turn, so that clients can attach to it (POST stream, GET stream after a
 * reload, a second tab...) and read it from the start. The turn does not depend on any of them.
 *
 * Buffer rules: consecutive `text` events are merged; past the cap the oldest `tool` events are
 * dropped first; every other event (status, quota, plan, choices, plan_report, done, error) is kept.
 * A `restart` (the answer starts again after a retry, GB-123) goes to the live subscribers and
 * drops the text, plan and choices already stored, so a replay never shows the first attempt.
 */
export class TurnFeed {
  readonly turnId = randomUUID();
  readonly startedAt = Date.now();
  state: 'waiting' | 'running' | 'ended' = 'waiting';
  result: ChatTurnInfo['result'];
  readonly stats = { subscribers: 0, clientsLeft: 0, reattached: 0 };
  private buffer: FeedEvent[] = [];
  private readonly listeners = new Set<Listener>();
  private subscriptions = 0;
  /** Called each time the number of subscribers changes (GB-126: nobody watching a queued turn). */
  onWatchersChange: ((watchers: number) => void) | undefined;

  constructor(
    readonly meta: { hidden: boolean; generate: boolean },
    private readonly maxEvents = DEFAULT_MAX_FEED_EVENTS,
  ) {}

  /** Store the event, then pass it on to the subscribers (synchronously). */
  publish(event: FeedEvent): void {
    if (event.type === 'restart') {
      this.buffer = this.buffer.filter(
        (e) => e.type !== 'text' && e.type !== 'plan' && e.type !== 'choices',
      );
      for (const listener of [...this.listeners]) listener.onEvent(event);
      return;
    }
    const last = this.buffer[this.buffer.length - 1];
    if (event.type === 'text' && last?.type === 'text') {
      this.buffer[this.buffer.length - 1] = { type: 'text', delta: last.delta + event.delta };
    } else {
      this.buffer.push(event);
      if (this.buffer.length > this.maxEvents) this.trim();
    }
    for (const listener of [...this.listeners]) listener.onEvent(event);
  }

  /** Drop the oldest `tool` events until the buffer fits again. */
  private trim(): void {
    let excess = this.buffer.length - this.maxEvents;
    this.buffer = this.buffer.filter((e) => {
      if (excess > 0 && e.type === 'tool') {
        excess--;
        return false;
      }
      return true;
    });
  }

  /** The header frame, with the elapsed time as the server sees it. */
  header(): TurnEvent {
    return {
      type: 'turn',
      turnId: this.turnId,
      elapsedMs: Math.max(0, Date.now() - this.startedAt),
      hidden: this.meta.hidden,
      generate: this.meta.generate,
    };
  }

  /**
   * Everything so far (header first) and, in the same tick, the registration of the listener: no
   * event can fall in between. When the turn has ended the listener is not registered.
   */
  subscribe(
    onEvent: FeedListener,
    onEnd?: () => void,
  ): { replay: ChatEvent[]; ended: boolean; unsubscribe: (left?: boolean) => void } {
    const replay: ChatEvent[] = [this.header(), ...this.buffer];
    if (this.subscriptions++ > 0) this.stats.reattached++;
    if (this.state === 'ended') return { replay, ended: true, unsubscribe: () => {} };
    const listener: Listener = { onEvent, ...(onEnd && { onEnd }) };
    this.listeners.add(listener);
    this.stats.subscribers++;
    this.onWatchersChange?.(this.listeners.size);
    return {
      replay,
      ended: false,
      unsubscribe: (left = true) => {
        if (!this.listeners.delete(listener)) return;
        this.stats.subscribers--;
        if (left) this.stats.clientsLeft++;
        this.onWatchersChange?.(this.listeners.size);
      },
    };
  }

  /** Subscribers connected right now. */
  get watchers(): number {
    return this.listeners.size;
  }

  /** The turn is over: the result is read from the last `done` or `error` event. */
  end(): void {
    this.state = 'ended';
    this.onWatchersChange = undefined;
    for (let i = this.buffer.length - 1; i >= 0; i--) {
      const e = this.buffer[i];
      if (e?.type === 'done') {
        this.result = {
          outcome: 'done',
          reloadGame: e.reloadGame,
          ...(e.step && { stepId: e.step.id }),
        };
        break;
      }
      if (e?.type === 'error') {
        this.result = { outcome: 'error', reloadGame: false, messageKey: e.messageKey };
        break;
      }
    }
    const ending = [...this.listeners];
    this.listeners.clear();
    for (const listener of ending) listener.onEnd?.();
  }

  info(): ChatTurnInfo {
    return {
      turnId: this.turnId,
      state: this.state,
      elapsedMs: Math.max(0, Date.now() - this.startedAt),
      hidden: this.meta.hidden,
      generate: this.meta.generate,
      ...(this.result && { result: this.result }),
    };
  }
}
