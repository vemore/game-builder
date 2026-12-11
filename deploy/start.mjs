#!/usr/bin/env node
// Container entry point (GB-022): starts the server right away and, in the background, downloads
// and indexes the CC0 asset packs of the profile GB_ASSETS_PROFILE (off | starter | full).
// The server reloads manifest.json / heroes.json / packs.json when they change, so packs appear
// without a restart. Progress is written to <data>/assets/_status.json (GET /api/packs).
// Plain Node, no dependency: it runs before anything else is loaded.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
// Plain Node loads the TypeScript source (type stripping), like assets-tools does for shared modules.
import { acquireIndexLock } from '../apps/server/src/assets/index-lock.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROFILES = ['starter', 'full'];

/**
 * What the bootstrap should do for an environment. Pure.
 * @param {Record<string, string | undefined>} env
 * @returns {{ enabled: boolean, profile: string | null, concurrency: number, dataDir: string, reason?: string }}
 */
export function planBootstrap(env) {
  const dataDir = env.DATA_DIR ?? path.join(ROOT, 'data');
  const raw = (env.GB_ASSETS_PROFILE ?? 'off').trim().toLowerCase();
  const concurrency = Math.min(4, Math.max(1, Number(env.GB_ASSETS_CONCURRENCY) || 2));
  if (raw === '' || raw === 'off') return { enabled: false, profile: null, concurrency, dataDir };
  if (!PROFILES.includes(raw)) {
    return {
      enabled: false,
      profile: null,
      concurrency,
      dataDir,
      reason: `unknown GB_ASSETS_PROFILE "${raw}" (expected off, starter or full)`,
    };
  }
  return { enabled: true, profile: raw, concurrency, dataDir };
}

function writeStatus(file, status) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(status, null, 2)}\n`);
    fs.renameSync(`${file}.tmp`, file);
  } catch (err) {
    console.error(`[bootstrap] cannot write ${file}: ${err.message}`);
  }
}

function run(args, env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd: ROOT, env, stdio: 'inherit' });
    child.on('error', () => resolve(1));
    child.on('exit', (code) => resolve(code ?? 1));
    run.current = child;
  });
}

/**
 * Download then index. Never throws: the outcome is written to the status file. Runs under the
 * lock shared with the indexer of the server (GB-138): it waits for a reindex in progress.
 * `deps.run(args, env)` (resolves to an exit code) and `deps.pollMs` are injectable for tests (GB-158).
 */
export async function bootstrapAssets(plan, env = process.env, deps = {}) {
  const assetsDir = path.join(plan.dataDir, 'assets');
  const lock = await acquireIndexLock(assetsDir, 'bootstrap', { pollMs: deps.pollMs });
  try {
    return await bootstrapLocked(plan, env, assetsDir, deps.run ?? run);
  } finally {
    lock?.release();
  }
}

async function bootstrapLocked(plan, env, assetsDir, runCommand) {
  const statusFile = path.join(assetsDir, '_status.json');
  const reportFile = path.join(assetsDir, '_downloads', 'report.json');
  const status = {
    state: 'downloading',
    profile: plan.profile,
    startedAt: new Date().toISOString(),
  };
  writeStatus(statusFile, status);
  fs.rmSync(reportFile, { force: true });
  const childEnv = { ...env, DATA_DIR: plan.dataDir };
  const tools = path.join(ROOT, 'assets-tools', 'src');
  console.log(`[bootstrap] downloading profile ${plan.profile} into ${assetsDir}`);
  const dl = await runCommand(
    [
      path.join(tools, 'download.mjs'),
      '--profile',
      plan.profile,
      '--concurrency',
      String(plan.concurrency),
      '--report',
      reportFile,
    ],
    childEnv,
  );
  let failed;
  try {
    failed = JSON.parse(fs.readFileSync(reportFile, 'utf8')).failed;
  } catch {
    /* no report: the downloader crashed */
  }
  if (dl !== 0 && failed === undefined) {
    writeStatus(statusFile, {
      ...status,
      state: 'error',
      finishedAt: new Date().toISOString(),
      error: `download exited with code ${dl}`,
    });
    return false;
  }
  // Partial failures do not stop the run: index what is installed.
  writeStatus(statusFile, { ...status, state: 'indexing' });
  console.log('[bootstrap] indexing');
  const ix = await runCommand([path.join(tools, 'index.mjs')], childEnv);
  writeStatus(statusFile, {
    ...status,
    state: ix === 0 ? 'done' : 'error',
    finishedAt: new Date().toISOString(),
    ...(ix === 0 ? {} : { error: `index exited with code ${ix}` }),
    ...(failed?.length ? { failed } : {}),
  });
  console.log(
    `[bootstrap] ${ix === 0 ? 'done' : 'index failed'}${failed?.length ? `, ${failed.length} pack(s) failed` : ''}`,
  );
  return ix === 0;
}

function main() {
  const plan = planBootstrap(process.env);
  if (plan.reason) console.error(`[bootstrap] ${plan.reason}`);
  const server = spawn(process.execPath, [path.join(ROOT, 'apps/server/dist/main.js')], {
    cwd: ROOT,
    env: process.env,
    stdio: 'inherit',
  });
  const stop = (signal) => {
    server.kill(signal);
    run.current?.kill('SIGTERM');
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
  server.on('exit', (code, signal) => {
    run.current?.kill('SIGTERM');
    process.exit(code ?? (signal ? 1 : 0));
  });
  if (plan.enabled) {
    bootstrapAssets(plan).catch((err) => console.error('[bootstrap] failed:', err));
  } else {
    console.log('[bootstrap] asset download disabled (GB_ASSETS_PROFILE=off)');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
