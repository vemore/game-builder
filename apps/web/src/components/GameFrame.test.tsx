import { act, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderApp } from '../test/render';
import { GameFrame } from './GameFrame';

function postFromFrame(frame: HTMLIFrameElement, data: unknown) {
  window.dispatchEvent(new MessageEvent('message', { data, source: frame.contentWindow }));
}

describe('GameFrame', () => {
  it('uses a locked-down sandbox without same-origin', () => {
    renderApp(<GameFrame projectId="my-game" reloadKey={0} locale="fr" />);
    const frame = screen.getByTitle('Aperçu jouable du jeu');
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-pointer-lock');
    expect(frame.getAttribute('src')).toContain('/games/my-game/index.html');
    expect(frame.getAttribute('src')).toContain('lang=fr');
  });

  it('shows the error overlay for error messages from the game and ignores other windows', () => {
    const onFix = vi.fn();
    renderApp(<GameFrame projectId="my-game" reloadKey={0} locale="fr" onFixRequest={onFix} />);
    const frame = screen.getByTitle('Aperçu jouable du jeu') as HTMLIFrameElement;

    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', { data: { type: 'error', message: 'intrus' }, source: window }),
      );
    });
    expect(screen.queryByRole('alert')).toBeNull();

    act(() => postFromFrame(frame, { type: 'error', message: 'boom is not defined' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Oups, le jeu a un souci.');
    expect(screen.getByRole('alert')).toHaveTextContent('boom is not defined');

    screen.getByRole('button', { name: 'Demander au compagnon de réparer' }).click();
    expect(onFix).toHaveBeenCalledWith('boom is not defined');
  });

  it('sends the current values when the game is ready', () => {
    renderApp(<GameFrame projectId="my-game" reloadKey={0} locale="fr" values={{ gravity: 60 }} />);
    const frame = screen.getByTitle('Aperçu jouable du jeu') as HTMLIFrameElement;
    const spy = vi.fn();
    Object.defineProperty(frame, 'contentWindow', {
      value: Object.assign(Object.create(window), { postMessage: spy }),
      configurable: true,
    });
    act(() => postFromFrame(frame, { type: 'ready' }));
    expect(spy).toHaveBeenCalledWith({ type: 'config:update', config: { gravity: 60 } }, '*');
  });
});
