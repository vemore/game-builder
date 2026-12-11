import type { ChatEvent, ChatRequest, ConversationResponse } from '@game-builder/shared';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError, StreamCutError } from '../api/errors';
import { mergeLocalNotices, useChat, type ChatMessage } from './useChat';

const mocks = vi.hoisted(() => ({
  conversation: vi.fn(),
  setConversationMode: vi.fn(),
  cancelChat: vi.fn(),
  streamChat: vi.fn(),
  attachChat: vi.fn(),
  chatTurn: vi.fn(),
  addNotice: vi.fn(),
}));

vi.mock('../api/client', () => ({
  api: {
    conversation: mocks.conversation,
    setConversationMode: mocks.setConversationMode,
    cancelChat: mocks.cancelChat,
    chatTurn: mocks.chatTurn,
    addNotice: mocks.addNotice,
  },
  streamChat: mocks.streamChat,
  attachChat: mocks.attachChat,
}));

const STEP = {
  id: 'abcdef0',
  index: 3,
  title: { text: "J'ai ajouté une pièce." },
  kind: 'ai' as const,
  createdAt: '2026-12-06T10:00:00.000Z',
};

const recorded: ConversationResponse = {
  advanced: true,
  messages: [
    { id: 'u1', role: 'user', text: 'Salut', createdAt: STEP.createdAt, mode: 'advanced' },
    {
      id: 'a1',
      role: 'assistant',
      text: 'Voici un plan.',
      createdAt: STEP.createdAt,
      mode: 'advanced',
      plan: { items: ['Un', 'Deux'], status: 'pending' },
    },
  ],
};

/** The server answers the next request with these events. */
function script(events: ChatEvent[]) {
  mocks.streamChat.mockImplementationOnce(
    async (_id: string, _body: ChatRequest, onEvent: (e: ChatEvent) => void) => {
      for (const e of events) onEvent(e);
    },
  );
}

function mount() {
  const onDone = vi.fn();
  const onResync = vi.fn();
  const hook = renderHook(() => useChat({ projectId: 'my-game', locale: 'fr', onDone, onResync }));
  return { ...hook, onDone, onResync };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.streamChat.mockReset();
  mocks.attachChat.mockReset();
  mocks.conversation.mockResolvedValue({ advanced: false, messages: [] });
  mocks.setConversationMode.mockResolvedValue(true);
  mocks.cancelChat.mockResolvedValue(undefined);
  mocks.chatTurn.mockResolvedValue({ turn: null });
  mocks.addNotice.mockImplementation(async (_id: string, text: string) => ({
    id: 'n1',
    role: 'assistant',
    text,
    createdAt: STEP.createdAt,
    mode: 'guided',
    notice: true,
  }));
});

describe('useChat', () => {
  it('shows the recorded conversation and mode when the project is reopened', async () => {
    mocks.conversation.mockResolvedValue(recorded);
    const { result } = mount();
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.advanced).toBe(true);
    expect(result.current.messages.map((m) => [m.role, m.text])).toEqual([
      ['user', 'Salut'],
      ['assistant', 'Voici un plan.'],
    ]);
    expect(result.current.messages[1]).toMatchObject({
      serverId: 'a1',
      plan: { status: 'pending' },
    });
  });

  it('stays usable when the conversation cannot be loaded', async () => {
    mocks.conversation.mockRejectedValue(new Error('offline'));
    const { result } = mount();
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.messages).toEqual([]);
  });

  it('remembers the mode on the server and puts it back when that fails', async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.loaded).toBe(true));
    act(() => result.current.setAdvanced(true));
    expect(result.current.advanced).toBe(true);
    expect(mocks.setConversationMode).toHaveBeenCalledWith('my-game', true);

    mocks.setConversationMode.mockRejectedValue(new Error('offline'));
    act(() => result.current.setAdvanced(false));
    await waitFor(() => expect(result.current.advanced).toBe(true));
  });

  it('sends the mode with each request, but never lets an automatic one switch it', async () => {
    mocks.conversation.mockResolvedValue({ advanced: true, messages: [] });
    const { result } = mount();
    await waitFor(() => expect(result.current.advanced).toBe(true));
    script([{ type: 'done', step: null, reloadGame: false }]);
    await act(async () => result.current.send('Bonjour'));
    script([{ type: 'done', step: null, reloadGame: false }]);
    await act(async () => result.current.send('auto', { hidden: true }));
    const bodies = mocks.streamChat.mock.calls.map((c) => c[1] as ChatRequest);
    expect(bodies[0]).toMatchObject({ message: 'Bonjour', advanced: true });
    expect(bodies[0]?.hidden).toBeUndefined();
    expect(bodies[1]).toMatchObject({ message: 'auto', advanced: false, hidden: true });
  });

  it('keeps a plan and the answer buttons of a turn, with the recorded message id', async () => {
    const { result, onDone } = mount();
    await waitFor(() => expect(result.current.loaded).toBe(true));
    script([
      { type: 'text', delta: 'Tu veux quoi ?' },
      { type: 'plan', title: 'Le plan', items: ['Un', 'Deux'] },
      { type: 'choices', choices: ['A', 'B'] },
      { type: 'done', step: null, reloadGame: false, messageId: 'srv-1' },
    ]);
    await act(async () => result.current.send('Ajoute des clients'));
    const answer = result.current.messages.at(-1)!;
    expect(answer).toMatchObject({
      role: 'assistant',
      text: 'Tu veux quoi ?',
      serverId: 'srv-1',
      choices: ['A', 'B'],
      plan: { title: 'Le plan', items: ['Un', 'Deux'], status: 'pending' },
    });
    expect(answer.stepId).toBeUndefined();
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ step: null, reloadGame: false }));
  });

  it('shows the plan report of an answer, and asks to continue the points left undone', async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.loaded).toBe(true));
    const items = [
      { text: 'Un', done: true },
      { text: 'Deux', done: false, reason: 'Trop long' },
    ];
    script([
      { type: 'text', delta: 'Voilà.' },
      { type: 'plan_report', items },
      { type: 'done', step: STEP, reloadGame: true, messageId: 'srv-9' },
    ]);
    await act(async () => result.current.send('Oui'));
    expect(result.current.messages.at(-1)).toMatchObject({
      serverId: 'srv-9',
      planReport: { items },
    });

    script([{ type: 'done', step: null, reloadGame: false }]);
    await act(async () =>
      result.current.send('Continue', { continuePlan: { messageId: 'srv-9' } }),
    );
    const body = mocks.streamChat.mock.calls.at(-1)![1] as ChatRequest;
    expect(body.continuePlan).toEqual({ messageId: 'srv-9' });
  });

  it('shows the recorded plan report when the project is reopened', async () => {
    const report = { items: [{ text: 'Un', done: false, reason: 'Trop long' }] };
    mocks.conversation.mockResolvedValue({
      advanced: true,
      messages: [
        {
          id: 'a2',
          role: 'assistant',
          text: 'Fini.',
          createdAt: STEP.createdAt,
          mode: 'advanced',
          planReport: report,
        },
      ],
    });
    const { result } = mount();
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.messages[0]).toMatchObject({ planReport: report });
  });

  it('links the answer to the step it created', async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.loaded).toBe(true));
    script([
      { type: 'text', delta: "J'ai ajouté une pièce." },
      { type: 'done', step: STEP, reloadGame: true, messageId: 'srv-2' },
    ]);
    await act(async () => result.current.send('Ajoute une pièce'));
    expect(result.current.messages.at(-1)).toMatchObject({ stepId: 'abcdef0', serverId: 'srv-2' });
  });

  it('marks the plan as answered at once, and back to pending when carrying it out fails', async () => {
    mocks.conversation.mockResolvedValue(recorded);
    const { result } = mount();
    await waitFor(() => expect(result.current.loaded).toBe(true));
    const planOf = () => result.current.messages.find((m) => m.serverId === 'a1')?.plan?.status;

    script([{ type: 'done', step: STEP, reloadGame: true, messageId: 'srv-3' }]);
    await act(async () =>
      result.current.send('Oui', { planAction: { messageId: 'a1', action: 'approve' } }),
    );
    expect(planOf()).toBe('approved');
    expect(mocks.streamChat.mock.calls[0]?.[1]).toMatchObject({
      planAction: { messageId: 'a1', action: 'approve' },
    });

    // Another plan, refused: stays refused. Then an approval that fails: back to pending.
    mocks.conversation.mockResolvedValue(recorded);
    const second = mount();
    await waitFor(() => expect(second.result.current.loaded).toBe(true));
    script([{ type: 'error', messageKey: 'errors:agent_failed' }]);
    await act(async () =>
      second.result.current.send('Oui', { planAction: { messageId: 'a1', action: 'approve' } }),
    );
    expect(second.result.current.messages.find((m) => m.serverId === 'a1')?.plan?.status).toBe(
      'pending',
    );
  });

  it('does not send before the recorded conversation is loaded', async () => {
    let release: (v: ConversationResponse) => void = () => undefined;
    mocks.conversation.mockReturnValue(new Promise((r) => (release = r)));
    const { result } = mount();
    act(() => result.current.send('trop tôt'));
    expect(mocks.streamChat).not.toHaveBeenCalled();
    await act(async () => release({ advanced: false, messages: [] }));
    expect(result.current.loaded).toBe(true);
  });
});

describe('useChat: the turn survives a lost connection (GB-116)', () => {
  const TURN_ID = '3f2b8d9e-7c1a-4f55-9a2e-0d6b1c8e4a11';
  const turn = (elapsedMs = 0, hidden = false): ChatEvent => ({
    type: 'turn',
    turnId: TURN_ID,
    elapsedMs,
    hidden,
    generate: false,
  });
  const liveInfo = (hidden = false) => ({
    turnId: TURN_ID,
    state: 'running' as const,
    elapsedMs: 5000,
    hidden,
    generate: false,
  });
  const DONE: ChatEvent = { type: 'done', step: STEP, reloadGame: true, messageId: 'srv-5' };
  const abortError = () => new DOMException('aborted', 'AbortError');

  /** A stream that sends `events`, then stays open until it is aborted. */
  const hanging =
    (events: ChatEvent[]) =>
    async (_a: unknown, _b: unknown, onEvent: (e: ChatEvent) => void, signal?: AbortSignal) => {
      for (const e of events) onEvent(e);
      await new Promise<void>((_, reject) =>
        signal?.addEventListener('abort', () => reject(abortError()), { once: true }),
      );
    };
  const attachScript = (events: ChatEvent[]) =>
    mocks.attachChat.mockImplementationOnce(
      async (_id: string, _turnId: unknown, onEvent: (e: ChatEvent) => void) => {
        for (const e of events) onEvent(e);
      },
    );
  const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function mountLoaded() {
    const m = mount();
    await waitFor(() => expect(m.result.current.loaded).toBe(true));
    return m;
  }

  it('reconnects after a read error without showing an error, then reads the whole turn', async () => {
    const { result, onDone } = await mountLoaded();
    mocks.streamChat.mockImplementationOnce(
      async (_i: string, _b: ChatRequest, onEvent: (e: ChatEvent) => void) => {
        onEvent(turn());
        onEvent({ type: 'text', delta: 'Je regarde' });
        throw new StreamCutError();
      },
    );
    attachScript([turn(4000), { type: 'text', delta: 'Je regarde ton jeu.' }, DONE]);
    act(() => result.current.send('Ajoute une pièce'));
    await waitFor(() => expect(result.current.connection).toBe('reconnecting'));
    expect(result.current.streaming).toBe(true);
    expect(result.current.messages.at(-1)?.errorKey).toBeUndefined();

    mocks.conversation.mockResolvedValueOnce(recorded);
    await advance(1000);
    await waitFor(() => expect(result.current.streaming).toBe(false));
    expect(mocks.attachChat).toHaveBeenCalledWith(
      'my-game',
      TURN_ID,
      expect.any(Function),
      expect.anything(),
      expect.any(Function),
    );
    expect(onDone).toHaveBeenCalledWith(
      expect.objectContaining({ attached: true, hidden: false, text: 'Je regarde ton jeu.' }),
    );
    expect(result.current.connection).toBe('live');
    // The conversation was read again at the end of the interrupted turn.
    expect(result.current.messages.map((m) => m.serverId)).toEqual(['u1', 'a1']);
  });

  it('does not double the text: the replay starts the bubble over', async () => {
    const { result } = await mountLoaded();
    mocks.streamChat.mockImplementationOnce(
      async (_i: string, _b: ChatRequest, onEvent: (e: ChatEvent) => void) => {
        onEvent(turn());
        onEvent({ type: 'text', delta: 'Abc' });
        // Ends without done or error.
      },
    );
    mocks.attachChat.mockImplementationOnce(hanging([turn(), { type: 'text', delta: 'Abcdef' }]));
    act(() => result.current.send('Salut'));
    await advance(1000);
    await waitFor(() => expect(result.current.messages.at(-1)?.text).toBe('Abcdef'));
    expect(result.current.connection).toBe('live');
  });

  it('starts the bubble over when the turn restarts its answer (GB-123)', async () => {
    const { result } = await mountLoaded();
    script([
      turn(),
      { type: 'text', delta: 'Premier essai. ' },
      { type: 'plan', items: ['Un'] },
      { type: 'restart' },
      { type: 'text', delta: 'Second essai.' },
      { type: 'done', step: null, reloadGame: false },
    ]);
    await act(async () => result.current.send('Salut'));
    const last = result.current.messages.at(-1);
    expect(last?.text).toBe('Second essai.');
    expect(last?.plan).toBeUndefined();
  });

  it('records a notice on the server and links it to the recorded message (GB-125)', async () => {
    const { result } = await mountLoaded();
    act(() => result.current.notice('Je corrige.'));
    expect(result.current.messages.at(-1)).toMatchObject({ text: 'Je corrige.', local: true });
    await waitFor(() => expect(result.current.messages.at(-1)?.serverId).toBe('n1'));
    expect(result.current.messages.at(-1)?.local).toBeUndefined();
    expect(mocks.addNotice).toHaveBeenCalledWith('my-game', 'Je corrige.');
  });

  it('keeps a notice local when the server cannot record it, and skips a recorded one', async () => {
    const { result } = await mountLoaded();
    mocks.addNotice.mockRejectedValueOnce(new Error('offline'));
    act(() => result.current.notice('Hors ligne.'));
    await act(async () => undefined);
    expect(result.current.messages.at(-1)).toMatchObject({ text: 'Hors ligne.', local: true });
    mocks.addNotice.mockClear();
    act(() => result.current.notice('Déjà enregistré.', { recorded: true }));
    expect(mocks.addNotice).not.toHaveBeenCalled();
    expect(result.current.messages.at(-1)?.local).toBeUndefined();
  });

  it('reads the result when the turn is unknown to the server, and flags a lost request', async () => {
    const { result, onResync } = await mountLoaded();
    mocks.streamChat.mockImplementationOnce(async () => {
      throw new StreamCutError();
    });
    mocks.attachChat.mockRejectedValueOnce(
      new ApiClientError('not_found', 'errors:turn_not_found', 404),
    );
    mocks.conversation.mockResolvedValueOnce({
      advanced: false,
      messages: [
        { id: 'u9', role: 'user', text: 'Ajoute', createdAt: STEP.createdAt, mode: 'guided' },
      ],
    });
    act(() => result.current.send('Ajoute'));
    await advance(1000);
    await waitFor(() => expect(result.current.streaming).toBe(false));
    expect(onResync).toHaveBeenCalled();
    expect(result.current.messages.at(-1)).toMatchObject({
      role: 'assistant',
      errorKey: 'errors:turn_lost',
    });
  });

  it('picks up a running turn on load, before it says it is loaded', async () => {
    mocks.chatTurn.mockResolvedValue({ turn: liveInfo() });
    mocks.attachChat.mockImplementationOnce(
      hanging([turn(5000), { type: 'text', delta: 'En route' }]),
    );
    const { result, onDone } = mount();
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.streaming).toBe(true);
    await waitFor(() => expect(result.current.messages.at(-1)?.text).toBe('En route'));
    // A request typed meanwhile is not sent.
    act(() => result.current.send('trop tôt'));
    expect(mocks.streamChat).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('ignores a turn that already ended', async () => {
    mocks.chatTurn.mockResolvedValue({
      turn: { ...liveInfo(), state: 'ended', result: { outcome: 'done', reloadGame: true } },
    });
    const { result } = await mountLoaded();
    expect(mocks.attachChat).not.toHaveBeenCalled();
    expect(result.current.streaming).toBe(false);
  });

  it('joins the running turn when the server answers 409 busy, without an error bubble', async () => {
    const { result, onDone } = await mountLoaded();
    mocks.streamChat.mockRejectedValueOnce(new ApiClientError('busy', 'errors:busy', 409));
    attachScript([turn(), { type: 'text', delta: 'Déjà en cours' }, DONE]);
    mocks.conversation.mockResolvedValueOnce(recorded);
    act(() => result.current.send('Encore'));
    await waitFor(() => expect(result.current.streaming).toBe(false));
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ attached: true }));
    expect(result.current.messages.some((m) => m.errorKey)).toBe(false);
    expect(result.current.messages.some((m) => m.text === 'Encore')).toBe(false);
  });

  it('attaches when the network fails before the answer but the server did get the request', async () => {
    const { result, onDone } = await mountLoaded();
    mocks.streamChat.mockRejectedValueOnce(new ApiClientError('internal', 'errors:network'));
    mocks.chatTurn.mockResolvedValue({ turn: liveInfo() });
    attachScript([turn(), DONE]);
    act(() => result.current.send('Ajoute'));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(result.current.messages.some((m) => m.errorKey)).toBe(false);
  });

  it('shows the network error when the server never got the request', async () => {
    const { result } = await mountLoaded();
    mocks.streamChat.mockRejectedValueOnce(new ApiClientError('internal', 'errors:network'));
    act(() => result.current.send('Ajoute'));
    await waitFor(() => expect(result.current.streaming).toBe(false));
    expect(result.current.messages.at(-1)?.errorKey).toBe('errors:network');
    expect(mocks.attachChat).not.toHaveBeenCalled();
  });

  it('Stop asks the server and waits for its done (cancelled)', async () => {
    const { result, onDone } = await mountLoaded();
    let emit: (e: ChatEvent) => void = () => undefined;
    let finish: () => void = () => undefined;
    mocks.streamChat.mockImplementationOnce(
      async (_i: string, _b: ChatRequest, onEvent: (e: ChatEvent) => void) => {
        emit = onEvent;
        onEvent(turn());
        await new Promise<void>((resolve) => (finish = resolve));
      },
    );
    mocks.conversation.mockResolvedValue(recorded);
    act(() => result.current.send('Ajoute'));
    await waitFor(() => expect(result.current.streaming).toBe(true));
    act(() => result.current.cancel());
    expect(mocks.cancelChat).toHaveBeenCalledWith('my-game');
    expect(result.current.streaming).toBe(true);
    await act(async () => {
      emit({ type: 'done', step: null, reloadGame: false, cancelled: true, messageId: 'srv-7' });
      finish();
    });
    await waitFor(() => expect(result.current.streaming).toBe(false));
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ step: null, reloadGame: false }));
  });

  it('Stop gives up on the server after 10 seconds and reads the result', async () => {
    const { result, onResync } = await mountLoaded();
    mocks.streamChat.mockImplementationOnce(hanging([turn()]));
    act(() => result.current.send('Ajoute'));
    await waitFor(() => expect(result.current.streaming).toBe(true));
    act(() => result.current.cancel());
    await advance(9000);
    expect(result.current.streaming).toBe(true);
    await advance(2000);
    await waitFor(() => expect(result.current.streaming).toBe(false));
    expect(onResync).toHaveBeenCalled();
  });

  it('tries again at once when the page becomes visible again', async () => {
    const { result } = await mountLoaded();
    mocks.streamChat.mockImplementationOnce(async () => {
      throw new StreamCutError();
    });
    mocks.attachChat.mockImplementationOnce(hanging([turn()]));
    act(() => result.current.send('Ajoute'));
    await waitFor(() => expect(result.current.connection).toBe('reconnecting'));
    expect(mocks.attachChat).not.toHaveBeenCalled();
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(mocks.attachChat).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.connection).toBe('live'));
  });

  it('cuts a silent stream after 45 seconds and reattaches', async () => {
    const { result } = await mountLoaded();
    mocks.streamChat.mockImplementationOnce(hanging([turn()]));
    mocks.attachChat.mockImplementationOnce(hanging([turn()]));
    act(() => result.current.send('Ajoute'));
    await waitFor(() => expect(result.current.streaming).toBe(true));
    await advance(40_000);
    expect(mocks.attachChat).not.toHaveBeenCalled();
    await advance(10_000);
    await waitFor(() => expect(mocks.attachChat).toHaveBeenCalledTimes(1));
  });

  it('gives up with the network error after 10 failed reconnections', async () => {
    const { result } = await mountLoaded();
    mocks.streamChat.mockImplementationOnce(async () => {
      throw new StreamCutError();
    });
    mocks.attachChat.mockRejectedValue(new ApiClientError('internal', 'errors:network'));
    act(() => result.current.send('Ajoute'));
    await advance(300_000);
    await waitFor(() => expect(result.current.streaming).toBe(false));
    expect(result.current.messages.at(-1)?.errorKey).toBe('errors:network');
    expect(mocks.attachChat.mock.calls.length).toBeLessThanOrEqual(10);
  });

  it('gives up when the server only sends the header then hangs up, every time', async () => {
    const { result } = await mountLoaded();
    mocks.streamChat.mockImplementationOnce(async () => {
      throw new StreamCutError();
    });
    mocks.attachChat.mockImplementation(
      async (_id: string, _t: unknown, onEvent: (e: ChatEvent) => void) => onEvent(turn()),
    );
    act(() => result.current.send('Ajoute'));
    await advance(300_000);
    await waitFor(() => expect(result.current.streaming).toBe(false));
    expect(result.current.messages.at(-1)?.errorKey).toBe('errors:network');
    expect(mocks.attachChat.mock.calls.length).toBeLessThanOrEqual(10);
  });

  it('does not stop the turn when the page goes away', async () => {
    const { result, unmount } = await mountLoaded();
    mocks.streamChat.mockImplementationOnce(hanging([turn()]));
    act(() => result.current.send('Ajoute'));
    await waitFor(() => expect(result.current.streaming).toBe(true));
    unmount();
    expect(mocks.cancelChat).not.toHaveBeenCalled();
  });
});

describe('mergeLocalNotices', () => {
  const m = (id: number, extra: Partial<ChatMessage> = {}): ChatMessage => ({
    id,
    role: 'assistant',
    text: `m${id}`,
    ...extra,
  });
  it('puts a local notice back after the recorded message that preceded it', () => {
    const previous = [m(1, { serverId: 'a' }), m(2, { local: true }), m(3, { serverId: 'b' })];
    const list = [m(10, { serverId: 'a' }), m(11, { serverId: 'b' }), m(12, { serverId: 'c' })];
    expect(mergeLocalNotices(list, previous).map((x) => x.id)).toEqual([10, 2, 11, 12]);
  });
  it('drops a local notice the server has just recorded (GB-146)', () => {
    const previous = [m(1, { serverId: 'a' }), m(2, { local: true, text: 'undone' })];
    const list = [m(10, { serverId: 'a' }), m(11, { serverId: 'n', notice: true, text: 'undone' })];
    expect(mergeLocalNotices(list, previous).map((x) => x.id)).toEqual([10, 11]);
  });
  it('keeps a local notice when only an older identical notice is recorded', () => {
    const previous = [
      m(1, { serverId: 'n', notice: true, text: 'undone' }),
      m(2, { local: true, text: 'undone' }),
    ];
    const list = [m(10, { serverId: 'n', notice: true, text: 'undone' })];
    expect(mergeLocalNotices(list, previous).map((x) => x.id)).toEqual([10, 2]);
  });
  it('returns the server list untouched without notices', () => {
    const list = [m(10, { serverId: 'a' })];
    expect(mergeLocalNotices(list, [m(1)])).toBe(list);
  });
});
