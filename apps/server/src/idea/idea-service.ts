import type { QuotaGuard } from '@game-builder/quota';
import {
  CUSTOM_RULES_MAX,
  CUSTOM_RULES_MIN,
  CustomRuleSchema,
  IDEA_KEYS,
  IDEA_QUESTIONS_MAX,
  IdeaQuestionSchema,
  INVENTED_THEME_ID,
  readCustomRules,
  readIdeaAnswers,
  readIdeaQuestions,
  readThemeSuggestion,
  viewOf,
  type CustomRule,
  type IdeaQuestion,
  type Locale,
  type Project,
  type ThemeSuggestion,
} from '@game-builder/shared';
import { z } from 'zod';
import { renderPrompt } from '../agent/prompts';
import type { AgentRunner } from '../agent/types';
import type { ThemeCatalog } from '../assets/theme-catalog';
import { HttpError, conflict } from '../errors';
import { t } from '../i18n';
import { viewLabel } from '../util/view-label';
import type { ProjectStore } from '../store/project-store';

export interface IdeaServiceOptions {
  store: ProjectStore;
  runner: AgentRunner;
  guard: QuotaGuard;
  /** Themes available for a style (the theme suggestion picks among them). */
  themes?: Pick<ThemeCatalog, 'list'>;
  /** Give up on one AI call after this long (ms). */
  timeoutMs?: number;
  logger?: { info(obj: unknown, msg?: string): void; warn(obj: unknown, msg?: string): void };
}

/** Loose shapes of what the AI answers; the server rebuilds ids and trims to the limits. */
const RawQuestionsSchema = z.object({
  questions: z.array(z.object({ text: z.string(), choices: z.array(z.string()) })).min(1),
});
const RawRulesSchema = z.object({
  rules: z
    .array(z.object({ label: z.string(), explain: z.string(), emoji: z.string().optional() }))
    .min(1),
});

/** The first JSON object found in a text (the AI may wrap it in a code block). */
export function extractJson(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('no JSON object in the answer');
  return JSON.parse(text.slice(start, end + 1));
}

const clip = (s: string, max: number) => {
  const v = s.replace(/\s+/g, ' ').trim();
  return v.length > max ? `${v.slice(0, max - 1).trimEnd()}…` : v;
};

export function parseQuestions(text: string): IdeaQuestion[] {
  const raw = RawQuestionsSchema.parse(extractJson(text));
  const questions = raw.questions
    .map((q) => ({
      text: clip(q.text, 200),
      choices: [...new Set(q.choices.map((c) => clip(c, 80)).filter(Boolean))].slice(0, 4),
    }))
    .filter((q) => q.text && q.choices.length >= 2)
    .slice(0, IDEA_QUESTIONS_MAX)
    .map((q, i) => IdeaQuestionSchema.parse({ id: `q${i + 1}`, ...q }));
  if (!questions.length) throw new Error('no usable question');
  return questions;
}

const RawThemeSchema = z.object({
  theme: z.string().min(1),
  description: z.string().optional(),
  reason: z.string().optional(),
  heroWords: z.array(z.string()).optional(),
});

/**
 * The AI's theme proposal, checked against the themes available: an unknown id becomes the
 * invented theme (with the AI's description), so the wizard never offers a theme it cannot build.
 */
export function parseThemeSuggestion(
  text: string,
  available: readonly string[],
  style: string,
): ThemeSuggestion {
  const raw = RawThemeSchema.parse(extractJson(text));
  const id = raw.theme.trim().toLowerCase();
  const description = clip(raw.description ?? '', 300);
  const reason = clip(raw.reason ?? '', 300);
  // Single lowercase words only: the library search matches one word at a time.
  const words = [
    ...new Set(
      (raw.heroWords ?? [])
        .map((w) => clip(w, 30).toLowerCase())
        .filter((w) => /^[\p{L}-]{2,}$/u.test(w)),
    ),
  ].slice(0, 2);
  const heroWords = words.length ? { heroWords: words } : {};
  if (available.includes(id)) return { themeId: id, reason, ...heroWords, style };
  return {
    themeId: INVENTED_THEME_ID,
    ...(description ? { customText: description } : {}),
    reason,
    ...heroWords,
    style,
  };
}

export function parseRules(text: string): CustomRule[] {
  const raw = RawRulesSchema.parse(extractJson(text));
  const rules = raw.rules
    .map((r) => ({
      label: clip(r.label, 60),
      explain: clip(r.explain, 200),
      emoji: [...(r.emoji?.trim() ?? '')].slice(0, 4).join('') || '⭐',
    }))
    .filter((r) => r.label && r.explain)
    .slice(0, CUSTOM_RULES_MAX)
    .map((r, i) => CustomRuleSchema.parse({ id: `r${i + 1}`, ...r }));
  if (rules.length < Math.min(CUSTOM_RULES_MIN, raw.rules.length) || !rules.length) {
    throw new Error('not enough usable rules');
  }
  return rules;
}

/**
 * "Autre idée" helpers (GB-003): one short AI call, without any tool, writes the questions about
 * the child's idea, then the custom rules once they are answered. Results are kept in
 * project.wizard, so reopening the wizard costs no AI call. While the quota guard pauses the AI the
 * call is refused at once (503 quota_paused): the wizard tells the child and tries again later.
 */
export class IdeaService {
  private readonly inflight = new Map<string, Promise<unknown>>();
  private readonly timeoutMs: number;

  constructor(private readonly options: IdeaServiceOptions) {
    this.timeoutMs = options.timeoutMs ?? 120_000;
  }

  /** True while an AI call for the wizard is in flight. */
  busy(): boolean {
    return this.inflight.size > 0;
  }

  async questions(
    id: string,
    locale: Locale,
    refresh = false,
  ): Promise<{ project: Project; questions: IdeaQuestion[] }> {
    const project = await this.customProject(id);
    const cached = readIdeaQuestions(project.wizard);
    if (cached.length && !refresh) return { project, questions: cached };
    return this.once(`${id}:questions`, async () => {
      const idea = project.wizard['genre.customText'];
      const text = await this.ask(
        id,
        locale,
        renderPrompt('idea-questions', locale, { idea, dimension: dimensionOf(project, locale) }),
      );
      const questions = this.parse(id, () => parseQuestions(text));
      const next = await this.options.store.setIdeaData(id, IDEA_KEYS.questions, questions, idea);
      return { project: next, questions };
    });
  }

  async rules(
    id: string,
    locale: Locale,
    refresh = false,
  ): Promise<{ project: Project; rules: CustomRule[] }> {
    const project = await this.customProject(id);
    const answers = readIdeaAnswers(project.wizard);
    if (!answers.length) throw conflict('answer the questions about the idea first');
    const cached = readCustomRules(project.wizard);
    if (cached.length && !refresh) return { project, rules: cached };
    return this.once(`${id}:rules`, async () => {
      const idea = project.wizard['genre.customText'];
      const text = await this.ask(
        id,
        locale,
        renderPrompt('idea-rules', locale, {
          idea,
          dimension: dimensionOf(project, locale),
          answers: answers.map((a) => `- ${a.question} -> ${a.answer}`).join('\n'),
        }),
      );
      const rules = this.parse(id, () => parseRules(text));
      const next = await this.options.store.setIdeaData(id, IDEA_KEYS.rules, rules, idea);
      return { project: next, rules };
    });
  }

  /**
   * The theme that fits the idea (step E): one AI call among the themes of the project's style.
   * Needs the style answer; the result is kept in `project.wizard['idea.theme']`.
   */
  async theme(
    id: string,
    locale: Locale,
    refresh = false,
  ): Promise<{ project: Project; suggestion: ThemeSuggestion }> {
    const project = await this.customProject(id);
    const style = project.wizard.style;
    if (!style || !project.dimension) throw conflict('choose a style first');
    const cached = readThemeSuggestion(project.wizard);
    if (cached && cached.style === style && !refresh) return { project, suggestion: cached };
    return this.once(`${id}:theme`, async () => {
      const idea = project.wizard['genre.customText'];
      const available = this.options.themes
        ? await this.options.themes.list({
            dimension: project.dimension!,
            style,
            genre: 'custom',
            view: viewOf(project.wizard),
          })
        : [];
      const answers = readIdeaAnswers(project.wizard);
      const text = await this.ask(
        id,
        locale,
        renderPrompt('idea-theme', locale, {
          idea,
          dimension: dimensionOf(project, locale),
          style: t(locale, `wizard:style.choices.${style}.label`, {}, style),
          answers: answers.length
            ? answers.map((a) => `- ${a.question} -> ${a.answer}`).join('\n')
            : '-',
          themes: available.length
            ? available
                .map(
                  (th) =>
                    `- ${th.id} : ${t(locale, `wizard:theme.choices.${th.id}.label`, {}, th.id)}`,
                )
                .join('\n')
            : '-',
        }),
      );
      const suggestion = this.parse(id, () =>
        parseThemeSuggestion(
          text,
          available.map((th) => th.id),
          style,
        ),
      );
      const next = await this.options.store.setIdeaData(id, IDEA_KEYS.theme, suggestion, idea);
      return { project: next, suggestion };
    });
  }

  private async customProject(id: string): Promise<Project> {
    const project = await this.options.store.get(id);
    if (project.wizard.genre !== 'custom' || !project.wizard['genre.customText']) {
      throw conflict('the project has no custom idea');
    }
    if (this.options.store.isGenerated(id)) throw conflict('game already generated');
    return project;
  }

  /** Same request twice at once (double click, two tabs): one AI call. */
  private once<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const running = this.inflight.get(key) as Promise<T> | undefined;
    if (running) return running;
    const promise = fn().finally(() => this.inflight.delete(key));
    this.inflight.set(key, promise);
    return promise;
  }

  private parse<T>(id: string, fn: () => T): T {
    try {
      return fn();
    } catch (err) {
      this.options.logger?.warn({ projectId: id, err }, 'unusable AI answer about the idea');
      throw new HttpError('internal', `unusable AI answer: ${(err as Error).message}`, {
        messageKey: 'errors:agent_failed',
      });
    }
  }

  /** One model call; refuses at once while the quota guard pauses the AI. */
  private async ask(id: string, locale: Locale, prompt: string): Promise<string> {
    const { runner, guard } = this.options;
    if (!runner.complete || (runner.isAvailable && !runner.isAvailable())) {
      throw new HttpError('internal', 'no Claude credentials', {
        status: 503,
        messageKey: 'errors:agent_unavailable',
      });
    }
    const signal = AbortSignal.timeout(this.timeoutMs);
    const decision = await guard.check(signal);
    if (!decision.go) {
      throw new HttpError('quota_paused', decision.reason ?? 'quota paused', {
        messageKey: 'errors:quota_paused',
      });
    }
    const startedAt = Date.now();
    const result = await runner.complete({
      system: renderPrompt('idea-system', locale, {}),
      prompt,
      signal,
      onSdkMessage: (m) => guard.ingestSdkMessage(m),
    });
    this.options.logger?.info(
      {
        event: 'ai_idea',
        projectId: id,
        outcome: result.outcome,
        durationMs: Date.now() - startedAt,
        ...(result.usage && { usage: result.usage }),
        ...(result.detail && { detail: result.detail }),
      },
      `ai idea call ${result.outcome}`,
    );
    if (result.outcome === 'rate_limited') {
      guard.reportRateLimitError(result.error ?? result.detail);
      throw new HttpError('quota_paused', 'usage limit reached', {
        messageKey: 'errors:quota_paused',
      });
    }
    if (result.outcome !== 'success') {
      throw new HttpError('internal', result.detail ?? result.outcome, {
        messageKey: 'errors:agent_failed',
      });
    }
    return result.text;
  }
}

function dimensionOf(project: Project, locale: Locale): string {
  return viewLabel(project, locale);
}
