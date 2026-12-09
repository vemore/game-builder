import { viewOf, type Locale, type Project } from '@game-builder/shared';
import { t } from '../i18n';

/**
 * How a project is seen, for the prompts (GB-110): "2D, vue de côté", "2D, vue du dessus" or
 * "3D". A 2D project without a known view (older arcade or "Autre idée") stays "2D".
 */
export function viewLabel(
  project: Pick<Project, 'dimension' | 'genre' | 'wizard'>,
  locale: Locale,
): string {
  const view = viewOf({ ...project.wizard, genre: project.genre, dimension: project.dimension });
  if (view) return t(locale, `server:view.${view}`);
  return project.dimension === '3d' ? '3D' : '2D';
}
