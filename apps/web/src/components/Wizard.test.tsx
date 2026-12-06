import { fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import type { Project } from '@game-builder/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/client';
import { sampleProject } from '../test/fixtures';
import { renderApp } from '../test/render';
import { Wizard } from './Wizard';

/** The studio owns the project state: mimic it. */
function Harness({ onProjectChange }: { onProjectChange: (p: Project) => void }) {
  const [project, setProject] = useState<Project>(sampleProject);
  return (
    <Wizard
      project={project}
      onProjectChange={(p) => {
        setProject(p);
        onProjectChange(p);
      }}
      onGenerated={vi.fn()}
      onGenerating={vi.fn()}
    />
  );
}

describe('Wizard', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows the first step with a one-sentence explanation per card, then advances after a pick', async () => {
    vi.spyOn(api, 'searchAssets').mockResolvedValue({ total: 0, entries: [] });
    const answered: Project = { ...sampleProject, dimension: '2d', wizard: { dimension: '2d' } };
    const answer = vi
      .spyOn(api, 'answerWizard')
      .mockResolvedValue({ project: answered, step: null });
    const onProjectChange = vi.fn();

    renderApp(<Harness onProjectChange={onProjectChange} />);

    expect(
      screen.getByRole('heading', { name: 'Ton jeu sera en 2D ou en 3D ?' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/comme dans un livre d'images/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /2D/ }));
    await waitFor(() =>
      expect(answer).toHaveBeenCalledWith('my-game', { stepId: 'dimension', value: '2d' }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: 'Quel genre de jeu veux-tu créer ?' }),
      ).toBeInTheDocument(),
    );
    expect(onProjectChange).toHaveBeenCalledWith(answered);
    // 2D genres only.
    expect(screen.queryByRole('radio', { name: /Course 3D/ })).toBeNull();
  });

  it('shows a "Le sais-tu ?" fact on each step, with clickable glossary words', () => {
    vi.spyOn(api, 'searchAssets').mockResolvedValue({ total: 0, entries: [] });
    const { container } = renderApp(<Harness onProjectChange={vi.fn()} />);
    expect(screen.getByText('Le sais-tu ?')).toBeInTheDocument();
    const fact = container.querySelector('.wizard__fact .did-you-know__text');
    expect(fact?.textContent).toMatch(/2D|3D/);
    // The words of the explanations are underlined (here "2D" and "3D" of the first step).
    expect(
      container.querySelectorAll('.wizard__explain button.gloss, .choice .gloss').length,
    ).toBeGreaterThan(0);
  });
});
