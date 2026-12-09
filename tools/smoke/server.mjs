// Shared by the local browser tools (smoke.mjs, theme-shots.mjs): a studio server started in this
// process on a temporary data folder and a random port, with the test hook ON (GB_TEST_HOOK,
// GB-042: the deployed container keeps it off), and a small API helper. Never touches the
// deployed data: the asset library is only read.
import { copyFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * @param {object} opts
 * @param {string} opts.dataDir     temporary data folder (projects, state)
 * @param {string} opts.assetsDir   asset library (read only)
 * @param {string|null} [opts.visionFile] pack-vision.json to merge into the state folder
 * @param {object} [opts.runner]    AgentRunner (default: no AI)
 */
export async function startStudio({ dataDir, assetsDir, visionFile = null, runner }) {
  const { buildApp } = await import('../../apps/server/src/app.ts');
  const { loadServerConfig } = await import('../../apps/server/src/config.ts');
  const { DEFAULT_QUOTA_CONFIG, QuotaGuard } = await import('@game-builder/quota');
  const config = loadServerConfig({
    ...process.env,
    DATA_DIR: dataDir,
    HOST: '127.0.0.1',
    GB_TEST_HOOK: '1',
    GB_PACK_VISION: 'off',
    LOG_LEVEL: 'silent',
  });
  if (visionFile) {
    await mkdir(config.stateDir, { recursive: true });
    copyFileSync(visionFile, join(config.stateDir, 'pack-vision.json'));
  }
  config.assetsDir = assetsDir; // the library is only read
  const guard = new QuotaGuard({
    config: DEFAULT_QUOTA_CONFIG,
    providers: [],
    logger: { warn: () => undefined },
  });
  const noAi = { run: async () => ({ outcome: 'error', error: 'no AI in the browser tools' }) };
  const { app } = await buildApp({ config, guard, runner: runner ?? noAi });
  await app.listen({ port: 0, host: '127.0.0.1' });
  return { app, config, base: `http://127.0.0.1:${app.server.address().port}` };
}

/** JSON call to the studio API; throws on a non-2xx answer. */
export async function api(base, method, path, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status} ${await res.text()}`);
  return res.json();
}
