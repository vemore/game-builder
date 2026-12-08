import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_QUOTA_CONFIG, QuotaGuard } from '@game-builder/quota';
import {
  AnimationSearchResponseSchema,
  type AnimationEntry,
  type AnimationIndex as AnimationIndexFile,
} from '@game-builder/shared';
import { AnimationIndex } from '../src/assets/animation-index';
import { buildApp, type AppContext } from '../src/app';
import { makeTempRoot, writeManifest } from './helpers';

function anim(
  over: Partial<AnimationEntry> & { subject: string; action: AnimationEntry['action'] },
) {
  const library = over.library ?? 'kenney-test';
  return {
    id: `${library}/anim/${over.subject}-${over.action}`,
    library,
    kind: 'sprite',
    origin: 'pair',
    image: `${library}/${over.subject}.png`,
    frames: [
      { path: `${library}/${over.subject}.png` },
      { path: `${library}/${over.subject}_move.png` },
    ],
    width: 64,
    height: 64,
    fps: 8,
    loop: true,
    tags: ['2d', over.subject, over.action, 'animation'],
    license: 'CC0',
    source: 'https://kenney.nl/',
    ...over,
  } as AnimationEntry;
}

const SAMPLE: AnimationIndexFile = {
  version: 1,
  generatedAt: '2026-12-07T10:00:00.000Z',
  animations: [
    anim({ subject: 'bee', action: 'move' }),
    anim({ subject: 'slime-blue', action: 'move' }),
    anim({ subject: 'slime-green', action: 'walk', tags: ['2d', 'cartoon'] }),
    anim({ subject: 'coin', action: 'spin', library: 'other-pack' }),
  ],
};

function write(dir: string, index: unknown): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'animations.json'), JSON.stringify(index));
}

describe('AnimationIndex', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'gb-anims-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('is empty without a file, then loads and reloads when the file changes', async () => {
    const index = new AnimationIndex(dir);
    expect(await index.animations()).toEqual([]);
    write(dir, SAMPLE);
    expect((await index.animations()).map((a) => a.subject)).toEqual([
      'bee',
      'slime-blue',
      'slime-green',
      'coin',
    ]);
    write(dir, { ...SAMPLE, animations: [SAMPLE.animations[0]] });
    const later = new Date(Date.now() + 5000);
    utimesSync(join(dir, 'animations.json'), later, later);
    expect(await index.animations()).toHaveLength(1);
  });

  it('ignores an invalid file and warns once', async () => {
    const warnings: unknown[] = [];
    const index = new AnimationIndex(dir, { warn: (o) => warnings.push(o) });
    write(dir, { version: 1, animations: 'nope' });
    expect(await index.animations()).toEqual([]);
    await index.animations();
    expect(warnings).toHaveLength(1);
  });

  it('finds by id and by frame picture', async () => {
    write(dir, SAMPLE);
    const index = new AnimationIndex(dir);
    expect((await index.get('kenney-test/anim/bee-move'))?.subject).toBe('bee');
    expect(await index.get('nope')).toBeNull();
    expect((await index.forPath('kenney-test/bee_move.png')).map((a) => a.id)).toEqual([
      'kenney-test/anim/bee-move',
    ]);
    expect(await index.forPath('kenney-test/none.png')).toEqual([]);
  });

  it('searches by library, subject word, action and free words', async () => {
    write(dir, SAMPLE);
    const index = new AnimationIndex(dir);
    const subjects = async (q: Partial<Parameters<AnimationIndex['search']>[0]>) =>
      (await index.search({ limit: 50, offset: 0, ...q })).animations.map((a) => a.subject);
    expect(await subjects({ library: 'other-pack', limit: 50 })).toEqual(['coin']);
    expect(await subjects({ subject: 'slime', limit: 50 })).toEqual(['slime-blue', 'slime-green']);
    expect(await subjects({ subject: 'blue', limit: 50 })).toEqual(['slime-blue']);
    expect(await subjects({ subject: 'sli', limit: 50 })).toEqual([]);
    expect(await subjects({ action: 'walk', limit: 50 })).toEqual(['slime-green']);
    expect(await subjects({ q: 'cartoon slime', limit: 50 })).toEqual(['slime-green']);
    const limited = await index.search({ limit: 2, offset: 0 });
    expect(limited.total).toBe(4);
    expect(limited.animations).toHaveLength(2);
  });
});

describe('GET /api/animations and /vendor/gb-anim.js', () => {
  let env: ReturnType<typeof makeTempRoot>;
  let ctx: AppContext;
  beforeEach(async () => {
    env = makeTempRoot();
    writeManifest(env.config.assetsDir);
    write(env.config.assetsDir, SAMPLE);
    writeFileSync(join(env.config.templatesDir, '_shared', 'gb-anim.js'), 'export const x = 1;\n');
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

  it('lists and filters animations', async () => {
    const all = AnimationSearchResponseSchema.parse(
      (await ctx.app.inject('/api/animations')).json(),
    );
    expect(all.total).toBe(4);
    const slimes = AnimationSearchResponseSchema.parse(
      (await ctx.app.inject('/api/animations?subject=slime&action=move')).json(),
    );
    expect(slimes.animations.map((a) => a.subject)).toEqual(['slime-blue']);
    const lib = AnimationSearchResponseSchema.parse(
      (await ctx.app.inject('/api/animations?library=other-pack')).json(),
    );
    expect(lib.animations).toHaveLength(1);
  });

  it('reports truncation and pages with offset', async () => {
    const get = async (qs: string) =>
      AnimationSearchResponseSchema.parse((await ctx.app.inject(`/api/animations?${qs}`)).json());
    const first = await get('limit=3');
    expect(first.animations).toHaveLength(3);
    expect(first.truncated).toBe(true);
    expect(first.nextOffset).toBe(3);
    const next = await get('limit=3&offset=3');
    expect(next.animations).toHaveLength(1);
    expect(next.truncated).toBeUndefined();
    const ids = [...first.animations, ...next.animations].map((a) => a.id);
    expect(new Set(ids).size).toBe(4);
    expect((await get('')).truncated).toBeUndefined();
  });

  it('refuses an unknown action and a bad limit', async () => {
    expect((await ctx.app.inject('/api/animations?action=dance')).statusCode).toBe(400);
    expect((await ctx.app.inject('/api/animations?limit=0')).statusCode).toBe(400);
  });

  it('serves the gb-anim.js vendor module', async () => {
    const res = await ctx.app.inject('/vendor/gb-anim.js');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('javascript');
    expect(res.headers['access-control-allow-origin']).toBe('*');
  });
});
