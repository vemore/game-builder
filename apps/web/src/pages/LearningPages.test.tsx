import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderApp, testLearningStore } from '../test/render';
import { LearnedPage } from './LearnedPage';
import { WordsPage } from './WordsPage';

describe('WordsPage ("Mes mots")', () => {
  it('starts empty and lists words to discover; a discovered word shows its full definition', () => {
    renderApp(<WordsPage />);
    expect(screen.getByRole('heading', { name: 'Mes mots' })).toBeInTheDocument();
    expect(screen.getByText(/Tu n'as pas encore découvert de mot/)).toBeInTheDocument();
    const progress = () => document.querySelector('.learning-page__progress');
    expect(progress()).toHaveTextContent('0 mots découverts sur 26');

    // Opening a word from the page discovers it.
    fireEvent.click(screen.getByRole('button', { name: 'sprite' }));
    expect(screen.getByRole('dialog', { name: 'sprite' })).toBeInTheDocument();
    expect(progress()).toHaveTextContent('1 mots découverts sur 26');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('heading', { level: 3, name: 'sprite' })).toBeInTheDocument();
    expect(screen.getByText(/petite image qui bouge/)).toBeInTheDocument();
  });
});

describe('LearnedPage ("Ce que j\'ai appris")', () => {
  it('shows progress, badges (earned and locked) and the ideas explained, without any grade', () => {
    testLearningStore.record({ type: 'game', dimension: '3d' }, 26);
    testLearningStore.record(
      { type: 'concept', text: "💡 Une collision, c'est quand deux choses se touchent." },
      26,
    );
    renderApp(<LearnedPage />);
    expect(screen.getByRole('heading', { name: "Ce que j'ai appris" })).toBeInTheDocument();
    expect(screen.getByText('Premier jeu 3D')).toBeInTheDocument();
    const earned = document.querySelectorAll('.badge.is-earned');
    expect(earned).toHaveLength(2); // first game + first 3D game
    expect(document.querySelectorAll('.badge')).toHaveLength(9);
    expect(document.querySelector('.concept-card')?.textContent).toContain(
      "Une collision, c'est quand deux choses se touchent.",
    );
    expect(screen.getByText('jeux créés')).toBeInTheDocument();
  });
});
