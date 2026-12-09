import type { Dimension } from './project';
import type { TemplateId } from './template';
import { readCustomRules } from './idea';
import { INVENTED_THEME_ID, THEME_IDS } from './themes';
import { GAME_VIEWS, type GameView } from './views';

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

export const WIZARD_STEP_IDS = [
  'view',
  'genre',
  'idea',
  'style',
  'theme',
  'hero',
  'rules',
] as const;
export type WizardStepId = (typeof WIZARD_STEP_IDS)[number];

export const GENRE_IDS = [
  'platformer',
  'side-race',
  'topdown-adventure',
  'maze',
  'topdown-shooter',
  'arcade',
  'race-3d',
  'explore-3d',
  'custom',
] as const;
export type GenreId = (typeof GENRE_IDS)[number];

// STYLE_IDS now lives in themes.ts (a leaf module that assets-tools loads); re-exported here.
export { STYLE_IDS, type StyleId } from './themes';

/**
 * The four ways to get a hero (GB-002): pick it in the local library, search a free CC0 picture
 * online (downloaded by the server), let the companion draw it in code (`generate`), or send a
 * drawing / photo.
 */
export const HERO_SOURCE_IDS = ['library', 'online', 'generate', 'upload'] as const;

export const RULE_IDS = [
  'collect-coins',
  'reach-the-end',
  'enemies',
  'score',
  'lives',
  'timer',
] as const;
export type RuleId = (typeof RULE_IDS)[number];

/**
 * Answers collected so far, keyed by wizard step id. Multi-choice values are joined by ','.
 * `dimension` is not a step: the server writes it whenever `view` is answered (GB-110).
 */
export type WizardAnswers = Partial<Record<WizardStepId | 'dimension', string>>;

/**
 * The whole wizard record of a project (`project.wizard`): step answers plus extra keys such as
 * `genre.customText`, `slot.<key>` or the `idea.*` keys of a custom idea (see idea.ts).
 */
export type WizardRecord = Readonly<Record<string, string | undefined>>;

export interface WizardChoice {
  id: string;
  labelKey: string;
  explainKey: string;
  /** Emoji shown on the card until a real preview built from assets is available. */
  emoji: string;
  /** Show this choice only when the project has this dimension (any if omitted). */
  dimensions?: readonly Dimension[];
  /** Show this choice only when the project has this view (any if omitted; used by genres). */
  views?: readonly GameView[];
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
  | 'multi'
  /**
   * Questions written by the AI about the child's own idea (GB-003). The answer is the single
   * choice 'answered'; the answers themselves are stored in `idea.answers`.
   */
  | 'questions';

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
  /** Choice that carries the free text (default `custom`; `generate` for the hero step). */
  customValue?: string;
  /** An image upload is accepted as the answer (hero step). */
  allowUpload?: boolean;
  /** The step exists only when the genre answer is one of these (always if omitted). */
  genres?: readonly GenreId[];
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
    id: 'view',
    kind: 'single',
    titleKey: 'wizard:view.title',
    explainKey: 'wizard:view.explain',
    choices: [
      choice('view', 'side', '➡️'),
      choice('view', 'topdown', '🗺️'),
      choice('view', '3d', '🧊'),
    ],
  },
  {
    id: 'genre',
    kind: 'single',
    titleKey: 'wizard:genre.title',
    explainKey: 'wizard:genre.explain',
    allowCustomText: true,
    choices: [
      choice('genre', 'platformer', '🏃', {
        dimensions: ['2d'],
        views: ['side'],
        templates: ['platformer-2d'],
      }),
      // GB-127: a kart race seen from the side.
      choice('genre', 'side-race', '🏁', {
        dimensions: ['2d'],
        views: ['side'],
        templates: ['race-2d'],
      }),
      choice('genre', 'topdown-adventure', '🗺️', {
        dimensions: ['2d'],
        views: ['topdown'],
        templates: ['topdown-2d'],
      }),
      // GB-127: find the way out of a maze; shoot the waves of monsters (both seen from above).
      choice('genre', 'maze', '🌀', {
        dimensions: ['2d'],
        views: ['topdown'],
        templates: ['maze-2d'],
      }),
      choice('genre', 'topdown-shooter', '🎯', {
        dimensions: ['2d'],
        views: ['topdown'],
        templates: ['shooter-2d'],
      }),
      // The arcade games (brick breaker, dodge) are neither side nor top-down: both 2D views.
      choice('genre', 'arcade', '🕹️', {
        dimensions: ['2d'],
        views: ['side', 'topdown'],
        templates: ['arcade-canvas'],
      }),
      choice('genre', 'race-3d', '🏎️', {
        dimensions: ['3d'],
        views: ['3d'],
        templates: ['race-3d'],
      }),
      choice('genre', 'explore-3d', '🏝️', {
        dimensions: ['3d'],
        views: ['3d'],
        templates: ['explore-3d'],
      }),
      choice('genre', 'custom', '💡'),
    ],
  },
  {
    // "Autre idée" only: the AI asks 2 or 3 questions about the idea (GB-003).
    id: 'idea',
    kind: 'questions',
    titleKey: 'wizard:idea.title',
    explainKey: 'wizard:idea.explain',
    genres: ['custom'],
    choices: [choice('idea', 'answered', '💬')],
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
    // GB-022: the theme of the game inside the chosen style. The cards are the themes the server
    // finds for (dimension, style) (GET /api/themes); only "Thème inventé" is static.
    id: 'theme',
    kind: 'single',
    titleKey: 'wizard:theme.title',
    explainKey: 'wizard:theme.explain',
    allowCustomText: true,
    customValue: INVENTED_THEME_ID,
    choices: [choice('theme', INVENTED_THEME_ID, '💭')],
  },
  {
    id: 'hero',
    kind: 'single',
    titleKey: 'wizard:hero.title',
    explainKey: 'wizard:hero.explain',
    allowUpload: true,
    allowCustomText: true,
    customValue: 'generate',
    choices: [
      choice('hero', 'library', '📚'),
      // Online search only finds 2D pictures (OpenGameArt has almost no CC0 glTF models).
      choice('hero', 'online', '🌐', { dimensions: ['2d'] }),
      choice('hero', 'generate', '🎨'),
      choice('hero', 'upload', '🖼️'),
    ],
  },
  {
    id: 'rules',
    kind: 'multi',
    titleKey: 'wizard:rules.title',
    explainKey: 'wizard:rules.explain',
    choices: [
      choice('rules', 'collect-coins', '🪙', {
        templates: [
          'platformer-2d',
          'topdown-2d',
          'explore-3d',
          'race-2d',
          'maze-2d',
          'shooter-2d',
        ],
      }),
      // The side race always ends at its finish line: no "reach the end" choice there.
      choice('rules', 'reach-the-end', '🏁', {
        templates: ['platformer-2d', 'topdown-2d', 'explore-3d', 'maze-2d', 'shooter-2d'],
      }),
      choice('rules', 'enemies', '👹', {
        templates: [
          'platformer-2d',
          'topdown-2d',
          'arcade-canvas',
          'race-2d',
          'maze-2d',
          'shooter-2d',
        ],
      }),
      choice('rules', 'score', '⭐'),
      choice('rules', 'lives', '❤️', {
        templates: [
          'platformer-2d',
          'topdown-2d',
          'explore-3d',
          'arcade-canvas',
          'race-2d',
          'maze-2d',
          'shooter-2d',
        ],
      }),
      choice('rules', 'timer', '⏱️'),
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

/**
 * Folder of the neutral base used by "Autre idée" (templates/_base/game): no genre, the AI builds
 * the whole game on it and chooses the technology (GB-003). It is not a template of the catalogue.
 */
export const CUSTOM_BASE_TEMPLATE = '_base';
export type ResolvedTemplateId = TemplateId | typeof CUSTOM_BASE_TEMPLATE;

/** True when the project is a custom idea built from scratch by the AI. */
export function isCustomBuild(project: { templateId: string | null }): boolean {
  return project.templateId === CUSTOM_BASE_TEMPLATE;
}

/** Resolve the template for a set of answers, or null while genre is unknown. */
export function resolveTemplateId(answers: WizardRecord): ResolvedTemplateId | null {
  const genre = answers.genre;
  if (!genre) return null;
  if (genre === 'custom') return answers.dimension ? CUSTOM_BASE_TEMPLATE : null;
  const genreChoice = getWizardStep('genre').choices.find((c) => c.id === genre);
  return genreChoice?.templates?.[0] ?? null;
}

/** True when `step` is part of the wizard for these answers (the idea step needs "custom"). */
export function isStepVisible(step: WizardStep, answers: WizardRecord): boolean {
  if (!step.genres) return true;
  return answers.genre !== undefined && (step.genres as readonly string[]).includes(answers.genre);
}

/** The wizard steps the child goes through for these answers. */
export function wizardStepsFor(answers: WizardRecord): WizardStep[] {
  return WIZARD_STEPS.filter((s) => isStepVisible(s, answers));
}

/**
 * Choices of `step` that must be displayed given the answers so far (filters on dimension,
 * genre and the resolved template).
 */
export function visibleChoices(step: WizardStep, answers: WizardRecord): WizardChoice[] {
  const dimension = answers.dimension as Dimension | undefined;
  const view = answers.view as GameView | undefined;
  const genre = answers.genre as GenreId | undefined;
  const templateId = resolveTemplateId(answers);
  return step.choices.filter((c) => {
    if (c.dimensions && dimension && !c.dimensions.includes(dimension)) return false;
    if (c.views && view && !c.views.includes(view)) return false;
    if (c.genres && genre && !c.genres.includes(genre)) return false;
    if (
      c.templates &&
      templateId &&
      step.id !== 'genre' &&
      !(c.templates as readonly string[]).includes(templateId)
    ) {
      return false;
    }
    return true;
  });
}

/**
 * Ids a step accepts given the answers so far. With "Autre idée", the rules are the custom rules
 * the AI proposed (`idea.rules`) instead of the catalogue.
 */
export function validChoiceIds(step: WizardStep, answers: WizardRecord): string[] {
  if (step.id === 'rules' && answers.genre === 'custom') {
    return readCustomRules(answers).map((r) => r.id);
  }
  // Pack themes depend on the packs installed: the server checks that one exists for the style.
  if (step.id === 'theme') return [...THEME_IDS, INVENTED_THEME_ID];
  if (step.id === 'view') return [...GAME_VIEWS];
  return visibleChoices(step, answers).map((c) => c.id);
}

/** True when `value` is a valid answer for `step` given previous answers. */
export function isValidAnswer(step: WizardStep, value: string, answers: WizardRecord): boolean {
  if (!isStepVisible(step, answers)) return false;
  const ids = validChoiceIds(step, answers);
  if (step.kind !== 'multi') return ids.includes(value);
  return answerIds(value).every((v) => ids.includes(v));
}
