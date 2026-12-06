import type { CodeEditResponse, Project, Step } from '@game-builder/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CodeView } from './CodeView';
import { GameSheet } from './GameSheet';

interface LearnPanelProps {
  project: Project;
  projectId: string;
  steps: Step[];
  onCodeEdited: (result: CodeEditResponse) => void | Promise<void>;
  onCodeUndo: (step: Step) => Promise<void>;
  /** Another part asks to show the explained code (advanced mode link). */
  openCode?: boolean;
  /** Called once the request above has been taken into account. */
  onCodeOpened?: () => void;
}

type Section = 'sheet' | 'code';

/** "Understand" tab: how the game is built, and its code explained. */
export function LearnPanel({
  project,
  projectId,
  steps,
  onCodeEdited,
  onCodeUndo,
  openCode = false,
  onCodeOpened,
}: LearnPanelProps) {
  const { t } = useTranslation();
  const [section, setSection] = useState<Section>('sheet');
  useEffect(() => {
    if (!openCode) return;
    setSection('code');
    onCodeOpened?.();
  }, [openCode, onCodeOpened]);
  return (
    <div className="learn-panel">
      <div
        className="segmented learn-panel__switch"
        role="radiogroup"
        aria-label={t('studio:tabs.learn')}
      >
        {(['sheet', 'code'] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={section === id}
            className="segmented__btn"
            onClick={() => setSection(id)}
          >
            {id === 'sheet' ? '🧩' : '🔍'} {t(`learn:${id}.tab`)}
          </button>
        ))}
      </div>
      {section === 'sheet' ? (
        <GameSheet project={project} />
      ) : (
        <CodeView projectId={projectId} steps={steps} onEdited={onCodeEdited} onUndo={onCodeUndo} />
      )}
    </div>
  );
}
