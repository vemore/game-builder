import { join } from 'node:path';
import { loadQuotaConfig } from './config';
import { QuotaGuard, type QuotaLogger } from './guard';
import { OAuthUsageEndpointProvider } from './providers/oauth-usage';
import { SdkRateLimitProvider } from './providers/sdk-rate-limit';

export * from './types';
export * from './config';
export * from './policy';
export * from './parse-reset';
export * from './guard';
export * from './providers';

export interface CreateQuotaGuardOptions {
  /** Repository root (contains config/quota.json). */
  rootDir: string;
  /** Data directory. Defaults to env GB_DATA_DIR, else <rootDir>/data. State goes to <data>/state/quota.json. */
  dataDir?: string;
  env?: NodeJS.ProcessEnv;
  logger?: QuotaLogger;
}

/**
 * Standard wiring used by apps/server: SDK rate-limit events first (free), then the OAuth usage
 * endpoint when CLAUDE_CODE_OAUTH_TOKEN is set. Feed the SDK stream with `guard.ingestSdkMessage`.
 */
export function createQuotaGuard(options: CreateQuotaGuardOptions): QuotaGuard {
  const env = options.env ?? process.env;
  const dataDir = options.dataDir ?? env.GB_DATA_DIR ?? join(options.rootDir, 'data');
  return new QuotaGuard({
    config: loadQuotaConfig(env.GB_QUOTA_CONFIG ?? join(options.rootDir, 'config', 'quota.json')),
    providers: [
      new SdkRateLimitProvider(),
      new OAuthUsageEndpointProvider({ getToken: () => env.CLAUDE_CODE_OAUTH_TOKEN?.trim() }),
    ],
    statePath: join(dataDir, 'state', 'quota.json'),
    logger: options.logger,
  });
}
