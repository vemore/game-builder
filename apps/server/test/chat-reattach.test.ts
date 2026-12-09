import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_QUOTA_CONFIG,
  QuotaGuard,
  SdkRateLimitProvider,
  type UsageProvider,
} from '@game-builder/quota';
import type { ChatEvent } from '@game-builder/shared';
import { AssetIndex } from '../src/assets/asset-index';
import { SessionStore } from '../src/agent/session-store';
import type { AgentRunner, AgentTurnInput, AgentTurnResult } from '../src/agent/types';
import { ChatService, type ChatServiceLogger } from '../src/chat/chat-service';
import { ConversationStore } from '../src/chat/conversation-store';
import { TurnFeed } from '../src/chat/turn-feed';
import { ProjectStore } from '../src/store/project-store';
import { TemplateRegistry } from '../src/templates/template-registry';
import { makeTempRoot } from './helpers';

class Clock {
  t = Date.parse('2026-12-06T12:00:00.000Z');
  now = () => new Date(this.t);
}

class MockProvider implements UsageProvider {
  readonly name = 'mock';
  utilization = 10;
  constructor(private readonly clock: Clock) {}
  async getUsage() {
    return {
      source: this.name,
      observedAt: this.clock.now(),
      fiveHour: {
        utilizationPercent: this.utilization,
        resetsAt: new Date(this.clock.t + 3_600_000),
      },
    };
  }
}

/** Runner whose single run waits for the test to open a gate. */
class GatedRunner implements AgentRunner {
  calls: AgentTurnInput[] = [];
  private release!: () => void;
  readonly gate = new Promise<void>((resolve) => (this.release = resolve));
  open = () => this.release();
  constructor(private readonly deltas: string[] = ['Je ', 'réfléchis. ']) {}
  async run(input: AgentTurnInput): Promise<AgentTurnResult> {
    this.calls.push(input);
    input.onEvent({ type: 'tool', name: 'Read', phase: 'start', path: 'src/main.js' });
    for (const delta of this.deltas) input.onEvent({ type: 'text', delta });
    await new Promise<void>((resolve) => {
      void this.gate.then(resolve);
      if (input.signal.aborted) resolve();
      input.signal.addEventListener('abort', () => resolve(), { once: true });
    });
    if (input.signal.aborted) return { outcome: 'aborted', sessionId: null, finalText: '' };
    writeFileSync(join(input.gameDir, 'src', 'coin.js'), 'export const coin = 1;\n');
    return { outcome: 'success', sessionId: 's1', finalText: "J'ai ajouté une pièce." };
  }
}

interface LogLine {
  event?: string;
  [key: string]: unknown;
}

let env: ReturnType<typeof makeTempRoot>;
let store: ProjectStore;
let sessions: SessionStore;
let conversations: ConversationStore;
let clock: Clock;
let provider: MockProvider;
let guard: QuotaGuard;
let projectId: string;
let logs: LogLine[];
let logger: ChatServiceLogger;

beforeEach(async () => {
  env = makeTempRoot();
  store = new ProjectStore({
    projectsDir: env.config.projectsDir,
    templates: new TemplateRegistry(env.config.templatesDir),
    assets: new AssetIndex(env.config.assetsDir),
  });
  sessions = new SessionStore(env.config.stateDir);
  conversations = new ConversationStore(env.config.stateDir);
  clock = new Clock();
  provider = new MockProvider(clock);
  guard = new QuotaGuard({
    config: { ...DEFAULT_QUOTA_CONFIG, pollIntervalSeconds: 60 },
    providers: [new SdkRateLimitProvider(clock.now), provider],
    now: clock.now,
    logger: { warn: () => {} },
    sleep: async (ms) => {
      clock.t += ms;
      provider.utilization = 10;
    },
  });
  logs = [];
  logger = {
    info: (obj) => logs.push(obj as LogLine),
    warn: () => {},
    error: () => {},
  };
  const { project } = await store.create({ name: 'Reattach game', emoji: '🔌' });
  projectId = project.id;
  await store.answerWizard(projectId, { stepId: 'view', value: 'side' });
  await store.answerWizard(projectId, { stepId: 'genre', value: 'platformer' });
  await store.generate(projectId);
});
afterEach(() => {
  vi.useRealTimers();
  env.cleanup();
});

const request = { message: 'Ajoute une pièce', locale: 'fr' as const };
const tick = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));
const aiTurnLog = () => logs.find((l) => l.event === 'ai_turn');

function makeChat(
  runner: AgentRunner,
  extra: Partial<ConstructorParameters<typeof ChatService>[0]> = {},
) {
  return new ChatService({ store, runner, guard, sessions, conversations, logger, ...extra });
}

async function untilRunning(runner: GatedRunner): Promise<void> {
  for (let i = 0; i < 200 && runner.calls.length === 0; i++) await tick(10);
  await tick();
}

async function untilEnded(chat: ChatService): Promise<void> {
  for (let i = 0; i < 200 && chat.turnInfo(projectId)?.state !== 'ended'; i++) await tick(10);
}

describe('TurnFeed', () => {
  it('merges consecutive text and replays after the header', () => {
    const feed = new TurnFeed({ hidden: false, generate: false });
    feed.publish({ type: 'status', phase: 'queued' });
    feed.publish({ type: 'text', delta: 'a' });
    feed.publish({ type: 'text', delta: 'b' });
    feed.publish({ type: 'tool', name: 'Read', phase: 'start' });
    feed.publish({ type: 'text', delta: 'c' });
    const live: ChatEvent[] = [];
    const sub = feed.subscribe((e) => live.push(e));
    expect(sub.replay.map((e) => e.type)).toEqual(['turn', 'status', 'text', 'tool', 'text']);
    expect(sub.replay[2]).toEqual({ type: 'text', delta: 'ab' });
    expect(sub.replay[0]).toMatchObject({ type: 'turn', turnId: feed.turnId, hidden: false });
    feed.publish({ type: 'text', delta: 'd' });
    expect(live).toEqual([{ type: 'text', delta: 'd' }]);
  });

  it('restart drops the text, plan and choices stored and goes to the live subscribers', () => {
    const feed = new TurnFeed({ hidden: false, generate: false });
    feed.publish({ type: 'status', phase: 'queued' });
    feed.publish({ type: 'text', delta: 'a' });
    feed.publish({ type: 'plan', items: ['one'] });
    feed.publish({ type: 'choices', choices: ['x'] });
    feed.publish({ type: 'tool', name: 'Read', phase: 'start' });
    const live: ChatEvent[] = [];
    feed.subscribe((e) => live.push(e));
    feed.publish({ type: 'restart' });
    feed.publish({ type: 'text', delta: 'b' });
    expect(live.map((e) => e.type)).toEqual(['restart', 'text']);
    expect(feed.subscribe(() => {}).replay.map((e) => e.type)).toEqual([
      'turn',
      'status',
      'tool',
      'text',
    ]);
  });

  it('reports the number of watchers when it changes', () => {
    const feed = new TurnFeed({ hidden: false, generate: false });
    const seen: number[] = [];
    feed.onWatchersChange = (n) => seen.push(n);
    const a = feed.subscribe(() => {});
    const b = feed.subscribe(() => {});
    a.unsubscribe();
    b.unsubscribe(false);
    expect(seen).toEqual([1, 2, 1, 0]);
  });

  it('drops the oldest tool events first past the cap and keeps the rest', () => {
    const feed = new TurnFeed({ hidden: false, generate: false }, 5);
    feed.publish({ type: 'status', phase: 'queued' });
    for (let i = 0; i < 10; i++) {
      feed.publish({ type: 'tool', name: `T${i}`, phase: 'start' });
    }
    feed.publish({ type: 'plan', items: ['one'] });
    feed.publish({ type: 'done', step: null, reloadGame: false });
    const types = feed.subscribe(() => {}).replay.map((e) => e.type);
    expect(types).toContain('status');
    expect(types).toContain('plan');
    expect(types.at(-1)).toBe('done');
    expect(types.filter((t) => t === 'tool').length).toBeLessThan(10);
    const names = feed
      .subscribe(() => {})
      .replay.flatMap((e) => (e.type === 'tool' ? [e.name] : []));
    // The newest tool events survive.
    expect(names.at(-1)).toBe('T9');
  });
});

describe('ChatService detached turns (GB-116)', () => {
  it('replays the events so far, then goes on live', async () => {
    const runner = new GatedRunner();
    const chat = makeChat(runner);
    const feed = chat.start(projectId, request);
    await untilRunning(runner);
    const live: ChatEvent[] = [];
    const sub = chat.subscribe(projectId, feed.turnId, (e) => live.push(e))!;
    expect(sub.replay[0]).toMatchObject({ type: 'turn', turnId: feed.turnId, hidden: false });
    expect(sub.replay.map((e) => e.type)).toEqual(['turn', 'status', 'status', 'tool', 'text']);
    expect(sub.replay.at(-1)).toEqual({ type: 'text', delta: 'Je réfléchis. ' });
    runner.open();
    await untilEnded(chat);
    expect(live.at(-1)).toMatchObject({ type: 'done', reloadGame: true });
    expect(live.map((e) => e.type)).toContain('status');
  });

  it('commits the turn when the only subscriber leaves, and keeps the result', async () => {
    const runner = new GatedRunner();
    const chat = makeChat(runner);
    const feed = chat.start(projectId, request);
    await untilRunning(runner);
    const sub = chat.subscribe(projectId, feed.turnId, () => {})!;
    sub.unsubscribe();
    expect(chat.turnInfo(projectId)).toMatchObject({ state: 'running' });
    runner.open();
    await untilEnded(chat);
    const info = chat.turnInfo(projectId)!;
    expect(info.state).toBe('ended');
    expect(info.result).toMatchObject({ outcome: 'done', reloadGame: true });
    expect(info.result?.stepId).toBeTruthy();
    const conversation = await conversations.get(projectId);
    const last = conversation.messages.at(-1)!;
    expect(last.role).toBe('assistant');
    expect(last.stepId).toBe(info.result?.stepId);
    expect(aiTurnLog()).toMatchObject({
      outcome: 'committed',
      turnId: feed.turnId,
      clientsLeft: 1,
      watchersAtEnd: 0,
    });
    // A late client reads the whole turn, ending with done.
    const late = chat.subscribe(projectId, undefined, () => {})!;
    expect(late.ended).toBe(true);
    expect(late.replay.at(-1)?.type).toBe('done');
  });

  it('counts a client that stays to the end as a watcher, not as a departure', async () => {
    const runner = new GatedRunner();
    const chat = makeChat(runner);
    const feed = chat.start(projectId, request);
    await untilRunning(runner);
    chat.subscribe(projectId, feed.turnId, () => {})!;
    runner.open();
    await untilEnded(chat);
    expect(aiTurnLog()).toMatchObject({ outcome: 'committed', clientsLeft: 0, watchersAtEnd: 1 });
  });

  it('forgets an ended turn after the TTL, and a new turn replaces it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const runner = new GatedRunner();
    const chat = makeChat(runner, { recentTurnTtlMs: 1000 });
    const first = chat.start(projectId, request);
    runner.open();
    await vi.waitFor(() => expect(chat.turnInfo(projectId)?.state).toBe('ended'));
    expect(chat.findFeed(projectId, first.turnId)).toBe(first);
    const second = chat.start(projectId, request);
    expect(chat.findFeed(projectId, first.turnId)).toBeNull();
    expect(chat.findFeed(projectId, second.turnId)).toBe(second);
    await vi.waitFor(() => expect(chat.turnInfo(projectId)?.state).toBe('ended'));
    vi.advanceTimersByTime(1001);
    expect(chat.turnInfo(projectId)).toBeNull();
  });

  it('cancel ends the turn with done.cancelled and logs the reason', async () => {
    const runner = new GatedRunner();
    const chat = makeChat(runner);
    const feed = chat.start(projectId, request);
    await untilRunning(runner);
    expect(chat.cancel(projectId)).toBe(true);
    await untilEnded(chat);
    expect(feed.result).toMatchObject({ outcome: 'done', reloadGame: false });
    const done = feed.subscribe(() => {}).replay.at(-1);
    expect(done).toMatchObject({ type: 'done', step: null, reloadGame: false, cancelled: true });
    expect(aiTurnLog()).toMatchObject({ outcome: 'aborted', abortReason: 'cancelled' });
    expect(aiTurnLog()?.detail).toBe('cancelled');
  });

  it('cancelAll ends the turn with errors:server_restarted', async () => {
    const runner = new GatedRunner();
    const chat = makeChat(runner);
    const feed = chat.start(projectId, request);
    await untilRunning(runner);
    chat.cancelAll();
    await chat.drain(2000);
    expect(chat.hasAnyTurn()).toBe(false);
    expect(feed.result).toMatchObject({
      outcome: 'error',
      messageKey: 'errors:server_restarted',
    });
    expect(aiTurnLog()).toMatchObject({ abortReason: 'shutdown' });
  });

  it('settle resolves once a deleted turn is over, and nothing is remembered', async () => {
    const runner = new GatedRunner();
    const chat = makeChat(runner);
    chat.start(projectId, request);
    await untilRunning(runner);
    chat.cancel(projectId, 'deleted');
    await chat.settle(projectId, 2000);
    expect(chat.hasTurn(projectId)).toBe(false);
    expect(aiTurnLog()).toMatchObject({ abortReason: 'deleted' });
    expect(chat.turnInfo(projectId)).toBeNull();
  });

  it('answers 409 busy while a turn waits for the quota, keeps it with nobody watching, then runs it', async () => {
    provider.utilization = 80;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const slowGuard = new QuotaGuard({
      config: DEFAULT_QUOTA_CONFIG,
      providers: [provider],
      now: clock.now,
      logger: { warn: () => {} },
      sleep: async () => {
        await gate;
        provider.utilization = 10;
      },
    });
    const runner = new GatedRunner();
    runner.open();
    const chat = makeChat(runner, { guard: slowGuard });
    const feed = chat.start(projectId, request);
    await tick(50);
    expect(chat.turnInfo(projectId)).toMatchObject({ state: 'waiting' });
    expect(() => chat.start(projectId, request)).toThrowError(
      expect.objectContaining({ code: 'busy' }),
    );
    // Nobody is watching; a late client sees the resting state in the replay.
    const late = chat.subscribe(projectId, feed.turnId, () => {})!;
    const types = late.replay.map((e) => e.type);
    expect(types).toContain('quota_paused');
    expect(types).not.toContain('quota_resumed');
    release();
    await untilEnded(chat);
    expect(chat.turnInfo(projectId)?.result).toMatchObject({ outcome: 'done', reloadGame: true });
    expect(existsSync(join(store.gameDir(projectId), 'src', 'coin.js'))).toBe(true);
  });

  describe('detached turn waiting for the quota (GB-124, GB-126)', () => {
    /** A guard that stays paused until `release()`; its sleep ends when the signal aborts. */
    function pausedGuard() {
      provider.utilization = 80;
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const g = new QuotaGuard({
        config: DEFAULT_QUOTA_CONFIG,
        providers: [provider],
        now: clock.now,
        logger: { warn: () => {} },
        sleep: async (_ms, signal) => {
          await new Promise<void>((resolve, reject) => {
            void gate.then(resolve);
            signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
          });
          provider.utilization = 10;
        },
      });
      return { guard: g, release };
    }

    it('does not block the background jobs while nobody watches a quota-queued turn', async () => {
      const { guard: g, release } = pausedGuard();
      const runner = new GatedRunner();
      runner.open();
      const chat = makeChat(runner, { guard: g });
      expect(chat.blocksBackgroundJobs()).toBe(false);
      const feed = chat.start(projectId, request);
      // A client is attached (the POST stream): the turn counts.
      const sub = feed.subscribe(() => {});
      await tick(50);
      expect(chat.hasAnyTurn()).toBe(true);
      expect(chat.blocksBackgroundJobs()).toBe(true);
      // The client leaves: the queued turn no longer holds the jobs back.
      sub.unsubscribe();
      expect(chat.blocksBackgroundJobs()).toBe(false);
      expect(chat.hasAnyTurn()).toBe(true);
      // A client comes back, then the quota opens: the turn runs, and a running turn blocks.
      feed.subscribe(() => {});
      expect(chat.blocksBackgroundJobs()).toBe(true);
      release();
      await untilEnded(chat);
      expect(chat.blocksBackgroundJobs()).toBe(false);
    });

    it('blocks the jobs while a client-less turn is running', async () => {
      const runner = new GatedRunner();
      const chat = makeChat(runner);
      chat.start(projectId, request);
      await untilRunning(runner);
      expect(chat.blocksBackgroundJobs()).toBe(true);
      runner.open();
      await untilEnded(chat);
    });

    it('gives up a turn that waited for the quota with nobody watching for too long', async () => {
      const { guard: g } = pausedGuard();
      const runner = new GatedRunner();
      runner.open();
      const chat = makeChat(runner, { guard: g, orphanQuotaWaitMs: 60 });
      const feed = chat.start(projectId, request);
      await untilEnded(chat);
      expect(feed.info().result).toMatchObject({
        outcome: 'error',
        messageKey: 'errors:turn_expired',
      });
      expect(runner.calls).toHaveLength(0);
      expect(aiTurnLog()).toMatchObject({ outcome: 'aborted', abortReason: 'expired' });
      // The child finds the reason in the conversation when they come back.
      const conv = await conversations.get(projectId);
      expect(conv.messages.at(-1)).toMatchObject({
        role: 'assistant',
        errorKey: 'errors:turn_expired',
      });
      expect(chat.hasTurn(projectId)).toBe(false);
    });

    it('does not expire a watched turn, and restarts the clock when the last client leaves', async () => {
      const { guard: g, release } = pausedGuard();
      const runner = new GatedRunner();
      runner.open();
      const chat = makeChat(runner, { guard: g, orphanQuotaWaitMs: 120 });
      const feed = chat.start(projectId, request);
      const sub = feed.subscribe(() => {});
      await tick(200);
      expect(chat.hasTurn(projectId)).toBe(true);
      sub.unsubscribe();
      await tick(60);
      // Still within the 120 ms counted from the departure.
      expect(chat.hasTurn(projectId)).toBe(true);
      const again = feed.subscribe(() => {});
      await tick(200);
      expect(chat.hasTurn(projectId)).toBe(true);
      again.unsubscribe(false);
      release();
      await untilEnded(chat);
      expect(feed.info().result).toMatchObject({ outcome: 'done' });
    });

    it('never expires with a limit of 0', async () => {
      const { guard: g, release } = pausedGuard();
      const runner = new GatedRunner();
      runner.open();
      const chat = makeChat(runner, { guard: g, orphanQuotaWaitMs: 0 });
      chat.start(projectId, request);
      await tick(150);
      expect(chat.hasTurn(projectId)).toBe(true);
      release();
      await untilEnded(chat);
      expect(chat.turnInfo(projectId)?.result).toMatchObject({ outcome: 'done' });
    });
  });

  it('drops the text of a retried attempt from the replay and tells the clients (GB-123)', async () => {
    let calls = 0;
    const runner: AgentRunner = {
      async run(input) {
        calls++;
        input.onEvent({ type: 'text', delta: calls === 1 ? 'Premier essai. ' : 'Second essai. ' });
        input.onEvent({ type: 'tool', name: 'Read', phase: 'start', path: 'src/main.js' });
        if (calls === 1) {
          return {
            outcome: 'rate_limited',
            sessionId: null,
            finalText: '',
            error: 'usage limit',
          };
        }
        writeFileSync(join(input.gameDir, 'src', 'coin.js'), 'export const coin = 1;\n');
        return { outcome: 'success', sessionId: 's1', finalText: 'Second essai.' };
      },
    };
    const chat = makeChat(runner);
    const feed = chat.start(projectId, request);
    const live: ChatEvent[] = [];
    feed.subscribe((e) => live.push(e));
    await untilEnded(chat);
    expect(calls).toBe(2);
    // Live clients are told to start the bubble over...
    const types = live.map((e) => e.type);
    expect(types).toContain('restart');
    const text = (events: ChatEvent[]) =>
      events.map((e) => (e.type === 'text' ? e.delta : '')).join('');
    const afterRestart = live.slice(types.indexOf('restart') + 1);
    expect(text(afterRestart)).toBe('Second essai. ');
    // ...and a client that attaches later only gets the last attempt.
    const late = chat.subscribe(projectId, feed.turnId, () => {})!;
    expect(late.replay.map((e) => e.type)).not.toContain('restart');
    expect(text(late.replay)).toBe('Second essai. ');
    // What is recorded is the last attempt too.
    expect((await conversations.get(projectId)).messages.at(-1)?.text).toBe('Second essai. ');
  });

  it('returns null for an unknown turn id or a project without turn', async () => {
    const chat = makeChat(new GatedRunner());
    expect(chat.turnInfo(projectId)).toBeNull();
    chat.start(projectId, request);
    expect(chat.subscribe(projectId, '00000000-0000-4000-8000-000000000000', () => {})).toBeNull();
    chat.cancel(projectId);
    await untilEnded(chat);
  });
});
