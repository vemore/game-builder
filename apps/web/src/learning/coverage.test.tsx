import { IDLE_ACTIVITY, applyChatEvent, startActivity } from '../hooks/chatActivity';
import type { GameConfig, Project, Step } from '@game-builder/shared';
import { WIZARD_STEP_IDS } from '@game-builder/shared';
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/client';
import { ChatPanel } from '../components/ChatPanel';
import { FilesPanel } from '../components/FilesPanel';
import { HistoryTimeline } from '../components/HistoryTimeline';
import { ParamsPanel } from '../components/ParamsPanel';
import { ProjectCard } from '../components/ProjectCard';
import { Wizard } from '../components/Wizard';
import type { ChatController } from '../hooks/useChat';
import { setLanguage } from '../i18n';
import { sampleProject } from '../test/fixtures';
import { unlinkedGlossaryWords } from '../test/glossary';
import { renderApp } from '../test/render';

/**
 * Acceptance check of GB-006: a glossary word never reaches the screen unless it is clickable.
 * Each screen is rendered in both languages and every text node outside a `.gloss` is scanned.
 */

const chat: ChatController = {
  messages: [
    { id: 1, role: 'user', text: 'Ajoute de la gravité et un bug' },
    {
      id: 2,
      role: 'assistant',
      text: "J'ai ajouté de la gravité.\n\n💡 Une **variable** garde une valeur dans la boucle de jeu.\n\n- Phaser dessine le jeu\n- fichier `game.config.json`",
      errorKey: 'errors:game_invalid',
    },
  ],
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
};

const config: GameConfig = {
  schemaVersion: 1,
  params: [
    {
      key: 'gravity',
      type: 'number',
      min: 100,
      max: 2000,
      step: 50,
      default: 800,
      value: 800,
      labelKey: 'params:platformer-2d.gravity.label',
      explainKey: 'params:platformer-2d.gravity.explain',
      group: 'world',
    },
    {
      key: 'visualStyle',
      type: 'select',
      options: [
        { value: 'pixel-art', labelKey: 'params:platformer-2d.visualStyle.options.pixel-art' },
        { value: 'cartoon', labelKey: 'params:platformer-2d.visualStyle.options.cartoon' },
      ],
      default: 'cartoon',
      value: 'cartoon',
      labelKey: 'params:platformer-2d.visualStyle.label',
      explainKey: 'params:platformer-2d.visualStyle.explain',
      group: 'look',
    },
  ],
};

const steps: Step[] = [
  {
    id: 'bbbbbbb',
    index: 2,
    title: {
      text: "J'ai choisi : Pixel art",
      key: 'projects:step.wizard',
      params: { choice: 'Pixel art' },
    },
    kind: 'wizard',
    createdAt: '2026-01-01T11:00:00.000Z',
  },
  {
    id: 'aaaaaaa',
    index: 1,
    title: { text: 'Le bug est corrigé' },
    kind: 'ai',
    createdAt: '2026-01-01T10:00:00.000Z',
  },
];

/** Project that has answered the first `n` wizard steps, so the wizard opens on step n + 1. */
function projectAt(n: number): Project {
  const answers: Record<string, string> = {
    dimension: '3d',
    genre: 'explore-3d',
    style: 'low-poly',
    hero: 'library',
  };
  const wizard = Object.fromEntries(
    WIZARD_STEP_IDS.slice(0, n).map((id) => [id, answers[id] ?? 'x']),
  );
  return { ...sampleProject, dimension: '3d', wizard };
}

describe.each(['fr', 'en'] as const)('no unlinked glossary word on screen (%s)', (lng) => {
  afterEach(async () => {
    vi.restoreAllMocks();
    await setLanguage('fr');
  });

  it('wizard, on every step', async () => {
    await setLanguage(lng);
    vi.spyOn(api, 'searchAssets').mockResolvedValue({ total: 0, entries: [] });
    vi.spyOn(api, 'heroes').mockResolvedValue({ total: 0, heroes: [], suggestions: [] });
    for (let n = 0; n < WIZARD_STEP_IDS.length; n++) {
      const { container, unmount } = renderApp(
        <Wizard
          project={projectAt(n)}
          onProjectChange={vi.fn()}
          onGenerated={vi.fn()}
          onGenerating={vi.fn()}
        />,
      );
      expect(unlinkedGlossaryWords(container, lng), `wizard step ${n + 1}`).toEqual([]);
      unmount();
    }
  });

  it('chat: welcome, suggestions, messages and errors', async () => {
    await setLanguage(lng);
    const { container } = renderApp(
      <ChatPanel
        projectId="my-game"
        chat={{ ...chat, messages: [] }}
        quotaPaused={false}
        onHeroSet={vi.fn()}
      />,
    );
    expect(unlinkedGlossaryWords(container, lng)).toEqual([]);
    const withMessages = renderApp(
      <ChatPanel projectId="my-game" chat={chat} quotaPaused={false} onHeroSet={vi.fn()} />,
    );
    expect(unlinkedGlossaryWords(withMessages.container, lng)).toEqual([]);
    expect(withMessages.container.querySelectorAll('button.gloss').length).toBeGreaterThan(4);
  });

  it('chat: connection lost banner and the new errors', async () => {
    await setLanguage(lng);
    const lost: ChatController = {
      ...chat,
      streaming: true,
      connection: 'reconnecting',
      messages: [
        { id: 1, role: 'user', text: 'Ajoute un ennemi', action: 'message' },
        { id: 2, role: 'assistant', text: '', errorKey: 'errors:server_restarted' },
      ],
    };
    const { container } = renderApp(
      <ChatPanel projectId="my-game" chat={lost} quotaPaused={false} onHeroSet={vi.fn()} />,
    );
    expect(container.querySelector('.chat__connection')).not.toBeNull();
    expect(unlinkedGlossaryWords(container, lng)).toEqual([]);
  });

  it('chat in advanced mode: plan, answers, marks and files', async () => {
    await setLanguage(lng);
    vi.spyOn(api, 'stepDiff').mockResolvedValue({ from: steps[1]!, to: steps[0]!, files: [] });
    vi.spyOn(api, 'files').mockResolvedValue([{ path: 'src/main.js', size: 100 }]);
    const advancedChat: ChatController = {
      ...chat,
      advanced: true,
      messages: [
        {
          id: 1,
          role: 'assistant',
          text: 'Je propose un plan.',
          serverId: 'a',
          plan: { items: ['Ajouter la gravité', 'Un bug en moins'], status: 'pending' },
          choices: ['Oui', 'Non'],
        },
        { id: 2, role: 'assistant', text: 'Fait.', serverId: 'b', stepId: 'aaaaaaa' },
        { id: 3, role: 'assistant', text: 'Simple réponse.', serverId: 'c' },
      ],
    };
    const { container } = renderApp(
      <ChatPanel
        projectId="my-game"
        chat={advancedChat}
        quotaPaused={false}
        onHeroSet={vi.fn()}
        steps={steps}
        onOpenStep={vi.fn()}
        onShowChanges={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Modifier|Change it/ }));
    expect(unlinkedGlossaryWords(container, lng)).toEqual([]);
    const files = renderApp(
      <FilesPanel projectId="my-game" steps={steps} focus={null} onOpenExplainedCode={vi.fn()} />,
    );
    await screen.findAllByText(/./, { selector: '.codeview__step' });
    expect(unlinkedGlossaryWords(files.container, lng)).toEqual([]);
  });

  it('chat: progress card while the companion works, with its log open', async () => {
    await setLanguage(lng);
    let activity = startActivity(Date.now());
    for (const path of ['game.config.json', 'src/customers.js', 'src/hud.js', 'uploads/a.png']) {
      activity = applyChatEvent(activity, { type: 'tool', name: 'Read', phase: 'start', path }, 1);
      activity = applyChatEvent(activity, { type: 'tool', name: 'Edit', phase: 'start', path }, 2);
    }
    activity = applyChatEvent(activity, { type: 'status', phase: 'validating' }, 3);
    const { container } = renderApp(
      <ChatPanel
        projectId="my-game"
        chat={{ ...chat, streaming: true, activity }}
        quotaPaused={false}
        onHeroSet={vi.fn()}
      />,
    );
    fireEvent.click(container.querySelector('.progress__toggle') as HTMLElement);
    expect(container.querySelectorAll('.progress__log li').length).toBeGreaterThan(5);
    expect(container.querySelector('.did-you-know')).not.toBeNull();
    expect(unlinkedGlossaryWords(container, lng)).toEqual([]);
  });

  it('sliders: labels, explanations and options', async () => {
    await setLanguage(lng);
    const { container } = renderApp(
      <ParamsPanel projectId="my-game" config={config} onLiveChange={vi.fn()} onSaved={vi.fn()} />,
    );
    for (const help of screen.getAllByRole('button', { name: /\?|Explication|Explanation/ })) {
      fireEvent.click(help);
    }
    expect(unlinkedGlossaryWords(container, lng)).toEqual([]);
  });

  it('history and project cards', async () => {
    await setLanguage(lng);
    const history = renderApp(<HistoryTimeline steps={steps} onRestore={vi.fn()} />);
    expect(unlinkedGlossaryWords(history.container, lng)).toEqual([]);
    const card = renderApp(
      <ul>
        <ProjectCard project={{ ...sampleProject, dimension: '3d' }} index={1} onDelete={vi.fn()} />
      </ul>,
    );
    expect(unlinkedGlossaryWords(card.container, lng)).toEqual([]);
  });
});

describe('unlinkedGlossaryWords', () => {
  it('reports glossary words outside .gloss elements', () => {
    const { container } = renderApp(
      <div>
        <p>La gravité est un mot</p>
        <p>
          <button type="button" className="gloss">
            collision
          </button>
        </p>
      </div>,
    );
    expect(unlinkedGlossaryWords(container)).toEqual(['gravité']);
  });
});
