import { fireEvent, screen } from '@testing-library/react';
import type { Project } from '@game-builder/shared';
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
    themes: vi.fn().mockResolvedValue({
      themes: [
        {
          id: 'desert',
          dimension: '2d',
          style: 'pixel-art',
          views: ['side'],
          mainPack: 'p',
          packs: ['p'],
          preview: { kind: '2d', pixelated: true, ground: [], items: [], decor: [], pictures: [] },
        },
      ],
    }),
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

const companion = (c: ChatController, project: Project = sampleProject) =>
  renderApp(
    <Companion
      project={project}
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

describe('Companion theme panel (GB-098)', () => {
  const catalogue: Project = {
    ...sampleProject,
    dimension: '2d',
    genre: 'platformer',
    style: 'pixel-art',
    theme: 'desert',
    templateId: 'platformer-2d',
    wizard: { view: 'side', dimension: '2d', genre: 'platformer', style: 'pixel-art' },
  };
  const openSliders = () => fireEvent.click(screen.getByRole('tab', { name: /Régler/ }));

  it('shows the theme in "L\'ambiance" of the Régler tab, even without a look slider', async () => {
    companion(chat(), catalogue);
    openSliders();
    const group = screen.getByRole('group', { name: "L'ambiance" });
    expect(group).toHaveTextContent('Thème actuel');
    expect(await screen.findByRole('button', { name: 'Changer de thème' })).toBeEnabled();
  });

  it('is disabled while the companion works', async () => {
    companion(chat({ streaming: true }), catalogue);
    openSliders();
    expect(await screen.findByRole('button', { name: 'Changer de thème' })).toBeDisabled();
  });

  it('sends a request to the companion for a game the AI wrote', async () => {
    const send = vi.fn();
    companion(chat({ send }), {
      ...catalogue,
      genre: 'custom',
      templateId: '_base',
      build: { status: 'built' },
      theme: 'forest',
    });
    openSliders();
    fireEvent.click(await screen.findByRole('button', { name: 'Changer de thème' }));
    fireEvent.click(await screen.findByRole('radio', { name: /Désert/ }));
    expect(send).toHaveBeenCalledWith(expect.stringContaining('Désert'));
  });

  it('is hidden for an arcade game', () => {
    companion(chat(), { ...catalogue, genre: 'arcade', templateId: 'arcade-canvas' });
    openSliders();
    expect(screen.queryByText('Thème actuel')).toBeNull();
  });
});
