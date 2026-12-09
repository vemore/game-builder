import { z } from 'zod';
import type { Dimension } from './project';

/**
 * Views of a game (GB-110), chosen in the first wizard step: 2D seen from the side, 2D seen from
 * above, or 3D. Same values as the hero views and the pack views (without `ui`). The project
 * `dimension` is derived from the view; no `view` field is stored on the project itself, it lives
 * in `project.wizard.view` and is computed with {@link viewOf} for older projects.
 */
export const GAME_VIEWS = ['side', 'topdown', '3d'] as const;
export const GameViewSchema = z.enum(GAME_VIEWS);
export type GameView = z.infer<typeof GameViewSchema>;

/** Dimension of a view: both 2D views give '2d'. */
export function dimensionOfView(view: GameView): Dimension {
  return view === '3d' ? '3d' : '2d';
}

/** Views each genre can be played in ("custom" accepts every view). */
export const GENRE_VIEWS: Readonly<Record<string, readonly GameView[]>> = {
  platformer: ['side'],
  'topdown-adventure': ['topdown'],
  arcade: ['side', 'topdown'],
  'race-3d': ['3d'],
  'explore-3d': ['3d'],
  custom: ['side', 'topdown', '3d'],
};

function isView(v: unknown): v is GameView {
  return typeof v === 'string' && (GAME_VIEWS as readonly string[]).includes(v);
}

/**
 * View of a project: the view answered in the wizard, otherwise deduced from the genre when it has
 * a single view (projects created before GB-110), otherwise `3d` for a 3D game. Undefined for an
 * older arcade or "Autre idée" 2D project: callers then accept every 2D view, as before.
 */
export function viewOf(
  r:
    | { view?: string | null; genre?: string | null; dimension?: string | null }
    | Readonly<Record<string, string | null | undefined>>,
): GameView | undefined {
  if (isView(r.view)) return r.view;
  const genre = r.genre ?? undefined;
  const byGenre = genre ? GENRE_VIEWS[genre] : undefined;
  if (genre !== 'custom' && byGenre?.length === 1) return byGenre[0];
  if (r.dimension === '3d') return '3d';
  return undefined;
}

/**
 * Views a project accepts (themes, heroes): the known view alone, otherwise the views of its
 * genre / dimension (every view of the dimension for "Autre idée" and unknown genres).
 */
export function viewsFor(
  genre: string | undefined,
  dimension: '2d' | '3d' | undefined,
  view?: GameView,
): GameView[] {
  if (view) return [view];
  switch (genre) {
    case 'platformer':
      return ['side'];
    case 'topdown-adventure':
      return ['topdown'];
    case 'arcade':
      return ['side', 'topdown'];
    case 'race-3d':
    case 'explore-3d':
      return ['3d'];
    default:
      if (dimension === '3d') return ['3d'];
      if (dimension === '2d') return ['side', 'topdown'];
      return ['side', 'topdown', '3d'];
  }
}

/** The record with `dimension` kept consistent with its `view` (unchanged without a valid view). */
export function withDerivedDimension<T extends Record<string, string | undefined>>(r: T): T {
  if (!isView(r.view)) return r;
  return { ...r, dimension: dimensionOfView(r.view) };
}
