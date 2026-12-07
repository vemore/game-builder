import type { Locale, PackEntry, PackIndex, PackView, Project } from '@game-builder/shared';
import type { PackIndexStore } from '../assets/pack-index';
import { t } from '../i18n';

/** Wizard id of the theme the companion draws in code (no pack behind it). */
export const INVENTED_THEME = 'invented';

/** Compatible packs listed in prompts (the tools can list them all). */
const MAX_LISTED_COMPATIBLE = 8;

/**
 * The theme of a project as the AI sees it (GB-022 step D): which packs come first and which
 * ones are compatible. `null` (no theme) keeps the old behaviour: no ordering, no scope.
 */
export interface ThemeContext {
  style: string | null;
  /** A THEME_IDS id, or `invented`. */
  themeId: string;
  /** Localized name of the theme. */
  label: string;
  /** The child's own description (invented theme, or an extra description of a pack theme). */
  description: string | null;
  views: PackView[];
  /** Pack with the most theme content; null when no pack backs the theme. */
  mainPack: string | null;
  /** Packs classified in the theme (main pack first). */
  themePacks: string[];
  /** Compatible packs outside the theme (support packs first). */
  compatiblePacks: string[];
}

/** Context of a project, or null when it has no theme. A missing pack index gives no packs. */
export async function resolveThemeContext(
  project: Project,
  packs: Pick<PackIndexStore, 'index'> | undefined,
  locale: Locale,
): Promise<ThemeContext | null> {
  const themeId = project.theme;
  if (!themeId) return null;
  const label = t(locale, `wizard:theme.choices.${themeId}.label`, {}, themeId);
  const description = project.wizard['theme.customText']?.trim() || null;
  const base: ThemeContext = {
    style: project.style,
    themeId,
    label,
    description,
    views: [],
    mainPack: null,
    themePacks: [],
    compatiblePacks: [],
  };
  if (themeId === INVENTED_THEME || !packs) return base;
  const index = await packs.index();
  const entry =
    index.themes.find((th) => th.id === themeId && th.style === project.style) ??
    (project.style
      ? undefined
      : index.themes.find((th) => th.id === themeId && th.dimension === project.dimension));
  if (!entry) return base;
  return {
    ...base,
    style: project.style ?? entry.style,
    views: entry.views,
    mainPack: entry.mainPack,
    themePacks: entry.packs,
    compatiblePacks: entry.compatiblePacks,
  };
}

function describePack(pack: PackEntry | undefined, id: string): string {
  if (!pack) return id;
  const facts = [
    pack.contents.join(', '),
    pack.tileSize ? `${pack.tileSize}px` : '',
    pack.animations ? `${pack.animations} animations` : '',
  ].filter(Boolean);
  return `${pack.name} (${id})${facts.length ? ` : ${facts.join(' ; ')}` : ''}`;
}

/** Variables `theme` and `themePacks` of the system and generation prompts. */
export function describeTheme(
  ctx: ThemeContext | null,
  index: Pick<PackIndex, 'packs'> | null,
  locale: Locale,
): { theme: string; themePacks: string } {
  if (!ctx) return { theme: t(locale, 'server:brief.noTheme'), themePacks: '-' };
  const byId = new Map((index?.packs ?? []).map((p) => [p.id, p]));
  const theme = ctx.description ? `${ctx.label} : ${ctx.description}` : ctx.label;
  if (ctx.themeId === INVENTED_THEME) {
    return { theme, themePacks: t(locale, 'server:brief.themeInvented') };
  }
  if (!ctx.themePacks.length) {
    return { theme, themePacks: t(locale, 'server:brief.themeNoPack') };
  }
  const lines = [
    t(locale, 'server:brief.themePacks', {
      packs: ctx.themePacks.map((id) => describePack(byId.get(id), id)).join(' ; '),
    }),
  ];
  const compatible = ctx.compatiblePacks.slice(0, MAX_LISTED_COMPATIBLE);
  if (compatible.length) {
    const more = ctx.compatiblePacks.length - compatible.length;
    lines.push(
      t(locale, 'server:brief.themeCompatible', {
        packs: compatible.map((id) => describePack(byId.get(id), id)).join(' ; '),
      }) + (more > 0 ? ` (+${more})` : ''),
    );
  }
  return { theme, themePacks: lines.map((l) => `- ${l}`).join('\n') };
}
