import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_QUOTA_CONFIG,
  QuotaGuard,
  SdkRateLimitProvider,
  type UsageProvider,
} from '@game-builder/quota';
import { GameConfigSchema, type ChatEvent, type ChatRequest } from '@game-builder/shared';
import { AssetIndex } from '../src/assets/asset-index';
import { fillMissingConfigKeys } from '../src/agent/config-keys';
import { buildTurnPrompt } from '../src/agent/prompts';
import { SessionStore } from '../src/agent/session-store';
import type { AgentRunner, AgentTurnInput, AgentTurnResult } from '../src/agent/types';
import {
  describeFileError,
  formatProblems,
  MAX_PROBLEM_LINES,
  validateGame,
} from '../src/agent/validate-game';
import { ChatService } from '../src/chat/chat-service';
import { ConversationStore } from '../src/chat/conversation-store';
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

type Script = (input: AgentTurnInput, call: number) => Promise<AgentTurnResult> | AgentTurnResult;

/** Scripted AI: records every input; past the end of the script the last step repeats (stays broken). */
class ScriptedRunner implements AgentRunner {
  calls: AgentTurnInput[] = [];
  constructor(private readonly script: Script[]) {}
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
  guard = new QuotaGuard({
    config: { ...DEFAULT_QUOTA_CONFIG, pollIntervalSeconds: 60 },
    providers: [new SdkRateLimitProvider(clock.now), provider],
    now: clock.now,
    logger: quiet,
    sleep: async (ms) => {
      clock.t += ms;
      provider.utilization = 10;
    },
  });
  const { project } = await store.create({ name: 'Repair game', emoji: '🔧' });
  projectId = project.id;
  await store.answerWizard(projectId, { stepId: 'view', value: 'side' });
  await store.answerWizard(projectId, { stepId: 'genre', value: 'platformer' });
  await store.generate(projectId);
});
afterEach(() => env.cleanup());

const gameFile = (name: string) => join(store.gameDir(projectId), name);

/** The slider the AI added in production: literal label/explain, no labelKey / explainKey. */
const PRODUCTION_SLIDER = {
  key: 'levelsCount',
  type: 'number',
  min: 1,
  max: 8,
  step: 1,
  default: 3,
  value: 3,
  label: { fr: 'Nombre de niveaux', en: 'Number of levels' },
  explain: { fr: 'Combien de niveaux dans le jeu.', en: 'How many levels the game has.' },
  group: 'world',
};

function addSlider(gameDir: string, slider: Record<string, unknown>): void {
  const path = join(gameDir, 'game.config.json');
  const config = JSON.parse(readFileSync(path, 'utf8')) as { params: unknown[] };
  config.params.push(slider);
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
}

const breakMain = (input: AgentTurnInput) =>
  writeFileSync(join(input.gameDir, 'src', 'main.js'), 'function broken( {\n');
const fixMain = (input: AgentTurnInput) =>
  writeFileSync(join(input.gameDir, 'src', 'main.js'), 'export const fixed = 1;\n');

const result = (finalText: string, extra: Partial<AgentTurnResult> = {}): AgentTurnResult => ({
  outcome: 'success',
  sessionId: 'sess-1',
  finalText,
  ...extra,
});

async function runTurn(
  chat: ChatService,
  request: Partial<ChatRequest> = {},
): Promise<ChatEvent[]> {
  const events: ChatEvent[] = [];
  const controller = chat.begin(projectId);
  await chat.run(
    projectId,
    { message: 'Ajoute un réglage', locale: 'fr', ...request },
    controller,
    (e) => events.push(e),
  );
  return events;
}

const lastEvent = (events: ChatEvent[]) => events.at(-1);

describe('GB-084: missing labelKey / explainKey are completed on disk', () => {
  it('fills the keys of the production slider, so the stored file satisfies GameConfigSchema', async () => {
    const runner = new ScriptedRunner([
      (input) => {
        addSlider(input.gameDir, PRODUCTION_SLIDER);
        input.onEvent({ type: 'text', delta: "J'ai ajouté un réglage de niveaux." });
        return result("J'ai ajouté un réglage de niveaux.");
      },
    ]);
    const chat = new ChatService({ store, runner, guard, sessions });
    const events = await runTurn(chat);
    // No repair run was needed: the server completed the keys before validating.
    expect(runner.calls).toHaveLength(1);
    expect(lastEvent(events)).toMatchObject({ type: 'done', reloadGame: true });
    const stored = GameConfigSchema.parse(
      JSON.parse(readFileSync(gameFile('game.config.json'), 'utf8')),
    );
    const slider = stored.params.find((p) => p.key === 'levelsCount');
    expect(slider).toMatchObject({
      labelKey: 'params:custom.levelsCount.label',
      explainKey: 'params:custom.levelsCount.explain',
      label: PRODUCTION_SLIDER.label,
      value: 3,
    });
    // Every later reader (the studio config route) can parse it.
    expect((await store.getConfig(projectId)).params.some((p) => p.key === 'levelsCount')).toBe(
      true,
    );
  });

  it('fills select options and only the absent keys', async () => {
    const dir = store.gameDir(projectId);
    addSlider(dir, {
      key: 'mood',
      type: 'select',
      options: [
        { value: 'calm', label: { fr: 'Calme', en: 'Calm' } },
        { value: 'wild', labelKey: 'params:mine.wild', label: { fr: 'Sauvage', en: 'Wild' } },
      ],
      default: 'calm',
      value: 'calm',
      labelKey: 'params:mine.mood.label',
      explain: { fr: 'Ambiance.', en: 'Mood.' },
      group: 'look',
    });
    expect(await fillMissingConfigKeys(dir)).toBe(true);
    const mood = (
      JSON.parse(readFileSync(gameFile('game.config.json'), 'utf8')) as {
        params: {
          key: string;
          labelKey: string;
          explainKey: string;
          options?: { labelKey: string }[];
        }[];
      }
    ).params.find((p) => p.key === 'mood');
    expect(mood?.labelKey).toBe('params:mine.mood.label'); // present: untouched
    expect(mood?.explainKey).toBe('params:custom.mood.explain');
    expect(mood?.options?.map((o) => o.labelKey)).toEqual([
      'params:custom.mood.options.calm',
      'params:mine.wild',
    ]);
    expect(
      GameConfigSchema.safeParse(JSON.parse(readFileSync(gameFile('game.config.json'), 'utf8')))
        .success,
    ).toBe(true);
  });

  it('does not rewrite a complete file, and leaves unparsable or wrong files alone', async () => {
    const path = gameFile('game.config.json');
    const complete = `${JSON.stringify(JSON.parse(readFileSync(path, 'utf8')))}\n`; // compact on purpose
    writeFileSync(path, complete);
    expect(await fillMissingConfigKeys(store.gameDir(projectId))).toBe(false);
    expect(readFileSync(path, 'utf8')).toBe(complete);

    writeFileSync(path, '{ "schemaVersion": 1, "params": [ {oops');
    expect(await fillMissingConfigKeys(store.gameDir(projectId))).toBe(false);
    expect(readFileSync(path, 'utf8')).toBe('{ "schemaVersion": 1, "params": [ {oops');

    // Wrong but not absent: labelKey is a number, the param has no key.
    const odd = JSON.stringify({
      schemaVersion: 1,
      params: [{ key: 'a', labelKey: 7 }, { type: 'boolean' }, 4],
    });
    writeFileSync(path, odd);
    expect(await fillMissingConfigKeys(store.gameDir(projectId))).toBe(true); // explainKey of "a"
    const after = JSON.parse(readFileSync(path, 'utf8')) as { params: Record<string, unknown>[] };
    expect(after.params[0]).toMatchObject({ labelKey: 7, explainKey: 'params:custom.a.explain' });
    expect(after.params[1]).toEqual({ type: 'boolean' });
    expect(after.params[2]).toBe(4);
  });

  it('reports zod errors as short "path: message" lines, capped', async () => {
    const dir = store.gameDir(projectId);
    const many = Array.from({ length: 12 }, (_, i) => ({ key: `bad${i}`, type: 'boolean' }));
    writeFileSync(gameFile('game.config.json'), JSON.stringify({ schemaVersion: 1, params: many }));
    const validation = await validateGame(dir);
    expect(validation.ok).toBe(false);
    for (const line of validation.problems) {
      expect(line).toMatch(/^game\.config\.json: /);
      expect(line.length).toBeLessThan(300);
      expect(line).not.toContain('{');
    }
    expect(validation.problems.some((l) => /^game\.config\.json: params\.0\.\w+: /.test(l))).toBe(
      true,
    );
    expect(validation.problems.length).toBeLessThanOrEqual(7);
    expect(validation.problems.at(-1)).toMatch(/and \d+ more/);

    // assets.json too.
    writeFileSync(gameFile('assets.json'), JSON.stringify({ schemaVersion: 1, slots: 3 }));
    const withAssets = await validateGame(dir);
    expect(withAssets.problems.some((l) => l.startsWith('assets.json: '))).toBe(true);
    // A syntax error is one short line.
    expect(describeFileError('game.config.json', new SyntaxError('Unexpected token'))).toEqual([
      'game.config.json: Unexpected token',
    ]);
  });

  it('formatProblems caps whole lines, never mid-line', () => {
    const problems = Array.from({ length: 50 }, (_, i) => `file${i}.js:1: ${'x'.repeat(500)}`);
    const text = formatProblems(problems).split('\n');
    expect(text).toHaveLength(MAX_PROBLEM_LINES);
    expect(text.at(-1)).toMatch(/and \d+ more/);
    expect(text[0]!.length).toBeLessThanOrEqual(300);
    expect(formatProblems(['a', 'b'])).toBe('a\nb');
  });
});

describe('GB-085: the AI repairs an invalid game in the same turn', () => {
  it('sends the problems back in the same session and commits the repaired game', async () => {
    const events: ChatEvent[] = [];
    const runner = new ScriptedRunner([
      (input) => {
        breakMain(input);
        input.onEvent({ type: 'tool', name: 'Write', phase: 'start', path: 'src/main.js' });
        input.onEvent({ type: 'text', delta: "J'ai ajouté une pièce. " });
        return result("J'ai ajouté une pièce. Elle brille !", {
          usage: { inputTokens: 100, outputTokens: 10, numTurns: 2 },
        });
      },
      (input) => {
        fixMain(input);
        input.onEvent({ type: 'status', phase: 'writing' });
        input.onEvent({ type: 'tool', name: 'Edit', phase: 'start', path: 'src/main.js' });
        input.onEvent({ type: 'text', delta: "J'ai corrigé la configuration." });
        return result("J'ai corrigé la configuration.", {
          sessionId: 'sess-2',
          usage: { inputTokens: 50, outputTokens: 5, numTurns: 1 },
        });
      },
    ]);
    const lines: Record<string, unknown>[] = [];
    const logger = {
      info: (o: unknown) => lines.push(o as Record<string, unknown>),
      warn: () => {},
      error: () => {},
    };
    const conversations = new ConversationStore(env.config.stateDir);
    const chat = new ChatService({ store, runner, guard, sessions, conversations, logger });
    events.push(...(await runTurn(chat)));

    expect(runner.calls).toHaveLength(2);
    expect(runner.calls[0]?.repair).toBeUndefined();
    expect(runner.calls[1]?.repair?.problems).toContain('src/main.js');
    expect(runner.calls[1]?.message).toBe('Ajoute un réglage');
    // Same session: the one the first run returned.
    expect(runner.calls[0]?.resumeSessionId).toBeNull();
    expect(runner.calls[1]?.resumeSessionId).toBe('sess-1');
    expect(await sessions.get(projectId)).toBe('sess-2');

    // Tool and status events of the repair flow, its text does not.
    expect(events.some((e) => e.type === 'tool' && e.name === 'Edit')).toBe(true);
    expect(events.some((e) => e.type === 'status' && e.phase === 'writing')).toBe(true);
    const text = events.flatMap((e) => (e.type === 'text' ? [e.delta] : [])).join('');
    expect(text).toBe("J'ai ajouté une pièce. ");
    // Step title and recorded answer are the child's request's, not "I fixed the config".
    const done = lastEvent(events) as Extract<ChatEvent, { type: 'done' }>;
    expect(done.step?.title.text).toBe("J'ai ajouté une pièce.");
    const messages = (await conversations.get(projectId)).messages;
    expect(messages.at(-1)).toMatchObject({ role: 'assistant', text: "J'ai ajouté une pièce. " });
    expect(readFileSync(gameFile('src/main.js'), 'utf8')).toContain('fixed');

    const turnLog = lines.find((l) => l.event === 'ai_turn');
    expect(turnLog).toMatchObject({
      outcome: 'committed',
      repairs: 1,
      attempts: 1,
      toolCalls: 2,
      usage: { inputTokens: 150, outputTokens: 15, numTurns: 3 },
    });
    expect(await sessions.getDiscard(projectId)).toBeNull();
  });

  it('a repair run sees the theme that set_theme chose during the first run', async () => {
    const runner = new ScriptedRunner([
      async (input) => {
        await store.applyThemeInTurn(projectId, { themeId: 'invented', customText: 'Des nuages' });
        breakMain(input);
        return result('Nouveau thème.');
      },
      (input) => (fixMain(input), result('Corrigé.')),
    ]);
    const chat = new ChatService({
      store,
      runner,
      guard,
      sessions,
      conversations: new ConversationStore(env.config.stateDir),
    });
    await runTurn(chat);
    expect(runner.calls).toHaveLength(2);
    expect(runner.calls[0]?.project.theme).toBeNull();
    expect(runner.calls[1]?.project.theme).toBe('invented');
  });

  it('gives up after 2 repair runs: rollback, game_invalid with readable lines', async () => {
    const runner = new ScriptedRunner([(input) => (breakMain(input), result('Fini.'))]);
    const lines: Record<string, unknown>[] = [];
    const logger = {
      info: (o: unknown) => lines.push(o as Record<string, unknown>),
      warn: () => {},
      error: () => {},
    };
    const chat = new ChatService({ store, runner, guard, sessions, logger });
    const before = await store.history(projectId);
    const events = await runTurn(chat);
    expect(runner.calls).toHaveLength(3); // first run + 2 repairs
    const error = lastEvent(events) as Extract<ChatEvent, { type: 'error' }>;
    expect(error).toMatchObject({ type: 'error', messageKey: 'errors:game_invalid' });
    expect(error.detail).toContain('src/main.js');
    expect(readFileSync(gameFile('src/main.js'), 'utf8')).toContain('ready()');
    expect(await store.history(projectId)).toHaveLength(before.length);
    expect(lines.find((l) => l.event === 'ai_turn')).toMatchObject({
      outcome: 'invalid',
      repairs: 2,
    });
  });

  it('does not repair when there is no session to resume', async () => {
    const runner = new ScriptedRunner([
      (input) => (breakMain(input), result('Fini.', { sessionId: null })),
    ]);
    const chat = new ChatService({ store, runner, guard, sessions });
    const events = await runTurn(chat);
    expect(runner.calls).toHaveLength(1);
    expect(lastEvent(events)).toMatchObject({ type: 'error', messageKey: 'errors:game_invalid' });
  });

  it('keeps the repair under the abort signal: cancelling it restores the game', async () => {
    let chatRef!: ChatService;
    const runner = new ScriptedRunner([
      (input) => (breakMain(input), result('Fini.')),
      async (input) => {
        input.onEvent({ type: 'tool', name: 'Edit', phase: 'start', path: 'src/main.js' });
        setTimeout(() => chatRef.cancel(projectId), 5);
        await new Promise<void>((resolve) => {
          if (input.signal.aborted) resolve();
          input.signal.addEventListener('abort', () => resolve(), { once: true });
        });
        return { outcome: 'aborted', sessionId: null, finalText: '' };
      },
    ]);
    const chat = (chatRef = new ChatService({ store, runner, guard, sessions }));
    const events = await runTurn(chat);
    expect(runner.calls).toHaveLength(2);
    expect(lastEvent(events)).toEqual({
      type: 'done',
      step: null,
      reloadGame: false,
      cancelled: true,
    });
    expect(readFileSync(gameFile('src/main.js'), 'utf8')).toContain('ready()');
    expect((await sessions.getDiscard(projectId))?.reason).toBe('aborted');
  });

  it('a rate limit during a repair pauses and retries the whole turn, with the note', async () => {
    const resetEpoch = Math.floor(clock.t / 1000) + 1800;
    const runner = new ScriptedRunner([
      (input) => (breakMain(input), result('Fini.')),
      (input) => {
        // The repair wrote a file, then hit the limit: the file must be rolled back.
        writeFileSync(join(input.gameDir, 'src', 'half.js'), 'export const half = 1;\n');
        return {
          outcome: 'rate_limited',
          sessionId: 'sess-1',
          finalText: '',
          error: new Error(`Claude AI usage limit reached|${resetEpoch}`),
        };
      },
      (input) => {
        writeFileSync(join(input.gameDir, 'src', 'coin.js'), 'export const coin = 1;\n');
        return result("J'ai ajouté une pièce.");
      },
    ]);
    const chat = new ChatService({ store, runner, guard, sessions });
    const events = await runTurn(chat);
    expect(events.some((e) => e.type === 'quota_paused')).toBe(true);
    expect(lastEvent(events)).toMatchObject({ type: 'done', reloadGame: true });
    expect(runner.calls).toHaveLength(3);
    expect(runner.calls[2]?.repair).toBeUndefined();
    expect(runner.calls[2]?.discardNote?.reason).toBe('rate_limited');
    expect(() => readFileSync(gameFile('src/half.js'))).toThrow();
    expect(readFileSync(gameFile('src/main.js'), 'utf8')).toContain('ready()');
    expect(await sessions.getDiscard(projectId)).toBeNull();
  });

  it('a quota crossing during a repair stops it like in the first run', async () => {
    const runner = new ScriptedRunner([
      (input) => (breakMain(input), result('Fini.')),
      async (input) => {
        provider.utilization = 90;
        input.onSdkMessage({
          type: 'rate_limit_event',
          rate_limit_info: {
            status: 'allowed_warning',
            rateLimitType: 'five_hour',
            utilization: 0.97,
            resetsAt: Math.floor(clock.t / 1000) + 600,
          },
        });
        await new Promise<void>((resolve) => {
          if (input.signal.aborted) resolve();
          input.signal.addEventListener('abort', () => resolve(), { once: true });
        });
        return { outcome: 'aborted', sessionId: 'sess-1', finalText: '' };
      },
      (input) => {
        writeFileSync(join(input.gameDir, 'src', 'coin.js'), 'export const coin = 1;\n');
        return result("J'ai ajouté une pièce.");
      },
    ]);
    const chat = new ChatService({ store, runner, guard, sessions });
    const events = await runTurn(chat);
    const types = events.map((e) => e.type);
    expect(types).toContain('quota_paused');
    expect(types).toContain('quota_resumed');
    expect(lastEvent(events)).toMatchObject({ type: 'done', reloadGame: true });
    expect(runner.calls).toHaveLength(3);
    expect(runner.calls[2]?.discardNote?.reason).toBe('quota_exceeded');
    expect(readFileSync(gameFile('src/main.js'), 'utf8')).toContain('ready()');
  });

  describe('advanced mode', () => {
    async function approvedPlan(conversations: ConversationStore): Promise<ChatRequest> {
      await conversations.setAdvanced(projectId, true);
      const message = await conversations.append(projectId, {
        role: 'assistant',
        text: 'Voici mon plan.',
        mode: 'advanced',
        plan: { items: ['Ajouter des pièces', 'Une barre'], status: 'pending' },
      });
      return {
        message: 'Oui',
        locale: 'fr',
        advanced: true,
        planAction: { messageId: message.id, action: 'approve' },
      };
    }

    it('keeps the plan report of the first run when the repair sends none, and may write', async () => {
      const conversations = new ConversationStore(env.config.stateDir);
      const request = await approvedPlan(conversations);
      const runner = new ScriptedRunner([
        (input) => {
          breakMain(input);
          input.onEvent({
            type: 'plan_report',
            items: [
              { text: 'Ajouter des pièces', done: true },
              { text: 'Une barre', done: false, reason: 'Trop long' },
            ],
          });
          return result("J'ai ajouté des pièces.");
        },
        (input) => (fixMain(input), result('Corrigé.')),
      ]);
      const chat = new ChatService({ store, runner, guard, sessions, conversations });
      const events = await runTurn(chat, request);
      expect(runner.calls[0]?.advanced).toMatchObject({ allowWrite: true });
      expect(runner.calls[0]?.advanced?.planItems).toEqual(['Ajouter des pièces', 'Une barre']);
      // The repair may write, reports nothing, and is not a plan answer.
      expect(runner.calls[1]?.advanced).toEqual({ allowWrite: true });
      const report = events.find((e) => e.type === 'plan_report') as Extract<
        ChatEvent,
        { type: 'plan_report' }
      >;
      expect(report.items.map((i) => i.done)).toEqual([true, false]);
      expect(events.indexOf(report)).toBeLessThan(events.length - 1);
      const done = lastEvent(events) as Extract<ChatEvent, { type: 'done' }>;
      expect(done.step).not.toBeNull();
      const recorded = (await conversations.get(projectId)).messages.at(-1);
      expect(recorded?.planReport?.items).toHaveLength(2);
      expect(recorded?.text).toBe('');
    });

    it('ignores a plan or question raised during a repair: the first run work is kept and fixed', async () => {
      const conversations = new ConversationStore(env.config.stateDir);
      await conversations.setAdvanced(projectId, true);
      const request = await approvedPlan(conversations);
      const runner = new ScriptedRunner([
        (input) => (breakMain(input), result("J'ai changé la couleur.")),
        (input) => {
          input.onEvent({ type: 'plan', items: ['Un point'] });
          input.onEvent({ type: 'choices', choices: ['A', 'B'] });
          fixMain(input);
          return result('Corrigé.');
        },
      ]);
      const chat = new ChatService({ store, runner, guard, sessions, conversations });
      const events = await runTurn(chat, request);
      expect(events.some((e) => e.type === 'plan' || e.type === 'choices')).toBe(false);
      const done = lastEvent(events) as Extract<ChatEvent, { type: 'done' }>;
      expect(done.step).not.toBeNull();
      expect(readFileSync(gameFile('src/main.js'), 'utf8')).toContain('fixed');
      const recorded = (await conversations.get(projectId)).messages.at(-1);
      expect(recorded?.plan).toBeUndefined();
      expect(recorded?.choices).toBeUndefined();
      expect(await sessions.getDiscard(projectId)).toBeNull();
    });

    it('a discarded advanced turn (plan after writing) leaves a note, none without changes', async () => {
      const conversations = new ConversationStore(env.config.stateDir);
      await conversations.setAdvanced(projectId, true);
      const runner = new ScriptedRunner([
        // Talks only: no change, so nothing was discarded.
        (input) => {
          input.onEvent({ type: 'plan', items: ['Un point'] });
          return result('Voici un plan.');
        },
        (input) => {
          writeFileSync(join(input.gameDir, 'src', 'early.js'), 'export const early = 1;\n');
          input.onEvent({ type: 'plan', items: ['Un point'] });
          return result('Voici un plan.');
        },
        () => result('Ok.'),
      ]);
      const chat = new ChatService({ store, runner, guard, sessions, conversations });
      await runTurn(chat, { advanced: true });
      expect(await sessions.getDiscard(projectId)).toBeNull();
      await runTurn(chat, { advanced: true });
      expect((await sessions.getDiscard(projectId))?.reason).toBe('advanced');
      await runTurn(chat, { advanced: true });
      expect(runner.calls[2]?.discardNote?.reason).toBe('advanced');
      expect(await sessions.getDiscard(projectId)).toBeNull();
    });
  });
});

describe('GB-086: the AI is told its changes were discarded', () => {
  const invalidRunner = () => new ScriptedRunner([(input) => (breakMain(input), result('Fini.'))]);

  it('stores the note per project, across a restart, and sends it with the next prompt', async () => {
    const chat = new ChatService({ store, runner: invalidRunner(), guard, sessions });
    await runTurn(chat);
    const note = await sessions.getDiscard(projectId);
    expect(note?.reason).toBe('invalid');
    expect(note?.problems).toContain('src/main.js');

    // A new SessionStore on the same state folder (server restart).
    const restarted = new SessionStore(env.config.stateDir);
    expect(await restarted.getDiscard(projectId)).toEqual(note);
    expect(await restarted.get(projectId)).toBe('sess-1');

    const next = new ScriptedRunner([
      (input) => {
        writeFileSync(join(input.gameDir, 'src', 'coin.js'), 'export const coin = 1;\n');
        return result("J'ai ajouté une pièce.");
      },
    ]);
    const chat2 = new ChatService({ store, runner: next, guard, sessions: restarted });
    await runTurn(chat2, { message: 'Recommence' });
    expect(next.calls[0]?.discardNote).toEqual(note);
    // The run that received it succeeded: cleared, for good.
    expect(await restarted.getDiscard(projectId)).toBeNull();
    expect(await new SessionStore(env.config.stateDir).getDiscard(projectId)).toBeNull();
  });

  it('keeps the note when the run that received it fails, replaced by the newer one if it discarded', async () => {
    const first = new ChatService({ store, runner: invalidRunner(), guard, sessions });
    await runTurn(first);
    // Fails with nothing to discard: the note stays.
    const failing = new ScriptedRunner([
      () => ({ outcome: 'error', sessionId: 'sess-1', finalText: '', detail: 'boom' }),
    ]);
    const chat = new ChatService({ store, runner: failing, guard, sessions });
    await runTurn(chat);
    expect(failing.calls[0]?.discardNote?.reason).toBe('invalid');
    expect((await sessions.getDiscard(projectId))?.reason).toBe('invalid');
    // Fails after writing: discarded again, the note says why this time.
    const failing2 = new ScriptedRunner([
      (input) => {
        writeFileSync(join(input.gameDir, 'src', 'half.js'), 'export const half = 1;\n');
        return { outcome: 'error', sessionId: 'sess-1', finalText: '', detail: 'boom' };
      },
    ]);
    await runTurn(new ChatService({ store, runner: failing2, guard, sessions }));
    expect((await sessions.getDiscard(projectId))?.reason).toBe('error');
  });

  it('records a rate_limited discard only when there were changes', async () => {
    const resetEpoch = Math.floor(clock.t / 1000) + 1800;
    const limited = (): AgentTurnResult => ({
      outcome: 'rate_limited',
      sessionId: 'sess-1',
      finalText: '',
      error: new Error(`Claude AI usage limit reached|${resetEpoch}`),
    });
    const runner = new ScriptedRunner([
      // No change before the limit: no note on the retry.
      limited,
      () => result('Ok.'),
      // A change before the limit: the retry carries the note.
      (input) => {
        writeFileSync(join(input.gameDir, 'src', 'half.js'), 'export const half = 1;\n');
        return limited();
      },
      () => result('Ok.'),
    ]);
    const chat = new ChatService({ store, runner, guard, sessions });
    await runTurn(chat);
    expect(runner.calls).toHaveLength(2);
    expect(runner.calls[1]?.discardNote).toBeUndefined();
    await runTurn(chat);
    expect(runner.calls).toHaveLength(4);
    expect(runner.calls[3]?.discardNote?.reason).toBe('rate_limited');
  });

  it('records error and aborted discards only when there were changes', async () => {
    const write = (input: AgentTurnInput) =>
      writeFileSync(join(input.gameDir, 'src', 'half.js'), 'export const half = 1;\n');
    let chatRef!: ChatService;
    const runner = new ScriptedRunner([
      // 1. error with no change: nothing recorded.
      () => ({ outcome: 'error', sessionId: 'sess-1', finalText: '', detail: 'boom' }),
      // 2. aborted after writing.
      async (input) => {
        write(input);
        setTimeout(() => chatRef.cancel(projectId), 5);
        await new Promise<void>((resolve) =>
          input.signal.addEventListener('abort', () => resolve(), { once: true }),
        );
        return { outcome: 'aborted', sessionId: 'sess-1', finalText: '' };
      },
    ]);
    const chat = (chatRef = new ChatService({ store, runner, guard, sessions }));
    await runTurn(chat);
    expect(await sessions.getDiscard(projectId)).toBeNull();
    await runTurn(chat);
    expect((await sessions.getDiscard(projectId))?.reason).toBe('aborted');
  });

  it('the catch path of run() records the discard too', async () => {
    const runner = new ScriptedRunner([
      (input) => {
        writeFileSync(join(input.gameDir, 'src', 'half.js'), 'export const half = 1;\n');
        return result('Fini.');
      },
    ]);
    const chat = new ChatService({
      store,
      runner,
      guard,
      sessions,
      validate: async () => {
        throw new Error('validator crashed');
      },
    });
    const events = await runTurn(chat);
    expect(lastEvent(events)).toMatchObject({ type: 'error', messageKey: 'errors:agent_failed' });
    expect((await sessions.getDiscard(projectId))?.reason).toBe('error');
    expect(() => readFileSync(gameFile('src/half.js'))).toThrow();
  });

  it('a quota crossing discards, and the automatic retry carries the note', async () => {
    const runner = new ScriptedRunner([
      async (input) => {
        writeFileSync(join(input.gameDir, 'src', 'half.js'), 'export const half = 1;\n');
        provider.utilization = 90;
        input.onSdkMessage({
          type: 'rate_limit_event',
          rate_limit_info: {
            status: 'allowed_warning',
            rateLimitType: 'five_hour',
            utilization: 0.97,
            resetsAt: Math.floor(clock.t / 1000) + 600,
          },
        });
        await new Promise<void>((resolve) => {
          if (input.signal.aborted) resolve();
          input.signal.addEventListener('abort', () => resolve(), { once: true });
        });
        return { outcome: 'aborted', sessionId: 'sess-1', finalText: '' };
      },
      (input) => {
        writeFileSync(join(input.gameDir, 'src', 'coin.js'), 'export const coin = 1;\n');
        return result("J'ai ajouté une pièce.");
      },
    ]);
    const chat = new ChatService({ store, runner, guard, sessions });
    const events = await runTurn(chat);
    expect(lastEvent(events)).toMatchObject({ type: 'done', reloadGame: true });
    expect(runner.calls[0]?.discardNote).toBeUndefined();
    expect(runner.calls[1]?.discardNote?.reason).toBe('quota_exceeded');
    expect(await sessions.getDiscard(projectId)).toBeNull();
  });

  it('no note without a session: nothing to correct in the AI memory', async () => {
    const runner = new ScriptedRunner([
      (input) => (breakMain(input), result('Fini.', { sessionId: null })),
    ]);
    await runTurn(new ChatService({ store, runner, guard, sessions }));
    expect(await sessions.getDiscard(projectId)).toBeNull();
  });
});

describe('SessionStore and the discard note', () => {
  it('set keeps the note, reset drops it with the session', async () => {
    const store1 = new SessionStore(env.config.stateDir);
    expect(await store1.setDiscard('p', { reason: 'error' })).toBe(false);
    await store1.set('p', 's1');
    expect(await store1.setDiscard('p', { reason: 'invalid', problems: 'a\nb' })).toBe(true);
    await store1.set('p', 's2');
    expect(await store1.getDiscard('p')).toEqual({ reason: 'invalid', problems: 'a\nb' });
    expect(await store1.get('p')).toBe('s2');
    await store1.clearDiscard('p');
    expect(await store1.getDiscard('p')).toBeNull();
    expect(await store1.get('p')).toBe('s2');

    await store1.setDiscard('p', { reason: 'aborted' });
    await store1.reset('p');
    expect(await store1.getDiscard('p')).toBeNull();
    await store1.set('p', 's3');
    expect(await store1.getDiscard('p')).toBeNull();
    expect(await new SessionStore(env.config.stateDir).getDiscard('p')).toBeNull();
  });

  it('a generation starts without any note', async () => {
    await sessions.set(projectId, 's1');
    await sessions.setDiscard(projectId, { reason: 'error' });
    await sessions.reset(projectId);
    expect(await sessions.getDiscard(projectId)).toBeNull();
  });
});

describe('prompts', () => {
  const base = { message: 'Ajoute des ennemis', locale: 'fr' as const };
  const note = {
    reason: 'invalid' as const,
    problems: 'game.config.json: params.3.labelKey: Required',
  };

  it('the note comes first in every kind of turn prompt, in both languages', () => {
    for (const locale of ['fr', 'en'] as const) {
      const plain = buildTurnPrompt({ ...base, locale });
      const noted = buildTurnPrompt({ ...base, locale, discardNote: note });
      expect(plain).not.toContain('labelKey');
      expect(noted.endsWith(plain)).toBe(true);
      expect(noted).toContain('params.3.labelKey: Required');
      expect(noted).toMatch(locale === 'fr' ? /annulé/ : /discarded/);
      expect(noted).toMatch(
        locale === 'fr' ? /pas.* un problème de sauvegarde/ : /not\*\* a saving problem/,
      );
      for (const action of ['approve', 'modify', 'refuse', 'continue'] as const) {
        const answer = buildTurnPrompt({
          ...base,
          locale,
          advanced: { allowWrite: true, planAnswer: { action, plan: '1. Un point' } },
          discardNote: note,
        });
        expect(answer).toContain('params.3.labelKey: Required');
        expect(answer).toContain('1. Un point');
      }
    }
  });

  it('has a sentence for every reason, and none for generate or repair prompts', () => {
    for (const locale of ['fr', 'en'] as const) {
      const sentences = new Set<string>();
      for (const reason of [
        'invalid',
        'error',
        'aborted',
        'quota_exceeded',
        'rate_limited',
        'advanced',
      ] as const) {
        const prompt = buildTurnPrompt({ ...base, locale, discardNote: { reason, problems: 'p' } });
        expect(prompt).not.toMatch(/\{\{/);
        sentences.add(prompt);
      }
      expect(sentences.size).toBe(5); // the two usage-limit reasons share their sentence
      const repair = buildTurnPrompt({
        ...base,
        locale,
        repair: { problems: 'src/main.js:1: bad' },
        discardNote: note,
      });
      expect(repair).toContain('src/main.js:1: bad');
      expect(repair).toContain('Ajoute des ennemis');
      expect(repair).not.toContain('labelKey: Required');
      expect(repair).toContain('labelKey');
    }
  });
});

describe('GB-089: an exception after a cancel still discards the AI files', () => {
  it('puts the game back when the turn throws while the signal is aborted', async () => {
    const runner = new ScriptedRunner([
      (input) => {
        writeFileSync(join(input.gameDir, 'src', 'leftover.js'), 'export const x = 1;\n');
        return result('Done.');
      },
    ]);
    const chat = new ChatService({ store, runner, guard, sessions });
    const controller = chat.begin(projectId);
    // The client leaves, then the server fails while finishing the attempt.
    vi.spyOn(store, 'hasChanges').mockImplementationOnce(async () => {
      controller.abort(new Error('cancelled'));
      throw new Error('boom');
    });
    const events: ChatEvent[] = [];
    await chat.run(projectId, { message: 'Go', locale: 'fr' }, controller, (e) => events.push(e));
    expect(lastEvent(events)).toMatchObject({ type: 'done', reloadGame: false });
    expect(existsSync(gameFile(join('src', 'leftover.js')))).toBe(false);
  });
});
