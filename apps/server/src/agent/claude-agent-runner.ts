import { existsSync, mkdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  query,
  type HookCallback,
  type Options,
  type SDKMessage,
  type SDKUserMessage,
} from '@anthropic-ai/claude-agent-sdk';
import type { Project } from '@game-builder/shared';
import type { AssetIndex } from '../assets/asset-index';
import type { TemplateRegistry } from '../templates/template-registry';
import type { AnimationIndex } from '../assets/animation-index';
import type { HeroIndex } from '../assets/hero-index';
import type { PackIndexStore } from '../assets/pack-index';
import { createAssetMcpServer, ASSET_MCP_SERVER } from './asset-tools';
import type { ThemeToolDeps } from './theme-tools';
import { describeTheme, resolveThemeContext, type ThemeContext } from './theme-context';
import {
  alignPlanReport,
  createDialogMcpServer,
  DIALOG_MCP_SERVER,
  DIALOG_TOOLS,
} from './dialog-tools';
import {
  BASE_ALLOWED_TOOLS,
  BUILTIN_TOOLS,
  DISALLOWED_TOOLS,
  MODIFYING_TOOLS,
  checkToolCall,
} from './path-guard';
import { buildTurnPrompt } from './prompts';
import { buildSystemPrompt } from './system-prompt';
import {
  looksLikeRateLimit,
  usageOfResult,
  type AgentCompletionInput,
  type AgentCompletionResult,
  type AgentRunner,
  type AgentTurnInput,
  type AgentUsage,
  type AgentTurnResult,
} from './types';

export interface ClaudeAgentRunnerOptions {
  assets: AssetIndex;
  /** Animations and packs of the library (GB-022): without them the asset tools stay basic. */
  animations?: AnimationIndex;
  packs?: PackIndexStore;
  /** Hero index (GB-088): without it the companion has no hero tools. */
  heroes?: HeroIndex;
  /** Theme tools (GB-098): without them the companion cannot change the theme of the game. */
  themes?: {
    list: ThemeToolDeps['list'];
    availability: ThemeToolDeps['availability'];
    apply(projectId: string, themeId: string, customText?: string): Promise<Project>;
  };
  templates: TemplateRegistry;
  /** data/state: the Claude Code config dir (sessions) lives in data/state/claude. */
  stateDir: string;
  model?: string;
  maxTurns: number;
  env?: NodeJS.ProcessEnv;
  logger?: { warn(obj: unknown, msg?: string): void; debug?(obj: unknown, msg?: string): void };
}

/** Environment of the Claude Code child process: only what it needs, never our whole env. */
function agentEnv(base: NodeJS.ProcessEnv, stateDir: string): Record<string, string | undefined> {
  const keep = [
    'PATH',
    'LANG',
    'LC_ALL',
    'TMPDIR',
    'TZ',
    'NODE_EXTRA_CA_CERTS',
    'HTTPS_PROXY',
    'HTTP_PROXY',
    'NO_PROXY',
  ];
  const env: Record<string, string | undefined> = {};
  for (const k of keep) if (base[k] !== undefined) env[k] = base[k];
  // HOME is a throwaway empty folder: the real home (SSH keys, other projects' .env, a logged-in
  // Claude config) must never be reachable through "~" expansion. Credentials come from
  // CLAUDE_CODE_OAUTH_TOKEN or CLAUDE_CONFIG_DIR, both set explicitly below.
  const home = join(stateDir, 'agent-home');
  mkdirSync(home, { recursive: true });
  env.HOME = home;
  env.CLAUDE_CODE_OAUTH_TOKEN = base.CLAUDE_CODE_OAUTH_TOKEN;
  env.CLAUDE_CONFIG_DIR = base.CLAUDE_CONFIG_DIR ?? join(stateDir, 'claude');
  env.CLAUDE_AGENT_SDK_CLIENT_APP = 'game-builder/0.1.0';
  env.DISABLE_AUTOUPDATER = '1';
  env.DISABLE_TELEMETRY = '1';
  env.DISABLE_ERROR_REPORTING = '1';
  return env;
}

/**
 * AgentRunner backed by the Claude Agent SDK (`query()`), authenticated with the subscription
 * token (CLAUDE_CODE_OAUTH_TOKEN). The AI works in the project's game/ folder with file tools
 * only (no shell, no network) plus the in-process asset tools; a PreToolUse hook refuses any path
 * outside game/ and writes into uploads/. Permission mode "dontAsk" never prompts.
 */
export class ClaudeAgentRunner implements AgentRunner {
  constructor(private readonly options: ClaudeAgentRunnerOptions) {}

  /**
   * Credentials are either the long-lived token (CLAUDE_CODE_OAUTH_TOKEN, production) or a Claude
   * Code login stored in CLAUDE_CONFIG_DIR (local development).
   */
  isAvailable(): boolean {
    const env = agentEnv(this.options.env ?? process.env, this.options.stateDir);
    if (env.CLAUDE_CODE_OAUTH_TOKEN?.trim()) return true;
    return Boolean(
      env.CLAUDE_CONFIG_DIR && existsSync(join(env.CLAUDE_CONFIG_DIR, '.credentials.json')),
    );
  }

  async probeUsage(input: {
    signal: AbortSignal;
    onSdkMessage(message: unknown): void;
  }): Promise<void> {
    const abortController = new AbortController();
    const onAbort = () => abortController.abort(input.signal.reason);
    if (input.signal.aborted) onAbort();
    else input.signal.addEventListener('abort', onAbort, { once: true });
    try {
      const options: Options = {
        cwd: this.options.stateDir,
        abortController,
        tools: [],
        permissionMode: 'dontAsk',
        settingSources: [],
        maxTurns: 1,
        env: agentEnv(this.options.env ?? process.env, this.options.stateDir),
        ...(this.options.model && { model: this.options.model }),
      };
      for await (const message of query({ prompt: 'ok', options }) as AsyncIterable<SDKMessage>) {
        input.onSdkMessage(message);
      }
    } finally {
      input.signal.removeEventListener('abort', onAbort);
    }
  }

  async complete(input: AgentCompletionInput): Promise<AgentCompletionResult> {
    const abortController = new AbortController();
    const onAbort = () => abortController.abort(input.signal.reason);
    if (input.signal.aborted) onAbort();
    else input.signal.addEventListener('abort', onAbort, { once: true });
    let text = '';
    let usage: AgentUsage | undefined;
    try {
      const options: Options = {
        cwd: this.options.stateDir,
        abortController,
        tools: [],
        permissionMode: 'dontAsk',
        settingSources: [],
        maxTurns: 1,
        systemPrompt: input.system,
        env: agentEnv(this.options.env ?? process.env, this.options.stateDir),
        ...((input.model ?? this.options.model) && { model: input.model ?? this.options.model }),
      };
      for await (const message of query({
        prompt: input.images?.length ? imagePrompt(input.prompt, input.images) : input.prompt,
        options,
      }) as AsyncIterable<SDKMessage>) {
        input.onSdkMessage(message);
        if (message.type === 'assistant' && !message.parent_tool_use_id) {
          if (message.error === 'rate_limit') {
            return { outcome: 'rate_limited', text, error: message, detail: 'rate_limit' };
          }
          for (const block of message.message.content)
            if (block.type === 'text') text += block.text;
        } else if (message.type === 'result') {
          usage = usageOfResult(message);
          if (message.subtype === 'success' && !message.is_error) {
            const result = typeof message.result === 'string' ? message.result : '';
            return { outcome: 'success', text: text || result, ...(usage && { usage }) };
          }
          const errors = 'errors' in message ? message.errors : [];
          const detail = errors.join('; ') || message.subtype;
          const limited =
            looksLikeRateLimit(detail) ||
            ('result' in message && looksLikeRateLimit(message.result));
          return {
            outcome: limited ? 'rate_limited' : 'error',
            text,
            error: detail,
            detail,
            ...(usage && { usage }),
          };
        }
      }
      return { outcome: 'error', text, detail: 'stream ended without result' };
    } catch (err) {
      if (input.signal.aborted || abortController.signal.aborted) {
        return { outcome: 'aborted', text, error: err, detail: 'aborted' };
      }
      return {
        outcome: looksLikeRateLimit(err) ? 'rate_limited' : 'error',
        text,
        error: err,
        detail: (err as Error)?.message ?? String(err),
      };
    } finally {
      input.signal.removeEventListener('abort', onAbort);
    }
  }

  async run(input: AgentTurnInput): Promise<AgentTurnResult> {
    const first = await this.runOnce(input, input.resumeSessionId);
    // A stale session id (e.g. config dir wiped) fails before doing anything: start fresh once.
    if (first.outcome === 'error' && input.resumeSessionId && !first.finalText && !first.didWork) {
      this.options.logger?.warn(
        { detail: first.detail },
        'resume failed, starting a new AI session',
      );
      const second = await this.runOnce(input, null);
      return strip(second);
    }
    return strip(first);
  }

  private async systemPrompt(
    input: AgentTurnInput,
    themeContext: ThemeContext | null,
  ): Promise<string> {
    const { project, locale } = input;
    const meta = project.templateId ? await this.options.templates.get(project.templateId) : null;
    const theme = describeTheme(
      themeContext,
      this.options.packs ? await this.options.packs.index() : null,
      locale,
    );
    return buildSystemPrompt(project, meta, locale, Boolean(input.advanced), theme);
  }

  private async runOnce(
    input: AgentTurnInput,
    resume: string | null,
  ): Promise<AgentTurnResult & { didWork: boolean }> {
    const { gameDir, signal, project, locale } = input;
    const heroMeta =
      this.options.heroes && project.templateId
        ? await this.options.templates.get(project.templateId)
        : null;
    const themeContext = await resolveThemeContext(input.project, this.options.packs, input.locale);
    const abortController = new AbortController();
    const onAbort = () => abortController.abort(signal.reason);
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });

    // Advanced mode: once the AI has shown a plan or a question, or when the child has not
    // validated a change, the game folder is read only for the rest of the turn.
    const advanced = input.advanced;
    // A repair (GB-085) only fixes files: no plan or question tools, they would make the game
    // folder read only and the first run's work could not be fixed.
    const dialogTools = Boolean(advanced) && !input.repair;
    let dialogRaised = false;
    const readOnly = () => Boolean(advanced) && (!advanced?.allowWrite || dialogRaised);

    const guardHook: HookCallback = async (hookInput) => {
      if (hookInput.hook_event_name !== 'PreToolUse') return {};
      const modifying = MODIFYING_TOOLS.has(hookInput.tool_name);
      const reason =
        modifying && readOnly()
          ? 'The child has not validated a change yet: do not modify the game now. Answer in words, ask a question or propose a plan.'
          : checkToolCall(hookInput.tool_name, hookInput.tool_input, gameDir);
      return {
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: reason ? 'deny' : 'allow',
          ...(reason && { permissionDecisionReason: reason }),
        },
      };
    };

    const options: Options = {
      cwd: gameDir,
      abortController,
      tools: [...BUILTIN_TOOLS],
      allowedTools: dialogTools ? [...BASE_ALLOWED_TOOLS, ...DIALOG_TOOLS] : BASE_ALLOWED_TOOLS,
      disallowedTools: DISALLOWED_TOOLS,
      permissionMode: 'dontAsk',
      settingSources: [],
      mcpServers: {
        [ASSET_MCP_SERVER]: createAssetMcpServer({
          assets: this.options.assets,
          animations: this.options.animations,
          packs: this.options.packs,
          gameDir,
          themeContext,
          ...(this.options.themes && {
            theme: {
              project,
              locale,
              list: this.options.themes.list,
              availability: this.options.themes.availability,
              apply: (themeId: string, customText?: string) =>
                this.options.themes!.apply(project.id, themeId, customText),
              context: (p: Project) => resolveThemeContext(p, this.options.packs, locale),
            },
          }),
          ...(this.options.heroes && {
            hero: {
              heroes: this.options.heroes,
              packs: this.options.packs,
              project,
              locale,
              heroSlotKinds: heroMeta?.assetSlots.find((s) => s.key === 'hero')?.kinds,
            },
          }),
        }),
        ...(advanced &&
          dialogTools && {
            [DIALOG_MCP_SERVER]: createDialogMcpServer({
              onPlan: (plan) => {
                dialogRaised = true;
                input.onEvent({ type: 'plan', ...plan });
              },
              onChoices: (choices) => {
                dialogRaised = true;
                input.onEvent({ type: 'choices', choices });
              },
              ...(advanced.planItems && {
                onPlanStatus: (points) => {
                  input.onEvent({
                    type: 'plan_report',
                    items: alignPlanReport(advanced.planItems ?? [], points),
                  });
                },
              }),
            }),
          }),
      },
      hooks: { PreToolUse: [{ hooks: [guardHook] }] },
      systemPrompt: await this.systemPrompt(input, themeContext),
      includePartialMessages: true,
      maxTurns: this.options.maxTurns,
      env: agentEnv(this.options.env ?? process.env, this.options.stateDir),
      ...(this.options.model && { model: this.options.model }),
      ...(resume && { resume }),
      stderr: (data) =>
        this.options.logger?.debug?.({ stderr: data.slice(0, 500) }, 'claude stderr'),
    };

    const prompt = buildTurnPrompt(input);

    let sessionId: string | null = resume;
    let lastText = '';
    let currentText = '';
    let emittedText = false;
    let needSeparator = false;
    let streamedThisMessage = false;
    let didWork = false;
    let wroteFiles = false;
    let usage: AgentUsage | undefined;
    const toolUses = new Map<string, { name: string; path?: string }>();

    const emitText = (delta: string) => {
      if (!delta) return;
      if (needSeparator && emittedText) input.onEvent({ type: 'text', delta: '\n\n' });
      needSeparator = false;
      emittedText = true;
      input.onEvent({ type: 'text', delta });
    };

    const relPath = (p: string | undefined) => {
      if (!p) return undefined;
      const rel = relative(gameDir, join(gameDir, p.startsWith('/') ? relative(gameDir, p) : p));
      return rel && !rel.startsWith('..') ? rel : undefined;
    };

    try {
      for await (const message of query({ prompt, options }) as AsyncIterable<SDKMessage>) {
        input.onSdkMessage(message);
        if (
          'session_id' in message &&
          typeof message.session_id === 'string' &&
          message.session_id
        ) {
          sessionId = message.session_id;
        }
        switch (message.type) {
          case 'stream_event': {
            if (message.parent_tool_use_id) break;
            const ev = message.event;
            if (ev.type === 'message_start') {
              streamedThisMessage = false;
              currentText = '';
              if (emittedText) needSeparator = true;
            } else if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
              streamedThisMessage = true;
              currentText += ev.delta.text;
              emitText(ev.delta.text);
            }
            break;
          }
          case 'assistant': {
            if (message.parent_tool_use_id) break;
            if (message.error === 'rate_limit') {
              return {
                outcome: 'rate_limited',
                sessionId,
                finalText: lastText,
                error: message,
                detail: 'rate_limit',
                didWork,
              };
            }
            let text = '';
            for (const block of message.message.content) {
              if (block.type === 'text') text += block.text;
              else if (block.type === 'tool_use') {
                didWork = true;
                const name = block.name.startsWith('mcp__')
                  ? (block.name.split('__').pop() ?? block.name)
                  : block.name;
                const rawPath =
                  (block.input as { file_path?: string; path?: string } | null)?.file_path ??
                  (block.input as { path?: string } | null)?.path;
                const path = relPath(rawPath);
                toolUses.set(block.id, { name, ...(path && { path }) });
                if ((name === 'Write' || name === 'Edit') && !wroteFiles) {
                  wroteFiles = true;
                  input.onEvent({ type: 'status', phase: 'writing' });
                }
                input.onEvent({ type: 'tool', name, phase: 'start', ...(path && { path }) });
              }
            }
            if (text.trim()) {
              lastText = text;
              if (!streamedThisMessage) {
                if (emittedText) needSeparator = true;
                emitText(text);
              }
            } else if (currentText.trim()) {
              lastText = currentText;
            }
            break;
          }
          case 'user': {
            const content = message.message.content;
            if (!Array.isArray(content)) break;
            for (const block of content) {
              if (typeof block === 'object' && block && block.type === 'tool_result') {
                const used = toolUses.get(block.tool_use_id);
                if (!used) continue;
                toolUses.delete(block.tool_use_id);
                input.onEvent({
                  type: 'tool',
                  name: used.name,
                  phase: 'end',
                  ...(used.path && { path: used.path }),
                });
              }
            }
            break;
          }
          case 'result': {
            usage = usageOfResult(message);
            if (message.subtype === 'success' && !message.is_error) {
              const resultText = typeof message.result === 'string' ? message.result : '';
              return {
                outcome: 'success',
                sessionId,
                finalText: lastText || resultText,
                didWork,
                ...(usage && { usage }),
              };
            }
            const errors = 'errors' in message ? message.errors : [];
            const detail = errors.join('; ') || message.subtype;
            if (
              looksLikeRateLimit(detail) ||
              ('result' in message && looksLikeRateLimit(message.result))
            ) {
              return {
                outcome: 'rate_limited',
                sessionId,
                finalText: lastText,
                error: detail,
                detail,
                didWork,
                ...(usage && { usage }),
              };
            }
            return {
              outcome: 'error',
              sessionId,
              finalText: lastText,
              error: detail,
              detail,
              didWork,
              ...(usage && { usage }),
            };
          }
          default:
            break;
        }
      }
      return {
        outcome: 'error',
        sessionId,
        finalText: lastText,
        detail: 'stream ended without result',
        didWork,
      };
    } catch (err) {
      if (signal.aborted || abortController.signal.aborted) {
        return {
          outcome: 'aborted',
          sessionId,
          finalText: lastText,
          error: err,
          detail: 'aborted',
          didWork,
        };
      }
      if (looksLikeRateLimit(err)) {
        return {
          outcome: 'rate_limited',
          sessionId,
          finalText: lastText,
          error: err,
          detail: (err as Error).message,
          didWork,
        };
      }
      return {
        outcome: 'error',
        sessionId,
        finalText: lastText,
        error: err,
        detail: (err as Error)?.message ?? String(err),
        didWork,
      };
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  }
}

/** A single user message made of pictures then text, as streaming input of `query()`. */
export async function* imagePrompt(
  text: string,
  images: NonNullable<AgentCompletionInput['images']>,
): AsyncGenerator<SDKUserMessage> {
  yield {
    type: 'user',
    parent_tool_use_id: null,
    message: {
      role: 'user',
      content: [
        ...images.map((image) => ({
          type: 'image' as const,
          source: {
            type: 'base64' as const,
            media_type: image.mediaType,
            data: image.data,
          },
        })),
        { type: 'text' as const, text },
      ],
    },
  };
}

function strip(result: AgentTurnResult & { didWork: boolean }): AgentTurnResult {
  const { didWork: _didWork, ...rest } = result;
  return rest;
}
