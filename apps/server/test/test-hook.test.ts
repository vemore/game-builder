import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_QUOTA_CONFIG, QuotaGuard } from '@game-builder/quota';
import { buildApp, type AppContext } from '../src/app';
import { loadServerConfig } from '../src/config';
import { makeTempRoot } from './helpers';

// GB-042: /vendor/gb-test.js (the game test hook) exists only when GB_TEST_HOOK is set.
let env: ReturnType<typeof makeTempRoot> | undefined;
let ctx: AppContext | undefined;

afterEach(async () => {
  await ctx?.app.close();
  env?.cleanup();
  ctx = undefined;
  env = undefined;
});

async function start(testHook: boolean): Promise<AppContext> {
  env = makeTempRoot();
  writeFileSync(join(env.root, 'templates', '_shared', 'gb-test.js'), 'export const hook = 1;\n');
  const guard = new QuotaGuard({
    config: DEFAULT_QUOTA_CONFIG,
    providers: [],
    logger: { warn: () => undefined },
  });
  const runner = {
    run: async () => ({
      outcome: 'error' as const,
      sessionId: null,
      finalText: '',
      error: 'no AI',
    }),
  };
  ctx = await buildApp({ config: { ...env.config, testHook }, guard, runner });
  return ctx;
}

describe('game test hook (GB-042)', () => {
  it('is off by default: the vendor file is a 404', async () => {
    const { app } = await start(false);
    expect((await app.inject('/vendor/gb-test.js')).statusCode).toBe(404);
    expect((await app.inject('/vendor/gb-bridge.js')).statusCode).toBe(200);
  });

  it('is served when the server runs with the test hook on', async () => {
    const { app } = await start(true);
    const res = await app.inject('/vendor/gb-test.js');
    expect(res.statusCode).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.headers['content-security-policy']).toContain('sandbox');
  });

  it('GB-061: request log is a 404 without the hook', async () => {
    const { app } = await start(false);
    expect((await app.inject('/api/_test/requests')).statusCode).toBe(404);
  });

  it('GB-061: request log lists requests, filters, clears and stays bounded', async () => {
    const { app } = await start(true);
    await app.inject('/vendor/gb-bridge.js');
    await app.inject('/assets/manifest.json');
    const all = (await app.inject('/api/_test/requests')).json();
    const urls = all.requests.map((r: { url: string }) => r.url);
    expect(urls).toContain('/vendor/gb-bridge.js');
    expect(urls.some((u: string) => u.includes('_test'))).toBe(false);
    const hit = (await app.inject('/api/_test/requests?contains=manifest.json')).json();
    expect(hit.requests).toHaveLength(1);
    expect((await app.inject('/api/_test/requests?since=' + all.total)).json().requests).toEqual(
      [],
    );
    for (let i = 0; i < 520; i++) await app.inject('/vendor/gb-bridge.js?i=' + i);
    const full = (await app.inject('/api/_test/requests')).json();
    expect(full.requests).toHaveLength(full.max);
    await app.inject({ method: 'DELETE', url: '/api/_test/requests' });
    expect((await app.inject('/api/_test/requests')).json().requests).toEqual([]);
  });

  it('is enabled by GB_TEST_HOOK only', () => {
    expect(loadServerConfig({}).testHook).toBe(false);
    expect(loadServerConfig({ GB_TEST_HOOK: '' }).testHook).toBe(false);
    expect(loadServerConfig({ GB_TEST_HOOK: '0' }).testHook).toBe(false);
    expect(loadServerConfig({ GB_TEST_HOOK: '1' }).testHook).toBe(true);
    expect(loadServerConfig({ GB_TEST_HOOK: 'true' }).testHook).toBe(true);
  });
});
