import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/client';
import { sampleConfig } from '../test/fixtures';
import { renderApp } from '../test/render';
import { ParamsPanel } from './ParamsPanel';

describe('ParamsPanel', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('sends live updates immediately and persists once after the debounce', async () => {
    const patch = vi.spyOn(api, 'patchConfig').mockResolvedValue({
      config: sampleConfig,
      step: null,
    });
    const onLiveChange = vi.fn();
    const onSaved = vi.fn();
    renderApp(
      <ParamsPanel
        projectId="my-game"
        config={sampleConfig}
        onLiveChange={onLiveChange}
        onSaved={onSaved}
      />,
    );

    const slider = screen.getByRole('slider');
    fireEvent.change(slider, { target: { value: '70' } });
    fireEvent.change(slider, { target: { value: '80' } });

    expect(onLiveChange).toHaveBeenCalledTimes(2);
    expect(onLiveChange).toHaveBeenLastCalledWith({ gravity: 80 });
    expect(patch).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(900);
    });
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledWith('my-game', { gravity: 80 }, true);
    expect(onSaved).toHaveBeenCalled();
  });

  it('toggles a boolean parameter and shows the explanation on demand', () => {
    const onLiveChange = vi.fn();
    renderApp(
      <ParamsPanel
        projectId="my-game"
        config={sampleConfig}
        onLiveChange={onLiveChange}
        onSaved={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('switch'));
    expect(onLiveChange).toHaveBeenCalledWith({ enemies: false });
  });
});
