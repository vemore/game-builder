import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { INDEX_LOCK_FILE, indexLockHolder, tryAcquireIndexLock } from '../src/assets/index-lock';
import { createIndexer } from '../src/assets/run-indexer';

let dir: string;
let assetsDir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'gb-indexer-'));
  assetsDir = join(dir, 'assets');
  await mkdir(assetsDir, { recursive: true });
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const script = async (name: string, body: string): Promise<string> => {
  const file = join(dir, name);
  await writeFile(file, body);
  return file;
};

const make = (file: string, extra: Partial<Parameters<typeof createIndexer>[0]> = {}) =>
  createIndexer({
    rootDir: dir,
    dataDir: dir,
    assetsDir,
    downloading: async () => false,
    script: file,
    killAfterMs: 500,
    ...extra,
  });

const lockOf = (pid: number, owner: string, at = new Date()) =>
  JSON.stringify({ pid, owner, startedAt: at.toISOString() });

describe('index lock', () => {
  it('is exclusive towards another live process', async () => {
    // The parent of the test runner is a live process that is not us.
    await writeFile(join(assetsDir, INDEX_LOCK_FILE), lockOf(process.ppid, 'other'));
    expect(indexLockHolder(assetsDir)?.owner).toBe('other');
    expect(tryAcquireIndexLock(assetsDir, 'me')).toBeNull();
  });

  it('takes over a stale lock: dead process, own pid, too old, unreadable', async () => {
    const file = join(assetsDir, INDEX_LOCK_FILE);
    const old = new Date(Date.now() - 7 * 3600_000);
    const cases = [
      lockOf(2 ** 22 + 12345, 'dead'),
      lockOf(process.pid, 'self'),
      lockOf(process.ppid, 'old', old),
      'not json',
    ];
    for (const body of cases) {
      await writeFile(file, body);
      const lock = tryAcquireIndexLock(assetsDir, 'me');
      expect(lock, body).not.toBeNull();
      expect(JSON.parse(await readFile(file, 'utf8')).owner).toBe('me');
      lock!.release();
      expect(existsSync(file)).toBe(false);
    }
  });
});

describe('createIndexer', () => {
  it('runs the indexer once, one run at a time, and releases the lock', async () => {
    const out = join(dir, 'runs.txt');
    const file = await script(
      'index.mjs',
      `import fs from 'node:fs'; fs.appendFileSync(${JSON.stringify(out)}, 'x');
       await new Promise((r) => setTimeout(r, 300));`,
    );
    const reindex = make(file);
    const first = reindex();
    // Called while the first run is going: refused, no second child.
    expect(await reindex()).toBe(false);
    expect(await first).toBe(true);
    expect(await readFile(out, 'utf8')).toBe('x');
    expect(existsSync(join(assetsDir, INDEX_LOCK_FILE))).toBe(false);
    expect(await reindex()).toBe(true);
    expect(await readFile(out, 'utf8')).toBe('xx');
  });

  it('does not start while the bootstrap works or when a live process holds the lock', async () => {
    const file = await script('index.mjs', `process.exit(0);`);
    expect(await make(file, { downloading: async () => true })()).toBe(false);
    await writeFile(join(assetsDir, INDEX_LOCK_FILE), lockOf(process.ppid, 'bootstrap'));
    expect(await make(file)()).toBe(false);
  });

  it('reports a failing indexer as false and still releases the lock', async () => {
    const file = await script('index.mjs', `process.exit(3);`);
    const warns: unknown[] = [];
    const reindex = make(file, { logger: { warn: (o) => warns.push(o) } });
    expect(await reindex()).toBe(false);
    expect(warns).toHaveLength(1);
    expect(existsSync(join(assetsDir, INDEX_LOCK_FILE))).toBe(false);
  });

  it('kills the child when the signal aborts, even if it ignores SIGTERM', async () => {
    const pidFile = join(dir, 'child.pid');
    const file = await script(
      'index.mjs',
      `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));
       process.on('SIGTERM', () => {});
       setInterval(() => {}, 1000);`,
    );
    const controller = new AbortController();
    const run = make(file)(controller.signal);
    for (let i = 0; i < 100 && !existsSync(pidFile); i++)
      await new Promise((r) => setTimeout(r, 50));
    const pid = Number(await readFile(pidFile, 'utf8'));
    controller.abort();
    expect(await run).toBe(false);
    expect(() => process.kill(pid, 0)).toThrow();
    expect(existsSync(join(assetsDir, INDEX_LOCK_FILE))).toBe(false);
  });

  it('does not start when the signal is already aborted', async () => {
    const file = await script('index.mjs', `process.exit(0);`);
    expect(await make(file)(AbortSignal.abort())).toBe(false);
  });
});
