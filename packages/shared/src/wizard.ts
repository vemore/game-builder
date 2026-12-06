import type { Dimension } from './project';
import type { TemplateId } from './template';

/**
 * Wizard step catalogue. Pure data: ids, i18n keys and which templates match. The UI renders it
 * and the server validates answers with it. No user-facing text lives here (only i18n keys).
 *
 * i18n key convention (namespace "wizard", file apps/web/src/locales/<lng>/wizard.json):
 *   step title    : wizard:<stepId>.title
 *   step help     : wizard:<stepId>.explain
 *   choice label  : wizard:<stepId>.choices.<choiceId>.label
 *   choice help   : wizard:<stepId>.choices.<choiceId>.explain   (one simple sentence + example)
 */

export const WIZARD_STEP_IDS = ['dimension', 'genre', 'style', 'hero', 'rules'] as const;
export type WizardStepId = (typeof WIZARD_STEP_IDS)[number];

export const GENRE_IDS = [
  'platformer',
  'topdown-adventure',
  'arcade',
  'race-3d',
  'explore-3d',
  'custom',
] as const;
export type GenreId = (typeof GENRE_IDS)[number];

export const STYLE_IDS = ['pixel-art', 'cartoon', 'hand-drawn', 'low-poly', 'cartoon-3d'] as const;
export type StyleId = (typeof STYLE_IDS)[number];

export const HERO_SOURCE_IDS = ['library', 'upload'] as const;

export const RULE_IDS = [
  'collect-coins',
  'reach-the-end',
  'enemies',
  'score',
  'lives',
  'timer',
] as const;
export type RuleId = (typeof RULE_IDS)[number];

/** Answers collected so far, keyed by wizard step id. Multi-choice values are joined by ','. */
export type WizardAnswers = Partial<Record<WizardStepId, string>>;

export interface WizardChoice {
  id: string;
  labelKey: string;
  explainKey: string;
  /** Emoji shown on the card until a real preview built from assets is available. */
  emoji: string;
  /** Show this choice only when the project has this dimension (any if omitted). */
  dimensions?: readonly Dimension[];
  /** Show this choice only when the genre answer is one of these (any if omitted). */
  genres?: readonly GenreId[];
  /**
   * Templates this choice is compatible with (any if omitted). Used by resolveTemplateId and to
   * hide choices that no remaining template supports.
   */
  templates?: readonly TemplateId[];
  /** Optional asset search hint (tags) to build the card preview from real assets. */
  previewTags?: readonly string[];
}

export type WizardStepKind =
  /** Exactly one choice. */
  | 'single'
  /** Zero or more choices (answer = ids joined by ','). */
  | 'multi';

export interface WizardStep {
  id: WizardStepId;
  kind: WizardStepKind;
  titleKey: string;
  explainKey: string;
  choices: readonly WizardChoice[];
  /**
   * The "custom" choice of this step takes a free text (handled by the AI). The text is sent as
   * `customText` and stored in project.wizard["<stepId>.customText"].
   */
  allowCustomText?: boolean;
  /** An image upload is accepted as the answer (hero step). */
  allowUpload?: boolean;
}

const key = (step: WizardStepId, choice: string, part: 'label' | 'explain') =>
  `wizard:${step}.choices.${choice}.${part}`;

const choice = (
  step: WizardStepId,
  id: string,
  emoji: string,
  extra: Omit<WizardChoice, 'id' | 'labelKey' | 'explainKey' | 'emoji'> = {},
): WizardChoice => ({
  id,
  emoji,
  labelKey: key(step, id, 'label'),
  explainKey: key(step, id, 'explain'),
  ...extra,
});

export const WIZARD_STEPS: readonly WizardStep[] = [
  {
    id: 'dimension',
    kind: 'single',
    titleKey: 'wizard:dimension.title',
    explainKey: 'wizard:dimension.explain',
    choices: [choice('dimension', '2d', '🟦'), choice('dimension', '3d', '🧊')],
  },
  {
    id: 'genre',
    kind: 'single',
    titleKey: 'wizard:genre.title',
    explainKey: 'wizard:genre.explain',
    allowCustomText: true,
    choices: [
      choice('genre', 'platformer', '🏃', { dimensions: ['2d'], templates: ['platformer-2d'] }),
      choice('genre', 'topdown-adventure', '🗺️', { dimensions: ['2d'], templates: ['topdown-2d'] }),
      choice('genre', 'arcade', '🕹️', { dimensions: ['2d'], templates: ['arcade-canvas'] }),
      choice('genre', 'race-3d', '🏎️', { dimensions: ['3d'], templates: ['explore-3d'] }),
      choice('genre', 'explore-3d', '🏝️', { dimensions: ['3d'], templates: ['explore-3d'] }),
      choice('genre', 'custom', '💡'),
    ],
  },
  {
    id: 'style',
    kind: 'single',
    titleKey: 'wizard:style.title',
    explainKey: 'wizard:style.explain',
    choices: [
      choice('style', 'pixel-art', '👾', { dimensions: ['2d'], previewTags: ['pixel'] }),
      choice('style', 'cartoon', '🎨', { dimensions: ['2d'], previewTags: ['cartoon'] }),
      choice('style', 'hand-drawn', '✏️', { dimensions: ['2d'], previewTags: ['sketch'] }),
      choice('style', 'low-poly', '🔺', { dimensions: ['3d'], previewTags: ['lowpoly'] }),
      choice('style', 'cartoon-3d', '🧸', { dimensions: ['3d'], previewTags: ['cartoon'] }),
    ],
  },
  {
    id: 'hero',
    kind: 'single',
    titleKey: 'wizard:hero.title',
    explainKey: 'wizard:hero.explain',
    allowUpload: true,
    choices: [choice('hero', 'library', '📚'), choice('hero', 'upload', '🖼️')],
  },
  {
    id: 'rules',
    kind: 'multi',
    titleKey: 'wizard:rules.title',
    explainKey: 'wizard:rules.explain',
    choices: [
      choice('rules', 'collect-coins', '🪙', {
        templates: ['platformer-2d', 'topdown-2d', 'explore-3d'],
      }),
      choice('rules', 'reach-the-end', '🏁', { templates: ['platformer-2d', 'explore-3d'] }),
      choice('rules', 'enemies', '👹', {
        templates: ['platformer-2d', 'topdown-2d', 'arcade-canvas'],
      }),
      choice('rules', 'score', '⭐'),
      choice('rules', 'lives', '❤️'),
      choice('rules', 'timer', '⏱️', { templates: ['explore-3d', 'arcade-canvas', 'topdown-2d'] }),
    ],
  },
];

export function getWizardStep(id: WizardStepId): WizardStep {
  const step = WIZARD_STEPS.find((s) => s.id === id);
  if (!step) throw new Error(`Unknown wizard step: ${id}`);
  return step;
}

/** Split a stored answer into choice ids. */
export function answerIds(answer: string | undefined): string[] {
  return answer ? answer.split(',').filter(Boolean) : [];
}

/** Template used when the genre is "custom": a minimal base the AI then reshapes. */
export const CUSTOM_GENRE_FALLBACK: Record<Dimension, TemplateId> = {
  '2d': 'arcade-canvas',
  '3d': 'explore-3d',
};

/** Resolve the template for a set of answers, or null while genre is unknown. */
export function resolveTemplateId(answers: WizardAnswers): TemplateId | null {
  const dimension = answers.dimension as Dimension | undefined;
  const genre = answers.genre;
  if (!genre) return null;
  if (genre === 'custom') return dimension ? CUSTOM_GENRE_FALLBACK[dimension] : null;
  const genreChoice = getWizardStep('genre').choices.find((c) => c.id === genre);
  return genreChoice?.templates?.[0] ?? null;
}

/**
 * Choices of `step` that must be displayed given the answers so far (filters on dimension,
 * genre and the resolved template).
 */
export function visibleChoices(step: WizardStep, answers: WizardAnswers): WizardChoice[] {
  const dimension = answers.dimension as Dimension | undefined;
  const genre = answers.genre as GenreId | undefined;
  const templateId = resolveTemplateId(answers);
  return step.choices.filter((c) => {
    if (c.dimensions && dimension && !c.dimensions.includes(dimension)) return false;
    if (c.genres && genre && !c.genres.includes(genre)) return false;
    if (c.templates && templateId && step.id !== 'genre' && !c.templates.includes(templateId)) {
      return false;
    }
    return true;
  });
}

/** True when `value` is a valid answer for `step` given previous answers. */
export function isValidAnswer(step: WizardStep, value: string, answers: WizardAnswers): boolean {
  const ids = visibleChoices(step, answers).map((c) => c.id);
  if (step.kind === 'single') return ids.includes(value);
  return answerIds(value).every((v) => ids.includes(v));
}
