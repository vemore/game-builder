import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_QUOTA_CONFIG, QuotaGuard } from '@game-builder/quota';
import type { ChatEvent, Project, Step } from '@game-builder/shared';
import { buildApp, type AppContext } from '../src/app';
import type {
  AgentCompletionInput,
  AgentCompletionResult,
  AgentRunner,
  AgentTurnInput,
  AgentTurnResult,
} from '../src/agent/types';
import { parseQuestions, parseRules } from '../src/idea/idea-service';
import { makeTempRoot, writeManifest } from './helpers';

/** Scripted fake of the AI (no real Claude call): idea calls and generation turns. */
const completions: AgentCompletionInput[] = [];
const turns: AgentTurnInput[] = [];
let answers: (() => AgentCompletionResult)[] = [];
let scripts: ((input: AgentTurnInput) => AgentTurnResult)[] = [];

const runner: AgentRunner = {
  async complete(input) {
    completions.push(input);
    const next = answers.shift();
    if (!next) throw new Error('no completion left');
    return next();
  },
  async run(input) {
    turns.push(input);
    const next = scripts.shift();
    if (!next) throw new Error('no script left');
    return next(input);
  },
};

const json = (value: unknown) => (): AgentCompletionResult => ({
  outcome: 'success',
  text: `Voici :\n\`\`\`json\n${JSON.stringify(value)}\n\`\`\``,
});

const QUESTIONS = {
  questions: [
    { text: 'Comment on gagne ?', choices: ['Servir 20 clients', 'Gagner 100 pièces'] },
    { text: "Qu'est-ce qui est difficile ?", choices: ['Les clients partent', 'Ça brûle'] },
  ],
};
const RULES = {
  rules: [
    { label: "Les clients s'impatientent", explain: 'Ils partent si tu es lent.', emoji: '⏳' },
    { label: 'Crêpes brûlées', explain: 'Retourne-les à temps.', emoji: '🔥' },
    { label: 'Pourboires', explain: 'Un client content donne une pièce.', emoji: '🪙' },
  ],
};

/** The AI builds a real game on the base: new page, chosen technology, its own settings. */
const build = (input: AgentTurnInput): AgentTurnResult => {
  const dir = input.gameDir;
  writeFileSync(
    join(dir, 'index.html'),
    '<!doctype html><html><head><meta charset="utf-8"><script src="/vendor/phaser.js"></script></head>' +
      '<body><script type="module" src="./src/main.js"></script></body></html>\n',
  );
  writeFileSync(
    join(dir, 'src', 'main.js'),
    "import { ready } from '/vendor/gb-bridge.js';\nready();\n",
  );
  writeFileSync(
    join(dir, 'game-info.json'),
    JSON.stringify({
      schemaVersion: 1,
      engine: 'phaser',
      why: { fr: 'Phaser gère les objets qui bougent.', en: 'Phaser handles moving objects.' },
    }),
  );
  input.onEvent({ type: 'status', phase: 'writing' });
  const text = "J'ai construit ta crêperie. 💡 J'ai choisi Phaser.";
  input.onEvent({ type: 'text', delta: text });
  return { outcome: 'success', sessionId: 'sess-build', finalText: text };
};

let env: ReturnType<typeof makeTempRoot>;
let ctx: AppContext;
let guard: QuotaGuard;

beforeEach(async () => {
  completions.length = 0;
  turns.length = 0;
  answers = [];
  scripts = [];
  env = makeTempRoot();
  // The real neutral base of the repository.
  cpSync(resolve(__dirname, '../../../templates/_base'), join(env.root, 'templates', '_base'), {
    recursive: true,
  });
  writeManifest(env.config.assetsDir);
  mkdirSync(env.config.webDistDir, { recursive: true });
  writeFileSync(join(env.config.webDistDir, 'index.html'), '<!doctype html><div id="root"></div>');
  guard = new QuotaGuard({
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

const post = (url: string, payload?: unknown) =>
  ctx.app.inject({ method: 'POST', url, payload: payload as Record<string, unknown> | undefined });

async function answer(id: string, payload: Record<string, unknown>): Promise<Project> {
  const res = await post(`/api/projects/${id}/wizard`, payload);
  expect(res.statusCode, res.body).toBe(200);
  return res.json().project as Project;
}

async function chat(id: string, payload: Record<string, unknown>): Promise<ChatEvent[]> {
  const res = await post(`/api/projects/${id}/chat`, { locale: 'fr', ...payload });
  expect(res.statusCode).toBe(200);
  return res.body
    .split('\n\n')
    .map((frame) => /^data: (.*)$/m.exec(frame)?.[1])
    .filter((d): d is string => !!d)
    .map((d) => JSON.parse(d) as ChatEvent);
}

/** Project with a custom idea, questions answered, style and hero chosen. */
async function ideaProject(): Promise<string> {
  const res = await post('/api/projects', { name: 'Crêperie', emoji: '🥞' });
  const id = res.json().project.id as string;
  await answer(id, { stepId: 'dimension', value: '2d' });
  const p = await answer(id, {
    stepId: 'genre',
    value: 'custom',
    customText: 'Un jeu de cuisine où je sers des crêpes aux clients avant qu’ils partent',
  });
  expect(p.templateId).toBe('_base');
  answers = [json(QUESTIONS)];
  const q = await post(`/api/projects/${id}/idea/questions`, { locale: 'fr' });
  expect(q.statusCode, q.body).toBe(200);
  await answer(id, {
    stepId: 'idea',
    value: 'answered',
    ideaAnswers: [
      { question: 'Comment on gagne ?', answer: 'Servir 20 clients' },
      { question: "Qu'est-ce qui est difficile ?", answer: 'Les clients partent' },
    ],
  });
  await answer(id, { stepId: 'style', value: 'cartoon' });
  const slot = await ctx.app.inject({
    method: 'PUT',
    url: `/api/projects/${id}/slots/hero`,
    payload: { assetId: 'kenney-test/knight' },
  });
  expect(slot.statusCode, slot.body).toBe(200);
  answers = [json(RULES)];
  const r = await post(`/api/projects/${id}/idea/rules`, { locale: 'fr' });
  expect(r.statusCode, r.body).toBe(200);
  await answer(id, { stepId: 'rules', value: 'r1,r3' });
  return id;
}

describe('"Autre idée": questions, custom rules, generation from scratch (GB-003)', () => {
  it('asks questions about the idea once and keeps them', async () => {
    const res = await post('/api/projects', { name: 'Chat volant', emoji: '🐱' });
    const id = res.json().project.id as string;
    await answer(id, { stepId: 'dimension', value: '2d' });
    await answer(id, { stepId: 'genre', value: 'custom', customText: 'Un chat qui vole' });
    answers = [json(QUESTIONS)];
    const first = await post(`/api/projects/${id}/idea/questions`, { locale: 'fr' });
    expect(first.json().questions.map((q: { id: string }) => q.id)).toEqual(['q1', 'q2']);
    expect(completions[0]?.prompt).toContain('Un chat qui vole');
    // Second call: no AI call (cached).
    const again = await post(`/api/projects/${id}/idea/questions`, { locale: 'fr' });
    expect(again.json().questions).toHaveLength(2);
    expect(completions).toHaveLength(1);
    // A new idea drops the questions.
    const p = await answer(id, { stepId: 'genre', value: 'custom', customText: 'Un quiz' });
    expect(p.wizard['idea.questions']).toBeUndefined();
  });

  it('refuses the idea step without answers and the generic rules for a custom idea', async () => {
    const id = await ideaProject();
    const noAnswers = await post(`/api/projects/${id}/wizard`, {
      stepId: 'idea',
      value: 'answered',
    });
    expect(noAnswers.statusCode).toBe(400);
    const generic = await post(`/api/projects/${id}/wizard`, { stepId: 'rules', value: 'enemies' });
    expect(generic.statusCode).toBe(400);
  });

  it('tells the child to wait while the quota guard pauses the AI (no breakout fallback)', async () => {
    const res = await post('/api/projects', { name: 'Quiz', emoji: '❓' });
    const id = res.json().project.id as string;
    await answer(id, { stepId: 'dimension', value: '2d' });
    await answer(id, { stepId: 'genre', value: 'custom', customText: 'Un jeu de quiz' });
    guard.reportRateLimitError(`usage limit reached|${Math.floor(Date.now() / 1000) + 3600}`);
    const paused = await post(`/api/projects/${id}/idea/questions`, { locale: 'fr' });
    expect(paused.statusCode).toBe(503);
    expect(paused.json().error.code).toBe('quota_paused');
    expect(completions).toHaveLength(0);
  });

  it('copies the neutral base, then builds the game with the AI on a fresh session', async () => {
    const id = await ideaProject();
    const gen = await post(`/api/projects/${id}/generate`);
    expect(gen.statusCode, gen.body).toBe(200);
    const generated = gen.json() as { project: Project; config: { params: unknown[] } };
    expect(generated.project.build).toEqual({ status: 'pending' });
    expect(generated.config.params.length).toBeGreaterThan(0);
    const gameDir = join(env.config.projectsDir, id, 'game');
    // Never a breakout: the base, with the hero in its own "hero" slot.
    expect(existsSync(join(gameDir, 'src', 'bricks.js'))).toBe(false);
    expect(readFileSync(join(gameDir, 'index.html'), 'utf8')).toContain('gb-base');
    const slots = JSON.parse(readFileSync(join(gameDir, 'assets.json'), 'utf8'));
    expect(slots.slots.hero.assetId).toBe('kenney-test/knight');

    scripts = [build];
    const events = await chat(id, { message: 'Construis mon jeu', generate: true, advanced: true });
    const done = events.at(-1) as Extract<ChatEvent, { type: 'done' }>;
    expect(done.type).toBe('done');
    expect(done.step?.title.text).toBe("J'ai construit ta crêperie.");
    expect(done.reloadGame).toBe(true);

    const input = turns[0]!;
    expect(input.resumeSessionId).toBeNull();
    expect(input.advanced).toBeUndefined();
    const brief = input.generate!.brief;
    expect(brief.idea).toContain('crêpes');
    expect(brief.answers).toContain('Servir 20 clients');
    expect(brief.rules).toContain("Les clients s'impatientent");
    expect(brief.rules).toContain('Pourboires');
    expect(brief.rules).not.toContain('Crêpes brûlées');
    expect(brief.style).toBe('Cartoon');
    expect(brief.hero).toContain('/assets/kenney-test/knight.png');

    const project = (await ctx.app.inject(`/api/projects/${id}`)).json().project as Project;
    expect(project.build).toEqual({
      status: 'built',
      engine: 'phaser',
      why: { fr: 'Phaser gère les objets qui bougent.', en: 'Phaser handles moving objects.' },
    });

    // Every step of the timeline has a real title.
    const steps = (await ctx.app.inject(`/api/projects/${id}/history`)).json().steps as Step[];
    for (const step of steps) {
      expect(step.title.text.trim()).not.toBe('');
      expect(step.title.text).not.toMatch(/: [-–]$/);
    }
    const titles = steps.map((s) => s.title.text);
    expect(titles).toContain("J'ai choisi : Les clients s'impatientent, Pourboires");
    expect(titles).toContain("J'ai répondu aux questions sur mon idée");
    expect(titles.some((t) => t.startsWith('Mon idée : Un jeu de cuisine'))).toBe(true);

    // Built: a second generation is refused.
    const again = await chat(id, { message: 'Construis mon jeu', generate: true });
    expect(again.at(-1)).toMatchObject({ type: 'error', messageKey: 'errors:build_unavailable' });
  });

  it('keeps the base and stays "pending" when the AI leaves the building site', async () => {
    const id = await ideaProject();
    await post(`/api/projects/${id}/generate`);
    // Still the base after the first run and after both repair runs (GB-085): the build is refused.
    const leave = (input: AgentTurnInput): AgentTurnResult => {
      writeFileSync(join(input.gameDir, 'src', 'extra.js'), 'export const x = 1;\n');
      return { outcome: 'success', sessionId: 's', finalText: 'Fini.' };
    };
    scripts = [leave, leave, leave];
    const events = await chat(id, { message: 'Construis mon jeu', generate: true });
    expect(events.at(-1)).toMatchObject({ type: 'error', messageKey: 'errors:game_invalid' });
    expect(turns.map((t) => t.resumeSessionId)).toEqual([null, 's', 's']);
    expect(turns[1]?.repair?.problems).toContain('gb-base marker');
    const project = (await ctx.app.inject(`/api/projects/${id}`)).json().project as Project;
    expect(project.build?.status).toBe('pending');
    expect(existsSync(join(env.config.projectsDir, id, 'game', 'src', 'extra.js'))).toBe(false);
  });
});

describe('GB-085: no repair of a generation without a session', () => {
  it('discards at once when the first run returned no session id', async () => {
    const id = await ideaProject();
    await post(`/api/projects/${id}/generate`);
    scripts = [
      (input) => {
        writeFileSync(join(input.gameDir, 'src', 'extra.js'), 'export const x = 1;\n');
        return { outcome: 'success', sessionId: null, finalText: 'Fini.' };
      },
    ];
    const events = await chat(id, { message: 'Construis mon jeu', generate: true });
    expect(events.at(-1)).toMatchObject({ type: 'error', messageKey: 'errors:game_invalid' });
    expect(turns).toHaveLength(1);
  });
});

describe('parsing the AI answers about an idea', () => {
  it('renumbers questions and drops unusable ones', () => {
    const qs = parseQuestions(
      JSON.stringify({
        questions: [
          { text: 'A ?', choices: ['x', 'y', 'x'] },
          { text: 'B ?', choices: ['only one'] },
          { text: 'C ?', choices: ['1', '2', '3', '4', '5'] },
          { text: 'D ?', choices: ['1', '2'] },
          { text: 'E ?', choices: ['1', '2'] },
        ],
      }),
    );
    expect(qs.map((q) => q.id)).toEqual(['q1', 'q2', 'q3']);
    expect(qs[0]?.choices).toEqual(['x', 'y']);
    expect(qs[1]?.choices).toHaveLength(4);
    expect(() => parseQuestions('pas de JSON')).toThrow();
  });

  it('numbers rules and gives a default emoji', () => {
    const rules = parseRules(
      JSON.stringify({
        rules: [
          { label: 'A', explain: 'a' },
          { label: 'B', explain: 'b', emoji: '🔥' },
          { label: 'C', explain: 'c', emoji: '🪙' },
        ],
      }),
    );
    expect(rules.map((r) => [r.id, r.emoji])).toEqual([
      ['r1', '⭐'],
      ['r2', '🔥'],
      ['r3', '🪙'],
    ]);
  });
});
