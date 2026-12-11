import type {
  ChatEvent,
  ChatRequest,
  ChatTurnInfo,
  ContinuePlan,
  ConversationMessage,
  ConversationPlan,
  Locale,
  PlanAction,
  PlanReport,
  Step,
} from '@game-builder/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, attachChat, streamChat } from '../api/client';
import { StreamCutError, errorKeyOf, isApiError, isNetworkError } from '../api/errors';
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
  /** Client-side notice, not recorded by the server: kept when the conversation is reloaded. */
  local?: boolean;
  /** Recorded companion notice (GB-125), as opposed to an AI answer. */
  notice?: boolean;
}

/**
 * The conversation as the server has it, plus the local notices of `previous`, each put back
 * after the recorded message that preceded it.
 */
export function mergeLocalNotices(list: ChatMessage[], previous: ChatMessage[]): ChatMessage[] {
  if (!previous.some((m) => m.local)) return list;
  // GB-146: a notice may have been recorded while the list was being read; the server copy (a
  // recorded notice the screen did not have yet) replaces the local one, one for one.
  const seen = new Set(previous.map((m) => m.serverId).filter(Boolean));
  const fresh = list.filter((m) => m.notice && m.serverId && !seen.has(m.serverId));
  previous = previous.filter((m) => {
    if (!m.local) return true;
    const at = fresh.findIndex((f) => f.text === m.text);
    if (at < 0) return true;
    fresh.splice(at, 1);
    return false;
  });
  if (!previous.some((m) => m.local)) return list;
  const after = new Map<string | null, ChatMessage[]>();
  let anchor: string | null = null;
  for (const m of previous) {
    if (m.local) after.set(anchor, [...(after.get(anchor) ?? []), m]);
    else if (m.serverId) anchor = m.serverId;
  }
  const known = new Set(list.map((m) => m.serverId));
  const out: ChatMessage[] = [...(after.get(null) ?? [])];
  for (const m of list) {
    out.push(m);
    if (m.serverId) {
      out.push(...(after.get(m.serverId) ?? []));
      after.delete(m.serverId);
    }
  }
  // Anchored on a message the server no longer has: keep them at the end.
  for (const [k, v] of after) if (k !== null && !known.has(k)) out.push(...v);
  return out;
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
    ...(m.notice && { notice: true }),
  };
}

export interface ChatQuotaPause {
  resumeAt: string | null;
}

export interface ChatDoneResult {
  step: Step | null;
  reloadGame: boolean;
  text: string;
  /** An automatic request the child did not type (auto-fix): it must not arm another one. */
  hidden: boolean;
  /** The result was read by attaching to the turn (page reloaded, connection lost) (GB-116). */
  attached: boolean;
}

interface UseChatOptions {
  projectId: string;
  locale: Locale;
  onDone: (result: ChatDoneResult) => void;
  /**
   * The result of a turn was read again without its final event (turn gone from the server's
   * memory, connection never came back): refresh steps, config and project, and reload the game
   * when the newest step changed.
   */
  onResync?: () => void | Promise<void>;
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
  /** `reconnecting` while the link to a running turn is lost: the turn itself goes on (GB-116). */
  connection: 'live' | 'reconnecting';
  activity: ChatActivity;
  /** Set while the server holds the request because the quota guard paused the AI. */
  quotaPause: ChatQuotaPause | null;
  /**
   * `hidden` skips the child's bubble and the recorded conversation (automatic requests that the
   * child did not type). `planAction` answers a plan of the AI (advanced mode).
   */
  send: (text: string, options?: ChatSendOptions) => void;
  /**
   * Add a companion message (no AI call). It is recorded in the conversation (GB-125) so that it
   * survives a reload, unless the server already recorded it (`recorded`).
   */
  notice: (text: string, options?: { recorded?: boolean }) => void;
  cancel: () => void;
  clear: () => void;
}

/** Nothing received for this long (the server pings every 15 s): the link is dead. */
export const WATCHDOG_MS = 45_000;
/** Back from the background after this much silence: do not wait for the watchdog. */
export const STALE_ON_RETURN_MS = 20_000;
/** Consecutive failed reconnections before giving up (about two minutes). */
export const MAX_RECONNECT_FAILURES = 10;
/** After Stop, how long to wait for the server's `done` before giving up on it. */
export const CANCEL_FALLBACK_MS = 10_000;

const retryDelay = (failures: number): number => [1000, 2000, 4000, 8000][failures - 1] ?? 15_000;

const isAbort = (e: unknown): boolean => e instanceof DOMException && e.name === 'AbortError';

/** What the hook tracks about the turn it follows (one at a time). */
interface TurnCtx {
  session: number;
  assistantId: number;
  userId?: number;
  turnId?: string;
  hidden: boolean;
  planAction?: PlanAction;
  answer: string;
  /** The server's `done` or `error` was received. */
  sawTerminal: boolean;
  /** The conversation (and the game) must be read again at the end. */
  needsResync: boolean;
  /** The answer was (also) read through an attachment. */
  attached: boolean;
  forceEnd: boolean;
  cutByWatchdog: boolean;
  skipDelay: boolean;
  failures: number;
  controller: AbortController | null;
  lastByte: number;
  /** Set while waiting before a reconnection: call it to try at once. */
  wake: (() => void) | null;
  cancelTimer: ReturnType<typeof setTimeout> | null;
}

function newCtx(session: number, assistantId: number, init: Partial<TurnCtx> = {}): TurnCtx {
  return {
    session,
    assistantId,
    hidden: false,
    answer: '',
    sawTerminal: false,
    needsResync: false,
    attached: false,
    forceEnd: false,
    cutByWatchdog: false,
    skipDelay: false,
    failures: 0,
    controller: null,
    lastByte: Date.now(),
    wake: null,
    cancelTimer: null,
    ...init,
  };
}

/**
 * Chat state machine on top of the SSE stream of POST /chat. The turn lives on the server (GB-116):
 * when the stream breaks, the hook attaches again to the same turn instead of failing, and it picks
 * up a turn that is already running when the studio opens.
 */
export function useChat({ projectId, locale, onDone, onResync }: UseChatOptions): ChatController {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [advanced, setAdvancedState] = useState(false);
  const advancedRef = useRef(false);
  const loadedRef = useRef(false);
  const [streaming, setStreaming] = useState(false);
  const [connection, setConnection] = useState<'live' | 'reconnecting'>('live');
  const [activity, setActivity] = useState<ChatActivity>(IDLE_ACTIVITY);
  const [quotaPause, setQuotaPause] = useState<ChatQuotaPause | null>(null);
  const nextId = useRef(1);
  const busy = useRef(false);
  /** Changes when the project changes or the hook unmounts: older turns stop touching the state. */
  const sessionRef = useRef(0);
  const ctxRef = useRef<TurnCtx | null>(null);
  /** The last reconnection gave up: the next sign of life does one resync. */
  const gaveUp = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const onResyncRef = useRef(onResync);
  onResyncRef.current = onResync;

  const patchAssistant = useCallback((id: number, patch: (m: ChatMessage) => ChatMessage) => {
    setMessages((list) => list.map((m) => (m.id === id ? patch(m) : m)));
  }, []);

  const liveTurn = useCallback(async (): Promise<ChatTurnInfo | null> => {
    try {
      const { turn } = await api.chatTurn(projectId);
      return turn && turn.state !== 'ended' ? turn : null;
    } catch {
      return null;
    }
  }, [projectId]);

  /** Read the recorded conversation again; flag a request that never got an answer. */
  const reloadConversation = useCallback(
    async (session: number, checkLost: boolean): Promise<void> => {
      let conv;
      try {
        conv = await api.conversation(projectId);
      } catch {
        return;
      }
      if (sessionRef.current !== session) return;
      const list = conv.messages.map((m) => fromConversation(m, nextId.current++));
      if (checkLost && list.at(-1)?.role === 'user') {
        let live: boolean;
        try {
          const { turn } = await api.chatTurn(projectId);
          live = !!turn && turn.state !== 'ended';
        } catch {
          live = true; // cannot tell: do not claim the request was lost
        }
        if (sessionRef.current !== session) return;
        if (!live) {
          list.push({
            id: nextId.current++,
            role: 'assistant',
            text: '',
            errorKey: 'errors:turn_lost',
          });
        }
      }
      advancedRef.current = conv.advanced;
      setAdvancedState(conv.advanced);
      setMessages((prev) => mergeLocalNotices(list, prev));
    },
    [projectId],
  );

  /**
   * Follow one turn to its end: POST first (`body`), or attach to a turn already running. A broken
   * link never ends the turn: it reconnects, with a growing delay, and reads the turn again.
   */
  const follow = useCallback(
    async (ctx: TurnCtx, body: ChatRequest | null): Promise<void> => {
      const alive = () => sessionRef.current === ctx.session;
      let mode: 'post' | 'attach' = body ? 'post' : 'attach';
      ctxRef.current = ctx;

      // A plan that could not be carried out can be validated again.
      const revertPlan = () => {
        const planAction = ctx.planAction;
        if (planAction?.action === 'approve') {
          setMessages((list) => withPlanStatus(list, planAction.messageId, 'pending'));
        }
      };

      const handle = (event: ChatEvent, fromAttach: boolean) => {
        // A header alone proves nothing (a server that answers then hangs up): the link counts as
        // healthy again only once real events flow.
        if (event.type !== 'turn') ctx.failures = 0;
        switch (event.type) {
          case 'turn':
            ctx.turnId = event.turnId;
            ctx.hidden = event.hidden;
            setConnection('live');
            if (fromAttach) {
              // The replay sends the whole turn again: start the bubble over.
              ctx.answer = '';
              patchAssistant(ctx.assistantId, (m) => ({ id: m.id, role: m.role, text: '' }));
              setQuotaPause(null);
              setActivity(startActivity(Date.now() - event.elapsedMs));
            }
            break;
          case 'text':
            ctx.answer += event.delta;
            patchAssistant(ctx.assistantId, (m) => ({ ...m, text: m.text + event.delta }));
            break;
          case 'restart':
            // The turn starts its answer again after a retry (GB-123): drop the first attempt.
            ctx.answer = '';
            patchAssistant(ctx.assistantId, (m) => ({ id: m.id, role: m.role, text: '' }));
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
            patchAssistant(ctx.assistantId, (m) => ({
              ...m,
              plan: {
                items: event.items,
                status: 'pending',
                ...(event.title && { title: event.title }),
              },
            }));
            break;
          case 'choices':
            patchAssistant(ctx.assistantId, (m) => ({ ...m, choices: event.choices }));
            break;
          case 'plan_report':
            patchAssistant(ctx.assistantId, (m) => ({ ...m, planReport: { items: event.items } }));
            break;
          case 'error':
            ctx.sawTerminal = true;
            patchAssistant(ctx.assistantId, (m) => ({ ...m, errorKey: event.messageKey }));
            revertPlan();
            break;
          case 'done':
            ctx.sawTerminal = true;
            patchAssistant(ctx.assistantId, (m) => ({
              ...m,
              ...(event.messageId && { serverId: event.messageId }),
              ...(event.step && { stepId: event.step.id }),
            }));
            if (event.cancelled) revertPlan();
            onDoneRef.current({
              step: event.step,
              reloadGame: event.reloadGame,
              text: ctx.answer,
              hidden: ctx.hidden,
              attached: ctx.attached,
            });
            break;
        }
      };

      /** End of the turn for the UI. `errorKey` shows an error on the bubble (turn not recovered). */
      const finalize = async (errorKey?: string, resync = true): Promise<void> => {
        if (!alive()) return;
        if (ctx.cancelTimer !== null) clearTimeout(ctx.cancelTimer);
        if (errorKey) {
          patchAssistant(ctx.assistantId, (m) => ({ ...m, errorKey }));
          revertPlan();
        } else if (!ctx.sawTerminal) {
          revertPlan();
        }
        if (resync && ctx.needsResync) {
          if (!ctx.sawTerminal && !errorKey) await onResyncRef.current?.();
          await reloadConversation(ctx.session, !ctx.sawTerminal);
          if (!alive()) return;
        }
        if (ctxRef.current === ctx) ctxRef.current = null;
        busy.current = false;
        setStreaming(false);
        setConnection('live');
        setActivity(IDLE_ACTIVITY);
        setQuotaPause(null);
        // Drop an assistant bubble that stayed empty (the turn only edited files).
        setMessages((list) =>
          list.filter(
            (m) =>
              !(
                m.id === ctx.assistantId &&
                m.text === '' &&
                !m.errorKey &&
                !m.plan &&
                !m.choices &&
                !m.planReport
              ),
          ),
        );
      };

      for (;;) {
        if (!alive()) return;
        if (ctx.forceEnd) return finalize();
        const controller = new AbortController();
        ctx.controller = controller;
        ctx.lastByte = Date.now();
        ctx.cutByWatchdog = false;
        const fromAttach = mode === 'attach';
        if (fromAttach) ctx.attached = true;
        let failure: unknown = null;
        try {
          if (mode === 'post' && body) {
            await streamChat(
              projectId,
              body,
              (e) => handle(e, false),
              controller.signal,
              () => (ctx.lastByte = Date.now()),
            );
          } else {
            await attachChat(
              projectId,
              ctx.turnId,
              (e) => handle(e, true),
              controller.signal,
              () => (ctx.lastByte = Date.now()),
            );
          }
        } catch (e) {
          failure = e ?? new Error('unknown failure');
        }
        ctx.controller = null;
        if (!alive()) return;
        if (ctx.sawTerminal) return finalize();
        if (ctx.forceEnd) return finalize();

        // A broken link, a silent one or an unreachable server: the turn goes on, reconnect.
        const reconnect =
          failure === null ||
          failure instanceof StreamCutError ||
          (isAbort(failure) && ctx.cutByWatchdog) ||
          (mode === 'attach' && isNetworkError(failure));
        if (!reconnect) {
          if (isAbort(failure)) return finalize();
          if (!isApiError(failure)) return finalize(errorKeyOf(failure));
          if (mode === 'post' && failure.code === 'busy') {
            // Another tab (or an automatic request) is already running a turn: join it.
            if (ctx.userId !== undefined) {
              const userId = ctx.userId;
              setMessages((list) => list.filter((m) => m.id !== userId));
            }
            revertPlan();
            ctx.needsResync = true;
            mode = 'attach';
            continue;
          }
          if (isNetworkError(failure)) {
            // POST: no answer at all. Did the server get the request?
            const turn = ctx.turnId === undefined ? await liveTurn() : null;
            if (!alive()) return;
            if (ctx.turnId === undefined && !turn) return finalize('errors:network', false);
            ctx.needsResync = true;
            mode = 'attach';
            continue;
          }
          if (mode === 'attach' && failure.code === 'not_found') {
            // Unknown turn (kept 10 minutes, lost on restart): read the result instead.
            ctx.needsResync = true;
            return finalize();
          }
          return finalize(failure.messageKey);
        }

        ctx.needsResync = true;
        mode = 'attach';
        if (++ctx.failures >= MAX_RECONNECT_FAILURES) {
          gaveUp.current = true;
          return finalize('errors:network', false);
        }
        setConnection('reconnecting');
        if (ctx.skipDelay) {
          ctx.skipDelay = false;
        } else {
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, retryDelay(ctx.failures));
            ctx.wake = () => {
              clearTimeout(timer);
              resolve();
            };
          });
          ctx.wake = null;
        }
      }
    },
    [projectId, patchAssistant, liveTurn, reloadConversation],
  );

  /** Attach to a turn that is already running (studio opened or page reloaded during a turn). */
  const startAttached = useCallback(
    (turn: ChatTurnInfo) => {
      busy.current = true;
      setStreaming(true);
      const assistantId = nextId.current++;
      setMessages((list) => [...list, { id: assistantId, role: 'assistant', text: '' }]);
      setActivity(startActivity(Date.now() - turn.elapsedMs));
      const ctx = newCtx(sessionRef.current, assistantId, {
        turnId: turn.turnId,
        hidden: turn.hidden,
        needsResync: true,
        attached: true,
      });
      void follow(ctx, null);
    },
    [follow],
  );

  // The conversation is recorded by the server: show it again when the project is reopened. A turn
  // already running is picked up before `loaded` flips, so nothing starts a second one.
  useEffect(() => {
    let cancelled = false;
    const session = ++sessionRef.current;
    loadedRef.current = false;
    busy.current = false;
    gaveUp.current = false;
    setLoaded(false);
    setStreaming(false);
    setConnection('live');
    void (async () => {
      const [conv, turn] = await Promise.all([
        api.conversation(projectId).catch(() => null),
        liveTurn(),
      ]);
      if (cancelled) return;
      if (conv) {
        setMessages(conv.messages.map((m) => fromConversation(m, nextId.current++)));
        advancedRef.current = conv.advanced;
        setAdvancedState(conv.advanced);
      }
      if (turn) startAttached(turn);
      loadedRef.current = true;
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
      if (sessionRef.current === session) sessionRef.current++;
      const ctx = ctxRef.current;
      if (ctx) {
        ctx.controller?.abort();
        ctx.wake?.();
        if (ctx.cancelTimer !== null) clearTimeout(ctx.cancelTimer);
        ctxRef.current = null;
      }
    };
  }, [projectId, liveTurn, startAttached]);

  // The link may die without any error (device asleep, tab in the background): a watchdog notices
  // the silence, and a sign of life from the page triggers an immediate reconnection.
  useEffect(() => {
    const cutLink = (ctx: TurnCtx) => {
      ctx.cutByWatchdog = true;
      ctx.skipDelay = true;
      ctx.controller?.abort();
    };
    const timer = setInterval(() => {
      const ctx = ctxRef.current;
      if (ctx?.controller && Date.now() - ctx.lastByte > WATCHDOG_MS) cutLink(ctx);
    }, 5000);
    const kick = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const ctx = ctxRef.current;
      if (ctx) {
        if (ctx.wake) ctx.wake();
        else if (ctx.controller && Date.now() - ctx.lastByte > STALE_ON_RETURN_MS) cutLink(ctx);
        return;
      }
      if (gaveUp.current && !busy.current) {
        gaveUp.current = false;
        const session = sessionRef.current;
        void (async () => {
          const turn = await liveTurn();
          if (sessionRef.current !== session || busy.current) return;
          if (turn) {
            startAttached(turn);
          } else {
            await onResyncRef.current?.();
            await reloadConversation(session, true);
          }
        })();
      }
    };
    document.addEventListener('visibilitychange', kick);
    window.addEventListener('online', kick);
    window.addEventListener('pageshow', kick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', kick);
      window.removeEventListener('online', kick);
      window.removeEventListener('pageshow', kick);
    };
  }, [liveTurn, startAttached, reloadConversation]);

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
      setConnection('live');
      setActivity(startActivity(Date.now()));
      const ctx = newCtx(sessionRef.current, assistantId, {
        hidden: !!options?.hidden,
        ...(!options?.hidden && { userId }),
        ...(planAction && { planAction }),
      });
      void follow(ctx, {
        message: text,
        locale,
        // An automatic repair request (or a generation) always acts, whatever the mode.
        advanced: options?.hidden || options?.generate ? false : advancedRef.current,
        ...(options?.hidden && { hidden: true }),
        ...(options?.generate && { generate: true }),
        ...(planAction && { planAction }),
        ...(options?.continuePlan && { continuePlan: options.continuePlan }),
      });
    },
    [locale, follow],
  );

  /**
   * Stop: ask the server, then keep listening for its `done` (cancelled), so the answer and the
   * plan stay consistent. If it does not come, give up on it after a while.
   */
  const cancel = useCallback(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    ctx.needsResync = true;
    api.cancelChat(projectId).catch(() => undefined);
    ctx.wake?.();
    if (ctx.cancelTimer === null) {
      ctx.cancelTimer = setTimeout(() => {
        ctx.forceEnd = true;
        ctx.controller?.abort();
        ctx.wake?.();
      }, CANCEL_FALLBACK_MS);
    }
  }, [projectId]);

  const notice = useCallback(
    (text: string, options?: { recorded?: boolean }) => {
      const id = nextId.current++;
      const recorded = options?.recorded === true;
      setMessages((list) => [
        ...list,
        { id, role: 'assistant', text, ...(!recorded && { local: true }) },
      ]);
      if (recorded) return;
      // Kept by the server (GB-125): once recorded the notice is an ordinary message of the
      // conversation, found again after a reload. Until then (or if this fails) it stays local.
      const session = sessionRef.current;
      api
        .addNotice(projectId, text)
        .then((saved) => {
          if (sessionRef.current !== session) return;
          setMessages((list) =>
            list.map((m) => {
              if (m.id !== id) return m;
              const { local: _local, ...rest } = m;
              return { ...rest, serverId: saved.id };
            }),
          );
        })
        .catch(() => undefined);
    },
    [projectId],
  );

  const clear = useCallback(() => setMessages([]), []);

  return {
    messages,
    loaded,
    advanced,
    setAdvanced,
    streaming,
    connection,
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
