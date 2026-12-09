import type { QuotaGuard } from '@game-builder/quota';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  isCustomBuild,
  type ChatEvent,
  type ChatRequest,
  type ChatTurnInfo,
  type ConversationPlan,
  type PlanReportItem,
  type ProjectBuild,
  type Step,
} from '@game-builder/shared';
import { z } from 'zod';
import { buildGenerationBrief } from '../agent/generation-brief';
import type { PackIndexStore } from '../assets/pack-index';
import type { SessionStore } from '../agent/session-store';
import { fillMissingConfigKeys } from '../agent/config-keys';
import type {
  AgentRunner,
  AgentStreamEvent,
  AgentTurnInput,
  AgentTurnResult,
  AgentUsage,
  DiscardReason,
} from '../agent/types';
import { formatProblems, validateGame, type ValidationResult } from '../agent/validate-game';
import { HttpError } from '../errors';
import {
  abortReasonOf,
  TurnAbort,
  TurnFeed,
  type AbortReason,
  type FeedEvent,
  type FeedListener,
} from './turn-feed';
import type { ProjectStore } from '../store/project-store';
import type { ConversationStore } from './conversation-store';

export interface ChatServiceLogger {
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
}

export interface ChatServiceOptions {
  store: ProjectStore;
  runner: AgentRunner;
  guard: QuotaGuard;
  sessions: SessionStore;
  /** Records the conversation of each project (GB-005). Without it nothing is recorded. */
  conversations?: ConversationStore;
  /** Packs and themes (GB-022): the generation brief names the theme packs. */
  packs?: PackIndexStore;
  validate?: (gameDir: string) => Promise<ValidationResult>;
  /** How many times a turn is retried after a usage-limit error (after waiting for the reset). */
  maxRateLimitRetries?: number;
  /** How many times the AI may fix an invalid game inside the same turn (GB-085), default 2. */
  maxRepairs?: number;
  logger?: ChatServiceLogger;
  /** How long an ended turn stays available for a client that comes back (GB-116), default 10 min. */
  recentTurnTtlMs?: number;
  /** Cap of the events kept per turn for a replay (GB-116), default 2000. */
  maxFeedEvents?: number;
  /**
   * How long a turn may wait for the quota with nobody watching it before it is given up (GB-126),
   * default 6 h (longer than one 5 h usage window). 0 = no limit.
   */
  orphanQuotaWaitMs?: number;
}

/** Default for ChatServiceOptions.recentTurnTtlMs. */
export const RECENT_TURN_TTL_MS = 10 * 60 * 1000;

/** Default for ChatServiceOptions.orphanQuotaWaitMs (GB-126). */
export const ORPHAN_QUOTA_WAIT_MS = 6 * 60 * 60 * 1000;

type TurnState = 'waiting' | 'running';

interface Turn {
  controller: AbortController;
  state: TurnState;
  feed: TurnFeed;
  /** Resolves when `run` is over (nothing written any more). */
  settled: Promise<void>;
  markSettled: () => void;
  /** The turn is paused by the quota guard (GB-124, GB-126). */
  quotaWaiting: boolean;
  /** Armed while the turn waits for the quota and nobody watches it (GB-126). */
  orphanTimer?: NodeJS.Timeout;
}

/** Outcome of a whole AI turn, as written in the structured server log. */
export type TurnOutcome =
  | 'committed'
  | 'no_change'
  | 'aborted'
  | 'error'
  | 'invalid'
  | 'rate_limited'
  | 'not_generated'
  | 'unavailable';

/** What the server learns about a turn while it runs (one `ai_turn` log line at the end). */
interface TurnStats {
  attempts: number;
  /** Repair runs sent back to the AI after a failed validation (GB-085), all attempts together. */
  repairs: number;
  /** Milliseconds spent inside the agent (excludes waiting for the quota). */
  agentMs: number;
  /** Count of tool calls by tool name. */
  tools: Record<string, number>;
  usage?: AgentUsage;
  outcome: TurnOutcome;
  stepId?: string;
  detail?: string;
  /** Why the turn was aborted on purpose (Stop, project deleted, shutdown). */
  abortReason?: AbortReason | 'unknown';
  /** Times the turn was restarted because the quota limit was crossed while it ran. */
  quotaRestarts: number;
}

/** What the AI said during the turn, as it is recorded in the conversation. */
interface TurnCapture {
  text: string;
  plan?: { title?: string; items: string[] };
  choices?: string[];
  /** Status of each point of the plan carried out in this turn (GB-011). */
  planReport?: PlanReportItem[];
}

/** How the turn was asked for: mode and the child's answer to a plan. */
interface TurnMode {
  advanced: boolean;
  /** "Autre idée": build the whole game on the neutral base (GB-003). */
  generate?: boolean;
  /** False while the child modifies or refuses a plan: the game must not change. */
  allowWrite: boolean;
  planAnswer?: { action: 'approve' | 'modify' | 'refuse' | 'continue'; plan: string };
  /** Plan points this turn carries out; the AI reports the status of each (GB-011). */
  planItems?: string[];
}

const PLAN_STATUS = {
  approve: 'approved',
  modify: 'modified',
  refuse: 'refused',
} as const satisfies Record<'approve' | 'modify' | 'refuse', ConversationPlan['status']>;

function planLines(plan: ConversationPlan): string {
  return plan.items.map((item, i) => `${i + 1}. ${item}`).join('\n');
}

/** The points still to do, numbered, with the reason the previous answer gave. */
function leftLines(items: PlanReportItem[]): string {
  return items
    .map((item, i) => `${i + 1}. ${item.text}${item.reason ? ` (${item.reason})` : ''}`)
    .join('\n');
}

function addUsage(
  total: AgentUsage | undefined,
  more: AgentUsage | undefined,
): AgentUsage | undefined {
  if (!more) return total;
  if (!total) return { ...more };
  const sum = (a: number | undefined, b: number | undefined) =>
    a === undefined && b === undefined ? undefined : (a ?? 0) + (b ?? 0);
  const cacheRead = sum(total.cacheReadTokens, more.cacheReadTokens);
  const cacheCreation = sum(total.cacheCreationTokens, more.cacheCreationTokens);
  const numTurns = sum(total.numTurns, more.numTurns);
  const costUsd = sum(total.costUsd, more.costUsd);
  return {
    inputTokens: total.inputTokens + more.inputTokens,
    outputTokens: total.outputTokens + more.outputTokens,
    ...(cacheRead !== undefined && { cacheReadTokens: cacheRead }),
    ...(cacheCreation !== undefined && { cacheCreationTokens: cacheCreation }),
    ...(numTurns !== undefined && { numTurns }),
    ...(costUsd !== undefined && { costUsd }),
  };
}

/** Default for ChatServiceOptions.maxRepairs. */
const DEFAULT_MAX_REPAIRS = 2;

function raceTimeout(promise: Promise<unknown>, timeoutMs: number): Promise<void> {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    timer.unref();
    void promise.then(
      () => {
        clearTimeout(timer);
        resolve();
      },
      () => {
        clearTimeout(timer);
        resolve();
      },
    );
  });
}

function abortedForDeletion(signal: AbortSignal): boolean {
  return signal.aborted && abortReasonOf(signal) === 'deleted';
}

/**
 * How an aborted turn ends. The server shutting down is an error the child can retry; the Stop
 * button (or a deletion) ends the turn quietly with `cancelled`.
 */
function abortedEvent(
  signal: AbortSignal,
  stats: TurnStats,
): Extract<ChatEvent, { type: 'done' | 'error' }> {
  const reason = abortReasonOf(signal);
  stats.abortReason = reason;
  if (reason !== 'unknown') stats.detail = reason;
  if (reason === 'shutdown') {
    return { type: 'error', messageKey: 'errors:server_restarted', detail: 'server shutdown' };
  }
  if (reason === 'expired') {
    return {
      type: 'error',
      messageKey: 'errors:turn_expired',
      detail: 'waited for the quota with nobody watching',
    };
  }
  return { type: 'done', step: null, reloadGame: false, cancelled: true };
}

const silent: ChatServiceLogger = { info: () => {}, warn: () => {}, error: () => {} };

/**
 * One AI turn per project at a time:
 *   check quota (pause + wait if needed) -> run the agent -> validate -> commit -> done.
 * While the turn waits for the quota, everything else on the project keeps working; while the
 * agent runs, the project is locked (mutating routes answer 409 busy).
 */
export class ChatService {
  private readonly turns = new Map<string, Turn>();
  /** The last ended turn of each project, kept for a while so that a client can read it (GB-116). */
  private readonly recent = new Map<string, { feed: TurnFeed; timer: NodeJS.Timeout }>();
  private readonly recentTtlMs: number;
  private readonly maxFeedEvents: number | undefined;
  private readonly orphanWaitMs: number;
  private readonly store: ProjectStore;
  private readonly runner: AgentRunner;
  private readonly guard: QuotaGuard;
  private readonly sessions: SessionStore;
  private readonly conversations: ConversationStore | undefined;
  private readonly packs: PackIndexStore | undefined;
  private readonly validate: (gameDir: string) => Promise<ValidationResult>;
  private readonly maxRetries: number;
  private readonly maxRepairs: number;
  private readonly logger: ChatServiceLogger;

  constructor(options: ChatServiceOptions) {
    this.store = options.store;
    this.runner = options.runner;
    this.guard = options.guard;
    this.sessions = options.sessions;
    this.conversations = options.conversations;
    this.packs = options.packs;
    this.validate = options.validate ?? validateGame;
    this.maxRetries = options.maxRateLimitRetries ?? 3;
    this.maxRepairs = options.maxRepairs ?? DEFAULT_MAX_REPAIRS;
    this.logger = options.logger ?? silent;
    this.recentTtlMs = options.recentTurnTtlMs ?? RECENT_TURN_TTL_MS;
    this.maxFeedEvents = options.maxFeedEvents;
    this.orphanWaitMs = options.orphanQuotaWaitMs ?? ORPHAN_QUOTA_WAIT_MS;
  }

  /** False when the AI runner has no credentials. */
  isAgentAvailable(): boolean {
    return this.runner.isAvailable ? this.runner.isAvailable() : true;
  }

  /** True while a turn exists for the project (waiting for quota or running). */
  hasTurn(projectId: string): boolean {
    return this.turns.has(projectId);
  }

  /** True while any project has an AI turn (waiting for quota or running). */
  hasAnyTurn(): boolean {
    return this.turns.size > 0;
  }

  /**
   * True while a turn should make the background jobs (pack vision, pose labelling...) wait
   * (GB-124): every turn except one that waits for the quota with nobody watching it. That one
   * does nothing until the guard allows it, and the jobs wait for the same guard.
   */
  blocksBackgroundJobs(): boolean {
    for (const turn of this.turns.values()) {
      if (!(turn.quotaWaiting && turn.feed.watchers === 0)) return true;
    }
    return false;
  }

  /** True while the agent is actually editing the project files. */
  isRunning(projectId: string): boolean {
    return this.turns.get(projectId)?.state === 'running';
  }

  /** Throw 409 busy when the AI is editing the project (used by mutating routes). */
  assertNotRunning(projectId: string): void {
    if (this.isRunning(projectId)) throw new HttpError('busy', 'an AI turn is running');
  }

  /** Reserve the project for a new turn; 409 busy when one is already queued or running. */
  begin(
    projectId: string,
    meta: { hidden: boolean; generate: boolean } = { hidden: false, generate: false },
  ): AbortController {
    if (this.turns.has(projectId)) throw new HttpError('busy', 'an AI turn is already running');
    const controller = new AbortController();
    let markSettled = () => {};
    const settled = new Promise<void>((resolve) => {
      markSettled = resolve;
    });
    const feed = new TurnFeed(meta, this.maxFeedEvents);
    const turn: Turn = {
      controller,
      state: 'waiting',
      feed,
      settled,
      markSettled,
      quotaWaiting: false,
    };
    feed.onWatchersChange = () => this.syncOrphanTimer(turn);
    this.turns.set(projectId, turn);
    return controller;
  }

  /**
   * Start a turn that lives on its own (GB-116): nobody has to stay connected for it to finish.
   * Clients attach to the returned feed with `subscribe`. 409 busy when a turn already exists.
   */
  start(projectId: string, request: ChatRequest): TurnFeed {
    const controller = this.begin(projectId, {
      hidden: !!request.hidden,
      generate: !!request.generate,
    });
    const feed = this.turns.get(projectId)?.feed;
    if (!feed) throw new Error('turn not reserved');
    this.run(projectId, request, controller, () => {}).catch((err: unknown) =>
      this.logger.error({ err, projectId }, 'chat turn crashed'),
    );
    return feed;
  }

  /** The feed of the live turn, else of the last ended one; `turnId` must match when given. */
  findFeed(projectId: string, turnId?: string): TurnFeed | null {
    const feed = this.turns.get(projectId)?.feed ?? this.recent.get(projectId)?.feed ?? null;
    if (!feed || (turnId !== undefined && feed.turnId !== turnId)) return null;
    return feed;
  }

  /** Attach to a turn (see `findFeed`): the replay so far, then the live events. */
  subscribe(
    projectId: string,
    turnId: string | undefined,
    listener: FeedListener,
    onEnd?: () => void,
  ): ReturnType<TurnFeed['subscribe']> | null {
    return this.findFeed(projectId, turnId)?.subscribe(listener, onEnd) ?? null;
  }

  /** State of the live turn, else of the last ended one (kept for a while). */
  turnInfo(projectId: string): ChatTurnInfo | null {
    return this.findFeed(projectId)?.info() ?? null;
  }

  /** Forget the ended turn of a project (the project is deleted). */
  forget(projectId: string): void {
    const entry = this.recent.get(projectId);
    if (entry) clearTimeout(entry.timer);
    this.recent.delete(projectId);
  }

  cancel(projectId: string, reason: AbortReason = 'cancelled'): boolean {
    const turn = this.turns.get(projectId);
    if (!turn) return false;
    turn.controller.abort(new TurnAbort(reason));
    return true;
  }

  /** Abort every turn (server shutdown). */
  cancelAll(): void {
    for (const turn of this.turns.values()) turn.controller.abort(new TurnAbort('shutdown'));
  }

  /** Wait until the turn of the project is over (nothing written any more), at most `timeoutMs`. */
  async settle(projectId: string, timeoutMs: number): Promise<void> {
    const turn = this.turns.get(projectId);
    if (turn) await raceTimeout(turn.settled, timeoutMs);
  }

  /** Wait until every turn is over, at most `timeoutMs`. */
  async drain(timeoutMs: number): Promise<void> {
    const all = [...this.turns.values()].map((t) => t.settled);
    if (all.length) await raceTimeout(Promise.all(all), timeoutMs);
  }

  /**
   * GB-126: a turn that waits for the quota with nobody watching it is given up after
   * `orphanWaitMs` of continuous absence (the clock restarts each time the last client leaves).
   * The project is not locked during the wait, so the game may have changed meanwhile: better to
   * tell the child and let them ask again than to run a stale request hours later.
   */
  private syncOrphanTimer(turn: Turn): void {
    const orphan = turn.quotaWaiting && turn.feed.watchers === 0 && !turn.controller.signal.aborted;
    if (!orphan || this.orphanWaitMs <= 0) {
      if (turn.orphanTimer) clearTimeout(turn.orphanTimer);
      delete turn.orphanTimer;
      return;
    }
    if (turn.orphanTimer) return;
    turn.orphanTimer = setTimeout(() => {
      delete turn.orphanTimer;
      if (turn.quotaWaiting && turn.feed.watchers === 0) {
        turn.controller.abort(new TurnAbort('expired'));
      }
    }, this.orphanWaitMs);
    turn.orphanTimer.unref();
  }

  private remember(projectId: string, feed: TurnFeed): void {
    this.forget(projectId);
    const timer = setTimeout(() => {
      if (this.recent.get(projectId)?.feed === feed) this.recent.delete(projectId);
    }, this.recentTtlMs);
    timer.unref();
    this.recent.set(projectId, { feed, timer });
  }

  /**
   * Run a turn reserved with `begin()`. Emits ChatEvents; always ends with `done` or `error`.
   * The turn does not depend on the client (GB-116): only `cancel` and `cancelAll` abort it.
   */
  async run(
    projectId: string,
    request: ChatRequest,
    controller: AbortController,
    emit: (event: ChatEvent) => void,
  ): Promise<void> {
    const signal = controller.signal;
    const turn = this.turns.get(projectId);
    const startedAt = Date.now();
    const stats: TurnStats = {
      attempts: 0,
      repairs: 0,
      agentMs: 0,
      tools: {},
      outcome: 'error',
      quotaRestarts: 0,
    };
    const forward = emit;
    // Every event goes to the feed first (replay for clients that attach later), then to `emit`.
    const rawEmit = (event: ChatEvent): void => {
      if (event.type !== 'turn') turn?.feed.publish(event as FeedEvent);
      forward(event);
    };
    const capture: TurnCapture = { text: '' };
    emit = (event) => {
      if (event.type === 'tool' && event.phase === 'start') {
        stats.tools[event.name] = (stats.tools[event.name] ?? 0) + 1;
      } else if (event.type === 'text') {
        capture.text += event.delta;
      } else if (event.type === 'plan') {
        capture.plan = { items: event.items, ...(event.title && { title: event.title }) };
      } else if (event.type === 'choices') {
        capture.choices = event.choices;
      } else if (event.type === 'plan_report') {
        // Held back: the corrected report is sent once, just before `done` (see finish).
        capture.planReport = event.items;
        return;
      }
      rawEmit(event);
    };
    let mode: TurnMode = { advanced: false, allowWrite: true };
    let planTarget: { messageId: string } | null = null;
    // End the turn: record the AI's message in the conversation, then tell the client.
    const finish = async (
      event: Extract<ChatEvent, { type: 'done' | 'error' }>,
      stepId?: string,
    ): Promise<void> => {
      if (planTarget && (signal.aborted || event.type === 'error')) {
        // The answer to the plan was not carried out (approve, modify or refuse): the child can
        // answer it again.
        const target = planTarget.messageId;
        await this.safely(projectId, () =>
          this.conversations?.setPlanStatus(projectId, target, 'pending'),
        );
      }
      // Only a finished turn reports on its plan; with no step created nothing was really done.
      let planReport = event.type === 'done' && !signal.aborted ? capture.planReport : undefined;
      if (planReport && !stepId) planReport = planReport.map((item) => ({ ...item, done: false }));
      const hasContent = capture.text.trim() || capture.plan || capture.choices || planReport;
      let messageId: string | undefined;
      if (this.conversations && (hasContent || event.type === 'error' || stepId)) {
        const message = await this.safely(projectId, () =>
          this.conversations?.append(projectId, {
            role: 'assistant',
            text: capture.text,
            mode: mode.advanced ? 'advanced' : 'guided',
            ...(stepId && { stepId }),
            ...(capture.plan && { plan: { ...capture.plan, status: 'pending' as const } }),
            ...(capture.choices && { choices: capture.choices }),
            ...(planReport && { planReport: { items: planReport } }),
            ...(event.type === 'error' && { errorKey: event.messageKey }),
          }),
        );
        messageId = message?.id;
      }
      if (planReport) rawEmit({ type: 'plan_report', items: planReport });
      emit(event.type === 'done' && messageId ? { ...event, messageId } : event);
    };
    try {
      if (!turn || turn.controller !== controller) throw new Error('turn not reserved');
      const project = await this.store.get(projectId);
      if (!this.store.isGenerated(projectId)) {
        emit({
          type: 'error',
          messageKey: 'errors:not_generated',
          detail: 'game not generated yet',
        });
        stats.outcome = 'not_generated';
        return;
      }
      if (this.runner.isAvailable && !this.runner.isAvailable()) {
        emit({
          type: 'error',
          messageKey: 'errors:agent_unavailable',
          detail: 'no Claude credentials (set CLAUDE_CODE_OAUTH_TOKEN)',
        });
        stats.outcome = 'unavailable';
        return;
      }

      if (request.generate && !(isCustomBuild(project) && project.build?.status === 'pending')) {
        stats.outcome = 'error';
        stats.detail = 'nothing to build';
        emit({
          type: 'error',
          messageKey: 'errors:build_unavailable',
          detail: 'not a custom game waiting to be built',
        });
        return;
      }

      // Advanced mode (GB-005): the request wins over the stored switch and is remembered.
      const stored = await this.conversations?.get(projectId);
      // A generation is always a guided turn: the child already validated everything in the wizard.
      const advanced = request.generate ? false : (request.advanced ?? stored?.advanced ?? false);
      // An automatic (hidden) request never changes the child's choice.
      if (
        this.conversations &&
        !request.hidden &&
        !request.generate &&
        request.advanced !== undefined &&
        request.advanced !== stored?.advanced
      ) {
        await this.safely(projectId, () => this.conversations?.setAdvanced(projectId, advanced));
      }
      mode = { advanced, allowWrite: true, ...(request.generate && { generate: true }) };
      if (request.generate) {
        // A fresh AI session: the game is built from the wizard answers only.
        await this.sessions.reset(projectId);
      } else if (request.planAction) {
        const target = stored?.messages.find((m) => m.id === request.planAction?.messageId);
        if (!advanced || !target?.plan || target.plan.status !== 'pending') {
          stats.outcome = 'error';
          stats.detail = 'plan not available';
          emit({
            type: 'error',
            messageKey: 'errors:plan_unavailable',
            detail: 'plan not pending',
          });
          return;
        }
        const { action } = request.planAction;
        mode = {
          advanced,
          allowWrite: action === 'approve',
          planAnswer: { action, plan: planLines(target.plan) },
          ...(action === 'approve' && { planItems: target.plan.items }),
        };
        planTarget = { messageId: target.id };
        await this.safely(projectId, () =>
          this.conversations?.setPlanStatus(projectId, target.id, PLAN_STATUS[action]),
        );
      } else if (request.continuePlan) {
        // GB-011: carry on with the points a previous answer reported as not done.
        const target = stored?.messages.find((m) => m.id === request.continuePlan?.messageId);
        const left = target?.planReport?.items.filter((item) => !item.done) ?? [];
        if (!advanced || left.length === 0) {
          stats.outcome = 'error';
          stats.detail = 'nothing left to continue';
          emit({
            type: 'error',
            messageKey: 'errors:plan_unavailable',
            detail: 'no unfinished plan point',
          });
          return;
        }
        mode = {
          advanced,
          allowWrite: true,
          planAnswer: { action: 'continue', plan: leftLines(left) },
          planItems: left.map((item) => item.text),
        };
      }
      if (!request.hidden) {
        await this.safely(projectId, () =>
          this.conversations?.append(projectId, {
            role: 'user',
            text: request.message,
            mode: advanced ? 'advanced' : 'guided',
            action: request.generate
              ? 'build'
              : request.planAction
                ? 'plan'
                : request.continuePlan
                  ? 'continue'
                  : 'message',
          }),
        );
      }
      emit({ type: 'status', phase: 'queued' });

      for (let attempt = 0; ; attempt++) {
        await this.waitForQuota(turn, emit, signal);
        signal.throwIfAborted();
        emit({ type: 'status', phase: 'thinking' });
        turn.state = 'running';
        turn.feed.state = 'running';

        const attemptStart = Date.now();
        stats.attempts++;
        const outcome = await this.store.withLock(projectId, () =>
          this.attempt(projectId, project, request, signal, emit, stats, mode, capture),
        );
        stats.agentMs += Date.now() - attemptStart;
        turn.state = 'waiting';
        turn.feed.state = 'waiting';

        if (outcome.kind === 'quota_exceeded') {
          // The turn crossed the configured limit while running: its work was discarded, the loop
          // pauses at the top (waitForQuota) and starts it again once usage allows.
          this.logger.warn({ projectId }, 'quota limit crossed during the turn, pausing');
          stats.quotaRestarts++;
          continue;
        }
        if (outcome.kind === 'rate_limited') {
          this.guard.reportRateLimitError(outcome.result.error ?? outcome.result.detail);
          if (attempt >= this.maxRetries) {
            stats.outcome = 'rate_limited';
            await finish({
              type: 'error',
              messageKey: 'errors:quota_paused',
              detail: 'usage limit, retries exhausted',
            });
            return;
          }
          this.logger.warn({ projectId }, 'usage limit hit, the turn will resume after the pause');
          continue;
        }
        if (outcome.kind === 'aborted') {
          // Aborted on purpose (Stop, project deleted, shutdown): the game is back to how it was.
          stats.outcome = 'aborted';
          await finish(abortedEvent(signal, stats));
          return;
        }
        if (outcome.kind === 'error') {
          stats.outcome = 'error';
          stats.detail = outcome.detail;
          await finish({
            type: 'error',
            messageKey: 'errors:agent_failed',
            detail: outcome.detail,
          });
          return;
        }
        if (outcome.kind === 'invalid') {
          stats.outcome = 'invalid';
          stats.detail = outcome.detail;
          await finish({
            type: 'error',
            messageKey: 'errors:game_invalid',
            detail: outcome.detail,
          });
          return;
        }
        stats.outcome = outcome.step ? 'committed' : 'no_change';
        if (outcome.step) stats.stepId = outcome.step.id;
        await finish(
          { type: 'done', step: outcome.step, reloadGame: outcome.step !== null },
          outcome.step?.id,
        );
        return;
      }
    } catch (err) {
      if (signal.aborted) {
        stats.outcome = 'aborted';
        if (turn?.state === 'running') {
          await this.store
            .withLock(projectId, () => this.discardChanges(projectId, 'error'))
            .catch(() => undefined);
        }
        await finish(abortedEvent(signal, stats));
        return;
      }
      stats.outcome = 'error';
      stats.detail = err instanceof Error ? err.message : String(err);
      this.logger.error({ err, projectId }, 'chat turn failed');
      if (turn?.state === 'running') {
        await this.store
          .withLock(projectId, () => this.discardChanges(projectId, 'error'))
          .catch(() => undefined);
      }
      const messageKey = err instanceof HttpError ? err.messageKey : 'errors:agent_failed';
      await finish({
        type: 'error',
        messageKey,
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      const feed = turn?.feed;
      const watchersAtEnd = feed?.watchers ?? 0;
      if (turn?.orphanTimer) clearTimeout(turn.orphanTimer);
      feed?.end();
      if (this.turns.get(projectId)?.controller === controller) {
        this.turns.delete(projectId);
        if (feed && !abortedForDeletion(signal)) this.remember(projectId, feed);
      }
      this.logTurn(projectId, startedAt, stats, feed, watchersAtEnd);
      turn?.markSettled();
    }
  }

  /** Run a conversation write; a failure is logged, never fatal for the turn. */
  private async safely<T>(
    projectId: string,
    fn: () => Promise<T> | undefined,
  ): Promise<T | undefined> {
    try {
      return await fn();
    } catch (err) {
      this.logger.warn({ err, projectId }, 'could not record the conversation');
      return undefined;
    }
  }

  /** One structured line per AI turn: duration, tools used, outcome, tokens when known. */
  private logTurn(
    projectId: string,
    startedAt: number,
    stats: TurnStats,
    feed?: TurnFeed,
    watchersAtEnd = 0,
  ): void {
    const toolCalls = Object.values(stats.tools).reduce((a, b) => a + b, 0);
    this.logger.info(
      {
        event: 'ai_turn',
        projectId,
        ...(feed && { turnId: feed.turnId }),
        outcome: stats.outcome,
        durationMs: Date.now() - startedAt,
        agentMs: stats.agentMs,
        attempts: stats.attempts,
        repairs: stats.repairs,
        toolCalls,
        tools: stats.tools,
        ...(stats.stepId && { stepId: stats.stepId }),
        ...(stats.usage && { usage: stats.usage }),
        ...(stats.detail && { detail: stats.detail }),
        ...(stats.abortReason && { abortReason: stats.abortReason }),
        ...(stats.quotaRestarts > 0 && { quotaRestarts: stats.quotaRestarts }),
        clientsLeft: feed?.stats.clientsLeft ?? 0,
        reattached: feed?.stats.reattached ?? 0,
        watchersAtEnd,
      },
      `ai turn ${stats.outcome} in ${Math.round((Date.now() - startedAt) / 100) / 10}s`,
    );
  }

  private async waitForQuota(
    turn: Turn,
    emit: (e: ChatEvent) => void,
    signal: AbortSignal,
  ): Promise<void> {
    const decision = await this.guard.check(signal);
    if (decision.go) return;
    emit({
      type: 'quota_paused',
      resumeAt: decision.resumeAt?.toISOString() ?? null,
      reason: decision.reason,
    });
    turn.quotaWaiting = true;
    this.syncOrphanTimer(turn);
    try {
      await this.guard.waitUntilAvailable(signal);
    } finally {
      turn.quotaWaiting = false;
      this.syncOrphanTimer(turn);
    }
    emit({ type: 'quota_resumed' });
    emit({ type: 'status', phase: 'queued' });
  }

  /**
   * Throw away the uncommitted changes of the AI. When there really were changes, remember the
   * reason for the project (GB-086) so the next prompt tells the AI its files went back. Returns
   * true when a note was stored.
   */
  private async discardChanges(
    projectId: string,
    reason: DiscardReason,
    problems?: string,
  ): Promise<boolean> {
    const hadChanges = await this.store.hasChanges(projectId);
    await this.store.discardChanges(projectId);
    if (!hadChanges) return false;
    return this.sessions.setDiscard(projectId, { reason, ...(problems && { problems }) });
  }

  private async attempt(
    projectId: string,
    project: Awaited<ReturnType<ProjectStore['get']>>,
    request: ChatRequest,
    signal: AbortSignal,
    emit: (e: ChatEvent) => void,
    stats: TurnStats,
    mode: TurnMode,
    capture: TurnCapture,
  ): Promise<
    | { kind: 'ok'; step: Step | null }
    | { kind: 'rate_limited'; result: AgentTurnResult }
    | { kind: 'aborted'; detail?: string }
    | { kind: 'quota_exceeded' }
    | { kind: 'error'; detail?: string }
    | { kind: 'invalid'; detail?: string }
  > {
    // Slider values saved without a step become a step first, so a failed turn can go back to
    // exactly what the child had.
    await this.store.commitPending(projectId, request.locale);
    // A retried attempt starts the answer again: tell the clients (and the replay buffer) to drop
    // what the first attempt said (GB-123).
    if (capture.text || capture.plan || capture.choices || capture.planReport) {
      emit({ type: 'restart' });
    }
    capture.text = '';
    delete capture.plan;
    delete capture.choices;
    delete capture.planReport;
    const gameDir = this.store.gameDir(projectId);

    // A generation always starts a fresh AI session: nothing to remember, nothing to be told.
    if (mode.generate) await this.sessions.reset(projectId);
    // GB-086: the AI was not told yet that its last changes were discarded.
    const note = mode.generate ? null : await this.sessions.getDiscard(projectId);
    let noted = false;
    const discard = async (reason: DiscardReason, problems?: string): Promise<void> => {
      if (await this.discardChanges(projectId, reason, problems)) noted = true;
    };
    const done = async (step: Step | null) => {
      // The run that received the note went well: the AI is up to date. (A discard in this very
      // attempt stored a newer note, which stays.)
      if (note && !noted) await this.sessions.clearDiscard(projectId);
      return { kind: 'ok', step } as const;
    };

    // Usage figures arrive during the turn (rate_limit_event): when they cross the configured
    // limit, stop the turn instead of letting it run on up to the max-turns cap.
    const turnAbort = new AbortController();
    const forwardAbort = () => turnAbort.abort(signal.reason);
    if (signal.aborted) forwardAbort();
    else signal.addEventListener('abort', forwardAbort, { once: true });
    let quotaExceeded = false;
    let checking = false;
    const recheckQuota = () => {
      if (checking || quotaExceeded || turnAbort.signal.aborted) return;
      checking = true;
      this.guard
        .check(turnAbort.signal)
        .then((decision) => {
          if (!decision.go && !decision.unknown && !turnAbort.signal.aborted) {
            quotaExceeded = true;
            turnAbort.abort(new Error('quota exceeded'));
          }
        })
        .catch(() => undefined)
        .finally(() => {
          checking = false;
        });
    };

    // One agent run, the first one or a repair: same lock, abort signal and quota recheck.
    const runAgent = async (repair: { problems: string } | null): Promise<AgentTurnResult> => {
      let result: AgentTurnResult;
      try {
        // A repair sees the project as the first run left it (set_theme may have changed it).
        const current = repair ? await this.store.get(projectId) : project;
        const generate =
          !repair && mode.generate
            ? { brief: await buildGenerationBrief(project, gameDir, request.locale, this.packs) }
            : undefined;
        // A repair goes on in the session the previous run returned (or the stored one).
        const resumeSessionId =
          !repair && mode.generate ? null : await this.sessions.get(projectId);
        const input: AgentTurnInput = {
          project: current,
          gameDir,
          message: request.message,
          locale: request.locale,
          ...(generate && { generate }),
          ...(repair && { repair }),
          ...(!repair && note && { discardNote: note }),
          ...(mode.advanced && {
            advanced: repair
              ? // A repair may write wherever the first run could, and reports no plan.
                { allowWrite: true }
              : {
                  allowWrite: mode.allowWrite,
                  ...(mode.planAnswer && { planAnswer: mode.planAnswer }),
                  ...(mode.planItems && { planItems: mode.planItems }),
                },
          }),
          resumeSessionId,
          signal: turnAbort.signal,
          // What the AI says while it fixes the game is not the answer to the child: tool and
          // status events flow, the text is dropped (not streamed, not recorded). A repair has no
          // dialog tools; a plan or question event would still be ignored here.
          onEvent: (e: AgentStreamEvent) => {
            if (repair && ['text', 'plan', 'choices', 'plan_report'].includes(e.type)) return;
            emit(e);
          },
          onSdkMessage: (m) => {
            if (this.guard.ingestSdkMessage(m)) recheckQuota();
          },
        };
        result = await this.runner.run(input);
      } catch (err) {
        result = {
          outcome: signal.aborted ? 'aborted' : 'error',
          sessionId: null,
          finalText: '',
          error: err,
          detail: (err as Error)?.message,
        };
      }
      stats.usage = addUsage(stats.usage, result.usage);
      if (result.sessionId) await this.sessions.set(projectId, result.sessionId);
      return result;
    };

    // What to do with a run that did not succeed (first run or repair): nothing is kept.
    const failure = async (
      result: AgentTurnResult,
    ): Promise<Awaited<ReturnType<ChatService['attempt']>> | null> => {
      if (quotaExceeded && !signal.aborted) {
        await discard('quota_exceeded');
        return { kind: 'quota_exceeded' };
      }
      if (result.outcome === 'success') return null;
      await discard(
        result.outcome === 'rate_limited'
          ? 'rate_limited'
          : result.outcome === 'aborted'
            ? 'aborted'
            : 'error',
      );
      if (result.outcome === 'rate_limited') return { kind: 'rate_limited', result };
      if (result.outcome === 'aborted') return { kind: 'aborted' };
      this.logger.warn({ projectId, detail: result.detail }, 'AI turn failed');
      return { kind: 'error', detail: result.detail };
    };

    try {
      let result = await runAgent(null);
      // The answer to the child's request (and the title of the step) is the first run's.
      const answer = result.finalText;
      for (let repairs = 0; ; repairs++) {
        const failed = await failure(result);
        if (failed) return failed;

        // Advanced mode: nothing changes before the child validated a plan or answered a question.
        if (mode.advanced && (!mode.allowWrite || capture.plan || capture.choices)) {
          await discard('advanced');
          return await done(null);
        }

        if (!(await this.store.hasChanges(projectId))) {
          // A generation that wrote nothing leaves the child with the building site: say so.
          if (mode.generate) return { kind: 'error', detail: 'the AI did not build the game' };
          return await done(null);
        }

        // The AI cannot edit the studio locale files: complete the keys it forgot (GB-084).
        await fillMissingConfigKeys(gameDir).catch((err: unknown) =>
          this.logger.warn({ err, projectId }, 'could not complete game.config.json keys'),
        );
        emit({ type: 'status', phase: 'validating' });
        const validation = await this.validate(gameDir);
        if (mode.generate) {
          const html = await readFile(join(gameDir, 'index.html'), 'utf8').catch(() => '');
          if (/<meta[^>]+name=["']gb-base["']/i.test(html)) {
            validation.ok = false;
            validation.problems.push(
              'index.html still is the neutral base (gb-base marker present)',
            );
          }
        }
        if (validation.ok) break;

        const problems = formatProblems(validation.problems);
        this.logger.warn({ projectId, problems, repairs }, 'AI produced an invalid game');
        // GB-085: send the problems back in the same session, files kept. Without a session
        // there is nothing to resume.
        if (repairs >= this.maxRepairs || !(await this.sessions.get(projectId))) {
          await discard('invalid', problems);
          return { kind: 'invalid', detail: problems };
        }
        stats.repairs++;
        emit({ type: 'status', phase: 'thinking' });
        result = await runAgent({ problems });
      }

      emit({ type: 'status', phase: 'committing' });
      if (mode.generate) await this.store.markBuilt(projectId, await readGameInfo(gameDir));
      const step = await this.store.commitAiStep(
        projectId,
        summaryTitle(answer),
        request.locale,
        mode.generate ? 'server:step.built' : 'server:step.ai',
        fullSummaryTitle(answer),
      );
      return await done(step);
    } finally {
      signal.removeEventListener('abort', forwardAbort);
    }
  }
}

/**
 * Title of an AI step: the first sentence of the AI's final answer (the system prompt asks it to
 * start with a short summary such as "J'ai ajouté des chauves-souris.").
 */
export function summaryTitle(text: string): string {
  const sentence = firstSentence(text);
  if (sentence.length <= 100) return sentence;
  const cut = sentence.slice(0, 99);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 60))}…`;
}

/** The same first sentence, not shortened (kept to show in the detail of the step, GB-008). */
export function fullSummaryTitle(text: string): string {
  return firstSentence(text).slice(0, 1000);
}

function firstSentence(text: string): string {
  const plain = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';
  return /^(.+?[.!?…])(\s|$)/.exec(plain)?.[1] ?? plain;
}

const GameInfoSchema = z.object({
  engine: z.enum(['phaser', 'three', 'canvas']).optional().catch(undefined),
  why: z
    .object({
      fr: z.string().trim().min(1).max(400).optional().catch(undefined),
      en: z.string().trim().min(1).max(400).optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
});

/**
 * Technology the AI chose for a custom game and its reason (game/game-info.json, GB-003). Lenient:
 * a missing or malformed file never fails the turn.
 */
export async function readGameInfo(gameDir: string): Promise<Omit<ProjectBuild, 'status'>> {
  try {
    const raw = JSON.parse(await readFile(join(gameDir, 'game-info.json'), 'utf8')) as unknown;
    const info = GameInfoSchema.parse(raw);
    const why = info.why && (info.why.fr || info.why.en) ? info.why : undefined;
    return {
      ...(info.engine && { engine: info.engine }),
      ...(why && {
        why: { ...(why.fr && { fr: why.fr }), ...(why.en && { en: why.en }) },
      }),
    };
  } catch {
    return {};
  }
}
