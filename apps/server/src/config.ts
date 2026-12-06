import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAllowedHosts } from './security';

/** Runtime configuration of the server, read from the environment. */
export interface ServerConfig {
  port: number;
  host: string;
  /** Repository root (contains config/, templates/, node_modules/). */
  rootDir: string;
  /** Runtime data volume: projects/, assets/, state/. */
  dataDir: string;
  projectsDir: string;
  assetsDir: string;
  stateDir: string;
  templatesDir: string;
  /** Built SPA (apps/web/dist). May not exist in dev (Vite serves the SPA then). */
  webDistDir: string;
  /** Optional model override for the Agent SDK (e.g. "sonnet"). */
  agentModel: string | undefined;
  /** Safety cap on agent turns per chat request. */
  agentMaxTurns: number;
  /** Extra Host header names accepted besides localhost and IP addresses (GB_ALLOWED_HOSTS). */
  allowedHosts: string[];
  /** Online CC0 downloads allowed per day (GB_ONLINE_DAILY_LIMIT); 0 turns the online source off. */
  onlineDailyLimit: number;
  logLevel: string;
}

const here = dirname(fileURLToPath(import.meta.url));

/** Walk up from `start` to find the monorepo root (folder holding config/quota.json). */
export function findRootDir(start: string = here): string {
  let dir = start;
  for (;;) {
    if (existsSync(join(dir, 'config', 'quota.json')) && existsSync(join(dir, 'package.json'))) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) return process.cwd();
    dir = parent;
  }
}

function intFromEnv(value: string | undefined, fallback: number): number {
  const n = value ? Number.parseInt(value, 10) : NaN;
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function nonNegativeIntFromEnv(value: string | undefined, fallback: number): number {
  const n = value ? Number.parseInt(value, 10) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const rootDir = resolve(env.GB_ROOT_DIR ?? findRootDir());
  const dataDir = resolve(env.DATA_DIR ?? env.GB_DATA_DIR ?? join(rootDir, 'data'));
  return {
    port: intFromEnv(env.PORT, 8098),
    host: env.HOST ?? '0.0.0.0',
    rootDir,
    dataDir,
    projectsDir: join(dataDir, 'projects'),
    assetsDir: join(dataDir, 'assets'),
    stateDir: join(dataDir, 'state'),
    templatesDir: resolve(env.GB_TEMPLATES_DIR ?? join(rootDir, 'templates')),
    webDistDir: resolve(env.GB_WEB_DIST ?? join(rootDir, 'apps', 'web', 'dist')),
    agentModel: env.GB_AGENT_MODEL?.trim() || undefined,
    agentMaxTurns: intFromEnv(env.GB_AGENT_MAX_TURNS, 40),
    allowedHosts: parseAllowedHosts(env.GB_ALLOWED_HOSTS),
    onlineDailyLimit: nonNegativeIntFromEnv(env.GB_ONLINE_DAILY_LIMIT, 20),
    logLevel: env.LOG_LEVEL ?? 'info',
  };
}
