import type { Project, TemplateMeta } from '@game-builder/shared';
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/client';
import { sampleProject } from '../test/fixtures';
import { renderApp, testLearningStore } from '../test/render';
import { GameSheet } from './GameSheet';

const meta = (
  id: string,
  engine: TemplateMeta['engine'],
  dimension: '2d' | '3d',
): TemplateMeta => ({
  schemaVersion: 1,
  id: id as TemplateMeta['id'],
  engine,
  dimension,
  genres: ['x'],
  entry: 'game/index.html',
  nameKey: `templates:${id}.name`,
  descriptionKey: `templates:${id}.description`,
  assetSlots: [],
  wizardMapping: [],
});

describe('GameSheet', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['explore-3d', 'three', '3d', /il utilise Three\.js/],
    ['platformer-2d', 'phaser', '2d', /il utilise Phaser/],
    ['arcade-canvas', 'canvas', '2d', /dessiné directement sur un Canvas/],
  ] as const)(
    'describes the technology of a %s project',
    async (templateId, engine, dim, expected) => {
      vi.spyOn(api, 'templates').mockResolvedValue([
        meta('explore-3d', 'three', '3d'),
        meta('platformer-2d', 'phaser', '2d'),
        meta('arcade-canvas', 'canvas', '2d'),
      ]);
      const project: Project = {
        ...sampleProject,
        templateId,
        dimension: dim,
        style: dim === '3d' ? 'low-poly' : 'pixel-art',
        genre: dim === '3d' ? 'explore-3d' : 'platformer',
      };
      const { container } = renderApp(<GameSheet project={project} />);
      await screen.findByRole('heading', { name: 'Comment est fait ton jeu' });
      expect(container.querySelector('.sheet__sentence')?.textContent).toMatch(expected);
      expect(engine).toBeTruthy();
      // The diagram: web page -> JavaScript -> library -> screen.
      const boxes = [...container.querySelectorAll('.diagram__box .diagram__title')].map(
        (e) => e.textContent,
      );
      expect(boxes).toEqual([
        'Page web',
        'JavaScript',
        engine === 'three' ? 'Three.js' : engine === 'phaser' ? 'Phaser' : 'Canvas',
        'Ton écran',
      ]);
      // Technical words of the sheet are clickable.
      expect(container.querySelectorAll('button.gloss').length).toBeGreaterThan(3);
      expect(testLearningStore.getState().counters.sheetViews).toBe(1);
    },
  );

  it('explains the technology the AI chose for a custom idea (GB-003)', async () => {
    const templates = vi.spyOn(api, 'templates');
    const project: Project = {
      ...sampleProject,
      templateId: '_base',
      dimension: '2d',
      genre: 'custom',
      wizard: { genre: 'custom', 'genre.customText': 'Une crêperie' },
      build: { status: 'built', engine: 'phaser', why: { fr: 'Il y a beaucoup de clients.' } },
    };
    const { container } = renderApp(<GameSheet project={project} />);
    await screen.findByRole('heading', { name: 'Comment est fait ton jeu' });
    expect(container.querySelector('.sheet__sentence')?.textContent).toMatch(/il utilise Phaser/);
    expect(container.querySelector('.sheet__why')?.textContent).toContain(
      'Il y a beaucoup de clients.',
    );
    expect(templates).not.toHaveBeenCalled();
  });

  it('says a custom game is not built yet', async () => {
    const project: Project = {
      ...sampleProject,
      templateId: '_base',
      genre: 'custom',
      build: { status: 'pending' },
    };
    renderApp(<GameSheet project={project} />);
    expect(await screen.findByText(/pas encore construit/)).toBeInTheDocument();
  });
});
