import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyChatEvent, startActivity } from '../hooks/chatActivity';
import { renderApp } from '../test/render';
import { GenerationProgress, formatElapsed } from './GenerationProgress';

describe('formatElapsed', () => {
  it('formats m:ss', () => {
    expect(formatElapsed(0)).toBe('0:00');
    expect(formatElapsed(65_000)).toBe('1:05');
    expect(formatElapsed(12 * 60_000)).toBe('12:00');
  });
});

describe('GenerationProgress', () => {
  beforeEach(() => vi.useFakeTimers({ now: 100_000 }));
  afterEach(() => vi.useRealTimers());

  const busy = () => {
    let a = startActivity(Date.now());
    a = applyChatEvent(
      a,
      { type: 'tool', name: 'Read', phase: 'start', path: 'src/customers.js' },
      Date.now(),
    );
    return a;
  };

  it('shows the phase, the elapsed time and the last action in plain words', () => {
    renderApp(<GenerationProgress activity={busy()} quotaPaused={false} onStop={vi.fn()} />);
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(5);
    expect(screen.getByText('Comprendre').closest('li')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('timer')).toHaveTextContent('0:00');
    expect(screen.getByText(/Je lis le fichier des clients/)).toBeInTheDocument();
    expect(screen.queryByText(/%/)).toBeNull();
    act(() => {
      vi.advanceTimersByTime(65_000);
    });
    expect(screen.getByRole('timer')).toHaveTextContent('1:05');
  });

  it('expands the activity log and stops on demand', () => {
    const onStop = vi.fn();
    renderApp(<GenerationProgress activity={busy()} quotaPaused={false} onStop={onStop} />);
    expect(screen.queryByRole('list', { name: 'Ce que le compagnon a fait' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Voir ce que je fais en détail' }));
    expect(screen.getByRole('list', { name: 'Ce que le compagnon a fait' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Arrêter/ }));
    expect(onStop).toHaveBeenCalled();
  });

  it('shows a "Le sais-tu ?" fact while waiting', () => {
    renderApp(<GenerationProgress activity={busy()} quotaPaused={false} onStop={vi.fn()} />);
    expect(screen.getByLabelText('Le sais-tu ?')).toBeInTheDocument();
  });

  it('says so when the companion is resting', () => {
    renderApp(<GenerationProgress activity={busy()} quotaPaused onStop={vi.fn()} />);
    expect(screen.getByText(/se repose/)).toBeInTheDocument();
  });
});
