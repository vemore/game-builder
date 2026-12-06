import type { UsageProvider, UsageSnapshot, UsageWindow } from '../types';

export const OAUTH_USAGE_URL = 'https://api.anthropic.com/api/oauth/usage';
export const OAUTH_BETA_HEADER = 'oauth-2025-04-20';

export interface OAuthUsageProviderOptions {
  /** Returns the OAuth token. Defaults to env CLAUDE_CODE_OAUTH_TOKEN. Never logged. */
  getToken?: () => string | undefined;
  fetch?: typeof fetch;
  now?: () => Date;
  /** Minimum delay between two real requests (the endpoint is rate-limited). Default 60 s. */
  minIntervalMs?: number;
  timeoutMs?: number;
}

/**
 * Reads the subscription usage from `GET https://api.anthropic.com/api/oauth/usage`.
 * Response shape (undocumented, observed): `{ five_hour: {utilization, resets_at}, seven_day: {...} }`
 * with `utilization` in percent (0-100) and `resets_at` an ISO 8601 string.
 *
 * Fails soft: no token, 401/403 (token lacks the scope: `setup-token` tokens may not have access),
 * 429 or network errors return null. After a 401/403 the provider disables itself
 * (`disabledReason`), so the guard stops calling it.
 */
export class OAuthUsageEndpointProvider implements UsageProvider {
  readonly name = 'oauth-usage';
  disabledReason: string | null = null;
  private cached: { at: number; snapshot: UsageSnapshot | null } | null = null;
  private readonly getToken: () => string | undefined;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => Date;
  private readonly minIntervalMs: number;
  private readonly timeoutMs: number;

  constructor(options: OAuthUsageProviderOptions = {}) {
    this.getToken = options.getToken ?? (() => process.env.CLAUDE_CODE_OAUTH_TOKEN?.trim());
    this.fetchImpl = options.fetch ?? globalThis.fetch;
    this.now = options.now ?? (() => new Date());
    this.minIntervalMs = options.minIntervalMs ?? 60_000;
    this.timeoutMs = options.timeoutMs ?? 10_000;
  }

  async getUsage(signal?: AbortSignal): Promise<UsageSnapshot | null> {
    if (this.disabledReason) return null;
    const token = this.getToken();
    if (!token) return null;

    const nowMs = this.now().getTime();
    if (this.cached && nowMs - this.cached.at < this.minIntervalMs) return this.cached.snapshot;

    const timeout = AbortSignal.timeout(this.timeoutMs);
    try {
      const res = await this.fetchImpl(OAUTH_USAGE_URL, {
        headers: { Authorization: `Bearer ${token}`, 'anthropic-beta': OAUTH_BETA_HEADER },
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (res.status === 401 || res.status === 403) {
        this.disabledReason = `usage endpoint refused the token (HTTP ${res.status})`;
        return null;
      }
      if (!res.ok) {
        this.cached = { at: nowMs, snapshot: null };
        return null;
      }
      const snapshot = parseOAuthUsage(await res.json(), this.now());
      this.cached = { at: nowMs, snapshot };
      return snapshot;
    } catch {
      if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      this.cached = { at: nowMs, snapshot: null };
      return null;
    }
  }
}

/** Parse the usage endpoint payload. Returns null when no window can be read. */
export function parseOAuthUsage(body: unknown, observedAt: Date): UsageSnapshot | null {
  if (!body || typeof body !== 'object') return null;
  const o = body as Record<string, unknown>;
  const fiveHour = toWindow(o.five_hour);
  const sevenDay = toWindow(o.seven_day);
  if (!fiveHour && !sevenDay) return null;
  return {
    source: 'oauth-usage',
    observedAt,
    ...(fiveHour && { fiveHour }),
    ...(sevenDay && { sevenDay }),
  };
}

function toWindow(raw: unknown): UsageWindow | null {
  if (!raw || typeof raw !== 'object') return null;
  const w = raw as { utilization?: unknown; resets_at?: unknown };
  if (typeof w.utilization !== 'number' || !Number.isFinite(w.utilization)) return null;
  let resetsAt: Date | null = null;
  if (typeof w.resets_at === 'string') {
    const d = new Date(w.resets_at);
    if (!Number.isNaN(d.getTime())) resetsAt = d;
  }
  return { utilizationPercent: w.utilization, resetsAt };
}
