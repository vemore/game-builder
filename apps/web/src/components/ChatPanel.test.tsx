import { IDLE_ACTIVITY } from '../hooks/chatActivity';
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatController } from '../hooks/useChat';
import { renderApp } from '../test/render';
import { ChatPanel } from './ChatPanel';

const idleChat = (overrides: Partial<ChatController> = {}): ChatController => ({
  messages: [],
  streaming: false,
  activity: IDLE_ACTIVITY,
  quotaPause: null,
  send: vi.fn(),
  notice: vi.fn(),
  cancel: vi.fn(),
  clear: vi.fn(),
  ...overrides,
});

describe('ChatPanel', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('hides the microphone when the Web Speech API is missing', () => {
    renderApp(
      <ChatPanel projectId="my-game" chat={idleChat()} quotaPaused={false} onHeroSet={vi.fn()} />,
    );
    expect(screen.queryByRole('button', { name: 'Parler' })).toBeNull();
  });

  it('shows the microphone when SpeechRecognition exists', () => {
    class FakeRecognition {
      start() {}
      stop() {}
      abort() {}
    }
    (window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition;
    renderApp(
      <ChatPanel projectId="my-game" chat={idleChat()} quotaPaused={false} onHeroSet={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Parler' })).toBeInTheDocument();
    delete (window as unknown as Record<string, unknown>).SpeechRecognition;
  });

  it('sends the typed message', () => {
    const chat = idleChat();
    renderApp(
      <ChatPanel projectId="my-game" chat={chat} quotaPaused={false} onHeroSet={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText('Ton message'), {
      target: { value: 'Ajoute un dragon' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    expect(chat.send).toHaveBeenCalledWith('Ajoute un dragon');
  });

  it('turns a suggestion chip into a message', () => {
    const chat = idleChat();
    renderApp(
      <ChatPanel projectId="my-game" chat={chat} quotaPaused={false} onHeroSet={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ajoute des ennemis' }));
    expect(chat.send).toHaveBeenCalledWith('Ajoute des ennemis');
  });

  it('renders the assistant answer as safe Markdown', () => {
    const chat = idleChat({
      messages: [
        { id: 1, role: 'assistant', text: '**Comment on joue :**\n- saute\n- cours <b>x</b>' },
      ],
    });
    const { container } = renderApp(
      <ChatPanel projectId="my-game" chat={chat} quotaPaused={false} onHeroSet={vi.fn()} />,
    );
    expect(container.querySelector('.bubble__md strong')?.textContent).toBe('Comment on joue :');
    expect(container.querySelectorAll('.bubble__md li')).toHaveLength(2);
    expect(container.querySelector('.bubble__md b')).toBeNull();
  });

  it('underlines glossary words in the answer and highlights the concept paragraph', () => {
    const chat = idleChat({
      messages: [
        {
          id: 1,
          role: 'assistant',
          text: "J'ai ajouté un ennemi.\n\n💡 Une **collision**, c'est quand deux choses se touchent.\n\nTu veux savoir ce qu'est la gravité ?",
        },
      ],
    });
    const { container } = renderApp(
      <ChatPanel projectId="my-game" chat={chat} quotaPaused={false} onHeroSet={vi.fn()} />,
    );
    expect(container.querySelector('.bubble__md p.concept')?.textContent).toContain(
      '💡 Une collision',
    );
    const words = [...container.querySelectorAll('.bubble__md button.gloss')].map(
      (b) => b.textContent,
    );
    expect(words).toEqual(['collision', 'gravité']);
    fireEvent.click(screen.getByRole('button', { name: 'gravité' }));
    expect(screen.getByRole('dialog', { name: 'gravité' })).toBeInTheDocument();
  });
});
