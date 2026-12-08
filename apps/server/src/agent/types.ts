import type { ChatEvent, Locale, Project } from '@game-builder/shared';

/** Events the runner may forward to the SSE stream while the AI works. */
export type AgentStreamEvent = Extract<
  ChatEvent,
  { type: 'text' | 'tool' | 'status' | 'plan' | 'choices' | 'plan_report' }
>;

/** Advanced mode (GB-005): the AI may discuss, ask, propose a plan, or act. */
export interface AdvancedTurn {
  /**
   * False when the child has not validated a change in this turn (plan being modified or
   * refused): the AI must not touch the game.
   */
  allowWrite: boolean;
  /** The child's answer to a plan, with the plan as numbered lines. */
  planAnswer?: { action: 'approve' | 'modify' | 'refuse' | 'continue'; plan: string };
  /**
   * The plan points the AI carries out in this turn (approved plan, or the points left undone by
   * the previous answer). The AI reports the status of each one with `report_plan_status`.
   */
  planItems?: string[];
}

/** Why the AI's changes of a turn were thrown away (GB-086). */
export type DiscardReason =
  'invalid' | 'error' | 'aborted' | 'quota_exceeded' | 'rate_limited' | 'advanced';

/**
 * The last changes of the AI were discarded, so its session remembers files that do not exist
 * (GB-086). Stored per project, sent once in front of the next prompt.
 */
export interface DiscardNote {
  reason: DiscardReason;
  /** English validation problems (reason `invalid`), one per line. */
  problems?: string;
}

export interface AgentTurnInput {
  project: Project;
  /** data/projects/<id>/game: the AI working directory. */
  gameDir: string;
  message: string;
  locale: Locale;
  /** Set in advanced mode only. */
  advanced?: AdvancedTurn;
  /**
   * "Autre idée" (GB-003): build the whole game on the neutral base. `brief` holds the prompt
   * variables (idea, answers, rules, style, hero...) rendered into prompts/<lng>/generate.md.
   */
  generate?: { brief: Record<string, string> };
  /**
   * GB-085: the game the AI just wrote failed validation. Same turn, same session, files kept:
   * the prompt `repair` lists the problems and asks for a fix (the answer is not shown).
   * `message` still is the child's request.
   */
  repair?: { problems: string };
  /** GB-086: the previous changes were discarded; prepended to the prompt of this run. */
  discardNote?: DiscardNote;
  /** Session to resume (per-project conversation), null for a fresh one. */
  resumeSessionId: string | null;
  signal: AbortSignal;
  onEvent(event: AgentStreamEvent): void;
  /** Every raw SDK message (fed to QuotaGuard.ingestSdkMessage). */
  onSdkMessage(message: unknown): void;
}

/** Token figures of a turn, when the SDK reports them (summed over the model calls of the turn). */
export interface AgentUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheCreationTokens?: number;
  /** Model calls the agent made during the turn. */
  numTurns?: number;
  costUsd?: number;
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
  /** Token usage reported by the SDK, for the structured turn log. */
  usage?: AgentUsage;
}

/** Usage figures of an SDK `result` message (all fields optional in practice). */
export function usageOfResult(message: unknown): AgentUsage | undefined {
  const m = message as {
    usage?: Record<string, unknown> | null;
    num_turns?: unknown;
    total_cost_usd?: unknown;
  } | null;
  const u = m?.usage;
  if (!u || typeof u !== 'object') return undefined;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  const cacheRead = num(u.cache_read_input_tokens);
  const cacheCreation = num(u.cache_creation_input_tokens);
  const turns = num(m?.num_turns);
  const cost = num(m?.total_cost_usd);
  return {
    inputTokens: num(u.input_tokens) ?? 0,
    outputTokens: num(u.output_tokens) ?? 0,
    ...(cacheRead !== undefined && { cacheReadTokens: cacheRead }),
    ...(cacheCreation !== undefined && { cacheCreationTokens: cacheCreation }),
    ...(turns !== undefined && { numTurns: turns }),
    ...(cost !== undefined && { costUsd: cost }),
  };
}

/** One short model call without tools (questions and rules about a custom idea, GB-003). */
export interface AgentCompletionInput {
  system: string;
  prompt: string;
  /** Pictures shown to the model with the prompt (vision). */
  images?: { mediaType: 'image/png'; data: string }[];
  /** Model for this call only (defaults to the runner's model). */
  model?: string;
  signal: AbortSignal;
  onSdkMessage(message: unknown): void;
}

export interface AgentCompletionResult {
  outcome: AgentOutcome;
  text: string;
  error?: unknown;
  detail?: string;
  usage?: AgentUsage;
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
  /** One short model call without any tool. Optional: absent means the idea helpers are off. */
  complete?(input: AgentCompletionInput): Promise<AgentCompletionResult>;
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
