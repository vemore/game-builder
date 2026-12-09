import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { Project, ThemeChoice } from '@game-builder/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/client';
import { ApiClientError } from '../api/errors';
import { sampleProject } from '../test/fixtures';
import { renderApp } from '../test/render';
import { ThemePicker, themePickerMode } from './ThemePicker';

const scene = (id: ThemeChoice['id']): ThemeChoice => ({
  id,
  dimension: '2d',
  style: 'pixel-art',
  views: ['side'],
  mainPack: 'pack',
  packs: ['pack'],
  preview: {
    kind: '2d',
    pixelated: true,
    ground: ['pack/Tiles/grass.png'],
    items: [],
    decor: [],
    pictures: [],
  },
});

const game: Project = {
  ...sampleProject,
  dimension: '2d',
  genre: 'platformer',
  style: 'pixel-art',
  theme: 'forest',
  templateId: 'platformer-2d',
  wizard: {
    view: 'side',
    dimension: '2d',
    genre: 'platformer',
    style: 'pixel-art',
    theme: 'forest',
  },
};
const idea: Project = {
  ...game,
  genre: 'custom',
  templateId: '_base',
  build: { status: 'built' },
  wizard: {
    view: 'topdown',
    dimension: '2d',
    genre: 'custom',
    style: 'pixel-art',
    theme: 'forest',
  },
};

describe('ThemePicker (GB-098)', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });
  afterEach(() => vi.restoreAllMocks());

  const open = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Changer de thème' }));
  };

  it('asks for the themes of the style and the view of the game', async () => {
    const themes = vi
      .spyOn(api, 'themes')
      .mockResolvedValue({ themes: [scene('forest'), scene('desert')] });
    renderApp(
      <ThemePicker
        project={idea}
        busy={false}
        mode="companion"
        onChanged={vi.fn()}
        onAskCompanion={vi.fn()}
      />,
    );
    await waitFor(() =>
      expect(themes).toHaveBeenCalledWith(
        { dimension: '2d', style: 'pixel-art', genre: 'custom', view: 'topdown' },
        expect.anything(),
      ),
    );
  });

  it('changes the theme through the wizard route, then tells the studio', async () => {
    vi.spyOn(api, 'themes').mockResolvedValue({ themes: [scene('forest'), scene('desert')] });
    const changed: Project = { ...game, theme: 'desert' };
    const answer = vi
      .spyOn(api, 'answerWizard')
      .mockResolvedValue({ project: changed, step: null });
    const onChanged = vi.fn();
    renderApp(
      <ThemePicker
        project={game}
        busy={false}
        mode="direct"
        onChanged={onChanged}
        onAskCompanion={vi.fn()}
      />,
    );
    await open();
    // The current theme is not clickable again.
    const current = await screen.findByRole('radio', { name: /Forêt/ });
    expect(current).toBeDisabled();
    fireEvent.click(await screen.findByRole('radio', { name: /Désert/ }));
    await waitFor(() =>
      expect(answer).toHaveBeenCalledWith('my-game', { stepId: 'theme', value: 'desert' }),
    );
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(changed, null));
  });

  it('saves the pending slider values before the direct change', async () => {
    vi.spyOn(api, 'themes').mockResolvedValue({ themes: [scene('forest'), scene('desert')] });
    const order: string[] = [];
    vi.spyOn(api, 'answerWizard').mockImplementation(async () => {
      order.push('answer');
      return { project: { ...game, theme: 'desert' }, step: null };
    });
    const beforeChange = vi.fn(async () => {
      order.push('flush');
    });
    renderApp(
      <ThemePicker
        project={game}
        busy={false}
        mode="direct"
        onChanged={vi.fn()}
        beforeChange={beforeChange}
        onAskCompanion={vi.fn()}
      />,
    );
    await open();
    fireEvent.click(await screen.findByRole('radio', { name: /Désert/ }));
    await waitFor(() => expect(order).toEqual(['flush', 'answer']));
  });

  it('sends the description of an invented theme', async () => {
    vi.spyOn(api, 'themes').mockResolvedValue({ themes: [scene('forest')] });
    const answer = vi.spyOn(api, 'answerWizard').mockResolvedValue({
      project: { ...game, theme: 'invented' },
      step: null,
    });
    renderApp(
      <ThemePicker
        project={game}
        busy={false}
        mode="direct"
        onChanged={vi.fn()}
        onAskCompanion={vi.fn()}
      />,
    );
    await open();
    fireEvent.click(await screen.findByRole('radio', { name: /Thème inventé/ }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Un monde de bonbons' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Changer de thème' }).at(-1)!);
    await waitFor(() =>
      expect(answer).toHaveBeenCalledWith('my-game', {
        stepId: 'theme',
        value: 'invented',
        customText: 'Un monde de bonbons',
      }),
    );
  });

  it('is disabled while the companion works, and says why', async () => {
    vi.spyOn(api, 'themes').mockResolvedValue({ themes: [scene('forest')] });
    renderApp(
      <ThemePicker
        project={game}
        busy
        mode="direct"
        onChanged={vi.fn()}
        onAskCompanion={vi.fn()}
      />,
    );
    expect(await screen.findByText('Attends que le compagnon ait fini.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Changer de thème' })).toBeDisabled();
  });

  it('shows a toast when the server refuses the change', async () => {
    vi.spyOn(api, 'themes').mockResolvedValue({ themes: [scene('forest'), scene('desert')] });
    vi.spyOn(api, 'answerWizard').mockRejectedValue(new ApiClientError('busy', 'errors:busy', 409));
    const onChanged = vi.fn();
    renderApp(
      <ThemePicker
        project={game}
        busy={false}
        mode="direct"
        onChanged={onChanged}
        onAskCompanion={vi.fn()}
      />,
    );
    await open();
    fireEvent.click(await screen.findByRole('radio', { name: /Désert/ }));
    await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument());
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('asks the companion for a game the AI wrote', async () => {
    vi.spyOn(api, 'themes').mockResolvedValue({ themes: [scene('forest'), scene('desert')] });
    const answer = vi.spyOn(api, 'answerWizard');
    const ask = vi.fn();
    renderApp(
      <ThemePicker
        project={idea}
        busy={false}
        mode="companion"
        onChanged={vi.fn()}
        onAskCompanion={ask}
      />,
    );
    await open();
    fireEvent.click(await screen.findByRole('radio', { name: /Désert/ }));
    expect(ask).toHaveBeenCalledWith('desert', undefined);
    expect(answer).not.toHaveBeenCalled();
  });

  it('says so when the current theme no longer fits the view of the game', async () => {
    vi.spyOn(api, 'themes').mockResolvedValue({ themes: [scene('desert')] });
    renderApp(
      <ThemePicker
        project={game}
        busy={false}
        mode="direct"
        onChanged={vi.fn()}
        onAskCompanion={vi.fn()}
      />,
    );
    expect(
      await screen.findByText(/Le thème actuel ne va plus avec la vue de ton jeu/),
    ).toBeInTheDocument();
  });

  it('is shown for catalogue games and AI-built games, never for arcade', () => {
    expect(themePickerMode(game)).toBe('direct');
    expect(themePickerMode(idea)).toBe('companion');
    expect(themePickerMode({ ...idea, build: { status: 'pending' } })).toBe('direct');
    expect(themePickerMode({ ...game, templateId: 'arcade-canvas' })).toBeNull();
    expect(themePickerMode({ ...game, style: null })).toBeNull();
  });
});
