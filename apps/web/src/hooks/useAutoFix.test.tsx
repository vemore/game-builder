import { IDLE_ACTIVITY } from './chatActivity';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nextProvider } from 'react-i18next';
import type { ReactNode } from 'react';
import { i18n } from '../i18n';
import type { ChatController } from './useChat';
import { useAutoFix } from './useAutoFix';

const wrapper = ({ children }: { children: ReactNode }) => (
  <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
);

function fakeChat(overrides: Partial<ChatController> = {}): ChatController {
  return {
    messages: [],
    loaded: true,
    advanced: false,
    setAdvanced: vi.fn(),
    streaming: false,
    connection: 'live',
    activity: IDLE_ACTIVITY,
    quotaPause: null,
    send: vi.fn(),
    notice: vi.fn(),
    cancel: vi.fn(),
    clear: vi.fn(),
    ...overrides,
  };
}

describe('useAutoFix', () => {
  it('retries once after an AI turn when the game reports an error, and tells the child', () => {
    const chat = fakeChat();
    const { result } = renderHook(() => useAutoFix({ chat, quotaPaused: false }), { wrapper });
    result.current.onTurnDone(true);
    result.current.onGameError('boom');
    expect(chat.notice).toHaveBeenCalledTimes(1);
    expect(chat.send).toHaveBeenCalledTimes(1);
    expect(vi.mocked(chat.send).mock.calls[0]?.[0]).toContain('boom');
    expect(vi.mocked(chat.send).mock.calls[0]?.[1]).toEqual({ hidden: true });
    // A second error does not trigger a second retry.
    result.current.onGameError('boom again');
    expect(chat.send).toHaveBeenCalledTimes(1);
  });

  it('does not chain: a turn started by the retry never arms another one', () => {
    const chat = fakeChat();
    const { result } = renderHook(() => useAutoFix({ chat, quotaPaused: false }), { wrapper });
    result.current.onTurnDone(true);
    result.current.onGameError('boom');
    result.current.onTurnDone(true);
    result.current.onGameError('still broken');
    expect(chat.send).toHaveBeenCalledTimes(1);
  });

  it('does nothing without an AI turn, after the window, while paused or streaming', () => {
    let t = 0;
    const chat = fakeChat();
    const { result } = renderHook(() => useAutoFix({ chat, quotaPaused: false, now: () => t }), {
      wrapper,
    });
    result.current.onGameError('boom');
    result.current.onTurnDone(true);
    t = 60_000;
    result.current.onGameError('late');
    expect(chat.send).not.toHaveBeenCalled();

    const paused = fakeChat();
    const p = renderHook(() => useAutoFix({ chat: paused, quotaPaused: true }), { wrapper });
    p.result.current.onTurnDone(true);
    p.result.current.onGameError('boom');
    expect(paused.send).not.toHaveBeenCalled();

    const busy = fakeChat({ streaming: true });
    const b = renderHook(() => useAutoFix({ chat: busy, quotaPaused: false }), { wrapper });
    b.result.current.onTurnDone(true);
    b.result.current.onGameError('boom');
    expect(busy.send).not.toHaveBeenCalled();
  });
});
