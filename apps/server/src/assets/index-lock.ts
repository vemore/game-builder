import fs from 'node:fs';
import path from 'node:path';

/**
 * Lock shared by everything that writes the asset library (GB-138): the bootstrap of the container
 * (`deploy/start.mjs`: download then index) and the indexer run by the server once new composed
 * elements are described (`run-indexer.ts`), plus the `compose-packs --reindex` CLI. Two indexers on
 * the same `*.tmp` files would corrupt the library.
 *
 * LOADED WITH PLAIN NODE by `deploy/start.mjs`: it may only import `node:` modules, and only use
 * syntax Node can strip (no enums, no parameter properties).
 *
 * The lock is the file `<assets dir>/_index.lock` holding `{ pid, owner, startedAt }`, created
 * atomically (`wx`). A lock is stale when its process is gone, when it is our own pid (a previous
 * life of this process: in the container the bootstrap is always pid 1) or when it is older than
 * `MAX_AGE_MS`.
 */
export const INDEX_LOCK_FILE = '_index.lock';
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

export interface IndexLockInfo {
  pid: number;
  owner: string;
  startedAt: string;
}

export interface IndexLock {
  release(): void;
}

function readInfo(file: string): IndexLockInfo | null {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<IndexLockInfo>;
    if (typeof raw.pid !== 'number') return null;
    return { pid: raw.pid, owner: String(raw.owner ?? ''), startedAt: String(raw.startedAt ?? '') };
  } catch {
    return null;
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // EPERM: the process exists but is not ours.
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function stale(info: IndexLockInfo | null, now: number): boolean {
  if (!info) return true;
  if (info.pid === process.pid || !alive(info.pid)) return true;
  const started = Date.parse(info.startedAt);
  return Number.isFinite(started) && now - started > MAX_AGE_MS;
}

/** Who holds the lock, or null when it is free (or stale). */
export function indexLockHolder(assetsDir: string, now = Date.now()): IndexLockInfo | null {
  const info = readInfo(path.join(assetsDir, INDEX_LOCK_FILE));
  return info && !stale(info, now) ? info : null;
}

/** Takes the lock, or returns null when a live process holds it. Never throws for a busy lock. */
export function tryAcquireIndexLock(
  assetsDir: string,
  owner: string,
  now = Date.now(),
): IndexLock | null {
  const file = path.join(assetsDir, INDEX_LOCK_FILE);
  fs.mkdirSync(assetsDir, { recursive: true });
  const info: IndexLockInfo = { pid: process.pid, owner, startedAt: new Date(now).toISOString() };
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      fs.writeFileSync(file, JSON.stringify(info), { flag: 'wx' });
      return {
        release() {
          // Only remove our own lock (a stale one may have been taken over meanwhile).
          if (readInfo(file)?.pid === process.pid) fs.rmSync(file, { force: true });
        },
      };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      if (!stale(readInfo(file), now)) return null;
      fs.rmSync(file, { force: true });
    }
  }
  return null;
}

/** Waits (polling) until the lock is free, then takes it; null when `signal` aborts first. */
export async function acquireIndexLock(
  assetsDir: string,
  owner: string,
  options: { signal?: AbortSignal; pollMs?: number } = {},
): Promise<IndexLock | null> {
  const pollMs = options.pollMs ?? 2000;
  for (;;) {
    if (options.signal?.aborted) return null;
    const lock = tryAcquireIndexLock(assetsDir, owner);
    if (lock) return lock;
    await new Promise<void>((resolve) => setTimeout(resolve, pollMs));
  }
}
