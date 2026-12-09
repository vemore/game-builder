import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  GENRE_IDS,
  TEMPLATE_IDS,
  WIZARD_STEPS,
  isValidAnswer,
  resolveTemplateId,
  visibleChoices,
  getWizardStep,
  computeWizardValues,
  isStepVisible,
  wizardStepsFor,
  readCustomRules,
  CUSTOM_BASE_TEMPLATE,
  IDEA_KEYS,
  INVENTED_THEME_ID,
  THEME_IDS,
  WIZARD_STEP_IDS,
  previewFor,
  validChoiceIds,
  type CustomRule,
  type TemplateMeta,
} from '../src';

const localesDir = resolve(__dirname, '../../../apps/web/src/locales');

function loadNs(lng: string, ns: string): Record<string, unknown> {
  return JSON.parse(readFileSync(resolve(localesDir, lng, `${ns}.json`), 'utf8'));
}

function lookup(tree: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((node, part) => {
    return node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined;
  }, tree);
}

function flatten(tree: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([k, v]) =>
    v && typeof v === 'object'
      ? flatten(v as Record<string, unknown>, `${prefix}${k}.`)
      : [`${prefix}${k}`],
  );
}

describe('wizard catalogue', () => {
  it('resolves templates from answers', () => {
    expect(resolveTemplateId({})).toBeNull();
    expect(resolveTemplateId({ dimension: '2d', genre: 'platformer' })).toBe('platformer-2d');
    expect(resolveTemplateId({ dimension: '2d', genre: 'topdown-adventure' })).toBe('topdown-2d');
    expect(resolveTemplateId({ dimension: '3d', genre: 'race-3d' })).toBe('race-3d');
    expect(resolveTemplateId({ dimension: '3d', genre: 'explore-3d' })).toBe('explore-3d');
    // "Autre idée" never falls back to a genre template: the neutral base (GB-003).
    expect(resolveTemplateId({ dimension: '2d', genre: 'custom' })).toBe(CUSTOM_BASE_TEMPLATE);
    expect(resolveTemplateId({ dimension: '3d', genre: 'custom' })).toBe(CUSTOM_BASE_TEMPLATE);
  });

  it('shows the idea step only for a custom idea', () => {
    const idea = getWizardStep('idea');
    expect(isStepVisible(idea, { dimension: '2d', genre: 'platformer' })).toBe(false);
    expect(isStepVisible(idea, { dimension: '2d', genre: 'custom' })).toBe(true);
    expect(wizardStepsFor({ genre: 'arcade' }).map((s) => s.id)).toEqual([
      'view',
      'genre',
      'style',
      'theme',
      'hero',
      'rules',
    ]);
    expect(wizardStepsFor({ genre: 'custom' }).map((s) => s.id)).toContain('idea');
    expect(isValidAnswer(idea, 'answered', { genre: 'custom' })).toBe(true);
    expect(isValidAnswer(idea, 'answered', { genre: 'arcade' })).toBe(false);
  });

  it('validates the custom rules of an idea instead of the catalogue', () => {
    const rules = getWizardStep('rules');
    const custom: CustomRule[] = [
      { id: 'r1', label: 'Servir vite', explain: 'Les clients partent.', emoji: '🥞' },
      { id: 'r2', label: 'Pourboires', explain: 'Des pièces en plus.', emoji: '🪙' },
    ];
    const answers = {
      dimension: '2d',
      genre: 'custom',
      [IDEA_KEYS.rules]: JSON.stringify(custom),
    };
    expect(readCustomRules(answers)).toEqual(custom);
    expect(isValidAnswer(rules, 'r1,r2', answers)).toBe(true);
    expect(isValidAnswer(rules, '', answers)).toBe(true);
    expect(isValidAnswer(rules, 'enemies', answers)).toBe(false);
    expect(readCustomRules({ [IDEA_KEYS.rules]: 'not json' })).toEqual([]);
  });

  it('every genre choice maps to a known template', () => {
    for (const choice of getWizardStep('genre').choices) {
      expect(GENRE_IDS).toContain(choice.id);
      for (const t of choice.templates ?? []) expect(TEMPLATE_IDS).toContain(t);
    }
  });

  it('filters choices by dimension and template', () => {
    const genre = getWizardStep('genre');
    expect(visibleChoices(genre, { dimension: '3d' }).map((c) => c.id)).toEqual([
      'race-3d',
      'explore-3d',
      'custom',
    ]);
    const style = getWizardStep('style');
    expect(visibleChoices(style, { dimension: '2d' }).map((c) => c.id)).toEqual([
      'pixel-art',
      'cartoon',
      'hand-drawn',
    ]);
    // GB-029: both 3D styles are offered, for both 3D genres.
    for (const genreId of ['race-3d', 'explore-3d', 'custom'] as const) {
      expect(
        visibleChoices(style, { dimension: '3d', genre: genreId }).map((c) => c.id),
        genreId,
      ).toEqual(['low-poly', 'cartoon-3d']);
    }
    const rules = getWizardStep('rules');
    const arcade = visibleChoices(rules, { dimension: '2d', genre: 'arcade' }).map((c) => c.id);
    expect(arcade).not.toContain('collect-coins');
    expect(arcade).toContain('enemies');
    // GB-118: a race has a score and a timer only; the island keeps the lives.
    const ids = (genre: string) =>
      visibleChoices(rules, { dimension: '3d', genre, view: '3d' }).map((c) => c.id);
    expect(ids('race-3d')).toEqual(['score', 'timer']);
    expect(ids('explore-3d')).toContain('lives');
    expect(ids('explore-3d')).toContain('collect-coins');
  });

  it('starts with the view step and its three cards (GB-110)', () => {
    expect(WIZARD_STEPS[0]?.id).toBe('view');
    expect(WIZARD_STEPS[0]?.choices.map((c) => c.id)).toEqual(['side', 'topdown', '3d']);
  });

  it('lists the genres of each view (GB-110)', () => {
    const genre = getWizardStep('genre');
    const ids = (view: string) =>
      visibleChoices(genre, { view, dimension: view === '3d' ? '3d' : '2d' }).map((c) => c.id);
    expect(ids('side')).toEqual(['platformer', 'side-race', 'arcade', 'custom']);
    expect(ids('topdown')).toEqual([
      'topdown-adventure',
      'maze',
      'topdown-shooter',
      'arcade',
      'custom',
    ]);
    expect(ids('3d')).toEqual(['race-3d', 'explore-3d', 'custom']);
    expect(isValidAnswer(genre, 'platformer', { view: 'topdown', dimension: '2d' })).toBe(false);
    expect(isValidAnswer(genre, 'arcade', { view: 'topdown', dimension: '2d' })).toBe(true);
    expect(isValidAnswer(genre, 'arcade', { view: 'side', dimension: '2d' })).toBe(true);
  });

  it('validates answers', () => {
    const rules = getWizardStep('rules');
    const answers = { dimension: '2d', genre: 'platformer' } as const;
    expect(isValidAnswer(rules, 'enemies,score', answers)).toBe(true);
    expect(isValidAnswer(rules, 'enemies,bogus', answers)).toBe(false);
    expect(isValidAnswer(getWizardStep('view'), '4d', {})).toBe(false);
    expect(isValidAnswer(getWizardStep('view'), '2d', {})).toBe(false);
    for (const v of ['side', 'topdown', '3d'])
      expect(isValidAnswer(getWizardStep('view'), v, {})).toBe(true);
  });

  it('has FR and EN strings for every catalogue key, with identical key sets', () => {
    for (const lng of ['fr', 'en']) {
      const wizard = loadNs(lng, 'wizard');
      for (const step of WIZARD_STEPS) {
        for (const k of [
          step.titleKey,
          step.explainKey,
          ...step.choices.flatMap((c) => [c.labelKey, c.explainKey]),
        ]) {
          const [ns, path] = k.split(':');
          expect(ns).toBe('wizard');
          const value = lookup(wizard, path as string);
          expect(typeof value, `${lng} ${k}`).toBe('string');
        }
      }
    }
  });

  it('has the theme step between the style and the hero (GB-022)', () => {
    expect(WIZARD_STEP_IDS).toEqual(['view', 'genre', 'idea', 'style', 'theme', 'hero', 'rules']);
    const steps = wizardStepsFor({ dimension: '2d', genre: 'platformer' }).map((s) => s.id);
    expect(steps).toEqual(['view', 'genre', 'style', 'theme', 'hero', 'rules']);
    const theme = getWizardStep('theme');
    expect(theme).toMatchObject({ kind: 'single', allowCustomText: true, customValue: 'invented' });
    // The only static card is the invented theme; the pack themes come from the server.
    expect(theme.choices.map((c) => c.id)).toEqual([INVENTED_THEME_ID]);
    expect(validChoiceIds(theme, { dimension: '2d', style: 'pixel-art' })).toEqual([
      ...THEME_IDS,
      INVENTED_THEME_ID,
    ]);
    expect(isValidAnswer(theme, 'forest', {})).toBe(true);
    expect(isValidAnswer(theme, 'invented', {})).toBe(true);
    expect(isValidAnswer(theme, 'lava-castle', {})).toBe(false);
  });

  it('previews a theme as a live scene, the invented one as an illustration', () => {
    expect(previewFor('theme', 'forest')).toEqual({ id: 'theme-forest', kind: 'scene' });
    expect(previewFor('theme', 'invented')).toEqual({ id: 'theme-invented', kind: 'art' });
    expect(previewFor('theme', 'nope')).toBeNull();
  });

  it('has FR and EN names for every theme id, and a title for the step', () => {
    for (const lng of ['fr', 'en']) {
      const wizard = loadNs(lng, 'wizard');
      for (const id of [...THEME_IDS, INVENTED_THEME_ID]) {
        for (const part of ['label', 'explain']) {
          expect(
            typeof lookup(wizard, `theme.choices.${id}.${part}`),
            `${lng} theme.choices.${id}.${part}`,
          ).toBe('string');
        }
      }
      for (const key of [
        'theme.title',
        'theme.explain',
        'ui.hero.themeGroup',
        'ui.theme.suggested',
      ]) {
        expect(typeof lookup(wizard, key), `${lng} ${key}`).toBe('string');
      }
    }
  });

  it('keeps FR and EN locale files in sync', () => {
    for (const ns of [
      'common',
      'errors',
      'params',
      'projects',
      'quota',
      'studio',
      'templates',
      'wizard',
    ]) {
      const fr = flatten(loadNs('fr', ns)).sort();
      const en = flatten(loadNs('en', ns)).sort();
      expect(en, ns).toEqual(fr);
    }
  });

  it('maps wizard answers to config values through template wizardMapping', () => {
    const meta: Pick<TemplateMeta, 'wizardMapping'> = {
      wizardMapping: [
        {
          when: { step: 'rules', choice: 'enemies' },
          set: { enemies: true },
          otherwise: { enemies: false },
        },
        { when: { step: 'style', choice: 'pixel-art' }, set: { visualStyle: 'pixel-art' } },
      ],
    };
    expect(computeWizardValues(meta, { rules: 'score,enemies', style: 'pixel-art' })).toEqual({
      enemies: true,
      visualStyle: 'pixel-art',
    });
    expect(computeWizardValues(meta, { rules: 'score' })).toEqual({ enemies: false });
  });
});
