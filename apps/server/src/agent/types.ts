import type { ChatEvent, Locale, Project } from '@game-builder/shared';

/** Events the runner may forward to the SSE stream while the AI works. */
export type AgentStreamEvent = Extract<ChatEvent, { type: 'text' | 'tool' | 'status' }>;

export interface AgentTurnInput {
  project: Project;
  /** data/projects/<id>/game: the AI working directory. */
  gameDir: string;
  message: string;
  locale: Locale;
  /** Session to resume (per-project conversation), null for a fresh one. */
  resumeSessionId: string | null;
  signal: AbortSignal;
  onEvent(event: AgentStreamEvent): void;
  /** Every raw SDK message (fed to QuotaGuard.ingestSdkMessage). */
  onSdkMessage(message: unknown): void;
}

export type AgentOutcome = 'success' | 'error' | 'rate_limited' | 'aborted';

export interface AgentTurnResult {
  outcome: AgentOutcome;
  sessionId: string | null;
  /** Text of the last assistant message (child-facing explanation). */
  finalText: string;
  /** The error (or message) that caused a failure; given to QuotaGuard.reportRateLimitError. */
  error?: unknown;
  /** English detail for logs. */
  detail?: string;
}

/** Runs one AI turn on a project. Implemented with the Agent SDK; mocked in tests. */
export interface AgentRunner {
  run(input: AgentTurnInput): Promise<AgentTurnResult>;
  /** False when the AI cannot run at all (no credentials). Optional: absent means available. */
  isAvailable?(): boolean;
  /**
   * Cheapest possible model call, only to receive the subscription usage figures
   * (`rate_limit_event`) when the guard has no measurement yet. Optional.
   */
  probeUsage?(input: { signal: AbortSignal; onSdkMessage(message: unknown): void }): Promise<void>;
}

/** Heuristic for "usage limit" / HTTP 429 failures reported as errors or text. */
export function looksLikeRateLimit(value: unknown): boolean {
  const text =
    typeof value === 'string'
      ? value
      : value instanceof Error
        ? `${value.message} ${String((value as { status?: unknown }).status ?? '')}`
        : (() => {
            try {
              return JSON.stringify(value);
            } catch {
              return String(value);
            }
          })();
  return /\b429\b|rate[ _-]?limit|usage limit|limit reached|too many requests/i.test(text ?? '');
}
