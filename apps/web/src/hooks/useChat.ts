import type { Locale, Step } from '@game-builder/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, streamChat } from '../api/client';
import { errorKeyOf, isApiError } from '../api/errors';

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  /** i18n key of an error that ended this turn. */
  errorKey?: string;
}

export interface ChatActivity {
  phase: 'queued' | 'thinking' | 'writing' | 'validating' | 'committing' | null;
  tool: { name: string; path?: string } | null;
}

export interface ChatQuotaPause {
  resumeAt: string | null;
}

interface UseChatOptions {
  projectId: string;
  locale: Locale;
  onDone: (result: { step: Step | null; reloadGame: boolean }) => void;
}

const IDLE: ChatActivity = { phase: null, tool: null };

export interface ChatController {
  messages: ChatMessage[];
  streaming: boolean;
  activity: ChatActivity;
  /** Set while the server holds the request because the quota guard paused the AI. */
  quotaPause: ChatQuotaPause | null;
  send: (text: string) => void;
  cancel: () => void;
  clear: () => void;
}

/** Chat state machine on top of the SSE stream of POST /chat. */
export function useChat({ projectId, locale, onDone }: UseChatOptions): ChatController {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [activity, setActivity] = useState<ChatActivity>(IDLE);
  const [quotaPause, setQuotaPause] = useState<ChatQuotaPause | null>(null);
  const abort = useRef<AbortController | null>(null);
  const nextId = useRef(1);
  const busy = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => () => abort.current?.abort(), []);

  const patchAssistant = useCallback((id: number, patch: (m: ChatMessage) => ChatMessage) => {
    setMessages((list) => list.map((m) => (m.id === id ? patch(m) : m)));
  }, []);

  const send = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text || busy.current) return;
      busy.current = true;
      const userId = nextId.current++;
      const assistantId = nextId.current++;
      setMessages((list) => [
        ...list,
        { id: userId, role: 'user', text },
        { id: assistantId, role: 'assistant', text: '' },
      ]);
      setStreaming(true);
      setActivity(IDLE);
      const controller = new AbortController();
      abort.current = controller;

      streamChat(
        projectId,
        { message: text, locale },
        (event) => {
          switch (event.type) {
            case 'text':
              patchAssistant(assistantId, (m) => ({ ...m, text: m.text + event.delta }));
              break;
            case 'tool':
              setActivity((a) => ({
                ...a,
                tool:
                  event.phase === 'start'
                    ? { name: event.name, ...(event.path ? { path: event.path } : {}) }
                    : null,
              }));
              break;
            case 'status':
              setActivity((a) => ({ ...a, phase: event.phase }));
              break;
            case 'quota_paused':
              setQuotaPause({ resumeAt: event.resumeAt });
              break;
            case 'quota_resumed':
              setQuotaPause(null);
              break;
            case 'error':
              patchAssistant(assistantId, (m) => ({ ...m, errorKey: event.messageKey }));
              break;
            case 'done':
              onDoneRef.current({ step: event.step, reloadGame: event.reloadGame });
              break;
          }
        },
        controller.signal,
      )
        .catch((e: unknown) => {
          if (e instanceof DOMException && e.name === 'AbortError') return;
          patchAssistant(assistantId, (m) => ({
            ...m,
            errorKey: isApiError(e) ? e.messageKey : errorKeyOf(e),
          }));
        })
        .finally(() => {
          busy.current = false;
          abort.current = null;
          setStreaming(false);
          setActivity(IDLE);
          setQuotaPause(null);
          // Drop an assistant bubble that stayed empty (the turn only edited files).
          setMessages((list) =>
            list.filter((m) => !(m.id === assistantId && m.text === '' && !m.errorKey)),
          );
        });
    },
    [projectId, locale, patchAssistant],
  );

  const cancel = useCallback(() => {
    abort.current?.abort();
    api.cancelChat(projectId).catch(() => undefined);
  }, [projectId]);

  const clear = useCallback(() => setMessages([]), []);

  return { messages, streaming, activity, quotaPause, send, cancel, clear };
}
