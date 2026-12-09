import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_QUOTA_CONFIG, QuotaGuard } from '@game-builder/quota';
import { AssetIndex } from '../src/assets/asset-index';
import { SessionStore } from '../src/agent/session-store';
import type { AgentRunner, AgentTurnInput, AgentTurnResult } from '../src/agent/types';
import { buildApp, type AppContext } from '../src/app';
import { ChatService } from '../src/chat/chat-service';
import { ConversationStore } from '../src/chat/conversation-store';
import { ProjectStore } from '../src/store/project-store';
import { TemplateRegistry } from '../src/templates/template-registry';
import { makeTempRoot, writeManifest } from './helpers';

/**
 * GB-098: a theme change made by the companion (the `set_theme` tool) goes through
 * `ProjectStore.applyThemeInTurn`, inside the turn's lock and without a commit of its own.
 */

let env: ReturnType<typeof makeTempRoot>;
let store: ProjectStore;
let projectId: string;

const guardOf = () =>
  new QuotaGuard({
    config: DEFAULT_QUOTA_CONFIG,
    providers: [],
    logger: { warn: () => {} },
  });

beforeEach(async () => {
  env = makeTempRoot();
  writeManifest(env.config.assetsDir);
  store = new ProjectStore({
    projectsDir: env.config.projectsDir,
    templates: new TemplateRegistry(env.config.templatesDir),
    assets: new AssetIndex(env.config.assetsDir),
  });
  const { project } = await store.create({ name: 'Theme turn', emoji: '🎨' });
  projectId = project.id;
  await store.answerWizard(projectId, { stepId: 'view', value: 'side' });
  await store.answerWizard(projectId, { stepId: 'genre', value: 'platformer' });
  await store.answerWizard(projectId, { stepId: 'style', value: 'pixel-art' });
  await store.generate(projectId);
});
afterEach(() => env.cleanup());

const request = { message: 'Change le thème', locale: 'fr' as const };

/** Runner that changes the theme like the set_theme tool does (inside the turn). */
function themeRunner(outcome: 'success' | 'error'): AgentRunner {
  return {
    async run(input: AgentTurnInput): Promise<AgentTurnResult> {
      await store.applyThemeInTurn(projectId, { themeId: 'invented', customText: 'Des nuages' });
      writeFileSync(join(input.gameDir, 'src', 'extra.js'), 'export const extra = 1;\n');
      return outcome === 'success'
        ? { outcome, sessionId: 's', finalText: 'Voilà le nouveau thème.' }
        : { outcome, sessionId: null, finalText: '', detail: 'boom' };
    },
  };
}

function makeChat(runner: AgentRunner) {
  return new ChatService({
    store,
    runner,
    guard: guardOf(),
    sessions: new SessionStore(env.config.stateDir),
    conversations: new ConversationStore(env.config.stateDir),
  });
}

async function untilEnded(chat: ChatService): Promise<void> {
  for (let i = 0; i < 300 && chat.turnInfo(projectId)?.state !== 'ended'; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

const projectJson = () =>
  JSON.parse(readFileSync(join(store.projectDir(projectId), 'project.json'), 'utf8')) as {
    theme: string | null;
    wizard: Record<string, string>;
  };

describe('a theme change inside a companion turn (GB-098)', () => {
  it('is committed in the same step as the rest of the turn', async () => {
    const before = (await store.history(projectId)).length;
    const chat = makeChat(themeRunner('success'));
    chat.start(projectId, request);
    await untilEnded(chat);
    const steps = await store.history(projectId);
    // One step for the whole turn, holding project.json and game/ together.
    expect(steps).toHaveLength(before + 1);
    expect(projectJson().theme).toBe('invented');
    expect(await store.hasChanges(projectId)).toBe(false);
    const diff = await store.stepDiff(projectId, steps[0]!.id);
    expect(JSON.stringify(diff)).toContain('extra.js');
  });

  it('is undone with the rest of a failed turn: project.json goes back to the last step', async () => {
    const chat = makeChat(themeRunner('error'));
    chat.start(projectId, request);
    await untilEnded(chat);
    expect(projectJson().theme).toBeNull();
    expect((await store.get(projectId)).theme).toBeNull();
    expect(await store.hasChanges(projectId)).toBe(false);
  });
});

describe('the wizard route during a turn (GB-098)', () => {
  let ctx: AppContext;
  let open!: () => void;
  const gate = new Promise<void>((resolve) => (open = resolve));
  const runner: AgentRunner = {
    async run(input) {
      await Promise.race([
        gate,
        new Promise<void>((resolve) =>
          input.signal.addEventListener('abort', () => resolve(), { once: true }),
        ),
      ]);
      return { outcome: 'aborted', sessionId: null, finalText: '' };
    },
  };
  beforeEach(async () => {
    ctx = await buildApp({ config: env.config, guard: guardOf(), runner });
  });
  afterEach(async () => {
    open();
    await ctx.app.close();
  });

  it('answers 409 busy: the panel cannot change the theme while the companion works', async () => {
    await ctx.app.ready();
    ctx.chat.start(projectId, request);
    for (let i = 0; i < 100 && ctx.chat.turnInfo(projectId)?.state !== 'running'; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${projectId}/wizard`,
      payload: { stepId: 'theme', value: 'invented' },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('busy');
  });
});
