import type { Dimension } from './project';
import type { RuleId, WizardStepId } from './wizard';
import { INVENTED_THEME_ID, THEME_IDS } from './themes';

/**
 * Previews of the wizard cards (GB-001). A preview is either a `clip` (3 to 5 second loop recorded
 * from the real templates by `npm run previews:record`: WebM + GIF fallback + JPEG poster) or an
 * `art` (hand-made SVG illustration, for choices that are not a running game).
 *
 * Files live in `apps/web/public/previews/` and are served at `/previews/<id>.<ext>`.
 */
export type PreviewKind = 'clip' | 'art' | 'scene';

export interface PreviewRef {
  id: string;
  kind: PreviewKind;
}

/** Every recorded clip: the recorder (tools/previews) has one scenario for each. */
export const PREVIEW_CLIP_IDS = [
  'genre-platformer',
  'genre-topdown',
  'genre-arcade',
  'genre-race-3d',
  'genre-explore-3d',
  // GB-127: the side race, the maze and the top-down shooter.
  'genre-race-2d',
  'genre-maze',
  'genre-shooter',
  // Each style is shown on the scene of the genre the child chose (GB-017 / GB-019).
  'style-pixel-art-platformer',
  'style-pixel-art-topdown',
  'style-pixel-art-arcade',
  'style-cartoon-platformer',
  'style-cartoon-topdown',
  'style-cartoon-arcade',
  'style-hand-drawn-platformer',
  'style-hand-drawn-topdown',
  'style-hand-drawn-arcade',
  'style-pixel-art-race-2d',
  'style-cartoon-race-2d',
  'style-hand-drawn-race-2d',
  'style-pixel-art-maze',
  'style-cartoon-maze',
  'style-hand-drawn-maze',
  'style-pixel-art-shooter',
  'style-cartoon-shooter',
  'style-hand-drawn-shooter',
  'style-low-poly-explore-3d',
  'style-low-poly-race-3d',
  'style-cartoon-3d-explore-3d',
  'style-cartoon-3d-race-3d',
  // Rules: each rule is shown on the scene of the genre (GB-036). Top-down has all six; arcade has
  // no coins and no finish line; 3D has no enemies; the 3D race has the score and the timer only.
  'rule-collect-coins-platformer',
  'rule-reach-the-end-platformer',
  'rule-enemies-platformer',
  'rule-score-platformer',
  'rule-lives-platformer',
  'rule-timer-platformer',
  'rule-collect-coins-topdown',
  'rule-reach-the-end-topdown',
  'rule-enemies-topdown',
  'rule-score-topdown',
  'rule-lives-topdown',
  'rule-timer-topdown',
  'rule-enemies-arcade',
  'rule-score-arcade',
  'rule-lives-arcade',
  'rule-timer-arcade',
  'rule-collect-coins-3d',
  'rule-reach-the-end-3d',
  'rule-score-3d',
  'rule-lives-3d',
  'rule-timer-3d',
  // The same five rules with the cartoon-3d look (outline), shown when that style is chosen (GB-077).
  'rule-collect-coins-3d-cartoon-3d',
  'rule-reach-the-end-3d-cartoon-3d',
  'rule-score-3d-cartoon-3d',
  'rule-lives-3d-cartoon-3d',
  'rule-timer-3d-cartoon-3d',
  // The race has its own scene (circuit, laps): only the score and the timer apply (GB-118).
  'rule-score-race-3d',
  'rule-timer-race-3d',
  'rule-score-race-3d-cartoon-3d',
  'rule-timer-race-3d-cartoon-3d',
  // GB-127: the side race has no finish-line rule (it always ends at the line); the maze and the
  // shooter have all six.
  'rule-collect-coins-race-2d',
  'rule-enemies-race-2d',
  'rule-score-race-2d',
  'rule-lives-race-2d',
  'rule-timer-race-2d',
  'rule-collect-coins-maze',
  'rule-reach-the-end-maze',
  'rule-enemies-maze',
  'rule-score-maze',
  'rule-lives-maze',
  'rule-timer-maze',
  'rule-collect-coins-shooter',
  'rule-reach-the-end-shooter',
  'rule-enemies-shooter',
  'rule-score-shooter',
  'rule-lives-shooter',
  'rule-timer-shooter',
] as const;
export type PreviewClipId = (typeof PREVIEW_CLIP_IDS)[number];

/** SVG illustrations drawn by hand (no running game to record). */
export const PREVIEW_ART_IDS = [
  'genre-custom',
  'hero-library',
  'hero-online',
  'hero-generate',
  'hero-upload',
  'theme-invented',
] as const;
export type PreviewArtId = (typeof PREVIEW_ART_IDS)[number];

const CLIPS: ReadonlySet<string> = new Set(PREVIEW_CLIP_IDS);
const ART: ReadonlySet<string> = new Set(PREVIEW_ART_IDS);
const THEME_ID_SET: ReadonlySet<string> = new Set(THEME_IDS);

/**
 * Scene of each genre in the style and rule clips; any other genre (custom) uses the default of
 * its dimension.
 */
const STYLE_SCENES: Record<string, string> = {
  platformer: 'platformer',
  'side-race': 'race-2d',
  'topdown-adventure': 'topdown',
  maze: 'maze',
  'topdown-shooter': 'shooter',
  arcade: 'arcade',
  'race-3d': 'race-3d',
  'explore-3d': 'explore-3d',
};

/** Scene a genre is shown on; `scene3d` is the name of the 3D scene (race and island differ per use). */
function sceneOf(
  genre: string | null | undefined,
  dimension: Dimension | null | undefined,
  scene3d: string,
  view?: string | null,
): string {
  const scene = genre ? STYLE_SCENES[genre] : undefined;
  if (scene) {
    // The rule clips of the island ('3d') are those of explore-3d; the race has its own.
    return scene3d === '3d' && scene === 'explore-3d' ? '3d' : scene;
  }
  if (dimension === '3d') return scene3d;
  // "Autre idée" in 2D: the scene of the view the child chose (GB-110).
  return view === 'topdown' ? 'topdown' : 'platformer';
}

const GENRE_CLIPS: Record<string, string> = {
  platformer: 'genre-platformer',
  'side-race': 'genre-race-2d',
  'topdown-adventure': 'genre-topdown',
  maze: 'genre-maze',
  'topdown-shooter': 'genre-shooter',
  arcade: 'genre-arcade',
  'race-3d': 'genre-race-3d',
  'explore-3d': 'genre-explore-3d',
  custom: 'genre-custom',
};

/**
 * Preview of a wizard choice, or null when it has none (custom rules written by the AI).
 * The view step shows the first genre of each view. The styles and the rules are shown
 * on the scene of the chosen `genre` (platformer, top-down, arcade, 3D island or race); "Autre
 * idée" and an unknown genre use the default scene of the `dimension`.
 */
export function previewFor(
  stepId: WizardStepId | string,
  choiceId: string,
  dimension?: Dimension | null,
  genre?: string | null,
  style?: string | null,
  view?: string | null,
): PreviewRef | null {
  let id: string | undefined;
  switch (stepId) {
    case 'view':
      // One clip per view: the first genre of each (GB-110).
      id =
        choiceId === '3d'
          ? 'genre-explore-3d'
          : choiceId === 'topdown'
            ? 'genre-topdown'
            : choiceId === 'side'
              ? 'genre-platformer'
              : undefined;
      break;
    case 'genre':
      id = GENRE_CLIPS[choiceId];
      break;
    case 'style':
      id = `style-${choiceId}-${sceneOf(genre, dimension, 'explore-3d', view)}`;
      break;
    case 'hero':
      id = `hero-${choiceId}`;
      break;
    case 'theme':
      // Pack themes are live scenes drawn by the web app (ThemeScene); only the invented one is art.
      if (choiceId === INVENTED_THEME_ID) id = 'theme-invented';
      else return THEME_ID_SET.has(choiceId) ? { id: `theme-${choiceId}`, kind: 'scene' } : null;
      break;
    case 'rules':
      id = `rule-${choiceId as RuleId}-${sceneOf(genre, dimension, '3d', view)}`;
      // The island rule clips also exist with the outline of cartoon-3d (GB-077); low-poly keeps
      // the plain ones, and the 2D styles have no variant.
      if (id.endsWith('-3d') && style === 'cartoon-3d') id += '-cartoon-3d';
      break;
    default:
      id = undefined;
  }
  if (!id) return null;
  if (CLIPS.has(id)) return { id, kind: 'clip' };
  if (ART.has(id)) return { id, kind: 'art' };
  return null;
}

/** URLs of the files of a preview (served from apps/web/public/previews). */
export function previewUrls(ref: PreviewRef): {
  webm?: string;
  gif?: string;
  poster: string;
} {
  const base = `/previews/${ref.id}`;
  // A `scene` has no file: the web app draws it live from the theme (see ThemeScene).
  return ref.kind === 'clip'
    ? { webm: `${base}.webm`, gif: `${base}.gif`, poster: `${base}.jpg` }
    : { poster: `${base}.svg` };
}
