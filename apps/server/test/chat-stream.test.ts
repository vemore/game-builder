import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_QUOTA_CONFIG, QuotaGuard } from '@game-builder/quota';
import type { ChatEvent, ChatTurnResponse } from '@game-builder/shared';
import type { AgentRunner } from '../src/agent/types';
import { buildApp, type AppContext } from '../src/app';
import { makeTempRoot, writeManifest } from './helpers';

/** Real socket + native fetch: `inject` cannot simulate a client that goes away. */
let env: ReturnType<typeof makeTempRoot>;
let ctx: AppContext;
let base: string;
let open: () => void;
let started: Promise<void>;
let markStarted: () => void;

const runner: AgentRunner = {
  async run(input) {
    input.onEvent({ type: 'tool', name: 'Read', phase: 'start', path: 'src/main.js' });
    input.onEvent({ type: 'text', delta: 'Je regarde. ' });
    markStarted();
    await new Promise<void>((resolve) => {
      gate.then(resolve);
      input.signal.addEventListener('abort', () => resolve(), { once: true });
    });
    if (input.signal.aborted) return { outcome: 'aborted', sessionId: null, finalText: '' };
    writeFileSync(join(input.gameDir, 'src', 'enemy.js'), 'export const enemy = true;\n');
    return { outcome: 'success', sessionId: 'abc', finalText: "J'ai ajouté un ennemi." };
  },
};
let gate: Promise<void>;

beforeEach(async () => {
  gate = new Promise<void>((resolve) => (open = resolve));
  started = new Promise<void>((resolve) => (markStarted = resolve));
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
  await ctx.app.listen({ port: 0, host: '127.0.0.1' });
  const address = ctx.app.server.address();
  base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});
afterEach(async () => {
  open();
  await ctx.app.close();
  env.cleanup();
});

async function api(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${base}${path}`, init);
}

async function createGenerated(): Promise<string> {
  const created = await api('/api/projects', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Jeu test', emoji: '🎮' }),
  });
  const id = ((await created.json()) as { project: { id: string } }).project.id;
  for (const [stepId, value] of [
    ['dimension', '2d'],
    ['genre', 'platformer'],
  ]) {
    await api(`/api/projects/${id}/wizard`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ stepId, value }),
    });
  }
  await api(`/api/projects/${id}/generate`, { method: 'POST' });
  return id;
}

/** Reads SSE frames from a response until `until` returns true (or the stream ends). */
async function readFrames(
  res: Response,
  until: (events: ChatEvent[]) => boolean = () => false,
): Promise<ChatEvent[]> {
  const events: ChatEvent[] = [];
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';
    for (const frame of frames) {
      const dataLine = frame.split('\n').find((l) => l.startsWith('data:'));
      if (dataLine) events.push(JSON.parse(dataLine.slice(5)) as ChatEvent);
    }
    if (until(events)) {
      await reader.cancel().catch(() => undefined);
      break;
    }
  }
  return events;
}

async function turnInfo(id: string): Promise<ChatTurnResponse> {
  return (await (await api(`/api/projects/${id}/chat/turn`)).json()) as ChatTurnResponse;
}

async function untilEnded(id: string): Promise<ChatTurnResponse> {
  for (let i = 0; i < 300; i++) {
    const info = await turnInfo(id);
    if (info.turn?.state === 'ended') return info;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('turn did not end');
}

const post = (id: string, message = 'Ajoute un ennemi') =>
  api(`/api/projects/${id}/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message, locale: 'fr' }),
  });

describe('detached chat turns over HTTP (GB-116)', () => {
  it('lets the turn finish when the POST client disconnects', async () => {
    const id = await createGenerated();
    const res = await post(id);
    const seen = await readFrames(res, (events) => events.some((e) => e.type === 'tool'));
    expect(seen[0]?.type).toBe('turn');
    // The connection is gone (reader cancelled); the turn must go on.
    await started;
    expect((await turnInfo(id)).turn?.state).toBe('running');
    open();
    const info = await untilEnded(id);
    expect(info.turn?.result).toMatchObject({ outcome: 'done', reloadGame: true });
    expect(info.turn?.result?.stepId).toBeTruthy();
    const history = (await (await api(`/api/projects/${id}/history`)).json()) as {
      steps: { kind: string }[];
    };
    expect(history.steps.some((s) => s.kind === 'ai')).toBe(true);
  });

  it('replays an ended turn through GET /chat/stream?turnId=', async () => {
    const id = await createGenerated();
    open();
    const frames = await readFrames(await post(id));
    const turn = frames[0] as Extract<ChatEvent, { type: 'turn' }>;
    const replay = await readFrames(
      await api(`/api/projects/${id}/chat/stream?turnId=${turn.turnId}`),
    );
    expect(replay[0]).toMatchObject({ type: 'turn', turnId: turn.turnId });
    expect(replay.at(-1)).toMatchObject({ type: 'done', reloadGame: true });
    expect(replay.map((e) => e.type)).toEqual(frames.map((e) => e.type));
  });

  it('streams live events to a client that attaches while the turn runs', async () => {
    const id = await createGenerated();
    const first = await post(id);
    await started;
    const attached = readFrames(await api(`/api/projects/${id}/chat/stream`));
    await new Promise((resolve) => setTimeout(resolve, 50));
    open();
    const events = await attached;
    expect(events.map((e) => e.type)).toContain('tool');
    expect(events.at(-1)?.type).toBe('done');
    await readFrames(first);
  });

  it('answers 404 turn_not_found for an unknown turn and null when nothing ran', async () => {
    const id = await createGenerated();
    expect((await turnInfo(id)).turn).toBeNull();
    const res = await api(
      `/api/projects/${id}/chat/stream?turnId=00000000-0000-4000-8000-000000000000`,
    );
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { messageKey: string } }).error.messageKey).toBe(
      'errors:turn_not_found',
    );
  });

  it('answers 409 busy to a second POST and lets Stop end the turn for everybody', async () => {
    const id = await createGenerated();
    const first = await post(id);
    await started;
    const second = await post(id, 'Encore');
    expect(second.status).toBe(409);
    const watcher = readFrames(await api(`/api/projects/${id}/chat/stream`));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect((await api(`/api/projects/${id}/chat/cancel`, { method: 'POST' })).status).toBe(204);
    const [a, b] = await Promise.all([readFrames(first), watcher]);
    expect(a.at(-1)).toMatchObject({ type: 'done', cancelled: true });
    expect(b.at(-1)).toMatchObject({ type: 'done', cancelled: true });
  });

  it('DELETE during a turn waits for it and leaves no conversation behind', async () => {
    const id = await createGenerated();
    const res = await post(id);
    await started;
    const deleted = await api(`/api/projects/${id}`, { method: 'DELETE' });
    expect(deleted.status).toBe(204);
    await readFrames(res);
    expect(existsSync(join(env.config.stateDir, 'conversations', `${id}.json`))).toBe(false);
    expect((await api(`/api/projects/${id}/chat/turn`)).status).toBe(404);
  });

  it('closing the server during a turn sends errors:server_restarted first', async () => {
    const id = await createGenerated();
    const res = await post(id);
    await started;
    const reading = readFrames(res);
    await ctx.app.close();
    const events = await reading;
    expect(events.at(-1)).toMatchObject({ type: 'error', messageKey: 'errors:server_restarted' });
  });
});
