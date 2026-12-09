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
  /**
   * GB_ORPHAN_TURN_MAX_WAIT_MIN: minutes a chat turn may wait for the quota with nobody watching
   * it before it is given up (GB-126); 0 = no limit.
   */
  orphanTurnMaxWaitMinutes: number;
  /** Vision classification of asset packs (GB-022 step B). */
  packVision: {
    /** GB_PACK_VISION=off turns the background job off. */
    enabled: boolean;
    /** GB_PACK_VISION_MODEL, defaults to the agent model. */
    model: string | undefined;
    /** GB_PACK_VISION_INTERVAL_S: minimum seconds between two model calls. */
    intervalSeconds: number;
    /** GB_PACK_VISION_DAILY_MAX: model calls per day. */
    dailyMax: number;
  };
  /**
   * Composed elements of asset packs (GB-100): cars and trees drawn over several tiles. Shares the
   * model and the spacing of the vision pass.
   */
  packCompose: {
    /** GB_PACK_COMPOSE=off turns the background job off, and so does GB_PACK_VISION=off. */
    enabled: boolean;
    /** GB_PACK_COMPOSE_DAILY_MAX: model calls per day. */
    dailyMax: number;
  };
  /**
   * GB-042: serve /vendor/gb-test.js, the test hook of the games (?gbtest=1: simulated held keys and
   * game state, for QA and the Playwright smoke test). Off unless GB_TEST_HOOK=1; never set it in
   * the deployed container.
   */
  testHook: boolean;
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
    orphanTurnMaxWaitMinutes: nonNegativeIntFromEnv(env.GB_ORPHAN_TURN_MAX_WAIT_MIN, 360),
    packVision: {
      enabled: !/^(off|0|false|no)$/i.test(env.GB_PACK_VISION?.trim() ?? ''),
      model: env.GB_PACK_VISION_MODEL?.trim() || env.GB_AGENT_MODEL?.trim() || undefined,
      intervalSeconds: nonNegativeIntFromEnv(env.GB_PACK_VISION_INTERVAL_S, 20),
      dailyMax: intFromEnv(env.GB_PACK_VISION_DAILY_MAX, 150),
    },
    packCompose: {
      enabled:
        !/^(off|0|false|no)$/i.test(env.GB_PACK_COMPOSE?.trim() ?? '') &&
        !/^(off|0|false|no)$/i.test(env.GB_PACK_VISION?.trim() ?? ''),
      dailyMax: intFromEnv(env.GB_PACK_COMPOSE_DAILY_MAX, 20),
    },
    testHook: /^(1|on|true|yes)$/i.test(env.GB_TEST_HOOK?.trim() ?? ''),
    logLevel: env.LOG_LEVEL ?? 'info',
  };
}
