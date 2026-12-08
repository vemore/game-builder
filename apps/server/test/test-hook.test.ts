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

  it('is enabled by GB_TEST_HOOK only', () => {
    expect(loadServerConfig({}).testHook).toBe(false);
    expect(loadServerConfig({ GB_TEST_HOOK: '' }).testHook).toBe(false);
    expect(loadServerConfig({ GB_TEST_HOOK: '0' }).testHook).toBe(false);
    expect(loadServerConfig({ GB_TEST_HOOK: '1' }).testHook).toBe(true);
    expect(loadServerConfig({ GB_TEST_HOOK: 'true' }).testHook).toBe(true);
  });
});
