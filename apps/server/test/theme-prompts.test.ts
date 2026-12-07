import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildPackIndex, type PackEntry, type Project } from '@game-builder/shared';
import { buildGenerationBrief } from '../src/agent/generation-brief';
import { renderPrompt } from '../src/agent/prompts';
import { findPromptsDir } from '../src/agent/prompts';
import { buildSystemPrompt } from '../src/agent/system-prompt';
import { describeTheme, resolveThemeContext } from '../src/agent/theme-context';

const pack = (id: string, over: Partial<PackEntry> = {}): PackEntry => ({
  id,
  name: `Pack ${id}`,
  page: 'https://kenney.nl/',
  kind: 'sprite',
  entries: 10,
  checksum: 'c',
  role: 'theme',
  dimension: '2d',
  styles: ['cartoon'],
  themes: ['grassland'],
  views: ['side'],
  resolution: 'medium',
  tileSize: 64,
  contents: ['characters', 'enemies'],
  usable: true,
  classification: { source: 'names', confidence: 0.9, uncertain: false, reasons: [] },
  compatible: [],
  ...over,
});

const index = buildPackIndex(
  [pack('main'), pack('items', { role: 'support', themes: [], views: [], contents: ['items'] })],
  '2026-12-07T10:00:00.000Z',
);
const store = { index: async () => index };

const project = (over: Partial<Project> = {}): Project => ({
  id: 'my-game',
  name: 'Mon jeu',
  emoji: '🚀',
  dimension: '2d',
  genre: 'platformer',
  style: 'cartoon',
  theme: 'grassland',
  templateId: 'platformer-2d',
  wizard: {},
  locale: 'fr',
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
  ...over,
});

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'gb-theme-prompts-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('system prompt and generation brief carry the theme', () => {
  it.each(['fr', 'en'] as const)('fills the theme placeholders in %s', async (locale) => {
    const ctx = await resolveThemeContext(project(), store, locale);
    const vars = describeTheme(ctx, index, locale);
    const prompt = buildSystemPrompt(project(), { engine: 'phaser' }, locale, false, vars);
    expect(prompt).toContain(locale === 'fr' ? 'Thème : Prairie' : 'Theme: Grassland');
    expect(prompt).toContain('Pack main (main)');
    expect(prompt).toContain('Pack items (items)');
    expect(prompt).not.toMatch(/\{\{/);
    expect(prompt).toContain('scope: "theme"');
    expect(prompt).toContain('get_animation');
  });

  it('keeps today’s text shape without a theme', () => {
    const prompt = buildSystemPrompt(project({ theme: null }), { engine: 'phaser' }, 'fr');
    expect(prompt).toContain('Thème : aucun thème choisi');
    expect(prompt).not.toMatch(/\{\{/);
  });

  it('describes an invented theme with the child’s text and no pack', async () => {
    const p = project({ theme: 'invented', wizard: { 'theme.customText': 'une crêperie' } });
    const vars = describeTheme(await resolveThemeContext(p, store, 'fr'), index, 'fr');
    expect(vars.theme).toBe('Thème inventé : une crêperie');
    expect(vars.themePacks).toContain('dessine toutes les images en code');
  });

  it.each(['fr', 'en'] as const)(
    'imposes the theme in the generation prompt (%s)',
    async (locale) => {
      const brief = await buildGenerationBrief(project({ locale }), dir, locale, store as never);
      expect(brief.theme).toBe(locale === 'fr' ? 'Prairie' : 'Grassland');
      expect(brief.themePacks).toContain('Pack main (main)');
      const text = renderPrompt('generate', locale, brief);
      expect(text).toContain(locale === 'fr' ? 'Thème **imposé**' : '**Imposed** theme');
      expect(text).not.toMatch(/\{\{/);
    },
  );

  it('a project without theme or without pack index still builds a brief', async () => {
    const none = await buildGenerationBrief(project({ theme: null }), dir, 'fr');
    expect(none.theme).toBe('aucun thème choisi');
    const lost = await buildGenerationBrief(project(), dir, 'fr');
    expect(lost.themePacks).toContain('dessine les images en code');
  });
});

describe('prompt files', () => {
  it.each(['system', 'generate'])('%s.md has the same placeholders in FR and EN', (name) => {
    const vars = (lng: string) =>
      [
        ...new Set(
          readFileSync(join(findPromptsDir(), lng, `${name}.md`), 'utf8').match(
            /\{\{\s*\w+\s*\}\}/g,
          ),
        ),
      ].sort();
    expect(vars('en')).toEqual(vars('fr'));
    expect(vars('fr')).toEqual(expect.arrayContaining(['{{theme}}', '{{themePacks}}']));
  });
});
