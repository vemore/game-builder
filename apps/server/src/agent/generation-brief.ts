import { join } from 'node:path';
import {
  AssetSlotsFileSchema,
  humanizeAssetName,
  type Locale,
  type Project,
} from '@game-builder/shared';
import { t } from '../i18n';
import { viewLabel } from '../util/view-label';
import { readJson } from '../util/fs';
import { describeIdeaAnswers, describeRules } from './system-prompt';
import { describeTheme, resolveThemeContext } from './theme-context';
import type { PackIndexStore } from '../assets/pack-index';

/** The hero chosen in the wizard, as the generation prompt describes it. */
async function describeHero(project: Project, gameDir: string, locale: Locale): Promise<string> {
  if (project.wizard.hero === 'generate') {
    return t(locale, 'server:brief.heroGenerate', {
      text: project.wizard['hero.customText'] ?? t(locale, 'server:brief.noAnswers'),
    });
  }
  try {
    const slots = AssetSlotsFileSchema.parse(await readJson(join(gameDir, 'assets.json')));
    const hero = slots.slots.hero;
    if (!hero) return t(locale, 'server:brief.noHero');
    if (hero.heroId || hero.assetId) {
      const base = t(locale, 'server:brief.hero', {
        name: hero.name?.[locale] ?? humanizeAssetName(hero.assetId ?? hero.heroId ?? '', locale),
        url: hero.url,
      });
      const anims = Object.entries(hero.frames ?? {})
        .filter(([, urls]) => urls.length > 0)
        .map(([name]) => name);
      const withFrames =
        anims.length > 1
          ? `${base} ${t(locale, 'server:brief.heroFrames', { anims: anims.join(', ') })}`
          : base;
      // Parts of a sheet (GB-064): the url alone would show the whole sheet.
      return hero.rects || hero.previewRect
        ? `${withFrames} ${t(locale, 'server:brief.heroSheet')}`
        : withFrames;
    }
    return t(locale, 'server:brief.upload', { url: hero.url });
  } catch {
    return t(locale, 'server:brief.noHero');
  }
}

/**
 * Variables of prompts/<lng>/generate.md ("Autre idée", GB-003): everything the child chose in the
 * wizard. Hero and style are imposed on the AI; the rules are the custom rules it proposed and
 * the child ticked.
 */
export async function buildGenerationBrief(
  project: Project,
  gameDir: string,
  locale: Locale,
  packs?: PackIndexStore,
): Promise<Record<string, string>> {
  const rules = describeRules(project, locale, true);
  const answers = describeIdeaAnswers(project);
  const theme = describeTheme(
    await resolveThemeContext(project, packs, locale),
    packs ? await packs.index() : null,
    locale,
  );
  return {
    idea: project.wizard['genre.customText'] ?? '-',
    dimension: viewLabel(project, locale),
    answers: answers || t(locale, 'server:brief.noAnswers'),
    rules: rules.length ? rules.map((r) => `- ${r}`).join('\n') : t(locale, 'server:brief.noRules'),
    style: project.style
      ? t(locale, `wizard:style.choices.${project.style}.label`, {}, project.style)
      : t(locale, 'server:brief.noStyle'),
    theme: theme.theme,
    themePacks: theme.themePacks,
    hero: await describeHero(project, gameDir, locale),
  };
}
