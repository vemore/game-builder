import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { sampleSteps } from '../test/fixtures';
import { renderApp } from '../test/render';
import { HistoryTimeline } from './HistoryTimeline';

describe('HistoryTimeline', () => {
  it('asks for confirmation before restoring an older step', () => {
    const onRestore = vi.fn();
    renderApp(<HistoryTimeline steps={sampleSteps} onRestore={onRestore} />);

    fireEvent.click(screen.getByRole('button', { name: /Étape 1/ }));
    fireEvent.click(screen.getByRole('button', { name: /Revenir à cette étape/ }));

    expect(onRestore).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent("Revenir à l'étape 1 ?");

    fireEvent.click(screen.getAllByRole('button', { name: /Revenir à cette étape/ }).at(-1)!);
    expect(onRestore).toHaveBeenCalledWith(sampleSteps[1]);
  });

  it('shows the full title of the selected step, the list keeps the short one', () => {
    const steps = [
      {
        ...sampleSteps[0]!,
        title: { text: 'Titre court…', full: 'Titre court puis la fin complète du titre.' },
      },
      sampleSteps[1]!,
    ];
    renderApp(<HistoryTimeline steps={steps} onRestore={vi.fn()} />);
    expect(screen.queryByText('Titre court puis la fin complète du titre.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Étape 2/ }));
    expect(screen.getByText('Titre court puis la fin complète du titre.')).toBeInTheDocument();
  });

  it('does not offer to restore the current step', () => {
    renderApp(<HistoryTimeline steps={sampleSteps} onRestore={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Étape 2/ }));
    expect(screen.queryByRole('button', { name: /Revenir à cette étape/ })).toBeNull();
  });
});
