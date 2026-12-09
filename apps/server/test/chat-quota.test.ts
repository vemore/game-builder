import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
import { ChatService, fullSummaryTitle, summaryTitle } from '../src/chat/chat-service';
import { ProjectStore } from '../src/store/project-store';
import { TemplateRegistry } from '../src/templates/template-registry';
import { makeTempRoot } from './helpers';

/** Mock usage source: the test sets the 5-hour utilisation. */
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

class Clock {
  t = Date.parse('2026-12-06T12:00:00.000Z');
  now = () => new Date(this.t);
}

/** Runner that edits the game like the AI would, scripted per call. */
class ScriptedRunner implements AgentRunner {
  calls: AgentTurnInput[] = [];
  constructor(
    private readonly script: ((input: AgentTurnInput, call: number) => Promise<AgentTurnResult>)[],
  ) {}
  async run(input: AgentTurnInput): Promise<AgentTurnResult> {
    const step = this.script[this.calls.length] ?? this.script[this.script.length - 1]!;
    this.calls.push(input);
    return step(input, this.calls.length);
  }
}

const quiet = { warn: () => {} };

let env: ReturnType<typeof makeTempRoot>;
let store: ProjectStore;
let sessions: SessionStore;
let clock: Clock;
let provider: MockProvider;
let sleeps: number[];
let guard: QuotaGuard;
let projectId: string;

beforeEach(async () => {
  env = makeTempRoot();
  store = new ProjectStore({
    projectsDir: env.config.projectsDir,
    templates: new TemplateRegistry(env.config.templatesDir),
    assets: new AssetIndex(env.config.assetsDir),
  });
  sessions = new SessionStore(env.config.stateDir);
  clock = new Clock();
  provider = new MockProvider(clock);
  sleeps = [];
  guard = new QuotaGuard({
    config: { ...DEFAULT_QUOTA_CONFIG, pollIntervalSeconds: 60 },
    providers: [new SdkRateLimitProvider(clock.now), provider],
    now: clock.now,
    logger: quiet,
    // Fake sleep: time jumps forward and usage drops, as if the 5-hour window had reset.
    sleep: async (ms) => {
      sleeps.push(ms);
      clock.t += ms;
      provider.utilization = 10;
    },
  });
  const { project } = await store.create({ name: 'Quota game', emoji: '⏳' });
  projectId = project.id;
  await store.answerWizard(projectId, { stepId: 'dimension', value: '2d' });
  await store.answerWizard(projectId, { stepId: 'genre', value: 'platformer' });
  await store.generate(projectId);
});
afterEach(() => env.cleanup());

const addCoinFile = async (input: AgentTurnInput): Promise<AgentTurnResult> => {
  input.onEvent({ type: 'text', delta: "J'ai ajouté une pièce dorée. " });
  writeFileSync(join(input.gameDir, 'src', 'coin.js'), 'export const coin = 1;\n');
  return {
    outcome: 'success',
    sessionId: 'session-1',
    finalText: "J'ai ajouté une pièce dorée. Elle brille !",
  };
};

async function runTurn(chat: ChatService, message = 'Ajoute une pièce') {
  const events: ChatEvent[] = [];
  const controller = chat.begin(projectId);
  await chat.run(projectId, { message, locale: 'fr' }, controller, (e) => events.push(e));
  return events;
}

describe('ChatService + QuotaGuard', () => {
  it('runs a turn, validates and commits with the AI summary as title', async () => {
    const runner = new ScriptedRunner([addCoinFile]);
    const chat = new ChatService({ store, runner, guard, sessions });
    const events = await runTurn(chat);
    expect(events.map((e) => (e.type === 'status' ? `status:${e.phase}` : e.type))).toEqual([
      'status:queued',
      'status:thinking',
      'text',
      'status:validating',
      'status:committing',
      'done',
    ]);
    const done = events.at(-1) as Extract<ChatEvent, { type: 'done' }>;
    expect(done.reloadGame).toBe(true);
    expect(done.step).toMatchObject({
      kind: 'ai',
      title: { text: "J'ai ajouté une pièce dorée." },
    });
    expect(await sessions.get(projectId)).toBe('session-1');
    // Next turn resumes the same AI session.
    await runTurn(chat, 'encore');
    expect(runner.calls[1]?.resumeSessionId).toBe('session-1');
  });

  it('fails fast with agent_unavailable when the server has no Claude credentials', async () => {
    const runner = Object.assign(new ScriptedRunner([addCoinFile]), { isAvailable: () => false });
    const chat = new ChatService({ store, runner, guard, sessions });
    const events = await runTurn(chat);
    expect(events).toEqual([
      expect.objectContaining({ type: 'error', messageKey: 'errors:agent_unavailable' }),
    ]);
    expect(runner.calls).toHaveLength(0);
  });

  it('pauses when the quota is over the limit, emits quota_paused then resumes automatically', async () => {
    provider.utilization = 80; // above fiveHourMaxPercent (50)
    const runner = new ScriptedRunner([addCoinFile]);
    const chat = new ChatService({ store, runner, guard, sessions });
    const statusTransitions: string[] = [];
    guard.on('paused', () => statusTransitions.push('paused'));
    guard.on('resumed', () => statusTransitions.push('resumed'));

    const events = await runTurn(chat);
    const types = events.map((e) => e.type);
    expect(types.indexOf('quota_paused')).toBeLessThan(types.indexOf('quota_resumed'));
    expect(types.indexOf('quota_resumed')).toBeLessThan(
      events.findIndex((e) => e.type === 'status' && e.phase === 'thinking'),
    );
    const paused = events.find((e) => e.type === 'quota_paused') as Extract<
      ChatEvent,
      { type: 'quota_paused' }
    >;
    expect(paused.resumeAt).toBe(
      new Date(Date.parse('2026-12-06T12:00:00.000Z') + 3_600_000).toISOString(),
    );
    expect(types.at(-1)).toBe('done');
    expect(runner.calls).toHaveLength(1);
    expect(statusTransitions).toEqual(['paused', 'resumed']);
    expect(sleeps.length).toBeGreaterThan(0);
  });

  it('treats a usage-limit error as a forced pause and retries the turn after the reset', async () => {
    const resetEpoch = Math.floor(clock.t / 1000) + 1800;
    const runner = new ScriptedRunner([
      async (input) => {
        // Partial edit before the failure: must be rolled back.
        writeFileSync(join(input.gameDir, 'src', 'half.js'), 'export const half = ;\n');
        return {
          outcome: 'rate_limited',
          sessionId: null,
          finalText: '',
          error: new Error(`Claude AI usage limit reached|${resetEpoch}`),
        };
      },
      addCoinFile,
    ]);
    const chat = new ChatService({ store, runner, guard, sessions });
    const events = await runTurn(chat);
    const paused = events.find((e) => e.type === 'quota_paused') as Extract<
      ChatEvent,
      { type: 'quota_paused' }
    >;
    expect(paused).toBeDefined();
    expect(paused.resumeAt).toBe(new Date(resetEpoch * 1000).toISOString());
    expect(events.some((e) => e.type === 'quota_resumed')).toBe(true);
    expect(events.at(-1)?.type).toBe('done');
    expect(runner.calls).toHaveLength(2);
    const files = (await store.history(projectId))[0];
    expect(files?.kind).toBe('ai');
    expect(() => readFileSync(join(store.gameDir(projectId), 'src', 'half.js'))).toThrow();
  });

  it('feeds SDK rate_limit_event messages into the guard', async () => {
    const runner = new ScriptedRunner([
      async (input) => {
        input.onSdkMessage({
          type: 'rate_limit_event',
          rate_limit_info: {
            status: 'allowed_warning',
            rateLimitType: 'five_hour',
            utilization: 0.4,
            resetsAt: Math.floor(clock.t / 1000) + 600,
          },
        });
        return addCoinFile(input);
      },
    ]);
    const chat = new ChatService({ store, runner, guard, sessions });
    await runTurn(chat);
    // Same instant: the SDK figures (first provider) win the tie against the mock source.
    const decision = await guard.check();
    expect(decision.go).toBe(true);
    expect(guard.getStatus()).toMatchObject({ source: 'sdk' });
  });

  it('stops a running turn when a rate_limit_event crosses the limit, then resumes it', async () => {
    const runner = new ScriptedRunner([
      async (input) => {
        writeFileSync(join(input.gameDir, 'src', 'half.js'), 'export const half = 1;\n');
        input.onSdkMessage({
          type: 'rate_limit_event',
          rate_limit_info: {
            status: 'allowed_warning',
            rateLimitType: 'five_hour',
            utilization: 0.97,
            resetsAt: Math.floor(clock.t / 1000) + 600,
          },
        });
        // A long turn: it only ends when the service aborts it.
        await new Promise<void>((resolve) => {
          if (input.signal.aborted) resolve();
          input.signal.addEventListener('abort', () => resolve(), { once: true });
        });
        return { outcome: 'aborted', sessionId: null, finalText: '' };
      },
      addCoinFile,
    ]);
    const chat = new ChatService({ store, runner, guard, sessions });
    const events = await runTurn(chat);
    const types = events.map((e) => e.type);
    expect(types).toContain('quota_paused');
    expect(types).toContain('quota_resumed');
    expect(types.at(-1)).toBe('done');
    expect(runner.calls).toHaveLength(2);
    expect(() => readFileSync(join(store.gameDir(projectId), 'src', 'half.js'))).toThrow();
    expect(readFileSync(join(store.gameDir(projectId), 'src', 'coin.js'), 'utf8')).toContain(
      'coin',
    );
  });

  it('rolls back and reports game_invalid when the AI breaks the game', async () => {
    const runner = new ScriptedRunner([
      async (input) => {
        writeFileSync(join(input.gameDir, 'src', 'main.js'), 'function broken( {\n');
        return { outcome: 'success', sessionId: null, finalText: "J'ai tout cassé." };
      },
    ]);
    const chat = new ChatService({ store, runner, guard, sessions });
    const before = await store.history(projectId);
    const events = await runTurn(chat);
    expect(events.at(-1)).toMatchObject({ type: 'error', messageKey: 'errors:game_invalid' });
    expect(readFileSync(join(store.gameDir(projectId), 'src', 'main.js'), 'utf8')).toContain(
      'ready()',
    );
    expect(await store.history(projectId)).toHaveLength(before.length);
  });

  it('allows one turn per project at a time and keeps sliders usable while paused', async () => {
    provider.utilization = 80;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slowGuard = new QuotaGuard({
      config: DEFAULT_QUOTA_CONFIG,
      providers: [provider],
      now: clock.now,
      logger: quiet,
      sleep: async () => {
        await gate;
        provider.utilization = 10;
      },
    });
    const chat = new ChatService({
      store,
      runner: new ScriptedRunner([addCoinFile]),
      guard: slowGuard,
      sessions,
    });
    const events: ChatEvent[] = [];
    const controller = chat.begin(projectId);
    const running = chat.run(projectId, { message: 'Ajoute', locale: 'fr' }, controller, (e) =>
      events.push(e),
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(events.some((e) => e.type === 'quota_paused')).toBe(true);
    expect(() => chat.begin(projectId)).toThrowError(expect.objectContaining({ code: 'busy' }));
    // Waiting for quota: not running, so sliders still work.
    expect(chat.isRunning(projectId)).toBe(false);
    const patched = await store.patchConfig(projectId, { gravity: 1000 });
    expect(patched.step?.kind).toBe('slider');
    release();
    await running;
    expect(events.at(-1)?.type).toBe('done');
    expect(chat.hasTurn(projectId)).toBe(false);
  });

  it('cancels a turn waiting for the quota', async () => {
    provider.utilization = 80;
    const neverGuard = new QuotaGuard({
      config: DEFAULT_QUOTA_CONFIG,
      providers: [provider],
      now: clock.now,
      logger: quiet,
      sleep: (_ms, signal) =>
        new Promise((_, reject) =>
          signal?.addEventListener('abort', () => reject(signal.reason), { once: true }),
        ),
    });
    const runner = new ScriptedRunner([addCoinFile]);
    const chat = new ChatService({ store, runner, guard: neverGuard, sessions });
    const events: ChatEvent[] = [];
    const controller = chat.begin(projectId);
    const running = chat.run(projectId, { message: 'Ajoute', locale: 'fr' }, controller, (e) =>
      events.push(e),
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(chat.cancel(projectId)).toBe(true);
    await running;
    expect(events.at(-1)).toEqual({ type: 'done', step: null, reloadGame: false, cancelled: true });
    expect(runner.calls).toHaveLength(0);
  });
});

describe('structured turn log', () => {
  const capture = () => {
    const lines: Record<string, unknown>[] = [];
    const logger = {
      info: (obj: unknown) => lines.push(obj as Record<string, unknown>),
      warn: () => {},
      error: () => {},
    };
    return { lines, logger };
  };

  it('writes one ai_turn line with duration, tools, outcome and tokens', async () => {
    const { lines, logger } = capture();
    const runner = new ScriptedRunner([
      async (input) => {
        input.onEvent({ type: 'tool', name: 'Read', phase: 'start', path: 'game.config.json' });
        input.onEvent({ type: 'tool', name: 'Read', phase: 'end', path: 'game.config.json' });
        input.onEvent({ type: 'tool', name: 'Write', phase: 'start', path: 'src/coin.js' });
        const result = await addCoinFile(input);
        return { ...result, usage: { inputTokens: 120, outputTokens: 45, numTurns: 3 } };
      },
    ]);
    const chat = new ChatService({ store, runner, guard, sessions, logger });
    await runTurn(chat);
    const turns = lines.filter((l) => l.event === 'ai_turn');
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({
      projectId,
      outcome: 'committed',
      attempts: 1,
      toolCalls: 2,
      tools: { Read: 1, Write: 1 },
      usage: { inputTokens: 120, outputTokens: 45, numTurns: 3 },
    });
    expect(typeof turns[0]?.durationMs).toBe('number');
    expect(typeof turns[0]?.stepId).toBe('string');
  });

  it('logs aborted, error and unchanged turns', async () => {
    const { lines, logger } = capture();
    const runner = new ScriptedRunner([
      async () => ({ outcome: 'error', sessionId: null, finalText: '', detail: 'boom' }),
      async () => ({ outcome: 'success', sessionId: 's', finalText: 'Rien à changer.' }),
    ]);
    const chat = new ChatService({ store, runner, guard, sessions, logger });
    await runTurn(chat);
    await runTurn(chat);
    expect(lines.filter((l) => l.event === 'ai_turn').map((l) => l.outcome)).toEqual([
      'error',
      'no_change',
    ]);
    expect(lines.find((l) => l.outcome === 'error')).toMatchObject({ detail: 'boom' });
  });
});

describe('summaryTitle', () => {
  it('keeps the first sentence, without markdown', () => {
    expect(summaryTitle("**J'ai ajouté des ennemis !** Ils bougent vite.")).toBe(
      "J'ai ajouté des ennemis !",
    );
    expect(summaryTitle('')).toBe('');
    expect(summaryTitle('a '.repeat(80)).length).toBeLessThanOrEqual(100);
  });

  it('keeps the full sentence for the detail view', () => {
    const long = `${'mot '.repeat(60)}fin.`;
    expect(fullSummaryTitle(long)).toBe(long);
    expect(summaryTitle(long).length).toBeLessThanOrEqual(100);
  });
});
