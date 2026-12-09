import { fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import type { Project } from '@game-builder/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/client';
import { ApiClientError } from '../api/errors';
import { i18n } from '../i18n';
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
    const answered: Project = {
      ...sampleProject,
      dimension: '2d',
      wizard: { view: 'side', dimension: '2d' },
    };
    const answer = vi
      .spyOn(api, 'answerWizard')
      .mockResolvedValue({ project: answered, step: null });
    const onProjectChange = vi.fn();

    renderApp(<Harness onProjectChange={onProjectChange} />);

    // The title holds glossary words (2D, 3D): compare with the i18n text, not a literal.
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      i18n.t('wizard:view.title'),
    );
    // GB-110: three cards, the view comes first.
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByText(/il court et saute, comme Mario/)).toBeInTheDocument();
    expect(screen.getByText(/comme dans Zelda/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /2D de côté/ }));
    await waitFor(() =>
      expect(answer).toHaveBeenCalledWith('my-game', { stepId: 'view', value: 'side' }),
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

  it('lists only the genres of the view chosen (GB-110)', async () => {
    vi.spyOn(api, 'searchAssets').mockResolvedValue({ total: 0, entries: [] });
    function At({ view }: { view: string }) {
      const [p, setP] = useState<Project>({
        ...sampleProject,
        dimension: view === '3d' ? '3d' : '2d',
        wizard: { view, dimension: view === '3d' ? '3d' : '2d' },
      });
      return (
        <Wizard project={p} onProjectChange={setP} onGenerated={vi.fn()} onGenerating={vi.fn()} />
      );
    }
    const { unmount } = renderApp(<At view="topdown" />);
    expect(
      await screen.findByRole('radio', { name: /Aventure vue du dessus/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Arcade/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Autre idée/ })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Plateforme/ })).toBeNull();
    unmount();
    renderApp(<At view="side" />);
    expect(await screen.findByRole('radio', { name: /Plateforme/ })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Aventure vue du dessus/ })).toBeNull();
  });

  it('offers Low-poly and Cartoon 3D on the style step of a 3D game, then the themes of the picked style (GB-029)', async () => {
    vi.spyOn(api, 'searchAssets').mockResolvedValue({ total: 0, entries: [] });
    const project: Project = {
      ...sampleProject,
      dimension: '3d',
      genre: 'race-3d',
      templateId: 'explore-3d',
      wizard: { view: '3d', dimension: '3d', genre: 'race-3d' },
    };
    const themes = vi.spyOn(api, 'themes').mockResolvedValue({ themes: [] });
    const picked: Project = {
      ...project,
      style: 'cartoon-3d',
      wizard: { ...project.wizard, style: 'cartoon-3d' },
    };
    const answer = vi.spyOn(api, 'answerWizard').mockResolvedValue({ project: picked, step: null });
    function ThreeD() {
      const [p, setP] = useState<Project>(project);
      return (
        <Wizard project={p} onProjectChange={setP} onGenerated={vi.fn()} onGenerating={vi.fn()} />
      );
    }
    renderApp(<ThreeD />);
    expect(await screen.findByRole('radio', { name: 'Low-poly' })).toBeInTheDocument();
    const cartoon = screen.getByRole('radio', { name: 'Cartoon 3D' });
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    // 2D styles never show up in 3D.
    expect(screen.queryByRole('radio', { name: 'Pixel art' })).toBeNull();
    fireEvent.click(cartoon);
    await waitFor(() =>
      expect(answer).toHaveBeenCalledWith('my-game', { stepId: 'style', value: 'cartoon-3d' }),
    );
    await waitFor(() =>
      expect(themes).toHaveBeenCalledWith(
        { dimension: '3d', style: 'cartoon-3d', genre: 'race-3d', view: '3d' },
        expect.anything(),
      ),
    );
  });

  it('keeps cards keyboard-friendly: glossary words are real buttons, a Pick button is the radio (GB-018, GB-021)', () => {
    vi.spyOn(api, 'searchAssets').mockResolvedValue({ total: 0, entries: [] });
    const onProjectChange = vi.fn();
    const { container } = renderApp(<Harness onProjectChange={onProjectChange} />);
    const card = container.querySelector('.choice') as HTMLElement;
    // The card itself is not a button: its radio is the "Choisir" button inside.
    expect(card.tagName).toBe('DIV');
    const radio = card.querySelector('button.choice__pick') as HTMLElement;
    expect(radio).toHaveAttribute('role', 'radio');
    expect(radio).toHaveTextContent('Choisir');
    // Glossary words keep the word as accessible name; the hint is the description.
    const word = card.querySelector('button.gloss') as HTMLElement;
    expect(word).not.toBeNull();
    expect(word).toHaveAttribute('aria-description');
    expect(word.getAttribute('aria-label')).toBeNull();
    // Opening a word does not pick the card.
    fireEvent.click(word);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(radio).toHaveAttribute('aria-checked', 'false');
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

  it('asks the AI questions about a custom idea, with buttons or a free answer (GB-003)', async () => {
    vi.spyOn(api, 'searchAssets').mockResolvedValue({ total: 0, entries: [] });
    const project: Project = {
      ...sampleProject,
      dimension: '2d',
      genre: 'custom',
      templateId: '_base',
      wizard: {
        view: 'side',
        dimension: '2d',
        genre: 'custom',
        'genre.customText': 'Une crêperie',
      },
    };
    vi.spyOn(api, 'ideaQuestions').mockResolvedValue({
      project,
      questions: [
        {
          id: 'q1',
          text: 'Comment on gagne ?',
          choices: ['Servir 20 clients', 'Gagner 100 pièces'],
        },
        { id: 'q2', text: "Qu'est-ce qui est difficile ?", choices: ['Ça brûle', 'Ça va vite'] },
      ],
    });
    const answer = vi.spyOn(api, 'answerWizard').mockResolvedValue({ project, step: null });

    function Custom() {
      const [p, setP] = useState<Project>(project);
      return (
        <Wizard project={p} onProjectChange={setP} onGenerated={vi.fn()} onGenerating={vi.fn()} />
      );
    }
    renderApp(<Custom />);

    expect(screen.getByRole('heading', { name: 'Parle-moi de ton idée' })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('radio', { name: 'Servir 20 clients' }));
    const continueBtn = screen.getByRole('button', { name: /^Continuer/ });
    expect(continueBtn).toBeDisabled();
    const free = screen.getAllByPlaceholderText('Ta réponse à toi…')[1]!;
    fireEvent.change(free, { target: { value: 'Les clients partent' } });
    fireEvent.click(continueBtn);
    await waitFor(() =>
      expect(answer).toHaveBeenCalledWith('my-game', {
        stepId: 'idea',
        value: 'answered',
        ideaAnswers: [
          { question: 'Comment on gagne ?', answer: 'Servir 20 clients' },
          { question: "Qu'est-ce qui est difficile ?", answer: 'Les clients partent' },
        ],
      }),
    );
  });

  it('tells the child kindly when the companion rests instead of building a default game', async () => {
    vi.spyOn(api, 'searchAssets').mockResolvedValue({ total: 0, entries: [] });
    vi.spyOn(api, 'getQuota').mockRejectedValue(new Error('offline'));
    const project: Project = {
      ...sampleProject,
      dimension: '2d',
      genre: 'custom',
      templateId: '_base',
      wizard: { view: 'side', dimension: '2d', genre: 'custom', 'genre.customText': 'Un quiz' },
    };
    vi.spyOn(api, 'ideaQuestions').mockRejectedValue(
      new ApiClientError('quota_paused', 'errors:quota_paused', 503),
    );
    renderApp(
      <Wizard
        project={project}
        onProjectChange={vi.fn()}
        onGenerated={vi.fn()}
        onGenerating={vi.fn()}
      />,
    );
    expect(await screen.findByText(/Le compagnon se repose un peu/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
  });
});
