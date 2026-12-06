import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderApp, testLearningStore } from '../test/render';
import { DidYouKnow } from './DidYouKnow';
import { GlossaryText } from './GlossaryText';
import { useGlossaryGame } from './GlossaryProvider';

function WithGame({ name }: { name: string }) {
  useGlossaryGame(name);
  return <GlossaryText text="La gravité tire vers le bas." />;
}

describe('GlossaryText', () => {
  it('underlines glossary words as buttons and leaves the rest as text', () => {
    const { container } = renderApp(
      <p>
        <GlossaryText text="Ton jeu utilise Phaser et la gravité." />
      </p>,
    );
    const words = [...container.querySelectorAll('button.gloss')].map((b) => b.textContent);
    expect(words).toEqual(['Phaser', 'gravité']);
    expect(container.textContent).toBe('Ton jeu utilise Phaser et la gravité.');
  });

  it('opens the definition on click, marks the word as learned and closes with Escape', () => {
    renderApp(<GlossaryText text="La gravité tire vers le bas." />);
    fireEvent.click(screen.getByRole('button', { name: 'gravité' }));

    const dialog = screen.getByRole('dialog', { name: 'gravité' });
    expect(dialog).toHaveTextContent('force qui tire les choses vers le bas');
    expect(dialog).toHaveTextContent('Nouveau mot !');
    expect(dialog).toHaveTextContent('Exemple :');
    expect(Object.keys(testLearningStore.getState().words)).toEqual(['gravity']);
    expect(testLearningStore.getState().badges['first-word']).toBeTruthy();

    // "En savoir plus" reveals the longer paragraph.
    expect(dialog).not.toHaveTextContent('juste un nombre ajouté');
    fireEvent.click(screen.getByRole('button', { name: 'En savoir plus' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('juste un nombre ajouté');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    // Second time: no longer new.
    fireEvent.click(screen.getByRole('button', { name: 'gravité' }));
    expect(screen.getByRole('dialog')).not.toHaveTextContent('Nouveau mot !');
  });

  it('puts the name of the game in the example', () => {
    renderApp(<WithGame name="Super Crêpes" />);
    fireEvent.click(screen.getByRole('button', { name: 'gravité' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Dans Super Crêpes');
  });

  it('opens from inside a button without triggering that button', () => {
    const onPick = vi.fn();
    renderApp(
      <button type="button" onClick={onPick}>
        <GlossaryText nested text="Une bibliothèque de héros" />
      </button>,
    );
    fireEvent.click(screen.getByText('bibliothèque'));
    expect(onPick).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'bibliothèque' })).toBeInTheDocument();
  });
});

describe('DidYouKnow', () => {
  it('shows a fact of the wizard step, with its glossary words linked, and another on demand', () => {
    const random = vi.fn().mockReturnValueOnce(0).mockReturnValue(0.99);
    const { container } = renderApp(
      <DidYouKnow context={{ wizardStep: 'style' }} random={random} />,
    );
    expect(screen.getByText('Le sais-tu ?')).toBeInTheDocument();
    expect(container.querySelector('.did-you-know__text')?.textContent).toContain('pixel art');
    expect(container.querySelector('.did-you-know__text button.gloss')).not.toBeNull();
    const first = container.querySelector('.did-you-know__text')?.textContent;
    fireEvent.click(screen.getByRole('button', { name: 'Une autre !' }));
    expect(container.querySelector('.did-you-know__text')?.textContent).not.toBe(first);
  });
});
