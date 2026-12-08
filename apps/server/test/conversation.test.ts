import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_QUOTA_CONFIG, QuotaGuard } from '@game-builder/quota';
import type {
  ChatEvent,
  ConversationResponse,
  FileContentResponse,
  FilesResponse,
  StepDiffResponse,
} from '@game-builder/shared';
import { buildApp, type AppContext } from '../src/app';
import type { AgentRunner, AgentTurnInput, AgentTurnResult } from '../src/agent/types';
import {
  alignPlanReport,
  OFFER_CHOICES_TOOL,
  PROPOSE_PLAN_TOOL,
  REPORT_PLAN_STATUS_TOOL,
} from '../src/agent/dialog-tools';
import { MODIFYING_TOOLS, checkToolCall } from '../src/agent/path-guard';
import { renderPrompt } from '../src/agent/prompts';
import { buildSystemPrompt } from '../src/agent/system-prompt';
import { ConversationStore } from '../src/chat/conversation-store';
import { makeTempRoot, writeManifest } from './helpers';

/** Scripted fake of the AI: records the inputs, runs one script per call. No real Claude call. */
type Script = (input: AgentTurnInput) => Promise<AgentTurnResult> | AgentTurnResult;

const calls: AgentTurnInput[] = [];
let scripts: Script[] = [];

const runner: AgentRunner = {
  async run(input) {
    calls.push(input);
    const script = scripts.shift();
    if (!script) throw new Error('no script left');
    return script(input);
  },
};

const ok = (finalText: string): AgentTurnResult => ({
  outcome: 'success',
  sessionId: 'sess',
  finalText,
});

const talk: Script = (input) => {
  input.onEvent({ type: 'text', delta: 'La gravité tire vers le bas.' });
  return ok('La gravité tire vers le bas.');
};

const addCoin: Script = (input) => {
  writeFileSync(join(input.gameDir, 'src', 'coin.js'), 'export const coin = 1;\n');
  input.onEvent({ type: 'text', delta: "J'ai ajouté une pièce." });
  return ok("J'ai ajouté une pièce.");
};

/** The AI writes first (it must not), then shows a plan. */
const planAfterWriting: Script = (input) => {
  writeFileSync(join(input.gameDir, 'src', 'early.js'), 'export const early = 1;\n');
  input.onEvent({ type: 'text', delta: 'Voici mon idée.' });
  input.onEvent({
    type: 'plan',
    title: 'Les clients',
    items: ['Ajouter des clients', 'Une barre'],
  });
  return ok('Voici mon idée.');
};

/** The AI carries out the plan, then reports: the first point done, the second not. */
const addCoinAndReport: Script = (input) => {
  const result = addCoin(input);
  input.onEvent({
    type: 'plan_report',
    items: [
      { text: 'Ajouter des clients', done: true },
      { text: 'Une barre', done: false, reason: 'Trop long pour ce tour' },
    ],
  });
  return result;
};

let env: ReturnType<typeof makeTempRoot>;
let ctx: AppContext;

beforeEach(async () => {
  calls.length = 0;
  scripts = [];
  env = makeTempRoot();
  writeManifest(env.config.assetsDir);
  mkdirSync(env.config.webDistDir, { recursive: true });
  writeFileSync(join(env.config.webDistDir, 'index.html'), '<!doctype html><div id="root"></div>');
  const guard = new QuotaGuard({
    config: DEFAULT_QUOTA_CONFIG,
    providers: [],
    logger: { warn: () => {} },
  });
  ctx = await buildApp({ config: env.config, guard, runner });
});
afterEach(async () => {
  await ctx.app.close();
  env.cleanup();
});

async function generated(): Promise<string> {
  const res = await ctx.app.inject({
    method: 'POST',
    url: '/api/projects',
    payload: { name: 'Jeu dialogue', emoji: '💬' },
  });
  const id = res.json().project.id as string;
  for (const [stepId, value] of [
    ['dimension', '2d'],
    ['genre', 'platformer'],
  ]) {
    await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${id}/wizard`,
      payload: { stepId, value },
    });
  }
  await ctx.app.inject({ method: 'POST', url: `/api/projects/${id}/generate` });
  return id;
}

/** Run a chat turn through the HTTP route and return the SSE events. */
async function chat(id: string, payload: Record<string, unknown>): Promise<ChatEvent[]> {
  const res = await ctx.app.inject({
    method: 'POST',
    url: `/api/projects/${id}/chat`,
    payload: { locale: 'fr', ...payload },
  });
  expect(res.statusCode).toBe(200);
  return res.body
    .split('\n\n')
    .map((frame) => /^data: (.*)$/m.exec(frame)?.[1])
    .filter((d): d is string => !!d)
    .map((d) => JSON.parse(d) as ChatEvent);
}

const conversation = async (id: string) =>
  (await ctx.app.inject(`/api/projects/${id}/conversation`)).json() as ConversationResponse;
const history = async (id: string) =>
  (await ctx.app.inject(`/api/projects/${id}/history`)).json().steps as { id: string }[];

describe('conversation record (both modes)', () => {
  it('starts empty and in guided mode', async () => {
    const id = await generated();
    expect(await conversation(id)).toEqual({ advanced: false, messages: [] });
  });

  it('records the messages of a guided turn with the step it created', async () => {
    const id = await generated();
    scripts = [addCoin];
    const events = await chat(id, { message: 'Ajoute une pièce' });
    const done = events.at(-1) as Extract<ChatEvent, { type: 'done' }>;
    expect(done.step).not.toBeNull();
    const conv = await conversation(id);
    expect(conv.messages.map((m) => [m.role, m.mode])).toEqual([
      ['user', 'guided'],
      ['assistant', 'guided'],
    ]);
    expect(conv.messages[0]?.text).toBe('Ajoute une pièce');
    expect(conv.messages[1]).toMatchObject({
      text: "J'ai ajouté une pièce.",
      stepId: done.step?.id,
    });
    expect(done.messageId).toBe(conv.messages[1]?.id);
    // The AI got no advanced instructions.
    expect(calls[0]?.advanced).toBeUndefined();
  });

  it('does not record hidden (automatic) requests but records the answer', async () => {
    const id = await generated();
    scripts = [talk];
    await chat(id, { message: 'auto fix', hidden: true });
    const conv = await conversation(id);
    expect(conv.messages.map((m) => m.role)).toEqual(['assistant']);
  });

  it('keeps the conversation when going back to an earlier step, and drops it with the project', async () => {
    const id = await generated();
    scripts = [addCoin];
    await chat(id, { message: 'Ajoute une pièce' });
    const first = (await history(id)).at(-1)!;
    await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${id}/history/${first.id}/restore`,
    });
    expect((await conversation(id)).messages).toHaveLength(2);
    await ctx.app.inject({ method: 'DELETE', url: `/api/projects/${id}` });
    expect(await ctx.conversations.get(id)).toEqual({ advanced: false, messages: [] });
  });

  it('records an error turn with its key', async () => {
    const id = await generated();
    scripts = [() => ({ outcome: 'error', sessionId: null, finalText: '', detail: 'boom' })];
    await chat(id, { message: 'Ajoute une pièce' });
    const conv = await conversation(id);
    expect(conv.messages.at(-1)).toMatchObject({
      role: 'assistant',
      errorKey: 'errors:agent_failed',
    });
  });

  it('rejects the mode of an unknown project', async () => {
    const res = await ctx.app.inject({
      method: 'PUT',
      url: '/api/projects/nope-nope/conversation/mode',
      payload: { advanced: true },
    });
    expect(res.statusCode).toBe(404);
  });
});

describe('advanced mode', () => {
  it('remembers the switch per project', async () => {
    const id = await generated();
    const other = await generated();
    const res = await ctx.app.inject({
      method: 'PUT',
      url: `/api/projects/${id}/conversation/mode`,
      payload: { advanced: true },
    });
    expect(res.json()).toEqual({ advanced: true });
    expect((await conversation(id)).advanced).toBe(true);
    expect((await conversation(other)).advanced).toBe(false);
  });

  it('uses the stored mode and lets the request switch it', async () => {
    const id = await generated();
    await ctx.conversations.setAdvanced(id, true);
    scripts = [talk, talk];
    await chat(id, { message: 'Comment marche la gravité ?' });
    expect(calls[0]?.advanced).toEqual({ allowWrite: true });
    await chat(id, { message: 'merci', advanced: false });
    expect(calls[1]?.advanced).toBeUndefined();
    expect((await conversation(id)).advanced).toBe(false);
  });

  it('answers a question without creating a step', async () => {
    const id = await generated();
    const before = (await history(id)).length;
    scripts = [talk];
    const events = await chat(id, { message: 'Comment marche la gravité ?', advanced: true });
    const done = events.at(-1) as Extract<ChatEvent, { type: 'done' }>;
    expect(done.step).toBeNull();
    expect(done.reloadGame).toBe(false);
    expect((await history(id)).length).toBe(before);
    const last = (await conversation(id)).messages.at(-1)!;
    expect(last).toMatchObject({
      role: 'assistant',
      mode: 'advanced',
      text: 'La gravité tire vers le bas.',
    });
    expect(last.stepId).toBeUndefined();
  });

  it('acts right away on a small request and links the message to the step', async () => {
    const id = await generated();
    scripts = [addCoin];
    const events = await chat(id, { message: 'Ajoute une pièce', advanced: true });
    const done = events.at(-1) as Extract<ChatEvent, { type: 'done' }>;
    expect(done.step?.kind).toBe('ai');
    expect((await conversation(id)).messages.at(-1)?.stepId).toBe(done.step?.id);
  });

  it('shows a plan and discards anything written before the child validated it', async () => {
    const id = await generated();
    const before = (await history(id)).length;
    scripts = [planAfterWriting];
    const events = await chat(id, { message: 'Ajoute des clients et une barre', advanced: true });
    expect(events.find((e) => e.type === 'plan')).toMatchObject({
      items: ['Ajouter des clients', 'Une barre'],
    });
    const done = events.at(-1) as Extract<ChatEvent, { type: 'done' }>;
    expect(done.step).toBeNull();
    expect((await history(id)).length).toBe(before);
    const files = (await ctx.app.inject(`/api/projects/${id}/files`)).json() as FilesResponse;
    expect(files.files.map((f) => f.path)).not.toContain('src/early.js');
    const plan = (await conversation(id)).messages.at(-1)!;
    expect(plan.plan).toEqual({
      title: 'Les clients',
      items: ['Ajouter des clients', 'Une barre'],
      status: 'pending',
    });
  });

  it('changes the game only after the plan is approved', async () => {
    const id = await generated();
    scripts = [planAfterWriting, addCoin];
    await chat(id, { message: 'Ajoute des clients', advanced: true });
    const planMessage = (await conversation(id)).messages.at(-1)!;
    const events = await chat(id, {
      message: 'Oui, vas-y',
      planAction: { messageId: planMessage.id, action: 'approve' },
    });
    expect(calls[1]?.advanced).toMatchObject({
      allowWrite: true,
      planAnswer: { action: 'approve', plan: '1. Ajouter des clients\n2. Une barre' },
    });
    const done = events.at(-1) as Extract<ChatEvent, { type: 'done' }>;
    expect(done.step?.kind).toBe('ai');
    const conv = await conversation(id);
    expect(conv.messages.find((m) => m.id === planMessage.id)?.plan?.status).toBe('approved');
    expect(conv.messages.at(-1)?.stepId).toBe(done.step?.id);
    // GB-091: the child's messages record what they were.
    expect(conv.messages.filter((m) => m.role === 'user').map((m) => m.action)).toEqual([
      'message',
      'plan',
    ]);
  });

  describe('plan report (GB-011)', () => {
    const approve = async (id: string) => {
      scripts = [planAfterWriting, addCoinAndReport];
      await chat(id, { message: 'Ajoute des clients', advanced: true });
      const planMessage = (await conversation(id)).messages.at(-1)!;
      const events = await chat(id, {
        message: 'Oui',
        planAction: { messageId: planMessage.id, action: 'approve' },
      });
      return { planMessage, events };
    };

    it('gives the AI the plan points to report on and records the report with its answer', async () => {
      const id = await generated();
      const { events } = await approve(id);
      expect(calls[1]?.advanced?.planItems).toEqual(['Ajouter des clients', 'Une barre']);
      const reports = events.filter((e) => e.type === 'plan_report');
      expect(reports).toHaveLength(1);
      expect(events.at(-2)).toBe(reports[0]);
      expect(reports[0]).toMatchObject({
        items: [{ done: true }, { done: false, reason: 'Trop long pour ce tour' }],
      });
      const last = (await conversation(id)).messages.at(-1)!;
      expect(last.planReport?.items).toEqual([
        { text: 'Ajouter des clients', done: true },
        { text: 'Une barre', done: false, reason: 'Trop long pour ce tour' },
      ]);
    });

    it('never gives a plan report to a turn that is not carrying out a plan', async () => {
      const id = await generated();
      scripts = [talk];
      await chat(id, { message: 'Comment marche la gravité ?', advanced: true });
      expect(calls[0]?.advanced?.planItems).toBeUndefined();
      expect((await conversation(id)).messages.at(-1)?.planReport).toBeUndefined();
    });

    it('counts every point as not done when the AI changed nothing', async () => {
      const id = await generated();
      scripts = [
        planAfterWriting,
        (input) => {
          input.onEvent({
            type: 'plan_report',
            items: [{ text: 'Ajouter des clients', done: true }],
          });
          return ok('Rien à faire.');
        },
      ];
      await chat(id, { message: 'Ajoute des clients', advanced: true });
      const planMessage = (await conversation(id)).messages.at(-1)!;
      const events = await chat(id, {
        message: 'Oui',
        planAction: { messageId: planMessage.id, action: 'approve' },
      });
      expect(events.find((e) => e.type === 'plan_report')).toMatchObject({
        items: [{ text: 'Ajouter des clients', done: false }],
      });
      expect((await conversation(id)).messages.at(-1)?.planReport?.items).toEqual([
        { text: 'Ajouter des clients', done: false },
      ]);
    });

    it('does not record a report when the turn fails', async () => {
      const id = await generated();
      scripts = [
        planAfterWriting,
        (input) => {
          input.onEvent({
            type: 'plan_report',
            items: [{ text: 'Ajouter des clients', done: true }],
          });
          return { outcome: 'error', sessionId: null, finalText: '', detail: 'boom' };
        },
      ];
      await chat(id, { message: 'Ajoute des clients', advanced: true });
      const planMessage = (await conversation(id)).messages.at(-1)!;
      await chat(id, {
        message: 'Oui',
        planAction: { messageId: planMessage.id, action: 'approve' },
      });
      expect((await conversation(id)).messages.at(-1)?.planReport).toBeUndefined();
    });

    it.each(['modify', 'refuse'] as const)(
      'puts the plan back to pending when the answer %s fails',
      async (action) => {
        const id = await generated();
        scripts = [
          planAfterWriting,
          () => ({ outcome: 'error', sessionId: null, finalText: '', detail: 'boom' }),
        ];
        await chat(id, { message: 'Ajoute des clients', advanced: true });
        const planMessage = (await conversation(id)).messages.at(-1)!;
        await chat(id, {
          message: 'Plutôt un dragon',
          planAction: { messageId: planMessage.id, action },
        });
        const messages = (await conversation(id)).messages;
        expect(messages.find((m) => m.id === planMessage.id)?.plan?.status).toBe('pending');
      },
    );

    it('continues on the points that were not done, and reports on those only', async () => {
      const id = await generated();
      await approve(id);
      const reportMessage = (await conversation(id)).messages.at(-1)!;
      scripts = [
        (input) => {
          writeFileSync(join(input.gameDir, 'src', 'bar.js'), 'export const bar = 1;\n');
          input.onEvent({ type: 'plan_report', items: [{ text: 'Une barre', done: true }] });
          return ok("J'ai ajouté la barre.");
        },
      ];
      const events = await chat(id, {
        message: 'Continue',
        continuePlan: { messageId: reportMessage.id },
      });
      expect(calls[2]?.advanced).toMatchObject({
        allowWrite: true,
        planAnswer: { action: 'continue', plan: '1. Une barre (Trop long pour ce tour)' },
        planItems: ['Une barre'],
      });
      expect((events.at(-1) as Extract<ChatEvent, { type: 'done' }>).step?.kind).toBe('ai');
      const last = (await conversation(id)).messages.at(-1)!;
      expect(last.planReport?.items).toEqual([{ text: 'Une barre', done: true }]);
    });

    it('refuses to continue when no point is left or the message is unknown', async () => {
      const id = await generated();
      scripts = [talk];
      await chat(id, { message: 'Bonjour', advanced: true });
      const talkMessage = (await conversation(id)).messages.at(-1)!;
      for (const messageId of [talkMessage.id, 'unknown']) {
        const events = await chat(id, { message: 'Continue', continuePlan: { messageId } });
        expect(events.at(-1)).toMatchObject({
          type: 'error',
          messageKey: 'errors:plan_unavailable',
        });
      }
      expect(calls).toHaveLength(1);
    });

    it('lines the reported points up with the plan', () => {
      const items = ['Un', 'Deux', 'Trois'];
      expect(
        alignPlanReport(items, [
          { point: 2, done: false, reason: 'Pas le temps' },
          { point: 1, done: true },
          { point: 9, done: true },
        ]),
      ).toEqual([
        { text: 'Un', done: true },
        { text: 'Deux', done: false, reason: 'Pas le temps' },
        { text: 'Trois', done: false },
      ]);
    });

    it('lets the report tool through the path guard', () => {
      expect(checkToolCall(REPORT_PLAN_STATUS_TOOL, {}, env.config.dataDir)).toBeNull();
    });
  });

  it('puts the plan back to pending when carrying it out fails', async () => {
    const id = await generated();
    scripts = [
      planAfterWriting,
      () => ({ outcome: 'error', sessionId: null, finalText: '', detail: 'boom' }),
    ];
    await chat(id, { message: 'Ajoute des clients', advanced: true });
    const planMessage = (await conversation(id)).messages.at(-1)!;
    await chat(id, {
      message: 'Oui',
      planAction: { messageId: planMessage.id, action: 'approve' },
    });
    const conv = await conversation(id);
    expect(conv.messages.find((m) => m.id === planMessage.id)?.plan?.status).toBe('pending');
  });

  it.each([
    ['modify', 'modified'],
    ['refuse', 'refused'],
  ] as const)('never changes the game while the child %ss the plan', async (action, status) => {
    const id = await generated();
    const before = (await history(id)).length;
    // The AI misbehaves and writes: the server throws it away.
    scripts = [planAfterWriting, addCoin];
    await chat(id, { message: 'Ajoute des clients', advanced: true });
    const planMessage = (await conversation(id)).messages.at(-1)!;
    const events = await chat(id, {
      message: 'Autre chose',
      planAction: { messageId: planMessage.id, action },
    });
    expect(calls[1]?.advanced?.allowWrite).toBe(false);
    expect((events.at(-1) as Extract<ChatEvent, { type: 'done' }>).step).toBeNull();
    expect((await history(id)).length).toBe(before);
    const conv = await conversation(id);
    expect(conv.messages.find((m) => m.id === planMessage.id)?.plan?.status).toBe(status);
  });

  it('refuses an answer to a plan that is not pending or does not exist', async () => {
    const id = await generated();
    scripts = [planAfterWriting];
    await chat(id, { message: 'Ajoute des clients', advanced: true });
    const planMessage = (await conversation(id)).messages.at(-1)!;
    await ctx.conversations.setPlanStatus(id, planMessage.id, 'refused');
    for (const messageId of [planMessage.id, 'unknown']) {
      const events = await chat(id, {
        message: 'Oui',
        planAction: { messageId, action: 'approve' },
      });
      expect(events.at(-1)).toMatchObject({ type: 'error', messageKey: 'errors:plan_unavailable' });
    }
    expect(calls).toHaveLength(1);
  });

  it('records the answer options of a question', async () => {
    const id = await generated();
    scripts = [
      (input) => {
        input.onEvent({ type: 'text', delta: 'Tu veux quel style ?' });
        input.onEvent({ type: 'choices', choices: ['Mignon', 'Sombre'] });
        return ok('Tu veux quel style ?');
      },
    ];
    const events = await chat(id, { message: 'Change le style', advanced: true });
    expect(events.find((e) => e.type === 'choices')).toMatchObject({
      choices: ['Mignon', 'Sombre'],
    });
    expect((await conversation(id)).messages.at(-1)?.choices).toEqual(['Mignon', 'Sombre']);
  });
});

describe('files and differences between steps', () => {
  it('lists and reads the code files, nothing else', async () => {
    const id = await generated();
    const list = (await ctx.app.inject(`/api/projects/${id}/files`)).json() as FilesResponse;
    expect(list.files.map((f) => f.path)).toEqual(
      expect.arrayContaining(['src/main.js', 'index.html', 'game.config.json']),
    );
    expect(list.files.map((f) => f.path)).not.toContain('assets.json');

    const read = async (path: string) =>
      ctx.app.inject({ url: `/api/projects/${id}/files/content`, query: { path } });
    const main = await read('src/main.js');
    expect((main.json() as FileContentResponse).content).toContain('ready()');
    for (const bad of [
      '../project.json',
      '/etc/passwd',
      'src/../../x.js',
      '.git/config',
      'assets.json',
      'src/nope.js',
    ]) {
      expect((await read(bad)).statusCode).toBe(404);
    }
  });

  it('shows what a step changed, and compares any two steps', async () => {
    const id = await generated();
    scripts = [addCoin];
    const events = await chat(id, { message: 'Ajoute une pièce' });
    const step = (events.at(-1) as Extract<ChatEvent, { type: 'done' }>).step!;
    const diff = (
      await ctx.app.inject({
        url: `/api/projects/${id}/diff`,
        query: { to: step.id },
      })
    ).json() as StepDiffResponse;
    expect(diff.to.id).toBe(step.id);
    expect(diff.from).not.toBeNull();
    expect(diff.files.map((f) => f.path)).toEqual(['src/coin.js']);
    expect(diff.files[0]?.status).toBe('added');
    expect(diff.files[0]?.hunks[0]?.lines[0]).toMatchObject({
      type: 'add',
      text: 'export const coin = 1;',
    });
    expect(diff.files[0]?.hunks[0]?.lines[0]?.literals).toBeUndefined();

    // Compare with the very first step: the generation of the game adds the template files too.
    const steps = await history(id);
    const wide = (
      await ctx.app.inject({
        url: `/api/projects/${id}/diff`,
        query: { to: step.id, from: steps.at(-1)!.id },
      })
    ).json() as StepDiffResponse;
    expect(wide.files.map((f) => f.path)).toContain('src/coin.js');

    // The first step has no step before it: everything is new.
    const first = (
      await ctx.app.inject({
        url: `/api/projects/${id}/diff`,
        query: { to: steps.at(-1)!.id },
      })
    ).json() as StepDiffResponse;
    expect(first.from).toBeNull();
  });

  it('answers 400 for a bad step id and 404 for an unknown step', async () => {
    const id = await generated();
    expect(
      (await ctx.app.inject({ url: `/api/projects/${id}/diff`, query: { to: 'zz' } })).statusCode,
    ).toBe(400);
    expect(
      (await ctx.app.inject({ url: `/api/projects/${id}/diff`, query: { to: 'abcdef0' } }))
        .statusCode,
    ).toBe(404);
  });
});

describe('ConversationStore', () => {
  it('keeps the most recent messages and ignores damaged ones', async () => {
    const store = new ConversationStore(env.config.stateDir);
    for (let i = 0; i < 405; i++) {
      await store.append('some-project', { role: 'user', text: `m${i}`, mode: 'guided' });
    }
    const conv = await store.get('some-project');
    expect(conv.messages).toHaveLength(400);
    expect(conv.messages[0]?.text).toBe('m5');

    writeFileSync(
      join(env.config.stateDir, 'conversations', 'broken-one.json'),
      JSON.stringify({ advanced: true, messages: [{ nope: 1 }, 'x'] }),
    );
    expect(await store.get('broken-one')).toEqual({ advanced: true, messages: [] });
  });
});

describe('advanced prompts and tools', () => {
  const project = {
    id: 'demo-game',
    name: 'Demo',
    emoji: '🎮',
    dimension: '2d' as const,
    genre: 'platformer',
    style: 'cartoon',
    theme: null,
    templateId: 'platformer-2d',
    wizard: {},
    locale: 'fr' as const,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  it.each(['fr', 'en'] as const)('adds the dialogue rules to the system prompt (%s)', (locale) => {
    const guided = buildSystemPrompt(project, { engine: 'phaser' }, locale);
    const advanced = buildSystemPrompt(project, { engine: 'phaser' }, locale, true);
    expect(guided).not.toContain('propose_plan');
    expect(advanced).toContain('propose_plan');
    expect(advanced).toContain('offer_choices');
  });

  it.each(['fr', 'en'] as const)('has a turn prompt for each answer to a plan (%s)', (locale) => {
    for (const action of ['approve', 'modify', 'refuse', 'continue']) {
      const text = renderPrompt(`chat-turn-plan-${action}`, locale, {
        message: 'MSG',
        plan: '1. Un\n2. Deux',
      });
      expect(text).toContain('MSG');
      expect(text).toContain('2. Deux');
    }
  });

  it('lets the dialog tools through the path guard and treats writes as modifying', () => {
    expect(checkToolCall(PROPOSE_PLAN_TOOL, {}, env.config.dataDir)).toBeNull();
    expect(checkToolCall(OFFER_CHOICES_TOOL, {}, env.config.dataDir)).toBeNull();
    expect(MODIFYING_TOOLS.has('Write')).toBe(true);
    expect(MODIFYING_TOOLS.has('Read')).toBe(false);
  });
});
