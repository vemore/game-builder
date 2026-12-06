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

  it('does not offer to restore the current step', () => {
    renderApp(<HistoryTimeline steps={sampleSteps} onRestore={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Étape 2/ }));
    expect(screen.queryByRole('button', { name: /Revenir à cette étape/ })).toBeNull();
  });
});
