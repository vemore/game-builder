import type {
  CodeEditResponse,
  GameConfig,
  GameConfigValues,
  Project,
  Step,
} from '@game-builder/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ChatController } from '../hooks/useChat';
import { ChatPanel } from './ChatPanel';
import { HistoryTimeline } from './HistoryTimeline';
import { LearnPanel } from './LearnPanel';
import { ParamsPanel } from './ParamsPanel';

type Tab = 'chat' | 'sliders' | 'history' | 'learn';
const TABS: { id: Tab; emoji: string }[] = [
  { id: 'chat', emoji: '💬' },
  { id: 'sliders', emoji: '🎚️' },
  { id: 'history', emoji: '🕰️' },
  { id: 'learn', emoji: '🧠' },
];

interface CompanionProps {
  project: Project;
  projectId: string;
  config: GameConfig;
  steps: Step[];
  chat: ChatController;
  quotaPaused: boolean;
  restoring: boolean;
  onLiveChange: (values: GameConfigValues) => void;
  onSaved: (config: GameConfig, step: Step | null) => void;
  onRestore: (step: Step) => Promise<void>;
  onHeroSet: () => void;
  onCodeEdited: (result: CodeEditResponse) => void | Promise<void>;
  onCodeUndo: (step: Step) => Promise<void>;
}

/** Left panel once the game exists: chat, sliders and history, all kept mounted. */
export function Companion({
  project,
  projectId,
  config,
  steps,
  chat,
  quotaPaused,
  restoring,
  onLiveChange,
  onSaved,
  onRestore,
  onHeroSet,
  onCodeEdited,
  onCodeUndo,
}: CompanionProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('chat');
  return (
    <div className="companion">
      <div className="tabs" role="tablist" aria-label={t('studio:tabs.label')}>
        {TABS.map(({ id, emoji }) => (
          <button
            key={id}
            id={`tab-${id}`}
            type="button"
            role="tab"
            className="tabs__btn"
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            onClick={() => setTab(id)}
          >
            <span aria-hidden="true">{emoji}</span> {t(`studio:tabs.${id}`)}
          </button>
        ))}
      </div>
      <div
        id="panel-chat"
        role="tabpanel"
        aria-labelledby="tab-chat"
        className="companion__panel"
        hidden={tab !== 'chat'}
      >
        <ChatPanel
          projectId={projectId}
          chat={chat}
          quotaPaused={quotaPaused}
          onHeroSet={onHeroSet}
        />
      </div>
      <div
        id="panel-sliders"
        role="tabpanel"
        aria-labelledby="tab-sliders"
        className="companion__panel companion__panel--scroll"
        hidden={tab !== 'sliders'}
      >
        <h2 className="panel-title">{t('studio:sliders.title')}</h2>
        <ParamsPanel
          projectId={projectId}
          config={config}
          onLiveChange={onLiveChange}
          onSaved={onSaved}
        />
      </div>
      <div
        id="panel-history"
        role="tabpanel"
        aria-labelledby="tab-history"
        className="companion__panel companion__panel--scroll"
        hidden={tab !== 'history'}
      >
        <h2 className="panel-title">{t('studio:history.title')}</h2>
        <HistoryTimeline steps={steps} busy={restoring} onRestore={onRestore} />
      </div>
      <div
        id="panel-learn"
        role="tabpanel"
        aria-labelledby="tab-learn"
        className="companion__panel companion__panel--scroll"
        hidden={tab !== 'learn'}
      >
        {tab === 'learn' && (
          <LearnPanel
            project={project}
            projectId={projectId}
            steps={steps}
            onCodeEdited={onCodeEdited}
            onCodeUndo={onCodeUndo}
          />
        )}
      </div>
    </div>
  );
}
