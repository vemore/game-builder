import type {
  ContinuePlan,
  ConversationMessage,
  ConversationPlan,
  Locale,
  PlanAction,
  PlanReport,
  Step,
} from '@game-builder/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, streamChat } from '../api/client';
import { errorKeyOf, isApiError } from '../api/errors';
import { IDLE_ACTIVITY, applyChatEvent, startActivity, type ChatActivity } from './chatActivity';

export type { ChatActivity } from './chatActivity';

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  /** i18n key of an error that ended this turn. */
  errorKey?: string;
  /** Id of the message recorded by the server (answers to a plan refer to it). */
  serverId?: string;
  /** The step (commit id) this answer created: the game changed. */
  stepId?: string;
  /** Advanced mode: a plan waiting for the child's decision (or already decided). */
  plan?: ConversationPlan;
  /** Advanced mode: ready-made answers to the question the AI asked. */
  choices?: string[];
  /** Advanced mode: the status of each point of the plan this answer carried out. */
  planReport?: PlanReport;
  /** User message: what it was (GB-091); absent on conversations saved before. */
  action?: ConversationMessage['action'];
}

/** A recorded message of the conversation, as the chat shows it. */
export function fromConversation(m: ConversationMessage, id: number): ChatMessage {
  return {
    id,
    role: m.role,
    text: m.text,
    serverId: m.id,
    ...(m.stepId && { stepId: m.stepId }),
    ...(m.plan && { plan: m.plan }),
    ...(m.choices && { choices: m.choices }),
    ...(m.planReport && { planReport: m.planReport }),
    ...(m.errorKey && { errorKey: m.errorKey }),
    ...(m.action && { action: m.action }),
  };
}

export interface ChatQuotaPause {
  resumeAt: string | null;
}

interface UseChatOptions {
  projectId: string;
  locale: Locale;
  onDone: (result: { step: Step | null; reloadGame: boolean; text: string }) => void;
}

export interface ChatSendOptions {
  hidden?: boolean;
  planAction?: PlanAction;
  /** Carry out the points an earlier answer reported as not done (GB-011). */
  continuePlan?: ContinuePlan;
  /** "Autre idée": build the whole game from the wizard answers (GB-003). */
  generate?: boolean;
}

export interface ChatController {
  messages: ChatMessage[];
  /** False until the recorded conversation of the project has been loaded. */
  loaded: boolean;
  /** Advanced mode (GB-005) is on for this project. */
  advanced: boolean;
  setAdvanced: (advanced: boolean) => void;
  streaming: boolean;
  activity: ChatActivity;
  /** Set while the server holds the request because the quota guard paused the AI. */
  quotaPause: ChatQuotaPause | null;
  /**
   * `hidden` skips the child's bubble and the recorded conversation (automatic requests that the
   * child did not type). `planAction` answers a plan of the AI (advanced mode).
   */
  send: (text: string, options?: ChatSendOptions) => void;
  /** Add a local companion message (no AI call). */
  notice: (text: string) => void;
  cancel: () => void;
  clear: () => void;
}

/** Chat state machine on top of the SSE stream of POST /chat. */
export function useChat({ projectId, locale, onDone }: UseChatOptions): ChatController {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [advanced, setAdvancedState] = useState(false);
  const advancedRef = useRef(false);
  const loadedRef = useRef(false);
  const [streaming, setStreaming] = useState(false);
  const [activity, setActivity] = useState<ChatActivity>(IDLE_ACTIVITY);
  const [quotaPause, setQuotaPause] = useState<ChatQuotaPause | null>(null);
  const abort = useRef<AbortController | null>(null);
  const nextId = useRef(1);
  const busy = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => () => abort.current?.abort(), []);

  // The conversation is recorded by the server: show it again when the project is reopened.
  useEffect(() => {
    let cancelled = false;
    loadedRef.current = false;
    setLoaded(false);
    api
      .conversation(projectId)
      .then((conv) => {
        if (cancelled) return;
        setMessages(conv.messages.map((m) => fromConversation(m, nextId.current++)));
        advancedRef.current = conv.advanced;
        setAdvancedState(conv.advanced);
      })
      .catch(() => undefined)
      .finally(() => {
        if (cancelled) return;
        loadedRef.current = true;
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const setAdvanced = useCallback(
    (value: boolean) => {
      const previous = advancedRef.current;
      advancedRef.current = value;
      setAdvancedState(value);
      api.setConversationMode(projectId, value).catch(() => {
        advancedRef.current = previous;
        setAdvancedState(previous);
      });
    },
    [projectId],
  );

  const patchAssistant = useCallback((id: number, patch: (m: ChatMessage) => ChatMessage) => {
    setMessages((list) => list.map((m) => (m.id === id ? patch(m) : m)));
  }, []);

  const send = useCallback(
    (raw: string, options?: ChatSendOptions) => {
      const text = raw.trim();
      if (!text || busy.current || !loadedRef.current) return;
      busy.current = true;
      const planAction = options?.planAction;
      const userId = nextId.current++;
      const assistantId = nextId.current++;
      setMessages((list) => [
        ...list,
        ...(options?.hidden
          ? []
          : [
              {
                id: userId,
                role: 'user' as const,
                text,
                action: (options?.generate
                  ? 'build'
                  : planAction
                    ? 'plan'
                    : options?.continuePlan
                      ? 'continue'
                      : 'message') as ConversationMessage['action'],
              },
            ]),
        { id: assistantId, role: 'assistant', text: '' },
      ]);
      if (planAction) {
        const status = { approve: 'approved', modify: 'modified', refuse: 'refused' } as const;
        setMessages((list) =>
          withPlanStatus(list, planAction.messageId, status[planAction.action]),
        );
      }
      setStreaming(true);
      setActivity(startActivity(Date.now()));
      const controller = new AbortController();
      abort.current = controller;

      let answer = '';
      // A plan that could not be carried out can be validated again.
      const revertPlan = () => {
        if (planAction?.action === 'approve') {
          setMessages((list) => withPlanStatus(list, planAction.messageId, 'pending'));
        }
      };
      streamChat(
        projectId,
        {
          message: text,
          locale,
          // An automatic repair request (or a generation) always acts, whatever the mode.
          advanced: options?.hidden || options?.generate ? false : advancedRef.current,
          ...(options?.hidden && { hidden: true }),
          ...(options?.generate && { generate: true }),
          ...(planAction && { planAction }),
          ...(options?.continuePlan && { continuePlan: options.continuePlan }),
        },
        (event) => {
          switch (event.type) {
            case 'text':
              answer += event.delta;
              patchAssistant(assistantId, (m) => ({ ...m, text: m.text + event.delta }));
              break;
            case 'tool':
            case 'status':
              setActivity((a) => applyChatEvent(a, event, Date.now()));
              break;
            case 'quota_paused':
              setQuotaPause({ resumeAt: event.resumeAt });
              break;
            case 'quota_resumed':
              setQuotaPause(null);
              break;
            case 'plan':
              patchAssistant(assistantId, (m) => ({
                ...m,
                plan: {
                  items: event.items,
                  status: 'pending',
                  ...(event.title && { title: event.title }),
                },
              }));
              break;
            case 'choices':
              patchAssistant(assistantId, (m) => ({ ...m, choices: event.choices }));
              break;
            case 'plan_report':
              patchAssistant(assistantId, (m) => ({ ...m, planReport: { items: event.items } }));
              break;
            case 'error':
              patchAssistant(assistantId, (m) => ({ ...m, errorKey: event.messageKey }));
              revertPlan();
              break;
            case 'done':
              patchAssistant(assistantId, (m) => ({
                ...m,
                ...(event.messageId && { serverId: event.messageId }),
                ...(event.step && { stepId: event.step.id }),
              }));
              onDoneRef.current({ step: event.step, reloadGame: event.reloadGame, text: answer });
              break;
          }
        },
        controller.signal,
      )
        .catch((e: unknown) => {
          if (e instanceof DOMException && e.name === 'AbortError') {
            revertPlan();
            return;
          }
          patchAssistant(assistantId, (m) => ({
            ...m,
            errorKey: isApiError(e) ? e.messageKey : errorKeyOf(e),
          }));
          revertPlan();
        })
        .finally(() => {
          busy.current = false;
          abort.current = null;
          setStreaming(false);
          setActivity(IDLE_ACTIVITY);
          setQuotaPause(null);
          // Drop an assistant bubble that stayed empty (the turn only edited files).
          setMessages((list) =>
            list.filter(
              (m) =>
                !(
                  m.id === assistantId &&
                  m.text === '' &&
                  !m.errorKey &&
                  !m.plan &&
                  !m.choices &&
                  !m.planReport
                ),
            ),
          );
        });
    },
    [projectId, locale, patchAssistant],
  );

  const cancel = useCallback(() => {
    abort.current?.abort();
    api.cancelChat(projectId).catch(() => undefined);
  }, [projectId]);

  const notice = useCallback((text: string) => {
    setMessages((list) => [...list, { id: nextId.current++, role: 'assistant', text }]);
  }, []);

  const clear = useCallback(() => setMessages([]), []);

  return {
    messages,
    loaded,
    advanced,
    setAdvanced,
    streaming,
    activity,
    quotaPause,
    send,
    notice,
    cancel,
    clear,
  };
}

function withPlanStatus(
  list: ChatMessage[],
  serverId: string,
  status: ConversationPlan['status'],
): ChatMessage[] {
  return list.map((m) =>
    m.serverId === serverId && m.plan ? { ...m, plan: { ...m.plan, status } } : m,
  );
}
