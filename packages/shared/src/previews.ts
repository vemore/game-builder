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
  'style-low-poly-explore-3d',
  'style-low-poly-race-3d',
  'style-cartoon-3d-explore-3d',
  'style-cartoon-3d-race-3d',
  'rule-collect-coins-2d',
  'rule-reach-the-end-2d',
  'rule-enemies-2d',
  'rule-score-2d',
  'rule-lives-2d',
  'rule-timer-2d',
  'rule-collect-coins-3d',
  'rule-reach-the-end-3d',
  'rule-score-3d',
  'rule-lives-3d',
  'rule-timer-3d',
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

/** Scene of each genre in the style clips; any other genre (custom) uses the default of its dimension. */
const STYLE_SCENES: Record<string, string> = {
  platformer: 'platformer',
  'topdown-adventure': 'topdown',
  arcade: 'arcade',
  'race-3d': 'race-3d',
  'explore-3d': 'explore-3d',
};

const GENRE_CLIPS: Record<string, string> = {
  platformer: 'genre-platformer',
  'topdown-adventure': 'genre-topdown',
  arcade: 'genre-arcade',
  'race-3d': 'genre-race-3d',
  'explore-3d': 'genre-explore-3d',
  custom: 'genre-custom',
};

/**
 * Preview of a wizard choice, or null when it has none (custom rules written by the AI).
 * `dimension` picks the scene of the rules (2D platformer or 3D island); the dimension step shows
 * the first genre of each dimension. The styles are shown on the scene of the chosen `genre`.
 */
export function previewFor(
  stepId: WizardStepId | string,
  choiceId: string,
  dimension?: Dimension | null,
  genre?: string | null,
): PreviewRef | null {
  let id: string | undefined;
  switch (stepId) {
    case 'dimension':
      id =
        choiceId === '3d' ? 'genre-explore-3d' : choiceId === '2d' ? 'genre-platformer' : undefined;
      break;
    case 'genre':
      id = GENRE_CLIPS[choiceId];
      break;
    case 'style':
      id = `style-${choiceId}-${(genre && STYLE_SCENES[genre]) || (dimension === '3d' ? 'explore-3d' : 'platformer')}`;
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
      id = `rule-${choiceId as RuleId}-${dimension === '3d' ? '3d' : '2d'}`;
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
