// Shared by the local browser tools (smoke.mjs, theme-shots.mjs): a studio server started in this
// process on a temporary data folder and a random port, with the test hook ON (GB_TEST_HOOK,
// GB-042: the deployed container keeps it off), and a small API helper. Never touches the
// deployed data: the asset library is only read.
import { copyFileSync, rmSync } from 'node:fs';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * A temporary data folder for a browser tool (GB-151). It lives in os.tmpdir(), so `TMPDIR=<folder
 * on a disk>` moves it away from a small or full tmpfs. It is removed when the process gets SIGINT
 * or SIGTERM too (the tools' own `finally` handles the normal end and the thrown errors); returns
 * the path and a `remove()` for the normal end.
 */
export async function makeTempDir(prefix) {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  const sweep = () => rmSync(dir, { recursive: true, force: true });
  const onSignal = (signal) => {
    sweep();
    process.exit(signal === 'SIGINT' ? 130 : 143);
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  return {
    dir,
    remove: () => {
      process.off('SIGINT', onSignal);
      process.off('SIGTERM', onSignal);
      sweep();
    },
  };
}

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
  // GB-151: the server log is silent here and a 500 only says "internal error": print the real
  // cause (EDQUOT on a full /tmp, a missing file...) on stderr.
  app.addHook('onError', async (req, _reply, err) => {
    const status = err?.status ?? err?.statusCode ?? 500;
    if (status < 500) return; // the 4xx answers are expected (the checks provoke some)
    console.error(`  server error on ${req.method} ${req.url}: ${err?.stack ?? err}`);
  });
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
