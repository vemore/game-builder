import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { tryAcquireIndexLock } from './index-lock';

export interface IndexerOptions {
  /** Folder of the repository (the indexer is `assets-tools/src/index.mjs`). */
  rootDir: string;
  dataDir: string;
  assetsDir: string;
  /** True while the bootstrap downloads or indexes (`_status.json`): do not start. */
  downloading: () => Promise<boolean>;
  logger?: { warn(obj: unknown, msg?: string): void };
  /** Script to run instead of the indexer (tests). */
  script?: string;
  /** Delay between SIGTERM and SIGKILL when the run is aborted. */
  killAfterMs?: number;
}

/**
 * The `reindex` callback of the composed-elements job (GB-138). Runs the indexer once, one run at
 * a time, under the lock shared with the bootstrap. `false` = not now (a run is going, the
 * bootstrap works, aborted or failed): the job tries again later. When `signal` aborts (server
 * shutdown) the child is killed (SIGTERM, then SIGKILL) so no orphan keeps writing the library.
 */
export function createIndexer(o: IndexerOptions): (signal?: AbortSignal) => Promise<boolean> {
  let running: Promise<boolean> | null = null;
  return async (signal) => {
    if (running || signal?.aborted) return false;
    if (await o.downloading()) return false;
    if (running || signal?.aborted) return false;
    const lock = tryAcquireIndexLock(o.assetsDir, 'server-reindex');
    if (!lock) return false;
    running = new Promise<boolean>((resolve) => {
      const script = o.script ?? join(o.rootDir, 'assets-tools', 'src', 'index.mjs');
      const child = spawn(process.execPath, [script], {
        env: { ...process.env, DATA_DIR: o.dataDir },
        stdio: 'ignore',
      });
      let killTimer: NodeJS.Timeout | undefined;
      let settled = false;
      const onAbort = () => {
        child.kill('SIGTERM');
        killTimer = setTimeout(() => child.kill('SIGKILL'), o.killAfterMs ?? 5000);
      };
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(killTimer);
        signal?.removeEventListener('abort', onAbort);
        resolve(ok);
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      child.once('error', (err) => {
        o.logger?.warn({ err }, 'pack compose: cannot start the indexer');
        done(false);
      });
      child.once('exit', (code, sig) => {
        if (code !== 0 && !signal?.aborted)
          o.logger?.warn({ code, signal: sig }, 'pack compose: the indexer failed');
        done(code === 0);
      });
      if (signal?.aborted) onAbort();
    }).finally(() => {
      running = null;
      lock.release();
    });
    return running;
  };
}
