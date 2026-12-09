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
import { GlossaryText } from '../learning';
import { ChatPanel } from './ChatPanel';
import { FilesPanel } from './FilesPanel';
import { HistoryTimeline } from './HistoryTimeline';
import { LearnPanel } from './LearnPanel';
import { ParamsPanel } from './ParamsPanel';
import { ThemePicker, themePickerMode } from './ThemePicker';

type Tab = 'chat' | 'sliders' | 'history' | 'learn' | 'files';
const TABS: { id: Tab; emoji: string }[] = [
  { id: 'chat', emoji: '💬' },
  { id: 'sliders', emoji: '🎚️' },
  { id: 'history', emoji: '🕰️' },
  { id: 'learn', emoji: '🧠' },
  { id: 'files', emoji: '📁' },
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
  /** The server changed the theme of the game (Régler, GB-098): reload the game, refresh the rest. */
  onThemeChanged?: (project: Project, step: Step | null) => void;
  /** "Autre idée": the game is still the neutral base (GB-003); `onBuild` asks the AI to build it. */
  buildPending?: boolean;
  onBuild?: () => void;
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
  onThemeChanged,
  buildPending = false,
  onBuild,
}: CompanionProps) {
  const { t } = useTranslation();
  const [chosenTab, setTab] = useState<Tab>('chat');
  // Advanced mode (GB-005): the files tab exists only then.
  const advanced = Boolean(chat.advanced);
  const tab: Tab = chosenTab === 'files' && !advanced ? 'chat' : chosenTab;
  const tabs = TABS.filter(({ id }) => id !== 'files' || advanced);
  const [historyFocus, setHistoryFocus] = useState<{ stepId: string; n: number } | null>(null);
  const [filesFocus, setFilesFocus] = useState<{ stepId: string; n: number } | null>(null);
  const [wantCode, setWantCode] = useState(false);

  const openStep = (step: Step) => {
    setHistoryFocus((f) => ({ stepId: step.id, n: (f?.n ?? 0) + 1 }));
    setTab('history');
  };
  const showChanges = (step: Step) => {
    setFilesFocus((f) => ({ stepId: step.id, n: (f?.n ?? 0) + 1 }));
    setTab('files');
  };
  // A game the AI wrote: the companion changes its theme, the panel only asks (GB-098).
  const askTheme = (themeId: string, customText?: string) => {
    const theme = t(`wizard:theme.choices.${themeId}.label`, { defaultValue: themeId });
    chat.send(
      customText
        ? t('studio:theme.changeRequestInvented', { text: customText })
        : t('studio:theme.changeRequest', { theme }),
    );
    setTab('chat');
  };
  const themeMode = themePickerMode(project);
  const openExplainedCode = () => {
    setWantCode(true);
    setTab('learn');
  };

  return (
    <div className="companion">
      <div className="tabs" role="tablist" aria-label={t('studio:tabs.label')}>
        {tabs.map(({ id, emoji }) => (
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
        {buildPending && !chat.streaming && onBuild && (
          <div className="build-notice" role="status">
            <strong>{t('studio:build.pendingTitle')}</strong>
            <p>
              <GlossaryText text={t('studio:build.pendingText')} />
            </p>
            <button type="button" className="btn btn--primary" onClick={onBuild}>
              🚀 {t('studio:build.button')}
            </button>
          </div>
        )}
        <ChatPanel
          projectId={projectId}
          chat={chat}
          quotaPaused={quotaPaused}
          onHeroSet={onHeroSet}
          steps={steps}
          onOpenStep={openStep}
          onShowChanges={showChanges}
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
          lookExtra={
            themeMode
              ? (flush) => (
                  <ThemePicker
                    beforeChange={flush}
                    project={project}
                    busy={chat.streaming}
                    mode={themeMode}
                    onChanged={(p, step) => onThemeChanged?.(p, step)}
                    onAskCompanion={askTheme}
                  />
                )
              : undefined
          }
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
        <HistoryTimeline
          steps={steps}
          busy={restoring}
          onRestore={onRestore}
          highlight={historyFocus}
          onShowChanges={advanced ? showChanges : undefined}
        />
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
            openCode={wantCode}
            onCodeOpened={() => setWantCode(false)}
          />
        )}
      </div>
      {advanced && (
        <div
          id="panel-files"
          role="tabpanel"
          aria-labelledby="tab-files"
          className="companion__panel companion__panel--scroll"
          hidden={tab !== 'files'}
        >
          {tab === 'files' && (
            <FilesPanel
              projectId={projectId}
              steps={steps}
              focus={filesFocus}
              onOpenExplainedCode={openExplainedCode}
            />
          )}
        </div>
      )}
    </div>
  );
}
