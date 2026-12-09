import {
  THEME_IDS,
  isCustomBuild,
  viewOf,
  viewsFor,
  type Locale,
  type Project,
  type ThemeChoice,
  type ThemeListQuery,
} from '@game-builder/shared';
import { t } from '../i18n';
import { INVENTED_THEME, type ThemeContext } from './theme-context';

/**
 * Theme tools of the companion (GB-098): `list_themes` and `set_theme`. Changing the theme goes
 * through the same service as the studio panel and the wizard (`ProjectStore.applyThemeInTurn`,
 * the GB-070 repaint), without committing: the end of the turn commits `project.json` and
 * `game/` as one step, and a cancelled turn discards them.
 */

/** What the tools need from the server; the real ones come from the store and the catalogue. */
export interface ThemeToolDeps {
  /** The project as the turn started; the tools replace it after a change (see `ThemeToolState`). */
  project: Project;
  locale: Locale;
  list(query: ThemeListQuery): Promise<ThemeChoice[]>;
  /** Why a pack theme can or cannot be used (the same check as the wizard route). */
  availability(
    style: string | undefined,
    id: string,
    views?: readonly ('side' | 'topdown' | '3d')[],
  ): Promise<'ok' | 'no_style' | 'wrong_view'>;
  /** Change the theme of the game (repaint, no commit): returns the new project. */
  apply(themeId: string, customText?: string): Promise<Project>;
  /** Theme context of a project, as the search tools read it. */
  context(project: Project): Promise<ThemeContext | null>;
}

/** Mutable part shared with the other asset tools: both follow a theme change within a turn. */
export interface ThemeToolState {
  project: Project;
  themeContext: ThemeContext | null;
}

const NOTE_CATALOGUE =
  'The colours, the ground, the enemies, the items and the scenery now follow the new theme, ' +
  'except what the child changed. The game reloads at the end of the turn and the child can ' +
  'undo this change from the step history. Tell the child what changed.';
const NOTE_INVENTED =
  'Invented theme: there is no image pack. Draw the scenery, the enemies and the items in code, ' +
  'in the style of the game, following the description.';
const NOTE_CUSTOM =
  'You wrote this game yourself, so its pictures did not change: only the theme of the project ' +
  'did. Replace the images of the game yourself with those of the packs of the new theme ' +
  '(search_assets with scope "theme"), and keep the code working.';

const nameOf = (locale: Locale, id: string) =>
  t(locale, `wizard:theme.choices.${id}.label`, {}, id);

function queryOf(project: Project): ThemeListQuery {
  const view = viewOf({ ...project.wizard, genre: project.genre, dimension: project.dimension });
  return {
    ...(project.dimension && { dimension: project.dimension }),
    ...(project.style && { style: project.style }),
    ...(project.genre && { genre: project.genre }),
    ...(view && { view }),
  };
}

/** list_themes: the themes the game can take (its style, its view), read only. */
export async function listThemes(deps: ThemeToolDeps, state: ThemeToolState) {
  const { project } = state;
  const themes = await deps.list(queryOf(project));
  return {
    current: project.theme ? { id: project.theme, name: nameOf(deps.locale, project.theme) } : null,
    themes: themes.map((th) => ({
      id: th.id,
      name: nameOf(deps.locale, th.id),
      views: th.views,
      mainPack: th.mainPack,
    })),
    invented: {
      id: INVENTED_THEME,
      name: nameOf(deps.locale, INVENTED_THEME),
      note: 'No image pack: you draw everything in code. Give a description.',
    },
  };
}

/**
 * set_theme: change the theme of the game. Refuses a theme the style or the view of the game does
 * not have (same rule and same reasons as the wizard route).
 */
export async function setTheme(
  deps: ThemeToolDeps,
  state: ThemeToolState,
  args: { themeId: string; description?: string },
) {
  const { project } = state;
  const { themeId } = args;
  const invented = themeId === INVENTED_THEME;
  if (!invented && !(THEME_IDS as readonly string[]).includes(themeId)) {
    return { error: `Unknown theme id: ${themeId}. Use list_themes to see the themes available.` };
  }
  if (!project.style || !project.dimension) {
    return { error: 'This game has no style yet: its theme cannot change.' };
  }
  if (!invented) {
    const view = viewOf({ ...project.wizard, genre: project.genre, dimension: project.dimension });
    const found = await deps.availability(
      project.style,
      themeId,
      viewsFor(project.genre ?? undefined, project.dimension, view),
    );
    if (found === 'no_style') {
      return {
        error: `Theme ${themeId} does not exist for the style ${project.style}: use list_themes.`,
      };
    }
    if (found === 'wrong_view') {
      return {
        error: `Theme ${themeId} has no pictures for the view of this game (${view ?? project.dimension}): use list_themes.`,
      };
    }
  }
  const previousTheme = project.theme;
  const description = invented ? args.description?.trim() : undefined;
  const next = await deps.apply(themeId, description);
  state.project = next;
  state.themeContext = await deps.context(next);
  const custom = isCustomBuild(next);
  return {
    ok: true,
    theme: { id: themeId, name: nameOf(deps.locale, themeId) },
    ...(previousTheme && previousTheme !== themeId && { previousTheme }),
    kind: custom ? ('custom' as const) : ('catalogue' as const),
    ...(invented && description && { description }),
    note: [custom ? NOTE_CUSTOM : NOTE_CATALOGUE, invented ? NOTE_INVENTED : null]
      .filter(Boolean)
      .join(' '),
  };
}
