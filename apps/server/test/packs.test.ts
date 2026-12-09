import { mkdirSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_QUOTA_CONFIG, QuotaGuard } from '@game-builder/quota';
import {
  PackIndexResponseSchema,
  PackVisionResultSchema,
  buildPackIndex,
  type PackEntry,
  type PackIndex,
} from '@game-builder/shared';
import { PackIndexStore } from '../src/assets/pack-index';
import type { AgentRunner } from '../src/agent/types';
import { buildApp, type AppContext } from '../src/app';
import { makeTempRoot, writeManifest } from './helpers';

function pack(over: Partial<PackEntry> & { id: string }): PackEntry {
  return {
    name: over.id,
    page: 'https://opengameart.org/content/x',
    kind: 'tileset',
    entries: 10,
    checksum: 'c',
    role: 'theme',
    dimension: '2d',
    styles: ['pixel-art'],
    themes: ['dungeon'],
    views: ['topdown'],
    resolution: 'tiny',
    contents: ['tiles'],
    usable: true,
    classification: { source: 'names', confidence: 0.85, uncertain: false, reasons: [] },
    compatible: [],
    ...over,
  };
}

function writePacks(dir: string, index: PackIndex): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'packs.json'), JSON.stringify(index));
}

const sample = (): PackIndex =>
  buildPackIndex(
    [
      pack({ id: 'a' }),
      pack({
        id: 'b',
        themes: [],
        classification: {
          source: 'names',
          confidence: 0.4,
          uncertain: true,
          reasons: ['no-theme'],
        },
      }),
    ],
    '2026-12-07T10:00:00.000Z',
  );

describe('PackIndexStore', () => {
  let env: ReturnType<typeof makeTempRoot>;
  beforeEach(() => {
    env = makeTempRoot();
  });
  afterEach(() => env.cleanup());

  it('behaves as empty without packs.json, then loads and reloads on change', async () => {
    const store = new PackIndexStore(env.config.assetsDir);
    expect((await store.index()).packs).toEqual([]);
    expect((await store.response()).generatedAt).toBeNull();

    writePacks(env.config.assetsDir, sample());
    expect((await store.index()).packs.map((p) => p.id)).toEqual(['a', 'b']);
    expect((await store.get('a'))?.themes).toEqual(['dungeon']);

    const next = buildPackIndex([pack({ id: 'z' })], '2026-12-08T10:00:00.000Z');
    writePacks(env.config.assetsDir, next);
    const later = new Date(Date.now() + 5000);
    utimesSync(join(env.config.assetsDir, 'packs.json'), later, later);
    expect((await store.index()).packs.map((p) => p.id)).toEqual(['z']);
  });

  it('ignores an invalid or old file and warns', async () => {
    const warnings: unknown[] = [];
    const store = new PackIndexStore(env.config.assetsDir, { warn: (o) => warnings.push(o) });
    mkdirSync(env.config.assetsDir, { recursive: true });
    writeFileSync(join(env.config.assetsDir, 'packs.json'), '{"version":1,"packs":[]}');
    expect((await store.index()).packs).toEqual([]);
    expect(warnings).toHaveLength(1);
    await store.index();
    expect(warnings).toHaveLength(1);
  });

  it('serves the names pass refined by the vision outcomes, then forgets them on request', async () => {
    writePacks(env.config.assetsDir, sample());
    const store = new PackIndexStore(env.config.assetsDir);
    const before = await store.index();
    expect(await store.index()).toBe(before); // no outcome: the names index itself
    store.setVisionOutcomes(
      new Map([
        [
          'a',
          {
            status: 'ok',
            result: PackVisionResultSchema.parse({
              styles: ['pixel-art'],
              themes: ['space'],
              views: ['topdown'],
              confidence: 0.9,
            }),
          },
        ],
      ]),
    );
    const merged = await store.index();
    expect(merged.packs.find((p) => p.id === 'a')?.themes).toEqual(['space']);
    expect(merged.themes.map((t) => t.id)).toEqual(['space']);
    expect(await store.index()).toBe(merged); // cached until something changes
    expect((await store.namesIndex()).packs.find((p) => p.id === 'a')?.themes).toEqual(['dungeon']);
    store.setVisionOutcome('a', null);
    expect((await store.index()).packs.find((p) => p.id === 'a')?.themes).toEqual(['dungeon']);
    store.setVisionStatus({ state: 'paused', done: 3, total: 9, reason: 'quota' });
    expect((await store.response()).vision).toMatchObject({ state: 'paused', done: 3 });
  });

  it('reads the bootstrap status', async () => {
    const store = new PackIndexStore(env.config.assetsDir);
    expect(await store.status()).toBeNull();
    mkdirSync(env.config.assetsDir, { recursive: true });
    writeFileSync(
      join(env.config.assetsDir, '_status.json'),
      JSON.stringify({ state: 'downloading', profile: 'full', startedAt: '2026-12-07T10:00:00Z' }),
    );
    expect((await store.status())?.state).toBe('downloading');
  });
});

describe('GET /api/packs and the gzipped manifest', () => {
  let env: ReturnType<typeof makeTempRoot>;
  let ctx: AppContext;
  beforeEach(async () => {
    env = makeTempRoot();
    writeManifest(env.config.assetsDir);
    writePacks(env.config.assetsDir, sample());
    mkdirSync(env.config.webDistDir, { recursive: true });
    writeFileSync(join(env.config.webDistDir, 'index.html'), '<!doctype html>');
    const guard = new QuotaGuard({
      config: DEFAULT_QUOTA_CONFIG,
      providers: [],
      logger: { warn: () => {} },
    });
    ctx = await buildApp({
      config: env.config,
      guard,
      runner: { run: async () => ({ outcome: 'success', sessionId: 's', finalText: '' }) },
    });
  });
  afterEach(async () => {
    await ctx.app.close();
    env.cleanup();
  });

  it('lists packs, themes and the download status', async () => {
    const res = await ctx.app.inject('/api/packs');
    expect(res.statusCode).toBe(200);
    const body = PackIndexResponseSchema.parse(res.json());
    expect(body.packs.map((p) => p.id)).toEqual(['a', 'b']);
    expect(body.themes.map((t) => t.id)).toEqual(['dungeon']);
    expect(body.download).toBeNull();
    expect(body.vision).toEqual({ state: 'off', done: 0, total: 0, reason: 'not-started' });
    expect(body.generatedAt).toBe('2026-12-07T10:00:00.000Z');
  });

  it('lists only the uncertain packs with uncertain=1', async () => {
    const body = PackIndexResponseSchema.parse(
      (await ctx.app.inject('/api/packs?uncertain=1')).json(),
    );
    expect(body.packs.map((p) => p.id)).toEqual(['b']);
  });

  it('serves manifest.json gzipped when accepted and the .gz is fresh', async () => {
    const dir = env.config.assetsDir;
    const json = join(dir, 'manifest.json');
    const gz = `${json}.gz`;
    writeFileSync(gz, gzipSync('{"version":1,"entries":["from-gz"]}'));
    const later = new Date(Date.now() + 5000);
    utimesSync(gz, later, later);

    const plain = await ctx.app.inject({
      url: '/assets/manifest.json',
      headers: { 'accept-encoding': 'identity' },
    });
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect(plain.headers.vary).toContain('Accept-Encoding');
    expect(plain.body).toContain('kenney-test/knight');

    const zipped = await ctx.app.inject({
      url: '/assets/manifest.json',
      headers: { 'accept-encoding': 'gzip, deflate, br' },
    });
    expect(zipped.statusCode).toBe(200);
    expect(zipped.headers['content-encoding']).toBe('gzip');
    expect(zipped.headers.vary).toContain('Accept-Encoding');
    expect(zipped.headers['content-type']).toContain('application/json');
    // GB-026: index files revalidate; the gzip copy has its own ETag and answers 304.
    expect(zipped.headers['cache-control']).toBe('no-cache');
    expect(plain.headers['cache-control']).toBe('no-cache');
    const etag = String(zipped.headers.etag);
    expect(etag).toBeTruthy();
    const again = await ctx.app.inject({
      url: '/assets/manifest.json',
      headers: { 'accept-encoding': 'gzip', 'if-none-match': etag },
    });
    expect(again.statusCode).toBe(304);
    expect(gunzipSync(zipped.rawPayload).toString()).toContain('from-gz');

    // gzip refused with q=0, or a stale .gz: the JSON is served.
    const refused = await ctx.app.inject({
      url: '/assets/manifest.json',
      headers: { 'accept-encoding': 'gzip;q=0' },
    });
    expect(refused.headers['content-encoding']).toBeUndefined();
    const old = new Date(Date.now() - 60_000);
    utimesSync(gz, old, old);
    const stale = await ctx.app.inject({
      url: '/assets/manifest.json',
      headers: { 'accept-encoding': 'gzip' },
    });
    expect(stale.headers['content-encoding']).toBeUndefined();
    expect(stale.body).toContain('kenney-test/knight');
  });
});

describe('GET /api/packs with the vision job', () => {
  let env: ReturnType<typeof makeTempRoot>;
  let ctx: AppContext;
  afterEach(async () => {
    await ctx.app.close();
    env.cleanup();
  });

  async function boot(
    config: Partial<typeof env.config.packVision>,
    runner: AgentRunner,
    compose: Partial<typeof env.config.packCompose> | null = null,
  ) {
    env = makeTempRoot();
    env.config.packVision = { ...env.config.packVision, ...config };
    if (compose) env.config.packCompose = { ...env.config.packCompose, ...compose };
    writePacks(env.config.assetsDir, sample());
    const guard = new QuotaGuard({
      config: DEFAULT_QUOTA_CONFIG,
      providers: [],
      logger: { warn: () => {} },
    });
    ctx = await buildApp({
      config: env.config,
      guard,
      runner,
      packVision: true,
      packCompose: compose !== null,
    });
    await ctx.app.ready();
    return PackIndexResponseSchema.parse((await ctx.app.inject('/api/packs')).json());
  }

  it('reports off when the AI cannot answer', async () => {
    const body = await boot(
      {},
      { run: async () => ({ outcome: 'success', sessionId: null, finalText: '' }) },
    );
    expect(body.vision).toMatchObject({ state: 'off', reason: 'no-agent' });
  });

  it('reports off when GB_PACK_VISION=off', async () => {
    const runner: AgentRunner = {
      run: async () => ({ outcome: 'success', sessionId: null, finalText: '' }),
      complete: async () => ({ outcome: 'success', text: '{}' }),
    };
    const body = await boot({ enabled: false }, runner);
    expect(body.vision).toMatchObject({ state: 'off', reason: 'disabled' });
  });

  it('reports the composed-elements pass next to the vision one (GB-100)', async () => {
    const runner: AgentRunner = {
      run: async () => ({ outcome: 'success', sessionId: null, finalText: '' }),
    };
    const body = await boot({}, runner, {});
    expect(body.compose).toMatchObject({ state: 'off', reason: 'no-agent' });
  });

  it('reports the composed-elements pass off with GB_PACK_COMPOSE=off (GB-100)', async () => {
    const runner: AgentRunner = {
      run: async () => ({ outcome: 'success', sessionId: null, finalText: '' }),
      complete: async () => ({ outcome: 'success', text: '{}' }),
    };
    const body = await boot({}, runner, { enabled: false });
    expect(body.compose).toMatchObject({ state: 'off', reason: 'disabled' });
  });

  it('still has the compose field when the job is not started (GB-100)', async () => {
    const runner: AgentRunner = {
      run: async () => ({ outcome: 'success', sessionId: null, finalText: '' }),
    };
    const plain = await boot({}, runner);
    expect(plain.compose).toMatchObject({ state: 'off', reason: 'not-started' });
  });
});
