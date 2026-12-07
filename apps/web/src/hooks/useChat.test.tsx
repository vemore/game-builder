import type { ChatEvent, ChatRequest, ConversationResponse } from '@game-builder/shared';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useChat } from './useChat';

const mocks = vi.hoisted(() => ({
  conversation: vi.fn(),
  setConversationMode: vi.fn(),
  cancelChat: vi.fn(),
  streamChat: vi.fn(),
}));

vi.mock('../api/client', () => ({
  api: {
    conversation: mocks.conversation,
    setConversationMode: mocks.setConversationMode,
    cancelChat: mocks.cancelChat,
  },
  streamChat: mocks.streamChat,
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
  const hook = renderHook(() => useChat({ projectId: 'my-game', locale: 'fr', onDone }));
  return { ...hook, onDone };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.conversation.mockResolvedValue({ advanced: false, messages: [] });
  mocks.setConversationMode.mockResolvedValue(true);
  mocks.cancelChat.mockResolvedValue(undefined);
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
