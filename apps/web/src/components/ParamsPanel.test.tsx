import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameConfig } from '@game-builder/shared';
import { api } from '../api/client';
import { sampleConfig } from '../test/fixtures';
import { renderApp } from '../test/render';
import { withValues } from '../utils/config';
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

  it('shows a preview swatch in front of the choices that have one (GB-114)', () => {
    const onLiveChange = vi.fn();
    const config: GameConfig = {
      schemaVersion: 1,
      params: [
        {
          key: 'sky',
          type: 'select',
          group: 'look',
          labelKey: 'params:test.sky.label',
          explainKey: 'params:test.sky.explain',
          options: [
            {
              value: 'day',
              labelKey: 'params:test.sky.options.day',
              swatch: ['#3f95e0', '#bfe4ff'],
            },
            { value: 'plain', labelKey: 'params:test.sky.options.plain' },
          ],
          default: 'day',
          value: 'day',
        },
      ],
    };
    renderApp(
      <ParamsPanel
        projectId="my-game"
        config={config}
        onLiveChange={onLiveChange}
        onSaved={vi.fn()}
      />,
    );
    const swatch = screen.getByTestId('swatch-day');
    expect(swatch.style.background).toContain('linear-gradient');
    expect(screen.queryByTestId('swatch-plain')).toBeNull();
    const [, plain] = screen.getAllByRole('radio');
    fireEvent.click(plain!);
    expect(onLiveChange).toHaveBeenCalledWith({ sky: 'plain' });
  });

  it('hides a slider that has no effect for the current setting (GB-132)', () => {
    const base = { group: 'world', explainKey: 'params:test.x.explain' } as const;
    const config: GameConfig = {
      schemaVersion: 1,
      params: [
        {
          ...base,
          key: 'worldLayout',
          type: 'select',
          labelKey: 'params:test.worldLayout.label',
          options: [
            { value: 'island', labelKey: 'params:test.worldLayout.options.island' },
            { value: 'streets', labelKey: 'params:test.worldLayout.options.streets' },
          ],
          default: 'island',
          value: 'streets',
        },
        {
          ...base,
          key: 'hilliness',
          type: 'number',
          labelKey: 'params:test.hilliness.label',
          min: 0,
          max: 5,
          step: 1,
          default: 2,
          value: 2,
          visibleWhen: { key: 'worldLayout', in: ['island'] },
        },
      ],
    };
    const props = { projectId: 'my-game', onLiveChange: vi.fn(), onSaved: vi.fn() };
    const { rerender } = renderApp(<ParamsPanel {...props} config={config} />);
    expect(screen.queryByRole('slider')).toBeNull();
    rerender(<ParamsPanel {...props} config={withValues(config, { worldLayout: 'island' })} />);
    expect(screen.getByRole('slider')).toBeInTheDocument();
  });

  it('renders the extra block in "L\'ambiance", even when the game has no look parameter', () => {
    renderApp(
      <ParamsPanel
        projectId="my-game"
        config={sampleConfig}
        onLiveChange={vi.fn()}
        onSaved={vi.fn()}
        lookExtra={<p>Bloc du thème</p>}
      />,
    );
    const group = screen.getByRole('group', { name: "L'ambiance" });
    expect(group).toHaveTextContent('Bloc du thème');
  });

  it('puts the extra block at the top of an existing look group', () => {
    const config: GameConfig = {
      ...sampleConfig,
      params: [
        {
          key: 'skyColor',
          type: 'color',
          group: 'look',
          labelKey: 'params:test.skyColor.label',
          explainKey: 'params:test.skyColor.explain',
          default: '#ffffff',
          value: '#ffffff',
        },
      ],
    };
    renderApp(
      <ParamsPanel
        projectId="my-game"
        config={config}
        onLiveChange={vi.fn()}
        onSaved={vi.fn()}
        lookExtra={<p>Bloc du thème</p>}
      />,
    );
    const group = screen.getByRole('group', { name: "L'ambiance" });
    expect(group.children[1]).toHaveTextContent('Bloc du thème');
  });
});
