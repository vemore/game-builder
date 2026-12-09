import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { IDLE_ACTIVITY } from '../hooks/chatActivity';
import type { ChatController } from '../hooks/useChat';
import { sampleConfig, sampleProject, sampleSteps } from '../test/fixtures';
import { renderApp } from '../test/render';
import { Companion } from './Companion';

vi.mock('../api/client', () => ({
  api: {
    stepDiff: vi.fn().mockResolvedValue({
      from: null,
      to: {
        id: 'bbbbbbb',
        index: 2,
        title: { text: 'x' },
        kind: 'ai',
        createdAt: '2026-01-01T11:00:00.000Z',
      },
      files: [],
    }),
    templates: vi.fn().mockResolvedValue([]),
    credits: vi.fn().mockResolvedValue({ credits: [] }),
    files: vi.fn().mockResolvedValue([]),
    codeView: vi.fn().mockResolvedValue({ step: null, files: [] }),
  },
}));

const chat = (overrides: Partial<ChatController> = {}): ChatController => ({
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

const companion = (c: ChatController) =>
  renderApp(
    <Companion
      project={sampleProject}
      projectId="my-game"
      config={sampleConfig}
      steps={sampleSteps}
      chat={c}
      quotaPaused={false}
      restoring={false}
      onLiveChange={vi.fn()}
      onSaved={vi.fn()}
      onRestore={vi.fn()}
      onHeroSet={vi.fn()}
      onCodeEdited={vi.fn()}
      onCodeUndo={vi.fn()}
    />,
  );

describe('Companion in advanced mode', () => {
  it('has a files tab only in advanced mode', () => {
    const { unmount } = companion(chat());
    expect(screen.queryByRole('tab', { name: /Fichiers/ })).toBeNull();
    unmount();
    companion(chat({ advanced: true }));
    expect(screen.getByRole('tab', { name: /Fichiers/ })).toBeInTheDocument();
  });

  it('opens the step in the history, or its changes, from a message that changed the game', async () => {
    companion(
      chat({
        advanced: true,
        messages: [
          { id: 1, role: 'assistant', text: "J'ai ajouté.", serverId: 'a', stepId: 'bbbbbbb' },
        ],
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Voir les changements' }));
    expect(screen.getByRole('tab', { name: /Fichiers/ })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText(/Aucun fichier de code/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Discuter/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Étape 2' }));
    expect(screen.getByRole('tab', { name: /Étapes/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: /Étape 2/, expanded: true })).toBeInTheDocument();
  });

  it('goes from the files tab to the explained code view', async () => {
    companion(chat({ advanced: true }));
    fireEvent.click(screen.getByRole('tab', { name: /Fichiers/ }));
    fireEvent.click(screen.getByRole('button', { name: /Voir et modifier le code expliqué/ }));
    expect(screen.getByRole('tab', { name: /Comprendre/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(
      await screen.findByRole('radio', { name: /Le code expliqué|code/i, checked: true }),
    ).toBeInTheDocument();
  });
});
