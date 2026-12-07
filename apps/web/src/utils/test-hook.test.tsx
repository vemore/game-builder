import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameFrame } from '../components/GameFrame';
import { renderApp } from '../test/render';
import { installStudioTestHook, testHookRequested } from './test-hook';

function fakeFrame(postMessage: (m: unknown) => void) {
  const win = Object.assign(Object.create(window), { postMessage });
  return { contentWindow: win } as unknown as HTMLIFrameElement;
}

describe('studio test hook (GB-042)', () => {
  afterEach(() => {
    delete window.__gbtest;
    window.history.replaceState(null, '', '/');
  });

  it('is requested by ?gbtest=1 only', () => {
    expect(testHookRequested('?gbtest=1')).toBe(true);
    expect(testHookRequested('?gbtest=0')).toBe(false);
    expect(testHookRequested('')).toBe(false);
  });

  it('sends the held keys to the game and resolves state() with its answer', async () => {
    const posted: unknown[] = [];
    const frame = fakeFrame((m) => posted.push(m));
    const cleanup = installStudioTestHook(() => frame);
    const hook = window.__gbtest!;
    hook.hold('right', 'jump');
    hook.release('jump');
    expect(posted).toEqual([
      { type: 'gbtest:keys', keys: ['right', 'jump'] },
      { type: 'gbtest:keys', keys: ['right'] },
    ]);
    expect(hook.held()).toEqual(['right']);
    hook.release();
    expect(posted.at(-1)).toEqual({ type: 'gbtest:keys', keys: [] });

    const pending = hook.state();
    const request = posted.at(-1) as { type: string; id: number };
    expect(request.type).toBe('gbtest:state:request');
    // An answer from another window is ignored; the one of the frame resolves the promise.
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'gbtest:state', id: request.id, state: { evil: true } },
        source: window,
      }),
    );
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'gbtest:state', id: request.id, state: { game: { score: 3 } } },
        source: frame.contentWindow,
      }),
    );
    await expect(pending).resolves.toEqual({ game: { score: 3 } });
    cleanup();
    expect(window.__gbtest).toBeUndefined();
  });

  it('rejects state() when the game stays silent', async () => {
    vi.useFakeTimers();
    installStudioTestHook(() => fakeFrame(() => undefined));
    const pending = window.__gbtest!.state();
    const assertion = expect(pending).rejects.toThrow(/GB_TEST_HOOK/);
    await vi.advanceTimersByTimeAsync(3100);
    await assertion;
    vi.useRealTimers();
  });

  it('GameFrame passes ?gbtest=1 on to the game and installs the hook only when asked', () => {
    const { unmount } = renderApp(<GameFrame projectId="my-game" reloadKey={0} locale="fr" />);
    expect(screen.getByTitle('Aperçu jouable du jeu').getAttribute('src')).not.toContain('gbtest');
    expect(window.__gbtest).toBeUndefined();
    unmount();

    window.history.replaceState(null, '', '/?gbtest=1');
    act(() => undefined);
    renderApp(<GameFrame projectId="my-game" reloadKey={0} locale="fr" />);
    expect(screen.getByTitle('Aperçu jouable du jeu').getAttribute('src')).toContain('&gbtest=1');
    expect(window.__gbtest).toBeDefined();
  });
});
