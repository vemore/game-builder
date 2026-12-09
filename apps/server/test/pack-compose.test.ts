import { existsSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { QuotaGuard } from '@game-builder/quota';
import { CompositeFileSchema, buildPackIndex, type PackEntry } from '@game-builder/shared';
import type { AgentCompletionInput, AgentCompletionResult, AgentRunner } from '../src/agent/types';
import { PackIndexStore } from '../src/assets/pack-index';
import {
  PackComposeJob,
  buildComposeInput,
  composePromptVersion,
  parseComposeAnswer,
  type ComposeSource,
  type PackComposeOptions,
} from '../src/assets/pack-compose';
import { loadServerConfig } from '../src/config';
import { KEY, carSheet, makeSheet } from './compose-helpers';
import { makeTempRoot } from './helpers';

const SHEET = 'Sheet/sheet.png';
const answer = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    elements: [
      {
        candidate: 1,
        name: { fr: 'Voiture verte', en: 'Green car' },
        group: 'Car Green',
        direction: 'right',
        roles: ['hero', 'decor'],
        tags: ['car', 'Vehicle', 'green'],
        confidence: 0.9,
      },
    ],
    notes: 'a car',
    ...over,
  });

function pack(id: string): PackEntry {
  return {
    id,
    name: `Pack ${id}`,
    author: 'Someone',
    page: 'https://opengameart.org/content/x',
    kind: 'tileset',
    entries: 2,
    checksum: `sum-${id}`,
    role: 'theme',
    dimension: '2d',
    styles: ['pixel-art'],
    themes: ['city'],
    views: ['topdown'],
    resolution: 'small',
    contents: ['tiles'],
    usable: true,
    classification: { source: 'names', confidence: 0.85, uncertain: false, reasons: [] },
    compatible: [],
  } as PackEntry;
}

class FakeGuard {
  go = true;
  resumeAt: Date | null = null;
  limited: unknown[] = [];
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
    const next = this.answers.shift() ?? answer();
    return typeof next === 'string' ? { outcome: 'success', text: next } : next;
  }
}

describe('PackComposeJob', () => {
  let env: ReturnType<typeof makeTempRoot>;
  let guard: FakeGuard;
  let runner: FakeRunner;
  let store: PackIndexStore;
  let clock: number;
  let busy = false;
  let reindexed = 0;
  let curatedDir: string;

  const sourcesFor = (...ids: string[]): ComposeSource[] =>
    ids.map((id) => ({
      pack: id,
      sheet: { pack: id, path: SHEET, keyColor: KEY, cell: 16, pitch: 17 },
    }));

  /** Writes packs.json (names pass) and the sheet of each pack. */
  function writePacks(ids: string[], sheet = carSheet(), bump = 0): void {
    const dir = env.config.assetsDir;
    for (const id of ids) {
      mkdirSync(join(dir, id, 'Sheet'), { recursive: true });
      const png = new PNG({ width: sheet.width, height: sheet.height });
      png.data.set(sheet.data);
      writeFileSync(join(dir, id, SHEET), PNG.sync.write(png));
    }
    const file = join(dir, 'packs.json');
    writeFileSync(
      file,
      JSON.stringify(
        buildPackIndex(
          ids.map((id) => ({ ...pack(id), checksum: `sum-${id}${bump}` })),
          '2026-12-07T10:00:00.000Z',
        ),
      ),
    );
    const t = new Date(Date.now() + bump * 1000);
    utimesSync(file, t, t);
  }

  function job(over: Partial<PackComposeOptions> = {}, ids: string[] = ['city']): PackComposeJob {
    return new PackComposeJob({
      assetsDir: env.config.assetsDir,
      stateDir: env.config.stateDir,
      packs: store,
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
      curatedDir,
      sources: sourcesFor(...ids),
      reindex: async () => {
        reindexed++;
      },
      ...over,
    });
  }

  beforeEach(() => {
    env = makeTempRoot();
    mkdirSync(env.config.stateDir, { recursive: true });
    curatedDir = join(env.root, 'curated');
    guard = new FakeGuard();
    runner = new FakeRunner();
    store = new PackIndexStore(env.config.assetsDir);
    clock = Date.parse('2026-12-07T10:00:00.000Z');
    busy = false;
    reindexed = 0;
  });
  afterEach(() => env.cleanup());

  const stateFile = () => join(env.config.stateDir, 'pack-compose.json');
  const state = () => JSON.parse(readFileSync(stateFile(), 'utf8'));
  const description = (id = 'city') =>
    CompositeFileSchema.parse(
      JSON.parse(readFileSync(join(env.config.assetsDir, '_composites', `${id}.json`), 'utf8')),
    );

  it('shows the grid and the numbered candidates, then writes the validated description', async () => {
    writePacks(['city']);
    const j = job();
    const outcomes: string[] = [];
    await j.runUntilDone({}, (s) => s.kind === 'processed' && outcomes.push(s.outcome));
    expect(outcomes).toEqual(['ok']);
    expect(runner.calls).toHaveLength(1);
    const call = runner.calls[0]!;
    // The grid and one montage of candidates.
    expect(call.images).toHaveLength(2);
    for (const img of call.images!) {
      expect(Buffer.from(img.data, 'base64').subarray(1, 4).toString()).toBe('PNG');
    }
    expect(call.prompt).toContain('Pack city');
    expect(call.prompt).toContain('1 : colonne 2, ligne 1, 3 x 2 cases');
    expect(call.signal).toBeInstanceOf(AbortSignal);

    const file = description();
    expect(file).toMatchObject({
      pack: 'city',
      source: 'agent',
      checksum: 'sum-city0',
      promptVersion: 'v-test',
    });
    expect(file.sheet).toMatchObject({ path: SHEET, cell: 16, pitch: 17, keyColor: KEY });
    expect(file.sheet.sha256).toMatch(/^[0-9a-f]{64}$/);
    const [car] = file.elements;
    expect(car).toMatchObject({
      id: 'green-car',
      group: 'car-green',
      direction: 'right',
      roles: ['hero', 'decor'],
      tags: ['car', 'vehicle', 'green'],
      origin: 'candidate',
      confidence: 0.9,
    });
    // One part per tile, placed 16 px apart: the drawing is joined across the margin.
    expect(car!.parts).toHaveLength(6);
    expect(car!.parts[1]).toMatchObject({ x: 3 * 17, y: 17, dx: 16, dy: 0 });
    expect(state().results.city).toMatchObject({ status: 'ok', checksum: 'sum-city0' });
    expect(store.compose).toMatchObject({ state: 'done', done: 1, total: 1 });
  });

  it('makes no call for a pack without any candidate', async () => {
    writePacks(
      ['city'],
      makeSheet(4, 4, () => null),
    );
    const j = job();
    const step = await j.step();
    expect(step).toEqual({ kind: 'processed', packId: 'city', outcome: 'no-candidates' });
    expect(runner.calls).toHaveLength(0);
    expect(existsSync(j.descriptionPath('city'))).toBe(false);
    expect(state().results.city.status).toBe('no-candidates');
    expect(await j.step()).toEqual({ kind: 'done' });
    // Nothing new was written: no reindex.
    expect(reindexed).toBe(0);
  });

  it('ignores a pack that is not installed or not in the census, and a reviewed one unless forced', async () => {
    writePacks(['city']);
    const j = job({}, ['city', 'missing']);
    expect((await j.step()).kind).toBe('processed');
    expect(await j.step()).toEqual({ kind: 'done' });
    expect(runner.calls).toHaveLength(1);

    // A reviewed description wins: the agent leaves the pack alone.
    mkdirSync(curatedDir, { recursive: true });
    const reviewed = { ...description(), pack: 'other', source: 'curated' as const };
    writeFileSync(join(curatedDir, 'other.json'), JSON.stringify(reviewed));
    writePacks(['other']);
    const k = job({ stateDir: join(env.root, 'state2') }, ['other']);
    expect(await k.step()).toEqual({ kind: 'done' });
    expect(runner.calls).toHaveLength(1);
    await k.runUntilDone({ force: true });
    expect(runner.calls).toHaveLength(2);
  });

  it('takes over a pack whose reviewed description is stale or invalid (GB-100)', async () => {
    writePacks(['city']);
    await job().runUntilDone({});
    const good = { ...description(), source: 'curated' as const };
    mkdirSync(curatedDir, { recursive: true });
    const stale = { ...good, pack: 'other', sheet: { ...good.sheet, sha256: 'f'.repeat(64) } };
    writeFileSync(join(curatedDir, 'other.json'), JSON.stringify(stale));
    writePacks(['other']);
    const j = job({ stateDir: join(env.root, 'state3') }, ['other']);
    expect((await j.step()).kind).toBe('processed');
    expect(runner.calls).toHaveLength(2);
    writeFileSync(join(curatedDir, 'other.json'), '{}');
    const k = job({ stateDir: join(env.root, 'state4') }, ['other']);
    expect((await k.step()).kind).toBe('processed');
  });

  it('drops a trailing dash left by cutting a long group at 40 characters', async () => {
    writePacks(['city']);
    const group = `${'a'.repeat(39)} ${'b'.repeat(10)}`;
    runner.answers.push(answer({}).replace('Car Green', group));
    const j = job();
    expect(await j.step()).toEqual({ kind: 'processed', packId: 'city', outcome: 'ok' });
    expect(description().elements[0]!.group).toBe('a'.repeat(39));
  });

  it('serves the cache until the pack or the prompt changes', async () => {
    writePacks(['city']);
    await job().runUntilDone({});
    expect(runner.calls).toHaveLength(1);
    // Restart: same pack, same prompt, no call.
    await job().runUntilDone({});
    expect(runner.calls).toHaveLength(1);
    // New prompt version: redone.
    await job({ promptVersion: 'v-next' }).runUntilDone({});
    expect(runner.calls).toHaveLength(2);
    // New archive (another checksum): redone.
    writePacks(['city'], carSheet(), 5);
    await job({ promptVersion: 'v-next' }).runUntilDone({});
    expect(runner.calls).toHaveLength(3);
    expect(description().checksum).toBe('sum-city5');
    // The description file is gone: redone.
    rmSync(job().descriptionPath('city'));
    await job({ promptVersion: 'v-next' }).runUntilDone({});
    expect(runner.calls).toHaveLength(4);
  });

  it('keeps the valid elements of an answer and drops the others one by one', async () => {
    writePacks(['city']);
    runner.answers.push(
      JSON.stringify({
        elements: [
          { candidate: 1, name: { fr: 'A', en: 'Car' }, roles: ['decor'], direction: 'right' },
          { candidate: 99, name: { fr: 'B', en: 'Ghost' }, roles: ['decor'] },
          { candidate: 1, name: { fr: 'C', en: 'Twice' }, roles: ['decor'] },
          { candidate: 1, name: { fr: '', en: 'x' }, roles: ['decor'] },
          { candidate: 1, name: { fr: 'D', en: 'Odd' }, roles: ['boss'] },
          { candidate: 1, name: { fr: 'E', en: 'Odd' }, roles: ['decor'], direction: 'up' },
        ],
      }),
    );
    const j = job();
    await j.runUntilDone({});
    expect(description().elements.map((e) => e.id)).toEqual(['car']);
  });

  it('accepts extra blocks inside the sheet that cover no kept candidate', () => {
    writePacks(['city']);
    const input = buildComposeInput(
      env.config.assetsDir,
      { id: 'city', name: 'City', author: '' },
      {
        pack: 'city',
        path: SHEET,
        keyColor: KEY,
        cell: 16,
        pitch: 17,
      },
    )!;
    const base = { name: { fr: 'Bloc', en: 'Block' }, roles: ['decor'], confidence: 0.8 };
    const parsed = parseComposeAnswer(
      JSON.stringify({
        elements: [{ candidate: 1, name: { fr: 'Voiture', en: 'Car' }, roles: ['decor'] }],
        extra: [
          { ...base, cells: { col: 0, row: 0, across: 1, down: 2 } },
          {
            ...base,
            name: { fr: 'Sur la voiture', en: 'On the car' },
            cells: { col: 3, row: 1, across: 2, down: 1 },
          },
          {
            ...base,
            name: { fr: 'Dehors', en: 'Outside' },
            cells: { col: 7, row: 3, across: 2, down: 1 },
          },
          {
            ...base,
            name: { fr: 'Énorme', en: 'Huge' },
            cells: { col: 0, row: 0, across: 7, down: 1 },
          },
          {
            ...base,
            name: { fr: 'Recouvre', en: 'Overlap' },
            cells: { col: 0, row: 1, across: 2, down: 1 },
          },
        ],
      }),
      input,
    );
    expect(parsed.elements.map((e) => [e.id, e.origin])).toEqual([
      ['car', 'candidate'],
      ['block', 'extra'],
    ]);
    expect(parsed.dropped).toHaveLength(4);
    expect(parsed.dropped.join('|')).toMatch(
      /covers a kept candidate|outside the sheet|more than 6/,
    );
    // Ids are made from the English name, with a suffix on duplicates; one tile is no composed object.
    const twice = parseComposeAnswer(
      JSON.stringify({
        elements: [],
        extra: [
          { ...base, cells: { col: 0, row: 0, across: 1, down: 2 } },
          { ...base, cells: { col: 1, row: 0, across: 2, down: 1 } },
          {
            ...base,
            name: { fr: 'Seule', en: 'Alone' },
            cells: { col: 6, row: 0, across: 1, down: 1 },
          },
        ],
      }),
      input,
    );
    expect(twice.elements.map((e) => e.id)).toEqual(['block', 'block-2']);
    expect(twice.dropped).toEqual(['extra 2: one tile is already a picture of the pack']);
  });

  it('takes the hero role off pictures that look left or away, and names variants by direction (GB-140)', () => {
    writePacks(['city']);
    const input = buildComposeInput(
      env.config.assetsDir,
      { id: 'city', name: 'City', author: '' },
      { pack: 'city', path: SHEET, keyColor: KEY, cell: 16, pitch: 17 },
    )!;
    const base = { name: { fr: 'Voiture', en: 'Car' }, tags: ['car'], confidence: 0.9 };
    const parsed = parseComposeAnswer(
      JSON.stringify({
        elements: [
          { ...base, candidate: 1, direction: 'left', roles: ['hero', 'decor'] },
          { ...base, candidate: 99, direction: 'right', roles: ['hero'] },
        ],
        extra: [
          {
            ...base,
            cells: { col: 0, row: 0, across: 2, down: 1 },
            direction: 'back',
            roles: ['hero'],
          },
          {
            ...base,
            cells: { col: 2, row: 0, across: 2, down: 1 },
            direction: 'left',
            roles: ['hero'],
            flipX: true,
          },
          {
            ...base,
            cells: { col: 4, row: 0, across: 2, down: 1 },
            direction: 'left',
            roles: ['decor'],
          },
        ],
      }),
      input,
    );
    expect(parsed.elements.map((e) => [e.id, e.roles])).toEqual([
      ['car', ['decor']],
      ['car-back', ['decor']],
      // Mirrored (flipX): it looks right, so it stays a hero.
      ['car-left', ['hero']],
      ['car-left-2', ['decor']],
    ]);
  });

  it('fails an answer that is not JSON with an elements list, and settles on zero elements', async () => {
    writePacks(['city']);
    expect(() => parseComposeAnswer('nothing', {} as never)).toThrow();
    runner.answers.push(JSON.stringify({ elements: [] }));
    const j = job();
    expect(await j.step()).toEqual({ kind: 'processed', packId: 'city', outcome: 'ok' });
    expect(description().elements).toEqual([]);
    expect(await j.step()).toEqual({ kind: 'done' });
    expect(runner.calls).toHaveLength(1);
  });

  it('waits while the quota is paused, the child is playing, the vision pass runs or the cap is reached', async () => {
    writePacks(['city']);
    guard.go = false;
    guard.resumeAt = new Date(clock + 60_000);
    let step = await job().step();
    expect(step).toMatchObject({ kind: 'wait', reason: 'quota' });
    expect(store.compose).toMatchObject({ state: 'paused', reason: 'quota' });
    expect(runner.calls).toHaveLength(0);
    guard.go = true;

    busy = true;
    step = await job().step();
    expect(step).toMatchObject({ kind: 'wait', reason: 'child-turn' });
    expect(store.compose).toMatchObject({ state: 'paused', reason: 'child-turn' });
    busy = false;

    store.setVisionStatus({ state: 'running', done: 1, total: 4 });
    step = await job().step();
    expect(step).toMatchObject({ kind: 'wait', reason: 'blocked' });
    expect(store.compose).toMatchObject({ state: 'paused', reason: 'vision-first' });
    store.setVisionStatus({ state: 'done', done: 4, total: 4 });

    step = await job({ dailyMax: 0 }).step();
    expect(step).toMatchObject({ kind: 'wait', reason: 'daily-cap' });
    expect(store.compose).toMatchObject({ state: 'paused', reason: 'daily-cap' });
    expect(runner.calls).toHaveLength(0);
  });

  it('spaces calls out and counts them per day', async () => {
    writePacks(['a', 'b', 'c']);
    const j = job({ intervalMs: 20_000, dailyMax: 2 }, ['a', 'b', 'c']);
    expect((await j.step()).kind).toBe('processed');
    expect(await j.step()).toMatchObject({ kind: 'wait', reason: 'interval' });
    clock += 21_000;
    expect((await j.step()).kind).toBe('processed');
    // Two calls today: the cap holds before the spacing does.
    expect(await j.step()).toMatchObject({ kind: 'wait', reason: 'daily-cap' });
    expect(state().calls.count).toBe(2);
    // Next day (UTC): calls again.
    clock += 24 * 3600_000;
    expect((await j.step()).kind).toBe('processed');
    expect(runner.calls).toHaveLength(3);
    expect(state().calls.count).toBe(1);
  });

  it('reports a rate limit to the guard without counting an attempt', async () => {
    writePacks(['city']);
    runner.answers.push({ outcome: 'rate_limited', text: '', detail: '429' });
    const j = job();
    expect(await j.step()).toEqual({ kind: 'processed', packId: 'city', outcome: 'retry' });
    expect(guard.limited).toHaveLength(1);
    expect(state().results.city).toBeUndefined();
    expect(await j.step()).toMatchObject({ kind: 'wait', reason: 'quota' });
  });

  it('retries a failed call with a doubling delay, then gives up after three attempts', async () => {
    writePacks(['city']);
    runner.answers.push('not json', { outcome: 'error', text: '', detail: 'boom' }, '{"nope":1}');
    const j = job();
    expect(await j.step()).toMatchObject({ outcome: 'retry' });
    expect(state().results.city).toMatchObject({ status: 'failed', attempts: 1 });
    // The first retry is due in 1 s.
    expect(await j.step()).toMatchObject({ kind: 'wait', reason: 'backoff' });
    clock += 1001;
    expect(await j.step()).toMatchObject({ outcome: 'retry' });
    expect(state().results.city.attempts).toBe(2);
    clock += 1999;
    expect((await j.step()).kind).toBe('wait');
    clock += 2;
    expect(await j.step()).toMatchObject({ outcome: 'failed' });
    expect(state().results.city).toMatchObject({ status: 'failed', attempts: 3 });
    expect(await j.step()).toEqual({ kind: 'done' });
    expect(runner.calls).toHaveLength(3);
    expect(existsSync(j.descriptionPath('city'))).toBe(false);
  });

  it('is off when disabled (GB_PACK_COMPOSE or GB_PACK_VISION off) or without an agent', async () => {
    writePacks(['city']);
    const off = job({ enabled: false });
    expect(off.unavailableReason()).toBe('disabled');
    off.start();
    expect(store.compose).toMatchObject({ state: 'off', reason: 'disabled' });
    expect(await off.step()).toMatchObject({ kind: 'wait', reason: 'off' });
    runner.available = false;
    expect(job().unavailableReason()).toBe('no-agent');
    expect(runner.calls).toHaveLength(0);
  });

  it('reindexes once when the queue is empty after a new description, never without one', async () => {
    writePacks(['city']);
    const j = job();
    expect((await j.step()).kind).toBe('processed');
    expect(reindexed).toBe(0);
    expect(await j.step()).toEqual({ kind: 'done' });
    expect(reindexed).toBe(1);
    expect(await j.step()).toEqual({ kind: 'done' });
    expect(reindexed).toBe(1);
  });

  it('tries the reindex again later when the indexer was busy', async () => {
    writePacks(['city']);
    let busyIndexer = true;
    let attempts = 0;
    const j = job({
      reindex: async () => {
        attempts++;
        return !busyIndexer;
      },
    });
    await j.step();
    await j.step();
    await j.step();
    expect(attempts).toBe(2);
    busyIndexer = false;
    await j.step();
    await j.step();
    expect(attempts).toBe(3);
  });

  it('hands its signal to the reindex, so stopping the job cancels it (GB-138)', async () => {
    writePacks(['city']);
    let started!: () => void;
    const running = new Promise<void>((resolve) => (started = resolve));
    let aborted = false;
    const j = job({
      reindex: (signal) =>
        new Promise<boolean>((resolve) => {
          started();
          signal?.addEventListener('abort', () => {
            aborted = true;
            resolve(false);
          });
        }),
      sleep: () => new Promise<void>((resolve) => setTimeout(resolve, 5)),
    });
    j.start();
    await running;
    await j.stop();
    expect(aborted).toBe(true);
  });

  it('keeps the prompt version tied to the text of the prompt', () => {
    expect(composePromptVersion()).toMatch(/^1:[0-9a-f]{8}$/);
  });
});

describe('pack compose configuration', () => {
  it('has defaults and follows the two switches', () => {
    expect(loadServerConfig({}).packCompose).toEqual({ enabled: true, dailyMax: 20 });
    expect(loadServerConfig({ GB_PACK_COMPOSE: 'off' }).packCompose.enabled).toBe(false);
    // One switch for all the AI work on packs.
    expect(loadServerConfig({ GB_PACK_VISION: 'off' }).packCompose.enabled).toBe(false);
    expect(loadServerConfig({ GB_PACK_COMPOSE_DAILY_MAX: '3' }).packCompose.dailyMax).toBe(3);
    expect(loadServerConfig({ GB_PACK_COMPOSE_DAILY_MAX: 'x' }).packCompose.dailyMax).toBe(20);
  });
});
