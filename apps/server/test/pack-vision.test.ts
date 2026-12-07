import { existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { QuotaGuard } from '@game-builder/quota';
import { buildPackIndex, type PackEntry } from '@game-builder/shared';
import type { AgentCompletionInput, AgentCompletionResult, AgentRunner } from '../src/agent/types';
import { AssetIndex } from '../src/assets/asset-index';
import { PackIndexStore } from '../src/assets/pack-index';
import {
  PackVisionJob,
  buildVisionPrompt,
  parseVisionAnswer,
  type PackVisionOptions,
} from '../src/assets/pack-vision';
import { loadServerConfig } from '../src/config';
import { makePng, makeTempRoot } from './helpers';

const ANSWER = JSON.stringify({
  styles: ['pixel-art'],
  themes: ['space'],
  views: ['side'],
  contents: ['characters'],
  resolution: 'small',
  confidence: 0.9,
  notes: 'ships',
});

function pack(over: Partial<PackEntry> & { id: string }): PackEntry {
  return {
    name: `Pack ${over.id}`,
    author: 'Someone',
    page: 'https://opengameart.org/content/x',
    kind: 'sprite',
    entries: 2,
    checksum: `sum-${over.id}`,
    role: 'theme',
    dimension: '2d',
    styles: ['pixel-art'],
    themes: ['dungeon'],
    views: ['topdown'],
    resolution: 'small',
    contents: ['tiles'],
    usable: true,
    classification: { source: 'names', confidence: 0.85, uncertain: false, reasons: [] },
    compatible: [],
    ...over,
  };
}

class FakeGuard {
  go = true;
  resumeAt: Date | null = null;
  limited: unknown[] = [];
  ingested = 0;
  async check() {
    return {
      go: this.go,
      reason: this.go ? 'ok' : 'paused',
      resumeAt: this.resumeAt,
      blocks: [],
      unknown: false,
    };
  }
  ingestSdkMessage() {
    this.ingested++;
    return false;
  }
  reportRateLimitError(error: unknown) {
    this.limited.push(error);
    this.go = false;
    this.resumeAt = new Date(Date.now() + 3600_000);
  }
}

class FakeRunner implements AgentRunner {
  calls: AgentCompletionInput[] = [];
  answers: (string | AgentCompletionResult)[] = [];
  available = true;
  async run() {
    return { outcome: 'success' as const, sessionId: null, finalText: '' };
  }
  isAvailable() {
    return this.available;
  }
  async complete(input: AgentCompletionInput): Promise<AgentCompletionResult> {
    this.calls.push(input);
    const next = this.answers.shift() ?? ANSWER;
    return typeof next === 'string' ? { outcome: 'success', text: next } : next;
  }
}

describe('PackVisionJob', () => {
  let env: ReturnType<typeof makeTempRoot>;
  let guard: FakeGuard;
  let runner: FakeRunner;
  let store: PackIndexStore;
  let assets: AssetIndex;
  let clock: number;
  let busy = false;

  /** Writes packs.json (names pass) and one 16x16 picture per pack. */
  function writePacks(packs: PackEntry[], bump = 0): void {
    const dir = env.config.assetsDir;
    mkdirSync(dir, { recursive: true });
    const entries = [];
    for (const p of packs) {
      mkdirSync(join(dir, p.id), { recursive: true });
      writeFileSync(
        join(dir, p.id, 'hero.png'),
        makePng(16, 16, () => [10, 200, 30, 255]),
      );
      if (p.id === 'blank') continue;
      entries.push({
        id: `${p.id}/hero`,
        library: p.id,
        path: `${p.id}/hero.png`,
        kind: 'sprite',
        tags: [],
        license: 'CC0',
        source: 'https://x',
        width: 16,
        height: 16,
      });
    }
    writeFileSync(
      join(dir, 'manifest.json'),
      JSON.stringify({ version: 1, generatedAt: '2026-12-01T00:00:00.000Z', entries }),
    );
    const file = join(dir, 'packs.json');
    writeFileSync(file, JSON.stringify(buildPackIndex(packs, '2026-12-07T10:00:00.000Z')));
    const t = new Date(Date.now() + bump);
    utimesSync(file, t, t);
    utimesSync(join(dir, 'manifest.json'), t, t);
  }

  function job(over: Partial<PackVisionOptions> = {}): PackVisionJob {
    return new PackVisionJob({
      assetsDir: env.config.assetsDir,
      stateDir: env.config.stateDir,
      packs: store,
      assets,
      runner,
      guard: guard as unknown as QuotaGuard,
      intervalMs: 0,
      backoffMs: 1000,
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
      busy: () => busy,
      promptVersion: 'v-test',
      ...over,
    });
  }

  beforeEach(() => {
    env = makeTempRoot();
    mkdirSync(env.config.stateDir, { recursive: true });
    guard = new FakeGuard();
    runner = new FakeRunner();
    store = new PackIndexStore(env.config.assetsDir);
    assets = new AssetIndex(env.config.assetsDir);
    clock = Date.parse('2026-12-07T10:00:00.000Z');
    busy = false;
  });
  afterEach(() => env.cleanup());

  const cacheFile = () => join(env.config.stateDir, 'pack-vision.json');
  const cache = () => JSON.parse(readFileSync(cacheFile(), 'utf8'));

  it('looks at each candidate pack once, shows the sheet and merges the answer', async () => {
    writePacks([
      pack({ id: 'a' }),
      pack({ id: 'ui', role: 'ui', views: ['ui'], themes: [] }),
      pack({ id: 'snd', role: 'audio', dimension: null, styles: [], views: [], themes: [] }),
      pack({ id: 'fbx', dimension: '3d', usable: false, styles: ['low-poly'], views: ['3d'] }),
      pack({
        id: 'fixed',
        classification: { source: 'override', confidence: 1, uncertain: false, reasons: [] },
      }),
    ]);
    const j = job();
    const seen: string[] = [];
    await j.runUntilDone({}, (s) => s.kind === 'processed' && seen.push(s.packId));
    expect(seen.sort()).toEqual(['a', 'ui']);
    expect(runner.calls).toHaveLength(2);
    const call = runner.calls.find((c) => c.prompt.includes('Pack a'))!;
    expect(call.images).toHaveLength(1);
    expect(call.images![0]!.mediaType).toBe('image/png');
    expect(Buffer.from(call.images![0]!.data, 'base64').subarray(1, 4).toString()).toBe('PNG');
    expect(call.prompt).toContain('pixel-art');
    expect(call.prompt).toContain('dungeon');
    expect(call.signal).toBeInstanceOf(AbortSignal);
    expect(guard.ingested).toBe(0);
    call.onSdkMessage({});
    expect(guard.ingested).toBe(1);

    const merged = await store.get('a');
    expect(merged?.themes).toEqual(['space']);
    expect(merged?.views).toEqual(['side']);
    expect(merged?.classification.source).toBe('vision');
    // The names pass is untouched; the store serves the merge.
    expect((await store.namesIndex()).packs.find((p) => p.id === 'a')?.themes).toEqual(['dungeon']);
    expect((await store.get('fixed'))?.classification.source).toBe('override');
    expect(store.vision).toMatchObject({ state: 'done', done: 2, total: 2 });
    const saved = cache();
    expect(saved.results.a).toMatchObject({
      checksum: 'sum-a',
      promptVersion: 'v-test',
      status: 'ok',
    });
    expect(saved.calls.count).toBe(2);
  });

  it('serves the cache: a new job (restart) makes no model call', async () => {
    writePacks([pack({ id: 'a' }), pack({ id: 'b' })]);
    await job().runUntilDone({});
    expect(runner.calls).toHaveLength(2);

    const again = new PackIndexStore(env.config.assetsDir);
    store = again;
    await job().runUntilDone({});
    expect(runner.calls).toHaveLength(2);
    expect((await again.get('a'))?.themes).toEqual(['space']);
    expect(again.vision).toMatchObject({ state: 'done', done: 2, total: 2 });
  });

  it('looks again when the pack checksum or the prompt version changes', async () => {
    writePacks([pack({ id: 'a' }), pack({ id: 'b' })]);
    await job().runUntilDone({});
    expect(runner.calls).toHaveLength(2);

    writePacks([pack({ id: 'a', checksum: 'new' }), pack({ id: 'b' })], 5000);
    store = new PackIndexStore(env.config.assetsDir);
    await job().runUntilDone({});
    expect(runner.calls).toHaveLength(3);

    store = new PackIndexStore(env.config.assetsDir);
    await job({ promptVersion: 'v-next' }).runUntilDone({});
    expect(runner.calls).toHaveLength(5);
  });

  it('--force ignores the cache for the chosen packs only', async () => {
    writePacks([pack({ id: 'a' }), pack({ id: 'b' })]);
    await job().runUntilDone({});
    await job().runUntilDone({ only: ['b'], force: true });
    expect(runner.calls).toHaveLength(3);
    expect(runner.calls[2]!.prompt).toContain('Pack b');
  });

  it('waits while the quota guard pauses the AI, then resumes', async () => {
    writePacks([pack({ id: 'a' })]);
    guard.go = false;
    guard.resumeAt = new Date(clock + 600_000);
    const j = job();
    const step = await j.step();
    expect(step).toMatchObject({ kind: 'wait', reason: 'quota' });
    expect(runner.calls).toHaveLength(0);
    expect(store.vision.state).toBe('paused');
    expect(store.vision.pausedUntil).toBe(guard.resumeAt.toISOString());
    guard.go = true;
    expect((await j.step()).kind).toBe('processed');
    expect(runner.calls).toHaveLength(1);
    expect(store.vision.state).toBe('running');
  });

  it('never runs while a child has an AI turn open', async () => {
    writePacks([pack({ id: 'a' })]);
    busy = true;
    const j = job();
    expect(await j.step()).toMatchObject({ kind: 'wait', reason: 'child-turn' });
    expect(runner.calls).toHaveLength(0);
    expect(store.vision).toMatchObject({ state: 'paused', reason: 'child-turn' });
    busy = false;
    expect((await j.step()).kind).toBe('processed');
  });

  it('spaces the calls out and respects the daily cap', async () => {
    writePacks([pack({ id: 'a' }), pack({ id: 'b' }), pack({ id: 'c' })]);
    const j = job({ intervalMs: 20_000, dailyMax: 2 });
    expect((await j.step()).kind).toBe('processed');
    const wait = await j.step();
    expect(wait).toMatchObject({ kind: 'wait', reason: 'interval', ms: 20_000 });
    clock += 20_000;
    expect((await j.step()).kind).toBe('processed');
    clock += 20_000;
    const capped = await j.step();
    expect(capped).toMatchObject({ kind: 'wait', reason: 'daily-cap' });
    expect(runner.calls).toHaveLength(2);
    expect(store.vision).toMatchObject({ state: 'paused', reason: 'daily-cap' });
    // Next day the counter starts again.
    clock += 24 * 3600_000;
    expect((await j.step()).kind).toBe('processed');
    expect(runner.calls).toHaveLength(3);
  });

  it('retries a malformed answer with a backoff, then gives up and flags the pack', async () => {
    writePacks([pack({ id: 'a' })]);
    runner.answers = ['not json', '{"styles": 1', 'still no'];
    const j = job();
    expect(await j.step()).toMatchObject({ kind: 'processed', outcome: 'retry' });
    expect(await j.step()).toMatchObject({ kind: 'wait', reason: 'backoff', ms: 1000 });
    clock += 1000;
    expect(await j.step()).toMatchObject({ outcome: 'retry' });
    expect(await j.step()).toMatchObject({ kind: 'wait', reason: 'backoff', ms: 2000 });
    clock += 2000;
    expect(await j.step()).toMatchObject({ outcome: 'failed' });
    expect(runner.calls).toHaveLength(3);
    expect((await store.get('a'))?.classification.reasons).toContain('vision-failed');
    expect((await store.get('a'))?.themes).toEqual(['dungeon']);
    expect((await j.step()).kind).toBe('done');
    // Given up for this checksum: a restart does not call again.
    store = new PackIndexStore(env.config.assetsDir);
    await job().runUntilDone({});
    expect(runner.calls).toHaveLength(3);
  });

  it('retries a failed call and a recovered answer replaces the failure', async () => {
    writePacks([pack({ id: 'a' })]);
    runner.answers = [{ outcome: 'error', text: '', detail: 'boom' }, ANSWER];
    const j = job();
    expect(await j.step()).toMatchObject({ outcome: 'retry' });
    clock += 1000;
    expect(await j.step()).toMatchObject({ outcome: 'ok' });
    expect((await store.get('a'))?.themes).toEqual(['space']);
    expect(cache().results.a).toMatchObject({ status: 'ok', attempts: 0 });
  });

  it('rests after too many failures in a row', async () => {
    writePacks(Array.from({ length: 6 }, (_, i) => pack({ id: `p${i}` })));
    runner.answers = Array.from({ length: 10 }, () => ({
      outcome: 'error' as const,
      text: '',
      detail: 'down',
    }));
    const j = job();
    for (let i = 0; i < 5; i++) await j.step();
    expect(runner.calls).toHaveLength(5);
    const rest = await j.step();
    expect(rest).toMatchObject({ kind: 'wait', reason: 'backoff' });
    expect(runner.calls).toHaveLength(5);
    expect(store.vision).toMatchObject({ state: 'paused', reason: 'errors' });
  });

  it('reports a rate limit to the guard without counting an attempt', async () => {
    writePacks([pack({ id: 'a' })]);
    runner.answers = [{ outcome: 'rate_limited', text: '', error: 'usage limit reached' }];
    const j = job();
    expect(await j.step()).toMatchObject({ outcome: 'retry' });
    expect(guard.limited).toEqual(['usage limit reached']);
    expect(await j.step()).toMatchObject({ kind: 'wait', reason: 'quota' });
    guard.go = true;
    expect(await j.step()).toMatchObject({ outcome: 'ok' });
    expect(cache().results.a.attempts).toBe(0);
  });

  it('records a pack without any picture and does not call the model', async () => {
    writePacks([pack({ id: 'blank' })]);
    const j = job();
    expect(await j.step()).toMatchObject({ outcome: 'no-sample' });
    expect((await j.step()).kind).toBe('done');
    expect(runner.calls).toHaveLength(0);
    expect((await store.get('blank'))?.classification.reasons).toContain('no-sample');
    expect(store.vision).toMatchObject({ state: 'done', done: 1, total: 1 });
  });

  it('stays off without a runner, without credentials or when disabled', async () => {
    writePacks([pack({ id: 'a' })]);
    runner.available = false;
    const j = job();
    j.start();
    expect(store.vision).toEqual({ state: 'off', done: 0, total: 0, reason: 'no-agent' });
    expect(await j.step()).toMatchObject({ kind: 'wait', reason: 'off' });
    runner.available = true;
    const disabled = job({ enabled: false });
    disabled.start();
    expect(store.vision.reason).toBe('disabled');
    const noComplete = job({ runner: { run: runner.run.bind(runner) } });
    expect(noComplete.unavailableReason()).toBe('no-agent');
    expect(runner.calls).toHaveLength(0);
    expect(existsSync(cacheFile())).toBe(false);
  });

  it('runs in the background after start() and ends in the done state', async () => {
    writePacks([pack({ id: 'a' }), pack({ id: 'b' })]);
    const j = job({
      sleep: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 5))),
    });
    j.start();
    for (let i = 0; i < 200 && store.vision.state !== 'done'; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(store.vision).toMatchObject({ state: 'done', done: 2, total: 2 });
    await j.stop();
    expect(runner.calls).toHaveLength(2);
  });
});

describe('vision prompt and answer', () => {
  it('lists the ids of the right dimension and the names guess', () => {
    const p2 = buildVisionPrompt(pack({ id: 'a', themes: ['town', 'castle'] }));
    expect(p2).toContain('`pixel-art`');
    expect(p2).toContain('`hand-drawn`');
    expect(p2).not.toContain('`low-poly`');
    expect(p2).toContain('town, castle');
    expect(p2).toContain('`space`');
    const p3 = buildVisionPrompt(pack({ id: 'k', dimension: '3d', styles: ['low-poly'] }));
    expect(p3).toContain('`cartoon-3d`');
    expect(p3).not.toContain('`pixel-art`');
    expect(p3).toContain('3D');
  });

  it('parses an answer wrapped in a code block and drops unknown ids', () => {
    const r = parseVisionAnswer(
      '```json\n{"styles":["pixel-art","vaporwave"],"themes":["space","x"],"confidence":0.7}\n```',
    );
    expect(r.styles).toEqual(['pixel-art']);
    expect(r.themes).toEqual(['space']);
    expect(r.confidence).toBe(0.7);
    expect(() => parseVisionAnswer('no idea')).toThrow();
  });
});

describe('pack vision configuration', () => {
  it('has defaults, reads the environment and follows the agent model', () => {
    expect(loadServerConfig({}).packVision).toEqual({
      enabled: true,
      model: undefined,
      intervalSeconds: 20,
      dailyMax: 150,
    });
    expect(
      loadServerConfig({
        GB_PACK_VISION: 'off',
        GB_AGENT_MODEL: 'sonnet',
        GB_PACK_VISION_INTERVAL_S: '5',
        GB_PACK_VISION_DAILY_MAX: '10',
      }).packVision,
    ).toEqual({ enabled: false, model: 'sonnet', intervalSeconds: 5, dailyMax: 10 });
    expect(
      loadServerConfig({ GB_AGENT_MODEL: 'sonnet', GB_PACK_VISION_MODEL: 'haiku' }).packVision
        .model,
    ).toBe('haiku');
  });
});
