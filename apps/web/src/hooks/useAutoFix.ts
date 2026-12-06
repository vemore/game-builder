import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { ChatController } from './useChat';

/** How long after an AI turn a game error is still blamed on that turn. */
export const AUTO_FIX_WINDOW_MS = 20_000;

interface UseAutoFixOptions {
  chat: ChatController;
  /** The AI is paused by the quota guard: no automatic retry then (the manual button stays). */
  quotaPaused: boolean;
  now?: () => number;
}

/**
 * The AI cannot run the game it edits. When the game reports a runtime error right after an AI
 * turn reloaded it, ask the AI once to repair it, and tell the child. At most one automatic
 * retry per child request: a turn started by this hook never arms another one. The retry goes
 * through the normal chat route, so the quota guard applies.
 */
export function useAutoFix({ chat, quotaPaused, now = Date.now }: UseAutoFixOptions) {
  const { t } = useTranslation();
  const armedAt = useRef<number | null>(null);
  const autoTurn = useRef(false);
  const chatRef = useRef(chat);
  chatRef.current = chat;
  const pausedRef = useRef(quotaPaused);
  pausedRef.current = quotaPaused;

  // A turn is over: the next one is a fresh child request again.
  useEffect(() => {
    if (!chat.streaming) autoTurn.current = false;
  }, [chat.streaming]);

  /** Call from the chat `onDone`, with whether the game was reloaded after the turn. */
  const onTurnDone = useCallback(
    (reloaded: boolean) => {
      armedAt.current = reloaded && !autoTurn.current ? now() : null;
    },
    [now],
  );

  /** Call with each error reported by the game. */
  const onGameError = useCallback(
    (message: string) => {
      const at = armedAt.current;
      if (at === null || now() - at > AUTO_FIX_WINDOW_MS) return;
      const c = chatRef.current;
      if (c.streaming || pausedRef.current) return;
      armedAt.current = null;
      autoTurn.current = true;
      c.notice(t('studio:chat.autoFixNotice'));
      c.send(t('studio:chat.autoFixRequest', { message: message.slice(0, 500) }), { hidden: true });
    },
    [now, t],
  );

  return { onTurnDone, onGameError };
}
