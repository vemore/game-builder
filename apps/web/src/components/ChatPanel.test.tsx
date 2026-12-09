import { IDLE_ACTIVITY } from '../hooks/chatActivity';
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatController } from '../hooks/useChat';
import { sampleSteps } from '../test/fixtures';
import { renderApp } from '../test/render';
import { ChatPanel } from './ChatPanel';

const idleChat = (overrides: Partial<ChatController> = {}): ChatController => ({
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

  describe('advanced mode', () => {
    const plan = {
      title: 'Les clients',
      items: ['Ajouter des clients', 'Une barre de patience'],
      status: 'pending' as const,
    };

    it('turns advanced mode on and off with a switch, and shows the mode in the hint', () => {
      const setAdvanced = vi.fn();
      const { rerender } = renderApp(
        <ChatPanel
          projectId="my-game"
          chat={idleChat({ setAdvanced })}
          quotaPaused={false}
          onHeroSet={vi.fn()}
        />,
      );
      const toggle = screen.getByRole('switch', { name: 'Mode avancé' });
      expect(toggle).toHaveAttribute('aria-checked', 'false');
      fireEvent.click(toggle);
      expect(setAdvanced).toHaveBeenCalledWith(true);
      rerender(
        <ChatPanel
          projectId="my-game"
          chat={idleChat({ setAdvanced, advanced: true })}
          quotaPaused={false}
          onHeroSet={vi.fn()}
        />,
      );
      expect(screen.getByRole('switch', { name: 'Mode avancé' })).toHaveAttribute(
        'aria-checked',
        'true',
      );
      expect(screen.getByText(/sans toucher au jeu/)).toBeInTheDocument();
    });

    it('shows no advanced extras in guided mode', () => {
      const chat = idleChat({
        messages: [
          { id: 1, role: 'assistant', text: 'Voici.', serverId: 'm1', plan, stepId: 'bbbbbbb' },
        ],
      });
      renderApp(
        <ChatPanel
          projectId="my-game"
          chat={chat}
          quotaPaused={false}
          onHeroSet={vi.fn()}
          steps={sampleSteps}
        />,
      );
      expect(screen.queryByText('Valider le plan')).toBeNull();
      expect(screen.queryByText(/Le jeu a changé/)).toBeNull();
    });

    it('answers a plan: validate, modify (with the changes) or refuse', () => {
      const chat = idleChat({
        advanced: true,
        messages: [{ id: 1, role: 'assistant', text: 'Voici mon idée.', serverId: 'm1', plan }],
      });
      renderApp(
        <ChatPanel projectId="my-game" chat={chat} quotaPaused={false} onHeroSet={vi.fn()} />,
      );
      expect(screen.getByText('Ajouter des clients')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Valider le plan/ }));
      expect(chat.send).toHaveBeenCalledWith('Oui, vas-y avec ce plan !', {
        planAction: { messageId: 'm1', action: 'approve' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Refuser/ }));
      expect(chat.send).toHaveBeenLastCalledWith('Non merci, je ne veux pas de ce plan.', {
        planAction: { messageId: 'm1', action: 'refuse' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Modifier/ }));
      fireEvent.change(screen.getByLabelText(/Qu'est-ce que tu veux changer/), {
        target: { value: 'Sans la barre' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Envoyer mes changements' }));
      expect(chat.send).toHaveBeenLastCalledWith('Sans la barre', {
        planAction: { messageId: 'm1', action: 'modify' },
      });
    });

    it('locks a plan that was already answered and while the companion works', () => {
      const answered = idleChat({
        advanced: true,
        messages: [
          {
            id: 1,
            role: 'assistant',
            text: 'Voici.',
            serverId: 'm1',
            plan: { ...plan, status: 'approved' },
          },
        ],
      });
      const { unmount } = renderApp(
        <ChatPanel projectId="my-game" chat={answered} quotaPaused={false} onHeroSet={vi.fn()} />,
      );
      expect(screen.getByText('✅ Plan validé')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Valider le plan/ })).toBeNull();
      unmount();

      const busy = idleChat({
        advanced: true,
        streaming: true,
        messages: [{ id: 1, role: 'assistant', text: 'Voici.', serverId: 'm1', plan }],
      });
      renderApp(
        <ChatPanel projectId="my-game" chat={busy} quotaPaused={false} onHeroSet={vi.fn()} />,
      );
      expect(screen.getByRole('button', { name: /Valider le plan/ })).toBeDisabled();
    });

    describe('plan report', () => {
      const planReport = {
        items: [
          { text: 'Ajouter des clients', done: true },
          { text: 'Une barre de patience', done: false, reason: 'Trop long pour ce tour' },
        ],
      };
      const reported = (extra: Record<string, unknown> = {}) =>
        idleChat({
          advanced: true,
          messages: [
            { id: 1, role: 'assistant', text: 'Voilà.', serverId: 'm1', planReport, ...extra },
          ],
        });

      it('shows each point as done or not done with its reason, and continues on request', () => {
        const chat = reported();
        renderApp(
          <ChatPanel projectId="my-game" chat={chat} quotaPaused={false} onHeroSet={vi.fn()} />,
        );
        const list = screen.getByRole('list');
        expect(list.querySelectorAll('.plan-report__item--done')).toHaveLength(1);
        expect(list.querySelectorAll('.plan-report__item--todo')).toHaveLength(1);
        expect(screen.getByText(/Trop long pour ce tour/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Continuer/ }));
        expect(chat.send).toHaveBeenCalledWith('Continue avec les points qui ne sont pas faits.', {
          continuePlan: { messageId: 'm1' },
        });
      });

      it('offers no button when everything is done, when it is not the last message or while busy', () => {
        const allDone = {
          items: planReport.items.map((item) => ({ text: item.text, done: true })),
        };
        const { unmount } = renderApp(
          <ChatPanel
            projectId="my-game"
            chat={reported({ planReport: allDone })}
            quotaPaused={false}
            onHeroSet={vi.fn()}
          />,
        );
        expect(screen.queryByRole('button', { name: /Continuer/ })).toBeNull();
        unmount();

        const later = idleChat({
          advanced: true,
          messages: [
            { id: 1, role: 'assistant', text: 'Voilà.', serverId: 'm1', planReport },
            { id: 2, role: 'user', text: 'Merci' },
          ],
        });
        const second = renderApp(
          <ChatPanel projectId="my-game" chat={later} quotaPaused={false} onHeroSet={vi.fn()} />,
        );
        expect(screen.queryByRole('button', { name: /Continuer/ })).toBeNull();
        second.unmount();

        const busy = idleChat({
          advanced: true,
          streaming: true,
          messages: [{ id: 1, role: 'assistant', text: 'Voilà.', serverId: 'm1', planReport }],
        });
        renderApp(
          <ChatPanel projectId="my-game" chat={busy} quotaPaused={false} onHeroSet={vi.fn()} />,
        );
        expect(screen.queryByRole('button', { name: /Continuer/ })).toBeNull();
      });
    });

    it('offers the AI answers as buttons, only on the last message', () => {
      const chat = idleChat({
        advanced: true,
        messages: [
          { id: 1, role: 'assistant', text: 'Quel style ?', serverId: 'a', choices: ['Mignon'] },
          { id: 2, role: 'user', text: 'Sombre' },
          {
            id: 3,
            role: 'assistant',
            text: 'Et la musique ?',
            serverId: 'b',
            choices: ['Calme', 'Rapide'],
          },
        ],
      });
      renderApp(
        <ChatPanel projectId="my-game" chat={chat} quotaPaused={false} onHeroSet={vi.fn()} />,
      );
      expect(screen.queryByRole('button', { name: 'Mignon' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Rapide' }));
      expect(chat.send).toHaveBeenCalledWith('Rapide');
    });

    it('marks what changed the game (links to the step) and what was only a chat', () => {
      const onOpenStep = vi.fn();
      const onShowChanges = vi.fn();
      const chat = idleChat({
        advanced: true,
        messages: [
          { id: 1, role: 'assistant', text: 'La gravité tire.', serverId: 'a' },
          { id: 2, role: 'assistant', text: "J'ai ajouté.", serverId: 'b', stepId: 'bbbbbbb' },
        ],
      });
      renderApp(
        <ChatPanel
          projectId="my-game"
          chat={chat}
          quotaPaused={false}
          onHeroSet={vi.fn()}
          steps={sampleSteps}
          onOpenStep={onOpenStep}
          onShowChanges={onShowChanges}
        />,
      );
      expect(screen.getByText(/Simple discussion/)).toBeInTheDocument();
      expect(screen.getByText(/Le jeu a changé/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Étape 2' }));
      expect(onOpenStep).toHaveBeenCalledWith(sampleSteps[0]);
      fireEvent.click(screen.getByRole('button', { name: 'Voir les changements' }));
      expect(onShowChanges).toHaveBeenCalledWith(sampleSteps[0]);
    });
  });

  describe('turn that saved nothing (GB-087)', () => {
    const failedChat = (errorKey: string, overrides: Partial<ChatController> = {}) =>
      idleChat({
        messages: [
          { id: 1, role: 'user', text: 'Ajoute un curseur' },
          { id: 2, role: 'assistant', text: "Voilà, c'est fait !", errorKey },
        ],
        ...overrides,
      });
    const show = (chat: ChatController) =>
      renderApp(
        <ChatPanel projectId="my-game" chat={chat} quotaPaused={false} onHeroSet={vi.fn()} />,
      );

    it('says first that nothing was saved, with the answer collapsed after it', () => {
      const { container } = show(failedChat('errors:agent_failed'));
      const alert = screen.getAllByRole('alert')[0] as HTMLElement;
      expect(alert).toHaveTextContent("Rien n'a été enregistré");
      const details = container.querySelector('details.bubble__aside') as HTMLDetailsElement;
      expect(details.open).toBe(false);
      expect(details).toHaveTextContent("Voilà, c'est fait !");
      expect(
        alert.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('sends the previous request again from the Retry button', () => {
      const chat = failedChat('errors:agent_failed');
      show(chat);
      fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
      expect(chat.send).toHaveBeenCalledWith('Ajoute un curseur');
    });

    it.each(['errors:server_restarted', 'errors:turn_lost'])('offers Retry for %s', (key) => {
      const chat = failedChat(key);
      show(chat);
      fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
      expect(chat.send).toHaveBeenCalledWith('Ajoute un curseur');
    });

    it('shows a calm banner while the link to the running turn is being restored', () => {
      const chat = idleChat({ streaming: true, connection: 'reconnecting' });
      show(chat);
      const banner = screen.getByText(/La connexion avec le compagnon/);
      expect(banner).toHaveAttribute('role', 'status');
      expect(banner).toHaveTextContent('La connexion avec le compagnon a été coupée');
      // Stop stays available while the companion keeps working.
      const stop = screen.getByRole('button', { name: /Arrêter/ });
      expect(stop).toBeEnabled();
      fireEvent.click(stop);
      expect(chat.cancel).toHaveBeenCalled();
    });

    it('shows no banner when the link is live', () => {
      show(idleChat({ streaming: true }));
      expect(screen.queryByText(/connexion avec le compagnon/)).toBeNull();
    });

    it('disables Retry while streaming', () => {
      show(failedChat('errors:network', { streaming: true }));
      expect(screen.getByRole('button', { name: 'Réessayer' })).toBeDisabled();
    });

    it('offers Retry on the last message only', () => {
      const chat = failedChat('errors:network');
      chat.messages.push({ id: 3, role: 'user', text: 'Autre chose' });
      chat.messages.push({ id: 4, role: 'assistant', text: 'ok' });
      show(chat);
      expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
    });

    it.each(['errors:agent_unavailable', 'errors:not_generated'])(
      'does not offer Retry for %s',
      (key) => {
        show(failedChat(key));
        expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
        expect(screen.getAllByRole('alert')[0]).toHaveTextContent("Rien n'a été enregistré");
      },
    );

    it('does not offer Retry for an answer to a plan', () => {
      const chat = idleChat({
        messages: [
          {
            id: 1,
            role: 'assistant',
            text: 'Plan',
            plan: { items: ['a'], status: 'pending' },
          },
          { id: 2, role: 'user', text: 'Oui, vas-y avec ce plan !' },
          { id: 3, role: 'assistant', text: '', errorKey: 'errors:agent_failed' },
        ],
      });
      show(chat);
      expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
    });

    it('does not offer Retry for the custom game build', () => {
      const chat = idleChat({
        messages: [
          { id: 1, role: 'user', text: 'Construis mon jeu : un dragon' },
          { id: 2, role: 'assistant', text: '', errorKey: 'errors:agent_failed' },
        ],
      });
      show(chat);
      expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
    });

    it.each([
      'Yes, go ahead with this plan!',
      "No thanks, I don't want this plan.",
      'Carry on with the points that are not done.',
      'Build my game: a dragon',
      'Construis mon jeu : un dragon',
    ])('does not offer Retry for "%s", whatever the interface language', (text) => {
      const chat = idleChat({
        messages: [
          { id: 1, role: 'user', text },
          { id: 2, role: 'assistant', text: '', errorKey: 'errors:agent_failed' },
        ],
      });
      show(chat);
      expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
    });

    it('does not offer Retry for a failed modification of a plan, whatever its status', () => {
      for (const status of ['pending', 'modified'] as const) {
        const chat = idleChat({
          messages: [
            { id: 1, role: 'assistant', text: 'Plan', plan: { items: ['a'], status } },
            { id: 2, role: 'user', text: 'Plutôt un dragon' },
            { id: 3, role: 'assistant', text: '', errorKey: 'errors:agent_failed' },
          ],
        });
        const { unmount } = show(chat);
        expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
        unmount();
      }
    });

    it('offers Retry for an ordinary message sent while a plan waits (GB-091)', () => {
      const chat = idleChat({
        messages: [
          { id: 1, role: 'assistant', text: 'Plan', plan: { items: ['a'], status: 'pending' } },
          { id: 2, role: 'user', text: 'Ajoute un curseur', action: 'message' },
          { id: 3, role: 'assistant', text: '', errorKey: 'errors:agent_failed' },
        ],
      });
      show(chat);
      expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    });

    it('does not offer Retry for a recorded plan answer, whatever its text (GB-091)', () => {
      const chat = idleChat({
        messages: [
          { id: 1, role: 'user', text: 'Plutôt un dragon', action: 'plan' },
          { id: 2, role: 'assistant', text: '', errorKey: 'errors:agent_failed' },
        ],
      });
      show(chat);
      expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
    });

    it('keeps the plain error under an answer that changed the game', () => {
      const chat = failedChat('errors:agent_failed');
      chat.messages[1] = { ...chat.messages[1]!, stepId: 's1' };
      const { container } = show(chat);
      expect(container.querySelector('details')).toBeNull();
      expect(screen.getByRole('alert')).not.toHaveTextContent("Rien n'a été enregistré");
    });
  });
});
