import { z } from 'zod';

/**
 * "Autre idée" (GB-003): the child describes a game of their own. The AI asks 2 or 3 questions
 * about it, then proposes custom rules the child ticks, then builds the whole game on a neutral
 * base. Everything is kept in `project.wizard` under the keys below (JSON strings).
 */
export const IDEA_KEYS = {
  /** IdeaQuestion[] written by the AI. */
  questions: 'idea.questions',
  /** IdeaAnswer[] given by the child. */
  answers: 'idea.answers',
  /** CustomRule[] written by the AI (ids r1..rn, set by the server). */
  rules: 'idea.rules',
  /** ThemeSuggestion proposed by the AI for the idea (GB-022 step E). */
  theme: 'idea.theme',
} as const;

/** A question about the idea, with ready-made answers (buttons); a free answer is always possible. */
export const IdeaQuestionSchema = z.object({
  id: z.string().regex(/^q[1-9]$/),
  text: z.string().trim().min(1).max(200),
  choices: z.array(z.string().trim().min(1).max(80)).min(2).max(4),
});
export type IdeaQuestion = z.infer<typeof IdeaQuestionSchema>;

export const IdeaAnswerSchema = z.object({
  question: z.string().trim().min(1).max(200),
  answer: z.string().trim().min(1).max(300),
});
export type IdeaAnswer = z.infer<typeof IdeaAnswerSchema>;

/** A rule made for this idea, ticked or not like the standard rules. Texts in the project language. */
export const CustomRuleSchema = z.object({
  id: z.string().regex(/^r[1-9]$/),
  label: z.string().trim().min(1).max(60),
  explain: z.string().trim().min(1).max(200),
  emoji: z.string().min(1).max(16),
});
export type CustomRule = z.infer<typeof CustomRuleSchema>;

export const IDEA_QUESTIONS_MAX = 3;
export const CUSTOM_RULES_MIN = 3;
export const CUSTOM_RULES_MAX = 6;

function readList<T>(raw: string | undefined, schema: z.ZodType<T>): T[] {
  if (!raw) return [];
  try {
    const parsed = z.array(schema).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

type Record_ = Readonly<Record<string, string | undefined>>;

export const readIdeaQuestions = (wizard: Record_): IdeaQuestion[] =>
  readList(wizard[IDEA_KEYS.questions], IdeaQuestionSchema);

export const readIdeaAnswers = (wizard: Record_): IdeaAnswer[] =>
  readList(wizard[IDEA_KEYS.answers], IdeaAnswerSchema);

export const readCustomRules = (wizard: Record_): CustomRule[] =>
  readList(wizard[IDEA_KEYS.rules], CustomRuleSchema);

/** The theme the AI proposes for a custom idea ("Autre idée"): a theme id or `invented`. */
export const ThemeSuggestionSchema = z.object({
  themeId: z.string().min(1),
  customText: z.string().max(300).optional(),
  reason: z.string().max(300),
  /** One or two words of the idea (a character: "cuisinier"), the hero search is prefilled with. */
  heroWords: z.array(z.string().min(1).max(30)).max(2).optional(),
  /** Style the suggestion was made for (a suggestion for another style is stale). */
  style: z.string(),
});
export type ThemeSuggestion = z.infer<typeof ThemeSuggestionSchema>;

export function readThemeSuggestion(wizard: Record_): ThemeSuggestion | null {
  const raw = wizard[IDEA_KEYS.theme];
  if (!raw) return null;
  try {
    const parsed = ThemeSuggestionSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
