import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_QUOTA_CONFIG, QuotaGuard } from '@game-builder/quota';
import { buildApp, type AppContext } from '../src/app';
import { makeTempRoot, writeManifest } from './helpers';

let env: ReturnType<typeof makeTempRoot>;
let ctx: AppContext;

/** Smallest bytes that pass the JPEG signature check. */
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);
const dataUrl = (bytes: Buffer, mime = 'image/jpeg') =>
  `data:${mime};base64,${bytes.toString('base64')}`;

beforeEach(async () => {
  env = makeTempRoot();
  writeManifest(env.config.assetsDir);
  mkdirSync(env.config.webDistDir, { recursive: true });
  writeFileSync(join(env.config.webDistDir, 'index.html'), '<!doctype html><div id="root"></div>');
  const guard = new QuotaGuard({
    config: DEFAULT_QUOTA_CONFIG,
    providers: [],
    logger: { warn: () => {} },
  });
  ctx = await buildApp({
    config: env.config,
    guard,
    runner: { run: async () => ({ outcome: 'success' }) } as never,
  });
});
afterEach(async () => {
  await ctx.app.close();
  env.cleanup();
});

async function createProject(): Promise<string> {
  const res = await ctx.app.inject({
    method: 'POST',
    url: '/api/projects',
    payload: { name: 'Jeu test', emoji: '🎮' },
  });
  return res.json().project.id as string;
}

describe('home thumbnail (GB-001)', () => {
  it('is absent at first, then stored and served as a JPEG without creating a step', async () => {
    const id = await createProject();
    expect((await ctx.app.inject(`/api/projects/${id}/thumbnail`)).statusCode).toBe(404);

    const before = (await ctx.app.inject(`/api/projects/${id}/history`)).json().steps.length;
    const put = await ctx.app.inject({
      method: 'PUT',
      url: `/api/projects/${id}/thumbnail`,
      payload: { dataUrl: dataUrl(JPEG) },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json()).toEqual({ ok: true, bytes: JPEG.length });

    const get = await ctx.app.inject(`/api/projects/${id}/thumbnail`);
    expect(get.statusCode).toBe(200);
    expect(get.headers['content-type']).toContain('image/jpeg');
    expect(get.headers['cache-control']).toBe('no-cache');
    expect(get.rawPayload.equals(JPEG)).toBe(true);

    const after = (await ctx.app.inject(`/api/projects/${id}/history`)).json().steps.length;
    expect(after).toBe(before);
    // Kept outside the game repository.
    expect(existsSync(join(env.config.projectsDir, id, 'thumbnail.jpg'))).toBe(false);
  });

  it('refuses anything that is not a small JPEG data URL', async () => {
    const id = await createProject();
    const put = (dataUrlValue: string) =>
      ctx.app.inject({
        method: 'PUT',
        url: `/api/projects/${id}/thumbnail`,
        payload: { dataUrl: dataUrlValue },
      });
    expect((await put('https://example.com/a.jpg')).statusCode).toBe(400);
    expect((await put(dataUrl(JPEG, 'image/svg+xml'))).statusCode).toBe(400);
    expect((await put(dataUrl(Buffer.from('<svg/>')))).statusCode).toBe(400);
    const big = Buffer.concat([JPEG, Buffer.alloc(310 * 1024)]);
    expect((await put(dataUrl(big))).statusCode).toBe(400);
    expect((await ctx.app.inject(`/api/projects/${id}/thumbnail`)).statusCode).toBe(404);
  });

  it('answers 404 for an unknown project and drops the picture with the project', async () => {
    const missing = await ctx.app.inject({
      method: 'PUT',
      url: '/api/projects/nope-123/thumbnail',
      payload: { dataUrl: dataUrl(JPEG) },
    });
    expect(missing.statusCode).toBe(404);

    const id = await createProject();
    await ctx.app.inject({
      method: 'PUT',
      url: `/api/projects/${id}/thumbnail`,
      payload: { dataUrl: dataUrl(JPEG) },
    });
    expect(
      (await ctx.app.inject({ method: 'DELETE', url: `/api/projects/${id}` })).statusCode,
    ).toBe(204);
    expect(existsSync(join(env.config.stateDir, 'thumbnails', `${id}.jpg`))).toBe(false);
  });
});
